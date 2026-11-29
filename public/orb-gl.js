/* NOVA — motor do núcleo na placa de vídeo (WebGL).
   Fala a mesma "língua" do canvas 2D que o desenho do núcleo já usa (strokeStyle, arc, Path2D, gradientes, texto),
   mas em vez de rasterizar cada traço no processador, junta tudo em poucos lotes de triângulos e manda para a GPU.
   O desenho (index.html) continua igual; se o WebGL não existir ou falhar, volta sozinho para o canvas 2D. */
(function () {
  'use strict';
  const FLOATS = 10;              // x, y, r, g, b, a (pré-multiplicado), u, v, d (distância da borda), hw (meia largura)

  /* ---------- cores ---------- */
  const corCache = new Map();
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360; s = Math.min(1, Math.max(0, s)); l = Math.min(1, Math.max(0, l));
    if (!s) return [l, l, l];
    const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  }
  function cor(s) {
    if (typeof s !== 'string') return [0, 0, 0, 1];
    let c = corCache.get(s); if (c) return c;
    const t = s.trim().toLowerCase(); let m;
    if (t === 'transparent') c = [0, 0, 0, 0];
    else if ((m = t.match(/^hsla?\(\s*([-\d.e]+)(?:deg)?[\s,]+([-\d.e]+)%[\s,]+([-\d.e]+)%(?:[\s,/]+([-\d.e]+)(%?))?\s*\)$/))) {
      const [r, g, b] = hsl2rgb(+m[1], +m[2] / 100, +m[3] / 100); let a = m[4] == null ? 1 : +m[4]; if (m[5]) a /= 100; c = [r, g, b, a];
    } else if ((m = t.match(/^rgba?\(\s*([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)(?:[\s,/]+([-\d.e]+)(%?))?\s*\)$/))) {
      let a = m[4] == null ? 1 : +m[4]; if (m[5]) a /= 100; c = [+m[1] / 255, +m[2] / 255, +m[3] / 255, a];
    } else if ((m = t.match(/^#([0-9a-f]{3,8})$/))) {
      let h = m[1]; if (h.length <= 4) h = h.split('').map(x => x + x).join('');
      const n = parseInt(h, 16); c = h.length === 8 ? [(n >>> 24 & 255) / 255, (n >>> 16 & 255) / 255, (n >>> 8 & 255) / 255, (n & 255) / 255] : [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1];
    } else c = [0, 0, 0, 1];
    c[3] = Math.min(1, Math.max(0, isNaN(c[3]) ? 1 : c[3]));
    if (corCache.size > 5000) corCache.clear();
    corCache.set(s, c); return c;
  }

  /* ---------- gradientes ---------- */
  class Grad {
    constructor(tipo, a) { this.tipo = tipo; this.a = a; this.paradas = []; }
    addColorStop(o, c) { this.paradas.push([+o, cor(c)]); this.paradas.sort((x, y) => x[0] - y[0]); }
    em(t) {   // cor (não pré-multiplicada) na posição t do gradiente, como o canvas faz
      const p = this.paradas; if (!p.length) return [0, 0, 0, 0];
      if (t <= p[0][0]) return p[0][1]; if (t >= p[p.length - 1][0]) return p[p.length - 1][1];
      for (let i = 1; i < p.length; i++) if (t <= p[i][0]) {
        const [o0, c0] = p[i - 1], [o1, c1] = p[i], k = (t - o0) / ((o1 - o0) || 1);
        return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k, c0[3] + (c1[3] - c0[3]) * k];
      }
      return p[p.length - 1][1];
    }
  }

  /* ---------- caminhos (subconjunto do Path2D) ---------- */
  class Caminho {
    constructor() { this.subs = []; this.cur = null; }
    moveTo(x, y) { this.cur = [x, y]; this.subs.push(this.cur); }
    lineTo(x, y) { if (!this.cur) return this.moveTo(x, y); this.cur.push(x, y); }
    closePath() { if (this.cur) { this.cur.fechado = true; this.cur = null; } }
    rect(x, y, w, h) { const s = [x, y, x + w, y, x + w, y + h, x, y + h]; s.fechado = true; s.ret = true; this.subs.push(s); this.cur = null; }
    arc(cx, cy, r, a0, a1, anti) {
      let d = a1 - a0; if (anti) d = -(((-d) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || -2 * Math.PI;
      const cheio = Math.abs(d) >= 2 * Math.PI - 1e-6; if (cheio) d = Math.sign(d || 1) * 2 * Math.PI;
      const n = Math.max(8, Math.min(320, Math.ceil(Math.abs(d) * Math.max(r, 1) / 3)));
      for (let i = 0; i <= n; i++) { const a = a0 + d * i / n, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (i === 0 && !this.cur) this.moveTo(x, y); else this.lineTo(x, y); }
      if (cheio && this.cur) { this.cur.circ = [cx, cy, r]; }
    }
  }

  function criar(canvas) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch (_) {}
    if (!gl) return null;
    const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    try {
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, `attribute vec2 p; attribute vec4 c; attribute vec2 uv; attribute vec2 dw; uniform vec2 res;
        varying vec4 vc; varying vec2 vuv; varying vec2 vdw;
        void main(){ vc=c; vuv=uv; vdw=dw; vec2 q=p/res*2.0-1.0; gl_Position=vec4(q.x,-q.y,0.0,1.0); }`));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision mediump float; varying vec4 vc; varying vec2 vuv; varying vec2 vdw; uniform sampler2D tex;
        void main(){ vec4 col=vc; if(vuv.x>=0.0) col*=texture2D(tex,vuv).a;
          if(vdw.y>0.0){ float px=abs(vdw.x)*(vdw.y+1.0); col*=clamp(vdw.y+0.5-px,0.0,1.0); }
          gl_FragColor=col; }`));
      gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) { console.warn('núcleo WebGL indisponível:', e.message); return null; }
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const loc = n => gl.getAttribLocation(prog, n);
    const at = [['p', 2, 0], ['c', 4, 2], ['uv', 2, 6], ['dw', 2, 8]];
    for (const [n, k, o] of at) { const l = loc(n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, FLOATS * 4, o * 4); }
    const uRes = gl.getUniformLocation(prog, 'res');
    gl.enable(gl.BLEND);

    // atlas de texto (cada texto diferente é desenhado uma vez só)
    const atlas = document.createElement('canvas'); atlas.width = 1024; atlas.height = 1024;
    const ac = atlas.getContext('2d'); const textos = new Map(); let ax = 0, ay = 0, alinha = 0, atlasSujo = false;
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    function glifo(fonte, txt) {
      const k = fonte + '|' + txt; let g = textos.get(k); if (g) return g;
      ac.font = fonte; const m = ac.measureText(txt);
      const asc = Math.ceil(m.actualBoundingBoxAscent || parseInt(fonte.match(/(\d+)px/) || [0, 16])[1] * .8), desc = Math.ceil(m.actualBoundingBoxDescent || 4);
      const w = Math.ceil(m.width) + 4, h = asc + desc + 4;
      if (ax + w > atlas.width) { ax = 0; ay += alinha; alinha = 0; }
      if (ay + h > atlas.height) { ac.clearRect(0, 0, atlas.width, atlas.height); textos.clear(); ax = ay = alinha = 0; }
      ac.fillStyle = '#fff'; ac.textAlign = 'left'; ac.textBaseline = 'alphabetic'; ac.fillText(txt, ax + 2, ay + 2 + asc);
      g = { x: ax, y: ay, w, h, asc: asc + 2, larg: m.width }; textos.set(k, g); ax += w; alinha = Math.max(alinha, h); atlasSujo = true; return g;
    }

    let V = new Float32Array(1 << 16), n = 0;      // vértices do quadro
    const lotes = [];                               // trechos com o mesmo modo de mistura
    let modoAtual = null;
    function modo(aditivo) { if (modoAtual === aditivo) return; lotes.push({ ini: n / FLOATS, aditivo }); modoAtual = aditivo; }
    function cabe(k) { if (n + k * FLOATS <= V.length) return; let L = V.length; while (n + k * FLOATS > L) L *= 2; const N = new Float32Array(L); N.set(V.subarray(0, n)); V = N; }
    function vx(x, y, c, u, v, d, hw) { V[n++] = x; V[n++] = y; V[n++] = c[0]; V[n++] = c[1]; V[n++] = c[2]; V[n++] = c[3]; V[n++] = u; V[n++] = v; V[n++] = d; V[n++] = hw; }
    const pm = (c, a) => { const al = c[3] * a; return [c[0] * al, c[1] * al, c[2] * al, al]; };

    // traço com junções em "esquadro" (sem sobreposição nas emendas: a mistura aditiva não cria pontos brilhantes)
    let P = new Float32Array(4096), NX = new Float32Array(2048), NY = new Float32Array(2048);
    function tracar(pts0, fechado, w, c) {
      // tira pontos repetidos (segmentos de comprimento zero estragam as emendas)
      if (pts0.length + 2 > P.length) { P = new Float32Array(pts0.length * 2); NX = new Float32Array(pts0.length); NY = new Float32Array(pts0.length); }
      let k = 2; P[0] = pts0[0]; P[1] = pts0[1];
      for (let i = 2; i < pts0.length; i += 2) { const x = pts0[i], y = pts0[i + 1]; if (Math.abs(x - P[k - 2]) + Math.abs(y - P[k - 1]) > .05) { P[k++] = x; P[k++] = y; } }
      if (fechado && k > 4 && Math.abs(P[0] - P[k - 2]) + Math.abs(P[1] - P[k - 1]) <= .05) k -= 2;
      const N = k / 2; if (N < 2) return;
      let a = 1; if (w < 1) { a = Math.max(w, .05); w = 1; }
      const hw = w / 2, e = hw + 1, al = c[3] * a; if (al <= 0.002) return;
      const r = c[0] * al, g = c[1] * al, b = c[2] * al;
      const M = fechado ? N : N - 1;
      // normal de cada segmento i (de i para i+1)
      for (let i = 0; i < M; i++) { const j = i + 1 === N ? 0 : i + 1; const dx = P[2 * j] - P[2 * i], dy = P[2 * j + 1] - P[2 * i + 1]; const L = Math.hypot(dx, dy) || 1; NX[i] = -dy / L; NY[i] = dx / L; }
      // ponta de cada vértice: média das normais vizinhas (esquadro), limitada
      cabe(M * 6);
      let ox0 = 0, oy0 = 0;
      const ponta = i => {
        const tem0 = fechado || i > 0, tem1 = fechado || i < N - 1;
        const i0 = i === 0 ? M - 1 : i - 1, i1 = i === N - 1 ? (fechado ? N - 1 : M - 1) : i;
        let n0x, n0y, n1x, n1y;
        if (tem1) { n1x = NX[i1]; n1y = NY[i1]; } if (tem0) { n0x = NX[i0]; n0y = NY[i0]; }
        if (!tem0) { ox0 = n1x; oy0 = n1y; return; } if (!tem1) { ox0 = n0x; oy0 = n0y; return; }
        let mx = n0x + n1x, my = n0y + n1y; const L = Math.hypot(mx, my); if (L < 1e-3) { ox0 = n1x; oy0 = n1y; return; }
        mx /= L; my /= L; const cs = mx * n1x + my * n1y, q = 1 / Math.max(cs, .25); ox0 = mx * q; oy0 = my * q;
      };
      ponta(0); let px = ox0 * e, py = oy0 * e;
      for (let i = 0; i < M; i++) {
        const j = i + 1 === N ? 0 : i + 1; ponta(j); const qx = ox0 * e, qy = oy0 * e;
        const x0 = P[2 * i], y0 = P[2 * i + 1], x1 = P[2 * j], y1 = P[2 * j + 1];
        const ax0 = x0 + px, ay0 = y0 + py, bx0 = x0 - px, by0 = y0 - py, ax1 = x1 + qx, ay1 = y1 + qy, bx1 = x1 - qx, by1 = y1 - qy;
        V[n++] = ax0; V[n++] = ay0; V[n++] = r; V[n++] = g; V[n++] = b; V[n++] = al; V[n++] = -1; V[n++] = 0; V[n++] = 1; V[n++] = hw;
        V[n++] = bx0; V[n++] = by0; V[n++] = r; V[n++] = g; V[n++] = b; V[n++] = al; V[n++] = -1; V[n++] = 0; V[n++] = -1; V[n++] = hw;
        V[n++] = ax1; V[n++] = ay1; V[n++] = r; V[n++] = g; V[n++] = b; V[n++] = al; V[n++] = -1; V[n++] = 0; V[n++] = 1; V[n++] = hw;
        V[n++] = ax1; V[n++] = ay1; V[n++] = r; V[n++] = g; V[n++] = b; V[n++] = al; V[n++] = -1; V[n++] = 0; V[n++] = 1; V[n++] = hw;
        V[n++] = bx0; V[n++] = by0; V[n++] = r; V[n++] = g; V[n++] = b; V[n++] = al; V[n++] = -1; V[n++] = 0; V[n++] = -1; V[n++] = hw;
        V[n++] = bx1; V[n++] = by1; V[n++] = r; V[n++] = g; V[n++] = b; V[n++] = al; V[n++] = -1; V[n++] = 0; V[n++] = -1; V[n++] = hw;
        px = qx; py = qy;
      }
    }
    function tri(x0, y0, c0, x1, y1, c1, x2, y2, c2) { cabe(3); vx(x0, y0, c0, -1, 0, 0, 0); vx(x1, y1, c1, -1, 0, 0, 0); vx(x2, y2, c2, -1, 0, 0, 0); }
    function quad(x, y, w, h, c) { cabe(6); vx(x, y, c, -1, 0, 0, 0); vx(x + w, y, c, -1, 0, 0, 0); vx(x, y + h, c, -1, 0, 0, 0); vx(x + w, y, c, -1, 0, 0, 0); vx(x + w, y + h, c, -1, 0, 0, 0); vx(x, y + h, c, -1, 0, 0, 0); }

    // gradiente radial (círculos concêntricos): anéis finos com a cor de cada raio
    function radial(g, raioMax, alfa) {
      const [x0, y0, r0, x1, y1, r1] = g.a; const cxg = x1, cyg = y1, R = Math.min(r1, raioMax);
      const rs = [0]; const NR = 20; for (let i = 0; i <= NR; i++) { const r = r0 + (r1 - r0) * i / NR; if (r > 0 && r <= R + 1e-6) rs.push(r); }
      if (rs[rs.length - 1] < R) rs.push(R);
      const corR = r => pm(g.em(r1 > r0 ? (r - r0) / (r1 - r0) : 1), alfa);
      const S = 64; const cs = [], sn = []; for (let k = 0; k <= S; k++) { cs.push(Math.cos(k / S * 2 * Math.PI)); sn.push(Math.sin(k / S * 2 * Math.PI)); }
      cabe((rs.length) * S * 6);
      for (let i = 0; i < rs.length - 1; i++) {
        const ra = rs[i], rb = rs[i + 1], ca = corR(ra), cb = corR(rb); if (ca[3] <= 0.001 && cb[3] <= 0.001) continue;
        for (let k = 0; k < S; k++) {
          const ax = cxg + cs[k] * ra, ay = cyg + sn[k] * ra, bx = cxg + cs[k + 1] * ra, by = cyg + sn[k + 1] * ra;
          const cx2 = cxg + cs[k] * rb, cy2 = cyg + sn[k] * rb, dx = cxg + cs[k + 1] * rb, dy = cyg + sn[k + 1] * rb;
          vx(ax, ay, ca, -1, 0, 0, 0); vx(cx2, cy2, cb, -1, 0, 0, 0); vx(bx, by, ca, -1, 0, 0, 0);
          vx(bx, by, ca, -1, 0, 0, 0); vx(cx2, cy2, cb, -1, 0, 0, 0); vx(dx, dy, cb, -1, 0, 0, 0);
        }
      }
    }
    // gradiente linear preenchendo um retângulo (faixas na direção do gradiente)
    function linear(g, x, y, w, h, alfa) {
      const [x0, y0, x1, y1] = g.a, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      const ts = new Set([0, 1]); for (const [o] of g.paradas) ts.add(Math.min(1, Math.max(0, o)));
      const lista = [...ts].sort((a, b) => a - b);
      if (Math.abs(dy) < 1e-6) {   // horizontal (caso usado na varredura)
        const px = t => x0 + dx * t;
        const corT = t => pm(g.em(t), alfa);
        const xs = lista.map(px).map(v => Math.min(x + w, Math.max(x, v)));
        for (let i = 0; i < xs.length - 1; i++) { const a = xs[i], b = xs[i + 1]; if (b - a < .01) continue; const ca = corT(lista[i]), cb = corT(lista[i + 1]);
          tri(a, y, ca, b, y, cb, a, y + h, ca); tri(b, y, cb, b, y + h, cb, a, y + h, ca); }
        return;
      }
      const c4 = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([px, py]) => pm(g.em(((px - x0) * dx + (py - y0) * dy) / L2), alfa));
      tri(x, y, c4[0], x + w, y, c4[1], x, y + h, c4[3]); tri(x + w, y, c4[1], x + w, y + h, c4[2], x, y + h, c4[3]);
    }

    let W = canvas.width, H = canvas.height;
    const ctx = {
      canvas, novaGL: true,
      fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1,
      _gco: 'source-over',
      get globalCompositeOperation() { return this._gco; },
      set globalCompositeOperation(v) { this._gco = v; },
      _p: new Caminho(),
      novaPath: () => new Caminho(),
      createRadialGradient: (...a) => new Grad('r', a),
      createLinearGradient: (...a) => new Grad('l', a),
      clearRect() { n = 0; lotes.length = 0; modoAtual = null; W = canvas.width; H = canvas.height; },
      beginPath() { this._p = new Caminho(); },
      moveTo(x, y) { this._p.moveTo(x, y); }, lineTo(x, y) { this._p.lineTo(x, y); }, closePath() { this._p.closePath(); },
      arc(...a) { this._p.arc(...a); }, rect(...a) { this._p.rect(...a); },
      stroke(p) {
        p = p || this._p; modo(this._gco === 'lighter');
        const c = typeof this.strokeStyle === 'string' ? cor(this.strokeStyle) : [1, 1, 1, 1];
        for (const s of p.subs) tracar(s.circ ? s.slice(0, -2) : s, !!(s.fechado || s.circ), +this.lineWidth || 1, [c[0], c[1], c[2], c[3] * this.globalAlpha]);
      },
      fill(p) {
        p = p || this._p; modo(this._gco === 'lighter'); const st = this.fillStyle;
        for (const s of p.subs) {
          if (st instanceof Grad) {
            if (st.tipo === 'r') { const r = s.circ ? s.circ[2] : 1e9; radial(st, r, this.globalAlpha); }
            else { let mnx = 1e9, mny = 1e9, mxx = -1e9, mxy = -1e9; for (let i = 0; i < s.length; i += 2) { mnx = Math.min(mnx, s[i]); mxx = Math.max(mxx, s[i]); mny = Math.min(mny, s[i + 1]); mxy = Math.max(mxy, s[i + 1]); } linear(st, mnx, mny, mxx - mnx, mxy - mny, this.globalAlpha); }
            continue;
          }
          const c = pm(cor(st), this.globalAlpha); if (c[3] <= 0.001) continue;
          const N = s.length / 2; cabe((N - 2) * 3);
          for (let i = 1; i < N - 1; i++) { vx(s[0], s[1], c, -1, 0, 0, 0); vx(s[2 * i], s[2 * i + 1], c, -1, 0, 0, 0); vx(s[2 * i + 2], s[2 * i + 3], c, -1, 0, 0, 0); }
        }
      },
      fillRect(x, y, w, h) {
        modo(this._gco === 'lighter'); const st = this.fillStyle;
        if (st instanceof Grad) { if (st.tipo === 'r') radial(st, Math.hypot(Math.max(Math.abs(x - st.a[3]), Math.abs(x + w - st.a[3])), Math.max(Math.abs(y - st.a[4]), Math.abs(y + h - st.a[4]))), this.globalAlpha); else linear(st, x, y, w, h, this.globalAlpha); return; }
        const c = pm(cor(st), this.globalAlpha); if (c[3] > 0.001) quad(x, y, w, h, c);
      },
      strokeRect(x, y, w, h) { const p = new Caminho(); p.rect(x, y, w, h); this.stroke(p); },
      fillText(txt, x, y) {
        txt = String(txt); if (!txt) return; modo(this._gco === 'lighter');
        const c = pm(cor(typeof this.fillStyle === 'string' ? this.fillStyle : '#fff'), this.globalAlpha); if (c[3] <= 0.002) return;
        // o texto é guardado num tamanho fixo (32px) e escalado: o tamanho muda a cada quadro com a "respiração" do núcleo
        const m = this.font.match(/([\d.]+)px/), px = m ? +m[1] : 10, base = this.font.replace(/[\d.]+px/, '32px'), k = px / 32;
        const g = glifo(base, txt), gw = g.w * k, gh = g.h * k, larg = g.larg * k;
        let x0 = x - 2 * k; if (this.textAlign === 'center') x0 = x - larg / 2 - 2 * k; else if (this.textAlign === 'right' || this.textAlign === 'end') x0 = x - larg - 2 * k;
        const y0 = y - g.asc * k, u0 = g.x / atlas.width, v0 = g.y / atlas.height, u1 = (g.x + g.w) / atlas.width, v1 = (g.y + g.h) / atlas.height;
        cabe(6);
        vx(x0, y0, c, u0, v0, 0, 0); vx(x0 + gw, y0, c, u1, v0, 0, 0); vx(x0, y0 + gh, c, u0, v1, 0, 0);
        vx(x0 + gw, y0, c, u1, v0, 0, 0); vx(x0 + gw, y0 + gh, c, u1, v1, 0, 0); vx(x0, y0 + gh, c, u0, v1, 0, 0);
      },
      measureText(t) { ac.font = this.font; return ac.measureText(t); },
      _k: 1, setTransform(a) { this._k = +a || 1; }, save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
      // manda o quadro para a placa de vídeo
      novaFlush() {
        if (gl.isContextLost()) return;
        gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(uRes, canvas.width / this._k, canvas.height / this._k);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (!n) return;
        if (atlasSujo) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas); gl.generateMipmap(gl.TEXTURE_2D); atlasSujo = false; }
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, V.subarray(0, n), gl.STREAM_DRAW);
        const total = n / FLOATS;
        for (let i = 0; i < lotes.length; i++) {
          const l = lotes[i], fim = i + 1 < lotes.length ? lotes[i + 1].ini : total; if (fim <= l.ini) continue;
          if (l.aditivo) gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.drawArrays(gl.TRIANGLES, l.ini, fim - l.ini);
        }
      },
      novaVertices: () => n / FLOATS,
    };
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); console.warn('núcleo WebGL: contexto perdido (driver de vídeo reiniciou?)'); });
    // a placa de vídeo voltou: recarrega a tela para recriar tudo (raro: acontece quando o driver de vídeo reinicia)
    canvas.addEventListener('webglcontextrestored', () => { try { sessionStorage.setItem('nova.glRestaurado', String(Date.now())); } catch (_) {} setTimeout(() => location.reload(), 500); });
    return ctx;
  }
  window.OrbGL = { criar, _t: { cor, Grad, Caminho } };
})();
