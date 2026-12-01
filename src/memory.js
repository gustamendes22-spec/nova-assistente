// Memória de longo prazo da NOVA: decisões técnicas, problemas resolvidos, tecnologias, preferências, projetos.
// Fica em userData/memoria.json, só no computador do usuário.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const app = electron && electron.app;

const CATS = ['decisao_tecnica', 'problema_resolvido', 'tecnologia', 'preferencia', 'projeto', 'pessoal', 'diario', 'outro'];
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

const STATUS = ['confirmado', 'hipotese', 'desatualizado'];
function view(m) { return { id: m.id, texto: m.texto, categoria: m.categoria, projeto: m.projeto || undefined, data: m.criado.slice(0, 10), status: m.status && m.status !== 'confirmado' ? m.status : undefined }; }

async function memoria_salvar({ texto, categoria = 'outro', projeto = '', status = 'confirmado' }) {
  texto = String(texto || '').trim().slice(0, 1200);
  if (!texto) throw new Error('Nada para lembrar.');
  load();
  if (!CATS.includes(categoria)) categoria = 'outro';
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
  const m = { id: crypto.randomBytes(4).toString('hex'), texto, categoria, projeto: pj, status: STATUS.includes(status) ? status : 'confirmado', criado: new Date().toISOString(), usos: 0 };
  mem.push(m); persist(); atividade('nova', [m.id]);
  return { salvo: true, id: m.id, total: mem.length };
}

// vetores de significado (calculados no app pela IA e guardados aqui): permitem achar memórias sem palavras em comum
const validVec = v => Array.isArray(v) && v.length >= 64 && v.length <= 3072 && v.every(x => typeof x === 'number' && isFinite(x));
function unit(v) { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map(x => +(x / n).toFixed(5)); }
function cos(a, b) { if (!a || !b || a.length !== b.length) return null; let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

function search(termo, projeto, max = 12, vetor = null, opts = {}) {
  load();
  const q = tokens(termo), np = norm(projeto);
  const pool = mem.filter(m => (opts.desatualizadas || m.status !== 'desatualizado') && (!opts.somenteProjeto || !np || !m.projeto || norm(m.projeto) === np));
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

async function memoria_buscar({ termo = '', projeto = '', max = 12, vetor = null, somente_projeto = false, incluir_desatualizadas = false }) {
  const r = search(termo, projeto, Math.max(1, Math.min(30, +max || 12)), vetor, { somenteProjeto: !!somente_projeto, desatualizadas: !!incluir_desatualizadas });
  r.forEach(m => m.usos = (m.usos || 0) + 1); if (r.length) { persist(); atividade('lembrou', r.map(m => m.id)); }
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
  const [m] = mem.splice(i, 1); persist();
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

async function memoria_editar({ id, texto, categoria, projeto, status }) {
  load();
  const m = mem.find(x => x.id === id);
  if (!m) throw new Error('Memória não encontrada.');
  if (texto != null && String(texto).trim()) { m.texto = String(texto).trim().slice(0, 1200); delete m.vec; }
  if (categoria && CATS.includes(categoria)) m.categoria = categoria;
  if (projeto != null) m.projeto = String(projeto).trim().slice(0, 80);
  if (status && STATUS.includes(status)) m.status = status;
  m.atualizado = new Date().toISOString(); persist();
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
  const p = mem.filter(m => !validVec(m.vec)).slice(0, Math.max(1, Math.min(100, +max || 40)));
  return { pendentes: p.map(m => ({ id: m.id, texto: m.texto + (m.projeto ? ' (projeto ' + m.projeto + ')' : '') })), total_sem_vetor: mem.filter(m => !validVec(m.vec)).length };
}
async function memoria_definir_vetores({ itens }) {
  load();
  let n = 0;
  for (const it of Array.isArray(itens) ? itens.slice(0, 100) : []) {
    const m = mem.find(x => x.id === it.id);
    if (m && validVec(it.vec)) { m.vec = unit(it.vec); n++; }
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
  const m = { id: crypto.randomBytes(4).toString('hex'), texto: t, categoria: 'diario', projeto: '', dia: k, criado: new Date().toISOString(), usos: 0 };
  mem.push(m); persist();
  return { salvo: true, id: m.id };
}

const TOOLS = { memoria_editar, memoria_projetos, memoria_exportar, memoria_salvar, memoria_buscar, memoria_listar, memoria_apagar, memoria_vetores_pendentes, memoria_definir_vetores, memoria_do_dia, memoria_salvar_diario };
function setFile(f) { FILE = f; mem = null; }
// o que a memória fez agora há pouco (o cérebro da tela mostra como pulsos): lembrou / nova
const feitos = []; let seqAt = 0;
function atividade(tipo, ids) { feitos.push({ n: ++seqAt, tipo, ids: ids.slice(0, 12), t: Date.now() }); if (feitos.length > 40) feitos.shift(); }
function atividadeDesde(n = 0) { return { ultimo: seqAt, versao, itens: feitos.filter(x => x.n > n) }; }
// para o cérebro e o organizador (e para o desfazer repor exatamente como estava)
const todas = () => load();
const copiaDe = ids => { load(); return mem.filter(m => ids.includes(m.id)).map(m => JSON.parse(JSON.stringify(m))); };
function repor(objs) { load(); for (const o of objs || []) { const i = mem.findIndex(m => m.id === o.id); if (i >= 0) mem[i] = o; else mem.push(o); } persist(); return { repostas: (objs || []).length }; }
function remover(ids) { load(); const antes = mem.length; for (let i = mem.length - 1; i >= 0; i--) if (ids.includes(mem[i].id)) mem.splice(i, 1); persist(); return antes - mem.length; }
module.exports = { TOOLS, contextFor, setFile, save: memoria_salvar, todas, copiaDe, repor, remover, atividadeDesde, CATS, norm, tokens, validVec, cos };
