/* NOVA — ENTRADA CINEMATOGRÁFICA com a interface de verdade.
   Desde a v3.15 a abertura é a do nova-cine.js; esta entrada (íris) ficou de reserva para quando não há WebGL.
   Depois da sequência de inicialização (ou ao abrir, se ela estiver desligada): risco de luz → título N.O.V.A →
   íris abrindo a partir do núcleo → o núcleo acende → barra de cima, painéis (em 3D), legenda e botões entram em cena →
   as faixas de cinema recolhem → uma varredura de luz passa pela tela. Não muda nenhum elemento da interface: só
   anima os que já existem (Web Animations) e some no fim. Clique ou Esc pula. cfg.entrada = 'sempre' | 'off'. */
(function () {
  if (typeof cfg === 'undefined') return;
  if (cfg.entrada === undefined) cfg.entrada = 'sempre';
  const D = document, $q = s => D.querySelector(s);
  const reduz = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };

  const css = D.createElement('style');
  css.textContent = `
  #novaEntrada{position:fixed;inset:0;z-index:99998;overflow:hidden;cursor:pointer}
  #novaEntrada .iris{position:absolute;inset:0;width:100%;height:100%;display:block}
  #novaEntrada .clarao{position:fixed;width:60vmin;height:60vmin;margin:-30vmin 0 0 -30vmin;border-radius:50%;opacity:0;z-index:1;pointer-events:none;will-change:transform,opacity;
    background:radial-gradient(circle,rgba(255,255,255,.9),rgba(var(--c56-214-255),.45) 30%,transparent 68%)}
  #novaEntrada .risco{position:absolute;left:0;right:0;top:46%;height:2px;margin-top:-1px;transform:scaleX(0);
    background:linear-gradient(90deg,transparent,rgb(var(--c159-220-240)),#fff,rgb(var(--c159-220-240)),transparent);box-shadow:0 0 24px 4px rgba(var(--c56-214-255),.6)}
  #novaEntrada .titulo{position:absolute;left:0;right:0;top:46%;transform:translateY(-50%);text-align:center;opacity:0;
    font-size:clamp(40px,7vw,120px);font-weight:700;line-height:1;letter-spacing:.9em;padding-left:.9em;color:#effcff;text-shadow:0 0 30px rgba(var(--c56-214-255),.9);will-change:transform,opacity}
  #novaEntrada .sub{position:absolute;left:0;right:0;top:calc(46% + clamp(40px,5vw,90px));text-align:center;opacity:0;
    font:500 13px/1 Consolas,'Cascadia Mono',monospace;letter-spacing:.6em;color:rgb(var(--c56-214-255))}
  #novaEntrada .barra{position:absolute;left:0;right:0;height:11vh;background:#000;z-index:3;will-change:transform}
  #novaEntrada .barra.c{top:0} #novaEntrada .barra.b{bottom:0}
  #novaEntrada .varre{position:absolute;left:0;right:0;height:22vh;top:-24vh;z-index:2;pointer-events:none;will-change:transform;
    background:linear-gradient(transparent,rgba(var(--c56-214-255),.14),rgba(255,255,255,.08),transparent)}
  #novaEntrada .pular{position:absolute;right:28px;bottom:calc(11vh + 14px);z-index:4;font:11px Consolas,monospace;letter-spacing:.25em;color:rgba(var(--c159-220-240),.6)}`;
  D.head.appendChild(css);

  const cineNova = () => !!(window.novaBoot && window.novaCine && window.novaCine.disponivel());
  let rodando = false, ultima = 0, anims = [], timers = [], ov = null;
  const ESP = { ease: 'cubic-bezier(.16,.84,.24,1)', back: 'cubic-bezier(.3,1.4,.4,1)' };
  const anima = (el, quadros, o) => { if (!el || !el.animate) return null; try { const a = el.animate(quadros, { fill: 'backwards', easing: ESP.ease, ...o }); anims.push(a); return a; } catch (_) { return null; } };
  const depois = (ms, fn) => timers.push(setTimeout(fn, ms));
  // elementos da interface que vão se mexer ganham camada própria só durante a entrada (sem isso cada quadro redesenha a tela)
  let promovidos = [];
  const promover = el => { if (el && !promovidos.includes(el)) { el.style.willChange = 'transform, opacity'; promovidos.push(el); } return el; };
  /* íris: canvas em resolução baixa (a borda é suave de propósito), um preenchimento por quadro.
     Antes era uma sombra de 220vmax mudando de tamanho: a tela inteira era refeita a cada quadro. */
  let rafIris = 0;
  function iris(cv, atraso, dur) {
    const esc = 0.4, ctx = cv.getContext('2d', { alpha: true });
    const W = cv.width = Math.max(64, Math.round(innerWidth * esc)), H = cv.height = Math.max(64, Math.round(innerHeight * esc));
    const cx = W / 2, cy = H * 0.46, vmin = Math.min(W, H) / 100, fim = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 30 * esc;
    const cor = (getComputedStyle(D.documentElement).getPropertyValue('--c56-214-255') || '56,214,255').trim() || '56,214,255';
    const bez = t => { // cubic-bezier(.6,0,.2,1), aproximado
      let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2, x = 3 * (1 - m) * (1 - m) * m * .6 + 3 * (1 - m) * m * m * .2 + m * m * m; if (x < t) a = m; else b = m; }
      const m = (a + b) / 2; return 3 * (1 - m) * m * m + m * m * m; };
    const raio = p => p < .35 ? 17 * vmin * bez(p / .35) : 17 * vmin + (fim - 17 * vmin) * bez((p - .35) / .65);
    const t0 = performance.now() + atraso;
    const quadro = agora => {
      const p = Math.min(1, Math.max(0, (agora - t0) / dur)), r = raio(p);
      ctx.clearRect(0, 0, W, H);
      if (r < fim) {
        const anel = Math.max(6, 18 * esc);
        const g = ctx.createRadialGradient(cx, cy, Math.max(0, r - anel), cx, cy, r + 1);
        g.addColorStop(0, `rgba(${cor},0)`); g.addColorStop(.85, `rgba(${cor},.45)`); g.addColorStop(1, '#000');
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, r, 0, Math.PI * 2, true); ctx.fill('evenodd');
        if (r > 0.5) { ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r + 1, 0, Math.PI * 2); ctx.fill(); }
      }
      if (p < 1) rafIris = requestAnimationFrame(quadro); else cv.remove();
    };
    quadro(performance.now());
  }

  // som sintetizado (sem arquivos): risco, estrondo grave ao abrir a íris e um acorde no fim
  let actx = null;
  function som(tipo) {
    if (cfg.bootSom === false) return;
    try {
      actx = actx || new AudioContext(); const t = actx.currentTime, g = actx.createGain(); g.connect(actx.destination);
      if (tipo === 'risco') {   // chiado subindo
        const n = actx.createBufferSource(), b = actx.createBuffer(1, actx.sampleRate * 0.6, actx.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
        const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(5000, t + 0.5); f.Q.value = 3;
        n.buffer = b; n.connect(f); f.connect(g); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); n.start(t);
      } else if (tipo === 'grave') {
        const o = actx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(38, t + 1.2);
        o.connect(g); g.gain.setValueAtTime(0.22, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4); o.start(t); o.stop(t + 1.5);
      } else {   // acorde
        for (const [fr, at] of [[523.25, 0], [783.99, 0.06], [1046.5, 0.12]]) {
          const o = actx.createOscillator(), gg = actx.createGain(); o.type = 'triangle'; o.frequency.value = fr; o.connect(gg); gg.connect(actx.destination);
          gg.gain.setValueAtTime(0.0001, t + at); gg.gain.exponentialRampToValueAtTime(0.035, t + at + 0.04); gg.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.4); o.start(t + at); o.stop(t + at + 1.5);
        }
      }
    } catch (_) {}
  }

  function terminar() {
    timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(rafIris);
    promovidos.forEach(el => { el.style.willChange = ''; }); promovidos = [];
    anims.forEach(a => { try { a.finish(); } catch (_) {} }); anims = [];
    if (ov) { const o = ov; ov = null; o.animate ? o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250 }).onfinish = () => o.remove() : o.remove(); }
    rodando = false;
  }

  function calmo(fn) {
    const t0 = performance.now(); let ult = t0, bons = 0;
    const q = agora => { bons = agora - ult < 22 ? bons + 1 : 0; ult = agora;
      if (!ov) return; if (bons >= 4 || agora - t0 > 1200) fn(); else requestAnimationFrame(q); };   // pulou (Esc/clique): para
    requestAnimationFrame(q);
  }
  function entrada(forcar) {
    if (rodando) return;
    if (!forcar && (cfg.entrada === 'off' || reduz())) return;
    if (!forcar && Date.now() - ultima < 20000) return;
    if (cineNova()) { if (forcar) window.novaBoot('completa'); return; }   // a abertura nova já faz a entrada; sozinha, quem decide é o nova-boot.js
    rodando = true; ultima = Date.now(); anims = []; timers = [];
    ov = D.createElement('div'); ov.id = 'novaEntrada'; ov.title = 'Clique ou Esc para pular';
    const nome = (cfg.name || 'Nova').toUpperCase().split('').join('.');
    ov.innerHTML = `<canvas class="iris"></canvas><div class="clarao"></div><div class="risco"></div><div class="titulo">${nome.replace(/[<>&]/g, '')}</div><div class="sub">ASSISTENTE PESSOAL · ONLINE</div><div class="barra c"></div><div class="barra b"></div><div class="varre"></div><div class="pular">CLIQUE OU ESC PARA PULAR</div>`;
    D.body.appendChild(ov);
    ov.addEventListener('mousedown', e => { e.preventDefault(); terminar(); });
    const [cvIris, clarao, risco, titulo, sub, bc, bb, varre] = ['.iris', '.clarao', '.risco', '.titulo', '.sub', '.barra.c', '.barra.b', '.varre'].map(s => ov.querySelector(s));

    // espera a NOVA terminar de carregar (clima, notícias, núcleo em 3D) antes de animar: a tela fica preta enquanto isso.
    // Começa quando 4 quadros seguidos saem rápidos, ou em no máximo 1,2 s.
    ov.style.background = '#000';
    calmo(() => { if (!ov) return; ov.style.background = '';
      // 1) risco de luz e título
      som('risco');
      anima(risco, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: .55 }, { transform: 'scaleX(1)', opacity: 0 }], { duration: 900 });
      anima(titulo, [{ opacity: 0, transform: 'translateY(-50%) scale(1.35,1.1)' }, { opacity: 1, transform: 'translateY(-50%) scale(1)', offset: .4 }, { opacity: 1, offset: .75 }, { opacity: 0, transform: 'translateY(-50%) scale(.9)' }], { duration: 1700, delay: 150, fill: 'both' });
      anima(sub, [{ opacity: 0 }, { opacity: .9, offset: .35 }, { opacity: .9, offset: .7 }, { opacity: 0 }], { duration: 1500, delay: 350, fill: 'both' });

      // 2) íris abrindo a partir do núcleo
      depois(1050, () => som('grave'));
      iris(cvIris, 1000, 1500);

      // 3) a interface de verdade entra em cena
      const orb = $q('#orbbox');
      // núcleo: só escala e transparência (o desfoque por cima do WebGL era o mais pesado); o brilho é um clarão à parte
      anima(promover(orb), [{ opacity: 0, transform: 'scale(.15)' }, { opacity: 1, transform: 'scale(1.07)', offset: .6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 1500, delay: 1050 });
      if (orb) { const rc = orb.getBoundingClientRect(); clarao.style.left = (rc.left + rc.width / 2) + 'px'; clarao.style.top = (rc.top + rc.height / 2) + 'px'; }
      else { clarao.style.left = '50%'; clarao.style.top = '46%'; }
      anima(clarao, [{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'scale(1)', offset: .3 }, { opacity: 0, transform: 'scale(1.6)' }], { duration: 1300, delay: 1100, fill: 'both' });
      anima(promover($q('.core > .top')), [{ opacity: 0, transform: 'translateY(-70px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: 1700 });
      anima(promover($q('#brandName')), [{ transform: 'scaleX(1.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 1100, delay: 1750 });
      anima(promover($q('#pWeather')), [{ opacity: 0, transform: 'perspective(900px) translateX(-140px) rotateY(48deg)' }, { opacity: 1, transform: 'perspective(900px)' }], { duration: 1000, delay: 1900, easing: ESP.back });
      anima(promover($q('#pFeed')), [{ opacity: 0, transform: 'perspective(900px) translateX(140px) rotateY(-48deg)' }, { opacity: 1, transform: 'perspective(900px)' }], { duration: 1000, delay: 2000, easing: ESP.back });
      [['#status', 2150], ['.deckwrap', 2250], ['.core .caption', 2350], ['.controls.dock', 2450]].forEach(([s, d]) =>
        anima(promover($q(s)), [{ opacity: 0, transform: 'translateY(46px)' }, { opacity: 1, transform: 'none' }], { duration: 750, delay: d }));
      anima(promover($q('#drawer')), [{ opacity: 0, transform: 'translateX(80px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 2300 });

      // 4) faixas de cinema recolhem, varredura de luz, acorde
      anima(bc, [{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: 900, delay: 2700, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'both' });
      anima(bb, [{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 900, delay: 2700, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'both' });
      anima(varre, [{ transform: 'none' }, { transform: 'translateY(128vh)' }], { duration: 1100, delay: 2900, easing: 'cubic-bezier(.5,0,.5,1)', fill: 'both' });
      depois(2750, () => som('acorde'));
      depois(4100, terminar);
    });
  }

  // quando começar: ao terminar a sequência de inicialização (#novaBoot some) ou, sem ela, ao abrir a janela
  function ligar() {
    const boot = $q('#novaBoot');
    if (boot) new MutationObserver(() => { if (boot.classList.contains('hide') && boot.style.display !== 'none') entrada(); }).observe(boot, { attributes: true, attributeFilter: ['class'] });
    const semBoot = () => { const b = $q('#novaBoot'); return !b || b.style.display === 'none'; };
    setTimeout(() => { if (semBoot() && window.__novaVisivel !== false) entrada(); }, 450);
    window.addEventListener('nova-visivel', () => setTimeout(() => { if (semBoot()) entrada(); }, 120));
  }
  window.addEventListener('keydown', e => { if (rodando && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminar(); } }, true);
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', ligar); else ligar();

  // ajuste nas configurações: "Entrada cinematográfica ao abrir"
  try {
    const ref = $q('#cfgProactive'); const linha = ref && ref.closest('.check');
    if (linha && !$q('#cfgEntrada') && !cineNova()) {   // com a abertura nova, vale só o ajuste "Tela de inicialização"
      linha.insertAdjacentHTML('afterend', '<div class="check"><input type="checkbox" id="cfgEntrada"><span>Entrada cinematográfica ao abrir</span></div>');
      const cb = $q('#cfgEntrada'); cb.checked = cfg.entrada !== 'off';
      cb.onchange = () => { cfg.entrada = cb.checked ? 'sempre' : 'off'; try { saveCfg(); } catch (_) {} };
    }
  } catch (_) {}

  window.novaEntrada = () => entrada(true);
  // "mostra a abertura", "repete a entrada", "abertura cinematográfica"
  if (typeof processInput === 'function') {
    const orig = processInput;
    processInput = async function (txt, ...r) {
      const t = String(txt || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[!?.]+$/, '').trim();
      if (/^(nova,? )?((mostra|repete|faz|faca|toca) (a|de novo a) (entrada|abertura)( cinematografica)?|(entrada|abertura) cinematografica)$/.test(t)) { entrada(true); return; }
      return orig.call(this, txt, ...r);
    };
  }
})();
