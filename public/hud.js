/* NOVA · HUD (v1.2): legendas, painéis de clima e avisos, cartões e cursor das mãos.
   Usa as funções globais do index.html (cfg, addMsg, speak, reply, sysCall, openUrl, geocode, splitState, WMO, state, DESK). */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------------- registro em gaveta ---------------- */
  const drawer = $('drawer');
  $('btnLog').onclick = () => drawer.classList.toggle('open');
  $('btnLogClose').onclick = () => drawer.classList.remove('open');
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { drawer.classList.remove('open'); closeSpot(); }
    // começar a digitar abre a gaveta com o campo de texto
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ' && !window.NovaLocked && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.querySelector('.modal.open')) {
      drawer.classList.add('open'); $('textInput').focus();
    }
  });
  $('textForm').addEventListener('submit', () => setTimeout(() => drawer.classList.remove('open'), 50));

  /* ---------------- legendas + avisos a partir do registro ---------------- */
  const capEl = $('caption'), heard = $('heard'), log = $('log');
  let capTimer = null, lastBot = null, lastUser = null;
  const feed = [];
  function setCaption(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (text.length > 230) text = '…' + text.slice(-228);
    capEl.textContent = text; capEl.classList.remove('fade');
    clearTimeout(capTimer);
    const hide = () => { if (typeof state !== 'undefined' && state === 'speaking') capTimer = setTimeout(hide, 1500); else capEl.classList.add('fade'); };
    capTimer = setTimeout(hide, Math.max(5000, text.length * 70));
  }
  function addFeed(text, kind) {
    text = String(text || '').trim(); if (!text) return;
    feed.unshift({ text, kind, at: new Date() });
    if (feed.length > 30) feed.pop();
    renderFeed();
  }
  let reminders = [];
  function renderFeed() {
    const items = [...reminders.map(r => ({ text: r.texto, kind: '⏰ ' + r.quando })), ...feed.map(f => ({ text: f.text, kind: f.kind + ' · ' + f.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }))];
    $('feedCount').textContent = items.length;
    $('feedTitle').textContent = items.length ? `${items.length} ${items.length === 1 ? 'aviso' : 'avisos'}` : 'Nenhum aviso';
    $('feedList').innerHTML = items.slice(0, 6).map(i => `<div class="fitem"><small>${esc(i.kind)}</small>${esc(i.text.length > 90 ? i.text.slice(0, 88) + '…' : i.text)}</div>`).join('');
  }
  new MutationObserver(muts => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1 || !n.classList.contains('msg')) continue;
        if (n.classList.contains('sys')) addFeed(n.textContent, 'SISTEMA');
      }
    }
    const bots = log.querySelectorAll('.msg.bot'), users = log.querySelectorAll('.msg.user');
    const b = bots[bots.length - 1], u = users[users.length - 1];
    if (b && (b !== lastBot || b.dataset.capText !== b.firstChild?.textContent)) {
      lastBot = b; const tx = (b.firstChild && b.firstChild.nodeType === 3 ? b.firstChild.textContent : b.textContent);
      b.dataset.capText = tx; if (tx.trim()) setCaption(tx);
    }
    if (u && (u !== lastUser || u.dataset.capText !== u.textContent)) {
      lastUser = u; u.dataset.capText = u.textContent;
      if (u.textContent.trim()) heard.innerHTML = '“<em>' + esc(u.textContent.trim()) + '</em>”';
    }
  }).observe(log, { childList: true, subtree: true, characterData: true });

  async function pollReminders() {
    if (!DESK || window.NovaLocked) return;
    try { reminders = ((await sysCall('listar_lembretes', {})).lembretes || []).slice(0, 4); renderFeed(); } catch (_) {}
  }
  setTimeout(pollReminders, 2500); setInterval(pollReminders, 60000);

  /* ---------------- linha de status do sistema ---------------- */
  function sysLine() {
    const parts = ['ONLINE'];
    if (window.Live && Live.on) parts.push('AO VIVO');
    if (window.currentProfile) parts.push((window.currentProfile.apelido || window.currentProfile.nome || '').toUpperCase());
    if (window.__agentPlan) { const e = window.__agentPlan.etapas; parts.push(`TAREFA ${e.filter(x => x.estado === 'ok' || x.estado === 'erro').length}/${e.length}`); }
    if (window.__iaAtual) parts.push(String(window.__iaAtual).toUpperCase());
    if (window.NOVA_DESKTOP && NOVA_DESKTOP.version) parts.push('v' + NOVA_DESKTOP.version);
    $('sysLine').textContent = parts.filter(Boolean).join(' · ');
  }
  sysLine(); setInterval(sysLine, 2000);

  /* ---------------- painel do clima ---------------- */
  const ICON = c => c === 0 ? '☀' : c <= 2 ? '🌤' : c === 3 ? '☁' : c <= 48 ? '🌫' : c <= 67 || (c >= 80 && c <= 82) ? '🌧' : c <= 77 ? '❄' : '⛈';
  let wCityLoaded = '';
  async function refreshWeather(force) {
    const city = cfg.city || 'São Paulo';
    if (!force && city === wCityLoaded) return;
    try {
      const { name, state: st } = splitState(city);
      const p = await geocode(name, st);
      if (!p) { $('wDesc').textContent = 'cidade não encontrada'; return; }
      const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`)).json();
      const c = w.current, d = w.daily;
      wCityLoaded = city;
      $('wCity').textContent = p.name.toUpperCase();
      $('wTemp').textContent = `${ICON(c.weather_code)} ${Math.round(c.temperature_2m)}°`;
      $('wDesc').textContent = WMO[c.weather_code] || '';
      $('wRow').innerHTML = `<span>MÁX <i>${Math.round(d.temperature_2m_max[0])}°</i></span><span>MÍN <i>${Math.round(d.temperature_2m_min[0])}°</i></span>` +
        `<span>CHUVA <i>${d.precipitation_probability_max[0] ?? 0}%</i></span><span>UMID <i>${c.relative_humidity_2m}%</i></span><span>VENTO <i>${Math.round(c.wind_speed_10m)} km/h</i></span>`;
    } catch (_) { $('wDesc').textContent = 'sem conexão'; }
  }
  refreshWeather(true); setInterval(() => refreshWeather(true), 15 * 60 * 1000); setInterval(() => refreshWeather(false), 3000);

  /* ---------------- cartões (atalhos fixados) ---------------- */
  const DEFAULT_CARDS = [
    { titulo: 'YouTube', tipo: 'site', alvo: 'https://www.youtube.com', descricao: 'Vídeos e música.' },
    { titulo: 'WhatsApp', tipo: 'site', alvo: 'https://web.whatsapp.com', descricao: 'Suas conversas no WhatsApp Web.' },
    { titulo: 'Spotify', tipo: 'programa', alvo: 'Spotify', descricao: 'Abre o seu Spotify instalado no computador.' },
    { titulo: 'Gmail', tipo: 'site', alvo: 'https://mail.google.com', descricao: 'Seus e-mails.' },
    { titulo: 'Downloads', tipo: 'pasta', alvo: 'Downloads', descricao: 'Sua pasta de downloads.' },
    { titulo: 'Documentos', tipo: 'pasta', alvo: 'Documentos', descricao: 'Sua pasta de documentos.' },
  ];
  let cards;
  try { cards = JSON.parse(localStorage.getItem('nova.cards') || 'null') || DEFAULT_CARDS.slice(); } catch (_) { cards = DEFAULT_CARDS.slice(); }
  cards.forEach(c => { if (/^spotify$/i.test(c.titulo) && c.tipo === 'site' && /open\.spotify\.com\/?$/.test(c.alvo)) Object.assign(c, { tipo: 'programa', alvo: 'Spotify', descricao: 'Abre o seu Spotify instalado no computador.' }); });
  const saveCards = () => { try { localStorage.setItem('nova.cards', JSON.stringify(cards)); } catch (_) {} };
  const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const domainOf = u => { try { return new URL(/^https?:/.test(u) ? u : 'https://' + u).hostname; } catch (_) { return ''; } };
  function artHTML(c) {
    const h = 190 + hash(c.titulo) % 90;
    const bg = `background:radial-gradient(circle at 30% 20%,hsl(${h},90%,55%),hsl(${h + 20},85%,28%) 55%,hsl(${h + 30},90%,12%))`;
    let ic = '';
    if (c.imagem) return `<div class="art" style="${bg}"><img class="bg" src="${esc(c.imagem)}" alt=""></div>`;
    if (c.tipo === 'site' || /^spotify$/i.test(c.alvo)) ic = `<img class="ic" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(/^spotify$/i.test(c.alvo) ? 'open.spotify.com' : domainOf(c.alvo))}&sz=128" alt="" onerror="this.outerHTML='<span style=&quot;font-size:38px;position:relative&quot;>🌐</span>'">`;
    else ic = `<span style="font-size:38px;position:relative">${c.tipo === 'pasta' ? '📁' : c.tipo === 'arquivo' ? '📄' : '🚀'}</span>`;
    return `<div class="art" style="${bg}">${ic}</div>`;
  }
  const deck = $('deck');
  let sel = -1;
  function renderDeck() {
    deck.innerHTML = cards.map((c, i) => `<div class="citem${i === sel ? ' sel' : ''}" data-i="${i}" title="${esc(c.descricao || c.alvo)}">${artHTML(c)}<div class="cap">${esc(c.titulo)}<small>${esc(c.tipo)}</small></div></div>`).join('') +
      `<div class="citem add" data-add="1"><b>+</b>Diga “fixa …”<br>para criar um cartão</div>`;
  }
  deck.addEventListener('click', e => {
    const it = e.target.closest('.citem'); if (!it) return;
    if (it.dataset.add) return say('Para fixar um cartão, é só pedir. Por exemplo: fixa o site do Netflix, ou fixa a pasta Imagens.');
    const i = +it.dataset.i;
    if (sel === i && $('spot').classList.contains('on')) return openCard(i);
    showSpot(i, true);
  });
  function deckMove(dir) {
    if (!cards.length) return;
    sel = sel < 0 ? (dir > 0 ? 0 : cards.length - 1) : (sel + dir + cards.length) % cards.length;
    renderDeck();
    const el = deck.querySelector(`.citem[data-i="${sel}"]`); el && el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    if ($('spot').classList.contains('on')) showSpot(sel, false);
  }
  $('deckPrev').onclick = () => deckMove(-1);
  $('deckNext').onclick = () => deckMove(1);

  const spot = $('spot');
  function showSpot(i, talk) {
    const c = cards[i]; if (!c) return;
    sel = i; renderDeck();
    spot.innerHTML = `${artHTML(c)}<div class="body"><h4>${esc(c.titulo.toUpperCase())}</h4><p>${esc(c.descricao || c.alvo)}</p>
      <div class="row"><button class="primary" id="spotOpen">↗ Abrir</button><button id="spotRemove">Desafixar</button><button id="spotClose">Fechar</button></div></div>`;
    spot.classList.add('on'); $('orbbox').classList.add('spotlit');
    $('spotOpen').onclick = () => openCard(i);
    $('spotClose').onclick = closeSpot;
    $('spotRemove').onclick = () => { removeCard(c.titulo); closeSpot(); };
    if (talk) say(`${c.titulo}. ${c.descricao || ''} Quer abrir?`, true);
  }
  function closeSpot() { spot.classList.remove('on'); $('orbbox').classList.remove('spotlit'); }
  function say(text, quiet) { if (window.Live && Live.on) { setCaption(text); return; } quiet ? (setCaption(text), speak(text)) : reply(text); }

  async function openCard(i) {
    const c = cards[i]; if (!c) return;
    closeSpot();
    try {
      if (DESK && (/spotify\.com/.test(c.alvo) || (c.tipo === 'programa' && /^spotify$/i.test(c.alvo)))) { await sysCall('spotify_abrir', /spotify\.com/.test(c.alvo) ? { url: /^https?:/.test(c.alvo) ? c.alvo : 'https://' + c.alvo } : {}); return reply('Abrindo o Spotify.'); }
      if (c.tipo === 'site') return openUrl(c.titulo, /^https?:/.test(c.alvo) ? c.alvo : 'https://' + c.alvo);
      if (!DESK) return reply('Abrir pastas e programas só funciona no app NOVA para Windows.');
      if (c.tipo === 'programa') { await sysCall('abrir_programa', { nome: c.alvo }); return reply(`Abrindo ${c.titulo}.`); }
      await sysCall('abrir', { caminho: c.alvo }); return reply(`Abrindo ${c.titulo}.`);
    } catch (e) { return reply('Não consegui abrir: ' + e.message); }
  }
  function findCard(t) { const n = norm(t || ''); return cards.findIndex(c => norm(c.titulo) === n) >= 0 ? cards.findIndex(c => norm(c.titulo) === n) : cards.findIndex(c => norm(c.titulo).includes(n) || n.includes(norm(c.titulo))); }
  function removeCard(t) { const i = findCard(t); if (i < 0) return false; cards.splice(i, 1); sel = -1; saveCards(); renderDeck(); return true; }
  renderDeck();

  /* ---------------- ferramentas para a IA (texto e Live) ---------------- */
  TOOL_DECLS.push(
    { name: 'fixar_cartao', description: 'Fixa um cartão de atalho na faixa de cartões da tela (site, pasta, programa ou arquivo). Use quando o usuário pedir para fixar/salvar um atalho ou projeto na tela.',
      parameters: { type: 'OBJECT', properties: {
        titulo: { type: 'STRING', description: 'Nome curto do cartão' },
        tipo: { type: 'STRING', enum: ['site', 'pasta', 'programa', 'arquivo'] },
        alvo: { type: 'STRING', description: 'URL do site, caminho da pasta/arquivo, ou nome do programa' },
        descricao: { type: 'STRING', description: 'Uma frase curta descrevendo o cartão' },
        imagem: { type: 'STRING', description: 'URL de imagem de capa (opcional)' } }, required: ['titulo', 'tipo', 'alvo'] } },
    { name: 'remover_cartao', description: 'Remove (desafixa) um cartão da faixa de cartões.', parameters: { type: 'OBJECT', properties: { titulo: { type: 'STRING' } }, required: ['titulo'] } },
    { name: 'mostrar_cartao', description: 'Destaca um cartão em tela cheia no centro (apresentação) e opcionalmente o abre.',
      parameters: { type: 'OBJECT', properties: { titulo: { type: 'STRING' }, abrir: { type: 'BOOLEAN', description: 'true para abrir o site/pasta/programa do cartão' } }, required: ['titulo'] } },
    { name: 'passar_cartoes', description: 'Passa para o próximo ou anterior cartão da faixa, ou fecha o destaque.',
      parameters: { type: 'OBJECT', properties: { direcao: { type: 'STRING', enum: ['proximo', 'anterior', 'fechar'] } }, required: ['direcao'] } },
    { name: 'listar_cartoes', description: 'Lista os cartões fixados na tela.', parameters: { type: 'OBJECT', properties: {} } },
  );
  Object.assign(LOCAL_TOOLS, {
    fixar_cartao: async a => {
      const c = { titulo: String(a.titulo || 'Atalho').slice(0, 40), tipo: ['site', 'pasta', 'programa', 'arquivo'].includes(a.tipo) ? a.tipo : 'site', alvo: String(a.alvo || ''), descricao: a.descricao || '', imagem: a.imagem || '' };
      if (!c.alvo) throw new Error('Falta o alvo do cartão.');
      const i = findCard(c.titulo); if (i >= 0) cards[i] = c; else cards.push(c);
      saveCards(); sel = i >= 0 ? i : cards.length - 1; renderDeck();
      setTimeout(() => deckMove(0), 50);
      return { fixado: c.titulo, total_cartoes: cards.length };
    },
    remover_cartao: async a => ({ removido: removeCard(a.titulo), total_cartoes: cards.length }),
    mostrar_cartao: async a => {
      const i = findCard(a.titulo); if (i < 0) return { erro: 'Cartão não encontrado', cartoes: cards.map(c => c.titulo) };
      if (a.abrir) { setTimeout(() => openCard(i), 300); return { abrindo: cards[i].titulo }; }
      showSpot(i, false); return { destacado: cards[i].titulo, descricao: cards[i].descricao };
    },
    passar_cartoes: async a => { if (a.direcao === 'fechar') { closeSpot(); return { fechado: true }; } deckMove(a.direcao === 'anterior' ? -1 : 1); showSpot(sel, false); return { atual: cards[sel]?.titulo }; },
    listar_cartoes: async () => ({ cartoes: cards.map(c => ({ titulo: c.titulo, tipo: c.tipo, alvo: c.alvo })) }),
  });
  Object.assign(ACTION_LABEL, { fixar_cartao: 'Fixando cartão', remover_cartao: 'Removendo cartão', mostrar_cartao: 'Destacando cartão', passar_cartoes: 'Passando cartões', listar_cartoes: 'Vendo cartões' });

  /* ---------------- cursor das mãos ---------------- */
  const cur = $('hcursor');
  let hoverEl = null;
  const clickable = el => el && el.closest && el.closest('button, .citem, a, input, select, .msg a');
  // os avisos/painéis (revisão do Claude, mesa de ideias, lembretes…) ficam numa camada própria (iframe): a mão alcança lá também
  const ACAO_HUD = '.fechar, [data-a], [data-b], [data-g], [data-c], [data-u], .it.cl, button, a';
  const camada = () => { const f = $('hudNova'); try { return f && f.contentWindow && f.contentWindow.document ? f.contentWindow : null; } catch (_) { return null; } };
  function alvo(x, y) {
    const w = camada();
    try { if (w && w.__sobre && w.__sobre(x, y)) { const el = w.document.elementFromPoint(x, y); return { el: el && el.closest ? el.closest(ACAO_HUD) : null, hud: true, base: el }; } } catch (_) {}
    const base = document.elementFromPoint(x, y);
    return { el: clickable(base), hud: false, base };
  }
  function cursor(x, y, press) {
    if (x == null) { cur.classList.remove('on', 'press'); if (hoverEl) hoverEl.classList.remove('hover', 'maoHover'); hoverEl = null; return; }
    cur.style.left = x + 'px'; cur.style.top = y + 'px';
    cur.classList.add('on'); cur.classList.toggle('press', !!press);
    const { el } = alvo(x, y);
    if (el !== hoverEl) { if (hoverEl) hoverEl.classList.remove('hover', 'maoHover'); hoverEl = el; if (el) el.classList.add('hover', 'maoHover'); }
  }
  function clickAt(x, y) {
    const { el, hud, base } = alvo(x, y);
    if (el) { if (hud) { el.classList.add('apertado'); setTimeout(() => el.classList.remove('apertado'), 260); } el.click(); if (!hud && el.focus) el.focus(); return true; }
    if (!hud && base === $('orb')) { $('orb').click(); return true; }
    return false;
  }
  // rola o que estiver debaixo do cursor (painel, conversa)
  function scrollAt(x, y, dy) {
    const { base } = alvo(x, y);
    for (let el = base; el && el.nodeType === 1; el = el.parentElement) {
      const cs = el.ownerDocument.defaultView.getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 4) { el.scrollTop += dy; return true; }
    }
    return false;
  }
  const PAINEIS_HUD = '.card.rel, .card.lista, .card.rasc, .card.ideias';
  function painelDaFrente() {
    const w = camada(); if (!w) return null;
    const ps = [...w.document.querySelectorAll(PAINEIS_HUD)].filter(p => !p.classList.contains('sai') && !p.classList.contains('fora') && p.getClientRects().length && p.getBoundingClientRect().width > 0);
    return ps.length ? ps[ps.length - 1] : null;
  }
  const temPainel = () => !!painelDaFrente();
  function fecharPainel() { const p = painelDaFrente(); const f = p && p.querySelector('.fechar'); if (f) { f.click(); return true; } return false; }

  window.HUD = { cursor, clickAt, scrollAt, temPainel, fecharPainel, deckMove, showSpot, closeSpot, setCaption, addFeed, cards: () => cards, refreshWeather };
})();

/* ============ v1.4: memória, tela ao vivo, Claude Code ============ */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CAT = { decisao_tecnica: 'DECISÃO TÉCNICA', problema_resolvido: 'PROBLEMA RESOLVIDO', tecnologia: 'TECNOLOGIA', preferencia: 'PREFERÊNCIA', projeto: 'PROJETO', pessoal: 'PESSOAL', outro: 'OUTRO' };

  if (!DESK) { ['btnScreen', 'btnMem'].forEach(id => $(id) && ($(id).style.display = 'none')); return; }

  /* memória no prompt */
  let memCache = [];
  window.refreshMemory = async () => {
    try {
      const r = await sysCall('memoria_listar', { limite: 60 });
      memCache = r.memorias || [];
      window.NOVA_MEM = memCache.slice(0, 40).map(m => `- [${m.categoria}${m.projeto ? ' · ' + m.projeto : ''}] ${m.texto}`).join('\n');
      if ($('memModal').classList.contains('open')) renderMem();
    } catch (_) {}
  };
  setTimeout(window.refreshMemory, 1500); setInterval(window.refreshMemory, 120000);

  function renderMem() {
    const q = ($('memSearch').value || '').toLowerCase();
    const list = memCache.filter(m => !q || (m.texto + ' ' + (m.projeto || '') + ' ' + m.categoria).toLowerCase().includes(q));
    $('memList').innerHTML = list.length ? list.map(m => `<div class="fitem" style="display:flex;gap:10px;align-items:flex-start;justify-content:space-between">
        <div><small>${esc(CAT[m.categoria] || m.categoria)}${m.projeto ? ' · ' + esc(m.projeto) : ''} · ${esc(m.data)}</small>${esc(m.texto)}</div>
        <button class="iconbtn" data-del="${esc(m.id)}" title="Apagar">✕</button></div>`).join('')
      : '<div class="fitem">Nada guardado ainda. Diga, por exemplo: “lembra que no projeto loja eu uso React e Supabase”.</div>';
  }
  $('btnMem').onclick = async () => { $('memModal').classList.add('open'); await window.refreshMemory(); renderMem(); };
  $('memClose').onclick = () => $('memModal').classList.remove('open');
  $('memModal').onclick = e => { if (e.target.id === 'memModal') $('memModal').classList.remove('open'); };
  $('memSearch').oninput = renderMem;
  $('memList').onclick = async e => {
    const id = e.target.dataset && e.target.dataset.del; if (!id) return;
    try { await sysCall('memoria_apagar', { id }); await window.refreshMemory(); renderMem(); } catch (err) { addMsg('Memória: ' + err.message, 'sys'); }
  };

  /* modo do Claude Code nas configurações */
  $('claudeBox').style.display = '';
  const claudeCfg = () => ({ modo: cfg.claudeMode || 'editar_e_testar', modelo: cfg.claudeModelo || '', uso: cfg.claudeUso || 'quando_pedir' });
  $('btnSettings').addEventListener('click', async () => {
    $('cfgClaudeMode').value = cfg.claudeMode || 'editar_e_testar';
    $('cfgClaudeUso').value = cfg.claudeUso || 'quando_pedir';
    $('cfgClaudeModelo').value = cfg.claudeModelo || '';
    try {
      const [c, st] = await Promise.all([sysCall('claude_config', claudeCfg()), sysCall('claude_status', {})]);
      $('claudeInfo').textContent = (st.claude_instalado ? '✅ Claude Code encontrado neste PC.' : '⚠ Claude Code não encontrado: instale pelo code.claude.com e rode "claude" uma vez para fazer login.') +
        (c.chave_api_no_sistema ? ' ⚠ Há uma chave da API da Anthropic no Windows (ANTHROPIC_API_KEY); a NOVA ignora essa chave para usar sua assinatura, sem custo extra.' : '');
    } catch (_) {}
  });
  $('cfgSave').addEventListener('click', () => {
    cfg.claudeMode = $('cfgClaudeMode').value; cfg.claudeUso = $('cfgClaudeUso').value; cfg.claudeModelo = $('cfgClaudeModelo').value; saveCfg();
    sysCall('claude_config', claudeCfg()).catch(() => {});
  });
  sysCall('claude_config', claudeCfg()).catch(() => {});

  /* tela ao vivo (modo Live) */
  let shareTimer = null;
  function setShare(on) {
    clearInterval(shareTimer); shareTimer = null;
    $('btnScreen').textContent = on ? '👁 Tela: on' : '👁 Tela: off';
    $('btnScreen').classList.toggle('on', on);
    if (!on) return;
    const tick = async () => {
      if (!(window.Live && Live.on)) return setShare(false);
      try { const r = await sysCall('ver_tela', { largura: 1280 }); window.liveSendVideo && window.liveSendVideo(r.__imagem.mime, r.__imagem.data); } catch (_) {}
    };
    tick(); shareTimer = setInterval(tick, 2000);
  }
  $('btnScreen').onclick = () => {
    if (shareTimer) return setShare(false);
    if (!(window.Live && Live.on)) return reply('Para eu acompanhar sua tela ao vivo, ligue o modo Live primeiro. Fora do Live, é só pedir: olha minha tela.');
    setShare(true);
    window.liveSendText && window.liveSendText('[Sistema: o usuário ligou o compartilhamento de tela. Você agora recebe uma imagem da tela a cada 2 segundos. Confirme em uma frase curta.]');
  };
})();

/* ============ v1.4.2: clique visual (a NOVA olha a tela e clica) ============ */
(function () {
  if (!DESK) return;
  window.visualClick = async (alvo, duplo) => {
    if (!cfg.key) return { ok: false, motivo: 'Sem chave do Gemini para enxergar a tela.' };
    const shot = await sysCall('ver_tela', { largura: 1600 });
    const sys = 'Você localiza elementos de interface em capturas de tela. Responda SOMENTE com JSON, sem texto extra.';
    const contents = [{ role: 'user', parts: [
      { inlineData: { mimeType: shot.__imagem.mime, data: shot.__imagem.data } },
      { text: `Encontre na imagem: ${alvo}\nResponda {"box_2d":[ymin,xmin,ymax,xmax]} com coordenadas normalizadas de 0 a 1000, ou {"nao_encontrado":"motivo"} se não estiver visível.` } ] }];
    const parts = await geminiWithFallback(sys, contents, false);
    const txt = parts.filter(p => p.text && !p.thought).map(p => p.text).join('');
    let j = null; try { j = JSON.parse((txt.match(/\{[\s\S]*\}/) || ['{}'])[0]); } catch (_) {}
    const b = j && (j.box_2d || (Array.isArray(j) && j[0] && j[0].box_2d));
    if (!Array.isArray(b) || b.length !== 4) return { ok: false, motivo: (j && j.nao_encontrado) || 'Não achei na tela.' };
    const [y0, x0, y1, x1] = b.map(Number);
    const a = shot.area || { x: 0, y: 0, width: shot.largura, height: shot.altura };
    const x = a.x + ((x0 + x1) / 2 / 1000) * a.width, y = a.y + ((y0 + y1) / 2 / 1000) * a.height;
    await sysCall('clicar_tela', { x, y, duplo: !!duplo });
    return { ok: true, x: Math.round(x), y: Math.round(y) };
  };
  LOCAL_TOOLS.clicar_na_tela = async a => {
    const r = await window.visualClick(String(a.alvo || ''), a.duplo);
    return r.ok ? { clicou: true, x: r.x, y: r.y } : { clicou: false, motivo: r.motivo };
  };
})();
