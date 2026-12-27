/* MODO TRABALHO — microfone nas caixas de texto. A fala vira texto DENTRO da caixa, para ele conferir; nada é enviado.
   O botão entra ao lado do campo sem mexer nas telas (posição absoluta), e volta sozinho quando a tela se redesenha. */
(function () {
  const M = window.NovaMic, CAMPOS = 'textarea[id],#msg,#rpl,#etT,#notaC,input[id^="lv-"]'; const O = window.__oficina || window.__estudo; if (!M || !O) return; const { api, avisar, RASC } = O;   // #frase (“pode publicar”) fica de fora: essa ele escreve
  let grav = null;   // { id, fase, real } — o campo que está ouvindo e o desenho dele
  const cerebro = ms => { try { parent.__micOcupado = Date.now() + ms; } catch (_) {} };
  const lugar = (f, b) => { const s = b.style, alto = f.offsetHeight; s.left = f.offsetLeft + f.offsetWidth - 42 + 'px'; s.top = f.offsetTop + (alto > 60 ? alto - 42 : (alto - 38) / 2) + 'px'; b.hidden = !f.offsetWidth; };
  const ro = new ResizeObserver(L => { for (const x of L) if (x.target.__mic) lugar(x.target, x.target.__mic); });
  function por(f) {
    if (f.__mic && f.__mic.isConnected) return lugar(f, f.__mic);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'micb'; b.append(document.createElement('canvas')); f.after(b); f.__mic = b; f.classList.add('tem-mic');
    if (b.offsetParent !== f.offsetParent && f.parentElement) f.parentElement.style.position = 'relative';
    const ic = M.simbolo(b.firstChild), meu = grav && grav.id === f.id; if (meu) { grav.real = ic; ic.set(grav.fase); }
    rotulo(b, meu && grav.fase === 'ouvindo'); b.onclick = e => { e.preventDefault(); e.stopPropagation(); falar(f.id); }; lugar(f, b); ro.observe(f);
  }
  function rotulo(b, on) { b.setAttribute('aria-pressed', !!on); b.setAttribute('aria-label', on ? 'Terminar de falar' : 'Falar em vez de escrever'); b.title = on ? 'Clique quando terminar' : 'Falar em vez de escrever'; }
  const campo = id => document.getElementById(id);
  async function falar(id) {
    if (grav) return grav.id === id && grav.fase === 'ouvindo' ? M.parar() : avisar('Termine a fala de agora primeiro.');
    try { if (parent.Live && parent.Live.on) return avisar('O ao vivo está ligado. Desligue ele para ditar aqui.'); } catch (_) {}
    const g = grav = { id, fase: 'ouvindo', real: null, chave: campo(id).dataset.rasc || '' };
    const icone = { set(e) { g.fase = e; if (g.real) g.real.set(e); const f = campo(id); if (f && f.__mic) rotulo(f.__mic, e === 'ouvindo'); }, voz(v) { if (g.real) g.real.voz(v); } };
    campo(id).__mic.remove(); por(campo(id));   // refaz o desenho já ligado a esta gravação
    cerebro(305e3);
    try {
      const t = await M.ouvir(api, { icone, silencio: 3500, espera: 9000, maximo: 300e3, aoEstado: e => { if (e === 'entendendo') cerebro(2500); } });
      if (t === '') avisar('Não ouvi nada. Fale mais perto do microfone.');
      if (t) {
        const f = campo(id); if (!f || (f.dataset.rasc || '') !== g.chave) { if (g.chave) RASC.set(g.chave, [RASC.get(g.chave), t].filter(Boolean).join(' ')); return avisar(g.chave ? 'O que você falou ficou guardado na caixa onde você começou.' : 'A caixa fechou antes de a fala virar texto.'); }
        const a = f.selectionStart ?? f.value.length, foco = document.activeElement === f, i = foco ? a : f.value.length, antes = f.value.slice(0, i), depois = f.value.slice(foco ? f.selectionEnd ?? i : i);
        const p = antes && !/\s$/.test(antes) ? ' ' : '', q = depois && !/^\s/.test(depois) ? ' ' : ''; f.value = antes + p + t + q + depois; f.focus(); try { f.setSelectionRange((antes + p + t).length, (antes + p + t).length); } catch (_) {}
        f.dispatchEvent(new Event('input', { bubbles: true })); lugar(f, f.__mic || (por(f), f.__mic));
      }
    } catch (e) { avisar(e.message); } finally { cerebro(2500); grav = null; }
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && grav && grav.fase === 'ouvindo') { e.preventDefault(); e.stopImmediatePropagation(); M.cancelar(); } }, true);
  let raf = 0; const varre = () => { raf = 0; document.querySelectorAll(CAMPOS).forEach(por); };
  const pede = () => { raf ||= requestAnimationFrame(varre); };
  new MutationObserver(L => { if (L.some(m => m.type === 'childList' && [...m.addedNodes].some(n => n.nodeType === 1 && !n.classList.contains('micb')))) pede(); }).observe(document.body, { childList: true, subtree: true }); addEventListener('resize', pede); pede();
})();
