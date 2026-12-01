// NOVA — JANELA DO CLAUDE: o site claude.ai num PAINEL com o visual da NOVA, no meio da tela.
// Para a barra de tarefas do Windows NÃO aparecer, a janela é uma camada transparente do tamanho do monitor inteiro
// (como as popups da NOVA); o painel do Claude fica dentro dela, arrastável e redimensionável pela barra/bordas que a
// própria NOVA desenha, e o clique FORA do painel passa direto para o que está atrás.
// Usa a SUA conta do Claude (login feito por você nesta janela, guardado só nela; a NOVA não vê nem guarda a senha)
// e não tem custo de API. A NOVA não lê nem digita no Claude: o painel é para você usar.
const path = require('path');
const tools = require('./tools');
const E = () => require('electron');
const PART = 'persist:claude';
const BARRA = 44, BORDA = 6, MIN_W = 480, MIN_H = 420;
const SITE = 'https://claude.ai/';
const hostOk = u => { try { const h = new URL(u).hostname; return /(^|\.)claude\.ai$|(^|\.)anthropic\.com$/.test(h); } catch (_) { return false; } };
const loginOk = u => { try { const h = new URL(u).hostname; return /(^|\.)accounts\.google\.com$|(^|\.)appleid\.apple\.com$|(^|\.)claude\.ai$|(^|\.)anthropic\.com$|(^|\.)google\.com$/.test(h); } catch (_) { return false; } };
let win = null, view = null, fixado = false, ICONE, ultimoBlur = 0, painel = null, maxAntes = null, dentro = false, cssChave = null, antes = null;
let hooks = { primeiroPlano: null, focar: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

/* ---------- TEMA NOVA dentro do Claude: modo escuro + tons quentes e dourado (só nesta janela; dá para desligar) ---------- */
const temaLigado = () => cfgJ().tema !== false;
// o Claude usa variáveis de cor (H S% L%); se mudarem de nome, nada quebra: só deixa de pintar
const CSS_NOVA = `
:root, [data-theme], [data-mode], .dark, html.dark, html[data-theme="dark"], html[data-mode="dark"] {
  --bg-000: 32 26% 9% !important; --bg-100: 30 28% 6% !important; --bg-200: 30 26% 5% !important; --bg-300: 32 22% 12% !important; --bg-400: 32 20% 15% !important; --bg-500: 32 18% 18% !important;
  --text-000: 40 45% 93% !important; --text-100: 40 35% 88% !important; --text-200: 38 18% 72% !important; --text-300: 36 12% 60% !important; --text-400: 36 10% 50% !important; --text-500: 36 8% 42% !important;
  --accent-main-000: 38 95% 52% !important; --accent-main-100: 38 100% 59% !important; --accent-main-200: 38 100% 66% !important;
  --accent-brand: 38 100% 59% !important; --accent-pro-000: 38 95% 52% !important; --accent-pro-100: 38 100% 59% !important;
  --border-100: 38 70% 55% !important; --border-200: 38 60% 50% !important; --border-300: 38 45% 45% !important; --border-400: 38 35% 40% !important;
  --oncolor-100: 30 30% 6% !important; color-scheme: dark !important; }
html, body { background: hsl(30 28% 6%) !important; }
::selection { background: rgba(255,178,46,.35) !important; }
::-webkit-scrollbar-thumb { background: rgba(255,178,46,.28) !important; border-radius: 8px; } ::-webkit-scrollbar-track { background: transparent !important; }`;
async function aplicarTema() {
  if (!view) return; const wc = view.webContents;
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: temaLigado() ? 'dark' : 'light' }] });
  } catch (_) {}
  try { if (cssChave) { await wc.removeInsertedCSS(cssChave); cssChave = null; } if (temaLigado()) cssChave = await wc.insertCSS(CSS_NOVA, { cssOrigin: 'user' }); } catch (_) {}
}

const cfgJ = () => { const c = tools.getConfig(); return c.claudeJanela || (c.claudeJanela = {}); };
const tela = () => { const { screen } = E(); return screen.getDisplayNearestPoint(screen.getCursorScreenPoint()); };
// o painel guarda a posição em FRAÇÕES da tela (funciona se a resolução mudar)
function painelPadrao(b) { const w = Math.round(b.width * .78), h = Math.round(b.height * .84); return { x: Math.round((b.width - w) / 2), y: Math.round((b.height - h) / 2), width: w, height: h }; }
function painelSalvo(b) {
  const f = cfgJ().painel; if (!f) return painelPadrao(b);
  return limitar({ x: Math.round(f.x * b.width), y: Math.round(f.y * b.height), width: Math.round(f.w * b.width), height: Math.round(f.h * b.height) }, b);
}
function limitar(p, b) {
  const width = Math.max(MIN_W, Math.min(b.width, Math.round(p.width))), height = Math.max(MIN_H, Math.min(b.height, Math.round(p.height)));
  return { x: Math.max(-width + 160, Math.min(b.width - 160, Math.round(p.x))), y: Math.max(0, Math.min(b.height - BARRA, Math.round(p.y))), width, height };
}
let salvarT = null;
function salvarPainel() { clearTimeout(salvarT); salvarT = setTimeout(() => { if (!win || win.isDestroyed() || maxAntes) return; const b = win.getBounds(); cfgJ().painel = { x: painel.x / b.width, y: painel.y / b.height, w: painel.width / b.width, h: painel.height / b.height }; tools.saveConfig(); }, 400); }
let camada = null;   // tamanho da camada (não muda durante o arrasto: evita perguntar ao Windows a cada movimento)
function aplicarPainel(p, salvar = true, rapido = false) {
  if (!win || win.isDestroyed()) return;
  const b = rapido && camada ? camada : (camada = win.getBounds()); painel = limitar(p, b);
  if (view) view.setBounds({ x: painel.x + BORDA, y: painel.y + BARRA, width: Math.max(100, painel.width - BORDA * 2), height: Math.max(100, painel.height - BARRA - BORDA) });
  if (rapido) return;   // durante o arrasto: só move (sem mandar estado nem salvar a cada movimento)
  enviarEstado(); if (salvar) salvarPainel();
}
// o Google recusa login em navegador "embutido": a janela se apresenta como o Chrome normal
const uaChrome = ua => String(ua || '').replace(/\s*Electron\/[\d.]+/i, '').replace(/\s*nova[\w-]*\/[\d.]+/i, '');

function criar() {
  const { BrowserWindow, WebContentsView, shell, session } = E();
  const ses = session.fromPartition(PART);
  ses.setUserAgent(uaChrome(ses.getUserAgent()));
  // microfone (modo de voz do Claude) e área de transferência só para o próprio Claude; o resto é recusado
  const PERM = ['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen'];
  ses.setPermissionRequestHandler((wc, perm, cb, det) => cb(hostOk(det.requestingUrl || wc.getURL()) && PERM.includes(perm)));
  ses.setPermissionCheckHandler((wc, perm, origin) => hostOk(origin || '') && PERM.includes(perm));
  const d = tela().bounds;   // o MONITOR inteiro (inclui a área da barra de tarefas): assim o Windows esconde a barra
  win = new BrowserWindow({ x: d.x, y: d.y, width: d.width, height: d.height, frame: false, transparent: true, thickFrame: false, resizable: false, movable: false, minimizable: true, maximizable: false, fullscreenable: false,
    hasShadow: false, show: false, skipTaskbar: false, title: 'NOVA · Claude', backgroundColor: '#00000000', icon: ICONE,
    webPreferences: { preload: path.join(__dirname, 'claudejanela-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.setIgnoreMouseEvents(true, { forward: true }); dentro = false;   // fora do painel o clique passa para trás
  win.loadFile(path.join(__dirname, '..', 'public', 'claude-janela.html'));
  view = new WebContentsView({ webPreferences: { partition: PART, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true } });
  if (view.setBorderRadius) view.setBorderRadius(8);
  if (view.setBackgroundColor) view.setBackgroundColor('#ffffff');
  win.contentView.addChildView(view);
  aplicarPainel(painelSalvo({ width: d.width, height: d.height }), false);
  const wc = view.webContents;
  wc.setUserAgent(uaChrome(wc.getUserAgent()));
  // janelas que o site abre: login (Google/Apple) numa janelinha da mesma sessão; links de fora no navegador padrão
  wc.setWindowOpenHandler(({ url }) => {
    if (loginOk(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, parent: win, alwaysOnTop: true, webPreferences: { partition: PART, sandbox: true, contextIsolation: true } } };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!loginOk(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  for (const ev of ['did-finish-load', 'did-start-loading', 'did-stop-loading', 'page-title-updated']) wc.on(ev, () => enviarEstado());
  wc.on('dom-ready', () => { cssChave = null; aplicarTema(); });
  aplicarTema();
  win.webContents.on('did-finish-load', () => enviarEstado());
  win.on('blur', () => { ultimoBlur = Date.now(); });
  // fechar = esconder (a conversa continua aberta para a próxima vez)
  win.on('close', e => { if (!E().app.__saindo) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; view = null; });
  wc.loadURL(SITE);
}
function enviarEstado() {
  if (!win || win.isDestroyed()) return;
  try { win.webContents.send('estado', { tema: temaLigado(), painel, fixado, max: !!maxAntes, titulo: view ? view.webContents.getTitle() : '', carregando: view ? view.webContents.isLoading() : false, podeVoltar: view ? view.webContents.navigationHistory.canGoBack() : false }); } catch (_) {}
}
function mostrar() {
  // lembra quem estava na frente (para devolver ao fechar), se não for a própria janela do Claude
  if (!win || win.isDestroyed() || !win.isVisible() || !win.isFocused()) { try { const f = hooks.primeiroPlano && hooks.primeiroPlano(); if (f) antes = f; } catch (_) {} }
  if (!win || win.isDestroyed()) criar();
  const w = win;
  // se o monitor mudou (ou a resolução), a camada acompanha
  const d = tela().bounds, b = w.getBounds();
  if (b.x !== d.x || b.y !== d.y || b.width !== d.width || b.height !== d.height) { w.setBounds(d); aplicarPainel(painelSalvo({ width: d.width, height: d.height }), false); }
  if (w.isMinimized()) w.restore();
  // o Windows não deixa um programa de fundo roubar o foco: fica "por cima" um instante para aparecer na frente da NOVA
  w.setAlwaysOnTop(true, 'screen-saver'); w.show(); w.moveTop(); w.focus(); setMouse(true);
  // a camada precisa cobrir o monitor EXATO (1 pixel a menos e o Windows já mostra a barra de tarefas)
  if (JSON.stringify(w.getBounds()) !== JSON.stringify(d)) { w.setBounds(d); const b2 = w.getBounds(); if (b2.width < d.width || b2.height < d.height) w.setBounds({ ...d, width: d.width + (d.width - b2.width), height: d.height + (d.height - b2.height) }); }
  setTimeout(() => { if (!w.isDestroyed()) { w.setAlwaysOnTop(fixado, 'floating'); w.focus(); if (view) view.webContents.focus(); } }, 700);
  enviarEstado();
}
function esconder() {
  if (!win || win.isDestroyed()) return;
  win.hide();
  // devolve a frente para quem estava antes (ex.: a NOVA em tela cheia): assim a barra de tarefas não aparece
  try { if (antes && hooks.focar) hooks.focar(antes); } catch (_) {}
}
function setMouse(noPainel) { if (!win || win.isDestroyed() || noPainel === dentro) return; dentro = noPainel; win.setIgnoreMouseEvents(!noPainel, { forward: true }); }
// ações da barra (vêm da página da camada, pelo preload)
function acao(a, dados) {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds(), full = { x: 0, y: 0, width: b.width, height: b.height };
  if (a === 'fechar') esconder();
  else if (a === 'minimizar') { win.minimize(); try { if (antes && hooks.focar) hooks.focar(antes); } catch (_) {} }
  else if (a === 'tema') { cfgJ().tema = !temaLigado(); tools.saveConfig(); aplicarTema(); }
  else if (a === 'mouse') setMouse(!!dados);
  else if (a === 'painelMov' && dados && typeof dados === 'object') { maxAntes = null; aplicarPainel(dados, false, true); return; }
  else if (a === 'painel' && dados && typeof dados === 'object') { maxAntes = null; aplicarPainel(dados); }
  else if (a === 'max') { if (maxAntes) { const p = maxAntes; maxAntes = null; aplicarPainel(p); } else { maxAntes = painel; aplicarPainel(full, false); } }
  else if (a === 'fixar') { fixado = !fixado; win.setAlwaysOnTop(fixado, 'floating'); }
  else if (a === 'centro') { maxAntes = null; aplicarPainel(painelPadrao(b)); }
  else if (a === 'esquerda' || a === 'direita') { maxAntes = null; const w = Math.round(b.width / 2); aplicarPainel({ x: a === 'esquerda' ? 0 : b.width - w, y: 0, width: w, height: b.height }); }
  else if (a === 'recarregar') { if (view) view.webContents.reload(); }
  else if (a === 'voltar') { if (view && view.webContents.navigationHistory.canGoBack()) view.webContents.navigationHistory.goBack(); }
  else if (a === 'nova') { if (view) view.webContents.loadURL(SITE + 'new'); }
  enviarEstado();
}

async function claude_janela({ acao: ac = 'abrir', texto = '' } = {}) {
  ac = String(ac || 'abrir');
  if (ac === 'fechar') { esconder(); return { fechado: true }; }
  // alternar (botão ✦ do robô): se estava na frente agora há pouco, esconde; se estava atrás/escondida, traz para a frente
  if (ac === 'alternar' && win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && (win.isFocused() || Date.now() - ultimoBlur < 1500)) { esconder(); return { fechado: true }; }
  mostrar();
  texto = String(texto || '').trim().slice(0, 8000);
  if (texto) {
    try { E().clipboard.writeText(texto); } catch (_) {}
    // texto curto vai no endereço (?q=); texto longo (contexto) é escrito na caixa depois que a página carrega — ele confere e envia
    if (encodeURIComponent(texto).length <= 6000) view.webContents.loadURL(SITE + 'new?q=' + encodeURIComponent(texto));
    else { view.webContents.loadURL(SITE + 'new'); preencher(view.webContents, texto); }
    return { aberto: true, texto_preenchido: true, copiado: true, instrucao: 'Abri o Claude numa conversa nova com o texto. Diga que ele confira e envie; se o texto não aparecer na caixa, é só colar (Ctrl+V), que eu já copiei.' };
  }
  return { aberto: true, instrucao: 'O Claude está aberto no meio da tela (dá para arrastar e redimensionar). Na primeira vez ele entra com a conta dele ali; a NOVA não vê a senha.' };
}
function iniciar(icone) {
  const { ipcMain, app } = E(); if (icone) ICONE = icone;
  app.on('before-quit', () => { app.__saindo = true; });
  ipcMain.on('claude-janela', (e, a, dados) => { if (win && !win.isDestroyed() && e.sender === win.webContents) acao(String(a), dados); });
}
function fechar() { try { if (win && !win.isDestroyed()) win.destroy(); } catch (_) {} }
// escreve na caixa de mensagem do claude.ai (não envia: quem envia é ele)
function preencher(wc, texto, tentativas = 20) {
  const vai = async () => {
    if (!wc || wc.isDestroyed()) return;
    let achou = false;
    try { achou = await wc.executeJavaScript(`(() => { const e = document.querySelector('div[contenteditable="true"]'); if (!e) return false; e.focus(); return document.activeElement === e || e.contains(document.activeElement); })()`); } catch (_) {}
    if (achou) { try { wc.insertText(texto); } catch (_) {} return; }
    if (--tentativas > 0) setTimeout(vai, 600);
  };
  setTimeout(vai, 1200);
}

// "manda isso pro Claude": junta o que ele está fazendo (janela, erro na tela, documento aberto, tarefa, conversa) e abre o Claude
// com tudo escrito na caixa. Nada é enviado sozinho. Senhas e chaves saem do texto; programa de banco/senhas: só o nome da janela.
async function claude_contexto({ pedido = '', tarefa = '', conversa = '', tela = true } = {}) {
  const limpa = t => { try { return require('./audit').semSegredos(t).replace(/\b(senha|password|pin)\s*[:=]\s*\S+/gi, '$1: [omitido]'); } catch (_) { return String(t || ''); } };
  const partes = [];
  let janela = '';
  try {
    const w = require('./activity').ultimaForaDaNova();
    if (w && w.janela && w.janela !== '(privado)') janela = `${w.programa} — "${w.janela}"`;
  } catch (_) {}
  if (tela) {
    try {
      const v = require('./visao');
      const l = await Promise.race([v.ler({ max: 80 }), new Promise((_, rej) => setTimeout(() => rej(new Error('demorou')), 12000))]);
      if (!janela && l.janela) janela = `${l.janela.programa} — "${l.janela.titulo}"`;
      if (!v._t.proibida(l.janela)) {
        const textos = [...new Set([...(l.textos || []), ...l.itens.filter(i => !i.senha).map(i => i.nome)].map(x => String(x || '').trim()).filter(x => x.length > 2))];
        const erro = /(erro|error|falh|exception|exce[cç][aã]o|aviso|warning|n[aã]o foi poss|failed|denied|negado|traceback|cannot|could not)/i;
        const ordem = [...textos.filter(t => erro.test(t)), ...textos.filter(t => !erro.test(t))];
        let txt = ''; for (const t of ordem) { if (txt.length + t.length > 1800) break; txt += (txt ? '\n' : '') + t; }
        if (txt) partes.push('Texto que está na tela agora (o que parece erro/aviso vem primeiro):\n' + limpa(txt));
      } else partes.push('(A janela é de banco/senhas: não copiei o conteúdo dela.)');
    } catch (_) {}
  }
  if (janela) partes.unshift('Estou na janela: ' + limpa(janela));
  try {
    const d = require('./doc-leitor')._t.atual;
    if (d) { const tr = require('./doc-leitor')._t.trechos(d.texto, pedido || d.nome, 2500); partes.push(`Documento aberto: ${d.nome}${d.paginas ? ` (${d.paginas} páginas)` : ''}. Trechos:\n` + limpa(Array.isArray(tr) ? tr.join('\n') : (tr && tr.texto) || String(tr || '')).slice(0, 2600)); }
  } catch (_) {}
  if (tarefa) partes.push('Tarefa em andamento na NOVA:\n' + limpa(tarefa).slice(0, 1200));
  if (conversa) partes.push('O que eu estava conversando com a NOVA:\n' + limpa(conversa).slice(0, 1500));
  const texto = `${String(pedido || '').trim() || 'Me ajuda com isso?'}\n\n--- Contexto (juntado pela NOVA) ---\n${partes.join('\n\n') || '(não achei nada na tela)'}`.slice(0, 8000);
  const r = await module.exports.TOOLS.claude_janela({ texto });
  return { ...r, caracteres: texto.length, partes: partes.length, instrucao: 'Abri o Claude com o pedido e o contexto escritos na caixa. Diga para ele conferir (dá para apagar o que não quiser mandar) e enviar; se não aparecer, é só colar com Ctrl+V.' };
}

const TOOLS = { claude_janela, claude_contexto };
module.exports = { TOOLS, iniciar, fechar, setHooks, _t: { hostOk, loginOk, uaChrome, limitar, painelPadrao, get painel() { return painel; }, get dentro() { return dentro; } } };
