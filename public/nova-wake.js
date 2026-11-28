/* NOVA — palavra de ativação tolerante: o reconhecedor de voz às vezes entende "logo", "novo", "nora"…
   no lugar de "Nova". Aqui a ativação aceita:
   - a palavra exata em qualquer lugar da frase (como antes);
   - uma palavra parecida (1 letra de diferença) nas 2 primeiras palavras;
   - trocas comuns conhecidas e as que o usuário cadastrar, só como PRIMEIRA palavra (evita disparar à toa).
   Também olha as várias interpretações que o reconhecedor devolve, não só a primeira. */
(function (root) {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  // trocas comuns do reconhecedor pt-BR para "Nova"
  const COMUNS_NOVA = ['nova', 'novo', 'nove', 'novas', 'noa', 'nora', 'nossa nova', 'lova', 'bova', 'jova', 'noba', 'nuova', 'novoa', 'logo', 'loba', 'roba', 'nola', 'ova', 'no va', 'know va', 'nova nova'];
  function variantes(nome, extras) {
    const n = norm(nome);
    const base = n === 'nova' ? COMUNS_NOVA : [];
    return [...new Set([...base, ...String(extras || '').split(/[,;\n]+/).map(norm).filter(Boolean)])].filter(v => v !== n);
  }
  /** Procura a palavra de ativação. alts = [texto1, texto2, …] (interpretações). Devolve { depois, ouvido, como } ou null. */
  function achar(alts, nome, extras) {
    const w = norm(nome); if (!w) return null;
    const lista = (Array.isArray(alts) ? alts : [alts]).map(String).filter(Boolean);
    const vs = variantes(nome, extras);
    const resto = (palavras, k) => palavras.slice(k).join(' ');
    // 1) exata em qualquer interpretação (prioridade)
    for (const t of lista) {
      const p = norm(t).split(' '), wp = w.split(' ');
      for (let i = 0; i + wp.length <= p.length; i++) if (p.slice(i, i + wp.length).join(' ') === w) return { depois: depoisOriginal(t, i + wp.length), ouvido: t, como: 'exata' };
    }
    // 2) parecida (1 letra) nas duas primeiras palavras — só para nomes de 4+ letras
    if (w.length >= 4 && !w.includes(' ')) for (const t of lista) {
      const p = norm(t).split(' ');
      for (let i = 0; i < Math.min(2, p.length); i++) if (p[i].length >= 3 && lev(p[i], w) <= 1) return { depois: depoisOriginal(t, i + 1), ouvido: t, como: 'parecida' };
    }
    // 3) trocas conhecidas / cadastradas: só como primeira(s) palavra(s)
    for (const t of lista) {
      const p = norm(t).split(' ');
      for (const v of vs) { const vp = v.split(' '); if (p.slice(0, vp.length).join(' ') === v) return { depois: depoisOriginal(t, vp.length), ouvido: t, como: 'troca' }; }
    }
    return null;
  }
  // devolve o texto original (com acentos/pontuação) depois da k-ésima palavra
  function depoisOriginal(t, k) {
    const toks = String(t).trim().split(/\s+/); let n = 0, i = 0;
    while (i < toks.length && n < k) { if (norm(toks[i])) n++; i++; }
    return toks.slice(i).join(' ').replace(/^[\s,.!?;:]+/, '').trim();
  }
  const api = { achar, variantes, norm, lev };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.novaWake = api;
})(typeof window !== 'undefined' ? window : globalThis);
