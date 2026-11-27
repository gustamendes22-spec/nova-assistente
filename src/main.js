// Processo principal da NOVA: fica na bandeja do Windows, liga o servidor local
// e abre a interface no Edge (ou Chrome) em modo aplicativo.
const { app, Tray, Menu, nativeImage, shell, dialog, globalShortcut, BrowserWindow, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { startServer } = require('./server');
const tools = require('./tools');

const PORT = 47811; // fixo: as configurações da interface ficam salvas por endereço
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
let tray = null, srv = null, fallbackWin = null;

// Só uma NOVA por vez: se já houver uma aberta, ela traz a janela para a frente e esta sai na hora
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); process.exit(0); }
app.on('second-instance', () => openUI());

const logFile = () => path.join(app.getPath('userData'), 'nova.log');
function log(msg) {
  try { fs.appendFileSync(logFile(), `[${new Date().toISOString()}] ${msg}\n`); } catch (_) {}
}

function findBrowser() {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env['LOCALAPPDATA'] || '';
  const candidates = [
    path.join(pf86, 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(pf, 'Microsoft\\Edge\\Application\\msedge.exe'),
    path.join(pf, 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(pf86, 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(local, 'Google\\Chrome\\Application\\chrome.exe'),
  ];
  return candidates.find(p => { try { return fs.existsSync(p); } catch (_) { return false; } });
}

function openUI() {
  if (!srv) return;
  const browser = findBrowser();
  if (browser) {
    const profile = path.join(app.getPath('userData'), 'janela');
    const child = spawn(browser, [
      `--app=${srv.url}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
      '--window-size=1400,860', '--disable-features=Translate',
    ], { detached: true, stdio: 'ignore' });
    child.on('error', e => log('erro ao abrir navegador: ' + e.message));
    child.unref();
    return;
  }
  // Sem Edge/Chrome: abre numa janela própria (a voz pode não funcionar aqui)
  if (fallbackWin && !fallbackWin.isDestroyed()) { fallbackWin.show(); fallbackWin.focus(); return; }
  fallbackWin = new BrowserWindow({ width: 1400, height: 860, icon: ICON, backgroundColor: '#020814', autoHideMenuBar: true });
  fallbackWin.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  fallbackWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  fallbackWin.loadURL(srv.url);
}

async function chooseFolder() {
  const r = await dialog.showOpenDialog({ title: 'Liberar uma pasta para a NOVA', properties: ['openDirectory'] });
  if (!r.canceled && r.filePaths[0]) {
    tools.addAllowedRoot(r.filePaths[0]);
    buildMenu();
    notify('Pasta liberada', r.filePaths[0]);
  }
}

function notify(title, body) {
  try { new Notification({ title, body, icon: ICON }).show(); } catch (_) {}
}

function buildMenu() {
  const login = app.getLoginItemSettings();
  const roots = tools.getConfig().allowedRoots;
  const menu = Menu.buildFromTemplate([
    { label: 'Abrir NOVA', click: openUI },
    { type: 'separator' },
    { label: 'Pastas permitidas', submenu: [
      ...roots.map(r => ({ label: r, enabled: false })),
      { type: 'separator' },
      { label: 'Liberar outra pasta…', click: chooseFolder },
      { label: 'Editar lista (avançado)', click: () => shell.openPath(path.join(app.getPath('userData'), 'config.json')) },
    ] },
    { label: 'Iniciar junto com o Windows', type: 'checkbox', checked: login.openAtLogin,
      click: item => { app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }); } },
    { label: 'Verificar atualizações', enabled: app.isPackaged, click: () => checkUpdates(true) },
    { label: 'Ver registro de atividades', click: () => shell.openPath(logFile()) },
    { type: 'separator' },
    { label: `Versão ${app.getVersion()}`, enabled: false },
    { label: 'Sair', click: () => { app.isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
}

let updaterReady = false;
let lastManual = false;
function checkUpdates(manual) {
  if (!app.isPackaged) return;
  lastManual = !!manual;
  try {
    const { autoUpdater } = require('electron-updater');
    if (!updaterReady) {
      updaterReady = true;
      autoUpdater.autoDownload = true;
      autoUpdater.on('update-downloaded', info => {
        dialog.showMessageBox({ type: 'info', buttons: ['Reiniciar agora', 'Depois'], defaultId: 0,
          title: 'Atualização da NOVA', message: `A versão ${info.version} foi baixada.`, detail: 'Reinicie para usar a versão nova.' })
          .then(r => { if (r.response === 0) { app.isQuitting = true; autoUpdater.quitAndInstall(); } });
      });
      autoUpdater.on('update-available', info => tools.pushEvent('atualizacao', `Baixando a versão ${info.version} da NOVA…`));
      autoUpdater.on('update-not-available', () => { if (lastManual) { tools.pushEvent('atualizacao_ok', `Você já está na versão mais nova (${app.getVersion()}).`); notify('NOVA', 'Você já está na versão mais nova.'); } });
      autoUpdater.on('error', e => { log('updater: ' + e.message); if (lastManual) notify('NOVA', 'Não consegui verificar atualizações agora.'); });
    }
    autoUpdater.checkForUpdates();
  } catch (e) { log('updater indisponível: ' + e.message); }
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  tools.loadConfig(path.join(app.getPath('userData'), 'config.json'));
  require('./security').init();
  tools.setHooks({ notify, checkUpdates: m => checkUpdates(m), version: app.getVersion() });
  tools.startScheduler();
  try {
    srv = await startServer({ port: PORT, onLog: log, version: app.getVersion() });
  } catch (e) {
    if (e.code === 'EADDRINUSE') {
      // Já existe uma NOVA (talvez de uma versão anterior) rodando: só abre a janela dela
      const browser = findBrowser();
      if (browser) {
        spawn(browser, [`--app=http://127.0.0.1:${PORT}/`, `--user-data-dir=${path.join(app.getPath('userData'), 'janela')}`, '--no-first-run'],
          { detached: true, stdio: 'ignore' }).unref();
      }
      app.quit(); return;
    }
    dialog.showErrorBox('NOVA', `Não consegui iniciar.\n\n${e.message}`);
    app.quit(); return;
  }
  log('iniciada em ' + srv.url);

  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('NOVA — assistente pessoal (Ctrl+Alt+N)');
  tray.on('click', openUI);
  buildMenu();

  globalShortcut.register('Control+Alt+N', openUI);

  if (!process.argv.includes('--hidden')) openUI();
  else notify('NOVA', 'Estou na bandeja. Ctrl+Alt+N para abrir.');

  setTimeout(() => checkUpdates(false), 8000);
});

app.on('window-all-closed', e => { /* continua na bandeja */ });
app.on('will-quit', () => globalShortcut.unregisterAll());
