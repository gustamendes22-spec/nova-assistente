/* NOVA — IDEIAS: a tela. Lista à esquerda, a ideia aberta na folha branca; salva sozinha enquanto ele escreve.
   Quem guarda e conversa é src/ideias.js. Ideia nova só existe depois da primeira letra. */
(() => {
'use strict';
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), sem = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function api(name, args = {}) {
  const r = await fetch('/api/tool', { method: 'POST', keepalive: name === 'ideia_guardar' && JSON.stringify(args).length < 6e4, headers: { 'Content-Type': 'application/json', 'x-nova-token': window.NOVA_TOKEN || '' }, body: JSON.stringify({ name, args }) }).catch(() => { throw new Error('Sem contato com a NOVA. Ela está aberta?'); });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || 'A NOVA não respondeu.'); return j.result;
}
const avisar = (t, ms = 5200) => { $('#aviso').innerHTML = `<div class="aviso">${esc(t)}</div>`; clearTimeout(avisar.t); avisar.t = setTimeout(() => { $('#aviso').innerHTML = ''; }, ms); }; window.__estudo = { api, avisar, RASC: new Map() };
let L = [], cur = null, sujo = false, tS = 0, tE = 0, tD = 0, ap = null, conv = false; const pensa = new Set(), T = $('[data-titulo]'), X = $('#texto'), B = $('[data-busca]');
const vazia = () => ({ id: '', titulo: '', descricao: '', criada: new Date().toISOString(), conversa: [], pontos: [] });
const dia = s => { const d = new Date(s), h = new Date(), n = Math.round((new Date(h.toDateString()) - new Date(d.toDateString())) / 864e5); return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== h.getFullYear() ? { year: 'numeric' } : {}) }); };
const cresce = () => { const y = $('#folha').scrollTop; for (const x of [T, X]) { x.style.height = 'auto'; x.style.height = x.scrollHeight + 'px'; } $('#folha').scrollTop = y; };
const estado = (t, fica) => { $('#estado').textContent = t; clearTimeout(tE); if (!fica) tE = setTimeout(() => { $('#estado').textContent = ''; }, 2600); };

function lista() {
  const q = sem(B.value.trim()), V = L.filter(i => !q || sem(i.titulo + ' ' + i.descricao).includes(q)), h = V.map(i => `<button data-id="${esc(i.id)}" aria-pressed="${!!cur && i.id === cur.id}"><b>${esc(i.titulo || 'Sem título')}</b><small>${esc(i.descricao.split('\n').find(x => x.trim()) || 'Só o título')}</small></button>`).join('') || `<p>${q ? 'Nenhuma ideia com essa palavra.' : 'Nenhuma ideia guardada ainda. Escreva a primeira na folha.'}</p>`;
  const el = $('#lista'); if (el.__h !== h) { const f = document.activeElement && document.activeElement.dataset.id; el.innerHTML = h; el.__h = h; if (f) { const b = el.querySelector(`[data-id="${f}"]`); if (b) b.focus({ preventScroll: true }); } }
}
const NOMES = { favor: 'Ponto forte', falha: 'Problema', decisao: 'Decidido', pergunta: 'Em aberto' };
function falas() {
  $('#conv').hidden = !conv; document.body.classList.toggle('conversa', conv); if (!conv) return; const P = cur.pontos.filter(p => NOMES[p.tipo] && p.situacao !== 'resolvida'), e = pensa.has(cur.id);
  const h = cur.conversa.map(m => `<p class="${m.de === 'eu' ? 'eu' : ''}">${esc(m.texto)}</p>`).join('') + (e ? '<p class="espera">Pensando…</p>' : '') + (P.length ? `<ul aria-label="O que ficou anotado">${P.slice(-12).map(p => `<li><span>${NOMES[p.tipo]}</span>${esc(p.texto)}</li>`).join('')}</ul>` : ''), el = $('#falas'); if (el.__h !== h) { el.innerHTML = h; el.__h = h; } $('#perg .escuro').disabled = e;
}
function folha() { T.value = cur.titulo; X.value = cur.descricao; $('#quando').textContent = cur.id ? 'Guardada ' + dia(cur.criada) : 'Ideia nova'; for (const a of ['conversar', 'trabalho', 'apagar']) $(`[data-a=${a}]`).disabled = !cur.id; $('[data-a=conversar]').textContent = conv ? 'Fechar a conversa' : cur.conversa.length ? 'Continuar a conversa' : 'Conversar sobre ela'; falas(); cresce(); }

const fimConv = () => $('#perg').scrollIntoView({ block: 'end' });
let fila = Promise.resolve();
function salvar() {
  clearTimeout(tS); if (!sujo) return fila; sujo = false; const i = cur, a = { titulo: i.titulo, descricao: i.descricao };
  return fila = fila.then(async () => {
    if (!i.id && !a.titulo.trim() && !a.descricao.trim()) return; if (i.morta) return;
    try { const r = await api('ideia_guardar', { id: i.id || undefined, ...a }); const nova = !i.id; i.id = r.id; i.atualizada = r.atualizada; if (nova) { L.unshift(i); } if (cur === i) { estado('Salvo'); if (nova) { $('#quando').textContent = 'Guardada hoje'; for (const x of ['conversar', 'trabalho', 'apagar']) $(`[data-a=${x}]`).disabled = false; } } lista(); }
    catch (e) { if (cur === i) { sujo = true; estado('Não salvou. Vou tentar de novo.', true); clearTimeout(tS); tS = setTimeout(salvar, 4000); } else avisar('Não consegui salvar “' + (a.titulo || 'a ideia') + '”: ' + e.message, 9000); }
  });
}
function mudou() { cur.titulo = T.value.replace(/\n/g, ' '); if (T.value !== cur.titulo) T.value = cur.titulo; cur.descricao = X.value; sujo = true; cresce(); if (cur.id) lista(); clearTimeout(tS); tS = setTimeout(salvar, 700); }
function abre(i, foco) { if (sujo) salvar(); cur = i; conv = false; estado(''); folha(); lista(); $('#folha').scrollTop = 0; if (foco) T.focus(); }
async function carrega(op = {}) {
  let r; try { r = await api('ideias_tela'); } catch (e) { return avisar(e.message, 9000); }
  const editando = cur && (sujo || document.activeElement === T || document.activeElement === X); L = r.ideias.map(n => { if (cur && cur.id === n.id) { if (editando) { n.titulo = cur.titulo; n.descricao = cur.descricao; } return Object.assign(cur, n); } return n; });   // o robô e o celular também guardam
  if (op.nova) return abre(vazia(), true); const alvo = op.id && L.find(i => i.id === op.id); if (alvo) return abre(alvo);
  if (!cur || cur.id && !L.includes(cur) && !editando) return abre(L[0] || vazia(), !L.length); if (!editando) folha(); lista();
}
const A = {
  async sair() { await salvar(); if (parent !== window) parent.postMessage('fechar-ideias', location.origin); }, nova() { B.value = ''; if (!cur.id && !T.value && !X.value) return T.focus(); abre(vazia(), true); },
  conversar() { conv = !conv; folha(); if (conv) { fimConv(); $('#msg').focus({ preventScroll: true }); } },
  async trabalho() { await salvar(); const P = cur.pontos.filter(p => p.tipo === 'decisao').map(p => '- ' + p.texto), t = [cur.titulo, cur.descricao, P.length ? 'Já decidido:\n' + P.join('\n') : ''].filter(x => x.trim()).join('\n\n'); if (parent !== window) parent.postMessage({ ideiaTrabalho: t.slice(0, 4000) }, location.origin); },
  async apagar() { await salvar(); const i = cur, k = L.indexOf(i); try { await api('ideia_remover', { id: i.id }); } catch (e) { return avisar(e.message); } i.morta = true; L.splice(k, 1); ap = i; $('#desfaz').hidden = false; clearTimeout(tD); tD = setTimeout(() => { $('#desfaz').hidden = true; }, 9000); abre(L[Math.min(k, L.length - 1)] || vazia()); },
  async desfazer() { if (!ap) return; const id = ap.id; ap = null; $('#desfaz').hidden = true; try { await api('ideia_voltar', { id }); } catch (e) { return avisar(e.message); } await carrega({ id }); }
};
T.addEventListener('input', mudou); X.addEventListener('input', mudou); T.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); X.focus(); } }); B.addEventListener('input', lista);
document.addEventListener('click', e => { const i = e.target.closest('[data-id]'), a = e.target.closest('[data-a]'); if (i) { const x = L.find(y => y.id === i.dataset.id); if (x && x !== cur) abre(x); } else if (a && !a.disabled) A[a.dataset.a](); });
$('#msg').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#perg').requestSubmit(); } });
$('#perg').addEventListener('submit', async e => {
  e.preventDefault(); const i = cur, m = $('#msg').value.trim(); if (!m || pensa.has(i.id)) return; $('#msg').value = ''; await salvar(); i.conversa.push({ de: 'eu', texto: m }); pensa.add(i.id); falas(); fimConv();
  try { const r = await api('ideia_conversar', { id: i.id, mensagem: m }); i.conversa = r.conversa; i.pontos = r.pontos; } catch (err) { i.conversa.pop(); if (cur === i && !$('#msg').value) $('#msg').value = m; avisar(err.message, 9000); } finally { pensa.delete(i.id); if (cur === i) { falas(); fimConv(); } }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); A.sair(); } }); addEventListener('resize', cresce); addEventListener('pagehide', () => { salvar(); });
addEventListener('message', e => { if (e.origin === location.origin && e.data && e.data.ideias === 1) carrega(e.data); }); addEventListener('focus', () => { if (cur) carrega(); });
if (document.fonts) document.fonts.ready.then(() => cur && cresce()); if (parent === window) carrega();
})();
