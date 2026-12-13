// NOVA — ESPECIALISTAS: habilidades com identidade, criadas na conversa ("cria um especialista que todo dia às 8h vê o
// preço da RTX e me avisa se baixar"). Cada um é um arquivo .md na pasta de habilidades (tipo: especialista) com função,
// frases, agenda opcional, ferramentas permitidas e limite de execuções por dia.
// Quem executa é a NOVA de sempre (Groq/Gemini grátis — nunca o Claude); este módulo cuida do que precisa de regra:
// limite por dia, pausa, agenda (o que está para rodar), e o histórico de cada execução.
// Um especialista NUNCA ganha permissão a mais: as confirmações da NOVA continuam valendo e, se tiver lista de
// ferramentas, só pode usar essas (a tela bloqueia as outras).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'especialistas.json');
const ler = () => { try { const j = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); return { execucoes: Array.isArray(j.execucoes) ? j.execucoes : [], pausados: j.pausados || {}, agendados: j.agendados || {} }; } catch (_) { return { execucoes: [], pausados: {}, agendados: {} }; } };
const gravar = d => { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); const t = arquivo() + '.tmp'; fs.writeFileSync(t, JSON.stringify(d)); fs.renameSync(t, arquivo()); };
const H = () => require('./habilidades');
const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const diaLocal = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* ---------- agenda: "todo dia 08:00", "dias úteis 07:30", "toda segunda 09:00", "fim de semana 10h", "a cada 3 horas" ---------- */
const DIAS = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
function proxima(agenda, depoisDe) {
  const a = N(agenda); if (!a) return null;
  const cada = a.match(/^a cada (\d{1,2}) ?(h|hora|horas|min|minutos)$/);
  if (cada) { const ms = /^h/.test(cada[2]) ? +cada[1] * 36e5 : +cada[1] * 6e4; if (ms < 30 * 6e4 || ms > 24 * 36e5) return null; return { intervalo: ms }; }
  const hm = a.match(/(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|hrs?|horas?)?$/); if (!hm) return null;
  const h = +hm[1], m = +(hm[2] || 0); if (h > 23 || m > 59) return null;
  let dias;
  if (/^(todo dia|todos os dias|diariamente)\b/.test(a)) dias = [0, 1, 2, 3, 4, 5, 6];
  else if (/^dias uteis\b/.test(a)) dias = [1, 2, 3, 4, 5];
  else if (/^(fim de semana|fins de semana)\b/.test(a)) dias = [0, 6];
  // só o horário ("08:00", "8h", "às 8 horas"): todo dia
  else if (/^(?:(?:a|as) )?\d{1,2}(?:[:h]\d{2})?\s*(?:h|hs|hrs?|horas?)?$/.test(a)) dias = [0, 1, 2, 3, 4, 5, 6];
  else { const d = a.match(/^tod[oa]s? (?:as? |os? )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?\b/); if (!d) return null; dias = [DIAS[d[1]]]; }
  for (let k = 0; k < 8; k++) {
    const c = new Date(depoisDe); c.setDate(c.getDate() + k); c.setHours(h, m, 0, 0);
    if (c.getTime() > depoisDe && dias.includes(c.getDay())) return { em: c.getTime() };
  }
  return null;
}

const progresso = {};   // arquivo → { run, desde, etapa, passo, total } (só em memória)
async function lista() { return (await H().TOOLS.habilidades_listar()).habilidades.filter(h => h.tipo === 'especialista'); }
async function especialistas_listar() {
  const d = ler(), hoje = diaLocal(Date.now());
  // execução que ficou "trabalhando" sem fim (tela recarregada no meio): vira falha depois de 20 min
  for (const [arq, p] of Object.entries(progresso)) if (Date.now() - Date.parse(p.atualizado || p.desde) > 20 * 60000) {
    delete progresso[arq]; const r = d.execucoes.find(x => x.id === p.run); if (r && r.ok == null) { r.ok = false; r.fim = new Date().toISOString(); r.resultado = 'A execução não terminou (sem notícia há 20 min: a NOVA foi fechada ou travou no meio).'; gravar(d); }
  }
  return { especialistas: (await lista()).map(e => {
    const ex = d.execucoes.filter(x => x.arquivo === e.arquivo);
    const ult = ex[ex.length - 1];
    const base = d.agendados[e.arquivo] || Date.now();
    const p = e.agenda ? proxima(e.agenda, Math.max(base, Date.now() - 60e3)) : null;
    return { arquivo: e.arquivo, nome: e.nome, funcao: e.funcao, frases: e.frases, agenda: e.agenda || null, ferramentas: e.ferramentas, limite_dia: e.limite_dia, pausado: !!d.pausados[e.arquivo], profundo: !!e.profundo, nivel: e.nivel || 'rapida', motor: e.motor || 'nova', modelo: e.modelo || null, limite_buscas: e.limite_buscas || null, fontes: e.fontes || '', trabalhando: progresso[e.arquivo] || null,
      hoje: ex.filter(x => diaLocal(x.quando) === hoje).length, ultima: ult ? { quando: ult.quando, ok: ult.ok, origem: ult.origem, resultado: ult.resultado } : null,
      proxima: p ? (p.em ? new Date(p.em).toISOString() : new Date((d.agendados[e.arquivo] || Date.now()) + p.intervalo).toISOString()) : null, instrucoes: e.instrucoes };
  }) };
}
// antes de rodar: confere pausa e limite do dia; registra o começo
async function especialista_iniciar({ arquivo, nome, origem = 'manual' } = {}) {
  const l = await lista();
  const e = l.find(x => x.arquivo === arquivo) || l.find(x => N(x.nome) === N(nome)) || l.find(x => nome && N(x.nome).includes(N(nome)));
  if (!e) throw new Error('Especialista não encontrado.');
  const d = ler();
  if (d.pausados[e.arquivo]) return { pode: false, motivo: `O especialista "${e.nome}" está pausado.` };
  const hoje = diaLocal(Date.now()), n = d.execucoes.filter(x => x.arquivo === e.arquivo && diaLocal(x.quando) === hoje).length;
  if (n >= e.limite_dia) return { pode: false, motivo: `O especialista "${e.nome}" já rodou ${n} vez(es) hoje (limite ${e.limite_dia}). Para não gastar a cota das IAs, volta amanhã.` };
  const run = { id: 'E' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), arquivo: e.arquivo, nome: e.nome, quando: new Date().toISOString(), origem: origem === 'agendado' ? 'agendado' : 'manual', ok: null };
  d.execucoes.push(run); d.execucoes = d.execucoes.slice(-400);
  if (run.origem === 'agendado') d.agendados[e.arquivo] = Date.now();
  gravar(d);
  // Central de Controle: o especialista é um perfil que roda nas IAs da NOVA (o provedor aparece quando a chamada acontece)
  try { require('./ai-activity').iniciar({ id: run.id, titulo: e.nome + (e.funcao ? ' — ' + e.funcao : ''), objetivo: e.instrucoes, origem: 'especialista', especialista: { arquivo: e.arquivo, nome: e.nome },
    dono: 'tela', etapa: run.origem === 'agendado' ? 'execução agendada' : 'execução manual', descricao: `Especialista ${e.nome} iniciado (${run.origem})` }); } catch (_) {}
  progresso[e.arquivo] = { run: run.id, desde: run.quando, etapa: 'começando', passo: 0, total: 0 };
  return { pode: true, run: run.id, arquivo: e.arquivo, nome: e.nome, funcao: e.funcao, instrucoes: e.instrucoes, ferramentas: e.ferramentas, profundo: !!e.profundo, nivel: e.nivel || 'rapida', motor: e.motor || 'nova', modelo: e.modelo || null, limite_buscas: e.limite_buscas || null, fontes: e.fontes || '', execucoes_hoje: n + 1, limite_dia: e.limite_dia };
}
async function especialista_concluir({ run, ok = true, resultado = '', fontes, relatorio } = {}) {
  const d = ler(), r = d.execucoes.find(x => x.id === run); if (!r) throw new Error('Execução não encontrada.');
  r.ok = !!ok; r.fim = new Date().toISOString(); r.resultado = String(resultado || '').slice(0, 8000);
  if (progresso[r.arquivo] && progresso[r.arquivo].run === run) delete progresso[r.arquivo];
  if (fontes && fontes.length) r.fontes = fontes.map(String).slice(0, 20);
  if (relatorio && relatorio.id) r.relatorio = { id: String(relatorio.id).slice(0, 40), arquivo: String(relatorio.arquivo || '').slice(0, 500), status: relatorio.status === 'incompleta' ? 'incompleta' : 'concluida' };
  r.nada = /^\s*nada a avisar/i.test(r.resultado) || undefined;
  gravar(d);
  try { require('./ai-activity').concluir(r.id, { ok: r.ok, resultado: r.ok ? r.resultado : undefined, erro: r.ok ? undefined : r.resultado }); } catch (_) {}
  return r;
}
// andamento da execução (a tela da Central dos Especialistas mostra "pesquisando 2/5: …")
async function especialista_progresso({ run, etapa = '', passo = 0, total = 0, extra } = {}) {
  const arq = Object.keys(progresso).find(k => progresso[k].run === run); if (!arq) return { ok: false };
  const ex = require('./investigacao').limpaExtra(extra);
  Object.assign(progresso[arq], { etapa: String(etapa).slice(0, 200), passo: +passo || (ex ? ex.buscas_feitas : 0), total: +total || (ex ? ex.buscas_planejadas : 0), atualizado: new Date().toISOString(), ...(ex ? { extra: ex } : {}) });
  try { require('./ai-activity').evento(run, 'task_progress', { descricao: String(etapa).slice(0, 200), etapa: String(etapa).slice(0, 80) }); } catch (_) {}
  return { ok: true };
}
async function especialista_pausar({ arquivo, nome, pausado = true } = {}) {
  const l = await lista(); const e = l.find(x => x.arquivo === arquivo) || l.find(x => N(x.nome) === N(nome)); if (!e) throw new Error('Especialista não encontrado.');
  const d = ler(); if (pausado) d.pausados[e.arquivo] = true; else delete d.pausados[e.arquivo]; gravar(d);
  return { nome: e.nome, pausado: !!pausado };
}
async function especialista_historico({ arquivo, limite = 20 } = {}) {
  const d = ler(); return { execucoes: d.execucoes.filter(x => !arquivo || x.arquivo === arquivo).slice(-Math.max(1, Math.min(100, +limite || 20))).reverse() };
}
/* ---------- especialista com motor próprio (Claude Code ou Codex, com o modelo escolhido) ----------
   Roda só como conversa/pesquisa: sem acesso a pastas do PC e sem as ferramentas da NOVA (abrir app, mandar
   mensagem…). Usa a assinatura do usuário (Claude) ou a conta do ChatGPT (Codex); nada de API paga. */
let rodarFora = {
  claude: a => require('./claude').TOOLS.claude_perguntar(a),
  codex: a => require('./codex').TOOLS.codex_perguntar(a),
};
async function especialista_rodar_fora({ run, motor, modelo, pergunta, pesquisar = true } = {}) {
  const d = ler(), r = d.execucoes.find(x => x.id === run); if (!r || r.ok != null) throw new Error('Execução não encontrada.');
  const mt = H().motorDe(motor), md = H().modeloDe(modelo);
  if (mt === 'nova') throw new Error('Este especialista roda nas IAs da NOVA.');
  if (progresso[r.arquivo]) Object.assign(progresso[r.arquivo], { etapa: `${mt === 'claude' ? 'Claude Code' : 'Codex'}${md ? ' (' + md + ')' : ''} trabalhando`, atualizado: new Date().toISOString() });
  try { require('./ai-activity').evento(run, 'task_progress', { descricao: `Rodando no ${mt === 'claude' ? 'Claude Code' : 'Codex'}${md ? ' · ' + md : ''}` }); } catch (_) {}
  const t0 = Date.now();
  if (mt === 'claude') { const x = await rodarFora.claude({ pergunta, modelo: md || undefined, pesquisar_web: !!pesquisar }); return { texto: x.resposta || x.texto || '', motor: mt, modelo: md || 'padrão', segundos: Math.round((Date.now() - t0) / 1000) }; }
  const x = await rodarFora.codex({ pergunta, modelo: md || undefined, esforco: 'low', busca: !!pesquisar, titulo: 'Especialista: ' + r.nome });
  return { texto: x.resposta || '', motor: mt, modelo: x.modelo || md || 'padrão', segundos: Math.round((Date.now() - t0) / 1000) };
}
// os modelos que dá para escolher (os nomes do Codex/Claude seguem o que está em Sistemas › ⚙, que dá para atualizar)
async function modelos_disponiveis() {
  let m = { claude: { forte: 'opus', medio: 'sonnet', leve: 'haiku' }, codex: { topo: 'gpt-6.2-astra', forte: 'gpt-6.2-sol', rapido: 'gpt-6.1-terra', leve: 'gpt-6-luna' } };
  try { m = require('./sistema-novo').modelos(); } catch (_) {}
  return { motores: [
    { id: 'nova', nome: 'IAs da NOVA (grátis)', modelos: [{ id: '', nome: 'automático (Groq/Gemini)' }] },
    { id: 'claude', nome: 'Claude Code (sua assinatura)', modelos: [{ id: m.claude.forte, nome: m.claude.forte + ' · mais forte' }, { id: m.claude.medio, nome: m.claude.medio + ' · equilibrado' }, { id: m.claude.leve, nome: m.claude.leve + ' · leve e rápido' }] },
    { id: 'codex', nome: 'Codex (conta do ChatGPT)', modelos: [{ id: m.codex.topo, nome: m.codex.topo + ' · topo' }, { id: m.codex.forte, nome: m.codex.forte + ' · dia a dia' }, { id: m.codex.rapido, nome: m.codex.rapido + ' · rápido' }, { id: m.codex.leve, nome: m.codex.leve + ' · leve' }] },
  ], outro: 'Dá para digitar qualquer outro nome de modelo (letras, números, ponto e hífen).' };
}
// apagar um especialista: o arquivo (e a cópia .anterior) vão para a Lixeira — dá para recuperar. O histórico de
// execuções e os relatórios salvos em Documentos\NOVA Relatórios continuam. Não apaga um que está trabalhando.
async function especialista_apagar({ arquivo, nome } = {}) {
  const l = await lista(); const e = l.find(x => x.arquivo === arquivo) || l.find(x => N(x.nome) === N(nome)) || l.find(x => nome && N(x.nome).includes(N(nome)));
  if (!e) throw new Error('Especialista não encontrado.');
  if (progresso[e.arquivo]) throw new Error(`O especialista "${e.nome}" está trabalhando agora. Pare ou espere terminar antes de apagar.`);
  const r = await H().TOOLS.habilidade_apagar({ arquivo: e.arquivo });
  try { const hd = require('./habilidades')._t.dir(); const c = path.join(hd, path.basename(e.arquivo) + '.anterior'); if (fs.existsSync(c) && electron && electron.shell) await electron.shell.trashItem(c); } catch (_) {}
  const d = ler(); delete d.pausados[e.arquivo]; delete d.agendados[e.arquivo]; gravar(d);
  return { apagado: e.nome, para: r.para || 'Lixeira', relatorios_mantidos: true };
}
// quais agendados já passaram da hora (a tela roda um por vez, quando a NOVA estiver livre)
async function especialistas_devidos({ agora } = {}) {
  const t = +agora || Date.now(), d = ler(), out = [];
  for (const e of await lista()) {
    if (!e.agenda || d.pausados[e.arquivo]) continue;
    const ult = d.agendados[e.arquivo];
    if (!ult) { d.agendados[e.arquivo] = t; gravar(d); continue; }   // recém-criado: começa a contar a partir de agora
    const p = proxima(e.agenda, ult); if (!p) continue;
    const quando = p.em || ult + p.intervalo;
    if (quando <= t && t - quando < 3 * 36e5) out.push({ arquivo: e.arquivo, nome: e.nome, devido_desde: new Date(quando).toISOString() });
    else if (quando <= t) { d.agendados[e.arquivo] = t; gravar(d); }   // perdeu a hora (PC desligado): não roda atrasado demais, espera a próxima
  }
  return { devidos: out };
}

module.exports = { TOOLS: { especialista_rodar_fora, modelos_disponiveis, especialista_apagar, especialistas_listar, especialista_iniciar, especialista_concluir, especialista_progresso, especialista_pausar, especialista_historico, especialistas_devidos },
  _t: { proxima, setArquivo: f => { ARQ = f; }, setRodarFora: o => { rodarFora = { ...rodarFora, ...o }; } } };
