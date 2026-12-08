/* NOVA — palavras-chave que chamam o resumo ("bom dia", "boa tarde", "boa noite"...). Código puro: roda no navegador
   (window.NovaGatilhos) e no Node (testes). A lista é configurável em Configurar (cfg.resumoPalavras, separada por vírgula). */
(function (root) {
  'use strict';
  const PADRAO = ['bom dia', 'boa tarde', 'boa noite'];
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  // "Bom dia, boa tarde; oi nova" -> ['bom dia','boa tarde','oi nova'] (sem repetidas; 3+ letras; no máximo 4 palavras cada)
  function lerLista(txt) {
    const vistos = new Set(), out = [];
    String(txt == null ? '' : txt).split(/[,;\n]+/).forEach(p => {
      const k = norm(p);
      if (k.length >= 3 && k.split(' ').length <= 4 && !vistos.has(k)) { vistos.add(k); out.push(k); }
    });
    return out;
  }
  // nunca configurado (undefined/null) = as 3 padrão; texto vazio = desligado de propósito
  function palavrasDe(cfg) {
    const t = cfg && cfg.resumoPalavras;
    return t == null ? PADRAO.slice() : lerLista(t);
  }
  // A frase só chama o resumo se for curta: a palavra-chave com até `folga` palavras antes e depois
  // ("nova bom dia" vale; "eu disse bom dia pra ele ontem" não). Devolve a palavra-chave que casou, ou null.
  function casa(texto, lista, folga) {
    const f = folga == null ? 2 : folga, ps = norm(texto).split(' ').filter(Boolean);
    if (!ps.length) return null;
    for (const k of lista || []) {
      const ks = k.split(' ');
      for (let i = 0; i + ks.length <= ps.length; i++) {
        if (i > f || ps.length - (i + ks.length) > f) continue;
        if (ks.every((w, j) => ps[i + j] === w)) return k;
      }
    }
    return null;
  }
  const api = { PADRAO, norm, lerLista, palavrasDe, casa };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NovaGatilhos = api;
})(typeof window !== 'undefined' ? window : this);
