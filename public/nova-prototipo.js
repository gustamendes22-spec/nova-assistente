/* NOVA — tela do PROTÓTIPO CLICÁVEL (back-end: src/prototipo.js).
   Abre por window.__novaPrototipo.abrir({ chave:'sis:<id>' | 'chat:<id>', titulo, descricao, sistema_id }).
   O protótipo roda numa moldura isolada: sandbox SEM allow-same-origin (não alcança a NOVA) e sem internet (CSP do servidor). */
(function () {
  if (typeof sysCall !== 'function') return;
  const D = document;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = r && r.result !== undefined ? r.result : r; if (x && x.error) throw new Error(x.error); return x || {}; };
  const NOME = { claude: 'Claude Code', codex: 'Codex' };
  const css = D.createElement('style');
  css.textContent = `
  #protoDlg{width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#07090c;color:#e3e7ec;font:14px/1.45 Inter,system-ui,sans-serif}
  #protoDlg[open]{display:flex;flex-direction:column} #protoDlg::backdrop{background:#000}
  #protoDlg header{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #1a1f26;flex-wrap:wrap}
  #protoDlg header .tit{font-weight:600;margin-right:auto;letter-spacing:.02em}
  #protoDlg button,#protoDlg select,#protoDlg input,#protoDlg textarea{font:inherit;color:inherit;background:#10141a;border:1px solid #252b34;border-radius:8px;padding:6px 10px}
  #protoDlg button{cursor:pointer} #protoDlg button:disabled{opacity:.45;cursor:default}
  #protoDlg button.prim{background:var(--id-destaque,#e9edf2);color:#0b0c0e;border-color:transparent;font-weight:600}
  #protoDlg button.on{border-color:var(--id-destaque,#7fd4ff);color:var(--id-destaque,#7fd4ff)}
  #protoDlg .corpo{flex:1;display:flex;min-height:0}
  #protoDlg aside{width:310px;border-right:1px solid #1a1f26;padding:12px;display:flex;flex-direction:column;gap:10px;overflow:auto}
  #protoDlg .muted{color:#8a94a0;font-size:12.5px}
  #protoDlg .caixa{border:1px solid #1b2128;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:7px;background:#0a0d11}
  #protoDlg textarea{resize:vertical;min-height:70px}
  #protoDlg .ver{padding:8px;border:1px solid #1b2128;border-radius:8px;cursor:pointer}
  #protoDlg .ver.sel{border-color:var(--id-destaque,#7fd4ff)} #protoDlg .ver.cmp{border-style:dashed;border-color:#b58cff}
  #protoDlg .palco{flex:1;display:flex;gap:12px;padding:12px;min-width:0;background:repeating-linear-gradient(45deg,#080a0d 0 12px,#0a0c10 12px 24px)}
  #protoDlg .tela{flex:1;display:flex;flex-direction:column;align-items:center;min-width:0;gap:6px}
  #protoDlg .tela .rot{font-size:12px;color:#8a94a0}
  #protoDlg iframe{border:0;background:#fff;border-radius:10px;width:100%;flex:1;box-shadow:0 10px 40px rgba(0,0,0,.5)}
  #protoDlg .celular iframe{width:390px;max-width:100%;border:10px solid #15191f;border-radius:28px}
  #protoDlg .vazio{margin:auto;text-align:center;color:#8a94a0;max-width:420px}
  #protoDlg .gerando{display:flex;align-items:center;gap:8px} #protoDlg .gerando i{width:8px;height:8px;border-radius:50%;background:var(--id-destaque,#7fd4ff);animation:ptp 1s infinite alternate}
  @keyframes ptp{to{opacity:.2;transform:scale(.6)}}`;
  D.head.append(css);
  const dlg = D.createElement('dialog'); dlg.id = 'protoDlg'; D.body.append(dlg);
  const st = { chave: null, sel: null, cmp: null, celular: false, poll: 0, lista: null, ctx: {}, catalogo: null, gerandoAntes: false };

  async function abrir(ctx) {
    st.ctx = ctx || {}; st.chave = ctx.chave; st.sel = null; st.cmp = null;
    if (!st.catalogo) try { const c = await sys('modelos_disponiveis', {}); st.catalogo = Object.fromEntries(c.motores.map(m => [m.id, m.modelos])); } catch (_) { st.catalogo = {}; }
    if (!dlg.open) dlg.showModal();
    await atualizar(true);
  }
  function fechar() { clearTimeout(st.poll); try { dlg.close(); } catch (_) {} }
  async function atualizar(desenharTudo) {
    clearTimeout(st.poll);
    let l; try { l = await sys('prototipo_listar', { chave: st.chave }); } catch (e) { dlg.innerHTML = `<div class="vazio">${esc(e.message)}</div>`; return; }
    const gerando = l.gerando && Object.values(l.gerando).some(x => x.status === 'rodando');
    const mudou = !st.lista || st.lista.versoes.length !== l.versoes.length || st.lista.aprovada !== l.aprovada;
    st.lista = l;
    if (st.sel == null || !l.versoes.some(v => v.n === st.sel)) st.sel = l.aprovada || (l.versoes[0] && l.versoes[0].n) || null;
    // terminou uma versão nova: mostra a mais nova
    if (st.gerandoAntes && !gerando && l.versoes[0]) st.sel = l.versoes[0].n;
    st.gerandoAntes = gerando;
    if (desenharTudo || mudou || !dlg.querySelector('aside')) desenhar(); else desenharLateral();
    if (gerando) st.poll = setTimeout(() => atualizar(false), 2000);
  }
  const opcoesModelo = ag => (st.catalogo[ag] || []).map(m => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`).join('');
  function lateral() {
    const l = st.lista, g = l.gerando || {}, rod = Object.values(g).some(x => x.status === 'rodando');
    const tem = l.versoes.length > 0;
    const gerandoHtml = Object.entries(g).map(([ag, x]) => x.status === 'rodando' ? `<div class="gerando"><i></i>${NOME[ag]} desenhando… ${x.segundos}s</div>`
      : x.status === 'erro' ? `<div style="color:#ffb3a8">${NOME[ag]}: ${esc(x.erro)}</div>` : x.status === 'pronto' ? `<div class="muted">${NOME[ag]}: versão ${x.n} pronta${x.aviso ? ' · ' + esc(x.aviso) : ''}</div>` : '').join('');
    return `<div class="caixa"><b>${tem ? 'Nova versão' : 'Fazer o protótipo'}</b>
        <label class="muted">Quem faz</label><select id="ptAg"><option value="claude">Claude Code</option><option value="codex">Codex</option><option value="os_dois">Os dois (uma versão cada, para comparar)</option></select>
        <div id="ptMods" style="display:flex;flex-direction:column;gap:6px">
          <select id="ptMc" title="Modelo do Claude Code"><option value="">Claude: modelo padrão</option>${opcoesModelo('claude')}</select>
          <select id="ptMx" title="Modelo do Codex"><option value="">Codex: modelo padrão</option>${opcoesModelo('codex')}</select></div>
        <textarea id="ptPedido" placeholder="${tem ? `O que mudar na versão ${st.sel} (ex.: o botão salvar embaixo, uma tela de relatório, cores mais escuras)` : 'Algum pedido para o visual? (opcional: cores, estilo, o que não pode faltar)'}"></textarea>
        ${tem ? `<label class="muted"><input type="checkbox" id="ptDoZero"> fazer do zero (sem partir da versão ${st.sel})</label>` : ''}
        <button class="prim" data-a="gerar"${rod ? ' disabled' : ''}>${tem ? 'Fazer nova versão' : 'Fazer o protótipo'}</button>
        ${gerandoHtml}${rod ? '<button data-a="cancelar">Cancelar</button>' : ''}
        <div class="muted">Sem acesso ao seu PC: o agente só devolve a página. Leva de 1 a 5 minutos.</div></div>
      ${tem ? `<div class="caixa"><b>Versões</b><div class="muted">Clique para ver. Shift+clique para comparar lado a lado.</div>
        ${l.versoes.map(v => `<div class="ver${v.n === st.sel ? ' sel' : ''}${v.n === st.cmp ? ' cmp' : ''}" data-v="${v.n}"><b>v${v.n}</b> · ${NOME[v.agente] || v.agente}${l.aprovada === v.n ? ' · <span style="color:#8fe3a0">✓ aprovada</span>' : ''}
          <div class="muted">${new Date(v.criado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}${v.modelo ? ' · ' + esc(v.modelo) : ''}${v.de ? ' · a partir da v' + v.de : ''}</div>
          ${v.pedido ? `<div class="muted">“${esc(v.pedido.slice(0, 140))}”</div>` : ''}</div>`).join('')}</div>` : ''}`;
  }
  function desenharLateral() {
    const a = dlg.querySelector('aside'); if (!a) return;
    const ag = (a.querySelector('#ptAg') || {}).value, ped = (a.querySelector('#ptPedido') || {}).value;
    a.innerHTML = lateral(); ligarLateral();
    if (ag) a.querySelector('#ptAg').value = ag; if (ped) a.querySelector('#ptPedido').value = ped;
    mostrarModelos();
  }
  function mostrarModelos() { const ag = (dlg.querySelector('#ptAg') || {}).value; const mc = dlg.querySelector('#ptMc'), mx = dlg.querySelector('#ptMx'); if (!mc) return; mc.hidden = ag === 'codex'; mx.hidden = ag === 'claude'; }
  function ligarLateral() { const s = dlg.querySelector('#ptAg'); if (s) s.onchange = mostrarModelos; }
  function desenhar() {
    const l = st.lista, tem = l.versoes.length > 0;
    dlg.innerHTML = `<header><span class="tit">PROTÓTIPO · ${esc(l.titulo || st.ctx.titulo || '')}</span>
      ${tem ? `<button data-a="pc" class="${st.celular ? '' : 'on'}">🖥 Computador</button><button data-a="cel" class="${st.celular ? 'on' : ''}">📱 Celular</button>
      <button data-a="recarregar" title="Volta o protótipo ao começo">↺ Recomeçar</button>
      <button class="prim" data-a="aprovar"${st.sel && l.aprovada !== st.sel ? '' : ' disabled'}>${l.aprovada === st.sel ? '✓ Visual aprovado' : `Aprovar a v${st.sel}`}</button>` : ''}
      <button data-a="fechar">Fechar</button></header>
      <div class="corpo"><aside>${lateral()}</aside><div class="palco${st.celular ? ' celular' : ''}" id="ptPalco"></div></div>`;
    ligarLateral(); mostrarModelos();
    mostrarTelas();
  }
  async function mostrarTelas() {
    const palco = dlg.querySelector('#ptPalco'); if (!palco) return;
    if (!st.sel) { palco.innerHTML = `<div class="vazio"><div style="font-size:34px">🖼</div><p>Ainda não tem protótipo.</p><p class="muted">Escolha quem faz e clique em <b>Fazer o protótipo</b>. Você vai poder clicar nas telas como se fosse o sistema pronto, pedir mudanças e aprovar.</p></div>`; return; }
    const ns = [st.sel, ...(st.cmp && st.cmp !== st.sel ? [st.cmp] : [])];
    palco.innerHTML = ns.map(n => { const v = st.lista.versoes.find(x => x.n === n) || {}; return `<div class="tela"><div class="rot">v${n} · ${NOME[v.agente] || ''}${n === st.cmp ? ' · comparando (Shift+clique de novo para tirar)' : ''}</div><iframe sandbox="allow-scripts allow-forms allow-modals" referrerpolicy="no-referrer" title="Protótipo v${n}" data-n="${n}"></iframe></div>`; }).join('');
    for (const n of ns) {
      try { const r = await sys('prototipo_ver', { chave: st.chave, n }); const f = palco.querySelector(`iframe[data-n="${n}"]`); if (f) f.srcdoc = r.html; }
      catch (e) { const f = palco.querySelector(`iframe[data-n="${n}"]`); if (f) f.outerHTML = `<div class="vazio">${esc(e.message)}</div>`; }
    }
  }
  dlg.addEventListener('click', async ev => {
    const v = ev.target.closest('[data-v]');
    if (v) { const n = +v.dataset.v; if (ev.shiftKey && n !== st.sel) st.cmp = st.cmp === n ? null : n; else { st.sel = n; if (st.cmp === n) st.cmp = null; } return desenhar(); }
    const b = ev.target.closest('[data-a]'); if (!b) return;
    try {
      switch (b.dataset.a) {
        case 'fechar': return fechar();
        case 'pc': st.celular = false; return desenhar();
        case 'cel': st.celular = true; return desenhar();
        case 'recarregar': return mostrarTelas();
        case 'cancelar': await sys('prototipo_cancelar', { chave: st.chave }); return atualizar(false);
        case 'gerar': {
          const doZero = (dlg.querySelector('#ptDoZero') || {}).checked;
          const base = st.lista.versoes.length && !doZero ? st.sel : null;
          const pedido = dlg.querySelector('#ptPedido').value.trim();
          if (base && !pedido) { alert('Escreva o que mudar na versão ' + base + ' (ou marque "fazer do zero").'); return; }
          b.disabled = true;
          await sys('prototipo_gerar', { chave: st.chave, sistema_id: st.ctx.sistema_id, titulo: st.ctx.titulo, descricao: st.ctx.descricao, agente: dlg.querySelector('#ptAg').value,
            modelo_claude: dlg.querySelector('#ptMc').value, modelo_codex: dlg.querySelector('#ptMx').value, base, pedido });
          st.gerandoAntes = true; return atualizar(false);
        }
        case 'aprovar': {
          const r = await sys('prototipo_aprovar', { chave: st.chave, n: st.sel });
          if (typeof st.ctx.aoAprovar === 'function') try { st.ctx.aoAprovar(r); } catch (_) {}
          await atualizar(true);
          const h = dlg.querySelector('header .tit'); if (h) h.textContent += r.no_projeto ? ' · copiado para o projeto (prototipo/index.html)' : ' · aprovado';
          return;
        }
      }
    } catch (e) { alert(e.message); b.disabled = false; }
  });
  dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
  window.__novaPrototipo = { abrir, fechar };
})();
