/* NOVA — holograma 3D (roda na janela transparente do HUD, por cima de tudo).
   Mostra objetos prontos (Terra, sistema solar, átomo, DNA…), modelos 3D da internet ou do PC (.glb/.obj/.stl/.fbx/.ply)
   e fotos transformadas em 3D (profundidade estimada por IA, rodando no próprio PC). */
const T = await import('/vendor/three-nova.js');

const OURO = document.documentElement.classList.contains('ouro');
const COR = new T.Color(OURO ? '#dfe6ee' : '#5fe6ff');   // cor do tema (preto ou azul)
let ctx = null;   // { el, renderer, scene, camera, controls, obj, base, clock, giro, arame, raf, info }

/* ---------- material de holograma (fresnel + linhas de varredura) ---------- */
function matHolo(cor = COR, forca = 1) {
  return new T.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uCor: { value: cor.clone() }, uForca: { value: forca } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vY = w.y; vN = normalize(normalMatrix * normal); vec4 mv = viewMatrix * w; vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uT; uniform vec3 uCor; uniform float uForca; varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float linhas = 0.75 + 0.25 * sin(vY * 160.0 - uT * 6.0);
        float pulso = 0.85 + 0.15 * sin(uT * 2.0);
        float a = (0.12 + f * 0.9) * linhas * pulso * min(uForca, 1.6);
        vec3 c = mix(uCor * 0.55, mix(uCor, vec3(0.85, 0.97, 1.0), 0.35), f);
        gl_FragColor = vec4(c, clamp(a, 0.0, 0.9)); }`,
    transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.NormalBlending,
  });
}
const matLinha = (op = .7) => new T.LineBasicMaterial({ color: COR, transparent: true, opacity: op * .8, depthWrite: false });
function matPontos(tam = .02, op = .9, cor = COR) {
  const px = Math.max(1.6, tam * 110) * Math.min(2, devicePixelRatio || 1);
  return new T.ShaderMaterial({
    uniforms: { uCor: { value: cor.clone() }, uOp: { value: op }, uPx: { value: px } },
    vertexShader: `uniform float uPx; varying float vF; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0);
      vec3 n = normalize((modelMatrix * vec4(position,0.0)).xyz); vF = 1.0; gl_PointSize = uPx * (4.6 / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCor; uniform float uOp; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
      float a = smoothstep(0.5, 0.15, r) * uOp; gl_FragColor = vec4(mix(uCor, (uCor * 0.4 + vec3(0.6)), smoothstep(0.25,0.0,r) * 0.5), a); }`,
    transparent: true, depthWrite: false,
  });
}

// aplica o visual de holograma em qualquer modelo (troca materiais, soma arestas)
function holografar(raiz) {
  let tri = 0; raiz.traverse(o => { if (o.isMesh && o.geometry) tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  const arestas = tri < 250000;
  const add = [];
  raiz.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
    o.material = matHolo();
    if (arestas) { try { const e = new T.LineSegments(new T.EdgesGeometry(o.geometry, 28), matLinha(.6)); e.userData.aresta = true; add.push([o, e]); } catch (_) {} }
  });
  add.forEach(([o, e]) => o.add(e));
  return raiz;
}
// centraliza e deixa do tamanho certo
function ajustar(o, raio = 1) {
  const box = new T.Box3().setFromObject(o); const c = box.getCenter(new T.Vector3()); const t = box.getSize(new T.Vector3());
  const m = Math.max(t.x, t.y, t.z) || 1; const g = new T.Group(); o.position.sub(c); g.add(o); g.scale.setScalar(2 * raio / m); return g;
}

/* ---------- objetos prontos ---------- */
const PRONTOS = {
  bancada() {
    const g = new T.Group();
    function peca(nome, tamanho, posicao, cor) {
      const geo = new T.BoxGeometry(...tamanho);
      const p = new T.Mesh(geo, matHolo(new T.Color(cor), 1.15));
      const bordas = new T.LineSegments(new T.EdgesGeometry(geo), matLinha(.7));
      bordas.userData.aresta = true;
      p.add(bordas); p.name = nome; p.position.set(...posicao); g.add(p);
    }
    peca('Carcaça', [1.05,2.04,.09], [0,0,-.12], '#59bbff');
    peca('Tela', [1,1.99,.05], [0,0,.18], '#69f3ff');
    peca('Bateria', [.67,1.17,.1], [0,-.1,.015], '#afecc7');
    peca('Placa principal', [.84,.32,.07], [0,.72,.02], '#72db9b');
    peca('Módulo de câmeras', [.28,.28,.11], [-.28,.72,.07], '#f3ce8b');
    peca('Conector de carga', [.28,.11,.09], [0,-.92,.025], '#f3ce8b');
    return g;
  },
  terra() {
    const g = new T.Group();
    const oceano = new T.Mesh(new T.SphereGeometry(0.995, 64, 48), new T.MeshBasicMaterial({ color: OURO ? '#07090c' : '#06265e', transparent: true, opacity: .72, depthWrite: true }));
    oceano.renderOrder = 0; g.add(oceano);
    const borda = new T.Mesh(new T.SphereGeometry(1.0, 64, 48), matHolo(COR, .7)); borda.renderOrder = 2; g.add(borda);
    const atm = new T.Mesh(new T.SphereGeometry(1.12, 64, 48), new T.ShaderMaterial({
      uniforms: { uCor: { value: COR } }, transparent: true, depthWrite: false, side: T.BackSide,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uCor; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(max(0.0, 0.75 - abs(dot(vN, vV))), 2.5); gl_FragColor = vec4(uCor, f * 0.9); }' }));
    g.add(atm);
    const grade = new T.Group();
    for (let i = -60; i <= 60; i += 30) { const r = Math.cos(i * Math.PI / 180) * 1.003, y = Math.sin(i * Math.PI / 180) * 1.003; grade.add(new T.Line(new T.BufferGeometry().setFromPoints(new T.EllipseCurve(0, 0, r, r).getPoints(128).map(p => new T.Vector3(p.x, y, p.y))), matLinha(.16))); }
    for (let i = 0; i < 180; i += 30) { const pts = []; for (let k = 0; k <= 128; k++) { const a = k / 128 * Math.PI * 2; pts.push(new T.Vector3(Math.cos(a) * Math.cos(i * Math.PI / 180), Math.sin(a), Math.cos(a) * Math.sin(i * Math.PI / 180)).multiplyScalar(1.003)); } grade.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), matLinha(.12))); }
    grade.children.forEach(l => l.renderOrder = 1); g.add(grade);
    // continentes: pontos espalhados por igual na esfera (fibonacci), mantidos só onde é terra
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => {
      const W = 720, H = 360, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c2 = cv.getContext('2d'); c2.drawImage(img, 0, 0, W, H);
      const d = c2.getImageData(0, 0, W, H).data, pos = [], N = 17000, ouro = Math.PI * (3 - Math.sqrt(5));
      for (let k = 0; k < N; k++) {
        const y = 1 - (k / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = ouro * k;
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        const lat = Math.asin(y), lon = Math.atan2(z, -x);
        const px = Math.min(W - 1, Math.floor((lon + Math.PI) / (2 * Math.PI) * W)), py = Math.min(H - 1, Math.floor((Math.PI / 2 - lat) / Math.PI * H));
        if (d[(py * W + px) * 4] < 60) pos.push(x * 1.004, y * 1.004, z * 1.004);
      }
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      const pts = new T.Points(geo, matPontos(.022, .95, new T.Color(OURO ? '#f2f6fb' : '#9ff3ff'))); pts.renderOrder = 1; g.add(pts);
    };
    img.src = 'https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/planets/earth_specular_2048.jpg';
    g.rotation.z = 0.41;   // inclinação do eixo
    return g;
  },
  sistema_solar() {
    const g = new T.Group(); const sol = new T.Mesh(new T.SphereGeometry(.32, 48, 32), matHolo(new T.Color('#ffd27a'), 2.4)); g.add(sol); sol.add(new T.Mesh(new T.SphereGeometry(.2, 24, 16), new T.MeshBasicMaterial({ color: '#ffcf6b', transparent: true, opacity: .55 })));
    const planetas = [[.55, .045, 4.1], [.75, .07, 1.6], [.98, .075, 1], [1.2, .055, .53], [1.55, .2, .084], [1.95, .17, .034], [2.25, .11, .012], [2.5, .105, .006]];
    g.userData.orbitas = [];
    planetas.forEach(([r, t, vel], i) => {
      const anel = new T.Line(new T.BufferGeometry().setFromPoints(new T.EllipseCurve(0, 0, r, r).getPoints(128).map(p => new T.Vector3(p.x, 0, p.y))), matLinha(.45)); g.add(anel);
      const piv = new T.Group(); const p = new T.Mesh(new T.SphereGeometry(t * 1.3, 32, 24), matHolo(COR, 2)); p.add(new T.Mesh(new T.SphereGeometry(t * .9, 16, 12), new T.MeshBasicMaterial({ color: COR, transparent: true, opacity: .35 }))); p.position.x = r; piv.add(p);
      if (i === 5) { const an = new T.Mesh(new T.RingGeometry(t * 1.4, t * 2.2, 64), matHolo(COR, .7)); an.rotation.x = Math.PI / 2.3; p.add(an); }
      piv.rotation.y = Math.random() * 6.28; g.add(piv); g.userData.orbitas.push([piv, vel]);
    });
    g.userData.anima = (dt) => g.userData.orbitas.forEach(([p, v]) => p.rotation.y += dt * .35 * Math.sqrt(v));
    g.rotation.x = .35; const s = new T.Group(); s.add(g); s.scale.setScalar(.7); return s;
  },
  atomo() {
    const g = new T.Group(); const nucleo = new T.Group(); g.add(nucleo);
    for (let i = 0; i < 14; i++) { const s = new T.Mesh(new T.SphereGeometry(.11, 24, 16), matHolo(i % 2 ? COR : new T.Color('#9b8cff'), 1.2)); s.position.set((Math.random() - .5) * .28, (Math.random() - .5) * .28, (Math.random() - .5) * .28); nucleo.add(s); }
    const els = [];
    for (let k = 0; k < 3; k++) {
      const piv = new T.Group(); piv.rotation.set(k * Math.PI / 3, k * .7, 0);
      piv.add(new T.Line(new T.BufferGeometry().setFromPoints(new T.EllipseCurve(0, 0, 1.1, .42).getPoints(128).map(p => new T.Vector3(p.x, 0, p.y))), matLinha(.5)));
      const e = new T.Mesh(new T.SphereGeometry(.055, 16, 12), matHolo(COR, 2)); piv.add(e); els.push([e, k * 2]); g.add(piv);
    }
    g.userData.anima = (dt, t) => els.forEach(([e, f]) => { const a = t * 2.4 + f; e.position.set(Math.cos(a) * 1.1, 0, Math.sin(a) * .42); });
    return g;
  },
  dna() {
    const g = new T.Group(); const n = 44;
    for (let i = 0; i < n; i++) {
      const y = (i / n) * 3.2 - 1.6, a = i * .42;
      const p1 = new T.Vector3(Math.cos(a) * .55, y, Math.sin(a) * .55), p2 = new T.Vector3(Math.cos(a + Math.PI) * .55, y, Math.sin(a + Math.PI) * .55);
      [p1, p2].forEach((p, k) => { const s = new T.Mesh(new T.SphereGeometry(.06, 16, 12), matHolo(k ? COR : new T.Color('#9b8cff'), 1.4)); s.position.copy(p); g.add(s); });
      g.add(new T.Line(new T.BufferGeometry().setFromPoints([p1, p2]), matLinha(.45)));
    }
    return ajustar(g, 1.2);
  },
  galaxia() {
    const pos = [], n = 9000;
    for (let i = 0; i < n; i++) { const braco = i % 4, r = Math.pow(Math.random(), .7) * 1.6, a = braco * Math.PI / 2 + r * 3.2 + (Math.random() - .5) * .5; pos.push(Math.cos(a) * r, (Math.random() - .5) * .09 * (1.7 - r), Math.sin(a) * r); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    const g = new T.Group(); g.add(new T.Points(geo, matPontos(.014, .85))); g.add(new T.Mesh(new T.SphereGeometry(.12, 32, 24), matHolo(new T.Color('#fff1c1'), 2))); g.rotation.x = .5; return g;
  },
  cubo() { const g = new T.Group(); [1.3, .85, .45].forEach((s, i) => { const m = new T.Mesh(new T.BoxGeometry(s, s, s), matHolo(COR, .7)); m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry), matLinha(.8))); m.rotation.set(i * .4, i * .6, 0); g.add(m); }); g.userData.anima = (dt) => g.children.forEach((c, i) => { c.rotation.x += dt * (.2 + i * .25); c.rotation.z += dt * .15 * i; }); return g; },
  cristal() { const m = new T.Mesh(new T.IcosahedronGeometry(1, 0), matHolo()); m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry), matLinha(.9))); return m; },
  esfera() { const m = new T.Mesh(new T.SphereGeometry(1, 48, 32), matHolo()); m.add(new T.LineSegments(new T.WireframeGeometry(new T.SphereGeometry(1, 24, 16)), matLinha(.2))); return m; },
  rosquinha() { const m = new T.Mesh(new T.TorusKnotGeometry(.7, .22, 220, 24), matHolo()); return m; },
  piramide() { const m = new T.Mesh(new T.ConeGeometry(1, 1.5, 4), matHolo()); m.add(new T.LineSegments(new T.EdgesGeometry(m.geometry), matLinha(.9))); return m; },
  coracao() {
    const s = new T.Shape(); s.moveTo(0, -.9); s.bezierCurveTo(-.15, -.6, -1, -.3, -1, .25); s.bezierCurveTo(-1, .75, -.4, 1, 0, .55); s.bezierCurveTo(.4, 1, 1, .75, 1, .25); s.bezierCurveTo(1, -.3, .15, -.6, 0, -.9);
    const geo = new T.ExtrudeGeometry(s, { depth: .45, bevelEnabled: true, bevelThickness: .18, bevelSize: .14, bevelSegments: 8, curveSegments: 48 }); geo.center();
    const m = new T.Mesh(geo, matHolo(new T.Color('#ff6fa8'), 1.1)); m.userData.anima = (dt, t) => m.scale.setScalar(1 + .06 * Math.max(0, Math.sin(t * 6)) ); return m;
  },
  engrenagem() {
    const s = new T.Shape(), dentes = 18, r1 = 1, r2 = .82;
    for (let i = 0; i <= dentes * 4; i++) { const a = i / (dentes * 4) * Math.PI * 2, r = (Math.floor(i / 2) % 2) ? r2 : r1; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const furo = new T.Path(); furo.absarc(0, 0, .28, 0, Math.PI * 2, true); s.holes.push(furo);
    const geo = new T.ExtrudeGeometry(s, { depth: .25, bevelEnabled: false }); geo.center();
    const m = new T.Mesh(geo, matHolo()); m.add(new T.LineSegments(new T.EdgesGeometry(geo, 20), matLinha(.7))); m.rotation.x = -.5; return m;
  },
  foguete() {
    const perfil = [[0, -1], [.25, -.95], [.3, -.6], [.3, .4], [.22, .75], [.1, .98], [0, 1.05]].map(([x, y]) => new T.Vector2(x, y));
    const g = new T.Group(); const corpo = new T.Mesh(new T.LatheGeometry(perfil, 48), matHolo()); g.add(corpo);
    for (let i = 0; i < 4; i++) { const s = new T.Shape(); s.moveTo(0, 0); s.lineTo(.35, -.2); s.lineTo(.35, -.55); s.lineTo(0, -.3); const f = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .03, bevelEnabled: false }), matHolo(COR, 1.2)); f.position.set(0, -.5, 0); f.rotation.y = i * Math.PI / 2; f.translateX(.27); g.add(f); }
    return g;
  },
};
const APELIDOS = { 'planeta terra': 'terra', planeta: 'terra', mundo: 'terra', globo: 'terra', earth: 'terra', 'sistema solar': 'sistema_solar', planetas: 'sistema_solar', 'solar system': 'sistema_solar',
  atomo: 'atomo', 'átomo': 'atomo', atom: 'atomo', dna: 'dna', galaxia: 'galaxia', 'galáxia': 'galaxia', 'via lactea': 'galaxia', galaxy: 'galaxia', cubo: 'cubo', cube: 'cubo', tesserato: 'cubo',
  cristal: 'cristal', diamante: 'cristal', esfera: 'esfera', bola: 'esfera', sphere: 'esfera', rosquinha: 'rosquinha', no: 'rosquinha', piramide: 'piramide', 'pirâmide': 'piramide', pyramid: 'piramide',
  coracao: 'coracao', 'coração': 'coracao', heart: 'coracao', engrenagem: 'engrenagem', gear: 'engrenagem', foguete: 'foguete', rocket: 'foguete' };
export const prontos = () => Object.keys(PRONTOS);
export function qualPronto(nome) { const n = String(nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); return PRONTOS[n] ? n : (APELIDOS[n] || Object.entries(APELIDOS).find(([k]) => n.includes(k.normalize('NFD').replace(/[̀-ͯ]/g, '')))?.[1] || null); }

/* ---------- base de projetor + partículas ---------- */
function projetor() {
  const g = new T.Group(); g.position.y = -1.35;
  [0.95, 1.15, 1.32].forEach((r, i) => { const a = new T.Mesh(new T.RingGeometry(r - .012 - i * .004, r, 128), new T.MeshBasicMaterial({ color: COR, transparent: true, opacity: .55 - i * .12, side: T.DoubleSide, depthWrite: false })); a.rotation.x = -Math.PI / 2; g.add(a); });
  const ticks = []; for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, r1 = 1.36, r2 = i % 6 ? 1.42 : 1.5; ticks.push(new T.Vector3(Math.cos(a) * r1, 0, Math.sin(a) * r1), new T.Vector3(Math.cos(a) * r2, 0, Math.sin(a) * r2)); }
  const tk = new T.LineSegments(new T.BufferGeometry().setFromPoints(ticks), matLinha(.5)); g.add(tk); g.userData.tk = tk;
  // cone de luz
  const cone = new T.Mesh(new T.CylinderGeometry(1.25, .9, 2.6, 64, 1, true), new T.ShaderMaterial({
    uniforms: { uCor: { value: COR } }, transparent: true, depthWrite: false, side: T.DoubleSide,
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uCor; varying float vY; void main(){ gl_FragColor = vec4(uCor, (1.0 - vY) * 0.06); }' }));
  cone.position.y = 1.3; g.add(cone);
  // partículas subindo
  const n = 260, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.1; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.random() * 2.6; pos[i * 3 + 2] = Math.sin(a) * r; }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); const pts = new T.Points(geo, matPontos(.014, .45)); g.add(pts); g.userData.pts = pts;
  return g;
}

/* ---------- painel (DOM) e motor ---------- */
function montar(host = document.body) {
  if (ctx) return ctx;
  const el = document.createElement('div'); el.className = 'card holo3d';
  el.innerHTML = `<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
    <div class="h3top"><div><div class="lbl">◈ PROJEÇÃO HOLOGRÁFICA</div><b class="h3t">carregando…</b><small class="h3s"></small></div>
      <div class="h3btn"><span data-a="girar" title="Girar / parar">⟳</span><span data-a="arame" title="Arame / sólido">◇</span><span data-a="reset" title="Centralizar">⌖</span><span class="fechar" data-a="fechar" title="Fechar">✕</span></div></div>
    <div class="h3cv"></div><div class="h3msg"></div>`;
  if (host !== document.body) el.querySelector('.h3btn').hidden = true;
  const box = el.querySelector('.h3cv');
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: false });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setClearColor(0x000000, 0); renderer.toneMapping = T.NoToneMapping;
  box.appendChild(renderer.domElement);
  host.appendChild(el);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(40, 1, .05, 100); camera.position.set(0, .45, 4.6);
  const controls = new T.OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.minDistance = 1.6; controls.maxDistance = 12; controls.target.set(0, -.1, 0);
  const base = projetor(); scene.add(base);
  scene.add(new T.HemisphereLight(0xe3f6ff,0x355872,2));
  const foco = new T.DirectionalLight(0xffffff,2.5);
  foco.position.set(2,3,4);
  scene.add(foco);
  const clock = new T.Clock();
  ctx = { el, box, renderer, scene, camera, controls, base, clock, obj: null, giro: true, arame: false, raf: 0 };
  // clientWidth ignora a animação de entrada (scale); getBoundingClientRect media o painel encolhido e a imagem ficava borrada
  const tam = () => { const w = box.clientWidth || 600, h = box.clientHeight || 600; renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); };
  ctx.observer = new ResizeObserver(tam); ctx.observer.observe(box); tam();
  el.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => controle(b.dataset.a)));
  interacao(el, renderer.domElement);
  const loop = () => {
    if (!ctx) return; ctx.raf = requestAnimationFrame(loop);
    if (document.hidden || window.__novaVisivel === false) { clock.getDelta(); return; }
    const dt = Math.min(.05, clock.getDelta()), t = clock.elapsedTime;
    scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.uT) o.material.uniforms.uT.value = t; });
    if (ctx.foco && ctx.foco.alvo) { const f = ctx.foco, k = 1 - Math.pow(.002, dt); f.interno.position.lerp(f.alvo.pos, k); ctx.obj.scale.lerp(f.alvo.escala, k); }
    if (ctx.obj) { if (ctx.giro) ctx.obj.rotation.y += dt * .45; ctx.obj.position.y = Math.sin(t * 1.2) * .04; ctx.obj.traverse(o => o.userData.anima && o.userData.anima(dt, t)); }
    base.userData.tk.rotation.y -= dt * .3;
    const p = base.userData.pts.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + dt * (.25 + (i % 7) * .04); if (y > 2.6) y = 0; p.setY(i, y); } p.needsUpdate = true;
    controls.update(); renderer.render(scene, camera);
  };
  loop();
  return ctx;
}
function msg(t) { if (ctx) { const m = ctx.el.querySelector('.h3msg'); m.textContent = t || ''; m.style.display = t ? 'block' : 'none'; } }
function titulo(t, s) { if (!ctx) return; ctx.el.querySelector('.h3t').textContent = t || ''; ctx.el.querySelector('.h3s').textContent = s || ''; }
function descartar(raiz) {
  const recursos = new Set();
  raiz.traverse(o => {
    if (o.geometry) recursos.add(o.geometry);
    const materiais = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of [...materiais,o.userData.materialOriginal,o.userData.materialHolo]) {
      if (!mat) continue;
      recursos.add(mat);
      for (const v of Object.values(mat)) if (v?.isTexture) recursos.add(v);
      for (const u of Object.values(mat.uniforms || {})) if (u.value?.isTexture) recursos.add(u.value);
    }
  });
  for (const recurso of recursos) recurso.dispose();
}

function arredondada(largura, altura, espessura, raio) {
  const x = largura / 2, y = altura / 2;
  const s = new T.Shape();
  s.moveTo(-x + raio, -y);
  s.lineTo(x - raio, -y); s.quadraticCurveTo(x, -y, x, -y + raio);
  s.lineTo(x, y - raio); s.quadraticCurveTo(x, y, x - raio, y);
  s.lineTo(-x + raio, y); s.quadraticCurveTo(-x, y, -x, y - raio);
  s.lineTo(-x, -y + raio); s.quadraticCurveTo(-x, -y, -x + raio, -y);
  return extrudar(s, espessura);
}
function extrudar(forma, espessura) {
  return new T.ExtrudeGeometry(forma,{depth:espessura,bevelEnabled:false,curveSegments:8}).translate(0,0,-espessura/2);
}
function geometria(p) {
  const [x,y,z] = p.dim;
  switch (p.tipo) {
    case 'caixa': return p.raio ? arredondada(x,y,z,p.raio) : new T.BoxGeometry(x,y,z);
    case 'cilindro': return new T.CylinderGeometry(x/2,x/2,y,28).scale(1,1,z/x);
    case 'esfera': return new T.SphereGeometry(1,20,14).scale(x/2,y/2,z/2);
    case 'anel': {
      const menor = Math.min(x,y);
      const tubo = z/2;
      return new T.TorusGeometry(menor/2-tubo,tubo,10,36).scale(x/menor,y/menor,1);
    }
    case 'perfil': {
      const pontos = p.contorno.map(([a,b])=>new T.Vector2(a*x/2,b*y/2));
      return extrudar(new T.Shape(pontos),z);
    }
    default: throw Error('Peça incompatível.');
  }
}
function modeloGerado(plano) {
  const grupo = new T.Group();
  grupo.userData.modelagem = true;
  // projeção profissional: cada componente vira um grupo (isolar e separar trabalham por componente)
  const grupos = new Map();
  for (const c of plano.componentes || []) { const g = new T.Group(); g.name = c.nome; g.userData.componente = c.id; g.userData.info = c; grupos.set(c.id, g); grupo.add(g); }
  grupo.userData.mmPorUnidade = plano.mm_por_unidade || 0;
  for (const p of plano.pecas) {
    const geo = geometria(p);
    const material = new T.MeshStandardMaterial({color:p.cor,metalness:p.metal,roughness:.48});
    const objeto = new T.Mesh(geo,material);
    objeto.name = p.nome;
    objeto.userData.peca = p;   // para o cartão da peça (clique)
    objeto.position.set(...p.pos);
    objeto.rotation.set(...p.rot.map(T.MathUtils.degToRad));
    const arestas = new T.LineSegments(new T.EdgesGeometry(geo,32),matLinha(.6));
    arestas.userData.aresta = true;
    arestas.visible = false;
    objeto.add(arestas);
    (grupos.get(p.componente) || grupo).add(objeto);
  }
  for (const g of grupos.values()) if (!g.children.length) grupo.remove(g);
  return ajustar(grupo,1.05);
}
function alternarMateriais() {
  if (!ctx?.obj?.children[0]?.userData.modelagem) return false;
  const grupo = ctx.obj.children[0];
  grupo.userData.holograma = !grupo.userData.holograma;
  const malhas = []; grupo.traverse(o => { if (o.isMesh) malhas.push(o); });
  for (const malha of malhas) {
    if (grupo.userData.holograma) {
      malha.userData.materialOriginal ||= malha.material;
      malha.userData.materialHolo ||= matHolo(malha.userData.materialOriginal.color);
      malha.material = malha.userData.materialHolo;
    } else {
      malha.material = malha.userData.materialOriginal;
    }
    for (const linha of malha.children) linha.visible = grupo.userData.holograma;
  }
  return grupo.userData.holograma;
}

function prepararPecas(raiz) {
  raiz.updateMatrixWorld(true);
  const centro = new T.Box3().setFromObject(raiz).getCenter(new T.Vector3());
  const pecas = [];
  // Projeção profissional: as "peças" do controle são os componentes. Senão, cada malha é uma peça.
  const comps = []; raiz.traverse(o => { if (o.userData.componente) comps.push(o); });
  raiz.traverse(obj => {
    if (comps.length ? !obj.userData.componente : (!obj.isMesh || !obj.geometry)) return;
    const meio = new T.Box3().setFromObject(obj).getCenter(new T.Vector3());
    const dir = meio.clone().sub(centro);
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    dir.normalize().multiplyScalar(.45);
    // Converte o deslocamento para o espaço local do pai, respeitando escala e rotação.
    const deslocamento = obj.parent.worldToLocal(meio.clone().add(dir)).sub(obj.parent.worldToLocal(meio));
    pecas.push({obj, origem:obj.position.clone(), deslocamento, nome:obj.name || 'Malha ' + (pecas.length+1)});
  });
  return pecas;
}

export function partes() { return ctx?.pecas?.map(p => p.nome) || []; }
export function separar(valor) {
  if (!ctx?.pecas || ctx.pecas.length < 2) return;
  for (const p of ctx.pecas) p.obj.position.copy(p.origem).addScaledVector(p.deslocamento, Math.min(2,Math.max(0,valor)));
  if (ctx.isolado >= 0) enquadrar(ctx.isolado);
}
// enquadra o componente isolado (centro e zoom); -1 volta ao objeto inteiro
function enquadrar(indice) {
  const f = ctx?.foco, p = ctx?.pecas?.[indice];
  if (!f) return;
  if (!p || !p.obj.userData.componente) { if (f.alvo) f.alvo = { pos: f.pos.clone(), escala: f.escala.clone() }; return; }   // só desfaz um zoom que a NOVA fez
  const g = ctx.obj, rot = g.rotation.y, pos = g.position.clone(), esc = g.scale.clone(), ip = f.interno.position.clone();
  g.rotation.y = 0; g.position.set(0, 0, 0); g.scale.set(1, 1, 1); f.interno.position.copy(f.pos); g.updateMatrixWorld(true);
  const caixa = new T.Box3().setFromObject(p.obj);   // em unidades do modelo, sem giro nem zoom
  g.rotation.y = rot; g.position.copy(pos); g.scale.copy(esc); f.interno.position.copy(ip); g.updateMatrixWorld(true);
  if (caixa.isEmpty()) return;
  const c = caixa.getCenter(new T.Vector3()), t = caixa.getSize(new T.Vector3()), m = Math.max(t.x, t.y, t.z) || 1;
  const fator = Math.min(14, Math.max(1, 1.25 / (m * f.escala.x)));
  f.alvo = { pos: f.pos.clone().sub(c), escala: f.escala.clone().multiplyScalar(fator) };
}
export function isolar(indice) {
  if (!ctx?.pecas) return;
  ctx.isolado = indice; enquadrar(indice);
  ctx.pecas.forEach((p,i) => {
    // Mantém ancestrais visíveis quando o arquivo aninha uma malha dentro de outra.
    const selecionada = ctx.pecas[indice]?.obj, modo = indice < 0 || i === indice || !selecionada ? 'enable' : 'disable';
    if (p.obj.userData.componente) { p.obj.traverse(o => o.layers[modo](0)); return; }   // componente: todas as malhas dele
    p.obj.layers[modo](0);
    p.obj.children.filter(c => c.userData.aresta).forEach(c => c.layers[modo](0));
  });
}

/* ---------- interação com as peças ----------
   Passar o mouse: destaca a peça e mostra o nome. Clique: seleciona o componente (ou a malha) e abre o cartão com
   função, material e medidas, com Isolar / Esconder / Mostrar todos. Clique duplo: isola. Arrastar continua girando. */
const ray = new T.Raycaster(), ponteiro = new T.Vector2();
const visivel = o => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
function pegar(ev) {
  if (!ctx || !ctx.obj) return null;
  const r = ctx.renderer.domElement.getBoundingClientRect(); if (!r.width) return null;
  ponteiro.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ponteiro, ctx.camera);
  const h = ray.intersectObject(ctx.obj, true).find(x => x.object.isMesh && !x.object.userData.aresta && visivel(x.object));
  if (!h) return null;
  const malha = h.object; let comp = null; for (let x = malha; x && x !== ctx.obj; x = x.parent) if (x.userData.componente) { comp = x; break; }
  let indice = -1; for (let x = comp || malha; x && indice < 0; x = x.parent) indice = (ctx.pecas || []).findIndex(p => p.obj === x);
  return { malha, comp, indice };
}
const malhasDe = o => { const l = []; o.traverse(x => { if (x.isMesh && !x.userData.aresta) l.push(x); }); return l; };
function brilho(lista, forca) {
  for (const m of lista) {
    // contorno: as arestas da peça aparecem (e voltam ao que eram ao desmarcar)
    for (const l of m.children) if (l.userData.aresta) { if (forca) { if (l.userData.visAntes === undefined) l.userData.visAntes = l.visible; l.visible = true; } else if (l.userData.visAntes !== undefined) { l.visible = l.userData.visAntes; delete l.userData.visAntes; } }
    const mat = m.material; if (!mat || !mat.emissive) continue;
    if (!mat.userData.emissivaOriginal) mat.userData.emissivaOriginal = mat.emissive.clone();
    if (forca) mat.emissive.copy(COR).multiplyScalar(forca); else mat.emissive.copy(mat.userData.emissivaOriginal); }
}
function marcar(tipo, alvo) {
  if (!ctx) return;
  const antes = ctx[tipo]; if (antes) brilho(antes.malhas, 0);
  ctx[tipo] = alvo ? { ...alvo, malhas: malhasDe(alvo.comp || alvo.malha) } : null;
  if (ctx.sel) brilho(ctx.sel.malhas, .16);
  if (ctx.sobre && ctx.sobre !== ctx.sel) brilho(ctx.sobre.malhas.filter(m => !(ctx.sel && ctx.sel.malhas.includes(m))), .07);
}
const mmDe = o => { for (let x = o; x; x = x.parent) if (x.userData.mmPorUnidade) return x.userData.mmPorUnidade; return 0; };
const fmt = n => n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
const escHtml = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function cartao(alvo) {
  const box = ctx.el.querySelector('.h3info'); if (!box) return;
  if (!alvo) { box.hidden = true; return; }
  const info = alvo.comp ? alvo.comp.userData.info || {} : {}, peca = alvo.malha.userData.peca, mm = mmDe(alvo.malha);
  const titulo = alvo.comp ? alvo.comp.name : (alvo.malha.name || 'Peça');
  const linhas = [];
  if (alvo.comp && alvo.malha.name && alvo.malha.name !== titulo) linhas.push(`<div>Peça: <b>${escHtml(alvo.malha.name)}</b>${peca && mm ? ` · ${peca.dim.map(v => fmt(v * mm)).join(' × ')} mm` : ''}</div>`);
  if (info.funcao) linhas.push(`<div>Função: ${escHtml(info.funcao)}</div>`);
  if (info.material) linhas.push(`<div>Material: ${escHtml(info.material)}</div>`);
  if (info.medidas_mm) linhas.push(`<div>Componente: ${info.medidas_mm.map(fmt).join(' × ')} mm</div>`);
  if (alvo.comp) linhas.push(`<div class="h3fraco">${malhasDe(alvo.comp).length} peças neste componente</div>`);
  box.innerHTML = `<b class="h3nome">${escHtml(titulo)}</b>${linhas.join('')}<div class="h3acoes">${alvo.indice >= 0 ? '<button data-i="isolar">Isolar</button>' : ''}<button data-i="esconder">Esconder</button><button data-i="todos">Mostrar todos</button><button data-i="fechar" title="Fechar">✕</button></div>`;
  box.hidden = false;
}
function isolarDaqui(indice) { isolar(indice); window.dispatchEvent(new CustomEvent('holo3d-isolar', { detail: indice })); }
function interacao(el, tela) {
  if (!document.getElementById('holo3dInteracao')) {
    const st = document.createElement('style'); st.id = 'holo3dInteracao';
    st.textContent = `.holo3d .h3dica{position:absolute;z-index:4;pointer-events:none;padding:3px 8px;border-radius:6px;background:rgba(5,12,18,.88);border:1px solid rgba(127,212,255,.35);font-size:12px;color:#e8fbff;white-space:nowrap}
    .holo3d .h3info{position:absolute;z-index:4;left:10px;bottom:10px;max-width:min(330px,75%);padding:10px 12px;border-radius:10px;background:rgba(5,12,18,.92);border:1px solid rgba(127,212,255,.4);font-size:12.5px;line-height:1.45;color:#e8fbff;display:flex;flex-direction:column;gap:2px}
    .holo3d .h3info[hidden]{display:none}.holo3d .h3nome{font-size:13.5px;margin-bottom:2px}.holo3d .h3fraco{opacity:.65}
    .holo3d .h3acoes{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}.holo3d .h3acoes button{font:inherit;font-size:11.5px;color:inherit;background:rgba(255,255,255,.06);border:1px solid rgba(127,212,255,.35);border-radius:6px;padding:3px 8px;cursor:pointer}`;
    document.head.append(st);
  }
  const dica = document.createElement('div'); dica.className = 'h3dica'; dica.hidden = true;
  const info = document.createElement('div'); info.className = 'h3info'; info.hidden = true;
  el.append(dica, info);
  let baixo = null, quadro = 0, ultimo = null;
  tela.addEventListener('pointerdown', e => { baixo = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  tela.addEventListener('pointermove', e => {
    ultimo = e; if (quadro || (e.buttons && baixo)) return;   // girando: não destaca
    quadro = requestAnimationFrame(() => { quadro = 0; if (!ctx || !ultimo) return;
      const a = pegar(ultimo); const mesmo = a && ctx.sobre && a.malha === ctx.sobre.malha;
      if (!mesmo) marcar('sobre', a);
      tela.style.cursor = a ? 'pointer' : '';
      if (a) { const r = el.getBoundingClientRect(); dica.hidden = false; dica.textContent = a.comp && a.malha.name && a.malha.name !== a.comp.name ? `${a.malha.name} · ${a.comp.name}` : (a.comp ? a.comp.name : a.malha.name || 'Peça');
        dica.style.left = Math.min(r.width - 180, ultimo.clientX - r.left + 14) + 'px'; dica.style.top = (ultimo.clientY - r.top + 14) + 'px'; }
      else dica.hidden = true; });
  });
  tela.addEventListener('pointerleave', () => { dica.hidden = true; marcar('sobre', null); tela.style.cursor = ''; });
  tela.addEventListener('pointerup', e => {
    if (!baixo || Math.hypot(e.clientX - baixo.x, e.clientY - baixo.y) > 5 || Date.now() - baixo.t > 450) { baixo = null; return; }
    baixo = null; const a = pegar(e); marcar('sel', a); cartao(a);
  });
  tela.addEventListener('dblclick', e => { const a = pegar(e); if (a && a.indice >= 0) { marcar('sel', a); cartao(a); isolarDaqui(a.indice); } });
  info.addEventListener('click', e => {
    const b = e.target.closest('[data-i]'); if (!b || !ctx) return; const s = ctx.sel;
    if (b.dataset.i === 'fechar') { marcar('sel', null); cartao(null); }
    if (b.dataset.i === 'isolar' && s) isolarDaqui(s.indice);
    if (b.dataset.i === 'esconder' && s) { (s.comp || s.malha).visible = false; marcar('sel', null); cartao(null); }
    if (b.dataset.i === 'todos') { ctx.obj && ctx.obj.traverse(o => { if (o.userData.componente || (o.isMesh && !o.userData.aresta)) o.visible = true; }); isolarDaqui(-1); }
  });
}

function trocar(o) {
  if (ctx.sel || ctx.sobre) { ctx.sel = ctx.sobre = null; cartao(null); }
  if (ctx.obj) { ctx.scene.remove(ctx.obj); descartar(ctx.obj); }
  ctx.obj = o; ctx.scene.add(o); msg('');
  aplicarArame();
}
function aplicarArame() { if (!ctx || !ctx.obj) return; ctx.obj.traverse(o => { if (o.isMesh && o.material && o.material.uniforms && o.material.uniforms.uForca) o.material.uniforms.uForca.value = ctx.arame ? .12 : 1; if (o.userData.aresta) o.material.opacity = ctx.arame ? .9 : .5; }); }
export function controle(a) {
  if (!ctx) return;
  if (a === 'fechar') return fechar();
  if (a === 'materiais') return alternarMateriais();
  if (a === 'girar') ctx.giro = !ctx.giro;
  if (a === 'parar') ctx.giro = false;
  if (a === 'girar_on') ctx.giro = true;
  if (a === 'arame') { ctx.arame = !ctx.arame; aplicarArame(); }
  if (a === 'solido') { ctx.arame = false; aplicarArame(); }
  if (a === 'reset') { if (ctx.foco) ctx.foco.alvo = { pos: ctx.foco.pos.clone(), escala: ctx.foco.escala.clone() }; ctx.camera.position.set(0, .45, 4.6); ctx.controls.target.set(0, -.1, 0); if (ctx.obj) ctx.obj.rotation.set(0, 0, 0); }
  if (a === 'aumentar') ctx.camera.position.multiplyScalar(.8);
  if (a === 'diminuir') ctx.camera.position.multiplyScalar(1.25);
}
export function fechar() {
  if (!ctx) return; const c = ctx; ctx = null; cancelAnimationFrame(c.raf);
  c.observer.disconnect();
  c.controls.dispose();
  descartar(c.scene);
  c.renderer.dispose();
  c.renderer.forceContextLoss();
  c.el.remove();
  window.__holoFechou?.();
}

const b64buf = b64 => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
function parseModelo(ext, buf) {
  ext = String(ext || '').toLowerCase();
  if (ext === 'glb' || ext === 'gltf') return new Promise((ok, erro) => new T.GLTFLoader().parse(buf, '', g => ok(g.scene), erro));
  if (ext === 'obj') return Promise.resolve(new T.OBJLoader().parse(new TextDecoder().decode(buf)));
  if (ext === 'fbx') return Promise.resolve(new T.FBXLoader().parse(buf, ''));
  if (ext === 'stl') return Promise.resolve(new T.Mesh(new T.STLLoader().parse(buf), new T.MeshBasicMaterial()));
  if (ext === 'ply') { const g = new T.PLYLoader().parse(buf); return Promise.resolve(g.index || g.attributes.normal ? new T.Mesh(g, new T.MeshBasicMaterial()) : new T.Points(g, matPontos(.01))); }
  return Promise.reject(new Error('Formato não suportado: ' + ext));
}

/* ---------- foto → 3D (profundidade por IA, local) ---------- */
let profundidade = null;
async function estimador() {
  if (profundidade) return profundidade;
  msg('Baixando o modelo de profundidade (só na primeira vez, ~25 MB)…');
  const tf = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js');
  try { tf.env.allowLocalModels = false; } catch (_) {}
  let dev = 'wasm'; try { if (navigator.gpu && await navigator.gpu.requestAdapter()) dev = 'webgpu'; } catch (_) {}
  try { profundidade = await tf.pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { device: dev, dtype: dev === 'webgpu' ? 'fp16' : 'q8' }); }
  catch (e) { if (dev !== 'wasm') profundidade = await tf.pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { device: 'wasm', dtype: 'q8' }); else throw e; }
  return profundidade;
}
async function foto3d(dataUrl) {
  const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não consegui abrir a imagem.')); i.src = dataUrl; });
  let est; try { est = await estimador(); } catch (e) { profundidade = null; throw new Error('Não consegui baixar o modelo de profundidade (precisa de internet na primeira vez). ' + (e && e.message || '')); }
  msg('Calculando a profundidade da imagem…');
  const r = await est(dataUrl);
  const d = r.depth;   // RawImage (tons de cinza: claro = perto)
  const dc = document.createElement('canvas'); dc.width = d.width; dc.height = d.height;
  const id = dc.getContext('2d').createImageData(d.width, d.height); const ch = d.channels || 1;
  for (let i = 0; i < d.width * d.height; i++) { const v = d.data[i * ch]; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
  dc.getContext('2d').putImageData(id, 0, 0);
  const asp = img.width / img.height, W = asp >= 1 ? 2.4 : 2.4 * asp, H = asp >= 1 ? 2.4 / asp : 2.4;
  const geo = new T.PlaneGeometry(W, H, 220, Math.round(220 / Math.max(asp, 1 / asp)));
  const texFoto = new T.Texture(img); texFoto.colorSpace = T.SRGBColorSpace; texFoto.needsUpdate = true;
  const texProf = new T.CanvasTexture(dc);
  const mat = new T.ShaderMaterial({
    uniforms: { uFoto: { value: texFoto }, uProf: { value: texProf }, uEsc: { value: .55 }, uT: { value: 0 }, uCor: { value: COR }, uForca: { value: 1 } },
    vertexShader: `uniform sampler2D uProf; uniform float uEsc; varying vec2 vUv; varying float vD;
      void main(){ vUv = uv; float d = texture2D(uProf, uv).r; vD = d; vec3 p = position + vec3(0.0, 0.0, (d - 0.5) * uEsc); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D uFoto; uniform vec3 uCor; uniform float uT; uniform float uForca; varying vec2 vUv; varying float vD;
      void main(){ vec3 c = texture2D(uFoto, vUv).rgb; float l = 0.85 + 0.15 * sin(vUv.y * 420.0 - uT * 5.0);
        vec3 h = mix(c, c * 0.6 + uCor * 0.45, 0.28) * l; float borda = smoothstep(0.0, 0.03, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
        gl_FragColor = vec4(h, (0.25 + 0.75 * uForca) * borda); }`,
    transparent: true, side: T.DoubleSide, depthWrite: true,
  });
  const m = new T.Mesh(geo, mat); const g = new T.Group(); g.add(m); g.userData.foto = true;
  // balanço suave para mostrar a profundidade
  g.userData.anima = (dt, t) => { if (!ctx || ctx.giro) { m.rotation.y = Math.sin(t * .6) * .45; m.rotation.x = Math.sin(t * .4) * .12; } };
  return g;
}

/* ---------- entrada principal ---------- */
// pedido: { fonte: 'pronto'|'url'|'arquivo'|'polyhaven'|'foto', nome, url, caminho, id, imagem, titulo }
export async function abrir(p, call, host) {
  const visual = montar(host);
  const pedido = visual.pedido = (visual.pedido || 0) + 1;
  const vigente = () => ctx === visual && pedido === visual.pedido;
  ctx.giro = !host; ctx.arame = false;
  ctx.pecas = [];
  titulo(p.titulo || p.nome || 'Holograma', p.sub || '');
  msg('Projetando…');
  try {
    let o;
    if (p.fonte === 'pronto') { const k = qualPronto(p.nome); if (!k) throw new Error('Não tenho esse objeto pronto.'); o = PRONTOS[k](); if (o.isMesh) { const g = new T.Group(); g.add(o); o = g; } }
    else if (p.fonte === 'gerado') o = modeloGerado(p.plano);
    else if (p.fonte === 'local') {
      if (!['glb','obj','stl','ply'].includes(p.ext) || !(p.buffer instanceof ArrayBuffer)) throw Error('Formato de laboratório inválido.');
      if (p.ext === 'glb') {
        const view = new DataView(p.buffer);
        if (view.byteLength < 20 || view.getUint32(0,true) !== 0x46546c67 || view.getUint32(16,true) !== 0x4e4f534a ||
            view.getUint32(12,true) > view.byteLength - 20) throw Error('Arquivo GLB inválido.');
        const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(p.buffer,20,view.getUint32(12,true))));
        if ([...(gltf.buffers||[]), ...(gltf.images||[])].some(x=>x.uri && !/^data:/i.test(x.uri)))
          throw Error('Use um GLB com os recursos incorporados no arquivo.');
      }
      o = ajustar(holografar(await parseModelo(p.ext, p.buffer)), 1.05);
    }
    else if (p.fonte === 'url' || p.fonte === 'polyhaven' || p.fonte === 'arquivo') {
      msg(p.fonte === 'arquivo' ? 'Lendo o arquivo…' : 'Baixando o modelo 3D…');
      const r = p.fonte === 'arquivo' ? await call('arquivo_3d_ler', { caminho: p.caminho }) : p.fonte === 'polyhaven' ? await call('modelo3d_polyhaven', { id: p.id }) : await call('url_binario', { url: p.url });
      if (!vigente()) return;
      if (r.erro || r.error) throw new Error(r.erro || r.error);
      const res = r.result || r;
      const ext = res.ext || (String(p.url || '').match(/\.(\w+)(?:\?|$)/) || [])[1] || 'glb';
      if (/^(png|jpe?g|webp|gif|bmp)$/i.test(ext)) { o = await foto3d(`data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${res.base64}`); }
      else { msg('Montando o holograma…'); o = ajustar(holografar(await parseModelo(ext, b64buf(res.base64))), 1.05); }
      if (vigente() && res.nome && !p.titulo) titulo(res.nome, p.sub || '');
    }
    else if (p.fonte === 'foto') {
      let dataUrl = p.imagem;
      if (!/^data:/.test(dataUrl || '')) { msg('Baixando a imagem…'); const r = await call('url_binario', { url: p.imagem }); const res = r.result || r; if (res.erro || r.error) throw new Error(res.erro || r.error); dataUrl = `data:${res.tipo || 'image/jpeg'};base64,${res.base64}`; }
      o = await foto3d(dataUrl);
    }
    else throw new Error('Pedido de holograma inválido.');
    if (!vigente()) { descartar(o); return false; }
    trocar(o);
    if (host) ctx.pecas = prepararPecas(o);
    ctx.foco = o.children[0] ? { interno: o.children[0], pos: o.children[0].position.clone(), escala: o.scale.clone(), alvo: null } : null; ctx.isolado = -1;
    if (o.userData.foto) ctx.giro = true;
    return true;
  } catch (e) { if (vigente()) msg('⚠ ' + (e && e.message || e)); return false; }
}
export const aberto = () => !!ctx;
