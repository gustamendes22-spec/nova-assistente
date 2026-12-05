/* NOVA — dia a dia: revisão semanal, rotinas "vou dormir/cheguei", papéis com vencimento, assinaturas, modo pressa
   e "o que a NOVA fez hoje". O trabalho está em src/dia-a-dia.js (tudo local, sem IA nem serviço pago). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof TOOL_DECLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const brl = v => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const br = d => String(d || '').split('-').reverse().join('/');
  const O = (props, req) => ({ type: 'OBJECT', properties: props || {}, ...(req ? { required: req } : {}) });

  /* ---------------- revisão semanal ---------------- */
  LOCAL_TOOLS.revisao_semanal = async a => {
    const r = await sysCall('revisao_semanal', a || {});
    const lista = l => l.length ? l.map(x => '- ' + x).join('\n') : '- (nada por aqui)';
    const md = `## O que foi bem\n${lista(r.foi_bem)}\n\n## O que escorregou\n${lista(r.escorregou)}\n\n## Dinheiro\n` +
      `- Gastos: **${brl(r.gastos.total)}** em ${r.gastos.lancamentos} lançamento(s)` + (r.gastos.categorias[0] ? ` · maior: ${r.gastos.categorias[0].categoria} (${brl(r.gastos.categorias[0].valor)})` : '') +
      (r.proximas_cobrancas.length ? '\n- Cobranças nos próximos 7 dias: ' + r.proximas_cobrancas.map(c => `${c.nome} ${brl(c.valor)} (${br(c.quando).slice(0, 5)})`).join(', ') : '') +
      `\n\n## Meta para a próxima semana\n${r.meta_sugerida}`;
    push({ tipo: 'relatorio', id: 'revisao-semanal', icone: '🗓', rotulo: '◈ REVISÃO DA SEMANA', titulo: `${br(r.semana.de).slice(0, 5)} a ${br(r.semana.ate).slice(0, 5)}`, sub: `${r.foco_minutos} min de foco · ${r.tarefas.concluidas} tarefa(s) feita(s)`, texto: md });
    return { ...r, instrucao: 'A revisão está na tela. Diga em 2 frases o principal (um ponto bom, um que escorregou) e a meta sugerida.' };
  };

  /* ---------------- rotinas de modo ---------------- */
  LOCAL_TOOLS.rotina_modo_criar = a => sysCall('rotina_modo_criar', a || {});

  /* ---------------- papéis pessoais ---------------- */
  LOCAL_TOOLS.papeis_guardar = a => sysCall('papeis_guardar', a || {});
  LOCAL_TOOLS.papeis_buscar = a => sysCall('papeis_buscar', a || {});
  LOCAL_TOOLS.papeis_vencimentos = async a => {
    const r = await sysCall('papeis_vencimentos', a || {});
    push({ tipo: 'lista', id: 'papeis-venc', icone: '🗂', rotulo: '◈ PAPÉIS', titulo: r.proximos.length ? `${r.proximos.length} vencendo em breve` : 'Nada vencendo em breve', sub: r.vencidos.length ? `${r.vencidos.length} já vencido(s)` : '',
      itens: [...r.proximos.map(p => ({ n: p.falta_dias + 'd', titulo: p.titulo, sub: `${p.tipo} · vence ${br(p.vencimento)}` })), ...r.vencidos.map(p => ({ n: '!', titulo: p.titulo, sub: `${p.tipo} · venceu ${br(p.vencimento)}` }))] });
    return { ...r, instrucao: 'A lista está na tela. Diga em 1 frase o que vence primeiro.' };
  };

  /* ---------------- assinaturas ---------------- */
  LOCAL_TOOLS.assinaturas_detectar = a => sysCall('assinaturas_detectar', a || {});
  LOCAL_TOOLS.assinatura_confirmar = a => sysCall('assinatura_confirmar', a || {});
  LOCAL_TOOLS.assinatura_remover = a => sysCall('assinatura_remover', a || {});
  LOCAL_TOOLS.assinaturas_ver = async a => {
    const r = await sysCall('assinaturas_ver', a || {});
    push({ tipo: 'lista', id: 'assinaturas', icone: '🔁', rotulo: '◈ ASSINATURAS', titulo: `${brl(r.total_mensal)} por mês`, sub: r.com_aumento.length ? 'Subiu de preço: ' + r.com_aumento.join(', ') : `${r.assinaturas.length} acompanhada(s)`,
      itens: r.assinaturas.map(s => ({ n: String(s.dia_do_mes), titulo: `${s.nome} — ${brl(s.valor)}`, sub: (s.proxima ? 'próxima ' + br(s.proxima) : '') + (s.aumento ? ` · ⚠ agora ${brl(s.aumento.para)}` : '') })) });
    return { ...r, instrucao: 'A lista está na tela. Diga em 1 frase o total e se algo subiu ou cobra em breve.' };
  };

  /* ---------------- modo pressa ---------------- */
  window.__pressa = false;
  sysCall('modo_pressa', {}).then(r => { window.__pressa = !!(r && r.ligado); }).catch(() => {});
  LOCAL_TOOLS.modo_pressa = async a => { const r = await sysCall('modo_pressa', a || {}); window.__pressa = !!r.ligado; return { ...r, instrucao: r.ligado ? 'Confirme em 3 palavras.' : 'Confirme em 3 palavras que voltou ao normal.' }; };
  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function () { return _b.apply(this, arguments) + (window.__pressa ? '\nMODO PRESSA LIGADO: responda em UMA frase curta, sem introdução, sem lista e sem oferecer mais nada. Só pergunte se for impossível agir sem a resposta.' : ''); };
  }

  /* ---------------- o que a NOVA fez hoje ---------------- */
  H.nova_hoje_desfazer = () => sysCall('desfazer_ultima', {}).then(r => addMsg(r.desfeito ? '↶ Desfeito: ' + r.o_que : '↶ ' + (r.motivo || 'Nada para desfazer.'), 'sys')).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  LOCAL_TOOLS.nova_hoje = async a => {
    const r = await sysCall('nova_hoje', a || {});
    push({ tipo: 'lista', id: 'nova-hoje', icone: '📋', rotulo: '◈ O QUE EU FIZ', titulo: r.total ? `${r.total} ação(ões) em ${br(r.dia).slice(0, 5)}` : 'Nada registrado nesse dia', sub: r.falhas ? `${r.falhas} falharam` : 'sem falhas',
      itens: r.por_acao.slice(0, 12).map(x => ({ n: x.vezes + '×', titulo: x.acao.replace(/_/g, ' '), sub: (x.falhas ? `${x.falhas} falha(s) · ` : '') + 'última às ' + x.ultima })),
      botoes: r.desfazer.length ? [{ rotulo: '↶ Desfazer: ' + r.desfazer[0].o_que.slice(0, 28), cmd: 'nova_hoje_desfazer' }] : [], duracao: 2 * 60000 });
    return { ...r, instrucao: 'O painel está na tela. Diga em 1-2 frases o que mais fez e se algo falhou.' };
  };

  TOOL_DECLS.push(
    { name: 'revisao_semanal', description: 'REVISÃO DA SEMANA: junta gastos, hábitos, tarefas e foco de segunda a domingo e sugere uma meta ("como foi minha semana?", "revisão semanal", "semana passada": semanas_atras=1).', parameters: O({ semanas_atras: { type: 'INTEGER', description: '0 = esta semana, 1 = a passada' } }) },
    { name: 'rotina_modo_criar', description: 'ROTINA DE MODO: cria o comando "vou dormir" (mostra as tarefas e para a música) ou "cheguei em casa". Pode trocar a frase.', parameters: O({ modo: { type: 'STRING', enum: ['dormir', 'cheguei'] }, frase: { type: 'STRING', description: 'frase que dispara; opcional' } }) },
    { name: 'papeis_guardar', description: 'PAPÉIS: guarda uma CÓPIA de um documento pessoal (IPTU, contrato, comprovante) organizada por ano e tipo, com data de vencimento e lembrete. O original não é mexido.', parameters: O({ caminho: { type: 'STRING' }, tipo: { type: 'STRING', description: 'ex.: IPTU, Contrato, Comprovante, Saúde' }, titulo: { type: 'STRING' }, vencimento: { type: 'STRING', description: 'AAAA-MM-DD, se tiver' }, lembrar_dias_antes: { type: 'INTEGER' }, ano: { type: 'STRING' } }, ['caminho']) },
    { name: 'papeis_buscar', description: 'PAPÉIS: acha um documento pessoal guardado ("cadê meu comprovante de 2025?", "contrato do aluguel").', parameters: O({ texto: { type: 'STRING' }, tipo: { type: 'STRING' }, ano: { type: 'STRING' } }) },
    { name: 'papeis_vencimentos', description: 'PAPÉIS: o que vence nos próximos dias e o que já venceu ("o que vence este mês?").', parameters: O({ dias: { type: 'INTEGER' } }) },
    { name: 'assinaturas_detectar', description: 'ASSINATURAS: procura nos gastos anotados cobranças que se repetem todo mês (streaming, plano, mensalidade).', parameters: O() },
    { name: 'assinatura_confirmar', description: 'ASSINATURAS: passa a acompanhar uma cobrança mensal (avisa de aumento e de cobrança próxima).', parameters: O({ nome: { type: 'STRING' }, valor: { type: 'NUMBER' }, dia_do_mes: { type: 'INTEGER' } }, ['nome']) },
    { name: 'assinatura_remover', description: 'ASSINATURAS: para de acompanhar uma assinatura.', parameters: O({ nome: { type: 'STRING' } }, ['nome']) },
    { name: 'assinaturas_ver', description: 'ASSINATURAS: lista as acompanhadas, total por mês, próximas cobranças e aumentos de preço ("quanto pago de assinatura?").', parameters: O({ dias: { type: 'INTEGER' } }) },
    { name: 'modo_pressa', description: 'MODO PRESSA: respostas de uma frase só. ligado=true liga, false desliga, sem nada só consulta ("estou com pressa", "volta ao normal").', parameters: O({ ligado: { type: 'BOOLEAN' } }) },
    { name: 'nova_hoje', description: 'PAINEL: o que a NOVA fez hoje (ações do registro, falhas) com botão de desfazer ("o que você fez hoje?", "o que fez ontem": dia=AAAA-MM-DD).', parameters: O({ dia: { type: 'STRING', description: 'AAAA-MM-DD; vazio = hoje' } }) });
  if (typeof ACTION_LABEL !== 'undefined') Object.assign(ACTION_LABEL, { revisao_semanal: 'Revendo a semana', rotina_modo_criar: 'Criando a rotina', papeis_guardar: 'Guardando o papel', papeis_buscar: 'Procurando o papel', papeis_vencimentos: 'Vendo vencimentos', assinaturas_detectar: 'Procurando assinaturas', assinatura_confirmar: 'Anotando a assinatura', assinatura_remover: 'Removendo a assinatura', assinaturas_ver: 'Vendo assinaturas', modo_pressa: 'Ajustando o modo pressa', nova_hoje: 'Montando o painel' });
})();
