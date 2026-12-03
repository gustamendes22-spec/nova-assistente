/* NOVA — PAINEL DE DESENVOLVIMENTO (modo trabalho reformado).
   NOVA coordena · ChatGPT (site, pela conta do usuário — a NOVA só prepara o texto, copia e abre o site; quem cola é ele)
   planeja e audita · Claude Code (uma sessão só) executa. Servidor: src/trabalho-fluxo.js (estados, sanitização, relatórios).
   Painéis: tarefas · planejamento · execução · auditoria · conclusão. Retoma a tarefa aberta quando a tela recarrega.
   Abre pelo botão 🧭 Central no painel do projeto, "central de desenvolvimento" (voz/texto) ou window.novaFluxo.abrir(). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return (r && r.result) || r || {}; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const H = (window.__novaCmdHandlers ||= {});
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const proj = () => (typeof cfg !== 'undefined' && cfg.projetoAtual) || null;
  const CHATGPT = 'https://chatgpt.com/';
  const ROT = { PLANNING: 'planejando', WAITING_CHATGPT: 'esperando o ChatGPT', PROMPT_READY: 'prompt pronto', EXECUTING: 'Claude executando', WAITING_AUDIT: 'esperando auditoria',
    AUDITING: 'em auditoria', RE_AUDITING: 'nova auditoria', CORRECTION_REQUIRED: 'precisa de correção', CORRECTING: 'Claude corrigindo', SECURITY_BLOCKED: 'BLOQUEADO (crítico)', COMPLETED: 'concluída', FAILED: 'falhou / cancelada' };
  const PASSOS = ['planejamento', 'execução', 'auditoria', 'conclusão'];
  // os passos de uma tarefa, com QUEM faz cada um (o ChatGPT nunca é automático: você cola)
  const PASSOS_V = [{ id: 'planejamento', nome: 'PLANEJAR', quem: 'ChatGPT · você cola', dica: 'A NOVA prepara o texto; você cola no ChatGPT, conversa e cola a resposta de volta. Pode pular e escrever o prompt você mesmo.' },
    { id: 'execução', nome: 'CLAUDE FAZ', quem: 'Claude Code · sozinho', dica: 'O Claude Code programa no projeto. A NOVA cria um ponto de recuperação antes e roda os testes no fim.' },
    { id: 'auditoria', nome: 'AUDITAR', quem: 'ChatGPT · você cola', dica: 'A NOVA monta o pacote; você cola numa conversa nova do ChatGPT e cola o relatório de volta. Pode pular.' },
    { id: 'correção', nome: 'CORRIGIR', quem: 'Claude Code', dica: 'Se a auditoria achou problemas: o Claude corrige (no máximo 2 rodadas).' },
    { id: 'conclusão', nome: 'CONCLUIR', quem: 'você', dica: 'Relatório final; você salva (commit local) e, se quiser, envia ao GitHub.' }];
  const COR = { 'CRÍTICO': '#ff2e4d', 'ALTO': '#ff9f43', 'MÉDIO': '#ffd166', 'BAIXO': '#8ecae6', 'APROVADO': '#5ee0a0' };

  const css = el('style');
  css.textContent = `
  .side.fluxo{left:0;right:auto;width:min(680px,97vw);transform:translateX(-102%);border-left:none;border-right:1px solid var(--line)}
  .side.fluxo.open{transform:none}
  .fluxo .corpo{padding:14px 18px;overflow:auto;display:grid;gap:12px;align-content:start;flex:1}
  .fluxo textarea{width:100%;background:rgba(0,0,0,.28);border:1px solid var(--line);border-radius:10px;color:inherit;padding:10px;font:inherit;font-size:12.5px;min-height:70px;resize:vertical;box-sizing:border-box}
  .fluxo textarea.grande{min-height:180px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px}
  .fluxo [hidden]{display:none!important}
  .fluxo .linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center} .fluxo .sub{font-size:11.5px;opacity:.68}
  .fluxo .passos{display:flex;gap:6px;font-size:10.5px;letter-spacing:.08em;flex-wrap:wrap} .fluxo .passos span{padding:4px 9px;border-radius:999px;border:1px solid var(--line);opacity:.45}
  .fluxo .passos span.on{opacity:1;border-color:var(--cyan2)} .fluxo .passos span.feito{opacity:.8}
  .fluxo .chip{font-size:10.5px;letter-spacing:.06em;padding:3px 9px;border-radius:999px;border:1px solid var(--line)}
  .fluxo .chip.bloq{border-color:var(--sem-perigo);color:var(--sem-perigo)}
  .fluxo .caixa{border:1px solid var(--line);border-radius:12px;padding:12px;display:grid;gap:8px}
  .fluxo .caixa h4{margin:0;font-size:12px;letter-spacing:.12em;opacity:.8}
  .fluxo .aviso{font-size:12px;padding:8px 10px;border-radius:8px;border:1px solid #ffd16666;background:rgba(255,209,102,.07)}
  .fluxo .aviso.ruim{border-color:var(--sem-erro);background:rgba(255,77,109,.08)}
  .fluxo .hist div{font-size:12px;padding:7px 9px;border-radius:8px;border:1px solid var(--line);cursor:pointer;opacity:.85;margin-top:6px}
  .fluxo .hist div:hover{opacity:1;border-color:var(--cyan2)}
  .fluxo table{width:100%;border-collapse:collapse;font-size:11.5px} .fluxo td,.fluxo th{border-bottom:1px solid var(--line);padding:5px 4px;text-align:left;vertical-align:top}
  .fluxo .g{font-weight:700;font-size:10.5px;white-space:nowrap}
  .fluxo ul{margin:0;padding-left:18px;font-size:12px;display:grid;gap:2px}
  .fluxo .prox{border:1px solid var(--id-borda,var(--cyan2));background:var(--id-fundo-ativo,rgba(0,200,255,.08));border-radius:14px;padding:12px 14px;display:grid;gap:8px}
  .fluxo .prox small{font-size:10px;letter-spacing:.2em;opacity:.7} .fluxo .prox b{font-size:14.5px;line-height:1.35} .fluxo .prox .sub{opacity:.8}
  .fluxo .passos span small{display:block;font-size:9px;letter-spacing:.04em;opacity:.75;margin-top:1px;text-transform:none}
  .fluxo details.mais{border:1px dashed var(--line);border-radius:10px;padding:6px 10px} .fluxo details.mais summary{cursor:pointer;font-size:12px;opacity:.75}
  .fluxo details.mais[open]{padding-bottom:10px} .fluxo details.mais .linha{margin-top:8px}
  .fluxo .ferr{display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid var(--line);padding:10px 18px 12px} .fluxo .ferr button{font-size:11.5px;padding:5px 9px}
  .fluxo .ferr b{width:100%;font-size:10px;letter-spacing:.18em;opacity:.6;font-weight:500}
  .fluxo .etp{display:flex;gap:8px;align-items:center;font-size:12.5px;padding:5px 0;border-bottom:1px solid var(--line)} .fluxo .etp span{flex:1}
  .fluxo .etp.feita{opacity:.6} .fluxo .etp.prox-e{font-weight:600}
  .fluxo [data-principal]{box-shadow:0 0 0 1px var(--id-destaque,var(--cyan2)) inset}
  .fluxo .log{font-family:ui-monospace,Consolas,monospace;font-size:11px;max-height:24vh;overflow:auto;display:grid;gap:2px;opacity:.9}`;
  document.head.append(css);

  const aba = el('aside', 'side plan fluxo'); aba.id = 'fluxoDrawer';
  aba.innerHTML = `<header><h2>PAINEL DE DESENVOLVIMENTO</h2><span><button class="iconbtn" id="fxFechar">✕</button></span></header>
    <div class="corpo">
      <div class="linha"><b id="fxProjeto"></b><button id="fxTrocar" title="Trocar de projeto" style="font-size:11px;padding:3px 8px">⇄ Trocar</button><span class="chip" id="fxGit" title="Situação no Git">…</span><span class="chip" id="fxEstado" hidden></span><span style="flex:1"></span><button id="fxVoltar" hidden>← Tarefas</button></div>
      <div id="fxProximo"></div>
      <div class="passos" id="fxPassos" hidden>${PASSOS_V.map((p, i) => `<span data-p="${p.id}" title="${p.dica}">${i + 1} ${p.nome}<small>${p.quem}</small></span>`).join('')}</div>
      <div id="fxConteudo"></div>
    </div>
    <div class="ferr" id="fxFerr"><b>FERRAMENTAS DO PROJETO</b></div>`;
  document.body.append(aba);
  const $ = id => document.getElementById(id);
  let tarefa = null, pasta = null, nomeProj = null, ocupado = false, timer = null;
  const salvos = new Set();

  /* ---------- utilidades ---------- */
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (_) {}
    try { const t = document.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (_) { return false; }
  }
  const abrirChatGPT = () => sysCall('abrir_site', { url: CHATGPT }).catch(() => fala('Não consegui abrir o navegador. Abra chatgpt.com.'));
  const confirmar = (txt, voz) => (typeof askConfirm === 'function' ? askConfirm(txt, voz) : Promise.resolve(window.confirm(txt)));
  const botao = (txt, fn, cls) => { const b = el('button', cls || '', txt); b.onclick = async () => { if (ocupado) return; ocupado = true; b.disabled = true; try { await fn(b); } catch (e) { erro(e); } finally { ocupado = false; b.disabled = false; } }; return b; };
  const erro = e => { const m = String((e && e.message) || e); try { addMsg('⚠ ' + m, 'sys'); } catch (_) {} const c = $('fxConteudo'); const a = el('div', 'aviso ruim', '⚠ ' + m); c.prepend(a); setTimeout(() => a.remove(), 12000); };
  const quando = iso => { try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  const caixa = (titulo, ...filhos) => { const c = el('div', 'caixa'); if (titulo) c.append(el('h4', '', titulo)); for (const f of filhos) if (f) c.append(f); return c; };
  const linha = (...bs) => { const l = el('div', 'linha'); for (const b of bs) if (b) l.append(b); return l; };
  const lista = itens => { const u = el('ul'); for (const x of itens) u.append(el('li', '', x)); return u; };
  // bloco "texto para o ChatGPT": mostra, avisa o que foi tirado, copia e abre o site
  function blocoChatGPT(r, rotulo) {
    if (r.partes && r.partes.length > 1) return blocoPartes(r, rotulo);
    const t = el('textarea', 'grande'); t.value = r.texto; t.readOnly = true;
    const av = r.aviso_sensivel ? el('div', 'aviso', '🔒 ' + r.aviso_sensivel) : null;
    const info = el('div', 'sub', `${r.tamanho || r.texto.length} caracteres${r.cortado ? ' · o diff foi cortado para caber (o ChatGPT vai saber)' : ''} · nada sai do PC sem você colar`);
    return caixa(rotulo, av, info, t, linha(
      botao('📋 Copiar', async () => { if (await copiar(r.texto)) fala('Copiado. Cole no ChatGPT.'); else { t.select(); fala('Não consegui copiar sozinha: o texto está selecionado, use Ctrl+C.'); } }, 'primary'),
      botao('🌐 Abrir o ChatGPT', abrirChatGPT),
      botao('📋 Copiar e abrir', async () => { await copiar(r.texto); await abrirChatGPT(); fala('Copiei e abri o ChatGPT. Cole a mensagem lá.'); })));
  }
  // pacote grande: várias mensagens, na ordem (o ChatGPT só responde depois da última)
  function blocoPartes(r, rotulo) {
    const N = r.partes.length, av = r.aviso_sensivel ? el('div', 'aviso', '🔒 ' + r.aviso_sensivel) : null;
    const cx = caixa(`${rotulo} · ${N} PARTES`, av, el('div', 'aviso', `O código não cabe numa mensagem só, então o pacote veio em ${N} partes. Numa conversa NOVA do ChatGPT: cole a parte 1, espere ele dizer "recebido", cole a 2… Ele só audita depois da parte ${N}.${r.cortado ? ' Alguns arquivos não couberam nem assim (a lista está na última parte).' : ''}`));
    r.partes.forEach((txt, i) => {
      const b = botao(`📋 Copiar parte ${i + 1} de ${N}`, async () => { if (await copiar(txt)) { b.textContent = `✓ Parte ${i + 1} copiada`; fala(i === N - 1 ? 'Última parte copiada. Cole e espere a auditoria.' : `Parte ${i + 1} copiada. Cole no ChatGPT e depois copie a próxima.`); } }, i === 0 ? 'primary' : '');
      if (i === 0) principal(b);
      cx.append(linha(b, el('span', 'sub', `${txt.length.toLocaleString('pt-BR')} caracteres${i === N - 1 ? ' · traz o formato da resposta' : ''}`)));
    });
    cx.append(linha(botao('🌐 Abrir o ChatGPT', abrirChatGPT)));
    return cx;
  }
  function colar(rotulo, dica, acao, txtBotao) {
    const t = el('textarea'); t.placeholder = dica; t.style.minHeight = '110px'; t.dataset.colar = '1';
    return caixa(rotulo, t, linha(botao(txtBotao || 'Importar', async () => { const v = t.value.trim(); if (!v) return t.focus(); await acao(v); }, 'primary')));
  }
  // ação principal da tela (o "Próximo passo" aponta para ela) e o resto escondido em "Outras opções"
  const principal = b => { if (b) b.dataset.principal = '1'; return b; };
  const mais = (...filhos) => { const f = filhos.filter(Boolean); if (!f.length) return null; const d = el('details', 'mais'); d.append(el('summary', '', '⋯ Outras opções')); const l = el('div', 'linha'); for (const x of f) l.append(x); d.append(l); return d; };

  /* ---------- abrir / lista de tarefas ---------- */
  async function abrir(id) {
    const p = proj(); if (!p || !p.pasta) { fala('Abra um projeto no modo trabalho primeiro ("vamos trabalhar no …").'); return; }
    pasta = p.pasta; nomeProj = p.nome;
    for (const o of document.querySelectorAll('.side.open')) if (o !== aba) o.classList.remove('open');
    aba.classList.add('open');
    $('fxProjeto').textContent = '📁 ' + nomeProj;
    ferramentas(); atualizarGit();
    if (id) return carregar(id);
    const ab = await sys('tarefa_aberta', { pasta }).catch(() => ({}));
    if (ab.tarefa) return carregar(ab.tarefa.id);
    return mostrarLista();
  }
  $('fxFechar').onclick = () => { aba.classList.remove('open'); clearInterval(timer); };
  $('fxVoltar').onclick = () => { tarefa = null; clearInterval(timer); mostrarLista(); };
  $('fxTrocar').onclick = () => { aba.classList.remove('open'); clearInterval(timer); H.trocar_projeto && H.trocar_projeto(); };

  /* ---------- situação do Git e ferramentas do projeto (sempre à mão) ---------- */
  async function atualizarGit() {
    const c = $('fxGit'); c.textContent = '…';
    try { const g = await sys('projeto_painel', { pasta }); if (g.erro) { c.textContent = 'sem Git'; return; }
      c.textContent = [g.sem_salvar ? `✎ ${g.sem_salvar} sem salvar` : '✓ tudo salvo', g.nao_publicados ? `⇡ ${g.nao_publicados} p/ GitHub` : ''].filter(Boolean).join(' · ');
      c.title = g.ultimo_commit ? 'Último commit: ' + g.ultimo_commit.mensagem : 'Situação no Git';
    } catch (e) { c.textContent = /git|reposit/i.test(e.message || '') ? 'sem Git' : '?'; c.title = e.message || ''; }
  }
  function ferramentas() {
    const f = $('fxFerr'); f.querySelectorAll('button').forEach(b => b.remove());
    const b = (txt, dica, fn) => { const x = botao(txt, fn); x.title = dica; f.append(x); };
    b('🧪 Testar', 'Roda os testes automáticos do projeto agora', testarAgora);
    b('💾 Salvar', 'Commit local de tudo que está alterado (nada vai para o GitHub)', salvarTudo);
    b('☁️ GitHub', 'Enviar para o GitHub ou ver o repositório (pede confirmação)', async () => H.projeto_github && H.projeto_github());
    b('📁 Pasta', 'Abre a pasta do projeto', async () => H.abrir_pasta_projeto && H.abrir_pasta_projeto());
    b('🖥 VS Code', 'Abre o projeto no editor', async () => H.abrir_vscode && H.abrir_vscode());
    b('📊 Situação', 'Painel do projeto: último commit, o que está sem salvar, ideias', async () => H.projeto_painel && H.projeto_painel());
    b('📜 Tarefas', 'Lista de tarefas deste projeto', async () => { tarefa = null; mostrarLista(); });
    b('🏗 Sistema novo', 'Criar um sistema do zero, planejado em etapas', async () => { aba.classList.remove('open'); H.sistema_novo && H.sistema_novo(); });
  }
  async function testarAgora() {
    if (!(await confirmar(`Rodar os testes do projeto ${nomeProj}? (executa o código do projeto no seu PC)`, 'Rodo os testes?'))) return;
    const c = $('fxConteudo'); const cx = caixa('🧪 TESTES', el('div', 'sub', 'rodando…')); c.prepend(cx);
    const r = await sys('projeto_testar', { pasta });
    cx.innerHTML = ''; cx.append(el('h4', '', '🧪 TESTES'), el('div', r.ok ? '' : 'aviso ruim', (r.ok ? '✓ ' : '✗ ') + (r.resumo || (r.ok ? 'passaram' : 'falharam')) + (r.passaram != null ? ` · ${r.passaram} passaram` : '') + (r.falharam ? ` · ${r.falharam} falharam` : '')),
      el('div', 'sub', 'comando: ' + (r.comando || '?') + (r.segundos != null ? ` · ${r.segundos} s` : '')));
    if (!r.ok) { const o = el('textarea', 'grande'); o.readOnly = true; o.value = String((r.saida || '') + '\n' + (r.erros || '')).trim().slice(-4000); cx.append(o); }
    fala(r.ok ? 'Os testes passaram.' : 'Os testes não passaram. O detalhe está no Painel.');
  }
  async function salvarTudo() {
    const of = window.novaOficina, ut = of && of.estado().ultimoTrabalho, mesma = ut && String(ut.pasta || '').toLowerCase() === String(pasta).toLowerCase();
    const msg = tarefa ? (of ? of.msgCommit(tarefa.titulo) : tarefa.titulo) : `Alterações em ${nomeProj}`;
    if (!(await confirmar(`Salvar tudo que está alterado em ${nomeProj} (commit local "${msg}")? Nada vai para o GitHub.`, 'Posso salvar?'))) return;
    const x = mesma ? await of.aprovar() : await sys('git_commit_local', { pasta, mensagem: msg });
    if (tarefa) salvos.add(tarefa.id);
    fala(x.commit ? `Salvo. Commit ${x.sha}.` : (x.aviso || 'Nada para salvar.')); atualizarGit(); if (tarefa) render();
  }

  /* ---------- "Próximo passo": uma frase e um botão, sempre no topo ---------- */
  const PROX = {
    PLANNING: ['Prepare o texto e cole no ChatGPT', 'A NOVA junta o contexto do projeto e copia; você cola no ChatGPT. Se já sabe o que quer, use "Outras opções → escrevo o prompt eu mesmo".'],
    WAITING_CHATGPT: ['Cole aqui a resposta do ChatGPT', 'Converse no ChatGPT até ele gerar a especificação e o prompt. Depois cole a resposta inteira no campo abaixo.'],
    PROMPT_READY: ['Confira o prompt e mande ao Claude Code', 'O Claude programa sozinho. Antes, a NOVA cria um ponto de recuperação (dá para desfazer tudo).'],
    EXECUTING: ['Espere o Claude Code terminar', 'O andamento aparece abaixo. Quando ele terminar, a NOVA roda os testes e avisa.'],
    CORRECTING: ['Espere o Claude terminar as correções', 'O andamento aparece abaixo.'],
    WAITING_AUDIT: ['Gere o pacote de auditoria e cole numa conversa NOVA do ChatGPT', 'É o ChatGPT conferindo o trabalho do Claude. Se não quiser auditar, use "Outras opções → finalizar sem auditoria".'],
    AUDITING: ['Cole aqui o relatório do ChatGPT', 'O pacote já foi copiado. Cole a resposta dele (=== AUDITORIA === … ) no campo abaixo.'],
    RE_AUDITING: ['Cole aqui o novo relatório do ChatGPT', 'Mesma coisa da auditoria anterior, agora conferindo as correções.'],
    CORRECTION_REQUIRED: ['Mande as correções ao Claude Code', 'O pedido de correção já está pronto abaixo, com os problemas que a auditoria achou.'],
    SECURITY_BLOCKED: ['Corrija o problema crítico antes de finalizar', 'Mande a correção ao Claude, ou desfaça a tarefa.'],
  };
  function proximo(t) {
    const box = $('fxProximo'); box.innerHTML = '';
    let titulo, sub, acao;
    if (seq && !seq.parada && (!t || (seq.atual && seq.atual.tarefa === t.id))) { titulo = `Sequência em andamento: etapa ${seq.atual ? seq.atual.n : '…'} (${seq.feitas.length} de ${seq.total} feitas)`; sub = 'Não precisa fazer nada: o Claude faz cada etapa, a NOVA testa e salva. No fim aparece a auditoria do sistema para você colar no ChatGPT.'; acao = () => {}; }
    else if (seq && seq.parada && !t) { titulo = 'A sequência parou: decida como continuar'; sub = seq.parada; }
    else if (!t) { titulo = 'Escolha o que fazer neste projeto'; sub = 'Escreva uma tarefa abaixo, ou construa a próxima etapa do plano (se houver).'; acao = () => { const x = $('fxConteudo').querySelector('[data-principal],textarea'); if (x) { x.scrollIntoView({ behavior: 'smooth', block: 'center' }); x.focus(); } }; }
    else if (['COMPLETED', 'FAILED'].includes(t.estado)) {
      const salvo = salvos.has(t.id), ok = t.estado === 'COMPLETED' && t.execucoes.some(e => e.ok);
      titulo = ok && !salvo ? 'Teste e salve o que o Claude fez' : 'Tarefa encerrada: próxima tarefa ou próxima etapa';
      sub = ok && !salvo ? 'Use 🧪 Testar (embaixo) ou rode o projeto; se estiver bom, 💾 Salvar. Para o GitHub: ☁️ GitHub.' : 'Abra a lista de tarefas para começar outra.';
    } else [titulo, sub] = PROX[t.estado] || ['Continue a tarefa', ''];
    if (t && t.estado === 'CORRECTION_REQUIRED' && t.rodadas_correcao >= t.max_rodadas) [titulo, sub] = ['Finalize com ressalvas ou abra uma tarefa nova', `Já foram ${t.max_rodadas} rodadas de correção. O que sobrou fica registrado como pendência.`];
    const b = el('button', 'primary', '➜ Ir para o próximo passo');
    b.onclick = acao || (() => { const x = $('fxConteudo').querySelector('[data-principal]') || $('fxConteudo').querySelector('[data-colar]'); if (!x) return; x.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (x.tagName === 'TEXTAREA') x.focus(); else x.click(); });
    const tem = !(seq && !seq.parada && (!t || (seq.atual && seq.atual.tarefa === t.id)));
    box.append(el('div', 'prox'));
    const p = box.firstChild; p.append(el('small', '', 'PRÓXIMO PASSO'), el('b', '', titulo), sub ? el('div', 'sub', sub) : '', tem && !['EXECUTING', 'CORRECTING'].includes(t && t.estado) ? linha(b) : '');
  }

  async function mostrarLista() {
    tarefa = null; clearInterval(timer);
    $('fxVoltar').hidden = true; $('fxPassos').hidden = true; $('fxEstado').hidden = true;
    const c = $('fxConteudo'); c.innerHTML = '';
    proximo(null);
    const cs = caixaSequencia(); if (cs) c.append(cs);
    const etapas = el('div'); c.append(etapas); etapasDoPlano(etapas);
    const obj = el('textarea'); obj.placeholder = 'Uma tarefa por vez. Ex.: "criar a tela de login com e-mail e senha", "corrigir o erro ao salvar paciente".';
    const avisoPlano = el('div', 'aviso'); avisoPlano.hidden = true;
    avisoPlano.append(el('div', '', '📐 Isso parece o PLANO de um sistema inteiro. Mandar tudo de uma vez faz o Claude escolher sozinho o que fazer, e a auditoria fica confusa. O melhor é construir por etapas: '),
      linha(botao('🏗 Construir por etapas (Sistema novo)', async () => { await copiar(obj.value); aba.classList.remove('open'); H.sistema_novo && H.sistema_novo(); fala('Copiei o plano. No Novo sistema, cole em "Cole aqui o plano que o ChatGPT gerou".'); })));
    obj.oninput = () => { avisoPlano.hidden = !(/=+\s*PLANO\s*=+/i.test(obj.value) || (/"(funcionalidades(_v1)?|etapas|fora_da_v1)"\s*:/.test(obj.value) && obj.value.length > 800)); };
    c.append(caixa('NOVA TAREFA', el('div', 'sub', 'Planeja no ChatGPT (você cola) → o Claude Code faz → o ChatGPT audita (você cola) → correções → você salva. Os passos opcionais ficam em "Outras opções".'), obj, avisoPlano,
      linha(principal(botao('▶ Começar', async () => { const v = obj.value.trim(); if (!v) return obj.focus(); const t = await sys('tarefa_criar', { pasta, projeto: nomeProj, objetivo: v }); tarefa = t; render(); }, 'primary')))));
    const h = el('div', 'hist'); c.append(caixa('HISTÓRICO DO PROJETO', h));
    let l = []; try { l = (await sys('tarefa_listar', { pasta })).tarefas || []; } catch (_) {}
    if (!l.length) h.append(el('div', 'sub', 'Nenhuma tarefa ainda.'));
    for (const t of l) { const d = el('div', '', `${quando(t.atualizado)} · ${t.titulo} — ${t.status_final || ROT[t.estado] || t.estado}${t.rodadas_correcao ? ` · ${t.rodadas_correcao} correção(ões)` : ''}`); d.onclick = () => carregar(t.id); h.append(d); }
  }
  // o projeto nasceu de um "Sistema novo"? Mostra as etapas do plano com a próxima em destaque
  let sistema = null;
  async function sistemaDoProjeto() {
    try { const l = (await sys('sistema_listar')).sistemas || []; const s = l.find(x => x.pasta && N(x.pasta) === N(pasta)); sistema = s ? await sys('sistema_ver', { id: s.id }) : null; } catch (_) { sistema = null; }
    return sistema;
  }
  async function etapasDoPlano(lugar) {
    const s = await sistemaDoProjeto(); if (!s || !s.plano || !(s.plano.etapas || []).length) return;
    const feitas = s.etapas_feitas || [], prox = (s.plano.etapas.findIndex((_, i) => !feitas.includes(i + 1)) + 1) || 0;
    const cx = caixa(`ETAPAS DO PLANO · ${feitas.length} de ${s.plano.etapas.length} feitas`);
    s.plano.etapas.forEach((e, i) => {
      const n = i + 1, feita = feitas.includes(n), d = el('div', 'etp' + (feita ? ' feita' : '') + (n === prox ? ' prox-e' : ''));
      d.append(el('span', '', `${feita ? '✓' : n === prox ? '▶' : '○'} Etapa ${n} — ${e.titulo}`));
      if (n === prox) d.append(principal(botao(`🛠 Construir etapa ${n}`, () => construirEtapa(s, n), 'primary')));
      else if (!feita) d.append(botao('Construir', () => construirEtapa(s, n)));
      if (!feita) d.append(botao('✓ feita', async () => { await sys('sistema_etapa_feita', { id: s.id, n }); mostrarLista(); }));
      cx.append(d);
    });
    if (!prox) cx.append(el('div', 'sub', '🎉 Todas as etapas feitas.'));
    const restantes = s.plano.etapas.map((_, i) => i + 1).filter(n => !feitas.includes(n));
    if (restantes.length > 1 && !seq) cx.append(linha(botao(`⏩ Fazer todas em sequência (${restantes.length} etapas)`, () => iniciarSequencia(s, restantes), 'primary'),
      el('span', 'sub', 'o Claude faz uma etapa depois da outra; no fim, UMA auditoria do sistema inteiro')));
    lugar.append(cx);
  }
  /* ---------- SEQUÊNCIA: todas as etapas seguidas (o Claude faz uma, a NOVA testa e salva, vai para a próxima) ---------- */
  let seq = (typeof cfg !== 'undefined' && cfg.fluxoSequencia) || null;
  const salvarSeq = () => { try { cfg.fluxoSequencia = seq; saveCfg(); } catch (_) {} };
  async function iniciarSequencia(s, restantes) {
    const of = window.novaOficina; if (!of) throw new Error('O modo trabalho não carregou.');
    if (of.estado().job) throw new Error('O Claude já está trabalhando. Espere terminar ou cancele.');
    const ini = await sys('tarefa_sequencia_inicio', { pasta });
    if (ini.error) throw new Error(ini.error);
    const nomes = restantes.map(n => `  ${n}. ${(s.plano.etapas[n - 1] || {}).titulo || ''}`).join('\n');
    if (!(await confirmar(`Fazer ${restantes.length} etapas em sequência no ${nomeProj}?\n\n${nomes}\n\nPara cada etapa: o Claude Code faz → a NOVA roda os testes → salva com commit local (nada vai para o GitHub) → próxima.\nSem auditoria entre as etapas: no fim a NOVA prepara UMA auditoria do sistema inteiro para você colar no ChatGPT.\nPara sozinha se o Claude falhar ou se os testes falharem. Dá para parar a qualquer momento.\nCada etapa usa uma sessão do Claude (sua assinatura) e pode levar vários minutos.${ini.alteracoes_pendentes ? `\n\n⚠ Há ${ini.alteracoes_pendentes} alteração(ões) não salvas no projeto: elas entram no primeiro commit da sequência.` : ''}`, 'Começo a sequência?'))) return;
    seq = { sistema: s.id, nome: s.nome || nomeProj, pasta, projeto: nomeProj, base: ini.base, pendentes: restantes.slice(), total: restantes.length, feitas: [], parar: false, parada: null, atual: null, inicio: new Date().toISOString() };
    salvarSeq(); fala(`Começando a sequência: ${restantes.length} etapas. Eu aviso a cada uma.`);
    proximaDaSequencia().catch(e => pararSequencia('erro ao começar a etapa: ' + e.message));
  }
  async function proximaDaSequencia() {
    if (!seq) return;
    if (seq.parar) return pararSequencia('você pediu para parar');
    const n = seq.pendentes[0]; if (!n) return fimDaSequencia();
    const s = await sys('sistema_ver', { id: seq.sistema }), e = await sys('sistema_etapa', { id: seq.sistema, n });
    let t = await sys('tarefa_criar', { pasta: e.pasta, projeto: seq.projeto, objetivo: `Etapa ${e.n}: ${e.titulo}\n${(s.plano.etapas[e.n - 1] || {}).descricao || ''}`.trim() });
    t = await sys('tarefa_definir_prompt', { id: t.id, prompt: e.tarefa + `\n\n(Esta etapa faz parte de uma sequência automática: termine com os testes passando; não comece a próxima etapa.)` });
    const pre = await sys('tarefa_pre_execucao', { id: t.id }); if (!pre.git) throw new Error(pre.aviso || 'sem Git');
    const r = await window.novaOficina.enviarPrompt({ prompt: t.prompt, objetivo: t.titulo, pasta: t.pasta, fluxoId: t.id });
    let soltos; try { soltos = (await sys('claude_status', { id: r.id })).soltos_antes; } catch (_) {}
    tarefa = await sys('tarefa_execucao_inicio', { id: t.id, job_id: r.id, ponto: r.ponto_recuperacao, soltos });
    seq.atual = { n, tarefa: t.id, titulo: e.titulo }; salvarSeq();
    fala(`Etapa ${n} de ${seq.nome} mandada para o Claude (${seq.feitas.length + 1} de ${seq.total}).`);
    if (aba.classList.contains('open')) render();
  }
  // chamado quando o Claude termina uma etapa da sequência (depois do diff e dos testes da NOVA)
  async function seguirSequencia(t, s, x) {
    const a = seq.atual; seq.atual = null;
    if (s.status !== 'concluido') return pararSequencia(`o Claude ${s.status === 'cancelado' ? 'foi cancelado' : 'falhou'} na etapa ${a.n}${s.erro ? ': ' + s.erro : ''}`, t.id);
    if (x.testes && x.testes.ok === false) return pararSequencia(`os testes falharam depois da etapa ${a.n} (${x.testes.resumo || x.testes.erro || 'veja a tarefa'})`, t.id);
    const of = window.novaOficina; let c;
    try { c = of && of.estado().ultimoTrabalho ? await of.aprovar() : await sys('git_commit_local', { pasta: t.pasta, mensagem: `Etapa ${a.n}: ${a.titulo}` }); } catch (e) { return pararSequencia(`não consegui salvar a etapa ${a.n}: ${e.message}`, t.id); }
    await sys('sistema_etapa_feita', { id: seq.sistema, n: a.n }).catch(() => {});
    await sys('tarefa_finalizar', { id: t.id, sem_auditoria: true }).catch(() => {});
    const ex = t.execucoes[t.execucoes.length - 1] || {};
    seq.feitas.push({ n: a.n, titulo: a.titulo, resumo: s.resumo || ex.resumo, arquivos: s.arquivos_editados || ex.arquivos, testes: x.testes ? (x.testes.ok ? 'passaram' : 'falharam') + (x.testes.passaram != null ? ` (${x.testes.passaram})` : '') : 'sem testes automáticos', testes_obj: ex.testes || null, commit: c && c.sha });
    seq.pendentes = seq.pendentes.filter(n => n !== a.n); salvarSeq();
    if (seq.pendentes.length && !seq.parar) fala(`Etapa ${a.n} pronta e salva. Indo para a etapa ${seq.pendentes[0]}.`);
    setTimeout(() => proximaDaSequencia().catch(e => pararSequencia('erro ao começar a próxima etapa: ' + e.message)), 1500);
  }
  function pararSequencia(motivo, tarefaId) {
    if (!seq) return; seq.parada = motivo; seq.atual = null; seq.tarefaParada = tarefaId || null; salvarSeq();
    fala(`Sequência parada: ${motivo}.`); try { addMsg('⏸ Sequência parada: ' + motivo, 'sys'); } catch (_) {}
    if (aba.classList.contains('open')) { tarefa = null; mostrarLista(); }
  }
  async function fimDaSequencia(parcial) {
    const sq = seq; if (!sq) return;
    if (!sq.feitas.length) { seq = null; salvarSeq(); return mostrarLista(); }
    const t = await sys('tarefa_auditoria_sistema', { pasta: sq.pasta, projeto: sq.nome, base: sq.base, etapas: sq.feitas, parada: parcial ? sq.parada : undefined });
    seq = null; salvarSeq();
    if (await codexAutomatico(t)) { await abrir(t.id); return; }
    fala(parcial ? `Preparei a auditoria das ${sq.feitas.length} etapas feitas até aqui.` : `Sequência concluída: ${sq.feitas.length} etapas feitas e salvas. A auditoria do sistema inteiro está pronta no Painel de desenvolvimento.`);
    await abrir(t.id);
  }
  function caixaSequencia() {
    if (!seq) return null;
    const feitas = seq.feitas.map(f => `✓ Etapa ${f.n} — ${f.titulo}`), cx = caixa(`⏩ SEQUÊNCIA · ${seq.feitas.length} de ${seq.total} etapas feitas`);
    if (feitas.length) cx.append(lista(feitas));
    if (seq.parada) {
      cx.append(el('div', 'aviso ruim', '⏸ Parada: ' + seq.parada));
      cx.append(linha(principal(botao(seq.pendentes[0] ? `▶ Refazer a etapa ${seq.pendentes[0]} e continuar` : '▶ Continuar a sequência', async () => { seq.parada = null; seq.parar = false; salvarSeq(); await proximaDaSequencia(); }, 'primary')),
        seq.tarefaParada ? botao('Ver a tarefa que parou', () => carregar(seq.tarefaParada)) : null,
        seq.feitas.length ? botao('🔍 Auditar o que já foi feito', () => fimDaSequencia(true)) : null,
        botao('Encerrar a sequência', async () => { if (!(await confirmar('Encerrar a sequência? O que já foi feito continua salvo.', 'Encerro a sequência?'))) return; seq = null; salvarSeq(); mostrarLista(); })));
    } else {
      cx.append(el('div', 'sub', seq.atual ? `▶ Agora: etapa ${seq.atual.n} — ${seq.atual.titulo} (o Claude está trabalhando)` : 'preparando a próxima etapa…'));
      cx.append(linha(seq.atual ? botao('Ver o andamento', () => carregar(seq.atual.tarefa)) : null,
        botao(seq.parar ? '⏸ Vai parar depois desta etapa' : '⏸ Parar depois desta etapa', async b => { seq.parar = true; salvarSeq(); b.textContent = '⏸ Vai parar depois desta etapa'; fala('Paro a sequência quando esta etapa terminar.'); })));
    }
    return cx;
  }
  async function construirEtapa(s, n) {
    const e = await sys('sistema_etapa', { id: s.id, n });
    const t = await sys('tarefa_criar', { pasta: e.pasta, projeto: s.nome || nomeProj, objetivo: `Etapa ${e.n}: ${e.titulo}\n${(s.plano.etapas[e.n - 1] || {}).descricao || ''}`.trim() });
    tarefa = await sys('tarefa_definir_prompt', { id: t.id, prompt: e.tarefa });
    render(); fala(`Etapa ${n} pronta para o Claude, com o prompt montado a partir do plano. Confira e mande.`);
  }
  async function carregar(id) { try { tarefa = await sys('tarefa_ver', { id }); render(); } catch (e) { erro(e); mostrarLista(); } }
  async function recarregar() { if (tarefa) { tarefa = await sys('tarefa_ver', { id: tarefa.id }); render(); } }

  /* ---------- tela da tarefa ---------- */
  function cabecalho(t) {
    $('fxVoltar').hidden = false; $('fxPassos').hidden = false; $('fxEstado').hidden = false;
    $('fxEstado').textContent = ROT[t.estado] || t.estado; $('fxEstado').classList.toggle('bloq', t.estado === 'SECURITY_BLOCKED');
    const ids = PASSOS_V.map(p => p.id), i = ids.indexOf(t.etapa);
    for (const s of $('fxPassos').children) { const k = ids.indexOf(s.dataset.p); s.classList.toggle('on', k === i); s.classList.toggle('feito', k < i); }
    proximo(t);
  }
  function render() {
    clearInterval(timer);
    const t = tarefa, c = $('fxConteudo'); c.innerHTML = '';
    cabecalho(t);
    c.append(caixa('TAREFA', el('div', '', t.objetivo), t.rodadas_correcao ? el('div', 'sub', `rodadas de correção: ${t.rodadas_correcao} de ${t.max_rodadas}`) : null, t.branch ? el('div', 'sub', `branch: ${t.branch.nome} (saiu de ${t.branch.base})`) : null));
    if (seq && seq.atual && seq.atual.tarefa === t.id) { const cs = caixaSequencia(); if (cs) c.prepend(cs); }
    if (['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY'].includes(t.estado)) return telaPlanejamento(c, t);
    if (['EXECUTING', 'CORRECTING'].includes(t.estado)) return telaExecucao(c, t);
    if (['WAITING_AUDIT', 'AUDITING', 'RE_AUDITING'].includes(t.estado)) return telaAuditoria(c, t);
    if (['CORRECTION_REQUIRED', 'SECURITY_BLOCKED'].includes(t.estado)) return telaCorrecao(c, t);
    return telaConclusao(c, t);
  }

  /* ----- 1. planejamento com o ChatGPT ----- */
  function telaPlanejamento(c, t) {
    if (t.estado === 'PLANNING') {
      c.append(caixa('PLANEJAR COM O CHATGPT', el('div', 'sub', 'A NOVA junta o perfil do projeto, trechos do README/CLAUDE.md/PLANO.md, as decisões da memória e as regras. Chaves, senhas, .env e dados pessoais ficam de fora.'),
        linha(principal(botao('🧭 Preparar e copiar o texto para o ChatGPT', async () => { const r = await sys('tarefa_contexto_planejamento', { id: t.id }); tarefa = r.tarefa; render(); mostrarContexto(r); }, 'primary'))),
        mais(botao('Pular o ChatGPT: escrevo o prompt eu mesmo', async () => telaPrompt($('fxConteudo'), t, true)), cancelarBtn(t))));
      return;
    }
    if (t.estado === 'WAITING_CHATGPT') {
      const lugar = el('div'); c.append(lugar);
      c.append(el('div', 'sub', 'Converse com o ChatGPT até a ideia ficar clara e diga "pode gerar". Depois cole aqui a resposta com a especificação e o prompt.'));
      c.append(colar('RESPOSTA DO CHATGPT', 'Cole a resposta inteira (com === ESPECIFICAÇÃO === e === PROMPT PARA O CLAUDE CODE ===)', async v => {
        const r = await sys('tarefa_importar_prompt', { id: t.id, texto: v }); tarefa = r.tarefa; render(); if (r.aviso) erro(r.aviso); fala('Prompt importado. Confira e mande para o Claude.');
      }, '⬇ Importar resposta'));
      if (window.__fxUltimoContexto && window.__fxUltimoContexto.id === t.id) lugar.append(blocoChatGPT(window.__fxUltimoContexto.r, 'TEXTO PARA COLAR NO CHATGPT'));
      c.append(mais(botao('↻ Gerar o texto para o ChatGPT de novo', async () => { const r = await sys('tarefa_contexto_planejamento', { id: t.id }); lugar.innerHTML = ''; lugar.append(blocoChatGPT(r, 'TEXTO PARA COLAR NO CHATGPT')); }),
        botao('Pular o ChatGPT: escrevo o prompt eu mesmo', async () => telaPrompt($('fxConteudo'), t, true)), cancelarBtn(t)));
      return;
    }
    telaPrompt(c, t, false);
  }
  function mostrarContexto(r) {
    window.__fxUltimoContexto = { id: tarefa.id, r };
    render();
    copiar(r.texto).then(ok => fala(ok ? 'Contexto pronto e copiado. Abra o ChatGPT e cole.' : 'Contexto pronto. Copie e cole no ChatGPT.'));
  }
  function telaPrompt(c, t, manual) {
    if (manual) { c.innerHTML = ''; cabecalho({ ...t, estado: 'PROMPT_READY', etapa: 'planejamento' }); }
    if (t.especificacao) c.append(caixa('ESPECIFICAÇÃO (do ChatGPT)', el('div', 'sub', t.especificacao)));
    const p = el('textarea', 'grande'); p.value = t.prompt || ''; p.placeholder = 'Prompt para o Claude Code: objetivo, passo a passo, testes que ele deve rodar, o que não fazer…';
    const br = el('input'); br.type = 'checkbox'; br.id = 'fxBranch';
    const lbBr = el('label', 'sub'); lbBr.style.cssText = 'display:flex;gap:6px;align-items:center;cursor:pointer'; lbBr.append(br, document.createTextNode(' trabalhar numa branch separada (nova/…) — opcional'));
    const pre = el('div', 'sub', 'verificando o Git…');
    c.append(caixa('PROMPT PARA O CLAUDE CODE (pode editar)', p, pre,
      linha(principal(botao('🚀 Enviar ao Claude Code', () => executar(t, p.value, br.checked), 'primary'))),
      mais(lbBr, !manual ? botao('↩ Voltar ao ChatGPT', async () => { const r = await sys('tarefa_contexto_planejamento', { id: t.id }); window.__fxUltimoContexto = { id: t.id, r }; await recarregar(); }) : null, cancelarBtn(t))));
    sys('tarefa_pre_execucao', { id: t.id }).then(r => {
      pre.textContent = r.git ? `Git ✓ · branch ${r.branch}${r.alteracoes_pendentes ? ` · ${r.alteracoes_pendentes} alteração(ões) não salvas` : ' · tudo salvo'} · ponto de recuperação é criado antes de começar` : '⚠ ' + r.aviso;
      if (r.aviso && r.git) pre.className = 'aviso';
    }).catch(e => { pre.textContent = '⚠ ' + e.message; });
  }

  const cancelarBtn = t => botao('✕ Cancelar tarefa', async () => { if (!(await confirmar('Cancelar esta tarefa? Nada no código muda.', 'Cancelo a tarefa?'))) return; await sys('tarefa_cancelar', { id: t.id }); mostrarLista(); });

  /* ----- 2. execução com o Claude Code ----- */
  async function executar(t, prompt, branch, correcao) {
    prompt = String(prompt || '').trim(); if (prompt.length < 10) throw new Error('O prompt está vazio.');
    const of = window.novaOficina; if (!of) throw new Error('O modo trabalho não carregou.');
    if (of.estado().job) throw new Error('O Claude já está trabalhando. Espere terminar ou cancele.');
    if (!correcao) {
      if (!t.prompt || t.prompt !== prompt) t = await sys('tarefa_definir_prompt', { id: t.id, prompt, especificacao: t.especificacao });
      const pre = await sys('tarefa_pre_execucao', { id: t.id });
      if (!pre.git && !(await confirmar(pre.aviso + '\n\nMandar mesmo assim?', 'Mando sem ponto de recuperação?'))) return;
      if (pre.aviso && pre.git && !(await confirmar(pre.aviso + '\n\nContinuar?', 'Continuo mesmo assim?'))) return;
      if (branch) { const b = await sys('tarefa_branch', { id: t.id }); fala(`Criei a branch ${b.branch}.`); }
    }
    const ok = await confirmar(`Mandar para o Claude Code (projeto ${nomeProj})${correcao ? ' — CORREÇÕES' : ''}?\n\n${prompt.slice(0, 1400)}${prompt.length > 1400 ? '\n…' : ''}`, 'Posso mandar para o Claude?');
    if (!ok) return;
    const r = await of.enviarPrompt({ prompt, objetivo: t.titulo, pasta: t.pasta, continuar: !!correcao, fluxoId: t.id });
    let soltos; try { soltos = (await sys('claude_status', { id: r.id })).soltos_antes; } catch (_) {}
    tarefa = await sys('tarefa_execucao_inicio', { id: t.id, job_id: r.id, ponto: r.ponto_recuperacao, soltos });
    fala(correcao ? 'Mandei as correções para o Claude.' : 'Mandei para o Claude. O andamento está aqui no Painel de desenvolvimento.');
    render();
  }
  function telaExecucao(c, t) {
    const ex = t.execucoes[t.execucoes.length - 1] || {};
    const agora = el('div', '', '…'), log = el('div', 'log'), arqs = el('div', 'sub'), err = el('div', 'aviso ruim'); err.hidden = true;
    c.append(caixa(t.estado === 'CORRECTING' ? `CLAUDE CORRIGINDO (rodada ${t.rodadas_correcao} de ${t.max_rodadas})` : 'CLAUDE CODE EXECUTANDO', agora, log, arqs, err,
      linha(botao('💬 Conversa completa', () => H.claude_ver_conversa && H.claude_ver_conversa({ id: ex.job_id })),
        botao('■ Cancelar execução', async () => { if (!(await confirmar('Parar o Claude agora? O que ele já mudou continua nos arquivos (dá para desfazer depois).', 'Paro o Claude?'))) return; await sys('claude_cancelar', { id: ex.job_id }).catch(() => {}); }))));
    const inicio = Date.parse(ex.inicio) || Date.now();
    const tick = async () => {
      if (!tarefa || tarefa.id !== t.id) return clearInterval(timer);
      let s;
      try { s = await sys('claude_status', { id: ex.job_id }); }
      catch (e) {   // a NOVA foi fechada no meio: o trabalho se perdeu
        clearInterval(timer);
        tarefa = await sys('tarefa_execucao_fim', { id: t.id, cancelado: true, erro: 'A execução se perdeu (a NOVA foi fechada no meio). O ponto de recuperação continua guardado.' });
        erro('A execução anterior se perdeu (a NOVA foi fechada no meio). Pode mandar de novo.'); return render();
      }
      const min = Math.round((Date.now() - inicio) / 60000);
      agora.textContent = `${s.status === 'rodando' ? '⏳' : '✓'} ${s.agora || 'lendo o projeto e planejando'} · ${min} min`;
      log.innerHTML = ''; for (const p of (s.passos || []).slice(-12)) log.append(el('div', '', `› ${p.acao} ${p.alvo || ''}`));
      arqs.textContent = (s.arquivos_editados || []).length ? 'arquivos: ' + s.arquivos_editados.join(', ') : '';
      if (s.erro) { err.hidden = false; err.textContent = '⚠ ' + s.erro; }
      // tela recarregada: a oficina perdeu o acompanhamento → volta a acompanhar (ela chama o gancho de fim)
      const of = window.novaOficina;
      if (of && !of.estado().job && (!of.estado().ultimoTrabalho || of.estado().ultimoTrabalho.id !== ex.job_id)) of.reatar({ id: ex.job_id, objetivo: t.titulo, pasta: t.pasta, fluxoId: t.id, inicio });
    };
    tick(); timer = setInterval(tick, 3000);
  }
  // fim do trabalho (a oficina já rodou o diff, os testes e a revisão local)
  async function aoTerminar(j, s, x) {
    if (!j.fluxoId) return;
    const testes = x.testes ? { ok: x.testes.ok === true, comando: x.testes.comando, resumo: [x.testes.resumo || x.testes.erro, x.testes.passaram != null ? `${x.testes.passaram} passaram` : '', x.testes.falharam ? `${x.testes.falharam} falharam` : ''].filter(Boolean).join(' · '), saida: String(x.testes.saida || '') + '\n' + String(x.testes.erros || '') } : null;
    const linhas = String((x.diff && x.diff.resumo) || '').trim().split('\n').filter(Boolean);
    try {
      const t = await sys('tarefa_execucao_fim', { id: j.fluxoId, ok: s.status === 'concluido', cancelado: s.status === 'cancelado', erro: s.erro, resumo: s.resumo, arquivos: s.arquivos_editados, testes, alteracoes: linhas[linhas.length - 1], riscos: (x.rev && x.rev.riscos) || [] });
      if (seq && seq.atual && seq.atual.tarefa === t.id) return seguirSequencia(t, s, x);
      if (t.estado === 'WAITING_AUDIT' && await codexAutomatico(t)) return;
      if (tarefa && tarefa.id === t.id) { tarefa = t; render(); }
      else if (t.estado === 'WAITING_AUDIT') abrir(t.id);
    } catch (e) { erro(e); }
  }
  if (window.novaOficina) window.novaOficina.aoTerminar.push(aoTerminar);

  /* ----- 3. auditoria com o ChatGPT ----- */
  function resumoExecucao(t) {
    const ex = t.execucoes[t.execucoes.length - 1] || {};
    const tt = ex.testes;
    return caixa('O QUE O CLAUDE FEZ', el('div', '', ex.resumo || 'Concluído (sem resumo).'), el('div', 'sub', (ex.arquivos || []).length ? 'arquivos: ' + ex.arquivos.join(', ') : 'nenhum arquivo informado'),
      el('div', 'sub', tt ? (tt.ok ? '✓ testes rodados pela NOVA: passaram' : '✗ testes rodados pela NOVA: ' + (tt.resumo || 'falharam')) + (tt.comando ? ` (${tt.comando})` : '') : 'testes: não rodaram (projeto sem testes automáticos?)'),
      (ex.riscos || []).length ? lista(ex.riscos.map(r => `[${r.nivel}] ${r.texto}`)) : null);
  }
  /* ----- auditoria automática pelo Codex CLI (conta do ChatGPT, só leitura) ----- */
  let codexSt = null, codexT = 0;
  async function codexInfo() { if (codexSt && Date.now() - codexT < 60e3) return codexSt; try { codexSt = await sys('codex_status'); codexT = Date.now(); } catch (_) { codexSt = { instalado: false }; } return codexSt; }
  // AUTOMÁTICO (só no PROJETO COMPLETO, para poupar o limite semanal do Codex): a auditoria do sistema no fim da
  // sequência vai direto para o Codex nas 2 primeiras rodadas; a NOVA só volta para você autorizar o Claude a corrigir.
  // Tarefas avulsas/etapas soltas: o Codex é opcional, pelo botão.
  const AUTO_MAX = 2;
  const codexAutoLigado = () => { try { return cfg.codexAuto !== false; } catch (_) { return true; } };
  async function codexAutomatico(t) {
    try {
      if (!t || !t.sistema_completo || t.estado !== 'WAITING_AUDIT' || !codexAutoLigado() || (t.auditorias || []).length >= AUTO_MAX) return false;
      codexT = 0; const st = await codexInfo();
      if (!st.instalado || st.aviso || (st.rodando || []).length) return false;
      await sys('codex_auditar', { id: t.id }); codexT = 0;
      fala(`Mandei o projeto completo para o Codex auditar (rodada ${(t.auditorias || []).length + 1} de ${AUTO_MAX} automáticas). Eu aviso quando ele terminar.`);
      if (tarefa && tarefa.id === t.id) await recarregar();
      return true;
    } catch (e) { fala('Não consegui mandar para o Codex sozinha: ' + e.message + '. O pacote manual continua no Painel.'); return false; }
  }
  async function auditarCodex(t) {
    const st = await codexInfo();
    if (!st.instalado) throw new Error(st.como_instalar || 'O Codex CLI não está instalado.');
    if (st.aviso) throw new Error(st.aviso);
    if (!(await confirmar(`Auditar "${t.titulo}" com o Codex?\n\nO Codex roda no seu PC com a sua conta do ChatGPT, em modo SÓ LEITURA: lê o projeto inteiro, pode rodar os testes, mas não altera nada. Usa a cota do Codex da sua conta. Leva alguns minutos; o relatório entra sozinho aqui.`, 'Mando para o Codex auditar?'))) return;
    await sys('codex_auditar', { id: t.id }); codexT = 0;
    fala('O Codex está auditando. Eu aviso quando terminar.'); await recarregar();
  }
  function chaveAuto() {
    const lb = el('label', 'sub'); lb.style.cssText = 'display:flex;gap:6px;align-items:center;cursor:pointer';
    const ck = el('input'); ck.type = 'checkbox'; ck.checked = codexAutoLigado();
    ck.onchange = () => { try { cfg.codexAuto = ck.checked; saveCfg(); } catch (_) {} fala(ck.checked ? 'Auditoria automática pelo Codex ligada.' : 'Auditoria automática pelo Codex desligada.'); };
    lb.append(ck, document.createTextNode(` mandar sozinha para o Codex a auditoria do PROJETO COMPLETO (fim da sequência), nas ${AUTO_MAX} primeiras rodadas — você só autoriza as correções`));
    return lb;
  }
  function caixaCodex(c, t) {
    const info = el('div', '', '🤖 o Codex está lendo o projeto…'), sub = el('div', 'sub', ''), err = el('div', 'aviso ruim'); err.hidden = true;
    const cx = caixa('🤖 CODEX AUDITANDO (só leitura, conta do ChatGPT)', info, sub, err, linha(botao('■ Cancelar a auditoria do Codex', async () => { if (!(await confirmar('Parar a auditoria do Codex?', 'Paro o Codex?'))) return; await sys('codex_cancelar', { tarefa: t.id }).catch(() => {}); })));
    c.prepend(cx);
    const tick = async () => {
      if (!tarefa || tarefa.id !== t.id) return clearInterval(timer);
      let r; try { r = (await sys('codex_auditoria_status', { tarefa: t.id })).job; } catch (_) { return; }
      if (!r) { cx.remove(); clearInterval(timer); return; }
      const min = Math.max(0, Math.round((Date.now() - Date.parse(r.inicio)) / 60000));
      if (r.status === 'rodando') { info.textContent = '⏳ ' + (r.agora || 'auditando'); sub.textContent = `${min} min · o relatório entra sozinho quando ele terminar`; return; }
      clearInterval(timer);
      if (r.status === 'concluido') { fala('O Codex terminou a auditoria.'); return recarregar(); }
      info.textContent = r.status === 'cancelado' ? '■ Auditoria do Codex cancelada.' : '✕ A auditoria do Codex não deu certo.'; err.hidden = !r.erro; err.textContent = '⚠ ' + (r.erro || '');
      if (r.resposta) { const o = el('textarea', 'grande'); o.readOnly = true; o.value = r.resposta; cx.append(el('div', 'sub', 'O que o Codex respondeu (dá para colar no campo do relatório abaixo, se estiver no formato):'), o); }
    };
    tick(); clearInterval(timer); timer = setInterval(tick, 4000);
  }
  function telaAuditoria(c, t) {
    c.append(resumoExecucao(t));
    const lugar = el('div'); c.append(lugar);
    if (t.pacote && t.pacote.via === 'codex' && ['AUDITING', 'RE_AUDITING'].includes(t.estado) && !t.auditorias.some(a => a.rodada === t.rodadas_correcao)) caixaCodex(c, t);
    if (t.estado === 'WAITING_AUDIT') {
      const lugarCodex = el('div'); c.append(lugarCodex);
      codexInfo().then(st => {
        if (!st.instalado) return;
        const sist = !!t.sistema_completo;
        lugarCodex.append(caixa(sist ? '🤖 AUDITORIA DO PROJETO COMPLETO COM O CODEX' : '🤖 CODEX (opcional)', el('div', 'sub', st.aviso ? '⚠ ' + st.aviso : sist ? 'O Codex CLI (sua conta do ChatGPT) lê o projeto inteiro e pode rodar os testes, em modo só leitura. O relatório entra sozinho.' : 'Para poupar o limite semanal do Codex, o normal aqui é colar o pacote no ChatGPT (abaixo). Use o Codex só se quiser.'),
          st.aviso ? null : linha(sist ? principal(botao('🤖 Auditar com o Codex', () => auditarCodex(t), 'primary')) : botao('🤖 Auditar com o Codex', () => auditarCodex(t))), chaveAuto()));
        // projeto completo: o Codex vira o passo principal; tarefa avulsa: continua o pacote manual
        if (!st.aviso && sist) { const p = lugarCodex.parentNode && lugarCodex.parentNode.querySelectorAll('[data-principal]'); if (p) for (const b of p) if (!lugarCodex.contains(b)) delete b.dataset.principal; const pr = $('fxProximo').querySelector('b'); if (pr) pr.textContent = 'Mande o Codex auditar (automático) — ou cole o pacote no ChatGPT'; }
      });
      c.append(caixa(`AUDITORIA COM O CHATGPT${t.rodadas_correcao ? ` (depois da correção ${t.rodadas_correcao})` : ''}`, el('div', 'sub', 'A NOVA monta o pacote: tarefa, especificação, resumo, arquivos, testes, verificações e o diff (sem .env, chaves ou dados pessoais). De preferência, cole numa conversa NOVA do ChatGPT, para a auditoria ser independente.'),
        linha(principal(botao('🔍 Preparar e copiar o pacote de auditoria', async () => { const r = await sys('tarefa_pacote_auditoria', { id: t.id }); window.__fxPacote = { id: t.id, r }; tarefa = r.tarefa; render(); copiar(r.texto).then(ok => fala(r.partes && r.partes.length > 1 ? `O pacote veio em ${r.partes.length} partes. A parte 1 já está copiada: cole numa conversa nova do ChatGPT e depois copie as outras pelo Painel.` : ok ? 'Pacote pronto e copiado. Cole numa conversa nova do ChatGPT.' : 'Pacote pronto. Copie e cole no ChatGPT.')); }, 'primary'))),
        mais(botao('Finalizar sem auditoria', async () => { if (!(await confirmar('Finalizar sem a auditoria do ChatGPT? A tarefa fica como "concluída com ressalvas".', 'Finalizo sem auditoria?'))) return; await finalizar(t, { sem_auditoria: true }); }))));
      return;
    }
    if (window.__fxPacote && window.__fxPacote.id === t.id) lugar.append(blocoChatGPT(window.__fxPacote.r, 'PACOTE DE AUDITORIA (cole no ChatGPT)'));
    else lugar.append(linha(botao('↻ Gerar e copiar o pacote de novo', async () => { const r = await sys('tarefa_pacote_auditoria', { id: t.id }); window.__fxPacote = { id: t.id, r }; tarefa = r.tarefa; render(); copiar(r.texto); })));
    // já preparou o pacote manual, mas dá para mandar ao Codex em vez de colar
    if (!(t.pacote && t.pacote.via === 'codex') && !t.auditorias.some(a => a.rodada === t.rodadas_correcao)) codexInfo().then(st => {
      if (!st.instalado || st.aviso) return;
      lugar.append(caixa('🤖 OU, EM VEZ DE COLAR: CODEX', el('div', 'sub', 'O Codex (sua conta do ChatGPT) audita direto no projeto, em modo só leitura, e o relatório entra sozinho.'), linha(botao('🤖 Auditar com o Codex', () => auditarCodex(t), 'primary'))));
    });
    const au = t.auditorias.filter(a => a.rodada === t.rodadas_correcao).pop();
    if (au) {   // já importou e foi aprovado: pode finalizar
      c.append(tabelaAuditoria(au));
      c.append(linha(principal(botao('✓ Finalizar tarefa', () => finalizar(t), 'primary'))));
    }
    c.append(colar('RELATÓRIO DO CHATGPT', 'Cole a resposta do ChatGPT (=== AUDITORIA === … === FIM DA AUDITORIA ===)', async v => {
      const r = await sys('tarefa_importar_auditoria', { id: t.id, texto: v }); tarefa = r.tarefa; render(); fala(r.proximo);
    }, '⬇ Importar relatório'));
  }
  function tabelaAuditoria(au) {
    const tb = el('table'); const h = el('tr'); for (const x of ['Gravidade', 'Arquivo', 'Problema', 'Solução']) h.append(el('th', '', x)); tb.append(h);
    for (const i of au.itens) { const r = el('tr'); const g = el('td', 'g', i.gravidade); g.style.color = COR[i.gravidade] || ''; r.append(g, el('td', '', i.arquivo), el('td', '', i.problema), el('td', '', i.solucao)); tb.append(r); }
    const res = Object.entries(au.resumo).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(' · ') || 'sem itens';
    return caixa(`AUDITORIA${au.via === 'codex' ? ' DO CODEX' : ''}${au.rodada ? ` (depois da correção ${au.rodada})` : ''} · ${au.conclusao}`, el('div', 'sub', res), au.itens.length ? tb : null, au.testes ? el('div', 'sub', `Testes, segundo ${au.via === 'codex' ? 'o Codex' : 'o ChatGPT'}: ` + au.testes) : null);
  }

  /* ----- 4. correção coordenada ----- */
  function telaCorrecao(c, t) {
    const au = t.auditorias[t.auditorias.length - 1];
    if (t.estado === 'SECURITY_BLOCKED') c.append(el('div', 'aviso ruim', '⛔ A auditoria apontou problema CRÍTICO (segurança ou perda de dados). A tarefa não pode ser finalizada normalmente: corrija, desfaça ou encerre assumindo o risco.'));
    c.append(tabelaAuditoria(au));
    const limite = t.rodadas_correcao >= t.max_rodadas;
    if (limite && t.estado !== 'SECURITY_BLOCKED') c.append(el('div', 'aviso', `Já foram ${t.max_rodadas} rodadas de correção. Para não gastar o limite à toa: finalize com ressalvas ou abra uma tarefa nova para o que falta.`));
    const p = el('textarea', 'grande'); p.placeholder = 'gerando o pedido de correção…';
    const baixo = el('input'); baixo.type = 'checkbox'; const lb = el('label', 'sub'); lb.style.cssText = 'display:flex;gap:6px;align-items:center;cursor:pointer'; lb.append(baixo, document.createTextNode(' incluir também os itens BAIXO'));
    const gerar = () => sys('tarefa_prompt_correcao', { id: t.id, incluir_baixo: baixo.checked }).then(r => { p.value = r.prompt; }).catch(e => { p.value = ''; p.placeholder = e.message; });
    baixo.onchange = gerar; gerar();
    if (!limite || t.estado === 'SECURITY_BLOCKED') c.append(caixa(`CORRIGIR (rodada ${t.rodadas_correcao + 1} de ${t.max_rodadas})`, el('div', 'sub', 'Vai na mesma sessão do Claude. Só os itens CRÍTICO/ALTO/MÉDIO, salvo se marcar abaixo.'), lb, p,
      linha(principal(botao('🛠 Mandar correções ao Claude', () => executar(t, p.value, false, true), 'primary')))));
    c.append((limite && t.estado !== 'SECURITY_BLOCKED' ? (...b) => linha(...b.map((x, i) => i === 0 ? principal(x) : x)) : mais)(
      t.estado === 'SECURITY_BLOCKED'
        ? botao('Encerrar mesmo assim (com risco)', async () => { if (!(await confirmar('Encerrar a tarefa com um problema CRÍTICO em aberto? Fica registrado como "interrompido por segurança".', 'Encerro com o risco?'))) return; await finalizar(t, { decisao: 'encerrar_com_risco' }); })
        : botao('Finalizar com ressalvas', async () => { if (!(await confirmar('Finalizar com os problemas que sobraram registrados como pendências?', 'Finalizo com ressalvas?'))) return; await finalizar(t); }),
      botao('↶ Desfazer tudo da tarefa', () => desfazerTudo(t))));
  }
  async function finalizar(t, extra) {
    tarefa = await sys('tarefa_finalizar', { id: t.id, ...(extra || {}) });
    render(); fala(`Tarefa finalizada: ${tarefa.relatorio.status.toLowerCase()}. O relatório está no Painel de desenvolvimento.`);
  }
  async function desfazerTudo(t) {
    if (!t.ponto_inicial) throw new Error('Não tenho o ponto de recuperação do começo desta tarefa.');
    if (!(await confirmar('Desfazer TUDO o que o Claude mexeu nesta tarefa (todas as rodadas)? Volta ao ponto de antes; arquivos novos vão para a Lixeira.', 'Posso desfazer tudo?'))) return;
    await sys('git_voltar_ponto', { pasta: t.pasta, ponto: t.ponto_inicial, novos_desde: t.soltos_inicial || undefined });
    try { const of = window.novaOficina; if (of && of.estado().ultimoTrabalho) sysCall('hud_popup', { tipo: 'lista_fechar', id: 'claude' }).catch(() => {}); } catch (_) {}
    if (!['COMPLETED', 'FAILED'].includes(t.estado)) { try { tarefa = await sys('tarefa_cancelar', { id: t.id, motivo: 'desfeita pelo usuário' }); } catch (_) {} }
    fala('Desfeito: voltei ao ponto de antes da tarefa.'); render();
  }

  /* ----- 5. conclusão ----- */
  function telaConclusao(c, t) {
    const r = t.relatorio || {};
    const cor = /^CONCLU[IÍ]DO$/.test(r.status) ? '' : ' ruim';
    c.append(el('div', 'aviso' + cor, `${r.status === 'CONCLUÍDO' ? '✅' : r.status === 'INTERROMPIDO POR SEGURANÇA' ? '⛔' : '⚠'} ${r.status || ROT[t.estado]}`));
    c.append(caixa('RELATÓRIO FINAL',
      el('div', '', 'Objetivo: ' + (r.objetivo || t.objetivo)),
      r.resumo ? el('div', '', 'O que foi feito: ' + r.resumo) : null,
      (r.arquivos || []).length ? el('div', 'sub', 'Arquivos: ' + r.arquivos.join(', ')) : null,
      el('div', 'sub', 'Testes: ' + (r.testes ? (r.testes.ok ? 'passaram' : 'com falha') + (r.testes.resumo ? ' — ' + r.testes.resumo : '') : 'não rodaram')),
      el('div', 'sub', 'Auditoria: ' + (r.auditoria ? (r.auditoria.pulada ? 'não feita' : `${r.auditoria.rodadas} rodada(s) · ${r.auditoria.conclusao}`) : 'não feita')),
      el('div', 'sub', `Correções: ${r.rodadas_correcao || 0}${r.branch ? ` · branch ${r.branch.nome}` : ''}`),
      (r.pendencias || []).length ? caixa('PENDÊNCIAS', lista(r.pendencias.map(i => `[${i.gravidade}] ${i.arquivo}: ${i.problema}`))) : null));
    const of = window.novaOficina, ut = of && of.estado().ultimoTrabalho;
    const mesma = ut && String(ut.pasta || '').toLowerCase() === String(t.pasta).toLowerCase();
    const salvo = salvos.has(t.id), mostrar = t.estado === 'COMPLETED' && t.execucoes.some(e => e.ok) && !salvo;
    c.append(linha(
      mostrar ? principal(botao('💾 Salvar (commit local)', async () => {
        const msg = of ? of.msgCommit(t.titulo) : t.titulo;
        if (!(await confirmar(`Salvar (commit local) "${msg}"? Nada vai para o GitHub.`, 'Posso salvar?'))) return;
        const x = mesma ? await of.aprovar() : await sys('git_commit_local', { pasta: t.pasta, mensagem: msg });
        salvos.add(t.id); fala(x.commit ? `Salvo. Commit ${x.sha}.` : (x.aviso || 'Nada para salvar.')); atualizarGit(); render();
      }, 'primary')) : null,
      t.ponto_inicial && !salvo ? botao('↶ Desfazer tudo da tarefa', () => desfazerTudo(t)) : null,
      salvo ? el('span', 'sub', '✓ salvo no PC (commit local). Para o GitHub: "publica o projeto".') : null,
      botao('＋ Nova tarefa', () => mostrarLista())));
    // tarefa de uma etapa do plano: marcar a etapa como feita e seguir para a próxima
    const ne = +((String(t.objetivo || '').match(/^Etapa (\d+):/) || [])[1] || 0);
    if (ne && t.estado === 'COMPLETED') sistemaDoProjeto().then(s => {
      if (!s || (s.etapas_feitas || []).includes(ne)) return;
      c.append(caixa('ETAPA DO PLANO', el('div', 'sub', `Esta tarefa era a etapa ${ne} do plano. Testou e está bom?`),
        linha(botao(`✓ Marcar etapa ${ne} como feita`, async () => { await sys('sistema_etapa_feita', { id: s.id, n: ne }); fala(`Etapa ${ne} marcada como feita.`); mostrarLista(); }, 'primary'))));
    }).catch(() => {});
  }

  /* ---------- atalhos ---------- */
  H.fluxo_abrir = d => abrir(d && d.id).catch(erro);
  H.central_dev = () => abrir().catch(erro);
  LOCAL_TOOLS.abrir_central_dev = async () => { await abrir(); return { aberto: true, instrucao: 'Diga em uma frase que o Painel de desenvolvimento está aberta.' }; };
  TOOL_DECLS.push({ name: 'abrir_central_dev', description: 'MODO TRABALHO: abre o Painel de desenvolvimento do projeto aberto (tarefa planejada com o ChatGPT, executada pelo Claude Code, auditada pelo ChatGPT, com correções e relatório final).', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.abrir_central_dev = 'Abrindo o Painel de desenvolvimento';
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const n = N(raw).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on) && /^(nova,? )?(abre|abrir|abra|mostra|ver)?( a| o)? ?(central|painel) (de desenvolvimento|dev|de tarefas)$/.test(n)) { addMsg(String(raw).trim(), 'user'); return abrir().catch(erro); }
    return _pi.call(this, raw, ...rest);
  };
  // ao abrir um projeto que tem tarefa em andamento, a Central abre sozinha para retomar
  const _tnp = LOCAL_TOOLS.trabalhar_no_projeto;
  if (_tnp) LOCAL_TOOLS.trabalhar_no_projeto = async a => {
    const r = await _tnp(a);
    setTimeout(async () => { const p = proj(); if (!p) return; try { const ab = await sys('tarefa_aberta', { pasta: p.pasta }); if (ab.tarefa) { abrir(ab.tarefa.id); fala(`Tem uma tarefa em andamento: ${ab.tarefa.titulo} (${ROT[ab.tarefa.estado]}). Abri o Painel de desenvolvimento.`); } } catch (_) {} }, 2500);
    return r;
  };
  // tela recarregada no meio de uma execução: retoma o acompanhamento
  setTimeout(async () => { const p = proj(); if (!p || !p.pasta) return; try { const ab = await sys('tarefa_aberta', { pasta: p.pasta }); if (ab.tarefa && ['EXECUTING', 'CORRECTING'].includes(ab.tarefa.estado)) abrir(ab.tarefa.id); } catch (_) {} }, 4000);

  window.novaFluxo = { abrir, estado: () => ({ tarefa, aberta: aba.classList.contains('open') }), _aoTerminar: aoTerminar, aoCodex: e => { codexT = 0; if (tarefa && e && e.tarefa === tarefa.id) recarregar().catch(() => {}); } };
})();
