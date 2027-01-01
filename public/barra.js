/* NOVA — barra rápida: a tela. Quem acha e faz é src/barra-rapida.js; a janela é do src/main.js (altura e fechar vão pelo título). */
(() => {
'use strict';
const $ = s => document.getElementById(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), PE = $('pe').textContent, Q = $('q');
async function api(name, args = {}) {
  const r = await fetch('/api/tool', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-nova-token': window.NOVA_TOKEN || '' }, body: JSON.stringify({ name, args }) }).catch(() => { throw new Error('Sem contato com a NOVA.'); });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || 'A NOVA não respondeu.'); return j.result;
}
let L = [], n = 0, vez = 0, fazendo = false, espera = null, antes = 0;
const pe = (t, alerta) => { $('pe').textContent = t || PE; $('pe').classList.toggle('alerta', !!alerta); altura(); };
function altura() { const h = Math.ceil(document.querySelector('main').getBoundingClientRect().height); if (h !== antes) { antes = h; document.title = 'h:' + h + ':' + vez; } }
const fecha = () => { document.title = 'fecha:' + Date.now(); antes = 0; };
function pinta() {
  $('lista').innerHTML = L.map((i, k) => `<button type="button" role="option" id="i${k}" tabindex="-1" data-k="${k}" aria-selected="${k === n}"><span>${esc(i.nome)}</span><small>${esc(i.tipo)}${i.onde ? ' em ' + esc(i.onde) : ''}</small></button>`).join('');
  Q.setAttribute('aria-activedescendant', L.length ? 'i' + n : ''); altura();
}
function busca() {
  const v = ++vez, texto = Q.value;
  return espera = api('barra_buscar', { texto }).then(r => { if (v !== vez) return; L = r.itens; n = 0; $('titulo').textContent = r.titulo; pinta(); pe(); }).catch(e => { if (v === vez) { L = []; pinta(); pe(e.message, true); } });
}
async function vai(k) {
  if (fazendo) return; await espera; const i = L[k]; if (!i) return; fazendo = true;
  const ajuda = /diga também/.test(i.tipo); if (!ajuda) fecha();   // fecha antes: o que abrir fica na frente
  try { const r = await api('barra_fazer', { id: i.id }); if (r.fica) pe(r.aviso, true); } catch (e) { api('barra_falhou', { texto: e.message }).catch(() => {}); } fazendo = false;
}
Q.addEventListener('input', busca);
addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (L.length) { n = (n + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length; pinta(); } }
  else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const k = n, v = vez; Promise.resolve(espera).then(() => vai(v === vez ? n : k)); }
  else if (e.key === 'Escape') { e.preventDefault(); fecha(); }
  else if (e.key === 'Tab') e.preventDefault();
});
$('lista').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) vai(+b.dataset.k); });
$('lista').addEventListener('pointermove', e => { const b = e.target.closest('[data-k]'); if (b && +b.dataset.k !== n) { n = +b.dataset.k; pinta(); } });
// a janela é reaproveitada: cada vez que abre, começa limpa e relê o que ele mais usa
window.__barraAbre = () => { Q.value = ''; fazendo = false; antes = 0; Q.focus(); return busca(); };
document.fonts?.ready.then(altura); window.__barraAbre();
})();
