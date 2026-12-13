/* NOVA — AGENTES AO VIVO: junta, só lendo, o que cada agente está fazendo agora (Claude Code, Codex, IAs grátis),
   a etapa de sistema em andamento e os "terminais" (saída de cada tarefa do Claude Code e do Codex).
   Não executa nada e não inventa progresso: tudo vem dos jobs reais e da Central de Controle (ai-activity). */
const path = require('path');

const AGENTES = [
  { id: 'claude', nome: 'Claude Code', sigla: 'C', cor: '#ffb27a' },
  { id: 'codex', nome: 'Codex', sigla: 'X', cor: '#7fb4ff' },
  { id: 'gemini', nome: 'Gemini', sigla: 'G', cor: '#8ff0a0' },
  { id: 'groq', nome: 'Groq', sigla: 'Q', cor: '#d6e4ea' },
  { id: 'openrouter', nome: 'OpenRouter', sigla: 'O', cor: '#c9b8ff' },
];
const ROTULO = { trabalhando: 'TRABALHANDO', na_fila: 'NA FILA', limite: 'NO LIMITE', erro: 'COM ERRO', parado: 'EM ESPERA', desligado: 'NÃO CONFIGURADO' };

let dep = {
  claude: () => { try { return require('./claude')._t.jobs; } catch (_) { return []; } },
  codex: () => { try { return require('./codex')._t.jobs; } catch (_) { return []; } },
  central: async () => { try { return await require('./ai-activity').TOOLS.central_estado({ eventos: 40 }); } catch (_) { return null; } },
  sistemas: () => { try { const E = require('./sistema-etapas')._t.rodando, N = require('./sistema-novo'); return { rodando: E, lista: N.ler().sistemas || [] }; } catch (_) { return { rodando: new Map(), lista: [] }; } },
  agora: () => Date.now(),
};
let cache = { t: 0, v: null };
async function central() {
  const t = dep.agora();
  if (cache.v && t - cache.t < 4000) return cache.v;
  cache = { t, v: await dep.central() };
  return cache.v;
}

const curto = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

// linhas do terminal de um job do Claude Code: o que ele escreveu, cada ação e cada erro, na ordem
function linhasClaude(j, max) {
  const out = [];
  for (const m of (j.conversa || []).slice(1)) {
    if (m.de === 'acao') out.push({ t: m.t, tipo: 'acao', txt: '› ' + curto(m.texto, 300) });
    else if (m.de === 'erro') out.push({ t: m.t, tipo: 'erro', txt: '✗ ' + curto(m.texto, 300) });
    else for (const l of String(m.texto).split(/\r?\n/)) if (l.trim()) out.push({ t: m.t, tipo: 'texto', txt: l.slice(0, 300) });
  }
  return out.slice(-max);
}
const linhasCodex = (j, max) => (j.linhas || []).slice(-max).map(l => ({ t: l.t, tipo: /^(error|erro|✗)/i.test(l.txt) ? 'erro' : /^(exec|\$|›|>)/.test(l.txt) ? 'acao' : 'texto', txt: l.txt }));
const TIPO_CLAUDE = { revisao: 'revisão', chat: 'conversa', prototipo: 'protótipo', projecao: 'projeção' };
const TIPO_CODEX = { construir: 'construção', revisar: 'revisão', perguntar: 'planejamento', planejar: 'conversa', chat: 'conversa', prototipo: 'protótipo', projecao: 'projeção', pesquisa: 'pesquisa', analise: 'análise', auditoria: 'auditoria' };

function terminais(max = 6, linhas = 80) {
  const t = [];
  for (const j of dep.claude()) t.push({ id: 'claude:' + j.id, agente: 'claude', job: j.id, tipo: TIPO_CLAUDE[j.tipo] || 'construção', titulo: curto(String(j.tarefa || '').split('\n')[0], 80), projeto: j.projeto, pasta: j.pasta,
    status: j.status, modelo: j.modelo || null, inicio: j.inicio, fim: j.fim || null, agora: j.status === 'rodando' ? j.ultimaAcao : null, resumo: j.status === 'rodando' ? null : curto(j.erro || j.resumo || '', 300),
    arquivos: (j.arquivos || []).slice(-8), linhas: linhasClaude(j, linhas) });
  for (const j of dep.codex()) t.push({ id: 'codex:' + j.id, agente: 'codex', job: j.id, tipo: TIPO_CODEX[j.tipo] || (j.tarefa ? 'auditoria' : 'tarefa'), titulo: curto(j.projeto ? `${TIPO_CODEX[j.tipo] || 'auditoria'} · ${j.projeto}` : 'Codex', 80), projeto: j.projeto, pasta: j.pasta,
    status: j.status, modelo: j.modelo || null, inicio: j.inicio, fim: j.fim || null, agora: j.status === 'rodando' ? j.agora : null, resumo: j.status === 'rodando' ? null : curto(j.erro || j.resumo || '', 300),
    arquivos: [], linhas: linhasCodex(j, linhas) });
  // rodando primeiro; depois os mais recentes
  t.sort((a, b) => (b.status === 'rodando') - (a.status === 'rodando') || String(b.inicio).localeCompare(String(a.inicio)));
  return t.slice(0, max);
}

// etapa de sistema em andamento: quem constrói, quem revisa e em que fase está
function etapaAtual() {
  const { rodando, lista } = dep.sistemas();
  for (const [id, ctrl] of rodando) {
    const s = lista.find(x => x.id === id); if (!s) continue;
    const e = (s.etapas || [])[ctrl.n - 1]; if (!e) continue;
    return { sistema: s.nome || 'Sistema', id, n: e.n || ctrl.n, total: s.etapas.length, titulo: e.titulo, status: e.status, constroi: e.constroi, revisa: e.revisa, modelo: e.modelo, modelo_revisao: e.modelo_revisao,
      agora: ctrl.agora || null, aprovadas: s.etapas.filter(x => x.status === 'aprovada').length,
      // quem está com a vez: construindo/corrigindo = quem constrói; revisando = quem revisa; testando = a NOVA
      vez: ['construindo', 'corrigindo'].includes(e.status) ? e.constroi : e.status === 'revisando' ? e.revisa : e.status === 'testando' ? 'nova' : null };
  }
  return null;
}

// intensidade REAL de atividade nos últimos 15 s (passos, linhas, chamadas): a tela desenha as barras com isso
function pulso(id, terms, prov, agora) {
  const jan = agora - 15000;
  if (id === 'claude' || id === 'codex') return Math.min(12, terms.filter(x => x.agente === id).reduce((n, x) => n + x.linhas.filter(l => l.t >= jan).length, 0));
  return Math.min(12, (prov && prov.ativos ? 3 * prov.ativos : 0));
}

async function agentes_ao_vivo({ linhas = 80 } = {}) {
  const agora = dep.agora();
  const c = await central();
  const provs = Object.fromEntries(((c && c.provedores) || []).map(p => [p.id, p]));
  const terms = terminais(6, Math.max(10, Math.min(200, +linhas || 80)));
  const etapa = etapaAtual();
  const agentes = AGENTES.map(a => {
    const p = provs[a.id] || {};
    const rod = terms.filter(x => x.agente === a.id && x.status === 'rodando');
    let estado = rod.length || p.estado === 'processando' ? 'trabalhando' : p.estado === 'limite' ? 'limite' : p.estado === 'erro' ? 'erro'
      : p.estado === 'nao_configurado' || p.estado === 'desativado' ? 'desligado' : 'parado';
    if (estado === 'parado' && etapa && (etapa.constroi === a.id || etapa.revisa === a.id) && etapa.vez && etapa.vez !== a.id) estado = 'na_fila';
    const r = rod[0];
    const tarefa = r ? `${r.tipo} · ${r.projeto || ''}`.replace(/ · $/, '') : etapa && estado === 'na_fila' ? `${etapa.revisa === a.id ? 'vai revisar' : 'vai construir'} a etapa ${etapa.n}` : null;
    return { id: a.id, nome: p.apelido || a.nome, sigla: a.sigla, cor: a.cor, estado, rotulo: ROTULO[estado], modelo: (r && r.modelo) || p.modelo || null,
      tarefa, agora: r ? r.agora : (p.agora && p.agora.acao) || null, desde: r ? r.inicio : null, em_paralelo: rod.length, pulso: pulso(a.id, terms, p, agora),
      tarefas_hoje: p.tarefas_hoje || 0, ultima_atividade: p.ultima_atividade || null, nota: estado === 'limite' ? 'Limite de uso atingido: volta sozinho quando a cota liberar.' : undefined };
  }).filter(a => a.estado !== 'desligado' || ['claude', 'codex'].includes(a.id));
  const eventos = ((c && c.eventos) || []).slice(-14).reverse().map(e => ({ t: e.t || Date.parse(e.quando), quem: e.provedor || (String(e.exec || '').split(':')[0]) || 'nova', txt: curto(e.descricao || e.tipo, 140), titulo: e.titulo ? curto(e.titulo, 80) : undefined }));
  const trabalhando = agentes.filter(a => a.estado === 'trabalhando').length;
  return { agora, trabalhando, rotulo: trabalhando ? (trabalhando > 1 ? `${trabalhando} AGENTES TRABALHANDO` : '1 AGENTE TRABALHANDO') : etapa ? 'AGUARDANDO' : 'EM REPOUSO',
    agentes, etapa, terminais: terms, eventos };
}

module.exports = { TOOLS: { agentes_ao_vivo }, _t: { setDep: o => { dep = { ...dep, ...o }; cache = { t: 0, v: null }; }, linhasClaude, linhasCodex, terminais, etapaAtual } };
