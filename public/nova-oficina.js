/* NOVA — abre o MODO TRABALHO novo (public/oficina.html, coordenado por src/oficina.js) dentro do cérebro.
   "vamos trabalhar", "modo trabalho", "sistema novo", "meus sistemas" ou o botão 🛠 Trabalho.
   A escolha antiga (Claude, Codex, os dois, ChatGPT, Sistemas) continua em "Conversa livre e telas antigas" e por voz ("abre o Codex"). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const D = document; let dlg = null, frame = null, pronta = null, saindo = false;
  function montar() {
    dlg = D.createElement('dialog'); dlg.id = 'oficina'; dlg.setAttribute('aria-label', 'Modo trabalho');
    dlg.style.cssText = 'padding:0;border:0;background:#100f0e;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0';
    frame = D.createElement('iframe'); frame.title = 'Modo trabalho'; frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
    pronta = new Promise(ok => frame.addEventListener('load', ok, { once: true })); frame.src = 'oficina.html';
    dlg.append(frame); D.body.append(dlg);
    dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
    window.addEventListener('message', e => {
      if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
      if (e.data === 'fechar-oficina') fechar();
      if (e.data === 'oficina-antigas') { esconder(); if (window.__novaTrabalhoAntigo) window.__novaTrabalhoAntigo().catch(() => {}); }
    });
  }
  const esconder = () => { if (dlg && dlg.open) dlg.close(); };
  async function abrir(op) {
    if (!dlg) montar(); if (!dlg.open) dlg.showModal();
    if (op && (op.texto || op.tipo)) { await pronta; frame.contentWindow.postMessage({ oficina: 1, texto: String(op.texto || ''), tipo: op.tipo === 'mudanca' ? 'mudanca' : 'novo' }, location.origin); }
    setTimeout(() => { try { frame.focus(); } catch (_) {} }, 60);
  }
  async function fechar() { esconder(); if (saindo) return; saindo = true; try { if (LOCAL_TOOLS.sair_modo_trabalho) await LOCAL_TOOLS.sair_modo_trabalho(); } catch (_) {} finally { saindo = false; } }
  window.__novaOficina = { abrir, fechar, get aberta() { return !!(dlg && dlg.open); } };
  const bt = D.getElementById('btnTrabalho'); if (bt) bt.onclick = () => (LOCAL_TOOLS.modo_trabalho || abrir)();

  const dica = 'Diga em UMA frase curta que o modo trabalho está aberto; ele escreve o pedido na tela.';
  LOCAL_TOOLS.modo_trabalho = async a => { await abrir(a && a.texto ? { texto: a.texto, tipo: a.tipo } : null); return { na_tela: true, instrucao: dica }; };
  const _sair = LOCAL_TOOLS.sair_modo_trabalho;
  LOCAL_TOOLS.sair_modo_trabalho = async (...x) => { esconder(); return _sair ? _sair(...x) : { saiu: true }; };
  const d = TOOL_DECLS.find(x => x.name === 'modo_trabalho');
  if (d) { d.description = 'Abre o MODO TRABALHO numa tela só: pedir um sistema novo ou uma mudança num sistema que ele já tem (o Claude e o Codex desenham, constroem e conferem; ele aprova o protótipo e testa antes). Use quando ele disser "vamos trabalhar", "bora trabalhar", "modo trabalho", "quero criar um sistema", "quero mudar o meu site/sistema". Com texto: já deixa o pedido escrito para ele conferir e enviar.';
    d.parameters = { type: 'OBJECT', properties: { texto: { type: 'STRING', description: 'o pedido, com as palavras dele (opcional)' }, tipo: { type: 'STRING', enum: ['novo', 'mudanca'] } } }; }

  // frases diretas: abre na hora, sem gastar IA
  const ABRE = /^(nova,? )?((vamos|vamo|bora) trabalhar|(abre|abrir|entra no|entrar no|ativa|ativar)? ?(o )?modo (de )?trabalho|sistema novo|novo sistema|(abrir |abre )?(os )?meus sistemas|como (esta|ta) (o )?meu sistema)( por favor)?$/;
  const PEDE = /^(?:nova,? )?(?:eu )?(?:quero|queria|preciso de|precisava de|cria|crie|criar|faz|faca|fazer|desenvolve|desenvolver)(?: criar| fazer| desenvolver)?(?: para mim| pra mim)? (?:um|o) sistema (?:de|do|da|para|pra|que) .{4,}/;
  if (typeof processInput === 'function') {
    const orig = processInput;
    processInput = async function (txt, ...r) {
      const cru = String(txt || '').trim(), t = cru.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[!?.]+$/, '').trim();
      const livre = !window.NovaLocked && !(typeof pendingConfirm !== 'undefined' && pendingConfirm);
      if (livre && (ABRE.test(t) || PEDE.test(t))) {
        const pede = !ABRE.test(t); addMsg(cru, 'user'); await LOCAL_TOOLS.modo_trabalho(pede ? { texto: cru } : {});
        try { (window.announce || reply)(pede ? 'Deixei o pedido escrito no modo trabalho. Confira e comece pelo protótipo.' : 'Modo trabalho aberto.'); } catch (_) {} return;
      }
      return orig.call(this, txt, ...r);
    };
  }
  if (typeof buildSystemPrompt === 'function') { const _b = buildSystemPrompt; buildSystemPrompt = function () { return _b.apply(this, arguments) + '\nMODO TRABALHO (tela nova): criar um sistema ou mudar um que já existe → modo_trabalho (com texto = o pedido dele). trabalhar_com só quando ele pedir o Claude, o Codex ou o ChatGPT pelo nome.'; }; }
})();
