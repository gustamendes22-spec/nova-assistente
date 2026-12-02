// NOVA AUTOPILOT — o painel de operações. Não cria automação nova nem permissão nova: junta, com dados REAIS, o que a
// NOVA já faz sozinha (tarefas autônomas, tarefas da Central, rotinas, vigias, lembretes, consolidação da memória),
// os projetos cadastrados (estado do Git, só leitura), incidentes (falhas reais), objetivos, o histórico de ações e as
// regras de autorização que continuam valendo. O que ainda não existe aparece como "não configurado".
const T = () => require('./tools');
const seguro = async (f, padrao) => { try { return await f(); } catch (_) { return padrao; } };
const TOOL = n => T().TOOLS[n];

// o que SEMPRE pede o seu "sim" (as regras atuais da NOVA; o Autopilot não muda nada disso)
const SEMPRE_PEDEM = [
  { acao: 'Publicar ou enviar código para o GitHub', como: 'prévia dos arquivos + sua confirmação' },
  { acao: 'Deploy / produção', como: 'a NOVA não faz deploy' },
  { acao: 'Apagar arquivos ou dados', como: 'confirmação; apagar = Lixeira; memória só com aprovação e ↶' },
  { acao: 'Migrações destrutivas de banco', como: 'não são feitas automaticamente' },
  { acao: 'Enviar mensagens (e-mail, WhatsApp, Telegram)', como: 'Gmail e WhatsApp só leitura; Telegram com confirmação' },
  { acao: 'Ações financeiras e compras', como: 'a NOVA não executa' },
  { acao: 'Senhas e credenciais', como: 'a NOVA não digita senhas; chaves só no cofre' },
  { acao: 'Ações na tela que não se desfazem', como: 'tarefa autônoma para e pede o seu "sim" no robô' },
];
const ESTADOS = [['monitorando', 'Monitorando'], ['analisando', 'Analisando'], ['executando', 'Executando'], ['verificando', 'Verificando'], ['aguardando', 'Aguardando autorização'], ['concluido', 'Concluído'], ['interrompido', 'Interrompido']];

async function autopilot_painel() {
  const [aut, fluxo, rot, vig, lem, obj, aud, projs, ag] = await Promise.all([
    seguro(() => TOOL('tarefa_status')(), null), seguro(() => TOOL('tarefa_listar')({ limite: 60 }), { tarefas: [] }), seguro(() => TOOL('rotinas_listar')(), { rotinas: [] }),
    seguro(() => TOOL('vigias_listar')(), { vigias: [] }), seguro(() => TOOL('listar_lembretes')({}), null), seguro(() => TOOL('objetivos_listar')(), { objetivos: [] }),
    seguro(() => TOOL('auditoria_listar')({ limite: 120 }), { acoes: [] }), seguro(() => TOOL('projeto_listar')({}), { projetos: [] }), seguro(() => TOOL('tarefa_agente_listar')({}), null)]);
  const ta = aut && aut.tarefa, flx = fluxo.tarefas || [];
  // estado operacional (o mais "ativo" ganha), cada um com o motivo real
  const ativos = {};
  const vigAtivas = (vig.vigias || []).filter(v => v.ativa && !v.concluida);
  if (vigAtivas.length) ativos.monitorando = `${vigAtivas.length} vigia(s) ativa(s)`;
  if (ta && ta.status === 'rodando' && !(ta.etapas || []).some(e => e.estado === 'feita')) ativos.analisando = `tarefa autônoma começando: ${ta.objetivo}`;
  if (ta && ta.status === 'rodando') ativos.executando = `tarefa autônoma: ${ta.objetivo}`;
  const exec = flx.filter(t => ['EXECUTING', 'CORRECTING'].includes(t.estado)); if (exec.length) ativos.executando = `Claude Code: ${exec[0].titulo}`;
  const aud_ = flx.filter(t => ['WAITING_AUDIT', 'AUDITING', 'RE_AUDITING'].includes(t.estado)); if (aud_.length) ativos.verificando = `auditoria: ${aud_[0].titulo}`;
  if (ta && ta.status === 'aguardando') ativos.aguardando = ta.pergunta || 'a tarefa autônoma espera o seu "sim"';
  const prontos = flx.filter(t => t.estado === 'PROMPT_READY'); if (prontos.length && !ativos.aguardando) ativos.aguardando = `prompt pronto esperando você: ${prontos[0].titulo}`;
  if (ta && ['pausada', 'cancelada', 'falhou'].includes(ta.status)) ativos.interrompido = `tarefa autônoma ${ta.status}${ta.motivo ? ': ' + ta.motivo : ''}`;
  if (ta && ta.status === 'concluida' && ta.fim && Date.now() - ta.fim < 3 * 3600e3) ativos.concluido = `tarefa autônoma concluída: ${ta.objetivo}`;
  const ordem = ['aguardando', 'executando', 'verificando', 'analisando', 'interrompido', 'monitorando', 'concluido'];
  const atual = ordem.find(k => ativos[k]) || 'ocioso';
  // projetos (só leitura: estado do Git e tarefa aberta)
  const projetos = await Promise.all((projs.projetos || []).slice(0, 12).map(async p => {
    const g = await seguro(() => TOOL('github_estado')({ pasta: p.pasta }), null);
    const t = flx.find(x => String(x.projeto || '').toLowerCase() === String(p.nome || '').toLowerCase() && !['COMPLETED', 'FAILED'].includes(x.estado));
    return { nome: p.nome, pasta: p.pasta, git: g ? { ligado: g.ligado, alterados: g.alterados, a_enviar: g.a_enviar, link: g.link || undefined } : null, tarefa: t ? { id: t.id, titulo: t.titulo, estado: t.estado } : null };
  }));
  const esp = await seguro(() => TOOL('especialistas_listar')({}), { especialistas: [] });
  // incidentes: só falhas reais
  const semana = new Date(Date.now() - 7 * 864e5).toISOString();
  const incidentes = [
    ...flx.filter(t => t.estado === 'SECURITY_BLOCKED').map(t => ({ gravidade: 'alta', origem: 'Painel de desenvolvimento', texto: `Problema CRÍTICO na auditoria: ${t.titulo}`, quando: t.atualizado, ref: t.id })),
    ...flx.filter(t => t.estado === 'FAILED' && t.atualizado >= semana).map(t => ({ gravidade: 'media', origem: 'Painel de desenvolvimento', texto: `Tarefa falhou ou foi cancelada: ${t.titulo}`, quando: t.atualizado, ref: t.id })),
    ...(vig.vigias || []).filter(v => v.erro).map(v => ({ gravidade: 'media', origem: 'Vigia', texto: `${v.nome}: ${v.erro}`, quando: null })),
    ...(ta && ['falhou', 'pausada'].includes(ta.status) && ta.motivo ? [{ gravidade: 'media', origem: 'Tarefa autônoma', texto: `${ta.objetivo}: ${ta.motivo}`, quando: ta.fim ? new Date(ta.fim).toISOString() : null }] : []),
    ...(esp.especialistas || []).filter(e => e.ultima && e.ultima.ok === false && e.ultima.quando >= semana).map(e => ({ gravidade: 'media', origem: 'Especialista', texto: `${e.nome}: a última execução falhou${e.ultima.resultado ? ' — ' + e.ultima.resultado.slice(0, 120) : ''}`, quando: e.ultima.quando })),
    ...(aud.acoes || []).filter(a => !a.ok && a.t >= semana).slice(0, 10).map(a => ({ gravidade: 'baixa', origem: 'Ação da NOVA', texto: `${a.acao} falhou${a.erro ? ': ' + a.erro : ''}`, quando: a.t })),
  ];
  const cb = await seguro(() => TOOL('cerebro_config')({}), null);
  const lembretes = lem && (lem.lembretes || lem.itens || (Array.isArray(lem) ? lem : null));
  return {
    estado: { atual, rotulo: atual === 'ocioso' ? 'Ocioso (nada rodando agora)' : ESTADOS.find(e => e[0] === atual)[1], motivo: ativos[atual] || 'Nenhuma tarefa, vigia ou rotina em execução agora.',
      todos: ESTADOS.map(([id, nome]) => ({ id, nome, ativo: !!ativos[id], motivo: ativos[id] || null })) },
    tarefas: { autonoma: ta, central: flx.filter(t => !['COMPLETED', 'FAILED'].includes(t.estado)).slice(0, 10), agente: ag && (ag.tarefas || ag.lista || null) },
    rotinas: { rotinas: (rot.rotinas || []).map(r => ({ nome: r.nome, quando: r.quando, ativa: r.ativa !== false })), vigias: vig.vigias || [], lembretes: Array.isArray(lembretes) ? lembretes.length : null,
      memoria: cb ? { consolidacao: cb.consolidar_auto, sonho: cb.sonhar_auto ? (cb.sonhar_ocioso ? 'semanal, com o PC ocioso' : 'semanal') : 'desligado' } : null },
    especialistas: (esp.especialistas || []).map(e => ({ nome: e.nome, funcao: e.funcao, agenda: e.agenda, pausado: e.pausado, hoje: e.hoje, limite_dia: e.limite_dia, proxima: e.proxima, ultima: e.ultima })),
    projetos, incidentes, objetivos: obj.objetivos || [],
    historico: (aud.acoes || []).slice(0, 25).map(a => ({ quando: a.t, acao: a.acao, ok: a.ok, erro: a.erro || undefined, via: a.via || undefined })),
    permissoes: { sempre_pedem: SEMPRE_PEDEM, limites_tarefa_autonoma: { acoes: 40, minutos: 15, pausar: 'mexer no mouse, Ctrl+Alt+P ou o botão Pausar' }, nada_novo_autorizado: true },
    nao_configurado: [
      { recurso: 'Monitorar sites/servidores (no ar ou fora do ar)', como: 'ainda não existe; hoje dá para vigiar mudanças de página com as vigias' },
      { recurso: 'Monitorar o GitHub Actions dos projetos', como: 'ainda não existe; o painel mostra o estado do Git de cada projeto' },
      ...(!(vig.vigias || []).length ? [{ recurso: 'Vigias', como: 'nenhuma criada (ex.: "vigia o preço de X")' }] : []),
      ...(!(rot.rotinas || []).length ? [{ recurso: 'Rotinas automáticas', como: 'nenhuma criada (ex.: "toda manhã abre o e-mail e a agenda")' }] : []),
    ],
    atualizado: new Date().toISOString(),
  };
}
module.exports = { TOOLS: { autopilot_painel }, _t: { SEMPRE_PEDEM, ESTADOS } };
