/* NOVA — ESPECIALISTAS (agentes da NOVA criados na conversa). Servidor: src/especialistas.js + src/habilidades.js.
   "cria um especialista que todo dia às 8h vê o preço da RTX e me avisa se baixar" → a NOVA mostra o que vai criar e
   pede o seu "sim". Depois: a frase dele executa; a agenda roda sozinha quando a NOVA está livre; o Autopilot mostra.
   Regras: roda na NOVA de sempre (Groq/Gemini grátis, nunca o Claude); limite por dia; se tiver lista de ferramentas,
   as outras ficam bloqueadas durante a execução; as confirmações de sempre continuam valendo. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof processInput !== 'function') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const Hc = (window.__novaCmdHandlers ||= {});
  const quando = iso => { if (!iso) return ''; try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  const SEMPRE = new Set(['memoria_lembrar', 'memoria_buscar', 'memoria_fontes']);   // ler a memória sempre pode
  let rodando = null, rodandoRun = null, cancelarAtual = null;
  // corrida com tempo máximo e com o botão Parar: a execução nunca fica "trabalhando" para sempre
  function comLimite(p, ms, nome) {
    return new Promise((ok, falha) => {
      const t = setTimeout(() => falha(new Error(`${nome} passou de ${Math.round(ms / 60000)} min sem terminar (a IA pode ter travado ou ficado esperando). Parei a execução.`)), ms);
      cancelarAtual = () => { clearTimeout(t); falha(new Error('Parado por você.')); };
      Promise.resolve(p).then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); falha(e); });
    });
  }
  const progEsp = etapa => { if (rodandoRun) sys('especialista_progresso', { run: rodandoRun, etapa }).catch(() => {}); };

  /* ---------- executar ---------- */
  async function executar(alvo, origem = 'manual') {
    if (rodando) { if (origem === 'manual') fala(`O especialista ${rodando} ainda está trabalhando.`); return { ocupado: true }; }
    const ini = await sys('especialista_iniciar', { ...alvo, origem });
    if (!ini.pode) { if (origem === 'manual') fala(ini.motivo); return { pode: false, motivo: ini.motivo }; }
    rodando = ini.nome; rodandoRun = ini.run;
    window.__agenteAtivo = { nome: ini.nome, ferramentas: ini.ferramentas || [], run: ini.run };
    const prompt = `Você está agindo como o ESPECIALISTA "${ini.nome}" da NOVA${ini.funcao ? ` (função: ${ini.funcao})` : ''}. Instruções escritas pelo usuário:\n"""\n${ini.instrucoes}\n"""\n` +
      (ini.ferramentas && ini.ferramentas.length ? `Ferramentas permitidas: ${ini.ferramentas.join(', ')} (as outras estão bloqueadas).\n` : '') +
      (origem === 'agendado' ? 'Esta é uma execução AGENDADA: o usuário pode não estar olhando. Faça a verificação; se não houver nada que mereça aviso, comece a resposta com "NADA A AVISAR:" e diga em uma frase o que conferiu.\n' : '') +
      'Não invente dados. Ações arriscadas continuam pedindo confirmação. Termine com um resumo de 1-2 frases do resultado.';
    const antes = typeof history !== 'undefined' ? history.length : 0;
    let ok = true, resultado = '', fontes = [];
    // MOTOR PRÓPRIO (Claude Code ou Codex, com o modelo escolhido): roda como conversa/pesquisa, sem as ferramentas da NOVA
    if (ini.motor && ini.motor !== 'nova') {
      const nomeMotor = ini.motor === 'claude' ? 'Claude Code' : 'Codex';
      try {
        progEsp(`${nomeMotor}${ini.modelo ? ' (' + ini.modelo + ')' : ''} trabalhando`);
        if (origem === 'manual') try { addMsg(`🧑‍🔧 ${ini.nome}: trabalhando no ${nomeMotor}${ini.modelo ? ' · ' + ini.modelo : ''}. Te aviso quando terminar.`, 'sys'); } catch (_) {}
        const nivelTxt = ini.nivel === 'exaustiva' ? 'Seja exaustivo: muitas buscas, compare fontes e aponte divergências.' : ini.nivel === 'profunda' ? 'Pesquise a fundo, com várias buscas e fontes diferentes.' : '';
        const pergunta = prompt.replace('Ações arriscadas continuam pedindo confirmação. ', '') + `\nData de hoje: ${new Date().toLocaleDateString('pt-BR')}. ${nivelTxt}${ini.fontes ? ' Fontes prioritárias: ' + ini.fontes + '.' : ''}` +
          '\nVocê NÃO tem acesso ao PC do usuário nem às ferramentas da NOVA: se a tarefa pedir isso, diga o que o usuário precisa fazer. Cite as fontes (site) do que pesquisar.';
        const r = await comLimite(sys('especialista_rodar_fora', { run: ini.run, motor: ini.motor, modelo: ini.modelo || '', pergunta, pesquisar: true }), 20 * 60000, ini.nome);
        resultado = String(r.texto || '').trim(); if (!resultado) { ok = false; resultado = 'O ' + nomeMotor + ' voltou sem resposta.'; }
        fontes = [...new Set((resultado.match(/https?:\/\/[^\s)\]>"']+/g) || []).map(u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } }).filter(Boolean))].slice(0, 12);
        if (ok && (origem === 'manual' || !/^\s*nada a avisar/i.test(resultado))) try { addMsg(`🧑‍🔧 ${ini.nome} (${nomeMotor}${r.modelo ? ' · ' + r.modelo : ''}, ${r.segundos || 0} s):\n\n${resultado.slice(0, 6000)}`, 'bot'); } catch (_) {}
        if (origem === 'manual') fala(ok ? `${ini.nome} terminou. ${resultado.replace(/[#*_`>]/g, '').split('\n').filter(Boolean).slice(-1)[0] || ''}`.slice(0, 260) : `${ini.nome} não conseguiu: ${resultado}`.slice(0, 200));
      } catch (e) { ok = false; resultado = e.message; try { addMsg(`⚠ ${ini.nome}: ${e.message}`, 'sys'); } catch (_) {} if (origem === 'manual') fala(`${ini.nome} não conseguiu: ${e.message}`.slice(0, 200)); }
      finally { window.__agenteAtivo = null; rodando = null; rodandoRun = null; cancelarAtual = null; }
      await sys('especialista_concluir', { run: ini.run, ok, resultado: resultado.slice(0, 8000), fontes }).catch(() => {});
      if (origem === 'agendado' && ok && !/^\s*nada a avisar/i.test(resultado)) push({ tipo: 'lista', id: 'especialista-' + ini.run, icone: '🧑‍🔧', rotulo: '◈ ESPECIALISTA · ' + ini.nome.toUpperCase(), titulo: resultado.replace(/[#*_`>]/g, '').slice(0, 160), sub: 'execução agendada · ' + nomeMotor, itens: [], duracao: 10 * 60000, botoes: [{ rotulo: 'Ver especialistas', cmd: 'especialistas_ver' }] });
      return { ok, resultado };
    }
    // PROFUNDA / EXAUSTIVA: investigação de verdade (plano, buscas, lacunas, conferência, análise cruzada, relatório
    // completo em arquivo). O histórico guarda só o resumo + a referência ao relatório.
    if (ini.nivel && ini.nivel !== 'rapida' && window.NovaInvestigacao && window.NovaInvestigacao.investigar) {
      const token = { cancelado: false }; let rel = null;
      try {
        window.__mostrarComo = `🧑‍🔧 ${ini.nome}${origem === 'agendado' ? ' (agendado)' : ''}`;
        try { addMsg(`🧑‍🔧 ${ini.nome}: investigação ${ini.nivel} ${alvo.retomar ? 'retomada' : 'começou'} (plano, várias buscas, conferência e relatório completo; pode levar vários minutos). Acompanhe na Central dos Especialistas.`, 'sys'); } catch (_) {}
        const forcar = !!window.__semCache; window.__semCache = false;
        const p = window.NovaInvestigacao.investigar({ id: alvo.retomar, forcar, objetivo: ini.instrucoes, nivel: ini.nivel, titulo: ini.funcao || ini.nome, especialista: { arquivo: ini.arquivo, nome: ini.nome },
          limite_buscas: ini.limite_buscas, fontes: ini.fontes, token, prog: (etapa, extra) => sys('especialista_progresso', { run: ini.run, etapa, extra }).catch(() => {}) });
        const pr = comLimite(p, ini.nivel === 'exaustiva' ? 90 * 60000 : 45 * 60000, ini.nome);
        const c0 = cancelarAtual; cancelarAtual = (cancelar) => { if (cancelar) token.cancelado = true; else token.pausar = true; if (c0) c0(); };
        rel = await pr;
        ok = rel.status === 'concluida'; resultado = rel.resumo || rel.motivo || ''; fontes = rel.fontes || [];
        mostrarRelatorio(ini.nome, rel); agendarRetomada(rel);
        if (origem === 'manual') fala(ok ? `${ini.nome} terminou a investigação. O relatório completo está salvo; o resumo está na conversa.` : `${ini.nome} parou no meio: ${rel.motivo || ''} O que já foi pesquisado ficou guardado.`);
      } catch (e) { if (!token.cancelado) token.pausar = true; ok = false; resultado = e.message; try { addMsg(`⚠ ${ini.nome}: ${e.message}`, 'sys'); } catch (_) {} }
      finally { window.__agenteAtivo = null; rodando = null; rodandoRun = null; cancelarAtual = null; }
      await sys('especialista_concluir', { run: ini.run, ok, resultado: (resultado || '').slice(0, 6000), fontes, relatorio: rel && rel.id ? { id: rel.id, arquivo: rel.arquivo || '', status: rel.status } : undefined }).catch(() => {});
      if (origem === 'agendado' && rel) push({ tipo: 'lista', id: 'especialista-' + ini.run, icone: '🧑‍🔧', rotulo: '◈ ESPECIALISTA · ' + ini.nome.toUpperCase(), titulo: (ok ? 'Relatório pronto: ' : 'Investigação incompleta: ') + (rel.titulo || ''), sub: 'execução agendada · ' + quando(new Date().toISOString()), itens: [], duracao: 15 * 60000,
        botoes: [{ rotulo: 'Ver relatório', cmd: 'especialistas_ver', dados: { inv: rel.id } }] });
      return { ok, resultado, relatorio: rel };
    }
    try {
      window.__mostrarComo = `🧑‍🔧 ${ini.nome}${origem === 'agendado' ? ' (agendado)' : ''}`;
      progEsp('pensando (IA)');
      await comLimite(processInput(prompt), 5 * 60000, ini.nome);
      const novo = typeof history !== 'undefined' ? history.slice(antes).filter(m => m.role === 'model') : [];
      resultado = (novo.length ? (novo[novo.length - 1].parts || []).map(p => p.text || '').join(' ') : '').trim();
      if (!resultado) { ok = false; resultado = 'Sem resposta da IA.'; }
    } catch (e) { ok = false; resultado = e.message; }
    finally { window.__agenteAtivo = null; rodando = null; rodandoRun = null; cancelarAtual = null; }
    await sys('especialista_concluir', { run: ini.run, ok, resultado }).catch(() => {});
    if (origem === 'agendado' && ok && !/^\s*nada a avisar/i.test(resultado)) {
      push({ tipo: 'lista', id: 'especialista-' + ini.run, icone: '🧑‍🔧', rotulo: '◈ ESPECIALISTA · ' + ini.nome.toUpperCase(), titulo: resultado.slice(0, 160), sub: 'execução agendada · ' + quando(new Date().toISOString()), itens: [], duracao: 10 * 60000,
        botoes: [{ rotulo: 'Ver especialistas', cmd: 'especialistas_ver' }] });
    }
    return { ok, resultado };
  }

  // resumo na conversa + botões para o relatório completo
  function mostrarRelatorio(nome, rel) {
    try {
      const box = document.createElement('div'); box.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:8px';
      const bt = (t, f) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'cursor:pointer;padding:5px 10px;border-radius:8px;border:1px solid rgba(var(--id-clara-rgb),.35);background:rgba(var(--id-rgb),.12);color:inherit;font-size:12px'; b.onclick = f; box.append(b); };
      if (rel.arquivo) { bt('📄 Abrir relatório completo', () => sys('investigacao_abrir', { id: rel.id }).catch(e => addMsg('⚠ ' + e.message, 'sys'))); bt('📑 Gerar PDF', () => sys('investigacao_pdf', { id: rel.id }).catch(e => addMsg('⚠ ' + e.message, 'sys'))); }
      bt('🧑‍🔧 Ver na Central', () => window.novaAgentes && window.novaAgentes.abrir({ inv: rel.id }));
      if (rel.status !== 'concluida' && rel.status !== 'cancelada') bt('▶ Continuar de onde parou', () => Hc.investigacao_retomar({ id: rel.id }));
      addMsg(`🧑‍🔧 ${nome} — ${({ concluida: 'relatório concluído', aguardando_cota: '⏳ aguardando a cota das IAs grátis', pausada: '⏸ investigação pausada', cancelada: '■ investigação cancelada' })[rel.status] || '⚠ investigação INCOMPLETA'}: ${rel.titulo || ''}\n\n${rel.status === 'concluida' ? 'Resumo executivo:\n' + (rel.resumo || '').slice(0, 2500) : (rel.motivo || '') + (rel.faltou && rel.faltou.length ? '\nFaltou: ' + rel.faltou.slice(0, 6).join('; ') + (rel.faltou.length > 6 ? '…' : '') : '')}${rel.arquivo ? '\n\nRelatório completo: ' + rel.arquivo : ''}`, 'bot', box);
    } catch (_) {}
  }
  // investigação avulsa ("NOVA, faça uma análise completa da bolsa") — roda em segundo plano, uma por vez
  let investigando = null;
  async function investigarAvulsa({ objetivo, nivel = 'profunda', id, forcar } = {}) {
    if (investigando || rodando) { const m = 'Já tem uma investigação ou especialista trabalhando. Espere terminar (acompanhe na Central dos Especialistas).'; fala(m); return { ocupado: true, motivo: m }; }
    const token = { cancelado: false }; investigando = token;
    let invId = id;
    const p = window.NovaInvestigacao.investigar({ id, objetivo, nivel, token, forcar, prog: (etapa, extra, iid) => { invId = iid; return sys('investigacao_progresso', { id: iid, etapa, extra }).catch(() => {}); } });
    p.then(rel => { mostrarRelatorio('Investigação', rel); agendarRetomada(rel); fala(rel.status === 'concluida' ? 'Terminei a investigação. O resumo está na conversa e o relatório completo ficou salvo.' : rel.status === 'cancelada' ? 'Investigação cancelada.' : 'A investigação parou: ' + (rel.motivo || '')); })
      .catch(e => addMsg('⚠ Investigação: ' + e.message, 'sys')).finally(() => { investigando = null; });
    return { comecou: true };
  }
  window.__investigacao = { parar: () => { if (investigando) { investigando.pausar = true; return true; } return false; }, cancelar: () => { if (investigando) { investigando.cancelado = true; return true; } return false; }, get ativa() { return !!investigando; } };
  // AGUARDANDO COTA com horário informado pelo serviço: volta sozinha nessa hora (até 6 h; se a NOVA estiver ocupada, tenta 2 min depois)
  const agendadas = new Map();
  function agendarRetomada(rel) {
    if (!rel || !['aguardando_cota', 'incompleta'].includes(rel.status) || !rel.retomar_em || agendadas.has(rel.id) || cfg.investigacaoAutoRetomar === false) return;
    const ms = Date.parse(rel.retomar_em) - Date.now(); if (!(ms < 6 * 3600e3)) return;
    const tenta = () => { agendadas.delete(rel.id); if (investigando || rodando || window.NovaLocked) { agendadas.set(rel.id, setTimeout(tenta, 120000)); return; }
      sys('investigacao_ver', { id: rel.id }).then(e => { if (['aguardando_cota', 'incompleta'].includes(e.status) && e.retomar_em) { addMsg(`⏳ Continuando a investigação "${e.titulo}" de onde parou.`, 'sys'); Hc.investigacao_retomar({ id: rel.id }); } }).catch(() => {}); };
    agendadas.set(rel.id, setTimeout(tenta, Math.max(5000, ms)));
  }
  // ao abrir a NOVA: avisa das investigações paradas (não sai gastando cota sozinha; só reagenda as que têm horário do serviço)
  setTimeout(async () => {
    let l = []; try { l = (await sys('investigacao_listar', { limite: 40 })).investigacoes; } catch (_) { return; }
    const paradas = l.filter(x => x.tipo !== 'comparacao' && ['aguardando_cota', 'pausada', 'incompleta'].includes(x.status) && !x.rodando && Date.now() - Date.parse(x.atualizado || x.criado) < 7 * 864e5);
    const comHora = paradas.filter(x => x.retomar_em && Date.parse(x.retomar_em) > Date.now());
    comHora.forEach(agendarRetomada);
    const resto = paradas.filter(x => !comHora.includes(x)).slice(0, 5); if (!resto.length) return;
    const box = document.createElement('div'); box.style.cssText = 'display:flex;flex-direction:column;gap:5px;margin-top:6px';
    for (const x of resto) { const b = document.createElement('button'); b.textContent = `▶ Continuar: ${x.titulo.slice(0, 60)} (${x.status === 'aguardando_cota' ? 'esperando cota' : x.status === 'pausada' ? 'pausada' : 'parou no meio'})`; b.style.cssText = 'cursor:pointer;text-align:left;padding:5px 10px;border-radius:8px;border:1px solid rgba(var(--id-clara-rgb),.35);background:rgba(var(--id-rgb),.12);color:inherit;font-size:12px'; b.onclick = () => { b.disabled = true; Hc.investigacao_retomar({ id: x.id }); }; box.append(b); }
    try { addMsg(`🔎 Tem ${resto.length} investigação(ões) parada(s). O que já foi pesquisado está guardado; continuo de onde parou só se você pedir.`, 'sys', box); } catch (_) {}
  }, 25000);
  Hc.investigacao_retomar = async d => {
    try { const e = await sys('investigacao_ver', { id: d.id });
      if (e.status === 'concluida') return fala('Essa investigação já está concluída. Para uma nova, use Reexecutar.');
      if (e.status === 'cancelada') return fala('Essa investigação foi cancelada. Para uma nova, use Reexecutar.');
      if (e.especialista && e.especialista.arquivo) return executar({ arquivo: e.especialista.arquivo, retomar: e.id }, 'manual');
      return investigarAvulsa({ id: e.id, objetivo: e.objetivo, nivel: e.nivel });
    } catch (er) { fala(er.message); }
  };
  LOCAL_TOOLS.investigacao_iniciar = async a => { const r = await investigarAvulsa({ objetivo: a.objetivo, forcar: !!a.forcar, nivel: /exaust/.test(String(a.nivel || '')) ? 'exaustiva' : 'profunda' }); return r.ocupado ? r : { ...r, instrucao: 'Diga em 1-2 frases que começou a investigação, que leva vários minutos e que dá para acompanhar na Central dos Especialistas; o relatório completo fica salvo em Documentos\\NOVA Relatórios.' }; };
  CONFIRM.investigacao_iniciar = a => [`Começar uma investigação ${/exaust/.test(String(a.nivel || '')) ? 'EXAUSTIVA' : 'profunda'}?\n\n${a.objetivo}\n\nUsa ${/exaust/.test(String(a.nivel || '')) ? 'até ~31' : 'até ~19'} buscas da cota grátis das IAs (com pausas) e pode levar de vários minutos a meia hora. O relatório completo fica salvo em Documentos\\NOVA Relatórios.`, 'Posso começar?'];
  LOCAL_TOOLS.investigacao_retomar = async a => {
    let id = a.id;
    if (!id || !/^I[a-z0-9]{8,}$/.test(id)) { const l = (await sys('investigacao_listar', { limite: 60 })).investigacoes.filter(x => x.tipo !== 'comparacao' && ['aguardando_cota', 'pausada', 'incompleta'].includes(x.status));
      const q = Nn(a.busca || a.id || ''); const x = l.find(i => q && Nn(i.titulo + ' ' + i.objetivo).includes(q)) || l.find(i => q && q.split(' ').filter(w => w.length > 3).every(w => Nn(i.titulo + ' ' + i.objetivo).includes(w))) || (!q ? l[0] : null);
      if (!x) return { ok: false, instrucao: 'Diga que não achou investigação parada com esse assunto' + (l.length ? '; as paradas são: ' + l.slice(0, 5).map(i => i.titulo).join('; ') : '.') }; id = x.id; }
    await Hc.investigacao_retomar({ id }); return { ok: true, instrucao: 'Diga em 1 frase que continuou de onde parou (sem repetir o que já foi feito).' };
  };
  LOCAL_TOOLS.investigacao_listar = async () => { const r = await sys('investigacao_listar', { limite: 15 }); return { pasta: r.pasta, investigacoes: r.investigacoes.map(x => ({ id: x.id, titulo: x.titulo, status: x.status, nivel: x.nivel, quando: x.criado, especialista: x.especialista && x.especialista.nome, arquivo: x.arquivo })) }; };

  // durante a execução de um especialista com lista de ferramentas, as outras ficam bloqueadas (de verdade, aqui na tela)
  const _ex = executeTool;
  executeTool = async function (name, args) {
    const a = window.__agenteAtivo;
    if (a && a.ferramentas && a.ferramentas.length && !SEMPRE.has(name) && !a.ferramentas.includes(name))
      return { erro: `O especialista "${a.nome}" não tem permissão para usar ${name}. Permitidas: ${a.ferramentas.join(', ')}. Diga ao usuário o que faltou.` };
    return _ex.apply(this, arguments);
  };
  window.__especialistas = { executar, get rodando() { return rodando; }, parar: () => { if (cancelarAtual) { cancelarAtual(false); return true; } return false; }, cancelar: () => { if (cancelarAtual) { cancelarAtual(true); return true; } return false; } };
  // o que está acontecendo durante a execução aparece na Central dos Especialistas (ferramenta, espera da IA, confirmação)
  const _ex2 = executeTool;
  executeTool = async function (name) { if (window.__agenteAtivo) progEsp('usando ' + String(name).replace(/_/g, ' ')); const r = await _ex2.apply(this, arguments); if (window.__agenteAtivo) progEsp('pensando (IA)'); return r; };
  if (typeof addMsg === 'function') { const _am = addMsg; addMsg = function (text, who) { try { if (window.__agenteAtivo && who === 'sys' && text) progEsp(String(text).replace(/\s+/g, ' ').slice(0, 160)); } catch (_) {} return _am.apply(this, arguments); }; }
  if (typeof askConfirm === 'function') { const _ac = askConfirm; askConfirm = function () { if (window.__agenteAtivo) progEsp('⏳ esperando a sua confirmação na conversa'); return _ac.apply(this, arguments); }; }

  /* ---------- agenda: um por vez, só com a NOVA livre ---------- */
  setInterval(async () => {
    if (rodando || window.NovaLocked || (typeof state !== 'undefined' && state !== 'idle') || (window.Live && Live.on)) return;
    let r; try { r = await sys('especialistas_devidos', {}); } catch (_) { return; }
    const d = (r.devidos || [])[0]; if (d) executar({ arquivo: d.arquivo }, 'agendado').catch(() => {});
  }, 60000);

  /* ---------- painel ---------- */
  async function painel() {
    const r = await sys('especialistas_listar');
    await push({ tipo: 'lista', id: 'especialistas', icone: '🧑‍🔧', rotulo: '◈ ESPECIALISTAS', titulo: r.especialistas.length ? `${r.especialistas.length} especialista(s)` : 'Nenhum especialista ainda',
      sub: 'rodam na NOVA (IAs grátis), com limite por dia e as confirmações de sempre',
      vazio: 'Peça: "cria um especialista que todo dia às 8h vê o preço da RTX 5070 e me avisa se baixar".',
      itens: r.especialistas.map(e => ({ titulo: `${e.pausado ? '⏸ ' : ''}${e.nome}`, sub: [e.funcao, e.agenda ? '🕒 ' + e.agenda : 'só quando você chamar', `hoje ${e.hoje}/${e.limite_dia}`, e.ferramentas.length ? '🔧 ' + e.ferramentas.join(', ') : ''].filter(Boolean).join(' · '),
        extra: e.ultima ? `última: ${quando(e.ultima.quando)} ${e.ultima.ok === false ? '⚠ falhou' : ''} ${String(e.ultima.resultado || '').slice(0, 110)}` : (e.proxima ? 'próxima: ' + quando(e.proxima) : 'ainda não rodou'),
        botoes: [{ rotulo: '▶ Executar', cmd: 'especialista_rodar', dados: { arquivo: e.arquivo } }, { rotulo: e.pausado ? 'Retomar' : '⏸ Pausar', cmd: 'especialista_pausa', dados: { arquivo: e.arquivo, pausado: !e.pausado } },
          { rotulo: 'Histórico', cmd: 'especialista_hist', dados: { arquivo: e.arquivo, nome: e.nome } }, { rotulo: 'Apagar', cmd: 'hab_apagar', dados: { arquivo: e.arquivo, nome: e.nome } }] })),
      duracao: 3 * 60000 });
    return r;
  }
  Hc.especialistas_ver = d => { if (window.novaAgentes) return window.novaAgentes.abrir(d && (d.run || d.inv) ? { run: d.run, inv: d.inv } : undefined); painel().catch(e => fala(e.message)); };
  Hc.especialista_rodar = d => executar({ arquivo: d.arquivo }, 'manual').catch(e => fala(e.message));
  Hc.especialista_pausa = d => sys('especialista_pausar', d).then(r => { fala(r.pausado ? `${r.nome} pausado.` : `${r.nome} voltou a funcionar.`); painel(); }).catch(e => fala(e.message));
  Hc.especialista_hist = async d => { const r = await sys('especialista_historico', { arquivo: d.arquivo }); push({ tipo: 'lista', id: 'especialista-hist', icone: '🧑‍🔧', rotulo: '◈ HISTÓRICO · ' + String(d.nome || '').toUpperCase(), titulo: `${r.execucoes.length} execução(ões)`, itens: r.execucoes.map(x => ({ n: x.ok === false ? '⚠' : x.nada ? '·' : '✓', titulo: String(x.resultado || '(sem resultado)').slice(0, 160), sub: `${quando(x.quando)} · ${x.origem}` })), duracao: 3 * 60000 }); };

  /* ---------- para a IA ---------- */
  const Nn = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // a IA às vezes põe "todo dia às 8h" só nas instruções e deixa a agenda vazia: completa pela fala dele
  function completar(a) {
    if (!a || a.__completo) return a; a.__completo = true;
    const fonte = Nn(`${window.__ultimoTextoUsuario || ''} ${a.funcao || ''} ${a.instrucoes || ''}`);
    if (!a.agenda) {
      const cada = fonte.match(/\ba cada (\d{1,2}) ?(h|horas?|min|minutos)\b/);
      const h = fonte.match(/\b(?:as|a partir das)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas?)?\b/) || fonte.match(/\b(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)\b/);
      if (cada) a.agenda = `a cada ${cada[1]} ${/^h/.test(cada[2]) ? 'horas' : 'minutos'}`;
      else if (h && +h[1] < 24) {
        const hm = `${String(h[1]).padStart(2, '0')}:${h[2] || '00'}`;
        const d = fonte.match(/\btod[ao]s? (?:as |os )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)/);
        if (/dias? uteis|segunda a sexta/.test(fonte)) a.agenda = 'dias úteis ' + hm;
        else if (d) a.agenda = `toda ${d[1]} ${hm}`;
        else if (/todo dia|todos os dias|diariamente|cada dia|toda manha|toda noite|toda tarde/.test(fonte)) a.agenda = 'todo dia ' + hm;
      }
    }
    if (!a.nivel) { const fala2 = Nn(`${window.__ultimoTextoUsuario || ''} ${a.funcao || ''} ${a.instrucoes || ''}`);
      a.nivel = /exaustiv|o mais completo possivel/.test(fala2) ? 'exaustiva' : a.profundo === false ? 'rapida' : (a.profundo || /pesquis|noticia|cotac|mercado|bolsa|preco|tendenc|analis|investig|relatorio/.test(Nn(`${a.funcao || ''} ${a.instrucoes || ''}`)) || /pesquisar_web/.test(String(a.ferramentas || ''))) ? 'profunda' : 'rapida'; }
    a.nivel = /exaust/.test(Nn(a.nivel)) ? 'exaustiva' : /profund/.test(Nn(a.nivel)) ? 'profunda' : 'rapida'; a.profundo = a.nivel !== 'rapida';
    return a;
  }
  LOCAL_TOOLS.especialista_criar = async a => {
    completar(a); const { __completo, ...dados } = a;
    let r; try { r = await sys('especialista_salvar', dados); } catch (e) { return { criado: false, erro: e.message, instrucao: 'O especialista NÃO foi criado. Diga isso e o motivo em 1 frase; não diga que foi criado nem fale do Claude.' }; }
    try { await window.__novaHab.carregar(); } catch (_) {}
    return { ...r, instrucao: `Diga em 1-2 frases que o especialista foi criado${r.agenda ? ', quando ele roda' : ''}, e que é só dizer "${(r.frases || [])[0] || r.salvo}" para chamar.` };
  };
  CONFIRM.especialista_criar = a => (completar(a), [`Criar o especialista “${a.nome}”?\n\nFunção: ${a.funcao || '—'}\nChama com: ${a.frases || a.nome}\nAgenda: ${a.agenda || 'só quando você chamar'}\nFerramentas: ${a.ferramentas || 'as da NOVA (com as confirmações de sempre)'}\nQuem executa: ${a.motor && !/nova/i.test(a.motor) || a.modelo ? `${/codex|gpt/i.test(a.motor || a.modelo || '') || /luna|terra|sol|astra/i.test(a.modelo || '') ? 'Codex' : 'Claude Code'}${a.modelo ? ' · ' + a.modelo : ''} (sem as ferramentas da NOVA)` : 'IAs da NOVA (grátis)'}\nLimite: ${a.limite_dia || 6} execuções por dia\nPesquisa: ${a.nivel === 'exaustiva' ? 'EXAUSTIVA (investigação ampla + relatório completo em arquivo; pode levar meia hora)' : a.nivel === 'profunda' ? 'profunda (plano, várias buscas, conferência e relatório completo em arquivo; leva vários minutos)' : 'rápida (uma busca)'}${a.limite_buscas ? '\nLimite de buscas: ' + a.limite_buscas : ''}${a.fontes ? '\nFontes prioritárias: ' + a.fontes : ''}\n\n${a.instrucoes}`, 'Posso criar esse especialista?']);
  LOCAL_TOOLS.especialistas_listar = async () => { const r = await painel(); return { especialistas: r.especialistas.map(e => ({ nome: e.nome, agenda: e.agenda, pausado: e.pausado })), instrucao: 'A lista está na tela. Diga em 1 frase.' }; };
  LOCAL_TOOLS.especialista_executar = async a => { setTimeout(() => executar({ nome: a.nome }, 'manual').catch(e => fala(e.message)), 300); return { iniciando: a.nome, instrucao: 'Diga só "Chamando o especialista." e mais nada.' }; };
  LOCAL_TOOLS.especialista_pausar = a => sys('especialista_pausar', a);
  TOOL_DECLS.push(
    { name: 'especialista_criar', description: 'Cria um ESPECIALISTA (agente da NOVA com função definida) pedido na conversa: "cria um agente/especialista que…". Pode ter agenda ("todo dia 08:00", "dias úteis 07:30", "toda segunda 09:00", "a cada 3 horas") e lista de ferramentas permitidas. Roda nas IAs grátis, com limite por dia; as confirmações continuam valendo.',
      parameters: { type: 'OBJECT', properties: { motor: { type: 'STRING', description: 'quem executa: nova (IAs grátis, padrão), claude (Claude Code) ou codex. Só preencha se o usuário pedir um motor ou modelo.' }, modelo: { type: 'STRING', description: 'modelo pedido pelo usuário, ex.: haiku, sonnet, opus, gpt-6-luna, gpt-6.1-terra' }, nome: { type: 'STRING' }, funcao: { type: 'STRING', description: 'a função em 1 frase' }, frases: { type: 'STRING', description: 'frases que chamam, separadas por ;' }, instrucoes: { type: 'STRING', description: 'o que ele faz, com as palavras do usuário' },
        agenda: { type: 'STRING', description: 'opcional, ex.: "todo dia 08:00" (se ele falou um horário, PREENCHA aqui)' }, nivel: { type: 'STRING', description: 'rapida (uma busca), profunda (investigação com relatório completo; padrão para quem pesquisa) ou exaustiva (investigação maior)' }, limite_buscas: { type: 'NUMBER', description: 'opcional: máximo de buscas por execução' }, fontes: { type: 'STRING', description: 'opcional: fontes prioritárias' }, ferramentas: { type: 'STRING', description: 'opcional: nomes de ferramentas permitidas separados por vírgula (ex.: pesquisar_web)' }, limite_dia: { type: 'NUMBER' } }, required: ['nome', 'instrucoes'] } },
    { name: 'investigacao_iniciar', description: 'Investigação de verdade na internet com relatório completo salvo em arquivo: "faça uma análise completa da bolsa", "investigue o mercado de X", "pesquisa aprofundada sobre…". Planeja frentes, faz várias buscas, confere dados, cruza evidências e escreve o relatório. Para perguntas rápidas use pesquisar_web.', parameters: { type: 'OBJECT', properties: { objetivo: { type: 'STRING', description: 'o pedido completo, com as palavras dele' }, nivel: { type: 'STRING', description: 'profunda (padrão) ou exaustiva (só se ele pedir algo exaustivo/o mais completo possível)' } }, required: ['objetivo'] } },
    { name: 'investigacao_retomar', description: 'Continua uma investigação parada (cota acabou, pausada, parou no meio) de onde parou: "retome a pesquisa da bolsa".', parameters: { type: 'OBJECT', properties: { busca: { type: 'STRING', description: 'assunto da investigação, ex.: bolsa' }, id: { type: 'STRING' } } } },
    { name: 'investigacao_listar', description: 'Lista os relatórios de investigação (concluídos, incompletos, em andamento) e onde estão salvos.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'especialista_ajustar', description: 'Muda um especialista já criado: agenda ("todo dia 08:00"), nível da pesquisa (rapida, profunda ou exaustiva), limite de buscas por execução, fontes prioritárias, limite por dia, ou o motor/modelo que ele usa. Ex.: "deixa o especialista de valores exaustivo", "muda a agenda dele para dias úteis 9h", "faz o agente de notícias usar o Haiku", "passa ele para o Codex Luna".', parameters: { type: 'OBJECT', properties: { motor: { type: 'STRING', description: 'quem executa: nova (IAs grátis, padrão), claude (Claude Code) ou codex. Só preencha se o usuário pedir um motor ou modelo.' }, modelo: { type: 'STRING', description: 'modelo pedido pelo usuário, ex.: haiku, sonnet, opus, gpt-6-luna, gpt-6.1-terra' }, nome: { type: 'STRING' }, agenda: { type: 'STRING' }, nivel: { type: 'STRING', description: 'rapida, profunda ou exaustiva' }, limite_buscas: { type: 'NUMBER' }, fontes: { type: 'STRING', description: 'fontes prioritárias, ex.: B3, Banco Central, IBGE' }, limite_dia: { type: 'NUMBER' } }, required: ['nome'] } },
    { name: 'abrir_central_especialistas', description: 'Abre a CENTRAL DOS ESPECIALISTAS: tela para acompanhar os especialistas (quem está trabalhando, agenda, últimos relatórios, erros).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'especialista_apagar', description: 'Apaga um especialista (o arquivo vai para a Lixeira; relatórios e histórico continuam). Só quando ele pedir para apagar/excluir/remover um especialista.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'especialistas_listar', description: 'Mostra os especialistas criados (agenda, execuções de hoje, última resposta).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'especialista_executar', description: 'Executa um especialista agora pelo nome.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'especialista_pausar', description: 'Pausa (pausado=true) ou retoma (false) um especialista.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, pausado: { type: 'BOOLEAN' } }, required: ['nome'] } });
  LOCAL_TOOLS.especialista_ajustar = async a => { const r = await sys('especialista_ajustar', a); try { await window.__novaHab.carregar(); } catch (_) {} return { ...r, instrucao: 'Diga em 1 frase o que mudou.' }; };
  CONFIRM.especialista_ajustar = a => [`Mudar o especialista “${a.nome}”?\n\n${a.agenda !== undefined ? 'Agenda: ' + (a.agenda || 'só quando você chamar') + '\n' : ''}${a.nivel !== undefined ? 'Pesquisa: ' + a.nivel + '\n' : a.profundo !== undefined ? 'Pesquisa: ' + (a.profundo ? 'profunda' : 'rápida') + '\n' : ''}${a.limite_buscas ? 'Limite de buscas: ' + a.limite_buscas + '\n' : ''}${a.fontes ? 'Fontes prioritárias: ' + a.fontes + '\n' : ''}${a.motor || a.modelo ? 'Quem executa: ' + [a.motor, a.modelo].filter(Boolean).join(' · ') + '\n' : ''}${a.limite_dia ? 'Limite por dia: ' + a.limite_dia : ''}`, 'Posso mudar?'];
  LOCAL_TOOLS.especialista_apagar = async a => { const r = await sys('especialista_apagar', a); try { await window.__novaHab.carregar(); } catch (_) {} return { ...r, instrucao: 'Diga em 1 frase que apagou (foi para a Lixeira, dá para recuperar) e que os relatórios continuam.' }; };
  CONFIRM.especialista_apagar = a => [`Apagar o especialista “${a.nome}”?\n\nO arquivo vai para a Lixeira (dá para recuperar). Os relatórios salvos e o histórico continuam.`, 'Posso apagar?'];
  LOCAL_TOOLS.abrir_central_especialistas = async () => { if (window.novaAgentes) window.novaAgentes.abrir(); return { aberta: true, instrucao: 'Diga em 1 frase que abriu a Central dos Especialistas.' }; };
  Object.assign(ACTION_LABEL, { especialista_apagar: 'Apagando especialista', investigacao_iniciar: 'Começando a investigação', investigacao_retomar: 'Retomando a investigação', investigacao_listar: 'Vendo os relatórios', especialista_ajustar: 'Ajustando especialista', abrir_central_especialistas: 'Abrindo a Central dos Especialistas' });
  Object.assign(ACTION_LABEL, { especialista_criar: 'Criando especialista', especialistas_listar: 'Vendo especialistas', especialista_executar: 'Chamando especialista', especialista_pausar: 'Pausando especialista' });
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () { return _b.apply(this, arguments) + (window.__agenteAtivo ? `\nAGINDO COMO O ESPECIALISTA "${window.__agenteAtivo.nome}".` : '\nESPECIALISTAS: "cria um agente/especialista que…" → especialista_criar (agente da NOVA, não do Claude).'); };

  // a frase do especialista chama ele (com limite e histórico), antes das habilidades comuns
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '');
    if (!window.NovaLocked && !window.__agenteAtivo && t.length < 120 && window.__novaHab) {
      const n = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?!.]+$/, '').trim();
      if (/^(nova,? )?(mostra|ver|abre|lista|quais sao)( os| meus)? (especialistas|agentes da nova)$/.test(n)) { try { addMsg(t, 'user'); } catch (_) {} if (window.novaAgentes) window.novaAgentes.abrir(); else await painel(); return; }
      if (/^(nova,? )?(abre|abrir|mostra|ver)( a)? central dos (especialistas|agentes)$/.test(n)) { try { addMsg(t, 'user'); } catch (_) {} if (window.novaAgentes) window.novaAgentes.abrir(); return; }
      const h = window.__novaHab.achar(t);
      if (h && h.tipo === 'especialista') { try { addMsg(t, 'user'); } catch (_) {} await executar({ arquivo: h.arquivo }, 'manual'); return; }
    }
    return _pi.call(this, raw, ...rest);
  };
})();
