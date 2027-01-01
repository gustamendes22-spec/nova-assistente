// Processo principal da NOVA: fica na bandeja do Windows, liga o servidor local
// e abre a interface no Edge (ou Chrome) em modo aplicativo.
const { app, Tray, Menu, nativeImage, shell, dialog, globalShortcut, BrowserWindow, Notification, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { startServer } = require('./server');
const tools = require('./tools');

const PORT = 47811; // fixo: as configurações da interface ficam salvas por endereço
const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
// ao lado do relógio: cavalo branco na barra escura, preto na barra clara (um .ico com vários tamanhos: o Windows escolhe o nítido)
function iconeBandeja() {
  try {
    const i = process.platform === 'win32' && nativeImage.createFromPath(path.join(__dirname, '..', 'assets', nativeTheme.shouldUseDarkColorsForSystemIntegratedUI === false ? 'bandeja-clara.ico' : 'bandeja.ico'));
    if (i && !i.isEmpty()) return i;
  } catch (_) {}
  return nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });   // reserva: sem ícone a NOVA não pode deixar de abrir
}
let hudMain = false;
let hudCursorT = null, hudCapt = false;
let hudAplicado = 0;
let tray = null, srv = null, fallbackWin = null, notchWin = null, hudWin = null, notchHidden = false, fsHidden = false;
const extras = require('./extras');
const destaque = require('./destaque').criarDestaque({
  BrowserWindow, screen: () => require('electron').screen, url:() => srv.url,
  frente:() => ({ hwnd:fgHwnd, retangulo:hudDiag.janela_da_frente?.retangulo, cheia:fsHidden })
});

// Um único detector, mesmo quando o Edge/entalhe está fechado. A janela só existe se a opção estiver ligada.
let palmasWin;
function configurarPalmas(ligado) {
  if (!ligado) {
    if (palmasWin && !palmasWin.isDestroyed()) palmasWin.destroy();
    return;
  }
  if (!srv) return;
  if (palmasWin && !palmasWin.isDestroyed()) { palmasWin.webContents.reload(); return; }
  const win = new BrowserWindow({ show: false, skipTaskbar: true, webPreferences: {
    contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
    autoplayPolicy: 'no-user-gesture-required', partition: 'nova-palmas'
  } });
  palmasWin = win;
  const alvo = srv.url + 'nova-palmas-fundo.html';
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (ev, url) => { if (url !== alvo) ev.preventDefault(); });
  const sessao = win.webContents.session;
  sessao.setPermissionRequestHandler((wc, permission, callback, details) =>
    callback(wc === win.webContents && wc.getURL() === alvo && permission === 'media' &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'));
  sessao.setPermissionCheckHandler((wc, permission, origin, details) =>
    wc === win.webContents && wc.getURL() === alvo && permission === 'media' && details.mediaType === 'audio');
  win.on('closed', () => { if (palmasWin === win) palmasWin = null; });
  win.loadURL(alvo).catch(() => { if (!win.isDestroyed()) win.destroy(); });
}
/* ---------------- entalhe no topo da tela ---------------- */
// mini = alcinha recolhida (com o navegador na frente, para não cobrir as abas); small = pílula; big = painel aberto
const roboJanela = require('./robo-janela');
let notchEstado = 'small', notchX = null;   // notchX: posição enquanto ele arrasta (só vai para a config quando solta)
function notchLugar(estado) {
  const { screen } = require('electron'), d = screen.getPrimaryDisplay();
  return roboJanela.lugar(estado, d.bounds, notchX ?? tools.getConfig().entalheX, estado === 'nav' ? require('./navegador').dividirTela(d.workArea).painel : null);
}
function createNotch() {
  if (!srv || (notchWin && !notchWin.isDestroyed())) return;
  if (tools.getConfig().entalhe === false) return;
  notchWin = new BrowserWindow({ ...notchLugar('small').janela, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: true, show: false, backgroundColor: '#00000000',
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  notchSize('small');
  notchWin.setAlwaysOnTop(true, 'floating');
  notchWin.setVisibleOnAllWorkspaces(true);
  notchWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  notchWin.loadURL(srv.url + 'notch.html');
  notchWin.once('ready-to-show', () => { if (!notchHidden && !fsHidden) notchWin.showInactive(); });
  notchWin.webContents.on('did-finish-load', () => { notchSize('small'); const n = notchNav; notchNav = null; notchNavegador(n); });
  notchWin.on('closed', () => { notchWin = null; });
}

/* ---------------- popups do HUD (ações no canto direito, imagens espalhadas pela tela), por cima de tudo ---------------- */
function hudBounds() {
  const { screen } = require('electron');
  const wa = screen.getPrimaryDisplay().workArea;
  // ocupa a área de trabalho inteira (transparente e sem capturar o mouse): os avisos ficam no canto direito
  // e as imagens abrem em janelas grandes espalhadas pela tela
  return { x: wa.x, y: wa.y, width: wa.width, height: wa.height };
}
function createHud() {
  if (!srv || (hudWin && !hudWin.isDestroyed())) return;
  hudWin = new BrowserWindow({ ...hudBounds(), frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: false, show: false, backgroundColor: '#00000000',
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  hudWin.setAlwaysOnTop(true, 'floating');
  hudWin.setVisibleOnAllWorkspaces(true);
  hudWin.setIgnoreMouseEvents(true, { forward: true });
  hudWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  hudWin.loadURL(srv.url + 'hud-popups.html');
  hudWin.once('ready-to-show', () => { if (!fsHidden) hudWin.showInactive(); });
  hudWin.on('closed', () => { hudWin = null; clearInterval(hudCursorT); });
  // manda a posição do mouse para o HUD saber quando está sobre um botão (✕ etc.) e capturar o clique.
  // No Windows o repasse de mousemove (forward) para janelas transparentes falha às vezes; isto não depende dele.
  const { screen } = require('electron'); let ult = '', ocupado = 0, foraDesde = 0, ultConf = 0, hudVazio = false; hudAplicado = 0;
  clearInterval(hudCursorT);
  hudCursorT = setInterval(() => {
    if (!hudWin || hudWin.isDestroyed() || !hudWin.isVisible()) return;
    // Sem painel, não consultar o Windows a cada 35 ms. A mesma janela de 250 ms continua valendo.
    if (hudVazio && !hudCapt && Date.now() - ultConf < 250) return;
    const p = screen.getCursorScreenPoint(), b = hudWin.getBounds();
    const dentro = p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height;
    const k = dentro ? (p.x - b.x) + ',' + (p.y - b.y) : '-1,-1';
    if (k === ult && !dentro && !hudCapt) return;
    // parado dentro sem capturar: confere de novo só a cada ~250ms (algo pode ter aparecido sob o mouse)
    if (k === ult && !hudCapt && Date.now() - ultConf < 250) return;
    ult = k; hudMain = true; ultConf = Date.now();
    if (ocupado) {   // HUD travado: nunca deixa a tela inteira presa capturando o mouse
      if (Date.now() - ocupado > 1500) { ocupado = 0; hudDiag.erros.push('HUD sem resposta ' + new Date().toISOString()); hudDiag.erros = hudDiag.erros.slice(-5); if (hudCapt) hudAplicar(false, 'travado'); }
      return;
    }
    ocupado = Date.now();
    hudWin.webContents.executeJavaScript(`window.__cursor ? window.__cursor(${k}) : null`, false).then(r => {
      ocupado = 0;
      if (typeof r !== 'number' || !hudWin || hudWin.isDestroyed()) return;
      hudVazio = r === -1; const on = r === 1; hudDiag.ultimaResposta = { r, k, t: Date.now() };
      // só volta a deixar o clique passar depois de ~150ms fora do painel (não troca no meio de um clique)
      if (on) foraDesde = 0; else if (hudCapt) { if (!foraDesde) foraDesde = Date.now(); if (Date.now() - foraDesde < 150) return; }
      // reaplica o estado de vez em quando mesmo sem mudança: se o Windows "esquecer" (janela escondida/mostrada, troca de
      // tela cheia), o clique voltava a atravessar o aviso sem a NOVA perceber e nenhum botão respondia
      if (on === hudCapt && Date.now() - hudAplicado < 1000) return;
      hudAplicar(on, 'mouse');
    }).catch(() => { ocupado = 0; });
  }, 35);
}
// segura (ou solta) o clique no HUD, num lugar só (com diagnóstico do que aconteceu)
const hudDiag = { trocas: 0, ultimaTroca: null, ultimaResposta: null, erros: [] };
function hudAplicar(on, origem) {
  if (!hudWin || hudWin.isDestroyed()) return;
  hudCapt = on; hudAplicado = Date.now();
  // v2.40.1: NÃO mexe mais no foco (tornar focável e devolver o foco com Alt fazia o clique em outros programas
  // voltar para a janela anterior). Só segura ou solta o clique, como antes.
  try {
    if (on) hudWin.setIgnoreMouseEvents(false);
    else hudWin.setIgnoreMouseEvents(true, { forward: true });
  } catch (e) { hudDiag.erros.push(String(e.message).slice(0, 120)); hudDiag.erros = hudDiag.erros.slice(-5); }
  hudDiag.trocas++; hudDiag.ultimaTroca = { on, origem, t: new Date().toISOString() };
  try { const { screen } = require('electron'); const p = screen.getCursorScreenPoint(); (hudDiag.historico ||= []).push({ on, origem, mouse: p.x + ',' + p.y, t: new Date().toISOString().slice(11, 23) }); hudDiag.historico = hudDiag.historico.slice(-14); } catch (_) {}
}
// ALERTA FALADO PELO ROBÔ (v2.54.3): com o cérebro fechado/bloqueado ninguém falava o aviso da zona azul.
// O robô (entalhe) toca um alarme e fala "Alerta zona azul!" com a voz do Windows; se o robô não responder,
// fala pelo próprio Windows (System.Speech). Com o cérebro aberto, ele mesmo fala (sem voz dupla).
function alertaRobo(texto) {
  if (tools.cerebroOuvindo()) return 'cerebro';
  const t = 'Atenção! Alerta da zona azul. ' + String(texto || '').replace(/^ATENÇÃO:\s*/i, '').replace(/\s+/g, ' ').slice(0, 300);
  const pelaVozDoWindows = () => {
    if (process.platform !== 'win32') return;
    const frase = t.replace(/'/g, "''");
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Volume = 100; try { $vs = @($s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'pt-BR' }); $v = $null; foreach ($n in 'Natural','Francisca','Thalita','Antonio','Heloisa','Daniel') { $v = $vs | Where-Object { $_.VoiceInfo.Name -match $n } | Select-Object -First 1; if ($v) { break } }; if (-not $v) { $v = $vs | Select-Object -First 1 }; if ($v) { $s.SelectVoice($v.VoiceInfo.Name) } } catch {}; $s.Rate = 0; [console]::beep(660,200); [console]::beep(880,200); [console]::beep(1100,260); $s.Speak('${frase}')`;
    try { require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 60000 }, () => {}); } catch (_) {}
  };
  if (!notchWin || notchWin.isDestroyed()) { pelaVozDoWindows(); return 'windows'; }
  Promise.race([notchWin.webContents.executeJavaScript(`window.__novaAlertaFalar ? window.__novaAlertaFalar(${JSON.stringify(t)}) : false`, true), new Promise(r => setTimeout(() => r(false), 3000))])
    .then(ok => { if (!ok) pelaVozDoWindows(); }).catch(() => pelaVozDoWindows());
  return 'robo';
}
const IS_WIN_HUD = process.platform === 'win32';
async function hudDiagnostico() {
  const { screen } = require('electron');
  const p = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(p);
  let pagina = null;
  try { pagina = await Promise.race([hudWin.webContents.executeJavaScript('window.__hudEstado ? window.__hudEstado() : null', false), new Promise(r => setTimeout(() => r('sem resposta em 2s'), 2000))]); } catch (e) { pagina = 'erro: ' + e.message; }
  return { visivel: !!(hudWin && !hudWin.isDestroyed() && hudWin.isVisible()), capturando: hudCapt, focavel: hudWin && !hudWin.isDestroyed() ? hudWin.isFocusable() : null, focada: hudWin && !hudWin.isDestroyed() ? hudWin.isFocused() : null,
    tela_cheia_escondida: fsHidden, janela: hudWin && !hudWin.isDestroyed() ? hudWin.getBounds() : null, mouse: p, monitor: { bounds: d.bounds, area: d.workArea, escala: d.scaleFactor }, ...hudDiag, pagina };
}
/* ---------- AVISOS EM JANELA PRÓPRIA (v2.56.1) ----------
   O diagnóstico do Gustavo mostrou: mouse em cima do "Ok, entendi", camada transparente capturando o mouse
   e nenhum clique chegando na página. Lembretes e zona azul agora vão para uma janela comum (opaca, sem moldura,
   por cima das outras, sem roubar o foco ao aparecer), que sempre recebe o clique. Some sozinha sem avisos. */
let avisoWin = null, avisoPronto = false; const avisoFila = [];
function avisoBounds(h) {
  const { screen } = require('electron'); const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.min(560, wa.width - 40), hh = Math.max(120, Math.min(+h || 200, wa.height - 80));
  return { x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + wa.height * 0.14), width: w, height: hh };
}
function avisoCriar() {
  if (avisoWin && !avisoWin.isDestroyed()) return avisoWin;
  avisoPronto = false;
  avisoWin = new BrowserWindow({ ...avisoBounds(200), frame: false, transparent: false, backgroundColor: '#000000', resizable: false, movable: true, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, show: false, focusable: true, icon: ICON, webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  avisoWin.setAlwaysOnTop(true, 'screen-saver');
  avisoWin.setVisibleOnAllWorkspaces(true);
  avisoWin.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // a página avisa pelo título: "h:<altura>" (ajusta o tamanho) ou "vazio" (esconde)
  avisoWin.on('page-title-updated', (e, t) => {
    e.preventDefault(); if (!avisoWin || avisoWin.isDestroyed()) return;
    const m = /^h:(\d+)/.exec(t);
    if (m) { const b = avisoBounds(+m[1]), a = avisoWin.getBounds(); avisoWin.setBounds({ x: a.x, y: a.y, width: b.width, height: b.height }); if (!avisoWin.isVisible()) avisoWin.showInactive(); }
    else if (/^vazio/.test(t)) avisoWin.hide();
  });
  avisoWin.webContents.on('did-finish-load', () => { avisoPronto = true; const f = avisoFila.splice(0); for (const it of f) avisoMandar(it); });
  avisoWin.on('closed', () => { avisoWin = null; avisoPronto = false; });
  avisoWin.loadURL(srv.url + 'aviso.html');
  return avisoWin;
}
// só repassa à janela já aberta (atualizar/fechar lista não cria janela nova)
function avisoLista(it) { if (avisoWin && !avisoWin.isDestroyed() && avisoPronto) avisoMandar(it); }
function avisoMandar(it) { avisoWin.webContents.executeJavaScript(`window.__avisoAdd && window.__avisoAdd(${JSON.stringify(it)})`, true).catch(() => {}); }
function aviso(it) {
  if (!srv || fsHidden) return false;   // tela cheia (jogo, vídeo): fica com o comportamento antigo
  avisoCriar();
  if (avisoPronto) avisoMandar(it); else avisoFila.push(it);
  return true;
}
function avisoFechar(id) { if (avisoWin && !avisoWin.isDestroyed() && avisoPronto && id) avisoWin.webContents.executeJavaScript(`window.__avisoTira && window.__avisoTira(${JSON.stringify(String(id))})`, true).catch(() => {}); }
async function avisoLimpar() { if (!avisoWin || avisoWin.isDestroyed() || !avisoPronto) return 0; const n = await avisoWin.webContents.executeJavaScript('window.__avisoLimpa ? window.__avisoLimpa() : 0', true).catch(() => 0); try { avisoWin.hide(); } catch (_) {} return n; }
async function hudFecharAvisos() {
  if (!hudWin || hudWin.isDestroyed()) return { fechados: await avisoLimpar() };
  const n = await hudWin.webContents.executeJavaScript('window.__hudFecharTudo ? window.__hudFecharTudo() : 0', false).catch(() => 0);
  hudAplicar(false, 'fechar avisos');
  const n2 = await avisoLimpar();
  return { fechados: n + n2 };
}
/* barra rápida (src/barra-rapida.js): janela preta por cima de tudo, aberta pelo atalho e fechada ao sair dela */
let barraWin = null, barraPronta = false, barraAtalho = '', barraFora = false;
const barraLugar = h => { const { screen } = require('electron'), wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, w = Math.min(760, wa.width - 40); return { x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + wa.height * .17), width: w, height: Math.max(85, Math.min(Math.round(h || 430), Math.round(wa.height * .78))) }; };
function barraCriar() {
  if (barraWin && !barraWin.isDestroyed()) return barraWin;
  barraPronta = false;
  barraWin = new BrowserWindow({ ...barraLugar(), frame: false, transparent: false, backgroundColor: '#000000', resizable: false, movable: true, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, show: false, focusable: true, icon: ICON,
    title: 'NOVA barra', webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  barraWin.setAlwaysOnTop(true, 'screen-saver');
  barraWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  barraWin.on('page-title-updated', (e, t) => {   // a página avisa pelo título: "h:<altura>" ou "fecha"
    e.preventDefault(); if (!barraWin || barraWin.isDestroyed()) return; const m = /^h:(\d+)/.exec(t);
    if (m) { const a = barraWin.getBounds(), b = barraLugar(+m[1]); if (a.height !== b.height) barraWin.setBounds({ x: a.x, y: a.y, width: a.width, height: b.height }); } else if (/^fecha/.test(t)) barraFechar();
  });
  barraWin.webContents.on('did-finish-load', () => { barraPronta = true; });
  barraWin.on('blur', () => { if (barraWin && !barraWin.isDestroyed()) barraWin.hide(); });
  barraWin.on('closed', () => { barraWin = null; barraPronta = false; });
  barraWin.loadURL(srv.url + 'barra.html');
  return barraWin;
}
const barraFechar = () => { if (!barraWin || barraWin.isDestroyed()) return; if (process.platform === 'win32') barraWin.minimize(); barraWin.hide(); };   // minimizar antes: só assim o Windows devolve a frente ao programa em que ele estava
function barraAbrir() {
  if (barraWin && !barraWin.isDestroyed() && barraWin.isVisible()) return barraWin.webContents.executeJavaScript('window.__barraFala && window.__barraFala()', true).catch(() => {});   // o mesmo atalho, com ela aberta: falar
  if (require('./security').isLocked()) return openUI();
  barraCriar(); const vai = () => { if (!barraWin || barraWin.isDestroyed()) return; if (barraWin.isMinimized()) barraWin.restore(); barraWin.setBounds(barraLugar(430)); barraWin.show(); barraWin.focus(); barraWin.webContents.focus(); barraWin.webContents.executeJavaScript('window.__barraAbre && window.__barraAbre()', true).catch(() => {}); };
  if (barraPronta) vai(); else barraWin.webContents.once('did-finish-load', vai);
}
// liga o atalho escolhido; no Excel ele fica com o Excel (Ctrl + Espaço escolhe a coluna lá). Devolve false se outro programa já usa
function barraLigar() {
  const c = require('./barra-rapida').config(); if (barraAtalho) { globalShortcut.unregister(barraAtalho); barraAtalho = ''; } if (!c.ligada) return true;
  if (barraFora && c.atalho === 'Control+Space') return true;
  let ok = false; try { ok = globalShortcut.register(c.atalho, barraAbrir); } catch (_) {} if (ok) barraAtalho = c.atalho; return ok;
}
function barraFrente(proc) { const f = /^excel$/i.test(String(proc || '').trim()); if (f !== barraFora) { barraFora = f; barraLigar(); } }
function hudShow() { if (!hudWin || hudWin.isDestroyed()) createHud(); else if (!fsHidden && !hudWin.isVisible()) { hudWin.showInactive(); hudAplicar(false, 'mostrar'); } }
function hudMouse(capturar, forcar) { if (hudWin && !hudWin.isDestroyed() && (!hudMain || forcar)) hudAplicar(!!capturar, forcar ? 'pagina' : 'pagina-sem-main'); }
function notchSize(estado) {
  notchEstado = roboJanela.estadoDe(estado);
  if (notchWin && !notchWin.isDestroyed()) return roboJanela.aplicar(notchWin, notchLugar(notchEstado));   // a página põe o conteúdo neste lugar da janela
}
// arrastar o entalhe para os lados (dx em pixels desde o último movimento); "centro" volta para o meio
function notchMove(dx, fim, centro) {
  if (!notchWin || notchWin.isDestroyed()) return { ok: false };
  const { screen } = require('electron'), t = tools.getConfig();
  const x = centro ? 0.5 : roboJanela.arrastar(notchEstado, screen.getPrimaryDisplay().bounds, notchX ?? t.entalheX, dx);
  notchX = fim || centro ? null : x;
  if (fim || centro) { t.entalheX = Math.round(x * 1000) / 1000; tools.saveConfig(); }
  return { ok: true, x, caixa: roboJanela.aplicar(notchWin, notchLugar(notchEstado)) };
}
// com o navegador na frente, o entalhe vira uma alcinha fina (não atrapalha abrir abas); passar o mouse mostra de novo
let notchNav = false;
let fgHwnd = null;   // janela que está na frente agora (identificador do Windows) ou 'nova'
function notchNavegador(on) {
  if (tools.getConfig().entalheRecolherNavegador === false) on = false;
  if (on === notchNav) return; notchNav = on;
  if (notchWin && !notchWin.isDestroyed()) notchWin.webContents.executeJavaScript(`window.__recolher && window.__recolher(${on})`, false).catch(() => {});
}
// sai da frente enquanto a NOVA mexe num programa que pode estar embaixo dele; não muda a escolha dele de mostrar ou esconder
function notchVez(on) { if (!notchWin || notchHidden || fsHidden) return; if (on) notchWin.showInactive(); else if (!/^(?:small|faixa|mini)$/.test(notchEstado)) notchWin.hide(); }   // a barrinha não atrapalha: só o painel aberto sai
function notchShow(show) {
  notchHidden = !show;
  const t = tools.getConfig(); t.entalhe = !!show; tools.saveConfig();
  if (show) { if (!notchWin) createNotch(); else if (!fsHidden) notchWin.showInactive(); }
  else if (notchWin) notchWin.hide();
  if (tray) buildMenu();
}
// some sozinho quando um jogo ou vídeo está em tela cheia. A área de trabalho (Progman/WorkerW) e a barra de tarefas também não contam. Janela MAXIMIZADA não conta: com a barra de tarefas oculta ela cobre
// a tela inteira (inclusive apps sem barra de título nativa, como navegadores e o Claude), mas o Windows a marca como maximizada
// (IsZoomed); tela cheia de verdade (jogo, vídeo, F11) não é maximizada
function watchFullscreen() {
  if (process.platform !== 'win32') return;
  const ps = `Add-Type @'
using System; using System.Runtime.InteropServices;
public class NovaFs { [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Ri,B; }
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern IntPtr GetShellWindow();
 [DllImport("user32.dll")] public static extern IntPtr GetDesktopWindow();
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }
'@
$ultPid=0; $ultNome=''
while($true){ $h=[NovaFs]::GetForegroundWindow(); $r=New-Object NovaFs+R; $fs=$false; $nv=$false; $br=$false; $mx=$false; $cls=''
 if($h -ne [IntPtr]::Zero -and $h -ne [NovaFs]::GetShellWindow() -and $h -ne [NovaFs]::GetDesktopWindow() -and [NovaFs]::GetWindowRect($h,[ref]$r)){
  $tt=New-Object System.Text.StringBuilder 256; [void][NovaFs]::GetWindowText($h,$tt,256); $nv=$tt.ToString().Contains('Assistente de voz')
  [uint32]$fp=0; [void][NovaFs]::GetWindowThreadProcessId($h,[ref]$fp); if($fp -ne $ultPid){ $ultPid=$fp; $ultNome=''; try{ $ultNome=(Get-Process -Id $fp -ErrorAction Stop).ProcessName }catch{} }
  $br = (-not $nv) -and ($ultNome -match '^(chrome|msedge|firefox|brave|opera|opera_gx|vivaldi|arc|zen|librewolf|waterfox)$')
  $w=[NovaFs]::GetSystemMetrics(0); $hh=[NovaFs]::GetSystemMetrics(1); $mx=[NovaFs]::IsZoomed($h); $cb=New-Object System.Text.StringBuilder 128; [void][NovaFs]::GetClassName($h,$cb,128); $cls=$cb.ToString(); $sh=($cls -match '^(Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd)$'); if(-not $nv -and -not $mx -and -not $sh -and $r.L -le 0 -and $r.T -le 0 -and $r.Ri -ge $w -and $r.B -ge $hh){ $fs=$true } }
 $tb=''; if($h -ne [IntPtr]::Zero){ $t3=New-Object System.Text.StringBuilder 300; [void][NovaFs]::GetWindowText($h,$t3,300); $tb=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t3.ToString())) }
 $st= if($fs){'FS'}elseif($nv){'NV'}elseif($br){'BR'}else{'NO'}; [uint32]$fp2=0; if($h -ne [IntPtr]::Zero){ [void][NovaFs]::GetWindowThreadProcessId($h,[ref]$fp2) }
 "$st|$([int64]$h)|$fp2|$cls|$($r.L),$($r.T),$($r.Ri),$($r.B)|$mx|$ultNome|$tb"; Start-Sleep -Milliseconds 700 }`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
  let buf = '';
  child.stdout.on('data', d => {
    buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop();
    const last = lines.filter(Boolean).pop(); if (!last) return;
    const [st, hwnd, dpid, cls, ret, mx, proc, tb] = last.trim().split('|'), fs2 = st === 'FS', nv = st === 'NV';
    hudDiag.janela_da_frente = { estado: st, classe: cls, retangulo: ret, maximizada: mx, processo: proc };
    // janela da frente (para os avisos do HUD ficarem só no programa em que foram pedidos). As janelas da própria NOVA
    // (entalhe, avisos) não contam: clicar nelas não esconde nada
    const fgNovo = nv ? 'nova' : hwnd;
    if (hwnd && +dpid !== process.pid && hwnd !== '0' && fgNovo !== fgHwnd) {
      fgHwnd = fgNovo;
      if (hudWin && !hudWin.isDestroyed()) hudWin.webContents.executeJavaScript(`window.__primeiroPlano && window.__primeiroPlano(${JSON.stringify(fgHwnd)})`, false).catch(() => {});
    }
    if (+dpid !== process.pid) { barraFrente(proc); if (!nv && !/^(Shell_|Progman|WorkerW|XamlExplorerHostIsland|Windows\.UI\.Core)/.test(cls)) try { require('./situacao').passou({ hwnd, programa: proc, titulo: Buffer.from(tb || '', 'base64').toString('utf8') }); } catch (_) {} }
    destaque.conferir(fgNovo, ret);
    notchNavegador(st === 'BR');
    // a tela principal da NOVA já mostra o status: o entalhe some enquanto ela está na frente
    if (notchWin && !notchWin.isDestroyed() && !notchHidden) { const esconder = fs2 || nv; if (esconder && notchWin.isVisible()) notchWin.hide(); else if (!esconder && !notchWin.isVisible()) notchWin.showInactive(); }
    if (fs2 !== fsHidden) {
      fsHidden = fs2;
      if (hudWin && !hudWin.isDestroyed()) { if (fsHidden) hudWin.hide(); else hudWin.showInactive(); hudAplicar(false, 'tela cheia'); }
    }
  });
  child.on('error', () => {});
  app.on('will-quit', () => { try { child.kill(); } catch (_) {} });
}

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

/* ---------------- janela principal: visível ou escondida (só o entalhe) ---------------- */
const WIN_TITLE = 'Assistente de voz';
const WINCTL_PS = `Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public class NovaW { public delegate bool EP(IntPtr h, IntPtr p);
 [DllImport("user32.dll")] public static extern bool EnumWindows(EP f, IntPtr p);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
 [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
 [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Ri,B; }
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
 public static bool Full(IntPtr h){ R r; if(!GetWindowRect(h,out r)) return false; return (r.Ri-r.L)>=GetSystemMetrics(0) && (r.B-r.T)>=GetSystemMetrics(1); }
 public static List<IntPtr> Find(string t){ var l=new List<IntPtr>(); EnumWindows((h,p)=>{ var s=new StringBuilder(512); GetWindowText(h,s,512); var c=new StringBuilder(256); GetClassName(h,c,256);
   if(s.ToString().Contains(t) && c.ToString().StartsWith("Chrome_WidgetWin")) l.Add(h); return true; }, IntPtr.Zero); return l; } }
'@
if($env:NOVA_A -eq 'focushwnd'){ $h=[IntPtr][int64]$env:NOVA_HW; [NovaW]::keybd_event(0x12,0,0,[UIntPtr]::Zero); [NovaW]::keybd_event(0x12,0,2,[UIntPtr]::Zero); [void][NovaW]::SetForegroundWindow($h); "N=1"; exit }
$l=[NovaW]::Find($env:NOVA_T); $n=0
if(@('f11','f11t','isfull','close','focus') -contains $env:NOVA_A){ $v=@($l | Where-Object { [NovaW]::IsWindowVisible($_) }); if($v.Count -gt 0){ $l=@($v[0]) } elseif($l.Count -gt 0){ $l=@($l[0]) } }
foreach($h in $l){ $n++
 if($env:NOVA_A -eq 'hide'){ [void][NovaW]::ShowWindow($h,0) }
 elseif($env:NOVA_A -eq 'isfull'){ if([NovaW]::Full($h)){ "FULL=1" } else { "FULL=0" } }
 elseif($env:NOVA_A -eq 'focus'){ if([NovaW]::IsWindowVisible($h)){ [NovaW]::keybd_event(0x12,0,0,[UIntPtr]::Zero); [NovaW]::keybd_event(0x12,0,2,[UIntPtr]::Zero); [void][NovaW]::SetForegroundWindow($h) } }
 elseif($env:NOVA_A -eq 'close'){ [void][NovaW]::PostMessage($h,0x0010,[IntPtr]::Zero,[IntPtr]::Zero) }
 elseif($env:NOVA_A -like 'f11*'){
   if($env:NOVA_A -eq 'f11' -and [NovaW]::Full($h)){ [void][NovaW]::ShowWindow($h,5); [void][NovaW]::SetForegroundWindow($h); "F11=ja" }
   else { [void][NovaW]::ShowWindow($h,5); [NovaW]::keybd_event(0x12,0,0,[UIntPtr]::Zero); [NovaW]::keybd_event(0x12,0,2,[UIntPtr]::Zero); [void][NovaW]::SetForegroundWindow($h); Start-Sleep -Milliseconds 250
     if([NovaW]::GetForegroundWindow() -eq $h){ [NovaW]::keybd_event(0x7A,0,0,[UIntPtr]::Zero); [NovaW]::keybd_event(0x7A,0,2,[UIntPtr]::Zero); Start-Sleep -Milliseconds 700; if([NovaW]::Full($h)){ "F11=ok" } else { "F11=enviado" } } else { "F11=sem-foco" } } }
 elseif($env:NOVA_A -eq 'show'){ [void][NovaW]::ShowWindow($h,5)
   if(-not [NovaW]::Full($h)){ [void][NovaW]::ShowWindow($h,9); [void][NovaW]::SetWindowPos($h,[IntPtr]::Zero,[int]$env:NOVA_X,[int]$env:NOVA_Y,[int]$env:NOVA_W,[int]$env:NOVA_H,0x0040) }
   [void][NovaW]::SetForegroundWindow($h) } }
"N=$n"`;
function winctl(action) { return winctlOut(action).then(o => +((o.match(/N=(\d+)/) || [])[1] || 0)); }
function winctlOut(action, extra) {
  return new Promise(res => {
    if (process.platform !== 'win32') return res('');
    const { screen } = require('electron');
    const wa = screen.getPrimaryDisplay().workArea;
    const w = Math.min(1400, wa.width - 40), h = Math.min(860, wa.height - 40);
    const env = { ...process.env, ...(extra || {}), NOVA_T: WIN_TITLE, NOVA_A: action, NOVA_X: String(wa.x + Math.round((wa.width - w) / 2)), NOVA_Y: String(wa.y + Math.round((wa.height - h) / 2)), NOVA_W: String(w), NOVA_H: String(h) };
    const enc = Buffer.from(WINCTL_PS, 'utf16le').toString('base64');
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', enc], { windowsHide: true, env, timeout: 15000 }, (e, out) => {
      res(String(out || ''));
    });
  });
}
const BROWSER_FLAGS = ['--no-first-run', '--no-default-browser-check', '--disable-features=Translate,IntensiveWakeUpThrottling', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'];
let spawningUntil = 0, hideLoopId = 0;
function spawnBrain(hidden) {
  const browser = findBrowser(); if (!browser) return false;
  if (Date.now() < spawningUntil) return true;
  spawningUntil = Date.now() + 20000;
  const profile = path.join(app.getPath('userData'), 'janela');
  const full = !hidden && tools.getConfig().telaCheia === true;
  const args = [`--app=${srv.url}${hidden ? '?fundo=1' : ''}`, `--user-data-dir=${profile}`, ...BROWSER_FLAGS,
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',   // canal local só para a NOVA controlar a própria janela (tela cheia)
    ...(hidden ? ['--window-position=-32000,-32000', '--window-size=1000,700'] : ['--window-size=1400,860']), ...(full ? ['--start-fullscreen'] : [])];
  const child = spawn(browser, args, { detached: true, stdio: 'ignore' });
  child.on('error', e => log('erro ao abrir navegador: ' + e.message));
  child.unref();
  if (hidden) { // assim que a janela aparecer (fora da tela), esconde de vez
    let tries = 0; const my = ++hideLoopId;
    const loop = async () => { if (++tries > 15 || my !== hideLoopId) return; const n = await winctl('hide'); if (!n) setTimeout(loop, 1000); };
    setTimeout(loop, 1200);
  }
  return true;
}
// modo robô: "Falar" / Ctrl+Alt+Espaço liga o Live no próprio robô (a NOVA completa continua fechada)
function roboOuvir() {
  if (notchHidden) notchShow(true);
  if (!notchWin) { createNotch(); setTimeout(roboOuvir, 1500); return; }
  notchWin.webContents.executeJavaScript('window.__roboLive && window.__roboLive()', true).catch(() => {});
}
// NOVA rodando escondida, só com o entalhe (ouvindo "Nova …")
function wakeBrain() {
  if (!srv || extras.brainAlive()) return;
  if (!spawnBrain(true)) openUI();
}
// tela cheia pelo próprio navegador (sem simular tecla): Browser.setWindowBounds via canal de depuração local
function cdpFullscreen(on = true) {
  return new Promise(res => {
    let ws, done = false, id = 0; const pend = {};
    const end = v => { if (done) return; done = true; try { ws && ws.close(); } catch (_) {} res(v); };
    setTimeout(() => end(false), 6000);
    try {
      const f = fs.readFileSync(path.join(app.getPath('userData'), 'janela', 'DevToolsActivePort'), 'utf8').split(/\r?\n/);
      const port = +f[0], wpath = f[1]; if (!port || !wpath) return end(false);
      ws = new WebSocket(`ws://127.0.0.1:${port}${wpath}`);
      const call = (method, params = {}) => new Promise((ok, ko) => { const i = ++id; pend[i] = { ok, ko }; ws.send(JSON.stringify({ id: i, method, params })); });
      ws.onmessage = ev => { try { const m = JSON.parse(ev.data); const p = pend[m.id]; if (p) { delete pend[m.id]; m.error ? p.ko(new Error(m.error.message)) : p.ok(m.result); } } catch (_) {} };
      ws.onerror = () => end(false);
      ws.onopen = async () => {
        try {
          const { targetInfos } = await call('Target.getTargets');
          const t = targetInfos.find(x => x.type === 'page' && srv && x.url.startsWith(srv.url)) || targetInfos.find(x => x.type === 'page');
          if (!t) return end(false);
          const { windowId, bounds } = await call('Browser.getWindowForTarget', { targetId: t.targetId });
          const want = on ? 'fullscreen' : 'normal';
          if (bounds.windowState !== want) {
            if (bounds.windowState === 'minimized' || (on && bounds.windowState !== 'normal')) await call('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
            await call('Browser.setWindowBounds', { windowId, bounds: { windowState: want } });
          }
          end(true);
        } catch (e) { log('tela cheia (cdp): ' + e.message); end(false); }
      };
    } catch (_) { end(false); }
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function isFullOS() { return /FULL=1/.test(await winctlOut('isfull')); }
let brainRestarted = false;
// janela antiga (sem o canal de controle): fecha e abre de novo já em tela cheia — uma vez por sessão
async function restartBrainFull() {
  brainRestarted = true; log('tela cheia: reabrindo a janela da NOVA em tela cheia');
  await winctlOut('close');
  for (let i = 0; i < 20 && extras.brainAlive(); i++) await sleep(300);
  await sleep(800);
  spawningUntil = 0; hideLoopId++;
  spawnBrain(false);
}
async function fullBrain(alternar) {
  if (alternar) { const o = await winctlOut('f11t'); return { n: +((o.match(/N=(\d+)/) || [])[1] || 0), estado: (o.match(/F11=([a-z-]+)/) || [])[1] || '' }; }
  if (await isFullOS()) return { n: 1, estado: 'ja' };
  const cdp = await cdpFullscreen(true);
  if (cdp) { await sleep(700); if (await isFullOS()) { log('tela cheia: ok (navegador)'); return { n: 1, estado: 'ok' }; } }
  if (!cdp && !brainRestarted && process.platform === 'win32') { restartBrainFull(); return { n: 1, estado: 'reiniciando' }; }
  const o = await winctlOut('f11'); await sleep(300);
  const full = await isFullOS();
  const est = full ? 'ok' : (cdp ? 'navegador-recusou' : 'sem-canal') + '/' + ((o.match(/F11=([a-z-]+)/) || [])[1] || 'sem-janela');
  log('tela cheia: ' + est);
  return { n: +((o.match(/N=(\d+)/) || [])[1] || 0), estado: est };
}
async function hideBrain() { try { await extras.TOOLS.ui_comando({ cmd: 'preboot' }); } catch (_) {} return winctl('hide'); }
async function openUI() {
  if (!srv) return;
  if (tools.getConfig().telaCheia === true) setTimeout(() => { if (extras.brainAlive()) cdpFullscreen(true); }, 700);
  hideLoopId++; // cancela o "esconder" de uma abertura em segundo plano
  if (extras.brainAlive() || Date.now() < spawningUntil) {
    if (extras.brainAlive()) { try { await extras.TOOLS.ui_comando({ cmd: 'boot' }); } catch (_) {} }   // tela de inicialização
    const n = await winctl('show');
    if (n) return;
    if (Date.now() < spawningUntil) { setTimeout(() => winctl('show'), 2500); return; }
  }
  if (spawnBrain(false)) return;
  // Sem Edge/Chrome: abre numa janela própria (a voz pode não funcionar aqui)
  if (fallbackWin && !fallbackWin.isDestroyed()) { fallbackWin.show(); fallbackWin.focus(); return; }
  fallbackWin = new BrowserWindow({ width: 1400, height: 860, icon: ICON, backgroundColor: '#020814', autoHideMenuBar: true });
  fallbackWin.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
  fallbackWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  fallbackWin.loadURL(srv.url);
}

// a janela do Windows para escolher uma pasta, por cima da tela da NOVA (que é do navegador)
async function escolherPasta() {
  const pai = new BrowserWindow({ width: 1, height: 1, center: true, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, show: false }); pai.setOpacity(0); pai.show(); pai.focus();
  try { const r = await dialog.showOpenDialog(pai, { title: 'Escolha a pasta', buttonLabel: 'Usar esta pasta', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0]; } finally { pai.destroy(); }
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
    { label: 'Robô sozinho (a NOVA completa só abre quando você pedir)', type: 'checkbox', checked: require('./robo').modoRobo(),
      click: item => { tools.getConfig().modoRobo = item.checked; tools.saveConfig(); if (!item.checked && tools.getConfig().entalhe !== false) wakeBrain(); } },
    { label: 'Mostrar entalhe no topo da tela', type: 'checkbox', checked: tools.getConfig().entalhe !== false, click: item => notchShow(item.checked) },
    { label: 'Recolher o entalhe com o navegador na frente', type: 'checkbox', checked: tools.getConfig().entalheRecolherNavegador !== false, click: item => { tools.getConfig().entalheRecolherNavegador = item.checked; tools.saveConfig(); if (!item.checked) notchNavegador(false); } },
    { label: 'Entalhe de volta ao centro', click: () => notchMove(0, true, true) },
    { label: 'Iniciar junto com o Windows', type: 'checkbox', checked: login.openAtLogin,
      click: item => { app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--hidden'] }); } },
    { label: 'Fechar os avisos da tela', click: () => hudFecharAvisos() },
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

if (process.platform === 'win32') { try { app.setAppUserModelId('com.gustamendes.nova'); } catch (_) {} }
app.whenReady().then(async () => {
  if (!gotLock) return;
  tools.loadConfig(path.join(app.getPath('userData'), 'config.json'));
  require('./security').init();
  tools.setHooks({ notify, checkUpdates: m => checkUpdates(m), version: app.getVersion(), hud: it => { try { require('./robo').notarAlarme(it); } catch (_) {} return extras.TOOLS.hud_popup(it).catch(() => {}); } });
  if (tools.avisoConfig()) { log('config: ' + tools.avisoConfig()); setTimeout(() => { const av = tools.avisoConfig(); if (av) extras.TOOLS.hud_popup({ id: 'config-aviso', tipo: 'lembrete', quando: 'CONFIGURAÇÕES', texto: av, semAdiar: true }).catch(() => {}); }, 20000); }
  tools.startScheduler();
  try {
    srv = await startServer({ port: PORT, onLog: log, version: app.getVersion() });
    try { require('./navegador').setBase(srv.url);
      require('./navegador').setAvisarRobo(() => {
        if (notchWin && !notchWin.isDestroyed()) notchWin.webContents.executeJavaScript('window.__navRobo?.atualizar()').catch(() => {});
      }); } catch (_) {}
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

  tray = new Tray(iconeBandeja());
  nativeTheme.on('updated', () => { try { tray.setImage(iconeBandeja()); } catch (_) {} });
  tray.setToolTip('NOVA — Ctrl+Alt+N abre · Ctrl+Alt+Espaço fala · Ctrl+Alt+H mostra/esconde o entalhe');
  tray.on('click', openUI);
  buildMenu();

  globalShortcut.register('Control+Alt+N', openUI);
  globalShortcut.register('Control+Alt+Space', () => extras.TOOLS.ui_comando({ cmd: 'ouvir' }));
  globalShortcut.register('Control+Alt+H', () => notchShow(notchHidden));
  // Ctrl+Alt+X fecha os avisos da tela (saída garantida quando o clique não chega no aviso)
  try { globalShortcut.register('Control+Alt+X', () => { hudFecharAvisos().catch(() => {}); }); } catch (_) {}
  tools.TOOLS.tela_destacar = destaque.destacar;
  tools.TOOLS.tela_limpar_destaque = destaque.limpar;
  extras.setHooks({ aviso, avisoFechar, avisoLista, foreground: () => fgHwnd, openUI, wakeBrain, hideBrain, fullBrain, notchSize, notchMove, notchShow, notchVez, hudShow, hudMouse, hudDiagnostico, hudFecharAvisos, isFullscreen: () => fsHidden, roboOuvir, palmas: configurarPalmas });
  const { calavel } = require('./robo-extras');   // avisos que uma regra pode segurar
  // barra rápida: Ctrl + Espaço por cima de qualquer programa
  const barraRapida = require('./barra-rapida');
  const noRobo = t => { if (!notchWin) createNotch(); notchWin.webContents.executeJavaScript(`window.__pedirRobo && window.__pedirRobo(${JSON.stringify(String(t))})`, true).catch(() => {}); };
  barraRapida.setHooks({ pedir: noRobo, copiar: t => { const el = require('electron'); el.clipboard.writeText(String(t)); try { require('./robo-extras').marcarCopiaNova(String(t)); } catch (_) {} }, atalho: barraLigar });
  require('./aviso-robo').setHooks({ mudou: () => { if (notchWin && !notchWin.isDestroyed()) notchWin.webContents.executeJavaScript('window.roboEstado && roboEstado()', false).catch(() => {}); } });
  // regras, espaços de trabalho e comandos (tela Automação)
  require('./espacos').setHooks({ openUI });
  require('./comandos').setHooks({ escolher: escolherPasta });
  const regras = require('./regras'); regras.setHooks({ ocioso: () => { try { return require('electron').powerMonitor.getSystemIdleTime(); } catch (_) { return 0; } }, cheia: () => fsHidden }); regras.start();
  app.on('will-quit', () => { try { regras.stop(); require('./imagens').fechar(); } catch (_) {} });
  if (!barraLigar()) setTimeout(() => notify('NOVA', `Outro programa já usa ${barraRapida.nomeAtalho()}, então a barra rápida não abre por ele. Troque o atalho em Automação.`), 15000);
  setTimeout(() => { try { barraCriar(); barraRapida.reler(); } catch (_) {} }, 9000);   // pronta antes do primeiro uso
  // v1.7: diário de atividade + rotinas; Telegram
  const activity = require('./activity');
  activity.setFire((r, motivo) => extras.TOOLS.ui_comando({ cmd: 'rotina', dados: { ...r, motivo } }));
  activity.start();
  const telegram = require('./telegram');
  telegram.setHooks({ notify });
  telegram.start();
  // sincronia com o celular (só liga se já foi pareado; servidor próprio, cifrado)
  try { require('./sincronia').start(); } catch (e) { console.error('sincronia:', e.message); }
  // etapas de sistema que estavam rodando quando a NOVA fechou ficam "interrompidas" (dá para retomar)
  try { require('./sistema-etapas').aoIniciar(); } catch (_) {}
  // vigias: e-mail (somente leitura, pela conexão do Gmail que já existe) e páginas da internet
  const vigias = require('./vigias');
  vigias.setHooks({ hud: calavel(it => extras.TOOLS.hud_popup(it)), emailListar: a => require('./email').TOOLS.email_listar(a) });
  vigias.start();
  try { const cb = require('./clipboard'), el = require('electron'); cb.setHooks({ hud: it => extras.TOOLS.hud_popup(it), lerClipboard: () => ({ texto: el.clipboard.readText(), formatos: el.clipboard.availableFormats() }), escrever: t => el.clipboard.writeText(String(t)), marcarCopia: t => require('./robo-extras').marcarCopiaNova(t) }); } catch (_) {}
  try { require('./tecnico').setHooks({ hud: it => extras.TOOLS.hud_popup(it), telegram: t => telegram.send(t) }); } catch (_) {}
  try { require('./vitrine-postar').setHooks({ hud: it => extras.TOOLS.hud_popup(it) }); } catch (_) {}
  try { const pr = require('./precos'); pr.setHooks({ hud: calavel(it => extras.TOOLS.hud_popup(it)) }); pr.start(); } catch (_) {}
  // zona azul (eFácil): só enquanto ele está estacionado; login feito por ele numa janela própria
  const zona = require('./zonaazul'), portal = require('./zonaportal');
  zona.setHooks({ alertaRobo, lerPortal: portal.lerPortal, abrirPortal: portal.abrirPortal, prepararEmissao: portal.prepararEmissao, emitir: portal.emitir, hud: it => extras.TOOLS.hud_popup(it), notify, telegram: t => telegram.send(t), telegramFoto: (png, cap) => telegram.sendPhoto(png, cap) });
  telegram.interceptar(t => zona.responderCaptcha(t));
  zona.start();
  // pergunta "estacionou?" e "ainda está na vaga?" no robô e no Telegram
  const zp = require('./zona-perguntar');
  zp.setHooks({ telegram: { enviar: telegram.enviarBotoes, editar: telegram.editarBotoes }, mudou: () => { if (notchWin && !notchWin.isDestroyed()) notchWin.webContents.executeJavaScript('window.roboEstado && roboEstado()', false).catch(() => {}); } });
  telegram.aoBotao('z:', zp.botao); telegram.interceptar(t => zp.porTexto(t)); zp.start();
  try { const com = require('./comunicacoes'); com.setHooks({ hud: calavel(it => extras.TOOLS.hud_popup(it)) }); com.start(); } catch (e) { console.error('comunicacoes', e.message); }
  // hábitos (cutucadas) e agenda (aviso 15 min antes)
  const vida = require('./vida');
  vida.setHooks({ hud: it => extras.TOOLS.hud_popup(it), telegram: t => telegram.send(t) });
  vida.start();
  try { const ag = require('./agenda'); ag.setHooks({ hud: it => extras.TOOLS.hud_popup(it), telegram: t => telegram.send(t) }); ag.start(); } catch (e) { console.error('agenda', e.message); }
  require('./backup').start();
  // relatório diário de melhorias (ela só recomenda; o prompt vai pronto para colar no Claude)
  const melhorias = require('./melhorias');
  // foco/Pomodoro, área de transferência e pausa: no robô; avisos que podem esperar ficam guardados durante o foco
  const roboExtras = require('./robo-extras');
  melhorias.setHooks({ notify: calavel(roboExtras.adiavel(notify)), telegram: t => telegram.send(t) });
  melhorias.start();
  // tarefas autônomas: Ctrl+Alt+P pausa na hora; uma tarefa interrompida por reinício fica pausada
  const autonomia = require('./autonomia');
  // o robô atualiza na hora quando surge uma pergunta de confirmação ou a tarefa muda (sem esperar a próxima consulta)
  const cutucarRobo = () => { if (notchWin && !notchWin.isDestroyed()) notchWin.webContents.executeJavaScript('window.roboEstado && roboEstado()', false).catch(() => {}); };
  autonomia.setHooks({ notify, mudou: cutucarRobo });
  require('./operador').init(require('electron'));
  require('./confirmar').ouvir(() => { if (notchHidden) notchShow(true); cutucarRobo(); });
  autonomia.aoIniciar();
  // modo estudo: lembrete à noite e o painel do estudo (na NOVA completa)
  const estudo = require('./estudo');
  estudo.setHooks({ notify: calavel(roboExtras.adiavel(notify)), hud: it => extras.TOOLS.hud_popup(it).catch(() => {}) });
  estudo.start();
  require('./doc-leitor').setHooks({ hud: it => extras.TOOLS.hud_popup(it).catch(() => {}) });
  roboExtras.setHooks({ notify, isFullscreen: () => fsHidden, mudou: cutucarRobo });
  roboExtras.start();
  // contexto vivo, receitas, objetivos de vários dias e tarefas pausadas pela cota (retomam sozinhas)
  const contexto = require('./contexto');
  contexto.setHooks({ notify, telegram: t => telegram.send(t), mudou: cutucarRobo, retomar: id => extras.enfileirar('tarefa_retomar', { id }),
    idle: () => { try { return require('electron').powerMonitor.getSystemIdleTime(); } catch (_) { return 999; } } });
  contexto.start();
  // (v2.37.1) a NOVA não mexe mais na barra de tarefas; só devolve como era se a versão anterior deixou oculta
  const barra = require('./barra-tarefas'); barra.iniciar();
  app.on('before-quit', () => { try { barra.sair(); } catch (_) {} });
  require('./claudejanela').iniciar(ICON);
  // ao fechar o Claude, a frente volta para quem estava antes (a NOVA em tela cheia, por exemplo): a barra de tarefas não aparece
  require('./claudejanela').setHooks({ primeiroPlano: () => fgHwnd, focar: alvo => alvo === 'nova' ? winctlOut('focus') : (/^\d+$/.test(String(alvo)) ? winctlOut('focushwnd', { NOVA_HW: String(alvo) }) : null) });   // janela do Claude (claude.ai com o visual da NOVA)
  globalShortcut.register('Control+Alt+P', () => { const p = autonomia.pausarAtalho() || require('./operador').pause(); if (p) notify('NOVA', typeof p === 'string' ? p : 'Tarefa pausada.'); });   // cópia de segurança semanal dos dados da NOVA (Documentos\\NOVA Backups)
  app.on('will-quit', () => { activity.stop(); vigias.stop(); try { require('./precos').stop(); } catch (_) {} zona.stop(); zp.stop(); try { require('./vida').stop(); require('./backup').stop(); require('./melhorias').stop(); require('./visao').parar(); require('./estudo').stop(); require('./tecnico').stop(); require('./robo-extras').stop(); require('./contexto').stop(); require('./sincronia').desligar(); } catch (_) {} try { require('./oficina').parar(); } catch (_) {} });
  createNotch(); createHud();
  configurarPalmas(tools.getConfig().duasPalmas === true);
  watchFullscreen();

  // Modo robô (padrão): só o robô começa; a NOVA completa abre quando ele clicar em "Abrir NOVA".
  // Sem o modo robô: com o entalhe ligado, a NOVA começa escondida, só com a telinha no topo (ouvindo "Nova …").
  const c0 = tools.getConfig();
  if (c0.entalhe !== false && require('./robo').modoRobo()) { /* só o robô */ }
  else if (c0.entalhe !== false && c0.iniciarEscondida !== false) wakeBrain();
  else if (!process.argv.includes('--hidden')) openUI();
  else notify('NOVA', 'Estou na bandeja. Ctrl+Alt+N para abrir.');

  setTimeout(() => checkUpdates(false), 8000);
});

app.on('window-all-closed', e => { /* continua na bandeja */ });
app.on('will-quit', () => globalShortcut.unregisterAll());
