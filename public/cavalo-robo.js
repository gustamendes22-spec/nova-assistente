/* NOVA — no tema do cavalo, o robô do topo é o cavalo da marca, no lugar do rostinho. Mesma interface do mascot.js
   (set, level, cor), então o resto do robô não muda. O estado aparece na luz:
     parado    aceso; de tempos em tempos a luz corre uma vez pela crina
     ouvindo   a luz corre do focinho para a crina, sem parar
     pensando  a luz vai e volta
     falando   acompanha a voz
     dormindo  fica fraco
   Se o tema mudar com o robô já aberto, o rostinho dá lugar ao cavalo na hora (evento "nova-cavalo"). */
(function () {
  if (!window.Mascot || !window.NovaCavalo) return;
  const rostinho = Mascot.create, LUZ = {}, VB = [244.5, 217], BRILHO = 1500, DESCANSO = 11000;
  const luz = n => LUZ[n] ||= fetch(n).then(r => r.text()).then(t => new Path2D((t.match(/ d="([^"]+)"/) || [])[1] || '')).catch(() => null);
  function cavalo(cv, op) {
    const g = cv.getContext('2d'), mini = cv.width <= 60;   // na pílula (26 px) o traço fino some: ali é o mesmo cavalo, cheio
    let d = null, cheio = null, expr = 'repouso', nivel = 0, sv = 0, t0 = performance.now(), ult = 0, laco = 0, brilho = 0;
    luz(mini ? 'cavalo-cheio.svg' : cv.width <= 100 ? 'cavalo-luz-pequeno.svg' : 'cavalo-luz.svg').then(x => { d = x; pede(); });
    if (op.cheio) luz('cavalo-cheio.svg').then(x => { cheio = x; ult = 0; pede(); });
    const VIVO = /^(ouvindo|pensando|falando|surpreso|bravo)$/, anda = () => VIVO.test(expr) || performance.now() - brilho < BRILHO;
    const faixa = (k, cor) => { const c = VB[0] * (1.3 - 1.6 * k), l = 62, f = g.createLinearGradient(c - l, 0, c + l, 30); f.addColorStop(0, cor(0)); f.addColorStop(.5, cor(1)); f.addColorStop(1, cor(0)); return f; };
    function desenha(a) {
      const W = cv.width, H = cv.height, t = (a - t0) / 1000; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); const D = cheio && op.cheio() ? cheio : d; if (!D) return;
      const e = Math.min(W / VB[0], H / VB[1]) * .98; sv += (nivel - sv) * .3;
      const base = expr === 'dormindo' ? .5 : /^(ouvindo|pensando)$/.test(expr) ? .42 : expr === 'falando' ? .55 + .45 * Math.min(1, sv * 1.4) : /^(surpreso|bravo)$/.test(expr) ? (Math.floor(t * 3) % 2 ? 1 : .4) : 1;
      g.setTransform(e, 0, 0, e, (W - VB[0] * e) / 2, (H - VB[1] * e) / 2); g.fillStyle = `rgba(255,255,255,${base})`; g.fill(D, 'evenodd');
      if (/^(ouvindo|pensando)$/.test(expr)) { g.fillStyle = faixa(expr === 'ouvindo' ? (t % 1.5) / 1.5 : .5 + .5 * Math.sin(t * 4.2), v => `rgba(255,255,255,${v})`); g.fill(D, 'evenodd'); }
      else if (a - brilho < BRILHO) { g.globalCompositeOperation = 'destination-out'; g.fillStyle = faixa((a - brilho) / BRILHO, v => `rgba(0,0,0,${v * .62})`); g.fill(D, 'evenodd'); g.globalCompositeOperation = 'source-over'; }   // uma sombra passa: a luz "anda" no branco
    }
    const naTela = () => cv.isConnected && cv.getClientRects().length && !(window.novaAnimar && !window.novaAnimar());
    function quadro(a) { laco = 0; const pausa = VIVO.test(expr) ? (typeof op.intervalo === 'function' ? op.intervalo(expr) : op.intervalo || 32) : 32; if (naTela() && a - ult >= pausa) { ult = a; desenha(a); } if (anda()) pede(); else if (naTela() && ult !== a) pede(); }
    const pede = () => { laco ||= requestAnimationFrame(quadro); };
    const conta = setInterval(() => { if (!cv.isConnected) return clearInterval(conta); if (naTela() && !VIVO.test(expr) && expr !== 'dormindo') { brilho = performance.now(); } ult = 0; pede(); }, DESCANSO);
    new ResizeObserver(() => { ult = 0; pede(); }).observe(cv);   // apareceu (pílula, painel): desenha
    return { get expr() { return expr; }, set(e) { if (e === expr) return; expr = e; t0 = performance.now(); ult = 0; pede(); }, level(v) { nivel = Math.max(0, Math.min(1, +v || 0)); }, cor() {}, EXPRS: [] };
  }
  Mascot.create = function (cv, op = {}) {
    if (NovaCavalo.ligado) return cavalo(cv, op);
    // aberto ainda no tema antigo: começa com o rostinho e troca se o tema virar
    let m = rostinho(cv, op), e = 'repouso';
    addEventListener('nova-cavalo', () => { const novo = cv.cloneNode(); cv.replaceWith(novo); m = cavalo(novo, op); m.set(e); }, { once: true });
    return { get expr() { return m.expr; }, set(x) { e = x; m.set(x); }, level: v => m.level(v), cor: c => m.cor(c), EXPRS: m.EXPRS };
  };
})();
