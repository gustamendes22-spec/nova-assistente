// Memória de longo prazo da NOVA: decisões técnicas, problemas resolvidos, tecnologias, preferências, projetos.
// Fica em userData/memoria.json, só no computador do usuário.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const app = electron && electron.app;

const CATS = ['decisao_tecnica', 'problema_resolvido', 'tecnologia', 'preferencia', 'projeto', 'pessoal', 'outro'];
let FILE = null, mem = null;
function file() { return FILE ||= path.join(app ? app.getPath('userData') : os.tmpdir(), 'memoria.json'); }
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(file(), 'utf8')); if (!Array.isArray(mem)) mem = []; } catch (_) { mem = []; }
  return mem;
}
function persist() { try { fs.writeFileSync(file(), JSON.stringify(mem, null, 1)); } catch (_) {} }
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s.#+-]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set('a o e de da do das dos em no na nos nas um uma para pra com que se por os as ao eu meu minha voce isso esse essa como mais'.split(' '));
const tokens = s => norm(s).split(' ').filter(w => w.length > 1 && !STOP.has(w));

function view(m) { return { id: m.id, texto: m.texto, categoria: m.categoria, projeto: m.projeto || undefined, data: m.criado.slice(0, 10) }; }

async function memoria_salvar({ texto, categoria = 'outro', projeto = '' }) {
  texto = String(texto || '').trim().slice(0, 1200);
  if (!texto) throw new Error('Nada para lembrar.');
  load();
  if (!CATS.includes(categoria)) categoria = 'outro';
  // evita duplicata quase igual
  const nt = norm(texto);
  const dup = mem.find(m => norm(m.texto) === nt);
  if (dup) { dup.atualizado = new Date().toISOString(); persist(); return { ja_existia: true, id: dup.id }; }
  const m = { id: crypto.randomBytes(4).toString('hex'), texto, categoria, projeto: String(projeto || '').trim().slice(0, 80), criado: new Date().toISOString(), usos: 0 };
  mem.push(m); persist();
  return { salvo: true, id: m.id, total: mem.length };
}

function search(termo, projeto, max = 12) {
  load();
  const q = tokens(termo), np = norm(projeto);
  const scored = mem.map(m => {
    const t = tokens(m.texto + ' ' + (m.projeto || '') + ' ' + m.categoria);
    let s = 0; for (const w of q) if (t.some(x => x === w || (w.length > 3 && x.startsWith(w)))) s += 1;
    if (np && norm(m.projeto) === np) s += 2;
    return { m, s };
  }).filter(x => x.s > 0 || (!q.length && np && norm(x.m.projeto) === np));
  scored.sort((a, b) => b.s - a.s || b.m.criado.localeCompare(a.m.criado));
  return scored.slice(0, max).map(x => x.m);
}

async function memoria_buscar({ termo = '', projeto = '', max = 12 }) {
  const r = search(termo, projeto, max);
  r.forEach(m => m.usos = (m.usos || 0) + 1); if (r.length) persist();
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

const TOOLS = { memoria_salvar, memoria_buscar, memoria_listar, memoria_apagar };
module.exports = { TOOLS, contextFor, save: memoria_salvar };
