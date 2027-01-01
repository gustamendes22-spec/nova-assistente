/* NOVA — barra rápida: a tela. Quem acha e faz é src/barra-rapida.js; a janela é do src/main.js (altura e fechar vão pelo título). */
(() => {
'use strict';
const $ = s => document.getElementById(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), PE = $('pe').textContent, Q = $('q');
async function api(name, args = {}) {
  const r = await fetch('/api/tool', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-nova-token': window.NOVA_TOKEN || '' }, body: JSON.stringify({ name, args }) }).catch(() => { throw new Error('Sem contato com a NOVA.'); });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || 'A NOVA não respondeu.'); return j.result;
}
const M = window.NovaMic, ic = M && M.simbolo($('mic').firstElementChild); let falando = false, tSo = 0;
let L = [], n = 0, vez = 0, fazendo = false, espera = null, antes = 0;
const pe = (t, alerta) => { $('pe').textContent = t || PE; $('pe').classList.toggle('alerta', !!alerta); altura(); };
function altura() { const h = Math.ceil(document.querySelector('main').getBoundingClientRect().height); if (h !== antes) { antes = h; document.title = 'h:' + h + ':' + vez; } }
const fecha = () => { document.title = 'fecha:' + Date.now(); antes = 0; };
function pinta() {
  $('lista').innerHTML = L.map((i, k) => `<button type="button" role="option" id="i${k}" tabindex="-1" data-k="${k}" aria-selected="${k === n}"><span>${esc(i.nome)}</span><small>${esc(i.tipo)}${i.onde ? ' em ' + esc(i.onde) : ''}</small></button>`).join('');
  Q.setAttribute('aria-activedescendant', L.length ? 'i' + n : ''); altura();
}
const calma = () => { clearTimeout(tSo); tSo = 0; $('pe').classList.remove('conta'); };
function busca(voz) {
  calma(); const v = ++vez, texto = voz || Q.value;
  return espera = api('barra_buscar', { texto, ...(voz ? { voz: true } : {}) }).then(r => { if (v !== vez) return; L = r.itens; n = 0; $('titulo').textContent = r.titulo; if (voz) Q.value = r.entendi; pinta(); pe(); if (r.sozinho) { pe(`Abrindo ${L[0].nome}. Esc para cancelar`, true); $('pe').classList.add('conta'); tSo = setTimeout(() => { calma(); vai(0); }, 1300); } }).catch(e => { if (v === vez) { L = []; pinta(); pe(e.message, true); } });
}
async function vai(k) {
  calma(); if (fazendo) return; await espera; const i = L[k]; if (!i) return; fazendo = true;
  const ajuda = /diga também/.test(i.tipo); if (!ajuda) fecha();   // fecha antes: o que abrir fica na frente
  try { const r = await api('barra_fazer', { id: i.id }); if (r.fica) pe(r.aviso, true); } catch (e) { api('barra_falhou', { texto: e.message }).catch(() => {}); } fazendo = false;
}
// falar: pelo botão ou apertando o atalho de novo. O áudio vira texto e é esquecido; quem acha é a mesma busca
async function falar() {
  if (!M) return; if (falando) return M.parar(); calma(); falando = true; vez++; Q.value = ''; Q.placeholder = 'Pode falar'; pe('Ouvindo. Paro sozinha quando você terminar', true); let t = null, erro = '';
  try { t = await M.ouvir((nome, a) => api(nome, { ...a, barra: true }), { icone: ic, silencio: 900, aoEstado: e => { $('mic').setAttribute('aria-pressed', e === 'ouvindo'); if (e === 'entendendo') { Q.placeholder = 'Entendendo'; pe('Entendendo', true); } } }); } catch (e) { erro = e.message; }
  falando = false; Q.placeholder = DICA; $('mic').setAttribute('aria-pressed', false); if (document.hidden && t === null) return; Q.focus(); if (erro) return pe(erro, true); if (t === null) return pe(); if (!t) return pe('Não ouvi nada. Fale de novo ou escreva', true); return busca(t);
}
const DICA = Q.placeholder; if (M) $('mic').addEventListener('click', e => { e.preventDefault(); falar(); }); else $('mic').hidden = true; window.__barraFala = falar;
addEventListener('blur', () => { if (falando) M.cancelar(); calma(); });
Q.addEventListener('input', () => { if (falando) M.cancelar(); busca(); });
addEventListener('keydown', e => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); calma(); if (L.length) { n = (n + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length; pinta(); } }
  else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const k = n, v = vez; Promise.resolve(espera).then(() => vai(v === vez ? n : k)); }
  else if (e.key === 'Escape') { e.preventDefault(); if (falando) M.cancelar(); else if (tSo) { calma(); pe(); } else fecha(); }
  else if (e.key === 'Tab') e.preventDefault();
});
$('lista').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) vai(+b.dataset.k); });
$('lista').addEventListener('pointermove', e => { const b = e.target.closest('[data-k]'); if (b && +b.dataset.k !== n) { n = +b.dataset.k; calma(); pinta(); } });
// a janela é reaproveitada: cada vez que abre, começa limpa e relê o que ele mais usa
window.__barraAbre = () => { Q.value = ''; fazendo = false; antes = 0; calma(); Q.focus(); return busca(); };
document.fonts?.ready.then(altura); window.__barraAbre();
})();
