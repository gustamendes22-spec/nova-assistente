(function (root) {
  'use strict';
  const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const tokens = s => [...String(s || '').matchAll(/[\p{L}\d]+/gu)];
  // saudações curtas que podem vir antes do nome ("Ô Nova", "Ei Nova", "Oi Nova", "Ok Nova", "E aí Nova")
  const SAUDACOES = [['o'], ['oi'], ['ei'], ['ey'], ['hey'], ['ok'], ['okay'], ['ola'], ['alo'], ['opa'], ['fala'], ['e', 'ai'], ['ai']];
  function chamado(texto, nome = 'NOVA') {
    const fala = tokens(texto), nomeTokens = tokens(nome);
    if (!nomeTokens.length) return null;
    const comeca = k => nomeTokens.every((t, i) => fala[k + i] && norm(t[0]) === norm(fala[k + i][0]));
    let k = 0;
    if (!comeca(0)) {
      const s = SAUDACOES.find(sq => sq.every((w, i) => fala[i] && norm(fala[i][0]) === w) && comeca(sq.length));
      if (!s) return null;
      k = s.length;
    }
    const ultimo = fala[k + nomeTokens.length - 1];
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
