// Memória de longo prazo da NOVA: decisões técnicas, problemas resolvidos, tecnologias, preferências, projetos.
// Fica em userData/memoria.json, só no computador do usuário.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const app = electron && electron.app;

// os 8 tipos de sempre + os do cérebro neural (v2.46). Os nomes antigos continuam valendo: decisão técnica = "Decisões",
// problema resolvido = "Experiências".
const CATS = ['decisao_tecnica', 'problema_resolvido', 'tecnologia', 'preferencia', 'projeto', 'pessoal', 'diario', 'outro',
  'conhecimento', 'rotina', 'relacionamento', 'ideia', 'objetivo', 'aprendizado'];
// eventos para o cérebro (histórico de evolução, saúde): quem quiser ouvir se inscreve
const ouvintes = [];
const evento = (tipo, m, extra) => { for (const f of ouvintes) { try { f(tipo, m, extra); } catch (_) {} } };
// credenciais NUNCA entram na memória (dado pessoal comum entra como "privada"; segredo de acesso, não)
const SEGREDO = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-][0-9A-Za-z_.-]{19,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|sk-or-(?:v1-)?[A-Za-z0-9]{20,})\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|\b(senha|password|passwd|api[_-]?key|token|secret|segredo)(\s+[^\s:=]+){0,4}?\s*(é|eh|:|=)\s*["']?(?=[^\s"']*[\d!@#$%&*_])[^\s"']{6,}/i;
const temSegredo = t => SEGREDO.test(String(t || ''));
const ORIGENS = ['conversa', 'manual', 'trabalho', 'claude_code', 'estudo', 'analise_projeto', 'consolidacao', 'sonho', 'diario', 'importado', 'antiga', 'pesquisa'];
function origemDe(o) {
  if (!o) return { tipo: 'conversa' };
  if (typeof o === 'string') return { tipo: ORIGENS.includes(o) ? o : 'conversa' };
  return { tipo: ORIGENS.includes(o.tipo) ? o.tipo : 'conversa', ...(o.ref ? { ref: String(o.ref).slice(0, 80) } : {}), ...(o.nota ? { nota: String(o.nota).slice(0, 200) } : {}) };
}
const hist = (m, acao, extra) => { (m.historico ||= []).push({ quando: new Date().toISOString(), acao, ...(extra || {}) }); if (m.historico.length > 30) m.historico.splice(0, m.historico.length - 30); };
let FILE = null, mem = null;
function file() { return FILE ||= path.join(app ? app.getPath('userData') : os.tmpdir(), 'memoria.json'); }
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(file(), 'utf8')); if (!Array.isArray(mem)) mem = []; } catch (_) { mem = []; }
  return mem;
}
let versao = 0;
function persist() { versao++; try { fs.writeFileSync(file(), JSON.stringify(mem, null, 1)); } catch (_) {} }
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s.#+-]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('a o e de da do das dos em no na nos nas um uma para pra com que se por os as ao eu meu minha voce isso esse essa como mais'.split(' '));
const tokens = s => norm(s).split(' ').filter(w => w.length > 1 && !STOP.has(w));

const STATUS = ['confirmado', 'hipotese', 'desatualizado', 'arquivado'];
const fora = m => m.status === 'desatualizado' || m.status === 'arquivado';   // guardadas, mas a NOVA não usa
// PRIVACIDADE: memória pessoal ou com dado sensível não ganha vetor (o vetor é calculado fora, pelo Gemini); a busca
// dessas é só por palavra, aqui no PC. Mesmo critério do planejador (src/planejador.js).
const SENSIVEL = /\b(senhas?|password|pin|token|chave (de api|pix)|cart[aã]o|cvv|banco(?! de dados)|bancari\w*|extrato|saldo|pix|cpf|cnpj|rg\b|sa[uú]de|m[eé]dic\w*|exame|doen[cç]a|rem[eé]dio|diagn[oó]stic\w*|sal[aá]rio|d[ií]vida|endere[cç]o|telefone|celular)\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b(?:\d[ -]?){13,19}\b|@\w+\.\w+/i;
const sensivel = t => SENSIVEL.test(String(t || ''));
const privada = m => !!m && (m.categoria === 'pessoal' || sensivel(m.texto));
// VALIDADE: o que é temporário ("por enquanto", "este mês", "estou usando a versão…") ganha data para a NOVA perguntar se ainda vale
function diasDeValidade(t) {
  const n = norm(t);
  if (/\b(esta|essa) semana|\bhoje\b|\bamanha\b/.test(n)) return 10;
  if (/\b(este|esse) mes|\bpor enquanto|\bno momento|\btemporari|\bultimamente|\bate (o fim|o final)/.test(n)) return 35;
  if (/\batualmente|\bagora (eu )?(estou|uso|trabalho|faco)|\bestou (usando|testando|fazendo|estudando|trabalhando|aprendendo)|\bversao \d|\bv\d+\.\d+/.test(n)) return 60;
  if (/\b(este|esse) ano\b/.test(n)) return 180;
  return 0;
}
const maisDias = d => new Date(Date.now() + d * 864e5).toISOString();
function view(m) { return { id: m.id, texto: m.texto, categoria: m.categoria, projeto: m.projeto || undefined, data: m.criado.slice(0, 10), status: m.status && m.status !== 'confirmado' ? m.status : undefined, privada: privada(m) || undefined, revisar_em: m.revisar_em ? m.revisar_em.slice(0, 10) : undefined, fixada: m.fixada || undefined, derivada: m.derivada || undefined, origem: m.origem ? m.origem.tipo : undefined }; }

async function memoria_salvar({ texto, categoria = 'outro', projeto = '', status = 'confirmado', revisar_em_dias, origem, derivada, regiao }) {
  texto = String(texto || '').trim().slice(0, 1200);
  if (!texto) throw new Error('Nada para lembrar.');
  if (temSegredo(texto)) throw new Error('Isso parece uma senha, chave ou token: credenciais não entram na memória. Guarde no cofre da NOVA.');
  load();
  if (!CATS.includes(categoria)) categoria = 'outro';
  const org = origemDe(origem);
  // o usuário escolhe que tipos a NOVA pode guardar sozinha (o que ele mesmo cadastra sempre entra)
  if (org.tipo !== 'manual') { const bloq = autoBloqueadas(); if (bloq.includes(categoria)) return { salvo: false, bloqueada: true, aviso: `Você desligou o salvamento automático de "${categoria}". Não guardei.` }; }
  // evita duplicata quase igual
  const nt = norm(texto);
  const dup = mem.find(m => norm(m.texto) === nt);
  if (dup) { dup.atualizado = new Date().toISOString(); persist(); return { ja_existia: true, id: dup.id }; }
  // mesmo projeto e mesmo assunto de uma memória "Projeto X (pasta …)": atualiza em vez de duplicar
  const pj = String(projeto || '').trim().slice(0, 80);
  if (categoria === 'projeto' && pj && /^Projeto .+\(pasta /.test(texto)) {
    const old = mem.find(m => m.categoria === 'projeto' && norm(m.projeto) === norm(pj) && /^Projeto .+\(pasta /.test(m.texto));
    if (old) { old.texto = texto; old.atualizado = new Date().toISOString(); delete old.vec; persist(); return { salvo: true, atualizado: true, id: old.id, total: mem.length }; }
  }
  const m = { id: crypto.randomBytes(4).toString('hex'), texto, categoria, projeto: pj, status: STATUS.includes(status) ? status : 'confirmado', criado: new Date().toISOString(), usos: 0, origem: org };
  if (derivada) { m.derivada = true; if (m.status === 'confirmado') m.status = 'hipotese'; }   // o que a NOVA deduziu não vira fato
  if (regiao) m.regiao = String(regiao).trim().slice(0, 60);
  hist(m, 'criada', { origem: org.tipo });
  const dias = +revisar_em_dias > 0 ? Math.min(3650, +revisar_em_dias) : diasDeValidade(texto);
  if (dias && categoria !== 'diario') m.revisar_em = maisDias(dias);
  m.validade_vista = true;
  mem.push(m); persist(); atividade('nova', [m.id]); evento('nova', m);
  return { salvo: true, id: m.id, total: mem.length, privada: privada(m) || undefined, revisar_em: m.revisar_em ? m.revisar_em.slice(0, 10) : undefined };
}

// vetores de significado (calculados no app pela IA e guardados aqui): permitem achar memórias sem palavras em comum
const validVec = v => Array.isArray(v) && v.length >= 64 && v.length <= 3072 && v.every(x => typeof x === 'number' && isFinite(x));
function unit(v) { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map(x => +(x / n).toFixed(5)); }
function cos(a, b) { if (!a || !b || a.length !== b.length) return null; let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

function search(termo, projeto, max = 12, vetor = null, opts = {}) {
  load();
  const q = tokens(termo), np = norm(projeto);
  const pool = mem.filter(m => (opts.desatualizadas || !fora(m)) && (!opts.somenteProjeto || !np || !m.projeto || norm(m.projeto) === np));
  const qv = validVec(vetor) ? unit(vetor) : null;
  const scored = pool.map(m => {
    const t = tokens(m.texto + ' ' + (m.projeto || '') + ' ' + m.categoria);
    let kw = 0; for (const w of q) if (t.some(x => x === w || (w.length > 3 && x.startsWith(w)))) kw += 1;
    let s = q.length ? kw / q.length : 0;                       // 0..1 pelas palavras
    const c = qv ? cos(qv, m.vec) : null;
    if (c != null) s = Math.max(s * 0.6, 0) + Math.max(0, (c - 0.45) / 0.4);   // significado pesa mais que palavra
    if (np && norm(m.projeto) === np) s += 1;
    return { m, s, c, kw };
  }).filter(x => (x.c != null ? (x.c >= 0.55 || x.kw > 0) : x.kw > 0) || (np && norm(x.m.projeto) === np));
  scored.sort((a, b) => b.s - a.s || b.m.criado.localeCompare(a.m.criado));
  return scored.slice(0, max).map(x => x.m);
}

async function memoria_buscar({ termo = '', projeto = '', max = 12, vetor = null, somente_projeto = false, incluir_desatualizadas = false, sem_registro = false }) {
  const r = search(termo, projeto, Math.max(1, Math.min(30, +max || 12)), vetor, { somenteProjeto: !!somente_projeto, desatualizadas: !!incluir_desatualizadas });
  const agora = new Date().toISOString();
  r.forEach(m => { m.usos = (m.usos || 0) + 1; m.ultimo_uso = agora; }); if (r.length) { persist(); atividade('lembrou', r.map(m => m.id)); evento('usadas', null, { ids: r.map(m => m.id) }); }
  else if (!sem_registro) evento('falha_busca', null, { termo: String(termo || '').slice(0, 120), projeto });
  return { encontradas: r.length, memorias: r.map(view) };
}
async function memoria_listar({ categoria, projeto, limite = 60 } = {}) {
  load();
  let r = mem.slice();
  if (categoria) r = r.filter(m => m.categoria === categoria);
  if (projeto) r = r.filter(m => norm(m.projeto) === norm(projeto));
  r.sort((a, b) => (b.atualizado || b.criado).localeCompare(a.atualizado || a.criado));
  return { total: mem.length, memorias: r.slice(0, limite).map(view) };
}
async function memoria_apagar({ id }) {
  load();
  const i = mem.findIndex(m => m.id === id);
  if (i < 0) throw new Error('Memória não encontrada.');
  const [m] = mem.splice(i, 1); persist(); evento('apagada', m);
  return { apagada: m.texto };
}
// texto compacto para colocar no prompt do Claude Code
function contextFor(projeto, tarefa) {
  const byProj = projeto ? search('', projeto, 30) : [];
  const byTask = search(tarefa || '', '', 10);
  const seen = new Set(), out = [];
  for (const m of [...byProj, ...byTask]) { if (seen.has(m.id)) continue; seen.add(m.id); out.push(`- [${m.categoria}${m.projeto ? ' · ' + m.projeto : ''}] ${m.texto}`); }
  return out.slice(0, 30).join('\n');
}

async function memoria_editar({ id, texto, categoria, projeto, status, fixada, regiao }) {
  load();
  const m = mem.find(x => x.id === id);
  if (!m) throw new Error('Memória não encontrada.');
  const mud = {}, muda = (k, v) => { if (v !== undefined && v !== m[k]) { mud[k] = [m[k] === undefined ? null : m[k], v]; m[k] = v; } };
  if (texto != null && String(texto).trim()) { const t = String(texto).trim().slice(0, 1200); if (temSegredo(t)) throw new Error('Isso parece uma senha, chave ou token: credenciais não entram na memória.'); if (t !== m.texto) { mud.texto = [m.texto.slice(0, 300), t.slice(0, 300)]; m.texto = t; delete m.vec; } }
  if (categoria && CATS.includes(categoria)) muda('categoria', categoria);
  if (privada(m)) delete m.vec;
  if (projeto != null) muda('projeto', String(projeto).trim().slice(0, 80));
  if (status && STATUS.includes(status)) muda('status', status);
  if (fixada != null) muda('fixada', !!fixada || undefined);
  if (regiao != null) muda('regiao', String(regiao).trim().slice(0, 60) || undefined);
  if (Object.keys(mud).length) hist(m, 'editada', { campos: mud });
  m.atualizado = new Date().toISOString(); persist(); evento('editada', m, { campos: Object.keys(mud) });
  return { editada: view(m) };
}
// nomes de projetos conhecidos (para a NOVA saber de qual projeto o usuário está falando)
async function memoria_projetos() {
  load(); const c = {};
  for (const m of mem) if (m.projeto) c[m.projeto] = (c[m.projeto] || 0) + 1;
  return { projetos: Object.entries(c).sort((a, b) => b[1] - a[1]).map(([nome, memorias]) => ({ nome, memorias })) };
}
async function memoria_exportar({ pasta } = {}) {
  load();
  const tools = require('./tools');
  const dir = tools.checkAllowed(tools.resolvePath(pasta || 'documentos'));
  fs.mkdirSync(dir, { recursive: true });
  const d = new Date().toISOString().slice(0, 10);
  let f = path.join(dir, `NOVA - memorias ${d}.md`);
  for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `NOVA - memorias ${d} (${i}).md`);
  const by = {};
  for (const m of mem) (by[m.projeto || '(geral)'] ||= []).push(m);
  const md = `# Memórias da NOVA — ${d}\n\n` + Object.entries(by).map(([p, l]) => `## ${p}\n\n` + l.map(m => `- [${m.categoria}${m.status && m.status !== 'confirmado' ? ' · ' + m.status : ''}] ${m.texto} _(${m.criado.slice(0, 10)})_`).join('\n')).join('\n\n') + '\n';
  fs.writeFileSync(f, md, 'utf8');
  return { salvo: f, total: mem.length };
}
async function memoria_vetores_pendentes({ max = 40 } = {}) {
  load();
  // as privadas nunca saem para virar vetor; e as que já tinham vetor de antes perdem (a busca delas fica só por palavra)
  let limpou = 0; for (const m of mem) if (privada(m) && m.vec) { delete m.vec; limpou++; }
  if (limpou) persist();
  const sem = mem.filter(m => !validVec(m.vec) && !privada(m));
  const p = sem.slice(0, Math.max(1, Math.min(100, +max || 40)));
  return { pendentes: p.map(m => ({ id: m.id, texto: m.texto + (m.projeto ? ' (projeto ' + m.projeto + ')' : '') })), total_sem_vetor: sem.length, privadas: mem.filter(privada).length };
}
async function memoria_definir_vetores({ itens }) {
  load();
  let n = 0;
  for (const it of Array.isArray(itens) ? itens.slice(0, 100) : []) {
    const m = mem.find(x => x.id === it.id);
    if (m && validVec(it.vec) && !privada(m)) { m.vec = unit(it.vec); n++; }
  }
  if (n) persist();
  return { atualizadas: n };
}
// memórias de um dia (para o resumo diário)
async function memoria_do_dia({ dia }) {
  load();
  const k = String(dia || '').slice(0, 10);
  const local = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  return { memorias: mem.filter(m => local(m.criado) === k && m.categoria !== 'diario').map(view), ja_resumido: mem.some(m => m.categoria === 'diario' && m.dia === k) };
}
async function memoria_salvar_diario({ dia, texto }) {
  load();
  const k = String(dia || '').slice(0, 10), t = String(texto || '').trim().slice(0, 1200);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !t) throw new Error('Dia ou texto inválido.');
  if (mem.some(m => m.categoria === 'diario' && m.dia === k)) return { ja_existia: true };
  const m = { id: crypto.randomBytes(4).toString('hex'), texto: t, categoria: 'diario', projeto: '', dia: k, criado: new Date().toISOString(), usos: 0, origem: { tipo: 'diario' }, derivada: true };
  mem.push(m); persist(); evento('nova', m);
  return { salvo: true, id: m.id };
}

// validade: o que está vencido para perguntar "isso ainda vale?" (as antigas ganham data na primeira vez)
async function memoria_para_revisar({ max = 3 } = {}) {
  load(); let mudou = false;
  for (const m of mem) if (!m.validade_vista) { m.validade_vista = true; mudou = true; const d = diasDeValidade(m.texto); if (d && m.categoria !== 'diario') { const base = Date.parse(m.atualizado || m.criado) || Date.now(); m.revisar_em = new Date(base + d * 864e5).toISOString(); } }
  if (mudou) persist();
  const agora = new Date().toISOString();
  const r = mem.filter(m => m.revisar_em && m.revisar_em <= agora && !fora(m)).sort((a, b) => a.revisar_em.localeCompare(b.revisar_em));
  return { vencidas: r.length, memorias: r.slice(0, Math.max(1, Math.min(10, +max || 3))).map(view) };
}
// "ainda vale" → pergunta de novo daqui a 90 dias (ou o que ele disser); "sem prazo" → não pergunta mais
async function memoria_confirmar_validade({ id, dias = 90, sem_prazo = false } = {}) {
  load(); const m = mem.find(x => x.id === id); if (!m) throw new Error('Memória não encontrada.');
  if (sem_prazo) delete m.revisar_em; else m.revisar_em = maisDias(Math.max(7, Math.min(3650, +dias || 90)));
  m.atualizado = new Date().toISOString(); m.status = 'confirmado'; persist();
  return { ok: true, revisar_em: m.revisar_em ? m.revisar_em.slice(0, 10) : null };
}

const TOOLS = { memoria_para_revisar, memoria_confirmar_validade, memoria_editar, memoria_projetos, memoria_exportar, memoria_salvar, memoria_buscar, memoria_listar, memoria_apagar, memoria_vetores_pendentes, memoria_definir_vetores, memoria_do_dia, memoria_salvar_diario };
function setFile(f) { FILE = f; mem = null; }
// para a memória associativa (src/cerebro.js): busca sem efeito colateral + marcar o que foi usado de verdade
const buscar = (termo, projeto, max, vetor, opts) => search(termo, projeto, max, vetor, opts || {});
function marcarUso(ids) { load(); const a = new Date().toISOString(), l = mem.filter(m => ids.includes(m.id)); for (const m of l) { m.usos = (m.usos || 0) + 1; m.ultimo_uso = a; } if (l.length) { persist(); atividade('lembrou', l.map(m => m.id)); evento('usadas', null, { ids: l.map(m => m.id) }); } }
function autoBloqueadas() { try { const c = require('./tools').getConfig().memoriaAutoBloqueadas; return Array.isArray(c) ? c : []; } catch (_) { return []; } }
const arquivo = () => file();
// o que a memória fez agora há pouco (o cérebro da tela mostra como pulsos): lembrou / nova
const feitos = []; let seqAt = 0;
function atividade(tipo, ids) { feitos.push({ n: ++seqAt, tipo, ids: ids.slice(0, 12), t: Date.now() }); if (feitos.length > 40) feitos.shift(); }
function atividadeDesde(n = 0) { return { ultimo: seqAt, versao, itens: feitos.filter(x => x.n > n) }; }
// para o cérebro e o organizador (e para o desfazer repor exatamente como estava)
const todas = () => load();
const copiaDe = ids => { load(); return mem.filter(m => ids.includes(m.id)).map(m => JSON.parse(JSON.stringify(m))); };
function repor(objs) { load(); for (const o of objs || []) { const i = mem.findIndex(m => m.id === o.id); if (i >= 0) mem[i] = o; else mem.push(o); } persist(); evento('reposta', null, { ids: (objs || []).map(o => o.id) }); return { repostas: (objs || []).length }; }
function remover(ids) { load(); const antes = mem.length; for (let i = mem.length - 1; i >= 0; i--) if (ids.includes(mem[i].id)) mem.splice(i, 1); persist(); return antes - mem.length; }
module.exports = { TOOLS, buscar, marcarUso, ouvir: f => ouvintes.push(f), temSegredo, arquivo, fora, hist, STATUS, origemDe, privada, sensivel, diasDeValidade, contextFor, setFile, save: memoria_salvar, todas, copiaDe, repor, remover, atividadeDesde, CATS, norm, tokens, validVec, cos };
