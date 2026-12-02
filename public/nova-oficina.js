/* NOVA — OFICINA (modo trabalho): discutir a ideia → rascunho do pedido → Claude Code → revisar.
   1) Com um projeto aberto ("vamos trabalhar"), o usuário conversa com a NOVA (de preferência no modo ao vivo).
      Ela pergunta o que faltar, lê o código quando precisa e vai anotando o RASCUNHO DO PEDIDO na tela.
   2) "Manda pro Claude": mostra o prompt final, pede confirmação, cria ponto de recuperação e envia ao Claude Code.
   3) Painel ao vivo do que o Claude está fazendo (lendo/editando arquivos).
   4) Revisão: o que mudou + testes → Aprovar (commit local) · Pedir ajuste (mesma sessão do Claude) · Desfazer (volta ao ponto). */
(function () {
  // título curto para os avisos (o pedido inteiro pode ter páginas, como o de corrigir o que os agentes apontaram)
  // mensagem de commit curta (o pedido ao Claude pode ter páginas)
  const msgCommit = obj => {
    const t = String(obj || '').replace(/[*#`]/g, '');
    let m = t.match(/Construa S[ÓO] a etapa (\d+) de \d+: "([^"]+)"/i); if (m) return `Etapa ${m[1]}: ${m[2]}`.slice(0, 72);
    if (/^\s*Corrija os problemas apontados pelos agentes/i.test(t)) return 'Correções apontadas pelos revisores';
    m = t.match(/Revise a etapa (\d+) \("([^"]+)"\)/i); if (m) return `Etapa ${m[1]}: ${m[2]} (revisão)`.slice(0, 72);
    const l = (t.split('\n').find(x => x.trim()) || '').trim().replace(/\s+/g, ' ');
    return l ? (l.length > 72 ? l.slice(0, 69).replace(/\s+\S*$/, '') + '…' : l) : 'Alterações do Claude Code';
  };
  const tituloJob = (j, s) => { const t = String((j && j.objetivo) || '').split('\n').find(l => l.trim()) || ''; const c = t.replace(/[*#`]/g, '').trim(); return c ? (c.length > 110 ? c.slice(0, 107).replace(/\s+\S*$/, '') + '…' : c) : (s && s.projeto) || 'Claude Code'; };
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const atual = () => cfg.projetoAtual || null;
  const proj = () => (atual() && atual().nome) || 'geral';
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const dur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'min ' + (s % 60) + 's'; };

  /* ---------- rascunho ---------- */
  async function mostrarRascunho(r, sub) { return push({ tipo: 'rascunho', projeto: (atual() && atual().nome) || 'Sem projeto aberto', novo: !!(atual() && atual().novo), rascunho: r && !r.vazio ? r : {}, sub: sub || (atual() && atual().novo ? 'projeto novo · o Claude vai criar do zero' : undefined) }); }
  LOCAL_TOOLS.rascunho_atualizar = async a => {
    const r = await sysCall('rascunho_atualizar', { projeto: proj(), ...a });
    await mostrarRascunho(r);
    return { ok: true, rascunho: r, instrucao: 'Anotado na tela. Continue a conversa normalmente (não leia o rascunho em voz alta).' };
  };
  TOOL_DECLS.push({ name: 'rascunho_atualizar', description: 'MODO TRABALHO: anota no RASCUNHO DO PEDIDO (que irá para o Claude Code) o que foi decidido na conversa. Chame sempre que surgir objetivo, mudança, arquivo, critério de pronto, restrição ou dúvida. Listas somam itens; use "remover" para tirar.', parameters: { type: 'OBJECT', properties: {
    objetivo: { type: 'STRING', description: 'O objetivo em 1-2 frases' }, contexto: { type: 'STRING' },
    publico: { type: 'STRING', description: 'Para quem é / como vai ser usado' },
    tecnologias: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Linguagem, framework, banco… (o que foi decidido)' },
    fora_do_escopo: { type: 'ARRAY', items: { type: 'STRING' }, description: 'O que NÃO fazer agora' },
    mudancas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'O que deve mudar/ser criado' }, arquivos: { type: 'ARRAY', items: { type: 'STRING' } },
    criterios: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Como saber que ficou pronto' }, restricoes: { type: 'ARRAY', items: { type: 'STRING' } },
    duvidas: { type: 'ARRAY', items: { type: 'STRING' } },
    remover: { type: 'OBJECT', properties: { tecnologias: { type: 'ARRAY', items: { type: 'STRING' } }, fora_do_escopo: { type: 'ARRAY', items: { type: 'STRING' } }, mudancas: { type: 'ARRAY', items: { type: 'STRING' } }, arquivos: { type: 'ARRAY', items: { type: 'STRING' } }, criterios: { type: 'ARRAY', items: { type: 'STRING' } }, restricoes: { type: 'ARRAY', items: { type: 'STRING' } }, duvidas: { type: 'ARRAY', items: { type: 'STRING' } } } } } } });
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
  // Painel de desenvolvimento (nova-fluxo.js): manda um prompt pronto (do ChatGPT ou de correção), sem mexer no rascunho
  async function enviarPrompt({ prompt, objetivo, pasta, continuar, fluxoId } = {}) {
    if (job) throw new Error('O Claude já está trabalhando. Espere terminar ou cancele.');
    const dir = pasta || (atual() && atual().pasta); if (!dir) throw new Error('Abra um projeto primeiro.');
    const r = await sysCall('claude_programar', { pasta: dir, tarefa: prompt, continuar: !!continuar });
    job = { id: r.id, objetivo, inicio: Date.now(), pasta: dir, ponto: r.ponto_recuperacao, fluxoId };
    ultimoTrabalho = null;
    acompanhar();
    return r;
  }
  // depois de recarregar a tela: volta a acompanhar um trabalho que já estava em andamento (ou que terminou sem revisão)
  function reatar({ id, objetivo, pasta, fluxoId, inicio } = {}) {
    if (job || !id) return false;
    job = { id, objetivo, inicio: inicio || Date.now(), pasta, fluxoId };
    acompanhar(); return true;
  }
  const aoTerminar = [];   // ganchos chamados quando um trabalho termina (com o diff, os testes e a revisão da NOVA)
  const avisarFim = (j, s, extra) => { for (const f of aoTerminar) { try { f(j, s, extra || {}); } catch (_) {} } };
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

  /* ---------- claude_programar dentro do modo trabalho → mesmo caminho do rascunho ----------
     Antes, se a IA chamasse claude_programar direto, o pedido ia cru (sem o formato organizado) e sem o
     acompanhamento/revisão. Agora, com um projeto aberto, o pedido entra no rascunho, vira o prompt completo,
     a confirmação mostra esse prompt, e o andamento + revisão funcionam como no "manda pro Claude". */
  const mesmaPasta = (x, y) => String(x || '').replace(/[\\/]+$/, '').toLowerCase().replace(/\\/g, '/') === String(y || '').replace(/[\\/]+$/, '').toLowerCase().replace(/\\/g, '/');
  const noModoTrabalho = a => { const p = atual(); return !!(p && p.pasta && (!a || !a.pasta || mesmaPasta(a.pasta, p.pasta))); };
  const _confProg = CONFIRM.claude_programar;
  CONFIRM.claude_programar = a => noModoTrabalho(a) ? null : (_confProg ? _confProg(a) : null);
  LOCAL_TOOLS.claude_programar = async a => {
    if (!noModoTrabalho(a)) return sysCall('claude_programar', a);
    const tarefa = String(a.tarefa || '').trim();
    if (job) return { erro: 'O Claude já está trabalhando neste projeto. Espere terminar (o andamento está na tela) ou cancele.' };
    // o pedido entra no rascunho: vira o objetivo se ainda não houver, senão vai como "ajuste pedido agora"
    let ajuste;
    try { const r = await sysCall('rascunho_ver', { projeto: proj() }); if (r && r.objetivo) ajuste = tarefa; else await sysCall('rascunho_atualizar', { projeto: proj(), objetivo: tarefa }); }
    catch (_) { await sysCall('rascunho_atualizar', { projeto: proj(), objetivo: tarefa }); }
    const p = await preparar(a.continuar ? tarefa : ajuste);
    const ok = await askConfirm(`Mandar para o Claude Code (projeto ${atual().nome})?\n\n${p.prompt.slice(0, 1400)}${p.prompt.length > 1400 ? '\n…' : ''}`, 'Posso mandar para o Claude?');
    if (!ok) { preparado = null; return { cancelado: true, instrucao: 'O usuário não autorizou. Pergunte o que mudar no pedido.' }; }
    const r = await enviar();
    return { enviado: true, id: r.id, ponto_recuperacao: r.ponto_recuperacao, instrucao: 'Diga em UMA frase que mandou para o Claude e que o andamento está na tela.' };
  };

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
          botoes: [{ rotulo: '💬 Conversa', cmd: 'claude_ver_conversa', dados: { id: job.id } }, { rotulo: 'Cancelar', cmd: 'claude_cancelar_job' }], duracao: 2 * 60000 });
      }
      clearInterval(poll); const fim = s; const j = job; job = null;
      revisar(j, fim);
    };
    tick(); poll = setInterval(tick, 3000);
  }

  /* ---------- painel do projeto (resumo fixo no modo trabalho) ---------- */
  async function painelProjeto() {
    const p = cfg.projetoAtual; if (!p || !p.pasta) throw new Error('Abra um projeto no modo trabalho primeiro.');
    const [g, ids, cl] = await Promise.all([sysCall('projeto_painel', { pasta: p.pasta }).catch(e => ({ erro: e.message })), sysCall('ideias_listar', { projeto: p.nome }).catch(() => ({ ideias: [] })), sysCall('claude_status', {}).catch(() => null)]);
    const rodando = cl && (cl.tarefas || []).find(x => x.status === 'rodando');
    const aprov = (ids.ideias || []).filter(i => i.estado === 'aprovada');
    const debate = (ids.ideias || []).filter(i => i.estado === 'em_debate');
    const t = p.ultTestes;
    const itens = [
      { n: '⎇', titulo: g.ultimo_commit ? `Último commit: ${g.ultimo_commit.mensagem}` : (g.erro ? 'Git: ' + g.erro : 'Ainda sem commits'), sub: g.ultimo_commit ? 'em ' + g.ultimo_commit.quando + (g.nao_publicados ? ` · ${g.nao_publicados} sem publicar no GitHub` : '') : '' },
      ...(g.erro ? [] : [{ n: g.sem_salvar ? '✎' : '✓', titulo: g.sem_salvar ? `${g.sem_salvar} arquivo(s) sem salvar` : 'Tudo salvo', sub: g.sem_salvar ? `${g.alterados} alterado(s), ${g.novos} novo(s) · ${(g.exemplos || []).slice(0, 3).join(', ')}` : '' }]),
      { n: t ? (t.ok ? '✓' : '✗') : '?', titulo: t ? (t.ok ? 'Testes passando' : 'Testes com problema') : 'Testes ainda não rodados por aqui', sub: t ? `${String(t.txt || '').slice(0, 70)} · ${new Date(t.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : '' },
      ...(rodando ? [{ n: '🤖', titulo: 'Claude trabalhando agora', sub: rodando.tarefa || rodando.objetivo || '' }] : []),
      ...aprov.map(i => ({ n: '💡', titulo: `Ideia aprovada esperando: ${i.titulo}`, sub: 'clique para continuar o debate ou virar pedido', cmd: 'ideia_retomar', dados: { id: i.id } })),
      ...debate.slice(0, 3).map(i => ({ n: '💬', titulo: `Em debate: ${i.titulo}`, sub: i.falhas_em_aberto ? `${i.falhas_em_aberto} falha(s) em aberto` : '', cmd: 'ideia_retomar', dados: { id: i.id } })),
    ];
    await push({ tipo: 'lista', id: 'painel-projeto', icone: '📊', rotulo: '◈ PAINEL DO PROJETO', titulo: p.nome, sub: p.pasta, itens, duracao: 5 * 60000,
      botoes: [{ rotulo: '🧭 Painel dev', cmd: 'central_dev' }, { rotulo: '↻ Atualizar', cmd: 'projeto_painel' }, { rotulo: '💡 Ideias', cmd: 'ideias_mesa' }, { rotulo: '🧠 Memória → CLAUDE.md', cmd: 'mem_claude_md' }, { rotulo: '☁️ GitHub', cmd: 'projeto_github' }] });
    return { projeto: p.nome, ...g, testes: t || null, ideias_aprovadas: aprov.map(i => i.titulo), em_debate: debate.map(i => i.titulo), claude_rodando: !!rodando };
  }
  LOCAL_TOOLS.projeto_painel = async () => ({ ...(await painelProjeto()), instrucao: 'O painel está na tela. Diga em 1-2 frases o principal.' });
  H.projeto_painel = () => painelProjeto().catch(e => addMsg('⚠ ' + e.message, 'sys'));
  TOOL_DECLS.push({ name: 'projeto_painel', description: 'MODO TRABALHO: painel do projeto aberto (último commit, o que está sem salvar, testes, ideias aprovadas esperando, Claude rodando).', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.projeto_painel = 'Painel do projeto';
  // ao abrir um projeto no modo trabalho, o painel aparece sozinho
  const _tnp = LOCAL_TOOLS.trabalhar_no_projeto;
  if (_tnp) LOCAL_TOOLS.trabalhar_no_projeto = async a => { const r = await _tnp(a); setTimeout(() => painelProjeto().catch(() => {}), 1500); return r; };

  /* ---------- revisão ---------- */
  let ultimoTrabalho = null;
  async function revisar(j, s) {
    if (s.status !== 'concluido') {
      ultimoTrabalho = { ...j, ponto: s.ponto || j.ponto, soltos: s.soltos_antes, pasta: s.pasta || j.pasta };
      await push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE · ' + (s.status === 'cancelado' ? 'CANCELADO' : 'PROBLEMA'), titulo: tituloJob(j, s), sub: s.erro || s.status,
        itens: [], vazio: s.erro || 'Interrompido.', botoes: [...(s.ponto ? [{ rotulo: '↶ Desfazer o que ele mexeu', cmd: 'oficina_desfazer' }] : []), { rotulo: '💬 Conversa', cmd: 'claude_ver_conversa', dados: { id: j.id } }, ...(j.fluxoId ? [{ rotulo: '🧭 Central', cmd: 'fluxo_abrir', dados: { id: j.fluxoId } }] : [])] });
      avisarFim(j, s, {});
      return;
    }
    let diff = null, testes = null;
    try { diff = await sysCall('git_diff', { pasta: s.pasta || j.pasta, resumo: true }); } catch (_) {}
    await push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE · REVISÃO', titulo: tituloJob(j, s), sub: 'rodando os testes do projeto…', carregando: 'rodando os testes do projeto…' });
    try { testes = await sysCall('projeto_testar', { pasta: s.pasta || j.pasta }); } catch (e) { testes = { erro: e.message }; }
    let rev = null; try { rev = await sysCall('revisar_mudancas', { pasta: s.pasta || j.pasta }); } catch (_) {}   // riscos em linguagem simples
    try { if (cfg.projetoAtual) { cfg.projetoAtual.ultTestes = { ok: testes && testes.ok === true, txt: testes && (testes.resumo || testes.erro || ''), t: Date.now() }; saveCfg(); } } catch (_) {}
    ultimoTrabalho = { ...j, ponto: s.ponto || j.ponto, soltos: s.soltos_antes, pasta: s.pasta || j.pasta, resumo: s.resumo, testes };
    const linhas = String((diff && diff.resumo) || '').trim().split('\n').filter(Boolean);
    const total = linhas.length ? linhas[linhas.length - 1] : 'sem alterações nos arquivos';
    const tOk = testes && testes.ok === true;
    const tTxt = !testes ? '' : testes.erro ? (/identifiquei como rodar/i.test(String(testes.erro)) ? 'sem testes automáticos no projeto' : 'testes: ' + String(testes.erro).slice(0, 80)) : tOk ? '✓ testes passaram' : (testes.faltam_bibliotecas || []).length ? '⚠ testes não rodaram: falta instalar ' + testes.faltam_bibliotecas.join(', ') : /identifiquei como rodar/i.test(String(testes.erro || '')) ? 'sem testes automáticos no projeto' : '✗ testes falharam';
    await push({ tipo: 'lista', id: 'claude', icone: '🤖', rotulo: '◈ CLAUDE CODE · REVISÃO', titulo: tituloJob(j, s),
      sub: `${total}${tTxt ? ' · ' + tTxt : ''}${rev ? ' · revisão da NOVA: ' + rev.resumo : ''}`,
      itens: [...((rev && rev.riscos) || []).slice(0, 5).map(r => ({ n: r.nivel === 'alto' ? '⚠' : r.nivel === 'medio' ? '!' : 'i', titulo: r.texto, sub: r.nivel === 'alto' ? 'confira antes de aprovar' : r.nivel === 'medio' ? 'ponto de atenção' : 'observação' })),
        { n: '✎', titulo: s.resumo || 'Concluído.', sub: (s.arquivos_editados || []).join(' · ') },
        ...linhas.slice(0, -1).slice(0, 8).map(l => ({ n: '·', titulo: l.trim() }))],
      rodape: 'o ponto de antes está guardado', duracao: 15 * 60000,
      botoes: j.fluxoId
        ? [{ rotulo: '🔍 Auditar (ChatGPT)', cmd: 'fluxo_abrir', dados: { id: j.fluxoId } }, { rotulo: '↶ Desfazer', cmd: 'oficina_desfazer' }, { rotulo: 'Ver mudanças', cmd: 'oficina_diff' }, { rotulo: '💬 Conversa', cmd: 'claude_ver_conversa', dados: { id: j.id } }]
        : [{ rotulo: '✓ Aprovar', cmd: 'oficina_aprovar' }, { rotulo: '✎ Pedir ajuste', cmd: 'oficina_ajuste' }, { rotulo: '↶ Desfazer', cmd: 'oficina_desfazer' }, { rotulo: 'Ver mudanças', cmd: 'oficina_diff' }, { rotulo: '💬 Conversa', cmd: 'claude_ver_conversa', dados: { id: j.id } }] });
    avisarFim(j, s, { diff, testes, rev });
    if (j.fluxoId) return fala(`O Claude terminou. ${tTxt}. Próximo passo: a auditoria com o ChatGPT, no Painel de desenvolvimento.`);
    if (window.Live && Live.on && window.liveAnnounce) window.liveAnnounce(`O Claude terminou "${j.objetivo}". Resumo: ${s.resumo}. ${tTxt}. Revisão da NOVA: ${rev ? rev.riscos.slice(0, 4).map(r => r.nivel + ': ' + r.texto).join('; ') || 'nada preocupante' : 'não rodou'}. Conte em 1-2 frases e pergunte se ele aprova, quer ajuste ou quer desfazer.`);
    else fala(`O Claude terminou. ${s.resumo || ''} ${tTxt}.${rev && rev.riscos.some(r => r.nivel === 'alto') ? ' Atenção: ' + rev.riscos.filter(r => r.nivel === 'alto').map(r => r.texto).slice(0, 2).join('; ') + '.' : ''} Quer aprovar, pedir ajuste ou desfazer?`);
  }
  async function aprovar() {
    const t = ultimoTrabalho; if (!t) throw new Error('Não há trabalho do Claude para aprovar.');
    const r = await sysCall('git_commit_local', { pasta: t.pasta, mensagem: msgCommit(t.objetivo) });
    ultimoTrabalho = null; push({ tipo: 'lista_fechar', id: 'claude' });
    if (r.commit && cfg.projetoAtual && cfg.projetoAtual.novo) { cfg.projetoAtual.novo = false; saveCfg(); }   // a 1ª versão existe: daqui em diante é projeto em andamento
    return r;
  }
  async function desfazer() {
    const t = ultimoTrabalho; if (!t || !t.ponto) throw new Error('Não tenho o ponto de recuperação desse trabalho.');
    const r = await sysCall('git_voltar_ponto', { pasta: t.pasta, ponto: t.ponto, novos_desde: t.soltos || undefined });
    ultimoTrabalho = null; push({ tipo: 'lista_fechar', id: 'claude' });
    if (r.commit && cfg.projetoAtual && cfg.projetoAtual.novo) { cfg.projetoAtual.novo = false; saveCfg(); }   // a 1ª versão existe: daqui em diante é projeto em andamento
    return r;
  }
  LOCAL_TOOLS.aprovar_trabalho_claude = async () => { const r = await aprovar(); return { ...r, instrucao: 'Diga em uma frase que salvou (commit local) e que para mandar ao GitHub é só pedir para publicar.' }; };
  TOOL_DECLS.push({ name: 'aprovar_trabalho_claude', description: 'MODO TRABALHO: aprova o que o Claude Code acabou de fazer (faz commit LOCAL, não publica).', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.aprovar_trabalho_claude = 'Salvando (commit)';
  CONFIRM.aprovar_trabalho_claude = () => [`Salvar (commit local) o que o Claude fez${ultimoTrabalho && ultimoTrabalho.objetivo ? ': “' + msgCommit(ultimoTrabalho.objetivo) + '”' : ''}?`, 'Posso salvar as alterações?'];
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
    if (r.ok !== false && projetoPendente) {   // continua o projeto que estava esperando
      const p = projetoPendente; projetoPendente = null;
      const cr = await LOCAL_TOOLS.projeto_criar(p);
      return { ...r, projeto_criado_agora: cr };
    }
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
  /* ---------- a conversa da NOVA com o Claude Code ---------- */
  const hora = t => t ? new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  async function mostrarConversa(id) {
    const c = await sysCall('claude_conversa', id ? { id } : {});
    const partes = [];
    let acoes = [];
    const soltaAcoes = () => { if (acoes.length) { partes.push(acoes.map(a => '> › ' + a.replace(/\n+/g, ' ')).join('\n')); acoes = []; } };
    for (const m of c.conversa) {
      if (m.de === 'acao') { acoes.push(m.texto); continue; }
      soltaAcoes();
      if (m.de === 'nova') partes.push(`### 🟡 NOVA → Claude · ${hora(m.t)}\n\n${m.texto}`);
      else if (m.de === 'claude') partes.push(`### 🤖 Claude · ${hora(m.t)}\n\n${m.texto}`);
      else if (m.de === 'erro') partes.push('> ⚠ ' + m.texto.replace(/\n+/g, ' '));
    }
    soltaAcoes();
    push({ tipo: 'relatorio', id: 'claude-conversa', icone: '💬', rotulo: '◈ CONVERSA COM O CLAUDE CODE', titulo: c.tarefa || c.projeto, sub: `${c.projeto} · ${c.status}${c.inicio ? ' · ' + hora(Date.parse(c.inicio)) : ''}`,
      texto: partes.join('\n\n') || 'Sem mensagens ainda.' });
    return { projeto: c.projeto, mensagens: c.conversa.length, instrucao: 'A conversa está na tela. Diga em uma frase.' };
  }
  H.claude_ver_conversa = d => mostrarConversa(d && d.id).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  LOCAL_TOOLS.claude_conversa = a => mostrarConversa(a && a.id);
  TOOL_DECLS.push({ name: 'claude_conversa', description: 'Mostra na tela a conversa da NOVA com o Claude Code (o pedido enviado, o que o Claude respondeu e cada ação dele). Use para "mostra a conversa com o Claude", "o que você pediu pro Claude?", "o que ele fez?".', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' } } } });
  ACTION_LABEL.claude_conversa = 'Abrindo a conversa';

  H.claude_cancelar_job = () => { if (job) sysCall('claude_cancelar', { id: job.id }).catch(() => {}); };

  /* ---------- comportamento no modo trabalho ---------- */
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () {
    const a = atual();
    const emCurso = job ? `\nCLAUDE TRABALHANDO AGORA no projeto ${(atual() && atual().nome) || ''} há ${dur(Date.now() - job.inicio)} (${job.objetivo || 'tarefa'}). Para "quando fica pronto", "como está", "terminou?": chame claude_status e diga o que ele está fazendo e há quanto tempo; não dá para prever o fim exato (costuma levar de alguns minutos a uns 20). Você avisa quando terminar.` : '';
    return _b.apply(this, arguments) + emCurso + '\nPROJETO NOVO: "cria um projeto/sistema/repositório novo" → projeto_criar (pergunte só o nome se faltar; o resto se planeja depois). Repositório no GitHub só quando ele pedir → projeto_github_criar (privado por padrão); enviar código → git_publicar com prévia.' + (a ? `\nOFICINA (modo trabalho, projeto ${a.nome}${a.novo ? ', PROJETO NOVO criado do zero: planeje público, funcionalidades da 1ª versão, tecnologias, fora do escopo e critérios antes de mandar' : ''}): você é a parceira de ideias do ${cfg.user || 'usuário'} antes de mandar trabalho ao Claude Code. Discuta de verdade: entenda o objetivo, faça UMA pergunta por vez quando faltar algo (o que, para quem, como saber que ficou pronto), aponte riscos e alternativas curtas; quando precisar, olhe o código (codigo_buscar/codigo_ler/projeto_analisar). A cada decisão chame rascunho_atualizar (sem ler o rascunho em voz alta). Só chame enviar_para_claude quando ele mandar ("manda", "pode mandar", "executa"). Se aprovar falhar porque o Git não sabe nome/e-mail, pergunte os dois e chame git_configurar_identidade e depois aprovar_trabalho_claude. Depois que o Claude terminar: aprovar_trabalho_claude, enviar_para_claude com "ajuste", ou desfazer_trabalho_claude, conforme ele pedir.\nTarefa maior (planejar e auditar com o ChatGPT) → abrir_central_dev.` : '');
  };
  // ao abrir um projeto, mostra o rascunho que tiver (ou vazio, convidando a conversar)
  const _h = H.trabalhar;
  if (_h) H.trabalhar = d => { _h(d); setTimeout(async () => { try { mostrarRascunho(await sysCall('rascunho_ver', { projeto: (atual() && atual().nome) || 'geral' })); } catch (_) {} }, 2500); };
  const _t = LOCAL_TOOLS.trabalhar_no_projeto;
  if (_t) LOCAL_TOOLS.trabalhar_no_projeto = async a => { const r = await _t(a); setTimeout(async () => { try { mostrarRascunho(await sysCall('rascunho_ver', { projeto: proj() })); } catch (_) {} }, 800); return { ...r, dica: 'O rascunho do pedido está na tela: conversem sobre a ideia e ele vai sendo preenchido.' }; };
  const _s = LOCAL_TOOLS.sair_modo_trabalho;
  if (_s) LOCAL_TOOLS.sair_modo_trabalho = async () => { push({ tipo: 'rascunho_fechar' }); return _s(); };
  /* ---------- projeto NOVO: pasta + git + README, abre no modo trabalho e começa a conversa ---------- */
  let projetoPendente = null;   // pedido de projeto que esperou o nome/e-mail do Git
  LOCAL_TOOLS.projeto_criar = async a => {
    let r;
    try { r = await sysCall('projeto_criar', { nome: a.nome, descricao: a.descricao || a.objetivo || '' }); }
    catch (e) {
      if (/nome e e-mail/i.test(e.message)) {
        projetoPendente = { ...a };
        return { criado: false, falta_identidade_git: true, instrucao: `O projeto "${a.nome}" AINDA NÃO FOI CRIADO (nada foi feito). NÃO diga que criou. Explique que o Git precisa, uma vez só, do nome e do e-mail dele para os commits (pode ser o e-mail do GitHub) e pergunte os dois. Quando ele disser, chame git_configurar_identidade: o projeto é criado automaticamente em seguida.` };
      }
      throw e;
    }
    await LOCAL_TOOLS.trabalhar_no_projeto({ nome: r.nome });
    if (cfg.projetoAtual) { cfg.projetoAtual.novo = true; saveCfg(); }
    const ini = {}; if (a.objetivo || a.descricao) ini.objetivo = a.objetivo || a.descricao;
    const rr = await sysCall('rascunho_atualizar', { projeto: r.nome, ...ini });
    await mostrarRascunho(rr);
    return { criado: true, projeto: r.nome, pasta: r.pasta,
      instrucao: 'Projeto criado e aberto (pasta com README e Git; nada foi publicado). Agora planeje o sistema COM ele, uma pergunta por vez: para quem é e o problema que resolve; as funcionalidades da primeira versão (poucas); tecnologias (se ele não souber, sugira a opção mais simples e explique em uma frase); o que fica fora por enquanto; como saber que ficou pronto. Anote tudo com rascunho_atualizar (publico, mudancas, tecnologias, fora_do_escopo, criterios). Quando o rascunho estiver completo, pergunte se pode mandar para o Claude Code.' };
  };
  TOOL_DECLS.push({ name: 'projeto_criar', description: 'MODO TRABALHO: cria um PROJETO/SISTEMA NOVO do zero (pasta em Documentos\\Projetos com Git, README e .gitignore), cadastra e abre no modo trabalho para planejar com o usuário e depois mandar ao Claude Code. Use para "cria um projeto novo", "quero fazer um sistema de…", "novo repositório". Não publica nada.',
    parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING', description: 'Nome do projeto (curto)' }, descricao: { type: 'STRING', description: 'O que é, em 1 frase' }, objetivo: { type: 'STRING' } }, required: ['nome'] } });
  ACTION_LABEL.projeto_criar = 'Criando o projeto';
  LOCAL_TOOLS.projeto_github_criar = async a => {
    const pasta = (atual() && atual().pasta); if (!pasta) throw new Error('Abra o projeto primeiro.');
    const r = await sysCall('projeto_github_criar', { pasta, nome: a.nome || (atual() && atual().nome), privado: a.privado !== false, descricao: a.descricao || '' });
    if (r.manual) { try { await sysCall('abrir_site', { url: r.link }); } catch (_) {} return { ...r, aberto_no_navegador: true }; }
    return r;
  };
  TOOL_DECLS.push({ name: 'projeto_github_criar', description: 'MODO TRABALHO: cria o repositório do projeto atual no GitHub do usuário (PRIVADO por padrão) e liga ao projeto. Não envia código (para isso, git_publicar com prévia). Pede confirmação. Use para "cria o repositório no GitHub", "sobe esse projeto pro GitHub".',
    parameters: { type: 'OBJECT', properties: { privado: { type: 'BOOLEAN', description: 'Padrão true' }, nome: { type: 'STRING' }, descricao: { type: 'STRING' } } } });
  ACTION_LABEL.projeto_github_criar = 'Criando no GitHub';
  CONFIRM.projeto_github_criar = a => [`Criar o repositório "${a.nome || (atual() && atual().nome) || ''}" no seu GitHub (${a.privado === false ? 'PÚBLICO' : 'privado'})? O código ainda não será enviado.`, 'Posso criar o repositório no GitHub?'];
  LOCAL_TOOLS.projeto_github_ligar = a => { const pasta = atual() && atual().pasta; if (!pasta) throw new Error('Abra o projeto primeiro.'); return sysCall('projeto_github_ligar', { pasta, url: a.url }); };
  TOOL_DECLS.push({ name: 'projeto_github_ligar', description: 'MODO TRABALHO: liga o projeto atual a um repositório do GitHub que o usuário criou (endereço github.com/usuario/projeto).', parameters: { type: 'OBJECT', properties: { url: { type: 'STRING' } }, required: ['url'] } });
  ACTION_LABEL.projeto_github_ligar = 'Ligando ao GitHub';
  H.novo_projeto = () => processInput('quero criar um projeto novo');

  /* ---------- GitHub do projeto atual: atalhos diretos (não dependem da IA nem passam pelo Claude Code) ---------- */
  const falar = t => { try { (window.announce || reply)(t); } catch (_) {} };
  async function githubCriar() {
    const a = atual(); if (!a) return falar('Abra o projeto no modo trabalho primeiro.');
    try {
      const args = { nome: a.nome, privado: true }, [txt, voz] = CONFIRM.projeto_github_criar(args);
      if (!(await askConfirm(txt, voz))) return falar('Certo, não criei.');
      const r = await LOCAL_TOOLS.projeto_github_criar(args);
      if (r.manual) return falar('O GitHub CLI não está pronto neste PC, então abri a página do GitHub já preenchida e privada. Crie sem README e depois me diga: liga ao repositório, e o endereço.');
      return falar(`Repositório privado criado${r.url ? ': ' + r.url.replace(/^https:\/\//, '') : ''}. Quando quiser enviar o código, diga: publica o projeto.`);
    } catch (e) { return falar('Não consegui criar: ' + e.message); }
  }
  async function githubEnviar() {
    const a = atual(); if (!a) return falar('Abra o projeto no modo trabalho primeiro.');
    if (job) return falar('O Claude ainda está trabalhando. Espere terminar.');
    if (ultimoTrabalho) return falar('Aprove ou desfaça o trabalho do Claude antes de enviar; assim só sobe o que você revisou.');
    try {
      const g = await sysCall('github_estado', { pasta: a.pasta });
      if (!g.ligado) return falar('O projeto ainda não está ligado a um repositório. Diga: cria o repositório no GitHub.');
      const r = await executeTool('git_publicar', { pasta: a.pasta, mensagem: 'Atualização do ' + a.nome });   // prévia + confirmação
      if (r && r.cancelado) return falar('Certo, não enviei.');
      return falar('Enviado para o GitHub.' + (g.link ? ' Está em ' + g.link.replace(/^https:\/\//, '') + '.' : ''));
    } catch (e) { return falar('Não enviei: ' + e.message); }
  }
  H.projeto_github = async () => {
    const a = atual(); if (!a) return falar('Abra o projeto primeiro.');
    let g; try { g = await sysCall('github_estado', { pasta: a.pasta }); } catch (e) { return falar(e.message); }
    if (!g.ligado) return push({ tipo: 'lista', id: 'github', icone: '☁️', rotulo: '◈ GITHUB · ' + a.nome, titulo: 'Ainda só no seu PC', sub: 'nada vai para o GitHub sem você mandar', itens: [],
      botoes: [{ rotulo: '☁️ Criar no GitHub (privado)', cmd: 'projeto_github_criar_btn' }] });
    const pend = (g.a_enviar || 0) + (g.alterados ? 1 : 0);
    push({ tipo: 'lista', id: 'github', icone: '☁️', rotulo: '◈ GITHUB · ' + a.nome, titulo: g.link || g.remoto,
      sub: !g.enviado_alguma_vez ? `nada enviado ainda (${g.a_enviar} commit(s) no PC)` : pend ? `${g.a_enviar || 0} commit(s) para enviar${g.alterados ? ` · ${g.alterados} arquivo(s) sem salvar` : ''}` : 'tudo enviado ✓', itens: [],
      botoes: [...(pend || !g.enviado_alguma_vez ? [{ rotulo: '🚀 Enviar para o GitHub', cmd: 'projeto_github_enviar_btn' }] : []), ...(g.link ? [{ rotulo: 'Abrir no GitHub', cmd: 'projeto_github_abrir' }] : [])] });
  };
  H.projeto_github_criar_btn = () => githubCriar();
  H.projeto_github_enviar_btn = () => githubEnviar();
  H.projeto_github_abrir = async () => { const a = atual(); if (!a) return; try { const g = await sysCall('github_estado', { pasta: a.pasta }); if (g.link) await sysCall('abrir_site', { url: g.link }); } catch (_) {} };
  const _piGh = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[?!.]+$/, '').trim();
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      if (/\b(cria|crie|criar|faz|faca|fazer|abre|abrir) (o |um )?(meu )?repositorio( privado)?( (no|pro|para o|do) github)?\b/.test(n) && !/\b(projeto|sistema) novo\b/.test(n)) { addMsg(t, 'user'); return githubCriar(); }
      const lg = t.match(/\blig(?:a|ar|ue)\s+(?:ao|no|o)\s+reposit[oó]rio\s+(\S*github\.com\/\S+)/i);
      if (lg) { addMsg(t, 'user'); try { await LOCAL_TOOLS.projeto_github_ligar({ url: lg[1] }); return falar('Ligado ao GitHub. Para enviar o código, diga: publica o projeto.'); } catch (e) { return falar(e.message); } }
      if (atual() && /^(nova,? )?(pode )?(publica|publicar|sobe|subir|envia|enviar|manda|mandar)( o| os)? (projeto|codigo|commits?|tudo|alteracoes)?( (pro|para o|no) github)?$/.test(n) && /(projeto|codigo|github|commit|tudo|alteracoes)/.test(n)) { addMsg(t, 'user'); return githubEnviar(); }
    }
    return _piGh.call(this, raw, ...rest);
  };

  window.novaOficina = { msgCommit, preparar, enviar, enviarPrompt, reatar, aoTerminar, revisar, aprovar, desfazer, estado: () => ({ job, ultimoTrabalho, ajustando }) };
})();
