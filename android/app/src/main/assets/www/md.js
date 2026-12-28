/* GERADO por android/gerar-nucleo.js a partir de public/estudo.js — não edite aqui. */
const md = (() => {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
function md(t) {
  const inl = x => { const cod = []; return esc(x).replace(/`([^`]+)`/g, (_, c) => { cod.push(c); return `\u0001${cod.length - 1}\u0001`; }).replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, '<a href="$2" data-u>$1</a>').replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" data-u>$2</a>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[\s(])[*_]([^*_\s][^*_]*)[*_](?=[\s).,;:!?]|$)/g, '$1<em>$2</em>').replace(/\u0001(\d+)\u0001/g, (_, i) => `<code>${cod[i]}</code>`); };
  const L = String(t || '').replace(/\r/g, '').split('\n'); let o = '', i = 0; const cel = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  while (i < L.length) {
    const l = L[i]; let m;
    if (/^\s*```/.test(l)) { let c = ''; i++; while (i < L.length && !/^\s*```/.test(L[i])) c += L[i++] + '\n'; i++; o += `<pre><code>${esc(c.replace(/\n$/, ''))}</code></pre>`; continue; }
    if (!l.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { i++; continue; }
    if ((m = l.match(/^\s*#{1,6}\s+(.*)/))) { o += `<h4>${inl(m[1])}</h4>`; i++; continue; }
    if (l.includes('|') && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || '')) { const h = cel(l); i += 2; let b = ''; while (i < L.length && L[i].includes('|')) b += `<tr>${cel(L[i++]).map(c => `<td>${inl(c)}</td>`).join('')}</tr>`; o += `<div class="tb"><table><thead><tr>${h.map(c => `<th>${inl(c)}</th>`).join('')}</tr></thead><tbody>${b}</tbody></table></div>`; continue; }
    if (/^\s*>/.test(l)) { let b = ''; while (i < L.length && /^\s*>/.test(L[i])) b += L[i++].replace(/^\s*>\s?/, '') + '\n'; o += `<blockquote>${md(b)}</blockquote>`; continue; }
    if ((m = l.match(/^\s*(?:([-*+•])|(\d+)[.)])\s+/))) {
      const tag = m[1] ? 'ul' : 'ol', re = m[1] ? /^\s*[-*+•]\s+/ : /^\s*\d+[.)]\s+/, ini = m[2]; let b = '';
      while (i < L.length && (re.test(L[i]) || b && /^\s{2,}\S/.test(L[i]))) { if (re.test(L[i])) b += (b ? '</li>' : '') + '<li>' + inl(L[i].replace(re, '')); else { const s = L[i].match(/^\s+(?:[-*+•]|\d+[.)])\s+(.*)/); b += '<br>' + (s ? '– ' + inl(s[1]) : inl(L[i].trim())); } i++; if (i < L.length - 1 && !L[i].trim() && re.test(L[i + 1])) i++; }
      o += `<${tag}${tag === 'ol' && +ini > 1 ? ` start="${+ini}"` : ''}>${b}</li></${tag}>`; continue; }
    let p = ''; while (i < L.length && L[i].trim() && !/^\s*(```|#{1,6}\s|>|[-*+•]\s|\d+[.)]\s)/.test(L[i]) && !(L[i].includes('|') && /^\s*\|?\s*:?-{2,}/.test(L[i + 1] || ''))) p += (p ? '<br>' : '') + inl(L[i++].trim()); if (!p) p = inl(L[i++]); o += `<p>${p}</p>`;
  }
  return `<div class="md">${o}</div>`;
}
return md;
})();
