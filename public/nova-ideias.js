/* NOVA — IDEIAS no cérebro: abre a tela (public/ideias.html), e "guarda uma ideia: …" guarda na hora, sem IA. Quem guarda é src/ideias.js. */
(function () {
  'use strict'; if (typeof TOOL_DECLS === 'undefined') return;
  let dlg = null, frame = null, pronta = null;
  function montar() {
    dlg = document.createElement('dialog'); dlg.id = 'ideias'; dlg.setAttribute('aria-label', 'Ideias'); dlg.style.cssText = 'padding:0;border:0;background:#000;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0';
    frame = document.createElement('iframe'); frame.title = 'Ideias'; frame.style.cssText = 'display:block;width:100%;height:100%;border:0'; pronta = new Promise(ok => frame.addEventListener('load', ok, { once: true })); frame.src = 'ideias.html'; dlg.append(frame); document.body.append(dlg);
    dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
    addEventListener('message', e => { if (e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return; if (e.data === 'fechar-ideias') fechar(); if (typeof e.data.ideiaTrabalho === 'string') { fechar(); window.__novaOficina && window.__novaOficina.abrir({ texto: e.data.ideiaTrabalho, tipo: 'novo' }); } });
  }
  function fechar() { if (dlg && dlg.open) dlg.close(); }
  async function abrir(op = {}) { if (window.NovaLocked) return; if (!dlg) montar(); if (!dlg.open) dlg.showModal(); await pronta; frame.contentWindow.postMessage({ ideias: 1, id: op.id || '', nova: !!op.nova }, location.origin); setTimeout(() => { try { frame.focus(); } catch (_) {} }, 60); }
  window.novaIdeias = { abrir, fechar, get aberta() { return !!(dlg && dlg.open); } };
  TOOL_DECLS.push({ name: 'ideia_guardar', description: 'Guarda uma IDEIA dele na tela Ideias (título e texto). Use quando ele disser "guarda uma ideia", "tive uma ideia". Recado comum é nota; diário é diario_anotar.', parameters: { type: 'OBJECT', properties: { titulo: { type: 'STRING', description: 'título curto' }, descricao: { type: 'STRING', description: 'a ideia inteira, com as palavras dele' } }, required: ['titulo'] } },
    { name: 'ideias_abrir', description: 'Abre a tela IDEIAS, com as ideias que ele guardou ("minhas ideias", "abre as ideias").', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { ideia_guardar: 'Guardando a ideia', ideias_abrir: 'Abrindo as ideias' }); LOCAL_TOOLS.ideias_abrir = async () => { await abrir(); return { ok: true, instrucao: 'A tela Ideias abriu. Diga isso em uma frase curta.' }; };
  if (typeof processInput === 'function') { const antes = processInput; processInput = async function (raw, ...r) {
    const p = !window.NovaLocked && typeof pendingConfirm !== 'undefined' && !pendingConfirm && !(window.Live && Live.on) && window.novaPedidos && window.novaPedidos.ideia(raw); if (!p) return antes.call(this, raw, ...r);
    try { addMsg(String(raw), 'user'); } catch (_) {} let x; if (p.abrir) { await abrir({ nova: p.nova }); x = p.nova ? 'Pode escrever a ideia.' : 'Aqui estão as suas ideias.'; } else { try { const i = await sysCall('ideia_guardar', { titulo: p.titulo, descricao: p.descricao }); x = `Guardei a ideia “${i.titulo}”.`; } catch (e) { x = 'Não consegui guardar: ' + e.message; } }
    try { (window.announce || reply)(x); } catch (_) {} }; }
})();
