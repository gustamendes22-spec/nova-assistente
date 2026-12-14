import './nova-palmas-detector.js';

class Palmas extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.analisar = globalThis.NovaPalmas.criarDetector(options.processorOptions?.sensibilidade);
    this.n = 0; this.soma = 0; this.max = 0; this.diff = 0; this.ant = 0; this.total = 0;
    this.janela = Math.round(sampleRate * .008);
  }
  process(inputs) {
    const canal = inputs[0]?.[0];
    if (!canal) return true;
    for (const x of canal) {
      this.soma += x*x; this.max = Math.max(this.max, Math.abs(x));
      const d = x-this.ant;
      this.diff += d*d; this.ant = x;
      if (++this.n < this.janela) continue;
      this.total += this.n;
      if (this.analisar({ agora: this.total*1000/sampleRate, rms: Math.sqrt(this.soma/this.n),
        pico: this.max, agudo: Math.sqrt(this.diff/(this.soma || 1)) })) this.port.postMessage('duas_palmas');
      this.n = 0; this.soma = 0; this.max = 0; this.diff = 0;
    }
    return true;
  }
}
registerProcessor('nova-palmas', Palmas);
