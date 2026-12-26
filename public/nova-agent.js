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
    h.textContent = (plan.fim ? (plan.pausada ? '⏸ Tarefa pausada (cota da IA)' : plan.cancelado ? '⏹ Tarefa interrompida' : '✅ Tarefa concluída') : '🧭 Executando tarefa') + ` · ${done}/${plan.etapas.length}`;
    const o = document.createElement('div'); o.className = 'apObj'; o.textContent = plan.objetivo;
    chatEl.append(h, o);
    plan.etapas.forEach((e, i) => {
      const r = document.createElement('div'); r.className = 'apStep ' + e.estado;
      const ic = document.createElement('span'); ic.className = 'apIc'; ic.textContent = ST[e.estado] || '○';
      const tx = document.createElement('span'); tx.textContent = `${i + 1}. ${e.texto}` + (e.resultado ? ` — ${e.resultado}` : '');
      if (e.criterio && e.estado !== 'ok') tx.title = 'Pronto quando: ' + e.criterio;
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
      replanos: p.replanos || 0, retomar_em: p.retomar_em, status: p.pausada ? 'pausada' : p.fim ? (p.cancelado ? 'interrompida' : (p.etapas.some(e => e.estado === 'ok') || !p.etapas.some(e => e.estado === 'erro') ? 'concluida' : 'falhou')) : 'rodando',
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
    // APRENDER: tarefa terminada (não cancelada) vira "receita" para as próximas parecidas
    if (!cancelado && !plan.pausada && typeof DESK !== 'undefined' && DESK) {
      const p = plan, deuCerto = p.etapas.every(e => e.estado === 'ok');
      if(deuCerto && p.etapas.length)window.novaPresenca?.concluida();
      sysCall('receita_salvar', { pedido: p.pedido, objetivo: p.objetivo, etapas: p.etapas, acoes: p.acoes || [], deu_certo: deuCerto }).then(r => {
        if (r && r.sugerir_habilidade) setTimeout(() => addMsg(`💡 Já fiz "${p.objetivo}" algumas vezes. Quer que eu transforme isso numa habilidade? É só dizer "cria uma habilidade disso" e eu faço com as etapas que funcionaram.`, 'sys'), 1500);
      }).catch(() => {});
    }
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
    const crit = Array.isArray(a.pronto_quando) ? a.pronto_quando : [];
    plan = { id: 'plan' + Date.now().toString(36), pedido: String(window.__ultimoPedido || '').slice(0, 1000), acoes: [], objetivo: String(a.objetivo || 'Tarefa').slice(0, 160), etapas: etapas.map((t, i) => ({ texto: t.slice(0, 140), estado: 'pendente', criterio: crit[i] ? String(crit[i]).slice(0, 120) : undefined })), inicio: Date.now(), replanos: 0 };
    plan.etapas[0].estado = 'rodando';
    window.__agentPlan = plan; window.__agentMax = 40;
    render();
    return { ok: true, etapas: plan.etapas.length, instrucao: 'O plano está na tela. Agora execute a etapa 1 com as ferramentas; antes de chamar etapa_concluida, CONFIRA o critério de pronto da etapa (ex.: liste a pasta, leia o arquivo). Se uma etapa falhar e o objetivo ainda for possível por outro caminho, chame replanejar_tarefa só com o que falta.' };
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
    return { ok: true, faltam, proxima: next ? `${plan.etapas.indexOf(next) + 1}. ${next.texto}${next.criterio ? ' (pronto quando: ' + next.criterio + ')' : ''}` : null,
      instrucao: a.ok === false && (plan.replanos || 0) < 3 ? 'A etapa falhou. Se as próximas dependem dela, chame replanejar_tarefa com um caminho diferente para o que falta (não repita o que falhou). Se não dependem, siga.' : undefined };
  };

  // REPLANEJAR: mantém o que já foi feito e troca só as etapas que faltam (no máximo 3 vezes por tarefa)
  LOCAL_TOOLS.replanejar_tarefa = async a => {
    if (!plan) return { aviso: 'Não há tarefa em andamento; use planejar_tarefa.' };
    if ((plan.replanos || 0) >= 3) return { aviso: 'Já replanejei 3 vezes: siga com o que dá e explique o que ficou pendente no fim.' };
    const novas = (Array.isArray(a.etapas) ? a.etapas : []).map(x => String(x || '').trim()).filter(Boolean);
    if (!novas.length) throw new Error('Mande as etapas que faltam.');
    const crit = Array.isArray(a.pronto_quando) ? a.pronto_quando : [];
    const feitas = plan.etapas.filter(e => e.estado === 'ok' || e.estado === 'erro');
    plan.etapas = [...feitas, ...novas.slice(0, Math.max(1, 12 - feitas.length)).map((t, i) => ({ texto: t.slice(0, 140), estado: i ? 'pendente' : 'rodando', criterio: crit[i] ? String(crit[i]).slice(0, 120) : undefined, replanejada: true }))];
    plan.replanos = (plan.replanos || 0) + 1;
    (plan.acoes ||= []).push({ t: new Date().toISOString(), ferramenta: 'replanejar', ok: true, resumo: String(a.motivo || 'novo caminho').slice(0, 150) });
    render();
    return { ok: true, replanos: plan.replanos, proxima: `${feitas.length + 1}. ${plan.etapas[feitas.length].texto}` };
  };
  TOOL_DECLS.push({ name: 'replanejar_tarefa', description: 'Durante uma tarefa: troca as etapas que FALTAM por um caminho novo (as já feitas ficam). Use quando uma etapa falhou ou descobriu que o plano não serve.',
    parameters: { type: 'OBJECT', properties: { motivo: { type: 'STRING', description: 'Por que mudou, em poucas palavras' }, etapas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'As etapas que faltam, na ordem' }, pronto_quando: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Para cada etapa: como saber que ficou pronta (opcional)' } }, required: ['etapas'] } });
  ACTION_LABEL.replanejar_tarefa = 'Replanejando';
  TOOL_DECLS.push({ name: 'planejar_tarefa', description: 'Mostra um plano de etapas na tela antes de executar uma tarefa GRANDE (3 ou mais ações: organizar pasta, pesquisar+comparar+salvar, vários arquivos). Não use para pedidos simples.',
    parameters: { type: 'OBJECT', properties: { objetivo: { type: 'STRING', description: 'O pedido resumido em uma frase' }, etapas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'De 2 a 12 etapas curtas, na ordem' }, pronto_quando: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Para cada etapa, como conferir que ficou pronta (ex.: "a pasta Fotos tem os .jpg")' } }, required: ['objetivo', 'etapas'] } });
  TOOL_DECLS.push({ name: 'etapa_concluida', description: 'Marca uma etapa do plano como feita (ok) ou falha (ok=false), com um resultado curto. Chame depois de cada etapa.',
    parameters: { type: 'OBJECT', properties: { numero: { type: 'NUMBER' }, ok: { type: 'BOOLEAN' }, resultado: { type: 'STRING', description: 'Resultado em poucas palavras' } }, required: ['numero'] } });
  ACTION_LABEL.planejar_tarefa = 'Planejando'; ACTION_LABEL.etapa_concluida = 'Etapa concluída';

  /* ---------- visão de verdade na tela e tarefas autônomas (executam no app; confirmações vão para o robô) ---------- */
  const N_ = { type: 'NUMBER' }, S_ = d => ({ type: 'STRING', description: d });
  TOOL_DECLS.push(
    { name: 'tela_ler', description: 'Lê a janela da frente de QUALQUER programa: lista NUMERADA de botões, campos, menus, abas e textos (pelo Windows, sem chutar coordenadas). Use antes de clicar/digitar em programas.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'tela_clicar_item', description: 'Clica num item da última tela_ler pelo número. Ações que não se desfazem pedem o sim dele no robô sozinhas.', parameters: { type: 'OBJECT', properties: { n: N_, modo: S_('simples | duplo | direito') }, required: ['n'] } },
    { name: 'tela_digitar_item', description: 'Escreve num campo da última tela_ler pelo número (nunca em campo de senha). enter=true aperta Enter no fim.', parameters: { type: 'OBJECT', properties: { n: N_, texto: S_('o texto'), enter: { type: 'BOOLEAN' } }, required: ['n', 'texto'] } },
    { name: 'tela_teclas', description: 'Aperta teclas na janela da frente: "ctrl+s", "alt+tab", "tab tab enter".', parameters: { type: 'OBJECT', properties: { teclas: S_('combinação') }, required: ['teclas'] } },
    { name: 'tela_foto_marcada', description: 'Foto da janela da frente com as áreas NUMERADAS desenhadas (para programas que quase não informam elementos). Use os números com tela_clicar_item.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'tela_entender', description: 'Entende o que está acontecendo na tela (erros, avisos, se algo terminou) e responde à pergunta.', parameters: { type: 'OBJECT', properties: { pergunta: S_('o que ele quer saber') } } },
    { name:'operador_iniciar', description:'Prioridade para criar playlists no Spotify (artista, estilo, show, turnê, álbum ou momento), planilhas, organizar a agenda, aprender uma tarefa que ele vai mostrar no PC ("aprende isso"), repetir uma já ensinada ou tarefas com o Modo Operador. Aceita vários pedidos numa frase. Encaminhe o pedido completo uma vez. O painel mostra a execução.', parameters:{type:'OBJECT',properties:{pedido:S_('Pedido original completo')},required:['pedido']} },
    { name: 'tarefa_autonoma', description: 'Executa SOZINHA uma tarefa longa no PC (vários programas/etapas): planeja, faz, confere cada etapa, tenta alternativas e para se travar. Ele acompanha e pausa pelo robô.', parameters: { type: 'OBJECT', properties: { objetivo: S_('a tarefa completa, com todos os detalhes que ele disse') }, required: ['objetivo'] } },
    { name: 'tarefa_status', description: 'Como está a tarefa autônoma.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'tarefa_pausar', description: 'Pausa a tarefa autônoma.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'tarefa_continuar', description: 'Continua a tarefa autônoma de onde parou (com a resposta dele, se ela perguntou algo).', parameters: { type: 'OBJECT', properties: { resposta: S_('resposta, se houver') } } },
    { name: 'tarefa_cancelar', description: 'Cancela a tarefa autônoma.', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { tela_ler: 'Lendo a tela', tela_clicar_item: 'Clicando', tela_digitar_item: 'Escrevendo', tela_teclas: 'Apertando teclas', tela_foto_marcada: 'Olhando a tela', tela_entender: 'Entendendo a tela', tarefa_autonoma: 'Começando a tarefa', tarefa_status: 'Vendo a tarefa', tarefa_pausar: 'Pausando', tarefa_continuar: 'Continuando', tarefa_cancelar: 'Cancelando' });
  if (typeof buildSystemPrompt === 'function') { const antes = buildSystemPrompt; buildSystemPrompt = function (...a) { return antes.apply(this, a) +
    '\nVISÃO E TAREFAS NO PC: para mexer em programas (não sites), use tela_ler e depois tela_clicar_item / tela_digitar_item pelos NÚMEROS, relendo a tela depois de agir (prefira isso a ver_tela + clicar_tela, que chutam coordenadas). Se a lista vier quase vazia, use tela_foto_marcada. Para "o que está acontecendo na tela", tela_entender. Pedidos LONGOS com várias etapas em programas ("abre o Excel, cria…, salva…"): tarefa_autonoma (ela faz sozinha e ele acompanha no robô).'; }; }

  // instruções extras enquanto há um plano em andamento (o laço de ferramentas usa isto)
  window.novaAgentPrompt = () => {
    if (!plan) return '';
    return `\nMODO TAREFA EM ANDAMENTO. Objetivo: ${plan.objetivo}\nEtapas:\n` + plan.etapas.map((e, i) => `${i + 1}. [${e.estado}] ${e.texto}${e.criterio && e.estado !== 'ok' ? ' (pronto quando: ' + e.criterio + ')' : ''}${e.resultado ? ' → ' + e.resultado : ''}`).join('\n') + (plan.replanos ? `\n(Plano refeito ${plan.replanos}x; restam ${3 - plan.replanos} replanejamentos.)` : '') +
      `\nContinue pela etapa marcada [rodando]. Regras: use as ferramentas para fazer de verdade (nunca finja); confira o resultado quando fizer sentido (ex.: liste a pasta depois de mover); se uma etapa falhar, tente outro caminho UMA vez, senão marque ok=false e siga; chame etapa_concluida ao terminar cada etapa; não fale com o usuário até o fim, exceto para pedir algo indispensável. No final, responda em até 4 frases: o que foi feito, onde ficou (caminhos) e o que ficou pendente.`;
  };

  // quando o laço termina (resposta final, erro ou limite), fecha o plano
  const _ra = runAgent;
  const cotaErr = e => /HTTP 429|sem cota|quota|exceeded|resource.?exhausted|limite grátis/i.test((e && e.message) || '');
  runAgent = async function (...args) {
    let out;
    try { out = await _ra.apply(this, args); return out; }
    catch (e) {
      // PAUSA PELA COTA: tarefa com plano no meio e a cota grátis acabou por mais tempo → salva e retoma sozinha depois
      if (plan && !plan.fim && cotaErr(e) && typeof DESK !== 'undefined' && DESK) {
        const p = plan; p.pausada = true; p.fim = true;
        p.etapas.forEach(x => { if (x.estado === 'rodando') x.estado = 'pendente'; });
        render(); salvar(true); await new Promise(r => setTimeout(r, 600));
        plan = null; chatEl = null; window.__agentPlan = null;
        try { const r = await sysCall('tarefa_pausar_cota', { id: p.id, espera_ms: e.esperaMs > 0 ? e.esperaMs : 0, motivo: String(e.message).slice(0, 160) }); p.retomar_em = r.retomar_em; out = r.mensagem.replace(/^⏸\s*/, ''); return out; }
        catch (_) { throw e; }
      }
      throw e;
    }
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
  // a cota liberou: o programa manda retomar a tarefa pausada (ele já tinha pedido a tarefa; não pergunta de novo)
  window.__novaCmdHandlers.tarefa_retomar = async d => {
    if (plan || window.NovaLocked) return;
    let t; try { t = await sysCall('tarefa_agente_ver', { id: d && d.id }); } catch (_) { return; }
    if (!t || t.status !== 'pausada') return;
    // a cota liberou: esquece os bloqueios de modelo que vieram do limite
    try { const st = window.novaGroq && window.novaGroq.state; if (st) { st.offUntil = 0; st.modelOff = {}; st.geminiOffUntil = 0; } } catch (_) {}
    retomar = null; sysCall('tarefa_agente_marcar', { id: t.id, status: 'interrompida' }).catch(() => {});
    const etapas = (t.etapas || []).map((e, i) => `${i + 1}. [${e.estado}] ${e.texto}${e.resultado ? ' → ' + e.resultado : ''}`).join('\n');
    window.__mostrarComo = `▶ Retomando: ${t.objetivo}`;
    window.__tarefaRetomada = t.id;
    addMsg(`▶ A cota da IA liberou: retomando "${t.objetivo}" de onde parei.`, 'sys');
    return _pi2.call(window, `Retome a tarefa que foi PAUSADA pela cota da IA. Pedido original: "${t.pedido || t.objetivo}". Situação das etapas:\n${etapas}\nAções já executadas: ${(t.acoes || []).slice(-12).map(a => a.ferramenta + (a.ok ? ' ✓' : ' ✗')).join(', ') || 'nenhuma'}.\nConfira o estado atual antes de refazer algo (a tela e os arquivos podem ter mudado; o que está ✓ já foi feito), chame planejar_tarefa só com o que falta e continue.`);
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
