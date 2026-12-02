/* NOVA — desenvolvimento, memória por projeto, auditoria e histórico de tarefas: declarações das ferramentas
   para a IA, confirmações de segurança e o painel "Tarefas e projetos". A lógica fica no servidor (src/dev.js etc.). */
(function () {
  if (typeof TOOL_DECLS === 'undefined' || typeof DESK === 'undefined' || !DESK) return;
  const O = (props, req) => ({ type: 'OBJECT', properties: props || {}, ...(req ? { required: req } : {}) });
  const S = d => ({ type: 'STRING', ...(d ? { description: d } : {}) });
  const N = d => ({ type: 'NUMBER', ...(d ? { description: d } : {}) });
  const B = d => ({ type: 'BOOLEAN', ...(d ? { description: d } : {}) });
  const PASTA = S('Pasta do projeto, ou o nome de um projeto já analisado');
  const decl = (name, description, parameters) => TOOL_DECLS.push({ name, description, parameters: parameters || O() });

  decl('projeto_analisar', 'Analisa um projeto/repositório: linguagens, frameworks, banco de dados, pastas, pontos de entrada, scripts, testes e Git. Use ANTES de mexer num projeto ou quando o usuário pedir para analisar/entender um sistema. Guarda o perfil na memória do projeto.', O({ pasta: PASTA, nome: S('Nome do projeto, se o usuário chamar de outro jeito (ex.: "GSM ERP")') }, ['pasta']));
  decl('projeto_listar', 'Lista os projetos que a NOVA já analisou (nome, pasta, tecnologias).');
  decl('codigo_buscar', 'Procura um texto ou expressão regular dentro dos arquivos de código de um projeto e devolve arquivo + número da linha. Use para localizar funções, rotas, tabelas, mensagens de erro.', O({ pasta: PASTA, termo: S('O que procurar'), regex: B('true se termo for expressão regular'), extensoes: S('Ex.: "php,js"'), max: N() }, ['pasta', 'termo']));
  decl('codigo_ler', 'Lê um arquivo de código com número das linhas (até 400 por vez). Use depois de codigo_buscar para entender o contexto.', O({ caminho: S('Caminho completo do arquivo'), inicio: N('Linha inicial'), fim: N('Linha final') }, ['caminho']));
  decl('codigo_editar', 'Edita um arquivo de código trocando um trecho EXATO por outro (só dentro de repositório Git; cria ponto de recuperação antes). Leia o arquivo antes e copie o trecho igualzinho.', O({ caminho: S(), procurar: S('Trecho exato atual (várias linhas se precisar)'), substituir: S('Novo trecho'), todas: B('Trocar todas as ocorrências') }, ['caminho', 'procurar', 'substituir']));
  decl('codigo_criar_arquivo', 'Cria um arquivo NOVO de código num projeto (não sobrescreve).', O({ caminho: S(), conteudo: S() }, ['caminho', 'conteudo']));
  decl('git_clonar', 'Baixa (clona) um repositório do GitHub, GitLab ou Bitbucket para o computador (padrão: Documentos\\Projetos) e já analisa o projeto. Use quando o usuário passar um link do GitHub ou disser que o projeto só está no GitHub/repositório online. Depois use a pasta retornada em projeto_analisar, codigo_buscar ou claude_programar.', O({ url: S('Link do repositório, ex.: https://github.com/usuario/projeto (ou usuario/projeto)'), pasta: S('Pasta onde salvar (opcional; padrão Documentos\\Projetos)') }, ['url']));
  decl('claude_perguntar', 'Pergunta ao Claude (IA da Anthropic, pela assinatura do usuário via Claude Code) e devolve a resposta. Use quando o usuário pedir "pergunta pro Claude", "vê com o Claude", ou (se o modo automático estiver ligado) para tarefas difíceis: análise longa, texto importante, raciocínio complexo, decisão técnica. Mande a pergunta completa e o contexto necessário (ele não vê esta conversa nem os arquivos).', O({ pergunta: S('A pergunta/pedido completo'), contexto: S('Contexto necessário: trechos da conversa, texto de arquivo, dados'), modelo: { type: 'STRING', enum: ['sonnet', 'opus', 'haiku'], description: 'Só se o usuário pedir um modelo' }, pesquisar_web: B('true se precisar pesquisar na internet') }, ['pergunta']));
  decl('claude_continuar_sessao', 'Continua no computador uma sessão do Claude Code da web (link claude.ai/code/session_…): abre um terminal com o Claude Code carregando o histórico e a branch dessa sessão. Precisa da pasta do repositório no PC (se não tiver, use git_clonar antes).', O({ sessao: S('Link ou código da sessão (session_…)'), pasta: S('Pasta do repositório no PC') }, ['sessao', 'pasta']));
  decl('claude_login', 'Abre um terminal para o usuário entrar (login) no Claude Code com a conta dele. Use quando aparecer que o Claude Code não está logado e o usuário aceitar.');
  decl('git_publicar', 'Envia as alterações de um projeto para o GitHub (commit + push na branch atual). Só use quando o usuário PEDIR para publicar/subir/enviar. A NOVA mostra a lista de arquivos e pede autorização antes; nunca força.', O({ pasta: PASTA, mensagem: S('Mensagem do commit (curta, em português, dizendo o que mudou)') }, ['pasta', 'mensagem']));
  decl('git_status', 'Estado do Git do projeto: branch, arquivos alterados, commits a enviar/receber.', O({ pasta: PASTA }, ['pasta']));
  decl('git_log', 'Últimos commits do projeto (opcionalmente de um arquivo).', O({ pasta: PASTA, quantidade: N(), arquivo: S() }, ['pasta']));
  decl('git_diff', 'Mostra o que mudou: sem de/para = alterações não commitadas; com de (e para) = compara commits/branches (ex.: de "HEAD~5"). Use para "o que mudou", revisar alterações, comparar versões.', O({ pasta: PASTA, de: S('Commit/branch/tag de origem'), para: S('Commit/branch de destino'), arquivo: S(), resumo: B('Só a lista de arquivos e linhas alteradas') }, ['pasta']));
  decl('git_ponto_recuperacao', 'Cria um ponto de recuperação no Git (guarda o estado atual, inclusive alterações não commitadas, sem mexer em nada). Faça antes de alterações grandes.', O({ pasta: PASTA, descricao: S() }, ['pasta']));
  decl('git_pontos_listar', 'Lista os pontos de recuperação criados pela NOVA num projeto.', O({ pasta: PASTA }, ['pasta']));
  decl('git_area_isolada', 'Cria uma cópia de trabalho isolada do projeto (git worktree numa pasta ao lado, em uma branch nova) para desenvolver sem mexer na pasta original.', O({ pasta: PASTA, nome: S('Nome curto da tarefa') }, ['pasta', 'nome']));
  decl('projeto_testar', 'Roda os testes do projeto (detecta npm test, phpunit, pytest, dotnet test…) e resume o resultado.', O({ pasta: PASTA, comando: S('Comando de teste, se o usuário disser') }, ['pasta']));
  decl('terminal_executar', 'Executa um comando de terminal numa pasta (build, instalar dependências, rodar script, ver versão). Mostra saída e erros. Nunca use para publicar (git push, npm publish) nem para apagar/formatar.', O({ pasta: PASTA, comando: S(), tempo_max: N('Segundos (padrão 120)') }, ['comando']));
  decl('dev_agentes', 'Lista os PROGRAMAS de programação instalados no PC (Claude Code, Gemini CLI, Codex, Aider, git, node, php, python). Não é a equipe de agentes dele (revisor, segurança…): para "meus agentes" use claude_agente.');
  decl('memoria_editar', 'Corrige uma memória: texto, projeto, categoria ou status (confirmado, hipotese, desatualizado). Use quando o usuário disser que algo mudou ou estava errado.', O({ id: S(), texto: S(), projeto: S(), categoria: S(), status: { type: 'STRING', enum: ['confirmado', 'hipotese', 'desatualizado'] } }, ['id']));
  decl('memoria_exportar', 'Exporta todas as memórias para um arquivo .md (padrão: Documentos).', O({ pasta: S() }));
  decl('auditoria_listar', 'Mostra o registro do que a NOVA executou no computador (ações, data, se deu certo).', O({ limite: N(), filtro: S() }));
  decl('tarefa_agente_listar', 'Histórico das tarefas grandes (modo agente): objetivo, etapas, status.', O({ limite: N() }));

  Object.assign(ACTION_LABEL, { claude_perguntar: 'Perguntando ao Claude', claude_login: 'Abrindo login do Claude', claude_continuar_sessao: 'Abrindo sessão do Claude Code', git_publicar: 'Publicando no GitHub', projeto_analisar: 'Analisando projeto', projeto_listar: 'Projetos', codigo_buscar: 'Procurando no código', codigo_ler: 'Lendo código', codigo_editar: 'Editando código',
    codigo_criar_arquivo: 'Criando arquivo', git_status: 'Git: estado', git_log: 'Git: histórico', git_diff: 'Git: diferenças', git_ponto_recuperacao: 'Criando ponto de recuperação',
    git_pontos_listar: 'Pontos de recuperação', git_area_isolada: 'Criando área isolada', git_clonar: 'Baixando repositório', projeto_testar: 'Rodando testes', terminal_executar: 'Executando comando', dev_agentes: 'Agentes de programação',
    memoria_editar: 'Corrigindo memória', memoria_exportar: 'Exportando memórias', auditoria_listar: 'Registro de ações', tarefa_agente_listar: 'Histórico de tarefas' });
  const base = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || p;
  Object.assign(CONFIRM, {
    codigo_editar: a => [`Editar ${a.caminho}?\n\nTrocar:\n${String(a.procurar).slice(0, 400)}\n\nPor:\n${String(a.substituir).slice(0, 400)}\n\n(antes eu crio um ponto de recuperação no Git)`, `Posso editar o arquivo ${base(a.caminho)}?`],
    claude_continuar_sessao: a => [`Abrir o Claude Code num terminal continuando a sessão ${String(a.sessao).replace(/^.*(session_\w+).*$/, '$1')} na pasta ${a.pasta}?\n\n(ele pode editar arquivos desse projeto; usa a sua assinatura)`, 'Posso abrir o Claude Code continuando essa sessão?'],
    claude_login: () => ['Abrir um terminal para você entrar no Claude Code com a sua conta?', 'Posso abrir o login do Claude Code?'],
    git_clonar: a => [`Baixar o repositório ${a.url} para ${a.pasta || 'Documentos\\Projetos'}?\n\n(só baixa uma cópia; não altera nada no GitHub. Se for privado, pode aparecer a janela de login do GitHub)`, 'Posso baixar esse repositório para o seu computador?'],
    codigo_criar_arquivo: a => [`Criar o arquivo ${a.caminho}?`, `Posso criar o arquivo ${base(a.caminho)}?`],
    terminal_executar: a => [`Executar no terminal${a.pasta ? ' (em ' + a.pasta + ')' : ''}:\n\n${a.comando}`, `Posso executar o comando ${String(a.comando).slice(0, 60)}?`],
    projeto_testar: a => [`Rodar os testes do projeto ${a.pasta}${a.comando ? ' com: ' + a.comando : ''}? (executa o código do projeto)`, 'Posso rodar os testes do projeto?'],
    git_area_isolada: a => [`Criar uma área isolada do projeto ${a.pasta} (pasta nova ao lado, branch nova/${a.nome})?`, 'Posso criar uma área isolada para essa tarefa?'],
    memoria_exportar: a => [`Exportar todas as memórias para um arquivo em ${a.pasta || 'Documentos'}?`, 'Posso exportar as memórias para um arquivo?'],
  });

  // publicar: a autorização só sai daqui (prévia real → você confirma → envia). A IA nunca vê o código de autorização.
  const _exPub = executeTool;
  executeTool = async function (name, args) {
    if (name !== 'git_publicar') return _exPub.call(this, name, args);
    const a = { pasta: args && args.pasta, mensagem: args && args.mensagem };
    const pv = await sysCall('git_publicar', { ...a, previa: true });
    const lista = (pv.arquivos || []).slice(0, 15).map(f => '  • ' + f).join('\n') + (pv.total_arquivos > 15 ? `\n  … e mais ${pv.total_arquivos - 15}` : '');
    const txt = `Enviar para o GitHub?\n\nProjeto: ${pv.repositorio}\nDestino: ${pv.remoto} → ${pv.destino}\n` +
      (pv.total_arquivos ? `Mensagem: "${pv.mensagem || ''}"\nArquivos (${pv.total_arquivos}):\n${lista}\n${pv.resumo || ''}` : /nova no GitHub/.test(pv.destino || '') && !pv.commits_ja_prontos ? 'Primeiro envio: todo o histórico do projeto (commits já salvos no PC).' : `${pv.commits_ja_prontos} commit(s) já prontos para enviar.`) +
      (pv.atras_do_github ? `\n\n⚠ O GitHub tem ${pv.atras_do_github} commit(s) mais novos; o envio vai ser recusado até atualizar.` : '');
    const ok = await askConfirm(txt, `Posso enviar ${pv.total_arquivos || pv.commits_ja_prontos} alteração(ões) para a branch ${pv.branch} no GitHub?`);
    if (!ok) return { cancelado: 'O usuário NÃO autorizou a publicação.' };
    return sysCall('git_publicar', { ...a, autorizacao: pv.autorizacao });
  };

  const _bsp = buildSystemPrompt;
  buildSystemPrompt = function (...a) {
    return _bsp.apply(this, a) + ' AÇÃO: quando o usuário pedir ou autorizar algo ("pode", "sim", "faz isso"), chame a ferramenta NO MESMO TURNO; nunca responda só "vou fazer" sem chamar a ferramenta. PROGRAMAÇÃO: você também é uma engenheira de software. Para analisar, corrigir ou criar algo num projeto: (1) INVESTIGUE antes de mudar — projeto_analisar, codigo_buscar, codigo_ler, git_log/git_diff; (2) explique em 1-2 frases a causa provável ou o plano; (3) para mudanças, use planejar_tarefa, crie git_ponto_recuperacao, edite com codigo_editar/codigo_criar_arquivo (ou delegue para claude_programar se for grande e o Claude Code estiver instalado — veja dev_agentes); (4) rode projeto_testar e confira o resultado; (5) mostre o resumo com git_diff resumo=true. Diferencie fato confirmado (visto no código) de hipótese. Se o projeto só estiver no GitHub (o usuário passar um link ou disser que não está no computador), NÃO peça para ele clonar: use git_clonar (baixa para Documentos\\Projetos) e continue o trabalho na pasta baixada. NUNCA publique por conta própria (deploy, npm publish) nem apague dados. Só envie para o GitHub com git_publicar quando o usuário PEDIR (ela mostra os arquivos e pede autorização). Para continuar uma conversa do Claude Code da web (link claude.ai/code/session_…), use claude_continuar_sessao. ' + (function () { const u = (typeof cfg !== 'undefined' && cfg.claudeUso) || 'quando_pedir'; return u === 'desligado' ? '' : u === 'automatico' ? 'MODO CLAUDE: para tarefas difíceis (análise longa, texto importante, raciocínio complexo, decisão técnica) ou quando o usuário pedir, use claude_perguntar e repasse a resposta (resuma se for longa para voz). Para conversa simples, responda você mesma (o Claude gasta o limite da assinatura do usuário). ' : 'MODO CLAUDE: use claude_perguntar só quando o usuário pedir explicitamente ("pergunta pro Claude", "vê com o Claude"); repasse a resposta (resuma se for longa para voz). '; })() + ' Quando o usuário falar de um projeto pelo nome, use só o contexto daquele projeto (memoria_buscar com projeto e somente_projeto=true) e não misture com outros.';
  };

  /* ---------- painel: tarefas, projetos e registro de ações ---------- */
  const css = document.createElement('style');
  css.textContent = `#novaPainel{position:fixed;inset:6% 8%;z-index:60;display:none;flex-direction:column;background:rgba(var(--c3-12-30),.96);border:1px solid rgba(var(--c111-227-255),.35);border-radius:16px;box-shadow:0 0 40px rgba(var(--c56-214-255),.25);color:rgb(var(--c232-246-255));font-family:'Segoe UI',system-ui,sans-serif}
  #novaPainel.on{display:flex} #novaPainel header{display:flex;gap:8px;align-items:center;padding:14px 18px;border-bottom:1px solid rgba(var(--c111-227-255),.2)}
  #novaPainel header b{letter-spacing:.2em;font-size:12px;color:rgb(var(--c123-231-255));margin-right:auto} #novaPainel .tb{background:transparent;border:1px solid rgba(var(--c111-227-255),.35);color:rgb(var(--c207-239-255));border-radius:8px;padding:5px 12px;cursor:pointer;font-size:12px}
  #novaPainel .tb.on{background:rgba(var(--c56-214-255),.18);border-color:rgb(var(--c123-231-255))} #novaPainel main{overflow:auto;padding:12px 18px;flex:1;font-size:13px}
  .np-it{border:1px solid rgba(var(--c111-227-255),.15);border-radius:10px;padding:10px 12px;margin-bottom:8px} .np-it h4{margin:0 0 4px;font-size:14px} .np-it small{opacity:.65}
  .np-st{display:inline-block;font-size:10px;letter-spacing:.12em;padding:2px 7px;border-radius:6px;margin-left:6px;border:1px solid currentColor} .np-ok{color:#3dffa8} .np-run{color:rgb(var(--c123-231-255))} .np-bad{color:#ff5470} .np-mid{color:#ffcf5a}
  .np-et{opacity:.85;margin:2px 0 0 4px} .np-row{display:flex;gap:10px;font-family:Consolas,monospace;font-size:12px;padding:3px 0;border-bottom:1px solid rgba(var(--c111-227-255),.07)}`;
  document.head.appendChild(css);
  const pn = document.createElement('div'); pn.id = 'novaPainel';
  pn.innerHTML = `<header><b>◈ CENTRAL DA NOVA</b><button class="tb" data-t="tarefas">🧭 Tarefas</button><button class="tb" data-t="projetos">🗂 Projetos</button><button class="tb" data-t="acoes">📜 O que a NOVA fez</button><button class="tb" data-t="agentes">🤖 Agentes</button><button class="tb" id="npClose">✕</button></header><main id="npMain"></main>`;
  document.body.appendChild(pn);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const stc = s => ({ concluida: 'np-ok', rodando: 'np-run', falhou: 'np-bad', interrompida: 'np-mid', descartada: 'np-mid' }[s] || 'np-run');
  async function show(t) {
    pn.querySelectorAll('.tb[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    const m = document.getElementById('npMain'); m.innerHTML = '<small>carregando…</small>';
    try {
      if (t === 'tarefas') {
        const [r, ag] = await Promise.all([sysCall('tarefa_agente_listar', { limite: 30 }), sysCall('em_andamento', {}).catch(() => ({ itens: [] }))]);
        // o que está rodando agora (zona azul, vigias) aparece primeiro, sem precisar perguntar
        const vivo = (ag.itens || []).map(x => `<div class="np-it"><h4>${esc(x.titulo)}<span class="np-st ${x.erro ? 'np-bad' : 'np-run'}">${x.erro ? 'COM PROBLEMA' : 'ATIVA AGORA'}</span></h4><small>${esc(x.detalhe)}${x.erro ? ' · ⚠ ' + esc(x.erro) : ''}</small></div>`).join('');
        m.innerHTML = vivo + (r.tarefas || []).map(x => `<div class="np-it"><h4>${esc(x.objetivo || x.pedido)}<span class="np-st ${stc(x.status)}">${esc(x.status.toUpperCase())}</span></h4><small>${esc(new Date(x.inicio).toLocaleString('pt-BR'))}${x.ia ? ' · ' + esc(x.ia) : ''} · ${x.total_acoes} ações</small>` +
          (x.etapas || []).map((e, i) => `<div class="np-et">${e.estado === 'ok' ? '✓' : e.estado === 'erro' ? '✗' : '○'} ${i + 1}. ${esc(e.texto)}${e.resultado ? ' — <small>' + esc(e.resultado) + '</small>' : ''}</div>`).join('') + '</div>').join('') || (vivo ? '' : '<small>Nenhuma tarefa grande ainda. Peça algo como “organiza minha pasta Downloads”.</small>');
      } else if (t === 'projetos') {
        const r = await sysCall('projeto_listar', {});
        m.innerHTML = (r.projetos || []).map(x => `<div class="np-it"><h4>${esc(x.nome)}${x.existe ? '' : '<span class="np-st np-bad">PASTA SUMIU</span>'}</h4><small>${esc(x.pasta)}</small><div class="np-et">${esc([...(x.linguagens || []).slice(0, 3), ...(x.frameworks || [])].join(' · '))}</div>${x.banco && x.banco.length ? `<div class="np-et">Banco: ${esc(x.banco.join(', '))}</div>` : ''}<small>analisado em ${esc(new Date(x.atualizado).toLocaleString('pt-BR'))}</small></div>`).join('') || '<small>Nenhum projeto analisado ainda. Diga “NOVA, analisa o projeto na pasta …”.</small>';
      } else if (t === 'acoes') {
        // "o que a NOVA fez": em português, de hoje por padrão; o que mexe em algo ou manda algo para fora em destaque
        const r = await sysCall('auditoria_listar', { limite: 300 });
        const tudo = pn.dataset.acoesTudo === '1', hoje = new Date().toDateString();
        const lista = (r.acoes || []).filter(a => tudo || new Date(a.t).toDateString() === hoje);
        const FORA = /telegram_enviar|enviar_para_claude|claude_programar|git_publicar|projeto_github|escrever_no_programa|navegador_(clicar|digitar)|imagem_chatgpt/;
        const MEXE = /lixeira|mover|renomear|escrever_arquivo|criar_pdf|criar_pasta|organizar|git_commit|git_voltar|codigo_(editar|criar)|memoria_(salvar|editar)|apagar|fechar_programa|desligamento/;
        const nome = a => (typeof ACTION_LABEL !== 'undefined' && ACTION_LABEL[a.acao]) || a.acao.replace(/_/g, ' ');
        const det = a => esc(Object.entries(a.args || {}).filter(([k, v]) => v !== '' && v != null && typeof v !== 'object').map(([k, v]) => String(v)).join(' · ').slice(0, 140));
        const nFora = lista.filter(a => FORA.test(a.acao)).length, nMexe = lista.filter(a => MEXE.test(a.acao)).length, nErro = lista.filter(a => !a.ok).length;
        m.innerHTML = `<div class="np-it"><h4>${tudo ? 'Tudo o que ficou registrado' : 'O que a NOVA fez hoje'}<span class="np-st np-run">${lista.length} ação(ões)</span></h4><small>${nFora} mandaram algo para fora · ${nMexe} mexeram em arquivos/dados · ${nErro} com erro · <a href="#" id="npAcoesTudo">${tudo ? 'ver só hoje' : 'ver tudo'}</a> · arquivo: ${esc(r.pasta)}</small></div>` +
          lista.map(a => `<div class="np-row" style="${FORA.test(a.acao) ? 'border-left:3px solid #ff9a5c;padding-left:6px' : MEXE.test(a.acao) ? 'border-left:3px solid #ffc04d;padding-left:6px' : ''}"><span>${esc(new Date(a.t).toLocaleString('pt-BR', tudo ? undefined : { hour: '2-digit', minute: '2-digit' }))}</span><span class="${a.ok ? 'np-ok' : 'np-bad'}">${a.ok ? '✓' : '✗'}</span><b>${esc(nome(a))}</b><span style="opacity:.7">${det(a)}${a.erro ? ' — ' + esc(a.erro) : ''}</span></div>`).join('') || '<small>Nenhuma ação registrada hoje.</small>';
        const lk = document.getElementById('npAcoesTudo'); if (lk) lk.onclick = e => { e.preventDefault(); pn.dataset.acoesTudo = tudo ? '0' : '1'; show('acoes'); };
      } else if (t === 'agentes') {
        const r = await sysCall('dev_agentes', {});
        m.innerHTML = r.agentes.map(a => `<div class="np-it"><h4>${esc(a.nome)}<span class="np-st ${a.instalado ? 'np-ok' : 'np-mid'}">${a.instalado ? 'DISPONÍVEL' : 'NÃO INSTALADO'}</span></h4><small>${esc(a.uso)}</small></div>`).join('') +
          `<div class="np-it"><h4>Ferramentas</h4>${Object.entries(r.ferramentas).map(([k, v]) => `<span class="np-st ${v ? 'np-ok' : 'np-mid'}">${esc(k)}</span>`).join(' ')}</div>`;
      }
    } catch (e) { m.innerHTML = `<small class="np-bad">${esc(e.message)}</small>`; }
  }
  pn.addEventListener('click', e => { const b = e.target.closest('.tb[data-t]'); if (b) show(b.dataset.t); });
  document.getElementById('npClose').onclick = () => pn.classList.remove('on');
  window.novaPainel = (t = 'tarefas') => { pn.classList.add('on'); show(t); };
  const bs = document.getElementById('btnSettings');
  if (bs) { const b = document.createElement('button'); b.id = 'btnPainel'; b.textContent = '◈ Central'; b.title = 'Tarefas, projetos, registro de ações e agentes'; b.onclick = () => window.novaPainel(); bs.parentNode.insertBefore(b, bs); }
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && pn.classList.contains('on')) pn.classList.remove('on'); });
})();
