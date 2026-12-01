// NOVA — JANELA DO CLAUDE: o site claude.ai numa janela com o visual da NOVA (borda dourada, barra própria),
// no meio da tela, arrastável e redimensionável (lembra onde você deixou). Usa a SUA conta do Claude (login feito
// por você nesta janela; a NOVA não vê nem guarda a senha) e não tem custo de API. A NOVA não lê nem digita no
// Claude: a janela é para você usar. "pergunta pro Claude: …" abre uma conversa nova com o texto já escrito
// (e copia o texto, caso o site não preencha sozinho).
const path = require('path');
const tools = require('./tools');
const E = () => require('electron');
const PART = 'persist:claude';
const BARRA = 44, BORDA = 6;
const SITE = 'https://claude.ai/';
const hostOk = u => { try { const h = new URL(u).hostname; return /(^|\.)claude\.ai$|(^|\.)anthropic\.com$/.test(h); } catch (_) { return false; } };
const loginOk = u => { try { const h = new URL(u).hostname; return /(^|\.)accounts\.google\.com$|(^|\.)appleid\.apple\.com$|(^|\.)claude\.ai$|(^|\.)anthropic\.com$|(^|\.)google\.com$/.test(h); } catch (_) { return false; } };
let win = null, view = null, fixado = false, carregou = false, ICONE, ultimoBlur = 0;

const cfgJ = () => { const c = tools.getConfig(); return c.claudeJanela || (c.claudeJanela = {}); };
// padrão: no meio, cobrindo boa parte da tela (78% x 84%)
function boundsPadrao() {
  const { screen } = E(); const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.round(wa.width * .78), h = Math.round(wa.height * .84);
  return { x: wa.x + Math.round((wa.width - w) / 2), y: wa.y + Math.round((wa.height - h) / 2), width: w, height: h };
}
function boundsSalvo() {
  const b = cfgJ().bounds; if (!b) return boundsPadrao();
  const { screen } = E(); const d = screen.getDisplayMatching(b); const wa = d.workArea;
  if (b.x + 80 > wa.x + wa.width || b.y < wa.y - 10 || b.x + b.width < wa.x + 80) return boundsPadrao();   // fora da tela (monitor desligado)
  return { x: b.x, y: b.y, width: Math.max(480, b.width), height: Math.max(420, b.height) };
}
let salvarT = null;
function salvarBounds() { clearTimeout(salvarT); salvarT = setTimeout(() => { if (!win || win.isDestroyed() || win.isMaximized()) return; cfgJ().bounds = win.getBounds(); tools.saveConfig(); }, 500); }
function ajustarView() {
  if (!win || !view) return; const [w, h] = win.getContentSize();
  view.setBounds({ x: BORDA, y: BARRA, width: Math.max(100, w - BORDA * 2), height: Math.max(100, h - BARRA - BORDA) });
}
// o Google recusa login em navegador "embutido": a janela se apresenta como o Chrome normal
const uaChrome = ua => String(ua || '').replace(/\s*Electron\/[\d.]+/i, '').replace(/\s*nova[\w-]*\/[\d.]+/i, '');

function criar() {
  const { BrowserWindow, WebContentsView, shell, session } = E();
  const ses = session.fromPartition(PART);
  ses.setUserAgent(uaChrome(ses.getUserAgent()));
  // microfone (modo de voz do Claude) e área de transferência só para o próprio Claude; o resto é recusado
  ses.setPermissionRequestHandler((wc, perm, cb, det) => cb(hostOk(det.requestingUrl || wc.getURL()) && ['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen'].includes(perm)));
  ses.setPermissionCheckHandler((wc, perm, origin) => hostOk(origin || '') && ['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen'].includes(perm));
  win = new BrowserWindow({ ...boundsSalvo(), minWidth: 480, minHeight: 420, frame: false, transparent: false, thickFrame: true, resizable: true, show: false, skipTaskbar: false, title: 'NOVA · Claude', backgroundColor: '#140f06',
    icon: ICONE, webPreferences: { preload: path.join(__dirname, 'claudejanela-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.loadFile(path.join(__dirname, '..', 'public', 'claude-janela.html'));
  view = new WebContentsView({ webPreferences: { partition: PART, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true } });
  view.setBorderRadius && view.setBorderRadius(10);
  win.contentView.addChildView(view);
  ajustarView();
  const wc = view.webContents;
  wc.setUserAgent(uaChrome(wc.getUserAgent()));
  // janelas que o site abre: login (Google/Apple) numa janelinha da mesma sessão; links de fora no navegador padrão
  wc.setWindowOpenHandler(({ url }) => {
    if (loginOk(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, parent: win, webPreferences: { partition: PART, sandbox: true, contextIsolation: true } } };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!loginOk(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  wc.on('did-finish-load', () => { carregou = true; enviarEstado(); });
  wc.on('page-title-updated', () => enviarEstado());
  win.on('resize', () => { ajustarView(); salvarBounds(); enviarEstado(); });
  win.on('move', salvarBounds);
  win.on('blur', () => { ultimoBlur = Date.now(); });
  win.on('maximize', () => { ajustarView(); enviarEstado(); }); win.on('unmaximize', () => { ajustarView(); enviarEstado(); });
  // fechar = esconder (a conversa continua aberta para a próxima vez)
  win.on('close', e => { if (!E().app.__saindo) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; view = null; carregou = false; });
  wc.loadURL(SITE);
}
function enviarEstado() {
  if (!win || win.isDestroyed()) return;
  try { win.webContents.send('estado', { fixado, max: win.isMaximized(), titulo: view ? view.webContents.getTitle() : '', carregando: view ? view.webContents.isLoading() : false, podeVoltar: view ? view.webContents.navigationHistory.canGoBack() : false }); } catch (_) {}
}
function mostrar() {
  if (!win || win.isDestroyed()) criar();
  const w = win;
  if (w.isMinimized()) w.restore();
  w.setOpacity(1);
  // o Windows não deixa um programa de fundo roubar o foco: fica "por cima" um instante para aparecer na frente da NOVA
  w.setAlwaysOnTop(true, 'screen-saver'); w.show(); w.moveTop(); w.focus();
  setTimeout(() => { if (!w.isDestroyed()) { w.setAlwaysOnTop(fixado, 'floating'); w.focus(); } }, 700);
  enviarEstado();
}
// ações da barra (vêm da página da janela, pelo preload)
function acao(a) {
  if (!win || win.isDestroyed()) return;
  if (a === 'fechar') win.hide();
  else if (a === 'minimizar') win.minimize();
  else if (a === 'max') { win.isMaximized() ? win.unmaximize() : win.maximize(); }
  else if (a === 'fixar') { fixado = !fixado; win.setAlwaysOnTop(fixado, 'floating'); }
  else if (a === 'centro') { win.unmaximize(); win.setBounds(boundsPadrao()); }
  else if (a === 'esquerda' || a === 'direita') { const { screen } = E(); const wa = screen.getDisplayMatching(win.getBounds()).workArea; win.unmaximize(); const w = Math.round(wa.width / 2); win.setBounds({ x: a === 'esquerda' ? wa.x : wa.x + wa.width - w, y: wa.y, width: w, height: wa.height }); }
  else if (a === 'recarregar') view && view.webContents.reload();
  else if (a === 'voltar') view && view.webContents.navigationHistory.canGoBack() && view.webContents.navigationHistory.goBack();
  else if (a === 'nova') view && view.webContents.loadURL(SITE + 'new');
  enviarEstado();
}

async function claude_janela({ acao: ac = 'abrir', texto = '' } = {}) {
  ac = String(ac || 'abrir');
  if (ac === 'fechar') { if (win && !win.isDestroyed()) win.hide(); return { fechado: true }; }
  // alternar (botão ✦ do robô): se estava na frente agora há pouco, esconde; se estava atrás/escondida, traz para a frente
  if (ac === 'alternar' && win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && (win.isFocused() || Date.now() - ultimoBlur < 1500)) { win.hide(); return { fechado: true }; }
  mostrar();
  texto = String(texto || '').trim().slice(0, 8000);
  if (texto) {
    try { E().clipboard.writeText(texto); } catch (_) {}
    view.webContents.loadURL(SITE + 'new?q=' + encodeURIComponent(texto));
    return { aberto: true, texto_preenchido: true, copiado: true, instrucao: 'Abri o Claude numa conversa nova com o texto. Diga que ele confira e envie; se o texto não aparecer na caixa, é só colar (Ctrl+V), que eu já copiei.' };
  }
  return { aberto: true, instrucao: 'O Claude está aberto no meio da tela (dá para arrastar e redimensionar). Na primeira vez ele entra com a conta dele ali; a NOVA não vê a senha.' };
}
function iniciar(icone) {
  const { ipcMain, app } = E(); if (icone) ICONE = icone;
  app.on('before-quit', () => { app.__saindo = true; });
  ipcMain.on('claude-janela', (e, a) => { if (win && e.sender === win.webContents) acao(String(a)); });
}
function fechar() { try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {} }
const TOOLS = { claude_janela };
module.exports = { TOOLS, iniciar, fechar, _t: { hostOk, loginOk, uaChrome } };
