/* NOVA — TELA DE CHAT COM O CLAUDE CODE E O CODEX (modo trabalho).
   Histórico à esquerda (conversas com nome, fixar, buscar, lixeira); um lado ou os dois (tela dividida, divisor arrastável);
   em cada lado: motor (modelo + esforço), modo (conversa / pasta de projeto), mensagens, o que o agente está fazendo AO VIVO,
   anexos (colar print com Ctrl+V, arrastar arquivo), "mandar para o outro" e "perguntar aos dois".
   Back-end: src/chat-agentes.js. Publicar: só quando o usuário escreve "pode publicar" (src/chat-publicar.js). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const D = document;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = r && r.result !== undefined ? r.result : r; if (x && x.error) throw new Error(x.error); return x || {}; };
  const NOME = { claude: 'Claude Code', codex: 'Codex' }, COR = { claude: '#ffb27a', codex: '#8fb8ff' }, OUTRO = { claude: 'codex', codex: 'claude' };
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const quando = iso => { if (!iso) return ''; const d = new Date(iso), h = new Date(); return d.toDateString() === h.toDateString() ? hora(d) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };
  // texto do agente: blocos de código, código inline, negrito e quebras de linha (sem HTML vindo de fora)
  function md(t) {
    const partes = String(t || '').split(/```[\w-]*\n?/);
    return partes.map((p, i) => i % 2 ? `<pre class="ca-code">${esc(p.replace(/\n$/, ''))}</pre>` :
      esc(p).replace(/`([^`\n]{1,200})`/g, '<code>$1</code>').replace(/\*\*([^*\n]{1,300})\*\*/g, '<b>$1</b>').replace(/^#{1,4} (.+)$/gm, '<b>$1</b>').replace(/\n/g, '<br>')).join('');
  }

  const css = D.createElement('style');
  css.textContent = `
  #chatAg{margin:0;width:100vw;height:100vh;max-width:none;max-height:none;border:0;padding:0;background:#07090c;color:#e3e7ec;font:14px/1.5 Inter,system-ui,sans-serif}
  #chatAg::backdrop{background:#000}
  #chatAg[open]{display:flex}
  #chatAg button{font:inherit;color:inherit;background:#12161c;border:1px solid #262c35;border-radius:8px;padding:6px 11px;cursor:pointer}
  #chatAg button:hover{border-color:var(--id-destaque,#7fd4ff)} #chatAg button:disabled{opacity:.45;cursor:default}
  #chatAg button.prim{background:var(--id-destaque,#e9edf2);color:#0b0c0e;border-color:transparent;font-weight:600}
  #chatAg input,#chatAg select,#chatAg textarea{font:inherit;color:inherit;background:#0c0f13;border:1px solid #262c35;border-radius:8px;padding:6px 8px;box-sizing:border-box}
  #chatAg .ca-hist{width:270px;flex:none;border-right:1px solid #1b2027;display:flex;flex-direction:column;min-height:0}
  #chatAg .ca-hist header{padding:14px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid #1b2027}
  #chatAg .ca-hist .lst{flex:1;overflow:auto;padding:6px}
  #chatAg .ca-it{padding:9px 10px;border-radius:9px;cursor:pointer;display:flex;flex-direction:column;gap:2px}
  #chatAg .ca-it:hover{background:#10141a} #chatAg .ca-it.sel{background:#141a22;outline:1px solid #2a3440}
  #chatAg .ca-it b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #chatAg .ca-it small{color:#8a94a0;font-size:12px}
  #chatAg .ca-main{flex:1;min-width:0;display:flex;flex-direction:column}
  #chatAg .ca-top{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid #1b2027;flex-wrap:wrap}
  #chatAg .ca-top .nome{flex:1;min-width:200px;font-size:16px;font-weight:600;background:transparent;border-color:transparent}
  #chatAg .ca-top .nome:hover,#chatAg .ca-top .nome:focus{border-color:#262c35}
  #chatAg .ca-paineis{flex:1;min-height:0;display:flex}
  #chatAg .ca-pan{min-width:280px;display:flex;flex-direction:column;min-height:0}
  #chatAg .ca-div{width:6px;cursor:col-resize;background:#0f1318;flex:none} #chatAg .ca-div:hover{background:#26303b}
  #chatAg .ca-ph{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:8px 12px;border-bottom:1px solid #1b2027}
  #chatAg .ca-ph .ag{font-weight:700;letter-spacing:.08em;margin-right:4px}
  #chatAg .ca-msgs{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px}
  #chatAg .ca-m{max-width:92%;padding:10px 13px;border-radius:12px;word-wrap:break-word}
  #chatAg .ca-m.voce{align-self:flex-end;background:#18202a}
  #chatAg .ca-m.agente{align-self:flex-start;background:#0e1217;border:1px solid #1d232b}
  #chatAg .ca-m.sistema{align-self:center;color:#ffb3a8;font-size:13px}
  #chatAg .ca-meta{font-size:12px;color:#8a94a0;margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  #chatAg .ca-meta button{padding:2px 8px;font-size:12px}
  #chatAg .ca-code{background:#05070a;border:1px solid #1d232b;border-radius:8px;padding:8px 10px;overflow:auto;font:12.5px/1.45 ui-monospace,Consolas,monospace;white-space:pre}
  #chatAg code{background:#151a21;padding:1px 5px;border-radius:5px;font:12.5px ui-monospace,Consolas,monospace}
  #chatAg details{font-size:12.5px;color:#9aa4b0} #chatAg details div{font:12px ui-monospace,Consolas,monospace;color:#9fb3c2}
  #chatAg .ca-vivo{align-self:flex-start;border:1px dashed var(--c);border-radius:12px;padding:10px 13px;max-width:92%;font-size:13px}
  #chatAg .ca-vivo .ac{font:12px ui-monospace,Consolas,monospace;color:#a9bccb}
  #chatAg .ca-comp{border-top:1px solid #1b2027;padding:10px 12px;display:flex;flex-direction:column;gap:6px}
  #chatAg .ca-comp textarea{width:100%;resize:vertical;min-height:58px}
  #chatAg .ca-chips{display:flex;gap:6px;flex-wrap:wrap} #chatAg .ca-chip{font-size:12px;padding:2px 8px;border-radius:12px;background:#151b22;border:1px solid #2a323c}
  #chatAg .ca-anx{font-size:12px;color:#9fb3c2}
  #chatAg .ca-drop{outline:2px dashed var(--id-destaque,#7fd4ff);outline-offset:-6px}
  #chatAg .ca-vazio{margin:auto;text-align:center;color:#8a94a0;max-width:460px}
  @keyframes caPulse{50%{opacity:.35}} #chatAg .pulsa{animation:caPulse 1.2s ease-in-out infinite}`;
  D.head.append(css);

  const dlg = D.createElement('dialog'); dlg.id = 'chatAg'; D.body.append(dlg);
  const st = { lista: [], sessao: null, total: { claude: 0, codex: 0 }, anexos: { claude: [], codex: [], dois: [] }, catalogo: null, busca: '', poll: 0, largura: 0.5, lixeira: false };

  async function catalogo() {
    if (st.catalogo) return st.catalogo;
    try { const c = await sys('modelos_disponiveis', {}); st.catalogo = { claude: (c.motores.find(m => m.id === 'claude') || {}).modelos || [], codex: (c.motores.find(m => m.id === 'codex') || {}).modelos || [] }; }
    catch (_) { st.catalogo = { claude: [], codex: [] }; }
    return st.catalogo;
  }

  /* ---------- esqueleto ---------- */
  function esqueleto() {
    dlg.innerHTML = `<aside class="ca-hist"><header>
        <div style="display:flex;gap:8px;align-items:center"><b style="flex:1;letter-spacing:.2em;font-size:12px;color:var(--id-destaque,#9ee6ff)">CONVERSAS</b><button data-a="fechar" title="Fechar (Esc)">✕</button></div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px"><button class="prim" data-nova="claude" style="padding:6px 4px;white-space:nowrap">+ Claude</button><button class="prim" data-nova="codex" style="padding:6px 4px;white-space:nowrap">+ Codex</button><button class="prim" data-nova="dois" title="Os dois, tela dividida" style="padding:6px 4px;white-space:nowrap">+ Os dois</button></div>
        <input id="caBusca" placeholder="Buscar pelo nome…"></header>
        <div class="lst" id="caLista"></div>
        <div style="padding:8px 12px;border-top:1px solid #1b2027;display:flex;gap:8px"><button data-a="lixeira" style="flex:1">🗑 Lixeira</button></div></aside>
      <section class="ca-main" id="caMain"></section>`;
    dlg.querySelector('#caBusca').oninput = e => { st.busca = e.target.value; carregarLista(); };
  }
  async function carregarLista() {
    const box = dlg.querySelector('#caLista'); if (!box) return;
    if (st.lixeira) {
      const l = (await sys('chat_lixeira', {})).sessoes;
      box.innerHTML = `<div style="padding:6px 8px;color:#8a94a0;font-size:12px">LIXEIRA · <a href="#" data-a="sairLixeira" style="color:inherit">voltar</a></div>` +
        (l.map(s => `<div class="ca-it"><b>${esc(s.nome || 'Conversa')}</b><small>apagada ${quando(s.apagada)} · <a href="#" data-restaurar="${esc(s.id)}" style="color:var(--id-destaque,#9ee6ff)">restaurar</a></small></div>`).join('') || '<div style="padding:10px;color:#8a94a0">Vazia.</div>');
      return;
    }
    st.lista = (await sys('chat_sessoes', { busca: st.busca })).sessoes;
    box.innerHTML = st.lista.map(s => `<div class="ca-it${st.sessao && st.sessao.id === s.id ? ' sel' : ''}" data-abrir="${esc(s.id)}">
      <b>${s.fixada ? '📌 ' : ''}${esc(s.nome || 'Conversa nova')}</b>
      <small>${s.lados.map(a => `<span style="color:${COR[a]}">${NOME[a]}</span>`).join(' + ')} · ${quando(s.atualizada)}${s.rodando.length ? ' · <span class="pulsa">trabalhando</span>' : ''}</small>
      ${s.pasta ? `<small>📁 ${esc(s.pasta.split(/[\\/]/).pop())}</small>` : ''}</div>`).join('') || '<div style="padding:12px;color:#8a94a0">Nenhuma conversa ainda. Comece uma acima.</div>';
  }

  /* ---------- conversa aberta ---------- */
  function painel(a) {
    const l = st.sessao[a], cat = (st.catalogo || {})[a] || [];
    return `<div class="ca-pan" data-pan="${a}" style="--c:${COR[a]};flex:${st.sessao.lados.length > 1 ? (a === 'claude' ? st.largura : 1 - st.largura) : 1} 1 0">
      <div class="ca-ph"><span class="ag" style="color:${COR[a]}">${NOME[a].toUpperCase()}</span>
        <input data-cfg="modelo" list="caMod-${a}" value="${esc(l.modelo)}" placeholder="modelo padrão" style="width:150px"><datalist id="caMod-${a}">${cat.map(m => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`).join('')}</datalist>
        <select data-cfg="esforco" title="esforço">${['', 'low', 'medium', 'high', 'xhigh', 'max'].map(e => `<option value="${e}"${e === l.esforco ? ' selected' : ''}>${e ? 'esforço ' + e : 'esforço padrão'}</option>`).join('')}</select>
        <select data-cfg="modo"><option value="conversa"${l.modo === 'conversa' ? ' selected' : ''}>💬 conversa</option><option value="pasta"${l.modo === 'pasta' ? ' selected' : ''}>📁 trabalhar numa pasta</option></select>
        ${l.modo === 'pasta' ? `<span class="ca-chip" title="${esc(l.pasta)}">📁 ${esc((l.pasta || '').split(/[\\/]/).pop())}</span><button data-repo="${a}" title="Escolher outra pasta ou um repositório do GitHub">trocar</button><button data-issue="${a}" title="Trazer uma issue do GitHub como contexto">#issue</button><button data-publicar="${a}" title="O mesmo que escrever pode publicar">⬆ Publicar</button>` : ''}
        <span style="flex:1"></span>${st.sessao.lados.length > 1 ? `<button data-fechar-lado="${a}" title="Fechar este lado">✕</button>` : ''}</div>
      <div class="ca-msgs" data-msgs="${a}"></div>
      <div class="ca-comp" data-comp="${a}"><div class="ca-chips" data-chips="${a}"></div>
        <textarea data-txt="${a}" placeholder="Mensagem para o ${NOME[a]}… (Enter envia, Shift+Enter quebra linha, Ctrl+V cola um print)"></textarea>
        <div style="display:flex;gap:6px;align-items:center"><button data-anexar="${a}" title="Anexar arquivos (ou arraste / cole com Ctrl+V)">📎 Anexar</button><span class="ca-anx">imagens, PDF, Word, Excel (também .xls), PowerPoint, textos e código · arraste ou Ctrl+V</span><span style="flex:1"></span>
          <button data-cancelar="${a}" style="display:none">■ Parar</button><button class="prim" data-enviar="${a}">Enviar</button></div></div></div>`;
  }
  function principal() {
    const s = st.sessao, main = dlg.querySelector('#caMain');
    if (!s) { main.innerHTML = `<div class="ca-vazio"><h2 style="margin:0 0 8px">Claude Code e Codex</h2><p>Converse com os agentes usando as suas assinaturas, escolhendo o modelo. Abra os dois para trabalhar em tela dividida.</p><p style="font-size:13px">No modo <b>pasta</b> eles trabalham num projeto seu; quem publica é a NOVA, só quando você escreve <b>pode publicar</b>.</p></div>`; return; }
    const dois = s.lados.length > 1;
    main.innerHTML = `<div class="ca-top"><input class="nome" id="caNome" value="${esc(s.nome)}" title="Clique para renomear">
      <button data-a="fixar">${s.fixada ? '📌 Fixada' : '📌 Fixar'}</button>
      ${!s.lados.includes('claude') ? '<button data-abrir-lado="claude">+ Claude</button>' : ''}${!s.lados.includes('codex') ? '<button data-abrir-lado="codex">+ Codex</button>' : ''}
      <button data-a="prototipo" title="O agente faz uma página clicável de como ficaria o que vocês estão conversando">🖼 Protótipo</button>
      <button data-a="bug" title="Monta uma mensagem com o print da tela e o registro da NOVA">🐞 Relatar bug</button>
      <button data-a="apagar" title="Manda para a lixeira">🗑</button></div>
      <div class="ca-paineis">${s.lados.map((a, i) => (i ? '<div class="ca-div" title="Arraste para mudar o tamanho"></div>' : '') + painel(a)).join('')}</div>
      ${dois ? `<div class="ca-comp" style="border-top:1px solid #262c35"><div class="ca-chips" data-chips="dois"></div><div style="display:flex;gap:8px"><textarea data-txt="dois" placeholder="Perguntar aos DOIS ao mesmo tempo…" style="flex:1;min-height:44px"></textarea>
        <div style="display:flex;flex-direction:column;gap:6px"><button data-anexar="dois" title="Anexar arquivos para os dois">📎</button><button class="prim" data-enviar="dois">Aos dois</button></div></div></div>` : ''}`;
    for (const a of s.lados) { st.total[a] = 0; const box = main.querySelector(`[data-msgs="${a}"]`); box.innerHTML = ''; acrescentar(a, s[a].mensagens); chips(a); }
    if (dois) chips('dois');
    ligarPainel();
  }
  function msgHtml(a, m) {
    if (m.de === 'sistema') return `<div class="ca-m sistema">${esc(m.texto)}</div>`;
    const anx = (m.anexos || []).length ? `<div class="ca-chips" style="margin-top:6px">${m.anexos.map(n => `<span class="ca-chip">📎 ${esc(n)}</span>`).join('')}</div>` : '';
    if (m.de === 'voce') return `<div class="ca-m voce">${esc(m.texto).replace(/\n/g, '<br>')}${anx}<div class="ca-meta">${hora(m.t)}</div></div>`;
    const acoes = (m.acoes || []).length ? `<details><summary>o que ele fez (${m.acoes.length})</summary>${m.acoes.map(x => `<div>› ${esc(x)}</div>`).join('')}</details>` : '';
    const arqs = (m.arquivos || []).length ? `<div class="ca-chips" style="margin-top:6px">${m.arquivos.map(f => `<span class="ca-chip">✎ ${esc(f)}</span>`).join('')}</div>` : '';
    return `<div class="ca-m agente" data-mid="${esc(m.id)}">${md(m.texto)}${arqs}${acoes}${m.aviso ? `<div class="ca-meta" style="color:#ffcf8a">${esc(m.aviso)}</div>` : ''}
      <div class="ca-meta">${hora(m.t)}${m.modelo ? ' · ' + esc(m.modelo) : ''}${m.segundos != null ? ' · ' + m.segundos + ' s' : ''}
        <button data-copiar="${esc(m.id)}" data-lado="${a}">copiar</button>${st.sessao.lados.length > 1 || true ? `<button data-passar="${esc(m.id)}" data-lado="${a}">→ mandar para o ${NOME[OUTRO[a]]}</button>` : ''}</div></div>`;
  }
  function acrescentar(a, novas) {
    const box = dlg.querySelector(`[data-msgs="${a}"]`); if (!box || !novas.length) return;
    const perto = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    const vivo = box.querySelector('.ca-vivo'); if (vivo) vivo.remove();
    box.insertAdjacentHTML('beforeend', novas.map(m => msgHtml(a, m)).join(''));
    st.total[a] += novas.length;
    if (perto || novas.some(m => m.de === 'voce')) box.scrollTop = box.scrollHeight;
  }
  function vivo(a, v) {
    const box = dlg.querySelector(`[data-msgs="${a}"]`); if (!box) return;
    let el = box.querySelector('.ca-vivo');
    const bt = dlg.querySelector(`[data-cancelar="${a}"]`), env = dlg.querySelector(`[data-enviar="${a}"]`);
    if (bt) bt.style.display = v ? '' : 'none'; if (env) env.disabled = !!v;
    if (!v) { if (el) el.remove(); return; }
    if (!el) { box.insertAdjacentHTML('beforeend', '<div class="ca-vivo"></div>'); el = box.querySelector('.ca-vivo'); box.scrollTop = box.scrollHeight; }
    const s = Math.round((Date.now() - (v.desde || Date.now())) / 1000);
    el.innerHTML = `<div class="pulsa" style="color:${COR[a]}">● ${NOME[a]} trabalhando · ${s} s</div>${v.agora ? `<div class="ac">agora: ${esc(String(v.agora).slice(0, 160))}</div>` : ''}
      ${(v.acoes || []).slice(-5).map(x => `<div class="ac">› ${esc(x)}</div>`).join('')}${v.parcial ? `<div style="margin-top:6px;color:#c8d2dc">${md(String(v.parcial).slice(-600))}</div>` : ''}`;
  }
  function chips(lado) {
    const box = dlg.querySelector(`[data-chips="${lado}"]`); if (!box) return;
    box.innerHTML = st.anexos[lado].map((n, i) => `<span class="ca-chip">📎 ${esc(n)} <a href="#" data-tirar-anexo="${lado}:${i}" style="color:inherit">✕</a></span>`).join('');
  }

  /* ---------- ações ---------- */
  async function abrirSessao(id) {
    await catalogo();
    st.sessao = await sys('chat_abrir', { id }); st.anexos = { claude: [], codex: [], dois: [] };
    principal(); carregarLista(); iniciarPoll();
  }
  async function nova(lados) {
    const r = await sys('chat_criar', { lados }); st.sessao = r.sessao; st.anexos = { claude: [], codex: [], dois: [] };
    await catalogo(); principal(); carregarLista(); iniciarPoll();
    const t = dlg.querySelector('[data-txt]'); if (t) t.focus();
  }
  async function enviar(lado) {
    const ta = dlg.querySelector(`[data-txt="${lado}"]`); const texto = (ta.value || '').trim(); if (!texto) return;
    // "pode publicar" escrito por VOCÊ: quem publica é a NOVA (com prévia), nunca o agente
    if (/^\s*(pode publicar|publica(r)?|pode enviar pro github)\s*[.!]?\s*$/i.test(texto) && window.__novaChatPublicar) { ta.value = ''; return window.__novaChatPublicar.pedir(st.sessao, lado === 'dois' ? st.sessao.lados[0] : lado); }
    const alvos = lado === 'dois' ? st.sessao.lados : [lado];
    ta.value = '';
    for (const a of alvos) {
      try { await sys('chat_enviar', { id: st.sessao.id, agente: a, texto, anexos: st.anexos[lado] }); }
      catch (e) { acrescentar(a, [{ id: 'x' + Date.now(), de: 'sistema', texto: '⚠ ' + e.message, t: Date.now() }]); st.total[a]--; }
    }
    st.anexos[lado] = []; chips(lado);
    await atualizar(); iniciarPoll();
  }
  async function anexarArquivos(lado, files) {
    for (const f of files) {
      if (f.size > 30 * 1024 * 1024) { alert(`${f.name}: grande demais (máximo 30 MB).`); continue; }
      const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result)); fr.readAsDataURL(f); });
      const nome = f.name && f.name !== 'image.png' ? f.name : `print-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`;
      try { const r = await sys('chat_anexar', { id: st.sessao.id, nome, base64: b64 }); st.anexos[lado].push(r.anexo); if (r.aviso) alert(`${r.anexo}: ${r.aviso}`); } catch (e) { alert(e.message); }
    }
    chips(lado);
  }
  async function relatarBug() {
    const lado = st.sessao.lados.length > 1 ? 'dois' : st.sessao.lados[0];
    let print = null; try { const r = await sys('chat_print_tela', { id: st.sessao.id }); print = r.anexo; } catch (_) {}
    if (print) st.anexos[lado].push(print);
    const reg = [...D.querySelectorAll('#log .msg, #log > div')].slice(-12).map(x => x.textContent.trim()).filter(Boolean).join('\n').slice(-3000);
    const ta = dlg.querySelector(`[data-txt="${lado}"]`);
    ta.value = `🐞 BUG\nO que aconteceu: \nO que eu esperava: \nComo repetir: \n\n${reg ? 'Últimas linhas do registro da NOVA:\n' + reg : ''}`;
    chips(lado); ta.focus(); ta.setSelectionRange(24, 24);
  }
  async function atualizar() {
    if (!st.sessao || !dlg.open) return;
    let r; try { r = await sys('chat_estado', { id: st.sessao.id, desde: st.total }); } catch (_) { return; }
    for (const a of st.sessao.lados) { if (!r[a]) continue; acrescentar(a, r[a].novas); vivo(a, r[a].rodando ? r[a].vivo || { desde: Date.now() } : null); }
    if (r.nome && r.nome !== st.sessao.nome) { st.sessao.nome = r.nome; const n = dlg.querySelector('#caNome'); if (n && D.activeElement !== n) n.value = r.nome; carregarLista(); }
    const ativo = st.sessao.lados.some(a => r[a] && r[a].rodando);
    if (ativo !== st.ativoAntes) { st.ativoAntes = ativo; carregarLista(); }   // "trabalhando" na lista some quando termina
    return ativo;
  }
  function iniciarPoll() { clearTimeout(st.poll); const giro = async () => { const ativo = await atualizar(); if (dlg.open) st.poll = setTimeout(giro, ativo ? 800 : 3000); }; giro(); }

  function ligarPainel() {
    const s = st.sessao;
    const n = dlg.querySelector('#caNome'); n.onchange = async () => { try { await sys('chat_renomear', { id: s.id, nome: n.value }); s.nome = n.value.trim(); carregarLista(); } catch (e) { alert(e.message); } };
    dlg.querySelectorAll('[data-pan]').forEach(p => {
      const a = p.dataset.pan;
      p.querySelectorAll('[data-cfg]').forEach(el => el.onchange = async () => {
        const k = el.dataset.cfg; let args = { id: s.id, agente: a, [k]: el.value };
        if (k === 'modo' && el.value === 'pasta') { const pasta = await escolherPasta(a); if (!pasta) { el.value = 'conversa'; return; } args.pasta = pasta; }
        try { const r = await sys('chat_configurar', args); Object.assign(s[a], r); if (k === 'modo') principal(); } catch (e) { alert(e.message); el.value = s[a][k] || ''; }
      });
      const ta = p.querySelector('textarea');
      ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar(a); } };
      ta.onpaste = e => { const f = [...(e.clipboardData || {}).files || []]; if (f.length) { e.preventDefault(); anexarArquivos(a, f); } };
      p.ondragover = e => { e.preventDefault(); p.classList.add('ca-drop'); }; p.ondragleave = () => p.classList.remove('ca-drop');
      p.ondrop = e => { e.preventDefault(); p.classList.remove('ca-drop'); anexarArquivos(a, [...e.dataTransfer.files]); };
    });
    const td = dlg.querySelector('[data-txt="dois"]');
    if (td) { td.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar('dois'); } }; td.onpaste = e => { const f = [...(e.clipboardData || {}).files || []]; if (f.length) { e.preventDefault(); anexarArquivos('dois', f); } }; }
    const div = dlg.querySelector('.ca-div');
    if (div) div.onmousedown = e => {
      e.preventDefault(); const box = dlg.querySelector('.ca-paineis').getBoundingClientRect();
      const mv = ev => { st.largura = Math.min(.8, Math.max(.2, (ev.clientX - box.left) / box.width)); const [p1, p2] = dlg.querySelectorAll('[data-pan]'); p1.style.flex = `${st.largura} 1 0`; p2.style.flex = `${1 - st.largura} 1 0`; };
      const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up);
    };
  }
  // pasta do projeto: a NOVA pergunta o caminho (ou escolhe um repositório do GitHub, src/chat-publicar.js)
  async function escolherPasta(a) {
    if (window.__novaChatPublicar && window.__novaChatPublicar.escolherRepo) return window.__novaChatPublicar.escolherRepo(st.sessao, a);
    const p = prompt('Caminho da pasta do projeto (ex.: C:\\Users\\você\\Documents\\Projetos\\caderneta-do-carro):', st.sessao[a].pasta || '');
    return p && p.trim();
  }

  dlg.addEventListener('click', async ev => {
    const t = ev.target.closest('button,[data-abrir],a'); if (!t) return;
    const ds = t.dataset;
    try {
      if (ds.a === 'fechar') { clearTimeout(st.poll); dlg.close(); return; }
      if (ds.a === 'lixeira') { st.lixeira = true; return carregarLista(); }
      if (ds.a === 'sairLixeira') { ev.preventDefault(); st.lixeira = false; return carregarLista(); }
      if (ds.restaurar) { ev.preventDefault(); await sys('chat_restaurar', { id: ds.restaurar }); st.lixeira = false; return carregarLista(); }
      if (ds.nova) return nova(ds.nova === 'dois' ? ['claude', 'codex'] : [ds.nova]);
      if (ds.abrir) return abrirSessao(ds.abrir);
      if (!st.sessao) return;
      const s = st.sessao;
      if (ds.a === 'fixar') { await sys('chat_fixar', { id: s.id, fixada: !s.fixada }); s.fixada = !s.fixada; principal(); return carregarLista(); }
      if (ds.a === 'prototipo') {
        // o que foi conversado vira a descrição do protótipo (as mensagens mais novas primeiro, até ~12 mil letras)
        const r = await sys('chat_abrir', { id: s.id }); let txt = '', tam = 0;
        const msgs = s.lados.flatMap(a => (r[a].mensagens || []).map(m => ({ ...m, ag: a }))).filter(m => m.de !== 'sistema').sort((x, y) => String(y.t || y.criado || '').localeCompare(String(x.t || x.criado || '')));
        for (const m of msgs) { const t = `${m.de === 'voce' ? 'GUSTAVO' : (m.ag === 'codex' ? 'CODEX' : 'CLAUDE')}: ${m.texto}\n\n`; if (tam + t.length > 12000) break; txt = t + txt; tam += t.length; }
        return window.__novaPrototipo && window.__novaPrototipo.abrir({ chave: 'chat:' + s.id, titulo: s.nome || 'Conversa', descricao: txt ? 'Faça o protótipo do que foi combinado nesta conversa:\n\n' + txt : '' });
      }
      if (ds.a === 'apagar') { if (!confirm(`Mandar "${s.nome || 'esta conversa'}" para a lixeira?`)) return; await sys('chat_apagar', { id: s.id }); st.sessao = null; principal(); return carregarLista(); }
      if (ds.a === 'bug') return relatarBug();
      if (ds.abrirLado) { const r = await sys('chat_lados', { id: s.id, lados: [...s.lados, ds.abrirLado] }); s.lados = ['claude', 'codex'].filter(x => r.lados.includes(x)); return principal(); }
      if (ds.fecharLado) { const r = await sys('chat_lados', { id: s.id, lados: s.lados.filter(x => x !== ds.fecharLado) }); s.lados = r.lados; return principal(); }
      if (ds.enviar) return enviar(ds.enviar);
      if (ds.cancelar) { await sys('chat_cancelar', { id: s.id, agente: ds.cancelar }); return; }
      if (ds.anexar) { const i = D.createElement('input'); i.type = 'file'; i.multiple = true; i.onchange = () => anexarArquivos(ds.anexar, [...i.files]); i.click(); return; }
      if (ds.tirarAnexo) { ev.preventDefault(); const [l, i] = ds.tirarAnexo.split(':'); st.anexos[l].splice(+i, 1); return chips(l); }
      if (ds.issue) { const t = await window.__novaChatPublicar.issue(s, ds.issue); if (t) { const ta = dlg.querySelector(`[data-txt="${ds.issue}"]`); ta.value = t + (ta.value ? '\n\n' + ta.value : ''); ta.focus(); } return; }
      if (ds.publicar) return window.__novaChatPublicar.pedir(s, ds.publicar);
      if (ds.repo) { const p = await escolherPasta(ds.repo); if (p) { await sys('chat_configurar', { id: s.id, agente: ds.repo, modo: 'pasta', pasta: p }); s[ds.repo].pasta = p; principal(); } return; }
      if (ds.copiar || ds.passar) {
        const box = dlg.querySelector(`[data-msgs="${ds.lado}"] [data-mid="${CSS.escape(ds.copiar || ds.passar)}"]`);
        const r = await sys('chat_abrir', { id: s.id }); const m = r[ds.lado].mensagens.find(x => x.id === (ds.copiar || ds.passar)); if (!m) return;
        if (ds.copiar) { try { await navigator.clipboard.writeText(m.texto); t.textContent = 'copiado'; } catch (_) {} return; }
        const dest = OUTRO[ds.lado];
        if (!s.lados.includes(dest)) { const rr = await sys('chat_lados', { id: s.id, lados: [...s.lados, dest] }); s.lados = ['claude', 'codex'].filter(x => rr.lados.includes(x)); principal(); }
        const ta = dlg.querySelector(`[data-txt="${dest}"]`);
        ta.value = `O ${NOME[ds.lado]} respondeu isto. Revise, aponte problemas e diga o que você faria diferente:\n\n"""\n${m.texto.slice(0, 20000)}\n"""`;
        ta.focus(); return void box;
      }
    } catch (e) { alert(e.message); }
  });
  dlg.addEventListener('cancel', e => { e.preventDefault(); clearTimeout(st.poll); dlg.close(); });

  async function abrir({ lados, id } = {}) {
    if (!dlg.open) { esqueleto(); dlg.showModal(); }
    await catalogo(); await carregarLista();
    if (id) return abrirSessao(id);
    if (lados) {
      // reaproveita a conversa mais recente desse tipo se ainda estiver vazia; senão abre uma nova
      const vazia = st.lista.find(s => !s.mensagens && s.lados.join() === lados.join());
      return vazia ? abrirSessao(vazia.id) : nova(lados);
    }
    if (st.sessao) return abrirSessao(st.sessao.id);
    principal();
  }
  window.__novaChatAgentes = { abrir, estado: () => st };
  TOOL_DECLS.push({ name: 'abrir_chat_agentes', description: 'Abre a tela de CHAT com o Claude Code e/ou o Codex no modo trabalho (conversa pela assinatura dele, escolhendo o modelo; com "os dois" abre a tela dividida). Use para "conversar com o Claude", "abre o Codex", "abre os dois", "quero falar com o Claude Code".', parameters: { type: 'OBJECT', properties: { com: { type: 'STRING', enum: ['claude', 'codex', 'os_dois'] } } } });
  LOCAL_TOOLS.abrir_chat_agentes = async a => { const c = a && a.com; await abrir({ lados: c === 'os_dois' ? ['claude', 'codex'] : c === 'codex' ? ['codex'] : c === 'claude' ? ['claude'] : undefined }); return { na_tela: true, instrucao: 'Diga em uma frase que a tela de chat está aberta.' }; };
  if (typeof ACTION_LABEL !== 'undefined') ACTION_LABEL.abrir_chat_agentes = '💬 Chat dos agentes';
})();
