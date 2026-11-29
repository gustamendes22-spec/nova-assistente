/* NOVA — popups do HUD: mostra na tela o que a NOVA está fazendo e imagens do que ela pesquisa.
   Os popups aparecem numa janela transparente no canto direito, por cima de tudo (mesmo com a NOVA escondida). */
(function () {
  if (typeof executeTool !== 'function' || typeof sysCall !== 'function') return;
  const on = () => cfg.popups !== false;
  const imgsOn = () => cfg.imagensPesquisa !== false;
  const push = p => sysCall('hud_popup', p).catch(() => null);

  // ferramentas internas que não viram popup
  const SKIP = /^(ui_|entalhe_|hud_|atividade_agora$|sugestao_vista$|rotina_por_frase$|pesquisas_status$|telegram_status$|memoria_buscar$|memoria_listar$|buscar_imagens$|imagens_navegar$|fechar_relatorio$|holograma_controle$|modo_trabalho$|rascunho_atualizar$|rascunho_ver$|ler_emails$|ler_email$|ver_whatsapp$|sair_modo_trabalho$|status_pc$|spotify_tocando$|claude_status$|saude$|rotinas_analisar$|ia_local$|planejar_tarefa$|etapa_concluida$)/;
  const ICON = { abrir_programa: '🚀', abrir_site: '🌐', abrir: '📂', mostrar_no_explorador: '📂', listar_pasta: '📂', buscar_arquivos: '🔎', criar_pasta: '📁',
    mover: '➜', mover_varios: '🗂️', copiar: '⧉', renomear: '✏️', enviar_para_lixeira: '🗑️', ler_arquivo_texto: '📄', escrever_arquivo_texto: '💾', criar_pdf: '📑',
    instalar_programa: '⬇️', desinstalar_programa: '🧹', procurar_programa_instalavel: '🔎', criar_lembrete: '⏰', criar_timer: '⏱️', obter_clima: '🌦️',
    spotify_tocar: '🎵', spotify_controle: '🎛️', spotify_abrir: '🎵', controlar_midia: '🎛️', ver_tela: '👁️', clicar_na_tela: '🖱️', claude_programar: '🧑‍💻',
    memoria_salvar: '🧠', memoria_apagar: '🧠', pesquisar_web: '🛰️', pesquisa_em_segundo_plano: '🛰️', mostrar_imagens: '🖼️', analisar_repositorio: '🧬', holograma: '🛸', modo_trabalho: '🛠', rascunho_atualizar: '📝', enviar_para_claude: '🤖', aprovar_trabalho_claude: '✓', desfazer_trabalho_claude: '↶', organizar_pasta: '🗂', organizar_pasta_confirmar: '🗂', desfazer_organizacao: '↶', trabalhar_no_projeto: '🛠', cadastrar_repositorio: '🛠', ler_emails: '✉', ler_email: '✉', ver_whatsapp: '💬', abrir_modelo_3d: '🧊', foto_em_3d: '🧊', criar_imagem: '🎨', noticias: '📰', cotacao: '💹',
    rotina_criar: '⚙️', rotina_executar: '⚙️', telegram_enviar: '📱', telegram_enviar_arquivo: '📱', gerar_relatorio: '🩺', info_sistema: '💻', espaco_em_disco: '💽',
    modo_foco: '🎯', projeto_analisar: '🧬', codigo_buscar: '🔍', codigo_ler: '📜', codigo_editar: '🛠️', codigo_criar_arquivo: '📄', git_status: '🌿', git_log: '🌿', git_diff: '🧾', git_ponto_recuperacao: '🛟', git_area_isolada: '🧪', git_clonar: '⬇️', claude_perguntar: '✳️', claude_continuar_sessao: '🧑‍💻', git_publicar: '🚀', projeto_testar: '🧪', terminal_executar: '⌨️', dev_agentes: '🤖', memoria_editar: '🧠', memoria_exportar: '🧠', despertar: '🌅', gerar_senha: '🔐', sortear: '🎲', desligar_pc: '⏻', fechar_programa: '✖️' };
  const base = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
  const cut = (s, n = 90) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  function titulo(name) {
    const l = (typeof ACTION_LABEL !== 'undefined' && ACTION_LABEL[name]) || name.replace(/_/g, ' ');
    return l.charAt(0).toUpperCase() + l.slice(1);
  }
  function detalhe(name, a) {
    a = a || {};
    switch (name) {
      case 'abrir_programa': return a.nome;
      case 'abrir_site': return String(a.url || '').replace(/^https?:\/\/(www\.)?/, '');
      case 'pesquisar_web': return a.pergunta;
      case 'pesquisa_em_segundo_plano': return a.titulo || a.tarefa;
      case 'mostrar_imagens': return a.consulta;
      case 'spotify_tocar': return a.busca || a.nome || (a.o_que === 'curtidas' ? 'Músicas curtidas' : a.o_que);
      case 'escrever_arquivo_texto': case 'ler_arquivo_texto': case 'abrir': case 'enviar_para_lixeira': case 'criar_pasta': case 'listar_pasta': return base(a.caminho) || a.caminho;
      case 'mover': case 'copiar': return `${base(a.origem)} → ${base(a.destino) || a.destino}`;
      case 'renomear': return `${base(a.caminho)} → ${a.novo_nome}`;
      case 'criar_timer': return a.rotulo || (a.minutos ? a.minutos + ' min' : '');
      case 'criar_lembrete': return a.texto || a.titulo;
      case 'buscar_arquivos': return a.termo || a.extensao;
      case 'obter_clima': return a.cidade || cfg.city;
      case 'instalar_programa': case 'desinstalar_programa': case 'procurar_programa_instalavel': return a.nome || a.id || a.busca;
      case 'claude_programar': return a.tarefa || a.pedido;
      case 'terminal_executar': return a.comando;
      case 'codigo_buscar': return `“${a.termo}” em ${base(a.pasta)}`;
      case 'codigo_ler': case 'codigo_editar': case 'codigo_criar_arquivo': return base(a.caminho);
      case 'claude_perguntar': return String(a.pergunta || '').slice(0, 60);
      case 'git_publicar': return a.mensagem;
      case 'holograma': return String(a.o_que || '');
      case 'criar_imagem': return String(a.descricao_pt || a.descricao_em_ingles || '');
      case 'abrir_modelo_3d': return base(a.caminho);
      case 'analisar_repositorio': return String(a.url || a.pasta || '').replace(/^https?:\/\/(www\.)?github\.com\//, '');
      case 'git_clonar': return String(a.url || '').replace(/^https?:\/\/(www\.)?/, '');
      case 'projeto_analisar': case 'projeto_testar': case 'git_status': case 'git_diff': case 'git_log': case 'git_ponto_recuperacao': return base(a.pasta);
      case 'memoria_salvar': return a.fato || a.texto;
      default: { const v = Object.values(a).find(x => typeof x === 'string' && x.trim()); return v || ''; }
    }
  }
  function resumo(name, a, r) {
    if (!r || typeof r !== 'object') return '';
    if (r.aviso) return r.aviso;
    if (name === 'abrir_programa' && r.aberto) return r.site ? `${r.aberto} (site)` : r.aberto;
    if (name === 'spotify_tocar') return r.tocando ? 'Tocando ' + r.tocando : 'Aberto no Spotify';
    if (name === 'escrever_arquivo_texto' && (r.salvo || r.caminho)) return r.salvo || r.caminho;
    if (name === 'buscar_arquivos') return `${r.encontrados ?? 0} resultado(s)`;
    if (name === 'codigo_buscar') return `${r.encontrados ?? 0} ocorrência(s)`;
    if (name === 'projeto_testar') return r.ok ? `✓ ${r.passaram != null ? r.passaram + ' passaram' : 'testes passaram'}` : `✗ ${r.falharam != null ? r.falharam + ' falharam' : 'falhou'}`;
    if (name === 'terminal_executar') return `saída ${r.codigo_saida} · ${r.segundos}s`;
    if (name === 'claude_perguntar') return r.segundos ? `respondeu em ${r.segundos}s` : '';
    if (name === 'git_publicar') return r.publicado ? r.commit : (r.cancelado ? 'cancelado' : '');
    if (name === 'git_clonar') return r.ja_existia ? 'já estava baixado' : (r.pasta || '');
    if (name === 'projeto_analisar') return [...(r.frameworks || []), ...(r.linguagens || []).slice(0, 2)].join(' · ');
    if (name === 'git_ponto_recuperacao' && r.ponto) return 'Ponto ' + r.ponto;
    if (name === 'pesquisar_web' && r.fontes) return `${(r.fontes || []).length || 'várias'} fonte(s) consultada(s)`;
    if (name === 'pesquisa_em_segundo_plano') return 'Rodando em segundo plano — eu aviso quando terminar';
    if (r.salvo) return r.salvo;
    return '';
  }

  // palavras que atrapalham a busca de imagens
  const STOP = new Set('o a os as um uma uns umas de do da dos das no na nos nas em para pra pro por com sem e ou que qual quais quanto quantos quanta custa custam preco precos preço preços valor valores hoje atual atuais agora melhor melhores mais menos me mim mostra mostre ver veja imagem imagens foto fotos pesquisa pesquise pesquisar procura procure busca buscar sobre como onde quando quem lista loja lojas comparar compara compare monta montar arquivo txt bloco notas area área trabalho salva salvar e é está esta isso esse essa'.split(' '));
  function imgQuery(t) {
    const words = String(t || '').replace(/[“”"'?!.,:;()]/g, ' ').split(/\s+/).filter(Boolean);
    const keep = words.filter(w => !STOP.has(w.toLowerCase()) && !/^\d{4}$/.test(w));
    return (keep.length ? keep : words).slice(0, 6).join(' ');
  }
  let lastGal = { q: '', t: 0 };
  async function galeria(consulta, n) {
    const q = imgQuery(consulta); if (!q) return null;
    if (q === lastGal.q && Date.now() - lastGal.t < 15000) return null;
    lastGal = { q, t: Date.now() };
    const id = 'img' + Date.now().toString(36);
    await push({ id, tipo: 'imagens', consulta: q, carregando: true });
    let r = null; try { r = await sysCall('buscar_imagens', { consulta: q, quantidade: n || 6 }); } catch (_) {}
    await push({ id, tipo: 'imagens', consulta: q, fonte: r && r.fonte, imagens: (r && r.imagens) || [] });
    if (r && r.imagens && r.imagens.length) window.__ultimaGaleria = { consulta: q, imagens: r.imagens.map((im, i) => ({ ...im, numero: i + 1 })), ts: Date.now() };
    return r;
  }
  window.novaGaleria = galeria;

  // ferramenta para a IA mostrar imagens quando o usuário pedir ("me mostra fotos de…")
  LOCAL_TOOLS.mostrar_imagens = async a => {
    const r = await galeria(a.consulta, a.quantidade);
    if (!r) return { mostrando: imgQuery(a.consulta) };
    const imgs = r.imagens || [];
    return { mostrando: r.consulta, quantidade: imgs.length, imagens_numeradas: imgs.map((im, i) => `${i + 1}. ${String(im.titulo || '').slice(0, 70)}`),
      dica: imgs.length ? 'As imagens aparecem numeradas na tela. Para salvar algumas, use salvar_imagens_mostradas com os números.' : undefined, aviso: imgs.length ? undefined : 'Não encontrei imagens.' };
  };
  TOOL_DECLS.push({ name: 'mostrar_imagens', description: 'Mostra na tela um painel com imagens de algo (produto, lugar, animal, pessoa pública, objeto...). Use quando o usuário pedir para ver/mostrar fotos ou imagens, ou disser "como é", "me mostra".', parameters: { type: 'OBJECT', properties: { consulta: { type: 'STRING', description: 'O que buscar, curto, ex.: "SSD NVMe Kingston NV2"' }, quantidade: { type: 'NUMBER' } }, required: ['consulta'] } });
  ACTION_LABEL.mostrar_imagens = 'Mostrando imagens';
  // baixar as imagens para uma pasta (pede confirmação, nunca sobrescreve)
  TOOL_DECLS.push({ name: 'baixar_imagens', description: 'Baixa imagens da internet sobre um assunto e salva numa pasta do computador (padrão: Área de Trabalho\\Imagens - <assunto>). Use quando o usuário pedir para baixar/salvar/guardar imagens ou fotos.', parameters: { type: 'OBJECT', properties: { consulta: { type: 'STRING', description: 'O que buscar, curto' }, quantidade: { type: 'NUMBER', description: 'Quantas (padrão 6, máx. 15)' }, pasta: { type: 'STRING', description: 'Pasta de destino, se o usuário disser' } }, required: ['consulta'] } });
  ACTION_LABEL.baixar_imagens = 'Baixando imagens';
  CONFIRM.baixar_imagens = a => [`Baixar ${a.quantidade || 6} imagens de “${a.consulta}” para ${a.pasta || 'a Área de Trabalho (pasta “Imagens - ' + a.consulta + '”)'}?`, `Posso baixar ${a.quantidade || 6} imagens de ${a.consulta}?`];
  ICON.baixar_imagens = '⬇️';
  // salvar imagens específicas do último painel ("salva a 2 e a 3")
  // navegar/fechar as imagens mostradas ("próxima", "volta", "mostra a 3", "fecha as imagens")
  LOCAL_TOOLS.imagens_navegar = async a => {
    const acao = ['proxima', 'anterior', 'numero', 'fechar'].includes(a.acao) ? a.acao : 'proxima';
    await push({ tipo: 'imagens_ctl', acao, numero: a.numero });
    return { ok: true, acao };
  };
  TOOL_DECLS.push({ name: 'imagens_navegar', description: 'Controla as imagens que estão na tela (mostradas por mostrar_imagens): passar para a próxima, voltar, ir para um número ou fechar. Use quando o usuário disser "próxima", "volta", "mostra a 3", "fecha as imagens", "tira isso da tela".', parameters: { type: 'OBJECT', properties: { acao: { type: 'STRING', enum: ['proxima', 'anterior', 'numero', 'fechar'] }, numero: { type: 'NUMBER', description: 'Número da imagem quando acao = numero' } }, required: ['acao'] } });
  ACTION_LABEL.imagens_navegar = 'Imagens';
  LOCAL_TOOLS.salvar_imagens_mostradas = async a => {
    const g = window.__ultimaGaleria;
    if (!g) throw new Error('Nenhuma imagem foi mostrada ainda. Mostre as imagens primeiro (mostrar_imagens).');
    const nums = (Array.isArray(a.numeros) && a.numeros.length ? a.numeros : g.imagens.map(x => x.numero)).map(Number).filter(n => n >= 1 && n <= g.imagens.length);
    if (!nums.length) throw new Error(`Os números vão de 1 a ${g.imagens.length}.`);
    const r = await sysCall('salvar_imagens', { imagens: g.imagens.filter(x => nums.includes(x.numero)), pasta: a.pasta || '', assunto: g.consulta });
    return { ...r, numeros: nums, aviso: r.baixadas < nums.length ? `Só consegui salvar ${r.baixadas} de ${nums.length} (algum site bloqueou o download).` : undefined };
  };
  TOOL_DECLS.push({ name: 'salvar_imagens_mostradas', description: 'Salva no computador imagens que já estão no painel de imagens da tela, pelos números (ex.: "salva a 2 e a 3" → numeros [2,3]; "salva todas" → sem números). Padrão: Área de Trabalho\\Imagens - <assunto>. Abre a pasta no Explorador no final.', parameters: { type: 'OBJECT', properties: { numeros: { type: 'ARRAY', items: { type: 'NUMBER' }, description: 'Números das imagens no painel' }, pasta: { type: 'STRING', description: 'Pasta de destino, se o usuário disser' } } } });
  ACTION_LABEL.salvar_imagens_mostradas = 'Salvando imagens';
  ICON.salvar_imagens_mostradas = '💾';
  CONFIRM.salvar_imagens_mostradas = a => {
    const g = window.__ultimaGaleria; const nums = Array.isArray(a.numeros) && a.numeros.length ? a.numeros.join(', ') : 'todas';
    return [`Salvar ${nums === 'todas' ? 'todas as imagens' : 'as imagens ' + nums} de “${g ? g.consulta : '?'}” em ${a.pasta || 'Área de Trabalho\\Imagens - ' + (g ? g.consulta : '…')}?`, `Posso salvar ${nums === 'todas' ? 'todas as imagens' : 'as imagens ' + nums}?`];
  };
  // regra para a IA não inventar que salvou
  const _bsp = buildSystemPrompt;
  buildSystemPrompt = function (...a) {
    return _bsp.apply(this, a) + ' IMAGENS: para mostrar imagens use mostrar_imagens; para salvar imagens que já estão na tela use salvar_imagens_mostradas (com os números); para baixar imagens novas use baixar_imagens. NUNCA diga que salvou, baixou ou criou uma pasta sem ter chamado a ferramenta e recebido "salvo: true" — se não chamou, chame agora. Ao terminar, diga o caminho exato da pasta que veio no resultado.';
  };

  let depth = 0, seq = 0;
  async function comPopup(name, args, fn) {
    if (!on() || SKIP.test(name)) return fn();
    const id = 'a' + (++seq) + Date.now().toString(36);
    push({ id, tipo: 'acao', icone: ICON[name] || '⚙️', titulo: titulo(name), detalhe: cut(detalhe(name, args)), estado: 'rodando' });
    try {
      const r = await fn();
      const cancel = r && r.cancelado;
      push({ id, tipo: 'acao', icone: ICON[name] || '⚙️', titulo: titulo(name), detalhe: cut(cancel ? 'Cancelado' : (resumo(name, args, r) || detalhe(name, args))), estado: cancel ? 'erro' : 'ok' });
      return r;
    } catch (e) {
      push({ id, tipo: 'acao', icone: ICON[name] || '⚙️', titulo: titulo(name), detalhe: cut(e.message, 120), estado: 'erro' });
      throw e;
    }
  }

  const _exec = executeTool;
  executeTool = async function (name, args) {
    if (imgsOn() && (name === 'pesquisar_web' || name === 'pesquisa_em_segundo_plano')) {
      const a = args || {}; galeria(a.pergunta || a.titulo || a.tarefa).catch(() => {});
    }
    depth++;
    try { return await comPopup(name, args, () => _exec(name, args)); }
    finally { depth--; }
  };

  // com o Live ligado, o que for digitado vai para a conversa ao vivo (e não para o Gemini comum)
  const _pi = processInput;
  processInput = function (text, ...rest) {
    if (window.Live && Live.on && Live.ws && Live.ws.readyState === 1 && window.liveSendText && text && String(text).trim() && !window.__novaRemote) { window.liveSendText(String(text).trim()); return; }
    return _pi.call(this, text, ...rest);
  };

  // atalhos que não passam pela IA (ex.: "abre o Excel") também ganham popup
  const VIS = /^(abrir_programa|abrir_site|abrir|spotify_abrir|controlar_midia|spotify_controle|criar_timer)$/;
  const _sys = sysCall;
  sysCall = function (name, args) {
    if (depth === 0 && VIS.test(name)) { depth++; return comPopup(name, args, () => _sys(name, args)).finally(() => depth--); }
    return _sys(name, args);
  };
})();
