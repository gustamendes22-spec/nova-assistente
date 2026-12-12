/* GERADO por android/gerar-nucleo.js a partir de public/index.html — não edite aqui. */
(function () {
const cv = document.getElementById('orb');
const cx = (() => { if (window.OrbGL) { try { const g = OrbGL.criar(cv); if (g) return g; } catch (e) {} } return cv.getContext('2d'); })();
const novoCaminho = () => cx.novaPath ? cx.novaPath() : new Path2D();
const ORB_LOG = 840;
function orbTamanho(){ const r = cv.getBoundingClientRect(); if (!r.width) return;
  const alvo = Math.max(256, Math.min(ORB_LOG, Math.round(r.width * (window.devicePixelRatio || 1))));
  if (cv.width !== alvo) { cv.width = alvo; cv.height = alvo; } }
addEventListener('resize', orbTamanho); setTimeout(orbTamanho, 0);
let state = 'idle';
window.nucleoEstado = s => { state = s; };
let t = 0, level = 0, targetLevel = 0;
// esfera de plasma: filamentos em círculos máximos com ruído, girando em 3D
const FIL = Array.from({length: 30}, (_, i) => {
  const u = Math.random()*2-1, th = Math.random()*Math.PI*2, r = Math.sqrt(1-u*u);
  const n = [r*Math.cos(th), r*Math.sin(th), u];                       // eixo
  const tmp = Math.abs(n[0]) < .9 ? [1,0,0] : [0,1,0];
  const cr = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
  const nl = v => { const l = Math.hypot(...v); return v.map(x => x/l); };
  const e1 = nl(cr(n,tmp)), e2 = cr(n,e1);
  return { e1, e2, k: 2 + Math.floor(Math.random()*4), w: .6 + Math.random()*1.6, ph: Math.random()*6.28, amp: .04 + Math.random()*.08, hueOff: Math.random()*30 - 15 };
});
const SEG = 60;
// tema preto: esfera holográfica de anéis segmentados e painéis de dados (estilo Jarvis)
const OURO = () => true;
const rnd = (a => () => (a = (a * 16807) % 2147483647) / 2147483647)(91);
const ANEIS = Array.from({length: 13}, (_, i) => ({
  r: .5 + i*.07 + rnd()*.03, tx: (rnd()-.5)*2.4, tz: (rnd()-.5)*1.6, v: (rnd()<.5?-1:1)*(.12 + rnd()*.35),
  dash: Array.from({length: 8 + Math.floor(rnd()*14)}, () => [rnd(), .02 + rnd()*.12]), larg: rnd() < .25 ? 3 + rnd()*3 : .8 + rnd()*1.8, ticks: rnd() < .35
}));
const PAINEIS = Array.from({length: 70}, (_, i) => { const y = 1 - (i + .5)/70*2, rr = Math.sqrt(1-y*y), th = i*2.39996; return { p: [Math.cos(th)*rr, y, Math.sin(th)*rr], w: .05 + rnd()*.09, h: .025 + rnd()*.05, f: rnd() }; });
// trilhas de circuito (segmentos em ângulo reto sobre a esfera) e fragmentos de código, como a "aura" do JARVIS
const CIRC = Array.from({length: 150}, () => {
  let la = (rnd()-.5)*Math.PI*.92, lo = rnd()*Math.PI*2; const r = .55 + rnd()*.47, pts = [];
  const sph = (a,b) => [Math.cos(a)*Math.cos(b)*r, Math.sin(a)*r, Math.cos(a)*Math.sin(b)*r];
  pts.push(sph(la,lo)); const n = 2 + Math.floor(rnd()*3);
  for (let k=0;k<n;k++){ const passo = .06 + rnd()*.16; if (k%2 === 0) lo += (rnd()<.5?-1:1)*passo; else la += (rnd()<.5?-1:1)*passo*.7;
    for (let q=1;q<=4;q++) pts.push(sph(la, lo)); }
  return { pts, f: rnd()*6.28, v: .5 + rnd()*2, no: rnd() < .4 };
});
const COD = ['0x3F2A','SYS.47','ANL 77.4','∆ 0.031','JRV-09','1101 0110','CORE//','NODE 12','SYNC','42.7%','R-88','DATA','::7F','LINK OK','00:04:12','Ψ 3.14','MEM 64K','NET ▲','◢ 219','HX-5'];
const GLIFOS = Array.from({length: 34}, (_, i) => { const y = (rnd()*2-1)*.85, rr = Math.sqrt(1-y*y), th = rnd()*6.28, d = 1.02 + rnd()*.22; return { p: [Math.cos(th)*rr*d, y*d, Math.sin(th)*rr*d], t: COD[i % COD.length], f: rnd()*6.28 }; });
let glitchAte = 0, glitchDx = 0;
function drawOuro(C, R, hue, ry, rx, lvl){
  const cy_ = Math.cos(ry), sy = Math.sin(ry), cxr = Math.cos(rx), sxr = Math.sin(rx);
  // falha rápida de vez em quando (como projeção instável)
  if (Date.now() > glitchAte + 2600 && Math.random() < .012) { glitchAte = Date.now() + 110; glitchDx = (Math.random()-.5)*14; }
  const gx = Date.now() < glitchAte ? glitchDx : 0;
  const proj = (x,y,z) => { const x2 = x*cy_ + z*sy, z2 = -x*sy + z*cy_; const y3 = y*cxr - z2*sxr, z3 = y*sxr + z2*cxr; return [C + x2*R + (gx && Math.abs(y3) < .25 ? gx : 0), C + y3*R, z3]; };
  cx.lineCap = 'butt';
  // anéis segmentados (alguns grossos, como faixas)
  for (const a of ANEIS){
    const ang = t*a.v*(1+lvl*1.5), ca = Math.cos(a.tx), sa = Math.sin(a.tx), cz = Math.cos(a.tz), sz = Math.sin(a.tz);
    const pt = u => { let x = Math.cos(u+ang)*a.r, y = 0, z = Math.sin(u+ang)*a.r;
      let y1 = y*ca - z*sa, z1 = y*sa + z*ca; let x1 = x*cz - y1*sz, y2 = x*sz + y1*cz; return proj(x1, y2, z1); };
    for (const [st, len] of a.dash){
      const u0 = st*Math.PI*2, u1 = u0 + len*Math.PI*2, n = Math.max(3, Math.round(len*90));
      let p0 = pt(u0); const path = novoCaminho(); path.moveTo(p0[0], p0[1]); let zs = p0[2];
      for (let k=1;k<=n;k++){ const q = pt(u0 + (u1-u0)*k/n); path.lineTo(q[0], q[1]); zs += q[2]; }
      const d = zs/(n+1);
      cx.strokeStyle = `hsla(${hue},100%,${56 + d*16}%,${(.16 + .6*(d+1)/2)*(.7+lvl*.5)})`;
      cx.lineWidth = a.larg*(1 + (d+1)*.45); cx.stroke(path);
    }
    if (a.ticks){
      cx.lineWidth = 1; const tk = novoCaminho();
      for (let k=0;k<72;k++){ const u = k/72*Math.PI*2; const p1 = pt(u); if (p1[2] < -.2) continue;
        const ex = (p1[0]-C)/R, ey = (p1[1]-C)/R, L = Math.hypot(ex,ey)||1, m = k%6 ? .035 : .07;
        tk.moveTo(p1[0], p1[1]); tk.lineTo(p1[0] + ex/L*m*R, p1[1] + ey/L*m*R); }
      cx.strokeStyle = `hsla(${hue},100%,70%,.55)`; cx.stroke(tk);
    }
  }
  // trilhas de circuito: frente mais forte, com "nós" nas pontas e pulsos de dados correndo
  const fr = novoCaminho(), tr = novoCaminho(), nos = novoCaminho();
  for (const c of CIRC){
    const P = c.pts.map(q => proj(q[0], q[1], q[2])); const z = P[0][2];
    const alvo = z > 0 ? fr : tr; alvo.moveTo(P[0][0], P[0][1]); for (let k=1;k<P.length;k++) alvo.lineTo(P[k][0], P[k][1]);
    if (c.no && z > -.1){ const e = P[P.length-1]; nos.rect(e[0]-2, e[1]-2, 4, 4); }
  }
  cx.lineWidth = 1; cx.strokeStyle = `hsla(${hue},100%,62%,${.18 + lvl*.1})`; cx.stroke(tr);
  cx.lineWidth = 1.4; cx.strokeStyle = `hsla(${hue+4},100%,70%,${.55 + lvl*.3})`; cx.stroke(fr);
  cx.fillStyle = `hsla(${hue+8},100%,78%,.8)`; cx.fill(nos);
  for (const c of CIRC){ if (!c.no) continue; const k = (t*c.v + c.f) % 1, idx = Math.floor(k*(c.pts.length-1)); const q = c.pts[idx]; const P = proj(q[0], q[1], q[2]); if (P[2] < 0) continue;
    cx.fillStyle = `hsla(${hue+10},100%,88%,.9)`; cx.fillRect(P[0]-1.5, P[1]-1.5, 3, 3); }
  // caixas de dados na superfície
  for (const q of PAINEIS){
    const [X,Y,Z] = proj(q.p[0]*.9, q.p[1]*.9, q.p[2]*.9); if (Z < -.1) continue;
    const a = (.15 + .6*Z) * (.6 + .4*Math.sin(t*2 + q.f*9)) * (.7 + lvl*.5);
    const w = q.w*R*(.6+Z*.5), h = q.h*R*(.6+Z*.5);
    cx.strokeStyle = `hsla(${hue+6},100%,70%,${a})`; cx.lineWidth = 1; cx.strokeRect(X-w/2, Y-h/2, w, h);
    if (q.f > .55){ cx.fillStyle = `hsla(${hue+6},100%,65%,${a*.35})`; cx.fillRect(X-w/2+2, Y-h/2+2, (w-4)*q.f, Math.max(1,h-4)); }
  }
  // fragmentos de código flutuando em volta (só os da frente)
  cx.font = `600 ${Math.round(R*.07)}px Consolas, monospace`; cx.textAlign = 'center';
  for (const g of GLIFOS){ const [X,Y,Z] = proj(g.p[0], g.p[1], g.p[2]); if (Z < .05) continue;
    const a = Z * (.35 + .35*Math.sin(t*1.6 + g.f)) * (.8 + lvl*.4); if (a < .05) continue;
    cx.fillStyle = `hsla(${hue+8},100%,72%,${a})`; cx.fillText(g.t, X, Y); }
  // varredura de luz descendo pela esfera
  const sy2 = C - R*1.1 + ((t*.22) % 1) * R*2.2, meia = Math.sqrt(Math.max(0, (R*1.05)**2 - (sy2-C)**2));
  if (meia > 4){ const lg = cx.createLinearGradient(C-meia, 0, C+meia, 0); lg.addColorStop(0,'transparent'); lg.addColorStop(.5,`hsla(${hue+10},100%,80%,${.35+lvl*.2})`); lg.addColorStop(1,'transparent');
    cx.fillStyle = lg; cx.fillRect(C-meia, sy2-1, meia*2, 2); }
}

let ORB_BK = null, orbLast = 0;
let quadroClassico = 0;
function iniciarClassico(){
  if (!quadroClassico && !document.hidden && window.__novaVisivel !== false)
    quadroClassico = requestAnimationFrame(drawOrb);
}
function drawOrb(now = 0){
  quadroClassico = 0;
  if (document.hidden || window.__novaVisivel === false) return;
  if (window.__nucleoNuvem) { orbLast = now; return; }   // núcleo nuvem de pontos (nova-nucleo.js) desenha no lugar
  iniciarClassico();
  if (window.__nucleoNuvem || document.hidden || now - orbLast < 1000 / 30 - 2) return;
  const dtReal = Math.min(.5, Math.max(0, (now - orbLast) / 1000));
  const dtk = Math.min(10, (now - orbLast) / 16.7) || 1; orbLast = now;
  const W = ORB_LOG, H = ORB_LOG, C = W/2, esc = cv.width / ORB_LOG;
  cx.setTransform(esc, 0, 0, esc, 0, 0);
  // decorações em volta (anéis, varredura) andam junto com o núcleo, no mesmo ritmo de quadros
  
  t += 0.016 * dtk;
  const fx = window.orbFx || {charge:0,boost:0};
  const want0 = {idle:.12, listening:.55 + Math.sin(t*9)*.15, thinking:.4 + Math.sin(t*4)*.1, speaking:.7 + Math.sin(t*13)*.25}[state];
  const want = Math.min(1.3, want0 + (window.__vozNivel || 0) * .5 + fx.boost*.5 + fx.charge*.6 + (fx.charge>0 ? Math.sin(t*30)*fx.charge*.15 : 0));
  targetLevel = want; level += (targetLevel - level)*(1 - Math.pow(.92, dtk));
  cx.clearRect(0,0,W,H);

  // cor do núcleo segue o modo (nova-modos.js põe o alvo em __orbHueAlvo); a troca é suave, pelo caminho mais curto no círculo das cores
  if (window.__orbHueAlvo != null) { const a0 = window.__orbHueAtual ?? 30, d = ((window.__orbHueAlvo - a0 + 540) % 360) - 180; window.__orbHueAtual = Math.abs(d) < .3 ? window.__orbHueAlvo : a0 + d * (1 - Math.pow(.93, dtk)); }
  const baseH = window.__orbHueAtual ?? 30;
  const hue0 = OURO() ? (baseH + (state==='thinking' ? -8 : state==='listening' ? 6 : 0)) : (state==='thinking' ? 215 : state==='listening' ? 175 : 192);
  const hue = hue0 - (hue0 + 10) * fx.charge;
  const R = (150 + level*22) * (OURO() ? 1.22 : 1);

  if (OURO()){ const sh = cx.createRadialGradient(C,C,R*.6,C,C,R*1.9); sh.addColorStop(0,'rgba(0,0,0,.55)'); sh.addColorStop(1,'transparent'); cx.fillStyle = sh; cx.fillRect(0,0,W,H); }
  // halo
  const g = cx.createRadialGradient(C,C,R*.2,C,C,W*.5);
  g.addColorStop(0,`hsla(${hue},100%,70%,${.30+level*.25})`);
  g.addColorStop(.35,`hsla(${hue},100%,55%,${.10+level*.08})`);
  g.addColorStop(1,'transparent');
  cx.fillStyle=g; cx.fillRect(0,0,W,H);

  // anéis externos finos
  cx.lineWidth = 1.5;
  cx.strokeStyle = `hsla(${hue},100%,80%,.22)`; cx.beginPath(); cx.arc(C,C,R*1.75,0,7); cx.stroke();
  for (let r=0;r<2;r++){
    const RR = R*1.45 + r*26, rot = t*(r?-.25:.18)*(1+level);
    cx.strokeStyle = `hsla(${hue},100%,75%,${.35 - r*.12})`;
    for (let s=0;s<4;s++){ const a0 = rot + s*Math.PI/2; cx.beginPath(); cx.arc(C,C,RR,a0,a0+.7+.25*Math.sin(t+s)); cx.stroke(); }
  }

  // filamentos de plasma
  const ry = t*.35, rx = .45 + Math.sin(t*.2)*.15;
  const cy_ = Math.cos(ry), sy = Math.sin(ry), cxr = Math.cos(rx), sxr = Math.sin(rx);
  cx.globalCompositeOperation = 'lighter';
  cx.lineCap = 'round';
  // agrupa os segmentos por profundidade: poucos traços por quadro em vez de ~2 mil (bem mais leve)
  const NB = 6, bk = ORB_BK || (ORB_BK = []);
  for (let b=0;b<NB;b++) bk[b] = novoCaminho();
  for (const f of FIL){
    let px = 0, py = 0, pz = 0;
    for (let i=0;i<=SEG;i++){
      const u = i/SEG*Math.PI*2;
      const wob = 1 + Math.sin(u*f.k + t*f.w*(1+level*2) + f.ph) * f.amp * (1 + level*2.2) + Math.sin(u*7 - t*3 + f.ph)*.02*level;
      let x = (Math.cos(u)*f.e1[0] + Math.sin(u)*f.e2[0])*wob, y = (Math.cos(u)*f.e1[1] + Math.sin(u)*f.e2[1])*wob, z = (Math.cos(u)*f.e1[2] + Math.sin(u)*f.e2[2])*wob;
      const x2 = x*cy_ + z*sy, z2 = -x*sy + z*cy_;           // rotY
      const y3 = y*cxr - z2*sxr, z3 = y*sxr + z2*cxr;        // rotX
      const X = C + x2*R, Y = C + y3*R;
      if (i){
        const depth = (z3 + pz)/2;                           // -1 (fundo) .. 1 (frente)
        const b = Math.min(NB-1, Math.max(0, Math.floor((depth+1)/2*NB)));
        bk[b].moveTo(px,py); bk[b].lineTo(X,Y);
      }
      px = X; py = Y; pz = z3;
    }
  }
  const fil = OURO() ? .3 : 1;   // no dourado os filamentos ficam mais discretos e os anéis aparecem
  for (let b=0;b<NB;b++){
    const depth = (b+.5)/NB*2-1;
    cx.strokeStyle = `hsla(${hue},100%,${62 + depth*14}%,${(.10 + .5*(depth+1)/2) * (.6 + level*.6) * fil})`;
    cx.lineWidth = 1.1 + (depth+1)*.9;
    cx.stroke(bk[b]);
  }
  if (OURO()) drawOuro(C, R, hue, ry, rx, level);
  // raios elétricos quando fala/carrega
  const arcs = Math.round(level*4 + fx.charge*6);
  for (let k=0;k<arcs;k++){
    if (Math.random() < .5) continue;
    let a = Math.random()*Math.PI*2, r = 0, x = C, y = C;
    cx.strokeStyle = `hsla(${hue},100%,88%,${.35+Math.random()*.4})`; cx.lineWidth = 1.2;
    cx.beginPath(); cx.moveTo(x,y);
    while (r < R*1.02){ r += 12 + Math.random()*16; a += (Math.random()-.5)*.6; x = C + Math.cos(a)*r; y = C + Math.sin(a)*r; cx.lineTo(x,y); }
    cx.stroke();
  }
  // núcleo
  const cg = cx.createRadialGradient(C,C,0,C,C,R*.75);
  cg.addColorStop(0,`hsla(${hue},100%,97%,${.85+level*.15})`);
  cg.addColorStop(.25,`hsla(${hue},100%,75%,${.45+level*.2})`);
  cg.addColorStop(1,'transparent');
  cx.fillStyle = cg; cx.beginPath(); cx.arc(C,C,R*.75,0,7); cx.fill();
  cx.globalCompositeOperation = 'source-over';
  if (cx.novaFlush) cx.novaFlush();
}
window.novaRetomarClassico = () => { if (!window.__nucleoNuvem) iniciarClassico(); };
addEventListener('nova-visivel', window.novaRetomarClassico);
document.addEventListener('visibilitychange', window.novaRetomarClassico);
iniciarClassico();
})();
