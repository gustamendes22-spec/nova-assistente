// NOVA — acompanhamento de preços (produtos que você quer comprar). Só LÊ páginas públicas, nunca compra nem paga.
// Regras: nunca inventa preço; todo preço guardado tem fonte e hora da consulta; se a loja bloquear (captcha, login,
// robots.txt, 403/429) a NOVA NÃO contorna: avisa e deixa você informar o preço na mão (preco_atualizar_manual).
// Adaptadores: "ml" (API pública do Mercado Livre) e "generico" (dados estruturados da página: JSON-LD / meta tags).
// Outros adaptadores entram em ADAPTADORES sem mexer no resto. Dados em <userData>/pessoal/precos.json.
const dns = require('dns').promises;
const net = require('net');
const tools = require('./tools');
const B = require('./pessoal-base');

const ARQ = 'precos';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36 NOVA-Assistente';
const LIM = { produtos: 60, historico: 400, bytes: 2 * 1024 * 1024, timeout: 15000, redirecionamentos: 4, minProdutoMin: 30, minGlobalMs: 2500, robotsH: 24 };
let hooks = { fetch: (...a) => fetch(...a), resolver: h => dns.lookup(h, { all: true }), hud: null, falar: null, espera: ms => new Promise(r => setTimeout(r, ms)), agora: () => Date.now() };
function setHooks(h) { hooks = { ...hooks, ...h }; }
const setLimites = o => Object.assign(LIM, o);

const vazio = () => ({ config: { automatico: true, intervalo_horas: 6, queda_percentual: 5, alta_percentual: 10 }, produtos: [] });
const dados = () => { const d = B.ler(ARQ, vazio()); d.config = { ...vazio().config, ...(d.config || {}) }; d.produtos ||= []; return d; };
const salvar = d => B.gravar(ARQ, d);

/* ---------- segurança de rede ---------- */
function ipPrivado(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    if (x === '::1' || x === '::' || /^f[cd]/.test(x) || /^fe[89ab]/.test(x)) return true;
    const m = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); if (m) return ipPrivado(m[1]);
    const h = x.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/); if (h) { const hi = parseInt(h[1], 16), lo = parseInt(h[2], 16); return ipPrivado([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.')); }
    return false;
  }
  return true;
}
// aceita só http/https público; resolve o nome (DNS) e recusa se QUALQUER endereço for da própria máquina ou da rede local
async function urlSegura(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch (_) { throw new Error('Endereço inválido.'); }
  if (!/^https?:$/.test(x.protocol)) throw new Error('Só aceito endereços http/https.');
  if (x.username || x.password) throw new Error('Endereço com usuário/senha não é aceito.');
  const h = x.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') && !net.isIP(h)) throw new Error('Esse endereço é da própria máquina ou da rede local; só acompanho lojas da internet.');
  if (net.isIP(h)) { if (ipPrivado(h)) throw new Error('Esse endereço é da rede local; só acompanho lojas da internet.'); return x; }
  let ips; try { ips = await hooks.resolver(h); } catch (_) { throw new Error('Não consegui resolver o endereço da loja.'); }
  if (!ips || !ips.length || ips.some(i => ipPrivado(i.address || i))) throw new Error('Esse endereço aponta para a rede local; só acompanho lojas da internet.');
  return x;
}
// baixa com limite de tempo e de tamanho, revalidando CADA redirecionamento (um site público não pode me mandar para a rede de casa)
async function baixar(url, { accept = 'text/html,application/xhtml+xml,application/json' } = {}) {
  let atual = await urlSegura(url);
  for (let i = 0; i <= LIM.redirecionamentos; i++) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), LIM.timeout);
    try {
      const r = await hooks.fetch(atual.toString(), { signal: ctl.signal, redirect: 'manual', headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9', Accept: accept } });
      if (r.status >= 300 && r.status < 400 && r.headers && r.headers.get && r.headers.get('location')) { atual = await urlSegura(new URL(r.headers.get('location'), atual).toString()); continue; }
      const buf = Buffer.from(await r.arrayBuffer()).subarray(0, LIM.bytes);
      return { status: r.status, ok: r.status >= 200 && r.status < 300, texto: buf.toString('utf8'), url: atual.toString() };
    } catch (e) { throw new Error(e.name === 'AbortError' ? 'A loja demorou demais para responder.' : e.message); }
    finally { clearTimeout(to); }
  }
  throw new Error('Redirecionamentos demais.');
}
const BLOQUEIO = /captcha|recaptcha|hcaptcha|cf-challenge|are you a robot|verifique que você é humano|acesso negado|access denied|unusual traffic|px-captcha/i;
const ehBloqueio = r => [401, 403, 407, 429, 503].includes(r.status) || (r.status === 200 && r.texto.length < 20000 && BLOQUEIO.test(r.texto));
const MSG_BLOQUEIO = 'A loja não deixou eu consultar (bloqueio/login/captcha). Não tento contornar. Veja o preço no site e me diga: "o preço de X agora é R$ …".';

/* ---------- robots.txt (simples e conservador) ---------- */
const robotsCache = new Map();
async function robotsPermite(x) {
  const chave = x.origin; let e = robotsCache.get(chave);
  if (!e || hooks.agora() - e.t > LIM.robotsH * 36e5) {
    let regras = [];
    try { const r = await baixar(x.origin + '/robots.txt', { accept: 'text/plain' }); if (r.ok) regras = lerRobots(r.texto); } catch (_) {}
    e = { t: hooks.agora(), regras }; robotsCache.set(chave, e);
  }
  const alvo = x.pathname + x.search; let melhor = null;
  for (const g of e.regras) { const m = casaRegra(g.padrao, alvo); if (m >= 0 && (!melhor || m > melhor.m || (m === melhor.m && g.permite))) melhor = { m, permite: g.permite }; }
  return !melhor || melhor.permite;
}
function lerRobots(t) {   // só o grupo "User-agent: *" (linhas User-agent seguidas formam um grupo)
  const out = []; let dentro = false, emGrupoUA = false;
  for (const l0 of String(t).split(/\r?\n/)) {
    const l = l0.replace(/#.*/, '').trim(); const m = l.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!emGrupoUA) dentro = false; emGrupoUA = true; if (v === '*') dentro = true; }
    else { emGrupoUA = false; if (dentro && (k === 'disallow' || k === 'allow') && v) out.push({ padrao: v, permite: k === 'allow' }); }
  }
  return out;
}
function casaRegra(p, alvo) {   // devolve o tamanho da regra se casar (maior = mais específica), senão -1
  const fim = p.endsWith('$'); const base = fim ? p.slice(0, -1) : p;
  const re = new RegExp('^' + base.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (fim ? '$' : ''));
  return re.test(alvo) ? p.length : -1;
}

/* ---------- adaptadores ---------- */
const dec = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
function numPreco(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  let s = String(v).replace(/[^\d.,]/g, ''); if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (/\.\d{3}$/.test(s) && (s.match(/\./g) || []).length >= 1 && !/^0\./.test(s)) s = s.replace(/\./g, '');
  const n = +s; return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}
const disp = a => { const s = String(a || '').toLowerCase(); if (!s) return null; if (/outofstock|soldout|discontinued|esgotado/.test(s)) return false; if (/instock|limitedavailability|onlineonly|preorder|presale/.test(s)) return true; return null; };
function ofertas(no, acc) {   // procura Offer/AggregateOffer em qualquer lugar do JSON-LD
  if (!no || typeof no !== 'object' || acc.length > 20) return;
  if (Array.isArray(no)) { no.forEach(x => ofertas(x, acc)); return; }
  const t = [].concat(no['@type'] || []).join(' ');
  if (/Offer/.test(t)) { const p = numPreco(no.price != null ? no.price : (no.lowPrice != null ? no.lowPrice : (no.priceSpecification && no.priceSpecification.price))); if (p) acc.push({ preco: p, moeda: no.priceCurrency || (no.priceSpecification && no.priceSpecification.priceCurrency) || '', disponivel: disp(no.availability) }); }
  for (const k of Object.keys(no)) if (typeof no[k] === 'object') ofertas(no[k], acc);
}
function lerGenerico(html) {
  const blocos = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let nome = '';
  for (const b of blocos) {
    let j; try { j = JSON.parse(dec(b[1]).trim()); } catch (_) { try { j = JSON.parse(b[1].trim()); } catch (_) { continue; } }
    const acc = []; ofertas(j, acc);
    const prod = (function achar(n) { if (!n || typeof n !== 'object') return null; if (Array.isArray(n)) { for (const x of n) { const r = achar(x); if (r) return r; } return null; } if (/Product/.test([].concat(n['@type'] || []).join(' '))) return n; return achar(n['@graph']); })(j);
    if (prod && prod.name) nome = String(prod.name).slice(0, 160);
    if (acc.length) { const a = acc.filter(x => !x.moeda || /^BRL$/i.test(x.moeda))[0] || acc[0]; return { preco: a.preco, moeda: a.moeda || 'BRL', disponivel: a.disponivel, nome, origem: 'json-ld' }; }
  }
  const meta = n => { const m = html.match(new RegExp('<meta[^>]+(?:property|name|itemprop)=["\']' + n.replace(/[:.]/g, '\\$&') + '["\'][^>]*content=["\']([^"\']*)["\']', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name|itemprop)=["\']' + n.replace(/[:.]/g, '\\$&') + '["\']', 'i')); return m ? dec(m[1]) : ''; };
  const p = numPreco(meta('product:price:amount') || meta('og:price:amount') || meta('price'));
  if (p) return { preco: p, moeda: meta('product:price:currency') || meta('og:price:currency') || 'BRL', disponivel: disp(meta('product:availability') || meta('og:availability')), nome: meta('og:title').slice(0, 160), origem: 'meta' };
  return null;
}
const ADAPTADORES = {
  // API pública do Mercado Livre (sem chave): https://api.mercadolibre.com/items/MLB123
  ml: {
    serve: u => /(^|\.)mercadolivre\.com\.br$|(^|\.)mercadolibre\.com$/i.test(u.hostname) && /ML[A-Z]-?\d{6,}/i.test(u.pathname + u.search + u.hash),
    async ler(u) {
      const id = (u.pathname + u.search + u.hash).match(/(ML[A-Z])-?(\d{6,})/i); const item = id[1].toUpperCase() + id[2];
      const r = await baixar('https://api.mercadolibre.com/items/' + item, { accept: 'application/json' });
      if (ehBloqueio(r)) { const e = new Error(MSG_BLOQUEIO); e.bloqueio = true; throw e; }
      if (!r.ok) throw new Error('A API do Mercado Livre respondeu ' + r.status + '.');
      let j; try { j = JSON.parse(r.texto); } catch (_) { throw new Error('Resposta inesperada do Mercado Livre.'); }
      const p = numPreco(j.price); if (!p) throw new Error('O Mercado Livre não informou o preço desse item.');
      return { preco: p, moeda: j.currency_id || 'BRL', disponivel: j.status ? (j.status === 'active' && (j.available_quantity == null || j.available_quantity > 0)) : null, nome: String(j.title || '').slice(0, 160), fonte: 'API do Mercado Livre (' + item + ')' };
    },
  },
  generico: {
    serve: () => true,
    async ler(u) {
      if (!(await robotsPermite(u))) { const e = new Error('O robots.txt dessa loja pede para robôs não lerem essa página. Respeito isso. Informe o preço na mão.'); e.bloqueio = true; throw e; }
      const r = await baixar(u.toString());
      if (ehBloqueio(r)) { const e = new Error(MSG_BLOQUEIO); e.bloqueio = true; throw e; }
      if (!r.ok) throw new Error('A loja respondeu ' + r.status + '.');
      const x = lerGenerico(r.texto);
      if (!x) { const e = new Error('Não achei o preço nos dados da página (a loja não os publica de forma legível). Informe o preço na mão quando quiser.'); e.semDados = true; throw e; }
      if (x.moeda && !/^BRL$/i.test(x.moeda)) throw new Error('O preço da página está em ' + x.moeda + ', não em reais; não converto sozinho.');
      return { ...x, fonte: 'página da loja (' + x.origem + ')' };
    },
  },
};
const escolher = u => (ADAPTADORES.ml.serve(u) ? 'ml' : 'generico');

/* ---------- regras ---------- */
const normUrl = s => { try { const x = new URL(String(s).trim()); x.hash = ''; ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'].forEach(k => x.searchParams.delete(k)); return x.origin.toLowerCase() + x.pathname.replace(/\/+$/, '') + x.search; } catch (_) { return ''; } };
const acha = (d, ref) => { const r = String((ref && (ref.produto || ref.id || ref.nome)) || ref || ''); return d.produtos.find(p => p.id === r) || d.produtos.find(p => B.norm(p.nome) === B.norm(r)) || d.produtos.find(p => B.casa(p.nome, r)); };
const resumo = p => ({ id: p.id, nome: p.nome, loja: p.loja || undefined, url: p.url || undefined, preco_atual: p.atual ? p.atual.preco : null, disponivel: p.atual ? p.atual.disponivel : null, consultado_em: p.atual ? p.atual.quando : null, fonte: p.atual ? p.atual.fonte : null,
  preco_desejado: p.preco_desejado, menor_preco: p.menor ? p.menor.preco : null, ativo: p.ativo, erro: p.erro || undefined, precisa_manual: p.precisa_manual || undefined });

// registra uma leitura e devolve os alertas gerados. SÓ dados reais entram aqui.
function registrar(d, p, ob) {
  const ant = p.atual; const quando = new Date(hooks.agora()).toISOString();
  const leitura = { preco: ob.preco, disponivel: ob.disponivel == null ? null : ob.disponivel, quando, fonte: ob.fonte, manual: !!ob.manual };
  const alertas = [];
  if (ant && ant.preco > 0) {
    const v = (leitura.preco - ant.preco) / ant.preco * 100;
    if (v <= -d.config.queda_percentual) alertas.push({ tipo: 'queda', texto: `${p.nome}: caiu ${Math.abs(v).toFixed(1).replace('.', ',')}% (de ${B.brl(ant.preco)} para ${B.brl(leitura.preco)})` });
    else if (v >= d.config.alta_percentual) alertas.push({ tipo: 'alta', texto: `${p.nome}: subiu ${v.toFixed(1).replace('.', ',')}% (de ${B.brl(ant.preco)} para ${B.brl(leitura.preco)})` });
  }
  if (p.menor == null || leitura.preco < p.menor.preco) { if (p.menor != null && p.historico.length >= 2) alertas.push({ tipo: 'menor_preco', texto: `${p.nome}: menor preço que já registrei (${B.brl(leitura.preco)})` }); p.menor = { preco: leitura.preco, quando }; }
  if (p.preco_desejado && leitura.preco <= p.preco_desejado) { if (!p.meta_avisada) alertas.push({ tipo: 'meta', texto: `${p.nome}: chegou no preço que você queria (${B.brl(leitura.preco)} ≤ ${B.brl(p.preco_desejado)})` }); p.meta_avisada = true; } else p.meta_avisada = false;
  if (ant && ant.disponivel === false && leitura.disponivel === true) alertas.push({ tipo: 'estoque', texto: `${p.nome}: voltou ao estoque (${B.brl(leitura.preco)})` });
  p.atual = leitura; p.historico.push(leitura); if (p.historico.length > LIM.historico) p.historico = p.historico.slice(-LIM.historico);
  p.erro = ''; p.falhas = 0; p.precisa_manual = false; p.ultima_consulta = hooks.agora();
  return alertas;
}
function avisar(alertas) {
  for (const a of alertas) { try { hooks.hud && hooks.hud({ tipo: 'relatorio', id: 'preco-' + a.tipo, icone: a.tipo === 'queda' || a.tipo === 'meta' || a.tipo === 'menor_preco' ? '▼' : '◈', rotulo: '◈ PREÇOS', titulo: a.texto }); } catch (_) {} try { hooks.falar && a.tipo !== 'alta' && hooks.falar(a.texto); } catch (_) {} }
}

let ultimoGlobal = 0;
async function consultar(d, p, { forcar = false } = {}) {
  if (!p.url) return { ok: false, erro: 'Esse produto não tem endereço; atualize o preço na mão.' };
  const agora = hooks.agora();
  if (!forcar && p.ultima_consulta && agora - p.ultima_consulta < LIM.minProdutoMin * 60000) return { ok: false, pulado: true, erro: `Consultei há pouco; só volto a olhar daqui a ${Math.ceil((LIM.minProdutoMin * 60000 - (agora - p.ultima_consulta)) / 60000)} min para não sobrecarregar a loja.` };
  if (forcar && p.ultima_consulta && agora - p.ultima_consulta < 60000) return { ok: false, pulado: true, erro: 'Consultei agora há pouco; aguarde um minuto.' };
  const esp = LIM.minGlobalMs - (agora - ultimoGlobal); if (esp > 0) await hooks.espera(esp); ultimoGlobal = hooks.agora();
  try {
    const u = await urlSegura(p.url); p.adaptador = escolher(u);
    const ob = await ADAPTADORES[p.adaptador].ler(u);
    if (!p.nome_manual && ob.nome && !p.nome) p.nome = ob.nome;
    const alertas = registrar(d, p, { ...ob });
    return { ok: true, alertas };
  } catch (e) {
    p.falhas = (p.falhas || 0) + 1; p.erro = e.message; p.ultima_consulta = hooks.agora();
    if (e.bloqueio || e.semDados) p.precisa_manual = true;
    return { ok: false, erro: e.message, precisa_manual: !!(e.bloqueio || e.semDados) };
  }
}

/* ---------- ferramentas ---------- */
async function preco_acompanhar(a = {}) {
  const d = dados(); const nome = B.txt(a.nome, 140); const url = a.url ? String(a.url).trim() : '';
  if (!nome && !url) throw new Error('Qual produto? Diga o nome e, se tiver, o link da loja.');
  if (url) await urlSegura(url);
  const nu = url ? normUrl(url) : '';
  const dup = d.produtos.find(p => (nu && p.url && normUrl(p.url) === nu) || (nome && B.norm(p.nome) === B.norm(nome) && (!url || !p.url)));
  if (dup) return { salvo: false, duplicado: true, produto: resumo(dup), aviso: 'Esse produto já está sendo acompanhado.' };
  if (d.produtos.length >= LIM.produtos) throw new Error(`Já são ${LIM.produtos} produtos acompanhados; apague algum.`);
  const desejado = a.preco_desejado != null ? B.dinheiro(a.preco_desejado) : null;
  const p = { id: B.novoId(), nome: nome || 'Produto', url, loja: B.txt(a.loja || (url ? new URL(url).hostname.replace(/^www\./, '') : ''), 80), adaptador: url ? escolher(new URL(url)) : 'manual', preco_desejado: desejado, ativo: true, criado: new Date().toISOString(), atual: null, menor: null, historico: [], falhas: 0, erro: '', meta_avisada: false, nome_manual: !!nome };
  d.produtos.push(p);
  const out = { salvo: true, produto: null, alertas: [] };
  const manual = a.preco_atual != null ? B.dinheiro(a.preco_atual) : null;
  if (manual) registrar(d, p, { preco: manual, disponivel: null, fonte: 'informado por você', manual: true });
  else if (url && a.conferir !== false) { const r = await consultar(d, p, { forcar: true }); out.alertas = r.alertas || []; if (!r.ok) out.aviso = r.erro; }
  salvar(d); out.produto = resumo(p); if (!p.url) out.aviso = out.aviso || 'Sem link: vou guardar só os preços que você me informar.';
  avisar(out.alertas); return out;
}
async function preco_conferir(a = {}) {
  const d = dados(); const alvo = a.produto || a.nome ? [acha(d, a)].filter(Boolean) : d.produtos.filter(p => p.ativo && p.url);
  if (!alvo.length) throw new Error(a.produto || a.nome ? 'Produto não encontrado.' : 'Nenhum produto com link para conferir.');
  const res = [];
  for (const p of alvo.slice(0, 15)) { const r = await consultar(d, p, { forcar: alvo.length === 1 }); res.push({ ...resumo(p), alertas: (r.alertas || []).map(x => x.texto), falha: r.ok ? undefined : r.erro }); avisar(r.alertas || []); }
  salvar(d); return { conferidos: res.length, resultados: res };
}
async function preco_atualizar_manual(a = {}) {
  const d = dados(); const p = acha(d, a); if (!p) throw new Error('Produto não encontrado.');
  const v = B.dinheiro(a.preco); if (!v) throw new Error('Qual é o preço? (em reais)');
  const alertas = registrar(d, p, { preco: v, disponivel: typeof a.disponivel === 'boolean' ? a.disponivel : null, fonte: B.txt(a.fonte, 80) || 'informado por você', manual: true });
  salvar(d); avisar(alertas); return { produto: resumo(p), alertas: alertas.map(x => x.texto) };
}
async function precos_listar(a = {}) {
  const d = dados(); let l = d.produtos; if (a.texto) l = l.filter(p => B.casa(p.nome + ' ' + (p.loja || ''), a.texto));
  return { total: l.length, produtos: l.map(resumo), automatico: d.config.automatico, intervalo_horas: d.config.intervalo_horas, observacao: 'Cada preço vem com a fonte e a hora da consulta. Sem consulta = sem preço (não estimo).' };
}
async function preco_historico(a = {}) {
  const d = dados(); const p = acha(d, a); if (!p) throw new Error('Produto não encontrado.');
  const h = p.historico.slice(-(Math.min(+a.quantidade || 30, 200)));
  const ps = p.historico.map(x => x.preco);
  return { produto: resumo(p), leituras: h.map(x => ({ preco: x.preco, quando: x.quando, fonte: x.fonte, disponivel: x.disponivel })), total_leituras: ps.length, menor: ps.length ? Math.min(...ps) : null, maior: ps.length ? Math.max(...ps) : null, media: ps.length ? Math.round(ps.reduce((s, x) => s + x, 0) / ps.length * 100) / 100 : null };
}
async function preco_configurar(a = {}) {
  const d = dados();
  if (a.produto || a.nome) {
    const p = acha(d, a); if (!p) throw new Error('Produto não encontrado.');
    if (a.preco_desejado !== undefined) { p.preco_desejado = a.preco_desejado === null || a.preco_desejado === '' ? null : B.dinheiro(a.preco_desejado); p.meta_avisada = false; }
    if (typeof a.ativo === 'boolean') p.ativo = a.ativo;
    if (a.url) { await urlSegura(a.url); p.url = String(a.url).trim(); p.adaptador = escolher(new URL(p.url)); p.precisa_manual = false; }
    if (a.novo_nome) { p.nome = B.txt(a.novo_nome, 140); p.nome_manual = true; }
    salvar(d); return { produto: resumo(p) };
  }
  if (typeof a.automatico === 'boolean') d.config.automatico = a.automatico;
  if (a.intervalo_horas != null) d.config.intervalo_horas = Math.min(48, Math.max(1, +a.intervalo_horas || 6));
  if (a.queda_percentual != null) d.config.queda_percentual = Math.min(50, Math.max(1, +a.queda_percentual || 5));
  if (a.alta_percentual != null) d.config.alta_percentual = Math.min(100, Math.max(1, +a.alta_percentual || 10));
  salvar(d); return { config: d.config };
}
async function preco_apagar(a = {}) {
  const d = dados(); const p = acha(d, a); if (!p) throw new Error('Produto não encontrado.');
  if (a.confirmado !== true) return { apagado: false, precisa_confirmar: true, aviso: `Vou apagar "${p.nome}" e as ${p.historico.length} leitura(s) de preço. Confirma?` };
  d.produtos = d.produtos.filter(x => x !== p); salvar(d); return { apagado: true, nome: p.nome };
}

/* ---------- verificação periódica (leve: um timer de 10 min; só consulta o que venceu) ---------- */
let timer = null, rodando = false;
async function ciclo() {
  if (rodando) return; rodando = true;
  try {
    const d = dados(); if (!d.config.automatico) return;
    const venc = d.produtos.filter(p => p.ativo && p.url && !p.precisa_manual && (!p.ultima_consulta || hooks.agora() - p.ultima_consulta >= d.config.intervalo_horas * 36e5) && (p.falhas || 0) < 5).slice(0, 5);
    if (!venc.length) return;
    for (const p of venc) { const r = await consultar(d, p); avisar(r.alertas || []); }
    salvar(d);
  } catch (_) {} finally { rodando = false; }
}
function start() { if (!timer) { timer = setInterval(() => ciclo(), 10 * 60000); timer.unref && timer.unref(); setTimeout(() => ciclo(), 90000).unref?.(); } }
function stop() { clearInterval(timer); timer = null; }

const TOOLS = { preco_acompanhar, preco_conferir, preco_atualizar_manual, precos_listar, preco_historico, preco_configurar, preco_apagar };
module.exports = { TOOLS, setHooks, setLimites, start, stop, ciclo, _t: { urlSegura, ipPrivado, lerGenerico, lerRobots, casaRegra, numPreco, registrar, normUrl, dados, robotsCache, ADAPTADORES, baixar } };
