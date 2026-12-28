/* NOVA — TÉCNICO no cérebro: abre a tela (public/tecnico.html) e liga a voz a ela. Quem investiga e executa é src/tecnico.js.
   Por voz só se abre a tela com o pedido escrito: autorizar é sempre com clique, lendo os passos. */
(function () {
  'use strict'; if (typeof TOOL_DECLS === 'undefined') return;
  let dlg = null, frame = null, pronta = null;
  function montar() {
    dlg = document.createElement('dialog'); dlg.id = 'tecnico'; dlg.setAttribute('aria-label', 'Técnico'); dlg.style.cssText = 'padding:0;border:0;background:#000;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0';
    frame = document.createElement('iframe'); frame.title = 'Técnico'; frame.style.cssText = 'display:block;width:100%;height:100%;border:0'; pronta = new Promise(ok => frame.addEventListener('load', ok, { once: true })); frame.src = 'tecnico.html';
    dlg.append(frame); document.body.append(dlg); dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); }); addEventListener('message', e => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data === 'fechar-tecnico') fechar(); });
  }
  function fechar() { if (dlg && dlg.open) dlg.close(); }
  async function abrir(op = {}) { if (window.NovaLocked) return; if (!dlg) montar(); if (!dlg.open) dlg.showModal(); await pronta; frame.contentWindow.postMessage({ tecnico: 1, pedido: op.pedido || '' }, location.origin); setTimeout(() => { try { frame.focus(); } catch (_) {} }, 60); }
  window.novaTecnico = { abrir, fechar, get aberta() { return !!(dlg && dlg.open); } };
  TOOL_DECLS.push({ name: 'tecnico_abrir', description: 'Abre o TÉCNICO: conserta defeitos ou faz tarefas de informática (instalar programa difícil, driver, impressora, Excel com erro, PC lento) em OUTRO computador da loja ou neste, com Claude ou Codex. Use quando ele falar em consertar/arrumar/instalar algo em outro computador ou notebook, ou pedir para abrir o técnico.', parameters: { type: 'OBJECT', properties: { pedido: { type: 'STRING', description: 'o defeito ou a tarefa, com as palavras dele' } } } });
  Object.assign(ACTION_LABEL, { tecnico_abrir: 'Abrindo o Técnico' });
  LOCAL_TOOLS.tecnico_abrir = async a => { await abrir({ pedido: a && a.pedido }); return { ok: true, instrucao: 'A tela do Técnico abriu. Diga em 1 frase: conectar o outro computador pelo código e autorizar os passos na tela.' }; };
  const FALA = /\b(abr[ea]|abrir|modo|chama)\s+(o\s+)?t[eé]cnico\b|\b(consert\w+|arrum\w+|instal\w+|mex\w+)\b.{0,60}\b(n?o|n?a|d?o|d?a|em)?\s*(outro|outra)\s+(computador|pc|notebook|m[aá]quina)\b/i;
  if (typeof processInput === 'function') { const antes = processInput; processInput = async function (raw, ...r) { const t = String(raw || ''); if (!window.NovaLocked && t.length < 300 && FALA.test(t)) { try { addMsg(t, 'user'); } catch (_) {} const so = /^\W*(abr[ea]|abrir|modo|chama)\s+(o\s+)?t[eé]cnico\W*$/i.test(t); await abrir({ pedido: so ? '' : t }); const x = 'Técnico aberto. Conecte o computador pelo código.'; try { (window.announce || reply)(x); } catch (_) {} return; } return antes.call(this, raw, ...r); }; }
})();
