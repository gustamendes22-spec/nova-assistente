// NOVA — vigias: "me avisa quando chegar e-mail do banco", "quando esse produto baixar de R$ 1.000", "quando aparecer 'esgotado'".
// Roda no PC, confere de tempos em tempos e avisa (popup na tela + voz). Nada pago, nenhum serviço novo:
// e-mail usa a conexão do Gmail que já existe (somente leitura); sites são lidos como uma visita normal.
const crypto = require('crypto');
const tools = require('./tools');

const MAX = 12;
const MIN_SITE = 15, MIN_EMAIL = 5;          // intervalos mínimos (minutos): não martelar sites nem o Gmail
const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const L = () => (cfg().vigias ||= []);
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
let hooks = { hud: null, emailListar: null, fetch: (...a) => fetch(...a) };
function setHooks(h) { hooks = { ...hooks, ...h }; }

/* ---------- leitura de site ---------- */
// só endereços públicos http(s): nada de arquivos locais nem da rede de casa
function urlPublica(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch (_) { throw new Error('Endereço inválido.'); }
  if (!/^https?:$/.test(x.protocol)) throw new Error('Só dá para vigiar páginas http/https.');
  const h = x.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === '[::1]' || /^\[?(fc|fd|fe80)/i.test(h))
    throw new Error('Esse endereço é da rede local; só vigio páginas da internet.');
  return x.toString();
}
function textoDaPagina(html) {
  return String(html || '')
    .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#36;|&dollar;/g, '$').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
async function baixar(url) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await hooks.fetch(urlPublica(url), { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', 'Accept-Language': 'pt-BR,pt;q=0.9' } });
    if (!r.ok) throw new Error('A página respondeu ' + r.status + '.');
    const buf = Buffer.from(await r.arrayBuffer()).subarray(0, 3 * 1024 * 1024);
    return textoDaPagina(buf.toString('utf8'));
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'A página demorou demais para responder.' : e.message); }
  finally { clearTimeout(to); }
}
// preços no formato brasileiro (R$ 1.299,90). "perto_de" escolhe o primeiro preço depois de um trecho (ex.: "à vista")
function precos(texto, pertoDe) {
  let t = texto;
  if (pertoDe) { const i = norm(t).indexOf(norm(pertoDe)); if (i >= 0) t = t.slice(i); }
  const out = []; const re = /R\$\s?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/g; let m;
  while ((m = re.exec(t)) && out.length < 50) out.push(+(m[1].replace(/\./g, '') + '.' + (m[2] || '00')));
  return out;
}
const real = v => 'R$ ' + v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* ---------- verificação ---------- */
async function conferir(v) {
  if (v.tipo === 'email') {
    if (!hooks.emailListar) throw new Error('E-mail indisponível.');
    const r = await hooks.emailListar({ de: v.de || undefined, busca: v.busca || undefined, dias: 3, quantidade: 10 });
    const novos = (r.emails || []).filter(e => +e.id > (v.ultimo_id || 0)).sort((a, b) => a.id - b.id);
    const maior = Math.max(v.ultimo_id || 0, ...(r.emails || []).map(e => +e.id || 0));
    return { disparou: !!novos.length && v.ultimo_id != null, novos, estado: { ultimo_id: maior },
      texto: novos.length ? (novos.length === 1 ? `Chegou e-mail de ${novos[0].de}: ${novos[0].assunto}` : `Chegaram ${novos.length} e-mails${v.de ? ' de ' + v.de : ''}. O último: ${novos[novos.length - 1].assunto}`) : '' };
  }
  const txt = await baixar(v.url);
  if (v.condicao === 'preco_abaixo') {
    const p = precos(txt, v.perto_de)[0];
    if (p == null) return { disparou: false, estado: { ultimo_valor: null }, erro: 'Não achei preço na página.' };
    return { disparou: p <= v.valor, estado: { ultimo_valor: p }, texto: `${v.nome}: o preço caiu para ${real(p)} (você pediu abaixo de ${real(v.valor)}).` };
  }
  if (v.condicao === 'contem' || v.condicao === 'nao_contem') {
    const tem = norm(txt).includes(norm(v.texto));
    const disparou = v.condicao === 'contem' ? tem : !tem;
    return { disparou, estado: {}, texto: v.condicao === 'contem' ? `${v.nome}: apareceu "${v.texto}" na página.` : `${v.nome}: "${v.texto}" sumiu da página.` };
  }
  // mudou: compara um resumo do texto (números de visitas/horários mudam muito; por isso o padrão é ignorar dígitos)
  const h = crypto.createHash('sha1').update(norm(txt).replace(/\d+/g, '#')).digest('hex');
  return { disparou: !!v.hash && v.hash !== h, estado: { hash: h }, texto: `${v.nome}: a página mudou.` };
}
function avisar(v, texto) {
  tools.pushEvent('vigia', texto, { id: v.id });
  try { hooks.hud && hooks.hud({ id: 'vig-' + v.id + '-' + Date.now(), tipo: 'lembrete', texto: '👁 ' + texto, quando: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }); } catch (_) {}
}
let rodando = false;
async function ciclo(agora = Date.now()) {
  if (rodando) return; rodando = true;
  try {
    for (const v of L()) {
      if (!v.ativo || agora - (v.ultima_vez || 0) < v.intervalo_min * 60000) continue;
      v.ultima_vez = agora;
      try {
        const r = await conferir(v);
        Object.assign(v, r.estado || {}); v.erro = r.erro || null; v.falhas = 0;
        if (r.disparou) {
          avisar(v, r.texto); v.disparos = (v.disparos || 0) + 1; v.ultimo_aviso = new Date().toISOString();
          if (v.tipo === 'site' && !v.repetir) { v.ativo = false; v.concluido = true; }   // condição atingida: avisa uma vez e para
        }
      } catch (e) {
        v.erro = e.message; v.falhas = (v.falhas || 0) + 1;
        if (v.falhas >= 6) { v.ativo = false; avisar(v, `Parei de vigiar "${v.nome}": ${e.message}`); }
      }
    }
    save();
  } finally { rodando = false; }
}
let timer = null;
function start() { if (!timer) timer = setInterval(() => ciclo().catch(() => {}), 60000); }
function stop() { clearInterval(timer); timer = null; }

/* ---------- ferramentas ---------- */
async function vigia_criar({ tipo, nome, url, condicao, texto, valor, perto_de, de, busca, intervalo_min, repetir } = {}) {
  if (L().filter(v => v.ativo).length >= MAX) throw new Error(`Já tenho ${MAX} vigias ativas. Apague alguma antes.`);
  tipo = tipo === 'email' ? 'email' : 'site';
  const v = { id: crypto.randomBytes(4).toString('hex'), tipo, ativo: true, criado: new Date().toISOString(), repetir: !!repetir };
  if (tipo === 'email') {
    if (!de && !busca) throw new Error('Diga de quem (remetente) ou o que procurar no e-mail.');
    if (!hooks.emailListar) throw new Error('E-mail indisponível.');
    Object.assign(v, { de: de ? String(de).slice(0, 120) : '', busca: busca ? String(busca).slice(0, 120) : '', nome: nome || `E-mail ${de ? 'de ' + de : 'sobre ' + busca}`, intervalo_min: Math.max(MIN_EMAIL, +intervalo_min || 10) });
    const r = await conferir({ ...v, ultimo_id: 0 });        // marca o ponto de partida: só avisa dos que chegarem depois
    v.ultimo_id = r.estado.ultimo_id; v.ultima_vez = Date.now();
    L().push(v); save();
    return { criada: v.nome, id: v.id, confere_a_cada_min: v.intervalo_min, aviso: 'Vou avisar quando chegar um e-mail novo que combine (os que já estão na caixa não contam).' };
  }
  condicao = ['preco_abaixo', 'contem', 'nao_contem', 'mudou'].includes(condicao) ? condicao : (valor ? 'preco_abaixo' : texto ? 'contem' : 'mudou');
  if (condicao === 'preco_abaixo' && !(+valor > 0)) throw new Error('Diga o valor: avisar quando ficar abaixo de quanto?');
  if ((condicao === 'contem' || condicao === 'nao_contem') && !String(texto || '').trim()) throw new Error('Diga o texto a procurar na página.');
  let host = ''; try { host = new URL(urlPublica(url)).hostname.replace(/^www\./, ''); } catch (e) { throw e; }
  Object.assign(v, { url: urlPublica(url), condicao, texto: texto ? String(texto).slice(0, 120) : '', valor: +valor || 0, perto_de: perto_de ? String(perto_de).slice(0, 60) : '', nome: nome || host, intervalo_min: Math.max(MIN_SITE, +intervalo_min || 60) });
  // primeira leitura já na criação: confirma que a página abre e mostra o que foi encontrado
  const pg = await baixar(v.url);
  const achado = {};
  if (condicao === 'preco_abaixo') { const ps = precos(pg, v.perto_de); achado.preco_encontrado = ps.length ? real(ps[0]) : null; achado.outros_precos_na_pagina = ps.slice(1, 5).map(real); if (!ps.length) throw new Error('Abri a página mas não encontrei nenhum preço em R$ nela (pode ser carregado por script).'); v.ultimo_valor = ps[0]; }
  if (condicao === 'mudou') v.hash = crypto.createHash('sha1').update(norm(pg).replace(/\d+/g, '#')).digest('hex');
  if (condicao === 'contem' || condicao === 'nao_contem') achado.tem_agora = norm(pg).includes(norm(v.texto));
  v.ultima_vez = Date.now();
  L().push(v); save();
  return { criada: v.nome, id: v.id, condicao, confere_a_cada_min: v.intervalo_min, ...achado,
    instrucao: condicao === 'preco_abaixo' ? 'Diga ao usuário qual preço você encontrou na página, para ele confirmar que é o produto certo.' : undefined };
}
async function vigias_listar() {
  return { vigias: L().map(v => ({ id: v.id, nome: v.nome, tipo: v.tipo, ativa: !!v.ativo, concluida: !!v.concluido, condicao: v.condicao, valor: v.valor || undefined, texto: v.texto || undefined, de: v.de || undefined, busca: v.busca || undefined,
    a_cada_min: v.intervalo_min, ultimo_preco: v.ultimo_valor != null ? real(v.ultimo_valor) : undefined, ultimo_aviso: v.ultimo_aviso, erro: v.erro || undefined })) };
}
const acha = a => L().find(v => v.id === a.id) || L().find(v => a.nome && norm(v.nome).includes(norm(a.nome)));
async function vigia_apagar(a = {}) { const v = acha(a); if (!v) throw new Error('Vigia não encontrada.'); cfg().vigias = L().filter(x => x !== v); save(); return { apagada: v.nome }; }
async function vigia_pausar(a = {}) { const v = acha(a); if (!v) throw new Error('Vigia não encontrada.'); v.ativo = a.ativa === true; if (v.ativo) { v.concluido = false; v.falhas = 0; } save(); return { nome: v.nome, ativa: v.ativo }; }
async function vigia_conferir_agora(a = {}) { const v = acha(a); if (!v) throw new Error('Vigia não encontrada.'); v.ultima_vez = 0; const ativo = v.ativo; v.ativo = true; await ciclo(); if (!ativo && !v.concluido) v.ativo = false; return { nome: v.nome, erro: v.erro || undefined, ultimo_preco: v.ultimo_valor != null ? real(v.ultimo_valor) : undefined, ativa: v.ativo }; }

const TOOLS = { vigia_criar, vigias_listar, vigia_apagar, vigia_pausar, vigia_conferir_agora };
module.exports = { TOOLS, start, stop, setHooks, _t: { ciclo, precos, textoDaPagina, urlPublica, conferir } };
