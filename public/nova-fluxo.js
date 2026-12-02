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
  .fluxo .log{font-family:ui-monospace,Consolas,monospace;font-size:11px;max-height:24vh;overflow:auto;display:grid;gap:2px;opacity:.9}`;
  document.head.append(css);

  const aba = el('aside', 'side plan fluxo'); aba.id = 'fluxoDrawer';
  aba.innerHTML = `<header><h2>PAINEL DE DESENVOLVIMENTO</h2><span><button class="iconbtn" id="fxFechar">✕</button></span></header>
    <div class="corpo">
      <div class="linha"><b id="fxProjeto"></b><span class="chip" id="fxEstado" hidden></span><span style="flex:1"></span><button id="fxVoltar" hidden>← Tarefas</button></div>
      <div class="passos" id="fxPassos" hidden>${PASSOS.map((p, i) => `<span data-p="${p}">${i + 1} ${p.toUpperCase()}</span>`).join('')}</div>
      <div id="fxConteudo"></div>
    </div>`;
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
    const t = el('textarea', 'grande'); t.value = r.texto; t.readOnly = true;
    const av = r.aviso_sensivel ? el('div', 'aviso', '🔒 ' + r.aviso_sensivel) : null;
    const info = el('div', 'sub', `${r.tamanho || r.texto.length} caracteres${r.cortado ? ' · o diff foi cortado para caber (o ChatGPT vai saber)' : ''} · nada sai do PC sem você colar`);
    return caixa(rotulo, av, info, t, linha(
      botao('📋 Copiar', async () => { if (await copiar(r.texto)) fala('Copiado. Cole no ChatGPT.'); else { t.select(); fala('Não consegui copiar sozinha: o texto está selecionado, use Ctrl+C.'); } }, 'primary'),
      botao('🌐 Abrir o ChatGPT', abrirChatGPT),
      botao('📋 Copiar e abrir', async () => { await copiar(r.texto); await abrirChatGPT(); fala('Copiei e abri o ChatGPT. Cole a mensagem lá.'); })));
  }
  function colar(rotulo, dica, acao, txtBotao) {
    const t = el('textarea'); t.placeholder = dica; t.style.minHeight = '110px';
    return caixa(rotulo, t, linha(botao(txtBotao || 'Importar', async () => { const v = t.value.trim(); if (!v) return t.focus(); await acao(v); }, 'primary')));
  }

  /* ---------- abrir / lista de tarefas ---------- */
  async function abrir(id) {
    const p = proj(); if (!p || !p.pasta) { fala('Abra um projeto no modo trabalho primeiro ("vamos trabalhar no …").'); return; }
    pasta = p.pasta; nomeProj = p.nome;
    for (const o of document.querySelectorAll('.side.open')) if (o !== aba) o.classList.remove('open');
    aba.classList.add('open');
    $('fxProjeto').textContent = '📁 ' + nomeProj;
    if (id) return carregar(id);
    const ab = await sys('tarefa_aberta', { pasta }).catch(() => ({}));
    if (ab.tarefa) return carregar(ab.tarefa.id);
    return mostrarLista();
  }
  $('fxFechar').onclick = () => { aba.classList.remove('open'); clearInterval(timer); };
  $('fxVoltar').onclick = () => { tarefa = null; clearInterval(timer); mostrarLista(); };

  async function mostrarLista() {
    tarefa = null; clearInterval(timer);
    $('fxVoltar').hidden = true; $('fxPassos').hidden = true; $('fxEstado').hidden = true;
    const c = $('fxConteudo'); c.innerHTML = '';
    const obj = el('textarea'); obj.placeholder = 'O que você quer fazer neste projeto? (ex.: criar a tela de login com e-mail e senha)';
    c.append(caixa('NOVA TAREFA', el('div', 'sub', 'Fluxo: a NOVA monta o contexto → você planeja com o ChatGPT → o Claude Code executa → o ChatGPT audita → correções (no máximo 2 rodadas) → relatório final.'), obj,
      linha(botao('▶ Começar', async () => { const v = obj.value.trim(); if (!v) return obj.focus(); const t = await sys('tarefa_criar', { pasta, projeto: nomeProj, objetivo: v }); tarefa = t; render(); }, 'primary'))));
    const h = el('div', 'hist'); c.append(caixa('HISTÓRICO DO PROJETO', h));
    let l = []; try { l = (await sys('tarefa_listar', { pasta })).tarefas || []; } catch (_) {}
    if (!l.length) h.append(el('div', 'sub', 'Nenhuma tarefa ainda.'));
    for (const t of l) { const d = el('div', '', `${quando(t.atualizado)} · ${t.titulo} — ${t.status_final || ROT[t.estado] || t.estado}${t.rodadas_correcao ? ` · ${t.rodadas_correcao} correção(ões)` : ''}`); d.onclick = () => carregar(t.id); h.append(d); }
  }
  async function carregar(id) { try { tarefa = await sys('tarefa_ver', { id }); render(); } catch (e) { erro(e); mostrarLista(); } }
  async function recarregar() { if (tarefa) { tarefa = await sys('tarefa_ver', { id: tarefa.id }); render(); } }

  /* ---------- tela da tarefa ---------- */
  function cabecalho(t) {
    $('fxVoltar').hidden = false; $('fxPassos').hidden = false; $('fxEstado').hidden = false;
    $('fxEstado').textContent = ROT[t.estado] || t.estado; $('fxEstado').classList.toggle('bloq', t.estado === 'SECURITY_BLOCKED');
    const i = PASSOS.indexOf(t.etapa === 'correção' ? 'auditoria' : t.etapa);
    for (const s of $('fxPassos').children) { const k = PASSOS.indexOf(s.dataset.p); s.classList.toggle('on', k === i); s.classList.toggle('feito', k < i); }
  }
  function render() {
    clearInterval(timer);
    const t = tarefa, c = $('fxConteudo'); c.innerHTML = '';
    cabecalho(t);
    c.append(caixa('TAREFA', el('div', '', t.objetivo), t.rodadas_correcao ? el('div', 'sub', `rodadas de correção: ${t.rodadas_correcao} de ${t.max_rodadas}`) : null, t.branch ? el('div', 'sub', `branch: ${t.branch.nome} (saiu de ${t.branch.base})`) : null));
    if (['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY'].includes(t.estado)) return telaPlanejamento(c, t);
    if (['EXECUTING', 'CORRECTING'].includes(t.estado)) return telaExecucao(c, t);
    if (['WAITING_AUDIT', 'AUDITING', 'RE_AUDITING'].includes(t.estado)) return telaAuditoria(c, t);
    if (['CORRECTION_REQUIRED', 'SECURITY_BLOCKED'].includes(t.estado)) return telaCorrecao(c, t);
    return telaConclusao(c, t);
  }

  /* ----- 1. planejamento com o ChatGPT ----- */
  function telaPlanejamento(c, t) {
    if (t.estado === 'PLANNING') {
      c.append(caixa('1 · PLANEJAR COM O CHATGPT', el('div', 'sub', 'A NOVA junta o perfil do projeto, trechos do README/CLAUDE.md/PLANO.md, as decisões da memória e as regras. Chaves, senhas, .env e dados pessoais ficam de fora.'),
        linha(botao('🧭 Preparar contexto para o ChatGPT', async () => { const r = await sys('tarefa_contexto_planejamento', { id: t.id }); tarefa = r.tarefa; render(); mostrarContexto(r); }, 'primary'),
          botao('Pular: escrevo o prompt eu mesmo', async () => telaPrompt($('fxConteudo'), t, true)))));
      return;
    }
    if (t.estado === 'WAITING_CHATGPT') {
      const lugar = el('div'); c.append(lugar);
      c.append(linha(botao('↻ Gerar o texto de novo', async () => { const r = await sys('tarefa_contexto_planejamento', { id: t.id }); lugar.innerHTML = ''; lugar.append(blocoChatGPT(r, 'TEXTO PARA COLAR NO CHATGPT')); })));
      c.append(el('div', 'sub', 'Converse com o ChatGPT até a ideia ficar clara e diga "pode gerar". Depois cole aqui a resposta com a especificação e o prompt.'));
      c.append(colar('2 · RESPOSTA DO CHATGPT', 'Cole a resposta inteira (com === ESPECIFICAÇÃO === e === PROMPT PARA O CLAUDE CODE ===)', async v => {
        const r = await sys('tarefa_importar_prompt', { id: t.id, texto: v }); tarefa = r.tarefa; render(); if (r.aviso) erro(r.aviso); fala('Prompt importado. Confira e mande para o Claude.');
      }, '⬇ Importar resposta'));
      if (window.__fxUltimoContexto && window.__fxUltimoContexto.id === t.id) lugar.append(blocoChatGPT(window.__fxUltimoContexto.r, 'TEXTO PARA COLAR NO CHATGPT'));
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
    c.append(caixa(manual ? 'PROMPT PARA O CLAUDE CODE' : '3 · PROMPT PARA O CLAUDE CODE (pode editar)', p, pre, lbBr,
      linha(botao('🚀 Enviar ao Claude Code', () => executar(t, p.value, br.checked), 'primary'),
        !manual ? botao('↩ Voltar ao ChatGPT', async () => { const r = await sys('tarefa_contexto_planejamento', { id: t.id }); window.__fxUltimoContexto = { id: t.id, r }; await recarregar(); }) : null,
        botao('✕ Cancelar tarefa', async () => { if (!(await confirmar('Cancelar esta tarefa? Nada no código muda.', 'Cancelo a tarefa?'))) return; await sys('tarefa_cancelar', { id: t.id }); mostrarLista(); }))));
    sys('tarefa_pre_execucao', { id: t.id }).then(r => {
      pre.textContent = r.git ? `Git ✓ · branch ${r.branch}${r.alteracoes_pendentes ? ` · ${r.alteracoes_pendentes} alteração(ões) não salvas` : ' · tudo salvo'} · ponto de recuperação é criado antes de começar` : '⚠ ' + r.aviso;
      if (r.aviso && r.git) pre.className = 'aviso';
    }).catch(e => { pre.textContent = '⚠ ' + e.message; });
  }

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
    c.append(caixa(t.estado === 'CORRECTING' ? `2 · CLAUDE CORRIGINDO (rodada ${t.rodadas_correcao} de ${t.max_rodadas})` : '2 · CLAUDE CODE EXECUTANDO', agora, log, arqs, err,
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
  function telaAuditoria(c, t) {
    c.append(resumoExecucao(t));
    const lugar = el('div'); c.append(lugar);
    if (t.estado === 'WAITING_AUDIT') {
      c.append(caixa(`3 · AUDITORIA COM O CHATGPT${t.rodadas_correcao ? ` (depois da correção ${t.rodadas_correcao})` : ''}`, el('div', 'sub', 'A NOVA monta o pacote: tarefa, especificação, resumo, arquivos, testes, verificações e o diff (sem .env, chaves ou dados pessoais). De preferência, cole numa conversa NOVA do ChatGPT, para a auditoria ser independente.'),
        linha(botao('🔍 Preparar pacote de auditoria', async () => { const r = await sys('tarefa_pacote_auditoria', { id: t.id }); window.__fxPacote = { id: t.id, r }; tarefa = r.tarefa; render(); copiar(r.texto).then(ok => fala(ok ? 'Pacote pronto e copiado. Cole numa conversa nova do ChatGPT.' : 'Pacote pronto. Copie e cole no ChatGPT.')); }, 'primary'),
          botao('Finalizar sem auditoria', async () => { if (!(await confirmar('Finalizar sem a auditoria do ChatGPT? A tarefa fica como "concluída com ressalvas".', 'Finalizo sem auditoria?'))) return; await finalizar(t, { sem_auditoria: true }); }))));
      return;
    }
    if (window.__fxPacote && window.__fxPacote.id === t.id) lugar.append(blocoChatGPT(window.__fxPacote.r, 'PACOTE DE AUDITORIA (cole no ChatGPT)'));
    else lugar.append(linha(botao('↻ Gerar o pacote de novo', async () => { const r = await sys('tarefa_pacote_auditoria', { id: t.id }); window.__fxPacote = { id: t.id, r }; tarefa = r.tarefa; render(); })));
    const au = t.auditorias.filter(a => a.rodada === t.rodadas_correcao).pop();
    if (au) {   // já importou e foi aprovado: pode finalizar
      c.append(tabelaAuditoria(au));
      c.append(linha(botao('✓ Finalizar tarefa', () => finalizar(t), 'primary')));
    }
    c.append(colar('RELATÓRIO DO CHATGPT', 'Cole a resposta do ChatGPT (=== AUDITORIA === … === FIM DA AUDITORIA ===)', async v => {
      const r = await sys('tarefa_importar_auditoria', { id: t.id, texto: v }); tarefa = r.tarefa; render(); fala(r.proximo);
    }, '⬇ Importar relatório'));
  }
  function tabelaAuditoria(au) {
    const tb = el('table'); const h = el('tr'); for (const x of ['Gravidade', 'Arquivo', 'Problema', 'Solução']) h.append(el('th', '', x)); tb.append(h);
    for (const i of au.itens) { const r = el('tr'); const g = el('td', 'g', i.gravidade); g.style.color = COR[i.gravidade] || ''; r.append(g, el('td', '', i.arquivo), el('td', '', i.problema), el('td', '', i.solucao)); tb.append(r); }
    const res = Object.entries(au.resumo).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(' · ') || 'sem itens';
    return caixa(`AUDITORIA${au.rodada ? ` (depois da correção ${au.rodada})` : ''} · ${au.conclusao}`, el('div', 'sub', res), au.itens.length ? tb : null, au.testes ? el('div', 'sub', 'Testes, segundo o ChatGPT: ' + au.testes) : null);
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
    if (!limite || t.estado === 'SECURITY_BLOCKED') c.append(caixa(`4 · CORRIGIR (rodada ${t.rodadas_correcao + 1} de ${t.max_rodadas})`, el('div', 'sub', 'Vai na mesma sessão do Claude. Só os itens CRÍTICO/ALTO/MÉDIO, salvo se marcar abaixo.'), lb, p,
      linha(botao('🛠 Mandar correções ao Claude', () => executar(t, p.value, false, true), 'primary'))));
    c.append(linha(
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
      mostrar ? botao('💾 Salvar (commit local)', async () => {
        const msg = of ? of.msgCommit(t.titulo) : t.titulo;
        if (!(await confirmar(`Salvar (commit local) "${msg}"? Nada vai para o GitHub.`, 'Posso salvar?'))) return;
        const x = mesma ? await of.aprovar() : await sys('git_commit_local', { pasta: t.pasta, mensagem: msg });
        salvos.add(t.id); fala(x.commit ? `Salvo. Commit ${x.sha}.` : (x.aviso || 'Nada para salvar.')); render();
      }, 'primary') : null,
      t.ponto_inicial && !salvo ? botao('↶ Desfazer tudo da tarefa', () => desfazerTudo(t)) : null,
      salvo ? el('span', 'sub', '✓ salvo no PC (commit local). Para o GitHub: "publica o projeto".') : null,
      botao('＋ Nova tarefa', () => mostrarLista())));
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

  window.novaFluxo = { abrir, estado: () => ({ tarefa, aberta: aba.classList.contains('open') }), _aoTerminar: aoTerminar };
})();
