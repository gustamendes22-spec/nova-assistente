// NOVA — o navegador lendo FONTES numa pesquisa, à vista: busca, vai até o resultado, abre, lê e, se o site atrapalha, volta.
// Só faz movimentos de leitura: nada de preencher, aceitar cookies, resolver verificação ou entrar em conta. Quem escolhe os sites e
// decide o que fazer com o texto é src/robo-pesquisa.js. "N" são as peças internas de src/navegador.js.

// endereço de verdade por trás dos redirecionadores dos buscadores
function enderecoReal(u) {
  try {
    const x = new URL(u), h = x.hostname;
    if (/(^|\.)google\.[a-z.]+$/.test(h) && x.pathname === '/url') return x.searchParams.get('q') || x.searchParams.get('url') || '';
    if (/(^|\.)bing\.com$/.test(h) && x.pathname.startsWith('/ck/')) { const v = x.searchParams.get('u') || ''; return /^a1/.test(v) ? Buffer.from(v.slice(2), 'base64url').toString('utf8') : ''; }
    if (/(^|\.)duckduckgo\.com$/.test(h) && x.pathname === '/l/') return x.searchParams.get('uddg') || '';
    return x.href;
  } catch (_) { return ''; }
}
// resultados de Google, Bing e DuckDuckGo: links com título, sem os anúncios
const RESULTADOS = `(() => {
  const limpa = s => String(s || '').replace(/\\s+/g, ' ').trim(), out = [], vistos = new Set();
  for (const a of document.querySelectorAll('a[href]')) {
    const h = a.querySelector('h3,h2') || a.closest('h2,h3'); if (!h || !/^https?:/.test(a.href) || vistos.has(a.href)) continue;
    if (a.closest('#tads,#tadsb,#bottomads,[data-text-ad],.b_ad,.result--ad,nav,header,footer') || /\\/aclk\\?|googleadservices/.test(a.href)) continue;
    const r = h.getBoundingClientRect(), titulo = limpa(h.innerText); if (r.width < 20 || titulo.length < 4) continue;
    let cx = a; for (let i = 0; i < 6 && cx.parentElement && limpa(cx.innerText).length < titulo.length + 60; i++) cx = cx.parentElement;
    vistos.add(a.href); a.setAttribute('data-nova-r', String(out.length)); out.push({ i: out.length, url: a.href, titulo: titulo.slice(0, 160), trecho: limpa(cx.innerText).slice(0, 320) });
    if (out.length >= 14) break;
  }
  return { url: location.href, titulo: document.title, texto: limpa(document.body ? document.body.innerText : '').slice(0, 1500), resultados: out };
})()`;
// texto principal da página, sem menus e rodapés, e os sinais de que ela não é o que parece
const LER = `(() => {
  const limpa = s => String(s || '').replace(/[ \\t\\u00a0]+/g, ' ').replace(/\\s*\\n\\s*/g, ' ').trim();
  const FORA = 'nav,footer,aside,header,form,script,style,noscript,dialog,[role=navigation],[role=dialog],[role=banner],[role=contentinfo],[aria-hidden=true],[class*=cookie i],[id*=cookie i],[class*=newsletter i],[class*=related i],[class*=relacionad i],[class*=comment i],[id*=comment i],[class*=sidebar i],[class*=share i],[id^=__nova]';
  const SEL = 'h1,h2,h3,p,li,tr,dt,dd,blockquote,pre,figcaption';
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const junta = raiz => { const out = [], vistos = new Set(); let n = 0;
    for (const el of raiz.querySelectorAll(SEL)) {
      const fora = el.closest(FORA); if (fora && fora !== raiz && raiz.contains(fora) || !vis(el)) continue; if (el.parentElement && el.parentElement.closest('p,li,tr,dt,dd,blockquote') && raiz.contains(el.parentElement.closest('p,li,tr,dt,dd,blockquote'))) continue;
      const tag = el.tagName, t = tag === 'TR' ? [...el.cells].map(c => limpa(c.innerText)).filter(Boolean).join(' | ') : limpa(el.innerText); if (t.length < (/^H/.test(tag) || tag === 'LI' && !el.querySelector('a') ? 4 : tag === 'TR' ? 8 : 25) || vistos.has(t)) continue;
      vistos.add(t); el.setAttribute('data-nova-p', String(out.length)); out.push((/^H/.test(tag) ? '## ' : '') + t.slice(0, 900)); n += t.length; if (n > 22000) break;
    } return { out, n }; };
  let melhor = null; for (const c of [...document.querySelectorAll('article,main,[role=main],#content,.content,.post,.entry-content')].slice(0, 12)) { const j = junta(c); if (!melhor || j.n > melhor.n * 1.15) melhor = j; }
  if (!melhor || melhor.n < 500) { document.querySelectorAll('[data-nova-p]').forEach(e => e.removeAttribute('data-nova-p')); const j = document.body ? junta(document.body) : { out: [], n: 0 }; if (!melhor || j.n > melhor.n) melhor = j; }
  let data = ''; const m = q => { const e = document.querySelector(q); return e ? e.getAttribute('content') || e.getAttribute('datetime') || '' : ''; };
  data = m('meta[property="article:modified_time"]') || m('meta[property="article:published_time"]') || m('meta[itemprop=dateModified],meta[itemprop=datePublished]') || m('article time[datetime],main time[datetime]');
  if (!data) for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { const k = s.textContent.match(/"date(?:Modified|Published)"\\s*:\\s*"(\\d{4}-\\d{2}-\\d{2})/); if (k) { data = k[1]; break; } }
  const quadros = [...document.querySelectorAll('iframe')].filter(f => /recaptcha|hcaptcha|captcha|challenges\\.cloudflare|turnstile|arkoselabs|datadome|perimeterx/i.test(f.src + ' ' + f.title) && f.getBoundingClientRect().height > 60);
  const tudo = limpa(document.body ? document.body.innerText : '');
  return { url: location.href, titulo: limpa(document.title).slice(0, 200), site: m('meta[property="og:site_name"]').slice(0, 60), data: /^\\d{4}-\\d{2}-\\d{2}/.test(data) ? data.slice(0, 10) : '', texto: melhor.out.join('\\n').slice(0, 20000), corpo: tudo.slice(0, 1500), tamanho: tudo.length,
    captcha: quadros.length > 0 || !!document.querySelector('#challenge-form,#challenge-running,#cf-challenge-running,.cf-turnstile,#px-captcha'), senha: [...document.querySelectorAll('input[type=password]')].some(vis) };
})()`;
// a setinha vai até o resultado e "clica" (só o desenho: quem abre o endereço é o código, sem passar pelo redirecionador)
const CLICAR = `(async (cursor, i, vel) => { const a = document.querySelector('[data-nova-r="' + i + '"]'); if (!a) return false; const c = cursor; c.vel = vel;
  a.scrollIntoView({ block: 'center', behavior: 'smooth' }); await new Promise(k => setTimeout(k, 260)); const r = a.getBoundingClientRect();
  await c.ir({ x: r.left + Math.min(70, r.width / 3), y: r.top + Math.min(16, r.height / 2), rotulo: 'Abrindo este' }); await c.clique(); return c.aonde(); })`;
// passa pelos trechos que têm a ver com a pergunta, marcando cada um enquanto "lê"
const LENDO = `(async (cursor, termos, quantos, vel) => { const c = cursor, espera = ms => new Promise(k => setTimeout(k, ms)), n = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''); c.vel = vel;
  const ps = [...document.querySelectorAll('[data-nova-p]')].filter(e => !/^H/.test(e.tagName)).map((e, k) => { const t = n(e.innerText); return { e, k, v: termos.filter(x => t.includes(x)).length + (/\\d/.test(t) ? .4 : 0) - k * .004 }; });
  const alvo = ps.sort((a, b) => b.v - a.v).slice(0, quantos).sort((a, b) => a.k - b.k); let i = 0;
  for (const { e } of alvo) {
    while (window.__novaPausa === 'pausa') await espera(100); if (window.__novaPausa === 'cancelada') break;
    e.scrollIntoView({ block: 'center', behavior: 'smooth' }); await espera(300); const r = e.getBoundingClientRect(); if (r.height < 4) continue;
    const b = document.createElement('div'); b.id = '__nova_lendo' + i; b.style.cssText = 'position:fixed;z-index:2147483645;pointer-events:none;left:' + (r.left - 8) + 'px;top:' + (r.top - 5) + 'px;width:' + (r.width + 16) + 'px;height:' + (Math.min(r.height, innerHeight * .7) + 10) + 'px;border-left:3px solid #38d6ff;background:linear-gradient(90deg,rgba(56,214,255,.20),rgba(56,214,255,.05));border-radius:4px;transform:scaleX(0);transform-origin:left;transition:transform .5s ease,opacity .4s';
    document.documentElement.appendChild(b); c.rotulo('Lendo ' + (++i) + ' de ' + alvo.length); requestAnimationFrame(() => { b.style.transform = 'scaleX(1)'; });
    await c.ir({ x: r.left + 6, y: r.top + 10 }); await c.ir({ x: r.left + Math.min(r.width * .8, 520), y: r.top + Math.min(r.height - 4, 60), ms: 620 }); b.style.opacity = '0'; setTimeout(() => b.remove(), 420);
  }
  return c.aonde(); })`;

const TEXTO_VERIFICACAO = /captcha|unusual traffic|tr[áa]fego incomum|(?:verifique|confirme|comprove|prove) (?:se |que )?(?:voc[êe] )?(?:é|e|n[ãa]o é)(?: um)? (?:humano|rob[ôo])|verif(?:y|ying) (?:that )?you(?:'re| are)? (?:a )?human|are you (?:a )?(?:human|robot)|n[ãa]o sou um rob[ôo]|i'?m not a robot|checking (?:your browser|if the site connection is secure)|enable javascript and cookies to continue|press (?:&|and) hold|pardon our interruption|ddos protection by/i;
const TITULO_VERIFICACAO = /^(?:just a moment|um momento|attention required|acesso negado|access denied|security check|verifica[çc][ãa]o de seguran[çc]a|robot check|bot verification|human verification|pardon our interruption)/i;
const GOLPE = /seu (?:computador|pc|celular|dispositivo) (?:est[áa]|foi) (?:infectad|bloquead|comprometid)|(?:clique|toque) em ["“']?permitir["”']? para (?:continuar|provar|confirmar|assistir)|click ["“']?allow["”']? to (?:continue|confirm|verify)|voc[êe] (?:foi selecionad|ganhou um (?:iphone|pr[êe]mio))|ligue (?:agora )?para o suporte|atualize (?:o |seu )?(?:flash player|navegador) para continuar|your (?:pc|computer) is infected/i;
// por que não dá para usar esta página ('' = pode ler)
function obstaculo(r, codigo = 200) {
  const corpo = r.corpo || '', curto = (r.texto || '').length < 1500;
  if (GOLPE.test(r.titulo + ' ' + corpo)) return { motivo: 'parece golpe', tipo: 'suspeito' };
  if (r.captcha && curto || TITULO_VERIFICACAO.test(r.titulo || '') || (r.tamanho || corpo.length) < 2500 && TEXTO_VERIFICACAO.test(r.titulo + ' ' + corpo)) return { motivo: 'pediu verificação de robô', tipo: 'verificacao' };
  if (codigo === 401 || codigo === 403 || codigo === 429 || codigo === 451) return { motivo: 'não deixou entrar', tipo: 'verificacao' };
  if (codigo >= 400) return { motivo: 'a página não existe mais', tipo: 'erro' };
  if (r.senha && curto) return { motivo: 'pede login', tipo: 'login' };
  if ((r.texto || '').length < 350) return { motivo: /assin(?:e|ante|atura)|subscribe/i.test(corpo) ? 'só para assinantes' : 'quase sem texto', tipo: 'vazia' };
  return null;
}

/* ---------- movimentos (só durante uma pesquisa do robô) ---------- */
const js = (w, codigo, ms = 6000) => { let t; return Promise.race([w.webContents.executeJavaScript(codigo), new Promise((_, f) => { t = setTimeout(() => f(new Error('a página não respondeu')), ms); })]).finally(() => clearTimeout(t)); };
async function animar(N, w, codigo, ms) {   // enfeite: nunca derruba a leitura
  if (!N.comSetinha()) return; try { const p = await js(w, `(async () => { const c = ${N.CURSOR}; ${N.cpos() ? `if (c.aonde().x === innerWidth / 2) c.pos(${N.cpos().x}, ${N.cpos().y});` : ''} return ${codigo}; })()`, ms); if (p && p.x) N.cpos(p); } catch (_) {}
}
async function abrir(N, url, pesquisa, ms, conferir) {
  await N.aguardarPesquisa(pesquisa); const w = N.preparar(pesquisa), wc = w.webContents; let codigo = 200, desvio = '', fugir; const fugiu = new Promise((_, no) => { fugir = no; }); fugiu.catch(() => {});
  const ver = (_e, _u, c) => { if (c) codigo = c; };
  // a página tenta levar para um site suspeito: barra ANTES de abrir
  const barra = (e, u) => { u = e.url || u; if (!desvio && conferir && conferir(u)) { desvio = u; fugir(new Error('desvio')); } if (desvio) e.preventDefault(); };
  wc.on?.('did-navigate', ver); wc.on?.('will-redirect', barra); wc.on?.('will-navigate', barra);
  try { await Promise.race([fugiu, (async () => { await N.carregarRapido(wc, url, ms, N.sinal()); await N.aguardarPesquisa(pesquisa); await N.estabilizar(w, 2600); })()]); } catch (e) { try { wc.stop(); } catch (_) {} if (!desvio) throw e; }
  finally { wc.removeListener?.('did-navigate', ver); wc.removeListener?.('will-redirect', barra); wc.removeListener?.('will-navigate', barra); }
  await N.aguardarPesquisa(pesquisa); return { w, codigo, desvio };
}
async function buscar(N, { url, termo, pesquisa }) {
  const { w } = await abrir(N, url, pesquisa, 12000); await animar(N, w, `(c.vel = 2.2, c.pesquisar(${JSON.stringify({ termo })})).then(() => c.aonde())`, 4000);
  const r = await js(w, RESULTADOS); N.pagina(r.url, r.titulo); const barrado = obstaculo({ titulo: r.titulo, corpo: r.texto, texto: r.resultados.length ? 'x'.repeat(2000) : r.texto, tamanho: r.resultados.length ? 9999 : r.texto.length });
  return { ...r, resultados: r.resultados.map(x => ({ ...x, url: enderecoReal(x.url) })).filter(x => /^https?:/.test(x.url)), barrado: barrado && barrado.tipo === 'verificacao' || /\/sorry\//.test(r.url) };
}
async function ler(N, { url, i, termos = [], pesquisa, conferir, aoLer }) {
  let w = N.preparar(pesquisa); if (i != null) await animar(N, w, `(${CLICAR})(c, ${+i}, 2)`, 3500);
  let codigo, desvio; ({ w, codigo, desvio } = await abrir(N, url, pesquisa, 10000, conferir)); if (desvio) return { url, titulo: '', texto: '', ruim: { motivo: 'tentou me levar para um site suspeito', tipo: 'suspeito' } };
  const r = await js(w, LER); N.pagina(r.url, r.titulo); if (N.bloqueado(r.url)) return { ...r, ruim: { motivo: 'levou para um site que eu não uso', tipo: 'suspeito' } };
  if (conferir && conferir(r.url)) return { ...r, ruim: { motivo: 'redirecionou para um site suspeito', tipo: 'suspeito' } };
  const ruim = obstaculo(r, codigo); if (ruim) return { ...r, ruim }; aoLer && aoLer();
  await animar(N, w, `(${LENDO})(c, ${JSON.stringify(termos.slice(0, 12))}, 4, 1.5)`, 9000); await N.aguardarPesquisa(pesquisa);
  return r;
}
async function voltar(N, { url, pesquisa }) {   // de volta aos resultados, para o próximo clique partir de lá
  await N.aguardarPesquisa(pesquisa); const w = N.preparar(pesquisa), wc = w.webContents, h = wc.navigationHistory;
  const la = () => { try { const a = new URL(wc.getURL()), b = new URL(url); return a.host + a.pathname === b.host + b.pathname; } catch (_) { return false; } };
  try { if (!la() && h && h.canGoBack()) { h.goBack(); await new Promise(k => setTimeout(k, 350)); for (let t = 0; t < 12 && wc.isLoading(); t++) await new Promise(k => setTimeout(k, 120)); } } catch (_) {}
  try { if (!la()) { await N.carregarRapido(wc, url, 7000, N.sinal()); await N.estabilizar(w, 1500); if (!la()) return false; } const r = await js(w, RESULTADOS, 2500); return r.resultados.length > 0; } catch (_) { return false; }
}
module.exports = { buscar, ler, voltar, obstaculo, enderecoReal, _t: { RESULTADOS, LER, CLICAR, LENDO } };
