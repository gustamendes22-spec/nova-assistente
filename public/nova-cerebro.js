/* NOVA — CÉREBRO DA MEMÓRIA (na NOVA completa, botão 🧠 Memória ou "mostra minha memória").
   Cada memória é um neurônio: a cor é o tipo, o tamanho é o quanto ela é usada, e ela fica na região do cérebro do
   seu projeto (ou do tipo), perto das memórias de significado parecido, ligada a elas por sinapses.
   Quando a NOVA lembra de algo, um pulso corre do núcleo até os neurônios usados; memória nova nasce brilhando.
   Clique num neurônio para ver, editar, marcar como desatualizada ou apagar (tudo volta com ↶).
   🧹 Organizar: a NOVA aponta repetidas, desatualizadas, conflitos e tipo errado — e só muda o que você aprovar. */
(function () {
  if (typeof sysCall !== 'function' || typeof DESK === 'undefined' || !DESK) return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const res = r => (r && r.result !== undefined ? r.result : r) || {};
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const CORES = { decisao_tecnica: '#5fb8ff', problema_resolvido: '#5fe38a', tecnologia: '#b48cff', preferencia: '#ffb22e', projeto: '#ff7a59', pessoal: '#ff6fae', diario: '#8fd8e8', outro: '#c9c9c9',
    conhecimento: '#7ef0e0', rotina: '#e6e36a', relacionamento: '#f59ad8', ideia: '#ffe08a', objetivo: '#ff9b6a', aprendizado: '#a3ff8a' };
  const NOMES = { decisao_tecnica: 'Decisão técnica', problema_resolvido: 'Experiência (problema resolvido)', tecnologia: 'Tecnologia', preferencia: 'Preferência', projeto: 'Projeto', pessoal: 'Pessoal', diario: 'Diário', outro: 'Outro',
    conhecimento: 'Conhecimento', rotina: 'Rotina', relacionamento: 'Relacionamento', ideia: 'Ideia', objetivo: 'Objetivo', aprendizado: 'Aprendizado' };

  TOOL_DECLS.push({ name: 'memoria_cerebro', description: 'Abre o CÉREBRO DA MEMÓRIA: a memória de longo prazo em 3D (neurônios por projeto e tipo, ligados por significado), com busca e o organizador. Use quando ele quiser ver/organizar a memória.', parameters: { type: 'OBJECT', properties: { buscar: { type: 'STRING', description: 'acender as memórias sobre isto (opcional)' }, organizar: { type: 'BOOLEAN', description: 'já abrir o organizador' } } } });
  Object.assign(ACTION_LABEL, { memoria_cerebro: 'Abrindo o cérebro da memória', memoria_organizar: 'Organizando a memória' });
  LOCAL_TOOLS.memoria_cerebro = async a => { await abrir(); if (a && a.buscar) { $('cbBusca').value = a.buscar; aplicarFiltros(true); } if (a && a.organizar) organizar(); return { aberto: true, memorias: mapa ? mapa.total : 0, instrucao: 'O cérebro da memória está aberto na tela. Diga em 1 frase quantas memórias e regiões aparecem.' }; };

  /* ---------- a tela ---------- */
  const css = document.createElement('style');
  css.textContent = `
  #cerebro { position:fixed; inset:0; z-index:90; background:radial-gradient(ellipse at 50% 45%, rgba(var(--id-rgb),.12), transparent 55%), radial-gradient(ellipse at 50% 45%, #0b1a2e, #02050c 72%); background-color:#02050c; display:none; color:#dff6ff; font-family:inherit; }
  #cerebro.on { display:block; animation:cbIn .35s ease; } @keyframes cbIn { from { opacity:0; transform:scale(1.03); } }
  #cerebro canvas { position:absolute; inset:0; width:100%; height:100%; display:block; cursor:grab; } #cerebro canvas:active { cursor:grabbing; }
  #cerebro .topo { position:absolute; left:18px; right:18px; top:14px; display:flex; gap:10px; align-items:center; flex-wrap:wrap; pointer-events:none; }
  #cerebro .topo > * { pointer-events:auto; }
  #cerebro .tit { display:flex; flex-direction:column; margin-right:auto; pointer-events:none; } #cerebro .tit b { font-size:11px; letter-spacing:3px; color:var(--id-destaque); font-weight:600; } #cerebro .tit span { font-size:12.5px; opacity:.75; }
  #cerebro input, #cerebro select, #cerebro textarea { background:rgba(5,15,30,.75); border:1px solid rgba(var(--id-clara-rgb),.35); border-radius:10px; color:inherit; font:inherit; font-size:12.5px; padding:7px 10px; outline:none; }
  #cerebro input:focus, #cerebro textarea:focus { border-color:var(--id-destaque); } #cbBusca { width:240px; }
  #cerebro button { background:rgba(5,15,30,.75); border:1px solid rgba(var(--id-clara-rgb),.4); color:inherit; border-radius:10px; padding:7px 12px; font:inherit; font-size:12.5px; cursor:pointer; }
  #cerebro button:hover { border-color:var(--id-destaque); background:rgba(30,70,110,.6); } #cerebro button.pri { background:var(--id-secundaria); border-color:var(--id-principal); color:#fff; } #cerebro button.perigo:hover { background:#9b2f2f; border-color:#d05050; }
  #cerebro .leg { position:absolute; left:18px; bottom:16px; display:flex; flex-direction:column; gap:4px; font-size:12px; }
  #cerebro .leg span { display:flex; gap:7px; align-items:center; cursor:pointer; opacity:.9; user-select:none; } #cerebro .leg span.off { opacity:.3; text-decoration:line-through; } #cerebro .leg i { width:10px; height:10px; border-radius:50%; box-shadow:0 0 8px currentColor; }
  #cerebro .rot { position:absolute; transform:translate(-50%,-50%); font-size:11px; letter-spacing:1.5px; text-transform:uppercase; color:#bfeaff; opacity:.55; pointer-events:none; white-space:nowrap; text-shadow:0 0 8px #000; transition:opacity .2s; }
  #cbDica { position:absolute; pointer-events:none; max-width:320px; background:rgba(4,12,26,.92); border:1px solid rgba(var(--id-clara-rgb),.4); border-radius:10px; padding:7px 10px; font-size:12px; display:none; z-index:2; }
  #cbDica small { display:block; opacity:.65; margin-bottom:2px; }
  #cbLado { position:absolute; right:16px; top:70px; bottom:16px; width:min(380px,34vw); background:rgba(4,12,26,.88); border:1px solid rgba(var(--id-clara-rgb),.3); border-radius:16px; padding:14px; display:none; flex-direction:column; gap:8px; overflow:hidden; backdrop-filter:blur(6px); }
  #cbLado.on { display:flex; } #cbLado .cab { display:flex; align-items:center; gap:8px; } #cbLado .cab b { flex:1; font-size:11px; letter-spacing:2px; color:var(--id-destaque); }
  #cbLado .corpo { overflow:auto; flex:1; scrollbar-width:thin; font-size:13px; line-height:1.45; display:flex; flex-direction:column; gap:8px; }
  #cbLado .meta { font-size:11.5px; opacity:.7; } #cbLado .tx { font-size:14px; } #cbLado .bts { display:flex; gap:6px; flex-wrap:wrap; } #cbLado .bts button { padding:5px 10px; font-size:12px; }
  #cbLado .lig { font-size:12px; padding:5px 8px; border-radius:8px; border:1px solid rgba(var(--id-clara-rgb),.18); cursor:pointer; } #cbLado .lig:hover { border-color:var(--id-destaque); }
  #cbLado .sug { border:1px solid rgba(var(--id-clara-rgb),.25); border-radius:12px; padding:9px 10px; font-size:12.5px; } #cbLado .sug h6 { margin:0 0 4px; font-size:11px; letter-spacing:1.5px; color:var(--id-brilho); }
  #cbLado .sug ul { margin:4px 0; padding-left:16px; opacity:.85; } #cbLado .sug .novo { color:#9dffbf; margin:4px 0; } #cbLado .sug .mot { opacity:.65; font-size:11.5px; }
  #cbLado .cbst { font-size:11px; padding:1px 7px; border-radius:8px; background:rgba(255,255,255,.08); }
  #cbMsg { position:absolute; left:50%; bottom:18px; transform:translateX(-50%); background:rgba(4,12,26,.9); border:1px solid rgba(var(--id-clara-rgb),.4); border-radius:12px; padding:8px 14px; font-size:13px; display:none; }
  #cbVazio { position:absolute; inset:0; display:none; place-items:center; text-align:center; font-size:15px; opacity:.8; pointer-events:none; }`;
  document.head.appendChild(css);
  const el = document.createElement('div'); el.id = 'cerebro';
  el.innerHTML = `<div class="topo"><div class="tit"><b>◈ MEMÓRIA · CÉREBRO NEURAL</b><span id="cbInfo">carregando…</span></div>
    <input id="cbBusca" placeholder="🔎 Procurar na memória…"><select id="cbProj"><option value="">Todos os projetos</option></select>
    <select id="cbPer"><option value="">Qualquer data</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="365">Último ano</option></select>
    <button id="cbOrg" title="A NOVA aponta repetidas, desatualizadas, conflitos e tipo errado. Nada muda sem você aprovar.">🧹 Organizar</button>
    <button id="cbLista" title="A lista simples de antes">☰ Lista</button><button id="cbFechar" title="Fechar (Esc)">✕</button></div>
    <div class="leg" id="cbLeg"></div><div id="cbRots"></div><div id="cbDica"></div><div id="cbVazio"></div>
    <div id="cbLado"><div class="cab"><b id="cbLadoT"></b><button id="cbLadoX" style="padding:3px 9px">✕</button></div><div class="corpo" id="cbLadoC"></div></div><div id="cbMsg"></div>`;
  document.body.appendChild(el);
  let msgT = null; const msg = t => { const m = $('cbMsg'); m.textContent = t; m.style.display = 'block'; clearTimeout(msgT); msgT = setTimeout(() => m.style.display = 'none', 4000); };

  /* ---------- estado ---------- */
  let T = null, G = null;            // three.js e a cena
  let mapa = null, ativUlt = 0, versao = -1, pollT = null, aberto = false;
  const ocultos = new Set();          // tipos escondidos pela legenda
  let selec = -1, hover = -1, vis = [], destaque = null;   // destaque: Set de índices (busca/sugestão)

  async function abrir() {
    el.classList.add('on'); aberto = true; window.__cerebroAberto = true;
    if (!T) { try { T = await import('/vendor/three-nova.js'); } catch (e) { $('cbInfo').textContent = 'Não consegui carregar o 3D: ' + e.message; return; } montarCena(); }
    await carregar(); loop(); clearInterval(pollT); pollT = setInterval(atividade, 1500);
    setTimeout(() => $('cbBusca').focus(), 200);
  }
  function fechar() { el.classList.remove('on'); aberto = false; window.__cerebroAberto = false; clearInterval(pollT); fecharLado(); }
  $('cbFechar').onclick = fechar;
  addEventListener('keydown', e => { if (aberto && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if ($('cbLado').classList.contains('on')) fecharLado(); else fechar(); } }, true);
  $('cbLista').onclick = () => { fechar(); try { $('memModal').classList.add('open'); window.refreshMemory && window.refreshMemory(); } catch (_) {} };
  // o botão 🧠 Memória abre o cérebro (a lista continua no ☰)
  const bm = $('btnMem'); if (bm) bm.onclick = () => abrir();

  /* ---------- cena 3D ---------- */
  function montarCena() {
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(1.25, devicePixelRatio || 1)); el.insertBefore(renderer.domElement, el.firstChild);
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1, .01, 50); camera.position.set(1.9, .9, 2.1);
    const controls = new T.OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = .08; controls.minDistance = .5; controls.maxDistance = 7; controls.autoRotate = true; controls.autoRotateSpeed = .45;
    renderer.domElement.addEventListener('pointerdown', () => { controls.autoRotate = false; clearTimeout(G && G.giroT); if (G) G.giroT = setTimeout(() => controls.autoRotate = true, 20000); });
    const raiz = new T.Group(); scene.add(raiz);
    // casca do cérebro: pontinhos na superfície dos dois hemisférios, com dobras (giros)
    const n = 6500, p = new Float32Array(n * 3);   // casca mais leve (era 11 mil pontos)
    for (let i = 0; i < n; i++) {
      const lado = i % 2 ? 1 : -1, u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      let x = r * Math.cos(th), y = u, z = r * Math.sin(th);
      const dobra = 1 + .045 * Math.sin(9 * x + 7 * y) * Math.cos(8 * z - 5 * y) + .03 * Math.sin(17 * z + 3 * x);
      x = lado * .56 + x * .62 * dobra; y = y * .76 * dobra - (Math.abs(z) > .7 && y < -.3 ? .05 : 0); z = z * 1.08 * dobra;
      if (lado * x < .06) x = lado * .06;
      p.set([x, y, z], i * 3);
    }
    const cvP = document.createElement('canvas'); cvP.width = cvP.height = 64; { const c = cvP.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    const bolinha = new T.CanvasTexture(cvP);
    const gC = new T.BufferGeometry(); gC.setAttribute('position', new T.BufferAttribute(p, 3));
    const casca = new T.Points(gC, new T.PointsMaterial({ map: bolinha, color: 0x4fb8ff, size: .016, transparent: true, opacity: .34, depthWrite: false, blending: T.AdditiveBlending }));
    raiz.add(casca);
    // núcleo (de onde saem os pulsos de lembrança)
    const nucleo = new T.Mesh(new T.SphereGeometry(.022, 16, 16), new T.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: .8 }));
    nucleo.visible = false; raiz.add(nucleo);   // sem a esfera no meio (os pulsos de lembrança continuam saindo do centro)
    // neurônios
    const matN = new T.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uPx: { value: renderer.getPixelRatio() } },
      vertexShader: `attribute vec3 cor; attribute float tam; attribute float luz; attribute float fase; uniform float uT; uniform float uPx; varying vec3 vC; varying float vL;
        void main(){ vC = cor; vL = luz * (0.82 + 0.18 * sin(uT * 2.2 + fase)); vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = tam * uPx * (3.2 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vL; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d); if (r > .5) discard;
        float nuc = smoothstep(.22, .0, r), halo = smoothstep(.5, .1, r) * .55; gl_FragColor = vec4(mix(vC, vec3(1.0), nuc * .55), (nuc + halo) * vL); }`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    const neur = new T.Points(new T.BufferGeometry(), matN); raiz.add(neur);
    const sin = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .32, depthWrite: false, blending: T.AdditiveBlending })); raiz.add(sin);
    const sinT = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .75, depthWrite: false, blending: T.AdditiveBlending })); raiz.add(sinT);
    const sinSel = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .85, depthWrite: false, blending: T.AdditiveBlending })); raiz.add(sinSel);
    // pulsos (sinais andando nas sinapses)
    const MAXP = 240, pp = new Float32Array(MAXP * 3), pc = new Float32Array(MAXP * 3);
    const gP = new T.BufferGeometry(); gP.setAttribute('position', new T.BufferAttribute(pp, 3)); gP.setAttribute('color', new T.BufferAttribute(pc, 3));
    const pulsosObj = new T.Points(gP, new T.PointsMaterial({ map: bolinha, size: .05, vertexColors: true, transparent: true, opacity: .95, depthWrite: false, blending: T.AdditiveBlending })); raiz.add(pulsosObj);
    const ray = new T.Raycaster(); ray.params.Points.threshold = .03;
    G = { renderer, scene, camera, controls, raiz, casca, nucleo, neur, sin, sinT, sinSel, pulsosObj, pulsos: [], ray, relogio: new T.Clock(), voo: null, ultimoDisparo: 0, nasc: new Map() };
    const tam = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    new ResizeObserver(tam).observe(el); tam();
    // mouse: dica e clique
    const cv = renderer.domElement; let baixo = null;
    cv.addEventListener('pointermove', e => { G.mouse = e; G.mouseNovo = true; });
    cv.addEventListener('pointerdown', e => { baixo = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', e => { if (baixo && Math.hypot(e.clientX - baixo[0], e.clientY - baixo[1]) < 5) { const i = pegar(e); if (i >= 0) selecionar(i); else if (selec >= 0) { selec = -1; fecharLado(); pintar(); } } baixo = null; });
    cv.addEventListener('pointerleave', () => { G.mouse = null; $('cbDica').style.display = 'none'; });
  }
  function pegar(e) {
    if (!mapa || !mapa.nos.length) return -1;
    const r = G.renderer.domElement.getBoundingClientRect();
    G.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), G.camera);
    G.ray.params.Points.threshold = .012 * G.camera.position.distanceTo(G.controls.target);
    const hs = G.ray.intersectObject(G.neur).filter(h => vis[h.index]);
    return hs.length ? hs.sort((a, b) => a.distanceToRay - b.distanceToRay)[0].index : -1;
  }

  /* ---------- dados ---------- */
  async function carregar(manter) {
    let r; try { r = res(await sysCall('memoria_mapa', {})); } catch (e) { $('cbInfo').textContent = 'Não consegui ler a memória: ' + e.message; return; }
    const antigos = mapa ? new Set(mapa.nos.map(n => n.id)) : null, idSel = selec >= 0 && mapa ? mapa.nos[selec].id : null;
    mapa = r; if (!ativUlt) ativUlt = r.atividade || 0;
    if (antigos) for (const [i, n] of mapa.nos.entries()) if (!antigos.has(n.id)) G.nasc.set(i, performance.now());   // nasceu agora
    selec = idSel ? mapa.nos.findIndex(n => n.id === idSel) : -1;
    // vizinhos de cada neurônio
    mapa.viz = mapa.nos.map(() => []); for (const [a, b, w] of mapa.ligacoes) { mapa.viz[a].push([b, w]); mapa.viz[b].push([a, w]); }
    mapa.maxU = Math.max(1, ...mapa.nos.map(n => n.u));
    const pos = new Float32Array(mapa.nos.length * 3), fase = new Float32Array(mapa.nos.length);
    mapa.nos.forEach((n, i) => { pos.set([n.x, n.y, n.z], i * 3); fase[i] = (i * 2.399) % 6.283; });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('fase', new T.BufferAttribute(fase, 1));
    g.setAttribute('cor', new T.BufferAttribute(new Float32Array(mapa.nos.length * 3), 3)); g.setAttribute('tam', new T.BufferAttribute(new Float32Array(mapa.nos.length), 1)); g.setAttribute('luz', new T.BufferAttribute(new Float32Array(mapa.nos.length), 1));
    G.neur.geometry.dispose(); G.neur.geometry = g;
    const lp = new Float32Array(mapa.ligacoes.length * 6); mapa.ligacoes.forEach(([a, b], k) => { lp.set([mapa.nos[a].x, mapa.nos[a].y, mapa.nos[a].z, mapa.nos[b].x, mapa.nos[b].y, mapa.nos[b].z], k * 6); });
    const gl = new T.BufferGeometry(); gl.setAttribute('position', new T.BufferAttribute(lp, 3)); gl.setAttribute('color', new T.BufferAttribute(new Float32Array(mapa.ligacoes.length * 6), 3));
    G.sin.geometry.dispose(); G.sin.geometry = gl;
    // sinapses com tipo (experiência, evolução, contradição…): cor do tipo; sugeridas mais apagadas
    mapa.tipadas = mapa.tipadas || []; const tp = new Float32Array(mapa.tipadas.length * 6); mapa.tipadas.forEach(([a, b], k) => { tp.set([mapa.nos[a].x, mapa.nos[a].y, mapa.nos[a].z, mapa.nos[b].x, mapa.nos[b].y, mapa.nos[b].z], k * 6); });
    const gt = new T.BufferGeometry(); gt.setAttribute('position', new T.BufferAttribute(tp, 3)); gt.setAttribute('color', new T.BufferAttribute(new Float32Array(mapa.tipadas.length * 6), 3));
    G.sinT.geometry.dispose(); G.sinT.geometry = gt;
    for (const [a, b, tipo, f, sug] of mapa.tipadas) if (!sug) { mapa.viz[a].push([b, Math.max(.75, f), tipo]); mapa.viz[b].push([a, Math.max(.75, f), tipo]); }
    // filtros, legenda e rótulos das regiões
    const ps = [...new Set(mapa.nos.map(n => n.p).filter(Boolean))].sort(), sp = $('cbProj'), atual = sp.value;
    sp.innerHTML = '<option value="">Todos os projetos</option>' + ps.map(p => `<option ${p === atual ? 'selected' : ''}>${esc(p)}</option>`).join('');
    const cont = {}; mapa.nos.forEach(n => cont[n.c] = (cont[n.c] || 0) + 1);
    $('cbLeg').innerHTML = Object.keys(CORES).filter(c => cont[c]).map(c => `<span data-c="${c}" class="${ocultos.has(c) ? 'off' : ''}"><i style="background:${CORES[c]};color:${CORES[c]}"></i>${NOMES[c]} · ${cont[c]}</span>`).join('');
    $('cbLeg').querySelectorAll('span').forEach(s => s.onclick = () => { ocultos.has(s.dataset.c) ? ocultos.delete(s.dataset.c) : ocultos.add(s.dataset.c); s.classList.toggle('off'); aplicarFiltros(); });
    $('cbRots').innerHTML = mapa.grupos.slice(0, 14).map((gr, i) => `<div class="rot" data-g="${i}">${esc(gr.nome)} · ${gr.n}</div>`).join('');
    infoPadrao();
    $('cbVazio').style.display = mapa.total ? 'none' : 'grid';
    $('cbVazio').innerHTML = 'O cérebro ainda está vazio.<br><small>Conte coisas para a NOVA ("lembra que…") e as memórias vão aparecendo aqui como neurônios.</small>';
    aplicarFiltros(); if (selec >= 0) mostrarMemoria(selec);
  }
  let infoT = null; const infoPadrao = () => { if (mapa) $('cbInfo').textContent = `${mapa.total} memórias · ${mapa.grupos.length} regiões · ${mapa.ligacoes.length} sinapses${mapa.sem_vetor ? ` · ${mapa.sem_vetor} ainda sem "significado" (calculado aos poucos)` : ''}`; };
  function aplicarFiltros(voar) {
    if (!mapa) return;
    const q = norm($('cbBusca').value.trim()), pj = $('cbProj').value, dias = +$('cbPer').value || 0;
    const desde = dias ? new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10) : '';
    const ws = q.split(/\s+/).filter(w => w.length > 1);
    vis = mapa.nos.map(n => !ocultos.has(n.c) && (!pj || n.p === pj) && (!desde || n.a >= desde));
    destaque = ws.length ? new Set(mapa.nos.map((n, i) => vis[i] && ws.every(w => norm(n.t + ' ' + n.p + ' ' + NOMES[n.c]).includes(w)) ? i : -1).filter(i => i >= 0)) : destaque && destaque.sugestao ? destaque : null;
    pintar();
    if (ws.length) { $('cbInfo').textContent = `${destaque.size} memória(s) sobre "${$('cbBusca').value.trim()}"`; if (voar !== false && destaque.size) voarPara([...destaque]); }
  }
  let buscaT = null; $('cbBusca').oninput = () => { clearTimeout(buscaT); buscaT = setTimeout(() => aplicarFiltros(true), 250); };
  $('cbProj').onchange = () => { aplicarFiltros(); const pj = $('cbProj').value; if (pj) voarPara(mapa.nos.map((n, i) => n.p === pj ? i : -1).filter(i => i >= 0)); };
  $('cbPer').onchange = () => aplicarFiltros();
  // cor, tamanho e brilho de cada neurônio (uso, idade, status, busca, seleção)
  function pintar() {
    if (!mapa || !G) return;
    const g = G.neur.geometry; if (!g.attributes.cor) return;
    const cor = g.attributes.cor.array, tam = g.attributes.tam.array, luz = g.attributes.luz.array, c = new T.Color();
    const hoje = Date.now(), vizSel = new Set(selec >= 0 ? mapa.viz[selec].map(x => x[0]) : []);
    mapa.nos.forEach((n, i) => {
      c.set(n.s === 'desatualizado' ? '#6b7480' : CORES[n.c] || '#ccc'); cor.set([c.r, c.g, c.b], i * 3);
      const uso = Math.sqrt((n.u + 1) / (mapa.maxU + 1)), idadeD = (hoje - new Date(n.a || n.d).getTime()) / 864e5;
      tam[i] = !vis[i] ? 0 : (13 + 22 * uso) * (i === selec ? 1.9 : vizSel.has(i) ? 1.3 : 1) * (destaque && destaque.has(i) ? 1.5 : 1);
      let l = .5 + .5 * uso; if (idadeD < 14) l += .25; if (idadeD > 180 && n.u < 2) l *= .6; if (n.s === 'desatualizado') l *= .55; if (n.s === 'hipotese') l *= .8;
      if (destaque && !destaque.has(i)) l *= .12; if (selec >= 0 && i !== selec && !vizSel.has(i)) l *= .35;
      luz[i] = Math.min(1.4, l);
    });
    g.attributes.cor.needsUpdate = g.attributes.tam.needsUpdate = g.attributes.luz.needsUpdate = true;
    const lc = G.sin.geometry.attributes.color; if (lc) { const a = lc.array; mapa.ligacoes.forEach(([x, y, w], k) => { const on = vis[x] && vis[y] && (!destaque || (destaque.has(x) && destaque.has(y))); const f = on ? (w - .6) * 1.6 : 0; const ca = new T.Color(CORES[mapa.nos[x].c]).multiplyScalar(f), cb = new T.Color(CORES[mapa.nos[y].c]).multiplyScalar(f); a.set([ca.r, ca.g, ca.b, cb.r, cb.g, cb.b], k * 6); }); lc.needsUpdate = true; }
    const tc = G.sinT.geometry.attributes.color; if (tc) { const a = tc.array, TP = mapa.tipos || {}; mapa.tipadas.forEach(([x, y, tipo, f, sug], k) => { const on = vis[x] && vis[y] && (!destaque || (destaque.has(x) || destaque.has(y))) && (selec < 0 || x === selec || y === selec); const c = new T.Color((TP[tipo] || {}).cor || '#ffffff').multiplyScalar(on ? (sug ? .35 : .55 + .45 * f) : 0); a.set([c.r, c.g, c.b, c.r, c.g, c.b], k * 6); }); tc.needsUpdate = true; }
    // sinapses da memória selecionada, em destaque
    const sp = []; if (selec >= 0) for (const [j] of mapa.viz[selec]) { const a = mapa.nos[selec], b = mapa.nos[j]; sp.push(a.x, a.y, a.z, b.x, b.y, b.z); }
    G.sinSel.geometry.dispose(); G.sinSel.geometry = new T.BufferGeometry(); G.sinSel.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(sp), 3));
  }
  function visaoGeral() { if (!G) return; G.voo = { de: G.controls.target.clone(), para: new T.Vector3(), cde: G.camera.position.clone(), cpara: new T.Vector3(1.9, .9, 2.1), t0: performance.now() }; }
  function voarPara(is) {
    if (!is.length) return; const c = new T.Vector3(); is.forEach(i => c.add(new T.Vector3(mapa.nos[i].x, mapa.nos[i].y, mapa.nos[i].z))); c.divideScalar(is.length);
    let r = 0; is.forEach(i => r = Math.max(r, c.distanceTo(new T.Vector3(mapa.nos[i].x, mapa.nos[i].y, mapa.nos[i].z))));
    const dir = G.camera.position.clone().sub(G.controls.target).normalize(), dist = Math.max(.7, Math.min(3.4, r * 3 + .6));
    G.voo = { de: G.controls.target.clone(), para: c, cde: G.camera.position.clone(), cpara: c.clone().add(dir.multiplyScalar(dist)), t0: performance.now() };
    G.controls.autoRotate = false; clearTimeout(G.giroT); G.giroT = setTimeout(() => G.controls.autoRotate = true, 25000);
  }

  /* ---------- pulsos: a "simulação" ---------- */
  function pulso(de, para, cor, dur = 900) { if (G.pulsos.length >= 240) G.pulsos.shift(); G.pulsos.push({ de, para, cor: new T.Color(cor), t0: performance.now(), dur }); }
  const P = i => new T.Vector3(mapa.nos[i].x, mapa.nos[i].y, mapa.nos[i].z);
  function lembrou(ids, tipo) {
    const is = ids.map(id => mapa.nos.findIndex(n => n.id === id)).filter(i => i >= 0); if (!is.length) return;
    is.forEach((i, k) => setTimeout(() => {
      pulso(new T.Vector3(), P(i), tipo === 'nova' ? '#ffffff' : '#9fe8ff', 1100);
      setTimeout(() => { for (const [j] of mapa.viz[i].slice(0, 3)) pulso(P(i), P(j), CORES[mapa.nos[i].c], 800); }, 1100);   // e acende as ligadas
      G.nasc.set(i, performance.now() + 1000);
    }, k * 140));
    $('cbInfo').textContent = tipo === 'nova' ? '✨ memória nova' : `⚡ a NOVA lembrou de ${is.length} memória(s) agora`;
    clearTimeout(infoT); infoT = setTimeout(infoPadrao, 5000);
  }
  async function atividade() {
    if (!aberto || document.hidden) return;
    let r; try { r = res(await sysCall('memoria_atividade', { desde: ativUlt })); } catch (_) { return; }
    const mudou = versao >= 0 && r.versao !== versao; versao = r.versao;
    if (!r.itens || !r.itens.length) { if (mudou) await carregar(); return; }   // editada, apagada, desfeita… em outro lugar
    ativUlt = r.ultimo;
    if (mudou || r.itens.some(x => x.tipo === 'nova')) await carregar();
    for (const x of r.itens) lembrou(x.ids, x.tipo);
  }

  /* ---------- desenho ---------- */
  let raf = 0;
  function loop() {
    cancelAnimationFrame(raf);
    const passo = () => {
      if (!aberto) return; raf = requestAnimationFrame(passo); if (document.hidden) return;
      // nas visões 2D (regiões, conexões, linha do tempo) o 3D fica quase invisível atrás: desenha só 2 vezes por segundo
      if (window.__cerebroNeural && window.__cerebroNeural.modo !== '3d') { const ag = performance.now(); if (ag - (G.ult2d || 0) < 500) return; G.ult2d = ag; }
      const agora = performance.now(), t = G.relogio.getElapsedTime();
      G.neur.material.uniforms.uT.value = t; G.nucleo.scale.setScalar(1 + .25 * Math.sin(t * 3));
      // voo da câmera
      if (G.voo) { const k = Math.min(1, (agora - G.voo.t0) / 900), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; G.controls.target.lerpVectors(G.voo.de, G.voo.para, e); G.camera.position.lerpVectors(G.voo.cde, G.voo.cpara, e); if (k >= 1) G.voo = null; }
      G.controls.update();
      // disparos espontâneos (o cérebro "pensando"): sinais aleatórios pelas sinapses visíveis
      if (mapa && mapa.ligacoes.length && agora - G.ultimoDisparo > 180) { G.ultimoDisparo = agora; const [a, b] = mapa.ligacoes[(Math.random() * mapa.ligacoes.length) | 0]; if (vis[a] && vis[b]) { const ida = Math.random() < .5; pulso(P(ida ? a : b), P(ida ? b : a), CORES[mapa.nos[ida ? a : b].c], 1200); } }
      // neurônios nascendo/acendendo
      if (G.nasc.size && mapa) { const tam = G.neur.geometry.attributes.tam; let mudou = false; for (const [i, t0] of G.nasc) { const k = (agora - t0) / 1400; if (k < 0) continue; if (k >= 1) { G.nasc.delete(i); mudou = true; continue; } } if (mudou) pintar(); else if (tam) { for (const [i, t0] of G.nasc) { const k = (agora - t0) / 1400; if (k >= 0 && k < 1 && vis[i]) tam.array[i] = (13 + 22 * Math.sqrt((mapa.nos[i].u + 1) / (mapa.maxU + 1))) * (1 + 2.2 * Math.sin(Math.PI * k)); } tam.needsUpdate = true; } }
      // pulsos
      const pa = G.pulsosObj.geometry.attributes.position.array, pc = G.pulsosObj.geometry.attributes.color.array; let n = 0;
      G.pulsos = G.pulsos.filter(p => agora - p.t0 < p.dur);
      for (const p of G.pulsos) { const k = (agora - p.t0) / p.dur; const v = p.de.clone().lerp(p.para, k); pa.set([v.x, v.y, v.z], n * 3); const f = Math.sin(Math.PI * k); pc.set([p.cor.r * f, p.cor.g * f, p.cor.b * f], n * 3); n++; }
      G.pulsosObj.geometry.setDrawRange(0, n); G.pulsosObj.geometry.attributes.position.needsUpdate = G.pulsosObj.geometry.attributes.color.needsUpdate = true;
      // dica do mouse
      if (G.mouse && mapa && G.mouseNovo) { G.mouseNovo = false; const i = pegar(G.mouse); if (i !== hover) { hover = i; const d = $('cbDica'); if (i >= 0) { const m = mapa.nos[i]; d.innerHTML = `<small>${esc(NOMES[m.c] || m.c)}${m.p ? ' · ' + esc(m.p) : ''} · ${esc(m.d)}</small>${esc(m.t.length > 160 ? m.t.slice(0, 159) + '…' : m.t)}`; d.style.display = 'block'; } else d.style.display = 'none'; } if (hover >= 0) { const d = $('cbDica'); d.style.left = Math.min(innerWidth - 340, G.mouse.clientX + 14) + 'px'; d.style.top = (G.mouse.clientY + 14) + 'px'; } }
      // rótulos das regiões
      if (mapa) { const w = el.clientWidth, h = el.clientHeight; for (const r of $('cbRots').children) { const g = mapa.grupos[+r.dataset.g], v = new T.Vector3(g.x, g.y + .12, g.z).project(G.camera); r.style.display = v.z > 1 ? 'none' : ''; r.style.left = ((v.x + 1) / 2 * w) + 'px'; r.style.top = ((1 - v.y) / 2 * h) + 'px'; r.style.opacity = destaque || selec >= 0 ? .25 : .6; } }
      G.renderer.render(G.scene, G.camera);
    };
    passo();
  }

  /* ---------- painel lateral: a memória clicada ---------- */
  function fecharLado() { $('cbLado').classList.remove('on'); if (destaque && destaque.sugestao) { destaque = null; pintar(); } }
  $('cbLadoX').onclick = () => { fecharLado(); if (selec >= 0) { selec = -1; pintar(); } visaoGeral(); };
  function selecionar(i) { selec = i; pintar(); mostrarMemoria(i); voarPara([i, ...mapa.viz[i].map(x => x[0])]); for (const [j] of mapa.viz[i].slice(0, 6)) pulso(P(i), P(j), CORES[mapa.nos[i].c], 700); }
  function mostrarMemoria(i, editar) {
    if (!editar && window.__cerebroNeural && window.__cerebroNeural.painel) return window.__cerebroNeural.painel(i);
    const m = mapa.nos[i]; $('cbLado').classList.add('on'); $('cbLadoT').textContent = '◈ MEMÓRIA';
    const ST = { confirmado: 'confirmada', hipotese: 'hipótese', desatualizado: 'desatualizada' };
    const ligadas = mapa.viz[i].slice().sort((a, b) => b[1] - a[1]);
    $('cbLadoC').innerHTML = editar
      ? `<textarea id="cbEdTx" rows="6">${esc(m.t)}</textarea><label class="meta">Tipo</label><select id="cbEdCat">${Object.keys(NOMES).filter(c => c !== 'diario').map(c => `<option value="${c}" ${c === m.c ? 'selected' : ''}>${NOMES[c]}</option>`).join('')}</select>
         <label class="meta">Projeto</label><input id="cbEdPj" value="${esc(m.p)}" placeholder="(nenhum)"><div class="bts"><button class="pri" id="cbEdOk">Salvar</button><button id="cbEdX">Cancelar</button></div>`
      : `<div class="meta"><span style="color:${CORES[m.c]}">● ${esc(NOMES[m.c] || m.c)}</span>${m.p ? ' · 📁 ' + esc(m.p) : ''} · <span class="cbst">${ST[m.s] || m.s}</span></div>
         <div class="tx">${esc(m.t)}</div>
         <div class="meta">Guardada em ${esc(m.d.split('-').reverse().join('/'))}${m.a && m.a !== m.d ? ` · atualizada em ${esc(m.a.split('-').reverse().join('/'))}` : ''} · usada ${m.u} vez(es)</div>
         <div class="bts"><button id="cbEd">✎ Editar</button>${m.s === 'desatualizado' ? '<button id="cbOk">✓ Ainda vale</button>' : '<button id="cbVelha" title="Ela continua guardada, mas a NOVA deixa de usar">⌛ Desatualizada</button>'}<button class="perigo" id="cbDel">🗑 Apagar</button></div>
         ${ligadas.length ? `<div class="meta" style="margin-top:6px">Ligadas por significado (${ligadas.length})</div>${ligadas.map(([j, w]) => `<div class="lig" data-j="${j}"><span style="color:${CORES[mapa.nos[j].c]}">●</span> ${esc(mapa.nos[j].t.slice(0, 120))} <small style="opacity:.55">${Math.round(w * 100)}%</small></div>`).join('')}` : '<div class="meta">Sem ligações ainda.</div>'}`;
    const C = $('cbLadoC'), mudar = async (tool, args, txt) => { try { await sysCall(tool, args); msg(txt + ' (↶ desfaz)'); try { window.refreshMemory && window.refreshMemory(); } catch (_) {} await carregar(); } catch (e) { msg('⚠ ' + e.message); } };
    if (editar) { C.querySelector('#cbEdX').onclick = () => mostrarMemoria(i); C.querySelector('#cbEdOk').onclick = () => mudar('memoria_editar', { id: m.id, texto: C.querySelector('#cbEdTx').value, categoria: C.querySelector('#cbEdCat').value, projeto: C.querySelector('#cbEdPj').value }, 'Memória editada'); return; }
    C.querySelector('#cbEd').onclick = () => mostrarMemoria(i, true);
    const v = C.querySelector('#cbVelha'); if (v) v.onclick = () => mudar('memoria_editar', { id: m.id, status: 'desatualizado' }, 'Marcada como desatualizada');
    const ok = C.querySelector('#cbOk'); if (ok) ok.onclick = () => mudar('memoria_editar', { id: m.id, status: 'confirmado' }, 'Marcada como válida');
    C.querySelector('#cbDel').onclick = async () => { selec = -1; fecharLado(); await mudar('memoria_apagar', { id: m.id }, 'Memória apagada'); };
    C.querySelectorAll('.lig').forEach(d => d.onclick = () => selecionar(+d.dataset.j));
  }

  /* ---------- organizador ---------- */
  $('cbOrg').onclick = () => organizar();
  async function organizar() {
    selec = -1; pintar(); visaoGeral(); $('cbLado').classList.add('on'); $('cbLadoT').textContent = '🧹 ORGANIZAR A MEMÓRIA';
    $('cbLadoC').innerHTML = '<div class="meta">⏳ Analisando as memórias: repetidas, desatualizadas, conflitos e tipo errado…</div>';
    // enquanto analisa, o cérebro "pensa" mais
    const zum = setInterval(() => { if (mapa && mapa.ligacoes.length) for (let k = 0; k < 4; k++) { const [a, b] = mapa.ligacoes[(Math.random() * mapa.ligacoes.length) | 0]; pulso(P(a), P(b), '#ffd27a', 700); } }, 120);
    let r; try { r = res(await sysCall('memoria_organizar', {})); } catch (e) { clearInterval(zum); $('cbLadoC').innerHTML = `<div class="meta">⚠ ${esc(e.message)}</div>`; return; }
    clearInterval(zum); listarSugestoes(r.sugestoes || [], r);
  }
  function listarSugestoes(l, r) {
    const T_ = { juntar: '⧉ REPETIDAS · JUNTAR', desatualizada: '⌛ DESATUALIZADA', conflito: '⚠ CONFLITO', categoria: '🏷 TIPO ERRADO' };
    $('cbLadoC').innerHTML = `<div class="meta">${esc(r && r.aviso || '')}${r && r.sem_ia ? ' (Sem IA configurada: só procurei repetidas idênticas.)' : ''}</div>` + l.map(s => `<div class="sug" data-s="${esc(s.sid)}"><h6>${T_[s.tipo] || s.tipo}</h6>
      ${s.tipo === 'juntar' ? `<ul>${s.textos.map(t => `<li>${esc(t)}</li>`).join('')}</ul><div class="novo">→ ${esc(s.texto)}</div>`
        : s.tipo === 'desatualizada' ? `<ul><li>${esc(s.textos[0])}</li></ul>${s.textos[1] ? `<div class="novo">vale agora: ${esc(s.textos[1])}</div>` : ''}`
        : s.tipo === 'categoria' ? `<ul><li>${esc(s.textos[0])}</li></ul><div class="novo">→ ${esc(NOMES[s.categoria] || s.categoria)}</div>`
        : `<ul>${s.textos.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`}
      <div class="mot">${esc(s.motivo || '')}</div><div class="bts" style="margin-top:6px">${s.tipo !== 'conflito' ? '<button class="pri" data-a="ok">Aplicar</button>' : ''}<button data-a="ver">👁 Ver</button><button data-a="x">Ignorar</button></div></div>`).join('');
    $('cbLadoC').querySelectorAll('.sug').forEach(d => {
      const s = l.find(x => x.sid === d.dataset.s), ids = s.ids || [s.id, s.por].filter(Boolean);
      d.querySelector('[data-a=ver]').onclick = () => { const is = ids.map(id => mapa.nos.findIndex(n => n.id === id)).filter(i => i >= 0); destaque = new Set(is); destaque.sugestao = true; pintar(); voarPara(is); is.forEach(i => pulso(new T.Vector3(), P(i), '#ffd27a', 900)); };
      d.querySelector('[data-a=x]').onclick = async () => { await sysCall('memoria_ignorar_sugestao', { sid: s.sid }).catch(() => {}); l = l.filter(x => x !== s); d.remove(); if (!l.length) listarSugestoes([], { aviso: 'Pronto: nada mais para revisar.' }); };
      const ok = d.querySelector('[data-a=ok]'); if (ok) ok.onclick = async () => {
        try { const a = res(await sysCall('memoria_aplicar_sugestao', { sid: s.sid })); if (a.error) throw new Error(a.error); msg('✓ Aplicado: ' + (a.resumo || s.tipo) + ' (↶ desfaz)'); l = l.filter(x => x !== s); d.remove(); destaque = null; await carregar(); try { window.refreshMemory && window.refreshMemory(); } catch (_) {} if (!l.length) listarSugestoes([], { aviso: 'Pronto: a memória está organizada.' }); }
        catch (e) { msg('⚠ ' + e.message); }
      };
    });
  }

  // "mostra minha memória" / "abre o cérebro" / "organiza minha memória": abre direto, sem depender da IA
  const PEDIDO = /^\s*(nova[,\s]+)?(mostr[ae]|abr[ea]|ver|quero ver|me mostra)\s+(a\s+)?(minha\s+|sua\s+|tua\s+)?(mem[oó]ria|c[eé]rebro)( neural| da nova| da mem[oó]ria)?\s*[.!?]*\s*$|^\s*(nova[,\s]+)?organiz[ae]r?\s+(a\s+)?(minha\s+|sua\s+)?mem[oó]ria\s*[.!?]*\s*$/i;
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '');
    if (!window.NovaLocked && PEDIDO.test(t)) {
      try { addMsg(t, 'user'); } catch (_) {}
      await abrir(); const org = /organiz/i.test(t); if (org) organizar();
      const r = org ? 'Abri o cérebro da memória e estou analisando o que dá para organizar. Nada muda sem você aprovar.' : `Aqui está o cérebro da memória: ${mapa ? mapa.total : 0} memórias em ${mapa ? mapa.grupos.length : 0} regiões. Clique num neurônio para ver os detalhes.`;
      try { (window.announce || reply)(r); } catch (_) { try { addMsg(r, 'bot'); } catch (__) {} }
      return;
    }
    return _pi.call(this, raw, ...rest);
  };
  window.__cerebro = { abrir, fechar, organizar, get mapa() { return mapa; }, get G() { return G; }, selecionar, carregar, pintar, aplicarFiltros, msg, voarPara, visaoGeral, mostrarMemoria, fecharLado, CORES, NOMES,
    get aberto() { return aberto; }, get vis() { return vis; }, get selec() { return selec; }, set selec(v) { selec = v; }, get destaque() { return destaque; }, set destaque(v) { destaque = v; },
    pulsoEntre: (i, j, cor) => { if (G && mapa && mapa.nos[i] && mapa.nos[j]) pulso(P(i), P(j), cor || CORES[mapa.nos[i].c], 800); } };
})();
