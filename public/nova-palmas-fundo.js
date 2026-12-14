(() => {
  let audio = null, stream = null, sensor = null, cancelado = false, versao = 0;
  let ativo = '', falha = '';
  async function sys(name, args = {}) {
    const res = await fetch('/api/tool', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nova-Token': window.NOVA_TOKEN },
      body: JSON.stringify({ name, args })
    });
    const dados = await res.json();
    if (!res.ok || dados.error) throw new Error(dados.error || 'Sensor indisponível.');
    return dados.result;
  }
  function parar() {
    sensor?.disconnect();
    stream?.getTracks().forEach(t => t.stop());
    audio?.close().catch(() => {});
    audio = stream = sensor = null;
    ativo = '';
  }
  async function configurar() {
    let modo = '';
    try {
      const config = await sys('palmas_estado');
      if (cancelado) return;
      modo = config && config.escutar ? config.sensibilidade : '';
      if (!modo) falha = '';
      if (ativo === modo || (modo && falha === modo)) return;
      falha = '';
      parar();
      if (!modo) return;
      const id = ++versao;
      ativo = modo;
      const entrada = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 }
      });
      if (cancelado || id !== versao) { entrada.getTracks().forEach(t => t.stop()); return; }
      stream = entrada;
      audio = new AudioContext({ sampleRate: 16000 });
      await audio.audioWorklet.addModule('/nova-palmas-worklet.js');
      if (cancelado || id !== versao) return;
      sensor = new AudioWorkletNode(audio, 'nova-palmas', { processorOptions: { sensibilidade: modo } });
      const silencio = audio.createGain(); silencio.gain.value = 0;
      audio.createMediaStreamSource(stream).connect(sensor).connect(silencio).connect(audio.destination);
      sensor.port.onmessage = e => { if (e.data === 'duas_palmas') sys('palmas_detectadas').catch(() => {}); };
      await audio.resume();
      await sys('palmas_sensor', { status: 'ouvindo' });
    } catch (e) {
      parar(); falha = modo;
      await sys('palmas_sensor', { status: 'erro', erro: String(e.message || e).slice(0, 180) }).catch(() => {});
    }
  }
  async function vigiar() {
    if (cancelado) return;
    await configurar();
    if (!cancelado) setTimeout(vigiar, ativo ? 1400 : 4500);
  }
  window.addEventListener('pagehide', () => { cancelado = true; versao++; parar(); });
  vigiar();
})();
