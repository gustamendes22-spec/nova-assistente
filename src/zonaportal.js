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

function protege(w) {
  // links que abririam outra janela vão para o navegador normal; nada de navegar para fora do portal na janela escondida
  w.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) E().shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.setAudioMuted(true);
}
function janelaLeitora() {
  clearTimeout(fecharT);
  // fica aberta 10 min depois da última leitura (a vigia lê a cada 2 min): a mesma janela/aba durante toda a vigia
  fecharT = setTimeout(() => { try { leitor && !leitor.isDestroyed() && leitor.destroy(); } catch (_) {} leitor = null; }, 10 * 60e3);
  if (leitor && !leitor.isDestroyed()) return leitor;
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
    // pagina geral do eFacil, sem cidade escolhida: a sessao caiu (cidade e login se perdem juntos)
    const semPraca = !linhas.length && /selecione\\W+pracas de estacionamento/.test(texto);
    if (semPraca) return { pw, linhas, semResultado: false, semPraca: true };
    // a página ainda é a de ANTES do clique em Pesquisar (com a tabela do outro carro, ou o "nenhum registro" dele)?
    const mesma = !pesquisar && typeof window.__novaAntes === 'string' && window.__novaAntes === texto;
    if (!pesquisar || pw) return { pw, linhas, semResultado, mesma };
    const rot = i => (i.name || '') + ' ' + (i.id || '') + ' ' + (i.placeholder || '') + ' ' + ((i.labels && i.labels[0] && i.labels[0].innerText) || '');
    const inp = [...document.querySelectorAll('input')].find(i => vis(i) && /placa/i.test(rot(i)));
    const btn = [...document.querySelectorAll('button, input[type=submit], input[type=button], a')].find(b => vis(b) && /pesquisar/i.test(b.innerText || b.value || ''));
    if (!inp || !btn) return { pw, linhas, semResultado, clicou: false, achouCampo: !!inp, achouBotao: !!btn, menu: [...document.querySelectorAll('a')].filter(vis).filter(a => /regulariz/.test(n(a.innerText))).map(a => a.href).slice(0, 3) };
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(inp, placa); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    window.__novaAntes = texto;   // marca a página de antes: a leitura só vale quando ela mudar (navegou ou a tabela trocou)
    setTimeout(() => btn.click(), 60);
    return { pw, linhas: [], clicou: true };
  })(${JSON.stringify(placa)}, ${pesquisar ? 'true' : 'false'})`;
}

// uma leitura por vez: com dois carros (ou "Estacionei" durante a conferência do outro) as duas usavam a MESMA janela
// escondida ao mesmo tempo, uma recarregava a página no meio da outra e a NOVA achava que era falta de login
let fila = Promise.resolve();
function lerPortal(a) { const p = fila.then(() => lerPortal1(a)); fila = p.catch(() => {}); return p; }
async function lerPortal1({ placa, url }) {
  if (!hostOk(url)) throw new Error('Endereço do portal inesperado.');
  const w = janelaLeitora();
  await w.loadURL(url).catch(e => {
    if (/ERR_ABORTED/.test(e.message)) return;
    if (/ERR_CERT/.test(e.message)) throw new Error('o certificado do portal não é válido agora (não vou ignorar isso). Tente mais tarde.');
    throw new Error('Não consegui abrir o portal (' + e.message.replace(/^.*?(ERR_\w+).*$/, '$1') + ').');
  });
  // a página pode demorar para montar: espera o campo/botão (ou a tela de login) por até ~8 s antes de concluir qualquer coisa
  let r0 = null;
  for (let i = 0; i < 8; i++) {
    await espera(i ? 1000 : 800);
    try { r0 = await w.webContents.executeJavaScript(script(placa, true)); } catch (_) { r0 = null; continue; }
    if (r0.pw || r0.semPraca || r0.clicou || r0.linhas.length || r0.semResultado || r0.achouCampo || r0.achouBotao) break;
  }
  // abriu o portal mas não a pesquisa (o portal "lembra" a última tela): entra pelo menu "Regularizar", como você faria
  if (r0 && !r0.pw && !r0.semPraca && !r0.clicou && !r0.achouCampo && !r0.achouBotao && !r0.linhas.length && !r0.semResultado && (r0.menu || []).some(hostOk)) {
    const alvo = r0.menu.find(hostOk);
    await w.loadURL(alvo).catch(() => {});
    for (let i = 0; i < 6; i++) { await espera(i ? 1000 : 800); try { r0 = await w.webContents.executeJavaScript(script(placa, true)); } catch (_) { continue; } if (r0.pw || r0.semPraca || r0.clicou || r0.linhas.length || r0.semResultado || r0.achouCampo || r0.achouBotao) break; }
  }
  if (!r0) throw new Error('O portal não carregou a tempo. Tento de novo na próxima conferência.');
  const onde = () => { try { const u = new URL(w.webContents.getURL()); return (u.pathname + u.search).slice(0, 120); } catch (_) { return ''; } };
  if (r0.pw) return { precisaLogin: true, onde: onde(), senha_na_tela: true };
  if (r0.semPraca) return { precisaLogin: true, onde: onde(), sem_cidade: true };
  if (!r0.clicou) {
    if (r0.linhas.length || r0.semResultado) return { linhas: r0.linhas };
    // sem campo e sem botão: só é "falta de login" se o portal mandou para uma tela de login/entrada
    if (!r0.achouCampo && !r0.achouBotao) { const u = w.webContents.getURL(); if (/login|entrar|acesso|autentic/i.test(u) || !/regulariza/i.test(u)) return { precisaLogin: true, onde: onde() }; throw new Error('O portal abriu, mas a tela de pesquisa não apareceu. Tento de novo na próxima conferência.'); }
    throw new Error('Não achei o campo da placa ou o botão Pesquisar no portal.');
  }
  // depois do clique a página pode recarregar (o script some no meio): tenta ler por até 15 s
  // v2.53.8: só aceita o resultado quando a página MUDOU depois do clique e a tabela é desta placa. Antes, com dois
  // carros, a leitura do 2º carro podia pegar a tabela que ainda estava na tela (do 1º carro, ou o "nenhum registro" dele)
  // e o aviso do 2º carro passava sem alerta.
  const so = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let ult = null, valido = false;
  for (let i = 0; i < 15; i++) {
    await espera(1000);
    try { ult = await w.webContents.executeJavaScript(script(placa, false)); } catch (_) { continue; }
    if (ult.pw) return { precisaLogin: true, onde: onde(), senha_na_tela: true };
    if (ult.mesma) continue;
    const comPlaca = ult.linhas.filter(l => so(l.placa));
    if (comPlaca.length && !comPlaca.some(l => so(l.placa) === so(placa))) continue;   // tabela de outra placa: ainda carregando
    if (ult.linhas.length || ult.semResultado) { valido = true; break; }
    if (ult.semPraca) return { precisaLogin: true, onde: onde(), sem_cidade: true };
  }
  // mesma página por 15 s sem tabela de outra placa: a pesquisa respondeu igual (ex.: "nenhum registro" nos dois carros)
  if (!valido && ult && ult.mesma && (ult.linhas.length || ult.semResultado) && !ult.linhas.some(l => so(l.placa) && so(l.placa) !== so(placa))) valido = true;
  if (!valido) throw new Error('A pesquisa da placa ' + placa + ' não trouxe resultado a tempo. Tento de novo na próxima conferência.');
  return { linhas: ult.linhas };
}

function abrirPortal(url) {
  if (!hostOk(url)) throw new Error('Endereço do portal inesperado.');
  if (loginWin && !loginWin.isDestroyed()) { loginWin.show(); loginWin.focus(); return; }
  loginWin = new (E().BrowserWindow)({ width: 1100, height: 820, title: 'eFácil — zona azul (login seu, a NOVA não vê a senha)', autoHideMenuBar: true, webPreferences: PREFS });
  protege(loginWin);
  loginWin.on('page-title-updated', e => e.preventDefault());
  loginWin.on('closed', () => { loginWin = null; });
  loginWin.loadURL(url).catch(() => {});
}

/* ---------- e-Tíquete para CANCELAR um aviso (emitir dentro dos 10 minutos cancela sozinho) ----------
   A NOVA abre a "Emissão de e-Tíquete" numa janela VISÍVEL (mesma sessão do login), preenche placa, tarifa de 1 hora,
   1 período e "Utilizar saldo atual", confere o total e o saldo, e para no captcha: quem resolve o captcha é você
   (digitando na janela, ou respondendo a imagem no Telegram — aí a NOVA só digita a sua resposta e clica em Gerar).
   Ela nunca resolve captcha sozinha, nunca digita senha e nunca paga outro valor. */
let emissaoWin = null;
function scriptEmissao(placa, captcha, gerar, valor) {
  return `(function (placa, captcha, gerar, valor) {
    const vis = el => !!el && el.offsetParent !== null;
    const n = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/\\s+/g, ' ').trim();
    const so = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const body = n(document.body ? document.body.innerText : '');
    const pw = [...document.querySelectorAll('input[type=password]')].some(vis);
    const ehEmissao = /emissao de e-?tiquete/.test(body);
    // o campo de um rótulo ("SALDO ATUAL", "Placa", "Total R$"…): o input/select na mesma linha do rótulo
    function campo(re) {
      const rots = [...document.querySelectorAll('span,label,div,td,th,button,p,b,strong')].filter(e => vis(e) && e.children.length <= 1 && re.test(n(e.innerText)) && n(e.innerText).length < 30);
      for (const r of rots) { let p = r.parentElement; for (let k = 0; k < 3 && p; k++, p = p.parentElement) { const c = [...p.querySelectorAll('input,select')].find(x => vis(x) && x.type !== 'checkbox' && x.type !== 'hidden'); if (c) return c; } }
      return null;
    }
    const val = c => !c ? '' : c.tagName === 'SELECT' ? (c.options[c.selectedIndex] ? c.options[c.selectedIndex].text : '') : c.value;
    const num = t => { const m = String(t || '').replace(/\\./g, '').replace(',', '.').match(/-?\\d+(\\.\\d+)?/); return m ? +m[0] : null; };
    const escolhe = (sel, re) => { if (!sel || sel.tagName !== 'SELECT') return false; const o = [...sel.options].find(o => re.test(n(o.text))); if (!o) return false; if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } return true; };
    const setv = (inp, v) => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; d.call(inp, v); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
    if (pw) return { pw: true };
    if (!ehEmissao && /selecione\\W+pracas de estacionamento/.test(body)) return { pw: true, semPraca: true };
    if (!ehEmissao) { const links = [...document.querySelectorAll('a')].filter(vis).map(a => ({ t: n(a.innerText), h: a.href })); return { ehEmissao: false, links }; }
    const cPlaca = campo(/^placa$/), cTarifa = campo(/^tarifa$/), cPer = campo(/^periodos?$/), cTotal = campo(/^total r\\$$/), cSaldo = campo(/^saldo atual$/);
    const cPag = [...document.querySelectorAll('select')].find(s => vis(s) && [...s.options].some(o => /saldo/.test(n(o.text))));
    const cCap = [...document.querySelectorAll('input')].find(i => vis(i) && /captcha/i.test((i.placeholder || '') + ' ' + (i.name || '') + ' ' + (i.id || '')));
    const img = cCap ? [...document.querySelectorAll('img')].filter(vis).sort((a, b) => Math.abs(a.getBoundingClientRect().top - cCap.getBoundingClientRect().top) - Math.abs(b.getBoundingClientRect().top - cCap.getBoundingClientRect().top)).find(i => i.getBoundingClientRect().bottom <= cCap.getBoundingClientRect().top + 4) : null;
    const btn = [...document.querySelectorAll('button,input[type=submit],input[type=button],a')].find(b => vis(b) && /gerar e-?tiquete/.test(n(b.innerText || b.value)));
    if (!gerar) {
      if (cPlaca && so(val(cPlaca)) !== so(placa)) { if (cPlaca.tagName === 'SELECT') { const o = [...cPlaca.options].find(o => so(o.text) === so(placa)); if (o) { cPlaca.value = o.value; cPlaca.dispatchEvent(new Event('change', { bubbles: true })); } } else setv(cPlaca, placa); }
      // tarifa de 1 hora (o texto varia: "1 Hora", "1 hora(s)", "01:00", "60 minutos"); períodos = 1 (select ou campo de número)
      escolhe(cTarifa, /(^|\\D)0?1 ?h(ora)?s?\\b|(^|\\D)0?1:00\\b|\\b60 ?min/) || escolhe(cTarifa, /\\b1 hora/);
      if (cPer && cPer.tagName === 'SELECT') escolhe(cPer, /^0?1$/); else if (cPer && String(cPer.value).trim() !== '1') setv(cPer, '1');
      escolhe(cPag, /saldo/);
    }
    const r = { ehEmissao: true, placa: val(cPlaca), tarifa: val(cTarifa), periodos: val(cPer), pagamento: val(cPag), total: num(val(cTotal)), saldo: num(val(cSaldo)), temCaptcha: !!cCap, temBotao: !!btn, opcoesTarifa: cTarifa && cTarifa.tagName === 'SELECT' ? [...cTarifa.options].map(o => o.text.trim()).slice(0, 8) : [],
      captchaRect: img ? (b => ({ x: Math.round(b.left), y: Math.round(b.top), width: Math.round(b.width), height: Math.round(b.height) }))(img.getBoundingClientRect()) : null };
    if (gerar && cCap && btn) {
      // trava: só clica se for a placa certa, o total exato e pagando com o saldo
      if (so(r.placa) !== so(placa)) { r.recusado = 'a placa na tela (' + r.placa + ') não é a ' + placa; return r; }
      if (r.total == null || Math.abs(r.total - valor) > 0.001) { r.recusado = 'o total na tela é R$ ' + r.total + ', não R$ ' + valor + ' (tarifa: ' + (r.tarifa || '?') + ', períodos: ' + (r.periodos || '?') + (r.opcoesTarifa.length ? '; opções de tarifa: ' + r.opcoesTarifa.join(' | ') : '') + ')'; return r; }
      if (!/saldo/.test(n(r.pagamento))) { r.recusado = 'o pagamento não está em "Utilizar saldo atual"'; return r; }
      if (r.saldo != null && r.saldo < valor) { r.recusado = 'saldo insuficiente (R$ ' + r.saldo + ')'; return r; }
      setv(cCap, captcha); setTimeout(() => btn.click(), 80); r.clicou = true;
    }
    return r;
  })(${JSON.stringify(placa)}, ${JSON.stringify(captcha || '')}, ${gerar ? 'true' : 'false'}, ${JSON.stringify(+valor || 0)})`;
}
function janelaEmissao() {
  if (emissaoWin && !emissaoWin.isDestroyed()) return emissaoWin;
  emissaoWin = new (E().BrowserWindow)({ width: 1180, height: 860, title: 'eFácil — e-Tíquete para cancelar o aviso (o captcha é com você)', autoHideMenuBar: true, show: false, webPreferences: PREFS });
  protege(emissaoWin);
  emissaoWin.on('page-title-updated', e => e.preventDefault());
  emissaoWin.webContents.on('will-navigate', (e, url) => { if (!hostOk(url)) e.preventDefault(); });
  emissaoWin.on('closed', () => { emissaoWin = null; });
  return emissaoWin;
}
function prepararEmissao(a) { const p = fila.then(() => prepararEmissao1(a)); fila = p.catch(() => {}); return p; }
async function prepararEmissao1({ placa, url, urlEmissao, mostrar = true, valor }) {
  const w = janelaEmissao();
  let alvo = urlEmissao && hostOk(urlEmissao) ? urlEmissao : url;
  if (!hostOk(alvo)) throw new Error('Endereço do portal inesperado.');
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    await w.loadURL(alvo).catch(e => { if (!/ERR_ABORTED/.test(e.message)) throw new Error('Não consegui abrir o portal (' + e.message.replace(/^.*?(ERR_\w+).*$/, '$1') + ').'); });
    await espera(900);
    let r = await w.webContents.executeJavaScript(scriptEmissao(placa, '', false));
    if (r.pw) { w.show(); return { precisaLogin: true }; }
    if (r.ehEmissao) {
      // o total recalcula depois de escolher tarifa/períodos (às vezes pelo servidor): reaplica e relê por até ~8 s
      for (let k = 0; k < 8; k++) {
        await espera(1000);
        r = await w.webContents.executeJavaScript(scriptEmissao(placa, '', false));
        if (!r.ehEmissao || (valor && r.total != null && Math.abs(r.total - valor) < 0.001)) break;
      }
      let png = null;
      if (r.captchaRect && r.captchaRect.width > 10) { try { png = (await w.webContents.capturePage(r.captchaRect)).toPNG(); } catch (_) {} }
      if (mostrar) { w.show(); w.focus(); }
      return { ...r, url: w.webContents.getURL(), captchaPng: png };
    }
    // não é a emissão: segue só um link de e-Tíquete/emissão. NUNCA "Início": ele leva à página geral do eFácil,
    // que tira a cidade (São Roque) da sessão e derruba o login (era isso que quebrava a vigia desde a v2.49)
    const l = (r.links || []).find(x => /emissao|e-?tiquetes?/.test(x.t) && !/^inicio$/.test(x.t) && hostOk(x.h));
    if (!l) break; alvo = l.h;
  }
  throw new Error('Não achei a tela "Emissão de e-Tíquete" no portal.');
}
function emitir(a) { const p = fila.then(() => emitir1(a)); fila = p.catch(() => {}); return p; }
async function emitir1({ placa, captcha, valor }) {
  const w = emissaoWin; if (!w || w.isDestroyed()) throw new Error('A janela da emissão foi fechada. Vou preparar de novo.');
  // reaplica placa/1 hora/1 período/saldo (a página pode ter voltado ao padrão enquanto você lia o captcha) e espera o total recalcular
  try { const r0 = await w.webContents.executeJavaScript(scriptEmissao(placa, '', false)); if (r0 && r0.ehEmissao) await espera(1500); } catch (_) {}
  const r = await w.webContents.executeJavaScript(scriptEmissao(placa, captcha, true, valor));
  if (!r.ehEmissao) throw new Error('A janela não está mais na emissão do e-Tíquete.');
  if (r.recusado) return { recusado: r.recusado };
  if (!r.clicou) throw new Error('Não achei o campo do captcha ou o botão "Gerar e-Tíquete".');
  let txt = '';
  for (let i = 0; i < 15; i++) { await espera(1000); try { txt = await w.webContents.executeJavaScript('(document.body ? document.body.innerText : "").slice(0, 3000)'); } catch (_) { continue; } if (/sucesso|gerad[oa]|emitid[oa]|inv[aá]lid|incorret|errad|insuficiente|n[aã]o foi poss/i.test(txt)) break; }
  return { texto: txt };
}
module.exports = { lerPortal, abrirPortal, prepararEmissao, emitir, _t: { script, hostOk, scriptEmissao } };
