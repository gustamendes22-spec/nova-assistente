// NOVA — mesa de ideias: debate de ideias de projeto entre o usuário e a NOVA, antes de virar pedido ao Claude Code.
// Cada ideia guarda os pontos do debate: a favor, falhas/riscos (de quem apontou e se foram resolvidas ou aceitas),
// respostas, perguntas em aberto e decisões. Fica num arquivo da NOVA (ideias.json); nada sai do PC.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

let ARQ = null;
function arquivo() {
  if (ARQ) return ARQ;
  let base; try { const e = require('electron'); base = e && e.app ? e.app.getPath('userData') : null; } catch (_) {}
  return (ARQ = path.join(base || path.join(os.tmpdir(), 'nova-test'), 'ideias.json'));
}
function setArquivo(f) { ARQ = f; }
function ler() { try { const j = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); return Array.isArray(j.ideias) ? j : { ideias: [] }; } catch (_) { return { ideias: [] }; } }
function gravar(d) { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); const tmp = arquivo() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(d, null, 1)); fs.renameSync(tmp, arquivo()); }

const TIPOS = ['favor', 'falha', 'resposta', 'pergunta', 'decisao'];
const AUTORES = ['usuario', 'nova'];
const ESTADOS = ['em_debate', 'aprovada', 'descartada', 'virou_pedido'];
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const txt = (s, n = 600) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

function acha(d, { id, titulo } = {}) {
  if (id) return d.ideias.find(i => i.id === id) || null;
  if (titulo) { const t = norm(titulo); return d.ideias.find(i => norm(i.titulo) === t) || d.ideias.find(i => norm(i.titulo).includes(t) || t.includes(norm(i.titulo))) || null; }
  return null;
}
function pub(i) {
  const por = t => i.pontos.filter(p => p.tipo === t);
  return { id: i.id, titulo: i.titulo, projeto: i.projeto || undefined, descricao: i.descricao, estado: i.estado, criada: i.criada, atualizada: i.atualizada,
    a_favor: por('favor'), falhas: por('falha'), respostas: por('resposta'), perguntas: por('pergunta'), decisoes: por('decisao'),
    falhas_em_aberto: por('falha').filter(p => !p.situacao || p.situacao === 'aberta').length };
}

async function ideia_abrir({ titulo, descricao = '', projeto = '' } = {}) {
  titulo = txt(titulo, 120);
  if (!titulo) throw new Error('Qual é a ideia? Dê um nome curto.');
  const d = ler();
  let i = acha(d, { titulo });
  const nova = !i;
  if (!i) {
    if (d.ideias.length >= 200) d.ideias = d.ideias.filter(x => x.estado === 'em_debate').concat(d.ideias.filter(x => x.estado !== 'em_debate').slice(0, 100));
    i = { id: crypto.randomBytes(4).toString('hex'), titulo, descricao: txt(descricao, 1500), projeto: txt(projeto, 80) || null, estado: 'em_debate', criada: new Date().toISOString(), pontos: [] };
    d.ideias.unshift(i);
  } else if (descricao) i.descricao = txt(descricao, 1500);
  i.atualizada = new Date().toISOString();
  gravar(d);
  return { nova, ...pub(i) };
}

// anota um ponto do debate. "resolver" muda a situação de uma falha: resolvida (tem solução) ou aceita (é real; fica como limitação)
async function ideia_anotar({ id, titulo, tipo, autor = 'nova', texto, resolver, como, sobre } = {}) {
  const d = ler();
  const i = acha(d, { id, titulo }) || d.ideias.find(x => x.estado === 'em_debate');
  if (!i) throw new Error('Nenhuma ideia aberta. Abra uma com ideia_abrir.');
  if (resolver) {
    const r = norm(resolver);
    const f = i.pontos.find(p => p.tipo === 'falha' && (p.id === resolver || norm(p.texto).includes(r) || r.includes(norm(p.texto))));
    if (!f) throw new Error('Não achei essa falha na ideia.');
    f.situacao = como === 'aceita' ? 'aceita' : como === 'aberta' ? 'aberta' : 'resolvida';
    if (texto && !i.pontos.some(p => p.tipo === 'resposta' && p.sobre === f.id && norm(p.texto) === norm(txt(texto)))) i.pontos.push({ id: crypto.randomBytes(3).toString('hex'), tipo: 'resposta', autor: AUTORES.includes(autor) ? autor : 'nova', texto: txt(texto), sobre: f.id, t: Date.now() });
  } else {
    if (!TIPOS.includes(tipo)) throw new Error('Tipo inválido (favor, falha, resposta, pergunta ou decisao).');
    const t = txt(texto); if (!t) throw new Error('Faltou o texto do ponto.');
    if (i.pontos.some(p => p.tipo === tipo && norm(p.texto) === norm(t))) return { repetido: true, ...pub(i) };
    const alvo = sobre ? i.pontos.find(p => p.id === sobre || norm(p.texto).includes(norm(sobre))) : null;
    i.pontos.push({ id: crypto.randomBytes(3).toString('hex'), tipo, autor: AUTORES.includes(autor) ? autor : 'nova', texto: t, ...(tipo === 'falha' ? { situacao: 'aberta' } : {}), ...(alvo ? { sobre: alvo.id } : {}), t: Date.now() });
    if (i.pontos.length > 150) i.pontos.splice(0, i.pontos.length - 150);
  }
  i.atualizada = new Date().toISOString();
  gravar(d);
  return pub(i);
}
async function ideia_ver({ id, titulo } = {}) {
  const d = ler(); const i = acha(d, { id, titulo }) || (!id && !titulo ? d.ideias.find(x => x.estado === 'em_debate') : null);
  if (!i) throw new Error('Ideia não encontrada.');
  return pub(i);
}
async function ideias_listar({ projeto, todas = false } = {}) {
  const d = ler();
  return { ideias: d.ideias.filter(i => (todas || i.estado === 'em_debate' || i.estado === 'aprovada') && (!projeto || norm(i.projeto) === norm(projeto) || !i.projeto))
    .slice(0, 30).map(i => ({ id: i.id, titulo: i.titulo, projeto: i.projeto || undefined, estado: i.estado, atualizada: i.atualizada, pontos: i.pontos.length, falhas_em_aberto: i.pontos.filter(p => p.tipo === 'falha' && p.situacao === 'aberta').length })) };
}
async function ideia_concluir({ id, titulo, estado } = {}) {
  if (!ESTADOS.includes(estado)) throw new Error('Estado inválido.');
  const d = ler(); const i = acha(d, { id, titulo }); if (!i) throw new Error('Ideia não encontrada.');
  i.estado = estado; i.atualizada = new Date().toISOString(); gravar(d);
  return pub(i);
}
// o que foi decidido no debate → campos do rascunho do pedido ao Claude Code
async function ideia_para_rascunho({ id, titulo } = {}) {
  const i = await ideia_ver({ id, titulo });
  return { objetivo: (i.titulo + (i.descricao ? ': ' + i.descricao : '')).slice(0, 1500),
    mudancas: i.decisoes.map(p => p.texto),
    restricoes: i.falhas.filter(f => f.situacao === 'aceita').map(f => 'Limitação aceita: ' + f.texto),
    criterios: [],
    duvidas: [...i.perguntas.map(p => p.texto), ...i.falhas.filter(f => f.situacao === 'aberta').map(f => 'Ainda sem solução: ' + f.texto)] };
}
async function ideia_apagar({ id, titulo } = {}) {
  const d = ler(); const i = acha(d, { id, titulo }); if (!i) throw new Error('Ideia não encontrada.');
  d.ideias = d.ideias.filter(x => x !== i); gravar(d); return { apagada: i.titulo };
}

const TOOLS = { ideia_abrir, ideia_anotar, ideia_ver, ideias_listar, ideia_concluir, ideia_para_rascunho, ideia_apagar };
module.exports = { TOOLS, setArquivo, arquivoDados: { ler, gravar } };
