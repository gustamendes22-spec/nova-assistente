/* NOVA — linha do tempo, vigias e habilidades (lado da tela/IA).
   - linha_do_tempo: "o que eu estava fazendo ontem às 15h?", "qual site sobre passagens eu abri?" (diário local: programa + janela)
   - vigias: "me avisa quando chegar e-mail do banco", "quando esse produto ficar abaixo de R$ 1.000"
   - habilidades: receitas em texto (pasta de habilidades) que viram comandos — "Nova, modo estudo" */
(function () {
  if (typeof sysCall !== 'function' || typeof TOOL_DECLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const n = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?.!,;:"“”]+/g, ' ').replace(/\s+/g, ' ').trim();

  /* ---------------- linha do tempo ---------------- */
  LOCAL_TOOLS.linha_do_tempo = async a => {
    const r = await sysCall('atividade_buscar', a);
    const dia = String(r.dias_pesquisados || '');
    const fmtDia = d => { const x = new Date(d + 'T12:00'); return isNaN(x) ? d : x.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }); };
    push({ tipo: 'lista', id: 'linha', icone: '🕘', rotulo: '◈ LINHA DO TEMPO', titulo: a.texto ? `“${a.texto}”` : (r.periodo ? `${fmtDia(dia)} · ${r.periodo}` : fmtDia(dia)),
      sub: r.encontrados ? `${r.encontrados} trecho${r.encontrados > 1 ? 's' : ''}${r.encontrados > r.trechos.length ? ` (mostrando ${r.trechos.length})` : ''}` : (r.aviso || 'nada encontrado'),
      itens: (r.trechos || []).map(t => ({ n: t.inicio, titulo: t.janela && t.janela !== '(privado)' ? t.janela : t.programa, sub: `${a.texto || !r.periodo ? fmtDia(t.dia) + ' · ' : ''}${t.inicio}–${t.fim} · ${t.programa}${t.minutos > 1 ? ' · ' + t.minutos + ' min' : ''}` })),
      rodape: 'Fica só no seu PC · programa e título da janela', duracao: 3 * 60000 });
    return r;
  };
  TOOL_DECLS.push({ name: 'linha_do_tempo', description: 'Linha do tempo do que o usuário fazia no PC (programa e título da janela; guardado 30 dias, só no PC). Use para "o que eu estava fazendo ontem às 15h", "qual site sobre X eu abri", "quando eu mexi na planilha Y", "o que eu fiz de manhã".',
    parameters: { type: 'OBJECT', properties: {
      texto: { type: 'STRING', description: 'Palavras para procurar no programa/título da janela (ex.: "passagem", "planilha vendas")' },
      dia: { type: 'STRING', description: 'hoje, ontem, anteontem, segunda…domingo (a última), DD/MM ou AAAA-MM-DD' },
      de: { type: 'STRING', description: 'Hora inicial HH:MM (ex.: "15:00"; só "15" = 15h–15h59)' },
      ate: { type: 'STRING', description: 'Hora final HH:MM' },
      dias: { type: 'NUMBER', description: 'Com texto e sem dia: quantos dias para trás (padrão 7, máx. 30)' } } } });
  ACTION_LABEL.linha_do_tempo = 'Vendo a linha do tempo';

  /* ---------------- vigias ---------------- */
  LOCAL_TOOLS.vigia_criar = a => sysCall('vigia_criar', a);
  LOCAL_TOOLS.vigias_listar = async () => {
    const r = await sysCall('vigias_listar', {});
    const desc = v => v.tipo === 'email' ? `e-mail ${v.de ? 'de ' + v.de : ''}${v.busca ? ' “' + v.busca + '”' : ''}` : v.condicao === 'preco_abaixo' ? `preço abaixo de R$ ${v.valor}${v.ultimo_preco ? ' · agora ' + v.ultimo_preco : ''}` : v.condicao === 'mudou' ? 'quando a página mudar' : `${v.condicao === 'contem' ? 'quando aparecer' : 'quando sumir'} “${v.texto}”`;
    push({ tipo: 'lista', id: 'vigias', icone: '👁', rotulo: '◈ VIGIAS', titulo: r.vigias.length ? `${r.vigias.filter(v => v.ativa).length} ativa(s)` : 'Nenhuma vigia', sub: 'conferem sozinhas e avisam aqui',
      itens: r.vigias.map(v => ({ titulo: v.nome, sub: `${desc(v)} · a cada ${v.a_cada_min} min${v.concluida ? ' · ✓ avisou' : !v.ativa ? ' · pausada' : ''}${v.erro ? ' · ⚠ ' + v.erro : ''}`,
        botoes: [{ rotulo: v.ativa ? 'Pausar' : 'Retomar', cmd: 'vigia_alternar', dados: { id: v.id, ativa: !v.ativa } }, { rotulo: 'Apagar', cmd: 'vigia_apagar', dados: { id: v.id } }] })),
      duracao: 3 * 60000 });
    return r;
  };
  LOCAL_TOOLS.vigia_apagar = a => sysCall('vigia_apagar', a);
  LOCAL_TOOLS.vigia_pausar = a => sysCall('vigia_pausar', a);
  LOCAL_TOOLS.vigia_conferir_agora = a => sysCall('vigia_conferir_agora', a);
  TOOL_DECLS.push(
    { name: 'vigia_criar', description: 'Cria uma vigia que confere sozinha e AVISA o usuário: e-mail novo de alguém/assunto (tipo "email"), ou uma página da internet (tipo "site"): preço abaixo de um valor, texto que aparece/some, ou página que muda. Use para "me avisa quando…", "fica de olho em…", "vigia esse produto".',
      parameters: { type: 'OBJECT', properties: {
        tipo: { type: 'STRING', description: '"email" ou "site"' }, nome: { type: 'STRING', description: 'Nome curto (ex.: "Notebook Dell")' },
        url: { type: 'STRING', description: 'site: endereço completo da página' },
        condicao: { type: 'STRING', description: 'site: "preco_abaixo", "contem", "nao_contem" ou "mudou"' },
        valor: { type: 'NUMBER', description: 'preco_abaixo: valor em reais' }, texto: { type: 'STRING', description: 'contem/nao_contem: texto a procurar (ex.: "esgotado")' },
        perto_de: { type: 'STRING', description: 'preco_abaixo (opcional): pega o primeiro preço depois deste trecho, ex.: "à vista"' },
        de: { type: 'STRING', description: 'email: remetente (nome ou endereço)' }, busca: { type: 'STRING', description: 'email: palavras do assunto/corpo' },
        intervalo_min: { type: 'NUMBER', description: 'De quanto em quanto tempo conferir (site ≥ 15 min, padrão 60; e-mail ≥ 5, padrão 10)' },
        repetir: { type: 'BOOLEAN', description: 'site: continuar avisando depois do primeiro aviso' } }, required: ['tipo'] } },
    { name: 'vigias_listar', description: 'Mostra as vigias (o que a NOVA está vigiando e avisando).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'vigia_apagar', description: 'Apaga uma vigia.', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' }, nome: { type: 'STRING' } } } },
    { name: 'vigia_pausar', description: 'Pausa (ativa=false) ou retoma (ativa=true) uma vigia.', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' }, nome: { type: 'STRING' }, ativa: { type: 'BOOLEAN' } } } },
    { name: 'vigia_conferir_agora', description: 'Confere uma vigia agora (ex.: "como está o preço daquele produto?").', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' }, nome: { type: 'STRING' } } } });
  Object.assign(ACTION_LABEL, { vigia_criar: 'Criando vigia', vigias_listar: 'Vendo vigias', vigia_apagar: 'Apagando vigia', vigia_pausar: 'Ajustando vigia', vigia_conferir_agora: 'Conferindo' });

  /* ---------------- zona azul (eFácil São Roque) ---------------- */
  for (const n of ['zona_azul_renovar', 'zona_azul_perguntas', 'zona_azul_tiquete', 'zona_azul_estacionei', 'zona_azul_sai', 'zona_azul_status', 'zona_azul_conferir_agora', 'zona_azul_entrar', 'zona_azul_carros']) LOCAL_TOOLS[n] = a => sysCall(n, a || {});
  // a IA já desligou a vigia quando ele disse "pode ativar": só desliga se a última fala dele for mesmo de sair/desligar
  const SAIR = /\b(sai|saindo|tirei|peguei o carro|deslig\w*|desativ\w*|para\w*|cancela\w*|chega|nao precisa)\b/;
  LOCAL_TOOLS.zona_azul_sai = a => {
    const u = String(window.__ultimoTextoUsuario || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!(window.Live && Live.on) && u && !SAIR.test(u)) return Promise.resolve({ desligado: false, recusado: true, instrucao: 'NÃO desliguei: ele não pediu para sair/desligar. Se ele pediu para ATIVAR/ligar, chame zona_azul_estacionei.' });
    return sysCall('zona_azul_sai', a || {});
  };
  TOOL_DECLS.push(
    { name: 'zona_azul_estacionei', description: 'Zona azul: "estacionei", "parei o carro", "vigia a zona azul". Liga a vigia do portal eFácil: confere a placa a cada 2 min e avisa alto (voz, tela, Telegram) se o fiscal registrar aviso de estacionamento.',
      parameters: { type: 'OBJECT', properties: { placa: { type: 'STRING', description: 'Placa (só se ele disser outra; as cadastradas ficam guardadas)' }, carro: { type: 'STRING', description: 'Com mais de um carro: o apelido (ex.: carro da esposa) ou a placa' }, horas: { type: 'NUMBER', description: 'Por quantas horas vigiar (padrão 4)' } } } },
    { name: 'zona_azul_captcha', description: 'Zona azul: ele disse as letras do CAPTCHA da emissão do e-Tíquete que a NOVA abriu para cancelar um aviso ("o captcha é 8CAA61"). A NOVA digita e clica em Gerar (só a placa do aviso, só o valor configurado, do saldo).', parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING', description: 'as letras/números do captcha, ou "não" para desistir' } }, required: ['texto'] } },
    { name: 'zona_azul_cancelamento', description: 'Zona azul: liga/desliga o "cancelar aviso com e-Tíquete" (a NOVA abre a emissão de R$ 2 preenchida quando aparece um aviso; o captcha é com ele) e muda o valor.', parameters: { type: 'OBJECT', properties: { ligado: { type: 'BOOLEAN' }, valor: { type: 'NUMBER' } } } },
    { name: 'zona_azul_tiquete', description: 'Zona azul: ele ATIVOU o tíquete ("ativei por 1 hora", "meu tíquete vence às 15:30"). Avisa 10 min antes de vencer (voz, tela, Telegram).', parameters: { type: 'OBJECT', properties: { minutos: { type: 'NUMBER' }, ate: { type: 'STRING', description: 'HH:MM' }, cancelar: { type: 'BOOLEAN' }, carro: { type: 'STRING', description: 'Com mais de um carro: o apelido (ex.: carro da esposa) ou a placa' } } } },
    { name: 'zona_azul_sai', description: 'Zona azul: DESLIGA a vigia. Só quando ele disser que saiu/tirou o carro ou pedir para parar/desligar. Para ligar/ativar use zona_azul_estacionei. Sem dizer o carro, desliga todos.', parameters: { type: 'OBJECT', properties: { carro: { type: 'STRING', description: 'Com mais de um carro: o apelido (ex.: carro da esposa) ou a placa' } } } },
    { name: 'zona_azul_renovar', description: 'Zona azul: dá mais tempo de vigia para quem continua na vaga ("ainda estou na vaga", "renova a zona azul", "vigia mais 2 horas"). Sem dizer o carro, todos os que estão ligados.', parameters: { type: 'OBJECT', properties: { carro: { type: 'STRING', description: 'apelido ou placa' }, horas: { type: 'NUMBER', description: 'padrão 4' } } } },
    { name: 'zona_azul_perguntas', description: 'Zona azul: configura as perguntas automáticas "Estacionou?" (na hora em que ele costuma estacionar) e "Ainda está na vaga?" (antes de a vigia acabar): "para de perguntar se eu estacionei", "pergunta às 10 horas", "não pergunta no Telegram". Sem argumentos, só mostra como está.', parameters: { type: 'OBJECT', properties: { ligado: { type: 'BOOLEAN' }, robo: { type: 'BOOLEAN', description: 'perguntar no robô' }, telegram: { type: 'BOOLEAN', description: 'perguntar no Telegram' }, renovar: { type: 'BOOLEAN', description: 'perguntar antes de a vigia acabar' }, hora: { type: 'STRING', description: 'HH:MM, ou "automática" para aprender' } } } },
    { name: 'zona_azul_status', description: 'Zona azul: só se a vigia está ligada e até quando. Para saber se TEM aviso/multa, use zona_azul_conferir_agora.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'zona_azul_conferir_agora', description: 'Zona azul: confere agora no portal se tem aviso/multa (todos os carros, ou o dito).', parameters: { type: 'OBJECT', properties: { carro: { type: 'STRING', description: 'Com mais de um carro: o apelido (ex.: carro da esposa) ou a placa' } } } },
    { name: 'zona_azul_carros', description: 'Zona azul: carros cadastrados (até 4). Listar (sem argumentos), cadastrar outro (adicionar=placa, apelido), dar apelido (placa + apelido) ou tirar (remover=placa ou apelido).', parameters: { type: 'OBJECT', properties: { adicionar: { type: 'STRING' }, placa: { type: 'STRING' }, apelido: { type: 'STRING' }, remover: { type: 'STRING' } } } },
    { name: 'zona_azul_entrar', description: 'Zona azul: abre o portal do eFácil numa janela para ele fazer o login (a NOVA não vê a senha).', parameters: { type: 'OBJECT', properties: {} } });
  for (const n of ['ligacao_configurar', 'ligacao_testar', 'ligacao_status']) LOCAL_TOOLS[n] = a => sysCall(n, a || {});
  TOOL_DECLS.push(
    { name: 'ligacao_configurar', description: 'Ligação no celular (pelo Telegram, serviço gratuito CallMeBot) quando aparecer aviso novo da zona azul: liga/desliga e guarda o @usuário do Telegram dele ("me liga quando tiver aviso", "meu telegram é @fulano", "para de me ligar").', parameters: { type: 'OBJECT', properties: { usuario: { type: 'STRING', description: '@usuário do Telegram ou número com +55' }, ligado: { type: 'BOOLEAN', description: 'false para desligar' } } } },
    { name: 'ligacao_testar', description: 'Faz uma ligação de teste no celular dele pelo Telegram ("testar ligação", "me liga para testar").', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'ligacao_status', description: 'Se a ligação de aviso no celular está ligada, para qual @usuário e quantas foram hoje.', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { ligacao_configurar: 'Configurando a ligação', ligacao_testar: 'Ligando para testar', ligacao_status: 'Vendo a ligação' });
  (window.__novaCmdHandlers ||= {}).zona_azul_portal = () => sysCall('zona_azul_entrar', {}).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  Object.assign(ACTION_LABEL, { zona_azul_estacionei: 'Ligando a zona azul', zona_azul_sai: 'Desligando a zona azul', zona_azul_renovar: 'Renovando a vigia', zona_azul_perguntas: 'Ajustando as perguntas da zona azul', zona_azul_status: 'Vendo a zona azul', zona_azul_conferir_agora: 'Conferindo o portal', zona_azul_entrar: 'Abrindo o portal' });

  const H = (window.__novaCmdHandlers ||= {});
  H.vigia_alternar = d => sysCall('vigia_pausar', d).then(() => LOCAL_TOOLS.vigias_listar()).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.vigia_apagar = d => sysCall('vigia_apagar', d).then(() => LOCAL_TOOLS.vigias_listar()).catch(e => addMsg('⚠ ' + e.message, 'sys'));

  /* ---------------- habilidades ---------------- */
  let HAB = [], habT = 0;
  async function carregarHab(forcar) {
    if (!forcar && Date.now() - habT < 20000) return HAB;
    try { HAB = (await sysCall('habilidades_listar', {})).habilidades || []; habT = Date.now(); } catch (_) {}
    return HAB;
  }
  setTimeout(() => carregarHab(true), 3000);
  const acharHab = txt => {
    const t = n(txt).replace(new RegExp('^(' + n((typeof cfg !== 'undefined' && cfg.name) || 'nova') + '|nova)\\s+'), '');
    return HAB.find(h => h.frases.some(f => { const fr = n(f); return fr && (t === fr || t === 'ativa ' + fr || t === 'ativar ' + fr || t === 'modo ' + fr || t.startsWith(fr + ' ')); }));
  };
  window.__novaHab = { achar: t => acharHab(t), carregar: () => carregarHab(true) };   // usado nos testes
  const promptHab = (h, extra) => `Execute a habilidade "${h.nome}" criada pelo usuário. Instruções escritas por ele:\n"""\n${h.instrucoes}\n"""${extra ? `\nO que ele disse junto: "${extra}".` : ''}\nCumpra usando suas ferramentas, na ordem que fizer sentido; se faltar algo, pergunte. Ao terminar, diga em uma frase curta o que fez.`;
  LOCAL_TOOLS.habilidade_executar = async a => {
    await carregarHab(true);
    const h = HAB.find(x => n(x.nome) === n(a.nome)) || HAB.find(x => a.nome && (n(x.nome).includes(n(a.nome)) || x.frases.some(f => n(f) === n(a.nome))));
    if (!h) return { erro: 'Habilidade não encontrada.', disponiveis: HAB.map(x => x.nome) };
    return { habilidade: h.nome, instrucoes_do_usuario: h.instrucoes, instrucao: 'Agora cumpra essas instruções com as ferramentas (ações arriscadas continuam pedindo confirmação).' };
  };
  LOCAL_TOOLS.habilidades_listar = async () => {
    const l = await carregarHab(true);
    push({ tipo: 'lista', id: 'habilidades', icone: '✦', rotulo: '◈ HABILIDADES', titulo: l.length ? `${l.length} habilidade(s)` : 'Nenhuma habilidade ainda', sub: 'diga a frase para usar',
      itens: l.map(h => ({ titulo: h.nome, sub: '“' + h.frases.join('” · “') + '”', extra: h.instrucoes.slice(0, 140), botoes: [{ rotulo: 'Usar', cmd: 'hab_usar', dados: { nome: h.nome } }, { rotulo: 'Apagar', cmd: 'hab_apagar', dados: { arquivo: h.arquivo, nome: h.nome } }] })),
      botoes: [{ rotulo: '📂 Abrir pasta', cmd: 'hab_pasta' }], duracao: 3 * 60000 });
    return { habilidades: l.map(h => ({ nome: h.nome, frases: h.frases })) };
  };
  LOCAL_TOOLS.habilidade_criar = async a => { const r = await sysCall('habilidade_salvar', a); await carregarHab(true); return r; };
  LOCAL_TOOLS.habilidade_apagar = async a => { const r = await sysCall('habilidade_apagar', a); await carregarHab(true); return r; };
  LOCAL_TOOLS.habilidades_pasta = () => sysCall('habilidades_pasta', {});
  TOOL_DECLS.push(
    { name: 'habilidade_executar', description: 'Executa uma habilidade do usuário (receita em texto que ele criou). Use quando ele disser o nome/frase de uma habilidade da lista HABILIDADES.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'habilidade_criar', description: 'Cria uma habilidade nova (comando personalizado em texto): nome, frases que ativam e instruções do que fazer. Use para "cria uma habilidade/comando…", "quando eu disser X, faça Y" quando Y precisar de decisão da IA (para sequência fixa de ações, prefira rotina_criar).',
      parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, frases: { type: 'STRING', description: 'Frases que ativam, separadas por ";"' }, instrucoes: { type: 'STRING', description: 'O que fazer, com as palavras do usuário' } }, required: ['nome', 'instrucoes'] } },
    { name: 'habilidades_listar', description: 'Mostra as habilidades (comandos em texto) do usuário.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'habilidade_apagar', description: 'Apaga uma habilidade (vai para a Lixeira).', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'habilidades_pasta', description: 'Abre a pasta das habilidades no Explorador (para editar os arquivos).', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { habilidade_executar: 'Usando habilidade', habilidade_criar: 'Criando habilidade', habilidades_listar: 'Vendo habilidades', habilidade_apagar: 'Apagando habilidade', habilidades_pasta: 'Abrindo a pasta' });
  if (typeof CONFIRM !== 'undefined') {
    CONFIRM.habilidade_criar = a => [`Criar a habilidade “${a.nome}”\nAtiva com: ${a.frases || a.nome}\n\n${a.instrucoes}`, 'Posso criar essa habilidade?'];
    CONFIRM.habilidade_apagar = a => [`Apagar a habilidade “${a.nome}” (vai para a Lixeira).`, 'Posso apagar?'];
  }
  H.hab_usar = d => processInput(d.nome);
  H.hab_apagar = d => (typeof askConfirm === 'function' ? askConfirm(`Apagar a habilidade “${d.nome}” (vai para a Lixeira)?`) : Promise.resolve(true))
    .then(ok => ok && sysCall('habilidade_apagar', d).then(() => LOCAL_TOOLS.habilidades_listar())).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.hab_pasta = () => sysCall('habilidades_pasta', {}).catch(() => {});

  // atalho: a frase da habilidade vai direto, sem depender da IA adivinhar
  if (typeof processInput === 'function') {
    const _pi = processInput;
    processInput = async function (raw, ...rest) {
      if (!window.NovaLocked && raw && String(raw).length < 120) {
        await carregarHab();
        const h = acharHab(raw);
        if (h) {
          const fr = h.frases.map(n).find(f => f && n(raw).includes(f));
          const extra = fr && n(raw).split(fr)[1] && n(raw).split(fr)[1].trim() ? String(raw).trim() : '';
          window.__mostrarComo = String(raw);
          return _pi.call(this, promptHab(h, extra), ...rest);
        }
      }
      return _pi.call(this, raw, ...rest);
    };
  }

  /* zona azul: atalho direto (a resposta "DQZ-1643" sozinha não pode se perder na conversa) */
  if (typeof processInput === 'function') {
    const _pz = processInput;
    const PLACA = /\b([a-z]{3})\s*-?\s*(\d[a-z0-9]\d{2})\b/i;
    let esperandoPlaca = 0;
    const falar = t => (typeof reply === 'function' ? reply(t) : addMsg(t, 'bot'));
    let esperandoCarro = 0, carrosPergunta = [];
    // a resposta cita um dos carros da pergunta? (apelido ou placa) — senão segue a conversa normal
    const citaCarro = t => carrosPergunta.some(c => (c.placa && t.replace(/[^a-z0-9]/g, '').includes(c.placa.toLowerCase().replace(/[^a-z0-9]/g, ''))) || (c.apelido && n(c.apelido).split(' ').filter(w => w.length > 3 && !/^(carro|moto)$/.test(w)).some(w => new RegExp('\\b' + w + '\\b').test(t))) || (c.apelido && t.includes(n(c.apelido))));
    async function ligar(raw, placa, carro) {
      addMsg(raw, 'user');
      try {
        const r = await sysCall('zona_azul_estacionei', placa ? { placa } : carro ? { carro } : {});
        if (r.precisa_placa) { esperandoPlaca = Date.now(); return falar('Qual é a placa do carro?'); }
        if (r.precisa_carro) { esperandoCarro = Date.now(); carrosPergunta = r.carros; return falar(`Qual carro: ${r.carros.map(c => c.apelido ? `${c.apelido} (${c.placa})` : c.placa).join(' ou ')}?`); }
        esperandoPlaca = 0; esperandoCarro = 0;
        if (r.precisa_login) return falar('Abri o portal do eFácil numa janela. Faça o login ali (eu não vejo a senha) e depois diga "estacionei" de novo.');
        const ab = r.avisos_em_aberto_agora || [];
        return falar(`Pronto, estou de olho na zona azul ${r.todos ? 'dos carros ' + r.todos.join(' e ') : r.apelido ? 'do ' + r.apelido + ', placa ' + r.placa : 'da placa ' + r.placa} até ${r.ate}, conferindo a cada ${r.confere_a_cada_min} minutos.` +
          ` Li ${r.avisos_no_historico || 0} aviso${r.avisos_no_historico === 1 ? '' : 's'} no histórico do portal.` +
          (ab.length ? ` Atenção: já existe aviso em aberto (${ab[0].aviso}, ${ab[0].data}${ab[0].local ? ', ' + ab[0].local : ''}).` : ' Nenhum aviso em aberto agora.') +
          ((r.outros_vigiando || []).length ? ` Continuo vigiando também: ${r.outros_vigiando.join(', ')}.` : '') +
          (r.telegram ? ' Se aparecer aviso, também mando no Telegram.' : ' Se quiser o aviso no celular, ligue o Telegram nas configurações.') + ' Quando sair, diga "saí".');
      } catch (e) { return falar('Não consegui ligar a vigia da zona azul: ' + e.message); }
    }
    let ctxZona = 0;
    async function status(raw) {
      addMsg(raw, 'user');
      try { const r = await sysCall('zona_azul_status', {}); ctxZona = Date.now();
        if (r.carros) return falar(r.carros.map(c => `${c.apelido || c.placa}: ${c.ligado ? `vigiando até ${c.ate}${c.ultima_conferida ? ', conferido às ' + c.ultima_conferida : ''}` : 'desligada'}${c.tiquete_ate ? ', tíquete até ' + c.tiquete_ate : ''}`).join('. ') + '.');
        return falar(r.ligado ? `Sim, estou vigiando a zona azul da placa ${r.placa} até ${r.ate}${r.ultima_conferida ? ', última conferida às ' + r.ultima_conferida : ''}.${r.erro ? ' Último problema: ' + r.erro : ''}` : `Não, a vigia da zona azul está desligada${r.placa ? ' (última placa: ' + r.placa + ')' : ''}. Diga "estacionei" para ligar.`); }
      catch (e) { return falar('Não consegui ver a vigia: ' + e.message); }
    }
    processInput = async function (raw, ...rest) {
      const t = n(raw), m = String(raw || '').match(PLACA);
      window.__ultimoTextoUsuario = String(raw || '');
      if (/zona azul/.test(t)) ctxZona = Date.now();
      if (!window.NovaLocked && !(window.Live && Live.on) && t.length < 80) {
        if (esperandoPlaca && Date.now() - esperandoPlaca < 5 * 60000 && m && t.replace(PLACA, '').replace(/\b(placa|e|a|eh|é)\b/g, '').trim().length < 12) return ligar(raw, m[1] + '-' + m[2]);
        if (esperandoCarro && Date.now() - esperandoCarro < 5 * 60000 && t.length < 40 && (citaCarro(t) || /\b(os dois|as duas|ambos|todos)\b/.test(t))) return ligar(raw, m ? m[1] + '-' + m[2] : '', raw);
        if (/^(estacionei|parei o carro|deixei o carro|vigia (a )?zona azul|liga (a )?zona azul)\b/.test(t)) return ligar(raw, m ? m[1] + '-' + m[2] : '', raw);
        if (/^(eu )?(ainda|continuo) (estou |to |esta |estao )?(na vaga|estacionad[oa]s?)$/.test(t) || /^(renova|renovar|renove|continua)( vigiando)? (a )?(vigia( da zona azul)?|zona azul)( por favor)?$/.test(t)) {
          addMsg(raw, 'user'); try { const r = await sysCall('zona_azul_renovar', {}); return falar(`Certo, continuo de olho em ${r.renovados.join(' e ')} até ${r.ate}.`); } catch (e) { return falar(e.message); }
        }
        if (/zona azul/.test(t) && /\b(ligad[ao]|ativ[ao]|ativad[ao]|vigiando|monitorando|verificando|olhando|ate quando)\b/.test(t) && !/^(liga|ativa|pode)/.test(t)) return status(raw);
        if (ctxZona && Date.now() - ctxZona < 3 * 60000 && /^(sim[, ]*)?(pode )?(ativar|ativa|ative|liga|ligar|ligue)( (a|essa) (vigia|zona azul))?( por favor)?$/.test(t)) return ligar(raw, '');
        { // "ativei a zona azul por 1 hora" / "tíquete de 30 minutos" / "meu tíquete vence às 15:30"
          const tq = /(ativei|tiquete|ticket|e-?tiquete|paguei a zona azul|comprei a zona azul)/.test(t);
          const mDur = (/(vence|acaba|termina)/.test(t) ? null : t.match(/(\d+(?:[.,]\d+)?|uma|meia)\s*(h\b|hora|horas|min|minuto|minutos)/)), mAte = String(raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/(?:vence|acaba|termina|ate)\s*(?:as)?\s*(\d{1,2})\s*(?:[:h]|horas?)\s*(\d{2})?/);
          if (tq && (mDur || mAte)) {
            addMsg(raw, 'user'); ctxZona = Date.now();
            let min = 0; if (mDur) { const q = mDur[1] === 'uma' ? 1 : mDur[1] === 'meia' ? 0.5 : +mDur[1].replace(',', '.'); min = /^h|hora/.test(mDur[2]) ? q * 60 : q; if (/meia hora/.test(t) && !/\d/.test(t)) min = 30; if (/(\d+)\s*h(?:ora)?s?\s*e\s*meia/.test(t)) min += 30; }
            try { const r = await sysCall('zona_azul_tiquete', mAte && !mDur ? { ate: mAte[1] + ':' + (mAte[2] || '00') } : { minutos: min });
              return falar(`Certo: seu tíquete vai até ${r.tiquete_ate}. Te aviso às ${r.aviso_as}, 10 minutos antes de vencer${r.telegram ? ', também no Telegram' : ''}.${r.vigia_ligada ? '' : ' Se quiser que eu também vigie os avisos, diga "estacionei".'}`); }
            catch (e) { return falar('Não consegui marcar o tíquete: ' + e.message); }
          }
        }
        // qualquer pergunta sobre aviso/multa (ou "tem alguma zona azul?") confere o portal; "está ligada?"/"até quando?" fica com a IA
        if (/zona azul/.test(t) && /\b(tem|ha|algum|alguma|confere|conferir|verifica|verificar|olha|apareceu|caiu|levei|tomei|chegou)\b/.test(t) && !/\b(ligad[ao]|ativ[ao]|ate quando|vigiando|monitorando)\b/.test(t)) {
          addMsg(raw, 'user');
          try {
            const r = await sysCall('zona_azul_conferir_agora', { carro: raw });
            if (r.carros) {
              const um = c => { const ab = c.avisos.filter(a => !/regulariz|cancelad|pago/i.test(a.situacao || '')); return `${c.apelido || c.placa}: ${ab.length ? `ATENÇÃO, ${ab.length} aviso${ab.length > 1 ? 's' : ''} em aberto (${ab.map(a => a.aviso + ', ' + String(a.data || '').replace(/\s+/g, ' ')).join('; ')})` : 'nenhum aviso em aberto'}`; };
              return falar('Conferi o portal. ' + r.carros.map(um).join('. ') + '.');
            }
            const av = r.avisos || [], ab = av.filter(a => !/regulariz|cancelad|pago/i.test(a.situacao || ''));
            const um = a => `${a.aviso}, ${String(a.data || '').replace(/\s+/g, ' ')}${a.local ? ', ' + a.local.replace(/\s+/g, ' ') : ''} (${a.situacao || 'sem situação'})`;
            return falar(!av.length ? `Conferi o portal: nenhum aviso para a placa ${r.placa}.`
              : ab.length ? `Atenção: ${ab.length === 1 ? 'tem 1 aviso em aberto' : 'tem ' + ab.length + ' avisos em aberto'} na placa ${r.placa}: ${ab.map(um).join('; ')}.`
              : `Conferi o portal: nenhum aviso em aberto na placa ${r.placa}. O mais recente é o ${um(av[0])}.`);
          } catch (e) { return falar('Não consegui conferir o portal: ' + e.message); }
        }
        if (ctxZona && Date.now() - ctxZona < 3 * 60000 && /^(sim[, ]*)?(pode )?(desligar|desliga|desligue|parar|para|desativar|desativa)( (a|essa) (vigia|zona azul))?( por favor)?$/.test(t)) {
          addMsg(raw, 'user'); try { const r = await sysCall('zona_azul_sai', {}); return falar(r.estava_ligado ? 'Certo, parei de vigiar a zona azul.' : 'A vigia da zona azul já estava desligada.'); } catch (e) { return falar('Não consegui desligar: ' + e.message); }
        }
        if (/^(sai( da vaga| do estacionamento| da zona azul)?|tirei o carro( da vaga)?|peguei o carro|desliga (a )?zona azul|para (a )?zona azul|pode parar (a )?zona azul)$/.test(t) || /^(sai|tirei|peguei) (com )?(o |a )?(carro|moto)\b.{2,30}$/.test(t)) {
          addMsg(raw, 'user'); esperandoPlaca = 0;
          const qual = /^(sai|tirei|peguei) (com )?(o |a )?(carro|moto)\b.{2,30}$/.test(t) && !/^(tirei o carro( da vaga)?|peguei o carro)$/.test(t) ? raw : '';
          try { const r = await sysCall('zona_azul_sai', qual ? { carro: qual } : {}); return falar(r.estava_ligado ? `Certo, parei de vigiar ${r.desligados && r.desligados.length ? r.desligados.join(' e ') : 'a zona azul'}.${(r.ainda_vigiando || []).length ? ' Continuo vigiando: ' + r.ainda_vigiando.join(', ') + '.' : ''}` : 'A vigia da zona azul já estava desligada.'); }
          catch (e) { return falar('Não consegui desligar: ' + e.message); }
        }
      }
      return _pz.call(this, raw, ...rest);
    };
  }

  /* ---------------- regras para a IA ---------------- */
  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function (...a) {
      let s = _b.apply(this, a);
      s += ' LINHA DO TEMPO: "o que eu estava fazendo às X", "qual site/arquivo sobre Y eu abri", "quando mexi em Z" → linha_do_tempo (para o resumo geral do dia, atividade_resumo).' +
        ' VIGIAS: "me avisa quando chegar e-mail de…", "fica de olho no preço…", "avisa quando aparecer/sumir…" → vigia_criar (site precisa do endereço; se ele não deu, pergunte). Depois de criar vigia de preço, diga o preço que encontrou para ele confirmar. Listar/pausar/apagar: vigias_listar, vigia_pausar, vigia_apagar.' +
        ' ZONA AZUL (eFácil São Roque): "ativei por 1 hora"/"tíquete vence às 15h" → zona_azul_tiquete; "estacionei"/"parei o carro" → zona_azul_estacionei; "saí"/"tirei o carro" → zona_azul_sai; "tem aviso/alguma zona azul?" → zona_azul_conferir_agora (não zona_azul_status). Se precisar de login, ele mesmo entra na janela que a NOVA abre (nunca peça a senha). A NOVA só avisa; não paga nem regulariza.' +
        ' HABILIDADES: comandos em texto criados pelo usuário → habilidade_executar pelo nome; criar → habilidade_criar.';
      if (HAB.length) s += ' HABILIDADES DISPONÍVEIS: ' + HAB.slice(0, 20).map(h => `${h.nome} (“${h.frases.slice(0, 2).join('”, “')}”)`).join('; ') + '.';
      return s;
    };
  }
})();
