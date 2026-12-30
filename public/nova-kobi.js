/* NOVA v1.5 — recursos no estilo Kobi: entalhe (publica estado / recebe comandos), robozinho, personalidades,
   modo só executar, Protocolo Despertar, tarefas, notas, textos rápidos, água, modo foco, senha, sorteio, cotação, notícias, PC.
   Usa as globais do index.html (cfg, saveCfg, state, setState, statusEl, heardEl, level, timers, addTimer, addMsg, reply, speak,
   sysCall, executeTool, processInput, buildSystemPrompt, TOOL_DECLS, LOCAL_TOOLS, CONFIRM, ACTION_LABEL, DESK, beep, norm, weatherText). */
(function () {
  const $ = id => document.getElementById(id);
  const DEF = { ouvirSempre: true, liveChamado: true, liveSilencio: 25, popups: true, imagensPesquisa: true, personalidade: 'padrao', soExecutar: false, despertar: true, despertarMusica: 'curtidas', despertarPlaylist: '', aguaLembrete: true, aguaMeta: 8, visual: 'orbe', corRobo: '#38d6ff' };
  for (const k in DEF) if (cfg[k] === undefined) cfg[k] = DEF[k];
  // tema: preto (padrão; a classe se chama 'ouro') ou azul; vale para esta janela, os painéis flutuantes e a barrinha do topo
  // "cavalo" (preto e branco, com o cavalo) é o padrão desde a 3.23: quem já usava passa para ele uma vez, e pode voltar em Configurar
  if (!cfg.temaCavalo) { cfg.temaCavalo = 1; cfg.tema = 'cavalo'; saveCfg(); }
  window.novaAplicarTema = () => { const t = cfg.tema || 'cavalo'; if (window.NovaCavalo) { NovaCavalo.aplicar(t); dispatchEvent(new Event('nova-tema')); } else document.documentElement.classList.toggle('ouro', t !== 'azul'); document.documentElement.classList.toggle('leve', cfg.desempenho === 'leve'); try { localStorage.setItem('nova.tema', t); } catch (_) {} };
  window.novaAplicarTema();
  const store = { get: k => { try { return JSON.parse(localStorage.getItem('nova.' + k)); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem('nova.' + k, JSON.stringify(v)); } catch (_) {} } };
  const todayStr = () => new Date().toLocaleDateString('sv');

  /* ---------------- personalidades + modo só executar ---------------- */
  const PERS = {
    padrao: { nome: 'Padrão (assistente de filme)', txt: '' },
    divertido: { nome: 'Divertida', txt: 'Personalidade: divertida e animada, faz piadinhas leves e comentários bem-humorados, sem exagerar.' },
    fofo: { nome: 'Fofa', txt: 'Personalidade: fofa e carinhosa, usa diminutivos de vez em quando e demonstra cuidado com o usuário (água, pausas, descanso).' },
    profissional: { nome: 'Profissional', txt: 'Personalidade: profissional, objetiva e formal; zero piadas; vá direto ao ponto.' },
    sarcastico: { nome: 'Sarcástica', txt: 'Personalidade: sarcástica e irônica no estilo de um robô espertinho, com humor ácido mas nunca ofensivo, e sempre ajudando de verdade.' },
    zen: { nome: 'Zen', txt: 'Personalidade: calma, serena e tranquilizadora; fala devagar, incentiva respirar e manter o foco sem pressa.' },
    mordomo: { nome: 'Mordomo', txt: 'Personalidade: mordomo britânico refinado, extremamente educado; trate o usuário por "senhor" ou "senhora" e use frases elegantes.' },
  };
  const _bsp = buildSystemPrompt;
  buildSystemPrompt = function (live) {
    let s = _bsp(live) + (window.novaPresenca?.instrucao() || '');
    const p = PERS[cfg.personalidade];
    if (p && p.txt) s += ' ' + p.txt;
    if (cfg.soExecutar) s += ' MODO SÓ EXECUTAR ATIVO: execute os pedidos com as ferramentas e responda no máximo com 1 a 3 palavras (ex.: "Feito.", "Tocando.", "Pronto."); não ofereça próximos passos nem puxe conversa. Só explique se algo der errado.';
    if (DESK) s += ' Recursos extras: TAREFAS do dia (criar_tarefa, listar_tarefas, concluir_tarefa, apagar_tarefa; "adiciona na minha lista", "o que tenho pra hoje"); use criar_lembrete só quando ele quiser ser avisado numa hora. ' +
      'NOTAS rápidas (anotar, listar_notas). TEXTOS RÁPIDOS: salvar_texto_rapido e copiar_texto_rapido ("copia meu pix" = copiar_texto_rapido com nome pix; se não existir, peça o texto e salve). ' +
      'Cotação de moedas (cotacao), notícias (noticias), estado do PC (status_pc: "como está meu PC", "por que está lento"), fechar programa travado (fechar_programa), desligar/reiniciar depois (agendar_desligamento, cancelar_desligamento). ' +
      'Modo foco/Pomodoro (modo_foco), água (beber_agua), gerar senha forte (gerar_senha: nunca fale a senha em voz alta, ela já vai para a área de transferência), cara ou coroa, dado e sorteios (sortear). ' +
      'PESQUISAS NA INTERNET: para qualquer coisa atual (preços, notícias, lojas, horários) use pesquisar_web; para pesquisas grandes ou que viram arquivo ("pesquisa preços e monta uma lista no bloco de notas na área de trabalho") use pesquisa_em_segundo_plano com salvar_arquivo=true (formato pdf se pedir PDF). Jogos, placares, notícias, eventos, "quem ganhou" e datas que mudam: SEMPRE chame pesquisar_web antes de responder; nunca diga que não há jogo/evento/data sem ter pesquisado (sua memória está desatualizada). "Próximo jogo"/"quando tem" = a partir de HOJE, no ano atual: não troque o ano por conta própria. Pergunta simples ("quando tem jogo") usa pesquisar_web; arquivo só se ele pedir. NUNCA diga "estou pesquisando" ou "vou pesquisar" sem chamar uma dessas ferramentas na mesma resposta; nunca diga que salvou um arquivo sem o resultado confirmar. ' +
      'Você tem um rostinho de robô no topo da tela: use expressao para mostrar emoções quando combinar (feliz, rindo, carinho, descolado, surpreso, bravo, chorando, conseguiu).';
    return s;
  };

  /* ---------------- expressões do robô ---------------- */
  let tempExpr = null, tempUntil = 0, lastActivity = Date.now();
  window.novaExpr = (e, ms = 2500) => { tempExpr = e; tempUntil = Date.now() + ms; };
  function currentExpr() {
    if (tempExpr && Date.now() < tempUntil) return tempExpr;
    const st = typeof state !== 'undefined' ? state : 'idle';
    if (st !== 'idle') lastActivity = Date.now();
    if (window.NovaLocked) return 'dormindo';
    const m = { listening: 'ouvindo', thinking: 'pensando', speaking: 'falando' }[st];
    if (m) return m;
    if (Date.now() - lastActivity > 15 * 60e3) return 'dormindo';
    return cfg.personalidade === 'sarcastico' && Math.floor(Date.now() / 60000) % 7 === 0 ? 'descolado' : 'repouso';
  }

  /* ---------------- água ---------------- */
  function agua() { const a = store.get('agua'); return a && a.d === todayStr() ? a : { d: todayStr(), n: 0, ult: 0 }; }
  // copos marcados no robô enquanto a NOVA completa estava fechada: ao abrir, ela fica com o maior valor de hoje
  if (DESK) setTimeout(() => sysCall('robo_estado', {}).then(r => { const a = agua(); if (r && r.agua > a.n) { a.n = r.agua; store.set('agua', a); } }).catch(() => {}), 1500);
  function beber(n = 1) {
    const a = agua(); a.n = Math.max(0, a.n + n); a.ult = Date.now(); store.set('agua', a);
    window.novaExpr(a.n >= cfg.aguaMeta ? 'conseguiu' : 'feliz', 2500); return a;
  }
  setInterval(() => {
    if (!cfg.aguaLembrete || window.NovaLocked) return;
    const h = new Date().getHours(); if (h < 8 || h >= 22) return;
    const a = agua(), last = Math.max(a.ult || 0, store.get('aguaAviso') || 0, performance.timeOrigin);
    if (a.n < cfg.aguaMeta && Date.now() - last > 2 * 3600e3 && state === 'idle' && !window.__telaCheia) {
      store.set('aguaAviso', Date.now()); window.novaExpr('carinho', 5000);
      window.announce(`Hora de beber água${cfg.user ? ', ' + cfg.user : ''}! Você está com ${a.n} de ${cfg.aguaMeta} copos hoje.`);
    }
  }, 5 * 60e3);

  /* ---------------- modo foco (Pomodoro) ---------------- */
  let focoT = null;
  function modoFoco(min = 25, pausa = 5, ciclos = 1) {
    clearTimeout(focoT);
    let i = 0;
    const ciclo = () => {
      i++; addTimer(min * 60, `Foco ${ciclos > 1 ? i + '/' + ciclos : ''}`.trim());
      focoT = setTimeout(() => {
        if (pausa > 0) addTimer(pausa * 60, 'Pausa');
        if (i < ciclos) focoT = setTimeout(ciclo, pausa * 60e3 + 1500);
      }, min * 60e3 + 1500);
    };
    ciclo();
  }

  /* ---------------- ferramentas locais ---------------- */
  Object.assign(LOCAL_TOOLS, {
    expressao: async a => { window.novaExpr(a.tipo, Math.min(8000, (+a.segundos || 3) * 1000)); return { ok: true }; },
    beber_agua: async a => { const r = beber(+a.copos || 1); return { copos_hoje: r.n, meta: cfg.aguaMeta, faltam: Math.max(0, cfg.aguaMeta - r.n) }; },
    agua_hoje: async () => { const a = agua(); return { copos_hoje: a.n, meta: cfg.aguaMeta }; },
    // no PC o foco roda no robô (conta o tempo mesmo com a NOVA fechada e segura os avisos que podem esperar)
    modo_foco: async a => { if (DESK) { try { const r = await sysCall('foco_iniciar', { minutos: a.minutos || 25, pausa: a.pausa === undefined ? 5 : Math.max(1, +a.pausa), ciclos: a.ciclos || 1, tarefa: a.tarefa || '' }); return { foco_iniciado: true, ...(r && r.result || r) }; } catch (_) {} } const m = Math.max(1, Math.min(180, +a.minutos || 25)), p = Math.max(0, Math.min(60, a.pausa === undefined ? 5 : +a.pausa)), c = Math.max(1, Math.min(8, +a.ciclos || 1)); modoFoco(m, p, c); return { foco_iniciado: `${c} ciclo(s) de ${m} min com pausa de ${p} min` }; },
    parar_foco: async () => { if (DESK) { try { await sysCall('foco_parar', {}); } catch (_) {} } clearTimeout(focoT); timers.filter(t => /^(Foco|Pausa)/.test(t.label) && t.el.isConnected).forEach(t => { clearInterval(t.iv); t.el.remove(); }); return { parado: true }; },
    gerar_senha: async a => {
      const n = Math.max(8, Math.min(64, +a.tamanho || 16));
      const sets = ['abcdefghijkmnopqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789'].concat(a.simbolos === false ? [] : ['!@#$%&*?-_+=']);
      const all = sets.join(''), rnd = k => { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] % k; };
      let s = sets.map(x => x[rnd(x.length)]); while (s.length < n) s.push(all[rnd(all.length)]);
      for (let i = s.length - 1; i > 0; i--) { const j = rnd(i + 1); [s[i], s[j]] = [s[j], s[i]]; }
      const senha = s.join('');
      let copiada = false; if (DESK) { try { await sysCall('copiar_para_area_de_transferencia', { texto: senha }); copiada = true; } catch (_) {} }
      addMsg('🔑 Senha gerada: ' + senha, 'sys');
      return { gerada: true, tamanho: n, copiada_para_area_de_transferencia: copiada, aviso: 'Não fale a senha em voz alta; ela está no registro e na área de transferência.' };
    },
    sortear: async a => {
      const r = k => { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] % k; };
      const tipo = a.tipo || 'moeda';
      window.novaExpr('surpreso', 1800);
      if (tipo === 'moeda') return { resultado: r(2) ? 'cara' : 'coroa' };
      if (tipo === 'dado') { const f = Math.max(2, +a.lados || 6); return { resultado: 1 + r(f), lados: f }; }
      if (tipo === 'opcoes' && (a.opcoes || []).length) return { resultado: a.opcoes[r(a.opcoes.length)] };
      const min = Math.floor(+a.minimo || 1), max = Math.floor(+a.maximo || 100);
      return { resultado: min + r(Math.max(1, max - min + 1)), entre: [min, max] };
    },
  });

  /* ---------------- declarações para a IA ---------------- */
  const O = (props, req) => ({ type: 'OBJECT', properties: props, ...(req ? { required: req } : {}) });
  TOOL_DECLS.push(
    { name: 'expressao', description: 'Muda a expressão do rostinho de robô da NOVA por alguns segundos.', parameters: O({ tipo: { type: 'STRING', enum: ['feliz', 'rindo', 'carinho', 'descolado', 'surpreso', 'bravo', 'chorando', 'conseguiu', 'pensando', 'dormindo'] }, segundos: { type: 'NUMBER' } }, ['tipo']) },
    { name: 'beber_agua', description: 'Registra copos de água que o usuário bebeu hoje ("bebi água").', parameters: O({ copos: { type: 'INTEGER' } }) },
    { name: 'agua_hoje', description: 'Quantos copos de água o usuário bebeu hoje.', parameters: O({}) },
    { name: 'modo_foco', description: 'Liga o modo foco / Pomodoro: timer de foco seguido de pausa, em ciclos.', parameters: O({ minutos: { type: 'INTEGER', description: 'padrão 25' }, pausa: { type: 'INTEGER', description: 'minutos de pausa, padrão 5' }, ciclos: { type: 'INTEGER', description: 'padrão 1' } }) },
    { name: 'parar_foco', description: 'Desliga o modo foco / Pomodoro.', parameters: O({}) },
    { name: 'gerar_senha', description: 'Gera uma senha forte e copia para a área de transferência.', parameters: O({ tamanho: { type: 'INTEGER' }, simbolos: { type: 'BOOLEAN' } }) },
    { name: 'sortear', description: 'Cara ou coroa, rolar dado, número aleatório ou escolher entre opções.', parameters: O({ tipo: { type: 'STRING', enum: ['moeda', 'dado', 'numero', 'opcoes'] }, lados: { type: 'INTEGER' }, minimo: { type: 'INTEGER' }, maximo: { type: 'INTEGER' }, opcoes: { type: 'ARRAY', items: { type: 'STRING' } } }, ['tipo']) },
  );
  if (DESK) TOOL_DECLS.push(
    { name: 'criar_tarefa', description: 'Adiciona uma tarefa na lista do dia do usuário (aparece no topo da tela em "Seu dia").', parameters: O({ texto: { type: 'STRING' }, data: { type: 'STRING', description: 'AAAA-MM-DD; padrão hoje' }, hora: { type: 'STRING', description: 'HH:MM opcional' }, prioridade: { type: 'STRING', enum: ['alta', 'normal', 'baixa'] }, avisar: { type: 'BOOLEAN', description: 'true para também criar um lembrete na hora' } }, ['texto']) },
    { name: 'listar_tarefas', description: 'Lista as tarefas (de hoje por padrão).', parameters: O({ quando: { type: 'STRING', enum: ['hoje', 'todas'] }, incluir_feitas: { type: 'BOOLEAN' } }) },
    { name: 'concluir_tarefa', description: 'Marca uma tarefa como feita (pelo id ou parte do texto).', parameters: O({ id: { type: 'STRING' }, texto: { type: 'STRING' } }) },
    { name: 'apagar_tarefa', description: 'Remove uma tarefa da lista.', parameters: O({ id: { type: 'STRING' }, texto: { type: 'STRING' } }) },
    { name: 'anotar', description: 'Guarda uma nota rápida ("anota aí…").', parameters: O({ texto: { type: 'STRING' } }, ['texto']) },
    { name: 'listar_notas', description: 'Lista ou procura as notas rápidas.', parameters: O({ termo: { type: 'STRING' } }) },
    { name: 'apagar_nota', description: 'Apaga uma nota pelo id.', parameters: O({ id: { type: 'STRING' } }, ['id']) },
    { name: 'salvar_texto_rapido', description: 'Salva um texto que o usuário usa muito (chave pix, e-mail, endereço, assinatura) com um nome.', parameters: O({ nome: { type: 'STRING' }, texto: { type: 'STRING' } }, ['nome', 'texto']) },
    { name: 'copiar_texto_rapido', description: 'Copia um texto rápido salvo para a área de transferência ("copia meu pix"). Sem nome, lista os salvos.', parameters: O({ nome: { type: 'STRING' } }) },
    { name: 'copiar_para_area_de_transferencia', description: 'Copia qualquer texto para a área de transferência.', parameters: O({ texto: { type: 'STRING' } }, ['texto']) },
    { name: 'cotacao', description: 'Cotação atual de moedas (dólar, euro, bitcoin…) em reais.', parameters: O({ moedas: { type: 'STRING', description: 'ex.: USD-BRL,EUR-BRL,BTC-BRL' } }) },
    { name: 'noticias', description: 'Últimas notícias do g1.', parameters: O({ tema: { type: 'STRING', enum: ['geral', 'tecnologia', 'economia', 'esportes', 'politica', 'mundo'] }, quantidade: { type: 'INTEGER' } }) },
    { name: 'status_pc', description: 'Estado do computador: uso de CPU e memória, programas que mais pesam, discos e alertas.', parameters: O({}) },
    { name: 'fechar_programa', description: 'Fecha (força) um programa travado pelo nome do processo.', parameters: O({ nome: { type: 'STRING', description: 'ex.: chrome, spotify, excel' } }, ['nome']) },
    { name: 'agendar_desligamento', description: 'Desliga ou reinicia o PC daqui a X minutos.', parameters: O({ minutos: { type: 'INTEGER' }, acao: { type: 'STRING', enum: ['desligar', 'reiniciar'] } }, ['minutos']) },
    { name: 'cancelar_desligamento', description: 'Cancela um desligamento agendado.', parameters: O({}) },
  );
  Object.assign(CONFIRM, {
    fechar_programa: a => [`Fechar o programa “${a.nome}”? Trabalho não salvo nele pode ser perdido.`, `Posso fechar o ${a.nome}?`],
    agendar_desligamento: a => [`${a.acao === 'reiniciar' ? 'Reiniciar' : 'Desligar'} o computador daqui a ${a.minutos} minuto(s)?`, `Posso ${a.acao === 'reiniciar' ? 'reiniciar' : 'desligar'} o computador em ${a.minutos} minutos?`],
    apagar_tarefa: a => [`Apagar a tarefa “${a.texto || a.id}”?`, 'Posso apagar essa tarefa?'],
    apagar_nota: a => [`Apagar a nota ${a.id}?`, 'Posso apagar essa nota?'],
  });
  Object.assign(ACTION_LABEL, { expressao: 'Fazendo careta', beber_agua: 'Anotando a água', agua_hoje: 'Vendo a água', modo_foco: 'Ligando o foco', parar_foco: 'Parando o foco', gerar_senha: 'Gerando senha', sortear: 'Sorteando',
    criar_tarefa: 'Anotando tarefa', listar_tarefas: 'Vendo tarefas', concluir_tarefa: 'Concluindo tarefa', apagar_tarefa: 'Apagando tarefa', anotar: 'Anotando', listar_notas: 'Lendo notas', apagar_nota: 'Apagando nota',
    salvar_texto_rapido: 'Salvando texto', copiar_texto_rapido: 'Copiando', copiar_para_area_de_transferencia: 'Copiando', cotacao: 'Vendo cotação', noticias: 'Lendo notícias', status_pc: 'Checando o PC',
    fechar_programa: 'Fechando programa', agendar_desligamento: 'Agendando desligamento', cancelar_desligamento: 'Cancelando desligamento' });

  // reações do robô aos resultados
  const QUIET = /^(expressao|listar_|agua_hoje|ver_tela|memoria_buscar|memoria_listar|claude_status|spotify_tocando|musica_atual|status_pc|noticias|cotacao)/;
  const _exec = executeTool;
  executeTool = async function (name, args) {
    try {
      const r = await _exec(name, args);
      if (!QUIET.test(name) && !(r && (r.aviso || r.erro))) window.novaExpr('conseguiu', 2000);
      return r;
    } catch (e) { window.novaExpr('chorando', 3000); throw e; }
  };

  /* ---------------- Protocolo Despertar ---------------- */
  async function despertar() {
    window.novaExpr('feliz', 4000);
    const h = new Date().getHours(), P = window.currentProfile;
    const nome = cfg.user || (P && (P.apelido || P.nome)) || '';
    const parts = [`${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? ', ' + nome : ''}! Protocolo Despertar iniciado.`];
    parts.push(new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) + '.');
    try { parts.push(await weatherText(cfg.city, 0)); } catch (_) {}
    if (DESK) {
      try { const t = await sysCall('listar_tarefas', { quando: 'hoje' }); parts.push(t.total ? `Você tem ${t.total} tarefa${t.total > 1 ? 's' : ''} hoje: ${t.tarefas.slice(0, 3).map(x => x.texto + (x.hora ? ' às ' + x.hora : '')).join('; ')}.` : 'Sua lista de tarefas de hoje está livre.'); } catch (_) {}
      try { const l = (await sysCall('listar_lembretes', {})).lembretes || []; const d = new Date().toLocaleDateString('pt-BR'); const t = l.filter(x => x.quando.startsWith(d)); if (t.length) parts.push(`E ${t.length} lembrete${t.length > 1 ? 's' : ''}: ${t.slice(0, 2).map(x => x.texto + ' às ' + x.quando.slice(-8, -3)).join('; ')}.`); } catch (_) {}
      try { const n = await sysCall('noticias', { tema: 'geral', quantidade: 2 }); if (n.noticias?.length) parts.push('Nas notícias: ' + n.noticias.map(x => x.titulo.replace(/[.!?]+$/, '')).join('. E também: ') + '.'); } catch (_) {}
    }
    const music = DESK && cfg.despertarMusica !== 'nenhuma';
    parts.push(music ? 'Vou colocar uma música para começar o dia.' : 'Tenha um ótimo dia!');
    const text = parts.join(' ');
    if (window.Live && Live.on) { window.announce(text); await new Promise(r => setTimeout(r, 20000)); }
    else { addMsg(text, 'bot'); await speak(text); }
    if (music) {
      const pl = cfg.despertarMusica === 'playlist' && cfg.despertarPlaylist;
      try { const r = await executeTool('spotify_tocar', pl ? { o_que: 'playlist', busca: cfg.despertarPlaylist } : { o_que: 'curtidas' }); if (r && r.aviso) addMsg(r.aviso, 'sys'); } catch (e) { addMsg('Despertar: não consegui tocar a música (' + e.message + ').', 'sys'); }
    }
    return true;
  }
  window.novaDespertar = { should: () => cfg.despertar !== false && new Date().getHours() >= 5 && new Date().getHours() < 12, run: despertar };

  // atalhos de voz rápidos
  const _pi = processInput;
  processInput = async function (raw) {
    if (window.NovaLocked || (window.Live && Live.on)) return _pi(raw);
    const n = norm(raw).replace(/[?.!,]+/g, '').replace(new RegExp('^' + norm(cfg.name) + '\\s+'), '').trim();
    if (/^(bom dia|protocolo despertar|modo despertar|despertar)$/.test(n)) { addMsg(raw, 'user'); return despertar(); }
    if (/^(bebi (agua|um copo( de agua)?|mais um copo)|tomei (agua|um copo de agua))$/.test(n)) { addMsg(raw, 'user'); const a = beber(1); return reply(`Anotado! ${a.n} de ${cfg.aguaMeta} copos hoje.`); }
    if (/^(cara ou coroa|joga uma moeda)$/.test(n)) { addMsg(raw, 'user'); window.novaExpr('surpreso', 1500); return reply(crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'Deu cara!' : 'Deu coroa!'); }
    if (/(obrigad|valeu|te amo|voce e demais)/.test(n)) window.novaExpr('carinho', 3500);
    if (/(kkk|haha|rsrs|piada)/.test(n)) window.novaExpr('rindo', 3000);
    return _pi(raw);
  };

  /* ---------------- modo escondido (só o entalhe) e escuta contínua ---------------- */
  const FUNDO = /[?&]fundo=1/.test(location.search);
  let micErro = false;
  if (typeof rec !== 'undefined' && rec) rec.addEventListener('error', e => { if (/not-allowed|service-not-allowed|audio-capture/.test(e.error)) micErro = true; });
  if (typeof rec !== 'undefined' && rec) rec.addEventListener('result', () => { micErro = false; });
  function autoListen() {
    if(window.novaPresenca?.privada)return;
    if (typeof rec === 'undefined' || !rec || (window.Live && Live.on)) return;   // bloqueada também ouve, mas só o nome (ver handleHeard)
    // apertar para falar: se a escuta contínua estiver ligada, desliga (microfone só quando ele apertar Espaço)
    if (cfg.ouvirSempre === false) { if (continuous) $('btnContinuous').click(); return; }
    if (cfg.ouvirSempre !== false && !continuous) $('btnContinuous').click();
  }
  setTimeout(autoListen, 2500);
  setInterval(autoListen, 20000); // depois de desbloquear, ou se algo desligou a escuta
  // vigia da escuta do nome: religa se o reconhecimento parou sozinho, se ficou "pausado" depois de uma fala que já acabou,
  // ou se o modo ao vivo caiu sem desligar (aí a NOVA não ouvia mais nada)
  let parado = 0, pausado = 0;
  /* diagnóstico da escuta: guarda os eventos do reconhecimento de voz (sem áudio) num arquivo da NOVA, para achar defeitos */
  const DIAG = window.__diagVoz = []; let diagEnv = 0, ultimoAudio = Date.now();
  const dz = (ev, x) => { DIAG.push(new Date().toLocaleTimeString('pt-BR') + ' ' + ev + (x ? ' ' + String(x).slice(0, 80) : '')); if (DIAG.length > 400) DIAG.splice(0, DIAG.length - 400); };
  window.novaDiag = dz;
  function vigiarRec(r) {
    if (!r || r.__diag) return; r.__diag = true;
    ['start', 'audiostart', 'speechstart', 'nomatch', 'end'].forEach(t => { try { r.addEventListener(t, () => { if (t === 'audiostart') ultimoAudio = Date.now(); dz(t, t === 'end' ? `cont=${continuous} pausa=${recPaused} live=${!!(window.Live && Live.on)} bloq=${!!window.NovaLocked}` : ''); }); } catch (_) {} });
    try { r.addEventListener('error', e => dz('erro', e.error + (e.message ? ' ' + e.message : ''))); } catch (_) {}
    try { r.addEventListener('result', e => { ultimoAudio = Date.now(); const x = e.results[e.results.length - 1]; if (x && x.isFinal) dz('ouviu', String(x[0].transcript).trim().split(/\s+/).slice(0, 3).join(' ') + '…'); }); } catch (_) {}   // só o começo (para ver se entendeu o nome)
  }
  if (typeof rec !== 'undefined' && rec) vigiarRec(rec);
  // o reconhecimento do Edge às vezes "trava" sem dar erro: se ficar ligado e sem captar áudio por 2 min, cria um novo
  function renovarRec(motivo) {
    const SRc = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SRc || typeof rec === 'undefined' || !rec) return;
    const velho = rec, novo = new SRc();
    ['onstart', 'onend', 'onerror', 'onresult', 'onaudiostart', 'onspeechstart', 'onnomatch'].forEach(k => { if (velho[k]) novo[k] = velho[k]; });
    novo.lang = velho.lang; novo.interimResults = velho.interimResults; novo.continuous = velho.continuous; novo.maxAlternatives = velho.maxAlternatives;
    velho.onend = null; velho.onerror = null; velho.onresult = null; try { velho.abort(); } catch (_) {}
    rec = novo; recActive = false; vigiarRec(novo); dz('renovou', motivo); ultimoAudio = Date.now();
    setTimeout(() => { try { rec.start(); } catch (_) {} }, 400);
  }
  setInterval(() => {
    if (!DESK || !DIAG.length || DIAG.length === diagEnv) return;
    const novas = DIAG.splice(0); diagEnv = 0;
    sysCall('diag_voz_salvar', { linhas: novas.slice(-200) }).catch(() => {});
  }, 15000);
  setInterval(() => {
    if (typeof rec === 'undefined' || !rec || cfg.ouvirSempre === false) return;
    if (window.Live && Live.on) {
      if (Live.auto && (!Live.ws || Live.ws.readyState !== 1)) { Live.mortoDesde = Live.mortoDesde || Date.now(); if (Date.now() - Live.mortoDesde > 20000) { Live.mortoDesde = 0; try { window.liveStop(); } catch (_) {} addMsg(`⚠ O modo ao vivo caiu; voltei a esperar “${cfg.name}”.`, 'sys'); setTimeout(autoListen, 400); } }
      else Live.mortoDesde = 0;
      return;
    }
    if (!continuous) { autoListen(); return; }
    if (recActive && Date.now() - ultimoAudio > 120000 && !speechSynthesis.speaking) { renovarRec('sem áudio há 2 min'); return; }
    const falando = state === 'speaking' || speechSynthesis.speaking || (typeof pttActive !== 'undefined' && pttActive);
    if (recPaused && !falando) { if (++pausado >= 3) { pausado = 0; recPaused = false; dz('vigia', 'pausa presa'); try { rec.start(); } catch (_) {} } } else pausado = 0;
    if (!recActive && !recPaused && !falando) { if (++parado >= 2) { parado = 0; dz('vigia', 'religou'); try { rec.start(); } catch (e) { if (!/already/i.test(e.message)) dz('vigia-erro', e.message); } } } else parado = 0;
  }, 3000);
  if (DESK) {
    const b = document.createElement('button'); b.id = 'btnHide'; b.textContent = '⤒ Só o entalhe'; b.title = 'Esconde esta janela; a NOVA continua no topo da tela, ouvindo';
    b.onclick = () => sysCall('ui_janela', { acao: 'esconder' }).then(r => { if (!r.escondida) addMsg('Não consegui esconder a janela.', 'sys'); }).catch(e => addMsg(e.message, 'sys'));
    const dock = $('btnSettings') && $('btnSettings').parentNode; if (dock) dock.insertBefore(b, $('btnSettings'));
  }

  // no modo sempre ouvindo, depois de uma pergunta da NOVA dá para responder sem dizer o nome
  const _speak = speak;
  speak = function (text) {
    return _speak(text).then(r => {
      if (continuous && !(window.Live && Live.on) && /\?\s*$/.test(String(text || ''))) {
        oneShot = true; setState('listening', 'Pode responder');
        setTimeout(() => { if (oneShot && state === 'listening') { oneShot = false; setState('idle'); } }, 9000);
      }
      return r;
    });
  };
  Object.assign(CONFIRM, { pesquisa_em_segundo_plano: a => a.salvar_arquivo ? [`Pesquisar na internet e salvar o resultado em “${destino(a)}”?\n\n${String(a.tarefa).slice(0, 300)}`, 'Posso pesquisar e salvar o arquivo na área de trabalho?'] : null });

  /* ---------------- pesquisa na internet (agora ou em segundo plano) ---------------- */
  const JOBS = [];
  const isQuota = e => e && (e.status === 429 || /quota|exceeded|rate.?limit|resource.?exhausted/i.test(e.message || ''));
  const ptErr = e => isQuota(e) ? new Error('A cota gratuita da sua chave do Gemini acabou por agora. Ela volta sozinha mais tarde (normalmente no dia seguinte).') : e;
  let groundingOffUntil = +(store.get('groundOff') || 0);
  // 1) pesquisa do próprio Google (Gemini com google_search) — 2) se a cota dela acabou, a NOVA busca sozinha (DuckDuckGo/Bing) e a IA só organiza
  async function grounded(prompt, timeoutMs, consulta) {
    if (!cfg.key && !cfg.groqKey) throw new Error('Sem a chave do Gemini nas configurações.');
    // com o Groq configurado, a NOVA pesquisa sozinha e o Groq organiza (poupa a cota do Gemini)
    if (cfg.key && Date.now() > groundingOffUntil && !(window.novaPreferGroq && window.novaPreferGroq())) {
      for (let i = 0; i < 2; i++) {
        const ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model || DEFAULTS.model)}:generateContent?key=${encodeURIComponent(cfg.key)}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
            body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: .3, maxOutputTokens: 8192 } }) });
          const j = await r.json();
          if (!r.ok) { const e = new Error(j.error?.message || 'HTTP ' + r.status); e.status = r.status; throw e; }
          const c = j.candidates?.[0] || {};
          const text = (c.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
          if (!text) throw Object.assign(new Error('A pesquisa voltou vazia.'), { status: 503 });
          const fontes = (c.groundingMetadata?.groundingChunks || []).map(g => g.web && g.web.title).filter(Boolean);
          const links = (c.groundingMetadata?.groundingChunks || []).filter(g => g.web && g.web.uri).map(g => ({ titulo: g.web.title || '', url: g.web.uri })).slice(0, 12);
          return { text, fontes: [...new Set(fontes)].slice(0, 8), links, via: 'google' };
        } catch (e) {
          if (isQuota(e) || e.status === 400 || e.status === 403) { groundingOffUntil = Date.now() + 3 * 3600e3; store.set('groundOff', groundingOffUntil); break; }
          if (!(e.name === 'AbortError' || isBusy(e)) || i === 1) break;
          await sleep(1500);
        } finally { clearTimeout(to); }
      }
    }
    if (!DESK) throw new Error('Não consegui pesquisar agora.');
    return searchItself(prompt, consulta || prompt);
  }
  function queriesFrom(t) {
    let q = norm(t).replace(/\b(nova|por favor|pra mim|para mim)\b/g, ' ')
      .replace(/\b(pesquis\w*|procur\w*|busc\w*|ve|veja|olha)\b( (na|pela) internet| no google)?/g, ' ')
      .replace(/\b(e )?(monta|monte|cria|crie|faz|faca|gera|gere|salva|salve|coloca|coloque)\b.*$/, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!q) q = norm(t).slice(0, 80);
    const out = [q];
    if (/preco|valor|quanto custa|barato|comprar/.test(norm(t))) out.push(q.replace(/\b(os |as )?precos? (de |do |da |dos |das )?/, '') + ' preço kabum pichau terabyte mercado livre');
    return [...new Set(out)].slice(0, 2);
  }
  async function searchItself(prompt, consulta) {
    const qs = queriesFrom(consulta), seen = new Set(), docs = [];
    for (const q of qs) {
      let r; try { r = await sysCall('buscar_na_web', { consulta: q, paginas: 4 }); } catch (e) { if (!docs.length && q === qs[qs.length - 1]) throw e; continue; }
      for (const x of r.resultados || []) { if (seen.has(x.url)) continue; seen.add(x.url); docs.push(x); }
    }
    if (!docs.length) throw new Error('Não achei nada na busca da internet.');
    const useG = !!(window.novaPreferGroq && window.novaPreferGroq());   // o Groq grátis aceita textos menores
    const ctx = docs.slice(0, useG ? 9 : 14).map((d, i) => `[${i + 1}] ${d.titulo}\nURL: ${d.url}\nTrecho: ${d.trecho || '-'}${d.texto ? '\nConteúdo da página: ' + d.texto.slice(0, useG ? 1000 : 2200) : ''}`).join('\n\n');
    const sys2 = 'Você organiza resultados de busca na internet. Use SOMENTE as informações dos resultados fornecidos; não invente preços, lojas nem links. Se um dado não aparecer, diga que não encontrou. Responda em português do Brasil.';
    let parts;
    try { parts = await (window.novaInternal || geminiWithFallback)(sys2, [{ role: 'user', parts: [{ text: `${prompt}\n\nRESULTADOS DA BUSCA (${new Date().toLocaleString('pt-BR')}):\n\n${ctx}` }] }], false); }
    catch (e) { throw ptErr(e); }
    const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    if (!text) throw new Error('A IA não conseguiu organizar o resultado.');
    const fontes = [...new Set(docs.slice(0, 14).map(d => { try { return new URL(d.url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } }).filter(Boolean))].slice(0, 8);
    return { text, fontes, links: docs.slice(0, useG ? 9 : 14).map(d => ({ titulo: d.titulo || '', url: d.url })), via: 'busca' };
  }
  window.novaGrounded = grounded;   // o modo Pesquisa usa a mesma pesquisa (Google pelo Gemini; sem cota, a busca da própria NOVA)
  const hojeBR = () => new Date().toLocaleDateString('pt-BR');
  const fileName = s => String(s || 'pesquisa').normalize('NFC').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'pesquisa';
  function destino(a) {
    const desk = window.NOVA_DESKTOP?.folders?.desktop;
    const ext = /^(md|csv|pdf)$/.test(a.formato) ? a.formato : 'txt';
    const nome = fileName(a.nome_arquivo || a.tarefa).replace(/\.(txt|md|csv|pdf)$/i, '');
    return desk ? `${desk}\\${nome}.${ext}` : `${nome}.${ext}`;
  }
  async function runJob(job, a) {
    try {
      const fmt = a.formato === 'csv' ? 'CSV com cabeçalho (separado por ponto e vírgula)' : a.formato === 'md' ? 'Markdown' : a.formato === 'pdf' ? 'Markdown bem organizado para virar um PDF (# títulos, ## seções, - tópicos, tabelas com |)' : 'texto simples bem organizado (sem markdown, use linhas e traços)';
      const prompt = `Data de hoje: ${hojeBR()}. Usuário no Brasil (${cfg.city}). Pesquise na internet AGORA e faça a tarefa abaixo com informações atuais e reais.\n` +
        `Tarefa: ${a.tarefa}\n\nRegras: se envolver preços, liste produto, preço em R$, loja e link quando houver, e avise que preços mudam. Não invente dados; se não achar algo, diga.\n` +
        `Responda EXATAMENTE neste formato:\nRESUMO: (1 ou 2 frases curtas para falar em voz alta, ex.: o menor preço encontrado)\n---\n(o conteúdo completo em ${fmt}${a.salvar_arquivo ? ', pronto para salvar num arquivo' : ''})`;
      const r = await grounded(prompt, 120000, a.tarefa);
      let resumo = '', corpo = r.text;
      const m = r.text.match(/RESUMO:\s*([\s\S]*?)\n-{3,}\s*\n([\s\S]*)/i);
      if (m) { resumo = m[1].trim(); corpo = m[2].trim(); }
      if (r.fontes.length && a.formato !== 'csv') corpo += `\n\nFontes: ${r.fontes.join(', ')}\nPesquisado pela ${cfg.name} em ${new Date().toLocaleString('pt-BR')}.`;
      let salvo = null;
      if (a.salvar_arquivo && DESK) {
        if (a.formato === 'pdf') {   // PDF formatado (o mesmo criar_pdf da NOVA); nunca sobrescreve: tenta "nome (2)"…
          const base = destino(a).replace(/\.pdf$/i, '');
          for (let i = 1; i < 30 && !salvo; i++) {
            try { const w = await sysCall('criar_pdf', { caminho: i === 1 ? base + '.pdf' : `${base} (${i}).pdf`, titulo: job.titulo, conteudo: corpo, abrir_depois: false }); salvo = w.pdf_criado || w.salvo || w.caminho || (i === 1 ? base + '.pdf' : `${base} (${i}).pdf`); }
            catch (e) { if (!/existe/i.test(e.message)) throw e; }
          }
        } else { const w = await sysCall('escrever_arquivo_texto', { caminho: destino(a), conteudo: corpo }); salvo = w.salvo; }
      }
      job.fim = Date.now(); job.ok = true; job.resumo = resumo; job.salvo = salvo;
      try { window.novaOnJobDone && window.novaOnJobDone(job); } catch (_) {}
      addMsg(`🔎 Pesquisa concluída: ${job.titulo}${salvo ? '\n💾 ' + salvo : ''}\n\n${corpo.slice(0, 3000)}${corpo.length > 3000 ? '\n…' : ''}`, 'sys');
      history.push({ role: 'user', parts: [{ text: `[Sistema: a pesquisa em segundo plano "${job.titulo}" terminou. ${salvo ? 'Arquivo salvo em ' + salvo + '. ' : ''}Resultado:\n${corpo.slice(0, 6000)}]` }] }, { role: 'model', parts: [{ text: 'Ok, já tenho o resultado da pesquisa.' }] });
      if (typeof beep === 'function') beep();
      window.novaExpr('conseguiu', 4000);
      window.announce(`${cfg.user ? cfg.user + ', t' : 'T'}erminei ${job.titulo === 'sua pesquisa' ? 'sua pesquisa' : 'a pesquisa sobre ' + job.titulo}. ${resumo}${salvo ? ' Salvei o arquivo ' + salvo.split(/[\\/]/).pop() + (/\\Desktop\\|Área de Trabalho/i.test(salvo) ? ' na área de trabalho.' : '.') : ''}${salvo ? ' Quer que eu abra?' : ''}`);
    } catch (e) {
      e = ptErr(e); job.fim = Date.now(); job.ok = false; job.erro = e.message; try { window.novaOnJobDone && window.novaOnJobDone(job); } catch (_) {}
      window.novaExpr('chorando', 4000);
      addMsg(`🔎 A pesquisa “${job.titulo}” falhou: ${e.message}`, 'sys');
      window.announce(`Não consegui terminar a pesquisa ${job.titulo}. ${e.message}`);
    }
  }
  Object.assign(LOCAL_TOOLS, {
    pesquisar_web: async a => { let r; try { r = await grounded(`Data de hoje: ${hojeBR()}. Usuário no Brasil (${cfg.city}). Pesquise na internet e responda em português, de forma objetiva e com dados atuais: ${a.pergunta}`, 60000, a.pergunta); } catch (e) { throw ptErr(e); } return { resposta: r.text.slice(0, 6000), fontes: r.fontes }; },
    pesquisa_em_segundo_plano: async a => {
      if (!a.tarefa) throw new Error('Diga o que pesquisar.');
      const job = { id: Date.now().toString(36), titulo: String(a.titulo || a.tarefa).slice(0, 80), inicio: Date.now() };
      JOBS.push(job); if (JOBS.length > 20) JOBS.shift();
      runJob(job, a);
      addMsg(`🔎 Pesquisa iniciada: ${job.titulo}${a.salvar_arquivo ? ' → ' + destino(a).split(/[\\/]/).pop() : ''}. Acompanhe no topo da tela; eu aviso quando terminar.`, 'sys');
      return { iniciada: true, id: job.id, arquivo: a.salvar_arquivo ? destino(a) : undefined, instrucao: 'Diga ao usuário que está pesquisando e que vai avisar (falando) quando terminar. Não diga que terminou.' };
    },
    pesquisas_status: async () => ({ pesquisas: JOBS.map(j => ({ titulo: j.titulo, estado: !j.fim ? 'pesquisando há ' + Math.round((Date.now() - j.inicio) / 1000) + ' s' : j.ok ? 'concluída' : 'falhou: ' + j.erro, arquivo: j.salvo || undefined })) }),
  });
  // Rede de segurança: se a IA disser que vai pesquisar mas não chamar a ferramenta, a NOVA começa a pesquisa ela mesma.
  const CLAIM = /(pesquisando|vou pesquisar|iniciando (a )?pesquisa|estou procurando|vou procurar|te aviso quando|aviso quando (terminar|estiver))/;
  window.novaGuard = async (userText, botText) => {
    const u = norm(userText || ''), bt = norm(botText || '');
    if (!CLAIM.test(bt) || !/(pesquis|preco|procur|busca|compar|lista)/.test(u)) return;
    if (JOBS.some(j => Date.now() - j.inicio < 90000)) return;
    // lista sendo montada (ou pedido de lista): quem trabalha é o Navegando, não a pesquisa
    const nn = window.__novaNavegando;
    if (nn && (nn.ocupado?.() || nn.pedidoDeLista?.(userText) || Date.now() - (nn.ultimaLista || 0) < 180000)) return;
    const a = { tarefa: String(userText).trim(), titulo: 'sua pesquisa', nome_arquivo: 'Pesquisa ' + new Date().toLocaleString('pt-BR').replace(/[/:]/g, '-').replace(',', ''), salvar_arquivo: /(txt|pdf|arquivo|bloco de notas|area de trabalho|documento|salva)/.test(u), formato: /pdf/.test(u) ? 'pdf' : 'txt' };
    addMsg('⚠ A IA disse que ia pesquisar mas não começou de verdade. Vou iniciar a pesquisa agora.', 'sys');
    const conf = CONFIRM.pesquisa_em_segundo_plano(a);
    if (conf && !(await askConfirm(conf[0], conf[1]))) return;
    LOCAL_TOOLS.pesquisa_em_segundo_plano(a);
  };
  const _ask = askAI;
  askAI = async function (text) {
    const r = await _ask(text);
    const last = history[history.length - 1];
    if (last && last.role === 'model') window.novaGuard(text, (last.parts || []).map(p => p.text || '').join(' '));
    return r;
  };

  TOOL_DECLS.push(
    { name: 'pesquisar_web', description: 'Pesquisa rápida na internet (Google) e devolve a resposta: notícias, fatos atuais, um preço, horário, resultado de jogo etc. Para pesquisas grandes (comparar vários preços, montar listas, relatórios, salvar arquivo) use pesquisa_em_segundo_plano.', parameters: O({ pergunta: { type: 'STRING' } }, ['pergunta']) },
    { name: 'pesquisa_em_segundo_plano', description: 'Faz uma pesquisa demorada na internet sem travar a conversa (ex.: pesquisar preços em várias lojas e montar uma lista, comparar produtos, levantar informações) e, se pedido, salva o resultado num arquivo na Área de Trabalho. Quando terminar, a NOVA avisa o usuário falando.',
      parameters: O({ tarefa: { type: 'STRING', description: 'O que pesquisar e como organizar, bem detalhado' }, titulo: { type: 'STRING', description: 'Título curto, ex.: "preços de notebook"' }, salvar_arquivo: { type: 'BOOLEAN' }, nome_arquivo: { type: 'STRING', description: 'Nome do arquivo sem pasta, ex.: "Preços notebook"' }, formato: { type: 'STRING', enum: ['txt', 'md', 'csv', 'pdf'], description: 'pdf quando ele pedir PDF/documento' } }, ['tarefa']) },
    { name: 'pesquisas_status', description: 'Mostra o andamento das pesquisas em segundo plano.', parameters: O({}) },
  );
  Object.assign(ACTION_LABEL, { pesquisar_web: 'Pesquisando na internet', pesquisa_em_segundo_plano: 'Iniciando pesquisa', pesquisas_status: 'Vendo pesquisas' });
  // a IA às vezes "pula" para o ano seguinte ("jogos do São Paulo em 2027" em dezembro de 2026) e acha que não há nada:
  // ano futuro que o usuário NÃO escreveu sai da pesquisa, e ela passa a valer "a partir de hoje"
  function semAnoInventado(texto) {
    const ano = new Date().getFullYear(), t = String(texto || '');
    let pedido = ''; try { const u = [...history].reverse().find(m => m.role === 'user' && (m.parts || []).some(p => p.text)); pedido = u ? u.parts.map(p => p.text || '').join(' ') : ''; } catch (_) {}
    let mudou = false;
    const limpo = t.replace(/\b(?:em |de |para |no ano de |temporada )?(20\d\d)\b/g, (m, a) => (+a > ano && !pedido.includes(a)) ? (mudou = true, '') : m).replace(/\s{2,}/g, ' ').trim();
    return mudou ? `${limpo} (a partir de hoje, ${hojeBR()})` : t;
  }
  window.__novaSemAnoInventado = semAnoInventado;
  for (const [n, campo] of [['pesquisar_web', 'pergunta'], ['pesquisa_em_segundo_plano', 'tarefa']]) {
    const f = LOCAL_TOOLS[n]; if (typeof f !== 'function') continue;
    LOCAL_TOOLS[n] = function (a = {}, ...r) { if (a && a[campo]) a = { ...a, [campo]: semAnoInventado(a[campo]), ...(a.titulo ? { titulo: semAnoInventado(a.titulo).replace(/ \(a partir de hoje.*\)$/, '') } : {}) }; return f.call(this, a, ...r); };
  }

  /* ---------------- canal com o entalhe ---------------- */
  let lastPub = '', lastPubT = 0;
  async function publish() {
    if (!DESK) return;
    const est = {
      state: typeof state !== 'undefined' ? state : 'idle', rotulo: statusEl ? statusEl.textContent : '', expr: currentExpr(),
      nivel: Math.round(Math.min(1, Math.max(0, (typeof level === 'number' ? level : 0) - .1)) * 100) / 100,
      legenda: ($('caption') && !$('caption').classList.contains('fade') ? $('caption').textContent : '').slice(-160),
      ouvido: heardEl ? heardEl.textContent.slice(-140) : '',
      timers: timers.filter(t => t.el.isConnected).map(t => ({ rotulo: t.label, fim: t.end })),
      privacidade: window.novaPresenca?.privada === true, tema: cfg.tema || 'cavalo', modo: window.__novaModo || 'central', bloqueada: !!window.NovaLocked, micErro, fundo: FUNDO, visivel: window.__novaVisivel !== false && !document.hidden, pesquisas: JOBS.filter(j => !j.fim).map(j => j.titulo), agua: agua().n, aguaMeta: cfg.aguaMeta, cidade: cfg.city, nome: cfg.name, usuario: cfg.user, vozLive: cfg.liveVoice, liveAtencao: window.NovaEscuta.modo(cfg.liveAtencao), cor: cfg.corRobo, personalidade: cfg.personalidade,
    };
    const j = JSON.stringify(est);
    if (j === lastPub && Date.now() - lastPubT < 2500) return;
    lastPub = j; lastPubT = Date.now();
    try { await sysCall('ui_publicar', { estado: est }); } catch (_) {}
  }
  async function pollCmds() {
    if (!DESK) return;
    const inicio = performance.now();
    let r;
    try { r = await sysCall('ui_comandos', { aguardar: true }); }
    catch (_) { setTimeout(pollCmds, 600); return; }
    // Só um pedido em voo. Se houver outro leitor, mantém o intervalo tradicional.
    setTimeout(pollCmds, r.comandos?.length ? 0 : Math.max(0, 600 - (performance.now() - inicio)));
    for (const c of r.comandos || []) {
      if (c.cmd === 'cotacao') { window.novaAbrirCotacao?.(c.dados?.pedido, c.dados?.agente); continue; }
      if (c.cmd === 'vitrine') { if (!window.NovaLocked) window.abrirVitrineGsm?.(); continue; }   // pedida pelo robô
      if (c.cmd === 'ideias') { if (!window.NovaLocked) window.novaIdeias?.abrir(c.dados || {}); continue; }   // pedida pelo robô
      if (c.cmd === 'palmas') {
        if (window.NovaLocked || window.novaPresenca?.privada) continue;
        if (window.Live?.on) window.novaLiveEscutar?.();
        else if (!window.novaLiveWake?.('') && state !== 'listening') startListening();
        continue;
      }
      if (c.cmd === 'mic_ocupado') { window.__micOcupado = Date.now() + (c.dados && c.dados.on ? 95e3 : 2500); continue; }   // ele está falando no botão do robô: não ouvir "Nova…" junto
      if (c.cmd === 'ouvir') { if (window.Live && Live.on) continue; if (cfg.ouvirSempre === false && window.novaApertarFalar) window.novaApertarFalar(); else if (state !== 'listening') startListening(); }
      else if (c.cmd === 'parar') { speechSynthesis.cancel(); setState('idle'); }
      else if (c.cmd === 'agua') { const a = beber(1); addMsg(`💧 Água: ${a.n} de ${cfg.aguaMeta} copos hoje.`, 'sys'); }
      else if (c.cmd === 'falar' && c.dados && c.dados.texto) processInput(String(c.dados.texto));
      else if (c.cmd === 'despertar') despertar();
      else if (window.__novaCmdHandlers && window.__novaCmdHandlers[c.cmd]) { try { window.__novaCmdHandlers[c.cmd](c.dados); } catch (e) { addMsg('⚠ ' + e.message, 'sys'); } }
    }
  }
  if (DESK) { setInterval(publish, 250); setTimeout(pollCmds, 600); }

  /* ---------------- robô no modo imersivo (opcional) ---------------- */
  let bigBot = null;
  function applyVisual() {
    const box = $('orbbox'); if (!box || !window.Mascot) return;
    let c = $('roboHud');
    if (cfg.visual === 'robo') {
      if (!c) { c = document.createElement('canvas'); c.id = 'roboHud'; c.width = c.height = 640; c.style.cssText = 'position:absolute;height:min(70%,420px);aspect-ratio:1;pointer-events:none'; box.appendChild(c); bigBot = Mascot.create(c, { cor: cfg.corRobo }); }
      c.style.display = ''; $('orb').style.opacity = '0'; bigBot.cor(cfg.corRobo);
    } else if (c) { c.style.display = 'none'; $('orb').style.opacity = ''; }
  }
  setInterval(() => { if (bigBot && cfg.visual === 'robo') { bigBot.set(currentExpr()); bigBot.level(Math.min(1, Math.max(0, (level || 0) - .1))); } }, 120);
  window.addEventListener('load', applyVisual); setTimeout(applyVisual, 500);

  /* ---------------- configurações ---------------- */
  const box = document.createElement('div');
  box.innerHTML = `
    <label>Personalidade</label>
    <select id="cfgPers">${Object.entries(PERS).map(([k, v]) => `<option value="${k}">${v.nome}</option>`).join('')}</select>
    <div class="check"><input type="checkbox" id="cfgOuvirSempre"><span>Sempre ouvindo: diga “${cfg.name}, …” a qualquer hora (mesmo com a janela escondida). Desligado: o microfone só liga quando você aperta Espaço na NOVA (ou Ctrl+Alt+Espaço), e aí abre o modo ao vivo — mais leve.</span></div>
    <label>Filtro de ruído no modo Live</label>
    <select id="cfgLiveFiltro"><option value="normal">Normal (ignora barulho de fundo)</option><option value="forte">Forte (TV/música por perto; fale mais perto do microfone)</option><option value="desligado">Desligado (capta tudo)</option></select>
    <div class="check"><input type="checkbox" id="cfgLiveChamado"><span>Responder no modo Live quando eu chamar “${cfg.name}” (conversa por voz natural; volta a esperar o nome depois de uns segundos em silêncio)</span></div>
    <div class="check"><input type="checkbox" id="cfgPopups"><span>Mostrar popups do que a NOVA está fazendo (na tela, por cima de tudo)</span></div>
    <div class="check"><input type="checkbox" id="cfgImgPesq"><span>Mostrar imagens quando ela pesquisar algo</span></div>
    <div class="check"><input type="checkbox" id="cfgAbertura"><span>Mostrar o resumo sozinho ao abrir a NOVA (padrão: desligado)</span></div>
    <label>Palavras que chamam o resumo do dia (separe por vírgula; vazio = desligado)</label>
    <input id="cfgResumoPalavras" type="text" maxlength="200" placeholder="bom dia, boa tarde, boa noite">
    <label>Tema</label>
    <select id="cfgTema"><option value="cavalo">Preto e branco, com o cavalo</option><option value="ouro">Preto (o de antes)</option><option value="azul">Azul</option></select>
    <label>Desempenho da animação</label>
    <select id="cfgDesempenho"><option value="auto">Automático (economiza quando parada ou na bateria)</option><option value="leve">Leve (notebook mais fresco)</option><option value="maximo">Máximo (sempre fluido)</option></select>
    <label>Desenho do núcleo</label>
    <select id="cfgMotorOrb"><option value="nuvem">Nuvem de pontos (o mais leve)</option><option value="veu">Véu, seda que se dobra</option><option value="eclipse">Eclipse, preto visto pela luz de trás</option><option value="gl">Esfera clássica — placa de vídeo</option><option value="2d">Esfera clássica — processador</option></select>
    <div class="check"><input type="checkbox" id="cfgLimpa"><span>Tela limpa estilo Jarvis (só núcleo, hora e clima; os botões aparecem ao levar o mouse até embaixo)</span></div>
    <div class="check"><input type="checkbox" id="cfgSoExec"><span>Modo só executar (faz sem conversar, responde só “Feito”)</span></div>
    <label>Visual da tela principal</label>
    <select id="cfgVisual"><option value="orbe">Esfera de plasma (HUD)</option><option value="robo">Rostinho de robô</option></select>
    <label>Cor do robô</label>
    <input id="cfgCorRobo" type="color" style="height:34px;padding:2px">
    ${DESK ? `<div class="check"><input type="checkbox" id="cfgEntalhe"><span>Mostrar o entalhe no topo da tela (Ctrl+Alt+H)</span></div>` : ''}
    <div class="check"><input type="checkbox" id="cfgDespertar"><span>Protocolo Despertar: de manhã (ou ao dizer “bom dia”) dá o resumo do dia e toca música</span></div>
    <label>Música do Despertar</label>
    <select id="cfgDespMusica"><option value="curtidas">Minhas músicas curtidas (Spotify)</option><option value="playlist">Uma playlist minha (Spotify)</option><option value="nenhuma">Sem música</option></select>
    <input id="cfgDespPlaylist" placeholder="Nome da playlist" style="margin-top:6px">
    <div class="check"><input type="checkbox" id="cfgAgua"><span>Lembrar de beber água (a cada 2 h, das 8h às 22h)</span></div>
    <label>Meta de copos de água por dia</label>
    <input id="cfgAguaMeta" type="number" min="1" max="20">`;
  const anchor = $('claudeBox') || $('cfgMusicApp');
  if (anchor) anchor.parentNode.insertBefore(box, anchor);
  // o clássico (gl/2d) ou um dos desenhos de poeira (Nuvem, Véu, Eclipse), que trocam na hora
  const desenhoAtual = () => { const m = localStorage.getItem('nova.motorOrb') || 'nuvem'; return m === 'nuvem' ? localStorage.getItem('nova.nucleoDesenho') || 'nuvem' : m; };
  function fill() {
    $('cfgPers').value = cfg.personalidade; $('cfgOuvirSempre').checked = cfg.ouvirSempre !== false; $('cfgLiveChamado').checked = cfg.liveChamado !== false; $('cfgLiveFiltro').value = window.novaFiltroNivel ? window.novaFiltroNivel() : 'normal'; $('cfgPopups').checked = cfg.popups !== false; $('cfgImgPesq').checked = cfg.imagensPesquisa !== false; $('cfgLimpa').checked = cfg.telaLimpa !== false; $('cfgTema').value = cfg.tema || 'cavalo'; $('cfgDesempenho').value = cfg.desempenho || 'auto'; try { $('cfgMotorOrb').value = desenhoAtual(); } catch (_) {} $('cfgAbertura').checked = cfg.aberturaAuto === true; $('cfgResumoPalavras').value = cfg.resumoPalavras == null ? (window.NovaGatilhos ? NovaGatilhos.PADRAO.join(', ') : 'bom dia, boa tarde, boa noite') : cfg.resumoPalavras; $('cfgSoExec').checked = !!cfg.soExecutar; $('cfgVisual').value = cfg.visual; $('cfgCorRobo').value = cfg.corRobo;
    if ($('cfgEntalhe')) $('cfgEntalhe').checked = cfg.entalhe !== false;
    $('cfgDespertar').checked = cfg.despertar !== false; $('cfgDespMusica').value = cfg.despertarMusica; $('cfgDespPlaylist').value = cfg.despertarPlaylist || '';
    $('cfgDespPlaylist').style.display = cfg.despertarMusica === 'playlist' ? '' : 'none';
    $('cfgAgua').checked = !!cfg.aguaLembrete; $('cfgAguaMeta').value = cfg.aguaMeta;
  }
  $('cfgDespMusica').onchange = () => { $('cfgDespPlaylist').style.display = $('cfgDespMusica').value === 'playlist' ? '' : 'none'; };
  $('btnSettings').addEventListener('click', fill);
  $('cfgSave').addEventListener('click', () => {
    cfg.personalidade = $('cfgPers').value; cfg.ouvirSempre = $('cfgOuvirSempre').checked; cfg.liveChamado = $('cfgLiveChamado').checked; cfg.liveFiltro = $('cfgLiveFiltro').value; cfg.popups = $('cfgPopups').checked; cfg.imagensPesquisa = $('cfgImgPesq').checked; cfg.telaLimpa = $('cfgLimpa').checked; cfg.tema = $('cfgTema').value; cfg.desempenho = $('cfgDesempenho').value; try { const mo = $('cfgMotorOrb').value; if (mo !== desenhoAtual()) { if (/^(gl|2d)$/.test(mo)) { localStorage.setItem('nova.motorOrb', mo); setTimeout(() => location.reload(), 900); } else window.novaNucleo.trocar(mo); } } catch (_) {} window.novaAplicarTema && window.novaAplicarTema(); cfg.aberturaAuto = $('cfgAbertura').checked; cfg.resumoPalavras = $('cfgResumoPalavras').value.trim().slice(0, 200); window.novaTelaLimpa && window.novaTelaLimpa(); setTimeout(autoListen, 300); cfg.soExecutar = $('cfgSoExec').checked; cfg.visual = $('cfgVisual').value; cfg.corRobo = $('cfgCorRobo').value;
    if ($('cfgEntalhe')) { const on = $('cfgEntalhe').checked; if (on !== (cfg.entalhe !== false)) sysCall('entalhe_mostrar', { mostrar: on }).catch(() => {}); cfg.entalhe = on; }
    cfg.despertar = $('cfgDespertar').checked; cfg.despertarMusica = $('cfgDespMusica').value; cfg.despertarPlaylist = $('cfgDespPlaylist').value.trim();
    cfg.aguaLembrete = $('cfgAgua').checked; cfg.aguaMeta = Math.max(1, Math.min(20, +$('cfgAguaMeta').value || 8));
    saveCfg(); applyVisual();
  });
  fill();
})();
