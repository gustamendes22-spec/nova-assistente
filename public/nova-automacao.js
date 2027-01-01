/* NOVA — AUTOMAÇÃO no cérebro: abre a tela (public/automacao.html) e atende "modo anúncio", "guarda essa tela como…", "quando eu abrir o Corel, …" sem IA. Quem faz: src/{regras,espacos,comandos}.js. */
(function () {
  'use strict'; if (typeof TOOL_DECLS === 'undefined') return;
  let dlg = null, frame = null, pronta = null;
  function montar() {
    dlg = document.createElement('dialog'); dlg.id = 'automacao'; dlg.setAttribute('aria-label', 'Automação'); dlg.style.cssText = 'padding:0;border:0;background:#000;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0';
    frame = document.createElement('iframe'); frame.title = 'Automação'; frame.style.cssText = 'display:block;width:100%;height:100%;border:0'; pronta = new Promise(ok => frame.addEventListener('load', ok, { once: true })); frame.src = 'automacao.html'; dlg.append(frame); document.body.append(dlg);
    dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); }); addEventListener('message', e => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data === 'fechar-automacao') fechar(); });
  }
  function fechar() { if (dlg && dlg.open) dlg.close(); }
  async function abrir(op = {}) { if (window.NovaLocked) return; if (!dlg) montar(); if (!dlg.open) dlg.showModal(); await pronta; frame.contentWindow.postMessage({ automacao: 1, aba: op.aba || 'regras', item: op.item || '', comando: op.comando || '', texto: op.texto || '', guardar: !!op.guardar }, location.origin); setTimeout(() => { try { frame.focus(); } catch (_) {} }, 60); }
  window.novaAutomacao = { abrir, fechar, get aberta() { return !!(dlg && dlg.open); } }; (window.__novaCmdHandlers ||= {}).automacao = d => abrir(d || {});
  TOOL_DECLS.push({ name: 'espaco_abrir', description: 'Abre um ESPAÇO DE TRABALHO guardado: monta as janelas dele ("modo anúncio", "abre o espaço atendimento").', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING', description: 'nome do espaço' } }, required: ['nome'] } },
    { name: 'automacao_abrir', description: 'Abre a tela AUTOMAÇÃO: regras ("quando eu abrir o Corel, abre a pasta Artes"), espaços de trabalho e comandos com arquivos (diminuir fotos, juntar PDFs, renomear). Para criar uma regra ou pedir algo com os arquivos de uma pasta, mande o pedido em texto: ele confere na tela.', parameters: { type: 'OBJECT', properties: { aba: { type: 'STRING', description: 'regras, espacos, comandos ou barra' }, texto: { type: 'STRING', description: 'o pedido com as palavras dele' } } } });
  Object.assign(ACTION_LABEL, { espaco_abrir: 'Montando o espaço', automacao_abrir: 'Abrindo a Automação' }); LOCAL_TOOLS.automacao_abrir = async a => { await abrir(a || {}); return { ok: true, instrucao: 'A tela Automação abriu. Diga em uma frase curta que ele confere ali.' }; };
  if (typeof processInput === 'function') { const antes = processInput; processInput = async function (raw, ...r) {
    if (window.NovaLocked || (typeof pendingConfirm !== 'undefined' && pendingConfirm) || (window.Live && Live.on) || !window.automacaoFrase || !/\b(modo|espa[çc]o|tela|janelas|automa[çc]|regras?|comando|quando|sempre|toda vez|assim que|volta|faz|roda|usa)/i.test(raw)) return antes.call(this, raw, ...r);
    const tem = await sysCall('automacao_nomes', {}).catch(() => ({})), p = window.automacaoFrase(raw, tem); if (!p) return antes.call(this, raw, ...r);
    try { addMsg(String(raw), 'user'); } catch (_) {} let x = '';
    try { if (p.tipo === 'espaco') x = (await sysCall('espaco_abrir', { nome: p.nome })).resposta; else if (p.tipo === 'voltar') x = (await sysCall('espaco_voltar', {})).resposta; else if (p.tipo === 'pausar') x = (await sysCall('regras_pausar', { tudo: p.tudo })).resposta;
      else if (p.tipo === 'guardar') { if (p.nome) { const e = await sysCall('espaco_guardar', { nome: p.nome }); x = `Guardei ${e.nome}: ${e.janelas.join(', ')}. Para abrir, diga ${e.fala}.`; } else { await abrir({ aba: 'espacos', guardar: true }); x = 'Que nome dou para este espaço?'; } }
      else if (p.tipo === 'regra') { await abrir({ aba: 'regras', texto: p.texto }); x = p.texto ? 'Confira a regra na tela e clique em Ligar.' : 'Fale ou escreva a regra.'; } else if (p.tipo === 'comando') { await abrir({ aba: 'comandos', comando: p.nome }); x = 'Em qual pasta?'; } else { await abrir({ aba: p.aba }); x = 'Aqui está.'; } } catch (e) { x = 'Não consegui: ' + e.message; }
    if (x) try { (window.announce || reply)(x); } catch (_) {} }; }
})();
