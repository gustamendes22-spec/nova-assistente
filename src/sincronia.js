// SINCRONIA PC ↔ CELULAR (rede de casa)
// O PC é o centro: o celular manda as mudanças que fez (ops) e recebe de volta a foto atual dos dados do PC
// (agenda e prazos, lembretes, memória, notas e tarefas). As mudanças do celular entram pelas MESMAS ferramentas
// da NOVA (auditoria, regras e validações iguais). Se os dois mexem no mesmo item, vale a mudança do celular
// (ela chega depois, na sincronia).
//
// Segurança: um servidor separado, só com este endereço (POST /nova-sync), ligado apenas depois de parear.
// O código de pareamento (12 letras/números, ~60 bits) nunca trafega: ele vira a chave (PBKDF2-SHA256) que cifra
// cada pedido e cada resposta com AES-256-GCM. Pedido sem a chave certa não decifra e é recusado; pedidos repetidos
// (mesmo "nonce") ou com o relógio muito diferente também. O código fica no cofre (DPAPI no Windows).
const http = require('http');
const crypto = require('crypto');
const os = require('os');
const tools = require('./tools');

const PORTA = 47813, CAMINHO = '/nova-sync', SAL = 'nova-sincronia-v1', ITER = 60000;
const cfg = () => (tools.getConfig().sincronia ||= {});
const save = () => tools.saveConfig();
let srv = null, erroSrv = '', chaveMemo = null, falhas = [], ultimo = null;
const nonces = new Map();   // nonce → quando (descarta repetição por 15 min)

/* ---------- código e chave ---------- */
const ALF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sem 0/O e 1/I/L
function novoCodigo() { const b = crypto.randomBytes(12); let s = ''; for (const x of b) s += ALF[x & 31]; return s.match(/.{4}/g).join('-'); }
const normCod = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function derivar(codigo) { return crypto.pbkdf2Sync(normCod(codigo), SAL, ITER, 32, 'sha256'); }
function cofre() { return require('./cofre')._t; }
function codigoGuardado() { const c = cfg().codigo; if (!c) return ''; try { return cofre().decifra(c) || ''; } catch (_) { return ''; } }
function chave() { const cod = codigoGuardado(); if (!cod) return null; if (!chaveMemo || chaveMemo.cod !== cod) chaveMemo = { cod, k: derivar(cod) }; return chaveMemo.k; }

/* ---------- envelope cifrado ---------- */
function cifrar(k, obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const d = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final(), c.getAuthTag()]);
  return { v: 1, iv: iv.toString('base64'), d: d.toString('base64') };
}
function decifrar(k, env) {
  if (!env || env.v !== 1 || typeof env.iv !== 'string' || typeof env.d !== 'string') throw new Error('formato');
  const iv = Buffer.from(env.iv, 'base64'), d = Buffer.from(env.d, 'base64');
  if (iv.length !== 12 || d.length < 17) throw new Error('formato');
  const c = crypto.createDecipheriv('aes-256-gcm', k, iv); c.setAuthTag(d.subarray(d.length - 16));
  return JSON.parse(Buffer.concat([c.update(d.subarray(0, d.length - 16)), c.final()]).toString('utf8'));
}

/* ---------- a foto dos dados (PC → celular) ---------- */
const B = () => require('./pessoal-base');
const ag = () => require('./agenda'), mem = () => require('./memory'), ex = () => require('./extras');
const diaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function foto() {
  const out = { gerado: new Date().toISOString() };
  try {
    const hoje = new Date(), de = diaLocal(new Date(hoje.getTime() - 7 * 864e5)), ate = diaLocal(new Date(hoje.getTime() + 60 * 864e5));
    const r = await ag().TOOLS.agenda_intervalo({ de, ate, google: true });
    out.compromissos = (r.compromissos || []).slice(0, 600).map(o => ({ id: o.id, chave: o.chave, origem: o.origem, titulo: o.titulo, data: o.data, hora: o.hora || '', hora_fim: o.hora_fim || '',
      dia_todo: !!o.dia_todo, local: o.local || '', notas: o.notas || '', categoria: o.categoria || 'outro', repetir: o.repetir || 'nenhum', feito: !!o.feito }));
    out.prazos = (r.prazos || []).slice(0, 200).map(p => ({ id: p.id, titulo: p.titulo, descricao: p.descricao || '', data: p.data, hora: p.hora || '', categoria: p.categoria, prioridade: p.prioridade,
      situacao: p.situacao, dias_restantes: p.dias_restantes, concluido: p.status === 'concluido' || !!p.concluido_em, etapas: p.etapas || [], progresso: p.progresso }));
  } catch (e) { out.erro_agenda = e.message; }
  out.lembretes = (tools.getConfig().lembretes || []).filter(l => l.at > Date.now() - 60000).sort((a, b) => a.at - b.at).slice(0, 200).map(l => ({ id: l.id, texto: l.texto, quando: l.at, repetir: l.repetir || null }));
  try {
    const m = await mem().TOOLS.memoria_listar({ limite: 400 });
    // o diário pessoal, as memórias marcadas como privadas e o que está arquivado/desatualizado não vão para o celular
    out.memoria = (m.memorias || []).filter(x => x.categoria !== 'diario' && !x.privada && !['arquivado', 'desatualizado'].includes(x.status)).slice(0, 300)
      .map(x => ({ id: x.id, texto: x.texto, categoria: x.categoria, projeto: x.projeto || '', data: x.data }));
  } catch (e) { out.memoria = []; }
  const c = tools.getConfig();
  out.notas = (c.notas || []).slice(-200).reverse().map(n => ({ id: n.id, texto: n.texto, quando: n.quando }));
  const semana = Date.now() - 7 * 864e5;
  out.tarefas = (c.tarefas || []).filter(t => !t.feita || Date.parse(t.feita_em || 0) > semana).slice(-300)
    .map(t => ({ id: t.id, texto: t.texto, data: t.data || '', hora: t.hora || '', prioridade: t.prioridade || 'normal', feita: !!t.feita }));
  // celular 1.0: listas de compras, o estudo aberto (com as próximas aulas, para ler longe do PC) e o que espera por ele
  try { out.compras = B().ler('compras', { listas: [] }).listas.map(l => ({ id: l.id, nome: l.nome, itens: l.itens.filter(i => !i.comprado || Date.parse(i.data_compra) > semana).slice(-200).map(i => ({ id: i.id, nome: i.nome, quantidade: i.quantidade || 1, preco: i.preco_estimado, comprado: !!i.comprado })) })); } catch (_) { out.compras = []; }
  try { out.ideias = (await require('./ideias').TOOLS.ideias_tela()).ideias.slice(0, 300).map(i => ({ id: i.id, titulo: i.titulo, descricao: i.descricao, criada: i.criada })); } catch (_) { out.ideias = []; }
  try { out.carros = require('./zonaazul')._t.carros().map(c => ({ placa: c.placa, apelido: c.apelido || '' })); } catch (_) { out.carros = []; }   // para a vigia da zona azul do próprio celular
  try { out.estudo = await fotoEstudo(); } catch (_) { out.estudo = null; }
  try { out.esperando = (await require('./esperando').TOOLS.esperando_voce()).itens.filter(i => i.tipo !== 'agenda').map(i => ({ tipo: i.tipo, titulo: i.titulo, detalhe: i.detalhe })); } catch (_) { out.esperando = []; }
  return out;
}
async function fotoEstudo() {
  const E = require('./estudo'), v = await E.TOOLS.estudo_ver({}); if (v.vazio || v.status !== 'ativo') return null;
  const p = E._t.ler(v.slug), ate = E._t.somaDias(E._t.dia(), 3), aulas = {}, A = v.modulos.flatMap(m => m.aulas), por = id => { const c = !aulas[id] && E._t.lerAula(v.slug, id); if (c) aulas[id] = c; };
  A.filter(a => !a.feita && a.pronta).slice(0, 4).forEach(a => por(a.id)); A.filter(a => a.feita).slice(-2).forEach(a => por(a.id)); v.revisoes.slice(0, 4).forEach(r => por(r.id));
  const it = i => ({ tipo: i.tipo, ref: i.ref, rotulo: i.rotulo, data: i.data, min: i.min });
  return { slug: v.slug, tema: v.tema, fim: v.fim, progresso: v.progresso, hoje: v.hoje.map(it), atrasados: v.atrasados.slice(0, 20).map(it), proximo: v.proximo ? { data: v.proximo.data, itens: v.proximo.itens.map(it) } : null,
    modulos: v.modulos.map(m => ({ titulo: m.titulo, aulas: m.aulas.map(a => ({ id: a.id, titulo: a.titulo, feita: a.feita, min: a.min })) })), revisoes: v.revisoes, cartoes: p.cartoes.filter(c => c.proxima <= ate).slice(0, 80).map(c => ({ id: c.id, frente: c.frente, verso: c.verso, proxima: c.proxima })), aulas };
}

/* ---------- aplicar as mudanças do celular (celular → PC) ---------- */
const so = (o, ks) => { const r = {}; for (const k of ks) if (o && o[k] !== undefined) r[k] = o[k]; return r; };
const CAMPOS_C = ['titulo', 'data', 'hora', 'hora_fim', 'dia_todo', 'local', 'notas', 'categoria', 'repetir', 'dias_semana', 'repetir_ate'];
const CAMPOS_P = ['titulo', 'data', 'hora', 'descricao', 'categoria', 'prioridade'];
const isoDe = ms => { const n = +ms; if (!n) throw new Error('Quando é o lembrete?'); return new Date(n).toISOString(); };
function achaDup(col, d) { const x = (ag()._t.dados()[col] || []).find(i => i.titulo === String(d.titulo || '').trim()); return x ? x.id : null; }
async function aplicar(o) {
  const d = o.dados || {}, T = tools.TOOLS;
  switch (o.col + ':' + o.op) {
    case 'compromissos:criar': { const r = await ag().TOOLS.agenda_criar(so(d, CAMPOS_C)); if (r.duplicado) return { id: achaDup('compromissos', d), duplicado: true }; return { id: r.compromisso && r.compromisso.id }; }
    case 'compromissos:editar': await ag().TOOLS.agenda_atualizar({ id: o.id, ...so(d, CAMPOS_C) }); return { id: o.id };
    case 'compromissos:apagar': await ag().TOOLS.agenda_apagar({ id: o.id, confirmado: true, ...(d.so_este_dia && d.data ? { so_este_dia: true, data: d.data } : {}) }); return { id: o.id };
    case 'compromissos:concluir': await ag().TOOLS.agenda_concluir({ id: o.id, data: d.data, desfazer: !!d.desfazer }); return { id: o.id };
    case 'prazos:criar': { const r = await ag().TOOLS.prazo_criar(so(d, CAMPOS_P)); if (r.duplicado) return { id: achaDup('prazos', d), duplicado: true }; return { id: r.prazo && r.prazo.id }; }
    case 'prazos:editar': await ag().TOOLS.prazo_atualizar({ id: o.id, ...so(d, CAMPOS_P) }); return { id: o.id };
    case 'prazos:concluir': await ag().TOOLS.prazo_concluir({ id: o.id, reabrir: !!d.desfazer }); return { id: o.id };
    case 'prazos:apagar': await ag().TOOLS.prazo_apagar({ id: o.id, confirmado: true }); return { id: o.id };
    case 'lembretes:criar': { const r = await T.criar_lembrete({ texto: d.texto, data_hora: isoDe(d.quando), repetir: d.repetir || undefined }); return { id: r.id }; }
    case 'lembretes:editar': { await T.cancelar_lembrete({ id: o.id }).catch(() => {}); const r = await T.criar_lembrete({ texto: d.texto, data_hora: isoDe(d.quando), repetir: d.repetir || undefined }); return { id: r.id }; }
    case 'lembretes:apagar': await T.cancelar_lembrete({ id: o.id }).catch(e => { if (!/não encontrado/i.test(e.message)) throw e; }); return { id: o.id };
    case 'memoria:criar': { const r = await mem().TOOLS.memoria_salvar({ texto: d.texto, categoria: d.categoria || 'outro', origem: 'manual' }); return { id: r.id || (r.memoria && r.memoria.id) }; }
    case 'memoria:editar': await mem().TOOLS.memoria_editar({ id: o.id, texto: d.texto }); return { id: o.id };
    case 'memoria:apagar': await mem().TOOLS.memoria_apagar({ id: o.id }).catch(e => { if (!/não encontrada/i.test(e.message)) throw e; }); return { id: o.id };
    case 'notas:criar': await ex().TOOLS.anotar({ texto: d.texto }); { const l = tools.getConfig().notas || []; return { id: l.length ? l[l.length - 1].id : null }; }
    case 'notas:editar': { const n = (tools.getConfig().notas || []).find(x => x.id === o.id); if (!n) throw new Error('Nota não encontrada.'); const t = String(d.texto || '').trim(); if (!t) throw new Error('Nota vazia.'); n.texto = t.slice(0, 2000); save(); return { id: o.id }; }
    case 'notas:apagar': await ex().TOOLS.apagar_nota({ id: o.id }); return { id: o.id };
    case 'tarefas:criar': { const r = await ex().TOOLS.criar_tarefa(so(d, ['texto', 'data', 'hora', 'prioridade'])); return { id: r.criada && r.criada.id }; }
    case 'tarefas:editar': { const t = (tools.getConfig().tarefas || []).find(x => x.id === o.id); if (!t) throw new Error('Tarefa não encontrada.'); if (d.texto) t.texto = String(d.texto).slice(0, 200);
      for (const k of ['data', 'hora', 'prioridade']) if (d[k] !== undefined) t[k] = d[k]; save(); return { id: o.id }; }
    case 'tarefas:concluir': await ex().TOOLS.concluir_tarefa({ id: o.id, desfazer: !!d.desfazer }); return { id: o.id };
    case 'tarefas:apagar': await ex().TOOLS.apagar_tarefa({ id: o.id }); return { id: o.id };
    case 'compras:criar': { const C = require('./compras').TOOLS, r = await C.compras_item_adicionar({ lista: d.lista || 'Compras', nome: d.nome, quantidade: d.quantidade }); return { id: r.item && r.item.id, ...(r.duplicado ? { duplicado: true } : {}) }; }
    case 'compras:concluir': { if (!d.desfazer) { await require('./compras').TOOLS.compras_item_comprado({ lista: d.lista, item: o.id }); return { id: o.id }; }
      const c = B().ler('compras', { listas: [] }), i = c.listas.flatMap(l => l.itens).find(x => x.id === o.id); if (!i) throw new Error('Item não encontrado.'); i.comprado = false; i.preco_pago = null; delete i.data_compra; B().gravar('compras', c); return { id: o.id }; }
    case 'compras:apagar': await require('./compras').TOOLS.compras_item_remover({ lista: d.lista, item: o.id, confirmado: true }); return { id: o.id };
    case 'ideias:criar': { const r = await require('./ideias').TOOLS.ideia_guardar({ titulo: d.titulo, descricao: d.descricao }); return { id: r.id }; }
    case 'ideias:editar': await require('./ideias').TOOLS.ideia_guardar({ id: o.id, ...so(d, ['titulo', 'descricao']) }); return { id: o.id };
    case 'ideias:apagar': await require('./ideias').TOOLS.ideia_remover({ id: o.id }); return { id: o.id };
    case 'estudo:concluir': { const E = require('./estudo').TOOLS; await (d.desfazer ? E.estudo_reabrir_aula({ slug: d.slug, id: o.id }) : E.estudo_concluir_aula({ slug: d.slug, id: o.id })); return { id: o.id }; }
    case 'estudo:cartao': await require('./estudo').TOOLS.estudo_cartao_responder({ slug: d.slug, id: o.id, nota: ['errei', 'dificil', 'facil'].includes(d.nota) ? d.nota : 'dificil' }); return { id: o.id };
    default: throw new Error('Mudança desconhecida: ' + o.col + ' ' + o.op);
  }
}

/* ---------- um pedido de sincronia ---------- */
async function atender(env, origem = '') {
  const k = chave(); if (!k) { const e = new Error('não pareado'); e.status = 409; throw e; }
  let p; try { p = decifrar(k, env); } catch (_) { const e = new Error('chave errada'); e.status = 401; throw e; }
  const agora = Date.now();
  if (!p || typeof p.nonce !== 'string' || p.nonce.length < 8 || Math.abs(agora - (+p.ts || 0)) > 10 * 60000) { const e = new Error('pedido velho ou inválido (confira a hora do celular)'); e.status = 400; throw e; }
  for (const [n, t] of nonces) if (agora - t > 15 * 60000) nonces.delete(n);
  if (nonces.has(p.nonce)) { const e = new Error('pedido repetido'); e.status = 400; throw e; }
  nonces.set(p.nonce, agora);
  const c = cfg(); const feitas = (c.feitas ||= {});   // op já aplicada (o celular reenviou): devolve o mesmo resultado
  const resultados = [];
  for (const o of (Array.isArray(p.ops) ? p.ops : []).slice(0, 200)) {
    if (!o || typeof o.oid !== 'string') continue;
    if (feitas[o.oid]) { resultados.push({ oid: o.oid, ...feitas[o.oid].r }); continue; }
    // "tmp:<oid>" = algo criado no celular que ainda não tinha id do PC (criou e já mexeu antes de sincronizar)
    if (typeof o.id === 'string' && o.id.startsWith('tmp:')) { const f = feitas[o.id.slice(4)]; o.id = f && f.r && f.r.id; }
    let r; try { if (o.op !== 'criar' && !o.id) throw new Error('Item não encontrado no PC.'); r = { ok: true, ...(await aplicar(o)) }; } catch (e) { r = { ok: false, erro: e.message }; }
    feitas[o.oid] = { t: agora, r }; resultados.push({ oid: o.oid, ...r });
  }
  for (const [oid, f] of Object.entries(feitas)) if (agora - f.t > 30 * 864e5) delete feitas[oid];
  // endereço do aparelho no Firebase (para os avisos que ligam com o app fechado)
  if (typeof p.push_token === 'string' && /^[\w:.\-]{20,600}$/.test(p.push_token) && (!c.push || c.push.token !== p.push_token)) c.push = { token: p.push_token, quando: new Date().toISOString() };
  ultimo = { quando: new Date().toISOString(), aparelho: String(p.aparelho || 'celular').slice(0, 60), origem, mudancas: resultados.length };
  c.ultimo = ultimo; save();
  const dados = await foto();
  try { dados.firebase = require('./celular-push').cliente(); } catch (_) { dados.firebase = null; }
  return cifrar(k, { ts: Date.now(), nonce: p.nonce, pc: os.hostname(), resultados, dados });
}

/* ---------- servidor (só na rede de casa, só este endereço) ---------- */
function ips() {
  const out = [];
  for (const [nome, l] of Object.entries(os.networkInterfaces())) for (const a of l || []) {
    if (a.internal || a.family !== 'IPv4' && a.family !== 4) continue;
    const priv = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address), tail = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address);
    if (priv || tail) out.push({ ip: a.address, rede: tail ? 'Tailscale' : nome });
  }
  return out.sort((a, b) => (a.rede === 'Tailscale') - (b.rede === 'Tailscale'));
}
function ligar() {
  if (srv || !chave()) return;
  erroSrv = '';
  srv = http.createServer((req, res) => {
    const ip = req.socket.remoteAddress || '';
    const fim = (st, obj) => { const b = Buffer.from(JSON.stringify(obj), 'utf8'); res.writeHead(st, { 'Content-Type': 'application/json', 'Content-Length': b.length, 'Cache-Control': 'no-store' }); res.end(b); };
    if (req.url === CAMINHO + '/ping' && req.method === 'GET') return fim(200, { nova: true, v: 1 });
    if (req.url !== CAMINHO || req.method !== 'POST') return fim(404, { erro: 'não encontrado' });
    const agora = Date.now(); falhas = falhas.filter(t => agora - t < 60000);
    if (falhas.length >= 20) return fim(429, { erro: 'muitas tentativas; espere um minuto' });
    let tam = 0; const partes = [];
    req.on('data', b => { tam += b.length; if (tam > 3e6) { req.destroy(); } else partes.push(b); });
    req.on('end', async () => {
      let env; try { env = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch (_) { falhas.push(agora); return fim(400, { erro: 'formato' }); }
      try { fim(200, await atender(env, ip)); }
      catch (e) { if (e.status === 401 || e.status === 400) falhas.push(agora); fim(e.status || 500, { erro: e.message }); }
    });
  });
  srv.on('error', e => { erroSrv = e.code === 'EADDRINUSE' ? `a porta ${PORTA} já está em uso` : e.message; try { srv.close(); } catch (_) {} srv = null; });
  srv.listen(PORTA, '0.0.0.0');
}
function desligar() { if (srv) { try { srv.close(); } catch (_) {} srv = null; } }
function start() { if (cfg().ligada !== false && cfg().codigo) ligar(); }

/* ---------- ferramentas (Configurar → Celular, voz) ---------- */
async function sincronia_status() {
  const c = cfg();
  return { pareado: !!c.codigo, ligada: !!srv, porta: PORTA, ips: ips(), erro: erroSrv || undefined, ultimo: c.ultimo || null };
}
async function sincronia_parear() {
  const cod = novoCodigo();
  cfg().codigo = cofre().cifra(cod); cfg().ligada = true; cfg().feitas = {}; save(); chaveMemo = null;
  desligar(); ligar();
  const l = ips();
  return { codigo: cod, porta: PORTA, ips: l, endereco: l.length ? `${l[0].ip}:${PORTA}` : null,
    como: 'No app NOVA do celular: Configurar → Sincronizar com o PC → digite o endereço e o código. Os dois precisam estar no mesmo Wi-Fi. Na primeira vez o Windows pode perguntar se a NOVA pode usar a rede: permita em "Redes privadas".' };
}
async function sincronia_desligar() { cfg().codigo = ''; cfg().ligada = false; save(); chaveMemo = null; desligar(); return { desligada: true, aviso: 'O celular pareado não sincroniza mais. Para voltar, pareie de novo (código novo).' }; }

const TOOLS = { sincronia_status, sincronia_parear, sincronia_desligar };
module.exports = { TOOLS, start, desligar, PORTA, CAMINHO, _t: { chaveAtual: chave, cifrar, decifrar, derivar, novoCodigo, normCod, atender, foto, aplicar, ips } };
