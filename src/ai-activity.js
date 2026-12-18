// NOVA — CENTRAL DE CONTROLE: camada única de monitoramento das IAs, especialistas e processos.
// Só OBSERVA e registra o que de fato aconteceu: nenhum evento executa ferramenta ou comando. As ações (cancelar, pausar…)
// passam por central_acao, que confere aqui no processo principal se aquela execução tem esse controle de verdade.
// Fontes reais: as chamadas HTTP às IAs (via ia-uso, que já observa o fetch), os processos do Claude Code, as tarefas
// autônomas, os especialistas, as pesquisas, as missões do modo trabalho e as conversas da tela (eventos enviados pela tela).
// Guarda: execuções terminadas (600, 30 dias), eventos por dia (30 dias), estatísticas por hora dos provedores (31 dias).
// Textos passam pela mesma sanitização do modo trabalho (chaves, senhas, tokens, CPF, e-mail viram «REMOVIDO»).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');

let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let DIR = null;
const dir = () => DIR ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'central');
const tools = () => require('./tools');
const cfg = () => { try { return tools().getConfig() || {}; } catch (_) { return {}; } };
const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const pad = n => String(n).padStart(2, '0');
const diaDe = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const horaDe = (d = new Date()) => `${diaDe(d)} ${pad(d.getHours())}`;
const iso = t => new Date(t).toISOString();

/* ---------------- vocabulário ---------------- */
const TIPOS = ['task_started', 'task_progress', 'provider_selected', 'tool_started', 'tool_completed', 'waiting_approval', 'task_completed', 'task_failed', 'task_cancelled', 'task_paused', 'task_resumed'];
const TIPOS_TELA = new Set(['task_started', 'task_progress', 'tool_started', 'tool_completed', 'waiting_approval', 'task_resumed', 'task_completed', 'task_failed']);
const ORIGENS = { central: 'Central', trabalho: 'Trabalho', estudo: 'Estudo', pesquisa: 'Pesquisa', autopilot: 'Autopilot', criativo: 'Criativo', especialista: 'Especialista', segundo_plano: 'Segundo plano', telegram: 'Telegram' };
const PROVEDORES = [
  { id: 'groq', nome: 'Groq', cor: '#F55036', tipo: 'api' },
  { id: 'gemini', nome: 'Gemini', cor: '#4C8DF6', tipo: 'api' },
  { id: 'openrouter', nome: 'OpenRouter', cor: '#9B8CFF', tipo: 'api' },
  { id: 'claude', nome: 'Claude Code', cor: '#D97757', tipo: 'processo' },
  { id: 'chatgpt', nome: 'ChatGPT', cor: '#10A37F', tipo: 'manual' },
  { id: 'codex', nome: 'Codex', cor: '#C9D1E0', tipo: 'processo' },   // Codex CLI (OpenAI), pela conta do ChatGPT: auditor só leitura
];
const PROV = Object.fromEntries(PROVEDORES.map(p => [p.id, p]));
const ROTULO_ESTADO = { disponivel: 'DISPONÍVEL', processando: 'PROCESSANDO', aguardando: 'AGUARDANDO VOCÊ', concluido: 'CONCLUÍDO', erro: 'ERRO', limite: 'LIMITE ATINGIDO (429)',
  desativado: 'DESATIVADO', nao_configurado: 'NÃO CONFIGURADO', desconhecido: 'ESTADO DESCONHECIDO', manual: 'MANUAL (pelo site)' };
const ATIVOS = new Set(['executando', 'aguardando', 'pausada']);
const PADRAO = { task_started: 'Tarefa iniciada', task_completed: 'Tarefa concluída', task_failed: 'Tarefa falhou', task_cancelled: 'Tarefa cancelada', task_paused: 'Tarefa pausada', task_resumed: 'Tarefa retomada', waiting_approval: 'Aguardando sua aprovação', tool_completed: 'Ferramenta terminou' };
const FIM = { task_completed: 'concluida', task_failed: 'erro', task_cancelled: 'cancelada' };

/* ---------------- privacidade ---------------- */
function limpar(t, max = 200) {
  let s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  try { s = require('./trabalho-fluxo')._t.sanitizar(s).texto; } catch (_) {
    s = s.replace(/\b(sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-][0-9A-Za-z_.-]{19,}|gh[pousr]_[A-Za-z0-9]{30,})\b/g, '«REMOVIDO»');
  }
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/* ---------------- contexto de quem está chamando (a conversa, o especialista, a ferramenta) ---------------- */
const als = new AsyncLocalStorage();
const contexto = (store, fn) => als.run(store || {}, fn);
const ctx = () => als.getStore() || null;

/* ---------------- estado ---------------- */
const BOOT = crypto.randomBytes(4).toString('hex');
let seq = 0, ring = null, hist = null, prov = null, salvarT = null, salvarPT = null, limpo = false;
const execs = new Map();                       // ativas
const inflight = Object.fromEntries(PROVEDORES.map(p => [p.id, new Map()]));
const uids = new Set(), uidsFila = [];
const ouvintes = new Set();

function arq(nome) { return path.join(dir(), nome); }
function lerJSON(nome, padrao) { try { return JSON.parse(fs.readFileSync(arq(nome), 'utf8')); } catch (_) { return padrao; } }
function gravarJSON(nome, obj) { try { fs.mkdirSync(dir(), { recursive: true }); const f = arq(nome), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj)); fs.renameSync(tmp, f); } catch (_) {} }
function H() {
  if (hist) return hist;
  const j = lerJSON('execucoes.json', { lista: [] }); hist = Array.isArray(j.lista) ? j.lista : [];
  return hist;
}
function P() {
  if (prov) return prov;
  prov = lerJSON('provedores.json', {}); prov.stats ||= {}; prov.horas ||= {}; prov.desde ||= iso(Date.now());
  return prov;
}
function salvarHist() { clearTimeout(salvarT); salvarT = setTimeout(() => { const lim = Date.now() - 30 * 864e5; hist = H().filter(e => Date.parse(e.inicio) > lim).slice(-600); gravarJSON('execucoes.json', { lista: hist }); }, 1500); if (salvarT.unref) salvarT.unref(); }
function salvarProv() {
  clearTimeout(salvarPT);
  salvarPT = setTimeout(() => { const p = P(), lim = horaDe(new Date(Date.now() - 31 * 864e5)); for (const k of Object.keys(p.horas)) if (k < lim) delete p.horas[k]; gravarJSON('provedores.json', p); }, 2000);
  if (salvarPT.unref) salvarPT.unref();
}
function limparAntigos() {
  if (limpo) return; limpo = true;
  try { const lim = diaDe(new Date(Date.now() - 30 * 864e5)), d = path.join(dir(), 'eventos'); for (const f of fs.readdirSync(d)) if (f.slice(0, 10) < lim) fs.unlinkSync(path.join(d, f)); } catch (_) {}
}
// eventos de hoje voltam para o feed depois de reiniciar (só os últimos 80)
function R() {
  if (ring) return ring;
  ring = [];
  try {
    const linhas = fs.readFileSync(path.join(dir(), 'eventos', diaDe() + '.jsonl'), 'utf8').split('\n').filter(Boolean).slice(-80);
    for (const l of linhas) { try { const e = JSON.parse(l); e.seq = ++seq; e.antigo = true; ring.push(e); } catch (_) {} }
  } catch (_) {}
  limparAntigos();
  return ring;
}

/* ---------------- apelidos ---------------- */
function C() { const c = cfg(); c.central ||= {}; c.central.apelidos ||= {}; return c.central; }
const apelido = id => { try { return C().apelidos[id] || ''; } catch (_) { return ''; } };
const nomeDe = id => { const p = PROV[id]; if (!p) return id; const a = apelido(id); return a ? `${a} (${p.nome})` : p.nome; };

/* ---------------- registrar ---------------- */
function achar(id) { if (!id) return null; return execs.get(id) || H().find(e => e.id === id) || null; }
function registrar(ev) {
  R();
  if (!TIPOS.includes(ev.tipo)) throw new Error('Tipo de evento desconhecido.');
  if (ev.uid) { if (uids.has(ev.uid)) return null; uids.add(ev.uid); uidsFila.push(ev.uid); if (uidsFila.length > 600) uids.delete(uidsFila.shift()); }
  const ex = achar(ev.exec);
  const e = { seq: ++seq, t: Date.now(), quando: iso(Date.now()), tipo: ev.tipo, exec: ex ? ex.id : undefined,
    provedor: ev.provedor || (ex && ['task_started', 'task_completed', 'task_failed'].includes(ev.tipo) ? ex.provedor : undefined) || undefined,
    modelo: ev.modelo ? limpar(ev.modelo, 60) : undefined, origem: ev.origem || (ex && ex.origem) || undefined, projeto: ev.projeto ? limpar(ev.projeto, 80) : (ex && ex.projeto) || undefined,
    etapa: ev.etapa ? limpar(ev.etapa, 60) : undefined, descricao: limpar(ev.descricao || PADRAO[ev.tipo] || '', 220), ferramenta: ev.ferramenta || undefined,
    titulo: ex ? ex.titulo : undefined, meta: ev.meta || undefined, leve: ev.leve || undefined };
  if (!e.leve) { ring.push(e); if (ring.length > 400) ring.splice(0, ring.length - 400); }
  if (!e.leve) try { fs.mkdirSync(path.join(dir(), 'eventos'), { recursive: true }); fs.appendFile(path.join(dir(), 'eventos', diaDe() + '.jsonl'), JSON.stringify({ ...e, seq: undefined }) + '\n', () => {}); } catch (_) {}
  if (ex) aplicar(ex, e, ev);
  for (const f of ouvintes) { try { f(e); } catch (_) {} }
  return e;
}
function aplicar(ex, e, ev) {
  if (!e.leve) { ex.eventos.push({ t: e.t, tipo: e.tipo, descricao: e.descricao, provedor: e.provedor, ferramenta: e.ferramenta, etapa: e.etapa, meta: e.meta }); if (ex.eventos.length > 150) ex.eventos.splice(1, ex.eventos.length - 150); }
  ex.ultima = { t: e.t, descricao: e.descricao };
  if (e.etapa) ex.etapa = e.etapa;
  if (ev.arquivos) for (const a of [].concat(ev.arquivos)) { const s = limpar(a, 120); if (s && !ex.arquivos.includes(s)) ex.arquivos.push(s); if (ex.arquivos.length > 80) ex.arquivos.shift(); }
  if (e.tipo === 'tool_started' && e.ferramenta) { ex.ferramentas[e.ferramenta] = (ex.ferramentas[e.ferramenta] || 0) + 1; ex.ferramentaAtual = e.ferramenta; }
  if (e.tipo === 'tool_completed' && e.ferramenta) {
    if (ex.ferramentaAtual === e.ferramenta) ex.ferramentaAtual = null;
    const ms = +(e.meta && e.meta.ms) || 0; if (ms > 0) { const f = (ex.ferramentasMs[e.ferramenta] ||= [0, 0]); f[0]++; f[1] += Math.min(ms, 36e5); }
  }
  if (e.tipo === 'waiting_approval') { ex.estado = 'aguardando'; ex.esperaDesde = e.t; }
  if (e.tipo === 'task_paused') ex.estado = 'pausada';
  if (e.tipo === 'task_resumed') { if (ex.esperaDesde) { ex.esperaMs = (ex.esperaMs || 0) + (e.t - ex.esperaDesde); ex.esperaDesde = null; } ex.estado = 'executando'; }
  if (ev.progresso != null && Number.isFinite(+ev.progresso)) ex.progresso = Math.max(0, Math.min(100, Math.round(+ev.progresso)));
  if (FIM[e.tipo]) fechar(ex, e, ev);
}
function fechar(ex, e, ev) {
  if (ex.esperaDesde) { ex.esperaMs = (ex.esperaMs || 0) + (e.t - ex.esperaDesde); ex.esperaDesde = null; }
  ex.estado = FIM[e.tipo]; ex.fim = e.quando; ex.ferramentaAtual = null;
  if (ev.resultado) ex.resultado = limpar(ev.resultado, 600);
  if (ev.erro) ex.erro = limpar(ev.erro, 300);
  // a conversa terminou mas nenhuma IA respondeu (todas deram erro): é falha, não sucesso
  if (ex.estado === 'concluida' && ex.ia.ok === 0 && ex.ia.erro > 0) { ex.estado = 'erro'; ex.erro ||= 'As IAs não responderam: ' + (ex.ia.ultimoErro || 'erro'); }
  if (ex.estado === 'concluida' && !ex.provedores.length && ex.dono === 'tela' && !ex.encaminhada) ex.semIA = true;
  ex.etapa = { concluida: 'concluída', erro: 'encerrada com erro', cancelada: 'cancelada' }[ex.estado] || ex.etapa;
  execs.delete(ex.id);
  const guardado = { ...ex, eventos: ex.eventos.slice(-70) }; delete guardado.esperaDesde;
  const H_ = H(); const i = H_.findIndex(x => x.id === ex.id); if (i >= 0) H_[i] = guardado; else H_.push(guardado);
  salvarHist();
}

/* ---------------- execuções ---------------- */
function iniciar({ id, titulo, objetivo, origem, provedor, modelo, projeto, pasta, etapa, controles = [], ref, especialista, dono = 'main', pai, descricao } = {}) {
  id = String(id || ('X' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex')));
  if (execs.has(id)) return execs.get(id);
  const c = ctx();
  const ex = { id, titulo: limpar(titulo || 'Tarefa', 140), objetivo: objetivo ? limpar(objetivo, 400) : undefined, origem: ORIGENS[origem] ? origem : 'central',
    provedor: provedor || null, modelo: modelo || null, provedores: provedor ? [provedor] : [], projeto: projeto ? limpar(projeto, 80) : undefined, pasta: pasta || undefined,
    etapa: etapa ? limpar(etapa, 60) : 'início', estado: 'executando', inicio: iso(Date.now()), fim: null, eventos: [], ferramentas: {}, ferramentasMs: {}, arquivos: [],
    controles: controles.filter(x => typeof x === 'string'), ref: ref || null, especialista: especialista || undefined, dono, pai: pai || (c && c.exec !== id ? c.exec : undefined) || undefined,
    ia: { ok: 0, erro: 0, limite: 0, entrada: 0, saida: 0 }, progresso: null, ultima: null };
  execs.set(id, ex);
  registrar({ tipo: 'task_started', exec: id, provedor: provedor || undefined, modelo, descricao: descricao || `Nova tarefa: ${ex.titulo}` });
  if (ex.pai) { const pai_ = achar(ex.pai); if (pai_ && ATIVOS.has(pai_.estado)) { pai_.encaminhada = true; registrar({ tipo: 'task_progress', exec: pai_.id, descricao: `Encaminhada: ${ex.titulo}` }); } }
  return ex;
}
const evento = (exec, tipo, dados = {}) => { try { return registrar({ ...dados, tipo, exec }); } catch (_) { return null; } };
const concluir = (exec, { ok = true, cancelado = false, resultado, erro } = {}) => evento(exec, cancelado ? 'task_cancelled' : ok ? 'task_completed' : 'task_failed',
  { resultado, erro, descricao: cancelado ? 'Tarefa cancelada' : ok ? 'Tarefa concluída' + (resultado ? ': ' + resultado : '') : 'Falhou' + (erro ? ': ' + erro : '') });
const ativa = id => { const e = execs.get(id); return e && ATIVOS.has(e.estado) ? e : null; };
const ouvir = f => { ouvintes.add(f); return () => ouvintes.delete(f); };

/* ---------------- provedores (chamadas HTTP reais, vindas do ia-uso) ---------------- */
function provedorInicio({ provedor, modelo, leve } = {}) {
  if (!PROV[provedor]) return null;
  const c = ctx(), ex = c && c.exec ? ativa(c.exec) : null;
  const tk = { id: crypto.randomBytes(4).toString('hex'), provedor, modelo: modelo || null, t0: Date.now(), exec: ex ? ex.id : null, via: c && c.tool, leve: !!leve };
  inflight[provedor].set(tk.id, tk);
  if (ex) { ex.provedor = provedor; if (modelo) ex.modelo = modelo; if (!ex.provedores.includes(provedor)) ex.provedores.push(provedor); }
  if (!leve) registrar({ tipo: 'provider_selected', exec: tk.exec, provedor, modelo, origem: ex ? ex.origem : 'segundo_plano',
    descricao: `${nomeDe(provedor)} acionado${modelo ? ' · ' + modelo : ''}${!ex && tk.via ? ' · por ' + tk.via : ''}` });
  return tk;
}
function provedorFim(tk, { status = 200, entrada = 0, saida = 0, erro, modelo } = {}) {
  if (!tk || !inflight[tk.provedor] || !inflight[tk.provedor].has(tk.id)) return;
  inflight[tk.provedor].delete(tk.id);
  const ms = Date.now() - tk.t0, ok = status > 0 && status < 400 && !erro, p = P(), id = tk.provedor;
  const s = (p.stats[id] ||= {});
  s.ultimo_uso = iso(Date.now()); if (modelo || tk.modelo) s.ultimo_modelo = String(modelo || tk.modelo).slice(0, 60);
  if (ok) s.ultimo_ok = iso(Date.now()); else s.ultimo_erro = { quando: iso(Date.now()), status: status || 0, msg: limpar(erro || ('HTTP ' + status), 160) };
  const b = ((p.horas[horaDe()] ||= {})[id] ||= { p: 0, ok: 0, er: 0, lim: 0, ent: 0, sai: 0, ms: 0 });
  b.p++; if (ok) { b.ok++; b.ms += ms; } else if (status === 429) b.lim++; else b.er++;
  b.ent += Math.max(0, +entrada || 0); b.sai += Math.max(0, +saida || 0);
  salvarProv();
  const ex = tk.exec ? execs.get(tk.exec) : null;
  if (ex) { if (ok) ex.ia.ok++; else { ex.ia.erro++; if (status === 429) ex.ia.limite++; ex.ia.ultimoErro = status === 429 ? `${PROV[id].nome}: limite (429)` : `${PROV[id].nome}: ${limpar(erro || 'HTTP ' + status, 80)}`; } ex.ia.entrada += +entrada || 0; ex.ia.saida += +saida || 0; }
  const seg = (ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  registrar({ tipo: 'task_progress', exec: tk.exec, provedor: id, modelo: modelo || tk.modelo, origem: ex ? ex.origem : 'segundo_plano', leve: tk.leve,
    descricao: ok ? `${nomeDe(id)} respondeu em ${seg} s${(+entrada || 0) + (+saida || 0) ? ` · ${(+entrada || 0) + (+saida || 0)} tokens` : ''}` : status === 429 ? `${nomeDe(id)} bateu no limite (HTTP 429)` : `${nomeDe(id)} falhou: ${limpar(erro || 'HTTP ' + status, 120)}`,
    meta: { resposta: true, ok, status, ms, tokens: (+entrada || 0) + (+saida || 0) || undefined } });
}

/* ---------------- estado dos provedores ---------------- */
let claudeCache = { t: 0, exe: null };
async function claudeInstalado() {
  if (Date.now() - claudeCache.t < 60e3) return claudeCache.exe;
  try { claudeCache = { t: Date.now(), exe: await require('./claude').findClaude() }; } catch (_) { claudeCache = { t: Date.now(), exe: null }; }
  return claudeCache.exe;
}
function claudeJobs() { try { return require('./claude')._t.jobs || []; } catch (_) { return []; } }
function fluxoTarefas() {
  try { const f = path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'trabalho-tarefas.json'); return (JSON.parse(fs.readFileSync(fluxoArq || f, 'utf8')).tarefas || []); } catch (_) { return []; }
}
let fluxoArq = null;
async function provedoresEstado() {
  const p = P(), cofre = cfg().cofre || {}, agora = Date.now(), hoje = diaDe();
  const recente = (q, min) => q && agora - Date.parse(q) < min * 60e3;
  const execsHoje = [...execs.values(), ...H()].filter(e => diaDe(new Date(e.inicio)) === hoje);
  const horasHoje = Object.entries(p.horas).filter(([k]) => k.startsWith(hoje));
  const out = [];
  for (const d of PROVEDORES) {
    const s = p.stats[d.id] || {};
    const pedidosHoje = horasHoje.reduce((a, [, v]) => a + ((v[d.id] || {}).p || 0), 0);
    const x = { id: d.id, nome: d.nome, apelido: apelido(d.id) || null, cor: d.cor, tipo: d.tipo, modelo: s.ultimo_modelo || null, ativos: 0, tarefas_hoje: execsHoje.filter(e => (e.provedores || []).includes(d.id)).length,
      pedidos_hoje: pedidosHoje, ultima_atividade: s.ultimo_uso || null, ultimo_ok: s.ultimo_ok || null, ultimo_erro: s.ultimo_erro || null };
    if (d.tipo === 'api') {
      x.configurado = !!cofre[d.id]; x.ativos = inflight[d.id].size;
      const errDepois = s.ultimo_erro && (!s.ultimo_ok || s.ultimo_erro.quando > s.ultimo_ok);
      x.estado = !x.configurado && !x.ativos ? 'nao_configurado' : x.ativos ? 'processando'
        : errDepois && s.ultimo_erro.status === 429 && recente(s.ultimo_erro.quando, 15) ? 'limite'
        : errDepois && recente(s.ultimo_erro.quando, 15) ? 'erro'
        : recente(s.ultimo_ok, 24 * 60) ? 'disponivel' : 'desconhecido';
      x.conexao = x.estado === 'disponivel' || x.estado === 'processando' ? 'ok' : x.estado === 'limite' ? 'limite' : x.estado === 'erro' ? 'falha' : x.estado === 'nao_configurado' ? 'nenhuma' : 'desconhecida';
      if (x.estado === 'desconhecido') x.nota = x.configurado ? 'Chave guardada, mas sem resposta registrada nas últimas 24 h: não dá para afirmar que está no ar.' : '';
    } else if (d.id === 'claude') {
      const exe = await claudeInstalado(), jobs = claudeJobs(), rod = jobs.filter(j => j.status === 'rodando'), ult = jobs[0];
      x.configurado = !!exe; x.ativos = rod.length; x.modelo = cfg().claudeModelo || 'padrão da assinatura';
      if (ult) x.ultima_atividade = ult.fim || ult.inicio;
      x.estado = !exe ? 'nao_configurado' : rod.length ? 'processando' : ult && ult.status === 'erro' && recente(ult.fim, 30) ? 'erro' : ult && ult.status === 'concluido' && recente(ult.fim, 3) ? 'concluido' : 'disponivel';
      x.conexao = exe ? 'local' : 'nenhuma';
      x.nota = exe ? 'Programa instalado no PC (usa a sua assinatura). A cota da assinatura não é visível daqui.' : 'Claude Code não encontrado neste PC.';
      if (rod[0]) x.agora = { projeto: rod[0].projeto, acao: rod[0].ultimaAcao };
    } else if (d.id === 'chatgpt') {
      const fl = fluxoTarefas(), esperando = fl.filter(t => ['WAITING_CHATGPT', 'PLANNING', 'WAITING_AUDIT'].includes(t.estado));
      const marcos = []; for (const t of fl) for (const h of t.historico || []) if ((h.de === 'WAITING_CHATGPT' && h.para === 'PROMPT_READY') || ['AUDITING', 'RE_AUDITING'].includes(h.para)) marcos.push(h.quando);
      marcos.sort();
      x.configurado = true; x.manual = true; x.ativos = 0; x.modelo = 'no site, pela sua conta';
      x.tarefas_hoje = marcos.filter(q => diaDe(new Date(q)) === hoje).length; x.ultima_atividade = marcos[marcos.length - 1] || null;
      x.estado = esperando.length ? 'aguardando' : 'manual'; x.conexao = 'manual';
      x.nota = 'A NOVA não automatiza o site do ChatGPT: ela prepara o texto e você cola. As auditorias automáticas aparecem no nó do Codex.';
      if (esperando[0]) x.agora = { missao: esperando[0].titulo, acao: esperando[0].estado === 'WAITING_AUDIT' ? 'esperando você colar a auditoria' : 'esperando você colar o plano' };
    }
    if (d.id === 'codex') {
      let st = null; try { st = await require('./codex').statusCache(); } catch (_) {}
      const C = (() => { try { return require('./codex'); } catch (_) { return null; } })(), js = C ? C._t.jobs : [], rod = js.filter(j => j.status === 'rodando'), ult = js[0];
      x.configurado = !!(st && st.instalado && st.login !== 'nenhum' && st.login !== 'api'); x.ativos = rod.length; x.modelo = 'Codex CLI' + (st && st.versao ? ' ' + st.versao : '') + ' · conta do ChatGPT';
      x.login = st && st.login; x.instalado = !!(st && st.instalado);
      const minhas = execsHoje.filter(e => e.provedor === 'codex'); x.tarefas_hoje = minhas.length;
      const todas = [...execs.values(), ...H()].filter(e => e.provedor === 'codex').sort((a, b) => a.inicio < b.inicio ? 1 : -1);
      x.ultima_atividade = (ult && (ult.fim || ult.inicio)) || (todas[0] && (todas[0].fim || todas[0].inicio)) || null;
      x.estado = !x.instalado ? 'nao_configurado' : st.login === 'api' ? 'desativado' : st.login === 'nenhum' ? 'nao_configurado' : rod.length ? 'processando'
        : ult && ult.status === 'erro' && recente(ult.fim, 60) ? (/limite/i.test(ult.erro || '') ? 'limite' : 'erro') : ult && ult.status === 'concluido' && recente(ult.fim, 3) ? 'concluido' : 'disponivel';
      x.conexao = x.configurado ? 'local' : 'nenhuma';
      x.nota = !x.instalado ? 'Codex CLI não instalado. Ele audita os projetos (só leitura) com a sua conta do ChatGPT.' : st.login === 'api' ? 'Logado por CHAVE DE API (paga): a NOVA não usa. Rode "codex logout" e entre com o ChatGPT.' : st.login === 'nenhum' ? 'Instalado, mas sem login: rode "codex" no PowerShell e entre com o ChatGPT.'
        : 'Programa no seu PC, com a sua conta do ChatGPT, em modo só leitura. Faz as auditorias do modo trabalho (automático só no projeto completo). O limite semanal da conta não é visível daqui.';
      if (rod[0]) x.agora = { projeto: rod[0].projeto, acao: rod[0].agora || 'auditando' };
      if (ult && ult.status === 'erro' && x.estado !== 'disponivel') x.ultimo_erro = { quando: ult.fim, status: 0, msg: ult.erro };
    }
    x.rotulo = ROTULO_ESTADO[x.estado];
    out.push(x);
  }
  return out;
}

/* ---------------- missões (modo trabalho) ---------------- */
function etapasMissao(t) {
  const E = t.estado, passou = s => (t.historico || []).some(h => h.para === s), ex = t.execucoes || [];
  const imp = ex.filter(x => x.tipo === 'implementacao'), cor = ex.filter(x => x.tipo === 'correcao');
  const st = l => !l.length ? null : l[l.length - 1].ok ? 'concluida' : l[l.length - 1].cancelado ? 'cancelada' : l[l.length - 1].fim ? 'erro' : 'executando';
  const fim = ['COMPLETED', 'FAILED'].includes(E);
  return [
    { id: 'plan', nome: 'Planejamento', responsavel: 'chatgpt', manual: true, estado: ['PLANNING', 'WAITING_CHATGPT'].includes(E) ? 'aguardando_voce' : passou('PROMPT_READY') ? 'concluida' : fim ? 'nao_feita' : 'pendente', depende: [] },
    { id: 'impl', nome: 'Implementação', responsavel: 'claude', estado: E === 'EXECUTING' ? 'executando' : st(imp) || (fim ? 'nao_feita' : 'pendente'), depende: ['plan'], job: imp.length ? imp[imp.length - 1].job_id : undefined, arquivos: imp.length ? (imp[imp.length - 1].arquivos || []).slice(0, 30) : [] },
    { id: 'aud', nome: 'Auditoria', responsavel: (t.pacote && t.pacote.via === 'codex') || ((t.auditorias || []).slice(-1)[0] || {}).via === 'codex' ? 'codex' : 'chatgpt', manual: !((t.pacote && t.pacote.via === 'codex') || ((t.auditorias || []).slice(-1)[0] || {}).via === 'codex'), estado: E === 'WAITING_AUDIT' ? 'aguardando_voce' : ['AUDITING', 'RE_AUDITING'].includes(E) ? 'em_analise' : (t.auditorias || []).length ? 'concluida' : fim ? 'nao_feita' : 'pendente', depende: ['impl'], rodadas: (t.auditorias || []).length },
    { id: 'corr', nome: 'Correção', responsavel: 'claude', estado: E === 'CORRECTING' ? 'executando' : ['CORRECTION_REQUIRED', 'SECURITY_BLOCKED'].includes(E) ? 'necessaria' : st(cor) || (fim ? 'nao_necessaria' : 'pendente'), depende: ['aud'], rodadas: t.rodadas_correcao || 0 },
    { id: 'conc', nome: 'Validação e conclusão', responsavel: 'nova', estado: E === 'COMPLETED' ? 'concluida' : E === 'FAILED' ? 'erro' : 'pendente', depende: ['aud', 'corr'] },
  ];
}
function missoes({ limite = 12, ini } = {}) {
  const l = fluxoTarefas().filter(t => !['COMPLETED', 'FAILED'].includes(t.estado) || !ini || Date.parse(t.atualizado) >= ini).slice(0, limite);
  return l.map(t => ({ id: 'missao:' + t.id, ref: t.id, titulo: limpar(t.titulo, 120), objetivo: limpar(t.objetivo, 400), projeto: t.projeto, pasta: t.pasta, estado: t.estado,
    ativa: !['COMPLETED', 'FAILED'].includes(t.estado), criado: t.criado, atualizado: t.atualizado, etapas: etapasMissao(t),
    historico: (t.historico || []).slice(-30).map(h => ({ de: h.de, para: h.para, quando: h.quando, nota: h.nota ? limpar(h.nota, 160) : undefined })),
    resultado: t.relatorio ? { status: t.relatorio.status, resumo: limpar(t.relatorio.resumo || t.relatorio.texto || '', 400) } : null,
    controles: ['EXECUTING', 'CORRECTING', 'COMPLETED', 'FAILED'].includes(t.estado) ? ['abrir_projeto'] : ['cancelar_missao', 'abrir_projeto'] }));
}

/* ---------------- estatísticas e inteligência operacional ---------------- */
function inicioPeriodo(periodo) {
  const agora = Date.now();
  if (periodo === '24h') return agora - 864e5;
  if (periodo === '7d') { const d = new Date(agora - 6 * 864e5); d.setHours(0, 0, 0, 0); return +d; }
  if (periodo === '30d') { const d = new Date(agora - 29 * 864e5); d.setHours(0, 0, 0, 0); return +d; }
  const d = new Date(); d.setHours(0, 0, 0, 0); return +d;
}
const codexOk = () => { try { const st = require('./codex')._t.ultimoStatus(); return !!(st && st.instalado && st.login !== 'api' && st.login !== 'nenhum'); } catch (_) { return false; } };
function estatisticas(periodo = 'hoje') {
  const ini = inicioPeriodo(periodo), p = P();
  const lista = [...execs.values(), ...H().filter(e => Date.parse(e.inicio) >= ini)];
  const conta = f => lista.filter(f).length;
  const porOrigem = {}; for (const e of lista) porOrigem[e.origem] = (porOrigem[e.origem] || 0) + 1;
  const porProv = Object.fromEntries(PROVEDORES.map(d => [d.id, { pedidos: 0, ok: 0, erros: 0, limite: 0, entrada: 0, saida: 0, ms_medio: null, execucoes: 0 }]));
  let msTot = Object.fromEntries(PROVEDORES.map(d => [d.id, 0]));
  const kIni = horaDe(new Date(ini));
  for (const [k, v] of Object.entries(p.horas)) if (k >= kIni) for (const [id, b] of Object.entries(v)) { const q = porProv[id]; if (!q) continue; q.pedidos += b.p; q.ok += b.ok; q.erros += b.er; q.limite += b.lim; q.entrada += b.ent; q.saida += b.sai; msTot[id] += b.ms; }
  for (const id of Object.keys(porProv)) { const q = porProv[id]; q.ms_medio = q.ok ? Math.round(msTot[id] / q.ok) : null; q.execucoes = lista.filter(e => (e.provedores || []).includes(id)).length; }
  // série no tempo: por hora (hoje/24h) ou por dia (7d/30d)
  const serie = [], horaria = periodo === 'hoje' || periodo === '24h';
  if (horaria) {
    const d0 = new Date(ini); d0.setMinutes(0, 0, 0);
    for (let t = +d0; t <= Date.now(); t += 36e5) { const k = horaDe(new Date(t)), v = p.horas[k] || {}; serie.push({ chave: k, rotulo: k.slice(11) + 'h', pedidos: Object.values(v).reduce((a, b) => a + b.p, 0), erros: Object.values(v).reduce((a, b) => a + b.er + b.lim, 0), execucoes: lista.filter(e => horaDe(new Date(e.inicio)) === k).length }); }
  } else {
    for (let t = ini; t <= Date.now(); t += 864e5) { const k = diaDe(new Date(t)); let ped = 0, er = 0; for (const [h, v] of Object.entries(p.horas)) if (h.startsWith(k)) for (const b of Object.values(v)) { ped += b.p; er += b.er + b.lim; } serie.push({ chave: k, rotulo: k.slice(8) + '/' + k.slice(5, 7), pedidos: ped, erros: er, execucoes: lista.filter(e => diaDe(new Date(e.inicio)) === k).length }); }
  }
  const cofre = cfg().cofre || {};
  return { periodo, desde_registro: p.desde, inicio: iso(ini),
    execucoes: { total: lista.length, ativas: conta(e => e.estado === 'executando'), aguardando: conta(e => e.estado === 'aguardando' || e.estado === 'pausada'), concluidas: conta(e => e.estado === 'concluida'), erros: conta(e => e.estado === 'erro'), canceladas: conta(e => e.estado === 'cancelada' || e.estado === 'interrompida'), por_origem: porOrigem },
    provedores: porProv, configurados: ['groq', 'gemini', 'openrouter'].filter(k => cofre[k]).length + (claudeCache.exe ? 1 : 0) + 1 + (codexOk() ? 1 : 0), total_provedores: PROVEDORES.length, serie };
}
function inteligencia(periodo = 'hoje') {
  const s = estatisticas(periodo), ini = inicioPeriodo(periodo), cofre = cfg().cofre || {};
  const lista = [...execs.values(), ...H().filter(e => Date.parse(e.inicio) >= ini)];
  const nome = id => nomeDe(id);
  const latencia = Object.entries(s.provedores).filter(([, q]) => q.ok).map(([id, q]) => ({ provedor: id, nome: nome(id), ms_medio: q.ms_medio, pedidos: q.pedidos, taxa_erro: q.pedidos ? Math.round((q.erros + q.limite) / q.pedidos * 100) : 0 })).sort((a, b) => b.ms_medio - a.ms_medio);
  const ferr = {}; for (const e of lista) for (const [f, [n, ms]] of Object.entries(e.ferramentasMs || {})) { const x = (ferr[f] ||= { ferramenta: f, vezes: 0, ms: 0 }); x.vezes += n; x.ms += ms; }
  const lentas = Object.values(ferr).map(x => ({ ...x, ms_medio: Math.round(x.ms / x.vezes) })).filter(x => x.vezes).sort((a, b) => b.ms_medio - a.ms_medio).slice(0, 5);
  const durac = lista.filter(e => e.fim).map(e => ({ id: e.id, titulo: e.titulo, origem: e.origem, ms: Date.parse(e.fim) - Date.parse(e.inicio) })).sort((a, b) => b.ms - a.ms).slice(0, 3);
  const espera = lista.filter(e => e.esperaMs).reduce((a, e) => a + e.esperaMs, 0), comEspera = lista.filter(e => e.esperaMs).length;
  const gargalos = [];
  for (const l of latencia) if (l.ms_medio > 8000 && l.pedidos >= 3) gargalos.push({ nivel: 'media', texto: `${l.nome} está demorando em média ${(l.ms_medio / 1000).toFixed(1)} s por resposta.` });
  for (const f of lentas) if (f.ms_medio > 15000) gargalos.push({ nivel: 'media', texto: `A ferramenta ${f.ferramenta} leva em média ${(f.ms_medio / 1000).toFixed(0)} s (${f.vezes}×).` });
  if (comEspera && espera / comEspera > 120e3) gargalos.push({ nivel: 'baixa', texto: `Tarefas ficaram em média ${Math.round(espera / comEspera / 60e3)} min esperando a sua aprovação.` });
  const q = s.provedores, sug = [];
  if (q.groq.limite >= 3) sug.push({ nivel: 'media', texto: `O Groq bateu no limite ${q.groq.limite}× neste período.` + (cofre.gemini ? ' Para aliviar, as tarefas internas (memória, pesquisas) podem ficar com o Gemini: Configurar → desmarque “Usar o Groq nas tarefas internas”.' : ' Com a chave grátis do Gemini configurada, a NOVA teria uma reserva.') });
  if (q.gemini.limite >= 3 && cofre.groq) sug.push({ nivel: 'media', texto: `O Gemini bateu no limite ${q.gemini.limite}× neste período. Deixe o Groq como IA principal (Configurar → IA principal) e o Gemini só para imagens e o Live.` });
  for (const [id, x] of Object.entries(q)) if (x.pedidos >= 5 && x.erros / x.pedidos > .3) sug.push({ nivel: 'alta', texto: `${nome(id)} falhou em ${Math.round(x.erros / x.pedidos * 100)}% das chamadas. Veja o último erro no nó dele antes de depender dele.` });
  if (!cofre.groq) sug.push({ nivel: 'baixa', texto: 'O Groq (grátis) não está configurado: sem ele, todo o chat depende da cota do Gemini.' });
  if (!cofre.gemini) sug.push({ nivel: 'baixa', texto: 'O Gemini (grátis) não está configurado: sem ele não há reserva quando o Groq bate no limite, nem visão de tela.' });
  const espFalhas = {}; for (const e of lista) if (e.especialista && e.estado === 'erro') espFalhas[e.especialista.nome] = (espFalhas[e.especialista.nome] || 0) + 1;
  for (const [n, k] of Object.entries(espFalhas)) if (k >= 2) sug.push({ nivel: 'media', texto: `O especialista “${n}” falhou ${k}× neste período: confira o histórico dele.` });
  const cf = lista.filter(e => e.provedor === 'claude' && e.estado === 'erro').length; if (cf >= 2) sug.push({ nivel: 'media', texto: `O Claude Code falhou ${cf}× neste período: veja o erro na execução antes de mandar outra tarefa.` });
  return { periodo, latencia, ferramentas_lentas: lentas, mais_longas: durac, espera_aprovacao_media_ms: comEspera ? Math.round(espera / comEspera) : 0, gargalos, sugestoes: sug,
    aviso: 'São só sugestões: nada é redistribuído sozinho. Qualquer mudança de provedor continua sendo sua, em Configurar.' };
}

/* ---------------- especialistas (perfis que usam as mesmas IAs) ---------------- */
async function especialistas() {
  let l = []; try { l = (await require('./especialistas').TOOLS.especialistas_listar()).especialistas; } catch (_) { return []; }
  const todas = [...execs.values(), ...H()];
  return l.map(e => {
    const minhas = todas.filter(x => x.especialista && x.especialista.arquivo === e.arquivo).sort((a, b) => a.inicio < b.inicio ? 1 : -1);
    const ativa_ = minhas.find(x => ATIVOS.has(x.estado));
    const ult = minhas.find(x => x.provedores && x.provedores.length);
    return { arquivo: e.arquivo, nome: e.nome, apelido: apelido('esp:' + e.arquivo) || null, funcao: e.funcao, agenda: e.agenda, pausado: e.pausado, hoje: e.hoje, limite_dia: e.limite_dia, proxima: e.proxima, ultima: e.ultima,
      ferramentas: e.ferramentas, estado: ativa_ ? 'executando' : e.pausado ? 'pausado' : e.agenda ? 'agendado' : 'parado', execucao_atual: ativa_ ? ativa_.id : null,
      provedores_usados: ult ? ult.provedores : [], ultimo_modelo: ult ? ult.modelo : null,
      historico: minhas.slice(0, 10).map(x => ({ id: x.id, inicio: x.inicio, fim: x.fim, estado: x.estado, provedores: x.provedores, resultado: x.resultado || x.erro || '' })),
      controles: [e.pausado ? 'retomar_especialista' : 'pausar_especialista', 'executar_especialista'] };
  });
}

/* ---------------- visão pública de uma execução ---------------- */
const VOLATEIS = ['esperaDesde', 'ref'];
function pub(e, completo = false) {
  if (!e) return null;
  const x = { id: e.id, titulo: e.titulo, origem: e.origem, origem_nome: ORIGENS[e.origem] || e.origem, provedor: e.provedor, provedores: e.provedores, modelo: e.modelo, projeto: e.projeto, etapa: e.etapa, estado: e.estado,
    inicio: e.inicio, fim: e.fim, ultima: e.ultima, progresso: e.progresso, ferramenta_atual: e.ferramentaAtual || null, especialista: e.especialista, controles: e.controles, pai: e.pai, sem_ia: e.semIA || undefined,
    arquivos_n: e.arquivos.length, ia: { ok: e.ia.ok, erro: e.ia.erro, limite: e.ia.limite, tokens: e.ia.entrada + e.ia.saida }, trilha: trilha(e) };
  if (completo) Object.assign(x, { objetivo: e.objetivo, eventos: e.eventos, ferramentas: e.ferramentas, arquivos: e.arquivos, resultado: e.resultado, erro: e.erro, espera_ms: e.esperaMs || 0,
    controles_motivo: motivoControles(e), tipo: e.ref && e.ref.tipo });
  for (const k of VOLATEIS) delete x[k];
  return x;
}
// caminho real que a tarefa percorreu: NOVA → provedor → ferramenta → … (só o que aconteceu)
function trilha(e) {
  const t = [{ tipo: 'nova', nome: 'NOVA' }];
  const igual = (a, tipo, nome) => a && a.tipo === tipo && a.nome === nome;
  // vai e volta entre a IA e uma ferramenta (A → B → A → B…) vira um passo só, com o número de voltas
  const push = (tipo, nome, id) => { const n = t.length; if (igual(t[n - 1], tipo, nome)) return; if (n >= 3 && igual(t[n - 2], tipo, nome)) { t[n - 1].voltas = (t[n - 1].voltas || 1) + 1; return; } t.push({ tipo, nome, id }); };
  if (e.especialista) push('esp', e.especialista.nome);
  for (const ev of e.eventos) {
    if (ev.tipo === 'provider_selected' && ev.provedor) push('prov', PROV[ev.provedor] ? PROV[ev.provedor].nome : ev.provedor, ev.provedor);
    if (ev.tipo === 'task_started' && ev.provedor) push('prov', PROV[ev.provedor] ? PROV[ev.provedor].nome : ev.provedor, ev.provedor);
    if (ev.tipo === 'tool_started' && ev.ferramenta) push('ferr', ev.ferramenta);
    if (ev.tipo === 'waiting_approval') push('aprov', 'sua aprovação');
  }
  if (e.projeto && e.provedor === 'claude') t.splice(2, 0, { tipo: 'proj', nome: e.projeto });
  if (e.fim) { push('nova', 'NOVA'); t.push({ tipo: 'fim', nome: { concluida: 'CONCLUÍDO', erro: 'ERRO', cancelada: 'CANCELADO', interrompida: 'INTERROMPIDO' }[e.estado] || e.estado.toUpperCase() }); }
  return t.length > 12 ? [t[0], { tipo: 'mais', nome: '…' }, ...t.slice(-10)] : t;
}
const MOTIVOS = { semCancelar: 'Esta tarefa é um pedido que já foi enviado para a IA: a resposta de uma API já enviada não tem como ser cancelada.', fim: 'A execução já terminou.' };
function motivoControles(e) {
  if (!ATIVOS.has(e.estado)) return MOTIVOS.fim;
  if (!e.controles.length) return e.dono === 'tela' ? MOTIVOS.semCancelar : 'Este processo não oferece cancelamento ou pausa.';
  return null;
}

/* ---------------- ferramentas ---------------- */
async function central_estado({ periodo = 'hoje', eventos = 60 } = {}) {
  R();
  const ini = inicioPeriodo(periodo);
  const ativas = [...execs.values()].sort((a, b) => a.inicio < b.inicio ? 1 : -1).map(e => pub(e));
  const recentes = H().filter(e => Date.parse(e.inicio) >= ini).slice(-40).reverse().map(e => pub(e));
  const provs = await provedoresEstado();
  const est = estatisticas(periodo);
  const ativo = ativas.filter(e => e.estado === 'executando').length, esperando = ativas.filter(e => e.estado !== 'executando').length;
  const comErro = provs.filter(p => p.estado === 'erro' || p.estado === 'limite');
  return { boot: BOOT, seq, agora: iso(Date.now()), periodo,
    geral: { estado: ativo ? 'operando' : esperando ? 'aguardando' : 'repouso', rotulo: ativo ? (ativo > 1 ? `COORDENANDO ${ativo} TAREFAS` : 'OPERANDO') : esperando ? 'AGUARDANDO' : 'EM REPOUSO', alertas: comErro.map(p => `${nomeDe(p.id)}: ${p.rotulo}`), ativas: ativo, aguardando: esperando },
    provedores: provs, execucoes: { ativas, recentes }, especialistas: await especialistas(), missoes: missoes({ ini }), eventos: R().slice(-Math.max(10, Math.min(200, +eventos || 60))),
    estatisticas: est, apelidos: { ...C().apelidos }, origens: ORIGENS, animacoes: C().animacoes || 'normal' };
}
// atualização incremental (a tela só chama enquanto a Central está aberta)
async function central_eventos({ desde = 0, boot } = {}) {
  R();
  if (boot && boot !== BOOT) return { reiniciou: true, boot: BOOT };
  const novos = ring.filter(e => e.seq > +desde || 0).slice(-150);
  const voadores = {}; for (const [id, m] of Object.entries(inflight)) voadores[id] = [...m.values()].filter(t => !t.leve).map(t => ({ exec: t.exec, modelo: t.modelo, desde: t.t0 }));
  return { boot: BOOT, seq, eventos: novos, ativas: [...execs.values()].map(e => pub(e)), em_voo: voadores, claude: claudeJobs().filter(j => j.status === 'rodando').map(j => ({ id: j.id, projeto: j.projeto, acao: j.ultimaAcao })) };
}
async function central_execucao({ id } = {}) {
  if (String(id || '').startsWith('missao:')) { const m = missoes({ limite: 200 }).find(x => x.id === id); if (!m) throw new Error('Missão não encontrada.'); return { missao: m }; }
  const e = achar(id); if (!e) throw new Error('Execução não encontrada.');
  const x = pub(e, true);
  if (e.ref && e.ref.tipo === 'claude') { try { const j = await require('./claude').TOOLS.claude_status({ id: e.ref.id }); x.claude = { agora: j.agora, passos: j.passos, alteracoes: j.alteracoes, ponto_recuperacao: j.ponto, resumo: limpar(j.resumo || '', 400), erro: j.erro }; } catch (_) {} }
  return { execucao: x };
}
async function central_historico({ periodo = '7d', origem, provedor, estado, texto, limite = 60 } = {}) {
  const ini = inicioPeriodo(periodo), q = N(texto);
  const l = [...execs.values(), ...H()].filter(e => Date.parse(e.inicio) >= ini && (!origem || e.origem === origem) && (!provedor || (e.provedores || []).includes(provedor)) && (!estado || e.estado === estado) && (!q || N(e.titulo + ' ' + (e.projeto || '') + ' ' + (e.resultado || '')).includes(q)));
  return { execucoes: l.sort((a, b) => a.inicio < b.inicio ? 1 : -1).slice(0, Math.max(1, Math.min(200, +limite || 60))).map(e => pub(e)), total: l.length };
}
async function central_inteligencia({ periodo = 'hoje' } = {}) { return inteligencia(periodo); }

// eventos enviados pela tela (conversa, especialista rodando na tela): só registram, nunca executam nada
async function central_evento(a = {}) {
  const tipo = String(a.tipo || '');
  if (!TIPOS_TELA.has(tipo)) throw new Error('Evento não aceito.');
  const id = String(a.id || '');
  if (tipo === 'task_started') {
    if (!/^C[a-z0-9]{6,24}$/.test(id)) throw new Error('Identificação inválida.');
    if (achar(id)) return { ok: true, repetido: true };
    iniciar({ id, titulo: a.titulo, objetivo: a.objetivo, origem: ORIGENS[a.origem] ? a.origem : 'central', projeto: a.projeto, dono: 'tela', pai: a.pai && execs.has(a.pai) ? a.pai : undefined, descricao: a.descricao ? 'NOVA recebeu: ' + limpar(a.descricao, 140) : undefined });
    return { ok: true };
  }
  const ex = execs.get(id);
  if (!ex || ex.dono !== 'tela') return { ok: false, ignorado: true };
  const ferramenta = /^[a-z0-9_]{1,60}$/.test(String(a.ferramenta || '')) ? a.ferramenta : undefined;
  const ms = Math.max(0, Math.min(36e5, +a.ms || 0)) || undefined;
  registrar({ tipo, exec: id, uid: a.uid ? String(a.uid).slice(0, 40) : undefined, ferramenta, etapa: a.etapa, descricao: a.descricao, resultado: a.resultado, erro: a.erro, meta: ms ? { ms, ok: a.ok !== false } : undefined });
  return { ok: true };
}
// ações: conferidas AQUI (não só na tela). Só o que aquela execução realmente suporta.
async function central_acao({ id, acao, arquivo } = {}) {
  const T = m => require(m).TOOLS;
  if (acao === 'pausar_especialista' || acao === 'retomar_especialista') {
    if (!arquivo) throw new Error('Qual especialista?');
    return T('./especialistas').especialista_pausar({ arquivo, pausado: acao === 'pausar_especialista' });
  }
  if (String(id || '').startsWith('missao:')) {
    const m = missoes({ limite: 200 }).find(x => x.id === id); if (!m) throw new Error('Missão não encontrada.');
    if (!m.controles.includes(acao)) throw new Error('Essa missão não aceita essa ação agora' + (['EXECUTING', 'CORRECTING'].includes(m.estado) ? ': o Claude ainda está trabalhando (cancele a execução dele primeiro).' : '.'));
    if (acao === 'cancelar_missao') { const r = await T('./trabalho-fluxo').tarefa_cancelar({ id: m.ref, motivo: 'cancelada pela Central de Controle' }); registrar({ tipo: 'task_cancelled', origem: 'trabalho', projeto: m.projeto, descricao: `Missão cancelada: ${m.titulo}` }); return { cancelada: r.titulo }; }
    if (acao === 'abrir_projeto') return tools().TOOLS.mostrar_no_explorador({ caminho: m.pasta });
  }
  const e = achar(id); if (!e) throw new Error('Execução não encontrada.');
  if (acao === 'arquivos') return { arquivos: e.arquivos };
  if (acao === 'abrir_projeto') { if (!e.pasta || !e.controles.includes('abrir_projeto')) throw new Error('Essa execução não tem pasta de projeto.'); return tools().TOOLS.mostrar_no_explorador({ caminho: e.pasta }); }
  if (!ATIVOS.has(e.estado)) throw new Error(MOTIVOS.fim);
  if (!e.controles.includes(acao)) throw new Error(motivoControles(e) || 'Essa execução não oferece essa ação.');
  const tipo = e.ref && e.ref.tipo;
  if (acao === 'cancelar' && tipo === 'claude') { const r = await T('./claude').claude_cancelar({ id: e.ref.id }); return { cancelado: r.cancelado }; }
  if (tipo === 'autonomia') {
    const A = T('./autonomia');
    if (acao === 'cancelar') return A.tarefa_cancelar();
    if (acao === 'pausar') return A.tarefa_pausar();
    if (acao === 'retomar') { if (e.estado !== 'pausada') throw new Error('A tarefa não está pausada.'); return A.tarefa_continuar({}); }
  }
  throw new Error('Essa execução não oferece essa ação.');
}
const APELIDO_OK = /^[\p{L}\p{N} ._'-]{1,24}$/u;
async function central_apelido({ agente, apelido: novo = '' } = {}) {
  const c = C(), n = N(agente);
  if (!n) throw new Error('De qual agente?');
  let id = null, real = null;
  const ALIAS = { codex: 'codex', 'codex cli': 'codex', groq: 'groq', gemini: 'gemini', google: 'gemini', openrouter: 'openrouter', 'open router': 'openrouter', claude: 'claude', 'claude code': 'claude', chatgpt: 'chatgpt', 'chat gpt': 'chatgpt', gpt: 'chatgpt' };
  if (ALIAS[n]) id = ALIAS[n];
  if (!id) { const k = Object.keys(c.apelidos).find(k => N(c.apelidos[k]) === n); if (k) id = k; }
  if (!id) { try { const l = (await require('./especialistas').TOOLS.especialistas_listar()).especialistas; const e = l.find(x => N(x.nome) === n || x.arquivo === agente) || l.find(x => N(x.nome).includes(n)); if (e) id = 'esp:' + e.arquivo; } catch (_) {} }
  if (!id) throw new Error(`Não achei o agente "${agente}". Dá para dar apelido ao Groq, Gemini, OpenRouter, Claude Code, ChatGPT e aos seus especialistas.`);
  real = PROV[id] ? PROV[id].nome : id.slice(4);
  const s = String(novo || '').replace(/\s+/g, ' ').trim();
  if (s && !APELIDO_OK.test(s)) throw new Error('Use até 24 letras, números ou espaços.');
  if (s && Object.entries(c.apelidos).some(([k, v]) => k !== id && N(v) === N(s))) throw new Error(`"${s}" já é o apelido de outro agente.`);
  if (s) c.apelidos[id] = s; else delete c.apelidos[id];
  try { tools().saveConfig(); } catch (_) {}
  return { agente: id, nome_real: real, apelido: s || null };
}
async function central_config({ animacoes } = {}) {
  if (animacoes != null) { if (!['normal', 'reduzidas', 'desligadas'].includes(animacoes)) throw new Error('Use normal, reduzidas ou desligadas.'); C().animacoes = animacoes; try { tools().saveConfig(); } catch (_) {} }
  return { animacoes: C().animacoes || 'normal', apelidos: { ...C().apelidos } };
}

module.exports = {
  TOOLS: { central_estado, central_eventos, central_execucao, central_historico, central_inteligencia, central_evento, central_acao, central_apelido, central_config },
  iniciar, evento, concluir, registrar, contexto, ctx, ativa, ouvir, provedorInicio, provedorFim, limpar, apelido, nomeDe, PROVEDORES, TIPOS, ORIGENS,
  execValida: id => { const e = id ? execs.get(String(id)) : null; return e && e.dono === 'tela' ? e.id : undefined; },
  _t: { setDir: d => { DIR = d; ring = null; hist = null; prov = null; limpo = false; execs.clear(); for (const m of Object.values(inflight)) m.clear(); seq = 0; uids.clear(); uidsFila.length = 0; }, setFluxo: f => { fluxoArq = f; }, setClaude: exe => { claudeCache = { t: Date.now(), exe }; }, etapasMissao, inicioPeriodo, trilha, execs, flush: () => { clearTimeout(salvarT); clearTimeout(salvarPT); if (hist) gravarJSON('execucoes.json', { lista: hist }); if (prov) gravarJSON('provedores.json', prov); } },
};
