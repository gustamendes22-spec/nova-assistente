/* NOVA — NOVO SISTEMA (modo trabalho).
   Aba "🆕 Novo sistema": 1) você conta a ideia; 2) conversa com o Claude (assinatura do Claude Code, nunca a API paga),
   que pergunta o que muda o plano e vai montando o plano ao lado; 3) "Criar o projeto" faz a pasta com Git, PLANO.md e
   CLAUDE.md (commit só no PC); 4) cada etapa vai para o construtor pelo modo trabalho (confirmação, ponto de recuperação,
   revisão) e, quando ele termina, os revisores (revisor, segurança, testador) olham o que foi feito. 5) Quadro do GitHub:
   cria o repositório PRIVADO e envia o código só quando você clica, com a prévia dos arquivos e a sua confirmação.
   Abre pelo botão na lista do modo trabalho, "novo sistema" (voz/texto) ou window.novaSistema.abrir(). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof DESK === 'undefined' || !DESK) return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return (r && r.result) || r || {}; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const H = (window.__novaCmdHandlers ||= {});
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const REVISORES = ['revisor', 'seguranca', 'testador'];

  const css = el('style');
  css.textContent = `
  .side.sist{left:0;right:auto;width:min(620px,96vw);transform:translateX(-102%);border-left:none;border-right:1px solid var(--line)}
  .side.sist.open{transform:none}
  .sist .corpo{padding:14px 18px;overflow:auto;display:grid;gap:12px;align-content:start;flex:1}
  .sist textarea,.sist input[type=text]{width:100%;background:rgba(0,0,0,.28);border:1px solid var(--line);border-radius:10px;color:inherit;padding:10px;font:inherit;font-size:13px}
  .sist textarea{min-height:70px;resize:vertical}
  .sist [hidden]{display:none!important}
  .sist .linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center} .sist .sub{font-size:11.5px;opacity:.65}
  .sist .passos{display:flex;gap:6px;font-size:11px;letter-spacing:.08em} .sist .passos span{padding:4px 9px;border-radius:999px;border:1px solid var(--line);opacity:.55}
  .sist .passos span.on{opacity:1;border-color:var(--cyan2)}
  .sist .conversa{display:grid;gap:8px;max-height:34vh;overflow:auto}
  .sist .msg{font-size:13px;line-height:1.45;padding:8px 10px;border-radius:10px;border:1px solid var(--line);white-space:pre-wrap}
  .sist .msg.voce{justify-self:end;background:rgba(80,180,255,.08);max-width:88%} .sist .msg.claude{max-width:94%}
  .sist .plano{border:1px solid var(--line);border-radius:12px;padding:12px;display:grid;gap:6px;font-size:12.5px;line-height:1.45}
  .sist .plano h4{margin:0;font-size:15px} .sist .plano h5{font-size:10.5px;letter-spacing:.12em;opacity:.7;margin:6px 0 0}
  .sist .plano ul,.sist .plano ol{margin:0;padding-left:18px;display:grid;gap:2px}
  .sist .etapa{border:1px solid var(--line);border-radius:10px;padding:8px 10px;display:grid;gap:5px}
  .sist .etapa.feita{opacity:.6} .sist .etapa b{font-size:13px}
  .sist .hist div{font-size:12px;padding:7px 9px;border-radius:8px;border:1px solid var(--line);cursor:pointer;opacity:.85;margin-top:6px}
  .sist .hist div:hover{opacity:1;border-color:var(--cyan2)}`;
  document.head.append(css);

  const aba = el('aside', 'side plan sist'); aba.id = 'sistDrawer';
  aba.innerHTML = `<header><h2>NOVO SISTEMA</h2><span><button class="iconbtn" id="sistFechar">✕</button></span></header>
    <div class="corpo">
      <div class="passos"><span id="sp1">1 IDEIA</span><span id="sp2">2 PLANEJAR COM O CLAUDE</span><span id="sp3">3 CONSTRUIR E REVISAR</span></div>
      <div id="sistInicio">
        <input type="text" id="sistNome" placeholder="Nome do sistema (opcional, o Claude sugere)">
        <textarea id="sistIdeia" style="margin-top:8px" placeholder="Conte a ideia: o que o sistema faz, para quem, o problema que resolve…"></textarea>
        <div class="linha" style="margin-top:8px"><button class="primary" id="sistComecar">🧠 Planejar com o Claude</button>
          <span class="sub">usa a sua assinatura do Claude Code, nunca a API paga</span></div>
        <h5 class="sub" style="margin:14px 0 0;letter-spacing:.14em">PLANEJAMENTOS</h5><div class="hist" id="sistHist"></div>
      </div>
      <div id="sistTrabalho" hidden>
        <div class="linha"><b id="sistTitulo"></b><span class="sub" id="sistEstado"></span><span style="flex:1"></span><button id="sistVoltar">← Lista</button></div>
        <div class="conversa" id="sistConversa"></div>
        <div id="sistResponder"><textarea id="sistMsg" placeholder="Responda ao Claude ou peça mudanças no plano… (Ctrl+Enter envia)"></textarea>
          <div class="linha" style="margin-top:6px"><button class="primary" id="sistEnviar">Enviar</button><button id="sistCriar">✓ Plano está bom → criar o projeto</button></div></div>
        <div id="sistConstruir" hidden>
          <div class="sub" id="sistPasta"></div>
          <label class="sub" style="display:flex;gap:6px;align-items:center;cursor:pointer;margin-top:6px"><input type="checkbox" id="sistAuto" checked> chamar os revisores (revisor, segurança, testador) quando o construtor terminar cada etapa</label>
          <div id="sistEtapas" style="display:grid;gap:8px;margin-top:8px"></div>
          <div class="etapa" id="sistGit" style="margin-top:8px"><b>☁️ GitHub</b><div class="sub" id="sistGitEstado">verificando…</div>
            <div class="linha" id="sistGitBotoes"></div>
            <div class="linha" id="sistGitLigar" hidden><input type="text" id="sistGitUrl" placeholder="github.com/seu-usuario/projeto" style="flex:1"><button id="sistGitLigarOk">Ligar</button></div></div>
          <div class="linha" style="margin-top:8px"><button id="sistRevisar">🔍 Chamar os revisores agora</button><button id="sistIdeias">💡 Ideias para o sistema</button><button id="sistAbrirProj">📂 Abrir no modo trabalho</button></div>
        </div>
        <div class="plano" id="sistPlano"></div>
      </div>
    </div>`;
  document.body.append(aba);
  const $ = id => document.getElementById(id);
  let atual = null;   // { id, nome, plano, conversa, pronto, pasta, etapas_feitas }
  let ocupado = false;

  function abrir(id) {
    for (const o of document.querySelectorAll('.side.open')) if (o !== aba) o.classList.remove('open');
    aba.classList.add('open');
    if (id) return carregar(id);
    if (!atual) mostrarInicio();
  }
  $('sistFechar').onclick = () => aba.classList.remove('open');
  $('sistVoltar').onclick = () => { atual = null; mostrarInicio(); };
  const passo = n => [1, 2, 3].forEach(i => $('sp' + i).classList.toggle('on', i === n));

  const quando = iso => { try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  async function mostrarInicio() {
    $('sistInicio').hidden = false; $('sistTrabalho').hidden = true; passo(1);
    setTimeout(() => $('sistIdeia').focus(), 200);
    const h = $('sistHist'); h.innerHTML = '';
    let l = []; try { l = (await sys('sistema_listar')).sistemas || []; } catch (_) {}
    if (!l.length) { h.append(el('div', 'sub', 'Nenhum ainda.')); h.firstChild.style.cursor = 'default'; return; }
    for (const s of l) {
      const d = el('div', '', `${quando(s.atualizado)} · ${s.nome || 'sem nome'} — ${s.pasta ? `projeto criado · ${s.etapas_feitas.length}/${s.etapas} etapas` : s.pronto ? 'plano pronto' : 'planejando'}`);
      d.title = s.ideia; d.onclick = () => carregar(s.id); h.append(d);
    }
  }
  async function carregar(id) {
    try { atual = await sys('sistema_ver', { id }); render(); } catch (e) { addMsg('⚠ ' + e.message, 'sys'); mostrarInicio(); }
  }

  /* ---------- plano e conversa ---------- */
  const lista = (tag, itens, f = x => x) => { const u = el(tag); for (const x of itens) u.append(el('li', '', f(x))); return u; };
  function renderPlano(p) {
    const box = $('sistPlano'); box.innerHTML = '';
    if (!p) { box.append(el('div', 'sub', 'O plano aparece aqui conforme vocês conversam.')); return; }
    box.append(el('h4', '', p.nome || 'Plano'));
    if (p.resumo) box.append(el('div', '', p.resumo));
    const sec = (t, v) => { if (!v || (Array.isArray(v) && !v.length)) return; box.append(el('h5', '', t)); box.append(typeof v === 'string' ? el('div', '', v) : v); };
    sec('PARA QUEM', p.publico); sec('PROBLEMA', p.problema);
    sec('PRIMEIRA VERSÃO', p.funcionalidades_v1.length && lista('ul', p.funcionalidades_v1));
    sec('FICA PARA DEPOIS', p.fora_da_v1.length && lista('ul', p.fora_da_v1));
    sec('TECNOLOGIAS', p.tecnologias.length && lista('ul', p.tecnologias, t => t.nome + (t.motivo ? ' — ' + t.motivo : '')));
    sec('ARQUITETURA', p.arquitetura);
    sec('TELAS', p.telas.length && lista('ul', p.telas)); sec('DADOS', p.dados.length && lista('ul', p.dados));
    if (!atual.pasta) sec('ETAPAS', p.etapas.length && lista('ol', p.etapas, e => e.titulo + (e.pronto_quando ? ' — pronto quando: ' + e.pronto_quando : '')));
    sec('RISCOS', p.riscos.length && lista('ul', p.riscos));
  }
  function render() {
    $('sistInicio').hidden = true; $('sistTrabalho').hidden = false;
    const s = atual;
    $('sistTitulo').textContent = s.nome || 'Novo sistema';
    $('sistEstado').textContent = s.pasta ? '· projeto criado' : s.pronto ? '· plano pronto para construir' : '· planejando';
    const c = $('sistConversa'); c.innerHTML = '';
    c.append(el('div', 'msg voce', s.ideia));
    for (const m of s.conversa || []) c.append(el('div', 'msg ' + (m.de === 'voce' ? 'voce' : 'claude'), (m.de === 'voce' ? '' : '🧠 ') + m.texto));
    c.scrollTop = c.scrollHeight;
    $('sistResponder').hidden = !!s.pasta;
    $('sistCriar').disabled = !(s.plano && s.plano.etapas && s.plano.etapas.length);
    $('sistCriar').classList.toggle('primary', !!s.pronto);
    $('sistConstruir').hidden = !s.pasta;
    passo(s.pasta ? 3 : 2);
    renderPlano(s.plano);
    if (s.pasta) renderEtapas();
  }
  async function conversar(args, rotuloBotao) {
    if (ocupado) return; ocupado = true;
    const b = rotuloBotao; const txt0 = b.textContent; b.disabled = true; b.textContent = '🧠 O Claude está pensando… (até 2 min)';
    try {
      const r = await sys('sistema_planejar', args);
      atual = await sys('sistema_ver', { id: r.id });
      render();
      fala(r.pronto ? 'O Claude acha que o plano está pronto. Se estiver bom, crie o projeto.' : 'O Claude respondeu; está na tela.');
      return r;
    } catch (e) { addMsg('⚠ ' + e.message, 'sys'); fala('Não deu: ' + e.message); if (atual && atual.id) carregar(atual.id); }
    finally { ocupado = false; b.disabled = false; b.textContent = txt0; }
  }
  $('sistComecar').onclick = async () => {
    const ideia = $('sistIdeia').value.trim(); if (!ideia) return $('sistIdeia').focus();
    const r = await conversar({ ideia, nome: $('sistNome').value.trim() }, $('sistComecar'));
    if (r) { $('sistIdeia').value = ''; $('sistNome').value = ''; }
  };
  const enviar = async () => {
    const m = $('sistMsg').value.trim(); if (!m || !atual) return;
    $('sistMsg').value = '';
    atual.conversa = [...(atual.conversa || []), { de: 'voce', texto: m }]; render();
    await conversar({ id: atual.id, mensagem: m }, $('sistEnviar'));
  };
  $('sistEnviar').onclick = enviar;
  $('sistMsg').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); enviar(); } };

  /* ---------- criar o projeto ---------- */
  $('sistCriar').onclick = async () => {
    if (!atual || ocupado) return;
    const p = atual.plano;
    const ok = await askConfirm(`Criar o projeto "${p.nome || atual.nome}" em Documentos\\Projetos?\n\n• pasta nova com Git (não mexo em nenhuma pasta que já exista)\n• PLANO.md com o plano e CLAUDE.md com as regras para o construtor\n• commit só no PC (nada vai para o GitHub)\n\n${p.etapas.length} etapas de construção.`, 'Posso criar o projeto?');
    if (!ok) return;
    ocupado = true; const b = $('sistCriar'); b.disabled = true; b.textContent = 'Criando…';
    try {
      const r = await sys('sistema_criar', { id: atual.id });
      try { await LOCAL_TOOLS.trabalhar_no_projeto({ nome: r.nome }); if (cfg.projetoAtual) { cfg.projetoAtual.novo = true; saveCfg(); } } catch (_) {}
      atual = await sys('sistema_ver', { id: atual.id }); render();
      fala(`Projeto ${r.nome} criado, com o plano. Agora é só mandar a etapa 1 para o construtor.`);
    } catch (e) {
      addMsg('⚠ ' + e.message, 'sys');
      fala(/nome e e-mail/i.test(e.message) ? 'O Git deste PC precisa do seu nome e e-mail para o primeiro commit. Me diga os dois.' : 'Não consegui criar: ' + e.message);
    } finally { ocupado = false; b.textContent = '✓ Plano está bom → criar o projeto'; if (atual) b.disabled = !atual.plano; }
  };

  /* ---------- construir e revisar ---------- */
  const mesma = (x, y) => String(x || '').replace(/[\\/]+$/, '').toLowerCase().replace(/\\/g, '/') === String(y || '').replace(/[\\/]+$/, '').toLowerCase().replace(/\\/g, '/');
  async function garantirProjeto() {
    if (cfg.projetoAtual && mesma(cfg.projetoAtual.pasta, atual.pasta)) return;
    await LOCAL_TOOLS.trabalhar_no_projeto({ nome: atual.nome });
    if (!cfg.projetoAtual || !mesma(cfg.projetoAtual.pasta, atual.pasta)) throw new Error('Não consegui abrir o projeto no modo trabalho.');
  }
  let vigia = null;
  function renderEtapas() {
    $('sistPasta').textContent = '📁 ' + atual.pasta;
    const box = $('sistEtapas'); box.innerHTML = '';
    const feitas = atual.etapas_feitas || [];
    const proxima = (atual.plano.etapas.findIndex((_, i) => !feitas.includes(i + 1)) + 1) || 0;
    atual.plano.etapas.forEach((e, i) => {
      const n = i + 1, feita = feitas.includes(n);
      const d = el('div', 'etapa' + (feita ? ' feita' : ''));
      d.append(el('b', '', `${feita ? '✓' : n === proxima ? '▶' : '○'} Etapa ${n} — ${e.titulo}`));
      if (e.descricao) d.append(el('div', 'sub', e.descricao));
      if (e.pronto_quando) d.append(el('div', 'sub', 'Pronto quando: ' + e.pronto_quando));
      const l = el('div', 'linha');
      const b = el('button', n === proxima ? 'primary' : '', feita ? '↻ Refazer/ajustar' : '🛠 Construir esta etapa'); b.onclick = () => construir(n); l.append(b);
      if (!feita) { const f = el('button', '', '✓ Marcar como feita'); f.onclick = async () => { await sys('sistema_etapa_feita', { id: atual.id, n }); atual = await sys('sistema_ver', { id: atual.id }); render(); }; l.append(f); }
      d.append(l); box.append(d);
    });
    if (!proxima) box.append(el('div', 'sub', '🎉 Todas as etapas feitas. Envie para o GitHub no quadro abaixo quando quiser.'));
    renderGit();
  }
  async function construir(n) {
    try {
      const est = window.novaOficina && novaOficina.estado();
      if (est && est.job) return fala('O construtor ainda está trabalhando. Espere terminar (o andamento está na tela).');
      await garantirProjeto();
      const e = await sys('sistema_etapa', { id: atual.id, n });
      try { await sysCall('rascunho_limpar', { projeto: cfg.projetoAtual.nome }); } catch (_) {}   // a etapa vira o pedido inteiro
      const r = await LOCAL_TOOLS.claude_programar({ pasta: e.pasta, tarefa: e.tarefa });
      if (!r || r.cancelado || r.erro) { if (r && r.erro) fala(r.erro); return; }
      fala(`Mandei a etapa ${n} para o construtor. ${$('sistAuto').checked ? 'Quando ele terminar, chamo os revisores.' : ''}`);
      if ($('sistAuto').checked) vigiar(e);
    } catch (err) { addMsg('⚠ ' + err.message, 'sys'); fala('Não consegui: ' + err.message); }
  }
  // espera o construtor terminar (o modo trabalho mostra a revisão) e chama os revisores sobre o que ele mudou
  function vigiar(e) {
    clearInterval(vigia);
    const ini = Date.now(); let viuJob = !!(window.novaOficina && novaOficina.estado().job);
    vigia = setInterval(async () => {
      const est = window.novaOficina ? novaOficina.estado() : {};
      if (est.job) { viuJob = true; return; }
      if (!viuJob && Date.now() - ini < 15000) return;
      clearInterval(vigia); vigia = null;
      if (!est.ultimoTrabalho) return;   // cancelado ou falhou: o modo trabalho já avisou
      try { await window.novaAgentes.rodar(REVISORES, '', e.pasta); fala(`O construtor terminou a etapa ${e.n}. Chamei o revisor, a segurança e o testador para olhar antes de você aprovar.`); }
      catch (err) { addMsg('⚠ Revisores: ' + err.message, 'sys'); }
    }, 2000);
  }
  /* ---------- GitHub: criar o repositório (privado) e enviar, sempre com confirmação ---------- */
  async function renderGit() {
    if (!atual || !atual.pasta) return;
    const est = $('sistGitEstado'), bt = $('sistGitBotoes');
    let g; try { g = await sys('sistema_github', { id: atual.id }); } catch (e) { est.textContent = '⚠ ' + e.message; return; }
    bt.innerHTML = '';
    if (!g.ligado) {
      est.textContent = 'Ainda só no seu PC. Crie o repositório (privado) quando quiser; o código só sobe quando você mandar enviar.';
      const b = el('button', '', '☁️ Criar no GitHub (privado)'); b.onclick = criarNoGithub; bt.append(b);
      const l = el('button', '', 'Já criei: ligar pelo endereço'); l.onclick = () => { $('sistGitLigar').hidden = false; $('sistGitUrl').focus(); }; bt.append(l);
      return;
    }
    $('sistGitLigar').hidden = true;
    const pend = (g.a_enviar || 0) + (g.alterados ? 1 : 0);
    est.textContent = `Ligado a ${g.link || g.remoto}. ` + (!g.enviado_alguma_vez ? `Nada enviado ainda (${g.a_enviar} commit${g.a_enviar === 1 ? '' : 's'} no PC).` : pend ? `${g.a_enviar ? g.a_enviar + ' commit(s) para enviar' : ''}${g.a_enviar && g.alterados ? ' e ' : ''}${g.alterados ? g.alterados + ' arquivo(s) alterados ainda não salvos' : ''}.` : 'Tudo enviado ✓');
    const e = el('button', pend || !g.enviado_alguma_vez ? 'primary' : '', '🚀 Enviar para o GitHub'); e.disabled = !(pend || !g.enviado_alguma_vez); e.onclick = enviarGithub; bt.append(e);
    if (g.link) { const v = el('button', '', 'Abrir no GitHub'); v.onclick = () => sysCall('abrir_site', { url: g.link }).catch(() => {}); bt.append(v); }
  }
  async function criarNoGithub() {
    try {
      await garantirProjeto();
      const ok = await askConfirm(`Criar o repositório "${atual.nome}" no seu GitHub, PRIVADO?\n\nSó cria e liga ao projeto: o código ainda não é enviado (isso é no botão "Enviar", com prévia).`, 'Posso criar o repositório no GitHub?');
      if (!ok) return;
      $('sistGitEstado').textContent = 'Criando no GitHub…';
      const r = await LOCAL_TOOLS.projeto_github_criar({ nome: atual.nome, descricao: (atual.plano && atual.plano.resumo) || '', privado: true });
      if (r.manual) {
        $('sistGitLigar').hidden = false;
        fala('O GitHub CLI não está pronto neste PC, então abri a página do GitHub já preenchida e privada. Crie sem README e cole aqui o endereço.');
      } else fala('Repositório privado criado e ligado. Quando quiser, clique em Enviar para o GitHub.');
    } catch (e) { addMsg('⚠ ' + e.message, 'sys'); fala('Não consegui: ' + e.message); }
    renderGit();
  }
  $('sistGitLigarOk').onclick = async () => {
    const url = $('sistGitUrl').value.trim(); if (!url) return;
    try { await garantirProjeto(); await LOCAL_TOOLS.projeto_github_ligar({ url }); $('sistGitUrl').value = ''; fala('Ligado ao GitHub.'); }
    catch (e) { addMsg('⚠ ' + e.message, 'sys'); fala(e.message); }
    renderGit();
  };
  async function enviarGithub() {
    const est = window.novaOficina ? novaOficina.estado() : {};
    if (est.job) return fala('O construtor ainda está trabalhando. Espere terminar.');
    if (est.ultimoTrabalho) return fala('Aprove ou desfaça o trabalho do construtor antes de enviar; assim só sobe o que você revisou.');
    const feitas = (atual.etapas_feitas || []).slice().sort((a, b) => a - b);
    const ult = feitas.length ? atual.plano.etapas[feitas[feitas.length - 1] - 1] : null;
    const mensagem = ult ? `Etapa ${feitas[feitas.length - 1]}: ${ult.titulo}` : 'Atualização do ' + atual.nome;
    try {
      const r = await executeTool('git_publicar', { pasta: atual.pasta, mensagem });   // prévia dos arquivos + sua confirmação
      if (r && r.publicado) fala('Enviado para o GitHub.');
      else if (r && r.cancelado) fala('Certo, não enviei.');
    } catch (e) { addMsg('⚠ ' + e.message, 'sys'); fala('Não enviei: ' + e.message); }
    renderGit();
  }

  $('sistRevisar').onclick = () => window.novaAgentes.rodar(REVISORES, '', atual.pasta).then(() => fala('Chamei os revisores. O andamento está na tela.')).catch(e => fala('Não consegui: ' + e.message));
  $('sistIdeias').onclick = () => window.novaAgentes.rodar(['ideias'], 'Leia o PLANO.md e o código atual e sugira ideias que agreguem a este sistema (sem sair do escopo da primeira versão sem avisar).', atual.pasta).then(() => fala('Chamei o agente de ideias.')).catch(e => fala('Não consegui: ' + e.message));
  $('sistAbrirProj').onclick = () => garantirProjeto().catch(e => fala(e.message));

  /* ---------- atalhos ---------- */
  H.sistema_novo = () => { atual = null; abrir(); fala('Conte a ideia do sistema; eu planejo com o Claude.'); };
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on) && /^(nova,? )?(quero |vamos |bora )?(criar|planejar|fazer|montar|abre|abrir|abra)?( um| o| a)? ?(novo sistema|sistema novo|aba (do |de )?novo sistema)$/.test(n)) {
      addMsg(t, 'user'); return H.sistema_novo();
    }
    return _pi.call(this, raw, ...rest);
  };
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () { return _b.apply(this, arguments) + '\nSISTEMA NOVO planejado com o Claude: "novo sistema" → abrir_novo_sistema.'; };
  LOCAL_TOOLS.abrir_novo_sistema = async () => { H.sistema_novo(); return { aberto: true, instrucao: 'Diga em uma frase que a aba está aberta para ele contar a ideia.' }; };
  TOOL_DECLS.push({ name: 'abrir_novo_sistema', description: 'Abre a aba "Novo sistema" do modo trabalho: planejar um sistema novo conversando com o Claude, criar o projeto com o plano e construir etapa por etapa com os agentes (construtor + revisores).', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.abrir_novo_sistema = 'Abrindo novo sistema';

  setInterval(() => { if (aba.classList.contains('open') && atual && atual.pasta && !ocupado) renderGit(); }, 15000);   // após aprovar uma etapa, o quadro se atualiza
  window.novaSistema = { abrir, estado: () => ({ atual, ocupado, vigiando: !!vigia }) };
})();
