/* NOVA — modo Live NO ROBÔ (entalhe), com a NOVA completa fechada.
   A chave não vem para cá: o cofre cria um token temporário (uso único, 30 min), como na NOVA completa.
   As ações passam por robo_executar (só as ferramentas liberadas para o robô).
   Age enquanto ele fala: o texto vai chegando aos pedaços e o servidor (pedido_falando) faz cada parte que já se fechou.
   Calada (padrão): o que ela FAZ não tem voz; quando precisa responder, o texto abre num cartão e a voz dela lê.
   Para não gastar a cota à toa, desliga sozinho depois de ~40 s sem ninguém falar. */
(function () {
  'use strict';
  const BASE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.';
  const L = window.RoboLive = { on: false, estado: 'off', legenda: '', ouvido: '' };
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const bytes = b => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const send = o => { try { L.ws && L.ws.readyState === 1 && L.ws.send(JSON.stringify(o)); } catch (_) {} };
  const aviso = t => { L.legenda = t; L.mudou && L.mudou(); };
  const escuta = window.NovaEscuta.criarJanela();
  let ultimaFala = 0, fimT = null, vozDeChamada;
  function fecharEscuta() {
    escuta.fechar();
    if (L.audioEnviado) send({ realtimeInput: { audioStreamEnd: true } });
    L.audioEnviado = false;
    if (L.ok && !falando()) { L.estado = 'espera'; L.nivel = 0; aviso('Em espera. Clique em Falar ou chame pelo nome.'); }
  }
  function abrirEscuta() {
    if (!L.ok) return;
    if (falando()) calar();
    escuta.abrir(Date.now());
    L.estado = 'ouvindo'; marcarFala(); aviso('Pode falar.');
  }
  function desligarReconhecedor() {
    if (!vozDeChamada) return;
    const r = vozDeChamada; vozDeChamada = null; r.onend = null;
    try { r.abort(); } catch (_) {}
  }
  function chamarPeloNome() {
    if (L.atencao === 'livre' || vozDeChamada) return;
    const Voz = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Voz) return;
    const r = vozDeChamada = new Voz();
    r.lang = 'pt-BR'; r.continuous = true;
    r.onresult = ev => {
      if (!L.ok) return;
      for (let i=ev.resultIndex;i<ev.results.length;i++) {
        if (!ev.results[i].isFinal) continue;
        const pedido = window.NovaEscuta.chamado(ev.results[i][0].transcript,L.nome);
        if (pedido === null) continue;
        if (/^(pausa|pause|pare)[.!?]?$/i.test(pedido)) { calar(); fecharEscuta(); return; }
        if (!pedido) abrirEscuta();
        else if (!escuta.ativa(Date.now()) || falando()) {
          calar(); fecharEscuta(); marcarFala();
          send({ clientContent:{ turns:[{ role:'user', parts:[{ text:pedido }] }], turnComplete:true } });
        }
        return;
      }
    };
    // queda de internet não desliga a escuta do nome: tenta de novo sozinho, cada vez com mais calma (até 30 s)
    r.onend = () => { const espera = r.__espera || 400; r.__espera = 0; setTimeout(() => { if (L.on && vozDeChamada === r) { try { r.start(); } catch (_) {} } }, espera); };
    r.onresult = (on => ev => { r.__falhas = 0; return on(ev); })(r.onresult);
    r.onerror = e => {
      if (['not-allowed','service-not-allowed'].includes(e.error)) desligarReconhecedor();
      else if (e.error === 'network') { r.__falhas = (r.__falhas || 0) + 1; r.__espera = Math.min(30000, 2000 * r.__falhas); }
    };
    try { r.start(); } catch (_) { desligarReconhecedor(); }
  }
  function marcarFala() { ultimaFala = Date.now(); }
  function vigiaSilencio() {
    clearInterval(fimT);
    fimT = setInterval(() => { if (L.on && L.ok && !falando() && Date.now() - ultimaFala > 40000) { parar(); aviso('Modo ao vivo desligado (ninguém falou).'); } }, 2000);
  }

  async function microfone() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (!L.on) { stream.getTracks().forEach(t => t.stop()); return; }
    L.stream = stream;
    const ctx = L.micCtx = new AudioContext({ sampleRate: 16000 });
    const src = ctx.createMediaStreamSource(L.stream);
    const envia = f32 => {
      if (!L.on || !L.ok) return;
      if (L.atencao !== 'livre' && (!escuta.ativa(Date.now()) || falando())) {
        if (!escuta.ativa(Date.now()) && (L.audioEnviado || L.estado === 'ouvindo')) fecharEscuta();
        return;
      }
      let soma = 0; const i16 = new Int16Array(f32.length);
      for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); i16[i] = v * 0x7fff; soma += v * v; }
      const rms = Math.sqrt(soma / f32.length);
      if (!falando()) { L.nivel = Math.min(1, rms * 12); if (rms > 0.02) { marcarFala(); ultimaVoz = Date.now(); } }
      // enquanto ela fala, o som dela não volta pelo microfone (a não ser que você fale alto para interromper)
      const mudo = falando() && rms < 0.08 || !!window.__roboLendo && rms < 0.12;   // nem a leitura do cartão
      L.audioEnviado = true;
      send({ realtimeInput: { audio: { data: b64(new Uint8Array((mudo ? new Int16Array(i16.length) : i16).buffer)), mimeType: 'audio/pcm;rate=16000' } } });
    };
    try {
      const code = 'class P extends AudioWorkletProcessor{constructor(){super();this.b=[];this.n=0}process(i){const c=i[0]&&i[0][0];if(c){this.b.push(c.slice(0));this.n+=c.length;if(this.n>=1600){const o=new Float32Array(this.n);let k=0;for(const x of this.b){o.set(x,k);k+=x.length}this.port.postMessage(o);this.b=[];this.n=0}}return true}}registerProcessor("cap",P);';
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
      const node = new AudioWorkletNode(ctx, 'cap'); node.port.onmessage = e => envia(e.data); src.connect(node);
    } catch (_) {
      const sp = ctx.createScriptProcessor(2048, 1, 1); sp.onaudioprocess = e => envia(e.inputBuffer.getChannelData(0)); src.connect(sp); sp.connect(ctx.destination);
    }
    L.playCtx = new AudioContext({ sampleRate: 24000 }); L.nextT = 0; L.fontes = [];
    try { await L.playCtx.resume(); } catch (_) {}
  }
  const falando = () => !!(L.playCtx && L.fontes && L.fontes.length && L.nextT > L.playCtx.currentTime + 0.02);
  function tocar(b) {
    const ctx = L.playCtx; if (!ctx) return;
    const u = bytes(b); const i16 = new Int16Array(u.buffer, u.byteOffset, Math.floor(u.length / 2));
    const buf = ctx.createBuffer(1, i16.length, 24000); const ch = buf.getChannelData(0); let soma = 0;
    for (let i = 0; i < i16.length; i++) { ch[i] = i16[i] / 0x8000; soma += ch[i] * ch[i]; }
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination);
    L.nextT = Math.max(ctx.currentTime + 0.03, L.nextT); s.start(L.nextT); L.nextT += buf.duration;
    L.fontes.push(s); L.estado = 'falando'; L.nivel = Math.min(1, Math.sqrt(soma / Math.max(1, i16.length)) * 5); marcarFala(); L.mudou && L.mudou();
    s.onended = () => { L.fontes = L.fontes.filter(x => x !== s); if (!L.fontes.length && L.on) { L.estado = L.atencao === 'livre' || escuta.ativa(Date.now()) ? 'ouvindo' : 'espera'; L.nivel = 0; L.mudou && L.mudou(); } };
  }
  function calar() { (L.fontes || []).forEach(s => { try { s.stop(); } catch (_) {} }); L.fontes = []; if (L.playCtx) L.nextT = L.playCtx.currentTime; }
  function limparAudio() {
    calar();
    try { L.stream && L.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    try { L.micCtx && L.micCtx.close(); } catch (_) {}
    try { L.playCtx && L.playCtx.close(); } catch (_) {}
    L.stream = L.micCtx = L.playCtx = null;
  }

  let txtEla = '', txtEu = '';
  /* ---------- a fala atual: agir no meio da frase e decidir se ela fala ---------- */
  // só estas têm resposta para contar; as outras ferramentas são ações e, caladas, já aparecem na tela
  const CONTA = /^(listar_|zona_azul_status|musica_atual|status_pc|noticias|cotacao|buscar_na_web|memoria_buscar|tela_entender|tarefa_status|objetivos_listar|melhorias_ver)/;
  let seq = 0, fala = null, ultimaVoz = 0, pausaT = 0;
  const novaFala = (inicio = Date.now()) => { clearTimeout(pausaT); fala = { id: 'v' + Date.now().toString(36) + (++seq), inicio, antes: fala, fila: Promise.resolve({}), fim: null }; if (fala.antes) fala.antes.antes = null; txtEu = txtEla = ''; return fala; };
  function enviarFala(extra) {   // manda o texto em ordem; devolve o que o servidor já fez
    const f = fala, texto = txtEu.trim();
    f.fila = f.fila.then(() => window.roboSys('pedido_falando', { fala: f.id, texto, ...extra })).then(r => { if (r.pedido) window.__pedRobo?.ver(r.pedido, true); if (r.novos) f.agiu = true; return r; }).catch(() => ({}));
    return f.fila;
  }
  function chegouTexto(t) {
    if (!fala) novaFala(0);
    // pedaço atrasado da frase anterior: acabou de começar uma fala nova e o microfone não ouviu voz desde então
    if (!fala.fim && !txtEu && Date.now() - fala.inicio < 1500 && ultimaVoz < fala.inicio) return;
    txtEu += t; escuta.prolongar(Date.now(), 8000);   // pedido comprido não é cortado no meio
    if (fala.fim) return;
    enviarFala(); clearTimeout(pausaT); pausaT = setTimeout(() => { if (fala && !fala.fim && txtEu.trim()) enviarFala({ pausa: true }); }, 600);
  }
  function fimDaFala() {   // o Gemini começou a responder: a frase acabou
    if (!fala) novaFala(0); if (fala.fim) return fala.fim;
    clearTimeout(pausaT); const f = fala, a = f.antes; f.pergunta = txtEu.trim();
    if (!f.pergunta && a && a.usou && Date.now() - a.usou < 30000) Object.assign(f, { tratado: a.tratado, agiu: a.agiu, conta: a.conta, erro: a.erro, pergunta: a.pergunta });   // continuação depois de uma ferramenta
    return f.fim = (txtEu.trim() ? enviarFala({ fim: true }) : Promise.resolve({})).then(r => { if (r.tratado) f.tratado = true; if (r.voz) { L.calada = r.voz === 'cartao'; if (r.resposta) mostrar(f, r.resposta); } return r; });
  }
  // calada: só tem voz o que precisa ser dito (resposta, dúvida ou erro)
  const temVoz = f => !L.calada || !f.tratado && (f.conta || f.erro || !f.agiu);
  function mostrar(f, texto) { window.__pedRobo?.falar(f.id, f.pergunta || 'Resposta', texto); }
  async function aoMensagem(ev) {
    let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text()); } catch (_) { return; }
    if (m.setupComplete) { fala = null; txtEu = txtEla = ''; L.ok = true; L.tentativas = 0; abrirEscuta(); chamarPeloNome(); vigiaSilencio(); return; }
    const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) { calar(); if (fala && fala.fim) { fala.interrompida = true; novaFala().emendou = true; } }   // ele começou outra frase por cima
      if (L.atencao === 'cada' && L.audioEnviado && (sc.modelTurn || sc.outputTranscription)) fecharEscuta();
      if (sc.inputTranscription && sc.inputTranscription.text) { chegouTexto(sc.inputTranscription.text); L.ouvido = txtEu.trim(); marcarFala(); L.mudou && L.mudou(); }
      const audios = (sc.modelTurn && sc.modelTurn.parts || []).filter(p => p.inlineData && /audio/.test(p.inlineData.mimeType || '')), dito = sc.outputTranscription && sc.outputTranscription.text;
      const soFechou = sc.turnComplete && !audios.length && !dito;
      if (soFechou && fala && fala.emendou && !fala.fim) { fala.emendou = false; return; }   // é o fecho da resposta que ele interrompeu
      const f = audios.length || dito || sc.turnComplete ? (fimDaFala(), fala) : null;
      if (f) {
        await f.fim; if (f.interrompida || f !== fala) return;
        if (temVoz(f)) {
          audios.forEach(p => tocar(p.inlineData.data));
          if (dito) { txtEla += dito; f.dito = (f.dito || '') + dito; L.legenda = txtEla.trim(); if (L.calada) mostrar(f, f.dito.trim()); L.mudou && L.mudou(); }
        }
      }
      if (sc.turnComplete) {
        if (L.atencao === 'chamar' && (txtEu || txtEla)) {
          const restante = L.playCtx ? Math.max(0, L.nextT-L.playCtx.currentTime) : 0;
          escuta.abrir(Date.now(),8000+restante*1000);
        }
        L.ouvido = ''; novaFala();
        if (!falando() && L.on && L.estado !== 'espera') { L.estado = L.atencao === 'livre' || escuta.ativa(Date.now()) ? 'ouvindo' : 'espera'; if (L.calada) L.legenda = ''; L.mudou && L.mudou(); }
      }
    }
    if (m.toolCall && m.toolCall.functionCalls) {
      L.estado = 'pensando'; L.mudou && L.mudou();
      fimDaFala(); const f0 = fala; f0.usou = Date.now(); await f0.fim;
      const resp = [];
      for (const f of m.toolCall.functionCalls) {
        let r;
        if (f.name === 'abrir_cotacao_itens') r = await window.roboSys('ui_comando',{cmd:'cotacao',dados:f.args || {}}).catch(e=>({erro:e.message}));
        else if (f.name === 'encerrar_conversa') { r = { ok: true }; setTimeout(parar, 2500); }
        else { try { r = await window.roboSys('robo_executar', { nome: f.name, args: f.args || {}, fala: f0.id }); } catch (e) { r = { erro: e.message }; } }
        if (r && (r.erro || r.ambiguo || r.motivo)) f0.erro = true; else if (CONTA.test(f.name)) f0.conta = true; else f0.agiu = true;
        if (r && r.pedido) window.__pedRobo?.ver(r.pedido, true);
        resp.push({ id: f.id, name: f.name, response: r && typeof r === 'object' ? r : { resultado: r } });
      }
      send({ toolResponse: { functionResponses: resp } }); marcarFala();
      L.depoisFerramenta && L.depoisFerramenta();
    }
    if (m.goAway) { L.renovar = true; try { L.ws.close(); } catch (_) {} }
  }

  async function url() {
    if (!L.semToken) { try { const t = await window.roboSys('ia_token_live', {}); if (t && t.token) { L.viaToken = true; return BASE + 'BidiGenerateContentConstrained?access_token=' + encodeURIComponent(t.token); } } catch (_) {} }
    L.viaToken = false;
    const c = await window.roboSys('ia_chave_live', {});   // último recurso, igual à NOVA completa: só na memória desta tela
    return BASE + 'BidiGenerateContent?key=' + encodeURIComponent(c.k);
  }
  async function iniciar(reconectar) {
    if (L.on && !reconectar) return;
    L.on = true; L.ok = false; L.estado = 'pensando'; aviso('Ligando o modo ao vivo…');
    try {
      const c = await window.roboSys('robo_live_config', {});
      L.calada = c.calada !== false; L.nome = c.nome; L.atencao = window.NovaEscuta.modo(c.atencao);
      if (!L.stream) await microfone();
      if (!L.on) return;
      const destino = await url();
      if (!L.on) return;
      const ws = L.ws = new WebSocket(destino);
      ws.onopen = () => send({ setup: {
        model: 'models/' + c.modelo,
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: c.voz || 'Kore' } } } },
        systemInstruction: { parts: [{ text: c.sistema + ' Quando ele se despedir ("tchau", "valeu, é só isso"), responda curto e chame encerrar_conversa.' }] },
        tools: [{ functionDeclarations: c.ferramentas.concat([{ name:'abrir_cotacao_itens', description:'Abre a NOVA completa na tela de cotação de produtos quando o usuário pede para cotar. Informe a lista ou pedido.', parameters:{ type:'OBJECT', properties:{ pedido:{type:'STRING'}, agente:{type:'STRING',enum:['codex','claude']} } } }, { name: 'encerrar_conversa', description: 'Desliga o modo ao vivo (ele se despediu).', parameters: { type: 'OBJECT', properties: {} } }]) }],
        inputAudioTranscription: {}, outputAudioTranscription: {},
        realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 900 } },
        contextWindowCompression: { slidingWindow: {} },
      } });
      ws.onmessage = aoMensagem;
      ws.onclose = ev => {
        if (!L.on) return;
        const porque = ev.reason || '';
        if (L.viaToken && !L.ok) L.semToken = true;   // token recusado: próxima tentativa pela chave
        if ((L.renovar || !L.ok) && (L.tentativas = (L.tentativas || 0) + 1) <= 3) { L.renovar = false; setTimeout(() => L.on && iniciar(true), 900); return; }
        parar(); aviso('O modo ao vivo caiu' + (porque ? ': ' + porque.slice(0, 100) : '.'));
      };
      ws.onerror = () => {};
    } catch (e) {
      parar();
      aviso(/Permission|NotAllowed/i.test((e.name || '') + e.message) ? 'Libere o microfone para o modo ao vivo.' : 'Não consegui ligar o ao vivo: ' + e.message);
    }
    L.mudou && L.mudou();
  }
  function parar() {
    desligarReconhecedor(); escuta.fechar(); L.audioEnviado = false;
    L.on = false; L.ok = false; L.estado = 'off'; L.nivel = 0; L.tentativas = 0; clearInterval(fimT);
    try { L.ws && L.ws.close(); } catch (_) {} L.ws = null;
    clearTimeout(pausaT); fala = null; limparAudio(); txtEla = ''; txtEu = ''; L.ouvido = '';
    L.mudou && L.mudou();
  }
  L.iniciar = () => iniciar(false); L.parar = parar; L.alternar = () => (L.on ? (L.estado === 'espera' ? abrirEscuta() : parar()) : iniciar(false));
})();
