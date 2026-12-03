// NOVA — INVESTIGAÇÕES (pesquisa profunda/exaustiva dos especialistas). Lado do servidor: guarda o estado de cada
// investigação (para retomar quando a cota das IAs grátis acabar no meio), salva o relatório COMPLETO em
// Documentos\NOVA Relatórios\<especialista>\ (.md, sem cortar), exporta PDF e guarda comparações entre pesquisas.
// Quem pesquisa e escreve é o motor da tela (public/nova-investigacao.js), com o Groq/Gemini grátis.
// Nunca sobrescreve um relatório: cada execução gera um arquivo novo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const tools = require('./tools');
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}

let DIR = null, RAIZ = null;
const dirEstado = () => { DIR ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'investigacoes'); fs.mkdirSync(DIR, { recursive: true }); return DIR; };
const raiz = () => RAIZ || path.join(tools.knownFolders().documentos, 'NOVA Relatórios');
const NIVEIS = ['rapida', 'profunda', 'exaustiva'];
const nivelOk = n => { const x = String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); return NIVEIS.includes(x) ? x : 'profunda'; };
const idOk = id => { if (!/^I[a-z0-9]{8,24}$/.test(String(id || ''))) throw new Error('Investigação inválida.'); return id; };
const nomeArq = s => String(s || '').normalize('NFC').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Investigação';
const f = id => path.join(dirEstado(), idOk(id) + '.json');
function ler(id) { try { return JSON.parse(fs.readFileSync(f(id), 'utf8')); } catch (_) { throw new Error('Investigação não encontrada.'); } }
function gravar(e) { e.atualizado = new Date().toISOString(); const t = f(e.id) + '.tmp'; fs.writeFileSync(t, JSON.stringify(e)); fs.renameSync(t, f(e.id)); return e; }
const meta = e => ({ id: e.id, titulo: e.titulo, objetivo: e.objetivo, nivel: e.nivel, status: e.status, fase: e.fase, criado: e.criado, atualizado: e.atualizado,
  especialista: e.especialista || null, arquivo: e.arquivo || null, pdf: e.pdf || null, resumo: e.resumo || '', motivo: e.motivo || '', progresso: e.status === 'em_andamento' ? e.progresso || null : null,
  buscas: (e.achados || []).length, buscas_ok: (e.achados || []).filter(a => a.ok).length, fontes: contaFontes(e), faltou: e.faltou || [], comparacao: e.comparacao || null, tipo: e.tipo || 'investigacao' });

const contaFontes = e => { const k = new Set(), tit = new Set(); for (const a of e.achados || []) for (const l of a.links || []) { k.add(l.url || l.titulo); tit.add(String(l.titulo || '').toLowerCase()); }
  for (const a of e.achados || []) for (const t of a.fontes || []) if (!tit.has(String(t).toLowerCase())) k.add('t:' + String(t).toLowerCase()); return k.size; };
// campos que a tela pode gravar (o motor salva o estado depois de cada passo para dar para retomar)
const CAMPOS = ['titulo', 'escopo', 'plano', 'fila', 'achados', 'fase', 'lacunas', 'contradicoes', 'analise', 'secoes', 'status', 'motivo', 'faltou', 'fontes', 'provedores', 'progresso', 'resumo', 'tipo_assunto', 'comparacao_anterior', 'erros'];

async function investigacao_criar({ objetivo, nivel, titulo, especialista, limite_buscas, fontes_prioritarias, tipo } = {}) {
  objetivo = String(objetivo || '').trim().slice(0, 4000);
  if (objetivo.length < 8) throw new Error('Diga o que investigar.');
  const e = { id: 'I' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'), objetivo, nivel: nivelOk(nivel), titulo: String(titulo || objetivo).replace(/\s+/g, ' ').slice(0, 120),
    especialista: especialista && especialista.arquivo ? { arquivo: String(especialista.arquivo), nome: String(especialista.nome || '').slice(0, 80) } : null,
    limite_buscas: +limite_buscas ? Math.max(3, Math.min(40, +limite_buscas)) : null, fontes_prioritarias: String(fontes_prioritarias || '').slice(0, 300),
    status: 'em_andamento', fase: 'plano', criado: new Date().toISOString(), achados: [], fila: [], tipo: tipo === 'comparacao' ? 'comparacao' : 'investigacao' };
  gravar(e);
  return meta(e);
}
async function investigacao_salvar({ id, ...patch } = {}) {
  const e = ler(id);
  for (const k of CAMPOS) if (patch[k] !== undefined) e[k] = patch[k];
  if (e.status && !['em_andamento', 'incompleta', 'concluida', 'falhou'].includes(e.status)) e.status = 'incompleta';
  gravar(e);
  return { ok: true, status: e.status, fase: e.fase };
}
async function investigacao_ver({ id } = {}) { const e = ler(id); return e; }
async function investigacao_listar({ especialista, limite = 50, status } = {}) {
  let l = [];
  for (const n of fs.readdirSync(dirEstado()).filter(x => /^I[a-z0-9]+\.json$/.test(x))) { try { l.push(JSON.parse(fs.readFileSync(path.join(dirEstado(), n), 'utf8'))); } catch (_) {} }
  if (especialista) l = l.filter(e => e.especialista && e.especialista.arquivo === especialista);
  if (status) l = l.filter(e => e.status === status);
  // em andamento sem notícia há 30 min (a NOVA foi fechada no meio): fica "incompleta", pronta para retomar
  for (const e of l) if (e.status === 'em_andamento' && Date.now() - Date.parse(e.atualizado || e.criado) > 30 * 60000) { e.status = 'incompleta'; e.motivo ||= 'A NOVA foi fechada ou parou no meio. Dá para retomar.'; gravar(e); }
  return { pasta: raiz(), investigacoes: l.sort((a, b) => String(b.criado).localeCompare(String(a.criado))).slice(0, Math.max(1, Math.min(200, +limite || 50))).map(meta) };
}
// grava o relatório COMPLETO em .md (nunca sobrescreve) e deixa no histórico só o resumo + a referência
async function investigacao_relatorio_salvar({ id, markdown, resumo, status } = {}) {
  const e = ler(id);
  const md = String(markdown || ''); if (md.length < 50) throw new Error('Relatório vazio.');
  const pasta = path.join(raiz(), nomeArq(e.especialista ? e.especialista.nome : e.tipo === 'comparacao' ? 'Comparações' : 'Investigações'));
  fs.mkdirSync(pasta, { recursive: true });
  const d = new Date(), carimbo = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
  const base = `${carimbo} ${nomeArq(e.titulo)}${status === 'incompleta' ? ' (INCOMPLETA)' : ''}`;
  let alvo = path.join(pasta, base + '.md'), i = 2;
  while (fs.existsSync(alvo)) alvo = path.join(pasta, `${base} (${i++}).md`);
  fs.writeFileSync(alvo, md.replace(/\r?\n/g, '\r\n'), { flag: 'wx' });
  e.arquivo = alvo; e.pdf = null; e.resumo = String(resumo || '').slice(0, 3000);
  if (status) e.status = status === 'incompleta' ? 'incompleta' : 'concluida';
  (e.versoes ||= []).push({ arquivo: alvo, quando: d.toISOString(), status: e.status });
  gravar(e);
  return { arquivo: alvo, tamanho: md.length, status: e.status };
}
async function investigacao_ler_relatorio({ id, max = 400000 } = {}) {
  const e = ler(id); if (!e.arquivo || !fs.existsSync(e.arquivo)) throw new Error('Esta investigação ainda não tem relatório salvo.');
  const t = fs.readFileSync(e.arquivo, 'utf8').replace(/\r\n/g, '\n');
  return { id, titulo: e.titulo, arquivo: e.arquivo, markdown: t.slice(0, Math.max(1000, +max || 400000)), tamanho: t.length };
}
// a última investigação CONCLUÍDA do mesmo especialista (para "o que mudou desde a última pesquisa")
async function investigacao_anterior({ especialista, antes_de } = {}) {
  const l = (await investigacao_listar({ especialista, limite: 200 })).investigacoes.filter(e => e.status === 'concluida' && e.arquivo && e.id !== antes_de && e.tipo !== 'comparacao');
  if (!l.length) return { existe: false };
  const e = l[0]; let md = ''; try { md = fs.readFileSync(e.arquivo, 'utf8').replace(/\r\n/g, '\n'); } catch (_) { return { existe: false }; }
  return { existe: true, id: e.id, criado: e.criado, titulo: e.titulo, resumo: e.resumo, markdown: md.slice(0, 12000) };
}
async function investigacao_abrir({ id, pasta = false } = {}) {
  const e = ler(id);
  const alvo = pasta ? (e.arquivo ? path.dirname(e.arquivo) : raiz()) : e.arquivo;
  if (!alvo || !fs.existsSync(alvo)) throw new Error('O relatório ainda não foi salvo.');
  if (electron && electron.shell) { const er = await electron.shell.openPath(alvo); if (er) throw new Error(er); }
  return { aberto: alvo };
}
async function investigacao_pdf({ id } = {}) {
  const e = ler(id); if (!e.arquivo || !fs.existsSync(e.arquivo)) throw new Error('O relatório ainda não foi salvo.');
  const pdf = e.arquivo.replace(/\.md$/i, '.pdf');
  if (fs.existsSync(pdf)) { if (electron && electron.shell) electron.shell.openPath(pdf); e.pdf = pdf; gravar(e); return { pdf, ja_existia: true }; }
  const md = fs.readFileSync(e.arquivo, 'utf8').replace(/\r\n/g, '\n').replace(/^# .*\n/, '');
  const r = await tools.TOOLS.criar_pdf({ caminho: pdf, titulo: e.titulo, conteudo: md, abrir_depois: true });
  e.pdf = r.pdf_criado; gravar(e);
  return { pdf: r.pdf_criado };
}
// progresso de uma investigação avulsa (as de especialista usam especialista_progresso)
async function investigacao_progresso({ id, etapa = '', extra } = {}) {
  const e = ler(id); e.progresso = { etapa: String(etapa).slice(0, 200), extra: limpaExtra(extra), desde: (e.progresso && e.progresso.desde) || new Date().toISOString(), atualizado: new Date().toISOString() };
  gravar(e);
  try { require('./ai-activity').evento('inv:' + id, 'task_progress', { descricao: String(etapa).slice(0, 200) }); } catch (_) {}
  return { ok: true };
}
function limpaExtra(x) {
  if (!x || typeof x !== 'object') return null;
  const n = v => Math.max(0, Math.min(999, +v || 0));
  const l = v => (Array.isArray(v) ? v : []).map(s => String(s).slice(0, 80)).slice(0, 12);
  return { fase: String(x.fase || '').slice(0, 40), busca_atual: String(x.busca_atual || '').slice(0, 200), buscas_planejadas: n(x.buscas_planejadas), buscas_feitas: n(x.buscas_feitas), buscas_ok: n(x.buscas_ok),
    fontes: n(x.fontes), frentes_feitas: l(x.frentes_feitas), frentes: l(x.frentes), lacunas: l(x.lacunas), provedor: String(x.provedor || '').slice(0, 30) };
}

const TOOLS = { investigacao_criar, investigacao_salvar, investigacao_ver, investigacao_listar, investigacao_relatorio_salvar, investigacao_ler_relatorio, investigacao_anterior, investigacao_abrir, investigacao_pdf, investigacao_progresso };
module.exports = { TOOLS, limpaExtra, _t: { setDir: d => { DIR = d; }, setRaiz: r => { RAIZ = r; }, nivelOk } };
