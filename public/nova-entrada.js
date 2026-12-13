/* NOVA — ENTRADA CINEMATOGRÁFICA com a interface de verdade.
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
  #novaEntrada .iris{position:absolute;left:50%;top:46%;width:0;height:0;border-radius:50%;transform:translate(-50%,-50%);
    box-shadow:0 0 0 220vmax #000, inset 0 0 70px 16px rgba(var(--c56-214-255),.45)}
  #novaEntrada .risco{position:absolute;left:0;right:0;top:46%;height:2px;margin-top:-1px;transform:scaleX(0);
    background:linear-gradient(90deg,transparent,rgb(var(--c159-220-240)),#fff,rgb(var(--c159-220-240)),transparent);box-shadow:0 0 24px 4px rgba(var(--c56-214-255),.6)}
  #novaEntrada .titulo{position:absolute;left:0;right:0;top:46%;transform:translateY(-50%);text-align:center;opacity:0;
    font-size:clamp(40px,7vw,120px);font-weight:700;line-height:1;letter-spacing:.9em;padding-left:.9em;color:#effcff;text-shadow:0 0 30px rgba(var(--c56-214-255),.9)}
  #novaEntrada .sub{position:absolute;left:0;right:0;top:calc(46% + clamp(40px,5vw,90px));text-align:center;opacity:0;
    font:500 13px/1 Consolas,'Cascadia Mono',monospace;letter-spacing:.6em;color:rgb(var(--c56-214-255))}
  #novaEntrada .barra{position:absolute;left:0;right:0;height:11vh;background:#000;z-index:3}
  #novaEntrada .barra.c{top:0} #novaEntrada .barra.b{bottom:0}
  #novaEntrada .varre{position:absolute;left:0;right:0;height:22vh;top:-24vh;z-index:2;pointer-events:none;
    background:linear-gradient(transparent,rgba(var(--c56-214-255),.14),rgba(255,255,255,.08),transparent)}
  #novaEntrada .pular{position:absolute;right:28px;bottom:calc(11vh + 14px);z-index:4;font:11px Consolas,monospace;letter-spacing:.25em;color:rgba(var(--c159-220-240),.6)}`;
  D.head.appendChild(css);

  let rodando = false, ultima = 0, anims = [], timers = [], ov = null;
  const ESP = { ease: 'cubic-bezier(.16,.84,.24,1)', back: 'cubic-bezier(.3,1.4,.4,1)' };
  const anima = (el, quadros, o) => { if (!el || !el.animate) return null; try { const a = el.animate(quadros, { fill: 'backwards', easing: ESP.ease, ...o }); anims.push(a); return a; } catch (_) { return null; } };
  const depois = (ms, fn) => timers.push(setTimeout(fn, ms));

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
    timers.forEach(clearTimeout); timers = [];
    anims.forEach(a => { try { a.finish(); } catch (_) {} }); anims = [];
    if (ov) { const o = ov; ov = null; o.animate ? o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250 }).onfinish = () => o.remove() : o.remove(); }
    rodando = false;
  }

  function entrada(forcar) {
    if (rodando) return;
    if (!forcar && (cfg.entrada === 'off' || reduz())) return;
    if (!forcar && Date.now() - ultima < 20000) return;
    rodando = true; ultima = Date.now(); anims = []; timers = [];
    ov = D.createElement('div'); ov.id = 'novaEntrada'; ov.title = 'Clique ou Esc para pular';
    const nome = (cfg.name || 'Nova').toUpperCase().split('').join('.');
    ov.innerHTML = `<div class="iris"></div><div class="risco"></div><div class="titulo">${nome.replace(/[<>&]/g, '')}</div><div class="sub">ASSISTENTE PESSOAL · ONLINE</div><div class="barra c"></div><div class="barra b"></div><div class="varre"></div><div class="pular">CLIQUE OU ESC PARA PULAR</div>`;
    D.body.appendChild(ov);
    ov.addEventListener('mousedown', e => { e.preventDefault(); terminar(); });
    const [iris, risco, titulo, sub, bc, bb, varre] = ['.iris', '.risco', '.titulo', '.sub', '.barra.c', '.barra.b', '.varre'].map(s => ov.querySelector(s));

    // 1) risco de luz e título
    som('risco');
    anima(risco, [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: .55 }, { transform: 'scaleX(1)', opacity: 0 }], { duration: 900 });
    anima(titulo, [{ opacity: 0, letterSpacing: '1.6em', filter: 'blur(10px)' }, { opacity: 1, letterSpacing: '.9em', filter: 'blur(0)', offset: .4 }, { opacity: 1, offset: .75 }, { opacity: 0, letterSpacing: '.6em', filter: 'blur(6px)' }], { duration: 1700, delay: 150, fill: 'both' });
    anima(sub, [{ opacity: 0 }, { opacity: .9, offset: .35 }, { opacity: .9, offset: .7 }, { opacity: 0 }], { duration: 1500, delay: 350, fill: 'both' });

    // 2) íris abrindo a partir do núcleo
    depois(1050, () => som('grave'));
    anima(iris, [{ width: '0px', height: '0px' }, { width: '34vmin', height: '34vmin', offset: .35 }, { width: '320vmax', height: '320vmax' }], { duration: 1500, delay: 1000, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'both' });

    // 3) a interface de verdade entra em cena
    const orb = $q('#orbbox');
    anima(orb, [{ opacity: 0, transform: 'scale(.15)', filter: 'blur(16px) brightness(3)' }, { opacity: 1, transform: 'scale(1.07)', filter: 'blur(0) brightness(1.7)', offset: .6 }, { opacity: 1, transform: 'scale(1)', filter: 'none' }], { duration: 1500, delay: 1050 });
    anima($q('.core > .top'), [{ opacity: 0, transform: 'translateY(-70px)' }, { opacity: 1, transform: 'none' }], { duration: 800, delay: 1700 });
    anima($q('#brandName'), [{ letterSpacing: '1.2em', opacity: 0 }, { opacity: 1 }], { duration: 1100, delay: 1750 });
    anima($q('#pWeather'), [{ opacity: 0, transform: 'perspective(900px) translateX(-140px) rotateY(48deg)', filter: 'blur(6px)' }, { opacity: 1, transform: 'perspective(900px)', filter: 'none' }], { duration: 1000, delay: 1900, easing: ESP.back });
    anima($q('#pFeed'), [{ opacity: 0, transform: 'perspective(900px) translateX(140px) rotateY(-48deg)', filter: 'blur(6px)' }, { opacity: 1, transform: 'perspective(900px)', filter: 'none' }], { duration: 1000, delay: 2000, easing: ESP.back });
    [['#status', 2150], ['.deckwrap', 2250], ['.core .caption', 2350], ['.controls.dock', 2450]].forEach(([s, d]) =>
      anima($q(s), [{ opacity: 0, transform: 'translateY(46px)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 750, delay: d }));
    anima($q('#drawer'), [{ opacity: 0, transform: 'translateX(80px)' }, { opacity: 1, transform: 'none' }], { duration: 900, delay: 2300 });

    // 4) faixas de cinema recolhem, varredura de luz, acorde
    anima(bc, [{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: 900, delay: 2700, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'both' });
    anima(bb, [{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 900, delay: 2700, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'both' });
    anima(varre, [{ top: '-24vh' }, { top: '104vh' }], { duration: 1100, delay: 2900, easing: 'cubic-bezier(.5,0,.5,1)', fill: 'both' });
    depois(2750, () => som('acorde'));
    depois(4100, terminar);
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
    if (linha && !$q('#cfgEntrada')) {
      linha.insertAdjacentHTML('afterend', '<div class="check"><input type="checkbox" id="cfgEntrada"><span>Entrada cinematográfica ao abrir</span></div>');
      const cb = $q('#cfgEntrada'); cb.checked = cfg.entrada !== 'off';
      cb.onchange = () => { cfg.entrada = cb.checked ? 'sempre' : 'off'; try { saveCfg(); } catch (_) {} };
    }
  } catch (_) {}

  window.novaEntrada = () => entrada(true);
  // "mostra a entrada", "repete a entrada", "entrada cinematográfica"
  if (typeof processInput === 'function') {
    const orig = processInput;
    processInput = async function (txt, ...r) {
      const t = String(txt || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[!?.]+$/, '').trim();
      if (/^(nova,? )?((mostra|repete|faz|faca|toca) (a|de novo a) entrada( cinematografica)?|entrada cinematografica)$/.test(t)) { entrada(true); return; }
      return orig.call(this, txt, ...r);
    };
  }
})();
