(function (root) {
  'use strict';
  // Recebe janelas de 8 ms, nunca guarda a forma de onda. Uma palma tem ataque forte,
  // bastante agudo e cauda curta. O par precisa de uma pausa e de duas batidas separadas.
  function criarDetector(sensibilidade = 'normal') {
    const ganho = { baixa: 1.4, normal: 1, alta: .73 }[sensibilidade] || 1;
    let piso = .003, inicio = null, pico = 0, agudo = 0, anterior = -Infinity;
    let ultimaPalma = -Infinity, bloqueio = 0, silencio = 0;
    return function analisar({ agora, rms, pico: max, agudo: alta }) {
      const limite = Math.max(.028 * ganho, piso * 5.8 * ganho);
      if (agora < bloqueio) return false;
      if (inicio === null) {
        if (rms < limite) {
          piso = Math.min(.030, piso * .985 + rms * .015);
          silencio += 8;
          return false;
        }
        if (silencio >= 24 && max > Math.max(.10 * ganho, rms * 1.85) && alta > .48) {
          inicio = agora; pico = max; agudo = alta;
        }
        silencio = 0;
        return false;
      }
      pico = Math.max(pico, max); agudo = Math.max(agudo, alta);
      const intervalo = agora - inicio;
      if (rms >= limite * .73 && intervalo < 80) return false;
      const fim = inicio;
      inicio = null;
      if (intervalo >= 80 || pico < .12 * ganho || agudo < .53 || fim - anterior < 135) {
        if (intervalo >= 80) ultimaPalma = -Infinity;
        return false;
      }
      anterior = fim;
      const delta = fim - ultimaPalma;
      ultimaPalma = fim;
      if (delta < 145 || delta > 560) return false;
      ultimaPalma = -Infinity; bloqueio = agora + 1800;
      return true;
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { criarDetector };
  else root.NovaPalmas = { criarDetector };
})(globalThis);
