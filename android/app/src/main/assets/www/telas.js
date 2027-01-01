/* NOVA (celular) — INÍCIO (o que espera por ele), ESTUDO (aulas e cartões, lidos também longe do PC) e COMPRAS.
   Tudo vem da cópia sincronizada (sinc.js); o que ele marca aqui entra na fila e vai para o PC. As dúvidas da aula usam a IA grátis do próprio celular. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), S = window.Sinc, NV = window.NOVA, N = window.NovaNative || null, I = window.ICO, T = window.Telas; if (!S || !NV) return;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), pad = n => String(n).padStart(2, '0'), sem = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, D = () => S.dados, min = n => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ' ' + n % 60 : ''}` : `${n} min`;
  const falta = (oque) => `<div class="vaz"><p>${!S.pareado() ? `Pareie com o PC para ver ${oque} aqui.` : `Para ver ${oque} aqui, a NOVA do PC precisa estar na versão 3.34 ou mais nova. Atualize lá e sincronize de novo.`}</p><button class="bt" data-x="${S.pareado() ? 'sinc' : 'cfg'}">${S.pareado() ? 'Sincronizar' : 'Parear com o PC'}</button></div>`;
  const pinta = (el, h) => { if (el.__h === h) return; const f = document.activeElement, id = f && el.contains(f) && f.id, v = id && f.value, y = el.scrollTop; el.innerHTML = h; el.__h = h; el.scrollTop = y; if (id && $(id)) { $(id).value = v; $(id).focus(); } };
  document.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (!b) return; if (b.dataset.x !== 'sinc') Ajustes.abrir(b.dataset.x === 'cfg' ? 'pc' : b.dataset.x); else $('mSinc').click(); });

  /* ---------- início ---------- */
  function esperando() {
    const h = dia(), a = new Date(), hm = `${pad(a.getHours())}:${pad(a.getMinutes())}`, L = [];
    D().prazos.filter(p => !p.concluido && p.data <= h).slice(0, 4).forEach(p => L.push({ ir: 'agenda', aba: 'prazos', t: p.titulo, d: p.data < h ? 'Prazo atrasado' : 'O prazo é hoje', m: p.data < h }));
    D().compromissos.filter(c => c.data === h && !c.cancelado && !c.feito && (!c.hora || (c.hora_fim || c.hora) >= hm)).sort((x, y) => (x.hora || '').localeCompare(y.hora || '')).forEach(c => L.push({ ir: 'agenda', aba: 'agenda', t: c.titulo, d: [c.hora ? 'Hoje às ' + c.hora : 'Hoje', c.local].filter(Boolean).join(', ') }));
    (D().esperando || []).forEach(x => L.push({ t: x.titulo, d: x.detalhe }));
    const es = D().estudo; if (es) { const n = [...es.atrasados, ...es.hoje], c = cartoes().length; if (n.length) L.push({ ir: 'estudo', t: n[0].rotulo, d: 'Estudo de ' + es.tema }); else if (c) L.push({ ir: 'estudo', t: `${c} ${c === 1 ? 'cartão' : 'cartões'} para revisar`, d: es.tema }); } return L;
  }
  function inicio() {
    const L = esperando(), n = L.length, tudo = $('hoje').classList.contains('tudo'), cabe = innerHeight < 620 || $('zonaIni').childElementCount ? 2 : 3;
    const ia = NV.temChave('groq') || NV.temChave('gemini'), par = S.pareado(), P = [[par, 'cfg', 'Ligar com a NOVA do PC', 'Agenda, compras, estudo e ideias iguais nos dois'], [ia, 'ia', 'Colar a chave grátis do Groq', 'É com ela que eu entendo o que você fala']].filter(x => !x[0]), passo = P.map(x => `<button data-x="${x[1]}"><b>${x[2]}</b><small>${x[3]}</small></button>`).join('');
    if (!ia) return pinta($('hoje'), `<h2>${P.length === 2 ? 'Faltam dois passos para eu funcionar' : 'Falta um passo para eu funcionar'}</h2>${passo}`);
    pinta($('hoje'), `<h2>${!n ? 'Nada espera por você' : n === 1 ? 'Uma coisa espera você' : n + ' coisas esperam você'}</h2>${L.slice(0, tudo ? 12 : cabe).map(x => `<button ${x.ir ? `data-ir2="${x.ir}" data-aba2="${x.aba || ''}"` : 'disabled'}><b>${esc(x.t)}</b><small class="${x.m ? 'nao' : ''}">${esc(x.d)}</small></button>`).join('')}${n > cabe && !tudo ? '<button class="mais" data-ir2="tudo">Ver tudo</button>' : ''}${par ? '' : passo}`);
  }
  $('hoje').addEventListener('click', e => { const b = e.target.closest('[data-ir2]'); if (!b) return; if (b.dataset.ir2 === 'tudo') { $('hoje').classList.add('tudo'); return inicio(); } T.ir(b.dataset.ir2, b.dataset.aba2 || undefined); });
  window.Inicio = { pintar: inicio };

  /* ---------- estudo ---------- */
  const el = $('estudo'); let sess = null;   // cartões desta rodada
  const cartoes = () => ((D().estudo || {}).cartoes || []).filter(c => c.proxima <= dia());
  const quando = s => { const n = Math.round((new Date(s + 'T12:00') - new Date(dia() + 'T12:00')) / 864e5); return n < 0 ? 'atrasada' : n === 0 ? 'hoje' : n === 1 ? 'amanhã' : new Date(s + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', ''); };
  function estudo() {
    const e = D().estudo; if (e === undefined) return pinta(el, `<header><h1>Estudo</h1></header>${falta('o seu estudo')}`); if (!e) return pinta(el, '<header><h1>Estudo</h1></header><div class="vaz"><p>Nenhum estudo aberto. Monte um no PC, no modo estudo, e ele aparece aqui.</p></div>');
    if (sess) return cartao(); const F = [...e.atrasados, ...e.hoje], prox = F[0] || (e.proximo && e.proximo.itens[0]), L = i => i.tipo === 'aula' || i.tipo === 'revisao', c = cartoes().length;
    pinta(el, `<header><h1>${esc(e.tema)}</h1><p>${e.progresso.feitas} de ${e.progresso.total} aulas${e.progresso.atrasadas ? `, <span class="nao">${e.progresso.atrasadas} para trás</span>` : ''}</p>${e.progresso.total <= 60 ? `<div class="fie">${Array.from({ length: e.progresso.total }, (_, i) => `<u class="${i < e.progresso.feitas ? 'f' : ''}"></u>`).join('')}</div>` : ''}</header>
      ${prox ? `<section class="folha"><p>${F.length ? 'Agora' : 'A próxima, ' + quando(prox.data)}</p><h2>${esc(prox.rotulo)}</h2><p>${min(prox.min)}</p>${L(prox) ? e.aulas[prox.ref] ? `<button class="bt vez" data-aula="${esc(prox.ref)}">${F.length ? 'Começar' : 'Adiantar'}</button>` : '<p>Essa ainda não foi escrita. Abra no PC uma vez e sincronize.</p>' : '<p>As provas são feitas no PC.</p>'}</section>` : '<section class="folha"><h2>Você terminou</h2><p>Os cartões continuam voltando nos dias certos.</p></section>'}
      ${c ? `<button class="lin" data-cart><b>Revisar ${c} ${c === 1 ? 'cartão' : 'cartões'}</b><small>${min(Math.max(1, Math.ceil(c / 3)))}</small></button>` : ''}
      ${e.revisoes.length ? `<h3>O que você errou nas provas</h3>${e.revisoes.map(r => linhaA(e, r.id, r.topico, false)).join('')}` : ''}${e.modulos.map(m => `<h3>${esc(m.titulo)}</h3>${m.aulas.map(a => linhaA(e, a.id, a.titulo, a.feita)).join('')}`).join('')}`);
  }
  const linhaA = (e, id, t, f) => `<button class="lin ${f ? 'f' : ''}" ${e.aulas[id] ? `data-aula="${esc(id)}"` : 'disabled'}><i>${f ? I.ok : ''}</i><b>${esc(t)}</b><small>${e.aulas[id] ? '' : 'no PC'}</small></button>`;
  function cartao() {
    const c = sess.l[sess.i]; pinta(el, `<header><button class="so" data-sairc aria-label="Voltar">${I.volta}</button><h1>Cartões</h1><p>${c ? `${sess.i + 1} de ${sess.l.length}` : `${sess.ok} de ${sess.l.length} lembrados. O que você errou volta amanhã.`}</p></header>${c ? `<button class="folha carta" data-vira><b>${esc(c.frente)}</b>${sess.v ? `<span>${esc(c.verso)}</span>` : '<small>Tente lembrar e toque para ver</small>'}</button>${sess.v ? '<div class="tri"><button class="bt" data-nota="errei">Errei</button><button class="bt" data-nota="dificil">Difícil</button><button class="bt vez" data-nota="facil">Lembrei</button></div>' : ''}` : '<button class="bt vez" data-sairc>Pronto</button>'}`);
  }
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.aula) Leitor.abrir(d.aula); else if (d.cart != null) { sess = { l: cartoes(), i: 0, v: false, ok: 0 }; estudo(); } else if (d.sairc != null) { sess = null; estudo(); } else if (d.vira != null) { sess.v = !sess.v; cartao(); }
    else if (d.nota) { const c = sess.l[sess.i], es = D().estudo; if (d.nota !== 'errei') sess.ok++; sess.i++; sess.v = false; S.op('estudo', 'cartao', c.id, { slug: es.slug, nota: d.nota }); cartao(); } });
  T.registrar('estudo', { abrir() { el.classList.add('on'); estudo(); }, fechar() { sess = null; el.classList.remove('on'); } });

  /* ---------- a aula, numa folha branca ---------- */
  const lt = $('leitor'); let A = null, resp = {}, duv = [];
  const achaA = id => { const e = D().estudo; for (const m of e.modulos) { const a = m.aulas.find(x => x.id === id); if (a) return { t: a.titulo, m: m.titulo, feita: a.feita, min: a.min }; } const r = e.revisoes.find(x => x.id === id); return r ? { t: r.topico, m: 'Revisão', rev: true } : null; };
  function leitor() {
    const e = D().estudo, x = e && achaA(A), c = e && e.aulas[A]; if (!x || !c) return Leitor.fechar();
    pinta(lt, `<header><button class="so" data-l="sai" aria-label="Voltar">${I.volta}</button><span>${esc(x.m)}</span></header><article><h1>${esc(x.t)}</h1>${c.abertura ? `<p class="ab">${esc(c.abertura)}</p>` : ''}${c.partes.map((p, i) => `${p.titulo ? `<h2>${esc(p.titulo)}</h2>` : ''}${md(p.texto)}${p.exemplo ? `<div class="ex"><b>Exemplo</b>${md(p.exemplo)}</div>` : ''}${p.pergunta ? perg(p.pergunta, i) : ''}`).join('')}${c.resumo.length ? `<h2>Para guardar</h2>${md(c.resumo.map(r => '- ' + r).join('\n'))}` : ''}${c.exercicios.length ? `<h2>Exercícios</h2>${c.exercicios.map((q, i) => `<div class="xe">${md(`**${i + 1}.** ` + q.enunciado)}<details><summary>Ver a resposta</summary>${md(q.resposta)}</details></div>`).join('')}` : ''}
      <h2>Dúvidas</h2>${duv.map(d => `<p class="du">${esc(d.p)}</p>${d.r ? md(d.r) : '<p>Pensando…</p>'}`).join('')}<form id="fDuv"><textarea id="tDuv" rows="2" placeholder="Não entendi por que…"></textarea><button class="bt">Perguntar</button></form><p class="di">Aqui quem responde é a IA grátis do celular, e a conversa não vai para o PC.</p>${x.rev ? '' : `<button class="bt vez" data-l="feita">${x.feita ? 'Marcar como não feita' : 'Concluí a aula'}</button>`}</article>`);
  }
  const perg = (q, i) => { const r = resp[A + i]; return `<div class="pq"><b>${esc(q.pergunta)}</b>${q.opcoes.map((o, k) => `<button data-q="${i}" data-k="${k}" ${r != null ? 'disabled' : ''} class="${r == null ? '' : k === q.correta ? 'c' : k === r ? 'e' : ''}">${esc(o)}</button>`).join('')}${r != null ? `<p><b>${r === q.correta ? 'Isso.' : 'Ainda não.'}</b> ${esc(q.explicacao)}</p>` : ''}</div>`; };
  const Leitor = window.Leitor = { abrir(id) { A = id; duv = []; lt.classList.add('on'); document.body.classList.add('lendo'); leitor(); lt.scrollTop = 0; }, fechar() { A = null; lt.classList.remove('on'); document.body.classList.remove('lendo'); }, aberto: () => !!A };
  lt.addEventListener('click', e => { const u = e.target.closest('a[data-u]'); if (u) { e.preventDefault(); if (N && N.abrirLink) N.abrirLink(u.getAttribute('href').replace(/^http:/, 'https:')); return; } const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.l === 'sai') return Leitor.fechar(); if (b.dataset.q) { resp[A + b.dataset.q] = +b.dataset.k; return leitor(); }
    if (b.dataset.l === 'feita') { const f = achaA(A).feita; S.op('estudo', 'concluir', A, { slug: D().estudo.slug, ...(f ? { desfazer: true } : {}) }); aviso(f ? 'Aula reaberta.' : 'Aula concluída.'); if (!f) Leitor.fechar(); else leitor(); estudo(); } });
  lt.addEventListener('submit', async e => { e.preventDefault(); const p = $('tDuv').value.trim(); if (!p || duv.some(d => !d.r)) return; const id = A, d = { p }, x = achaA(A), c = D().estudo.aulas[A], tx = c.partes.map(q => [q.titulo, q.texto, q.exemplo].filter(Boolean).join('\n')).join('\n\n').slice(0, 7000); duv.push(d); $('tDuv').value = ''; leitor();
    d.r = await NV.explicar(`Você é o professor particular dele. Assunto: ${D().estudo.tema}, aula "${x.t}". Responda à dúvida em português simples, direto, com um exemplo curto se ajudar, em até 4 parágrafos. Se não tiver certeza, diga.\n\nA AULA:\n${tx}`, duv.slice(-4, -1).map(y => ({ p: y.p, r: y.r })), p); if (A === id) leitor(); });

  /* ---------- compras ---------- */
  const cp = $('compras'); let qual = '';
  function compras() {
    const L = D().compras; if (L === undefined) return pinta(cp, `<header><h1>Compras</h1></header>${falta('as listas de compras')}`); const l = L.find(x => x.id === qual) || L[0]; qual = l ? l.id : ''; const p = l ? l.itens.filter(i => !i.comprado) : [], f = l ? l.itens.filter(i => i.comprado) : [];
    const it = i => `<div class="lin ${i.comprado ? 'f' : ''}"><button class="ca" role="checkbox" aria-checked="${!!i.comprado}" aria-label="${esc(i.nome)}" data-ok="${esc(i.id)}"><i>${i.comprado ? I.ok : ''}</i><b>${i.quantidade > 1 ? i.quantidade + ' ' : ''}${esc(i.nome)}</b></button><button class="so" data-tira="${esc(i.id)}" aria-label="Tirar ${esc(i.nome)}">${I.lixo}</button></div>`;
    pinta(cp, `<header><h1>${!l ? 'Compras' : p.length === 1 ? 'Falta 1 coisa' : p.length ? `Faltam ${p.length} coisas` : f.length ? 'Tudo comprado' : 'Compras'}</h1></header>${L.length > 1 ? `<div class="agAbas">${L.map(x => `<button data-lista="${esc(x.id)}" class="${x.id === qual ? 'on' : ''}">${esc(x.nome)}</button>`).join('')}</div>` : ''}<form class="agNovo" id="fCompra"><input id="tCompra" placeholder="${l ? 'Falta em ' + esc(l.nome) : 'O que falta comprar?'}" autocomplete="off" enterkeyhint="done"><button aria-label="Incluir">${I.mais}</button></form>${p.map(it).join('')}${!p.length ? `<div class="vaz"><p>${f.length ? 'Não falta nada nesta lista.' : 'A lista está vazia.'}</p></div>` : ''}${f.length ? `<h3>No carrinho</h3>${f.map(it).join('')}` : ''}`);
  }
  const incluir = (nome, lista, quantidade) => { const m = String(nome).trim().match(/^(\d{1,3})\s+(.+)$/), q = quantidade || (m ? +m[1] : 1), n = (m ? m[2] : String(nome)).trim().slice(0, 140); if (!n) return null; const L = D().compras || [], l = L.find(x => x.id === lista || sem(x.nome) === sem(lista)) || L.find(x => x.id === qual) || L[0]; S.op('compras', 'criar', null, { lista: l ? String(l.id).startsWith('tmp:') ? l.nome : l.id : lista || 'Compras', nome: n, quantidade: q }); return { item: n, lista: l ? l.nome : lista || 'Compras' }; };
  cp.addEventListener('submit', e => { e.preventDefault(); const t = $('tCompra').value; $('tCompra').value = ''; t.split(',').forEach(x => incluir(x)); compras(); $('tCompra').focus(); });
  cp.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.lista) { qual = d.lista; return compras(); } const l = (D().compras || []).find(x => x.id === qual), i = l && l.itens.find(x => x.id === (d.ok || d.tira)); if (!i) return; if (d.ok) S.op('compras', 'concluir', i.id, { lista: l.id, ...(i.comprado ? { desfazer: true } : {}) }); else S.op('compras', 'apagar', i.id, { lista: l.id }); compras(); });
  T.registrar('compras', { abrir() { cp.classList.add('on'); compras(); }, fechar() { cp.classList.remove('on'); } });

  /* ---------- por voz ---------- */
  const TOOLS = [{ name: 'ver_compras', description: 'Mostra as listas de compras (as mesmas do PC).', parameters: { type: 'OBJECT', properties: {} } }, { name: 'adicionar_compra', description: 'Inclui itens numa lista de compras ("coloca leite e pão na lista").', parameters: { type: 'OBJECT', properties: { itens: { type: 'ARRAY', items: { type: 'STRING' }, description: 'cada item; pode começar com a quantidade ("2 leites")' }, lista: { type: 'STRING', description: 'nome da lista, se ele disser' } }, required: ['itens'] } }, { name: 'ver_estudo', description: 'O que ele tem para estudar hoje e como está indo.', parameters: { type: 'OBJECT', properties: {} } }];
  S.extras = (n, a) => { a = a || {}; if (n === 'ver_compras') return D().compras === undefined ? { ok: false, erro: 'as listas ainda não vieram do PC' } : { listas: D().compras.map(l => ({ nome: l.nome, faltam: l.itens.filter(i => !i.comprado).map(i => (i.quantidade > 1 ? i.quantidade + ' ' : '') + i.nome) })) };
    if (n === 'adicionar_compra') { if (D().compras === undefined) return { ok: false, erro: 'as listas ainda não vieram do PC (precisa da NOVA 3.34 lá)' }; const r = (Array.isArray(a.itens) ? a.itens : [a.itens]).map(x => incluir(x || '', a.lista || '')).filter(Boolean); tudo(); return r.length ? { ok: true, incluidos: r } : { ok: false, erro: 'sem itens' }; }
    if (n === 'ver_estudo') { const e = D().estudo; return e ? { materia: e.tema, aulas_feitas: e.progresso.feitas, total: e.progresso.total, hoje: e.hoje.map(i => i.rotulo), atrasados: e.atrasados.map(i => i.rotulo), cartoes_hoje: cartoes().length } : { ok: false, erro: 'nenhum estudo aberto' }; } };
  NV.TOOLS.push(...TOOLS); NV.GROQ_TOOLS.push(...TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: NV.oai(t.parameters) } })));
  function tudo() { if (T.atual === 'conversa') inicio(); if (T.atual === 'estudo') estudo(); if (T.atual === 'compras') compras(); if (A) leitor(); }
  S.aoMudar = tudo; tudo(); setInterval(() => { if (!document.hidden && T.atual === 'conversa') inicio(); }, 60e3);
})();
