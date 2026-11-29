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
    salvar();
    // no HUD (canto da tela, aparece mesmo com a NOVA escondida)
    push({ id: plan.id, tipo: 'plano', objetivo: plan.objetivo, fim: !!plan.fim, cancelado: !!plan.cancelado, etapas: plan.etapas.map(e => ({ texto: e.texto, estado: e.estado })) });
  }

  // histórico/retomada: guarda o plano no app (sobrevive a reiniciar)
  let saveT = null;
  function salvar(imediato) {
    if (typeof DESK === 'undefined' || !DESK || !plan) return;
    const p = plan;
    const row = { id: p.id, pedido: p.pedido, objetivo: p.objetivo, inicio: new Date(p.inicio).toISOString(), ia: window.__iaAtual || '',
      status: p.fim ? (p.cancelado ? 'interrompida' : (p.etapas.some(e => e.estado === 'ok') || !p.etapas.some(e => e.estado === 'erro') ? 'concluida' : 'falhou')) : 'rodando',
      fim: p.fim ? new Date().toISOString() : undefined, etapas: p.etapas, acoes: p.acoes || [], resposta: p.resposta };
    clearTimeout(saveT);
    const go = () => sysCall('tarefa_agente_salvar', { tarefa: row }).catch(() => {});
    if (imediato) go(); else saveT = setTimeout(go, 400);
  }
  function encerrar(cancelado) {
    if (!plan) return;
    plan.fim = true; plan.cancelado = !!cancelado;
    if (!cancelado && plan.etapas.some(e => e.estado === 'pendente' || e.estado === 'rodando') && !plan.etapas.every(e => e.estado !== 'pendente')) plan.parcial = true;
    plan.etapas.forEach(e => { if (e.estado === 'rodando') e.estado = cancelado ? 'pendente' : 'pendente'; });
    render(); salvar(true);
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
    plan = { id: 'plan' + Date.now().toString(36), pedido: String(window.__ultimoPedido || '').slice(0, 1000), acoes: [], objetivo: String(a.objetivo || 'Tarefa').slice(0, 160), etapas: etapas.map(t => ({ texto: t.slice(0, 140), estado: 'pendente' })), inicio: Date.now() };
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
    if (!faltam) { const p = plan; lastDone = p; encerrar(false); return { ok: true, faltam: 0, instrucao: 'Todas as etapas concluídas. Agora responda ao usuário com um resumo curto do que foi feito' + (p.etapas.some(x => x.estado === 'erro') ? ' e do que falhou.' : '.') }; }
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
    let out;
    try { out = await _ra.apply(this, args); return out; }
    finally {
      if (plan) { const falta = plan.etapas.some(e => e.estado === 'pendente' || e.estado === 'rodando'); plan.resposta = out; encerrar(!!window.__agentCancel || falta); }
      else if (lastDone && out) { lastDone.resposta = out; sysCall('tarefa_agente_ver', { id: lastDone.id }).then(t => sysCall('tarefa_agente_salvar', { tarefa: { ...t, resposta: String(out).slice(0, 800) } })).catch(() => {}); }
      lastDone = null; window.__agentMax = null;
    }
  };
  let lastDone = null;
  // registra cada ação feita durante a tarefa (histórico de execução)
  const _ex = executeTool;
  executeTool = async function (name, args) {
    const p = plan;
    if (!p || name === 'planejar_tarefa' || name === 'etapa_concluida') return _ex(name, args);
    try {
      const r = await _ex(name, args);
      const resumo = r && typeof r === 'object' ? (r.cancelado ? 'cancelado pelo usuário' : r.erro || r.aviso || r.salvo || r.criado || r.editado || r.movido || (r.encontrados != null ? r.encontrados + ' encontrado(s)' : '') || 'ok') : String(r || 'ok');
      (p.acoes ||= []).push({ t: new Date().toISOString(), ferramenta: name, ok: !(r && (r.cancelado || r.erro)), resumo: String(resumo).slice(0, 150) });
      salvar();
      return r;
    } catch (e) { (p.acoes ||= []).push({ t: new Date().toISOString(), ferramenta: name, ok: false, resumo: e.message.slice(0, 150) }); salvar(); throw e; }
  };
  const _ak = askAI;
  askAI = function (text, ...rest) { window.__ultimoPedido = text; return _ak.call(this, text, ...rest); };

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

  // retomar tarefa que ficou pela metade (a NOVA ou o PC reiniciou no meio)
  let retomar = null;
  async function checarPendente() {
    if (typeof DESK === 'undefined' || !DESK || window.NovaLocked) return;
    try {
      const r = await sysCall('tarefa_agente_pendente', {});
      const t = r && r.pendente; if (!t || plan) return;
      const feitas = (t.etapas || []).filter(e => e.estado === 'ok').length;
      retomar = t;
      window.announce(`Ficou uma tarefa pela metade: ${t.objetivo}. ${feitas} de ${(t.etapas || []).length} etapas prontas. Quer que eu continue de onde parei?`);
    } catch (_) {}
  }
  window.novaChecarTarefaPendente = checarPendente;
  const _pi2 = processInput;
  processInput = function (text, ...rest) {
    if (retomar) {
      const t = retomar, n = String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      if (/^(sim|pode|continua|continue|claro|bora|manda|isso|ok|quero|retoma)/.test(n)) {
        retomar = null;
        sysCall('tarefa_agente_marcar', { id: t.id, status: 'interrompida' }).catch(() => {});
        const etapas = (t.etapas || []).map((e, i) => `${i + 1}. [${e.estado}] ${e.texto}${e.resultado ? ' → ' + e.resultado : ''}`).join('\n');
        window.__mostrarComo = `${text} — retomando: ${t.objetivo}`;
        return _pi2.call(this, `Retome a tarefa que foi interrompida. Pedido original: "${t.pedido || t.objetivo}". Situação das etapas:\n${etapas}\nAções já executadas: ${(t.acoes || []).slice(-12).map(a => a.ferramenta + (a.ok ? ' ✓' : ' ✗')).join(', ') || 'nenhuma'}.\nConfira o estado atual antes de refazer algo (pode já estar feito), chame planejar_tarefa só com o que falta e continue.`, ...rest);
      }
      if (/^(nao|deixa|esquece|cancela|descarta|agora nao)/.test(n)) { retomar = null; sysCall('tarefa_agente_marcar', { id: t.id, status: 'descartada' }).catch(() => {}); addMsg('Tudo bem, descartei aquela tarefa.', 'bot'); return; }
      retomar = null; sysCall('tarefa_agente_marcar', { id: t.id, status: 'interrompida' }).catch(() => {});
    }
    return _pi2.call(this, text, ...rest);
  };
  window.addEventListener('nova-visivel', () => setTimeout(checarPendente, 12000));
  setTimeout(() => { if (window.__novaVisivel !== false) checarPendente(); }, 15000);

  // estilo do cartão no chat
  const css = document.createElement('style');
  css.textContent = `.msg.agentPlan{min-width:min(420px,90%)} .apHead{font-weight:700;letter-spacing:.04em;margin-bottom:2px}
  .apObj{opacity:.75;font-size:.9em;margin-bottom:6px} .apStep{display:flex;gap:8px;align-items:flex-start;font-size:.92em;padding:2px 0;opacity:.75}
  .apStep.rodando{opacity:1;color:rgb(var(--c123-231-255))} .apStep.ok{opacity:.9} .apStep.ok .apIc{color:#3dffa8} .apStep.erro .apIc{color:#ff5470}
  .apStep.rodando .apIc{display:inline-block;animation:apSpin 1s linear infinite} @keyframes apSpin{to{transform:rotate(360deg)}}
  .apIc{width:1em;flex:none;text-align:center;font-weight:700} .apStop{margin-top:8px;font-size:12px;padding:4px 10px;border-radius:8px;border:1px solid rgba(255,84,112,.5);background:transparent;color:#ff8da0;cursor:pointer}`;
  document.head.appendChild(css);
})();
