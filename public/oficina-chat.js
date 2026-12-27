/* NOVA — SESSÕES (chat livre) do modo trabalho: abre ao lado de qualquer tela, com prints. Quem coordena é src/oficina-chat.js.
   O print pode ser marcado antes de enviar; a marca vai desenhada na própria imagem, para o agente ver exatamente o ponto. */
(() => {
'use strict';
const O = window.novaOficina, { api, esc, I, pinta, ag, avisar, falha, comoUrl } = O, $ = (s, e = document) => e.querySelector(s), el = $('#chat');
const C = { on: false, proj: null, ses: null, d: null, an: [], quem: 'd1', modo: 'corrigir', img: new Map(), cont: null, n: 0 };
const rasc = {}; let relogio = 0;
const projetos = () => O.dados() ? O.dados().projetos : [], achaP = k => projetos().find(p => p.chave === k);   // C.proj é a chave do sistema, não o nome (que pode repetir)

/* ---------- desenho ---------- */
function marca() {
  if ($('header', el)) return;
  el.innerHTML = `<header><div><h2 id="chN">Sessão nova</h2><button class="link" data-c="fechar">Fechar</button></div><div><select id="chP" aria-label="Sobre qual sistema"></select><select id="chQ" aria-label="Quem responde"></select></div><div class="chs" id="chS"></div></header><div class="cms" id="cms" aria-live="polite"></div>
  <form id="chF"><div id="chA"></div><textarea id="chT" aria-label="Mensagem" rows="3"></textarea><div class="r2"><div class="seg" id="chM"></div><button type="button" class="btn" data-c="print" aria-label="Anexar print ou arquivo">${I.clip}Print</button><button class="btn vez" id="chE">Enviar</button></div><input type="file" id="chI" multiple hidden accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.docx,.xlsx,.csv,.txt,.log,.json,.html,.css,.js,.ts,.py,.sql"></form>`;
}
const foto = (n, i) => { const k = (C.proj || '') + '|' + n; if (C.img.has(k)) { const u = C.img.get(k); return u ? `<button class="im" data-c="ver" data-k="${esc(k)}" aria-label="Ampliar ${esc(n)}"><img src="${u}" alt="Print enviado"></button>` : `<span class="arqm">${esc(n)}</span>`; }
  C.img.set(k, ''); api('oficina_chat_imagem', { projeto: C.proj, nome: n }).then(r => { C.img.set(k, r.imagem || ''); if (r.imagem) pintar(); }).catch(() => {}); return `<span class="arqm">${esc(n)}</span>`; };
const PASSOS = ['Causa encontrada', 'Corrigindo', 'Conferindo', 'Seu teste'];
function cartao(m) {
  const o = m.obra; if (!o) return '<div class="cor"><p>Essa correção não está mais na lista.</p></div>';
  const st = o.status, k = o.fim || o.fase === 5 ? 4 : o.fase === 4 ? 3 : st === 'revisando' ? 2 : 1, parado = !o.trab && k < 3, nm = O.nm;
  const base = `<b>${esc(o.titulo)}</b><ul>${PASSOS.map((p, i) => `<li class="${i < k ? 'f' : i === k ? 'v' : ''}">${p}${i === 1 ? `, com ${esc(nm(o.constroi))}` : i === 2 ? `, com ${esc(nm(o.confere))}` : ''}${i === 1 && st === 'testando' && k === 1 ? ' (rodando os testes)' : ''}</li>`).join('')}</ul>`;
  if (m.velho) return `<div class="cor">${base.replace(/<ul>[\s\S]*<\/ul>/, '')}<p>Não resolveu. A nova tentativa está abaixo.</p></div>`;
  const ver = t => `<button class="link" data-c="pedido" data-v="${esc(o.id)}">${t}</button>`;
  const fim = m.salvar ? `<p>Este sistema tem ${m.salvar.total} ${m.salvar.total > 1 ? 'arquivos mudados que ainda não foram salvos' : 'arquivo mudado que ainda não foi salvo'} no histórico. Salvo antes, para não misturar?</p><button class="btn vez" data-c="comecar" data-v="${m.id}">Salvar e corrigir</button>`
    : m.erro && !o.comecou ? `<p class="erro" style="margin:0">${window.__oficina.msgErro(m.erro)}</p><button class="btn" data-c="comecar" data-v="${m.id}">Tentar de novo</button>`
    : k === 3 ? `${o.roteiro.length ? `<div class="tst"><p>Teste assim:</p>${o.roteiro.slice(0, 4).map(r => `<p><b>${esc(r.funcao)}</b> ${esc(r.como)}</p>`).join('')}</div>` : ''}<div class="r2"><button class="btn vez" data-c="ok" data-v="${m.id}">Resolveu</button><button class="btn" data-c="nao" data-v="${m.id}">Continua</button>${ver('Abrir o sistema e testar')}</div>`
    : k === 4 ? `<p>${o.fim ? `Terminado: ${esc(o.estado.toLowerCase())}.` : 'Resolvido no seu PC. Falta decidir se envia ou publica.'}</p>${ver(o.fim ? 'Ver o que mudou' : 'Decidir a entrega')}`
    : parado ? `<p class="erro" style="margin:0">${window.__oficina.msgErro(o.erro || 'A correção parou.')}</p>${ver('Resolver')}` : `<p>${esc(o.trab || o.estado)}</p>`;
  return `<div class="cor">${base}${fim}</div>`;
}
const msg = m => m.pedido ? (m.texto ? `<div class="n">${esc(m.texto)}</div>` : '') + cartao(m) : m.de === 'voce' ? `<div class="eu">${(m.anexos || []).map(foto).join('')}${esc(m.texto)}</div>` : m.de === 'nova' ? `<div class="n">${esc(m.texto)}</div>` : `<div>${ag(m.de)}<p>${esc(m.texto)}</p></div>`;
// sessão nova de um sistema que já tem história: o que ficou da última vez, com o que falta a um clique
const dias = t => { const n = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : n < 7 ? `há ${n} dias` : O.data(t).replace(/,.*/, ''); };
function abertura(a) {
  const u = a.ultima, c = C.nov || [];
  return `<div class="branca abre">${u ? `<p>Da última vez, ${dias(u.em)}</p><h3>${esc(u.nome)}</h3>${u.anotando ? '<p>Ainda estou anotando o que ficou dela.</p>' : u.resumo ? `<p>${esc(u.resumo)}</p>` : ''}` : '<h3>Já conheço este sistema</h3>'}${a.pendentes.length ? `<p class="t">Ficou pendente</p>${a.pendentes.map(p => `<button data-c="pega" data-v="${esc(p.texto)}">${esc(p.texto)}</button>`).join('')}` : ''}${c.length ? `<p class="t">Mudou no código desde então</p><ul>${c.slice(0, 5).map(x => `<li>${esc(x.texto)}</li>`).join('')}</ul>${c.length > 5 ? `<p>E mais ${c.length - 5}.</p>` : ''}` : ''}</div>`;
}
function pintar() {
  if (!C.on) return; marca(); const d = C.d, D = O.dados(); if (!D) return;
  pinta($('#chP'), `<option value="">Nenhum sistema</option>${projetos().map(p => `<option value="${esc(p.chave)}" ${C.proj === p.chave ? 'selected' : ''}>${esc(O.rotulo(p))}</option>`).join('')}`); $('#chP').value = C.proj || '';
  const s = d && d.sessao, L2 = d ? d.sessoes : []; $('#chN').textContent = s ? s.nome : 'Sessão nova';
  pinta($('#chS'), `${L2.length ? `<select id="chL" aria-label="Sessões deste sistema">${s ? '' : '<option value="nova" selected>Sessão nova</option>'}${L2.map(x => `<option value="${x.id}" ${s && x.id === s.id ? 'selected' : ''}>${esc(x.nome)}, ${dias(x.em)}</option>`).join('')}</select>` : '<span></span>'}${s ? `${s.fim ? '<span class="fimS">Encerrada</span>' : '<button class="link" data-c="encerrar" title="Guarda e anota o que ficou desta sessão">Encerrar</button>'}<button class="link" data-c="nova">Nova sessão</button>` : ''}`); if ($('#chL')) $('#chL').value = s ? s.id : 'nova';
  const q = d ? d.quem : [D.padrao.d1.m], L = [['d1', O.nm(q[0])], ...(q[1] ? [['d2', O.nm(q[1])], ['dois', 'Os dois']] : [])]; if (!L.some(x => x[0] === C.quem)) C.quem = 'd1';
  pinta($('#chQ'), L.map(x => `<option value="${x[0]}">${esc(x[1])} ${x[0] === 'dois' ? 'respondem' : 'responde'}</option>`).join('')); $('#chQ').value = C.quem;
  const M = $('#cms'), fim = M.scrollHeight - M.scrollTop - M.clientHeight < 80;
  if (pinta(M, !d ? '<p>Abrindo…</p>' : (d.abertura ? abertura(d.abertura) : '') + (d.msgs.length ? d.msgs.map(msg).join('') : d.abertura ? '' : `<p>${C.proj ? 'Mande um print do erro: cole com Ctrl V, arraste para cá ou use o botão Print. Clique na imagem para marcar onde está o problema.' : 'Escolha o sistema ali em cima para mandar um erro. Sem sistema, dá para conversar sobre qualquer ideia.'}</p><p>Em “Pode corrigir”, um dos mais fortes acha a causa, ${esc(O.nm(d.constroi))} corrige, outro forte confere e você testa. Nada é enviado nem publicado sem você.</p>`) + (s && s.anotando ? `<div class="digitando">${I.faz}Anotando o que ficou desta sessão</div>` : s && s.fim && s.resumo ? `<div class="n">Sessão encerrada. ${esc(s.resumo)} O que ficou está na memória do sistema. Se você escrever aqui, ela reabre.</div>` : '') + d.respondendo.map(t => `<div class="digitando">${I.faz}${esc(t)}</div>`).join('') + (d.respondendo.length ? '<button class="link" data-c="parar">Parar</button>' : '')) && (fim || !M.__visto)) { M.scrollTop = M.scrollHeight; M.__visto = 1; }
  if (!C.proj && C.modo === 'corrigir') C.modo = 'conversa';
  pinta($('#chM'), [['corrigir', 'Pode corrigir'], ['conversa', 'Só conversar']].map(x => `<button type="button" data-c="modo" data-v="${x[0]}" aria-pressed="${C.modo === x[0]}" ${x[0] === 'corrigir' && !C.proj ? 'disabled title="Escolha o sistema primeiro"' : ''}>${x[1]}</button>`).join(''));
  pinta($('#chA'), (C.cont ? `<p class="cont">Conte o que ainda está errado, ou mande outro print. <button type="button" class="link" data-c="semCont">Cancelar</button></p>` : '') + (C.an.some(a => a.img) ? '<p>Clique na imagem para marcar o problema.</p>' : '') + (C.an.length ? `<div class="ims">${C.an.map(a => `<div>${a.img ? `<span class="im" data-m="${a.id}"><img src="${a.url}" alt="${esc(a.nome)}">${a.p.map(p => `<i style="left:${p[0]}%;top:${p[1]}%"></i>`).join('')}</span>` : `<span class="arqm">${esc(a.nome)}</span>`}<button type="button" class="link" data-c="tira" data-v="${a.id}">Tirar</button></div>`).join('')}</div>` : ''));
  $('#chT').placeholder = C.cont ? 'O que continua errado?' : C.modo === 'corrigir' ? 'O que aconteceu?' : 'Pergunte ou conte a sua ideia'; $('#chE').disabled = !!(d && (d.respondendo.length || d.outra)) || C.envia; $('#chE').title = d && d.outra ? 'Outra sessão deste sistema está respondendo' : '';
}

/* ---------- dados ---------- */
let puxa = 0;
async function puxar() { const minha = ++puxa, p = C.proj, s = C.ses; const d = await api('oficina_chat_ver', { projeto: p || undefined, sessao: s || undefined }); if (minha !== puxa || p !== C.proj || s !== C.ses) return; C.d = d; if (!C.ses) C.ses = d.sessao ? d.sessao.id : 'nova'; pintar();
  if (p && d.abertura && !C.nov) { C.nov = []; api('oficina_sessao_novidades', { projeto: p }).then(r => { if (p === C.proj) { C.nov = r.commits; pintar(); } }).catch(() => {}); } }
function laco() { clearTimeout(relogio); if (!C.on) return; const vivo = C.d && (C.d.respondendo.length || C.d.sessoes.some(s => s.anotando) || C.d.msgs.some(m => m.obra && m.obra.trab)); relogio = setTimeout(async () => { if (!document.hidden) await puxar().catch(() => {}); laco(); }, vivo ? 2500 : 8000); }
function trocar(p, ses) { const t = $('#chT'); if (t) rasc[C.proj || ''] = t.value; if (p !== C.proj) C.nov = null; C.proj = p || null; C.ses = ses || null; C.d = null; C.an = []; C.cont = null; if (C.proj) C.modo = 'corrigir'; pintar(); if (t) t.value = rasc[C.proj || ''] || ''; const M = $('#cms'); if (M) M.__visto = 0; return puxar().catch(falha).then(laco); }
function abrir(proj, ses) {
  if (C.on && !proj) return fechar();
  const s = O.tela(), aqui = proj || (s.tela === 'proj' ? s.proj : s.tela === 'ped' && s.v && s.v.projeto ? (O.dados().pedidos.find(p => p.id === s.v.id) || {}).chave : C.proj); C.on = true; el.hidden = false; marca();
  trocar(achaP(aqui) ? aqui : null, ses); $('#chT').focus();
}
function fechar() { C.on = false; el.hidden = true; clearTimeout(relogio); PN.em = 0; painel(); }

/* ---------- prints ---------- */
async function receber(fs) {
  for (const f of [...fs]) {
    if (C.an.length >= 6) { avisar('Até 6 arquivos de cada vez.'); break; } if (!f.size || f.size > 30 * 1048576) { avisar(`${f.name} está vazio ou passa de 30 MB.`); continue; }
    const img = /^image\/(png|jpeg|webp|gif)$/.test(f.type), nome = !f.name || /^image\.\w+$/i.test(f.name) ? `print-${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}` : f.name;
    try { C.an.push({ id: 'p' + (++C.n), nome, img, url: await comoUrl(f), p: [] }); } catch (_) { avisar(`Não consegui ler ${nome}.`); }
  }
  pintar();
}
// desenha as marcas na própria imagem (e reduz a que é grande demais)
async function pronta(a) {
  if (!a.img) return { nome: a.nome, dados: a.url }; const im = new Image(); im.src = a.url; await im.decode(); const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 2200 / Math.max(w, h)); if (k === 1 && !a.p.length) return { nome: a.nome, dados: a.url };
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
  const r = Math.max(16, Math.min(c.width, c.height) * .06); for (const [px, py] of a.p) for (const [cor, l] of [['#fff', 7], ['#e02020', 4]]) { x.beginPath(); x.arc(px / 100 * c.width, py / 100 * c.height, r, 0, 7); x.strokeStyle = cor; x.lineWidth = l * Math.max(1, c.width / 1000); x.stroke(); }
  return { nome: a.nome.replace(/\.[^.]+$/, '') + '.png', dados: c.toDataURL('image/png') };
}
async function enviar() {
  const t = $('#chT').value.trim(); if (C.envia || (!t && !C.an.length)) return $('#chT').focus(); C.envia = true; pintar(); const proj = C.proj || undefined;
  try {
    const nomes = []; for (const a of C.an) { a.guardado ||= await (async () => { const p = await pronta(a), r = await api('oficina_chat_anexar', { projeto: proj, nome: p.nome, base64: p.dados }); if (a.img) C.img.set((C.proj || '') + '|' + r.anexo, p.dados); return r.anexo; })(); nomes.push(a.guardado); }
    if (C.cont) await api('oficina_chat_resultado', { projeto: proj, msg: C.cont, resolveu: false, nota: t, anexos: nomes }); else { const r = await api('oficina_chat_enviar', { projeto: proj, sessao: C.ses || undefined, texto: t, anexos: nomes, quem: C.quem, modo: C.modo }); C.ses = r.sessao; C.nov = null; }
    C.an = []; C.cont = null; $('#chT').value = ''; const M = $('#cms'); M.__visto = 0;
  } finally { C.envia = false; await puxar().catch(() => {}); pintar(); laco(); }
}
/* ---------- na página do sistema: as sessões e a memória ---------- */
const PN = { k: null, d: null, em: 0, ed: null };
function painel() {
  const s = O.tela(), a = $('#sesP'); if (!a || s.tela !== 'proj') return; const k = s.proj; if (PN.k !== k) Object.assign(PN, { k, d: null, em: 0, ed: null });
  const viva = PN.d && PN.d.sessoes.some(x => x.anotando); if (Date.now() - PN.em > (viva ? 2200 : 7000)) { PN.em = Date.now(); api('oficina_memoria_ver', { projeto: k }).then(d => { if (PN.k === k) { PN.d = d; pintaPainel(); if (d.sessoes.some(x => x.anotando)) setTimeout(painel, 2400); } }).catch(() => {}); }
  pintaPainel();
}
const lx = (c, v, t) => `<button class="lixo" data-c="${c}" data-v="${esc(v)}" title="Apagar" aria-label="Apagar: ${esc(t)}">${I.lixo}</button>`;
const tiposSel = v => Object.entries(PN.d.tipos).map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
function pintaPainel() {
  const a = $('#sesP'), b = $('#memP'), d = PN.d; if (!a || !b) return; if (!d) return void pinta(a, '<h2>Sessões</h2><p class="dm">Abrindo…</p>');
  pinta(a, `<div class="cab"><div><h2>Sessões</h2><p>Converse, mande prints e peça consertos. Toda sessão nova começa sabendo o que ficou das outras.</p></div><button class="btn vez" data-c="abreS" data-v="nova">Nova sessão</button></div>${d.sessoes.length ? `<div class="lista">${d.sessoes.map(x => `<div class="cl"><button class="linha" data-c="abreS" data-v="${x.id}"><span><b>${esc(x.nome)}</b><small>${x.anotando ? 'Anotando o que ficou dela' : x.erro ? `Não consegui anotar: ${esc(x.erro)}` : x.resumo ? esc(x.resumo) : plural(x.msgs)}</small></span><span>${x.fim ? dias(x.em) : `<b>Aberta</b>, ${dias(x.em)}`}</span></button>${x.erro && !x.anotando ? `<button class="link" data-c="denovoS" data-v="${x.id}">Anotar</button>` : ''}${lx('apagaS', x.id, x.nome)}</div>`).join('')}</div>` : '<p class="nd">Nenhuma ainda.</p>'}`);
  const n = PN.ed, form = (i, t, x) => `<form class="edM" data-id="${i}"><select id="mt${i}" aria-label="Tipo">${tiposSel(t)}</select><textarea id="mx${i}" rows="2" maxlength="400" aria-label="Anotação">${esc(x)}</textarea><div class="r2"><button class="btn vez">Guardar</button><button type="button" class="btn" data-c="semEd">Cancelar</button></div></form>`;
  pinta(b, `<div class="cab"><div><h2>Memória</h2><p>O que eles leem antes de responder. Fica só neste PC. Se algo estiver errado, corrija aqui.</p></div>${n === 'novo' ? '' : '<button class="btn" data-c="edita" data-v="novo">Anotar</button>'}</div>${n === 'novo' ? form('novo', 'decidido', '') : ''}${Object.entries(d.tipos).map(([k, t]) => { const L = d.itens.filter(i => i.tipo === k); return L.length ? `<h3>${esc(t)}</h3><ul>${L.map(i => n === i.id ? `<li>${form(i.id, i.tipo, i.texto)}</li>` : `<li><button class="tx" data-c="edita" data-v="${i.id}" title="Corrigir">${esc(i.texto)}<small>${i.meu ? 'Anotado por você' : i.sessao ? esc(i.sessao) : ''}${i.meu || i.sessao ? ', ' : ''}${dias(i.t)}</small></button>${lx('apagaM', i.id, i.texto)}</li>`).join('')}</ul>` : ''; }).join('') || (n === 'novo' ? '' : '<p class="nd">Vazia. Ela se enche quando você encerra uma sessão.</p>')}`);
}
const plural = n => n === 1 ? '1 mensagem' : n + ' mensagens', repinta = async () => { PN.em = 0; const k = PN.k; PN.d = await api('oficina_memoria_ver', { projeto: k }); PN.em = Date.now(); pintaPainel(); };
const A = {
  nova() { const p = C.proj; C.nov = null; trocar(p, 'nova'); $('#chT').focus(); }, async encerrar() { const r = await api('oficina_sessao_encerrar', { projeto: C.proj || undefined, sessao: C.d.sessao.id }); await puxar(); laco(); PN.em = 0; painel(); if (r.anotando) avisar('Encerrada. Estou anotando o que ficou.'); },
  pega(v) { const t = $('#chT'); t.value = 'Vamos continuar o que ficou pendente: ' + v; C.modo = 'conversa'; pintar(); t.focus(); t.dispatchEvent(new Event('input', { bubbles: true })); },
  abreS(v) { abrir(PN.k, v); }, async denovoS(v) { await api('oficina_sessao_encerrar', { projeto: PN.k, sessao: v }); await repinta(); painel(); },
  apagaS(v) { const x = PN.d.sessoes.find(s => s.id === v), k = PN.k; O.confirmar('Apagar esta sessão?', `<p><b style="color:#fff">${esc(x.nome)}</b></p><p>A conversa vai para a Lixeira do Windows. O que já foi anotado na memória continua, e você apaga lá se quiser. O código não muda.</p>`, 'Apagar', async () => { await api('oficina_sessao_apagar', { projeto: k, sessao: v, confirmado: true }); if (C.ses === v) C.ses = null; await repinta(); avisar('Sessão apagada.'); }); },
  edita(v) { PN.ed = v; pintaPainel(); const t = $('#mx' + v); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }, semEd() { PN.ed = null; pintaPainel(); }, async apagaM(v) { await api('oficina_memoria_apagar', { projeto: PN.k, id: v }); await repinta(); },
  fechar, print() { $('#chI').click(); }, tira(v) { C.an = C.an.filter(a => a.id !== v); pintar(); }, modo(v) { C.modo = v; pintar(); }, semCont() { C.cont = null; pintar(); }, async parar() { await api('oficina_chat_parar', { projeto: C.proj || undefined }); await puxar(); },
  nao(v) { C.cont = v; pintar(); $('#chT').focus(); }, async ok(v) { await api('oficina_chat_resultado', { projeto: C.proj, msg: v, resolveu: true }); await puxar(); }, async comecar(v) { avisar('Começando a correção…', 20000); await api('oficina_chat_comecar', { projeto: C.proj, msg: v }); $('#aviso').innerHTML = ''; await puxar(); laco(); },
  pedido(v) { fechar(); return O.ir('ped', { ped: v }); },
  ver(v, b) { const d = document.createElement('div'); d.className = 'modal amplia'; d.innerHTML = `<img src="${C.img.get(b.dataset.k)}" alt="Print ampliado">`; d.onclick = () => d.remove(); document.body.append(d); },
};
el.addEventListener('click', e => {
  const m = e.target.closest('[data-m]'); if (m) { const a = C.an.find(x => x.id === m.dataset.m), r = m.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100, y = (e.clientY - r.top) / r.height * 100, i = a.p.findIndex(p => Math.hypot((p[0] - x) * r.width, (p[1] - y) * r.height) < 1800); i < 0 ? a.p.push([x, y]) : a.p.splice(i, 1); a.guardado = null; return pintar(); }
  const b = e.target.closest('[data-c]'); if (!b || b.disabled) return; b.disabled = true; Promise.resolve().then(() => A[b.dataset.c](b.dataset.v, b)).catch(falha).finally(() => { if (b.isConnected) b.disabled = false; });
});
// o painel mora na página do sistema (#main), fora da gaveta
$('#main').addEventListener('click', e => { const b = e.target.closest('#sesP [data-c],#memP [data-c]'); if (!b || b.disabled) return; e.stopPropagation(); b.disabled = true; Promise.resolve().then(() => A[b.dataset.c](b.dataset.v, b)).catch(falha).finally(() => { if (b.isConnected) b.disabled = false; }); });
$('#main').addEventListener('submit', e => { const f = e.target.closest('.edM'); if (!f) return; e.preventDefault(); e.stopPropagation(); const i = f.dataset.id; api('oficina_memoria_salvar', { projeto: PN.k, id: i === 'novo' ? undefined : i, tipo: $('select', f).value, texto: $('textarea', f).value }).then(() => { PN.ed = null; return repinta(); }).catch(falha); });
el.addEventListener('submit', e => { e.preventDefault(); e.stopPropagation(); enviar().catch(falha); });
el.addEventListener('change', e => { e.stopPropagation(); const t = e.target; if (t.id === 'chP') trocar(t.value); if (t.id === 'chL') trocar(C.proj, t.value); if (t.id === 'chQ') C.quem = t.value; if (t.id === 'chI') receber(t.files).finally(() => { t.value = ''; }); });
el.addEventListener('keydown', e => { if (e.target.id === 'chT' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar().catch(falha); } });
document.addEventListener('keydown', e => { if (e.key !== 'Escape' || !C.on) return; const a = $('.amplia'); if (a) a.remove(); else if (el.contains(document.activeElement)) fechar(); });
// com o chat aberto, o que é colado ou solto NELE vai para a conversa (e não para o pedido que está atrás)
addEventListener('paste', e => { const f = e.clipboardData && e.clipboardData.files; if (!C.on || !f || !f.length || (!el.contains(e.target) && e.target !== document.body)) return; e.preventDefault(); e.stopImmediatePropagation(); receber(f); }, true);
for (const n of ['dragover', 'dragleave', 'drop']) addEventListener(n, e => { if (!C.on || !el.contains(e.target)) { if (n !== 'dragleave') el.classList.remove('solta'); return; } e.stopImmediatePropagation(); if (n !== 'dragleave') e.preventDefault(); el.classList.toggle('solta', n === 'dragover'); document.body.classList.remove('soltando'); if (n === 'drop') receber(e.dataTransfer.files); }, true);
window.novaChat = { abrir, fechar, painel, _C: C };
})();
