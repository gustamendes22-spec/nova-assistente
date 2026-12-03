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
    if (ini.profundo) {
      try {
        window.__mostrarComo = `🧑‍🔧 ${ini.nome}${origem === 'agendado' ? ' (agendado)' : ''}`;
        try { addMsg(`🧑‍🔧 ${ini.nome}: pesquisa profunda começou (várias buscas; pode levar alguns minutos). Acompanhe na Central dos Especialistas.`, 'sys'); } catch (_) {}
        const r = await comLimite(pesquisaProfunda(ini), 15 * 60000, ini.nome);
        resultado = r.texto; fontes = r.fontes;
        try { addMsg(`🧑‍🔧 ${ini.nome}\n\n${resultado}${fontes.length ? '\n\nFontes: ' + fontes.join(' · ') : ''}`, 'bot'); } catch (_) {}
        const resumo = (resultado.match(/RESUMO[^\n]*\n+([^\n]+)/i) || [])[1] || resultado.split('\n').find(l => l.trim().length > 30) || '';
        if (origem === 'manual' && resumo) fala(resumo.replace(/[*#_]/g, '').slice(0, 400));
      } catch (e) { ok = false; resultado = e.message; try { addMsg(`⚠ ${ini.nome}: ${e.message}`, 'sys'); } catch (_) {} }
      finally { window.__agenteAtivo = null; rodando = null; rodandoRun = null; cancelarAtual = null; }
      await sys('especialista_concluir', { run: ini.run, ok, resultado, fontes }).catch(() => {});
      if (origem === 'agendado' && ok) push({ tipo: 'lista', id: 'especialista-' + ini.run, icone: '🧑‍🔧', rotulo: '◈ ESPECIALISTA · ' + ini.nome.toUpperCase(), titulo: ((resultado.match(/RESUMO[^\n]*\n+([^\n]+)/i) || [])[1] || resultado).slice(0, 160), sub: 'relatório agendado · ' + quando(new Date().toISOString()), itens: [], duracao: 15 * 60000,
        botoes: [{ rotulo: 'Ver relatório', cmd: 'especialistas_ver', dados: { run: ini.run } }] });
      return { ok, resultado };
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

  /* ---------- pesquisa profunda: planeja 4-6 buscas, faz uma por uma e escreve um relatório com contexto ---------- */
  const espera = ms => new Promise(r => setTimeout(r, ms));
  const txtDe = parts => ((parts || []).filter(p => p && p.text && !p.thought).map(p => p.text).join('') || '').trim();
  async function pesquisaProfunda(ini) {
    if (typeof window.novaInternal !== 'function' || !LOCAL_TOOLS.pesquisar_web) throw new Error('A pesquisa profunda precisa das IAs grátis configuradas.');
    const prog = (etapa, passo, total) => sys('especialista_progresso', { run: ini.run, etapa, passo, total }).catch(() => {});
    const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    await prog('planejando a pesquisa', 0, 0);
    let perguntas = [];
    try {
      const t = txtDe(await window.novaInternal('Você planeja pesquisas na internet. Responda SÓ com uma lista JSON de strings, sem comentários.',
        [{ role: 'user', parts: [{ text: `Hoje é ${hoje}. Tarefa do especialista "${ini.nome}": ${ini.instrucoes}\n\nDivida em 4 a 6 perguntas de pesquisa diferentes e específicas, cada uma pesquisável no Google, em português: os números atuais; o PORQUÊ (notícias e fatos que explicam o momento); fatores de fora que influenciam; destaques; o que esperar/acompanhar nos próximos dias. Não invente ano. Só o JSON.` }] }]));
      perguntas = JSON.parse((t.match(/\[[\s\S]*\]/) || ['[]'])[0]).map(x => String(x).trim()).filter(x => x.length > 8).slice(0, 6);
    } catch (_) { perguntas = []; }
    if (perguntas.length < 2) { const f = ini.funcao || ini.instrucoes; perguntas = [ini.instrucoes, `Notícias de hoje que explicam: ${f}`, `Fatores externos que influenciam hoje: ${f}`, `O que esperar nos próximos dias: ${f}`]; }
    const achados = [], fontes = new Set();
    for (let i = 0; i < perguntas.length; i++) {
      await prog(`pesquisando ${i + 1}/${perguntas.length}: ${perguntas[i]}`, i + 1, perguntas.length);
      try { const r = await LOCAL_TOOLS.pesquisar_web({ pergunta: perguntas[i] }); achados.push({ p: perguntas[i], r: String((r && r.resposta) || '').slice(0, 3000) }); ((r && r.fontes) || []).forEach(f => fontes.add(String(f))); }
      catch (e) { achados.push({ p: perguntas[i], r: '' }); if (/limite|quota|429|exhaust/i.test(e.message || '')) await espera(20000); }
      await espera(1500);
    }
    const bons = achados.filter(a => a.r.length > 40);
    if (!bons.length) throw new Error('Nenhuma das pesquisas respondeu agora (as IAs grátis podem estar no limite). Tento de novo na próxima.');
    await prog('escrevendo o relatório', perguntas.length, perguntas.length);
    const material = bons.map((a, i) => `### Pesquisa ${i + 1}: ${a.p}\n${a.r}`).join('\n\n').slice(0, 16000);
    let rel = '';
    try {
      rel = txtDe(await window.novaInternal(`Você é o especialista "${ini.nome}" da NOVA. Escreva em português do Brasil um relatório para o Gustavo usando SÓ o material das pesquisas abaixo. Não invente números nem datas; se algo pedido não apareceu, diga que não encontrou. Texto simples (sem markdown pesado), com estas seções curtas, nesta ordem e com estes títulos em maiúsculas: RESUMO (2-3 frases), NÚMEROS (lista com "- "), CONTEXTO — POR QUE (o que explica o momento), DESTAQUES (lista), O QUE ACOMPANHAR (lista). No máximo ~35 linhas.`,
        [{ role: 'user', parts: [{ text: `Hoje é ${hoje}. Tarefa: ${ini.instrucoes}\n\n${material}` }] }]));
    } catch (e) { rel = ''; }
    if (rel.length < 80) rel = 'Não consegui escrever o relatório agora; seguem os achados das pesquisas:\n\n' + bons.map(a => `• ${a.p}\n${a.r.slice(0, 700)}`).join('\n\n');
    return { texto: rel.slice(0, 7800), fontes: [...fontes].slice(0, 12) };
  }

  // durante a execução de um especialista com lista de ferramentas, as outras ficam bloqueadas (de verdade, aqui na tela)
  const _ex = executeTool;
  executeTool = async function (name, args) {
    const a = window.__agenteAtivo;
    if (a && a.ferramentas && a.ferramentas.length && !SEMPRE.has(name) && !a.ferramentas.includes(name))
      return { erro: `O especialista "${a.nome}" não tem permissão para usar ${name}. Permitidas: ${a.ferramentas.join(', ')}. Diga ao usuário o que faltou.` };
    return _ex.apply(this, arguments);
  };
  window.__especialistas = { executar, get rodando() { return rodando; }, parar: () => { if (cancelarAtual) { cancelarAtual(); return true; } return false; } };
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
  Hc.especialistas_ver = d => { if (window.novaAgentes) return window.novaAgentes.abrir(d && d.run ? { run: d.run } : undefined); painel().catch(e => fala(e.message)); };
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
    if (a.profundo === undefined) a.profundo = /pesquis|noticia|cotac|mercado|bolsa|preco|tendenc|analis/.test(Nn(`${a.funcao || ''} ${a.instrucoes || ''}`)) || /pesquisar_web/.test(String(a.ferramentas || ''));
    return a;
  }
  LOCAL_TOOLS.especialista_criar = async a => {
    completar(a); const { __completo, ...dados } = a;
    let r; try { r = await sys('especialista_salvar', dados); } catch (e) { return { criado: false, erro: e.message, instrucao: 'O especialista NÃO foi criado. Diga isso e o motivo em 1 frase; não diga que foi criado nem fale do Claude.' }; }
    try { await window.__novaHab.carregar(); } catch (_) {}
    return { ...r, instrucao: `Diga em 1-2 frases que o especialista foi criado${r.agenda ? ', quando ele roda' : ''}, e que é só dizer "${(r.frases || [])[0] || r.salvo}" para chamar.` };
  };
  CONFIRM.especialista_criar = a => (completar(a), [`Criar o especialista “${a.nome}”?\n\nFunção: ${a.funcao || '—'}\nChama com: ${a.frases || a.nome}\nAgenda: ${a.agenda || 'só quando você chamar'}\nFerramentas: ${a.ferramentas || 'as da NOVA (com as confirmações de sempre)'}\nLimite: ${a.limite_dia || 6} execuções por dia\nPesquisa: ${a.profundo ? 'profunda (várias buscas + relatório com contexto; demora alguns minutos)' : 'rápida'}\n\n${a.instrucoes}`, 'Posso criar esse especialista?']);
  LOCAL_TOOLS.especialistas_listar = async () => { const r = await painel(); return { especialistas: r.especialistas.map(e => ({ nome: e.nome, agenda: e.agenda, pausado: e.pausado })), instrucao: 'A lista está na tela. Diga em 1 frase.' }; };
  LOCAL_TOOLS.especialista_executar = async a => { setTimeout(() => executar({ nome: a.nome }, 'manual').catch(e => fala(e.message)), 300); return { iniciando: a.nome, instrucao: 'Diga só "Chamando o especialista." e mais nada.' }; };
  LOCAL_TOOLS.especialista_pausar = a => sys('especialista_pausar', a);
  TOOL_DECLS.push(
    { name: 'especialista_criar', description: 'Cria um ESPECIALISTA (agente da NOVA com função definida) pedido na conversa: "cria um agente/especialista que…". Pode ter agenda ("todo dia 08:00", "dias úteis 07:30", "toda segunda 09:00", "a cada 3 horas") e lista de ferramentas permitidas. Roda nas IAs grátis, com limite por dia; as confirmações continuam valendo.',
      parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, funcao: { type: 'STRING', description: 'a função em 1 frase' }, frases: { type: 'STRING', description: 'frases que chamam, separadas por ;' }, instrucoes: { type: 'STRING', description: 'o que ele faz, com as palavras do usuário' },
        agenda: { type: 'STRING', description: 'opcional, ex.: "todo dia 08:00" (se ele falou um horário, PREENCHA aqui)' }, profundo: { type: 'BOOLEAN', description: 'pesquisa profunda: várias buscas e relatório com contexto (padrão para especialistas que pesquisam)' }, ferramentas: { type: 'STRING', description: 'opcional: nomes de ferramentas permitidas separados por vírgula (ex.: pesquisar_web)' }, limite_dia: { type: 'NUMBER' } }, required: ['nome', 'instrucoes'] } },
    { name: 'especialista_ajustar', description: 'Muda um especialista já criado: agenda ("todo dia 08:00"), pesquisa profunda (profundo=true/false) ou limite por dia. Ex.: "deixa o especialista de valores mais aprofundado", "muda a agenda dele para dias úteis 9h".', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, agenda: { type: 'STRING' }, profundo: { type: 'BOOLEAN' }, limite_dia: { type: 'NUMBER' } }, required: ['nome'] } },
    { name: 'abrir_central_especialistas', description: 'Abre a CENTRAL DOS ESPECIALISTAS: tela para acompanhar os especialistas (quem está trabalhando, agenda, últimos relatórios, erros).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'especialistas_listar', description: 'Mostra os especialistas criados (agenda, execuções de hoje, última resposta).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'especialista_executar', description: 'Executa um especialista agora pelo nome.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'especialista_pausar', description: 'Pausa (pausado=true) ou retoma (false) um especialista.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, pausado: { type: 'BOOLEAN' } }, required: ['nome'] } });
  LOCAL_TOOLS.especialista_ajustar = async a => { const r = await sys('especialista_ajustar', a); try { await window.__novaHab.carregar(); } catch (_) {} return { ...r, instrucao: 'Diga em 1 frase o que mudou.' }; };
  CONFIRM.especialista_ajustar = a => [`Mudar o especialista “${a.nome}”?\n\n${a.agenda !== undefined ? 'Agenda: ' + (a.agenda || 'só quando você chamar') + '\n' : ''}${a.profundo !== undefined ? 'Pesquisa: ' + (a.profundo ? 'profunda' : 'rápida') + '\n' : ''}${a.limite_dia ? 'Limite por dia: ' + a.limite_dia : ''}`, 'Posso mudar?'];
  LOCAL_TOOLS.abrir_central_especialistas = async () => { if (window.novaAgentes) window.novaAgentes.abrir(); return { aberta: true, instrucao: 'Diga em 1 frase que abriu a Central dos Especialistas.' }; };
  Object.assign(ACTION_LABEL, { especialista_ajustar: 'Ajustando especialista', abrir_central_especialistas: 'Abrindo a Central dos Especialistas' });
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
