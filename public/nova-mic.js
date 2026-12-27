/* NOVA — o microfone de "falar e soltar" (robô e modo trabalho): grava até ele parar de falar, manda para virar texto e devolve o texto.
   Aqui só se ouve e se desenha (símbolo "Traço único"); quem decide o que fazer com o texto é a tela que chamou. O áudio não é guardado. */
(function () {
  const PI = Math.PI, mix = (a, b, u) => a + (b - a) * u, quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- o símbolo: um traço só, que é microfone parado, onda ouvindo e visto quando entende ---------- */
  const mic = g => { g.beginPath(); g.moveTo(10.5, 20); g.bezierCurveTo(10.5, 39, 37.5, 39, 37.5, 20); g.moveTo(24, 34.4); g.lineTo(24, 43); g.moveTo(17.6, 11); g.arc(24, 11, 6.4, PI, 0); g.lineTo(30.4, 21); g.arc(24, 21, 6.4, 0, PI); g.lineTo(17.6, 11); g.stroke(); };
  function visto(g, k) { const P = [[13, 25], [21, 33], [36, 16]], L = [11.3, 22.7]; let d = 34 * k; g.beginPath(); g.moveTo(...P[0]); for (let i = 0; i < 2 && d > 0; i++) { const f = Math.min(1, d / L[i]); g.lineTo(mix(P[i][0], P[i + 1][0], f), mix(P[i][1], P[i + 1][1], f)); d -= L[i]; } g.stroke(); }
  function simbolo(cv) {
    const g = cv.getContext('2d'); let estado = '', desde = 0, voz = 0, alvo = 0, raf = 0;
    function pintar(agora) {
      raf = 0; if (!cv.isConnected) return;
      const px = Math.round((cv.clientWidth || 24) * Math.max(2, devicePixelRatio || 1)); if (cv.width !== px) cv.width = cv.height = px;
      const t = (agora - desde) / 1000, cor = getComputedStyle(cv).color; voz += (alvo - voz) * .25;
      g.setTransform(px / 48, 0, 0, px / 48, 0, 0); g.clearRect(0, 0, 48, 48); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = cor; g.lineWidth = 3.2; g.setLineDash([]); g.globalAlpha = 1;
      if (estado === 'ouvindo') { g.beginPath(); for (let i = 0; i <= 90; i++) { const u = i / 90, x = mix(4, 44, u), y = 24 + Math.sin(u * PI) * (2 + voz * 14) * Math.sin(u * 19 - (quieto() ? 0 : t * 9)); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }
      else if (estado === 'entendendo') { g.globalAlpha = .32; mic(g); g.globalAlpha = 1; g.setLineDash([26, 84]); g.lineDashOffset = quieto() ? 0 : -t * 95; mic(g); }
      else if (estado === 'pronto') { g.lineWidth = 4.2; visto(g, quieto() ? 1 : Math.min(1, t / .3)); if (t > 1) return set('parado'); }
      else return mic(g);   // parado: desenha uma vez e não gasta mais nada
      raf = requestAnimationFrame(pintar);
    }
    function set(e) { if (e === estado) return; estado = e; desde = performance.now(); alvo = 0; cv.dataset.mic = e; if (!raf) raf = requestAnimationFrame(pintar); }
    set('parado'); return { set, voz: v => { alvo = v; }, redesenha: () => { if (!raf) raf = requestAnimationFrame(pintar); }, get estado() { return estado; } };
  }

  /* ---------- gravar: termina quando ele para de falar, quando clica de novo ou no tempo máximo ---------- */
  let vez = null;   // uma gravação por vez nesta janela
  const RECUSA = { NotAllowedError: 'O Windows ou a NOVA não deixou usar o microfone. Libere em Configurações do Windows, Privacidade, Microfone.', NotFoundError: 'Não achei nenhum microfone ligado neste PC.', NotReadableError: 'Outro programa está usando o microfone.' };
  async function gravar({ silencio = 1600, espera = 7000, maximo = 90000, aoVoz = () => {} } = {}) {
    if (vez) vez.cancelar();
    const eu = vez = { cancelado: false, parar() { this.pare = true; }, cancelar() { this.cancelado = this.pare = true; } };
    let som; try { som = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
    catch (e) { if (vez === eu) vez = null; throw new Error(RECUSA[e.name] || 'Não consegui usar o microfone.'); }
    const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(som).connect(an); ac.resume().catch(() => {});
    const tipo = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '', r = new MediaRecorder(som, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: 32000 }), partes = [];
    const fim = new Promise(ok => { r.onstop = ok; }); r.ondataavailable = e => { if (e.data && e.data.size) partes.push(e.data); };
    const dados = new Float32Array(an.fftSize), t0 = performance.now(); const hist = []; let pico = 0, falou = 0, ultima = 0; r.start(400);
    try {
      await new Promise(ok => { const id = setInterval(() => {
        const t = performance.now() - t0; an.getFloatTimeDomainData(dados); let s = 0; for (const x of dados) s += x * x; const n = Math.sqrt(s / dados.length);
        hist.push(n); if (hist.length > 40) hist.shift(); pico = Math.max(n, pico * .995);
        const voz = n > Math.max(.012, Math.min(...hist) * 2.5, pico * .12);   // o "silêncio" desta sala: o mínimo dos últimos 2 s (o Windows aumenta o chiado sozinho quando ele se cala)
        if (voz) { falou += 50; ultima = t; } aoVoz(Math.min(1, n * 9), falou >= 150);
        if (eu.pare || !som.active || t > maximo || (falou >= 150 ? t - ultima > silencio : t > espera)) { clearInterval(id); ok(); }
      }, 50); });
    } finally { if (r.state !== 'inactive') r.stop(); else r.onstop && r.onstop(); await fim; som.getTracks().forEach(x => x.stop()); ac.close().catch(() => {}); if (vez === eu) vez = null; }
    if (eu.cancelado) return null;
    // clicou para terminar: manda mesmo que a voz tenha sido baixa (quem decide se há fala é a transcrição)
    return falou < 150 && !eu.pare ? { vazio: true } : { blob: new Blob(partes, { type: tipo || r.mimeType || 'audio/webm' }) };
  }
  const base64 = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1] || ''); f.onerror = () => no(new Error('Não consegui ler a gravação.')); f.readAsDataURL(b); });

  /* ---------- tudo junto. chamar(nome, args) = como esta tela fala com a NOVA. Devolve o texto, ou '' se não ouviu nada, ou null se cancelou ---------- */
  async function ouvir(chamar, { icone, aoEstado = () => {}, aoVoz, ...op } = {}) {
    const muda = e => { icone && icone.set(e); aoEstado(e); };
    try {
      muda('ouvindo'); const g = await gravar({ ...op, aoVoz: (v, f) => { icone && icone.voz(v); aoVoz && aoVoz(v, f); } });
      if (!g || g.vazio) { muda('parado'); return g ? '' : null; }
      muda('entendendo'); const r = await chamar('voz_transcrever', { b64: await base64(g.blob), mime: g.blob.type });
      muda(r.texto ? 'pronto' : 'parado'); return r.texto || '';
    } catch (e) { muda('parado'); throw e; }
  }
  window.NovaMic = { simbolo, ouvir, parar: () => vez && vez.parar(), cancelar: () => vez && vez.cancelar(), get gravando() { return !!vez; } };
})();
