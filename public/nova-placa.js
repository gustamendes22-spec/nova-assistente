/* NOVA — REPARO DE PLACA no cérebro: abre a tela (public/placa.html) pelo menu, pela barra rápida ou por voz. Quem trabalha é a tela e src/placa.js. */
(function () {
  'use strict'; if (typeof TOOL_DECLS === 'undefined') return;
  let dlg = null, frame = null, pronta = null;
  function montar() {
    dlg = document.createElement('dialog'); dlg.id = 'placa'; dlg.setAttribute('aria-label', 'Reparo de placa'); dlg.style.cssText = 'padding:0;border:0;background:#000;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0';
    frame = document.createElement('iframe'); frame.title = 'Reparo de placa'; frame.allow = 'microphone'; frame.style.cssText = 'display:block;width:100%;height:100%;border:0'; pronta = new Promise(ok => frame.addEventListener('load', ok, { once: true })); frame.src = 'placa.html';
    dlg.append(frame); document.body.append(dlg); dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); }); addEventListener('message', e => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data === 'fechar-placa') fechar(); });
  }
  function fechar() { if (dlg && dlg.open) dlg.close(); }
  async function abrir() { if (window.NovaLocked) return; if (!dlg) montar(); if (!dlg.open) dlg.showModal(); await pronta; frame.contentWindow.postMessage({ placa: 1 }, location.origin); setTimeout(() => { try { frame.focus(); } catch (_) {} }, 60); }
  window.novaPlaca = { abrir, fechar, get aberta() { return !!(dlg && dlg.open); } };
  TOOL_DECLS.push({ name: 'placa_abrir_tela', description: 'Abre o REPARO DE PLACA: boardview e esquema elétrico de placa-mãe, onde medir com o multímetro e o passo a passo para achar curto. Use para "abre o reparo de placa", "abre o boardview".', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { placa_abrir_tela: 'Abrindo o reparo de placa' });
  LOCAL_TOOLS.placa_abrir_tela = async () => { await abrir(); return { ok: true, instrucao: 'A tela de reparo de placa abriu. Diga em 1 frase para colocar o boardview e o esquema.' }; };
  const FALA = /^\W*(?:nova[, ]+)?(?:abr[ea]|abrir|mostra|chama)\s+(?:a tela d[eo]\s+|o\s+|a\s+)?(?:reparo d[ea] placas?|conserto d[ea] placas?|boardview|board view)\W*$/i;
  if (typeof processInput === 'function') { const antes = processInput; processInput = async function (raw, ...r) { const t = String(raw || ''); if (window.NovaLocked || t.length > 80 || !FALA.test(t)) return antes.call(this, raw, ...r); try { addMsg(t, 'user'); } catch (_) {} await abrir(); try { (window.announce || reply)('Reparo de placa aberto. Coloque o boardview e o esquema.'); } catch (_) {} }; }
})();
