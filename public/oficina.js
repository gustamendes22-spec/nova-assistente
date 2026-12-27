/* NOVA — MODO TRABALHO (Oficina): um pedido do começo ao fim, numa tela só.
   Início (Planejando, Construindo, Prontos) → Planta, Telas, Comparar, Conversa, Plano (public/oficina-planta.js) → Construção, Teste, Entrega.
   Quem coordena é src/oficina.js; aqui é só a tela. Os pedidos antigos, sem planta, seguem com as fases de antes.
   Bloco branco = é a vez do Gustavo; losango cheio é o Claude; vazado é o Codex.
   Os protótipos rodam em molduras isoladas (sem acesso à NOVA e sem internet) e não são recriados quando a tela se atualiza:
   só muda o pedaço que mudou, para não perder o que ele estava clicando ou escrevendo. */
(() => {
'use strict';
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const I = { lixo: '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5"/></svg>', ok: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7"/></svg>', faz: '<svg class="gira" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 1-9 9"/></svg>', vaz: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/></svg>', nao: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  clip: '<svg viewBox="0 0 24 24"><path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.700 4.700L9.300 17a1.700 1.700 0 0 1-2.400-2.400L14.500 7"/></svg>',
  env: '<svg viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>', conv: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H10l-5 4v-4H4z"/></svg>', git: '<svg viewBox="0 0 24 24"><circle cx="6" cy="5" r="2.3"/><circle cx="6" cy="19" r="2.3"/><circle cx="18" cy="8" r="2.3"/><path d="M6 7.3v9.4M18 10.3c0 4-6 3-11 6.5"/></svg>' };
const FASES = ['Pedido', 'Protótipo', 'Plano', 'Construção', 'Teste', 'Entrega'];
const ESF = { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Extra', max: 'Máximo' };
const PAPEL = [['d1', 'Planeja e desenha', 'o protótipo, o plano e as respostas do chat'], ['d2', 'Dá a segunda opinião', 'outra versão, para você comparar'], ['c', 'Constrói', 'escreve o sistema, seguindo o plano'], ['r', 'Confere', 'revisa sem poder alterar'], ['c2', 'Reveza na construção', 'faz as etapas pares'], ['r2', 'Confere essas etapas', 'de preferência, da outra empresa']];
const GH = { pc: ['Só no meu PC', 'Nada sai deste computador. O histórico de versões fica na pasta do projeto.'], ramo: ['Num ramo do GitHub', 'Vai para uma cópia separada do repositório. O seu código principal só muda quando você aceitar.'], principal: ['No principal, depois que eu aprovar', 'O que você aprovou vai direto para o repositório principal.'] };
const GHN = { ...GH, ramo: ['Num repositório privado', 'A NOVA cria um repositório só seu no GitHub e envia quando você aprovar tudo.'] };

/* ---------- conversa com a NOVA ---------- */
async function api(name, args = {}) {
  const r = await fetch('/api/tool', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-nova-token': window.NOVA_TOKEN || '' }, body: JSON.stringify({ name, args }) }).catch(() => { throw new Error('Sem contato com a NOVA. Ela está aberta?'); });
  const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || 'A NOVA não respondeu.'); return j.result;
}
let D = null, V = null;   // início (listas) e o pedido aberto
const S = { aba: 'planta', abas: {}, tela: 'pedido', ped: null, proj: null, vendo: null, rasc: '', projN: '', anx: { novo: [], conv: [], prob: [] }, mot: null, gav: null, resp: {}, ver: null, modo: 'usar', cel: false, duplo: false, ad: 50, comp: true, conv: false, como: 'perguntar', pins: {}, npin: 0, novoC: null, prev: {}, conf: null, prob: {}, ent: null, arq: null, dif: {}, pj: {}, aba: null, manual: null };
const cp = o => JSON.parse(JSON.stringify(o));
const mot = id => (D && D.motores.find(m => m.id === id)) || { id, nome: id || '?', agente: 'claude', gasto: 1 };
const cor = id => mot(id).agente === 'codex' ? 'X' : 'C', nm = id => mot(id).nome, ag = id => `<span class="ag ${cor(id)}">${esc(nm(id))}</span>`;
const data = t => { if (!t) return ''; const d = new Date(t), h = new Date(), dia = x => x.toDateString(), hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); if (dia(d) === dia(h)) return 'hoje, ' + hora; h.setDate(h.getDate() - 1); if (dia(d) === dia(h)) return 'ontem, ' + hora; return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
const avisar = (t, ms = 5200) => { $('#aviso').innerHTML = `<div class="aviso">${esc(t)}</div>`; clearTimeout(avisar.t); avisar.t = setTimeout(() => { $('#aviso').innerHTML = ''; }, ms); };
const falha = e => avisar(e && e.message || String(e), 9000);
// uma ação por vez, em fila (nenhum clique se perde); o botão clicado espera. As demoradas correm por fora da fila.
let fila = Promise.resolve();
function fazer(f, b, solta) {
  if (b) { if (b.disabled) return; b.disabled = true; }
  const roda = async () => { try { await f(); } catch (e) { falha(e); } finally { if (b && b.isConnected) b.disabled = false; } };
  return solta ? roda() : (fila = fila.then(roda));
}

/* pinta um pedaço da tela só se ele mudou; devolve foco, rolagem e o que estava escrito */
function pinta(el, html) {
  if (!el || el.__h === html) return false;
  const vals = {}, f = document.activeElement, fid = f && el.contains(f) ? f.id : '', sel = fid && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null, rol = el.scrollTop;
  $$('textarea[id],input[id]:not([type=range]):not([type=file])', el).forEach(x => { if (x.value !== x.defaultValue) vals[x.id] = x.value; });
  const abertos = $$('details[open][id]', el).map(x => x.id);
  el.innerHTML = html; el.__h = html; el.scrollTop = rol;
  for (const [k, v] of Object.entries(vals)) { const x = document.getElementById(k); if (x && el.contains(x)) x.value = v; }
  abertos.forEach(k => { const x = document.getElementById(k); if (x) x.open = true; });
  if (fid) { const x = document.getElementById(fid); if (x) { x.focus({ preventScroll: true }); try { if (sel && sel[0] != null) x.setSelectionRange(...sel); } catch (_) {} } }
  return true;
}
// rascunhos: o que está escrito e ainda não foi enviado sobrevive à troca de aba e de tela (só enquanto a janela está aberta)
const RASC = new Map(), limpa = x => { if (!x) return; x.value = ''; RASC.delete(x.dataset.rasc); };
const rascunhos = () => $$('[data-rasc]').forEach(x => { if (x.__r === x.dataset.rasc) return; x.__r = x.dataset.rasc; if (!x.value && RASC.has(x.__r)) x.value = RASC.get(x.__r); });
document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.rasc; if (k) RASC.set(k, e.target.value); });
const limparCampo = id => limpa(document.getElementById(id));
// há quanto tempo: o número é escrito por fora do pinta(), para não redesenhar a tela a cada segundo
const ha = t => t ? `<span class="ha" data-desde="${+t}"></span>` : '';
const relogio = () => $$('.ha').forEach(e => { const s = Math.max(0, Math.round((Date.now() - e.dataset.desde) / 1000)), m = Math.floor(s / 60), t = m >= 60 ? `há ${Math.floor(m / 60)} h ${m % 60} min` : m ? `há ${m} min${m < 10 ? ` ${s % 60} s` : ''}` : `há ${s} s`; if (e.textContent !== t) e.textContent = t; });
setInterval(relogio, 1000);

/* ---------- topo ---------- */
const abertos = () => D.pedidos.filter(p => !p.fim);
const podeVer = (v, i) => i <= v.fase && !(i === 4 && v.fase === 5 && !v.fim) && !(v.fim && [3, 4].includes(i)) && !(v.correcao && i === 1);
const CAD = '<svg viewBox="0 0 16 16" role="img" aria-label="trancada"><path d="M3 7h10v7H3zM5 7V5a3 3 0 0 1 6 0v2"/></svg>';
const ABAS = [['planta', 'Planta'], ['telas', 'Telas'], ['comparar', 'Comparar'], ['conversa', 'Conversa'], ['plano', 'Plano'], ['obra', 'Construção']];
const projetoDe = k => D.projetos.find(p => p.chave === k);
function rail() {
  const v = S.tela === 'ped' && V, pj = S.tela === 'proj' && projetoDe(S.proj), pl = v && v.planta, it = pl && !v.comecou && !v.fim ? pl.itens : null, ab = it ? it.filter(i => !i.f).length : 0;
  const nav = !v ? '' : pl ? ABAS.map(a => `<button data-a="aba" data-v="${a[0]}" aria-current="${S.aba === a[0]}">${a[1]}${a[0] === 'obra' && !v.comecou ? CAD : ''}</button>`).join('') : FASES.map((f, i) => v.correcao && i === 1 ? '' : `<button data-a="fase" data-v="${i}" aria-current="${i === S.vendo}" ${podeVer(v, i) ? '' : 'disabled'}>${f}</button>`).join('');
  pinta($('#rail'), `<button class="m" data-a="novo" ${v || pj || S.tela === 'regras' ? 'title="Voltar para o início"' : ''}><img src="cavalo-luz.svg" alt=""><span>${esc(v ? (v.nome === 'Sistema novo' ? v.titulo : v.nome) : pj ? pj.nome : 'Modo trabalho')}</span></button>${nav ? `<nav aria-label="Partes do sistema">${nav}</nav>` : ''}<span class="dir">${it && it.length ? `<button class="tranca" data-a="aba" data-v="plano" title="Ver o que falta"><span><b>${it.length - ab} de ${it.length}</b> fechados</span><i>${it.map(i => `<u class="${i.f ? 'f' : ''}"></u>`).join('')}</i></button>` : ''}${v ? `<button class="link" data-a="apagar" data-v="${v.id}">Apagar</button>` : ''}<button class="link" data-a="motor" data-v="padrao">Equipe</button><button class="btn" data-a="chat">Chat</button><button class="fecha" data-a="sair" aria-label="Fechar o modo trabalho">${I.nao}</button></span>`);
}

/* ---------- molduras dos protótipos ---------- */
const FR = new Map();   // chave → { el, html }
const cacheHtml = new Map();
async function htmlDe(id, n, estado) { const k = [id, n, estado || ''].join('|'); if (!cacheHtml.has(k)) cacheHtml.set(k, api('oficina_prototipo', { id, n, estado }).then(r => r.html).catch(e => { cacheHtml.delete(k); throw e; })); return cacheHtml.get(k); }
// preenche <div data-q="n|estado"> com a página isolada; mantém a que já está lá
function molduras() {
  $$('[data-q]').forEach(async el => { if (el.__q === el.dataset.q) return; el.__q = el.dataset.q; const [n, est] = el.dataset.q.split('|');
    const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts allow-forms'); f.title = est === 'antes' ? 'A tela de hoje' : 'Protótipo'; f.className = 'usa'; el.prepend(f);
    try { f.srcdoc = await htmlDe(V.id, +n, est || undefined); } catch (e) { f.remove(); el.__q = ''; falha(e); } });
}
const pinsDe = n => (S.pins[V.id + '|' + n] ||= []);
const visAtiva = () => $('.mold:not([hidden]) .vis[data-n]');
addEventListener('message', e => {   // recados da página do protótipo: onde foi o clique, onde estão os comentários, a altura
  const d = e.data || {}; if (d.nova !== 1) return; const f = $$('.vis iframe').find(x => x.contentWindow === e.source); if (!f) return; const vis = f.closest('.vis');
  if (d.tipo === 'altura' && vis.classList.contains('comp')) { const c = $('.duas', vis); const h = Math.max(+c.dataset.h || 0, Math.min(6000, +d.h || 0)); c.dataset.h = h; c.style.height = h > vis.clientHeight ? h + 'px' : ''; }
  if (d.tipo === 'alvo' && S.novoC && S.novoC.id === d.id) { S.novoC.onde = String(d.onde || '').slice(0, 200); const p = $('.novo-c p', vis); if (p) p.textContent = S.novoC.onde; }
  if (d.tipo === 'pins' && vis.dataset.n) { vis.__pos = d.pos; posicionar(vis); }
});
function capa(vis) {   // comentários por cima da página
  let c = $('.capa', vis); if (!c) { c = document.createElement('div'); c.className = 'capa'; vis.append(c); }
  const P = pinsDe(+vis.dataset.n), nv = S.novoC && S.novoC.n === +vis.dataset.n ? S.novoC : null;
  pinta(c, P.map((p, i) => `<button class="pin" data-a="pin" data-v="${p.id}" data-pin="${p.id}" aria-label="Comentário ${i + 1}: ${esc(p.t)}">${i + 1}</button>`).join('') + (nv ? `<form class="novo-c" data-s="coment" style="left:${Math.max(6, Math.min(nv.x, vis.clientWidth - 276))}px;top:${Math.max(6, Math.min(nv.y + 14, vis.clientHeight - 190))}px"><p>${esc(nv.onde || '')}</p><textarea id="ctx" rows="2" aria-label="Comentário" placeholder="O que mudar aqui?"></textarea><div><button type="button" class="btn" data-a="semC">Cancelar</button><button class="btn vez">Comentar</button></div></form>` : ''));
  posicionar(vis);
}
function posicionar(vis) { const f = $('iframe', vis); if (!f) return; const dx = f.offsetLeft + f.clientLeft, dy = f.offsetTop + f.clientTop; $$('.capa .pin', vis).forEach(b => { const q = (vis.__pos || {})[b.dataset.pin]; b.hidden = !q || !q[2]; if (q) { b.style.left = q[0] + dx + 'px'; b.style.top = q[1] + dy + 'px'; } }); }
const folhas = v => { const pais = new Set(v.prototipos.map(x => x.de).filter(Boolean)); return v.prototipos.filter(x => !pais.has(x.n)).sort((a, b) => a.n - b.n); };   // a última versão de cada linha
const cabMold = (t, o = {}) => `<header><span>${t}</span>${o.ad ? '<button data-a="comp">Comparar</button>' : ''}${o.com || o.ad ? '<button data-a="modo" data-v="usar">Usar</button>' : ''}${o.com ? '<button data-a="modo" data-v="com">Comentar</button>' : ''}<button data-a="cel">Celular</button><button data-a="cheio">Ampliar</button></header>`;
const moldP = (n, t, o) => `<div class="mold" data-m="${n}">${cabMold(t, o)}<div class="vis" data-n="${n}" data-q="${n}|${o && o.est || ''}"></div></div>`;
const moldAD = (n, com) => `<div class="mold" data-m="ad" data-ad="1">${cabMold('Antes e depois', { ad: 1, com })}<div class="vis comp" style="--x:${S.ad}%"><div class="duas"><div data-q="${n}|antes"></div><div class="dep" data-q="${n}|depois"></div><u></u><input type="range" id="adx" min="4" max="96" value="${S.ad}" aria-label="Comparar antes e depois"></div></div><span class="rot" style="left:12px">Antes</span><span class="rot" style="right:12px">Depois</span></div>`;

/* ---------- fases ---------- */
// login do Claude Code vencido ou faltando: o aviso já traz o botão que abre o login (quem entra é ele)
const msgErro = t => { t = String(t || ''); const entra = /login do Claude Code|Claude Code deste PC (?:ainda )?n[ãa]o est[áa] logado/i.test(t); return esc(entra ? t.replace(/\s*Ofereça abrir[^]*$/, '') : t) + (entra ? '<span class="entra"><button class="btn vez" data-a="entrarC">Entrar no Claude</button></span>' : ''); };
const erroBox = v => v.erro ? `<div class="erro">${msgErro(v.erro)}</div>` : '';
const espera = (t, s, b = '', desde) => `<div class="espera"><svg class="gira" style="width:46px;height:46px;color:var(--gold);stroke-width:.9" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 1-9 9"/></svg><h2>${esc(t)}</h2>${ha(desde)}<p>${s}</p>${b}</div>`;
const SAIA = 'Você pode sair desta tela. A NOVA avisa quando for a sua vez.';
const optMot = (v, vazio) => (vazio ? `<option value="" ${v ? '' : 'selected'}>${vazio}</option>` : '') + ['claude', 'codex'].map(a => `<optgroup label="${a === 'claude' ? 'Claude' : 'Codex'}">${D.motores.filter(m => m.agente === a).map(m => `<option value="${esc(m.id)}" ${v === m.id ? 'selected' : ''} ${m.recusado && v !== m.id ? 'disabled' : ''}>${esc(m.nome)}${m.recusado ? ' (a conta não aceitou)' : ''}</option>`).join('')}</optgroup>`).join('');
const resumoMot = m => [...new Set([m.d1.m, m.c.m, m.c2 && m.c2.m, m.r.m].filter(Boolean))].map(ag).join('');
const F = [
v => v.fase === 0 && !v.correcao ? `<div style="max-width:760px">${erroBox(v)}<h1 style="margin-bottom:8px">Três perguntas <em>antes de desenhar.</em></h1><p style="margin-bottom:18px">Quanto mais certo o pedido, menos ida e volta depois.</p>${v.perguntas.map(q => `<div class="perg"><h3>${esc(q.texto)}</h3><div class="seg">${q.opcoes.map(o => `<button data-a="resp" data-q1="${q.id}" data-v="${esc(o)}" aria-pressed="${S.resp[q.id] === o}">${esc(o)}</button>`).join('')}</div></div>`).join('')}${listaAnx(v)}<div class="acao"><p>Pode pular. Eles escolhem o mais simples.</p><div><button class="btn" data-a="descartar">Descartar</button><button class="btn vez" data-a="desenhar">${Object.keys(S.resp).length ? 'Desenhar o protótipo' : 'Pular e desenhar'}</button></div></div></div>`
  : `<div class="cab"><h1>O seu <em>pedido.</em></h1></div><p style="font:600 20px/1.45 var(--txt);color:var(--cream);max-width:34em;white-space:pre-line">${esc(v.texto)}</p>${Object.keys(v.respostas).length ? `<ul class="itens">${v.perguntas.filter(q => v.respostas[q.id]).map(q => `<li>${esc(q.texto)} <b style="color:var(--cream)">${esc(v.respostas[q.id])}</b></li>`).join('')}</ul>` : ''}${listaAnx(v)}`,
v => {
  if (v.correcao) return '<p>Esta correção veio do chat: não precisa de protótipo.</p>';
  if (v.trab && v.fase === 1) return espera(v.trab, SAIA, '<button class="btn" data-a="pausar">Cancelar o desenho</button>', v.desde);
  if (!v.prototipos.length) return `${erroBox(v)}<div class="espera"><h2>Ainda sem protótipo</h2><p>Nada foi construído. Você pode pedir de novo ou trocar o motor.</p><div class="r2"><button class="btn" data-a="motor" data-v="ped">Trocar os motores</button><button class="btn vez" data-a="desenhar">Desenhar de novo</button></div></div>`;
  const mud = v.tipo === 'mudanca', fs = folhas(v), velhas = v.prototipos.filter(x => !fs.includes(x)), at = v.prototipos.find(x => x.n === S.ver), agora = v.fase === 1 && !v.fim, mostrar = [...new Set([...fs.slice(-4).map(x => x.n), at.n])];
  return `${agora ? erroBox(v) : ''}<div class="cab"><div class="r2"><div class="seg" role="group" aria-label="Versões">${fs.slice(-4).map(x => `<button data-a="ver" data-v="${x.n}">${ag(x.motor)} v${x.n}</button>`).join('')}${fs.length > 1 && !mud ? '<button data-a="duplo">Lado a lado</button>' : ''}</div>${velhas.length ? `<select id="velhas" aria-label="Versões anteriores" style="width:auto"><option value="">Versões anteriores</option>${velhas.map(x => `<option value="${x.n}" ${S.ver === x.n ? 'selected' : ''}>v${x.n}, ${esc(nm(x.motor))}</option>`).join('')}</select>` : ''}</div><p>${mud ? at.sem_tela ? '' : 'Arraste a linha para comparar com o sistema de hoje.' : 'Clique e use como se já estivesse pronto. Os dados são inventados.'}</p></div>
  <div id="molds">${mostrar.map(n => { const x = v.prototipos.find(y => y.n === n), t = `${esc(nm(x.motor))}, versão ${n}`; return mud && !x.sem_tela ? `<div data-v2="${n}">${moldAD(n, agora)}${moldP(n, t, { com: agora, ad: 1, est: 'depois' })}</div>` : `<div data-v2="${n}">${moldP(n, t, { com: agora })}</div>`; }).join('')}</div>
  ${agora ? `<div class="acao"><p id="npins"></p><div><button class="btn" data-a="descartar">Descartar</button><label class="refaz"><select id="refazer" aria-label="Refazer com outro motor">${optMot('', 'Refazer com…')}</select></label><button class="btn" data-a="ajustar">Pedir os ajustes</button><button class="btn vez" data-a="aprovarP">${mud ? 'Aprovar a mudança' : 'Aprovar esta versão'}</button></div></div>` : `<div class="acao"><p>Você aprovou a versão ${v.aprovada}. O sistema é construído para ficar igual a ela.</p></div>`}`;
},
v => {
  if (v.trab && v.fase === 2) return espera(v.trab, SAIA, '<button class="btn" data-a="pausar">Cancelar</button>', v.desde);
  if (!v.plano) return `${erroBox(v)}<div class="espera"><h2>O plano ainda não saiu</h2><p>O protótipo continua aprovado.</p><div class="r2"><button class="btn" data-a="motor" data-v="ped">Trocar os motores</button><button class="btn vez" data-a="replano">Fazer o plano</button></div></div>`;
  const E = v.plano.etapas, pode = v.fase === 2 && !v.fim, g = v.tipo === 'novo' ? GHN : GH, travada = e => v.comecou && e.status !== 'aguardando';
  return `${pode ? erroBox(v) : ''}<div class="plano"><div><h2 style="margin-bottom:8px">${E.length > 1 ? `${E.length} etapas, e você testa cada uma` : 'Uma etapa só'}</h2><p style="margin-bottom:16px;color:var(--dim)">${esc(v.plano.resumo || '')}</p>${E.map(e => `<div class="et"><b>${e.n}</b><h3>${esc(e.titulo)}</h3>${e.teste ? `<p>Você vai testar: ${esc(e.teste.replace(/[.\s]+$/, ''))}.</p>` : ''}<div class="q" style="grid-column:2">${travada(e) || v.fim ? `<span>Faz ${ag(e.motor.m)}</span><span>Confere ${ag(e.motor_revisao.m)}</span>` : `<label>Faz <select class="${cor(e.motor.m)}" id="et${e.n}c" data-et="${e.n}" data-c="c" aria-label="Quem faz a etapa ${e.n}">${optMot(e.motor.m)}</select></label><label>Confere <select class="${cor(e.motor_revisao.m)}" id="et${e.n}r" data-et="${e.n}" data-c="r" aria-label="Quem confere a etapa ${e.n}">${optMot(e.motor_revisao.m)}</select></label>`}</div>${e.descricao ? `<details id="de${e.n}"><summary>Detalhes</summary><p>${esc(e.descricao)}</p></details>` : ''}</div>`).join('')}
  ${pode ? `<form class="refz" data-s="replano"><input id="rpl" aria-label="O que mudar no plano" placeholder="Quer mudar algo no plano?"><button class="btn">Refazer o plano</button></form>` : ''}</div>
  <div class="onde"><h2>Onde eles trabalham</h2>${Object.entries(g).filter(([k]) => v.tipo !== 'novo' || k !== 'principal').map(([k, t]) => `<button data-a="gh" data-v="${k}" aria-pressed="${v.gh === k || (v.tipo === 'novo' && k === 'ramo' && v.gh === 'principal')}" ${v.fim ? 'disabled' : ''}><b>${t[0]}</b><small>${t[1]}</small></button>`).join('')}<p style="margin-top:14px;color:var(--dim)">Os agentes mexem só na pasta do projeto. Quem envia para o GitHub é a NOVA, e colocar no ar é sempre outra decisão, só sua.</p>${pode ? `${v.tipo === 'novo' ? `<label class="cfg" style="margin-top:18px">Nome do sistema<input id="nomeS" maxlength="60" value="${esc(v.plano.nome)}"></label>` : ''}<button class="btn vez" style="width:100%;margin-top:18px" data-a="comecar">Autorizar e começar</button><button class="btn" style="width:100%;margin-top:10px" data-a="descartar">Descartar</button>` : ''}${(v.plano.tecnologias || []).length ? `<details id="tec" style="margin-top:22px"><summary style="cursor:pointer;color:var(--gold);font-weight:600">Do que vai ser feito</summary><ul class="itens">${v.plano.tecnologias.map(t => `<li><b style="color:var(--cream)">${esc(t.nome)}</b> ${esc(t.motivo)}</li>`).join('')}</ul></details>` : ''}${(v.plano.riscos || []).length ? `<details id="ris" style="margin-top:12px"><summary style="cursor:pointer;color:var(--gold);font-weight:600">Cuidados</summary><ul class="itens">${v.plano.riscos.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}</div></div>`;
},
v => {
  const e = v.etapa; if (!e) return '<p>Todas as etapas foram aprovadas.</p>'; const parado = !v.trab;
  const acoes = e.discordancia ? '<button class="btn" data-a="aprovarT" data-v="1">Aprovar assim mesmo</button>' : e.falta_programa ? '<button class="btn vez" data-a="continuar" data-v="testar">Testar de novo</button>' : e.construida ? '<button class="btn" data-a="continuar" data-v="pular">Ir direto para o meu teste</button><button class="btn vez" data-a="continuar">Tentar de novo</button>' : '<button class="btn vez" data-a="continuar">Continuar</button>';
  return `<div class="obra"><div>${parado ? `<div class="erro" style="margin-bottom:12px">${v.erro ? msgErro(v.erro) : 'A etapa está parada. O que já foi feito continua guardado.'}${e.revisao && !e.revisao.aprovado ? `<ul class="itens">${e.revisao.itens.map(i => `<li>${esc(i.texto)}</li>`).join('')}</ul>` : ''}</div><div class="r2">${acoes}<button class="btn" data-a="motor" data-v="ped">Trocar o motor</button></div><form class="refz" data-s="corrigir" style="margin:12px 0 18px"><input id="notaC" aria-label="O que corrigir" placeholder="Ou diga o que eles devem corrigir"><button class="btn">Mandar corrigir</button></form>` : ''}<div id="molds">${v.aprovada ? moldP(v.aprovada, 'É assim que vai ficar (protótipo aprovado)', { est: v.tipo === 'mudanca' ? 'depois' : '' }) : ''}</div><div class="acao"><p>${parado ? '' : 'O sistema de verdade abre para teste quando a etapa ficar pronta. Nada muda sem você aprovar.'}</p><div><button class="btn" data-a="descartar">Descartar</button>${parado ? '' : '<button class="btn" data-a="pausar">Pausar</button>'}</div></div></div></div>`;
},
v => v.etapa && v.fase === 4 ? '<div class="testar"><div class="mold" id="previa"></div><div id="testes" class="branca"></div></div>' : '<p>Esta etapa já foi testada.</p>',
v => {
  const e = S.ent && S.ent.id === v.id ? S.ent : null; if (!e) return espera('Juntando o que mudou', 'Um instante.');
  const g = (v.tipo === 'novo' ? GHN : GH)[v.gh === 'principal' && v.tipo === 'novo' ? 'ramo' : v.gh], c = e.conferido, env = e.enviado, lin = (ok, t, n) => `<li>${ok ? I.ok : I.nao.replace('<svg', '<svg style="color:var(--gold)"')}${ok ? t : n}</li>`;
  const rec = e.receita && e.receita.tipo === 'versao' ? 'Sobe uma versão nova, envia ao principal' + (e.receita.workflow ? ' e gera o pacote no GitHub' : '') + '.' : 'Envia ao principal do GitHub' + (e.publica_sozinho ? ', e o seu site ou sistema se atualiza sozinho' : '') + '.';
  const git = v.gh === 'pc' ? `<p>Permissão atual: <b style="color:var(--cream)">só no meu PC</b>. Nada foi enviado.</p><button class="btn" data-a="gh" data-v="ramo">${v.tipo === 'novo' ? 'Permitir um repositório privado' : 'Permitir num ramo separado'}</button>`
    : env ? `<p>${env.onde === 'ramo' ? env.aberto ? 'Enviado. O pedido de mudança está aberto para você aceitar.' : 'Enviado num ramo separado. Abra o pedido de mudança no GitHub se quiser aceitar por lá.' : 'Enviado para o GitHub.'}</p>${env.link || e.github.link ? `<button class="btn" data-a="link" data-v="${esc(env.link || e.github.link)}">Ver no GitHub</button>` : ''}`
    : v.gh === 'principal' && e.publica_sozinho ? '<p>Neste sistema, enviar para o principal já coloca no ar. Por isso, só com a frase abaixo.</p>'
    : !e.github.ligado && v.tipo !== 'novo' ? '<p>Este projeto não está ligado a um repositório do GitHub.</p>'
    : `<p>${v.tipo === 'novo' ? 'A NOVA cria um repositório privado com o nome do sistema e envia.' : v.gh === 'ramo' ? `Vai para o ramo <code>${esc(e.ramo)}</code>. O principal não muda.` : `Vai para <code>${esc(e.base)}</code>, o ramo principal.`}</p><button class="btn vez" data-a="enviar">Enviar para o GitHub</button>${S.manual ? `<p style="margin-top:14px">O GitHub CLI não está pronto neste PC. <button class="link" data-a="link" data-v="${esc(S.manual)}">Crie o repositório por aqui</button>, sem README, e cole o endereço:</p><form class="refz" data-s="ligar"><input id="ghurl" placeholder="https://github.com/você/sistema" aria-label="Endereço do repositório"><button class="btn">Ligar e enviar</button></form>` : ''}`;
  const pubE = e.publicando && e.publicando.status === 'rodando';
  return `${erroBox(v)}<div class="ent"><div><h2>O que mudou</h2><p style="margin:8px 0 20px;max-width:56ch">${esc(e.resumo || '')}</p>${e.segredos.length ? `<div class="erro"><b>Não dá para enviar assim.</b> Encontrei senha ou chave: ${esc(e.segredos.slice(0, 3).join('; '))}</div>` : ''}${e.riscos.length ? `<h3 style="margin-bottom:4px">Vale olhar</h3><ul class="itens" style="margin-bottom:22px">${e.riscos.map(r => `<li>${esc(r.texto.charAt(0).toUpperCase() + r.texto.slice(1))}</li>`).join('')}</ul>` : ''}<h3 style="margin-bottom:8px">Arquivos <small style="font:500 14px var(--txt);color:var(--dim)">${e.total}</small></h3><div class="hist">${e.arquivos.map((a, i) => `<div class="arq"><button data-a="arq" data-v="${i}" aria-expanded="${S.arq === i}">${esc(a.arquivo)}<span>${a.mais == null ? 'arquivo' : `+${a.mais} −${a.menos}`}</span></button>${S.arq === i ? `<pre class="livre">${linhasDif(a.arquivo)}</pre>` : ''}</div>`).join('') || '<p>Nenhum arquivo mudou.</p>'}</div><h3 style="margin:26px 0 6px">Conferido antes de chegar aqui</h3><ul class="conf">${lin(c.testes, 'Testes automáticos passaram', c.sem_testes ? 'O projeto não tem testes automáticos' : 'Nem todos os testes automáticos passaram')}${lin(c.revisado, 'Outro motor revisou cada etapa', 'A revisão foi pulada em alguma etapa')}${lin(c.testado, 'Você testou tudo o que mudou', 'Você aprovou sem testar tudo')}${lin(!e.segredos.length, 'Nenhuma senha ou chave nos arquivos', 'Há senha ou chave nos arquivos')}</ul></div>
  <div><div class="caixa" style="margin-bottom:16px"><h2>Abrir o sistema</h2><p>Veja o resultado final rodando neste PC.</p><div class="r2"><button class="btn" data-a="previaE">Abrir</button><button class="link" data-a="pasta">Onde está a pasta</button></div><div id="previaE"></div></div><div class="caixa"><h2>GitHub</h2>${v.fim ? `<p>${env ? 'Enviado.' : 'Nada pendente.'}</p>${e.github.link ? `<button class="btn" data-a="link" data-v="${esc(e.github.link)}">Ver no GitHub</button>` : ''}` : git}</div>
  <div class="caixa"><h2>Colocar no ar</h2>${v.fim === 'publicado' ? `<p>Publicado${v.versao ? ` na versão ${esc(v.versao)}` : ''}. A versão anterior continua no histórico.</p>` : v.fim ? `<p>${v.fim === 'guardado' ? 'Guardado neste PC, sem publicar.' : v.fim === 'enviado' ? 'Entra no ar quando você aceitar a mudança no GitHub e publicar.' : 'Pedido descartado.'}</p>` : pubE || v.trab === 'Publicando' ? `<p>Publicando agora.</p><div class="feed">${((e.publicando || {}).passos || []).slice(-6).map(p => `<div><span>${esc(p.texto)}</span></div>`).join('')}</div>` : e.github.ligado ? `<p>${esc(rec)} Só acontece se você escrever a frase.</p><form data-s="publicar" class="refz" style="margin:0"><input id="frase" autocomplete="off" aria-label="Escreva pode publicar" placeholder="pode publicar"><button class="btn">Publicar</button></form>` : '<p>Precisa estar no GitHub primeiro.</p>'}</div>${v.fim ? '' : `<p style="margin-top:14px;display:flex;gap:22px;flex-wrap:wrap"><button class="link" data-a="guardar">${env && env.onde === 'ramo' ? 'Terminar e deixar no GitHub' : 'Guardar no PC e terminar'}</button><button class="link" data-a="descartar" style="color:var(--dim)">Descartar</button></p>`}</div></div>`;
}];
// a lista de testes fica à parte: o sistema aberto ao lado não pode recarregar a cada "Funcionou"
function testes(v) {
  const el = $('#testes'); if (!el || !v.etapa) return; const e = v.etapa;
  const R = e.roteiro, ok = R.length && R.every(r => r.resultado === 'ok'), pb = R.filter(r => r.resultado === 'problema');
  pinta(el, `<h2>Sua vez de testar</h2><p style="color:var(--dim);margin:5px 0 14px">${v.plano.etapas.length > 1 ? `Etapa ${e.n} de ${v.plano.etapas.length}: ${esc(e.titulo)}` : 'Use o sistema aqui em cima e marque.'}</p>${e.testes && e.testes.sem_testes ? '<p class="st" style="color:var(--gold);margin-bottom:10px">Este projeto não tem testes automáticos. O seu teste conta mais.</p>' : ''}<div class="checa">${R.map((r, i) => `<div class="chk"><p>${esc(r.funcao)}</p>${r.como ? `<small>${esc(r.como)}</small>` : ''}${r.esperado ? `<small>Deve acontecer: ${esc(r.esperado)}</small>` : ''}<div class="b"><button class="sim" data-a="chk" data-k="${i}" data-v="ok" aria-pressed="${r.resultado === 'ok'}">Funcionou</button><button class="nao" data-a="chk" data-k="${i}" data-v="problema" aria-pressed="${r.resultado === 'problema' || S.prob[i] === true}">Deu problema</button></div>${r.resultado === 'problema' ? `<p class="st">${esc(r.nota)}</p>` : S.prob[i] ? `<form data-s="prob" data-k="${i}"><textarea id="pb${i}" rows="2" required aria-label="O que aconteceu" placeholder="O que aconteceu? Pode colar um print aqui."></textarea><div class="anx" data-anx="prob" hidden></div><div class="r2"><button type="button" class="btn" data-a="anexar" data-v="prob">${I.clip}Print</button><button class="btn" style="flex:1">Anotar o problema</button></div></form>` : ''}</div>`).join('')}</div>
  <div class="acao" style="border-top:1px solid var(--line);padding-top:18px">${pb.length ? `<button class="btn vez" data-a="corrigirT">Mandar corrigir ${pb.length > 1 ? pb.length + ' problemas' : ''}</button>` : `<button class="btn vez" data-a="aprovarT" ${ok ? '' : 'disabled'}>${e.n < v.plano.etapas.length ? 'Aprovar a etapa' : 'Aprovar'}</button>`}<button class="btn" data-a="descartar">Descartar</button></div>${ok || pb.length ? '' : '<p style="margin-top:10px"><button class="link" data-a="aprovarT" data-v="1">Aprovar sem testar tudo</button></p>'}`);
}
const linhasDif = a => { const d = S.dif[a]; if (!d) return '<span>  carregando…</span>'; if (d.binario) return '<span>  arquivo que não é texto</span>'; return d.linhas.map(l => `<span class="${l[0] === '+' ? 'mais' : l[0] === '-' ? 'menos' : ''}">${esc(l || ' ')}</span>`).join('') + (d.cortado ? '<span>  … continua no arquivo</span>' : ''); };

/* ---------- prévia do sistema de verdade ---------- */
const alvoPrevia = () => S.tela === 'proj' ? { projeto: S.proj } : { id: S.ped };
function corpoPrevia(p, h) {   // o conteúdo da moldura conforme o estado
  if (p.erro) return `<div class="espera"><h3>Não abriu</h3><p>${esc(p.erro)}</p>${p.saida && p.saida.length ? `<div class="saida">${esc(p.saida.join('\n'))}</div>` : ''}<div><button class="btn vez" data-a="abrirP">Tentar de novo</button></div></div>`;
  if (p.sem) return `<div class="espera"><h3>Ainda não sei abrir este sistema</h3><p>${esc(p.sem)}</p></div>`;
  if (p.comando) return `<div class="espera"><h3>Posso rodar este comando no seu PC?</h3><p>É ele que abre o sistema. Pergunto só na primeira vez.</p><div class="comando">${esc(p.comando)}</div><div><button class="btn vez" data-a="abrirP" data-v="sim">Pode rodar</button></div></div>`;
  if (p.abrindo) return `<div class="espera">${I.faz.replace('class="gira"', 'class="gira" style="width:34px;height:34px;color:var(--gold)"')}<h3>Abrindo o sistema</h3><p>${p.seg > 25 ? 'Está demorando mais que o normal. Veja o que ele diz:' : 'Na primeira vez pode demorar um pouco.'}</p>${p.seg > 25 && p.saida && p.saida.length ? `<div class="saida">${esc(p.saida.join('\n'))}</div>` : ''}<div><button class="btn" data-a="fecharP">Parar</button></div></div>`;
  if (p.pronta && !p.embute) return `<div class="espera"><h3>O sistema está aberto</h3><p>Ele não aceita ser mostrado aqui dentro, então abre no navegador.</p><div><button class="btn vez" data-a="navP">Abrir no navegador</button><button class="btn" data-a="fecharP">Fechar o sistema</button></div></div>`;
  return h;
}
function pintarPrevia() {
  const p = S.prev, m = $('#previa');
  if (m) {
    if (p.pronta && p.embute) { if (m.__url !== p.url) { m.__h = ''; m.__url = p.url; pinta(m, `<header><span aria-hidden="true"></span><button data-a="recarregaP">Recarregar</button><button data-a="cel">Celular</button><button data-a="navP">Navegador</button><button data-a="cheio">Ampliar</button><button data-a="fecharP">Fechar</button></header><div class="vis"><iframe class="usa" id="vivo" title="Sistema rodando" sandbox="allow-scripts allow-forms allow-same-origin allow-modals allow-popups allow-downloads" src="${esc(p.url)}"></iframe></div>`); } }
    else { m.__url = ''; pinta(m, `<header><span>O sistema de verdade</span></header><div class="vis">${corpoPrevia(p, `<div class="espera"><h3>A versão nova está pronta para testar</h3><p>Ela roda só neste PC, com dados de teste.</p><div><button class="btn vez" data-a="abrirP">Abrir o sistema</button></div></div>`)}</div>`); }
  }
  const s = $('#previaE') || $('#previaPj'); if (s) pinta(s, p.pronta || p.abrindo || p.erro || p.sem || p.comando ? corpoPrevia(p.pronta ? { ...p, embute: false } : p, '').replace('Ele não aceita ser mostrado aqui dentro, então abre no navegador.', 'Rodando neste PC.') : '');
}
async function abrirPrevia(sim) {
  const al = alvoPrevia(), r = await api('oficina_previa_abrir', { ...al, confirmado: !!sim, comando: sim ? S.prev.comando : undefined });
  S.prev = r.precisa_confirmar ? { comando: r.comando } : r.sem_jeito ? { sem: r.aviso } : { abrindo: true, seg: 0 }; pintarPrevia(); if (S.prev.abrindo) seguirPrevia();
}
async function seguirPrevia() {
  clearTimeout(seguirPrevia.t); const al = JSON.stringify(alvoPrevia()); let e; try { e = await api('oficina_previa_estado', JSON.parse(al)); } catch (x) { return; }
  if (al !== JSON.stringify(alvoPrevia())) return;
  if (e.pronta) { const antes = S.prev.pronta; S.prev = { pronta: true, embute: e.embute, url: e.url }; if (!antes && (!e.embute || !$('#previa'))) api('oficina_previa_navegador', JSON.parse(al)).catch(() => {}); }
  else if (e.parou) S.prev = { erro: e.erro || (e.codigo ? 'O programa fechou com erro.' : 'O programa abriu e fechou sozinho. Se ele abriu outra janela, use por lá.'), saida: e.saida };
  else if (e.aberta) S.prev = { abrindo: true, seg: e.segundos, saida: e.saida }; else S.prev = {};
  pintarPrevia(); ajustar(); if (S.prev.abrindo) seguirPrevia.t = setTimeout(seguirPrevia, 1500); else if (S.prev.pronta) seguirPrevia.t = setTimeout(seguirPrevia, 12000);
}

/* ---------- motores ---------- */
const alvoM = o => o === 'ped' ? V.motores : o === 'padrao' ? D.padrao : S.mot;
const igual = (a, b) => PAPEL.every(([k]) => (a[k] || {}).m === (b[k] || {}).m && (a[k] || {}).e === (b[k] || {}).e);
const papeis = (m, o) => `<div class="seg" role="group" aria-label="Combinação pronta">${Object.entries(D.presets).map(([k, p]) => `<button type="button" data-a="pre" data-v="${k}" data-o="${o}" aria-pressed="${igual(p.motores, m)}">${p.nome}</button>`).join('')}<button type="button" disabled style="opacity:1" aria-pressed="${!Object.values(D.presets).some(p => igual(p.motores, m))}">Do meu jeito</button></div>${PAPEL.filter(([k]) => k !== 'r2' || m.c2).map(([k, n, d]) => `<div class="papel"><div><b>${n}</b><small>${d}</small></div><select class="mx ${m[k] ? cor(m[k].m) : ''}" id="mx-${o}-${k}" data-m="${k}" data-o="${o}" aria-label="${n}">${optMot(m[k] && m[k].m, { d2: 'Ninguém', c2: 'Ninguém' }[k] || '')}</select><select id="me-${o}-${k}" data-me="${k}" data-o="${o}" aria-label="Esforço: ${n}" ${m[k] ? '' : 'disabled'}>${Object.entries(ESF).map(([e, t]) => `<option value="${e}" ${m[k] && m[k].e === e ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`).join('')}<div class="opc" style="margin:14px 0"><label>Usar o mesmo em tudo <select id="mt-${o}" data-tudo="${o}" aria-label="Usar o mesmo motor em tudo">${optMot('', 'Escolher')}</select></label></div>${m.c.m === m.r.m ? `<p class="alerta">${esc(nm(m.c.m))} vai conferir o próprio trabalho. Funciona, mas um motor diferente costuma achar mais erros.</p>` : ''}`;
const seErrado = () => `<h2 style="margin:28px 0 12px">Se der errado</h2><div style="display:grid;gap:14px"><label class="cfg">Quando a correção também falha<select id="cRe"><option value="forte" ${D.config.reforco === 'forte' ? 'selected' : ''}>Um dos mais fortes assume</option><option value="mesmo" ${D.config.reforco === 'forte' ? '' : 'selected'}>Continua com quem construiu</option></select></label><label class="cfg">Quando o limite de um deles acaba<select id="cLi"><option value="trocar" ${D.config.limite === 'trocar' ? 'selected' : ''}>Passa para o da outra conta</option><option value="parar" ${D.config.limite === 'trocar' ? '' : 'selected'}>Para e me avisa</option></select></label></div>`;
// o que o próprio Claude Code respondeu sobre a versão (não é o que a lista promete)
const versao = x => x.agente !== 'claude' || x.recusado ? '' : `<span class="versao">${x.visto ? `${x.visto.outro ? 'Atenção: quem respondeu foi o' : 'Confirmado:'} ${esc(x.visto.nome)}, em ${esc(x.visto.dia.split('-').reverse().slice(0, 2).join('/'))}` : 'Ainda não conferi na sua conta'}</span>`;
const listaMot = () => `<div class="mots">${D.motores.map(x => `<div class="${x.agente === 'codex' ? 'X' : 'C'}"><span class="gasto" role="img" aria-label="Gasto ${x.gasto} de 4">${[1, 2, 3, 4].map(i => `<i class="${i <= x.gasto ? 'on' : ''}"></i>`).join('')}</span><span class="ag">${esc(x.nome)}</span><p>${x.recusado ? `A sua conta não aceitou este. <button class="link" data-a="testarM" data-v="${esc(x.id)}">Testar de novo</button>` : esc(x.sobre)}${versao(x)}</p></div>`).join('')}</div><p style="margin-top:14px;color:var(--dim)">As barrinhas comparam quanto cada um gasta do seu limite.</p><p style="margin-top:12px"><button class="btn" data-a="versoes">Conferir versões do Claude</button></p><p style="color:var(--dim);margin-top:8px">Faz uma pergunta mínima para cada modelo e mostra qual versão respondeu.</p><form class="addm" data-s="addm"><select id="addA" aria-label="De qual conta"><option value="claude">Claude</option><option value="codex">Codex</option></select><input id="addN" aria-label="Nome do modelo" placeholder="Modelo novo, ex.: claude-opus-5-6"><button class="btn">Testar e adicionar</button></form>`;
function gaveta() {
  const o = S.gav; if (!o) { pinta($('#sobre'), S.conf ? modalConf() : ''); return; }
  const nova = !$('.gaveta'), v = o === 'ped' && V, rol = $('.gaveta>section') ? $('.gaveta>section').scrollTop : 0;
  pinta($('#sobre'), `<div class="gaveta" data-fora><section role="dialog" aria-modal="true" aria-label="Escolher os motores"><div class="cab"><h1 style="font-size:36px">Quem faz <em>o quê.</em></h1><button class="btn" data-a="fechaMot">Pronto</button></div><p>${v ? v.fase >= 3 && !v.fim ? v.trab || v.fase === 4 ? 'Vale da próxima etapa em diante. A etapa de agora termina com o motor que começou.' : 'Vale a partir desta etapa, quando você mandar continuar.' : 'Vale só para este pedido.' : o === 'padrao' ? 'Os mais fortes pensam e conferem; os mais leves escrevem o código, que é o que mais gasta. Vale para os próximos pedidos e para o chat.' : 'Vale para o pedido que você está escrevendo.'}</p>${papeis(alvoM(o), o)}${o === 'padrao' ? seErrado() : ''}<h2 style="margin:28px 0 10px">Os motores da sua conta</h2>${listaMot()}</section></div>`);
  if (!nova) { $('.gaveta').style.animation = 'none'; $('.gaveta>section').style.animation = 'none'; $('.gaveta>section').scrollTop = rol; } else $('.gaveta .btn').focus();
}
async function salvarMot(o, m) { if (o === 'mot') S.mot = m; else if (o === 'padrao') { D.padrao = m; S.mot = cp(m); await api('oficina_motores_salvar', { motores: m }); } else { V.motores = m; await api('oficina_motores_salvar', { id: V.id, motores: m }); await atualizar(); } ver(); gaveta(); }

/* ---------- confirmação na própria tela ---------- */
const modalConf = () => `<div class="modal" data-fora2><section role="alertdialog" aria-modal="true" aria-label="${esc(S.conf.t)}"><h2>${esc(S.conf.t)}</h2>${S.conf.h}<div class="r2"><button class="btn" data-a="confNao">${S.conf.nao || 'Voltar'}</button><button class="btn vez" data-a="confSim">${S.conf.sim}</button></div></section></div>`;
const confirmar = (t, h, sim, f) => { S.conf = { t, h, sim, f }; S.gav = null; gaveta(); $('.modal .btn').focus(); };

/* ---------- telas ---------- */
const lixeira = p => `<button class="lixo" data-a="apagar" data-v="${p.id}" title="Apagar" aria-label="Apagar: ${esc(p.titulo)}">${I.lixo}</button>`;
const linhaP = (p, d) => `<div class="cl"><button class="linha" data-a="ped" data-v="${p.id}"><span><b>${esc(p.titulo)}</b><small>${esc(p.nome)}</small></span><span class="${d ? 'V' : ''}" style="${d ? 'font-weight:650' : ''}">${esc(p.estado)}</span></button>${lixeira(p)}</div>`;
// dois com o mesmo nome: a linha de baixo diz de onde é cada um
const ondeFica = p => p.repetido ? p.no_pc ? 'Pasta ' + String(p.pasta).split(/[\\/]/).filter(Boolean).slice(-2).join('\\') + (p.repo ? ', no GitHub' : ', sem GitHub') : 'GitHub: ' + p.repo : p.no_pc ? p.repo ? 'No seu PC e no GitHub' : 'No seu PC' : 'No GitHub';
const rotulo = p => p.repetido ? `${p.nome} (${p.no_pc ? p.repo ? 'PC e GitHub' : 'só no PC' : 'GitHub'})` : p.nome;
const T = {
  pedido() {
    const L = abertos(), pl = L.filter(p => !p.comecou && !p.correcao), ob = L.filter(p => p.comecou || p.correcao), ord = l => [...l].sort((a, b) => b.vez - a.vez), li = (p, i) => `<li><button class="l ${p.vez && !i ? 'v' : ''}" data-a="ped" data-v="${p.id}"><b>${esc(p.titulo)}</b><small>${p.tipo === 'novo' ? '' : esc(p.nome) + ': '}${esc(p.tipo === 'novo' ? p.estado : p.estado.charAt(0).toLowerCase() + p.estado.slice(1))}</small><span>${p.trab ? p.desde ? ha(p.desde) : 'Trabalhando' : 'Continuar'}</span></button>${lixeira(p)}</li>`;
    return `<div class="rola"><div class="pag"><form data-s="novo" class="nov"><h1>O que vamos criar?</h1><textarea id="txt" data-rasc="txt" rows="1" aria-label="Sua ideia" placeholder="Conte do seu jeito. Ex.: um sistema para as entregas da loja"></textarea><div class="anx" data-anx="novo" hidden></div><div class="r2"><select id="projN" aria-label="Sistema novo ou mudança"><option value="">Sistema novo</option>${D.projetos.length ? `<optgroup label="Mudar um que já tenho">${D.projetos.map(p => `<option value="${esc(p.chave)}" ${S.projN === p.chave ? 'selected' : ''}>${esc(rotulo(p))}</option>`).join('')}</optgroup>` : ''}</select><button type="button" class="btn" data-a="anexar" data-v="novo">${I.clip}Anexar</button><button type="button" class="mbt" data-a="motor" data-v="mot">Motores ${resumoMot(S.mot)}</button><button class="btn vez">Montar a planta</button></div></form>
    <div class="tres lin"><section><h2>Planejando</h2><p>Ninguém escreve código ainda.</p><ul>${ord(pl).map(li).join('') || '<li class="nd">Nada em planejamento.</li>'}</ul></section>
    <section><h2>Construindo</h2><p>Um constrói, outro revisa, você testa.</p><ul>${ord(ob).map(li).join('') || '<li class="nd">Vazio. Quando você libera um plano, ele passa para cá.</li>'}</ul></section>
    <section><h2>Prontos</h2><p>Para abrir, usar ou mudar.</p><ul>${D.projetos.map(p => `<li><button class="l" data-a="proj" data-v="${esc(p.chave)}"><b>${esc(p.nome)}</b><small>${esc(ondeFica(p))}</small><span>Abrir</span></button></li>`).join('') || '<li class="nd">Nenhum sistema na lista.</li>'}</ul></section></div>
    <section class="gith" aria-labelledby="gitT"><h2 id="gitT">Meu GitHub</h2><div id="gitC"></div></section>
    <div class="pe-ini"><button class="link" data-a="procurar">Procurar mais sistemas</button><button class="link" data-a="regras">Regras</button><button class="link" data-a="antigas">Telas antigas</button></div></div></div>`;
  },
  ped() { return '<div class="topo" id="topo"></div><div class="corpo"><div class="palco" id="palco"></div><section class="conv" id="conv" aria-label="Etapas e conversa"><header><h3 id="convT">Conversa</h3><button class="link falar-m" data-a="conv">Fechar</button></header><div class="passos" id="passos"></div><div class="msgs" id="msgs"></div><form data-s="msg" id="fmsg"></form></section></div>'; },
  proj() {
    const p = S.pj[S.proj]; if (!p) return `<div class="livre" style="grid-row:1/-1;padding:46px">${espera('Abrindo ' + (projetoDe(S.proj) || {}).nome, 'Lendo o histórico do projeto.')}</div>`;
    const ps = D.pedidos.filter(x => x.chave === p.chave && x.fim !== 'descartado'), ab = ps.filter(x => !x.fim), ok = ps.filter(x => x.fim);
    return `<div class="livre" style="grid-row:1/-1;padding:clamp(22px,4vw,46px) clamp(16px,3.4vw,50px)"><div class="cab"><div><h1>${esc(p.nome)}</h1><p style="margin-top:8px">${I.git.replace('<svg', '<svg style="vertical-align:-4px;margin-right:7px"')}${esc(p.repo || 'só neste PC')}${p.no_pc ? '' : ', ainda não baixado'}${p.repetido && p.pasta ? '<br>' + esc(p.pasta) : ''}</p></div><div class="r2"><button class="btn" data-a="abrirP">Abrir como está hoje</button></div></div><div id="previaPj"></div><div class="mem2"><section id="sesP"></section><section id="memP"></section></div><h2 style="margin-top:44px">Uma mudança maior</h2><form data-s="mudar" style="margin:14px 0 34px"><textarea id="txt2" data-rasc="txt2|${esc(p.chave)}" aria-label="O que mudar" style="font:600 18px/1.4 var(--txt);min-height:86px" placeholder="O que você quer mudar no ${esc(p.nome)}?"></textarea><div class="anx" data-anx="novo" hidden></div><div class="acao"><p style="color:var(--dim)">Eles leem o sistema e montam a planta dele. O que funciona continua como está até você aprovar o novo.</p><div><button type="button" class="mbt" data-a="motor" data-v="mot">Motores ${resumoMot(S.mot)}</button><button type="button" class="btn" data-a="anexar" data-v="novo">${I.clip}Anexar</button><button class="btn vez">Mudar este sistema</button></div></div></form>
    <div class="plano"><div>${ps.length ? `<h2 style="margin-bottom:12px">Pedidos</h2><div class="lista" style="margin-bottom:34px">${ab.map(x => linhaP(x, x.vez)).join('')}${ok.map(x => `<div class="cl"><button class="linha" data-a="ped" data-v="${x.id}"><span><b>${esc(x.titulo)}</b><small>${data(x.fim_em)}</small></span><span style="color:var(--ok)">${x.fim === 'publicado' ? 'Publicado' : x.fim === 'enviado' ? 'No GitHub' : 'Guardado'}</span></button>${lixeira(x)}</div>`).join('')}</div>` : ''}<h2 style="margin-bottom:12px">Histórico</h2><div class="lista">${p.historico.map(h => `<div><span><b>${esc(h.texto)}</b><small>${data(h.quando)}</small></span><code style="color:var(--dim);font:500 12.5px var(--mono)">${esc(h.commit)}</code></div>`).join('') || `<p>${p.no_pc ? 'Sem histórico do Git nesta pasta.' : 'Aparece depois que o projeto for baixado, no primeiro pedido.'}</p>`}</div></div><div class="onde"><h2>GitHub</h2>${Object.entries(GH).map(([k, g]) => `<button data-a="ghP" data-v="${k}" aria-pressed="${p.gh === k}" ${p.repo ? '' : 'disabled'}><b>${g[0]}</b><small>${g[1]}</small></button>`).join('')}${p.publica_sozinho ? '<p style="margin-top:14px;color:var(--dim)">Neste sistema, o principal vai direto para o ar. A NOVA sempre pede a frase “pode publicar” antes.</p>' : ''}</div></div></div>`;
  },
  regras() {
    const L = [['Ler o projeto', 'Só a pasta daquele sistema. No desenho e na conferência, sem poder alterar', 'Sempre'], ['Alterar arquivos do projeto', 'Num ramo separado, com ponto de retorno', 'Depois do plano aprovado'], ['Rodar os testes', 'No seu PC', 'Sempre'], ['Abrir o sistema para teste', 'Mostra o comando na primeira vez', 'Pergunta'], ['Enviar para o GitHub', 'Quem envia é a NOVA, conforme a permissão de cada sistema', 'Só se você permitir'], ['Colocar no ar', 'Só com a frase “pode publicar”', 'Só você'], ['Enviar senhas ou chaves', 'A NOVA procura nos arquivos e segura o envio', 'Nunca']];
    return `<div class="livre" style="grid-row:1/-1;padding:clamp(22px,4vw,46px) clamp(16px,3.4vw,50px)"><h1 style="margin-bottom:26px">O que eles podem <em>fazer.</em></h1><div class="plano meio"><div><table class="perm">${L.map(l => `<tr><td>${l[0]}<br><small style="font-weight:450;color:var(--dim);font-size:13.5px">${l[1]}</small></td><td class="${/você|Pergunta/.test(l[2]) ? 'V' : ''}" ${l[2] === 'Nunca' ? 'style="color:var(--err)"' : ''}>${l[2]}</td></tr>`).join('')}</table><div style="display:grid;gap:16px;margin-top:30px"><h2>Quando avisar e parar</h2><label class="cfg">Avisar quando for a minha vez<select id="cAv">${[['tudo', 'Aqui e no Telegram'], ['robo', 'Só aqui'], ['nada', 'Não avisar']].map(o => `<option value="${o[0]}" ${D.config.avisar === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label><label class="cfg">Quando o limite de uso acabar<select id="cLi">${[['trocar', 'Passar para o motor da outra conta'], ['parar', 'Parar e me avisar']].map(o => `<option value="${o[0]}" ${D.config.limite === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label><p style="color:var(--dim)">Tudo roda nas suas assinaturas do Claude e do ChatGPT. Nenhuma API paga.</p></div></div><div><h2>Motores padrão</h2><p style="color:var(--dim);margin-top:4px">Todo pedido novo começa assim, e você troca em cada um.</p>${papeis(D.padrao, 'padrao')}<h2 style="margin:28px 0 10px">Os motores da sua conta</h2>${listaMot()}</div></div></div>`;
  },
};
const topo = v => `<div class="l"><div><h2>${esc(v.etapa && v.fase >= 3 && v.plano.etapas.length > 1 ? `Etapa ${v.etapa.n}: ${v.etapa.titulo}` : v.titulo)}</h2><p>${esc(v.fim ? v.estado : v.trab || v.estado)}</p></div><div class="r">${!v.comecou && !v.correcao && !v.fim ? '<button class="link" data-a="plantar">Montar a planta deste pedido</button>' : ''}<button data-a="motor" data-v="ped" aria-label="Trocar os motores" ${v.fim ? 'disabled' : ''}>Motores ${resumoMot(v.motores)}</button><button data-a="verGh">${I.git}${(v.tipo === 'novo' ? GHN : GH)[v.tipo === 'novo' && v.gh === 'principal' ? 'ramo' : v.gh][0]}</button><button class="falar-m" data-a="conv">${I.conv}Conversa</button></div></div>`;
const podeMudar = v => !v.fim && !v.trab && (v.fase === 1 && v.prototipos.length || v.fase === 2 && v.plano || v.fase === 4);
function conversa(v) {
  const m = $('#msgs'), fim = m && m.scrollHeight - m.scrollTop - m.clientHeight < 60;
  if (pinta(m, v.msgs.map(x => x.de === 'voce' ? `<div class="eu">${esc(x.texto)}</div>` : x.de === 'nova' ? `<div class="n">${esc(x.texto)}</div>` : `<div>${ag(x.de)}<p>${esc(x.texto)}</p></div>`).join('') + (v.respondendo ? `<div class="digitando">${I.faz}${esc(v.respondendo)}</div>` : '')) && (fim || !m.__visto)) { m.scrollTop = m.scrollHeight; m.__visto = 1; }
  const ms = [...new Set([v.motores.d1.m, v.motores.c.m, v.motores.r.m, v.motores.d2 && v.motores.d2.m].filter(Boolean))], mud = podeMudar(v), como = mud ? S.como : 'perguntar';
  pinta($('#fmsg'), v.fim === 'descartado' ? '<p style="grid-column:1/-1;color:var(--dim)">Este pedido foi descartado.</p>' : `<div class="como">${mud ? `<select id="como" aria-label="O que fazer com a mensagem"><option value="perguntar" ${como === 'perguntar' ? 'selected' : ''}>Só perguntar</option><option value="mudar" ${como === 'mudar' ? 'selected' : ''}>Pedir para mudar</option></select>` : ''}${como === 'perguntar' ? `<select id="para" aria-label="Para quem">${ms.map(x => `<option value="${esc(x)}">para ${esc(nm(x))}</option>`).join('')}</select>` : ''}</div><div class="anx" data-anx="conv" hidden></div><button type="button" data-a="anexar" data-v="conv" aria-label="Anexar um arquivo">${I.clip}</button><input id="msg" autocomplete="off" aria-label="Mensagem" placeholder="${como === 'mudar' ? ['', 'O que mudar no protótipo?', 'O que mudar no plano?', '', 'O que corrigir?'][v.fase] : 'Pergunte algo'}"><button aria-label="Enviar">${I.env}</button>`);
  anexos();
}
function passos(v) {
  const el = $('#passos'); if (!el) return; const obra = v.fase >= 3 && v.plano; $('#convT').textContent = obra ? 'Etapas' : 'Conversa'; if (!obra) return void pinta(el, '');
  const e = v.etapa, cl = { nova: '', claude: 'C', codex: 'X' }, f0 = $('#feed'), fim = !f0 || f0.scrollHeight - f0.scrollTop - f0.clientHeight < 40;
  pinta(el, v.plano.etapas.map(x => { const at = e && x.n === e.n, ok = x.status === 'aprovada'; return `<div class="p ${!at && !ok ? 'dep' : ''}"><span class="${ok ? '' : cor(x.motor.m)}">${ok ? I.ok : at && v.trab ? I.faz : I.vaz}</span><div><b>${esc(x.titulo)}</b>${at ? `${v.trab ? '<div class="barra anda"><i></i></div>' : ''}<span class="agora">${esc(v.trab || v.estado)} ${v.trab ? ha(v.desde) : ''}</span>` : `<small>${ok ? 'Testada por você' : 'Na fila'}</small>`}<small>${esc(nm(x.motor.m))} constrói, ${esc(nm(x.motor_revisao.m))} revisa</small>${x.trocou ? `<small>O limite acabou: passou para o ${x.trocou.para === 'codex' ? 'Codex' : 'Claude'}.</small>` : ''}</div></div>`; }).join('') + (e ? '<div class="feed" id="feed" tabindex="0" aria-label="O que está acontecendo"></div>' : ''));
  const f = $('#feed'); if (f && pinta(f, v.feed.map(l => `<div class="${cl[l.de] || ''}"><span>${esc(l.txt)}</span></div>`).join('')) && fim) f.scrollTop = f.scrollHeight;
}

/* ---------- desenhar a tela ---------- */
let chave = '';
function ver() {
  if (!D) return; if (S.tela === 'ped' && V && V.planta && !S.aba) S.aba = S.abas[V.id] || (V.comecou || V.fim ? 'obra' : 'planta'); rail();
  const naPl = S.tela === 'ped' && V && V.planta && (S.aba !== 'obra' || !V.comecou), k = [S.tela, S.tela === 'ped' ? S.ped + (naPl ? '|' + S.aba : '') : S.tela === 'proj' ? S.proj : ''].join('|'), m = $('#main'), nova = k !== chave;
  if (S.tela === 'ped' && !V) { pinta(m, `<div class="livre" style="grid-row:1/-1">${espera('Abrindo', '')}</div>`); return; }
  if (naPl) { m.classList.toggle('entra', nova); chave = k; window.novaPlanta.ver(m, nova); anexos(); rascunhos(); relogio(); return; }
  if (nova || S.tela !== 'ped' || !$('#palco')) { m.classList.toggle('entra', nova); pinta(m, T[S.tela]()); }
  chave = k;
  if (S.tela === 'ped') {
    if (S.vendo == null || !podeVer(V, S.vendo)) S.vendo = V.fase;
    const fs = folhas(V); if (!V.prototipos.some(x => x.n === S.ver)) S.ver = V.aprovada && V.prototipos.some(x => x.n === V.aprovada) ? V.aprovada : fs.length ? fs[0].n : null;
    rail(); pinta($('#topo'), topo(V));
    const pc = $('#palco'), fk = V.id + S.vendo; if (pc.__f !== fk) { pc.__f = fk; pc.classList.remove('entra'); void pc.offsetWidth; pc.parentNode.classList.add('entra'); pc.scrollTop = 0; } pinta(pc, F[S.vendo](V));
    conversa(V); passos(V); testes(V); molduras();
  }
  if (S.tela === 'pedido') github(); if (S.tela === 'proj' && window.novaChat) window.novaChat.painel();
  pintarPrevia(); ajustar(); anexos(); rascunhos(); relogio();
}
/* ---------- os repositórios da conta dele no GitHub ---------- */
const GT = { r: null, em: 0, indo: false, tudo: false, erro: '' };
function github() {
  const el = $('#gitC'); if (!el) return; const on = D.github.ligado, r = GT.r;
  if (on && !GT.indo && Date.now() - GT.em > 6e5) { GT.indo = true; api('oficina_github_repos').then(x => { GT.r = x; }, e => { GT.erro = e.message; }).finally(() => { GT.indo = false; GT.em = Date.now(); github(); }); }
  if (!on) return void pinta(el, `<p>Conecte uma vez e todos os seus repositórios aparecem aqui, inclusive os privados. Se o Git deste PC já estiver logado, é na hora; senão, abre a janela do GitHub e você entra. A NOVA não vê a sua senha.</p><button class="btn vez" data-a="gitOn">Conectar meu GitHub</button>`);
  if (!r) return void pinta(el, `<p>${GT.erro ? esc(GT.erro) : 'Buscando os seus repositórios…'}</p>`);
  if (!$('#gitL')) pinta(el, '<div class="gitc"><input id="gitQ" type="search" data-rasc="gitQ" aria-label="Procurar repositório" placeholder="Procurar repositório"><p id="gitN"></p><button class="link" data-a="gitDe">Atualizar</button><button class="link" data-a="gitOff">Desconectar</button></div><div id="gitE"></div><div id="gitL"></div>');
  rascunhos(); const sem = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), q = sem($('#gitQ').value.trim()), L = r.repos.filter(x => !q || sem(x.repo + ' ' + x.descricao + ' ' + x.linguagem).includes(q)), M = q || GT.tudo ? L : L.slice(0, 12);
  $('#gitN').textContent = `${r.repos.length} ${r.repos.length === 1 ? 'repositório' : 'repositórios'} de ${r.usuario}`; pinta($('#gitE'), r.erro ? `<div class="erro">${esc(r.erro)}${r.venceu ? ' <button class="btn" data-a="gitOn">Conectar de novo</button>' : ''}</div>` : '');
  pinta($('#gitL'), `<ul>${M.map(x => `<li><button data-a="gitUsa" data-v="${esc(x.repo)}"><b>${x.dono.toLowerCase() === r.usuario.toLowerCase() ? '' : `<i>${esc(x.dono)}/</i>`}${esc(x.nome)}</b><small>${[x.privado ? 'Privado' : 'Público', x.linguagem, x.em ? 'mudou ' + data(x.em).replace(/,.*/, '').replace(/^(?=\d)/, 'em ') : '', x.no_pc ? 'no seu PC' : '', x.arquivado ? 'arquivado' : '', x.vazio ? 'vazio' : ''].filter(Boolean).map(esc).join(', ')}</small>${x.descricao ? `<small>${esc(x.descricao)}</small>` : ''}</button></li>`).join('')}</ul>${L.length ? '' : `<p>${q ? 'Nenhum com esse nome.' : 'Nenhum repositório nesta conta.'}</p>`}${L.length > M.length ? `<button class="link" data-a="gitMais">Mostrar os ${L.length}</button>` : ''}`);
}
// o que muda sem recriar as molduras: aba escolhida, modo, celular, comentários
function ajustar() {
  $$('[data-a=cel]').forEach(b => b.setAttribute('aria-pressed', S.cel)); $$('.vis:not(.comp)').forEach(v => v.classList.toggle('cel', S.cel));
  const c = $('#conv'); if (c) c.classList.toggle('aberta', S.conv);
  if (S.tela !== 'ped' || S.vendo !== 1 || !$('#molds')) return;
  const mud = V.tipo === 'mudanca', dup = S.duplo && !mud, ns = dup ? folhas(V).slice(-2).map(x => x.n) : [S.ver];
  $('#molds').classList.toggle('duplo', dup);
  $$('[data-v2]').forEach(d => { const on = ns.includes(+d.dataset.v2); d.hidden = !on; $$('.mold', d).forEach(m => { m.hidden = !on || (m.dataset.ad ? !S.comp : mud && !!$('[data-ad]', d) && S.comp); }); });
  $$('[data-a=ver]').forEach(b => b.setAttribute('aria-pressed', !dup && +b.dataset.v === S.ver)); $$('[data-a=duplo]').forEach(b => b.setAttribute('aria-pressed', dup)); $$('[data-a=comp]').forEach(b => b.setAttribute('aria-pressed', S.comp));
  $$('[data-a=modo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.modo && !(mud && S.comp && $('.comp'))));
  $$('.mold:not([hidden]) .vis[data-n]').forEach(v => { v.classList.toggle('com', S.modo === 'com' && V.fase === 1); capa(v); });
  const P = pinsDe(S.ver), t = $('#npins'); if (t) t.textContent = P.length ? `${P.length} ${P.length > 1 ? 'comentários marcados' : 'comentário marcado'} na tela.` : mud ? 'Quer diferente? Use “Comentar” ou escreva na conversa.' : 'Use “Comentar” e clique no ponto que quer mudar.';
  const aj = $('[data-a=ajustar]'); if (aj) aj.disabled = !P.length; const ap = $('[data-a=aprovarP]'); if (ap) ap.disabled = dup;
  const vv = $('#velhas'); if (vv) vv.value = folhas(V).some(x => x.n === S.ver) ? '' : String(S.ver);
}
/* ---------- anexos ----------
   Ficam na tela até o pedido ser enviado; cada um diz para que serve. Imagem grande é reduzida aqui; de um PDF, a tela também
   manda as páginas desenhadas, para o visual chegar aos dois agentes. */
const USOS = { visual: 'Quero parecido', usar: 'Usar no sistema', info: 'Só informação' };
const ACEITA = '.png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.docx,.xlsx,.xlsm,.xls,.pptx,.csv,.txt,.md,.rtf,.json,.xml,.html,.htm,.css,.scss,.js,.jsx,.ts,.tsx,.vue,.svelte,.py,.sql,.zip';
const kb = n => n > 1024 ? (n / 1024).toFixed(1).replace('.', ',') + ' MB' : n + ' KB';
const cartao = (a, sel, x) => `<div class="cta">${a.previa ? `<img src="${a.previa}" alt="">` : `<span class="ext">${esc(a.pasta ? 'pasta' : (a.nome.split('.').pop() || '').slice(0, 5))}</span>`}<div><b title="${esc(a.nome)}">${esc(a.nome)}</b>${sel}</div><button type="button" ${x} aria-label="Tirar ${esc(a.nome)}">${I.nao}</button></div>`;
const selUso = (a, d) => `<select ${d} aria-label="Para que serve ${esc(a.nome)}">${Object.entries(USOS).map(([k, u]) => `<option value="${k}" ${a.uso === k ? 'selected' : ''}>${u}</option>`).join('')}</select>`;
function anexos() { $$('[data-anx]').forEach(el => { const l = el.dataset.anx, L = S.anx[l]; el.hidden = !L.length; pinta(el, L.map(a => cartao(a, a.lendo ? '<small>Lendo…</small>' : selUso(a, `data-uso="${a.id}" data-l="${l}"`), `data-a="tiraAnx" data-v="${a.id}" data-l="${l}"`)).join('')); }); }
const MINI = new Map();   // miniaturas do que já foi enviado
const miniDe = (id, a) => { const k = id + '|' + a.nome; if (MINI.has(k)) return MINI.get(k); if (!(a.imagem || a.paginas || /\.svg$/i.test(a.nome))) return ''; MINI.set(k, ''); api('oficina_anexo_ver', { id, nome: a.nome }).then(async r => { if (!r.imagem) return; const z = await reduzir(await (await fetch(r.imagem)).blob(), 320); MINI.set(k, z.previa); ver(); }).catch(() => {}); return ''; };
const NAO = [[/\.(fig|psd|ai|sketch|xd)$/i, 'Esse formato só abre no programa dele. Exporte como imagem ou PDF e anexe.'], [/\.(rar|7z|tar|gz)$/i, 'Compacte em .zip para eu conseguir abrir.'], [/\.(doc|ppt)$/i, 'Esse é o formato antigo do Office. Salve como .docx ou .pptx.'], [/\.(exe|msi|dll|scr|lnk|iso|apk|mp4|mov|avi|mkv|mp3|wav|ogg|heic|bmp|tiff?|ttf|otf|woff2?)$/i, 'Não aceito esse tipo de arquivo. Pode mandar imagens, PDF, Word, Excel, PowerPoint, HTML, código, texto ou .zip.']];
const listaAnx = v => v.anexos.length ? `<h3 style="margin:26px 0 4px">Anexos</h3><div class="anx">${v.anexos.map(a => cartao({ ...a, previa: miniDe(v.id, a) }, v.fim ? `<small>${USOS[a.uso]}</small>` : selUso(a, `data-usov="${esc(a.nome)}"`), v.fim ? 'hidden' : `data-a="tiraAnxV" data-v="${esc(a.nome)}"`)).join('')}</div>` : '';
const comoUrl = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
async function reduzir(f, max, forcar) {   // devolve { dados, previa }; mantém o original se já é pequeno
  const u = URL.createObjectURL(f); try {
    const im = new Image(); im.src = u; await im.decode(); const w = im.naturalWidth || 800, h = im.naturalHeight || 600, faz = (m, tipo, q, fundo) => { const k = Math.min(1, m / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d'); if (fundo) { x.fillStyle = fundo; x.fillRect(0, 0, c.width, c.height); } x.drawImage(im, 0, 0, c.width, c.height); return c.toDataURL(tipo, q); };
    return { previa: faz(320, 'image/jpeg', .8, '#1a1a1a'), dados: forcar || Math.max(w, h) > max || f.size > 5e6 ? faz(max, 'image/webp', .92) : null };
  } finally { URL.revokeObjectURL(u); }
}
async function paginasPdf(f) {
  const lib = await import('/oficina-pdf/pdfjs.mjs'), doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), useSystemFonts: true }).promise, out = [];
  try { for (let i = 1; i <= Math.min(8, doc.numPages); i++) { const p = await doc.getPage(i), b = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: Math.min(2.5, 1600 / Math.max(b.width, b.height)) }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height); await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise; out.push(c.toDataURL('image/jpeg', .86)); } } finally { doc.loadingTask.destroy(); }
  return out;
}
async function receber(fs, lugar) {
  const L = S.anx[lugar];
  for (const f of [...fs]) {
    if (L.length >= 10) { avisar('Até 10 arquivos de cada vez.'); break; } if (f.size > 30 * 1048576) { avisar(`${f.name} passa de 30 MB.`); continue; } if (!f.size) { avisar(`${f.name} está vazio ou é uma pasta. Para mandar uma pasta, compacte em .zip.`); continue; }
    let nome = f.name || 'imagem.png'; const nao = NAO.find(([re]) => re.test(nome)); if (nao) { avisar(`${nome}: ${nao[1]}`, 9000); continue; } if (/^image\.(png|jpe?g)$/i.test(nome)) nome = `print-${new Date().toTimeString().slice(0, 8).replace(/:/g, 'h').replace(/h(\d\d)$/, 'm$1')}.${nome.split('.').pop()}`;
    const vis = /\.(png|jpe?g|webp|gif|svg|html?|css|scss|zip|pdf)$/i.test(nome), a = { id: 'a' + (++S.npin), nome, lendo: true, uso: lugar === 'prob' || (V && V.fase >= 3 && lugar === 'conv') ? 'info' : vis ? 'visual' : 'info' }; L.push(a); anexos();
    try {
      let dados = null; if (/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { const z = await reduzir(f, 2400); a.previa = z.previa; if (z.dados && !/gif/.test(f.type)) { dados = z.dados; a.nome = nome.replace(/\.[^.]+$/, '.webp'); } } else if (/svg/.test(f.type)) a.previa = (await reduzir(f, 2400).catch(() => ({}))).previa;
      if (/\.pdf$/i.test(nome)) { a.paginas = await paginasPdf(f).catch(() => []); a.previa = a.paginas[0]; }
      a.dados = dados || await comoUrl(f); a.lendo = false; if (lugar === 'conv' && a.uso === 'visual' && V && podeMudar(V)) { S.como = 'mudar'; conversa(V); }
    } catch (_) { L.splice(L.indexOf(a), 1); avisar(`Não consegui ler ${nome}.`); }
    anexos();
  }
}
// manda os arquivos do lugar para o pedido; devolve os nomes com que ficaram guardados
async function mandarAnexos(lugar, id) {
  const L = S.anx[lugar], nomes = []; if (!L.length) return nomes; if (L.some(a => a.lendo)) throw new Error('Espere os arquivos terminarem de carregar.');
  let av = ''; while (L.length) { const a = L[0]; avisar(`Enviando ${a.nome}…`, 60000); const x = await api('oficina_anexar', { id, nome: a.nome, base64: a.dados, uso: a.uso, paginas: a.paginas }); nomes.push(x.anexo.nome); if (a.previa) MINI.set(id + '|' + x.anexo.nome, a.previa); if (x.aviso) av = x.aviso; L.shift(); }
  $('#aviso').innerHTML = ''; if (av) avisar(av, 9000); anexos(); return nomes;
}
const lugarDe = el => S.tela === 'ped' && V && V.planta && !['obra', 'conversa'].includes(S.aba) ? null : S.tela === 'ped' ? el && el.closest && el.closest('form[data-s=prob]') ? 'prob' : 'conv' : S.tela === 'pedido' || S.tela === 'proj' ? 'novo' : null;

/* ---------- atualizar ---------- */
let puxando = null, vez = 0;
function atualizar() {
  return puxando ||= (async () => {
    const minha = ++vez;   // uma resposta atrasada não passa por cima de uma mais nova
    try {
      const id = S.tela === 'ped' ? S.ped : null, [d, v] = await Promise.all([api('oficina_inicio'), id ? api('oficina_ver', { id }) : null]);
      if (minha !== vez) return;
      const antes = D; D = d; S.mot ||= cp(D.padrao); if (S.projN && !projetoDe(S.projN)) S.projN = '';
      if (id && id === S.ped) { const f = V && V.id === id ? V.fase : null, trab = V && V.trab; V = v; if (f != null && (f !== v.fase || (trab && !v.trab && S.vendo === f))) { S.vendo = v.fase; S.novoC = null; if (v.fase !== 1 || !v.prototipos.some(x => x.n === S.ver)) S.ver = null; else { const u = folhas(v).at(-1), de = u && u.de; if (u && (de || v.prototipos.length > 2)) S.ver = u.n; } S.prob = {}; if (v.fase === 4) S.prev = {}; } }
      if (antes) for (const p of D.pedidos) { const a = antes.pedidos.find(x => x.id === p.id); if (a && !a.vez && p.vez && !(S.tela === 'ped' && S.ped === p.id)) avisar(`Sua vez em “${p.titulo}”: ${p.estado.toLowerCase()}.`); }
      if (V && S.tela === 'ped' && V.fase === 5 && V.comecou && (!S.ent || S.ent.id !== V.id || V.trab || S.ent.velho)) { try { const e = await api('oficina_entrega', { id: V.id }); S.ent = { ...e, id: V.id }; } catch (e) { S.ent = S.ent && S.ent.id === V.id ? S.ent : null; falha(e); } }
      ver();
    } finally { if (minha === vez) puxando = null; }
  })();
}
(async function laco() { try { if (!document.hidden) await atualizar(); } catch (e) { if (!D) pinta($('#main'), `<div class="livre" style="grid-row:1/-1;padding:46px"><div class="erro">${esc(e.message)}</div></div>`); } setTimeout(laco, D && (abertos().some(p => p.trab) || (V && V.respondendo)) ? 2500 : 8000); })();
const ir = (tela, o = {}) => { S.novoC = null; S.modo = 'usar'; S.duplo = false; S.conv = false; S.prob = {}; S.prev = {}; S.vendo = null; S.arq = null; S.manual = null; clearTimeout(seguirPrevia.t); if (o.ped !== S.ped) V = null; S.ver = null; S.comp = true; S.resp = {}; S.aba = null; S.tela = tela; Object.assign(S, o); if (window.novaPlanta) window.novaPlanta.sair(); ver(); return atualizar().catch(falha); };
const abrirProj = async n => { ir('proj', { proj: n }); S.pj[n] = await api('oficina_projeto', { nome: n }); ver(); };

/* ---------- ações ---------- */
const refresca = async () => { puxando = null; await atualizar(); };
const A = {
  sair() { try { parent.postMessage('fechar-oficina', location.origin); } catch (_) {} }, novo() { S.mot = cp(D.padrao); ir('pedido').then(() => $('#txt') && $('#txt').focus()); }, ped(v) { ir('ped', { ped: v }); }, proj(v) { return abrirProj(v); }, regras() { ir('regras'); }, antigas() { try { parent.postMessage('oficina-antigas', location.origin); } catch (_) {} },
  async procurar() { avisar('Procurando no PC e no GitHub…', 20000); const r = await api('oficina_procurar_projetos'); const n = r.projetos.length - D.projetos.length; await refresca(); avisar(n > 0 ? `Achei mais ${n}.` : 'Nenhum sistema novo encontrado.'); },
  fase(v) { S.vendo = +v; S.modo = 'usar'; S.novoC = null; ver(); }, conv() { S.conv = !S.conv; ajustar(); }, aba(v) { if (v === S.aba) return; S.aba = v; S.abas[V.id] = v; S.novoC = null; window.novaPlanta.sair(); ver(); }, async plantar() { await api('oficina_planta_montar', { id: V.id }); S.aba = 'planta'; await refresca(); },
  anexar(v) { const x = $('#arqs'); x.accept = ACEITA; x.dataset.l = v; x.click(); }, tiraAnx(v, b) { const L = S.anx[b.dataset.l], i = L.findIndex(a => a.id === v); if (i >= 0) L.splice(i, 1); anexos(); }, async tiraAnxV(v) { await api('oficina_anexo_mudar', { id: V.id, nome: v, tirar: true }); await refresca(); },
  motor(v) { S.gav = v; gaveta(); }, fechaMot() { const v = S.gav; S.gav = null; gaveta(); const b = $(`[data-a=motor][data-v=${v}]`); if (b) b.focus(); }, pre(v, b) { return salvarMot(b.dataset.o, cp(D.presets[v].motores)); },
  async versoes() { avisar('Perguntando a cada modelo do Claude. Leva até um minuto…', 120000); const r = await api('oficina_versoes'); await refresca(); gaveta(); const n = r.conferidos.filter(x => !x.ok).length; avisar(n ? `Conferido. ${n === 1 ? 'Um modelo não está' : n + ' modelos não estão'} na sua conta.` : 'Conferido. Todos responderam.'); },
  async entrarC() { await api('claude_login'); avisar('Abri um terminal e o navegador. Entre com a sua conta do Claude, volte aqui e repita o pedido.', 20000); },
  async testarM(v) { avisar('Fazendo uma pergunta de teste na sua conta…', 60000); await api('oficina_motor_testar', { id: v }); await refresca(); gaveta(); avisar('Funcionou. O motor voltou para a lista.'); },
  resp(v, b) { const q = b.dataset.q1; if (S.resp[q] === v) delete S.resp[q]; else S.resp[q] = v; ver(); },
  async desenhar() { await api('oficina_desenhar', { id: V.id, respostas: S.resp }); await refresca(); },
  ver(v) { S.ver = +v; S.duplo = false; S.novoC = null; ver(); }, duplo() { S.duplo = !S.duplo; S.modo = 'usar'; S.novoC = null; ajustar(); }, modo(v) { S.modo = v; S.novoC = null; S.comp = false; if (v === 'com') S.duplo = false; ajustar(); }, cel() { S.cel = !S.cel; S.comp = false; ajustar(); $$('.vis[data-n]').forEach(v => setTimeout(() => posicionar(v), 80)); }, comp() { S.comp = !S.comp; S.cel = false; S.modo = 'usar'; S.novoC = null; ajustar(); },
  semC() { const v = visAtiva(), f = v && $('iframe', v); if (f && S.novoC) f.contentWindow.postMessage({ nova: 1, tipo: 'tira', id: S.novoC.id }, '*'); S.novoC = null; ajustar(); },
  pin(v) { const L = pinsDe(S.ver), p = L.find(x => x.id === v); if (!p) return; confirmar('Comentário', `<p>${p.onde ? `<small style="color:var(--dim)">${esc(p.onde)}</small><br>` : ''}${esc(p.t)}</p>`, 'Tirar o comentário', () => { L.splice(L.indexOf(p), 1); ajustar(); }); },
  async ajustar() { const L = pinsDe(S.ver); await api('oficina_desenhar', { id: V.id, base: S.ver, comentarios: L.map(p => ({ t: p.t, onde: p.onde })) }); delete S.pins[V.id + '|' + S.ver]; await refresca(); },
  async aprovarP() { if (pinsDe(S.ver).length) return confirmar('Aprovar sem os ajustes?', `<p>Você marcou ${pinsDe(S.ver).length} comentário(s) que ainda não foram pedidos.</p>`, 'Aprovar assim', aprovar); return aprovar(); },
  async replano() { await api('oficina_plano_refazer', { id: V.id }); await refresca(); },
  async gh(v) { await api('oficina_gh', { id: V.id, nivel: v }); await refresca(); }, async ghP(v) { await api('oficina_gh', { projeto: S.proj, nivel: v }); S.pj[S.proj].gh = v; await refresca(); }, verGh() { const ch = (D.pedidos.find(p => p.id === V.id) || {}).chave; if (ch) return abrirProj(ch); if (V.fase >= 2) { S.vendo = 2; ver(); } else avisar('Você escolhe isso junto com o plano.'); },
  comecar() { return comecar(false); }, async pausar() { await api('oficina_pausar', { id: V.id }); avisar('Parando. O que já foi feito fica guardado.'); await refresca(); },
  async continuar(v) { await api('oficina_continuar', { id: V.id, so_testar: v === 'testar', pular_revisao: v === 'pular' }); await refresca(); },
  async chk(v, b) { const i = +b.dataset.k, r = V.etapa.roteiro[i]; if (v === 'problema' && r.resultado !== 'problema') { S.prob[i] = !S.prob[i]; ver(); const t = $('#pb' + i); if (t) t.focus(); return; } delete S.prob[i]; await api('oficina_testar', { id: V.id, i, resultado: r.resultado === v ? null : v }); await refresca(); },
  async corrigirT() { await api('oficina_corrigir', { id: V.id }); await refresca(); },
  aprovarT(v) { const f = async () => { await api('oficina_aprovar_etapa', { id: V.id, mesmo_assim: !!v }); S.ent = null; await refresca(); }; return v ? confirmar('Aprovar mesmo assim?', '<p>Fica anotado que esta etapa foi aprovada sem conferir tudo.</p>', 'Aprovar', f) : f(); },
  chat(v) { window.novaChat.abrir(v || null); },
  arq(v) { S.arq = S.arq === +v ? null : +v; ver(); const a = S.arq != null && S.ent.arquivos[S.arq].arquivo; if (a && !S.dif[a]) return api('oficina_arquivo', { id: V.id, arquivo: a }).then(r => { S.dif[a] = r; ver(); }); },
  async enviar() { avisar('Enviando para o GitHub…', 60000); const r = await api('oficina_enviar', { id: V.id }); S.manual = r.manual ? r.link : null; S.ent.velho = 1; $('#aviso').innerHTML = ''; await refresca(); if (r.enviado) avisar('Enviado.'); },
  link(v) { if (/^https:\/\/github\.com\//.test(v)) open(v, '_blank', 'noopener'); }, pasta() { avisar(S.ent.pasta, 9000); },
  guardar() { if (S.ent && S.ent.enviado && S.ent.enviado.onde === 'ramo') return confirmar('Terminar este pedido?', '<p>A mudança fica no GitHub, num ramo separado, até você aceitar por lá. O projeto no PC volta para a versão principal.</p>', 'Terminar', async () => { await api('oficina_guardar', { id: V.id }); S.ent = null; await refresca(); }); confirmar('Guardar no PC e terminar?', `<p>${V.tipo === 'novo' ? 'O sistema fica pronto na pasta do projeto.' : 'A mudança entra na versão principal do projeto, só neste PC.'} Nada é enviado nem publicado.</p>`, 'Guardar', async () => { await api('oficina_guardar', { id: V.id }); S.ent = null; await refresca(); avisar('Guardado neste PC.'); }); },
  apagar(v) { const p = D.pedidos.find(x => x.id === v); if (!p) return; confirmar('Apagar este pedido?', `<p><b style="color:#fff">${esc(p.titulo)}</b></p><p>${p.fim ? 'Ele some da lista. O sistema, a pasta dele e o GitHub continuam como estão.' : p.comecou ? `${p.trab ? 'O trabalho de agora para. ' : ''}${p.tipo === 'novo' ? 'A pasta do projeto continua no PC.' : 'O projeto volta para a versão principal, e o que já foi construído fica guardado num ramo do Git.'}` : 'O planejamento, as telas desenhadas e os anexos vão para a Lixeira do Windows.'}</p>`, 'Apagar', async () => { await api('oficina_apagar', { id: v, confirmado: true }); if (S.tela === 'ped') await ir('pedido'); else await refresca(); avisar('Apagado. Uma cópia foi para a Lixeira.'); }); },
  async gitOn() { avisar('Conectando. Se abrir a janela do GitHub, entre por ela.', 300000); try { GT.r = await api('oficina_github_conectar'); GT.em = Date.now(); GT.erro = ''; } finally { $('#aviso').innerHTML = ''; } await refresca(); avisar(`Conectado como ${GT.r.usuario}.`); },
  async gitDe() { GT.r = await api('oficina_github_repos', { atualizar: true }); GT.em = Date.now(); github(); if (!GT.r.erro) avisar('Lista atualizada.'); }, gitMais() { GT.tudo = true; github(); },
  gitOff() { confirmar('Desconectar o GitHub?', '<p>A lista some daqui. O login do Git no seu PC continua, porque é ele que baixa e envia os seus projetos.</p>', 'Desconectar', async () => { await api('oficina_github_desligar'); GT.r = null; GT.em = 0; await refresca(); }); },
  async gitUsa(v) { const r = await api('oficina_github_usar', { repo: v }); await refresca(); await abrirProj(r.chave); },
  descartar() { confirmar('Descartar este pedido?', `<p>${V.comecou ? V.tipo === 'novo' ? 'A pasta do projeto continua no PC. O pedido sai da lista.' : 'O projeto volta para a versão principal. O que foi feito fica guardado num ramo, nada é apagado.' : 'Nada foi construído ainda. O pedido sai da lista.'}</p>`, 'Descartar', async () => { await api('oficina_descartar', { id: V.id, confirmado: true }); await ir('pedido'); avisar('Pedido descartado.'); }); },
  abrirP(v) { return abrirPrevia(v === 'sim'); }, previaE() { return abrirPrevia(); }, async fecharP() { await api('oficina_previa_fechar', alvoPrevia()); S.prev = {}; pintarPrevia(); }, async navP() { await api('oficina_previa_navegador', alvoPrevia()); }, recarregaP() { const f = $('#vivo'); if (f) f.src = f.src; },
  cheio(v, b) { const m = b.closest('.mold'), on = !m.classList.contains('cheio-on'); $$('.cheio-on').forEach(x => x.classList.remove('cheio-on')); m.classList.toggle('cheio-on', on); $$('[data-a=cheio]').forEach(x => { x.textContent = x.closest('.cheio-on') ? 'Voltar' : 'Ampliar'; }); $$('.vis[data-n]').forEach(x => setTimeout(() => posicionar(x), 80)); },
  confNao() { S.conf = null; gaveta(); }, async confSim() { const f = S.conf.f; S.conf = null; gaveta(); await f(); },
};
const aprovar = async () => { await api('oficina_aprovar_prototipo', { id: V.id, n: S.ver }); await refresca(); };
async function comecar(salvar) {
  const n = $('#nomeS'), r = await api('oficina_comecar', { id: V.id, nome: n ? n.value.trim() : undefined, salvar_soltos: salvar });
  if (r.precisa_salvar) return confirmar('Há alterações soltas no projeto', `<p>${r.total} ${r.total > 1 ? 'arquivos mudaram' : 'arquivo mudou'} e ainda não ${r.total > 1 ? 'foram salvos' : 'foi salvo'} no histórico. Salvo ${r.total > 1 ? 'esses arquivos' : 'esse arquivo'} antes, para não misturar com este pedido?</p><div class="saida">${esc(r.arquivos.join('\n'))}</div>`, 'Salvar e começar', () => comecar(true));
  if (V.planta) S.aba = S.abas[V.id] = 'obra';
  await refresca();
}
async function criar(texto, tipo, projeto) {
  if (S.anx.novo.some(a => a.lendo)) throw new Error('Espere os arquivos terminarem de carregar.');
  const tem = S.anx.novo.length > 0, r = await api('oficina_criar', { texto, tipo, projeto, motores: S.mot, esperar: tem, planta: true }); limparCampo('txt'); limparCampo('txt2');
  try { if (tem) { await mandarAnexos('novo', r.id); await api('oficina_planta_montar', { id: r.id }); } } finally { S.anx.conv.push(...S.anx.novo.splice(0)); await ir('ped', { ped: r.id }); }   // se um arquivo falhou, o pedido não se perde: o que sobrou fica na conversa
}
const E = {
  novo() { const t = $('#txt').value.trim(); if (!t) { $('#txt').focus(); return avisar('Escreva o que você quer. Pode ser do seu jeito.'); } const p = $('#projN').value; return criar(t, p ? 'mudanca' : 'novo', p || undefined); },
  mudar() { const t = $('#txt2').value.trim(); if (!t) return $('#txt2').focus(); return criar(t, 'mudanca', S.proj); },
  coment() { const t = $('#ctx').value.trim(), c = S.novoC; if (!t || !c) return A.semC(); pinsDe(c.n).push({ id: c.id, t, onde: c.onde || '' }); S.novoC = null; ajustar(); },
  async prob(f) { const i = +f.dataset.k; let t = $('textarea', f).value.trim(); if (!t) return; const n = await mandarAnexos('prob', V.id); if (n.length) t += ` (veja ${n.join(', ')} nos anexos)`; delete S.prob[i]; await api('oficina_testar', { id: V.id, i, resultado: 'problema', nota: t }); await refresca(); },
  async corrigir() { const t = $('#notaC').value.trim(); if (!t) return $('#notaC').focus(); limparCampo('notaC'); await api('oficina_corrigir', { id: V.id, nota: t }); await refresca(); },
  async replano() { const t = $('#rpl').value.trim(); if (!t) return $('#rpl').focus(); limparCampo('rpl'); await api('oficina_plano_refazer', { id: V.id, pedido: t }); await refresca(); },
  async msg() { let t = $('#msg').value.trim(); if (!t && !S.anx.conv.length) return; const mud = podeMudar(V) && S.como === 'mudar', para = $('#para') && $('#para').value, n = await mandarAnexos('conv', V.id); limparCampo('msg');
    if (!t && !mud) { await refresca(); return avisar(V.fase < 3 ? 'Anexado. Eles veem na próxima vez que desenharem ou planejarem.' : 'Anexado. Eles veem a partir do próximo trabalho.'); }
    if (mud) t = [t || 'Use o que acabei de anexar.', n.length ? `(Anexei agora: ${n.join(', ')})` : ''].filter(Boolean).join(' ');
    if (!mud) await api('oficina_msg', { id: V.id, texto: t, para }); else if (V.fase === 1) await api('oficina_desenhar', { id: V.id, base: S.ver, texto: t, comentarios: pinsDe(S.ver).map(p => ({ t: p.t, onde: p.onde })) }).then(() => { delete S.pins[V.id + '|' + S.ver]; }); else if (V.fase === 2) await api('oficina_plano_refazer', { id: V.id, pedido: t }); else await api('oficina_corrigir', { id: V.id, nota: t });
    S.como = 'perguntar'; await refresca(); const x = $('#msg'); if (x) x.focus(); },
  async publicar() { const f = $('#frase').value.trim(); if (!f) return $('#frase').focus(); await api('oficina_publicar', { id: V.id, frase: f }); limparCampo('frase'); S.ent.velho = 1; await refresca(); },
  async ligar() { const u = $('#ghurl').value.trim(); if (!u) return $('#ghurl').focus(); await api('oficina_github_ligar', { id: V.id, url: u }); S.manual = null; S.ent.velho = 1; await refresca(); },
  async addm() { const m = $('#addN').value.trim(); if (!m) return $('#addN').focus(); avisar('Fazendo uma pergunta de teste na sua conta…', 60000); const r = await api('oficina_motor_testar', { agente: $('#addA').value, modelo: m }); limparCampo('addN'); await refresca(); gaveta(); avisar(`${r.motor.nome} entrou na lista.`); },
};
// o chat livre (oficina-chat.js) usa as mesmas peças
window.novaOficina = { api, esc, I, pinta, ag, nm, avisar, falha, comoUrl, ir, dados: () => D, tela: () => ({ ...S, v: V }), S, htmlDe, limpa, ha, rascunhos, relogio, cp, mot, refresca, confirmar, fazer, data, espera, optMot, resumoMot, GH, GHN, rotulo, comecar, mandarAnexos, ver: () => ver(), get V() { return V; } };
document.addEventListener('click', e => {
  if (e.target.dataset && e.target.dataset.fora != null) return A.fechaMot(); if (e.target.dataset && e.target.dataset.fora2 != null) return A.confNao();
  const cap = e.target.closest('.vis.com .capa'); if (cap && e.target === cap) { const vis = cap.closest('.vis'), f = $('iframe', vis), r = f.getBoundingClientRect(), v = vis.getBoundingClientRect(), id = 'c' + (++S.npin); if (S.novoC) A.semC(); S.novoC = { id, n: +vis.dataset.n, x: e.clientX - v.left, y: e.clientY - v.top, onde: '' }; f.contentWindow.postMessage({ nova: 1, tipo: 'ponto', id, x: e.clientX - r.left - f.clientLeft, y: e.clientY - r.top - f.clientTop }, '*'); capa(vis); const t = $('#ctx'); if (t) t.focus(); return; }
  const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return; const { a, v } = b.dataset; if (!A[a]) return; const r = () => A[a](v, b);
  if (/^(sair|chat|antigas|novo|ped|regras|fase|aba|conv|anexar|tiraAnx|motor|fechaMot|resp|ver|duplo|modo|cel|comp|semC|pin|link|pasta|cheio|confNao|recarregaP|guardar|descartar|apagar|gitMais|gitOff)$/.test(a)) { try { const x = r(); if (x && x.catch) x.catch(falha); } catch (x) { falha(x); } } else fazer(async () => r(), b, /^(gitOn|gitDe|gitUsa|enviar|testarM|versoes|procurar|abrirP|previaE|confSim)$/.test(a));
});
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target, h = E[f.dataset.s]; if (h) fazer(async () => h(f), f.dataset.s === 'coment' ? null : $('button:not([type=button])', f), /^(addm|publicar|ligar)$/.test(f.dataset.s)); });
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.m || d.me || d.tudo) { const o = d.o || d.tudo, m = cp(alvoM(o)); if (d.m) { m[d.m] = t.value ? { m: t.value, e: (m[d.m] || m.d1).e } : null; if (d.m === 'c2') m.r2 = m.c2 ? m.r2 || cp([m.d1, m.d2, m.r].find(q => q && mot(q.m).agente !== mot(m.c2.m).agente) || m.r) : null; } if (d.me) m[d.me].e = t.value; if (d.tudo) { if (!t.value) return; for (const k of ['d1', 'c', 'r']) m[k].m = t.value; m.d2 = m.c2 = m.r2 = null; } salvarMot(o, m).then(() => { const x = document.getElementById(t.id); if (x) x.focus(); }).catch(falha); return; }
  if (d.et) return fazer(async () => { await api('oficina_motores_salvar', { id: V.id, etapa: +d.et, papel: d.c, motor: { m: t.value } }); await refresca(); });
  if (t.id === 'refazer' && t.value) { const m = t.value; t.value = ''; return fazer(async () => { await api('oficina_desenhar', { id: V.id, base: S.ver, motor: { m, e: V.motores.d1.e } }); await refresca(); }); }
  if (t.id === 'velhas') { S.ver = +t.value || folhas(V)[0].n; S.duplo = false; return ver(); }
  if (t.id === 'como') { S.como = t.value; conversa(V); $('#msg').focus(); }
  if (t.id === 'projN') S.projN = t.value;
  if (/^c(Av|Li|Re)$/.test(t.id)) return fazer(async () => { D.config = await api('oficina_config', { [{ cAv: 'avisar', cLi: 'limite', cRe: 'reforco' }[t.id]]: t.value }); avisar('Guardado.'); });
  if (d.uso) { const a = S.anx[d.l].find(x => x.id === d.uso); if (a) a.uso = t.value; return; }
  if (d.usov) return fazer(async () => { await api('oficina_anexo_mudar', { id: V.id, nome: d.usov, uso: t.value }); await refresca(); });
  if (t.id === 'arqs') receber(t.files, d.l || 'novo').finally(() => { t.value = ''; });
});
document.addEventListener('input', e => { if (e.target.id === 'gitQ') github(); if (e.target.id === 'adx') { S.ad = +e.target.value; e.target.closest('.vis').style.setProperty('--x', S.ad + '%'); } });
document.addEventListener('paste', e => { const l = lugarDe(e.target); if (l && e.clipboardData && e.clipboardData.files.length && !e.clipboardData.getData('text/plain').trim() && !(V && S.tela === 'ped' && V.fim)) { e.preventDefault(); receber(e.clipboardData.files, l); } });
const solta = liga => document.body.classList.toggle('soltando', liga);
document.addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files') && lugarDe(e.target)) { e.preventDefault(); solta(true); } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) solta(false); });
document.addEventListener('drop', e => { solta(false); const l = lugarDe(e.target); if (l && e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); if (l === 'conv') { S.conv = true; ajustar(); } receber(e.dataTransfer.files, l); } });
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && ['txt', 'txt2', 'ctx'].includes(e.target.id)) { e.preventDefault(); e.target.closest('form').requestSubmit(); return; }
  if (e.key !== 'Escape') return; if (S.conf) A.confNao(); else if (S.gav) A.fechaMot(); else if ($('.cheio-on')) A.cheio(0, $('.cheio-on header button')); else if (S.novoC) A.semC(); else if (S.conv) A.conv(); else A.sair();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizar().catch(() => {}); });
// a NOVA pode mandar abrir direto num pedido novo já escrito ("quero um sistema de…")
addEventListener('message', e => { if (e.origin !== location.origin || !e.data || e.data.oficina !== 1) return; const f = () => D ? (ir('pedido').then(() => { const t = $('#txt'); if (t) { if (e.data.texto) { t.value = String(e.data.texto).slice(0, 4000); RASC.set('txt', t.value); } t.focus(); } if (e.data.tipo === 'mudanca') avisar('Escolha na lista em qual sistema é a mudança.'); })) : setTimeout(f, 200); f(); });
window.__oficina = { S, A, get V() { return V; }, get D() { return D; }, atualizar: refresca, api, avisar, RASC, msgErro };
})();
