// NOVA — modo navegador: uma janela de navegador da própria NOVA (visível, você vê tudo e pode assumir a qualquer
// momento) que a IA usa para fazer tarefas em sites: ler a página, clicar, preencher. Regras:
//  • nunca digita senha, cartão ou código de segurança (campo assim → "digite você");
//  • clicar em enviar/comprar/pagar/confirmar/excluir… e apertar Enter num formulário pedem confirmação (o cérebro pergunta);
//  • não entra em chats de IA (os termos deles proíbem automação) nem em bancos/pagamentos;
//  • download só com o seu "sim" numa janela do Windows; câmera/microfone/localização sempre negados.
// Também tem a vigia de Downloads (para a imagem que você baixar do ChatGPT aparecer na NOVA).
const fs = require('fs');
const path = require('path');
const tools = require('./tools');

const E = () => require('electron');
const PART = 'persist:nova-navegador';
const BLOQ = [
  { re: /(^|\.)(chatgpt\.com|openai\.com|gemini\.google\.com|bard\.google\.com|claude\.ai|copilot\.microsoft\.com|perplexity\.ai|poe\.com|character\.ai|deepseek\.com|meta\.ai)$/i, motivo: 'é um chat de IA, e os termos deles proíbem uso automatizado' },
  { re: /(^|\.)(itau\.com\.br|bradesco\.com\.br|santander\.com\.br|caixa\.gov\.br|bb\.com\.br|nubank\.com\.br|inter\.co|bancointer\.com\.br|c6bank\.com\.br|sicredi\.com\.br|sicoob\.com\.br|mercadopago\.com(\.br)?|paypal\.com|picpay\.com|pagseguro\.uol\.com\.br|binance\.com|mercadobitcoin\.com\.br)$/i, motivo: 'é banco, pagamento ou corretora: isso fica só com você' },
];
const SENSIVEL = /\b(enviar|envie|submit|comprar|compre|finalizar|fechar pedido|pagar|pagamento|confirmar|confirme|concluir|publicar|postar|excluir|apagar|deletar|remover|assinar|transferir|cadastrar|criar conta|registrar|inscrever|salvar|aceitar|autorizar|contratar|agendar|reservar|doar|sair da conta|logout)\b/i;
const CAMPO_PROIBIDO = /senha|password|passwd|cvv|cvc|c[oó]d(igo)? ?(de )?seguran|cart[aã]o|card.?number|cc-?(number|csc|exp)|n[uú]mero do cart|token|pin\b/i;

let win = null, ultimo = { url: '', titulo: '' };
/* ---------- AO VIVO: o que a NOVA está fazendo no navegador (tela "Navegando") ----------
   passos com hora, a imagem da página, o próximo clique destacado; Pausar e Assumir o controle seguram as ações da IA. */
const vivo = { passos: [], seq: 0, tarefa: '', pausado: false, controle: false, alvo: null, trabalho: null };
let sinal, avisarRobo = () => {};
const dono = () => vivo.trabalho && !vivo.trabalho.fim && vivo.trabalho.pesquisa;
const lendoFontes = () => !!(dono() && vivo.trabalho.tipo === 'pesquisa');   // pesquisa do robô em vários sites: sem janelas novas nem downloads
function conferirPesquisa(id) {
  if ((id || dono()) && id !== dono()) throw new Error('O navegador está reservado para outra pesquisa.');
  sinal?.throwIfAborted();
}
async function aguardarPesquisa(id) {
  conferirPesquisa(id);
  await liberado();
  conferirPesquisa(id);
}
function mesmaPagina(antes, depois) {
  if (antes === depois) return true;
  // O Maps muda a posição da câmera depois de abrir uma busca.
  try {
    const a = new URL(antes), b = new URL(depois);
    return a.origin === b.origin && /^\/maps\/search\//.test(a.pathname) && a.pathname.split('/@')[0] === b.pathname.split('/@')[0] && a.searchParams.get('q') === b.searchParams.get('q');
  } catch (_) { return false; }
}
// Coordenadas lógicas da área útil, inclusive em escala 125% e com a barra lateral do Windows.
function dividirTela(wa) {
  const width = Math.max(312, Math.min(380, Math.round(wa.width * .29)));
  const painel = { x: wa.x + wa.width - width, y: wa.y, width, height: Math.min(680, wa.height) };
  return { painel, pagina: { ...wa, width: wa.width - width } };
}
function passo(texto, extra = {}) {
  vivo.passos.push({ n: ++vivo.seq, t: Date.now(), texto: String(texto).slice(0, 200), ...extra });
  if (vivo.passos.length > 80) vivo.passos.splice(0, vivo.passos.length - 80);
}
// pausado ou com você no controle: a IA espera (até 5 min) antes de mexer na página
async function liberado() {
  const t0 = Date.now(); let avisou = false;
  while ((vivo.pausado || vivo.controle) && Date.now() - t0 < 5 * 60e3) { sinal?.throwIfAborted(); if (!avisou) { passo(vivo.controle ? 'Esperando você devolver o controle' : 'Pausada: esperando você continuar', { espera: true }); avisou = true; } await espera(300); }
  if (vivo.pausado || vivo.controle) throw new Error('O usuário pausou o navegador (ou está no controle) há mais de 5 minutos. Pare e diga que está aguardando ele.');
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const hostDe = u => { try { return new URL(u).hostname; } catch (_) { return ''; } };
function bloqueado(u) {
  if (!/^https?:/i.test(u)) return 'só abro páginas http/https';
  const h = hostDe(u); for (const b of BLOQ) if (b.re.test(h)) return b.motivo;
  return null;
}

// anúncios e rastreadores conhecidos: não carregam no navegador da NOVA (as páginas abrem bem mais rápido)
const ANUNCIOS = ['doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com', 'googletagmanager.com', 'adservice.google.com', 'connect.facebook.net',
  'analytics.tiktok.com', 'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'hotjar.com', 'clarity.ms', 'scorecardresearch.com', 'adnxs.com', 'rubiconproject.com',
  'pubmatic.com', 'amazon-adsystem.com', 'adsrvr.org', 'smartadserver.com', 'rtbhouse.com', '2mdn.net', 'bat.bing.com', 'mgid.com', 'tiqcdn.com', 'nr-data.net', 'quantserve.com'];
function sessao() {
  const { session, dialog } = E();
  const ses = session.fromPartition(PART);
  if (!ses.__nova) {
    ses.__nova = true;
    if (tools.getConfig().navegadorBloqueiaAnuncios !== false && ses.webRequest)
      ses.webRequest.onBeforeRequest({ urls: ANUNCIOS.flatMap(d => [`*://${d}/*`, `*://*.${d}/*`]) }, (_d, cb) => cb({ cancel: true }));
    ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));   // câmera, microfone, localização, notificações: não
    ses.on('will-download', async (e, item) => {
      // download só com o "sim" do usuário (janela do Windows); vai para Downloads sem sobrescrever
      if (lendoFontes()) { passo('O site tentou baixar um arquivo: recusei'); return item.cancel(); }   // pesquisa do robô: ninguém pediu esse arquivo
      const nome = item.getFilename(), tam = item.getTotalBytes();
      const r = dialog.showMessageBoxSync(win && !win.isDestroyed() ? win : null, { type: 'question', buttons: ['Baixar', 'Cancelar'], defaultId: 1, cancelId: 1, title: 'NOVA · download',
        message: `Baixar "${nome}"${tam ? ` (${(tam / 1048576).toFixed(1)} MB)` : ''}?`, detail: `De: ${hostDe(item.getURL())}\nVai para a sua pasta Downloads.` });
      if (r !== 0) return item.cancel();
      const dir = tools.knownFolders().downloads; let p = path.join(dir, nome);
      for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${path.parse(nome).name} (${i})${path.parse(nome).ext}`);
      item.setSavePath(p);
    });
  }
  return ses;
}
function janela() {
  if (win && !win.isDestroyed()) return win;
  const { BrowserWindow, shell } = E(); sessao();
  win = new BrowserWindow({ width: 1180, height: 820, title: 'NOVA · Navegador', autoHideMenuBar: true, webPreferences: { partition: PART, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, ...(lendoFontes() ? { disableDialogs: true } : {}) } });   // lendo fontes, um alert() da página travaria tudo
  win.webContents.setWindowOpenHandler(({ url }) => { if (!lendoFontes() && !bloqueado(url)) win.loadURL(url).catch(() => {}); return { action: 'deny' }; });   // "nova aba" abre aqui mesmo
  win.webContents.on('will-navigate', (e, url) => { if (bloqueado(url)) e.preventDefault(); });
  win.webContents.on('page-title-updated', (_e, t) => { try { win.setTitle('NOVA · Navegador — ' + t); } catch (_) {} });
  win.on('closed', () => { win = null; });
  return win;
}

// marca os elementos que dá para usar (links, botões, campos) com um número e devolve texto + lista
const SNAP = `(() => {
  const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; const cs = getComputedStyle(el); return cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05; };
  const limpa = s => String(s || '').replace(/\\s+/g, ' ').trim();
  document.querySelectorAll('[data-nova-n]').forEach(e => e.removeAttribute('data-nova-n'));
  const sel = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [role=option], summary, [contenteditable=true], [onclick]';
  const els = [...document.querySelectorAll(sel)].filter(vis).slice(0, 150);
  const out = els.map((el, i) => {
    el.setAttribute('data-nova-n', String(i + 1));
    const tag = el.tagName.toLowerCase(), tp = (el.getAttribute('type') || '').toLowerCase();
    const lab = (el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt') || (tag === 'input' && /button|submit|reset/.test(tp) ? el.value : '') || el.innerText || el.getAttribute('name') || '';
    const tipo = tag === 'a' || el.getAttribute('role') === 'link' ? 'link' : tag === 'select' ? 'lista' : tag === 'textarea' || el.isContentEditable ? 'texto' : tag === 'input' ? (/checkbox|radio/.test(tp) ? tp : /button|submit|reset|image/.test(tp) ? 'botão' : 'campo:' + (tp || 'text')) : 'botão';
    const o = { n: i + 1, tipo, rotulo: limpa(lab).slice(0, 90) };
    if (tag === 'select') o.opcoes = [...el.options].slice(0, 12).map(op => limpa(op.text).slice(0, 40));
    if (tag === 'input' && /checkbox|radio/.test(tp)) o.marcado = el.checked;
    if ((tag === 'input' || tag === 'textarea') && !/password/.test(tp) && el.value && !/button|submit/.test(tp)) o.valor = limpa(el.value).slice(0, 60);
    if (tag === 'a') o.vai_para = (el.getAttribute('href') || '').slice(0, 80);
    const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) o.fora_da_tela = true;
    return o;
  });
  const texto = limpa(document.body ? document.body.innerText : '').slice(0, 6000);
  return { url: location.href, titulo: document.title, texto, texto_inteiro: limpa(document.body ? document.body.innerText : '').slice(0, 40000), elementos: out, rolagem: Math.round(scrollY), altura: document.documentElement.scrollHeight, janela: innerHeight };
})()`;

// abre e segue assim que o conteúdo (DOM) fica pronto — sem esperar anúncios, imagens e rastreadores (até ms)
function carregarRapido(wc, u, ms = 15000, signal) {
  signal?.throwIfAborted();
  return new Promise((ok, falha) => {
    let feito = false, t = null;
    const fim = e => { if (feito) return; feito = true; clearTimeout(t); signal?.removeEventListener('abort', cancelar); try { wc.removeListener && wc.removeListener('dom-ready', pronto); } catch (_) {} e ? falha(e) : ok(); };
    const pronto = () => fim();
    const cancelar = () => { fim(signal.reason); try { wc.stop(); } catch (_) {} };
    signal?.addEventListener('abort', cancelar, { once: true });
    t = setTimeout(() => fim(new Error('A página demorou para abrir.')), ms);
    if (typeof wc.once === 'function') wc.once('dom-ready', pronto);   // sem o evento: espera o carregamento (jeito antigo)
    wc.loadURL(u).then(() => fim(), e => { if (!abortado(e)) fim(new Error('Não consegui abrir: ' + (e.message.match(/ERR_\w+/) || [e.message])[0])); });
  });
}
async function carregou(w, ms = 8000) {
  const wc = w.webContents; const t0 = Date.now();
  await espera(350);
  while (wc.isLoading() && Date.now() - t0 < ms) await espera(150);
  await espera(500);   // páginas que montam o conteúdo depois de carregar
}
// páginas que montam o conteúdo depois de carregar (Google Maps, lojas): espera o texto parar de mudar (até 5 s)
async function estabilizar(w, ms = 5000) {
  const t0 = Date.now(); let antes = -1, iguais = 0;
  while (Date.now() - t0 < ms) {
    sinal?.throwIfAborted();
    let n = 0; try { n = await w.webContents.executeJavaScript('(document.body && document.body.innerText.length) || 0'); } catch (_) { return; }
    if (n > 200 && Math.abs(n - antes) < 40) { if (++iguais >= 2) return; } else iguais = 0;
    antes = n; await espera(dono() ? 140 : 400);
  }
}
/* ---------- SETINHA DA NOVA: um cursor desenhado na página (não pega cliques; fica fora do texto que a IA lê)
   que mostra ela mexendo — indo até onde vai clicar, pesquisando, rolando e copiando os itens para a lista.
   Como está dentro da página, aparece também no "ao vivo" do robô e da tela Navegando. ---------- */
// Uma pausa durante a rolagem também vale para o script que já está na página.
function estadoLeitura() {
  if (!dono() || !win || win.isDestroyed()) return;
  const estado = sinal?.aborted ? 'cancelada' : vivo.pausado || vivo.controle ? 'pausa' : '';
  win.webContents.executeJavaScript('window.__novaPausa = ' + JSON.stringify(estado)).catch(() => {});
}
const CURSOR = `(() => {
  if (window.__novaCursor) return window.__novaCursor;
  const COR = '#38d6ff', espera = ms => new Promise(ok => setTimeout(ok, ms));
  const raiz = document.createElement('div'); raiz.id = '__nova_cursor';
  raiz.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;will-change:transform';
  // montado sem innerHTML: sites do Google com "Trusted Types" recusam HTML em texto
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  for (const [k, v] of [['width', '26'], ['height', '30'], ['viewBox', '0 0 26 30']]) svg.setAttribute(k, v);
  svg.style.cssText = 'display:block;filter:drop-shadow(0 2px 4px rgba(0,0,0,.45))';
  for (const [k, v] of [['d', 'M2 2 L2 24 L8 18.5 L12 28 L16 26.3 L12 17 L20 17 Z'], ['fill', COR], ['stroke', '#06202b'], ['stroke-width', '1.6'], ['stroke-linejoin', 'round']]) path.setAttribute(k, v);
  svg.appendChild(path); raiz.appendChild(svg);
  const bal = document.createElement('div'); bal.textContent = 'NOVA';
  bal.style.cssText = 'position:absolute;left:22px;top:24px;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis;font:600 12px/1.35 Segoe UI,system-ui,sans-serif;color:#03161e;background:' + COR + ';padding:3px 9px;border-radius:9px;box-shadow:0 2px 8px rgba(0,0,0,.35)';
  raiz.appendChild(bal);
  document.documentElement.appendChild(raiz);
  const seta = raiz.firstChild, rot = raiz.lastChild;
  let x = innerWidth / 2, y = innerHeight / 2, anim = 0;
  const limX = v => Math.max(4, Math.min(innerWidth - 30, v)), limY = v => Math.max(4, Math.min(innerHeight - 34, v));
  const pinta = (px, py, giro) => { raiz.style.transform = 'translate3d(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px,0)'; seta.style.transform = 'rotate(' + (giro || 0).toFixed(2) + 'deg)'; };
  const por = (nx, ny) => { anim++; x = limX(nx); y = limY(ny); pinta(x, y, 0); };
  // um quadro: requestAnimationFrame; se a janela estiver escondida atrás de outra (rAF parado), segue pelo relógio
  const quadro = f => { let feito = false; const id = requestAnimationFrame(t => { if (!feito) { feito = true; f(); } }); setTimeout(() => { if (!feito) { feito = true; cancelAnimationFrame(id); f(); } }, 34); };
  // movimento de mão: curva leve, começa e termina devagar (minimum-jerk), tempo conforme a distância
  const mover = (nx, ny, ms) => new Promise(ok => {
    const meu = ++anim, x0 = x, y0 = y, x1 = limX(nx), y1 = limY(ny), dx = x1 - x0, dy = y1 - y0, dist = Math.hypot(dx, dy);
    if (dist < 1) { x = x1; y = y1; pinta(x, y, 0); return ok(); }
    const dur = (ms || Math.max(320, Math.min(950, 260 + dist * 0.75))) / (api.vel || 1);
    const curva = Math.min(60, dist * 0.12) * (dx >= 0 ? 1 : -1), cx = x0 + dx / 2 - dy / dist * curva, cy = y0 + dy / 2 + dx / dist * curva;
    const t0 = performance.now();
    const passo = () => {
      if (meu !== anim) return ok();
      const t = Math.min(1, (performance.now() - t0) / dur), e = t * t * t * (10 - 15 * t + 6 * t * t), u = 1 - e;
      x = u * u * x0 + 2 * u * e * cx + e * e * x1; y = u * u * y0 + 2 * u * e * cy + e * e * y1;
      pinta(x, y, Math.sin(Math.PI * t) * Math.max(-8, Math.min(8, dx / 60)));   // inclina um pouco no meio do caminho
      if (t < 1) quadro(passo); else { pinta(x, y, 0); ok(); }
    };
    quadro(passo);
  });
  por(x, y);
  const visivel = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 10 && r.bottom > 0 && r.top < innerHeight; };
  const api = {
    vel: 1,   // > 1 durante as pesquisas: mesmo movimento, mais curto
    aonde: () => ({ x, y }),
    pos: (px, py) => por(px, py),
    rotulo: t => { rot.textContent = t ? 'NOVA · ' + t : 'NOVA'; },
    ir: async (o) => { o = o || {}; const nx = o.fx != null ? o.fx * innerWidth : o.x, ny = o.fy != null ? o.fy * innerHeight : o.y;
      if (o.rotulo) api.rotulo(o.rotulo); await mover(nx, ny, o.ms); return { x, y }; },
    clique: async () => {
      const c = document.createElement('div');
      c.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;left:' + (x - 14) + 'px;top:' + (y - 14) + 'px;width:28px;height:28px;border-radius:50%;border:3px solid ' + COR + ';opacity:.95;transform:scale(.4);transition:transform .55s cubic-bezier(.2,.7,.3,1),opacity .55s ease-out';
      document.documentElement.appendChild(c); seta.style.transition = 'transform .12s ease-out'; seta.style.transform = 'scale(.84)';
      quadro(() => quadro(() => { c.style.transform = 'scale(2.3)'; c.style.opacity = '0'; }));
      await espera(130); seta.style.transform = 'scale(1)'; await espera(130); seta.style.transition = ''; setTimeout(() => c.remove(), 620);
    },
    // vai até a caixa de busca da página e "escreve" o que está pesquisando no balão
    pesquisar: async (o) => {
      const termo = String((o && o.termo) || '').slice(0, 60);
      const caixa = ['#searchboxinput', 'textarea[name=q]', 'input[name=q]', 'input[type=search]', 'input[role=combobox]', 'input[name*=search i]', 'input[placeholder*=busc i]', 'input[placeholder*=pesquis i]'].map(q => document.querySelector(q)).find(visivel);
      if (caixa) { const r = caixa.getBoundingClientRect(); await api.ir({ x: r.left + Math.min(60, r.width / 3), y: r.top + r.height / 2, rotulo: 'Pesquisando' }); }
      else await api.ir({ fx: .45, fy: .3, rotulo: 'Pesquisando' });
      for (let i = 1; i <= termo.length; i += api.vel > 1 ? 2 : 1) { api.rotulo('Pesquisando “' + termo.slice(0, i) + '”'); await espera(Math.max(10, 700 / termo.length / (api.vel || 1))); }
      api.rotulo('Pesquisando “' + termo + '”');
    },
    // passa por cima de cada item, marcando como "copiado"
    copiar: async (els) => {
      const vs = (els || []).filter(visivel).slice(0, api.vel > 1 ? 4 : 12), caixas = [];
      for (let i = 0; i < vs.length; i++) {
        while (window.__novaPausa === 'pausa') await espera(100);
        if (window.__novaPausa === 'cancelada') break;
        const r = vs[i].getBoundingClientRect(), b = document.createElement('div');
        b.style.cssText = 'position:fixed;z-index:2147483645;pointer-events:none;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;border:2px solid ' + COR + ';border-radius:8px;background:rgba(56,214,255,.14);opacity:0;transform:scale(.985);transition:opacity .3s ease,transform .3s ease';
        document.documentElement.appendChild(b); caixas.push(b);
        api.rotulo('Lendo ' + (i + 1) + ' de ' + vs.length);
        const ida = api.ir({ x: r.left + Math.min(40, r.width / 4), y: r.top + Math.min(18, r.height / 2), ms: i ? 340 : undefined });   // (dividido pela velocidade em mover)
        setTimeout(() => { b.style.opacity = '1'; b.style.transform = 'scale(1)'; }, i ? 170 : 250);
        await ida; await espera(70 / (api.vel || 1));
      }
      api.rotulo(vs.length ? 'Li ' + vs.length + ' cartões' : 'Procurando os itens');
      caixas.forEach((b, i) => setTimeout(() => { b.style.transition = 'opacity .6s ease'; b.style.opacity = '0'; setTimeout(() => b.remove(), 700); }, 450 + i * 60));
      return vs.length;
    },
  };
  window.__novaCursor = api; return api;
})()`;
let cpos = null, velSetinha = 1;   // onde a setinha estava (uma página nova começa do mesmo lugar) e a velocidade dela
async function setinha(w, acao, arg) {
  if (tools.getConfig().navegadorCursor === false || !w || w.isDestroyed()) return null;
  try {
    const p = await Promise.race([w.webContents.executeJavaScript(`(async () => { const nova = !window.__novaCursor; const c = ${CURSOR}; if (nova && ${cpos ? 'true' : 'false'}) c.pos(${cpos ? cpos.x : 0}, ${cpos ? cpos.y : 0});
      c.vel = ${velSetinha}; await c[${JSON.stringify(acao)}](${JSON.stringify(arg == null ? null : arg)}); return c.aonde(); })()`), espera(6000).then(() => null)]);
    if (p) cpos = p; return p;
  } catch (_) { return null; }
}
// o que foi pesquisado, pelo endereço (busca do Google, Maps, lojas)
function termoDaUrl(u) {
  try { const x = new URL(u); const q = x.searchParams.get('q') || x.searchParams.get('query') || x.searchParams.get('k') || x.searchParams.get('search');
    if (q) return q; if (/^lista\.mercadolivre\./i.test(x.hostname)) return decodeURIComponent(x.pathname.split('/').filter(Boolean)[0] || '').replace(/[-_]+/g, ' ');
    const m = x.pathname.match(/\/(?:maps\/search|search|busca|s)\/([^/@?]+)/i); return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; } catch (_) { return ''; }
}
/* ITENS REPETIDOS da página (resultados do Google Maps, produtos de uma loja, cards de busca): cada um com o texto e o
   link, já separados — é o que a IA usa para montar listas. mais=true rola a coluna de resultados e traz os novos. */
const ITENS = `(async (mais, maximo, mostrar) => { try {
  const continuar = async () => {
    while (window.__novaPausa === 'pausa') await new Promise(ok => setTimeout(ok, 100));
    return window.__novaPausa !== 'cancelada';
  };
  const url = v => { const s = typeof v === 'string' ? v : v && typeof v.baseVal === 'string' ? v.baseVal : ''; return /^https?:/i.test(s) ? s : ''; };   // link de SVG não é texto
  const limpa = s => String(s || '').replace(/[ \\t]+/g, ' ').replace(/\\n\\s*\\n+/g, '\\n').trim();
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 8; };
  // texto de um item com os pedaços separados (elementos lado a lado não grudam: "modelo 3 · R$ 3.650")
  const textoDe = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), p = []; let t; while ((t = w.nextNode())) { const v = t.nodeValue.replace(/\\s+/g, ' ').trim(); if (v && t.parentElement && (t.parentElement.offsetParent !== null || getComputedStyle(t.parentElement).position === 'fixed')) p.push(v); } return p.join(' · '); };
  const link = el => { for (const a of [el.matches && el.matches('a[href]') ? el : null, ...el.querySelectorAll('a[href]')]) { const u = a && url(a.href); if (u) return u; } return ''; };
  function achar() {
    // 1) Google Maps: cada resultado é um "article" dentro do feed
    const feed = document.querySelector('[role=feed]');
    if (feed) { const arts = [...feed.querySelectorAll('[role=article]')].filter(vis);
      if (arts.length) return { caixa: feed, itens: arts.map(a => ({ el: a, nome: a.getAttribute('aria-label') || '', texto: textoDe(a).slice(0, 600), link: url((a.querySelector('a[href*="/maps/place/"]') || {}).href) || link(a) })) }; }
    // 1b) Maps sem "article": cada estabelecimento tem um link /maps/place/; o cartão é o bloco dele logo abaixo do feed
    const lugares = [...document.querySelectorAll('a[href*="/maps/place/"]')];
    if (lugares.length) { const raiz = feed || document.body, vistos = new Set(), its = [];
      for (const a of lugares) { let c = a; while (c.parentElement && c.parentElement !== raiz && c.parentElement.parentElement !== raiz && c.parentElement.querySelectorAll('a[href*="/maps/place/"]').length === 1) c = c.parentElement;
        if (vistos.has(c)) continue; vistos.add(c); its.push({ el: c, nome: a.getAttribute('aria-label') || '', texto: textoDe(c).slice(0, 600), link: url(a.href) }); }
      if (its.length) return { caixa: feed, itens: its }; }
    const produtos = [...document.querySelectorAll('a[href*="/produto/"],a[href*="/p/MLB"],a[href*="produto.mercadolivre.com.br/MLB"]')];
    if (produtos.length) {
      const vistos = new Set(), itens = [];
      for (const a of produtos) {
        if (vistos.has(a.href)) continue;
        let el = a;
        for (let k = 0; k < 6 && el.parentElement && !/R\\$/.test(el.innerText || ''); k++) {
          const links = el.parentElement.querySelectorAll('a[href*="/produto/"],a[href*="/p/MLB"],a[href*="produto.mercadolivre.com.br/MLB"]');
          if ([...links].some(x => x.href !== a.href)) break;
          el = el.parentElement;
        }
        const texto = textoDe(el).slice(0, 600);
        if (!vis(el) || !/R\\$/.test(texto)) continue;
        vistos.add(a.href); itens.push({ el, nome: '', texto, link: url(a.href) });
      }
      if (itens.length) return { caixa: null, itens };
    }
    const resultados = [...document.querySelectorAll('#search a[href] h3')].map(h => {
      const a = h.closest('a'), el = a.closest('[data-snhf],.g') || a.parentElement.parentElement;
      return { el, nome: h.innerText, texto: textoDe(el).slice(0, 600), link: url(a.href) };
    }).filter(x => x.nome && x.link && vis(x.el));
    if (resultados.length) return { caixa: null, itens: resultados };
    // 2) genérico: o recipiente com mais filhos parecidos e com texto (cards, li, artigos)
    let melhor = null;
    for (const c of [...document.querySelectorAll('ul, ol, div, section, main, [role=list]')].slice(0, 6000)) {
      if (c.children.length < 3 || c.children.length > 300) continue;
      const f = [...c.children].filter(x => vis(x)); if (f.length < 3) continue;
      const assin = x => x.tagName + '.' + (typeof x.className === 'string' ? x.className.split(/\\s+/).slice(0, 2).join('.') : '');
      const cont = {}; for (const x of f) cont[assin(x)] = (cont[assin(x)] || 0) + 1;
      const [chave, qtd] = Object.entries(cont).sort((a, b) => b[1] - a[1])[0];
      if (qtd < 3) continue;
      const iguais = f.filter(x => assin(x) === chave), txt = iguais.map(x => textoDe(x));
      const bons = txt.filter(t => t.length >= 15 && t.length <= 1500).length;
      const nota = bons * 10 + Math.min(qtd, 40);
      if (bons >= 3 && (!melhor || nota > melhor.nota)) melhor = { nota, caixa: c, itens: iguais.map((x, i) => ({ el: x, nome: '', texto: txt[i].slice(0, 600), link: link(x) })).filter(x => x.texto.length >= 15) };
    }
    return melhor || { caixa: null, itens: [] };
  }
  let r = achar();
  for (let i = 0; i < 12 && !r.itens.length; i++) { if (!await continuar()) return { itens: [] }; await new Promise(ok => setTimeout(ok, 400)); r = achar(); }   // ainda montando
  if (mais) {
    const antes = r.itens.length, cx = r.caixa && r.caixa.scrollHeight > r.caixa.clientHeight + 20 ? r.caixa : (document.querySelector('[role=feed]') || null);
    const fim = r.itens[antes - 1]?.link;
    for (let i = 0; i < 3; i++) {
      if (!await continuar()) return { itens: [] };
      if (cx) cx.scrollTop = cx.scrollHeight; else window.scrollBy(0, innerHeight * 0.9);
      for (let k = 0; k < 4; k++) {
        await new Promise(ok => setTimeout(ok, 250)); r = achar();
        if (r.itens.length > antes || r.itens[r.itens.length - 1]?.link !== fim) break;
      }
      if (r.itens.length > antes || r.itens[r.itens.length - 1]?.link !== fim) break;
    }
    r.novos = Math.max(0, r.itens.length - antes);
  }
  const vistos = new Set(), itens = [];
  for (const it of r.itens) { const k = (it.nome || it.texto).slice(0, 80); if (vistos.has(k)) continue; vistos.add(k); itens.push(it); if (itens.length >= maximo) break; }
  if (mostrar && window.__novaCursor && await continuar()) { try { await window.__novaCursor.copiar(itens.map(i => i.el)); } catch (_) {} }
  // só texto simples volta para a NOVA (nada de objetos da página)
  const limpos = itens.map(it => ({ nome: String(it.nome || ''), texto: String(it.texto || ''), link: url(it.link) }));
  return { url: String(location.href), titulo: String(document.title), total: limpos.length, novos: r.novos == null ? null : +r.novos, itens: limpos,
    fim: !!(document.body && /Você chegou ao final da lista|You've reached the end of the list/.test(document.body.innerText)) };
  } catch (e) { return { erro: String((e && (e.stack || e.message)) || e).slice(0, 400), url: String(location.href), titulo: String(document.title), total: 0, itens: [] }; }
})`;
// reserva bem simples (só os links de lugares do Maps e o texto do cartão), se a separação normal falhar
const ITENS_SIMPLES = `(() => { const out = [], vistos = new Set();
  for (const a of document.querySelectorAll('a[href*="/maps/place/"]')) {
    const nome = String(a.getAttribute('aria-label') || '').trim(); let c = a;
    for (let i = 0; i < 6 && c.parentElement && c.parentElement.querySelectorAll('a[href*="/maps/place/"]').length === 1; i++) c = c.parentElement;
    const t = String(c.innerText || '').split(/\\n+/).map(x => x.trim()).filter(Boolean).join(' · ');
    const k = nome || t.slice(0, 60); if (!k || vistos.has(k)) continue; vistos.add(k);
    out.push({ nome, texto: t.slice(0, 600), link: typeof a.href === 'string' ? a.href : '' }); }
  return { url: String(location.href), titulo: String(document.title), total: out.length, itens: out.slice(0, 80) }; })()`;
async function navegador_extrair_itens({ mais = false, maximo = 40, pesquisa } = {}) {
  conferirPesquisa(pesquisa);
  if (!win || win.isDestroyed()) throw new Error('O navegador da NOVA não está aberto. Use navegador_abrir.');
  await liberado(); passo(mais ? 'Carregando mais resultados' : 'Separando os itens da página');
  const w = janela();
  if (pesquisa && !mesmaPagina(vivo.pagina, w.webContents.getURL())) throw new Error('A página mudou. Refaça a pesquisa para evitar misturar resultados.');
  if (!pesquisa) await estabilizar(w, 3000);
  const mostrar = !!(await setinha(w, 'rotulo', mais ? 'Carregando mais' : 'Procurando os itens'));
  // nunca fica preso: se a página não responder em 20 s, devolve vazio e a IA lê o texto
  const vazio = extra => ({ url: w.webContents.getURL(), titulo: w.webContents.getTitle(), total: 0, itens: [], ...extra });
  let r;
  try { r = await Promise.race([w.webContents.executeJavaScript(ITENS + `(${!!mais}, ${Math.max(1, Math.min(80, +maximo || 40))}, ${mostrar})`), espera(20000).then(() => vazio({ demorou: true }))]); }
  catch (e) { r = vazio({ erro: e.message }); }
  sinal?.throwIfAborted();
  if (r.erro || !r.total) {   // não deu: tenta o jeito simples (links de lugares) antes de desistir
    let s = null; try { s = await Promise.race([w.webContents.executeJavaScript(ITENS_SIMPLES), espera(8000).then(() => null)]); } catch (_) {}
    if (s && s.total) { if (r.erro) passo('Separei pelo jeito simples (o normal deu erro: ' + String(r.erro).split('\n')[0].slice(0, 120) + ')'); r = { ...s, maximo }; r.itens = r.itens.slice(0, Math.max(1, Math.min(80, +maximo || 40))); r.total = r.itens.length; }
    else if (r.erro) passo('Erro ao separar os itens: ' + String(r.erro).split('\n')[0].slice(0, 160));
  }
  await aguardarPesquisa(pesquisa);
  if (pesquisa && (!mesmaPagina(vivo.pagina, r.url) || !mesmaPagina(vivo.pagina, w.webContents.getURL()))) throw new Error('A página mudou durante a leitura.');
  ultimo = { url: r.url, titulo: r.titulo };
  passo(r.total ? `Achei ${r.total} itens na página${mais && r.novos != null ? ` (${r.novos} novos)` : ''}` : 'Não achei itens repetidos nesta página');
  return { ...r, instrucao: r.total ? 'Cada item traz o texto da página (nome, nota, endereço, telefone…). Passe para lista_adicionar SÓ o que está no texto, com fonte = link do item (ou a URL da página). Para mais itens: navegador_extrair_itens({mais:true}).' : 'Nada separado: use navegador_ler (texto da página) ou navegador_rolar e tente de novo.' };
}
// separa os itens da página e JÁ coloca na lista, com as colunas preenchidas pelo código (nome, nota, endereço, telefone, preço…)
async function lista_adicionar_da_pagina({ lista, mais = false, maximo = 40, fixos = '' } = {}) {
  if (!lista) throw new Error('Qual lista? (id ou nome)');
  const r = await navegador_extrair_itens({ mais, maximo });
  if (!r.total) return { adicionados: 0, total_na_pagina: 0, instrucao: 'Não achei itens separados nesta página. Use navegador_ler e lista_adicionar com o que estiver no texto, ou abra outra busca.' };
  const L = require('./listas');
  // fixos = "Componente=Placa de vídeo; Categoria=GPU": vai em todos os itens desta página (pedidos com várias partes)
  const fx = {}; for (const p of String(fixos || '').split(/[;\n]+/)) { const m = p.match(/^\s*([^=:]+?)\s*[=:]\s*(.+?)\s*$/); if (m) fx[m[1]] = m[2]; }
  // um valor fixo na coluna que identifica o item juntaria tudo num item só: vira "Placa de vídeo: <produto>"
  const chave = (await L.TOOLS.lista_ver({ lista })).chave;
  const nomeDe = x => x.nome || String(x.texto || '').split(/\s*[·⋅•]\s*/).find(p => p && !/^(patrocinad|an[uú]ncio)/i.test(p)) || '';
  const a = await L.TOOLS.lista_adicionar({ lista, itens: r.itens.map(x => { const it = { nome: x.nome, texto: x.texto, link: x.link || r.url, ...fx };
    const kFixo = Object.keys(fx).find(k => k.toLowerCase() === String(chave).toLowerCase()); if (kFixo) { it[kFixo] = fx[kFixo] + ': ' + nomeDe(x); } return it; }) });
  passo(`Coloquei ${a.adicionados} novos na lista (${a.total} no total)`);
  const v = await L.TOOLS.lista_ver({ lista });
  return { ...a, total_na_pagina: r.total, fim_da_pagina: r.fim, amostra: v.linhas.slice(-3).map(x => x.valores),
    instrucao: a.total >= 10 ? 'Já dá uma boa lista: chame lista_concluir (ou lista_adicionar_da_pagina({mais:true}) se ele pediu mais itens).' : 'Faltam itens? lista_adicionar_da_pagina({mais:true}) carrega mais resultados. Se estiver bom, lista_concluir.' };
}
/* VÁRIAS BUSCAS AO MESMO TEMPO: abas invisíveis (mesma sessão, mesmas regras de bloqueio) abrem as páginas em paralelo,
   separam os itens e fecham. A janela à vista continua mostrando uma delas. */
async function navegador_coletar_varios({ urls = [], maximo = 30, paralelo = 4, pesquisa } = {}, receber) {
  conferirPesquisa(pesquisa);
  const lista = (Array.isArray(urls) ? urls : [urls]).map(String).filter(Boolean).slice(0, 10);
  if (!lista.length) throw new Error('Quais páginas?');
  await liberado(); sessao();
  const { BrowserWindow } = E();
  passo(`Pesquisando ${lista.length} buscas ao mesmo tempo`);
  const um = async (u) => {
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    const b = bloqueado(u); if (b) return { url: u, erro: b, itens: [], total: 0 };
    // "fora da tela": a aba invisível desenha a página como se estivesse à vista (lojas só mostram o preço do cartão que aparece)
    const w = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: { partition: PART, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, offscreen: true } });
    try { w.webContents.setFrameRate && w.webContents.setFrameRate(15); } catch (_) {}
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('will-navigate', (e, x) => { if (bloqueado(x)) e.preventDefault(); });
    w.webContents.on('will-download', e => e.preventDefault && e.preventDefault());
    try {
      await carregarRapido(w.webContents, u, 15000, sinal); await estabilizar(w, 4000);
      await aguardarPesquisa(pesquisa);
      // uma rolada rápida pela página: os cartões de baixo também montam (preço, nome) e volta ao topo
      try { await w.webContents.executeJavaScript('(async () => { for (let i = 1; i <= 4; i++) { if ((document.body.innerText.match(/R\\$/g) || []).length >= 20) break; scrollTo(0, innerHeight * i * 0.9); await new Promise(r => setTimeout(r, 170)); } scrollTo(0, 0); })()'); } catch (_) {}
      let r = await Promise.race([w.webContents.executeJavaScript(ITENS + `(false, ${Math.max(1, Math.min(80, +maximo || 30))}, false)`), espera(20000).then(() => ({ total: 0, itens: [], demorou: true }))]).catch(e => ({ total: 0, itens: [], erro: e.message }));
      if (!r.total) { const s2 = await Promise.race([w.webContents.executeJavaScript(ITENS_SIMPLES), espera(6000).then(() => null)]).catch(() => null); if (s2 && s2.total) r = s2; }
      const res = { url: String(r.url || w.webContents.getURL() || u), titulo: String(r.titulo || w.webContents.getTitle() || ''), total: r.total || 0, itens: (r.itens || []).slice(0, maximo), ...(r.erro ? { erro: String(r.erro).split('\n')[0].slice(0, 160) } : {}) };
      passo(`${hostDe(u)}: ${res.total} itens` + (termoDaUrl(u) ? ` (“${termoDaUrl(u).slice(0, 40)}”)` : ''));
      return res;
    } catch (e) { passo(`${hostDe(u)}: não abriu (${e.message.slice(0, 80)})`); return { url: u, erro: e.message, itens: [], total: 0 }; }
    finally { try { w.destroy(); } catch (_) {} }
  };
  const out = new Array(lista.length); let prox = 0;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, +paralelo || 4, lista.length)) }, async () => { while (prox < lista.length) {
    const k = prox++;
    try { await aguardarPesquisa(pesquisa); out[k] = await um(lista[k]); receber?.(k, out[k]); }
    catch (e) { out[k] = { url: lista[k], itens: [], erro: e.message }; if (sinal?.aborted) break; }
  } }));
  return { resultados: out };
}
async function foto() {
  const w = janela(); const r = await w.webContents.executeJavaScript(SNAP);
  ultimo = { url: r.url, titulo: r.titulo };
  return r;
}
async function infoDe(n) {
  const w = janela();
  return w.webContents.executeJavaScript(`(() => { const el = document.querySelector('[data-nova-n="${+n}"]'); if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect();
    const id = [el.getAttribute('name'), el.id, el.getAttribute('autocomplete'), el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.labels && el.labels[0] && el.labels[0].innerText, el.type].filter(Boolean).join(' ');
    const rot = (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 90);
    const form = el.form || el.closest('form');
    // caixa de BUSCA (Google, Maps, lojas): Enter só pesquisa, não envia dados
    const busca = el.type === 'search' || /^(q|query|search|busca|k|s|termo|keyword|searchboxinput)$/i.test(el.getAttribute('name') || el.id || '') || !!el.closest('[role=search]') || (form && /search|busca|pesquis/i.test(form.getAttribute('action') || '')) || /pesquis|busca|buscar|search|procur/i.test((el.getAttribute('placeholder') || '') + ' ' + (el.getAttribute('aria-label') || ''));
    return { busca: !!busca, x: r.left + r.width / 2, y: r.top + r.height / 2, tag: el.tagName.toLowerCase(), tipo: (el.type || '').toLowerCase(), id, rot, editavel: el.isContentEditable || /^(input|textarea)$/i.test(el.tagName), noForm: !!form, href: el.getAttribute('href') || '' }; })()`);
}

/* ---------------- ferramentas ---------------- */
// uma abertura de cada vez: duas ao mesmo tempo se cancelam (ERR_ABORTED -3)
let filaAbrir = Promise.resolve();
const abortado = e => e && (e.code === 'ERR_ABORTED' || e.errno === -3 || /ERR_ABORTED|\(-3\)/.test(e.message || ''));
// na primeira página de uma pesquisa, o navegador ocupa a esquerda e o robô acompanha à direita
function mostrarAoLado(w, pesquisa) {
  if (w.__pesquisa === pesquisa) return;
  if (w.isMaximized?.()) w.unmaximize();
  if (tools.getConfig().entalhe !== false) w.setBounds(dividirTela(E().screen.getPrimaryDisplay().workArea).pagina);
  w.__pesquisa = pesquisa; w.show(); w.focus();
}
function navegador_abrir(a) { const p = filaAbrir.then(() => abrirUm(a)); filaAbrir = p.catch(() => {}); return p; }
async function abrirUm({ url, pesquisa } = {}) {
  conferirPesquisa(pesquisa);
  let u = String(url || '').trim(); if (!u) throw new Error('Qual site?');
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  const b = bloqueado(u); if (b) throw new Error(`Não vou usar o navegador da NOVA em ${hostDe(u) || u}: ${b}.`);
  await liberado(); passo('Abrindo ' + (hostDe(u) || u)); vivo.alvo = null;
  const w = janela();
  conferirPesquisa(pesquisa);
  if (pesquisa) mostrarAoLado(w, pesquisa); else { w.show(); w.focus(); }
  if (pesquisa) {
    await carregarRapido(w.webContents, u, 12000, sinal);
    await aguardarPesquisa(pesquisa);
    const termo = termoDaUrl(u);
    await Promise.all([estabilizar(w, 3200), setinha(w, 'pesquisar', { termo })]);
    await aguardarPesquisa(pesquisa);
    const r = await w.webContents.executeJavaScript('({url:location.href,titulo:document.title,texto:(document.body?.innerText || "").slice(0,14000)})');
    if (bloqueado(r.url)) throw new Error('Destino indisponível para pesquisa.');
    vivo.pagina = r.url; ultimo = { url: r.url, titulo: r.titulo };
    return r;
  }
  await carregarRapido(w.webContents, u); await estabilizar(w, 4000);
  const termo = termoDaUrl(w.webContents.getURL() || u);
  if (termo) await setinha(w, 'pesquisar', { termo }); else await setinha(w, 'ir', { fx: .5, fy: .35, rotulo: 'Lendo a página' });
  const r = await foto(); passo('Página aberta: ' + (r.titulo || hostDe(r.url)).slice(0, 90));
  return r;
}
async function navegador_ler() { if (!win || win.isDestroyed()) throw new Error('O navegador da NOVA não está aberto. Use navegador_abrir.'); await liberado(); const r = await foto(); passo('Lendo a página: ' + (r.titulo || hostDe(r.url)).slice(0, 90)); return r; }
async function navegador_clicar({ n, confirmado = false } = {}) {
  const w = janela(); const i = await infoDe(n); if (!i) throw new Error(`Não achei o item ${n}. Leia a página de novo (navegador_ler).`);
  if (i.href && /^https?:/i.test(i.href) && bloqueado(new URL(i.href, ultimo.url).href)) throw new Error('Esse link leva a um site que eu não uso no navegador da NOVA.');
  const sens = SENSIVEL.test(i.rot) || (i.tipo === 'submit' && i.noForm);
  if (sens && !confirmado) return { precisa_confirmar: true, acao: `clicar em “${i.rot || i.tag}” em ${hostDe(ultimo.url)}` };
  await liberado();
  // mostra antes onde vai clicar (contorno na página + na tela Navegando), por um instante
  passo(`Vou clicar em “${(i.rot || i.tag).slice(0, 60)}”`, { atual: true });
  await setinha(w, 'ir', { x: i.x, y: i.y, rotulo: 'Clicando em “' + (i.rot || i.tag).slice(0, 40) + '”' });
  try { vivo.alvo = await w.webContents.executeJavaScript(DESTACAR(+n)); } catch (_) { vivo.alvo = null; }
  await espera(900);
  try { await w.webContents.executeJavaScript(TIRAR_DESTAQUE); } catch (_) {} vivo.alvo = null;
  await espera(120);
  const p = await w.webContents.executeJavaScript(`(() => { const el = document.querySelector('[data-nova-n="${+n}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  setinha(w, 'clique');
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) w.webContents.sendInputEvent({ type, x: Math.round(p.x), y: Math.round(p.y), button: 'left', clickCount: 1 });
  await carregou(w);
  return { clicado: i.rot || i.tag, ...(await foto()) };
}
async function navegador_digitar({ n, texto = '', enter = false, confirmado = false } = {}) {
  const w = janela(); const i = await infoDe(n); if (!i) throw new Error(`Não achei o item ${n}. Leia a página de novo.`);
  if (!i.editavel) throw new Error('Esse item não é um campo de texto.');
  if (i.tipo === 'password' || CAMPO_PROIBIDO.test(i.id)) throw new Error('Esse campo é de senha, cartão ou código de segurança: isso você digita. Eu não preencho.');
  const pedeSim = enter && !confirmado && i.noForm && !i.busca;
  if (!pedeSim) { await liberado(); passo(`Digitando em “${(i.rot || i.id.split(' ')[0] || 'campo').slice(0, 50)}”: ${String(texto).slice(0, 60)}`); }
  if (pedeSim) return { precisa_confirmar: true, acao: `enviar o formulário em ${hostDe(ultimo.url)} (Enter no campo “${i.rot || i.id.split(' ')[0] || n}”)` };
  await setinha(w, 'ir', { x: i.x, y: i.y, rotulo: (enter ? 'Pesquisando “' : 'Escrevendo “') + String(texto).slice(0, 40) + '”' }); await setinha(w, 'clique');
  await w.webContents.executeJavaScript(`(() => { const el = document.querySelector('[data-nova-n="${+n}"]'); el.focus(); if (el.select) el.select(); else document.execCommand('selectAll'); })()`);
  w.webContents.insertText(String(texto));
  if (enter) { await espera(100); w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' }); w.webContents.sendInputEvent({ type: 'char', keyCode: '\r' }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' }); await carregou(w); }
  else await espera(300);
  return { digitado: String(texto).length + ' caracteres', ...(await foto()) };
}
async function navegador_escolher({ n, opcao } = {}) {
  const w = janela();
  const r = await w.webContents.executeJavaScript(`(() => { const el = document.querySelector('[data-nova-n="${+n}"]'); if (!el || el.tagName !== 'SELECT') return 'nao';
    const alvo = ${JSON.stringify(String(opcao || '').toLowerCase())}; const op = [...el.options].find(o => o.text.toLowerCase().trim() === alvo) || [...el.options].find(o => o.text.toLowerCase().includes(alvo));
    if (!op) return 'sem'; el.value = op.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return op.text; })()`);
  if (r === 'nao') throw new Error('Esse item não é uma lista de opções.');
  if (r === 'sem') throw new Error('Não achei essa opção na lista.');
  await carregou(w, 3000);
  return { escolhido: r, ...(await foto()) };
}
// procura palavras na página inteira (texto e links/botões, inclusive os que estão fora da tela): mostra onde aparecem
async function navegador_procurar({ termos = '' } = {}) {
  if (!win || win.isDestroyed()) throw new Error('O navegador da NOVA não está aberto. Use navegador_abrir.');
  const ts = String(termos).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[,;|]+|\s+/).map(x => x.trim()).filter(x => x.length > 2).slice(0, 8);
  if (!ts.length) throw new Error('Diga as palavras para procurar.');
  await liberado(); passo('Procurando na página: ' + ts.join(', ')); setinha(win, 'rotulo', 'Procurando ' + ts.join(', '));
  const r = await foto();
  const n = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const texto = await win.webContents.executeJavaScript('document.body ? document.body.innerText : ""');
  const linhas = String(texto).split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const trechos = [];
  // se pediu horário: um trecho com horário escrito (09:00, 8h) junto de dia da semana/expediente também vale (ex.: rodapé "De segunda a sexta, das 09:00 às 15:00 horas")
  const querHora = ts.some(t => /^(horario|expediente|funcionamento|hora|horas|abre|fecha)/.test(t));
  const HORA = /\b\d{1,2}\s*(h|hs|:)\s*\d{0,2}\b/i;
  const DIAS = /segunda|sexta|sabado|domingo|dias uteis|expediente|funcionamento|atendimento|horario/;
  const vistos = new Set();
  linhas.forEach((l, i) => {
    const jan = [linhas[i - 1], l, linhas[i + 1]].filter(Boolean).join(' · '); const nj = n(jan);
    let k = n(l) ? ts.filter(t => n(l).includes(t)).length : 0;
    const horaAqui = querHora && HORA.test(l) && DIAS.test(nj);
    if (k || horaAqui) { k = Math.max(k, ts.filter(t => nj.includes(t)).length, horaAqui ? Math.min(2, ts.length) : 0);
      const t = jan.slice(0, 260); if (!vistos.has(t)) { vistos.add(t); trechos.push({ k: k + (horaAqui ? 0.5 : 0), t }); } }
  });
  trechos.sort((a, b) => b.k - a.k);
  // trecho "forte": tem ao menos 2 das palavras (ou a única pedida); se pediu horário, precisa ter um horário escrito (8h, 08:00)
  const forte = x => x.k >= Math.min(2, ts.length) && (!querHora || HORA.test(x.t));
  const fortes = trechos.filter(forte), fracos = trechos.filter(x => !forte(x));
  const fmt = e => `${e.n} ${e.tipo}: ${e.rotulo}${e.vai_para ? ' → ' + e.vai_para : ''}`;
  const itens = r.elementos.map(e => ({ e, k: ts.filter(t => n(e.rotulo + ' ' + (e.vai_para || '')).includes(t)).length })).filter(x => x.k).sort((a, b) => b.k - a.k).slice(0, 15).map(x => x.e);
  const PROMETE = /contato|fale conosco|atendimento|ouvidoria|servi[cç]os|secretaria|endere[cç]|expediente|hor[aá]rio|carta de servi|institucional|sobre/i;
  const links = fortes.length ? [] : r.elementos.filter(e => PROMETE.test(e.rotulo + ' ' + (e.vai_para || ''))).slice(0, 12).map(fmt);
  return { url: r.url, titulo: r.titulo, texto_inteiro: r.texto_inteiro, procurou: ts, achou: fortes.length > 0, trechos_com_as_palavras: fortes.slice(0, 8).map(x => x.t), so_parecidos: fortes.length ? undefined : fracos.slice(0, 3).map(x => x.t), itens_que_combinam: itens.map(fmt), links_que_prometem: links.length ? links : undefined };
}
async function navegador_rolar({ direcao = 'baixo' } = {}) {
  await liberado(); passo(/cima|up/i.test(direcao) ? 'Subindo a página' : 'Rolando a página para baixo');
  const w = janela(); await setinha(w, 'ir', { fx: .5, fy: /cima|up/i.test(direcao) ? .3 : .7, rotulo: /cima|up/i.test(direcao) ? 'Subindo' : 'Rolando', ms: 400 });
  await w.webContents.executeJavaScript(`window.scrollBy({ top: ${/cima|up/i.test(direcao) ? -1 : 1} * innerHeight * 0.85 })`); await espera(dono() ? 140 : 400); return foto();
}
async function navegador_voltar() { await liberado(); passo('Voltando para a página anterior'); const w = janela(); if (w.webContents.canGoBack()) { w.webContents.goBack(); await carregou(w); } return foto(); }
async function navegador_fechar() { if (win && !win.isDestroyed()) win.close(); win = null; passo('Fechei o navegador'); vivo.pausado = vivo.controle = false; return { fechado: true }; }

// contorno no elemento que vai ser clicado; devolve a posição em fração da tela (para a tela Navegando)
const DESTACAR = n => `(() => { const el = document.querySelector('[data-nova-n="${n}"]'); if (!el) return null; const r = el.getBoundingClientRect();
  let d = document.getElementById('__nova_alvo'); if (!d) { d = document.createElement('div'); d.id = '__nova_alvo'; document.documentElement.appendChild(d); }
  d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #38d6ff;border-radius:8px;box-shadow:0 0 0 4px rgba(56,214,255,.25),0 0 18px rgba(56,214,255,.7);transition:all .2s;left:' + (r.left - 5) + 'px;top:' + (r.top - 5) + 'px;width:' + (r.width + 10) + 'px;height:' + (r.height + 10) + 'px';
  return { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight }; })()`;
const TIRAR_DESTAQUE = `(() => { const d = document.getElementById('__nova_alvo'); if (d) d.remove(); })()`;

/* ---------- tela Navegando ---------- */
async function navegador_ao_vivo({ desde = 0, imagem = true, largura = 960, painel = false } = {}) {
  const aberto = !!(win && !win.isDestroyed());
  const r = { aberto, url: aberto ? win.webContents.getURL() : ultimo.url, titulo: aberto ? win.webContents.getTitle() : ultimo.titulo, carregando: aberto && win.webContents.isLoading(),
    tarefa: vivo.tarefa, trabalho: vivo.trabalho, pausado: vivo.pausado, controle: vivo.controle, alvo: vivo.alvo, passos: painel ? vivo.passos.slice(-1) : vivo.passos.filter(p => p.n > (+desde || 0)), seq: vivo.seq };
  if (vivo.trabalho?.pesquisa && (!vivo.trabalho.fim || Date.now() - vivo.trabalho.fim < 30000)) r.pesquisa = lendoFontes() || vivo.trabalho.tipo === 'pesquisa' ? require('./robo-pesquisa').andamento(vivo.trabalho.pesquisa) : require('./pesquisador').andamento(vivo.trabalho.pesquisa);
  if (aberto && imagem) {
    try { let im = await win.webContents.capturePage(); const s = im.getSize(); if (s.width > largura) im = im.resize({ width: Math.max(320, Math.min(1600, +largura || 960)) }); if (!im.isEmpty()) r.imagem = 'data:image/jpeg;base64,' + im.toJPEG(72).toString('base64'); } catch (_) {}
  }
  return r;
}
async function navegador_pausar({ pausado = true, id } = {}) { if (id) conferirPesquisa(id); vivo.pausado = !!pausado; estadoLeitura(); passo(vivo.pausado ? 'Você pausou' : 'Você mandou continuar'); return { pausado: vivo.pausado }; }
// você assume: a janela do navegador vem para a frente e a IA espera até você devolver
async function navegador_controle({ ativo = true, id } = {}) {
  if (id) conferirPesquisa(id);
  vivo.controle = !!ativo; estadoLeitura(); passo(vivo.controle ? 'Você assumiu o controle' : 'Você devolveu o controle para a NOVA');
  if (vivo.controle && win && !win.isDestroyed()) { win.show(); win.focus(); }
  return { controle: vivo.controle };
}
async function navegador_tarefa({ texto = '' } = {}) { vivo.tarefa = String(texto).slice(0, 300); return { ok: true }; }
/* TRABALHO DE LISTA (o robô acompanha): "inicio" → o robô mostra a navegação ao vivo; "fim" com a lista pronta → abre a
   FOLHA (tela em branco que vai escrevendo a lista, item por item). */
let base = '', folha = null;
function setBase(url) { base = String(url || ''); }
function abrirFolha(id, rapido, parcial) {
  if (!base) return false;
  const { BrowserWindow, screen, shell } = E();
  const url = base + 'nova-folha.html?id=' + encodeURIComponent(id) + (rapido ? '&rapido=1' : '') + (parcial ? '&parcial=1' : '');
  if (folha && !folha.isDestroyed()) { folha.loadURL(url); folha.show(); folha.focus(); return true; }
  const wa = screen.getPrimaryDisplay().workArea, w = Math.min(1040, wa.width - 80), h = Math.min(720, wa.height - 80);
  folha = new BrowserWindow({ width: w, height: h, x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + (wa.height - h) / 2), title: 'NOVA · lista', backgroundColor: '#ffffff', autoHideMenuBar: true, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  folha.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https?:/i.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  folha.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(base)) { e.preventDefault(); if (/^https?:/i.test(u)) shell.openExternal(u); } });
  folha.once('ready-to-show', () => { folha.show(); folha.focus(); });
  folha.on('closed', () => { folha = null; });
  folha.loadURL(url);
  return true;
}
// Montar PC: as opções lado a lado (src/montador.js), na mesma ideia da folha
let montadorW = null;
function abrirMontador(id, novo) {
  if (!base) return false;
  const { BrowserWindow, screen, shell } = E(); if (!BrowserWindow) return false;
  const url = base + 'montador.html' + (id ? '?id=' + encodeURIComponent(id) : novo ? '?' + new URLSearchParams({ novo: '1', uso: String(novo.uso || ''), teto: String(+novo.teto || ''), cliente: String(novo.cliente || '').slice(0, 60) }) : '');
  if (montadorW && !montadorW.isDestroyed()) { montadorW.loadURL(url); montadorW.show(); montadorW.focus(); return true; }
  const wa = screen.getPrimaryDisplay().workArea, w = Math.min(1320, wa.width - 40), h = Math.min(820, wa.height - 40);
  montadorW = new BrowserWindow({ width: w, height: h, minWidth: 420, minHeight: 480, x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + (wa.height - h) / 2), title: 'NOVA · Montar PC', backgroundColor: '#000000', autoHideMenuBar: true, show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  montadorW.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:/i.test(u)) shell.openExternal(u); return { action: 'deny' }; });
  montadorW.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(base)) { e.preventDefault(); if (/^https:/i.test(u)) shell.openExternal(u); } });
  montadorW.once('ready-to-show', () => { montadorW.show(); montadorW.focus(); });
  montadorW.on('closed', () => { montadorW = null; });
  montadorW.loadURL(url);
  return true;
}
async function navegador_trabalho({ estado = '', tipo = 'lista', titulo = '', lista = '', montador = '', ok = false, motivo = '', folha: comFolha = true, rapido = false, pesquisa, parcial } = {}, signal) {
  if (dono() && (pesquisa !== dono() || estado === 'inicio')) throw new Error('Outra pesquisa está usando o navegador.');
  if (estado === 'inicio') {
    if (pesquisa && vivo.trabalho && !vivo.trabalho.fim) throw new Error('Já existe uma navegação em andamento.');
    velSetinha = rapido ? 2.5 : 1;
    sinal = signal;
    sinal?.addEventListener('abort', estadoLeitura, { once: true });
    vivo.trabalho = { tipo: tipo === 'pesquisa' ? 'pesquisa' : 'lista', pesquisa, rapido, titulo: String(titulo || vivo.tarefa).slice(0, 200), inicio: Date.now(), fim: null };
    avisarRobo();
    return { ok: true };
  }
  if (estado === 'fim') {
    if (pesquisa && pesquisa !== dono()) return { ok: false };
    velSetinha = 1;
    sinal?.removeEventListener('abort', estadoLeitura);
    sinal = null;
    vivo.pausado = vivo.controle = false;
    estadoLeitura();
    vivo.trabalho = { ...(vivo.trabalho || { tipo: 'lista', titulo: String(titulo).slice(0, 200), inicio: Date.now() }), fim: Date.now(), ok: !!ok, parcial: !!parcial, lista: lista || null, motivo: String(motivo || '').slice(0, 300) };
    avisarRobo();
    const abriu = !!(ok && lista && comFolha && tools.getConfig().listaFolha !== false && (montador ? abrirMontador(montador) : abrirFolha(lista, rapido, parcial)));
    vivo.trabalho.folha = abriu;
    return { ok: true, folha: abriu };
  }
  throw new Error('estado: inicio ou fim');
}

/* ---------------- vigia de Downloads (imagem do ChatGPT etc.) ---------------- */
let vigiaDl = null;
function previa(p) {
  try { const { nativeImage } = E(); let im = nativeImage.createFromPath(p); if (im.isEmpty()) return null; const s = im.getSize(); if (s.width > 1400) im = im.resize({ width: 1400 }); return 'data:image/jpeg;base64,' + im.toJPEG(85).toString('base64'); } catch (_) { return null; }
}
async function baixados_vigiar({ minutos = 20, tipo = 'imagem' } = {}) {
  const dir = tools.knownFolders().downloads;
  if (vigiaDl) { try { vigiaDl.w.close(); } catch (_) {} clearTimeout(vigiaDl.t); }
  const EXT = tipo === 'imagem' ? /\.(png|jpe?g|webp|gif)$/i : /\.[a-z0-9]{2,5}$/i;
  const antes = new Set(fs.readdirSync(dir));
  const visto = new Set();
  const conferir = nome => {
    if (!nome || antes.has(nome) || visto.has(nome) || !EXT.test(nome) || /\.(crdownload|part|tmp)$/i.test(nome)) return;
    visto.add(nome);   // fs.watch avisa várias vezes do mesmo arquivo: só um acompanhamento por arquivo
    const p = path.join(dir, nome); let t0 = -1;
    const est = () => { let st; try { st = fs.statSync(p); } catch (_) { return; }
      if (st.size > 0 && st.size === t0) { tools.pushEvent('arquivo_baixado', `Chegou na sua pasta Downloads: ${nome}`, { caminho: p, nome, previa: tipo === 'imagem' ? previa(p) : null }); }
      else { t0 = st.size; setTimeout(est, 900); } };
    setTimeout(est, 600);
  };
  const w = fs.watch(dir, (_ev, nome) => conferir(nome && String(nome)));
  const t = setTimeout(() => { try { w.close(); } catch (_) {} vigiaDl = null; }, Math.min(120, Math.max(1, +minutos || 20)) * 60000);
  vigiaDl = { w, t };
  return { vigiando: dir, por_minutos: Math.min(120, Math.max(1, +minutos || 20)) };
}

const TOOLS = { navegador_coletar_varios, lista_adicionar_da_pagina, navegador_trabalho, navegador_extrair_itens, navegador_ao_vivo, navegador_pausar, navegador_controle, navegador_tarefa, navegador_abrir, navegador_ler, navegador_procurar, navegador_clicar, navegador_digitar, navegador_escolher, navegador_rolar, navegador_voltar, navegador_fechar, baixados_vigiar };
// A janela reservada só aceita movimentos do próprio pesquisador até o término.
const pesquisa = { navegador_abrir, navegador_extrair_itens, navegador_coletar_varios, navegador_trabalho, navegador_tarefa, aguardarPesquisa };
// peças para ler fontes à vista (src/navegador-fontes.js); só funcionam para o dono da pesquisa em andamento
let parado = 0;   // quanto tempo ele deixou pausado ou no controle (não conta no limite da pesquisa)
const interno = { carregarRapido, estabilizar, aguardarPesquisa: async id => { const t = Date.now(); await aguardarPesquisa(id); parado += Date.now() - t; }, bloqueado, CURSOR, sinal: () => sinal, comSetinha: () => tools.getConfig().navegadorCursor !== false, cpos: p => p ? (cpos = p) : cpos,
  preparar: id => { conferirPesquisa(id); const w = janela(); mostrarAoLado(w, id); return w; }, pagina: (url, titulo) => { vivo.pagina = url; ultimo = { url, titulo }; } };
Object.assign(pesquisa, { parado: () => parado, ocupado: () => !!(vivo.trabalho && !vivo.trabalho.fim), aberto: () => !!(win && !win.isDestroyed()), fechar: () => navegador_fechar(), bloqueado, buscar: o => require('./navegador-fontes').buscar(interno, o), ler: o => require('./navegador-fontes').ler(interno, o), voltar: o => require('./navegador-fontes').voltar(interno, o) });
for (const nome of ['navegador_abrir','navegador_extrair_itens','navegador_coletar_varios','navegador_trabalho','navegador_clicar','navegador_digitar','navegador_escolher','navegador_procurar','navegador_rolar','navegador_voltar','navegador_fechar']) {
  const fn = TOOLS[nome];
  TOOLS[nome] = async a => { conferirPesquisa(); return fn(a); };
}
module.exports = { TOOLS, pesquisa, dividirTela, setBase, abrirMontador, setAvisarRobo: f => { avisarRobo = f; }, _t: { mesmaPagina, ITENS, ITENS_SIMPLES, CURSOR, termoDaUrl, abortado, bloqueado, SENSIVEL, CAMPO_PROIBIDO, SNAP, vivo, passo, liberado, DESTACAR } };
