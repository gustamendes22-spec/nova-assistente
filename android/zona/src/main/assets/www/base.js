/* Vigia da Vaga: o mínimo que a tela da zona azul espera encontrar em volta dela. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, reg = {}; let t = 0;
  window.ICO = { ok: sv('<path d="m5 12.500 4.500 4.500L19 7"/>'), lixo: sv('<path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5"/>'), mais: sv('<path d="M12 5v14M5 12h14"/>'), volta: sv('<path d="M15 5l-7 7 7 7"/>') };
  window.Telas = { atual: 'conversa', registrar(n, x) { reg[n] = x; }, ir(n) { if (!reg[n]) return; Telas.atual = n; reg[n].abrir(); } };
  window.aviso = x => { $('aviso').textContent = x; $('aviso').classList.add('on'); clearTimeout(t); t = setTimeout(() => $('aviso').classList.remove('on'), 4200); };
  window.Sinc = {}; window.Pecas = { voltar: () => false }; window.__novaVoltar = () => window.Pecas.voltar(); window.__novaAcao = () => {}; window.__novaAlerta = () => {};
})();
