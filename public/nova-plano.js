/* NOVA — entender melhor o contexto e planejar tarefas maiores (na NOVA completa):
   • CONTEXTO VIVO: antes de cada pedido, um resumo curto da situação (o que estava aberto, lembretes/tarefas/agenda
     de hoje, foco, objetivos, tarefa pausada e "receitas" de tarefas parecidas que já deram certo).
   • CONVERSA LONGA: a parte antiga da conversa vira um resumo, para ela não perder o fio.
   • OBJETIVOS de vários dias (marcos com prazo; aviso de manhã) e controle da tarefa pausada pela cota. */
(function () {
  if (typeof sysCall !== 'function' || typeof DESK === 'undefined' || !DESK || typeof TOOL_DECLS === 'undefined') return;
  const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
  const res = r => (r && r.result !== undefined ? r.result : r) || {};

  /* ---------- contexto vivo ---------- */
  window.NOVA_CTX = '';
  const _ask = askAI;
  askAI = async function (text, ...rest) {
    window.NOVA_CTX = '';
    if (cfg.contextoVivo !== false && !window.NovaLocked) {
      try { const r = res(await timeout(sysCall('contexto_vivo', { pedido: String(text || '').slice(0, 400) }), 1500)); window.NOVA_CTX = r.texto || ''; } catch (_) {}
    }
    try { return await _ask.call(this, text, ...rest); }
    finally { window.NOVA_CTX = ''; resumirConversaSePreciso(); }
  };
  const _bsp = buildSystemPrompt;
  buildSystemPrompt = function (...a) {
    let s = _bsp.apply(this, a);
    if (window.__resumoConversa) s += `\nRESUMO DO COMEÇO DESTA CONVERSA (o que já foi falado/feito; use para entender "aquilo", "o de antes", "continua"):\n${window.__resumoConversa}\n`;
    if (window.NOVA_CTX) s += `\nCONTEXTO AGORA (só para entender melhor o pedido; não recite isto, use se ajudar):\n${window.NOVA_CTX}\n`;
    return s + '\nOBJETIVOS DE VÁRIOS DIAS: para metas grandes ("organizar a mudança", "preparar o lançamento", "estudar para a prova até março") use objetivo_criar com 3 a 10 marcos (com prazo quando ele disser). "Como está o objetivo X" → objetivo_ver; "fiz/terminei tal parte" → objetivo_marco; "vamos continuar o objetivo X" → objetivo_ver e trabalhe no PRÓXIMO marco (se ele exigir várias ações, use planejar_tarefa). Não confunda com projeto_* (projetos de código).' +
      '\nPLANOS: ao chamar planejar_tarefa, mande também pronto_quando (como conferir cada etapa). Se o CONTEXTO trouxer uma tarefa parecida que já fez, parta das etapas que deram certo e evite o que deu problema.' +
      '\nTAREFA PAUSADA PELA COTA: ela retoma sozinha na hora marcada; "retoma agora" → tarefa_retomar_agora.';
  };

  /* ---------- conversa longa: a parte antiga vira resumo ---------- */
  window.__resumoConversa = '';
  let resumindo = false;
  async function resumirConversaSePreciso() {
    try {
      if (resumindo || typeof history === 'undefined' || !Array.isArray(history) || history.length < 16 || window.__agentPlan || !window.novaInternal) return;
      resumindo = true;
      const velhas = history.slice(0, history.length - 8);
      const txt = velhas.map(c => (c.role === 'user' ? 'Ele: ' : 'NOVA: ') + (c.parts || []).map(p => p.text || (p.functionCall ? `[usou ${p.functionCall.name}]` : '')).join(' ')).join('\n').slice(0, 9000);
      if (!txt.trim()) return;
      const r = await window.novaInternal('Você resume conversas para dar contexto a um assistente. Em português, no máximo 8 linhas curtas: assuntos, pedidos feitos, decisões, nomes/arquivos/valores citados e o que ficou pendente. Sem inventar.',
        [{ role: 'user', parts: [{ text: (window.__resumoConversa ? 'RESUMO ANTERIOR:\n' + window.__resumoConversa + '\n\n' : '') + 'CONVERSA:\n' + txt }] }]);
      const out = (Array.isArray(r) ? r.map(p => p.text || '').join('') : String(r || '')).trim();
      if (out && history.length >= 16) { window.__resumoConversa = out.slice(0, 1500); history.splice(0, velhas.length); while (history.length && history[0].role !== 'user') history.shift(); }
    } catch (_) {} finally { resumindo = false; }
  }
  // limpar a conversa limpa o resumo também
  const bc = document.getElementById('btnClear'); if (bc) bc.addEventListener('click', () => { window.__resumoConversa = ''; });

  /* ---------- objetivos e tarefa pausada ---------- */
  const S = d => ({ type: 'STRING', description: d });
  const MARCOS = { type: 'ARRAY', items: { type: 'OBJECT', properties: { texto: S('o marco (etapa grande)'), prazo: S('AAAA-MM-DD (opcional)') }, required: ['texto'] }, description: 'De 2 a 10 marcos, na ordem' };
  TOOL_DECLS.push(
    { name: 'objetivo_criar', description: 'Cria um OBJETIVO de vários dias (meta grande) com marcos e prazos. Todo dia de manhã a NOVA avisa o que é para hoje e o que atrasou.', parameters: { type: 'OBJECT', properties: { nome: S('nome curto'), objetivo: S('o que ele quer alcançar'), prazo: S('AAAA-MM-DD final (opcional)'), marcos: MARCOS }, required: ['nome', 'marcos'] } },
    { name: 'objetivo_ver', description: 'Mostra um objetivo: marcos feitos, próximo, atrasados e notas.', parameters: { type: 'OBJECT', properties: { nome: S('nome do objetivo (opcional se só houver um)') } } },
    { name: 'objetivos_listar', description: 'Lista os objetivos em andamento.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'objetivo_marco', description: 'Marca um marco do objetivo como feito (ou desfeito), muda o prazo ou anota. Sem dizer o marco, usa o próximo.', parameters: { type: 'OBJECT', properties: { nome: S('objetivo'), marco: S('número ou texto do marco'), feito: { type: 'BOOLEAN' }, prazo: S('AAAA-MM-DD'), nota: S('anotação curta') } } },
    { name: 'objetivo_editar', description: 'Adiciona marcos, anota progresso, muda prazo ou nome de um objetivo.', parameters: { type: 'OBJECT', properties: { nome: S('objetivo'), adicionar_marcos: MARCOS, nota: S('anotação'), prazo: S('AAAA-MM-DD'), novo_nome: S('novo nome') } } },
    { name: 'objetivo_arquivar', description: 'Arquiva um objetivo (concluído ou desistiu).', parameters: { type: 'OBJECT', properties: { nome: S('objetivo') }, required: ['nome'] } },
    { name: 'receitas_ver', description: 'Mostra como ela já fez tarefas parecidas antes (o que funcionou e o que evitar).', parameters: { type: 'OBJECT', properties: { texto: S('assunto (opcional)') } } },
    { name: 'tarefa_retomar_agora', description: 'Retoma agora a tarefa que foi pausada pela cota da IA (sem esperar o horário).', parameters: { type: 'OBJECT', properties: {} } });
  /* ---------- janela do Claude (claude.ai com o visual da NOVA) ---------- */
  TOOL_DECLS.push({ name: 'claude_janela', description: 'Abre (ou fecha) o site do Claude (claude.ai, com a conta dele) numa janela da NOVA no meio da tela. Com texto: abre uma conversa nova com o texto já escrito para ELE conferir e enviar. Não é o Claude Code (para programar use claude_programar).',
    parameters: { type: 'OBJECT', properties: { acao: { type: 'STRING', description: 'abrir (padrão) | fechar' }, texto: S('pergunta para já deixar escrita (opcional)') } } });
  ACTION_LABEL.claude_janela = 'Abrindo o Claude';
  TOOL_DECLS.push({ name: 'barra_tarefas_config', description: 'Liga/desliga: esconder automaticamente a barra de tarefas do Windows enquanto a NOVA completa está aberta (volta como era ao fechar).', parameters: { type: 'OBJECT', properties: { ligado: { type: 'BOOLEAN' } }, required: ['ligado'] } });
  ACTION_LABEL.barra_tarefas_config = 'Ajustando a barra de tarefas';
  // atalhos diretos (sem depender da IA): "abre o Claude", "fecha o Claude", "pergunta pro Claude: …"
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim();
    if (!window.NovaLocked && !/\bclaude\s+code\b/i.test(t)) {
      const fala = m => { try { (window.announce || reply)(m); } catch (_) { addMsg(m, 'bot'); } };
      const perg = t.match(/^(?:nova[,\s]+)?(?:pergunt[ae]|manda|mande|envia|envie)(?:\s+isso)?\s+(?:pro|pra o|para o|ao)\s+claude\s*[:,]?\s+(.{3,})$/i);
      if (perg) { addMsg(t, 'user'); try { await sysCall('claude_janela', { texto: perg[1] }); return fala('Abri o Claude com a sua pergunta escrita. É só conferir e enviar; se não aparecer, cole com Ctrl+V.'); } catch (e) { return fala('Não consegui abrir o Claude: ' + e.message); } }
      if (/^(?:nova[,\s]+)?(?:abre|abrir|abra|mostra|mostrar|chama|chamar|quero usar|usar)\s+(?:o\s+)?claude(?:\s+ai|\.ai)?\s*[.!]*$/i.test(t)) { addMsg(t, 'user'); try { await sysCall('claude_janela', {}); return fala('Pronto, o Claude está aberto no meio da tela. Dá para arrastar e redimensionar.'); } catch (e) { return fala('Não consegui abrir o Claude: ' + e.message); } }
      if (/^(?:nova[,\s]+)?(?:fecha|fechar|feche|esconde|esconder)\s+(?:o\s+)?claude\s*[.!]*$/i.test(t)) { addMsg(t, 'user'); try { await sysCall('claude_janela', { acao: 'fechar' }); return fala('Fechei o Claude. A conversa continua lá para a próxima vez.'); } catch (e) { return fala('Não consegui: ' + e.message); } }
    }
    return _pi.call(this, raw, ...rest);
  };
  Object.assign(ACTION_LABEL, { objetivo_criar: 'Criando o objetivo', objetivo_ver: 'Vendo o objetivo', objetivos_listar: 'Vendo os objetivos', objetivo_marco: 'Atualizando o objetivo', objetivo_editar: 'Atualizando o objetivo', objetivo_arquivar: 'Arquivando o objetivo', receitas_ver: 'Lembrando como fiz antes', tarefa_retomar_agora: 'Retomando a tarefa' });
})();
