/* NOVA — OFICINA (modo trabalho): discutir a ideia → rascunho do pedido → Claude Code → revisar.
   1) Com um projeto aberto ("vamos trabalhar"), o usuário conversa com a NOVA (de preferência no modo ao vivo).
      Ela pergunta o que faltar, lê o código quando precisa e vai anotando o RASCUNHO DO PEDIDO na tela.
   2) "Manda pro Claude": mostra o prompt final, pede confirmação, cria ponto de recuperação e envia ao Claude Code.
   3) Painel ao vivo do que o Claude está fazendo (lendo/editando arquivos).
   4) Revisão: o que mudou + testes → Aprovar (commit local) · Pedir ajuste (mesma sessão do Claude) · Desfazer (volta ao ponto). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const atual = () => cfg.projetoAtual || null;
  const proj = () => (atual() && atual().nome) || 'geral';
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const dur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'min ' + (s % 60) + 's'; };

  /* ---------- rascunho ---------- */
  async function mostrarRascunho(r, sub) { return push({ tipo: 'rascunho', projeto: (atual() && atual().nome) || 'Sem projeto aberto', rascunho: r && !r.vazio ? r : {}, sub }); }
  LOCAL_TOOLS.rascunho_atualizar = async a => {
    const r = await sysCall('rascunho_atualizar', { projeto: proj(), ...a });
    await mostrarRascunho(r);
    return { ok: true, rascunho: r, instrucao: 'Anotado na tela. Continue a conversa normalmente (não leia o rascunho em voz alta).' };
  };
  TOOL_DECLS.push({ name: 'rascunho_atualizar', description: 'MODO TRABALHO: anota no RASCUNHO DO PEDIDO (que irá para o Claude Code) o que foi decidido na conversa. Chame sempre que surgir objetivo, mudança, arquivo, critério de pronto, restrição ou dúvida. Listas somam itens; use "remover" para tirar.', parameters: { type: 'OBJECT', properties: {
    objetivo: { type: 'STRING', description: 'O objetivo em 1-2 frases' }, contexto: { type: 'STRING' },
    mudancas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'O que deve mudar/ser criado' }, arquivos: { type: 'ARRAY', items: { type: 'STRING' } },
    criterios: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Como saber que ficou pronto' }, restricoes: { type: 'ARRAY', items: { type: 'STRING' } },
    duvidas: { type: 'ARRAY', items: { type: 'STRING' } },
    remover: { type: 'OBJECT', properties: { mudancas: { type: 'ARRAY', items: { type: 'STRING' } }, arquivos: { type: 'ARRAY', items: { type: 'STRING' } }, criterios: { type: 'ARRAY', items: { type: 'STRING' } }, restricoes: { type: 'ARRAY', items: { type: 'STRING' } }, duvidas: { type: 'ARRAY', items: { type: 'STRING' } } } } } } });
  ACTION_LABEL.rascunho_atualizar = 'Anotando no rascunho';
  LOCAL_TOOLS.rascunho_ver = async () => { const r = await sysCall('rascunho_ver', { projeto: proj() }); await mostrarRascunho(r); return r; };
  TOOL_DECLS.push({ name: 'rascunho_ver', description: 'Mostra/lê o rascunho do pedido atual do modo trabalho.', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.rascunho_ver = 'Rascunho';

  /* ---------- enviar ao Claude Code ---------- */
  let preparado = null, job = null, poll = null, ajustando = false;
  async function preparar(ajuste) {
    const a = atual(); if (!a || !a.pasta) throw new Error('Abra um projeto primeiro ("vamos trabalhar").');
    const p = await sysCall('rascunho_prompt', { projeto: proj(), ajuste: ajuste || undefined });
    preparado = { prompt: p.prompt, pasta: a.pasta, continuar: !!(ajuste || ajustando), objetivo: (p.rascunho && p.rascunho.objetivo) || String(ajuste || '').slice(0, 120) };
    return preparado;
  }
  async function enviar() {
    const p = preparado; if (!p) throw new Error('Nada preparado para enviar.');
    preparado = null;
    const r = await sysCall('claude_programar', { pasta: p.pasta, tarefa: p.prompt, continuar: p.continuar });
    job = { id: r.id, objetivo: p.objetivo, inicio: Date.now(), pasta: p.pasta, ponto: r.ponto_recuperacao };
    ajustando = false;
    sysCall('rascunho_limpar', { projeto: proj(), guardar_como_enviado: true }).catch(() => {});
    push({ tipo: 'rascunho_fechar' });
    acompanhar();
    return r;
  }
  LOCAL_TOOLS.enviar_para_claude = async a => {
    await preparar(a.ajuste);
    const r = await enviar();
    return { enviado: true, id: r.id, ponto_recuperacao: r.ponto_recuperacao, instrucao: 'Diga em UMA frase que mandou para o Claude e que o andamento está na tela. Enquanto isso, podem continuar conversando.' };
  };
  TOOL_DECLS.push({ name: 'enviar_para_claude', description: 'MODO TRABALHO: manda o RASCUNHO DO PEDIDO como prompt para o Claude Code trabalhar no projeto atual (pede confirmação mostrando o prompt). Use SÓ quando o usuário disser para mandar ("manda pro Claude", "pode mandar", "executa"). Em "ajuste", um pedido de correção do que o Claude acabou de fazer (continua a mesma sessão).', parameters: { type: 'OBJECT', properties: { ajuste: { type: 'STRING' } } } });
  ACTION_LABEL.enviar_para_claude = 'Mandando para o Claude Code';
  // confirmação mostra o prompt completo (a IA chama; a confirmação prepara o texto antes)
  CONFIRM.enviar_para_claude = a => {
    const t = window.__promptPrevia || '';
    return [`Mandar para o Claude Code (projeto ${(atual() && atual().nome) || '?'})?\n\n${t.slice(0, 1400)}${t.length > 1400 ? '\n…' : ''}`, 'Posso mandar para o Claude?'];
  };
  // como o CONFIRM é síncrono, mantém a prévia sempre pronta a partir do rascunho atual
  async function atualizarPrevia() { try { const p = await sysCall('rascunho_prompt', { projeto: proj() }); window.__promptPrevia = p.prompt; } catch (_) { window.__promptPrevia = ''; } }
  setInterval(() => { if (atual()) atualizarPrevia(); }, 4000);

  /* ---------- acompanhar ---------- */
  function acompanhar() {
    clearInterval(poll);
    let emCurso = false;
    const tick = async () => {
      if (!job) return clearInterval(poll);
      if (emCurso) return; emCurso = true;   // uma consulta por vez (senão duas viam "concluído" e revisavam duas vezes)
      let s; try { s = await sysCall('claude_status', { id: job.id }); } catch (_) { return; } finally { emCurso = false; }
      if (!job) return;
      if (s.status === 'rodando') {
        const passos = (s.passos || []).slice(-6).reverse();
        return push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE TRABALHANDO', titulo: job.objetivo || s.projeto,
          sub: `${s.agora || 'começando'} · ${dur(Date.now() - job.inicio)}`,
          itens: passos.length ? passos.map(p => ({ n: '•', titulo: `${p.acao} ${p.alvo}`, extra: dur(Date.now() - p.t) + ' atrás' })) : [{ n: '…', titulo: 'lendo o projeto e planejando' }],
          rodape: (s.arquivos_editados || []).length ? `editou: ${s.arquivos_editados.slice(-4).join(', ')}` : 'ponto de recuperação criado antes de começar',
          botoes: [{ rotulo: 'Cancelar', cmd: 'claude_cancelar_job' }], duracao: 2 * 60000 });
      }
      clearInterval(poll); const fim = s; const j = job; job = null;
      revisar(j, fim);
    };
    tick(); poll = setInterval(tick, 3000);
  }

  /* ---------- revisão ---------- */
  let ultimoTrabalho = null;
  async function revisar(j, s) {
    if (s.status !== 'concluido') {
      ultimoTrabalho = { ...j, ponto: s.ponto || j.ponto, soltos: s.soltos_antes, pasta: s.pasta || j.pasta };
      await push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE · ' + (s.status === 'cancelado' ? 'CANCELADO' : 'PROBLEMA'), titulo: j.objetivo || s.projeto, sub: s.erro || s.status,
        itens: [], vazio: s.erro || 'Interrompido.', botoes: s.ponto ? [{ rotulo: '↶ Desfazer o que ele mexeu', cmd: 'oficina_desfazer' }] : [] });
      return;
    }
    let diff = null, testes = null;
    try { diff = await sysCall('git_diff', { pasta: s.pasta || j.pasta, resumo: true }); } catch (_) {}
    await push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE · REVISÃO', titulo: j.objetivo || s.projeto, sub: 'rodando os testes do projeto…', carregando: 'rodando os testes do projeto…' });
    try { testes = await sysCall('projeto_testar', { pasta: s.pasta || j.pasta }); } catch (e) { testes = { erro: e.message }; }
    ultimoTrabalho = { ...j, ponto: s.ponto || j.ponto, soltos: s.soltos_antes, pasta: s.pasta || j.pasta, resumo: s.resumo, testes };
    const linhas = String((diff && diff.resumo) || '').trim().split('\n').filter(Boolean);
    const total = linhas.length ? linhas[linhas.length - 1] : 'sem alterações nos arquivos';
    const tOk = testes && testes.ok === true;
    const tTxt = !testes ? '' : testes.erro ? (/identifiquei como rodar/i.test(String(testes.erro)) ? 'sem testes automáticos no projeto' : 'testes: ' + String(testes.erro).slice(0, 80)) : tOk ? '✓ testes passaram' : /identifiquei como rodar/i.test(String(testes.erro || '')) ? 'sem testes automáticos no projeto' : '✗ testes falharam';
    await push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE · REVISÃO', titulo: j.objetivo || s.projeto,
      sub: `${total}${tTxt ? ' · ' + tTxt : ''}`,
      itens: [{ n: '✎', titulo: s.resumo || 'Concluído.', sub: (s.arquivos_editados || []).join(' · ') },
        ...linhas.slice(0, -1).slice(0, 8).map(l => ({ n: '·', titulo: l.trim() }))],
      rodape: 'o ponto de antes está guardado', duracao: 15 * 60000,
      botoes: [{ rotulo: '✓ Aprovar', cmd: 'oficina_aprovar' }, { rotulo: '✎ Pedir ajuste', cmd: 'oficina_ajuste' }, { rotulo: '↶ Desfazer', cmd: 'oficina_desfazer' }, { rotulo: 'Ver mudanças', cmd: 'oficina_diff' }] });
    if (window.Live && Live.on && window.liveAnnounce) window.liveAnnounce(`O Claude terminou "${j.objetivo}". Resumo: ${s.resumo}. ${tTxt}. Conte em 1-2 frases e pergunte se ele aprova, quer ajuste ou quer desfazer.`);
    else fala(`O Claude terminou. ${s.resumo || ''} ${tTxt}. Quer aprovar, pedir ajuste ou desfazer?`);
  }
  async function aprovar() {
    const t = ultimoTrabalho; if (!t) throw new Error('Não há trabalho do Claude para aprovar.');
    const r = await sysCall('git_commit_local', { pasta: t.pasta, mensagem: t.objetivo || 'Alterações do Claude Code' });
    ultimoTrabalho = null; push({ tipo: 'lista_fechar', id: 'claude' });
    return r;
  }
  async function desfazer() {
    const t = ultimoTrabalho; if (!t || !t.ponto) throw new Error('Não tenho o ponto de recuperação desse trabalho.');
    const r = await sysCall('git_voltar_ponto', { pasta: t.pasta, ponto: t.ponto, novos_desde: t.soltos || undefined });
    ultimoTrabalho = null; push({ tipo: 'lista_fechar', id: 'claude' });
    return r;
  }
  LOCAL_TOOLS.aprovar_trabalho_claude = async () => { const r = await aprovar(); return { ...r, instrucao: 'Diga em uma frase que salvou (commit local) e que para mandar ao GitHub é só pedir para publicar.' }; };
  TOOL_DECLS.push({ name: 'aprovar_trabalho_claude', description: 'MODO TRABALHO: aprova o que o Claude Code acabou de fazer (faz commit LOCAL, não publica).', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.aprovar_trabalho_claude = 'Salvando (commit)';
  CONFIRM.aprovar_trabalho_claude = () => [`Salvar (commit local) o que o Claude fez${ultimoTrabalho && ultimoTrabalho.objetivo ? ': “' + ultimoTrabalho.objetivo + '”' : ''}?`, 'Posso salvar as alterações?'];
  LOCAL_TOOLS.desfazer_trabalho_claude = async () => desfazer();
  TOOL_DECLS.push({ name: 'desfazer_trabalho_claude', description: 'MODO TRABALHO: desfaz o que o Claude Code acabou de fazer (volta ao ponto de recuperação; arquivos novos vão para a Lixeira).', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.desfazer_trabalho_claude = 'Desfazendo';
  CONFIRM.desfazer_trabalho_claude = () => ['Desfazer tudo o que o Claude mexeu nesse trabalho? (volta ao ponto de antes; arquivos novos vão para a Lixeira)', 'Posso desfazer?'];

  // botões dos painéis (clicar já é a autorização)
  H.rasc_enviar = async () => {
    try { const p = await preparar(); const ok = typeof askConfirm === 'function' ? await askConfirm(`Mandar para o Claude Code?\n\n${p.prompt.slice(0, 1400)}`, 'Posso mandar para o Claude?') : true; if (!ok) { preparado = null; return; } await enviar(); fala('Mandei para o Claude. O andamento está na tela.'); }
    catch (e) { addMsg('⚠ ' + e.message, 'sys'); }
  };
  H.rasc_limpar = () => sysCall('rascunho_limpar', { projeto: proj() }).then(() => mostrarRascunho({})).catch(() => {});
  // erro de um botão aparece no próprio painel (em vermelho) e é falado — antes ia só para o Registro
  const avisar = (txt, ok) => push({ tipo: 'lista_aviso', id: 'claude', texto: txt, ok: !!ok });
  const falhou = e => {
    const m = String((e && e.message) || e);
    addMsg('⚠ ' + m, 'sys');
    if (/não sabe seu nome e e-mail/i.test(m)) {
      avisar('⚠ O Git precisa do seu nome e e-mail (uma vez só). Diga para a NOVA: "meu nome no Git é … e o e-mail é …"');
      faltaIdentidade = true;
      if (window.Live && Live.on && window.liveAnnounce) window.liveAnnounce('Não consegui salvar: o Git deste PC ainda não tem nome e e-mail configurados. Peça o nome e o e-mail dele para usar no Git (uma frase), e quando ele disser chame git_configurar_identidade e depois aprovar_trabalho_claude.');
      else fala('Não consegui salvar: o Git ainda não sabe seu nome e e-mail. Me diga o nome e o e-mail que quer usar nos commits, que eu configuro e salvo de novo.');
    } else { avisar('⚠ ' + m.slice(0, 160)); fala('Não deu certo: ' + m.slice(0, 160)); }
  };
  let faltaIdentidade = false;
  H.oficina_aprovar = () => { avisar('salvando…', true); return aprovar().then(r => fala(r.commit ? `Salvo. Commit ${r.sha} com ${r.arquivos} arquivo${r.arquivos > 1 ? 's' : ''}.` : r.aviso), falhou); };
  H.oficina_desfazer = () => { avisar('desfazendo…', true); return desfazer().then(r => fala('Desfeito: voltei ao ponto de antes.' + (r.arquivos_novos_para_lixeira ? ` ${r.arquivos_novos_para_lixeira} arquivo(s) novo(s) foram para a Lixeira.` : '')), falhou); };

  // identidade do Git (nome/e-mail dos commits) — pedida uma vez, com confirmação
  LOCAL_TOOLS.git_configurar_identidade = async a => {
    const r = await sysCall('git_configurar_identidade', { nome: a.nome, email: a.email });
    faltaIdentidade = false;
    return { ...r, instrucao: ultimoTrabalho ? 'Agora chame aprovar_trabalho_claude para salvar o trabalho do Claude.' : 'Diga em uma frase que configurou.' };
  };
  TOOL_DECLS.push({ name: 'git_configurar_identidade', description: 'Configura o nome e o e-mail que o Git deste PC usa nos commits (git config --global user.name/user.email). Use quando salvar/aprovar falhar porque o Git não sabe o nome e e-mail, com os dados que o usuário DISSER (nunca invente).', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, email: { type: 'STRING' } }, required: ['nome', 'email'] } });
  ACTION_LABEL.git_configurar_identidade = 'Configurando o Git';
  CONFIRM.git_configurar_identidade = a => [`Configurar o Git deste PC para assinar os commits como:\n\n${a.nome} <${a.email}>`, 'Posso configurar o Git com esse nome e e-mail?'];
  H.oficina_ajuste = () => { ajustando = true; push({ tipo: 'lista_fechar', id: 'claude' }); mostrarRascunho({}, 'ajuste: diga o que mudar; vai na mesma conversa do Claude'); fala('Certo. O que você quer que ele ajuste?'); };
  H.oficina_diff = async () => {
    const t = ultimoTrabalho; if (!t) return;
    try { const d = await sysCall('git_diff', { pasta: t.pasta }); const txt = String(d.diferencas || d.resumo || '').slice(0, 30000);
      push({ tipo: 'relatorio', id: 'diff', icone: '🧾', rotulo: '◈ MUDANÇAS DO CLAUDE CODE', titulo: t.objetivo || 'Mudanças', sub: t.pasta, texto: '```\n' + txt + '\n```' }); } catch (e) { addMsg('⚠ ' + e.message, 'sys'); }
  };
  H.claude_cancelar_job = () => { if (job) sysCall('claude_cancelar', { id: job.id }).catch(() => {}); };

  /* ---------- comportamento no modo trabalho ---------- */
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () {
    const a = atual();
    return _b.apply(this, arguments) + (a ? `\nOFICINA (modo trabalho, projeto ${a.nome}): você é a parceira de ideias do ${cfg.user || 'usuário'} antes de mandar trabalho ao Claude Code. Discuta de verdade: entenda o objetivo, faça UMA pergunta por vez quando faltar algo (o que, para quem, como saber que ficou pronto), aponte riscos e alternativas curtas; quando precisar, olhe o código (codigo_buscar/codigo_ler/projeto_analisar). A cada decisão chame rascunho_atualizar (sem ler o rascunho em voz alta). Só chame enviar_para_claude quando ele mandar ("manda", "pode mandar", "executa"). Se aprovar falhar porque o Git não sabe nome/e-mail, pergunte os dois e chame git_configurar_identidade e depois aprovar_trabalho_claude. Depois que o Claude terminar: aprovar_trabalho_claude, enviar_para_claude com "ajuste", ou desfazer_trabalho_claude, conforme ele pedir.` : '');
  };
  // ao abrir um projeto, mostra o rascunho que tiver (ou vazio, convidando a conversar)
  const _h = H.trabalhar;
  if (_h) H.trabalhar = d => { _h(d); setTimeout(async () => { try { mostrarRascunho(await sysCall('rascunho_ver', { projeto: (atual() && atual().nome) || 'geral' })); } catch (_) {} }, 2500); };
  const _t = LOCAL_TOOLS.trabalhar_no_projeto;
  if (_t) LOCAL_TOOLS.trabalhar_no_projeto = async a => { const r = await _t(a); setTimeout(async () => { try { mostrarRascunho(await sysCall('rascunho_ver', { projeto: proj() })); } catch (_) {} }, 800); return { ...r, dica: 'O rascunho do pedido está na tela: conversem sobre a ideia e ele vai sendo preenchido.' }; };
  const _s = LOCAL_TOOLS.sair_modo_trabalho;
  if (_s) LOCAL_TOOLS.sair_modo_trabalho = async () => { push({ tipo: 'rascunho_fechar' }); return _s(); };
  window.novaOficina = { preparar, enviar, revisar, aprovar, desfazer, estado: () => ({ job, ultimoTrabalho, ajustando }) };
})();
