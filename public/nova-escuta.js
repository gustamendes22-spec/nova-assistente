(function (root) {
  'use strict';
  const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const tokens = s => [...String(s || '').matchAll(/[\p{L}\d]+/gu)];
  function chamado(texto, nome = 'NOVA') {
    const fala = tokens(texto), nomeTokens = tokens(nome);
    if (!nomeTokens.length || !nomeTokens.every((t, i) => fala[i] && norm(t[0]) === norm(fala[i][0]))) return null;
    const ultimo = fala[nomeTokens.length - 1];
    return texto.slice(ultimo.index + ultimo[0].length).replace(/^[\s,.!?:;–—-]+/, '').trim();
  }
  const modo = value => ['livre', 'cada'].includes(value) ? value : 'chamar';
  function criarJanela() {
    let ate = 0;
    return {
      abrir(agora, duracao = 8000) { ate = agora + duracao; },
      fechar() { ate = 0; },
      ativa(agora) { return agora < ate; },
      prolongar(agora, duracao) { if (agora < ate) ate = agora + duracao; }
    };
  }
  const api = { chamado, modo, criarJanela };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NovaEscuta = api;
})(globalThis);
