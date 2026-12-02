/* NOVA — OLHO DE DEUS: camadas do globo.
   ✈ aviões (OpenSky) · 🛰 satélites e ISS (CelesTrak + satellite.js) · 🌧 chuva (RainViewer) · 🌋 terremotos (USGS)
   🔥 focos de incêndio (INPE) · 🌗 dia/noite · 📷 câmeras · 🚇 metrô e trens concedidos (API Trilhos da ARTESP).
   Tudo público e gratuito, com crédito de cada fonte. Coisas, não pessoas: nada de seguir alguém. */
(function () {
  const O = window.novaOlho;
  if (!O || !O.ganchos) return;
  const { el, sys, fala } = O, G = O.ganchos, R = O.raiz;
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const CASA = { nome: 'São Roque', lat: -23.529, lon: -47.135, alt_km: 0.8 };
  const RAD = Math.PI / 180, km = (a, b, c, d) => { const x = Math.sin((c - a) * RAD / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin((d - b) * RAD / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const numero = n => Number(n).toLocaleString('pt-BR');
  const quandoDia = t => { const d = new Date(t), h = new Date(), am = new Date(Date.now() + 864e5); return d.toDateString() === h.toDateString() ? 'hoje' : d.toDateString() === am.toDateString() ? 'amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'long' }); };

  /* ---------- estado e botões ---------- */
  const PADRAO = { avioes: true, satelites: true, chuva: true, sismos: true, fogo: true, noite: true, cameras: true, starlink: false };
  let on = { ...PADRAO }; try { Object.assign(on, JSON.parse(localStorage.getItem('novaOlhoCamadas') || '{}')); } catch (_) {}
  const salvar = () => { try { localStorage.setItem('novaOlhoCamadas', JSON.stringify(on)); } catch (_) {} };
  const css = el('style');
  css.textContent = `#olho .camadas{position:absolute;left:50%;transform:translateX(-50%);top:62px;display:flex;gap:6px;flex-wrap:wrap;justify-content:center;max-width:calc(100% - 700px);pointer-events:auto;z-index:2}
  #olho .camadas button{font-size:11.5px;padding:5px 10px;border-radius:999px;opacity:.55} #olho .camadas button.on{opacity:1;border-color:#7fe3ff;color:#bff1ff}
  #olho .camadas button small{opacity:.7;margin-left:4px} #olho .trilhos{font-size:12px;display:grid;gap:5px;overflow:auto;max-height:22vh} #olho .trilhos div{padding:5px 8px;border-radius:8px;border:1px solid rgba(90,200,255,.15)}
  #olho .trilhos .ruim{border-color:rgba(255,160,70,.7);color:#ffd2a0}`;
  document.head.append(css);
  const barra = el('div', 'camadas'); R.append(barra);
  const BOTOES = [['avioes', '✈ Aviões'], ['satelites', '🛰 Satélites'], ['chuva', '🌧 Chuva'], ['sismos', '🌋 Terremotos'], ['fogo', '🔥 Queimadas'], ['noite', '🌗 Dia/noite'], ['cameras', '📷 Câmeras'], ['starlink', '✦ Starlink']];
  const contagem = {};
  function montarBarra() {
    barra.innerHTML = '';
    for (const [k, rot] of BOTOES) { const b = el('button', on[k] ? 'on' : '', rot); if (contagem[k] != null) b.append(el('small', '', numero(contagem[k]))); b.onclick = () => { on[k] = !on[k]; salvar(); aplicar(); montarBarra(); if (on[k]) carregarCamada(k); }; barra.append(b); }
  }
  function aplicar() { O.opcoes.noite = on.noite; O.opcoes.cameras = on.cameras; }
  aplicar(); montarBarra();
  const creditos = new Set();
  function rodape() { const r = R.querySelector('#olhoRodape'); if (!r) return; r.dataset.base ||= r.textContent; r.textContent = [r.dataset.base, ...creditos].join(' · '); }

  /* ---------- dados das camadas ---------- */
  const D = { avioes: [], avT: 0, sats: [], iss: null, issRastro: [], chuva: [], sismos: [], focos: [] };
  const timers = [];
  let satLib = null;
  async function carregarSatLib() { if (satLib) return satLib; await new Promise((ok, falha) => { const s = el('script'); s.src = 'olho/satellite.min.js'; s.onload = ok; s.onerror = () => falha(new Error('não carregou a biblioteca de satélites')); document.head.append(s); }); return satLib = window.satellite; }
  const avisar = (nome, e) => { console.warn('Olho de Deus · ' + nome + ': ' + (e && e.message || e)); };

  async function carregarAvioes() {
    try { const r = await sys('olho_avioes'); D.avioes = r.avioes || []; D.avT = (r.t || Date.now() / 1000); contagem.avioes = D.avioes.length; creditos.add('Aviões: The OpenSky Network (opensky-network.org)'); if (r.aviso) avisar('aviões', r.aviso); }
    catch (e) { avisar('aviões', e); }
    montarBarra(); rodape();
  }
  let satrecs = [];
  async function carregarSatelites() {
    try {
      const S = await carregarSatLib();
      const grupos = ['estacoes', 'visiveis', ...(on.starlink ? ['starlink'] : [])];
      const listas = await Promise.all(grupos.map(g => sys('olho_satelites', { grupo: g }).catch(() => ({ sats: [] }))));
      const vistos = new Set(); satrecs = [];
      listas.forEach((l, gi) => { for (const [nome, l1, l2] of l.sats || []) { const id = l1.slice(2, 7); if (vistos.has(id)) continue; vistos.add(id); try { satrecs.push({ nome, rec: S.twoline2satrec(l1, l2), starlink: grupos[gi] === 'starlink', iss: id === '25544' }); } catch (_) {} } });
      creditos.add('Satélites: CelesTrak (celestrak.org)');
      posicionarSats(); contagem.satelites = satrecs.length;
    } catch (e) { avisar('satélites', e); }
    montarBarra(); rodape();
  }
  function posSat(s, data) {
    const S = satLib, p = S.propagate(s.rec, data); if (!p || !p.position) return null;
    const g = S.eciToGeodetic(p.position, S.gstime(data)), v = p.velocity;
    return { lon: S.degreesLong(g.longitude), lat: S.degreesLat(g.latitude), alt: g.height, vel: v ? Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) * 3600 : 0 };
  }
  function posicionarSats() {
    if (!satLib || !satrecs.length) return;
    const agora = new Date(), out = [];
    for (const s of satrecs) { if (s.starlink && !on.starlink) continue; const p = posSat(s, agora); if (p && Number.isFinite(p.lat)) out.push({ ...p, nome: s.nome, iss: s.iss, starlink: s.starlink, s }); }
    D.sats = out; D.iss = out.find(x => x.iss) || null;
  }
  function rastroIss() {
    const s = satrecs.find(x => x.iss); if (!s || !satLib) return;
    const t0 = Date.now(), pts = [];
    for (let m = 0; m <= 92; m += 1) { const p = posSat(s, new Date(t0 + m * 60000)); if (p) pts.push([p.lon, p.lat]); }
    D.issRastro = pts;
  }
  // próxima passagem da ISS sobre São Roque (elevação > 10°), nas próximas 48 h
  function proximaPassagem() {
    const s = satrecs.find(x => x.iss), S = satLib; if (!s || !S) return null;
    const obs = { longitude: CASA.lon * RAD, latitude: CASA.lat * RAD, height: CASA.alt_km };
    let ini = null, max = 0, maxT = null;
    for (let t = Date.now(); t < Date.now() + 48 * 3600e3; t += 20000) {
      const d = new Date(t), p = S.propagate(s.rec, d); if (!p || !p.position) continue;
      const ecf = S.eciToEcf(p.position, S.gstime(d)), el = S.ecfToLookAngles(obs, ecf).elevation / RAD;
      if (el > 10) { if (!ini) ini = t; if (el > max) { max = el; maxT = t; } }
      else if (ini) return { inicio: ini, fim: t, max_elev: Math.round(max), max_em: maxT };
    }
    return null;
  }
  async function carregarChuva() {
    try {
      const r = await sys('olho_chuva');
      const n = 1 << r.z, tam = 256 * n, cvs = document.createElement('canvas'); cvs.width = tam; cvs.height = tam;
      const c2 = cvs.getContext('2d', { willReadFrequently: true });
      await Promise.all(r.blocos.map(b => new Promise(ok => { const i = new Image(); i.onload = () => { c2.drawImage(i, b.x * 256, b.y * 256); ok(); }; i.onerror = ok; i.src = b.png; })));
      const px = c2.getImageData(0, 0, tam, tam).data, pts = [];
      for (let lat = -80; lat <= 80; lat += 0.7) {
        const y = Math.floor((1 - Math.log(Math.tan(Math.PI / 4 + lat * RAD / 2)) / Math.PI) / 2 * tam); if (y < 0 || y >= tam) continue;
        const passo = 0.7 / Math.max(0.2, Math.cos(lat * RAD));
        for (let lon = -180; lon < 180; lon += passo) { const x = Math.floor((lon + 180) / 360 * tam), k = (y * tam + x) * 4; if (px[k + 3] > 60) pts.push(lon, lat, px[k + 3]); }
      }
      D.chuva = pts; D.chuvaEm = r.quando; contagem.chuva = null;
      creditos.add('Weather data by RainViewer (rainviewer.com)');
    } catch (e) { avisar('chuva', e); }
    montarBarra(); rodape();
  }
  async function carregarSismos() {
    try { const r = await sys('olho_terremotos'); D.sismos = r.sismos || []; contagem.sismos = D.sismos.length; creditos.add('Terremotos: USGS'); } catch (e) { avisar('terremotos', e); }
    montarBarra(); rodape();
  }
  async function carregarFogo() {
    try { const r = await sys('olho_focos'); D.focos = r.focos || []; D.focosHoras = r.horas; contagem.fogo = D.focos.length; creditos.add('Queimadas: INPE — Programa Queimadas'); } catch (e) { avisar('queimadas', e); }
    montarBarra(); rodape();
  }
  const CARGA = { avioes: carregarAvioes, satelites: carregarSatelites, starlink: carregarSatelites, chuva: carregarChuva, sismos: carregarSismos, fogo: carregarFogo };
  function carregarCamada(k) { if (CARGA[k]) CARGA[k](); }

  G.abrir.push(() => {
    for (const k of ['avioes', 'satelites', 'chuva', 'sismos', 'fogo']) if (on[k]) carregarCamada(k);
    trilhos(false);
    timers.push(setInterval(() => { if (on.avioes) carregarAvioes(); if (on.sismos) carregarSismos(); }, 5 * 60000));
    timers.push(setInterval(() => { if (on.chuva) carregarChuva(); if (on.fogo) carregarFogo(); }, 10 * 60000));
    timers.push(setInterval(() => { if (on.satelites) posicionarSats(); }, 2000));
    timers.push(setInterval(() => { if (on.satelites) rastroIss(); }, 60000));
    setTimeout(rastroIss, 3000);
  });
  G.fechar.push(() => { while (timers.length) clearInterval(timers.pop()); });

  /* ---------- desenho ---------- */
  let alvos = [];   // [x, y, tipo, dado] para dica e clique
  G.desenhar.push(g => {
    const { ctx, proj, zoom } = g; alvos = [];
    // linha do dia/noite (terminador): 90° do ponto subsolar
    if (on.noite && g.sol) {
      const s = g.sol, la0 = s.lat * RAD, lo0 = s.lon * RAD; ctx.strokeStyle = 'rgba(255,200,120,.35)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.beginPath(); let liga = false;
      for (let b = 0; b <= 360; b += 3) {
        const br = b * RAD, lat = Math.asin(Math.cos(la0) * Math.cos(br)), lon = lo0 + Math.atan2(Math.sin(br) * Math.cos(la0), -Math.sin(la0) * Math.sin(lat));
        const q = proj(((lon / RAD) + 540) % 360 - 180, lat / RAD); if (q) { liga ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); liga = true; } else liga = false;
      }
      ctx.stroke(); ctx.setLineDash([]);
      const qs = proj(s.lon, s.lat); if (qs) { ctx.fillStyle = 'rgba(255,210,120,.9)'; ctx.beginPath(); ctx.arc(qs[0], qs[1], 3.5, 0, 7); ctx.fill(); }
    }
    // chuva
    if (on.chuva && D.chuva.length) {
      const s = Math.min(3.2, 1.6 + zoom * 0.2);
      for (let i = 0; i < D.chuva.length; i += 3) { const q = proj(D.chuva[i], D.chuva[i + 1]); if (!q) continue; ctx.fillStyle = `rgba(80,150,255,${0.25 + D.chuva[i + 2] / 255 * 0.55})`; ctx.fillRect(q[0] - s / 2, q[1] - s / 2, s, s); }
    }
    // queimadas
    if (on.fogo) { ctx.fillStyle = 'rgba(255,90,40,.85)'; const s = Math.min(3, 1.4 + zoom * 0.15); for (const f of D.focos) { const q = proj(f[0], f[1]); if (!q) continue; ctx.fillRect(q[0] - s / 2, q[1] - s / 2, s, s); if (zoom > 3) alvos.push([q[0], q[1], 'fogo', f]); } }
    // terremotos
    if (on.sismos) {
      const t = Date.now();
      for (const e of D.sismos) {
        const q = proj(e.lon, e.lat); if (!q) continue;
        const r = 2 + Math.max(0, e.mag - 2) ** 1.6 * 1.6, novo = t - e.quando < 3 * 3600e3;
        ctx.strokeStyle = e.mag >= 6 ? 'rgba(255,60,60,.95)' : e.mag >= 4.5 ? 'rgba(255,140,60,.9)' : 'rgba(255,220,90,.8)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 7); ctx.stroke();
        if (novo) { ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(q[0], q[1], r + (t / 90 % 14), 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
        alvos.push([q[0], q[1], 'sismo', e]);
      }
    }
    // satélites
    if (on.satelites && D.sats.length) {
      for (const s of D.sats) { if (s.iss) continue; const q = proj(s.lon, s.lat); if (!q) continue; ctx.fillStyle = s.starlink ? 'rgba(200,170,255,.55)' : 'rgba(230,140,255,.9)'; ctx.fillRect(q[0] - 1.2, q[1] - 1.2, 2.4, 2.4); if (!s.starlink) alvos.push([q[0], q[1], 'sat', s]); }
      if (D.issRastro.length) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); let liga = false, prev = null; for (const [lo, la] of D.issRastro) { const q = proj(lo, la); if (q && (!prev || Math.abs(lo - prev) < 180)) { liga ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); liga = true; } else liga = false; prev = lo; } ctx.stroke(); }
      if (D.iss) { const q = proj(D.iss.lon, D.iss.lat); if (q) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(q[0], q[1], 4, 0, 7); ctx.fill(); ctx.font = '11px system-ui'; ctx.fillText('ISS', q[0] + 7, q[1] - 6); alvos.push([q[0], q[1], 'sat', D.iss]); } }
    }
    // aviões (posição estimada pela velocidade e rumo desde a última leitura)
    if (on.avioes && D.avioes.length) {
      const agora = Date.now() / 1000; ctx.strokeStyle = 'rgba(220,250,255,.85)'; ctx.fillStyle = 'rgba(220,250,255,.95)'; ctx.lineWidth = 1;
      const pega = zoom > 2.5;
      for (const a of D.avioes) {
        const dt = Math.min(900, Math.max(0, agora - (a[8] || D.avT))), dist = a[6] * dt / 111320, rr = a[7] * RAD;
        const la = a[4] + dist * Math.cos(rr), lo = a[3] + dist * Math.sin(rr) / Math.max(0.2, Math.cos(a[4] * RAD));
        const q = proj(lo, la); if (!q) continue;
        const q2 = proj(lo + 0.6 * Math.sin(rr) / Math.max(0.2, Math.cos(la * RAD)), la + 0.6 * Math.cos(rr));
        ctx.fillRect(q[0] - 0.9, q[1] - 0.9, 1.8, 1.8);
        if (q2 && zoom > 1.6) { ctx.beginPath(); ctx.moveTo(q[0], q[1]); const dx = q2[0] - q[0], dy = q2[1] - q[1], m = Math.hypot(dx, dy) || 1, L = Math.min(7, 2 + zoom * 0.6); ctx.lineTo(q[0] + dx / m * L, q[1] + dy / m * L); ctx.stroke(); }
        if (pega) alvos.push([q[0], q[1], 'aviao', a, la, lo]);
      }
    }
  });
  function achar(x, y) { let m = null, md = 100; for (const a of alvos) { const d = (a[0] - x) ** 2 + (a[1] - y) ** 2; if (d < md) { md = d; m = a; } } return m; }
  const titulo = a => a[2] === 'aviao' ? `✈ ${a[3][1] || a[3][0]} · ${a[3][2]}` : a[2] === 'sismo' ? `🌋 M${a[3].mag.toFixed(1)} · ${a[3].lugar}` : a[2] === 'sat' ? `🛰 ${a[3].nome}` : `🔥 Foco de calor · ${a[3][2]}`;
  G.dica.push((x, y) => { const a = achar(x, y); return a ? titulo(a) : null; });
  G.clique.push((x, y) => {
    const a = achar(x, y); if (!a) return false;
    if (a[2] === 'aviao') { const v = a[3]; O.info(`✈ ${v[1] || 'sem indicativo'} · ${v[2]}`, [`Altitude: ${numero(v[5])} m`, `Velocidade: ${numero(Math.round(v[6] * 3.6))} km/h · rumo ${v[7]}°`, `Distância de ${CASA.nome}: ${numero(Math.round(km(CASA.lat, CASA.lon, a[4], a[5])))} km`, `Transponder ${v[0]} · posição estimada desde a última leitura`, 'Fonte: The OpenSky Network']); }
    else if (a[2] === 'sismo') { const e = a[3]; O.info(`🌋 Terremoto M${e.mag.toFixed(1)}`, [e.lugar, `${new Date(e.quando).toLocaleString('pt-BR')} · ${e.prof_km} km de profundidade`, e.tsunami ? '⚠ O USGS marcou possibilidade de tsunami' : 'Sem alerta de tsunami', 'Fonte: USGS']); }
    else if (a[2] === 'sat') { const s = a[3]; const l = [`Altitude: ${numero(Math.round(s.alt))} km · ${numero(Math.round(s.vel))} km/h`, `Agora sobre ${s.lat.toFixed(1)}°, ${s.lon.toFixed(1)}°`]; if (s.iss) { const p = proximaPassagem(); l.push(p ? `Próxima passagem sobre ${CASA.nome}: ${new Date(p.inicio).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}, até ${p.max_elev}° de altura` : 'Sem passagem sobre São Roque nas próximas 48 h'); } l.push('Fonte: CelesTrak (cálculo SGP4 na NOVA)'); O.info(`🛰 ${s.nome}`, l); }
    else { const f = a[3]; O.info('🔥 Foco de calor', [`Satélite ${f[2]} · ${f[3]} (UTC)`, `${f[1].toFixed(2)}°, ${f[0].toFixed(2)}° · a ${numero(Math.round(km(CASA.lat, CASA.lon, f[1], f[0])))} km de ${CASA.nome}`, 'Fonte: INPE — Programa Queimadas']); }
    return true;
  });

  /* ---------- metrô e trens (API Trilhos da ARTESP) ---------- */
  const dir = R.querySelector('.painel.dir');
  const boxT = el('div', 'trilhos'); const tituloT = el('h5', '', 'METRÔ E TRENS CONCEDIDOS · ARTESP'); tituloT.style.marginTop = '6px';
  if (dir) { dir.append(tituloT, boxT); }
  async function trilhos(forcar) {
    try {
      const r = await sys('trilhos_status', { forcar: !!forcar }); boxT.innerHTML = '';
      if (r.sem_chave) {
        const d = el('div', '', '🔑 Falta a chave "API Trilhos" (gratuita, mesmo cadastro do portal do CCM)');
        const lin = el('div'); lin.style.cssText = 'display:flex;gap:6px;margin-top:6px;border:0;padding:0';
        const inp = el('input'); inp.type = 'password'; inp.placeholder = 'cci_metro_status_live_…';
        const ok = el('button', '', 'Guardar'); ok.onclick = async () => { try { await sys('cofre_guardar', { artesp_trilhos: inp.value.trim() }); inp.value = ''; fala('Chave da API Trilhos guardada.'); trilhos(true); } catch (e) { fala(e.message); } };
        lin.append(inp, ok); d.append(lin); boxT.append(d); return r;
      }
      for (const l of r.linhas || []) { const d = el('div', l.normal ? '' : 'ruim', `${l.normal ? '✓' : '⚠'} ${l.linha}: ${l.situacao}`); if (l.descricao) d.append(el('div', 'nota', l.descricao)); boxT.append(d); }
      if (r.aviso) boxT.append(el('div', 'nota', r.aviso));
      return r;
    } catch (e) { boxT.innerHTML = ''; boxT.append(el('div', 'ruim', '⚠ ' + e.message)); }
  }

  /* ---------- voz ---------- */
  async function garantirSats() { if (!satrecs.length) await carregarSatelites(); else posicionarSats(); }
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      if (/(estacao espacial|\biss\b)/.test(n) && /(quando|passa|passar|passagem|onde|cade)/.test(n)) {
        addMsg(t, 'user'); await garantirSats();
        if (!D.iss) return fala('Não consegui a posição da estação espacial agora.');
        const p = proximaPassagem();
        if (/onde|cade/.test(n)) { await O.abrir(); O.voarPara(D.iss.lat, D.iss.lon, 1.6); }
        const onde = `Agora ela está a ${numero(Math.round(D.iss.alt))} km de altura, a ${numero(Math.round(km(CASA.lat, CASA.lon, D.iss.lat, D.iss.lon)))} km daqui.`;
        return fala((/onde|cade/.test(n) ? onde + ' ' : '') + (p ? `A próxima passagem sobre ${CASA.nome} começa ${quandoDia(p.inicio)} às ${hora(p.inicio)}, chegando a ${p.max_elev} graus de altura.` : 'Ela não passa sobre São Roque nas próximas 48 horas.'));
      }
      if (/terremoto|sismo|tremor de terra/.test(n) && /(teve|houve|tem|algum|hoje|recente|ultimo|ultimos|mostra)/.test(n)) {
        addMsg(t, 'user');
        try { const r = await sys('olho_terremotos'); D.sismos = r.sismos || []; const s = D.sismos; if (!s.length) return fala('Nenhum terremoto acima de 2,5 nas últimas 24 horas.');
          const g = s[0], br = s.filter(x => /brazil|brasil/i.test(x.lugar));
          if (/mostra/.test(n)) { await O.abrir(); O.voarPara(g.lat, g.lon, 1.8); }
          return fala(`Nas últimas 24 horas foram ${s.length} terremotos acima de 2,5. O maior foi de magnitude ${g.mag.toFixed(1).replace('.', ',')}, ${g.lugar}, às ${hora(g.quando)}${g.tsunami ? ', com aviso de tsunami' : ''}.${br.length ? ` ${br.length} no Brasil.` : ''}`); }
        catch (e) { return fala(e.message); }
      }
      if (/(metro|trem|trens|cptm|linha \d)/.test(n) && /(como (esta|ta)|status|situacao|funcionando|parad|normal|problema)/.test(n)) {
        addMsg(t, 'user'); try { const r = await trilhos(false); if (r && r.sem_chave) { await O.abrir(); } return fala(r ? r.resposta : 'Não consegui a situação das linhas.'); } catch (e) { return fala(e.message); }
      }
      if (/(queimada|foco de incendio|focos de incendio|incendio florestal)/.test(n)) {
        addMsg(t, 'user');
        try { const r = await sys('olho_focos'); D.focos = r.focos || []; const perto = D.focos.filter(f => km(CASA.lat, CASA.lon, f[1], f[0]) < 100);
          if (/mostra/.test(n)) { await O.abrir(); O.voarPara(-15, -52, 1.8); }
          const h = r.horas || 0, periodo = h < 1.5 ? 'na última hora' : `nas últimas ${Math.round(h)} horas`;
          return fala(`O INPE registrou ${numero(D.focos.length)} focos de calor na América do Sul ${periodo}. ${perto.length ? perto.length + ' a menos de 100 km de São Roque.' : 'Nenhum a menos de 100 km de São Roque.'}`); }
        catch (e) { return fala(e.message); }
      }
      if (/quantos avioes/.test(n)) { addMsg(t, 'user'); await carregarAvioes(); const p = D.avioes.filter(a => km(CASA.lat, CASA.lon, a[4], a[3]) < 100); return fala(`Agora há ${numero(D.avioes.length)} aviões voando no mundo pelo OpenSky, ${p.length} a menos de 100 km daqui.`); }
    }
    return _pi.call(this, raw, ...rest);
  };
  LOCAL_TOOLS.metro_status = () => trilhos(false);
  TOOL_DECLS.push({ name: 'metro_status', description: 'Situação das linhas de metrô e trem CONCEDIDAS de SP (ViaQuatro, ViaMobilidade…) pela API Trilhos da ARTESP.', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.metro_status = 'Vendo o metrô';

  window.novaOlhoCamadas = { estado: () => ({ on, avioes: D.avioes.length, sats: D.sats.length, iss: D.iss && { lat: D.iss.lat, lon: D.iss.lon, alt: D.iss.alt }, chuva: D.chuva.length / 3, sismos: D.sismos.length, focos: D.focos.length, creditos: [...creditos] }), proximaPassagem, trilhos };
})();
