/* NOVA — modo agente: para pedidos grandes, a IA monta um plano visível, executa etapa por etapa,
   confere os resultados e no fim resume. As ações arriscadas continuam pedindo confirmação. */
(function () {
  if (typeof LOCAL_TOOLS === 'undefined' || typeof TOOL_DECLS === 'undefined') return;
  const push = p => (typeof DESK !== 'undefined' && DESK && cfg.popups !== false) ? sysCall('hud_popup', p).catch(() => null) : null;
  let plan = null, chatEl = null;

  const ST = { pendente: '○', rodando: '◌', ok: '✓', erro: '✗' };
  function render() {
    if (!plan) return;
    // no chat
    if (!chatEl || !chatEl.isConnected) {
      chatEl = addMsg('', 'bot');
      chatEl.classList.add('agentPlan');
    }
    const done = plan.etapas.filter(e => e.estado === 'ok' || e.estado === 'erro').length;
    chatEl.innerHTML = '';
    const h = document.createElement('div'); h.className = 'apHead';
    h.textContent = (plan.fim ? (plan.cancelado ? '⏹ Tarefa interrompida' : '✅ Tarefa concluída') : '🧭 Executando tarefa') + ` · ${done}/${plan.etapas.length}`;
    const o = document.createElement('div'); o.className = 'apObj'; o.textContent = plan.objetivo;
    chatEl.append(h, o);
    plan.etapas.forEach((e, i) => {
      const r = document.createElement('div'); r.className = 'apStep ' + e.estado;
      const ic = document.createElement('span'); ic.className = 'apIc'; ic.textContent = ST[e.estado] || '○';
      const tx = document.createElement('span'); tx.textContent = `${i + 1}. ${e.texto}` + (e.resultado ? ` — ${e.resultado}` : '');
      r.append(ic, tx); chatEl.appendChild(r);
    });
    if (!plan.fim) {
      const b = document.createElement('button'); b.className = 'apStop'; b.textContent = '⏹ Parar tarefa';
      b.onclick = () => cancelar(); chatEl.appendChild(b);
    }
    logEl.scrollTop = logEl.scrollHeight;
    // no HUD (canto da tela, aparece mesmo com a NOVA escondida)
    push({ id: plan.id, tipo: 'plano', objetivo: plan.objetivo, fim: !!plan.fim, cancelado: !!plan.cancelado, etapas: plan.etapas.map(e => ({ texto: e.texto, estado: e.estado })) });
  }

  function encerrar(cancelado) {
    if (!plan) return;
    plan.fim = true; plan.cancelado = !!cancelado;
    plan.etapas.forEach(e => { if (e.estado === 'rodando') e.estado = cancelado ? 'pendente' : 'pendente'; });
    render();
    plan = null; chatEl = null; window.__agentPlan = null;   // __agentMax só zera quando o laço terminar (falta o resumo final)
  }
  function cancelar() {
    if (!plan) return false;
    window.__agentCancel = true;
    try { speechSynthesis.cancel(); } catch (_) {}
    encerrar(true);
    return true;
  }
  window.novaCancelarTarefa = cancelar;

  LOCAL_TOOLS.planejar_tarefa = async a => {
    const etapas = (Array.isArray(a.etapas) ? a.etapas : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 12);
    if (etapas.length < 2) throw new Error('Mande pelo menos 2 etapas curtas.');
    if (plan && !plan.fim) { plan.fim = true; render(); chatEl = null; }   // replanejar
    plan = { id: 'plan' + Date.now().toString(36), objetivo: String(a.objetivo || 'Tarefa').slice(0, 160), etapas: etapas.map(t => ({ texto: t.slice(0, 140), estado: 'pendente' })), inicio: Date.now() };
    plan.etapas[0].estado = 'rodando';
    window.__agentPlan = plan; window.__agentMax = 40;
    render();
    return { ok: true, etapas: plan.etapas.length, instrucao: 'O plano está na tela. Agora execute a etapa 1 com as ferramentas; ao concluir cada etapa chame etapa_concluida.' };
  };
  LOCAL_TOOLS.etapa_concluida = async a => {
    if (!plan) return { aviso: 'Não há tarefa em andamento.' };
    const n = Math.round(Number(a.numero)) || (plan.etapas.findIndex(e => e.estado === 'rodando') + 1) || 1;
    const e = plan.etapas[n - 1];
    if (!e) throw new Error(`As etapas vão de 1 a ${plan.etapas.length}.`);
    e.estado = a.ok === false ? 'erro' : 'ok';
    if (a.resultado) e.resultado = String(a.resultado).replace(/\s+/g, ' ').slice(0, 120);
    plan.etapas.forEach(x => { if (x.estado === 'rodando') x.estado = 'pendente'; });
    const next = plan.etapas.find(x => x.estado === 'pendente');
    if (next) next.estado = 'rodando';
    const faltam = plan.etapas.filter(x => x.estado === 'pendente' || x.estado === 'rodando').length;
    render();
    if (!faltam) { const p = plan; encerrar(false); return { ok: true, faltam: 0, instrucao: 'Todas as etapas concluídas. Agora responda ao usuário com um resumo curto do que foi feito' + (p.etapas.some(x => x.estado === 'erro') ? ' e do que falhou.' : '.') }; }
    return { ok: true, faltam, proxima: next ? `${plan.etapas.indexOf(next) + 1}. ${next.texto}` : null };
  };

  TOOL_DECLS.push({ name: 'planejar_tarefa', description: 'Mostra um plano de etapas na tela antes de executar uma tarefa GRANDE (3 ou mais ações: organizar pasta, pesquisar+comparar+salvar, vários arquivos). Não use para pedidos simples.',
    parameters: { type: 'OBJECT', properties: { objetivo: { type: 'STRING', description: 'O pedido resumido em uma frase' }, etapas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'De 2 a 12 etapas curtas, na ordem' } }, required: ['objetivo', 'etapas'] } });
  TOOL_DECLS.push({ name: 'etapa_concluida', description: 'Marca uma etapa do plano como feita (ok) ou falha (ok=false), com um resultado curto. Chame depois de cada etapa.',
    parameters: { type: 'OBJECT', properties: { numero: { type: 'NUMBER' }, ok: { type: 'BOOLEAN' }, resultado: { type: 'STRING', description: 'Resultado em poucas palavras' } }, required: ['numero'] } });
  ACTION_LABEL.planejar_tarefa = 'Planejando'; ACTION_LABEL.etapa_concluida = 'Etapa concluída';

  // instruções extras enquanto há um plano em andamento (o laço de ferramentas usa isto)
  window.novaAgentPrompt = () => {
    if (!plan) return '';
    return `\nMODO TAREFA EM ANDAMENTO. Objetivo: ${plan.objetivo}\nEtapas:\n` + plan.etapas.map((e, i) => `${i + 1}. [${e.estado}] ${e.texto}${e.resultado ? ' → ' + e.resultado : ''}`).join('\n') +
      `\nContinue pela etapa marcada [rodando]. Regras: use as ferramentas para fazer de verdade (nunca finja); confira o resultado quando fizer sentido (ex.: liste a pasta depois de mover); se uma etapa falhar, tente outro caminho UMA vez, senão marque ok=false e siga; chame etapa_concluida ao terminar cada etapa; não fale com o usuário até o fim, exceto para pedir algo indispensável. No final, responda em até 4 frases: o que foi feito, onde ficou (caminhos) e o que ficou pendente.`;
  };

  // quando o laço termina (resposta final, erro ou limite), fecha o plano
  const _ra = runAgent;
  runAgent = async function (...args) {
    try { return await _ra.apply(this, args); }
    finally { if (plan) encerrar(!!window.__agentCancel); window.__agentMax = null; }
  };

  // o plano já aparece no cartão: não polui o registro
  const _la = logAction;
  logAction = function (name, ...r) { if (name === 'planejar_tarefa' || name === 'etapa_concluida') return; return _la.call(this, name, ...r); };

  // quando planejar
  const _bsp = buildSystemPrompt;
  buildSystemPrompt = function (...a) {
    return _bsp.apply(this, a) + ' TAREFAS GRANDES: se o pedido exigir 3 ou mais ações diferentes (ex.: "organiza minha pasta Downloads", "pesquisa 3 notebooks, compara e salva uma tabela"), PRIMEIRO chame planejar_tarefa com etapas curtas e depois execute todas sozinho, chamando etapa_concluida após cada uma; só fale com o usuário no fim, com um resumo. Para pedidos simples, não planeje: faça direto. Ações arriscadas continuam pedindo confirmação normalmente.';
  };

  // "para" / botão de parar também interrompem a tarefa
  const stopBtn = document.getElementById('btnStop');
  if (stopBtn) stopBtn.addEventListener('click', () => cancelar());
  window.__novaCmdHandlers = window.__novaCmdHandlers || {};
  const _pi = processInput;
  processInput = function (text, ...rest) {
    if (plan && /^\s*(nova[, ]+)?(para|pare|parar|cancela|cancelar|chega)( (a |essa )?tarefa| tudo| isso)?[.!]?\s*$/i.test(String(text || ''))) { cancelar(); addMsg('⏹ Tarefa interrompida.', 'sys'); return; }
    return _pi.call(this, text, ...rest);
  };

  // estilo do cartão no chat
  const css = document.createElement('style');
  css.textContent = `.msg.agentPlan{min-width:min(420px,90%)} .apHead{font-weight:700;letter-spacing:.04em;margin-bottom:2px}
  .apObj{opacity:.75;font-size:.9em;margin-bottom:6px} .apStep{display:flex;gap:8px;align-items:flex-start;font-size:.92em;padding:2px 0;opacity:.75}
  .apStep.rodando{opacity:1;color:#7be7ff} .apStep.ok{opacity:.9} .apStep.ok .apIc{color:#3dffa8} .apStep.erro .apIc{color:#ff5470}
  .apStep.rodando .apIc{display:inline-block;animation:apSpin 1s linear infinite} @keyframes apSpin{to{transform:rotate(360deg)}}
  .apIc{width:1em;flex:none;text-align:center;font-weight:700} .apStop{margin-top:8px;font-size:12px;padding:4px 10px;border-radius:8px;border:1px solid rgba(255,84,112,.5);background:transparent;color:#ff8da0;cursor:pointer}`;
  document.head.appendChild(css);
})();
