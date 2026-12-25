/* NOVA — no tema do cavalo, o robô do topo mostra o cavalo da marca no lugar do rostinho. Mesma interface do mascot.js
   (set, level, cor), então o resto do robô não muda. O estado aparece na luz: ouvindo, ela corre pelo desenho; pensando,
   vai e volta; falando, acompanha a voz; dormindo, fica fraca. Parado, desenha uma vez e para (não gasta processador). */
(function () {
  if (!window.Mascot || !window.NovaCavalo) return;
  const antigo = Mascot.create, LUZ = {}, VB = [244.5, 217];
  const luz = async n => { LUZ[n] ||= fetch(n).then(r => r.text()).then(t => new Path2D((t.match(/ d="([^"]+)"/) || [])[1] || '')).catch(() => null); return LUZ[n]; };
  Mascot.create = function (cv, op = {}) {
    if (!NovaCavalo.ligado) return antigo(cv, op);
    const g = cv.getContext('2d'), P = { d: null }; let expr = 'repouso', nivel = 0, sv = 0, t0 = performance.now(), ult = 0, laco = 0;
    luz(cv.width <= 100 ? 'cavalo-luz-pequeno.svg' : 'cavalo-luz.svg').then(d => { P.d = d; pede(); });
    const VIVO = /^(ouvindo|pensando|falando|surpreso|bravo)$/;
    function desenha(t) {
      const W = cv.width, H = cv.height; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); if (!P.d) return;
      const e = Math.min(W / VB[0], H / VB[1]) * .98, x = (W - VB[0] * e) / 2, y = (H - VB[1] * e) / 2; sv += (nivel - sv) * .3;
      const base = expr === 'dormindo' ? .45 : expr === 'ouvindo' || expr === 'pensando' ? .38 : expr === 'falando' ? .5 + .5 * Math.min(1, sv * 1.4) : expr === 'surpreso' || expr === 'bravo' ? (Math.floor(t * 3) % 2 ? 1 : .35) : 1;
      g.setTransform(e, 0, 0, e, x, y); g.fillStyle = `rgba(255,255,255,${base})`; g.fill(P.d);
      if (expr === 'ouvindo' || expr === 'pensando') { const k = expr === 'ouvindo' ? (t % 1.5) / 1.5 : .5 + .5 * Math.sin(t * 4.2), c = VB[0] * (1.25 - 1.5 * k), l = 70, f = g.createLinearGradient(c - l, 0, c + l, 30); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(.5, '#fff'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fill(P.d); }
    }
    function quadro(a) { laco = 0; const pausa = typeof op.intervalo === 'function' ? op.intervalo(expr) : op.intervalo || 32; if (cv.isConnected && cv.getClientRects().length && !(window.novaAnimar && !window.novaAnimar()) && a - ult >= pausa) { ult = a; desenha((a - t0) / 1000); } if (VIVO.test(expr)) pede(); }
    const pede = () => { laco ||= requestAnimationFrame(quadro); };
    // escondido e mostrado de novo (abrir o painel): o canvas guarda o desenho, mas o primeiro pode ter sido pulado
    setInterval(() => { if (!VIVO.test(expr)) { ult = 0; pede(); } }, 2000);
    return { get expr() { return expr; }, set(e) { if (e === expr) return; expr = e; t0 = performance.now(); ult = 0; pede(); }, level(v) { nivel = Math.max(0, Math.min(1, +v || 0)); }, cor() {} };
  };
})();
