/* NOVA — NÚCLEO "NUVEM DE PONTOS" (padrão desde a v2.59; refeito na v2.60 no estilo "fumaça de filamentos").
   Fitas finas e curvas feitas de ~34 mil pontinhos branco-azulados: cada fita é uma folha carregada por um campo de fluxo
   (sem divergência, por isso ela se dobra e se enrola sem se desfazer) e as dobras viram filamentos mais brilhantes.
   A forma é calculada UMA vez ao abrir; o movimento é feito na placa de vídeo, num único desenho por quadro.
   Parada: só balança devagar (vai e volta, nunca gira em volta) e respira. Ouvindo/pensando/falando: as fitas ondulam mais;
   falando, uma onda passa pelos pontos no ritmo da fala. Em modo diferente da Central, o destaque ganha a cor do modo.
   Parada, o desenho roda a no máximo 24 quadros por segundo (o movimento é lento) e usa os mesmos controles de quadros do
   núcleo clássico (novaOrbFps / novaAnimar): com outro programa na frente, congela.
   Escolha em Configurar → "Desenho do núcleo" (nova.motorOrb = nuvem | gl | 2d). Sem WebGL, volta sozinho para o clássico.
   Outros desenhos da mesma poeira (Véu, Eclipse) ficam em nova-nucleo-desenhos.js e trocam na hora, sem recarregar
   (nova.nucleoDesenho; window.novaNucleo.trocar). A forma da Nuvem é calculada aqui e não mudou. */
(function () {
  const CAT = window.NOVA_NUCLEOS || { DESENHOS: [{ id: 'nuvem', nome: 'Nuvem' }], achar: () => null, pedido: () => null };
  const guardado = () => { try { return localStorage.getItem('nova.nucleoDesenho'); } catch (_) { return null; } };
  let des = CAT.DESENHOS.find(d => d.id === guardado()) || CAT.DESENHOS[0], trocarAgora = null, renascer = () => {};
  /* trocar o desenho: na hora quando é esta poeira que está na tela; se estiver no clássico, volta para ela recarregando */
  window.novaNucleo = {
    lista: () => CAT.DESENHOS.map(d => ({ id: d.id, nome: d.nome, diz: d.diz })),
    get atual() { return window.__nucleoNuvem ? des.id : 'classico'; },
    nascer() { if (trocarAgora) renascer(); },   // os pontos se juntam de novo (abertura do cavalo)
    trocar(alvo) {
      const L = CAT.DESENHOS, novo = alvo === 'proximo' ? L[window.__nucleoNuvem ? (L.indexOf(des) + 1) % L.length : 0] : CAT.achar(alvo);
      if (!novo) throw new Error('Não conheço esse desenho. Tenho: ' + L.map(d => d.nome).join(', ') + '.');
      try { localStorage.setItem('nova.nucleoDesenho', novo.id); } catch (_) {}
      if (!trocarAgora) { des = novo; try { localStorage.setItem('nova.motorOrb', 'nuvem'); } catch (_) {} setTimeout(() => location.reload(), 900); return { nucleo: novo.nome, recarrega: true }; }
      if (novo !== des) trocarAgora(novo);
      dispatchEvent(new CustomEvent('nova-nucleo', { detail: { id: novo.id } }));
      return { nucleo: novo.nome };
    },
  };
  if (!window.__nucleoNuvem) return;
  const box = document.getElementById('orbbox'), orb = document.getElementById('orb');
  if (!box || !orb) return;
  const cv = document.createElement('canvas'); cv.id = 'nuvem'; cv.setAttribute('aria-hidden', 'true');
  box.insertBefore(cv, orb.nextSibling);
  const css = document.createElement('style');
  // núcleo maior, sem os anéis do Jarvis e com o fundo mais escuro (contraste para os pontos)
  css.textContent = `canvas#nuvem{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(86vh,880px);height:min(86vh,880px);pointer-events:none;transition:opacity .3s,filter .3s}
    .orbbox.spotlit canvas#nuvem{opacity:.25;filter:blur(2px)} html.nucleo-nuvem canvas#orb{opacity:0}
    html.nucleo-nuvem #jvRings{display:none !important}
    html.ouro.nucleo-nuvem body{background:radial-gradient(ellipse 70% 65% at 50% 46%, color-mix(in srgb, var(--fundo-1,#101114) 42%, #000) 0%, color-mix(in srgb, var(--fundo-2,#07080a) 45%, #000) 38%, #010102 70%, #000 100%) !important}
    html.nucleo-nuvem:not(.ouro) body{box-shadow:inset 0 0 0 100vmax rgba(0,0,0,.35)}`;
  document.head.appendChild(css);
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' });
  const desistir = () => { window.__nucleoNuvem = false; trocarAgora = null; document.documentElement.classList.remove('nucleo-nuvem'); cv.remove(); window.novaRetomarClassico?.(); };
  if (!gl) return desistir();
  document.documentElement.classList.add('nucleo-nuvem');

  /* ---------- a forma (uma vez) ---------- */
  // Campo de fluxo sem divergência: v = soma de (m̂ × e)·cos(m·p + fase). Fitas = linhas de corrente de uma semente em linha.
  const NV = 34000, dados = new Float32Array(NV * 4);
  let semente = 20261205; const rnd = (a, b) => { semente = (semente * 16807) % 2147483647; return a + (semente / 2147483647) * (b - a); };
  const unit = () => { let x, y, z, l; do { x = rnd(-1, 1); y = rnd(-1, 1); z = rnd(-1, 1); l = x * x + y * y + z * z; } while (l > 1 || l < .05); l = Math.sqrt(l); return [x / l, y / l, z / l]; };
  const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ondas = Array.from({ length: 13 }, (_, k) => { const f = k < 9 ? 1.3 + k * .42 + rnd(0, .5) : 5.5 + (k - 9) * 1.4 + rnd(0, .6), m = unit(), c = cruz(m, unit()), n = Math.hypot(...c) || 1; const am = 1.15 / Math.pow(f, .85);
    return { m: m.map(x => x * f), w: c.map(x => x / n * am), ph: rnd(0, 6.283) }; });
  function fluxo(p) { let x = 0, y = 0, z = 0;
    for (const o of ondas) { const c = Math.cos(o.m[0] * p[0] + o.m[1] * p[1] + o.m[2] * p[2] + o.ph); x += o.w[0] * c; y += o.w[1] * c; z += o.w[2] * c; }
    const r = Math.hypot(p[0], p[1], p[2]), pull = Math.max(0, r - .8) * 2.2; return [x - p[0] * pull, y - p[1] * pull, z - p[2] * pull]; }
  const FITAS = 28, LINHAS = 24, PASSOS = 84, H = .02;
  const fitas = Array.from({ length: FITAS }, () => {
    const c = unit().map(x => x * rnd(.1, .8)), d = unit(), hl = rnd(.05, .2), curv = unit().map(x => x * rnd(0, .1));
    return { peso: rnd(.6, 1.4), linhas: Array.from({ length: LINHAS }, (_, i) => { const t = i / (LINHAS - 1) * 2 - 1;
      let p = [c[0] + d[0] * t * hl + curv[0] * t * t, c[1] + d[1] * t * hl + curv[1] * t * t, c[2] + d[2] * t * hl + curv[2] * t * t]; const pts = [p];
      for (let s = 1; s < PASSOS; s++) { const v1 = fluxo(p), mid = [p[0] + v1[0] * H * .5, p[1] + v1[1] * H * .5, p[2] + v1[2] * H * .5], v2 = fluxo(mid);
        p = [p[0] + v2[0] * H, p[1] + v2[1] * H, p[2] + v2[2] * H]; if (Math.hypot(p[0], p[1], p[2]) > 1.12) break; pts.push(p); }
      return pts; }) };
  });
  const soma = fitas.reduce((s, f) => s + f.peso, 0);
  for (let i = 0; i < NV; i++) {
    const o = i * 4;
    if (i % 12 === 0) { const p = unit().map(x => x * Math.cbrt(rnd(0, 1)) * .95); dados[o] = p[0]; dados[o + 1] = p[1] * .9; dados[o + 2] = p[2]; dados[o + 3] = 2 + rnd(0, 1); continue; }   // poeira solta
    let alvo = rnd(0, soma), F = fitas[0]; for (const f of fitas) { if ((alvo -= f.peso) <= 0) { F = f; break; } }
    // 60% dos pontos ficam colados numa linha (fibra); o resto preenche entre duas linhas (véu)
    let u = rnd(0, LINHAS - 1); if (rnd(0, 1) < .88) u = Math.round(u) + rnd(-.06, .06); u = Math.max(0, Math.min(LINHAS - 1, u));
    const u0 = Math.floor(u), u1 = Math.min(LINHAS - 1, u0 + 1), fu = u - u0, L0 = F.linhas[u0], L1 = F.linhas[u1], Lm = Math.min(L0.length, L1.length);
    if (Lm < 2) { i--; continue; }
    const sp = rnd(0, Lm - 1.001), s0 = Math.floor(sp), fs = sp - s0, q = new Array(3);
    for (let k = 0; k < 3; k++) { const a0 = L0[s0][k] + (L0[s0 + 1][k] - L0[s0][k]) * fs, a1 = L1[s0][k] + (L1[s0 + 1][k] - L1[s0][k]) * fs; q[k] = a0 + (a1 - a0) * fu + (rnd(-1, 1) + rnd(-1, 1)) * .0026; }
    dados[o] = q[0]; dados[o + 1] = q[1]; dados[o + 2] = q[2]; dados[o + 3] = rnd(0, 1);
  }

  /* ---------- placa de vídeo ---------- */
  function prog(vs, fs) { const p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link'); return p; }
  // os outros desenhos: a mesma câmera, a mesma luz e o mesmo mouse da Nuvem; só a posição do ponto vem da fórmula deles
  const VS_FORMA = d => `attribute vec4 a; uniform float t, f, amp, voz, pulso, tam, esc, nasce, ouv, pen, fal, tra; uniform vec4 rot; uniform vec2 res, mouse; uniform float mouseOn;
      varying float br; varying float cr;
      ${CAT.BASE}${d.glsl}
      void main(){
        float r = fract(a.w); lum = 1.; gr = 1.; vec3 q = forma(r) * (1. + pulso);
        float n = clamp(nasce * 1.7 - r * .7, 0., 1.); n = 1. - pow(1. - n, 3.); q = mix(q * (.02 + r * .10), q, n);
        q = vec3(q.x * rot.x - q.z * rot.y, q.y, q.x * rot.y + q.z * rot.x);
        q = vec3(q.x, q.y * rot.z - q.z * rot.w, q.y * rot.w + q.z * rot.z);
        float k = 1. / (1.9 - q.z * .6);
        vec2 sp = res * .5 + q.xy * k * esc * vec2(1., -1.);
        if (mouseOn > .5) { vec2 d = sp - mouse; float dd = length(d); float rr = esc * .26; if (dd < rr) sp += d / (dd + 1.) * (1. - dd / rr) * rr * .3; }
        gl_Position = vec4(sp / res * 2. - 1., 0., 1.); gl_Position.y *= -1.;
        br = (.42 + (q.z + 1.) * .3) * (.45 + 1.1 * pow(fract(r * 7.3), 2.)) * (.25 + .75 * n) * lum; cr = r;
        gl_PointSize = tam * gr * (.85 + (q.z + 1.) * .3 + step(.93, r) * .5);
      }`;
  let P, buf, U, la;
  function preparar() {
    P = prog(des.glsl ? VS_FORMA(des) : `attribute vec4 a; uniform float t, amp, voz, pulso, tam, esc, nasce; uniform vec4 rot; uniform vec2 res, mouse; uniform float mouseOn;
      varying float br; varying float cr;
      void main(){
        vec3 q = a.xyz; float r = fract(a.w); float poeira = a.w >= 2. ? 1. : 0.;
        q += vec3(sin(q.y * 2.3 + t * .35 + r * 6.), sin(q.z * 2.1 + t * .30 + r * 3.), sin(q.x * 2.2 - t * .40)) * (.005 + amp * .018);
        float onda = voz == 0. ? 0. : voz * .03 * sin(length(q) * 12. - t * 8.);
        q *= 1. + onda + pulso;
        float n = clamp(nasce * 1.7 - r * .7, 0., 1.); n = 1. - pow(1. - n, 3.); q = mix(q * (.02 + r * .10), q, n);   // nasce = 1: não muda nada
        q = vec3(q.x * rot.x - q.z * rot.y, q.y, q.x * rot.y + q.z * rot.x);
        q = vec3(q.x, q.y * rot.z - q.z * rot.w, q.y * rot.w + q.z * rot.z);
        float k = 1. / (1.9 - q.z * .6);
        vec2 sp = res * .5 + q.xy * k * esc * vec2(1., -1.);
        if (mouseOn > .5) {
          vec2 d = sp - mouse; float dd = length(d); float rr = esc * .26;
          if (dd < rr) sp += d / (dd + 1.) * (1. - dd / rr) * rr * .3;
        }
        gl_Position = vec4(sp / res * 2. - 1., 0., 1.); gl_Position.y *= -1.;
        br = (.42 + (q.z + 1.) * .3) * (1. - poeira * .5) * (.45 + 1.1 * pow(fract(r * 7.3), 2.));
        cr = r;
        gl_PointSize = tam * (poeira > .5 ? .8 : (.85 + (q.z + 1.) * .3 + step(.93, r) * .5));
      }`,
      `precision mediump float; varying float br; varying float cr; uniform vec3 c1, c2, c3; uniform float luz;
      void main(){ vec2 d = gl_PointCoord - .5; float e = dot(d, d) * 4.; if (e > 1.) discard;
        float f = (1. - e); f *= f;
        vec3 col = cr < .64 ? mix(c1, c2, cr / .64) : (cr < .9 ? c2 : c3);
        vec3 c = col * br * f * luz * .5; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`);   // alfa = brilho: soma luz ao fundo, nunca escurece
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, des.glsl ? CAT.sorteio(des.n) : dados, gl.STATIC_DRAW);
    const cache = {}; U = n => n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(P, n)); la = gl.getAttribLocation(P, 'a');
    // Estado exclusivo deste canvas, também recriado ao restaurar o contexto.
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(P);
    gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 4, gl.FLOAT, false, 0, 0);
    if (window.__novaCavalo) { gl.uniform3f(U('c1'), .56, .56, .56); gl.uniform3f(U('c2'), .95, .95, .95); }   // interface preto e branco: poeira só branca
    else { gl.uniform3f(U('c1'), .44, .57, .78); gl.uniform3f(U('c2'), .9, .95, 1); }
  }
  try { preparar(); } catch (e) {
    if (des === CAT.DESENHOS[0]) { console.warn('núcleo nuvem:', e.message); return desistir(); }
    console.warn('núcleo ' + des.id + ':', e.message); des = CAT.DESENHOS[0];   // a placa não aceitou esse desenho: fica na Nuvem
    try { preparar(); } catch (_) { return desistir(); }
  }
  // o corpo preto do Eclipse é um círculo atrás dos pontos (o fundo da tela não é preto puro)
  const corpo = () => { cv.style.background = des.corpo ? `radial-gradient(circle closest-side,var(--nucleo-corpo,#000) ${(des.corpo / 1.9 * .64 * 200 - .6).toFixed(2)}%,transparent ${(des.corpo / 1.9 * .64 * 200).toFixed(2)}%)` : ''; };
  corpo();
  let nasce = 1, forcar = 0;
  renascer = () => { cv.style.background = ''; nasce = 0; forcar = performance.now() + 2600; retomar(); };
  trocarAgora = novo => { const antes = des, P0 = P, b0 = buf; des = novo;
    try { preparar(); } catch (e) { console.warn('núcleo ' + novo.id + ':', e.message); des = antes; preparar(); corpo(); throw new Error('Esta placa de vídeo não aceitou o desenho ' + novo.nome + '.'); }
    gl.deleteProgram(P0); gl.deleteBuffer(b0); cv.style.background = ''; nasce = 0; forcar = performance.now() + 2600; retomar(); };
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); P = null; });
  cv.addEventListener('webglcontextrestored', () => { try { preparar(); } catch (_) { desistir(); } });

  /* ---------- interação ---------- */
  const mouse = { x: 0, y: 0, on: false };
  box.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; mouse.on = mouse.x >= 0 && mouse.y >= 0 && mouse.x <= b.width && mouse.y <= b.height; }, { passive: true });
  box.addEventListener('pointerleave', () => { mouse.on = false; }, { passive: true });
  const hsl = (h, s, l) => { h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; };
  const coresEstado = { idle: [.22,.55,1], listening: [.18,1,.57], thinking: [.8,.42,1], speaking: [.24,.94,1] };
  const estadoAgora = () => { try { return state; } catch (_) { return 'idle'; } };   // "state" é a variável global do index.html

  /* ---------- quadro ---------- */
  window.__nucleoDados = dados;   // a abertura (nova-cine.js) termina exatamente nesta forma
  window.__nucleoTempo = () => tt;   // relógio do movimento (a abertura emenda nele)
  window.__nucleoFluxo = () => ff;   // relógio dos outros desenhos (corre mais quando ela pensa ou fala)
  window.__nucleoDesenho = () => window.__nucleoNuvem && des.glsl ? des : null;   // null = Nuvem
  const peso = { listening: 0, thinking: 0, speaking: 0 };
  let ff = 0, ult = 0, tt = 0, giro = 0, amp = .05, luz = .9, vozS = 0, cent = 1;
  function tamanho(r) { if (!r.width) return false; const alvo = Math.min(1400, Math.round(r.width * Math.min(2, window.devicePixelRatio || 1)));
    if (cv.width !== alvo) { cv.width = alvo; cv.height = alvo; } return true; }
  // tapado por uma tela cheia (Agenda, Comunicações, Especialistas…): não desenha o que ninguém vê.
  // Confere 2x por segundo: o elemento no centro do núcleo pertence a algo que cobre o núcleo inteiro?
  let tapado = false, tapadoT = 0;
  function cobre(agora) {
    if (agora < forcar) return (tapado = false);   // acabou de trocar ou de nascer: desenha
    if (agora - tapadoT < 500) return tapado; tapadoT = agora;
    const r = cv.getBoundingClientRect(); if (!r.width) return (tapado = false);
    let el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    tapado = false;
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el === box || el.contains(cv)) break;   // é o próprio núcleo (ou o que está em volta dele)
      const e = el.getBoundingClientRect(), cs = getComputedStyle(el), op = +cs.opacity;
      const bg = (cs.backgroundColor.match(/[\d.]+/g) || []).map(Number), opaco = (bg.length === 3 || (bg.length > 3 && bg[3] > .5)) || cs.backgroundImage !== 'none' || (cs.backdropFilter && cs.backdropFilter !== 'none');
      if (op > .5 && opaco && e.left <= r.left + 1 && e.top <= r.top + 1 && e.right >= r.right - 1 && e.bottom >= r.bottom - 1) { tapado = true; break; }
    }
    return tapado;
  }
  window.__nucleoTapado = () => tapado;
  let pendente = 0;
  function retomar() {
    if (!pendente && window.__nucleoNuvem && !document.hidden && window.__novaVisivel !== false)
      pendente = requestAnimationFrame(quadro);
  }
  function quadro(agora) {
    pendente = 0;
    if (!window.__nucleoNuvem || document.hidden || window.__novaVisivel === false) return;
    retomar();
    if (!P) return;
    if (cobre(agora)) { ult = agora; return; }
    let fps = window.novaOrbFps ? window.novaOrbFps() : 30; if (fps && estadoAgora() === 'idle') fps = des.glsl && fps === 15 ? 24 : Math.min(fps, 24);   // parada: movimento lento, 24 quadros bastam (os outros desenhos correm um pouco mais que a Nuvem)
    if (agora < forcar) fps = Math.max(fps, 30);   // acabou de trocar: mostra o desenho novo se formando
    if (!fps) { ult = agora; return; }
    if ((window.novaAnimar && !window.novaAnimar()) || agora - ult < 1000 / fps - 2) return;
    const rect = cv.getBoundingClientRect();
    if (!tamanho(rect)) return;
    const dt = Math.min(.5, Math.max(0, (agora - ult) / 1000)); ult = agora; tt += dt;
    if (nasce < 1) { nasce = Math.min(1, nasce + dt / 1.6); if (nasce > .75 && des.corpo && !cv.style.background) corpo(); }
    const st = estadoAgora(), fx = window.orbFx || { charge: 0, boost: 0 };
    const alvoAmp = ({ idle: .05, listening: .75, thinking: .6, speaking: 1.3 }[st] ?? .05) + fx.boost * .6 + fx.charge * .8;
    const k = 1 - Math.pow(.05, dt); amp += (alvoAmp - amp) * k; luz += ((st === 'idle' ? .9 : 1.05) - luz) * k;
    for (const e in peso) peso[e] += ((st === e ? 1 : 0) - peso[e]) * k;
    ff += dt * (1 + peso.thinking * 2.2 + peso.speaking * .9);
    // voz: a NOVA ainda não mede o volume da fala; uma pulsação parecida com fala dá o ritmo
    const vozAlvo = st === 'speaking' ? Math.max(0, .55 + .45 * Math.sin(tt * 9.1) * Math.sin(tt * 2.3) + .25 * Math.sin(tt * 17.7)) : 0;
    const live = window.Live;
    const trecho = live?.on && live.playCtx && live.sources?.find(s => s.inicio <= live.playCtx.currentTime && s.inicio+s.buffer.duration > live.playCtx.currentTime);
    vozS += ((trecho ? trecho.nivel : vozAlvo) - vozS) * Math.min(1, dt * 12);
    // sem rodar em volta: balança devagar para um lado e para o outro (mais, só quando está ativa)
    giro = (.2 + amp * .06) * Math.sin(tt * .07) + .06 * Math.sin(tt * .031 + 1.3);
    cent += (((window.__novaModo || 'central') === 'central' ? 1 : 0) - cent) * Math.min(1, dt * 2.5);
    const W = cv.width, esc = W * .64, hue = window.__orbHueAtual ?? 30;
    gl.viewport(0, 0, W, W); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    // A rotação e a pulsação são iguais para todos os 34 mil pontos deste quadro.
    let incl = .3 + Math.sin(tt * .05) * .05;
    if (des.glsl) { [giro, incl] = des.rot(tt); gl.uniform1f(U('f'), ff); gl.uniform1f(U('ouv'), peso.listening); gl.uniform1f(U('pen'), peso.thinking); gl.uniform1f(U('fal'), peso.speaking); gl.uniform1f(U('tra'), Math.min(1, fx.charge || 0)); }
    gl.uniform1f(U('nasce'), nasce);
    gl.uniform4f(U('rot'), Math.cos(giro), Math.sin(giro), Math.cos(incl), Math.sin(incl));
    gl.uniform1f(U('pulso'), amp * .01 * Math.sin(tt * .9));
    gl.uniform1f(U('t'), tt); gl.uniform1f(U('amp'), amp); gl.uniform1f(U('voz'), vozS);
    gl.uniform1f(U('tam'), 1.75 * Math.min(2, window.devicePixelRatio || 1)); gl.uniform1f(U('esc'), esc); gl.uniform2f(U('res'), W, W);
    const s = W / rect.width; gl.uniform2f(U('mouse'), mouse.x * s, mouse.y * s); gl.uniform1f(U('mouseOn'), mouse.on ? 1 : 0); gl.uniform1f(U('luz'), luz * (des.luz || 1));
    // branco-azulado (como fumaça fria); o destaque é verde-água na Central e vira a cor do modo nos outros; pensando, fica mais ciano
    const acModo = hsl(hue, .85, .64), acCentral = st === 'thinking' ? [.4, .92, 1] : [.62, .9, 1], ac = acCentral.map((v, i) => v * cent + acModo[i] * (1 - cent));
    gl.uniform3fv(U('c3'), window.__novaCavalo ? [1, 1, 1] : window.novaCorPorEstado && coresEstado[st] || ac);
    gl.drawArrays(gl.POINTS, 0, des.glsl ? des.n : NV);
  }
  addEventListener('nova-visivel', retomar);
  document.addEventListener('visibilitychange', retomar);
  retomar();
})();
