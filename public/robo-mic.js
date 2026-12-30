/* ROBÔ — o botão de microfone da pílula (também no painel e no pedido). Ele fala, vira texto e segue o MESMO caminho do pedido escrito (window.__pedirRobo).
   Com uma pergunta na tela, a fala responde só àquela pergunta; apagar, pagar e publicar continuam pedindo o clique (quem barra é src/confirmar.js). */
(function () {
  const $ = id => document.getElementById(id), M = window.NovaMic; if (!M || !$('micPill')) return;
  const botoes = ['micPill', 'micAsk', 'pdMic'].map($).filter(Boolean), icones = new Map(botoes.map(b => [b, M.simbolo(b.querySelector('canvas'))]));
  let fase = '', limpa = 0;
  const X = window.__micRobo = { get ativo() { return !!fase; }, texto: '', ligar };
  function mostrar(t, ms) { X.texto = t; clearTimeout(limpa); $('pillSt').textContent = t || 'Pronta para ouvir'; $('pillSt').title = t; if (document.body.classList.contains('pedido')) $('pdMotor').textContent = t; if (ms) limpa = setTimeout(() => { X.texto = ''; $('pillSt').title = ''; window.pollState && window.pollState(); }, ms); }
  const cerebro = on => { if (window.roboCerebroAtivo && window.roboCerebroAtivo()) window.roboSys('ui_comando', { cmd: 'mic_ocupado', dados: { on } }).catch(() => {}); };   // a NOVA completa também está ouvindo "Nova…": não deixa as duas agirem
  const nrmMic = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const curta = t => t.length <= 34;
  function responder(t, ms = 9000) { window.__roboResposta = t; if (curta(t)) return mostrar(t, ms); mostrar(t, ms); window.__abrirPainel && window.__abrirPainel(14000); }

  const simNao = t => { const n = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim(); return /^(?:sim|pode|isso|claro|ok|certo|confirmo|autorizo|positivo)(?: (?:sim|pode|nova|por favor|confirmo|autorizo|isso))*$/.test(n) ? true : /^(?:nao|negativo|cancela|deixa|para)(?: (?:nao|nova|precisa|pode|cancela|obrigado|faz|deixa|quero))*$/.test(n) ? false : null; };
  // o que estava perguntado QUANDO ele começou a falar; se a pergunta mudou no meio, a resposta não vale
  function perguntaAgora() {
    const R = window.ROBO || {};
    if (R.confirmacao) return { tipo: 'conf', id: R.confirmacao.id, clique: R.confirmacao.clique };
    if (R.zonaPergunta) return { tipo: 'zona', id: R.zonaPergunta.id, z: R.zonaPergunta };
    if (R.tarefa && R.tarefa.status === 'aguardando') return { tipo: 'tarefa', id: R.tarefa.pergunta };
    return null;
  }
  async function resolver(p, t) {
    const agora = perguntaAgora(); if (!agora || agora.tipo !== p.tipo || agora.id !== p.id) return responder('A pergunta já saiu da tela. Não fiz nada.');
    const sim = simNao(t), sys = window.roboSys;
    if (p.tipo === 'conf') {
      if (sim === null) return responder('Responda só “sim” ou “não”.');
      const r = await sys('robo_confirmar', { id: p.id, sim, voz: true }); if (!r.ok) return responder(r.erro || 'Não valeu. Clique na tela.');
      window.ROBO.confirmacao = null; return mostrar(sim ? 'Você disse sim' : 'Você disse não', 2500);
    }
    if (p.tipo === 'zona') {
      const L = p.z.botoes, pri = L.filter(b => b.pri), b = sim === true ? (pri.length === 1 ? pri[0] : null) : sim === false ? L.find(x => x.k === 'n') || { k: 'x' } : null;
      if (b) { const r = await sys('zona_azul_responder', { id: p.id, resposta: b.k }); return responder(r.resposta || 'Certo.'); }
      return pedir(t);   // "a do trabalho" etc.: o pedido comum entende o carro
    }
    if (sim === false && /cancela|para/i.test(t)) { await sys('tarefa_cancelar', {}); return responder('Tarefa cancelada.'); }
    await sys('tarefa_continuar', { resposta: t }); return responder('Continuando.');
  }
  async function pedir(t) {
    { const n = nrmMic(t); if (n.length <= 4 && !/\d/.test(n) && !(window.__pedRobo && window.__pedRobo.pergunta) && !n.includes(' ') && !/^(?:sim|nao|ok|para|pare|toca|play|oi|ola|nova|hora|mais|ajuda)$/.test(n)) return responder('Ouvi só “' + t.replace(/[.!?]+$/, '') + '”. Fale de novo.', 6000); }   // um barulho não vira pedido
    if (window.__roboPensando) return responder('Ainda estou no pedido anterior.');
    mostrar('“' + t + '”'); const r = await window.__pedirRobo(t);
    if (r && r.pedido) return mostrar('', 1); if (r && r.erro) return responder(r.erro); responder((r && r.resposta) || 'Feito.');
  }
  async function ligar(b = $('micPill')) {
    if (fase === 'ouvindo') return M.parar(); if (fase) return;
    const R = window.ROBO || {}; if (R.bloqueada || (window.roboCerebroBloqueado && window.roboCerebroBloqueado())) return responder('Desbloqueie a NOVA primeiro.');
    if (window.RoboLive && window.RoboLive.on) return responder('O ao vivo está ligado: é só falar.', 4000);
    const p = perguntaAgora(); if (p && p.clique) return responder('Essa eu só faço com o seu clique em Sim.');
    window.__pedRobo && window.__pedRobo.parar && window.__pedRobo.parar();   // cala a leitura em voz alta, para não se ouvir
    try { speechSynthesis.cancel(); } catch (_) {}
    document.body.classList.add('falando'); let t = null, erro = ''; cerebro(true);
    try { t = await M.ouvir(window.roboSys, { icone: icones.get(b), silencio: p ? 900 : 1600, aoEstado: e => { fase = e === 'pronto' || e === 'parado' ? '' : e; for (const x of botoes) x.setAttribute('aria-pressed', e === 'ouvindo'); if (e === 'ouvindo') mostrar(p ? 'Fale sim ou não' : 'Pode falar'); if (e === 'entendendo') { cerebro(false); mostrar('Entendendo'); } } }); }
    catch (e) { erro = e.message; }
    fase = ''; document.body.classList.remove('falando'); cerebro(false);
    if (erro) return responder(erro, 12000); if (t === null) return mostrar('', 1); if (!t) return mostrar('Não ouvi nada', 3500);
    try { p ? await resolver(p, t) : await pedir(t); } catch (e) { responder('Não consegui: ' + e.message); }
  }
  for (const b of botoes) {
    for (const ev of ['pointerdown', 'dblclick']) b.addEventListener(ev, e => e.stopPropagation());   // senão a pílula acha que é para arrastar
    b.addEventListener('click', e => { e.stopPropagation(); ligar(b); });
  }
  // o mouse parado no microfone não abre o painel; saindo dele, volta ao normal
  $('micPill').addEventListener('pointerenter', () => window.__segurarPainel && window.__segurarPainel(true));
  $('micPill').addEventListener('pointerleave', () => window.__segurarPainel && window.__segurarPainel(false));
  addEventListener('keydown', e => { if (e.key === 'Escape' && fase === 'ouvindo') { e.preventDefault(); e.stopImmediatePropagation(); M.cancelar(); } }, true);
})();
