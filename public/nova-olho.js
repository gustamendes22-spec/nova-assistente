/* NOVA — OLHO DE DEUS.
   Globo com as câmeras PÚBLICAS de órgãos de trânsito (base Live Environment Streams, CC BY 4.0, cada câmera com o
   crédito do órgão) + quadro das rodovias de SP pela ARTESP. Abre com "olho de deus"; "câmeras de seattle";
   "como está o trânsito na Castello?" responde pela API oficial da ARTESP (ocorrências ativas, interdições e congestionamentos).
   Só transmissões publicadas por órgãos públicos: nada de câmera privada, reconhecimento de rosto ou seguir pessoas. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof DESK === 'undefined' || !DESK) return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return (r && r.result) || r || {}; };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const H = (window.__novaCmdHandlers ||= {});
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const CASA = { nome: 'São Roque', lat: -23.529, lon: -47.135 };
  const ARTESP = 'https://ccm.artesp.sp.gov.br/rodovias/trafego', CADASTRO = 'https://ccm.artesp.sp.gov.br/contas/cadastro-solicitacao/';

  const css = el('style');
  css.textContent = `
  #olho{position:fixed;inset:0;z-index:850;display:none;background:radial-gradient(ellipse at 50% 45%,#08202b 0%,#03090d 60%,#010304 100%);color:#cfefff;font-family:inherit}
  #olho.on{display:block} #olho canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab} #olho canvas.arrasta{cursor:grabbing}
  #olho .topo{position:absolute;left:24px;top:18px;right:24px;display:flex;align-items:center;gap:14px;pointer-events:none}
  #olho .topo h1{margin:0;font-size:18px;letter-spacing:.42em;font-weight:500;color:#7fe3ff;text-shadow:0 0 14px rgba(80,210,255,.6)}
  #olho .topo .sub{font-size:11px;letter-spacing:.12em;opacity:.65} #olho .topo .x{margin-left:auto;pointer-events:auto}
  #olho .painel{position:absolute;top:64px;bottom:20px;width:300px;display:flex;flex-direction:column;gap:10px;background:rgba(3,18,26,.72);border:1px solid rgba(90,200,255,.22);border-radius:14px;padding:12px;backdrop-filter:blur(6px)}
  #olho .esq{left:20px} #olho .dir{right:20px;bottom:auto;max-height:calc(100vh - 90px);overflow:auto}
  #olho h5{margin:0;font-size:10.5px;letter-spacing:.18em;opacity:.7;font-weight:500}
  #olho input{width:100%;background:rgba(0,0,0,.35);border:1px solid rgba(90,200,255,.3);border-radius:9px;color:inherit;padding:8px 10px;font:inherit;font-size:13px;box-sizing:border-box}
  #olho .chips{display:flex;flex-wrap:wrap;gap:5px} #olho .chips button{font-size:11px;padding:4px 9px;border-radius:999px}
  #olho .chips button.on{border-color:#7fe3ff;color:#7fe3ff}
  #olho .lista{overflow:auto;flex:1;display:grid;gap:4px;align-content:start}
  #olho .item{font-size:12px;padding:6px 8px;border-radius:8px;border:1px solid transparent;cursor:pointer;line-height:1.3}
  #olho .item:hover,#olho .item.sel{border-color:rgba(127,227,255,.5);background:rgba(127,227,255,.06)} #olho .item small{display:block;opacity:.55;font-size:10.5px}
  #olho .rod{font-size:12px;display:grid;gap:5px} #olho .rod div{padding:6px 8px;border-radius:8px;border:1px solid rgba(90,200,255,.15)}
  #olho .rod .ruim{border-color:rgba(255,160,70,.7);color:#ffd2a0}
  #olho .nota{font-size:10.5px;opacity:.55;line-height:1.35}
  #olho .player{position:absolute;right:20px;bottom:20px;width:min(560px,44vw);background:rgba(2,12,18,.92);border:1px solid rgba(127,227,255,.45);border-radius:14px;padding:10px;display:none;box-shadow:0 0 40px rgba(60,190,255,.18)}
  #olho .player.on{display:block} #olho .player video,#olho .player img{width:100%;max-height:46vh;background:#000;border-radius:8px;display:block;object-fit:contain}
  #olho .player .cab{display:flex;gap:8px;align-items:center;margin-bottom:8px;font-size:13px} #olho .player .cab b{flex:1}
  #olho .estado{font-size:11px;opacity:.75;margin-top:6px} #olho .vivo{color:#ff5a5a;font-weight:600;letter-spacing:.1em}
  #olho .dica{position:absolute;pointer-events:none;font-size:11.5px;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.75);border:1px solid rgba(127,227,255,.4);display:none;white-space:nowrap}
  #olho .rodape{position:absolute;left:340px;right:340px;bottom:10px;text-align:center;font-size:10px;opacity:.45;pointer-events:none}`;
  document.head.append(css);

  const raiz = el('div'); raiz.id = 'olho';
  raiz.innerHTML = `<canvas id="olhoCv"></canvas>
    <div class="topo"><h1>OLHO DE DEUS</h1><span class="sub" id="olhoConta">carregando…</span><button class="iconbtn x" id="olhoFechar" title="Fechar (Esc)">✕</button></div>
    <div class="painel esq"><h5>CÂMERAS PÚBLICAS</h5><input id="olhoBusca" placeholder="Buscar cidade, rodovia… (ex.: seattle, oslo, I-5)">
      <div class="chips" id="olhoPaises"></div><div class="lista" id="olhoLista"></div>
      <div class="nota">Só transmissões que órgãos públicos de trânsito publicam. Base: Live Environment Streams (CC BY 4.0); cada câmera mostra o órgão de origem.</div></div>
    <div class="painel dir"><h5>RODOVIAS DE SP · ARTESP</h5><div class="rod" id="olhoRod"><div>carregando…</div></div>
      <div style="display:flex;gap:6px"><button id="olhoRodAtualizar">↻ Atualizar</button><button id="olhoRodSite">Site da ARTESP</button></div>
      <div class="nota">Ocorrências ativas (acidentes, obras, interdições, congestionamentos). Fonte: ARTESP — Centro de Controle Multimodal, CC BY-NC 4.0. As concessionárias da região não publicam câmeras ao vivo.</div></div>
    <div class="player" id="olhoPlayer"><div class="cab"><span class="vivo">● AO VIVO</span><b id="olhoPNome"></b><button class="iconbtn" id="olhoPFechar">✕</button></div>
      <div id="olhoPMidia"></div><div class="estado" id="olhoPEstado"></div></div>
    <div class="dica" id="olhoDica"></div>
    <div class="rodape" id="olhoRodape"></div>`;
  document.body.append(raiz);
  const $ = id => document.getElementById(id);
  const cv = $('olhoCv'), ctx = cv.getContext('2d');

  /* ---------- ganchos para as camadas (nova-olho-camadas.js) ---------- */
  const G = { desenhar: [], clique: [], dica: [], abrir: [], fechar: [] };
  const OPC = { noite: true, cameras: true };
  // ponto subsolar (aprox.): onde o sol está a pino agora
  function sol(d = new Date()) {
    const dia = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
    const decl = -23.44 * Math.cos(2 * Math.PI / 365 * (dia + 10));
    const horas = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    return { lat: decl, lon: ((12 - horas) * 15 + 540) % 360 - 180 };
  }
  const RADs = Math.PI / 180;
  const noLado = (lon, lat, s) => Math.sin(lat * RADs) * Math.sin(s.lat * RADs) + Math.cos(lat * RADs) * Math.cos(s.lat * RADs) * Math.cos((lon - s.lon) * RADs);

  /* ---------- dados ---------- */
  let base = null, terra = null, costa = [], filtradas = [], pais = '', sel = -1;
  async function carregar() {
    if (base) return;
    const [b, t] = await Promise.all([sys('olho_base'), fetch('olho/terra.json').then(r => r.json())]);
    base = b; terra = t.xy10; costa = t.costa || [];
    $('olhoConta').textContent = `${b.cams.length.toLocaleString('pt-BR')} câmeras públicas · ${b.fontes.length} órgãos · ${Object.keys(b.paises).length} países`;
    $('olhoRodape').textContent = b.licenca;
    montarChips(); filtrar();
    // câmeras extras (Finlândia, Londres, Hong Kong): chegam depois, sem atrasar a abertura
    sys('olho_cameras_extras').then(ex => {
      if (!ex || !ex.cams || !ex.cams.length || base.extras) return;
      const off = base.fontes.length; base.fontes.push(...ex.fontes); Object.assign(base.paises, ex.paises || {});
      for (const c of ex.cams) { const d = c.slice(); d[5] += off; base.cams.push(d); }
      base.extras = ex.cams.length; contar(); montarChips(); filtrar();
    }).catch(() => {});
  }
  function contar() { $('olhoConta').textContent = `${base.cams.length.toLocaleString('pt-BR')} câmeras públicas · ${base.fontes.length} órgãos · ${Object.keys(base.paises).length} países` + (window.__olhoContaExtra ? ' · ' + window.__olhoContaExtra : ''); }
  function montarChips() {
    const ch = $('olhoPaises'); ch.innerHTML = '';
    for (const [cc, nome] of [['', 'Todos'], ...Object.entries(base.paises)]) { const x = el('button', cc === pais ? 'on' : '', nome); x.onclick = () => { pais = cc; filtrar(); }; ch.append(x); }
  }
  function filtrar() {
    if (!base) return;
    const ws = N($('olhoBusca').value).split(/\s+/).filter(Boolean);
    filtradas = [];
    base.cams.forEach((c, i) => { if (pais && c[6] !== pais) return; if (ws.length) { const n = N(c[2]); if (!ws.every(w => n.includes(w))) return; } filtradas.push(i); });
    [...$('olhoPaises').children].forEach((b, k) => b.classList.toggle('on', (k === 0 ? '' : Object.keys(base.paises)[k - 1]) === pais));
    const l = $('olhoLista'); l.innerHTML = '';
    if (!filtradas.length) l.append(el('div', 'nota', 'Nenhuma câmera pública com isso.'));
    for (const i of filtradas.slice(0, 80)) {
      const c = base.cams[i], d = el('div', 'item' + (i === sel ? ' sel' : ''), c[2]);
      d.append(el('small', '', `${base.paises[c[6]] || c[6]} · ${base.fontes[c[5]].credito}`)); d.onclick = () => abrirCam(i); l.append(d);
    }
    if (filtradas.length > 80) l.append(el('div', 'nota', `+ ${filtradas.length - 80} no mapa (refine a busca)`));
    if (ws.length && filtradas.length) voarPara(base.cams[filtradas[0]][1], base.cams[filtradas[0]][0]);
    desenhar();
  }
  $('olhoBusca').oninput = () => { clearTimeout(filtrar._t); filtrar._t = setTimeout(filtrar, 250); };

  /* ---------- globo (projeção ortográfica em canvas) ---------- */
  let lon0 = -60, lat0 = 10, zoom = 1, giro = true, ultimoToque = 0, anim = 0;
  const RAD = Math.PI / 180;
  function proj(lon, lat, R, cx, cy) {
    const l = (lon - lon0) * RAD, p = lat * RAD, p0 = lat0 * RAD;
    const cosc = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
    if (cosc < 0) return null;
    return [cx + R * Math.cos(p) * Math.sin(l), cy - R * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)), cosc];
  }
  let pontosTela = [];   // [x, y, idx] das câmeras visíveis (para clique/dica)
  function desenhar() {
    if (!raiz.classList.contains('on')) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, Hh = cv.clientHeight;
    if (cv.width !== W * dpr || cv.height !== Hh * dpr) { cv.width = W * dpr; cv.height = Hh * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, Hh);
    const R = Math.min(W, Hh) * 0.38 * zoom, cx = W / 2, cy = Hh / 2 + 10;
    const g = ctx.createRadialGradient(cx - R * .3, cy - R * .3, R * .1, cx, cy, R * 1.08);
    g.addColorStop(0, 'rgba(30,110,150,.35)'); g.addColorStop(.85, 'rgba(6,30,45,.55)'); g.addColorStop(1, 'rgba(80,210,255,.12)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.02, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(110,220,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    // grade
    ctx.strokeStyle = 'rgba(110,220,255,.07)';
    for (let la = -60; la <= 60; la += 30) { ctx.beginPath(); let on = false; for (let lo = -180; lo <= 180; lo += 4) { const q = proj(lo, la, R, cx, cy); if (q) { on ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); on = true; } else on = false; } ctx.stroke(); }
    for (let lo = -180; lo < 180; lo += 30) { ctx.beginPath(); let on = false; for (let la = -85; la <= 85; la += 4) { const q = proj(lo, la, R, cx, cy); if (q) { on ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); on = true; } else on = false; } ctx.stroke(); }
    // continentes em pontos
    if (costa.length) {
      ctx.strokeStyle = `rgba(127,227,255,${Math.min(0.75, 0.22 + zoom * 0.08)})`; ctx.lineWidth = 1;
      for (const r of costa) { ctx.beginPath(); let on = false; for (let i = 0; i < r.length; i += 2) { const q = proj(r[i] / 10, r[i + 1] / 10, R, cx, cy); if (q) { on ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); on = true; } else on = false; } ctx.stroke(); }
    }
    const so = OPC.noite ? sol() : null;
    if (terra) { const s = Math.min(2.6, 1.2 + zoom * 0.25); for (let i = 0; i < terra.length; i += 2) { const lo = terra[i] / 10, la = terra[i + 1] / 10, q = proj(lo, la, R, cx, cy); if (!q) continue; const luz = so ? Math.max(0.28, Math.min(1, 0.6 + noLado(lo, la, so) * 4)) : 1; ctx.fillStyle = `rgba(90,200,235,${(0.18 + q[2] * 0.42) * luz})`; ctx.fillRect(q[0] - s / 2, q[1] - s / 2, s, s); } }
    const ctxG = { ctx, proj: (lo, la) => proj(lo, la, R, cx, cy), R, cx, cy, zoom, W, H: Hh, sol: so };
    for (const g of G.desenhar) { try { g(ctxG); } catch (_) {} }
    // câmeras
    pontosTela = [];
    if (base && OPC.cameras) {
      const lista = filtradas;
      ctx.fillStyle = 'rgba(255,190,90,.95)';
      for (const i of lista) { const c = base.cams[i], q = proj(c[0], c[1], R, cx, cy); if (!q) continue; pontosTela.push([q[0], q[1], i]); const s2 = Math.min(6, 2.2 + zoom * 0.35); ctx.fillRect(q[0] - s2 / 2, q[1] - s2 / 2, s2, s2); }
      if (sel >= 0) { const c = base.cams[sel], q = proj(c[0], c[1], R, cx, cy); if (q) { ctx.strokeStyle = '#ff5a5a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q[0], q[1], 9, 0, 7); ctx.stroke(); } }
    }
    // casa
    const h = proj(CASA.lon, CASA.lat, R, cx, cy);
    if (h) { ctx.fillStyle = '#7fe3ff'; ctx.beginPath(); ctx.arc(h[0], h[1], 4, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(127,227,255,.6)'; ctx.beginPath(); ctx.arc(h[0], h[1], 10 + (Date.now() / 120 % 8), 0, 7); ctx.stroke();
      ctx.font = '11px system-ui'; ctx.fillStyle = '#cfefff'; ctx.fillText(CASA.nome, h[0] + 12, h[1] + 4); }
  }
  function laco() {
    cancelAnimationFrame(anim);
    if (!raiz.classList.contains('on')) return;
    if (giro && Date.now() - ultimoToque > 8000 && !voo) lon0 = (lon0 + 0.06 + 540) % 360 - 180;
    if (voo) { const k = Math.min(1, (Date.now() - voo.t0) / 900), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; lon0 = voo.l0 + voo.dl * e; lat0 = voo.a0 + (voo.a1 - voo.a0) * e; zoom = voo.z0 + (voo.z1 - voo.z0) * e; if (k >= 1) voo = null; }
    desenhar(); anim = requestAnimationFrame(laco);
  }
  let voo = null;
  function voarPara(lat, lon, z) { let dl = lon - lon0; dl = ((dl + 540) % 360) - 180; voo = { t0: Date.now(), l0: lon0, dl, a0: lat0, a1: Math.max(-70, Math.min(70, lat)), z0: zoom, z1: z || Math.max(zoom, 2.2) }; ultimoToque = Date.now(); }
  // arrastar, zoom, clique
  let arr = null;
  cv.onpointerdown = e => { arr = { x: e.clientX, y: e.clientY, l: lon0, a: lat0, moveu: false }; cv.classList.add('arrasta'); cv.setPointerCapture(e.pointerId); ultimoToque = Date.now(); voo = null; };
  cv.onpointermove = e => {
    if (arr) { const dx = e.clientX - arr.x, dy = e.clientY - arr.y; if (Math.abs(dx) + Math.abs(dy) > 3) arr.moveu = true; const k = 0.25 / zoom; lon0 = arr.l - dx * k; lat0 = Math.max(-80, Math.min(80, arr.a + dy * k)); ultimoToque = Date.now(); return; }
    const p = perto(e), d = $('olhoDica');
    let t = p >= 0 ? base.cams[p][2] : null;
    if (!t) { const r = cv.getBoundingClientRect(); for (const g of G.dica) { try { t = g(e.clientX - r.left, e.clientY - r.top); } catch (_) {} if (t) break; } }
    if (t) { d.style.display = 'block'; d.style.left = e.clientX + 12 + 'px'; d.style.top = e.clientY + 12 + 'px'; d.textContent = t; } else d.style.display = 'none';
  };
  cv.onpointerup = e => { cv.classList.remove('arrasta'); const a = arr; arr = null; if (a && !a.moveu) { const p = perto(e); if (p >= 0) return abrirCam(p); const r = cv.getBoundingClientRect(); for (const g of G.clique) { try { if (g(e.clientX - r.left, e.clientY - r.top)) return; } catch (_) {} } } };
  cv.onwheel = e => { e.preventDefault(); zoom = Math.max(0.7, Math.min(40, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); ultimoToque = Date.now(); };
  function perto(e) { if (!OPC.cameras) return -1; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let m = -1, md = 81; for (const [px, py, i] of pontosTela) { const d = (px - x) ** 2 + (py - y) ** 2; if (d < md) { md = d; m = i; } } return m; }

  /* ---------- player ---------- */
  let hls = null;
  const proxy = u => `/olho/proxy?t=${encodeURIComponent(window.NOVA_TOKEN || '')}&u=${encodeURIComponent(u)}`;
  let fotoTimer = null;
  function pararPlayer() { try { hls && hls.destroy(); } catch (_) {} hls = null; clearInterval(fotoTimer); fotoTimer = null; $('olhoPMidia').innerHTML = ''; }
  // cartão de informação (avião, terremoto, satélite…) no lugar do player
  function info(titulo, linhas, cor) {
    pararPlayer(); sel = -1;
    $('olhoPlayer').classList.add('on'); $('olhoPNome').textContent = titulo;
    const box = $('olhoPMidia'); for (const l of linhas) { const d = el('div', '', l); d.style.cssText = 'font-size:13px;line-height:1.5;padding:2px 2px'; box.append(d); }
    $('olhoPEstado').textContent = '';
    raiz.querySelector('.player .vivo').style.display = cor === 'vivo' ? '' : 'none';
  }
  async function carregarHls() { if (window.Hls) return window.Hls; await new Promise((ok, falha) => { const s = el('script'); s.src = 'olho/hls.light.min.js'; s.onload = ok; s.onerror = () => falha(new Error('não carregou o player')); document.head.append(s); }); return window.Hls; }
  async function abrirCam(i) {
    if (!base) await carregar();
    const c = base.cams[i]; if (!c) return;
    sel = i; giro = false; voarPara(c[1], c[0], Math.max(zoom, 6));
    [...$('olhoLista').children].forEach(d => d.classList && d.classList.remove('sel'));
    $('olhoPlayer').classList.add('on'); $('olhoPNome').textContent = c[2]; raiz.querySelector('.player .vivo').style.display = '';
    const est = $('olhoPEstado'), credito = `Fonte: ${base.fontes[c[5]].credito} · ${base.paises[c[6]] || c[6]}${c[7] ? '' : ' · posição aproximada'}`;
    const estado = t => { est.textContent = t + ' — ' + credito; };
    estado('conectando…'); pararPlayer();
    const box = $('olhoPMidia');
    const falhou = () => estado('⚠ a câmera não respondeu (pode estar fora do ar agora)');
    if (c[3] === 'jpg') {   // foto que o órgão atualiza a cada 1–10 min
      const img = el('img'); let viaProxy = false; img.alt = c[2];
      const carregarFoto = () => { img.src = viaProxy ? proxy(c[4]) : c[4] + (c[4].includes('?') ? '&' : '?') + '_=' + Date.now(); };
      img.onload = () => estado('foto atualizada às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
      img.onerror = () => { if (!viaProxy) { viaProxy = true; carregarFoto(); } else falhou(); };
      carregarFoto(); box.append(img); fotoTimer = setInterval(carregarFoto, 60000); return;
    }
    if (c[3] === 'mjpeg') {
      const img = el('img'); let viaProxy = false; img.alt = c[2];
      img.onload = () => estado('ao vivo'); img.onerror = () => { if (!viaProxy) { viaProxy = true; img.src = proxy(c[4]); } else falhou(); };
      img.src = c[4]; box.append(img); return;
    }
    const v = el('video'); v.muted = true; v.autoplay = true; v.playsInline = true; v.controls = true; if (c[3] === 'mp4') v.loop = true; box.append(v);
    v.onplaying = () => estado('ao vivo');
    if (c[3] === 'mp4') { let viaProxy = false; v.onerror = () => { if (!viaProxy) { viaProxy = true; v.src = proxy(c[4]); } else falhou(); }; v.src = c[4]; return; }
    // HLS: sempre pelo hls.js (o player nativo, quando existe, buscaria os pedaços fora do repasse)
    let Hls = null; try { Hls = await carregarHls(); } catch (_) {}
    if (!Hls || !Hls.isSupported()) {
      if (v.canPlayType('application/vnd.apple.mpegurl')) { v.onerror = falhou; v.src = c[4]; return; }
      return estado('⚠ este navegador não toca esse tipo de vídeo');
    }
    const iniciar = viaProxy => {
      try { hls && hls.destroy(); } catch (_) {}
      // via repasse: todo pedido (lista e pedaços) passa pelo /olho/proxy; o servidor devolve a lista com endereços absolutos
      const Base = Hls.DefaultConfig.loader;
      class PeloRepasse extends Base { load(contexto, cfgL, cbs) { if (!/^\/olho\/proxy/.test(contexto.url) && !contexto.url.includes('/olho/proxy?')) contexto.url = proxy(contexto.url); return super.load(contexto, cfgL, cbs); } }
      hls = new Hls({ lowLatencyMode: false, ...(viaProxy ? { loader: PeloRepasse } : {}) });
      hls.on(Hls.Events.ERROR, (_, d) => { if (!d.fatal) return; if (!viaProxy) iniciar(true); else falhou(); });
      hls.loadSource(c[4]); hls.attachMedia(v);
    };
    iniciar(false);
  }
  $('olhoPFechar').onclick = () => { pararPlayer(); $('olhoPlayer').classList.remove('on'); sel = -1; };

  /* ---------- rodovias de SP (ARTESP) ---------- */
  async function rodovias(forcar) {
    const box = $('olhoRod');
    try {
      const r = await sys('transito_rodovias', { forcar: !!forcar });
      box.innerHTML = '';
      if (r.sem_chave) {
        const d = el('div', 'ruim', '🔑 Falta a chave gratuita da API da ARTESP');
        d.append(el('div', 'nota', '1) Crie sua conta no portal do CCM. 2) Em Minha conta › Minhas APIs, peça "Ocorrências Rodoviárias" (uso pessoal). 3) Cole a chave aqui (fica criptografada no cofre).'));
        const lin = el('div'); lin.style.cssText = 'display:flex;gap:6px;margin-top:6px;border:0;padding:0';
        const inp = el('input'); inp.type = 'password'; inp.placeholder = 'cci_rodovias_ocorrencias_live_…'; inp.id = 'olhoChave';
        const ok = el('button', '', 'Guardar'); ok.onclick = async () => { try { await sys('cofre_guardar', { artesp: inp.value.trim() }); inp.value = ''; fala('Chave da ARTESP guardada.'); rodovias(true); } catch (e) { fala(e.message); } };
        lin.append(inp, ok); d.append(lin);
        const cad = el('button', '', 'Criar conta no portal'); cad.style.marginTop = '6px'; cad.onclick = () => sysCall('abrir_site', { url: CADASTRO }).catch(() => {}); d.append(cad);
        box.append(d); return r;
      }
      for (const rod of r.rodovias || []) {
        if (!rod.ocorrencias.length) { const d = el('div', '', `✓ ${rod.nome}: nenhuma ocorrência ativa`); box.append(d); continue; }
        for (const o of rod.ocorrencias) { const d = el('div', 'ruim', `⚠ ${rod.nome}`); d.append(el('div', 'nota', o.texto)); box.append(d); }
      }
      if (r.aviso) box.append(el('div', 'nota', r.aviso));
      if (r.lido_em) box.append(el('div', 'nota', 'lido às ' + new Date(r.lido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' · atualiza a cada 5 min'));
      return r;
    } catch (e) { box.innerHTML = ''; box.append(el('div', 'ruim', '⚠ ' + e.message)); }
  }
  $('olhoRodAtualizar').onclick = () => rodovias(true);
  $('olhoRodSite').onclick = () => sysCall('abrir_site', { url: ARTESP }).catch(() => {});

  /* ---------- abrir/fechar ---------- */
  async function abrir(busca) {
    raiz.classList.add('on'); laco();
    try { await carregar(); } catch (e) { $('olhoConta').textContent = '⚠ ' + e.message; }
    if (busca != null) { $('olhoBusca').value = busca; filtrar(); }
    rodovias(false);
    for (const g of G.abrir) { try { g(); } catch (_) {} }
  }
  function fechar() { pararPlayer(); $('olhoPlayer').classList.remove('on'); raiz.classList.remove('on'); cancelAnimationFrame(anim); for (const g of G.fechar) { try { g(); } catch (_) {} } }
  $('olhoFechar').onclick = fechar;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && raiz.classList.contains('on')) fechar(); });
  window.addEventListener('resize', desenhar);

  /* ---------- trânsito por voz ---------- */
  async function transito(rodovia, mostrar = true) {
    const r = await sys('transito_rodovias', { rodovia: rodovia || '' });
    if (r.sem_chave) { abrir(); return r; }
    if (mostrar && r.rodovias && r.rodovias.length) push({ tipo: 'lista', id: 'transito', icone: '🛣️', rotulo: '◈ TRÂNSITO · ARTESP', titulo: rodovia ? 'Rodovia ' + rodovia : 'Suas rodovias', sub: 'ocorrências ativas' + (r.lido_em ? ' · ' + new Date(r.lido_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''),
      itens: r.rodovias.flatMap(rd => rd.ocorrencias.length ? rd.ocorrencias.map(o => ({ n: '⚠', titulo: rd.nome, sub: o.texto })) : [{ n: '✓', titulo: rd.nome, sub: 'nenhuma ocorrência ativa' }]),
      rodape: 'Fonte: ARTESP — Centro de Controle Multimodal', botoes: [{ rotulo: '👁 Olho de Deus', cmd: 'olho_abrir' }, { rotulo: 'Tráfego no site', cmd: 'olho_artesp' }], duracao: 3 * 60000 });
    return r;
  }
  H.olho_abrir = () => abrir();
  H.olho_artesp = () => sysCall('abrir_site', { url: ARTESP }).catch(() => {});
  const ROD = '(castell?o( branco)?|raposo( tavares)?|castelinho|bandeirantes|anhanguera|imigrantes|anchieta|rodoanel|ayrton senna|carvalho pinto|tamoios|dom pedro|washington luis|dutra|regis|fernao dias|sp ?-?\\d{2,3})';
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      if (/^(nova,? )?(abre|abrir|abra|mostra|liga|ativa)?( o)? ?olho de deus$/.test(n)) { addMsg(t, 'user'); abrir(); return fala('Olho de Deus aberto. Câmeras públicas de trânsito no globo e as rodovias de São Paulo ao lado.'); }
      const mc = n.match(/^(nova,? )?(mostra|abre|ver|quero ver)( as)? cameras? (de|da|do|em|no|na) (.+)$/);
      if (mc) { addMsg(t, 'user'); await abrir(mc[5]); const q = filtradas.length; return fala(q ? `Achei ${q} câmera${q > 1 ? 's' : ''} pública${q > 1 ? 's' : ''} de ${mc[5]}. Clique em uma para ver ao vivo.` : `Não tenho câmera pública de ${mc[5]}. A base cobre órgãos de trânsito dos Estados Unidos, Noruega, Taiwan, Tailândia, Indonésia e Alemanha.`); }
      const ehTransito = /\btransito\b/.test(n) && /\b(como|esta|ta|tem|tah|qual|situacao|ver|vê|mostra)\b/.test(n);
      const mr = n.match(new RegExp('\\b' + ROD + '\\b'));
      const ehRodovia = mr && /\b(como (esta|ta)|ta (parad|travad|livre|interditad|liberad)\w*|esta (parad|travad|livre|interditad|liberad)\w*|interditad|tem acidente|acidente na|acidente no)/.test(n);
      if (ehTransito || ehRodovia) {
        addMsg(t, 'user');
        try { const r = await transito(mr ? mr[0] : ''); return fala((r.resposta || 'Sem informação agora.') + (r.aviso ? ' ' + r.aviso : '')); }
        catch (e) { return fala(e.message); }
      }
    }
    return _pi.call(this, raw, ...rest);
  };

  /* ---------- para a IA ---------- */
  LOCAL_TOOLS.abrir_olho_de_deus = async a => { await abrir(a && a.busca ? a.busca : null); return { aberto: true, cameras_achadas: a && a.busca ? filtradas.length : undefined, instrucao: 'Diga em uma frase o que abriu.' }; };
  TOOL_DECLS.push({ name: 'abrir_olho_de_deus', description: 'Abre o "Olho de Deus": globo com câmeras PÚBLICAS de órgãos de trânsito (EUA, Noruega, Taiwan, Tailândia, Indonésia, Alemanha) e a situação das rodovias de SP. Opcional: busca (cidade/rodovia) para já mostrar as câmeras. Nunca câmeras privadas nem seguir pessoas.', parameters: { type: 'OBJECT', properties: { busca: { type: 'STRING' } } } });
  ACTION_LABEL.abrir_olho_de_deus = 'Abrindo o Olho de Deus';
  LOCAL_TOOLS.transito_rodovias = a => transito(a && a.rodovia);
  TOOL_DECLS.push({ name: 'transito_rodovias', description: 'Trânsito nas rodovias estaduais concedidas de SP pela API oficial da ARTESP: ocorrências ativas (acidentes, obras, interdições, congestionamentos). Sem rodovia = as dele (Castello Branco e Raposo Tavares).', parameters: { type: 'OBJECT', properties: { rodovia: { type: 'STRING', description: 'ex.: Castello, Raposo, Bandeirantes, SP-280' } } } });
  ACTION_LABEL.transito_rodovias = 'Vendo o trânsito';
  LOCAL_TOOLS.cameras_buscar = a => sys('cameras_buscar', a || {});
  TOOL_DECLS.push({ name: 'cameras_buscar', description: 'Procura câmeras públicas de trânsito (só órgãos públicos) por cidade/rodovia/país. Para mostrar na tela use abrir_olho_de_deus com busca.', parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING' }, pais: { type: 'STRING' } } } });
  ACTION_LABEL.cameras_buscar = 'Procurando câmeras';
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () { return _b.apply(this, arguments) + '\nTRÂNSITO nas rodovias de SP → transito_rodovias (ARTESP). "Olho de Deus"/câmeras → abrir_olho_de_deus. Só câmeras públicas de órgãos; recuse câmeras privadas, rosto ou seguir alguém.'; };

  window.novaOlho = { abrir, fechar, abrirCam, transito, info, voarPara: (la, lo, z) => { giro = false; voarPara(la, lo, z); }, ganchos: G, opcoes: OPC, sol, contar: () => base && contar(), raiz, el, sys, fala, estado: () => ({ aberto: raiz.classList.contains('on'), filtradas: filtradas.length, sel, lon0, lat0, zoom }) };
})();
