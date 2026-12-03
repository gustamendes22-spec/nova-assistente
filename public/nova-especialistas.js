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
  let rodando = null;

  /* ---------- executar ---------- */
  async function executar(alvo, origem = 'manual') {
    if (rodando) { if (origem === 'manual') fala(`O especialista ${rodando} ainda está trabalhando.`); return { ocupado: true }; }
    const ini = await sys('especialista_iniciar', { ...alvo, origem });
    if (!ini.pode) { if (origem === 'manual') fala(ini.motivo); return { pode: false, motivo: ini.motivo }; }
    rodando = ini.nome;
    window.__agenteAtivo = { nome: ini.nome, ferramentas: ini.ferramentas || [], run: ini.run };
    const prompt = `Você está agindo como o ESPECIALISTA "${ini.nome}" da NOVA${ini.funcao ? ` (função: ${ini.funcao})` : ''}. Instruções escritas pelo usuário:\n"""\n${ini.instrucoes}\n"""\n` +
      (ini.ferramentas && ini.ferramentas.length ? `Ferramentas permitidas: ${ini.ferramentas.join(', ')} (as outras estão bloqueadas).\n` : '') +
      (origem === 'agendado' ? 'Esta é uma execução AGENDADA: o usuário pode não estar olhando. Faça a verificação; se não houver nada que mereça aviso, comece a resposta com "NADA A AVISAR:" e diga em uma frase o que conferiu.\n' : '') +
      'Não invente dados. Ações arriscadas continuam pedindo confirmação. Termine com um resumo de 1-2 frases do resultado.';
    const antes = typeof history !== 'undefined' ? history.length : 0;
    let ok = true, resultado = '';
    try {
      window.__mostrarComo = `🧑‍🔧 ${ini.nome}${origem === 'agendado' ? ' (agendado)' : ''}`;
      await processInput(prompt);
      const novo = typeof history !== 'undefined' ? history.slice(antes).filter(m => m.role === 'model') : [];
      resultado = (novo.length ? (novo[novo.length - 1].parts || []).map(p => p.text || '').join(' ') : '').trim();
      if (!resultado) { ok = false; resultado = 'Sem resposta da IA.'; }
    } catch (e) { ok = false; resultado = e.message; }
    finally { window.__agenteAtivo = null; rodando = null; }
    await sys('especialista_concluir', { run: ini.run, ok, resultado }).catch(() => {});
    if (origem === 'agendado' && ok && !/^\s*nada a avisar/i.test(resultado)) {
      push({ tipo: 'lista', id: 'especialista-' + ini.run, icone: '🧑‍🔧', rotulo: '◈ ESPECIALISTA · ' + ini.nome.toUpperCase(), titulo: resultado.slice(0, 160), sub: 'execução agendada · ' + quando(new Date().toISOString()), itens: [], duracao: 10 * 60000,
        botoes: [{ rotulo: 'Ver especialistas', cmd: 'especialistas_ver' }] });
    }
    return { ok, resultado };
  }

  // durante a execução de um especialista com lista de ferramentas, as outras ficam bloqueadas (de verdade, aqui na tela)
  const _ex = executeTool;
  executeTool = async function (name, args) {
    const a = window.__agenteAtivo;
    if (a && a.ferramentas && a.ferramentas.length && !SEMPRE.has(name) && !a.ferramentas.includes(name))
      return { erro: `O especialista "${a.nome}" não tem permissão para usar ${name}. Permitidas: ${a.ferramentas.join(', ')}. Diga ao usuário o que faltou.` };
    return _ex.apply(this, arguments);
  };
  window.__especialistas = { executar, get rodando() { return rodando; } };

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
  Hc.especialistas_ver = () => painel().catch(e => fala(e.message));
  Hc.especialista_rodar = d => executar({ arquivo: d.arquivo }, 'manual').catch(e => fala(e.message));
  Hc.especialista_pausa = d => sys('especialista_pausar', d).then(r => { fala(r.pausado ? `${r.nome} pausado.` : `${r.nome} voltou a funcionar.`); painel(); }).catch(e => fala(e.message));
  Hc.especialista_hist = async d => { const r = await sys('especialista_historico', { arquivo: d.arquivo }); push({ tipo: 'lista', id: 'especialista-hist', icone: '🧑‍🔧', rotulo: '◈ HISTÓRICO · ' + String(d.nome || '').toUpperCase(), titulo: `${r.execucoes.length} execução(ões)`, itens: r.execucoes.map(x => ({ n: x.ok === false ? '⚠' : x.nada ? '·' : '✓', titulo: String(x.resultado || '(sem resultado)').slice(0, 160), sub: `${quando(x.quando)} · ${x.origem}` })), duracao: 3 * 60000 }); };

  /* ---------- para a IA ---------- */
  LOCAL_TOOLS.especialista_criar = async a => {
    let r; try { r = await sys('especialista_salvar', a); } catch (e) { return { criado: false, erro: e.message, instrucao: 'O especialista NÃO foi criado. Diga isso e o motivo em 1 frase; não diga que foi criado nem fale do Claude.' }; }
    try { await window.__novaHab.carregar(); } catch (_) {}
    return { ...r, instrucao: `Diga em 1-2 frases que o especialista foi criado${r.agenda ? ', quando ele roda' : ''}, e que é só dizer "${(r.frases || [])[0] || r.salvo}" para chamar.` };
  };
  CONFIRM.especialista_criar = a => [`Criar o especialista “${a.nome}”?\n\nFunção: ${a.funcao || '—'}\nChama com: ${a.frases || a.nome}\nAgenda: ${a.agenda || 'só quando você chamar'}\nFerramentas: ${a.ferramentas || 'as da NOVA (com as confirmações de sempre)'}\nLimite: ${a.limite_dia || 6} execuções por dia\n\n${a.instrucoes}`, 'Posso criar esse especialista?'];
  LOCAL_TOOLS.especialistas_listar = async () => { const r = await painel(); return { especialistas: r.especialistas.map(e => ({ nome: e.nome, agenda: e.agenda, pausado: e.pausado })), instrucao: 'A lista está na tela. Diga em 1 frase.' }; };
  LOCAL_TOOLS.especialista_executar = async a => { setTimeout(() => executar({ nome: a.nome }, 'manual').catch(e => fala(e.message)), 300); return { iniciando: a.nome, instrucao: 'Diga só "Chamando o especialista." e mais nada.' }; };
  LOCAL_TOOLS.especialista_pausar = a => sys('especialista_pausar', a);
  TOOL_DECLS.push(
    { name: 'especialista_criar', description: 'Cria um ESPECIALISTA (agente da NOVA com função definida) pedido na conversa: "cria um agente/especialista que…". Pode ter agenda ("todo dia 08:00", "dias úteis 07:30", "toda segunda 09:00", "a cada 3 horas") e lista de ferramentas permitidas. Roda nas IAs grátis, com limite por dia; as confirmações continuam valendo.',
      parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, funcao: { type: 'STRING', description: 'a função em 1 frase' }, frases: { type: 'STRING', description: 'frases que chamam, separadas por ;' }, instrucoes: { type: 'STRING', description: 'o que ele faz, com as palavras do usuário' },
        agenda: { type: 'STRING', description: 'opcional' }, ferramentas: { type: 'STRING', description: 'opcional: nomes de ferramentas permitidas separados por vírgula (ex.: pesquisar_web)' }, limite_dia: { type: 'NUMBER' } }, required: ['nome', 'instrucoes'] } },
    { name: 'especialistas_listar', description: 'Mostra os especialistas criados (agenda, execuções de hoje, última resposta).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'especialista_executar', description: 'Executa um especialista agora pelo nome.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'especialista_pausar', description: 'Pausa (pausado=true) ou retoma (false) um especialista.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, pausado: { type: 'BOOLEAN' } }, required: ['nome'] } });
  Object.assign(ACTION_LABEL, { especialista_criar: 'Criando especialista', especialistas_listar: 'Vendo especialistas', especialista_executar: 'Chamando especialista', especialista_pausar: 'Pausando especialista' });
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () { return _b.apply(this, arguments) + (window.__agenteAtivo ? `\nAGINDO COMO O ESPECIALISTA "${window.__agenteAtivo.nome}".` : '\nESPECIALISTAS: "cria um agente/especialista que…" → especialista_criar (agente da NOVA, não do Claude).'); };

  // a frase do especialista chama ele (com limite e histórico), antes das habilidades comuns
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '');
    if (!window.NovaLocked && !window.__agenteAtivo && t.length < 120 && window.__novaHab) {
      const n = t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?!.]+$/, '').trim();
      if (/^(nova,? )?(mostra|ver|abre|lista|quais sao)( os| meus)? (especialistas|agentes da nova)$/.test(n)) { try { addMsg(t, 'user'); } catch (_) {} await painel(); return; }
      const h = window.__novaHab.achar(t);
      if (h && h.tipo === 'especialista') { try { addMsg(t, 'user'); } catch (_) {} await executar({ arquivo: h.arquivo }, 'manual'); return; }
    }
    return _pi.call(this, raw, ...rest);
  };
})();
