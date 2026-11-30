// NOVA — janela do portal do eFácil (lado Electron do src/zonaazul.js).
// Uma sessão separada ("persist:zonaazul"): o usuário faz o login ele mesmo na janela visível; a leitura usa uma
// janela escondida na mesma sessão, preenche a placa e clica em "Pesquisar" como ele faria, e lê a tabela.
// A NOVA não lê, não digita e não guarda senha. Sem scripts da NOVA na página além da leitura/pesquisa.
const E = () => require('electron');   // só carrega dentro do Electron (os testes usam o script de leitura sem ele)

const PART = 'persist:zonaazul';
const PREFS = { partition: PART, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false };
let leitor = null, fecharT = null, loginWin = null;
const espera = ms => new Promise(r => setTimeout(r, ms));
const hostOk = u => { try { return /(^|\.)estacionamentofacil\.com\.br$/i.test(new URL(u).hostname); } catch (_) { return false; } };

// O eFácil só tem o site em http (o https dele tem certificado de outro nome). Se o Chromium tentar trocar para
// https sozinho, a requisição volta para o mesmo endereço em http, como o Chrome do usuário abre. O certificado
// inválido NUNCA é aceito; só nesta sessão separada e só para o domínio do portal.
let sessaoPronta = false;
function preparaSessao() {
  if (sessaoPronta) return; sessaoPronta = true;
  const ses = E().session.fromPartition(PART);
  ses.webRequest.onBeforeRequest({ urls: ['https://estacionamentofacil.com.br/*', 'https://www.estacionamentofacil.com.br/*'] }, (d, cb) => {
    cb({ redirectURL: 'http://' + d.url.slice('https://'.length) });
  });
}
function protege(w) {
  // links que abririam outra janela vão para o navegador normal; nada de navegar para fora do portal na janela escondida
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) E().shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.setAudioMuted(true);
}
function janelaLeitora() {
  clearTimeout(fecharT);
  fecharT = setTimeout(() => { try { leitor && !leitor.isDestroyed() && leitor.destroy(); } catch (_) {} leitor = null; }, 90000);
  if (leitor && !leitor.isDestroyed()) return leitor;
  preparaSessao();
  leitor = new (E().BrowserWindow)({ show: false, width: 1280, height: 900, webPreferences: PREFS });
  protege(leitor);
  leitor.webContents.on('will-navigate', (e, url) => { if (!hostOk(url)) e.preventDefault(); });
  return leitor;
}

// roda na página: confere login, lê a tabela de avisos e (se pedido) preenche a placa e clica em Pesquisar
function script(placa, pesquisar) {
  return `(function (placa, pesquisar) {
    const vis = el => !!el && el.offsetParent !== null;
    const n = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim();
    const pw = [...document.querySelectorAll('input[type=password]')].some(vis);
    const linhas = [];
    for (const t of document.querySelectorAll('table')) {
      let head = null;
      for (const r of t.rows) {
        const cells = [...r.cells].map(c => (c.innerText || '').trim());
        if (!head && cells.some(c => n(c) === 'aviso')) { head = cells.map(n); continue; }
        const av = cells.find(c => /\\bAV\\d{5,}/i.test(c)); if (!av) continue;
        const get = (re, i) => { if (head) { const k = head.findIndex(h => re.test(h)); if (k >= 0) return cells[k] || ''; } return cells[i] || ''; };
        linhas.push({ aviso: av.match(/AV\\d+/i)[0].toUpperCase(), data: get(/^data/, 1), placa: get(/placa/, 2), marca: get(/marca/, 3), local: get(/local/, 4), motivo: get(/motivo/, 5), situacao: get(/situa/, 6) });
      }
    }
    const texto = n(document.body ? document.body.innerText : '').slice(0, 4000);
    const semResultado = /nenhum (registro|aviso|resultado)|nao (foram )?encontrad|sem (registros|avisos)/.test(texto);
    if (!pesquisar || pw) return { pw, linhas, semResultado };
    const rot = i => (i.name || '') + ' ' + (i.id || '') + ' ' + (i.placeholder || '') + ' ' + ((i.labels && i.labels[0] && i.labels[0].innerText) || '');
    const inp = [...document.querySelectorAll('input')].find(i => vis(i) && /placa/i.test(rot(i)));
    const btn = [...document.querySelectorAll('button, input[type=submit], input[type=button], a')].find(b => vis(b) && /pesquisar/i.test(b.innerText || b.value || ''));
    if (!inp || !btn) return { pw, linhas, semResultado, clicou: false, achouCampo: !!inp, achouBotao: !!btn };
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(inp, placa); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(() => btn.click(), 60);
    return { pw, linhas: [], clicou: true };
  })(${JSON.stringify(placa)}, ${pesquisar ? 'true' : 'false'})`;
}

async function lerPortal({ placa, url }) {
  if (!hostOk(url)) throw new Error('Endereço do portal inesperado.');
  const w = janelaLeitora();
  await w.loadURL(url).catch(e => {
    if (/ERR_ABORTED/.test(e.message)) return;
    if (/ERR_CERT/.test(e.message)) throw new Error('o portal tentou abrir em https e o certificado do site é inválido (não vou ignorar isso). Me mande um print dessa mensagem.');
    if (/ERR_TOO_MANY_REDIRECTS/.test(e.message)) throw new Error('o portal fica mandando para o https (que tem certificado inválido) e não abre em http. Me mande um print.');
    throw new Error('Não consegui abrir o portal (' + e.message.replace(/^.*?(ERR_\w+).*$/, '$1') + ').');
  });
  await espera(800);
  const r0 = await w.webContents.executeJavaScript(script(placa, true));
  if (r0.pw) return { precisaLogin: true };
  if (!r0.clicou) {
    if (r0.linhas.length || r0.semResultado) return { linhas: r0.linhas };
    if (!r0.achouCampo && !r0.achouBotao) return { precisaLogin: true };          // não está na tela de pesquisa: quase sempre é o login
    throw new Error('Não achei o campo da placa ou o botão Pesquisar no portal.');
  }
  // depois do clique a página pode recarregar (o script some no meio): tenta ler por até 15 s
  let ult = null;
  for (let i = 0; i < 15; i++) {
    await espera(1000);
    try { ult = await w.webContents.executeJavaScript(script(placa, false)); } catch (_) { continue; }
    if (ult.pw) return { precisaLogin: true };
    if (ult.linhas.length || ult.semResultado) break;
  }
  return { linhas: ult ? ult.linhas : [] };
}

function abrirPortal(url) {
  if (!hostOk(url)) throw new Error('Endereço do portal inesperado.');
  if (loginWin && !loginWin.isDestroyed()) { loginWin.show(); loginWin.focus(); return; }
  preparaSessao();
  loginWin = new (E().BrowserWindow)({ width: 1100, height: 820, title: 'eFácil — zona azul (login seu, a NOVA não vê a senha)', autoHideMenuBar: true, webPreferences: PREFS });
  protege(loginWin);
  loginWin.on('page-title-updated', e => e.preventDefault());
  loginWin.on('closed', () => { loginWin = null; });
  loginWin.loadURL(url).catch(() => {});
}

module.exports = { lerPortal, abrirPortal, _t: { script, hostOk } };
