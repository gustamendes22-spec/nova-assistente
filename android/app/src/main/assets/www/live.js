/* NOVA (celular) — modo Live: conversa ao vivo com o Gemini Live, com a mesma voz do modo Live do PC.
   A chave nunca vem para esta tela: o Android cria um token temporário (uso único, 30 min) com a chave do cofre.
   Se o Google recusar o token, usa a chave só na memória da tela (igual ao PC) — nunca é salva aqui. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const N = window.NovaNative || null;
  const V = window.NOVA;
  if (!V) return;
  const BASE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.';
  const RESERVA = 'gemini-2.5-flash-native-audio-preview-12-2025';
  const Live = window.Live = { on: false };
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const bytes = b => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const send = o => { try { Live.ws && Live.ws.readyState === 1 && Live.ws.send(JSON.stringify(o)); } catch (_) {} };

  async function modelo() {
    const salvo = V.ls.get('liveModelo', null);
    if (salvo && Date.now() - (salvo.em || 0) < 3 * 864e5) return salvo.m;
    try {
      const r = await V.nativo('gemini', 'models?pageSize=300', null, 20000);
      const ms = (JSON.parse(r.texto).models || []).filter(m => (m.supportedGenerationMethods || []).includes('bidiGenerateContent')).map(m => m.name.replace(/^models\//, ''));
      const nat = ms.filter(n => /native-audio/.test(n));
      const m = (nat.length ? nat : ms).sort().reverse()[0] || RESERVA;
      V.ls.set('liveModelo', { m, em: Date.now() }); return m;
    } catch (_) { return RESERVA; }
  }
  async function url() {
    if (!Live.semToken) {
      try { const r = await V.esperar(id => N.liveToken(id), 20000); if (r.status === 200 && r.texto) { Live.viaToken = true; return BASE + 'BidiGenerateContentConstrained?access_token=' + encodeURIComponent(r.texto); } } catch (_) {}
    }
    Live.viaToken = false;
    const k = N.liveChave(); if (!k) throw new Error('sem chave do Gemini');
    return BASE + 'BidiGenerateContent?key=' + encodeURIComponent(k);
  }

  /* ---------- áudio ---------- */
  async function microfone() {
    Live.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    const ctx = Live.micCtx = new AudioContext({ sampleRate: 16000 });
    const src = ctx.createMediaStreamSource(Live.stream);
    const envia = f32 => {
      let soma = 0; const i16 = new Int16Array(f32.length);
      for (let i = 0; i < f32.length; i++) { const v = Math.max(-1, Math.min(1, f32[i])); i16[i] = v * 0x7fff; soma += v * v; }
      const rms = Math.sqrt(soma / f32.length);
      if (!falando()) window.__vozNivel = Math.min(1, rms * 12);
      // enquanto ela fala, o som dela não volta pelo microfone (a não ser que você fale alto para interromper)
      const mudo = falando() && rms < 0.08;
      send({ realtimeInput: { audio: { data: b64(new Uint8Array((mudo ? new Int16Array(i16.length) : i16).buffer)), mimeType: 'audio/pcm;rate=16000' } } });
    };
    try {
      const code = 'class P extends AudioWorkletProcessor{constructor(){super();this.b=[];this.n=0}process(i){const c=i[0]&&i[0][0];if(c){this.b.push(c.slice(0));this.n+=c.length;if(this.n>=1600){const o=new Float32Array(this.n);let k=0;for(const x of this.b){o.set(x,k);k+=x.length}this.port.postMessage(o);this.b=[];this.n=0}}return true}}registerProcessor("cap",P);';
      await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'application/javascript' })));
      const node = new AudioWorkletNode(ctx, 'cap'); node.port.onmessage = e => envia(e.data); src.connect(node);
    } catch (_) {
      const sp = ctx.createScriptProcessor(2048, 1, 1); sp.onaudioprocess = e => envia(e.inputBuffer.getChannelData(0));
      src.connect(sp); sp.connect(ctx.destination);
    }
    Live.playCtx = new AudioContext({ sampleRate: 24000 }); Live.nextT = 0; Live.fontes = [];
    try { await Live.playCtx.resume(); } catch (_) {}
  }
  const falando = () => !!(Live.playCtx && Live.fontes && Live.fontes.length && Live.nextT > Live.playCtx.currentTime + 0.02);
  function tocar(b) {
    const ctx = Live.playCtx; if (!ctx) return;
    const u = bytes(b); const i16 = new Int16Array(u.buffer, u.byteOffset, Math.floor(u.length / 2));
    const buf = ctx.createBuffer(1, i16.length, 24000); const ch = buf.getChannelData(0); let soma = 0;
    for (let i = 0; i < i16.length; i++) { ch[i] = i16[i] / 0x8000; soma += ch[i] * ch[i]; }
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination);
    Live.nextT = Math.max(ctx.currentTime + 0.03, Live.nextT); s.start(Live.nextT); Live.nextT += buf.duration;
    Live.fontes.push(s); V.setEstado('speaking', 'Ao vivo');
    window.__vozNivel = Math.min(1, Math.sqrt(soma / Math.max(1, i16.length)) * 5);
    s.onended = () => { Live.fontes = Live.fontes.filter(x => x !== s); if (!Live.fontes.length && Live.on) V.setEstado('listening', 'Ao vivo · pode falar'); };
  }
  function calar() { (Live.fontes || []).forEach(s => { try { s.stop(); } catch (_) {} }); Live.fontes = []; if (Live.playCtx) Live.nextT = Live.playCtx.currentTime; }
  function limparAudio() {
    calar();
    try { Live.stream && Live.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    try { Live.micCtx && Live.micCtx.close(); } catch (_) {}
    try { Live.playCtx && Live.playCtx.close(); } catch (_) {}
    Live.stream = Live.micCtx = Live.playCtx = null;
  }

  /* ---------- conversa ---------- */
  let textoEla = '', textoEu = '', bolhaEla = null, bolhaEu = null;
  function fecharTurno() {
    if (textoEu.trim()) { V.lembrar('user', textoEu.trim()); V.guardarChat(textoEu.trim(), 'eu'); }
    if (textoEla.trim()) { V.lembrar('assistant', textoEla.trim()); V.guardarChat(textoEla.trim(), 'ela'); }
    textoEla = ''; textoEu = ''; bolhaEla = null; bolhaEu = null;
  }
  async function aoMensagem(ev) {
    let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text()); } catch (_) { return; }
    if (m.setupComplete) {
      Live.ok = true; Live.tentativas = 0; V.setEstado('listening', 'Ao vivo · pode falar');
      if (Live.primeiro) { send({ clientContent: { turns: [{ role: 'user', parts: [{ text: Live.primeiro }] }], turnComplete: true } }); Live.primeiro = null; }
      return;
    }
    const sc = m.serverContent;
    if (sc) {
      if (sc.interrupted) calar();
      (sc.modelTurn && sc.modelTurn.parts || []).forEach(p => { if (p.inlineData && /audio/.test(p.inlineData.mimeType || '')) tocar(p.inlineData.data); });
      if (sc.inputTranscription && sc.inputTranscription.text) { textoEu += sc.inputTranscription.text;
        if (!bolhaEu) bolhaEu = V.addMsg(textoEu.trim() || '…', 'eu', false); else bolhaEu.textContent = textoEu.trim(); }
      if (sc.outputTranscription && sc.outputTranscription.text) { textoEla += sc.outputTranscription.text;
        if (!bolhaEla) bolhaEla = V.addMsg(textoEla.trim() || '…', 'ela', false); else { bolhaEla.textContent = textoEla.trim(); $('fala').textContent = textoEla.trim(); } }
      if (sc.turnComplete) fecharTurno();
    }
    if (m.toolCall && m.toolCall.functionCalls) {
      const respostas = [];
      for (const f of m.toolCall.functionCalls) respostas.push({ id: f.id, name: f.name, response: await V.executar(f.name, f.args) });
      send({ toolResponse: { functionResponses: respostas } });
      V.pintarListas && V.pintarListas();
    }
    if (m.goAway) { Live.renovar = true; try { Live.ws.close(); } catch (_) {} }
  }

  async function iniciar(op = {}) {
    if (Live.on && !op.reconectar) return;
    if (!N || !V.temChave('gemini')) { V.addMsg('Para o modo Live, salve a chave do Gemini na engrenagem.', 'sis', false); if (op.seFalhar) op.seFalhar(); return; }
    try { N.calar(); N.pararOuvir(); } catch (_) {}
    Live.on = true; Live.ok = false; Live.primeiro = op.primeiro || Live.primeiro || null; Live.seFalhar = op.seFalhar || null;
    $('bLive').classList.add('on'); V.setEstado('thinking', 'Conectando ao vivo');
    try { N.telaAcesa && N.telaAcesa(true); } catch (_) {}
    try {
      if (!Live.stream) await microfone();
      const m = await modelo();
      const ws = Live.ws = new WebSocket(await url());
      ws.onopen = () => send({ setup: {
        model: 'models/' + m,
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: V.cfg.vozLive || 'Kore' } } } },
        systemInstruction: { parts: [{ text: V.sistema(true) + ' Você está no modo ao vivo (voz).' + (V.hist.length ? ' Conversa recente: ' + V.hist.slice(-6).map(h => (h.role === 'user' ? 'Ele: ' : 'Você: ') + h.content).join(' | ') : '') }] },
        tools: [{ functionDeclarations: V.TOOLS.concat(V.TOOL_LIVE_EXTRA) }],
        inputAudioTranscription: {}, outputAudioTranscription: {},
        realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: 700 } },
        contextWindowCompression: { slidingWindow: {} },
      } });
      ws.onmessage = aoMensagem;
      ws.onclose = ev => {
        if (!Live.on) return;
        const porque = ev.reason || '';
        if (Live.viaToken && !Live.ok && !Live.semToken) Live.semToken = true;   // token recusado: tenta pela chave
        if (/model|not found|not supported/i.test(porque)) V.ls.set('liveModelo', null);
        if ((Live.renovar || !Live.ok) && (Live.tentativas = (Live.tentativas || 0) + 1) <= 3) { Live.renovar = false; setTimeout(() => Live.on && iniciar({ reconectar: true }), 900); return; }
        const f = Live.seFalhar; parar();
        V.addMsg('O modo ao vivo caiu' + (porque ? ': ' + porque.slice(0, 120) : '.') + ' Voltei ao modo normal.', 'sis', false);
        if (f) f();
      };
      ws.onerror = () => {};
    } catch (e) {
      const f = Live.seFalhar; parar();
      V.addMsg(/Permission|NotAllowed/i.test(e.name + e.message) ? 'O Live precisa do microfone: permita nas configurações do Android.' : 'Não consegui abrir o modo ao vivo: ' + e.message, 'sis', false);
      if (f) f();
    }
  }
  function parar() {
    Live.on = false; Live.primeiro = null; Live.seFalhar = null; Live.tentativas = 0;
    try { Live.ws && Live.ws.close(); } catch (_) {} Live.ws = null;
    limparAudio(); fecharTurno();
    $('bLive').classList.remove('on'); V.setEstado('idle');
    try { N && N.telaAcesa && N.telaAcesa(false); } catch (_) {}
  }
  Live.iniciar = iniciar; Live.parar = parar;
  Live.enviarTexto = t => { V.addMsg(t, 'eu'); V.lembrar('user', t); send({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } }); };
  $('bLive').addEventListener('click', () => { Live.on ? parar() : iniciar(); });
})();
