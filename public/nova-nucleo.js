/* NOVA — NÚCLEO "NUVEM DE PONTOS" (padrão desde a v2.59).
   Folhas "amassadas" feitas de ~42 mil pontinhos prateados. A forma é calculada UMA vez ao abrir; todo o movimento
   (respirar, ondular, girar, afastar do mouse) é feito na placa de vídeo, num único desenho por quadro.
   Parada: quase imóvel (só gira devagar e respira). Ouvindo/pensando/falando: as folhas ondulam e abrem; falando, uma
   onda passa pelos pontos no ritmo da fala. A cor de destaque segue o modo da NOVA (__orbHueAtual).
   Usa o mesmo controle de quadros do núcleo clássico (novaOrbFps / novaAnimar): parada e com outro programa na frente, congela.
   Os anéis do Jarvis ficam escondidos e o fundo atrás do núcleo fica mais escuro, para dar contraste aos pontos.
   Escolha em Configurar → "Desenho do núcleo" (nova.motorOrb = nuvem | gl | 2d). Sem WebGL, volta sozinho para o clássico. */
(function () {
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
    html.ouro.nucleo-nuvem body{background:radial-gradient(ellipse 70% 65% at 50% 46%, color-mix(in srgb, var(--fundo-1,#2a1704) 42%, #000) 0%, color-mix(in srgb, var(--fundo-2,#120a02) 45%, #000) 38%, #020100 70%, #000 100%) !important}
    html.nucleo-nuvem:not(.ouro) body{box-shadow:inset 0 0 0 100vmax rgba(0,0,0,.35)}`;
  document.head.appendChild(css);
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' });
  const desistir = () => { window.__nucleoNuvem = false; document.documentElement.classList.remove('nucleo-nuvem'); cv.remove(); };
  if (!gl) return desistir();
  document.documentElement.classList.add('nucleo-nuvem');

  /* ---------- a forma (uma vez) ---------- */
  const NV = 42000, dados = new Float32Array(NV * 4);
  let semente = 20251205; const rnd = (a, b) => { semente = (semente * 16807) % 2147483647; return a + (semente / 2147483647) * (b - a); };
  const folhas = Array.from({ length: 9 }, () => {
    const c = [rnd(-.55, .55), rnd(-.45, .45), rnd(-.45, .45)], th = rnd(0, 6.283), ph = rnd(-1.2, 1.2), ps = rnd(0, 6.283);
    const e1 = [Math.cos(th), Math.sin(ph) * Math.sin(th), Math.cos(ph) * Math.sin(th)], n0 = [Math.sin(ps) * .3, Math.cos(ps), rnd(-1, 1)];
    let e2 = [e1[1] * n0[2] - e1[2] * n0[1], e1[2] * n0[0] - e1[0] * n0[2], e1[0] * n0[1] - e1[1] * n0[0]]; const l2 = Math.hypot(...e2) || 1; e2 = e2.map(x => x / l2);
    const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    return { c, e1, e2, nn, s: rnd(.32, .62), f: [rnd(2, 5), rnd(2, 5), rnd(4, 9), rnd(4, 9)], g: [rnd(0, 6), rnd(0, 6), rnd(0, 6)], h: rnd(.12, .26) };
  });
  folhas[0].c = [0, 0, 0]; folhas[1].c = [.08, -.06, .05];   // duas folhas no meio: o centro não fica vazio
  for (let i = 0; i < NV; i++) {
    const o = i * 4;
    if (i % 9 === 0) { let x, y, z; do { x = rnd(-1, 1); y = rnd(-1, 1); z = rnd(-1, 1); } while (x * x + y * y + z * z > 1);
      dados[o] = x * .85; dados[o + 1] = y * .8; dados[o + 2] = z * .85; dados[o + 3] = 2 + rnd(0, 1); continue; }   // poeira solta
    const F = folhas[i % folhas.length];
    let u, v; do { u = rnd(-1, 1); v = rnd(-1, 1); } while (rnd(0, 1) < (u * u + v * v) * .55);   // bordas irregulares
    const amass = (Math.sin(u * F.f[0] + F.g[0]) * Math.cos(v * F.f[1] + F.g[1]) + .35 * Math.sin((u + v) * F.f[2] + F.g[2]) + .2 * Math.sin((u - v) * F.f[3])) * F.h;
    const dob = Math.sin(u * 1.6 + F.g[1]) * .25;
    for (let k = 0; k < 3; k++) dados[o + k] = F.c[k] + (u * F.e1[k] + v * F.e2[k]) * F.s + F.nn[k] * (amass + dob * F.s);
    dados[o + 3] = rnd(0, 1);
  }

  /* ---------- placa de vídeo ---------- */
  function prog(vs, fs) { const p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link'); return p; }
  let P, buf, U, la;
  function preparar() {
    P = prog(`attribute vec4 a; uniform float t, amp, voz, giro, incl, tam, esc; uniform vec2 res, mouse; uniform float mouseOn;
      varying float br; varying float cr;
      void main(){
        vec3 q = a.xyz; float r = fract(a.w);
        q += vec3(sin(q.y * 3.1 + t * .7 + r * 6.), sin(q.z * 2.7 + t * .6 + r * 3.), sin(q.x * 2.9 - t * .8)) * (.004 + amp * .02);
        float L = length(q); q *= 1. + voz * .035 * sin(L * 14. - t * 9.) + amp * .012 * sin(t * 1.3);
        float cg = cos(giro), sg = sin(giro); q = vec3(q.x * cg - q.z * sg, q.y, q.x * sg + q.z * cg);
        float ci = cos(incl), si = sin(incl); q = vec3(q.x, q.y * ci - q.z * si, q.y * si + q.z * ci);
        float k = 1. / (1.9 - q.z * .6);
        vec2 sp = res * .5 + q.xy * k * esc * vec2(1., -1.);
        vec2 d = sp - mouse; float dd = length(d); float rr = esc * .28;
        if (mouseOn > .5 && dd < rr) sp += d / (dd + 1.) * (1. - dd / rr) * rr * .35;
        gl_Position = vec4(sp / res * 2. - 1., 0., 1.); gl_Position.y *= -1.;
        br = (.35 + (q.z + 1.) * .35) * (a.w >= 2. ? .55 : 1.); cr = r;
        gl_PointSize = tam * (a.w >= 2. ? .9 : (.8 + (q.z + 1.) * .35));
      }`,
      `precision mediump float; varying float br; varying float cr; uniform vec3 c1, c2, c3; uniform float luz;
      void main(){ vec2 d = gl_PointCoord - .5; if (dot(d, d) > .25) discard;
        vec3 col = cr < .7 ? mix(c1, c2, cr / .7) : (cr < .88 ? c2 : c3);
        vec3 c = col * br * luz * .27; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`);   // alfa = brilho: soma luz ao fundo, nunca escurece
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, dados, gl.STATIC_DRAW);
    const cache = {}; U = n => cache[n] || (cache[n] = gl.getUniformLocation(P, n)); la = gl.getAttribLocation(P, 'a');
  }
  try { preparar(); } catch (e) { console.warn('núcleo nuvem:', e.message); return desistir(); }
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); P = null; });
  cv.addEventListener('webglcontextrestored', () => { try { preparar(); } catch (_) { desistir(); } });

  /* ---------- interação ---------- */
  const mouse = { x: 0, y: 0, on: false };
  box.addEventListener('pointermove', e => { const b = cv.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; mouse.on = mouse.x >= 0 && mouse.y >= 0 && mouse.x <= b.width && mouse.y <= b.height; }, { passive: true });
  box.addEventListener('pointerleave', () => { mouse.on = false; }, { passive: true });
  const hsl = (h, s, l) => { h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; };
  const estadoAgora = () => { try { return state; } catch (_) { return 'idle'; } };   // "state" é a variável global do index.html

  /* ---------- quadro ---------- */
  let ult = 0, tt = 0, giro = 0, amp = .05, luz = .9, vozS = 0;
  function tamanho() { const r = cv.getBoundingClientRect(); if (!r.width) return false; const alvo = Math.min(1400, Math.round(r.width * Math.min(2, window.devicePixelRatio || 1)));
    if (cv.width !== alvo) { cv.width = alvo; cv.height = alvo; } return true; }
  function quadro(agora) {
    requestAnimationFrame(quadro);
    if (!window.__nucleoNuvem || !P) return;
    const fps = window.novaOrbFps ? window.novaOrbFps() : 30;
    if (!fps) { ult = agora; return; }
    if ((window.novaAnimar && !window.novaAnimar()) || agora - ult < 1000 / fps - 2 || !tamanho()) return;
    const dt = Math.min(.5, Math.max(0, (agora - ult) / 1000)); ult = agora; tt += dt;
    const st = estadoAgora(), fx = window.orbFx || { charge: 0, boost: 0 };
    const alvoAmp = ({ idle: .05, listening: .75, thinking: .6, speaking: 1.3 }[st] ?? .05) + fx.boost * .6 + fx.charge * .8;
    const k = 1 - Math.pow(.05, dt); amp += (alvoAmp - amp) * k; luz += ((st === 'idle' ? .9 : 1.05) - luz) * k;
    // voz: a NOVA ainda não mede o volume da fala; uma pulsação parecida com fala dá o ritmo
    const vozAlvo = st === 'speaking' ? Math.max(0, .55 + .45 * Math.sin(tt * 9.1) * Math.sin(tt * 2.3) + .25 * Math.sin(tt * 17.7)) : 0;
    vozS += (vozAlvo - vozS) * Math.min(1, dt * 12);
    giro += dt * (st === 'idle' ? .035 : .12 + amp * .05);
    const W = cv.width, esc = W * .78, hue = window.__orbHueAtual ?? 30, ouro = document.documentElement.classList.contains('ouro');
    gl.viewport(0, 0, W, W); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(P);
    gl.uniform1f(U('t'), tt); gl.uniform1f(U('amp'), amp); gl.uniform1f(U('voz'), vozS); gl.uniform1f(U('giro'), giro); gl.uniform1f(U('incl'), .35 + Math.sin(tt * .05) * .08);
    gl.uniform1f(U('tam'), 1.7 * Math.min(2, window.devicePixelRatio || 1)); gl.uniform1f(U('esc'), esc); gl.uniform2f(U('res'), W, W);
    const s = W / (cv.getBoundingClientRect().width || W); gl.uniform2f(U('mouse'), mouse.x * s, mouse.y * s); gl.uniform1f(U('mouseOn'), mouse.on ? 1 : 0); gl.uniform1f(U('luz'), luz);
    // prata com um toque da cor do modo; pensando, o destaque fica ciano
    const base = ouro ? [.72, .7, .66] : [.62, .68, .78], claro = ouro ? [.97, .93, .86] : [.86, .92, 1];
    gl.uniform3fv(U('c1'), base); gl.uniform3fv(U('c2'), claro); gl.uniform3fv(U('c3'), st === 'thinking' ? [.45, .9, 1] : hsl(hue, .9, .62));
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 4, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, NV); gl.disableVertexAttribArray(la);
  }
  requestAnimationFrame(quadro);
})();
