/* NOVA — MESA DE IDEIAS (modo trabalho): debate de ideias de projeto antes de virar pedido ao Claude Code.
   A NOVA é parceira de debate, não secretária: aponta o que é bom e onde a ideia pode falhar; o usuário rebate
   e também aponta falhas nas sugestões dela. Tudo fica anotado num painel (a favor, falhas e como ficaram,
   perguntas, decisões). Quando a ideia amadurece, "Virar pedido" leva as decisões para o rascunho do Claude. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const projAtual = () => cfg.projetoAtual || null;
  const ativa = () => cfg.ideiaAtual || null;
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const curto = i => ({ id: i.id, titulo: i.titulo, estado: i.estado, falhas_em_aberto: i.falhas_em_aberto, decisoes: (i.decisoes || []).length, perguntas: (i.perguntas || []).length });

  async function mostrar(i) {
    return push({ tipo: 'ideias', ideia: i, projeto: (projAtual() && projAtual().nome) || i.projeto || '', podePedido: !!(projAtual() && projAtual().pasta) });
  }
  function ativar(i) { cfg.ideiaAtual = { id: i.id, titulo: i.titulo }; saveCfg(); }
  function desativar() { cfg.ideiaAtual = null; saveCfg(); push({ tipo: 'ideias_fechar' }); }

  LOCAL_TOOLS.ideia_abrir = async a => {
    const r = await sysCall('ideia_abrir', { titulo: a.titulo, descricao: a.descricao || '', projeto: a.projeto || (projAtual() && projAtual().nome) || '' });
    ativar(r); window.__esperandoIdeia = 0; await mostrar(r);
    return { ...curto(r), nova: r.nova, instrucao: r.nova
      ? 'REGRAS DO DEBATE: ' + REGRAS + ' AGORA: Mesa de ideias aberta. Comece o debate: diga em 1 frase o que é promissor e aponte a falha ou risco MAIS importante (anote os dois com ideia_anotar). Depois pergunte o que ele acha.'
      : 'REGRAS DO DEBATE: ' + REGRAS + ' AGORA: Retomando essa ideia. Lembre em 1 frase onde o debate parou (falhas em aberto/perguntas) e continue.' };
  };
  LOCAL_TOOLS.ideia_anotar = async a => {
    const r = await sysCall('ideia_anotar', { id: ativa() && ativa().id, ...a });
    if (!ativa()) ativar(r);
    await mostrar(r);
    return { ok: true, ...curto(r), instrucao: 'Anotado na mesa. Continue o debate falando normalmente (não leia a mesa em voz alta).' };
  };
  LOCAL_TOOLS.ideias_listar = async () => {
    const r = await sysCall('ideias_listar', { projeto: projAtual() && projAtual().nome, todas: true });
    const EST = { em_debate: 'em debate', aprovada: '✓ aprovada', descartada: 'descartada', virou_pedido: '➜ virou pedido' };
    await push({ tipo: 'lista', id: 'ideias-lista', icone: '💡', rotulo: '◈ MESA DE IDEIAS', titulo: r.ideias.length ? `${r.ideias.length} ideia(s)` : 'Nenhuma ideia ainda',
      sub: r.ideias.length ? 'clique numa ideia para continuar o debate' : 'conte uma ideia para a NOVA e debatam',
      itens: r.ideias.map(i => ({ n: '💡', titulo: i.titulo, sub: `${EST[i.estado] || i.estado}${i.projeto ? ' · ' + i.projeto : ''}${i.falhas_em_aberto ? ' · ⚠ ' + i.falhas_em_aberto + ' falha(s) em aberto' : ''}`, cmd: 'ideia_retomar', dados: { id: i.id } })),
      botoes: [{ rotulo: '＋ Nova ideia', cmd: 'ideia_nova' }], duracao: 3 * 60000 });
    return { ideias: r.ideias.map(i => ({ id: i.id, titulo: i.titulo, estado: i.estado })), instrucao: 'A lista está na tela.' };
  };
  LOCAL_TOOLS.ideia_retomar = async a => {
    const r = await sysCall('ideia_ver', { id: a.id, titulo: a.titulo });
    ativar(r); await mostrar(r); push({ tipo: 'lista_fechar', id: 'ideias-lista' });
    return { ...curto(r), falhas_abertas: (r.falhas || []).filter(f => f.situacao === 'aberta').map(f => f.texto), perguntas: (r.perguntas || []).map(p => p.texto), instrucao: 'REGRAS DO DEBATE: ' + REGRAS + ' AGORA: Retomando: diga em 1 frase onde o debate parou e continue.' };
  };
  async function concluir(estado) {
    const a = ativa(); if (!a) throw new Error('Nenhuma ideia em debate.');
    const r = await sysCall('ideia_concluir', { id: a.id, estado });
    desativar();
    return r;
  }
  // as decisões do debate vão para o rascunho do pedido ao Claude Code (não envia nada)
  async function virarPedido() {
    const a = ativa(); if (!a) throw new Error('Nenhuma ideia em debate.');
    if (!(projAtual() && projAtual().pasta)) throw new Error('Para virar pedido, abra o projeto no modo trabalho primeiro ("vamos trabalhar").');
    const campos = await sysCall('ideia_para_rascunho', { id: a.id });
    await sysCall('ideia_concluir', { id: a.id, estado: 'virou_pedido' });
    cfg.ideiaAtual = null; saveCfg();
    const r = await LOCAL_TOOLS.rascunho_atualizar(campos);   // mostra o rascunho (fecha a mesa)
    return { ok: true, rascunho: r.rascunho, instrucao: 'As decisões foram para o RASCUNHO DO PEDIDO (nada foi enviado). Diga em 1 frase e pergunte se falta algo antes de mandar para o Claude Code.' };
  }
  LOCAL_TOOLS.ideia_concluir = async a => {
    if (a.estado === 'virou_pedido') return virarPedido();
    const r = await concluir(a.estado === 'descartada' ? 'descartada' : 'aprovada');
    return { titulo: r.titulo, estado: r.estado, instrucao: 'Diga em 1 frase.' };
  };
  LOCAL_TOOLS.ideia_fechar = async () => { desativar(); return { fechada: true, instrucao: 'Diga em 1 frase que a ideia fica guardada na mesa para continuar depois.' }; };

  TOOL_DECLS.push(
    { name: 'ideia_abrir', description: 'MESA DE IDEIAS: abre (ou retoma pelo nome) uma ideia para DEBATER com o usuário — ele quer discutir, avaliar, achar falhas, "o que você acha dessa ideia", "vamos discutir uma ideia", "debate de ideias". Não manda nada para o Claude Code.',
      parameters: { type: 'OBJECT', properties: { titulo: { type: 'STRING', description: 'Nome curto da ideia' }, descricao: { type: 'STRING', description: 'A ideia em 1-3 frases, com as palavras dele' }, projeto: { type: 'STRING', description: 'Projeto relacionado (opcional; padrão: o projeto aberto)' } }, required: ['titulo'] } },
    { name: 'ideia_anotar', description: 'MESA DE IDEIAS: anota um ponto do debate. tipo: favor (ponto forte), falha (risco/problema), resposta (contra-argumento), pergunta (algo a descobrir), decisao (os dois concordaram). autor: usuario ou nova. Para mudar a situação de uma falha: resolver=<texto ou id da falha> e como=resolvida|aceita|aberta (+ texto com o argumento).',
      parameters: { type: 'OBJECT', properties: { tipo: { type: 'STRING', enum: ['favor', 'falha', 'resposta', 'pergunta', 'decisao'] }, autor: { type: 'STRING', enum: ['usuario', 'nova'] }, texto: { type: 'STRING' }, sobre: { type: 'STRING', description: 'resposta: a falha/ponto a que responde' }, resolver: { type: 'STRING' }, como: { type: 'STRING', enum: ['resolvida', 'aceita', 'aberta'] } } } },
    { name: 'ideias_listar', description: 'MESA DE IDEIAS: mostra as ideias guardadas (em debate, aprovadas, descartadas) para escolher qual continuar.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'ideia_retomar', description: 'MESA DE IDEIAS: volta a debater uma ideia guardada.', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' }, titulo: { type: 'STRING' } } } },
    { name: 'ideia_concluir', description: 'MESA DE IDEIAS: encerra o debate da ideia atual: aprovada, descartada, ou virou_pedido (leva as decisões para o rascunho do pedido ao Claude Code; não envia).', parameters: { type: 'OBJECT', properties: { estado: { type: 'STRING', enum: ['aprovada', 'descartada', 'virou_pedido'] } }, required: ['estado'] } },
    { name: 'ideia_fechar', description: 'MESA DE IDEIAS: pausa o debate (a ideia fica guardada).', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { ideia_abrir: 'Abrindo a mesa de ideias', ideia_anotar: 'Anotando no debate', ideias_listar: 'Mesa de ideias', ideia_retomar: 'Retomando a ideia', ideia_concluir: 'Encerrando o debate', ideia_fechar: 'Pausando o debate' });

  // botões
  const erro = e => addMsg('⚠ ' + ((e && e.message) || e), 'sys');
  H.ideias_mesa = () => LOCAL_TOOLS.ideias_listar().catch(erro);
  H.ideia_retomar = d => LOCAL_TOOLS.ideia_retomar(d || {}).then(r => fala(`Voltando à ideia “${r.titulo}”.` + (r.falhas_em_aberto ? ` Ficou ${r.falhas_em_aberto === 1 ? '1 falha' : r.falhas_em_aberto + ' falhas'} em aberto.` : ''))).catch(erro);
  H.ideia_nova = () => { push({ tipo: 'lista_fechar', id: 'ideias-lista' }); window.__esperandoIdeia = Date.now(); fala('Me conta a ideia: o que é e qual problema resolve?'); };
  H.ideia_aprovar = () => concluir('aprovada').then(r => fala(`Ideia “${r.titulo}” aprovada e guardada.`)).catch(erro);
  H.ideia_descartar = () => (typeof askConfirm === 'function' ? askConfirm('Descartar essa ideia? (o debate fica guardado na lista)') : Promise.resolve(true))
    .then(ok => ok && concluir('descartada').then(r => fala(`Ideia “${r.titulo}” descartada. O debate fica guardado.`))).catch(erro);
  H.ideia_pedido = () => virarPedido().then(() => fala('Levei as decisões para o rascunho do pedido. Confira se falta algo antes de mandar para o Claude.')).catch(erro);

  // regras do debate para a IA
  const REGRAS = 'Aqui você é PARCEIRA DE DEBATE, não secretária nem bajuladora:' +
    ' 1) Seja honesta: em cada proposta dele, diga o que é bom e aponte a falha ou risco MAIS importante (custo, complexidade, quem vai usar de verdade, segurança/privacidade, manutenção, uma alternativa mais simples que já existe), de forma concreta. No máximo 2 pontos por vez; fale como conversa, curto.' +
    ' 2) Não concorde só para agradar. Se ele rebater com um bom argumento, admita e marque a falha como resolvida (ideia_anotar com resolver e como="resolvida"); se o argumento não resolve, explique por quê. Se ele decidir conviver com o problema, como="aceita".' +
    ' 3) Quando ELE apontar falha numa sugestão SUA, avalie de verdade: reconheça se ele tiver razão (anote como falha, autor usuario) ou defenda com argumento.' +
    ' 4) Anote cada ponto com ideia_anotar (tipo e autor certos). "decisao" só quando os dois concordarem. Perguntas que dependem de informação que ninguém tem → tipo pergunta.' +
    ' 5) Daqui não se manda nada para o Claude Code. Quando não houver falha importante em aberto, sugira aprovar ou virar pedido (ideia_concluir).';
  window.__regrasDebate = REGRAS;
  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function (...a) {
      let s = _b.apply(this, a);
      s += '\nMESA DE IDEIAS: quando ele quiser discutir/avaliar uma ideia de projeto ("o que você acha de…", "vamos debater uma ideia", "aba de ideias") → ideia_abrir; ver as guardadas → ideias_listar. Com um debate aberto, siga as REGRAS DO DEBATE que vêm no resultado de ideia_abrir/ideia_retomar.';
      if (window.__esperandoIdeia && Date.now() - window.__esperandoIdeia < 10 * 60000) s += ' Ele acabou de pedir para abrir uma ideia nova: quando contar a ideia, chame ideia_abrir.';
      const i = ativa();
      if (i) s += `\nDEBATE ATIVO na mesa de ideias: "${i.titulo}". ` + REGRAS;
      return s;
    };
  }
  // a mesa não fica presa: sair do modo trabalho pausa o debate
  const _s = LOCAL_TOOLS.sair_modo_trabalho;
  if (_s) LOCAL_TOOLS.sair_modo_trabalho = async () => { if (ativa()) desativar(); return _s(); };
})();
