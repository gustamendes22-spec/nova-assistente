/* NOVA · robozinho com expressões (usado no entalhe e no modo imersivo).
   Mascot.create(canvas, {cor}) → { set(expr), level(0..1), cor(hex), expr } */
(function () {
  const EXPRS = ['repouso', 'ouvindo', 'pensando', 'falando', 'feliz', 'rindo', 'carinho', 'descolado', 'surpreso', 'bravo', 'chorando', 'dormindo', 'conseguiu'];
  function create(cv, opts = {}) {
    const g = cv.getContext('2d');
    let cor = opts.cor || '#38d6ff', expr = 'repouso', lvl = 0, lvlS = 0, t = 0, blink = 0, nextBlink = 2, look = { x: 0, y: 0 }, lookT = { x: 0, y: 0 }, nextLook = 3;
    let since = performance.now(), fly = null, flyNext = 25 + Math.random() * 30, last = performance.now();
    const api = {
      get expr() { return expr; },
      set(e) { if (!EXPRS.includes(e) || e === expr) return; expr = e; since = performance.now(); },
      level(v) { lvl = Math.max(0, Math.min(1, +v || 0)); },
      cor(c) { if (c) cor = c; },
      EXPRS,
    };
    function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function heart(x, y, s) { g.beginPath(); g.moveTo(x, y + s * .35); g.bezierCurveTo(x - s, y - s * .4, x - s * .35, y - s, x, y - s * .35); g.bezierCurveTo(x + s * .35, y - s, x + s, y - s * .4, x, y + s * .35); g.fill(); }
    function star(x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } g.closePath(); g.fill(); }
    function frame(now) {
      // pausa escondido/fora da tela e limita a ~30 quadros/s
      const parado = (window.novaAnimar && !window.novaAnimar()) || !cv.isConnected || cv.getClientRects().length === 0;
      if (parado || now - last < (typeof opts.intervalo === 'function' ? opts.intervalo(expr) : (opts.intervalo || 32))) { if (parado) last = now; return requestAnimationFrame(frame); }
      const dt = Math.min(.2, (now - last) / 1000); last = now; t += dt;   // até 0,2 s: em poucos quadros/s o movimento segue na velocidade real
      const W = cv.width, H = cv.height, S = Math.min(W, H);
      g.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2 + S * .04;
      const age = (now - since) / 1000;
      lvlS += (lvl - lvlS) * .25;
      // olhar e piscar
      if (expr === 'repouso') {
        if ((nextLook -= dt) < 0) { nextLook = 2 + Math.random() * 4; lookT = Math.random() < .4 ? { x: 0, y: 0 } : { x: (Math.random() - .5) * 2, y: (Math.random() - .5) * 1.2 }; }
        if ((flyNext -= dt) < 0 && !fly) { fly = { a: Math.random() * 6, life: 6 }; flyNext = 40 + Math.random() * 40; }
      } else lookT = expr === 'pensando' ? { x: .8, y: -.9 } : { x: 0, y: 0 };
      if (fly) { fly.a += dt * 3.2; fly.life -= dt; const fx = Math.cos(fly.a) * .9 + Math.sin(fly.a * 2.3) * .3, fy = Math.sin(fly.a * 1.7) * .6; lookT = { x: fx, y: fy }; if (fly.life < 0 || expr !== 'repouso') fly = null; }
      look.x += (lookT.x - look.x) * .15; look.y += (lookT.y - look.y) * .15;
      if ((nextBlink -= dt) < 0) { blink = 1; nextBlink = 2.5 + Math.random() * 3.5; }
      blink = Math.max(0, blink - dt * 7);
      const bounce = expr === 'rindo' ? Math.abs(Math.sin(t * 12)) * S * .04 : expr === 'feliz' || expr === 'conseguiu' ? Math.abs(Math.sin(t * 5)) * S * .02 : Math.sin(t * 1.6) * S * .008;
      const hy = cy - bounce;

      // antena
      g.strokeStyle = cor; g.lineWidth = S * .025; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx, hy - S * .3); g.lineTo(cx, hy - S * .4); g.stroke();
      const glow = expr === 'ouvindo' ? .6 + .4 * Math.sin(t * 8) : expr === 'falando' ? .4 + lvlS * .6 : .5;
      g.fillStyle = cor; g.shadowColor = cor; g.shadowBlur = S * .15 * glow; g.globalAlpha = .5 + glow * .5;
      g.beginPath(); g.arc(cx, hy - S * .43, S * .045, 0, 7); g.fill(); g.globalAlpha = 1; g.shadowBlur = 0;
      // cabeça
      const hw = S * .78, hh = S * .58;
      rr(cx - hw / 2, hy - hh / 2, hw, hh, S * .17);
      g.fillStyle = '#0b0f14'; g.fill();
      g.lineWidth = S * .03; g.strokeStyle = cor; g.shadowColor = cor; g.shadowBlur = S * .12; g.stroke(); g.shadowBlur = 0;
      // orelhas
      g.fillStyle = cor; rr(cx - hw / 2 - S * .05, hy - S * .07, S * .05, S * .14, S * .02); g.fill(); rr(cx + hw / 2, hy - S * .07, S * .05, S * .14, S * .02); g.fill();

      // olhos
      const ex = S * .17, ey = hy - S * .03, ew = S * .13, eh = S * .17;
      const ox = look.x * S * .05, oy = look.y * S * .04;
      g.fillStyle = cor; g.strokeStyle = cor; g.shadowColor = cor; g.shadowBlur = S * .08;
      const eyes = [cx - ex + ox, cx + ex + ox];
      const E = expr;
      if (E === 'dormindo') {
        g.lineWidth = S * .03; eyes.forEach(x => { g.beginPath(); g.moveTo(x - ew / 2, ey + oy); g.lineTo(x + ew / 2, ey + oy); g.stroke(); });
        g.shadowBlur = 0; g.font = `bold ${S * .16}px system-ui`; g.globalAlpha = .9;
        const z = (t * .6) % 1; g.fillText('z', cx + hw * .42, hy - hh * .4 - z * S * .2); g.globalAlpha = 1 - z; g.font = `bold ${S * .11}px system-ui`; g.fillText('z', cx + hw * .56, hy - hh * .62 - z * S * .15); g.globalAlpha = 1;
      } else if (E === 'feliz' || E === 'rindo') {
        g.lineWidth = S * .035; eyes.forEach(x => { g.beginPath(); g.arc(x, ey + eh * .15, ew * .55, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); });
      } else if (E === 'carinho') {
        eyes.forEach(x => heart(x, ey, ew * .75 * (1 + Math.sin(t * 6) * .08)));
      } else if (E === 'conseguiu') {
        eyes.forEach(x => star(x, ey, ew * .7 * (1 + Math.sin(t * 8) * .1)));
      } else if (E === 'descolado') {
        g.shadowBlur = 0; g.fillStyle = '#111'; g.strokeStyle = cor; g.lineWidth = S * .02;
        eyes.forEach(x => { rr(x - ew * .85, ey - eh * .35, ew * 1.7, eh * .75, S * .04); g.fill(); g.stroke(); });
        g.beginPath(); g.moveTo(eyes[0] + ew * .85, ey - eh * .1); g.lineTo(eyes[1] - ew * .85, ey - eh * .1); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.35)'; eyes.forEach(x => { g.fillRect(x - ew * .5, ey - eh * .25, ew * .25, eh * .12); });
      } else if (E === 'surpreso') {
        eyes.forEach(x => { g.beginPath(); g.arc(x, ey + oy, ew * .62, 0, 7); g.fill(); });
        g.shadowBlur = 0; g.fillStyle = '#0b0f14'; eyes.forEach(x => { g.beginPath(); g.arc(x, ey + oy, ew * .28, 0, 7); g.fill(); });
      } else {
        let h = eh * (1 - blink * .9);
        if (E === 'ouvindo') h *= 1.15;
        if (E === 'pensando') h *= .8;
        eyes.forEach(x => { rr(x - ew / 2, ey + oy - h / 2, ew, Math.max(S * .012, h), Math.min(ew, h) * .45); g.fill(); });
        if (E === 'bravo') { g.shadowBlur = 0; g.fillStyle = '#0b0f14'; g.beginPath(); g.moveTo(eyes[0] - ew, ey - eh * .7); g.lineTo(eyes[0] + ew * .7, ey - eh * .05); g.lineTo(eyes[0] + ew, ey - eh * .7); g.fill(); g.beginPath(); g.moveTo(eyes[1] + ew, ey - eh * .7); g.lineTo(eyes[1] - ew * .7, ey - eh * .05); g.lineTo(eyes[1] - ew, ey - eh * .7); g.fill(); }
        if (E === 'chorando') { g.shadowBlur = 0; g.fillStyle = '#6fc3ff'; const d = (t * 1.2) % 1; eyes.forEach(x => { g.globalAlpha = 1 - d; g.beginPath(); g.ellipse(x + ew * .3, ey + eh * .6 + d * S * .18, S * .025, S * .04, 0, 0, 7); g.fill(); }); g.globalAlpha = 1; }
      }
      g.shadowBlur = 0;
      // boca
      const my = hy + S * .15;
      g.strokeStyle = cor; g.fillStyle = cor; g.lineWidth = S * .025;
      if (E === 'falando') { const mh = S * (.02 + lvlS * .09 + Math.abs(Math.sin(t * 18)) * .03 * (lvlS > .05)); rr(cx - S * .09, my - mh / 2, S * .18, mh, mh / 2); g.fill(); }
      else if (E === 'rindo') { g.beginPath(); g.arc(cx, my - S * .02, S * .09, 0, Math.PI); g.fill(); }
      else if (E === 'feliz' || E === 'conseguiu' || E === 'carinho' || E === 'descolado') { g.beginPath(); g.arc(cx, my - S * .04, S * .08, Math.PI * .2, Math.PI * .8); g.stroke(); }
      else if (E === 'surpreso') { g.beginPath(); g.arc(cx, my, S * .04, 0, 7); g.stroke(); }
      else if (E === 'chorando' || E === 'bravo') { g.beginPath(); g.arc(cx, my + S * .06, S * .07, Math.PI * 1.2, Math.PI * 1.8); g.stroke(); }
      else if (E === 'pensando') { for (let i = 0; i < 3; i++) { g.globalAlpha = .3 + .7 * ((Math.sin(t * 6 - i) + 1) / 2); g.beginPath(); g.arc(cx - S * .06 + i * S * .06, my, S * .018, 0, 7); g.fill(); } g.globalAlpha = 1; }
      else if (E !== 'dormindo') { g.beginPath(); g.moveTo(cx - S * .05, my); g.lineTo(cx + S * .05, my); g.stroke(); }
      // mosquinha
      if (fly) { const fx = cx + Math.cos(fly.a) * S * .55, fy = hy - S * .1 + Math.sin(fly.a * 1.7) * S * .3; g.fillStyle = '#ddd'; g.beginPath(); g.arc(fx, fy, S * .018, 0, 7); g.fill(); g.globalAlpha = .5; g.beginPath(); g.ellipse(fx - S * .015, fy - S * .02, S * .015, S * .008, -.5 + Math.sin(t * 60) * .4, 0, 7); g.fill(); g.globalAlpha = 1; }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    return api;
  }
  window.Mascot = { create };
})();
