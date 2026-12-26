/* NOVA — "NAVEGANDO" (ver a NOVA navegar ao vivo) e "MINHAS LISTAS" (listas feitas navegando).
   Back-end: src/navegador.js (navegador_ao_vivo/pausar/controle) e src/listas.js.
   • Navegando: a página ao vivo, o próximo clique destacado, a linha do tempo, Pausar / Assumir o controle / Parar,
     e a lista que está sendo preenchida, linha por linha.
   • Minhas listas: listas salvas, o que mudou na última atualização, Atualizar agora, agenda, Excel, Telegram.
   A tela abre sozinha quando a NOVA começa a navegar ou a montar uma lista (dá para desligar). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const D = document;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = r && r.result !== undefined ? r.result : r; if (x && x.error) throw new Error(x.error); return x || {}; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const quando = t => { const d = new Date(t), hoje = new Date(); return d.toDateString() === hoje.toDateString() ? 'hoje ' + hora(t) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + hora(t); };
  if (cfg.navegandoAuto === undefined) cfg.navegandoAuto = true;

  const css = D.createElement('style');
  css.textContent = `
  #navegando{width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#06080b;color:#e6edf3;font:14px/1.45 Inter,system-ui,sans-serif}
  #navegando[open]{display:flex;flex-direction:column}#navegando::backdrop{background:#000}
  #navegando *{box-sizing:border-box}
  #navegando button,#navegando select{font:inherit;color:inherit;cursor:pointer}
  #navegando .nv-top{display:flex;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid #141e27;flex-wrap:wrap}
  #navegando .nv-marca{font:600 12px Orbitron,'Space Grotesk',sans-serif;letter-spacing:.28em;color:var(--id-destaque,#7fd4ff)}
  #navegando .nv-aba{padding:8px 14px;border-radius:8px;border:0;background:transparent;color:#9fb0bf}
  #navegando .nv-aba.on{background:#11202b;color:#e6edf3;font-weight:600}
  #navegando .nv-st{margin-left:auto;display:flex;align-items:center;gap:8px;color:#9fb0bf;font-size:13px}
  #navegando .nv-ponto{width:8px;height:8px;border-radius:50%;background:#2f4553}
  #navegando .nv-ponto.vivo{background:var(--sem-sucesso,#4fd18b);animation:nvP 1.2s infinite}#navegando .nv-ponto.espera{background:var(--sem-aviso,#ffb84d)}
  @keyframes nvP{50%{opacity:.35}}@keyframes nvE{from{opacity:0;transform:translateY(-5px)}to{opacity:1;transform:none}}
  #navegando .nv-corpo{flex:1;overflow:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px}
  #navegando .nv-caixa{border:1px solid #1a2630;border-radius:14px;background:#0a0f14}
  #navegando .nv-rot{font-size:11.5px;color:#8597a6;text-transform:uppercase;letter-spacing:.12em}
  #navegando .nv-sel{height:32px;border-radius:8px;border:1px solid #2a3a47;background:#101820;color:inherit;font:inherit;padding:0 6px}
  #navegando .nv-btn{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid #2a3a47;background:#101820;font-weight:600}
  #navegando .nv-btn.prim{background:var(--id-destaque,#7fd4ff);color:#04141c;border-color:transparent}
  #navegando .nv-btn.perigo{border-color:#4a2a2a;background:#160d0d;color:#ffb4a8}
  #navegando .nv-btn.ativo{border-color:var(--sem-aviso,#ffb84d);background:#2a1d08;color:#ffd8a0}
  #navegando .nv-btn:disabled{opacity:.45;cursor:default}
  #navegando .nv-linha{display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start}
  #navegando .nv-tela{position:relative;background:#0d141b;border-radius:0 0 14px 14px;overflow:hidden;min-height:300px;display:flex;align-items:center;justify-content:center}
  #navegando .nv-quadro{position:relative;display:inline-block;max-width:100%;line-height:0}#navegando .nv-quadro .nv-alvo span,#navegando .nv-quadro .nv-controle div{line-height:1.4}#navegando .nv-tela img{display:block;max-width:100%;max-height:56vh;width:auto;height:auto}
  #navegando .nv-alvo{position:absolute;border:3px solid var(--sem-info,#38d6ff);border-radius:8px;box-shadow:0 0 18px rgba(56,214,255,.6);pointer-events:none;animation:nvP 1s infinite}
  #navegando .nv-alvo span{position:absolute;left:0;top:-24px;background:var(--sem-info,#38d6ff);color:#04141c;font-size:11px;font-weight:700;padding:2px 8px;border-radius:6px;white-space:nowrap}
  #navegando .nv-controle{position:absolute;inset:0;border:3px solid var(--sem-aviso,#ffb84d);pointer-events:none}
  #navegando .nv-controle div{position:absolute;right:12px;bottom:12px;background:#1d1407;color:#ffd8a0;border:1px solid #6b4a1a;padding:8px 12px;border-radius:8px;font-size:13px}
  #navegando .nv-url{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #1a2630;background:#0d141b;border-radius:14px 14px 0 0}
  #navegando .nv-url div{flex:1;min-width:0;padding:7px 12px;border-radius:8px;background:#071017;color:#b8c7d3;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #navegando .nv-chip{font-size:12px;color:var(--id-destaque,#7fd4ff);border:1px solid #1f4a5c;border-radius:20px;padding:3px 10px;white-space:nowrap}
  #navegando ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:220px;overflow:auto}
  #navegando ol li{display:flex;gap:10px;align-items:baseline;font-size:13.5px;color:#9fb0bf}
  #navegando ol li.ult{color:#e6edf3}#navegando ol li b{flex:none;width:44px;font-weight:400;color:#6f8292;font-variant-numeric:tabular-nums}
  #navegando table{width:100%;border-collapse:collapse;font-size:13px}
  #navegando th{text-align:left;font-weight:500;color:#8597a6;padding:7px 6px;border-bottom:1px solid #1a2630;white-space:nowrap}
  #navegando td{padding:8px 6px;border-bottom:1px solid #121c24;vertical-align:top}
  #navegando tr.nova{animation:nvE .5s ease-out;background:rgba(127,212,255,.06)}
  #navegando tr.sumiu td{opacity:.5;text-decoration:line-through}
  #navegando .nv-tag{font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:20px;white-space:nowrap}
  #navegando .t-baixou{background:#0f2f45;color:#9fdcff}#navegando .t-subiu{background:#3a2410;color:#ffc98a}#navegando .t-novo{background:#123a2a;color:#9ff0c4}#navegando .t-sumiu{background:#2a2f36;color:#b8c2cc}
  #navegando a{color:var(--sem-info,#7fd4ff);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
  #navegando .nv-barra{height:6px;border-radius:4px;background:#13202a;overflow:hidden}#navegando .nv-barra i{display:block;height:100%;background:var(--id-destaque,#7fd4ff);transition:width .6s}
  #navegando .nv-item{text-align:left;border:1px solid #1a2630;background:#0a0f14;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;width:100%}
  #navegando .nv-item.on{border-color:var(--id-destaque,#7fd4ff);background:#0d1a22}
  #navegando .nv-selo{margin-left:auto;font-size:11px;font-weight:700;color:#04141c;background:var(--sem-aviso,#ffb84d);border-radius:20px;padding:2px 8px}
  #navegando .nv-resumo{border:1px solid #2b2414;background:#120f08;border-radius:10px;padding:10px 12px;color:#ffdca6}
  #navegando .nv-vazio{color:#8597a6;padding:24px;text-align:center}
  #navegando .nv-muted{color:#8597a6;font-size:12.5px}`;
  D.head.append(css);
  const dlg = D.createElement('dialog'); dlg.id = 'navegando'; D.body.append(dlg);
  const st = { aba: 'nav', seq: 0, passos: [], vivo: null, poll: 0, listaAtiva: null, listas: [], sel: null, detalhe: null, vistas: new Set(), ocupado: false };

  function moldura() {
    dlg.innerHTML = `<div class="nv-top"><span class="nv-marca">N.O.V.A</span>
      <button class="nv-aba${st.aba === 'nav' ? ' on' : ''}" data-aba="nav">Navegando</button><button class="nv-aba${st.aba === 'listas' ? ' on' : ''}" data-aba="listas">Minhas listas</button>
      <span class="nv-st"><span class="nv-ponto" id="nvPonto"></span><span id="nvStatus"></span></span>
      <label class="nv-muted" style="display:flex;gap:6px;align-items:center" title="Padrão Luna (Codex), com uma tentativa pela Terra se necessário. Automático: o Gemini grátis e, se ele travar ou chegar no limite, a Luna do Codex (gasta o seu plano do ChatGPT, com limite por dia).">pesquisa:
        <select id="nvMotor" class="nv-sel"><option value="auto">Automático</option><option value="gemini">Gemini grátis</option><option value="luna">Luna (Codex)</option><option value="antigo">Antigo (Live)</option></select></label>
      <label class="nv-muted" style="display:flex;gap:6px;align-items:center" title="Rápido: várias buscas ao mesmo tempo (você vê uma delas e o resultado de todas). Acompanhar: uma busca por vez, todas à vista.">ritmo:
        <select id="nvModo" class="nv-sel"><option value="rapido">Rápido</option><option value="acompanhar">Acompanhar</option></select></label>
      <label class="nv-muted" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="nvAuto"${cfg.navegandoAuto ? ' checked' : ''}> abrir sozinha</label>
      <button class="nv-btn" data-a="fechar">Fechar</button></div><div class="nv-corpo" id="nvCorpo"></div>`;
    dlg.querySelector('#nvAuto').onchange = e => { cfg.navegandoAuto = e.target.checked; try { saveCfg(); } catch (_) {} };
    const sel = dlg.querySelector('#nvMotor'); sel.value = cfg.listaMotor || 'luna';
    const selM = dlg.querySelector('#nvModo');
    sys('pesquisa_lista_config', {}).then(r => { cfg.listaMotor = r.motor; sel.value = r.motor; selM.value = r.modo; sel.parentElement.title += ` Luna hoje: ${r.luna_hoje} de ${r.luna_por_dia}.`; }).catch(() => {});
    selM.onchange = () => sys('pesquisa_lista_config', { modo: selM.value }).catch(e => addMsg('⚠ ' + e.message, 'sys'));
    sel.onchange = () => sys('pesquisa_lista_config', { motor: sel.value }).then(r => { cfg.listaMotor = r.motor; try { saveCfg(); } catch (_) {} }).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  }
  sys('pesquisa_lista_config', {}).then(r => { cfg.listaMotor = r.motor; }).catch(() => {});   // o servidor guarda a escolha (o robô usa a mesma)

  /* ---------- aba Navegando ---------- */
  function montarNav() {
    const c = dlg.querySelector('#nvCorpo');
    c.innerHTML = `<section class="nv-caixa" style="padding:12px 16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap">
        <div style="flex:1 1 380px;min-width:0"><div class="nv-rot">Tarefa</div><div id="nvTarefa" style="font-size:16px;font-weight:600;margin-top:2px"></div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="nv-btn" data-a="pausar" id="nvPausar">Pausar</button><button class="nv-btn" data-a="controle" id="nvControle">Assumir o controle</button><button class="nv-btn perigo" data-a="parar">Parar</button></div></section>
      <div class="nv-linha">
        <section style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:12px">
          <div class="nv-caixa"><div class="nv-url"><div id="nvUrl">—</div><span class="nv-chip" id="nvChip">ao vivo</span></div>
            <div class="nv-tela" id="nvTela"><div class="nv-vazio">O navegador da NOVA está fechado. Peça algo como: “faz uma lista das oficinas mecânicas de São Roque com telefone e nota”.</div></div></div>
          <div class="nv-caixa" style="padding:12px 14px"><div class="nv-rot" style="margin-bottom:8px">O que ela está fazendo</div><ol id="nvPassos"></ol></div>
        </section>
        <section class="nv-caixa" style="flex:1 1 440px;min-width:0;padding:14px 16px;display:flex;flex-direction:column;gap:10px" id="nvLista"></section>
      </div>`;
    st.seq = 0; st.passos = [];
  }
  function desenharNav(v) {
    const ativo = v.aberto && !v.pausado && !v.controle;
    const ponto = dlg.querySelector('#nvPonto'), stt = dlg.querySelector('#nvStatus');
    if (ponto) ponto.className = 'nv-ponto' + (v.aberto ? (ativo ? ' vivo' : ' espera') : '');
    if (stt) stt.textContent = !v.aberto ? 'Navegador fechado' : v.controle ? 'Você está no controle' : v.pausado ? 'Pausada' : 'Navegando';
    if (st.aba !== 'nav') return;
    const $ = s => dlg.querySelector(s);
    $('#nvTarefa').textContent = v.tarefa || (st.listaAtiva && st.listaAtiva.tarefa) || '—';
    $('#nvUrl').textContent = v.url || '—'; $('#nvChip').textContent = v.controle ? 'você no controle' : v.carregando ? 'carregando…' : 'ao vivo';
    const bp = $('#nvPausar'), bc = $('#nvControle');
    bp.textContent = v.pausado ? 'Continuar' : 'Pausar'; bp.disabled = !v.aberto;
    bc.textContent = v.controle ? 'Devolver para a NOVA' : 'Assumir o controle'; bc.className = 'nv-btn' + (v.controle ? ' ativo' : ''); bc.disabled = !v.aberto;
    const tela = $('#nvTela');
    if (v.imagem) {
      let img = tela.querySelector('img'); if (!img) { tela.innerHTML = '<div class="nv-quadro"><img alt="Página que a NOVA está vendo"></div>'; img = tela.querySelector('img'); }
      img.src = v.imagem;
      const quadro = tela.querySelector('.nv-quadro');
      quadro.querySelectorAll('.nv-alvo,.nv-controle').forEach(e => e.remove());
      if (v.alvo) { const a = D.createElement('div'); a.className = 'nv-alvo'; Object.assign(a.style, { left: (v.alvo.x * 100) + '%', top: (v.alvo.y * 100) + '%', width: (v.alvo.w * 100) + '%', height: (v.alvo.h * 100) + '%' }); a.innerHTML = '<span>próximo clique</span>'; quadro.append(a); }
      if (v.controle) { const k = D.createElement('div'); k.className = 'nv-controle'; k.innerHTML = '<div>Você está no controle (na janela do navegador). A NOVA espera você devolver.</div>'; quadro.append(k); }
    } else if (!v.aberto && !tela.querySelector('.nv-vazio')) tela.innerHTML = '<div class="nv-vazio">O navegador da NOVA está fechado.</div>';
    for (const p of v.passos || []) st.passos.push(p);
    if (st.passos.length > 60) st.passos = st.passos.slice(-60);
    if ((v.passos || []).length || !$('#nvPassos').children.length) $('#nvPassos').innerHTML = st.passos.length ? st.passos.slice(-14).map((p, i, a) => `<li class="${i === a.length - 1 ? 'ult' : ''}"><b>${hora(p.t)}</b><span class="nv-ponto${i === a.length - 1 && ativo ? ' vivo' : ''}" style="flex:none;align-self:center"></span><span>${esc(p.texto)}</span></li>`).join('') : '<li>Nada ainda.</li>';
    const ol = $('#nvPassos'); ol.scrollTop = ol.scrollHeight;
    st.seq = v.seq || st.seq;
  }
  function desenharListaAtiva() {
    const box = dlg.querySelector('#nvLista'); if (!box) return;
    const l = st.listaAtiva;
    if (!l) { box.innerHTML = '<div class="nv-rot">Lista</div><div class="nv-muted">Quando você pedir uma lista (“faz uma lista de…”), ela aparece aqui e vai enchendo enquanto a NOVA navega.</div><button class="nv-btn" data-aba="listas" style="align-self:flex-start">Minhas listas</button>'; return; }
    const cols = l.colunas.slice(0, 3);
    const linhas = (l.linhas || []).filter(r => !r.sumiu).slice(-40).reverse();
    box.innerHTML = `<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><b style="font:600 17px 'Space Grotesk',Inter,sans-serif">${esc(l.nome)}</b><span class="nv-muted">${l.total} ${l.executando ? 'até agora' : 'itens'}</span></div>
      ${l.executando ? '<div class="nv-barra"><i style="width:' + Math.min(95, 8 + l.total * 4) + '%"></i></div>' : ''}
      <div style="overflow:auto;max-height:52vh"><table><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}<th>Fonte</th></tr></thead><tbody>
      ${linhas.map(r => { const nova = !st.vistas.has(r.id); st.vistas.add(r.id); return `<tr class="${nova ? 'nova' : ''}">${cols.map((c, i) => `<td style="${i ? 'white-space:nowrap;' : 'font-weight:600;'}${/^n[aã]o ach/i.test(r.valores[c] || '') ? 'color:var(--sem-aviso,#ffd27a)' : ''}">${esc(r.valores[c] || '—')}</td>`).join('')}<td>${r.fonte ? `<a data-link="${esc(r.fonte)}">abrir</a>` : ''}</td></tr>`; }).join('') || `<tr><td colspan="${cols.length + 1}" class="nv-muted">Procurando os primeiros itens…</td></tr>`}
      </tbody></table></div>
      <div class="nv-muted">Cada linha guarda de onde veio. Repetidas são juntadas.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="nv-btn prim" data-exportar="${esc(l.id)}">Exportar para Excel</button><button class="nv-btn" data-abrir-lista="${esc(l.id)}">Ver em Minhas listas</button></div>`;
  }
  async function tick() {
    clearTimeout(st.poll); if (!dlg.open) return;
    try {
      const v = await sys('navegador_ao_vivo', { desde: st.seq, imagem: st.aba === 'nav', largura: Math.min(1400, Math.round((dlg.clientWidth || 1200) * 0.62)) });
      st.vivo = v; desenharNav(v);
      const l = await sys('lista_listar', {});
      const ativa = v.pesquisa && !v.pesquisa.fim ? l.listas.find(x => x.id === v.pesquisa.lista) : l.listas.find(x => x.executando) || (st.listaAtiva && l.listas.find(x => x.id === st.listaAtiva.id));
      if (ativa && st.aba === 'nav') { st.listaAtiva = await sys('lista_ver', { lista: ativa.id }); desenharListaAtiva(); }
      else if (st.aba === 'nav' && !st.listaAtiva) desenharListaAtiva();
      if (st.aba === 'listas' && JSON.stringify(l.listas.map(x => [x.id, x.total, x.executando, x.atualizada])) !== JSON.stringify(st.listas.map(x => [x.id, x.total, x.executando, x.atualizada]))) { st.listas = l.listas; desenharListas(); }
      st.poll = setTimeout(tick, v.aberto && st.aba === 'nav' ? 800 : 3000);
    } catch (_) { st.poll = setTimeout(tick, 3000); }
  }

  /* ---------- aba Minhas listas ---------- */
  const AGENDAS = [['', 'Sem agenda'], ['todo dia 08:00', 'Todo dia às 08:00'], ['dias úteis 08:00', 'Dias úteis às 08:00'], ['toda segunda 09:00', 'Toda segunda às 09:00'], ['a cada 6 horas', 'A cada 6 horas']];
  async function desenharListas() {
    const c = dlg.querySelector('#nvCorpo'); if (!c || st.aba !== 'listas') return;
    if (!st.listas.length) { c.innerHTML = '<div class="nv-vazio">Nenhuma lista ainda. Peça para a NOVA: “faz uma lista de RTX 4070 à venda com preço e loja”.</div>'; return; }
    if (!st.sel || !st.listas.some(x => x.id === st.sel)) st.sel = st.listas[0].id;
    try { st.detalhe = await sys('lista_ver', { lista: st.sel }); } catch (e) { st.detalhe = null; }
    const d = st.detalhe;
    const tagCls = t => 't-' + t;
    const ag = d && d.agenda || '';
    c.innerHTML = `<div class="nv-linha">
      <aside style="flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:10px">${st.listas.map(l => `<button class="nv-item${l.id === st.sel ? ' on' : ''}" data-sel="${esc(l.id)}">
        <span style="display:flex;align-items:center;gap:8px;width:100%"><b style="font-size:15px">${esc(l.nome)}</b>${l.executando ? '<span class="nv-selo" style="background:var(--id-destaque,#7fd4ff)">atualizando</span>' : l.mudancas ? `<span class="nv-selo">${l.mudancas} mudança${l.mudancas > 1 ? 's' : ''}</span>` : ''}</span>
        <span class="nv-muted">${l.total} itens · ${esc(l.agenda || 'sem agenda')}</span><span class="nv-muted" style="font-size:12px">Atualizada ${quando(l.atualizada)}</span></button>`).join('')}</aside>
      ${d ? `<section class="nv-caixa" style="flex:999 1 620px;min-width:0;padding:16px 18px;display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap"><b style="font:600 21px 'Space Grotesk',Inter,sans-serif">${esc(d.nome)}</b><span class="nv-muted">${d.total} itens · atualizada ${quando(d.atualizada)}</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button class="nv-btn prim" data-a="atualizar"${d.executando ? ' disabled' : ''}>${d.executando ? 'Atualizando…' : 'Atualizar agora'}</button>
          <select class="nv-btn" id="nvAgenda" aria-label="Agenda de atualização">${AGENDAS.map(([v, t]) => `<option value="${esc(v)}"${v === ag ? ' selected' : ''}>${t}</option>`).join('')}${ag && !AGENDAS.some(x => x[0] === ag) ? `<option selected value="${esc(ag)}">${esc(ag)}</option>` : ''}</select>
          <button class="nv-btn" data-exportar="${esc(d.id)}">Exportar para Excel</button>
          <label class="nv-btn" style="display:inline-flex;align-items:center;gap:8px"><input type="checkbox" id="nvTelegram"${d.telegram ? ' checked' : ''}> Avisar no Telegram quando mudar</label>
          <button class="nv-btn" data-aba="nav">Ver ela navegando</button>
          <button class="nv-btn perigo" data-a="apagar">Apagar</button></div>
        ${d.historico.length ? `<div class="nv-resumo">${esc(quando(d.historico[0].t))}: ${esc(d.historico[0].texto)}.</div>` : ''}
        <div style="overflow-x:auto"><table><thead><tr>${d.colunas.map(c => `<th>${esc(c)}</th>`).join('')}<th>Mudança</th><th>Link</th></tr></thead><tbody>
          ${d.linhas.map(r => `<tr class="${r.sumiu ? 'sumiu' : ''}">${d.colunas.map((c, i) => `<td${i ? '' : ' style="font-weight:600"'}>${esc(r.valores[c] || '—')}</td>`).join('')}<td>${r.mudanca ? `<span class="nv-tag ${tagCls(r.mudanca.tipo)}">${esc(r.mudanca.texto)}</span>` : '<span class="nv-muted">igual</span>'}</td><td>${r.fonte ? `<a data-link="${esc(r.fonte)}">fonte</a>` : ''}</td></tr>`).join('')}
        </tbody></table></div>
        ${d.historico.length ? `<div><div class="nv-rot" style="margin-bottom:6px">Histórico</div>${d.historico.map(h => `<div class="nv-muted" style="font-size:13px">${esc(quando(h.t))} · ${esc(h.texto)}</div>`).join('')}</div>` : ''}
        ${d.tarefa ? `<div class="nv-muted">Pedido original: “${esc(d.tarefa)}”</div>` : ''}
      </section>` : ''}</div>`;
    const ag2 = c.querySelector('#nvAgenda'); if (ag2) ag2.onchange = async () => { try { await sys('lista_configurar', { lista: d.id, agenda: ag2.value }); st.listas = []; tick(); } catch (e) { alert(e.message); } };
    const tg = c.querySelector('#nvTelegram'); if (tg) tg.onchange = async () => { try { await sys('lista_configurar', { lista: d.id, telegram: tg.checked }); } catch (e) { alert(e.message); tg.checked = !tg.checked; } };
  }

  /* ---------- ações ---------- */
  dlg.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-aba],[data-a],[data-sel],[data-link],[data-exportar],[data-abrir-lista]'); if (!t) return;
    const ds = t.dataset;
    try {
      if (ds.aba) return trocarAba(ds.aba);
      if (ds.sel) { st.sel = ds.sel; return desenharListas(); }
      if (ds.link) return sysCall('abrir_site', { url: ds.link });
      if (ds.abrirLista) { st.sel = ds.abrirLista; return trocarAba('listas'); }
      if (ds.exportar) { const r = await sys('lista_exportar', { lista: ds.exportar }); try { await sysCall('mostrar_no_explorador', { caminho: r.arquivo }); } catch (_) {} addMsg('Lista exportada: ' + r.arquivo, 'sys'); return; }
      switch (ds.a) {
        case 'fechar': return fechar();
        case 'pausar': await sys('navegador_pausar', { pausado: !(st.vivo && st.vivo.pausado) }); return tick();
        case 'controle': await sys('navegador_controle', { ativo: !(st.vivo && st.vivo.controle) }); return tick();
        case 'parar': await sys('navegador_pausar', { pausado: false }); await sys('navegador_controle', { ativo: false }).catch(() => {}); await sys('navegador_fechar', {}); try { window.novaPararTudo && window.novaPararTudo(); } catch (_) {} return tick();
        case 'atualizar': { const d = st.detalhe; if (!d) return; trocarAba('nav'); st.listaAtiva = d; processInput(`atualiza a lista "${d.nome}"`); return; }
        case 'apagar': { const d = st.detalhe; if (!d || !confirm(`Apagar a lista "${d.nome}"? (fica guardada na pasta da NOVA)`)) return; await sys('lista_apagar', { lista: d.id }); st.sel = null; st.listas = []; return tick(); }
      }
    } catch (e) { alert(e.message); }
  });
  function trocarAba(a) { st.aba = a; moldura(); if (a === 'nav') { montarNav(); desenharListaAtiva(); } else { st.listas = []; } tick(); }
  function abrir(aba = 'nav') { if (!dlg.open) dlg.showModal(); trocarAba(aba); }
  function fechar() { clearTimeout(st.poll); try { dlg.close(); } catch (_) {} }
  dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
  window.__novaNavegando = { abrir, fechar };
  // modo ao vivo (voz): ao navegar ou montar lista, fala pouco — o passo a passo fica na tela Navegando
  if (typeof buildSystemPrompt === 'function') {
    const _bsp = buildSystemPrompt;
    buildSystemPrompt = function (live, ...r) {
      const s = _bsp.call(this, live, ...r);
      return live ? s + '\nLISTAS: pedido de lista ("faz uma lista de…", "atualiza a lista…") → chame fazer_lista com o pedido inteiro e diga só uma frase; nunca monte listas com a busca do Google.' + '\nNAVEGAR E LISTAS POR VOZ: ao usar o navegador da NOVA ou montar/atualizar uma lista, diga só UMA frase curta no começo (ex.: "Vou montar a lista, pode acompanhar na tela Navegando") e NÃO narre cada clique ou página; continue chamando as ferramentas até terminar e, no fim, fale o resumo em 1 ou 2 frases. Se a ação voltar "em andamento", espere o resultado antes de seguir.' : s;
    };
  }

  /* ---------- ligação com a IA ---------- */
  let ultimoPedido = '', ultimoPedidoT = 0;
  // o pedido que está sendo feito agora: no modo ao vivo é o que você FALOU (transcrição); digitado só se for recente
  const pedidoAtual = () => (window.Live && window.Live.on && window.Live.waitText) ? String(window.Live.waitText).trim().slice(0, 300) : (Date.now() - ultimoPedidoT < 3 * 60e3 ? ultimoPedido : '');
  /* ---------- montar lista: trabalho próprio (não depende do modelo escolher a ferramenta certa) ----------
     Reconhece "faz/monta/cria uma lista de…" e "atualiza a lista X". Roda no chat de texto (Groq/Gemini), mesmo com o
     Live ligado, com SÓ as ferramentas de navegador e de lista liberadas; o Live apenas avisa e lê o resumo no fim. */
  const nrm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const OUTRAS_LISTAS = /\blista (?:de |da |das |do |dos )?(?:compras?|mercado|supermercado|tarefas?|afazeres|reproducao|musicas?|playlist|contatos|desejos)\b/;
  function pedidoDeLista(raw) {
    const ent = String(raw || '').trim(); if (!ent) return null;
    const semNome = (window.NovaEscuta && window.NovaEscuta.chamado(ent, cfg.name)) ?? ent;
    const n = nrm(semNome).replace(/^(?:por favor|ei|oi|ok)[, ]+/, '');
    if (OUTRAS_LISTAS.test(n) || /\bminhas listas\b/.test(n)) return null;
    const at = n.match(/^(?:atualiza|atualize|atualizar|refaz|refaca)(?: a| essa| aquela)? lista\b(?: d[aeo]s?)? ?(.*)$/);
    if (/^(?:liste|ache|encontre|busque|pesquise|procure) (?:\d{1,2}|duas?|dois|tres|quatro|cinco|dez) /.test(n) && !/\b(meus?|minhas?|tarefas?|arquivos?|agenda|notas?|documentos?|contatos?)\b/.test(n)
        || /^(?:monte|monta|montar) (?:um |uma |\d+ )?(?:pcs?|computadores?|configuracoes? de pc)\b/.test(n)) return { tipo:'criar', texto:semNome };
    if (at) return { tipo: 'atualizar', nome: at[1].replace(/[.!?]+$/, '').trim(), texto: semNome };
    if (/^(?:(?:me |pra mim )?(?:faz|faca|fazer|faiz|fais|monta|monte|montar|cria|crie|criar|gera|gere|gerar|prepara|prepare|quero|queria|preciso de|preciso|manda|levanta|levante)\b.{0,40}?\blista\b|lista (?:de|com|das|dos|do|da)\b)/.test(n)) return { tipo: 'criar', texto: semNome };
    return null;
  }
  const FERR_LISTA = ['lista_criar', 'lista_adicionar_da_pagina', 'lista_adicionar', 'lista_concluir', 'lista_atualizar_iniciar', 'lista_ver', 'navegador_extrair_itens', 'navegador_abrir', 'navegador_ler', 'navegador_procurar', 'navegador_rolar', 'navegador_clicar', 'navegador_digitar', 'navegador_voltar'];
  let trabalho = null;
  /* quem faz o trabalho: 1) conexão de trabalho do Gemini Live (não gasta o Groq), 2) chat de texto preferindo o Gemini,
     3) o Groq só como reserva do chat. Devolve o resumo final da IA. */
  async function rodarTrabalho(prompt, ferramentas, rotulo) {
    if (cfg.listasMotor !== 'texto' && window.novaTrabalhoLive && (cfg.key || window.novaLiveUrl)) {
      try {
        const r = await window.novaTrabalhoLive({ prompt, ferramentas, fim: 'lista_concluir', minutos: 14, rotulo,
          sistema: 'Você é a NOVA montando ou atualizando uma LISTA navegando na internet, em segundo plano. Siga a tarefa à risca com as ferramentas do navegador e de lista.' });
        st.motor = 'Gemini Live'; return r.texto;
      } catch (e) { try { addMsg('Lista: o Gemini Live não aceitou o trabalho agora (' + e.message + '); seguindo pelo Gemini.', 'sys'); } catch (_) {} }
    }
    st.motor = 'chat de texto';
    window.__semLive = true; window.__preferirGemini = true;
    const antes = typeof history !== 'undefined' ? history.length : 0;
    try {
      await Promise.race([processInput(prompt), new Promise((_, n) => setTimeout(() => n(new Error('A lista passou de 15 minutos.')), 15 * 60e3))]);
      const novo = typeof history !== 'undefined' ? history.slice(antes).filter(m => m.role === 'model') : [];
      return (novo.length ? (novo[novo.length - 1].parts || []).map(p => p.text || '').join(' ') : '').trim();
    } finally { window.__semLive = false; window.__preferirGemini = false; }
  }
  const avisar = t => { try { if (window.Live && window.Live.on) { addMsg(t, 'sys'); window.liveAnnounce(t); } else reply(t); } catch (_) {} };
  async function montarLista(ped) {
    if (trabalho) { avisar(`Ainda estou montando a lista "${trabalho.texto.slice(0, 60)}". Acompanhe na tela Navegando.`); return false; }
    let alvo = null;
    if (ped.tipo === 'atualizar') {
      const l = (await sys('lista_listar', {})).listas;
      const parecidas = ped.nome ? l.filter(x => nrm(x.nome).includes(nrm(ped.nome)) || nrm(ped.nome).includes(nrm(x.nome))) : [];
      alvo = ped.nome ? parecidas.find(x => nrm(x.nome) === nrm(ped.nome)) : l[0];
      if (!alvo && parecidas.length > 1) { avisar('Encontrei várias listas parecidas. Diga o nome completo.'); abrir('listas'); return false; }
      alvo ||= parecidas[0];
      if (!alvo) { avisar(ped.nome ? `Não achei a lista "${ped.nome}". Abri as suas listas.` : 'Você ainda não tem listas.'); abrir('listas'); return true; }
    }
    const trabalhoInicio = Date.now(); trabalho = { texto: ped.texto, inicio: trabalhoInicio }; window.__novaNavegando.ultimaLista = trabalhoInicio;
    ultimoPedido = ped.texto; ultimoPedidoT = Date.now();
    // PESQUISADOR DO SERVIDOR (padrão): o código conduz e a IA só planeja/lê; aqui só acompanha e avisa no fim
    if (cfg.listaMotor !== 'antigo') {
      try { return await pesquisarNoServidor(ped, alvo); } finally { trabalho = null; }
    }
    sysCall('navegador_tarefa', { texto: alvo ? 'Atualizar a lista ' + alvo.nome : ped.texto }).catch(() => {});
    sysCall('navegador_trabalho', { estado: 'inicio', titulo: alvo ? 'Atualizar a lista ' + alvo.nome : ped.texto }).catch(() => {});   // o robô passa a mostrar a navegação
    st.listaAtiva = null; st.vistas = new Set();
    if (cfg.navegandoAuto) abrir('nav');
    if (!ped.doRobo) avisar(alvo ? `Vou atualizar a lista ${alvo.nome}. Pode acompanhar na tela Navegando.` : 'Vou montar a lista navegando. Pode acompanhar na tela Navegando; aviso quando terminar.');   // pelo robô: ele já avisou
    const hoje = new Date().toLocaleDateString('pt-BR');
    const prompt = alvo
      ? `TAREFA (siga à risca): atualizar a lista "${alvo.nome}" (id ${alvo.id}). 1) lista_atualizar_iniciar({lista:"${alvo.id}"}) — ela devolve o pedido original. 2) Navegue com o navegador da NOVA como no pedido original. 3) Em cada página, lista_adicionar_da_pagina({lista:"${alvo.id}"}) (separa os resultados e já coloca na lista; mais:true para carregar mais). Só se não houver itens separados: navegador_ler e lista_adicionar. 4) No fim, lista_concluir({lista:"${alvo.id}", completa:true}) (false se não conseguiu ver tudo). Depois responda em 1-2 frases o que mudou.`
      : `TAREFA (siga à risca): montar uma LISTA navegando na internet. Pedido do usuário: "${ped.texto}". Hoje é ${hoje}.
` +
        `1) lista_criar com um nome curto e as colunas pedidas (se ele não disse, escolha as úteis; a 1ª coluna identifica o item, ex.: Nome ou Produto; inclua endereço/telefone/nota para lugares, preço/loja/link para produtos; pedido com várias partes: 1ª coluna Produto e outra coluna Peça), e tarefa = o pedido.
` +
        `2) navegador_abrir DIRETO numa página de busca (nunca a página inicial de um site): lugares/empresas/serviços → https://www.google.com/maps/search/<busca com a cidade>; produtos e preços → https://www.kabum.com.br/busca/<termo-com-hifens> (informática e eletrônicos; a melhor) ou, se não for disso, https://lista.mercadolivre.com.br/<termo-com-hifens> (pode bloquear: aí use https://www.google.com/search?q=<busca>&udm=28); o resto → https://www.google.com/search?q=<busca>. Corrija nomes de cidade que vieram errados da fala (ex.: "São Rock" = São Roque-SP).
` +
        `   Pedido com VÁRIAS PARTES (ex.: "peças para montar um PC até R$ 5000"): faça uma busca para cada parte (processador, placa-mãe, memória RAM, SSD, placa de vídeo, fonte, gabinete…) e em cada uma lista_adicionar_da_pagina({lista:<id>, maximo:3, fixos:"<coluna da parte>=<parte>"}). Com orçamento, busque modelos que caibam nele (ex.: "placa de vídeo RTX 4060") e no fim diga uma combinação sugerida com o total.
` +
        `3) lista_adicionar_da_pagina({lista:<id>}): separa os resultados da página (no Maps, cada estabelecimento; em lojas, cada produto) e JÁ coloca na lista com as colunas preenchidas. NÃO precisa montar os itens você mesma.
` +
        `4) Faltou item? lista_adicionar_da_pagina({lista:<id>, mais:true}) carrega mais resultados. Continue até ter a quantidade pedida (se não disse, cerca de 10). Só se a página não tiver itens separados: navegador_ler e lista_adicionar com objetos {<coluna>: valor, fonte: url}.
` +
        `5) lista_concluir. Depois responda em 1-2 frases quantos itens achou e que a lista está em Minhas listas.
` +
        `Use SÓ as ferramentas do navegador e de lista (as outras estão bloqueadas). Não compre, não envie nada, não faça login.`;
    window.__agenteAtivo = { nome: 'Listas', ferramentas: FERR_LISTA, run: null };
    window.__mostrarComo = (alvo ? '📋 Atualizar a lista: ' + alvo.nome : '📋 Lista: ' + ped.texto).slice(0, 160);
    let resumo = '';
    try { resumo = await rodarTrabalho(prompt, FERR_LISTA, 'lista'); }
    catch (e) { resumo = 'A lista parou: ' + e.message + ' O que já foi achado ficou salvo em Minhas listas.'; }
    finally { window.__agenteAtivo = null; window.__mostrarComo = null; trabalho = null; }
    // a passada ficou aberta (a IA parou antes do fim): fecha como parcial, para não ficar "atualizando" para sempre
    try { for (const l of (await sys('lista_listar', {})).listas) if (l.executando) { const r = await sys('lista_concluir', { lista: l.id, completa: false, forcar: true }); if (!resumo) resumo = `Lista ${l.nome}: ${r.resumo}.`; } } catch (_) {}
    // deu certo? (alguma lista mexida depois do começo e com itens)
    let feita = null; try { feita = (await sys('lista_listar', {})).listas.find(l => new Date(l.atualizada).getTime() >= trabalhoInicio - 1000 && l.total > 0); } catch (_) {}
    // o robô sai do modo navegando; com a lista pronta, abre a folha que vai escrevendo os itens
    const final = feita ? (resumo || `A lista ${feita.nome} ficou com ${feita.total} itens e está em Minhas listas.`) : 'Não consegui montar a lista' + (resumo ? ': ' + resumo : '. A IA não respondeu (pode ser o limite do dia); veja a mensagem na conversa.');
    sysCall('navegador_trabalho', { estado: 'fim', ok: !!feita, lista: feita ? feita.id : '', motivo: feita ? '' : final.slice(0, 300) }).catch(() => {});
    if (ped.doRobo) { if (!feita) addMsg(final, 'sys'); }
    else if (window.Live && window.Live.on) window.liveAnnounce(feita ? `A lista terminou. Resumo: ${final.slice(0, 600)}. Conte ao usuário em 1 ou 2 frases.` : final.slice(0, 400));
    else if (!feita) addMsg(final, 'sys');
    return true;
  }
  async function pesquisarNoServidor(ped, alvo) {
    st.listaAtiva = null; st.vistas = new Set();
    if (cfg.navegandoAuto && !ped.doRobo) abrir('nav');
    const r = await sys('pesquisa_lista', { pedido: alvo ? 'atualiza a lista ' + alvo.nome : ped.texto, ...(alvo ? { atualizar: alvo.id } : {}) });
    if (r.ocupado) { avisar(r.aviso); return false; }
    if (!ped.doRobo) avisar(alvo ? `Vou atualizar a lista ${alvo.nome}. Pode acompanhar na tela Navegando.` : 'Vou montar a lista navegando. Pode acompanhar na tela Navegando; aviso quando terminar.');
    let s; for (;;) { await new Promise(ok => setTimeout(ok, 1500)); try { s = (await sys('pesquisa_lista_status', {})).atual; } catch (_) { continue; } if (!s || s.id !== r.id || s.fim) break; }
    if (!s || s.id !== r.id) return true;
    const final = s.resumo || (s.ok ? `A lista ${s.nome} ficou com ${s.total} itens e está em Minhas listas.` : 'Não consegui montar a lista' + (s.erro ? ': ' + s.erro : '.'));
    if (ped.doRobo) { if (!s.ok) addMsg(final, 'sys'); }
    else if (window.Live && window.Live.on) window.liveAnnounce(s.ok ? `A lista terminou. Resumo: ${final.slice(0, 600)}. Conte ao usuário em 1 ou 2 frases.` : final.slice(0, 400));
    else { addMsg((s.ok ? '📋 ' : '') + final, s.ok ? 'bot' : 'sys'); if (s.ok && typeof speak === 'function') { try { speak(final.slice(0, 300)); } catch (_) {} } }
    return true;
  }
  window.__novaNavegando.pedidoDeLista = pedidoDeLista;
  // pedido feito no ROBÔ (escrito ou falado): chega pela fila de comandos; a NOVA monta escondida e o robô mostra
  (window.__novaCmdHandlers ||= {}).lista = d => {
    const t = String((d && d.texto) || '').trim(); if (!t || window.NovaLocked) return;
    const p = pedidoDeLista(t) || { tipo: /^\s*atualiz/i.test(t) ? 'atualizar' : 'criar', nome: '', texto: t };
    montarLista({ ...p, doRobo: true });
  };
  window.__novaNavegando.ocupado = () => !!trabalho;   // lista sendo montada em segundo plano
  // tela Montar PC: "abre o montador", "monta um PC para um cliente" (com valor ou uso, já procura as peças)
  LOCAL_TOOLS.montador_abrir = () => sys('montador_abrir', {}).then(() => ({ aberto: true, instrucao: 'Diga só que abriu a tela Montar PC.' }));
  TOOL_DECLS.push({ name: 'montador_abrir', description: 'Abre a tela Montar PC: três configurações lado a lado, margem dele e orçamento do cliente ("abre o montar PC", "mostra o PC que você montou", "orçamento de PC"). Para PROCURAR peças com um valor ("monta um PC gamer até 5 mil"), use fazer_lista.', parameters: { type: 'OBJECT', properties: {} } });
  if (typeof ACTION_LABEL !== 'undefined') ACTION_LABEL.montador_abrir = 'Abrindo Montar PC';
  const abreMontador = t => { const n = nrm(t).replace(/[.!?]+$/, ''); return /^(abre|abrir|mostra|abra|quero ver)( o| a)?( tela)?( de)? (montador( de pc)?|montar pc|orcamentos? de pc|pcs? que (voce|vc) montou)$/.test(n) || /^(monta|monte|montar|faz|fazer|faca)( um)?( orcamento de)? (pc|computador)( para| pra)?( um| o)? cliente$/.test(n); };
  window.novaCapturarLista = raw => { if (!window.__agenteAtivo && !window.NovaLocked && abreMontador((window.NovaEscuta && window.NovaEscuta.chamado(String(raw || ''), cfg.name)) ?? raw)) { sys('montador_abrir', {}).then(() => reply('Abri a tela Montar PC.')).catch(e => addMsg('⚠ ' + e.message, 'sys')); return true; } if (window.__agenteAtivo || window.NovaLocked) return false; const p = pedidoDeLista(raw); if (!p) return false; montarLista(p); return true; };

  const _pi = processInput;
  processInput = function (text, ...rest) {
    const t = String(text || ''); if (t.trim()) { ultimoPedido = t.trim(); ultimoPedidoT = Date.now(); }
    if (!window.__agenteAtivo && !pendingConfirm && window.novaCapturarLista(t)) { addMsg(t, 'user'); return Promise.resolve(); }
    // atualização agendada de uma lista (especialista criado em lista_configurar): roda pela conexão de trabalho do Live
    const ag = window.__agenteAtivo;
    if (ag && /^Atualizar lista /.test(ag.nome || '') && !window.__semLive && !window.__listaAgendada) {
      window.__listaAgendada = true;
      return (async () => {
        try {
          if (window.__mostrarComo) { addMsg(window.__mostrarComo, 'user'); window.__mostrarComo = null; }
          let fim;
          if (cfg.listaMotor !== 'antigo') {   // pelo pesquisador do servidor
            const nomeL = ag.nome.replace(/^Atualizar lista\s+/, '');
            const r0 = await sys('pesquisa_lista', { pedido: 'atualiza a lista ' + nomeL, atualizar: nomeL });
            let s1 = r0; if (!r0.ocupado) for (;;) { await new Promise(ok => setTimeout(ok, 2000)); s1 = (await sys('pesquisa_lista_status', {})).atual; if (!s1 || s1.id !== r0.id || s1.fim) break; }
            fim = r0.ocupado ? r0.aviso : s1 && s1.ok ? (s1.resumo || `Lista ${s1.nome} atualizada.`) : 'Não consegui atualizar a lista' + (s1 && s1.erro ? ': ' + s1.erro : '.');
          } else fim = (await rodarTrabalho(t, ag.ferramentas && ag.ferramentas.length ? ag.ferramentas : FERR_LISTA, 'lista agendada')) || 'Atualização da lista feita.';
          addMsg(fim, 'bot'); if (typeof history !== 'undefined') history.push({ role: 'model', parts: [{ text: fim }] });
        } finally { window.__listaAgendada = false; }
      })();
    }
    if (/^(abre |abrir |mostra |ver )?(as )?minhas listas\.?$/i.test(t.trim())) { abrir('listas'); return reply('Abri as suas listas.'); }
    if (/^(me )?(mostra|deixa eu ver|quero ver) (ela|a nova|voce) navegando\.?$/i.test(t.trim())) { abrir('nav'); return reply('Abri a tela Navegando.'); }
    return _pi.call(this, text, ...rest);
  };
  const autoAbrir = () => { if (cfg.navegandoAuto && !dlg.open && !window.NovaLocked && !(window.novaPresenca && window.novaPresenca.privada)) abrir('nav'); };
  // a tarefa mostrada na tela é o pedido que fez a NOVA abrir o navegador
  const _abrirNav = LOCAL_TOOLS.navegador_abrir;
  if (_abrirNav) LOCAL_TOOLS.navegador_abrir = async a => { const p = pedidoAtual(); if (p) sysCall('navegador_tarefa', { texto: p }).catch(() => {}); autoAbrir(); return _abrirNav(a); };
  const L = n => async a => sys(n, a || {});
  Object.assign(LOCAL_TOOLS, {
    lista_criar: async a => { const p = (a && a.tarefa) || pedidoAtual(); const r = await sys('lista_criar', { ...(a || {}), tarefa: p }); st.listaAtiva = null; st.vistas = new Set(); if (p) sysCall('navegador_tarefa', { texto: p }).catch(() => {}); autoAbrir(); return r; },
    lista_adicionar: L('lista_adicionar'), lista_concluir: async a => { const r = await sys('lista_concluir', a || {}); return { ...r, instrucao: 'Conte ao usuário em 1-2 frases o resumo e que a lista está em Minhas listas (dá para exportar para Excel).' }; },
    lista_atualizar_iniciar: async a => { const r = await sys('lista_atualizar_iniciar', a || {}); autoAbrir(); return r; },
    lista_ver: async a => { const r = await sys('lista_ver', a || {}); return { ...r, linhas: r.linhas.slice(0, 60) }; },
    lista_listar: L('lista_listar'), lista_exportar: L('lista_exportar'), lista_configurar: L('lista_configurar'),
    lista_adicionar_da_pagina: async a => { const r = await sys('lista_adicionar_da_pagina', a || {}); return r; },
    navegador_extrair_itens: async a => { const r = await sys('navegador_extrair_itens', a || {}); return { ...r, itens: (r.itens || []).map(x => ({ nome: x.nome || undefined, texto: x.texto, link: x.link })) }; },
    controle_lista: args => sys('robo_executar', { nome:'controle_lista', args }),
    abrir_minhas_listas: async () => { abrir('listas'); return { aberto: true }; },
    fazer_lista: async ({ pedido = '' } = {}) => {
      const p = pedidoDeLista(pedido) || { tipo: /^\s*atualiz/i.test(pedido) ? 'atualizar' : 'criar', nome: '', texto: String(pedido || ultimoPedido).trim() };
      if (!p.texto) return { erro: 'Diga o que a lista deve ter.' };
      montarLista(p);
      return { comecou: true, instrucao: 'A NOVA começou a montar a lista sozinha (aparece na tela Navegando). Diga só UMA frase curta confirmando; NÃO pesquise nem liste nada você mesma: o resultado chega depois.' };
    },
    abrir_navegando: async () => { abrir('nav'); return { aberto: true }; },
  });
  TOOL_DECLS.push(
    { name: 'lista_criar', description: 'LISTAS: começa uma lista feita navegando na internet ("faz uma lista de oficinas em São Roque com telefone e nota", "lista de RTX 4070 à venda com preço"). Depois navegue (navegador_abrir/ler/procurar/rolar/clicar) e vá chamando lista_adicionar a cada página; no fim lista_concluir.',
      parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING', description: 'Nome curto da lista' }, colunas: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Colunas, a 1ª identifica o item (ex.: nome, telefone, endereço, nota)' }, tarefa: { type: 'STRING', description: 'O pedido do usuário, como ele disse' } }, required: ['nome', 'colunas'] } },
    { name: 'lista_adicionar_da_pagina', description: 'LISTAS (use esta para montar): separa os resultados da página aberta no navegador da NOVA (Google Maps, loja, busca) e JÁ coloca na lista, com as colunas preenchidas (nome, nota, endereço, telefone, preço…) e o link. mais=true rola e traz mais resultados; maximo limita quantos desta página; fixos põe o mesmo valor em todos os itens desta página (ex.: "Componente=Placa de vídeo").',
      parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING', description: 'id ou nome da lista' }, mais: { type: 'BOOLEAN' }, maximo: { type: 'NUMBER' }, fixos: { type: 'STRING', description: 'Coluna=valor; Coluna2=valor' } }, required: ['lista'] } },
    { name: 'lista_adicionar', description: 'LISTAS: adiciona itens escritos por você (até 100), quando lista_adicionar_da_pagina não serve. Cada item é um objeto com as colunas da lista como chaves (ex.: {"Nome":"Cel Fix","Telefone":"(11) 9…"}) e "fonte" (URL). Repetidos são juntados.',
      parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING', description: 'id ou nome da lista' }, itens: { type: 'ARRAY', items: { type: 'OBJECT' } } }, required: ['lista', 'itens'] } },
    { name: 'lista_concluir', description: 'LISTAS: termina a passada (criação ou atualização). completa=false se não deu para ver tudo. Devolve o resumo (o que mudou). Uma lista nova vazia só fecha com forcar=true, depois de tentar navegador_extrair_itens.',
      parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING' }, completa: { type: 'BOOLEAN' }, forcar: { type: 'BOOLEAN' } }, required: ['lista'] } },
    { name: 'lista_atualizar_iniciar', description: 'LISTAS: começa a ATUALIZAR uma lista existente ("atualiza a lista das RTX"): devolve a tarefa original; navegue de novo, lista_adicionar com tudo e lista_concluir.',
      parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING' } }, required: ['lista'] } },
    { name: 'navegador_extrair_itens', description: 'NAVEGADOR/LISTAS: separa os itens repetidos da página aberta (resultados do Google Maps, produtos de uma loja, cards de busca), cada um com o texto e o link. Use para montar listas. mais=true rola e carrega mais resultados.',
      parameters: { type: 'OBJECT', properties: { mais: { type: 'BOOLEAN' }, maximo: { type: 'NUMBER' } } } },
    { name: 'lista_ver', description: 'LISTAS: mostra os itens de uma lista.', parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING' } }, required: ['lista'] } },
    { name: 'lista_listar', description: 'LISTAS: as listas salvas (nome, itens, agenda, mudanças).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'lista_exportar', description: 'LISTAS: exporta para Excel (Documentos\\NOVA Listas).', parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING' } }, required: ['lista'] } },
    { name: 'lista_configurar', description: 'LISTAS: agenda de atualização ("todo dia 08:00", "dias úteis 08:00", "toda segunda 09:00", "a cada 6 horas"; vazio tira) e aviso no Telegram quando mudar.',
      parameters: { type: 'OBJECT', properties: { lista: { type: 'STRING' }, agenda: { type: 'STRING' }, telegram: { type: 'BOOLEAN' } }, required: ['lista'] } },
    { name:'controle_lista', description:'Pausar, continuar, assumir ou cancelar a pesquisa de lista atual. Para saber quantos itens foram salvos, use status.',
      parameters:{type:'OBJECT', properties:{acao:{type:'STRING',enum:['pausar','continuar','assumir','cancelar','status']}}, required:['acao']} },
    { name: 'fazer_lista', description: 'USE SEMPRE que o usuário pedir uma LISTA de coisas da internet ("faz uma lista de 5 assistências técnicas em São Roque", "lista de RTX 4070 à venda", "atualiza a lista das RTX"). A NOVA monta navegando e salva em Minhas listas. NÃO responda listas com a busca do Google.',
      parameters: { type: 'OBJECT', properties: { pedido: { type: 'STRING', description: 'O pedido inteiro do usuário' } }, required: ['pedido'] } },
    { name: 'abrir_minhas_listas', description: 'Abre a tela MINHAS LISTAS.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'abrir_navegando', description: 'Abre a tela NAVEGANDO (ver a NOVA navegar ao vivo).', parameters: { type: 'OBJECT', properties: {} } },
  );
})();
