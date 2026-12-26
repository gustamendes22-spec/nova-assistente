/* NOVA — AGENDA: os próximos 7 dias, dia, mês e prazos com etapas. Servidor: src/agenda.js. Estilo: agenda.css.
   Hoje é a única coluna clara e vem sempre primeiro; o dia inteiro cabe na tela; o detalhe só abre quando ele clica.
   "Marcar" escrito embaixo é entendido por código (agenda-frase.js), sem IA. "Organizar a semana" abre o Operador.
   Os avisos (30/10 min antes, 7/3/1 dia antes dos prazos…) são dados pelo servidor, mesmo com esta tela fechada.
   O Google Agenda (se ligado em src/vida.js) aparece aqui só para leitura. Aberta por voz/texto: "agenda", "minha agenda", "meus prazos"… */
(function () {
  if (typeof sysCall !== 'function') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const doIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d, 12); };
  const soma = (s, n) => { const d = doIso(s); d.setDate(d.getDate() + n); return iso(d); };
  const entre = (a, b) => Math.round((doIso(b) - doIso(a)) / 864e5);
  const emMin = h => { const m = String(h || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; }, hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIASL = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'], DIAS = DIASL.map(d => d.replace('-feira', ''));
  const CATS = { trabalho: 'Trabalho', pessoal: 'Pessoal', saude: 'Saúde', estudo: 'Estudo', financeiro: 'Financeiro', casa: 'Casa', outro: 'Outro' };
  const REPETE = { nenhum: 'Não repete', diario: 'Todo dia', dias_uteis: 'Dias úteis', semanal: 'Toda semana', mensal: 'Todo mês', anual: 'Todo ano' };
  const BANDEIRA = '<svg viewBox="0 0 11 14" aria-hidden="true" fill="currentColor"><path d="M0 0h1.6v14H0zM2.6.6 11 4 2.6 7.6z"/></svg>', RISCO = 'M0 5.2C28 3 62 1.8 100 4.6C64 5.4 30 7.8 0 5.2Z';
  const hojeIso = () => iso(new Date()), nomeDia = s => DIAS[doIso(s).getDay()], curta = s => { const d = doIso(s); return `${d.getDate()} de ${MESES[d.getMonth()]}`; };
  const duracao = m => (m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + pad(m % 60) : '')), plural = (n, a, b) => n + ' ' + (n === 1 ? a : b), minAgora = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'agenda.css'; css.dataset.cavalo = ''; document.head.append(css);
  if (typeof agendaFrase !== 'function') { const s = document.createElement('script'); s.src = 'agenda-frase.js'; document.head.append(s); }
  const raiz = document.createElement('div'); raiz.id = 'agdC'; raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-label', 'Agenda');
  raiz.innerHTML = `<header><h1><i aria-hidden="true"></i>Agenda</h1>
      <div class="agd-tempo"><button type="button" id="agdAnt" aria-label="Voltar">‹</button><b id="agdRot" aria-live="polite"></b><button type="button" id="agdProx" aria-label="Avançar">›</button><button type="button" id="agdHoje">Hoje</button></div>
      <nav id="agdVistas" aria-label="Como ver"><button type="button" data-v="semana">7 dias</button><button type="button" data-v="dia">Dia</button><button type="button" data-v="mes">Mês</button><button type="button" data-v="prazos">Prazos</button></nav>
      <button type="button" id="agdX" aria-label="Fechar a agenda">×</button></header>
    <p id="agdFrase"></p>
    <main><section id="agdCentro"></section><aside id="agdLado" hidden aria-label="Detalhes"></aside></main>
    <footer><form id="agdMarcar" autocomplete="off"><label for="agdTxt">Marcar</label><input id="agdTxt" maxlength="160" placeholder="dentista terça às 9h"><button>Marcar</button></form>
      <button type="button" class="agd-bt" id="agdOrganizar">Organizar a semana</button><button type="button" class="agd-bt agd-nao" id="agdCfg">Avisos</button></footer>
    <div id="agdAviso" role="status" hidden></div>`;
  document.body.append(raiz);
  const L = $('agdLado'), centro = $('agdCentro');

  /* ---------------- estado e dados ---------------- */
  // lado: null | { t: 'c' compromisso | 'p' prazo | 'fc' 'fp' formulários | 'cfg' avisos, id, data, v }
  const S = { aberto: false, vista: 'semana', ref: hojeIso(), dados: null, perto: [], lado: null, filtro: 'abertos', t: 0, erro: '', assina: '' };
  const VAZIO = { compromissos: [], prazos: [], config: {} }, D = () => S.dados || VAZIO, cfg = () => D().config || {};
  const inicioSemana = s => soma(s, -((doIso(s).getDay() + 6) % 7));   // segunda
  function janela() {
    if (S.vista === 'dia') return [S.ref, S.ref];
    if (S.vista !== 'mes') { const a = S.vista === 'prazos' ? hojeIso() : S.ref; return [a, soma(a, 6)]; }
    const d = doIso(S.ref); return [inicioSemana(iso(new Date(d.getFullYear(), d.getMonth(), 1, 12))), soma(inicioSemana(iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))), 6)];
  }
  let vez = 0;
  async function carregar(silencioso) {
    const eu = ++vez, [de, ate] = janela(), h = hojeIso(), am = soma(h, 1);
    try {
      const [d, p] = await Promise.all([sys('agenda_intervalo', { de, ate }), de <= h && ate >= am ? null : sys('agenda_intervalo', { de: h, ate: am })]);
      if (eu !== vez) return;   // ele já mudou de semana: esta resposta é velha
      S.dados = d; S.perto = (p || d).compromissos.filter(o => o.data === h || o.data === am); S.erro = '';
    } catch (e) { if (eu !== vez) return; S.erro = e.message; }
    const assina = JSON.stringify([S.dados, S.perto, S.erro, h, minAgora()]); if (silencioso && assina === S.assina) return;
    S.assina = assina; pinta();
  }
  const doDia = d => D().compromissos.filter(o => o.data === d && !o.dia_todo), diaTodo = d => D().compromissos.filter(o => o.data === d && o.dia_todo), abertos = () => D().prazos.filter(p => p.status !== 'concluido'), prazosDe = d => abertos().filter(p => p.data === d);
  const achaC = (id, data) => D().compromissos.find(o => o.id === id && (!data || o.data === data)) || S.perto.find(o => o.id === id && (!data || o.data === data)), achaP = id => D().prazos.find(p => p.id === id);
  const iniDe = o => emMin(o.hora) || 0, fimDe = o => { const a = iniDe(o), b = emMin(o.hora_fim); return Math.min(1440, b == null || b <= a ? a + 60 : Math.max(b, a + 15)); };
  const expediente = () => { const e = cfg().expediente || ['08:00', '18:00'], a = emMin(e[0]), b = emMin(e[1]); return a != null && b > a ? [a, b] : [480, 1080]; }, hh = m => Math.floor(m / 60) + 'h' + (m % 60 ? pad(m % 60) : '');

  /* ---------------- desenho ---------------- */
  function rotulo() {
    const d = doIso(S.ref);
    if (S.vista === 'dia') return nomeDia(S.ref) + ', ' + curta(S.ref);
    if (S.vista === 'mes') return MESES[d.getMonth()] + ' de ' + d.getFullYear();
    if (S.vista === 'prazos') return '';
    const f = doIso(soma(S.ref, 6)), m = x => MESES[x.getMonth()].slice(0, 3); return d.getMonth() === f.getMonth() ? `${d.getDate()} a ${f.getDate()} de ${MESES[d.getMonth()]}` : `${d.getDate()} ${m(d)} a ${f.getDate()} ${m(f)}`;
  }
  function frase() {
    if (S.erro) return `Não consegui abrir a agenda: ${esc(S.erro)}`;
    if (!S.dados) return 'Abrindo…';
    const h = hojeIso(), tudo = S.perto.filter(o => o.data === h && !o.dia_todo).sort((x, y) => iniDe(x) - iniDe(y)), l = tudo.filter(o => !o.feito), a = minAgora(), prox = l.find(o => iniDe(o) >= a), ja = l.find(o => iniDe(o) < a && fimDe(o) > a), v = abertos().filter(p => p.situacao === 'atrasado'), am = S.perto.filter(o => o.data > h && !o.dia_todo).sort((x, y) => iniDe(x) - iniDe(y))[0];
    let s = ja ? `Agora é <b>${esc(ja.titulo)}</b>, até ${hm(fimDe(ja) % 1440)}. ` : '';
    if (prox) { const f = iniDe(prox) - a; s += `${ja ? 'Depois' : 'O próximo é'} <b>${esc(prox.titulo)}</b>, ${f === 0 ? 'agora' : f < 60 ? 'em ' + f + ' min' : 'às ' + prox.hora}. `; }
    else if (!ja) s += `${tudo.length ? 'Hoje não falta mais nada.' : 'Nada com hora marcada hoje.'} ${am ? `Amanhã começa às ${am.hora} com <b>${esc(am.titulo)}</b>. ` : ''}`;
    if (v.length) { const k = -v[0].dias_restantes; s += `<button type="button" data-p="${esc(v[0].id)}">${esc(v[0].titulo)} venceu ${k === 0 ? 'hoje' : k === 1 ? 'ontem' : 'há ' + k + ' dias'}</button>${v.length > 1 ? ` e mais ${v.length - 1}` : ''}.`; }
    return s;
  }
  function encaixa(l) {   // lado a lado quando dois se sobrepõem
    const r = l.map(o => ({ o, a: iniDe(o), b: fimDe(o) })).sort((x, y) => x.a - y.a || y.b - x.b); let g = [], fim = -1;
    const fecha = () => { const col = []; for (const e of g) { let k = 0; while (col[k] > e.a) k++; col[k] = e.b; e.k = k; } g.forEach(e => { e.n = col.length; }); g = []; };
    for (const e of r) { if (g.length && e.a >= fim) { fecha(); fim = -1; } g.push(e); fim = Math.max(fim, e.b); } fecha(); return r;
  }
  const sel = (t, id, data) => (S.lado && S.lado.t === t && S.lado.id === id && (!data || S.lado.data === data) ? 'agd-sel' : '');
  const btP = p => `<button type="button" class="agd-pz ${p.situacao === 'atrasado' ? 'agd-venceu' : ''}" data-p="${esc(p.id)}">${BANDEIRA}<span>${esc(p.titulo)}</span></button>`, btT = o => `<button type="button" class="agd-pz" data-c="${esc(o.id)}" data-dt="${o.data}"><span>${esc(o.titulo)}</span></button>`;
  const cheio = o => (o.categoria === 'trabalho' ? '' : 'agd-vaz');
  function semana() {
    const dias = Array.from({ length: 7 }, (_, i) => soma(S.ref, i)), h = hojeIso(), tudo = dias.flatMap(doDia), [e1, e2] = expediente();
    // o dia inteiro cabe na tela: o expediente, e abre mais só se houver algo fora dele
    const ini = Math.floor(Math.min(e1, ...tudo.map(iniDe)) / 60) * 60, fim = Math.ceil(Math.max(e2, ...tudo.map(fimDe)) / 60) * 60, y = m => (m - ini) / (fim - ini) * 100, passoH = fim - ini > 960 ? 120 : 60, hs = []; for (let m = ini; m < fim; m += 60) hs.push(m);
    const a = minAgora(), vendo = dias.includes(h) && a > ini && a < fim, alto = Math.max(300, (centro.clientHeight || 560) - 142);
    centro.innerHTML = `<div class="agd-sem ${dias[0] === h ? 'agd-tem' : ''}"><div class="agd-horas"><div>${hs.slice(1).filter(m => (m - ini) % passoH === 0 && (!vendo || Math.abs(m - a) > 24)).map(m => `<span style="top:${y(m)}%">${m / 60}h</span>`).join('')}${vendo ? `<span class="agd-ja" style="top:${y(a)}%">${hm(a)}</span>` : ''}</div></div>` + dias.map(d => {
      const e = d === h, alto2 = [...diaTodo(d).map(btT), ...prazosDe(d).map(btP)], ev = doDia(d);
      return `<div class="agd-dia ${e ? 'agd-hoje' : ''}"><div class="agd-cab ${alto2.length > 1 ? 'agd-dois' : ''}"><button type="button" data-ir="${d}" aria-label="Abrir ${nomeDia(d)}, ${curta(d)}">${e ? `<strong class="agd-num">${doIso(d).getDate()}</strong><small>hoje<br>${nomeDia(d)}</small>` : `<small>${nomeDia(d)}</small><strong class="agd-num">${doIso(d).getDate()}</strong>`}</button>${alto2.length > 2 ? alto2[0] + `<button type="button" class="agd-pz" data-ir="${d}"><span>mais ${alto2.length - 1}</span></button>` : alto2.join('') || (e ? `<span class="agd-res">${ev.length ? plural(ev.length, 'compromisso', 'compromissos') : 'Nada marcado'}</span>` : '')}</div>
      <div class="agd-corpo" data-vago="${d}">${hs.slice(1).map(m => `<i style="top:${y(m)}%"></i>`).join('')}${encaixa(ev).map(({ o, a: i, b: f, k, n }) => { const px = (f - i) / (fim - ini) * alto; return `<button type="button" class="agd-ev ${cheio(o)} ${o.origem === 'google' ? 'agd-g' : ''} ${o.feito ? 'agd-feito' : ''} ${px < 38 ? 'agd-um' : ''} ${n > 1 ? 'agd-meio' : ''} ${sel('c', o.id, o.data)}" data-c="${esc(o.id)}" data-dt="${o.data}" title="${esc(o.titulo)}, ${o.hora}" style="--n:${Math.max(1, Math.floor((px - 26) / 16))};top:calc(${y(i)}% + 1px);height:max(23px,calc(${(f - i) / (fim - ini) * 100}% - 2px));left:calc(${k / n * 100}% + 4px);width:calc(${100 / n}% - 8px)"><b>${esc(o.titulo)}</b><span>${o.hora}</span></button>`; }).join('')}${e && vendo ? `<svg class="agd-risco" style="top:${y(a)}%" viewBox="0 0 100 9" preserveAspectRatio="none" aria-hidden="true"><path d="${RISCO}"/></svg>` : ''}</div></div>`;
    }).join('') + '</div>';
    for (const c of centro.querySelectorAll('.agd-corpo')) {
      const quando = ev => { const r = c.getBoundingClientRect(); return Math.min(fim - 30, Math.max(ini, Math.round((ini + (ev.clientY - r.top) / r.height * (fim - ini)) / 30) * 30)); }; let g = null;
      c.onpointermove = ev => { if (ev.pointerType !== 'mouse' || ev.target.closest('.agd-ev')) { if (g) g.remove(); g = null; return; } const m = quando(ev); if (!g) { g = document.createElement('div'); g.className = 'agd-vago'; c.append(g); } g.style.top = y(m) + '%'; g.textContent = 'Marcar às ' + hm(m); };
      c.onpointerleave = () => { if (g) g.remove(); g = null; };
      c.onclick = ev => { if (ev.target.closest('.agd-ev') || innerWidth <= 820) return; formC({ data: c.dataset.vago, hora: hm(quando(ev)) }); };
    }
  }
  function dia() {
    const l = doDia(S.ref).sort((x, y) => iniDe(x) - iniDe(y)), h = hojeIso(), li = [], [e1, e2] = expediente(), alto = [...diaTodo(S.ref).map(btT), ...prazosDe(S.ref).map(btP)]; let pos = e1, livre = 0;
    const vago = (a, b) => { if (b - a < 30) return; livre += b - a; li.push(`<li><button type="button" class="agd-livre" data-novo="${hm(a)}"><span>${hm(a)}</span><span>${duracao(b - a)} livre</span></button></li>`); };
    for (const o of l) { const a = iniDe(o); vago(pos, Math.min(a, e2)); pos = Math.max(pos, fimDe(o)); li.push(`<li><button type="button" class="agd-lin ${o.feito ? 'agd-feito' : ''} ${sel('c', o.id, o.data)}" data-c="${esc(o.id)}" data-dt="${o.data}"><strong class="agd-num">${o.hora}</strong><span><b>${esc(o.titulo)}</b>${esc([o.local, o.origem === 'google' ? 'Google Agenda' : o.categoria === 'trabalho' || o.categoria === 'outro' ? '' : CATS[o.categoria]].filter(Boolean).join(', '))}</span><span>${duracao(fimDe(o) - a)}</span></button></li>`); }
    vago(pos, e2);
    centro.innerHTML = `<div class="agd-um-dia"><div class="agd-capa ${S.ref === h ? 'agd-inv' : ''}"><h2>${S.ref === h ? 'Hoje, ' : ''}${nomeDia(S.ref)}</h2><div class="agd-num">${doIso(S.ref).getDate()}</div><p>${l.length ? plural(l.length, 'compromisso', 'compromissos') : 'Nada com hora marcada'}${livre ? `, ${duracao(livre)} livres entre ${hh(e1)} e ${hh(e2)}` : ''}.</p>${alto.join('')}</div><ul class="agd-lista">${li.join('')}</ul></div>`;
  }
  function mes() {
    const [ini, ult] = janela(), m = doIso(S.ref).getMonth(), q = entre(ini, ult) + 1, cabem = q > 35 ? 2 : 3;
    centro.innerHTML = '<div class="agd-mes">' + [1, 2, 3, 4, 5, 6, 0].map(i => `<small>${DIAS[i].slice(0, 3)}</small>`).join('') + Array.from({ length: q }, (_, i) => {
      const x = soma(ini, i), l = [...diaTodo(x).map(o => `<span>${esc(o.titulo)}</span>`), ...prazosDe(x).map(p => `<span>${BANDEIRA}${esc(p.titulo)}</span>`), ...doDia(x).map(o => `<span><em>${o.hora}</em> ${esc(o.titulo)}</span>`)];
      return `<button type="button" class="agd-cel ${x === hojeIso() ? 'agd-hoje' : ''} ${doIso(x).getMonth() !== m ? 'agd-fora' : ''}" data-ir="${x}" aria-label="${nomeDia(x)}, ${curta(x)}: ${plural(l.length, 'item', 'itens')}"><strong class="agd-num">${doIso(x).getDate()}</strong>${l.slice(0, l.length > cabem ? cabem - 1 : cabem).join('')}${l.length > cabem ? `<span class="agd-mais">mais ${l.length - cabem + 1}</span>` : ''}</button>`;
    }).join('') + '</div>';
  }
  const falta = p => { const k = p.dias_restantes; return p.status === 'concluido' ? ['✓', 'entregue'] : k === 0 ? ['0', p.situacao === 'atrasado' ? 'venceu hoje' : 'é hoje' + (p.hora ? '<br>às ' + p.hora : '')] : [Math.abs(k), `${Math.abs(k) === 1 ? 'dia' : 'dias'}<br>${k < 0 ? 'de atraso' : k === 1 ? '(amanhã)' : 'para entregar'}`]; };
  const quandoP = p => `${nomeDia(p.data)}, ${curta(p.data)}${p.hora ? ' às ' + p.hora : ''}${p.prioridade === 'alta' ? ', prioridade alta' : ''}`;
  function prazos() {
    const F = { abertos: abertos(), atrasados: abertos().filter(p => p.situacao === 'atrasado'), concluidos: D().prazos.filter(p => p.status === 'concluido') }, l = F[S.filtro] || F[S.filtro = 'abertos'];
    centro.innerHTML = `<div class="agd-prazos"><div class="agd-fil">${[['abertos', 'Abertos'], ['atrasados', 'Vencidos'], ['concluidos', 'Entregues']].map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${S.filtro === k}">${t} ${F[k].length}</button>`).join('')}<button type="button" class="agd-bt" data-anota="1">Anotar prazo</button></div>` + (l.map(p => {
      const [a, b] = falta(p), g = p.progresso, px = p.etapas.find(e => !e.feito);
      return `<div class="agd-pr ${p.status === 'concluido' ? 'agd-ok' : p.situacao === 'atrasado' ? 'agd-venceu' : ''}"><div class="agd-falta"><strong class="agd-num">${a}</strong><span>${b}</span></div><div class="agd-oq"><div class="agd-h3" role="heading" aria-level="2"><button type="button" data-p="${esc(p.id)}">${esc(p.titulo)}</button></div><p>${quandoP(p)}</p></div><div class="agd-an">${g.total ? `<div class="agd-passos" role="img" aria-label="${g.feitas} de ${g.total} etapas">${p.etapas.map((_, i) => `<i class="${i < g.feitas ? 'agd-f' : ''}"></i>`).join('')}</div><p>${px ? 'Falta: ' + esc(px.texto) : 'Todas as etapas feitas'}</p>` : ''}</div><div class="agd-ac"><button type="button" class="agd-bt" data-conc="${esc(p.id)}">${p.status === 'concluido' ? 'Reabrir' : 'Entreguei'}</button></div></div>`;
    }).join('') || `<p class="agd-nada">${S.filtro === 'atrasados' ? 'Nenhum prazo vencido.' : S.filtro === 'concluidos' ? 'Nenhum prazo entregue ainda.' : 'Nenhum prazo aberto. Escreva embaixo “entregar o site até sexta”: eu aviso 7, 3 e 1 dia antes, no dia, e cobro se atrasar.'}</p>`) + '</div>';
  }

  /* ---------------- painel do lado ---------------- */
  const topo = t => `<div class="agd-topo"><span>${t}</span><button type="button" class="agd-x" data-fecha="1" aria-label="Fechar">×</button></div>`, h2 = t => `<div class="agd-h2" role="heading" aria-level="2">${esc(t)}</div>`;
  const fecha = () => { S.lado = null; pinta(); };
  function lado() {
    const P = S.lado, k = P ? [P.t, P.id, P.data].join('|') : ''; raiz.querySelector('main').classList.toggle('agd-com', !!P); const era = L.dataset.k; L.hidden = !P; L.dataset.k = k; if (!P) { L.innerHTML = ''; return; }
    if (era !== k) { L.style.animation = 'none'; void L.offsetWidth; L.style.animation = ''; }
    if (P.t === 'c') { const o = achaC(P.id, P.data); if (o) return detalheC(o); S.lado = null; return lado(); }
    if (P.t === 'p') { const p = achaP(P.id); if (p) return detalheP(p); S.lado = null; return lado(); }
    if (era === k && !P.novo) return;   // formulário aberto: não mexe no que ele está escrevendo
    P.novo = false; ({ fc: htmlC, fp: htmlP, cfg: htmlCfg })[P.t](P);
  }
  function detalheC(o) {
    const min = o.avisar_min || cfg().avisos_min || [30, 10, 0], antes = min.filter(x => x > 0), av = [antes.length ? antes.join(', ').replace(/, (\d+)$/, ' e $1') + ' min antes' : '', min.includes(0) ? 'na hora' : ''].filter(Boolean).join(' e ');
    L.innerHTML = topo(nomeDia(o.data) + ', ' + curta(o.data)) + h2(o.titulo) + `<div class="agd-num agd-hora">${o.dia_todo ? 'Dia todo' : o.hora + '–' + hm(fimDe(o) % 1440)}</div><p>${esc([o.local, o.origem === 'google' ? '' : CATS[o.categoria], o.repete ? REPETE[o.repetir].toLowerCase() : ''].filter(Boolean).join(', '))}</p>` +
      (o.origem === 'google' ? '<p>Vem do Google Agenda. Para mudar, edite no Google.</p>' : `<p>${o.feito ? 'Feito.' : o.dia_todo ? 'Aviso às ' + esc(cfg().hora_aviso || '09:00') + '.' : av ? 'Aviso ' + av + '.' : 'Sem aviso.'}</p>`) + (o.notas ? `<p class="agd-nota">${esc(o.notas)}</p>` : '') +
      (o.origem === 'google' ? '' : `<div class="agd-acoes"><button type="button" class="agd-bt ${o.feito ? '' : 'agd-sim'}" data-a="feito">${o.feito ? 'Desfazer' : 'Feito'}</button><button type="button" class="agd-bt" data-a="muda">Mudar</button><button type="button" class="agd-bt agd-nao" data-a="apaga">${o.repete ? 'Apagar todas' : 'Apagar'}</button>${o.repete ? '<button type="button" class="agd-bt agd-nao" data-a="apaga1">Apagar só este dia</button>' : ''}</div>`);
    const b = a => L.querySelector(`[data-a=${a}]`); if (!b('feito')) return;
    b('feito').onclick = () => faz(() => sys('agenda_concluir', { compromisso: o.id, data: o.data, desfazer: o.feito }));
    b('muda').onclick = () => formC({ edita: o });
    b('apaga').onclick = e => confirma(e.currentTarget, () => faz(() => sys('agenda_apagar', { compromisso: o.id, confirmado: true }), 'Apagado: ' + o.titulo));
    if (b('apaga1')) b('apaga1').onclick = e => confirma(e.currentTarget, () => faz(() => sys('agenda_apagar', { compromisso: o.id, so_este_dia: true, data: o.data }), `Tirei só ${nomeDia(o.data)}, ${curta(o.data)}.`));
  }
  function detalheP(p) {
    const [a, b] = falta(p), novaEt = $('agdNovaEt'), tinha = novaEt ? novaEt.value : '', foco = novaEt && document.activeElement === novaEt;
    L.innerHTML = topo('Prazo') + h2(p.titulo) + `<div class="agd-falta ${p.situacao === 'atrasado' ? 'agd-venceu' : ''}"><div class="agd-num agd-hora agd-gr">${a}</div><span>${b}</span></div><p>${quandoP(p)}</p>${p.descricao ? `<p class="agd-nota">${esc(p.descricao)}</p>` : ''}<div class="agd-et">${p.etapas.map(e => `<div><label><input type="checkbox" data-e="${esc(e.id)}" ${e.feito ? 'checked' : ''}><span>${esc(e.texto)}</span></label><button type="button" data-x="${esc(e.id)}" aria-label="Tirar a etapa ${esc(e.texto)}">×</button></div>`).join('')}<form class="agd-fm" id="agdEtForm"><label>Nova etapa<input id="agdNovaEt" maxlength="200" autocomplete="off"></label></form></div>
      <div class="agd-acoes"><button type="button" class="agd-bt ${p.status === 'concluido' ? '' : 'agd-sim'}" data-conc="${esc(p.id)}">${p.status === 'concluido' ? 'Reabrir' : 'Entreguei'}</button><button type="button" class="agd-bt" data-a="muda">Mudar</button><button type="button" class="agd-bt agd-nao" data-a="apaga">Apagar</button></div>`;
    $('agdNovaEt').value = tinha; if (foco) $('agdNovaEt').focus();
    for (const c of L.querySelectorAll('[data-e]')) c.onchange = () => faz(() => sys('prazo_etapas', { prazo: p.id, acao: c.checked ? 'marcar' : 'desmarcar', etapa: c.dataset.e }));
    for (const x of L.querySelectorAll('[data-x]')) x.onclick = () => faz(() => sys('prazo_etapas', { prazo: p.id, acao: 'remover', etapa: x.dataset.x }));
    $('agdEtForm').onsubmit = e => { e.preventDefault(); const v = $('agdNovaEt').value.trim(); if (!v) return; $('agdNovaEt').value = ''; faz(() => sys('prazo_etapas', { prazo: p.id, acao: 'adicionar', texto: v })); };
    L.querySelector('[data-a=muda]').onclick = () => formP({ edita: p });
    L.querySelector('[data-a=apaga]').onclick = e => confirma(e.currentTarget, () => faz(() => sys('prazo_apagar', { prazo: p.id, confirmado: true }), 'Apagado: ' + p.titulo));
  }

  /* ---------------- formulários ---------------- */
  const formC = o => { S.lado = { t: 'fc', novo: true, id: o.edita ? o.edita.id : 'novo', data: Date.now(), ...o, dia: o.data }; pinta(); }, formP = o => { S.lado = { t: 'fp', novo: true, id: o.edita ? o.edita.id : 'novo', data: Date.now(), ...o, dia: o.data }; pinta(); };
  const op = (o, s) => Object.entries(o).map(([k, n]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${n}</option>`).join(''), nums = l => (l ? l.join(', ') : ''), erroF = m => { L.querySelector('.agd-erro').textContent = m; };
  const pe = t => `<p class="agd-erro" role="alert"></p><div class="agd-acoes agd-perto"><button class="agd-bt agd-sim">${t}</button></div></form>`;
  function htmlC(P) {
    const ed = P.edita, v = ed ? { ...ed, data: ed.desde || ed.data } : { titulo: P.titulo || '', data: P.dia || S.ref, hora: P.hora || '09:00', hora_fim: '', local: '', notas: '', categoria: P.categoria || agendaCategoria(P.titulo), repetir: P.repetir || 'nenhum', repetir_ate: '', dias_semana: [], avisar_min: null, dia_todo: false };
    L.innerHTML = topo(ed ? 'Mudar' : 'Novo') + `<form class="agd-fm" id="agdForm" autocomplete="off"><label>O quê<input name="titulo" required maxlength="160" value="${esc(v.titulo)}"></label><label>${ed && ed.repete ? 'Começa em' : 'Dia'}<input type="date" name="data" required value="${v.data}"></label>
      <div class="agd-d" id="agdHoras"><label>Das<input type="time" name="hora" value="${esc(v.hora || '09:00')}"></label><label>Até<input type="time" name="hora_fim" value="${esc(v.hora_fim || '')}"></label></div><label class="agd-ck"><input type="checkbox" name="dia_todo" ${v.dia_todo ? 'checked' : ''}>Dia todo</label><label>Onde<input name="local" maxlength="120" value="${esc(v.local)}"></label>
      <details ${ed && (ed.notas || ed.repete || ed.avisar_min) || !ed && v.repetir && v.repetir !== 'nenhum' ? 'open' : ''}><summary>Mais opções</summary><div><label>Tipo<select name="categoria">${op(CATS, v.categoria)}</select></label><label>Repetir<select name="repetir">${op(REPETE, v.repetir)}</select></label>
      <div class="agd-serie" id="agdSerie">${[1, 2, 3, 4, 5, 6, 0].map(k => `<label><input type="checkbox" name="ds" value="${k}" ${v.dias_semana.includes(k) ? 'checked' : ''}><span>${DIAS[k].slice(0, 3)}</span></label>`).join('')}</div><label id="agdAteDia">Repetir até (se quiser)<input type="date" name="repetir_ate" value="${esc(v.repetir_ate)}"></label>
      <label>Avisar quantos minutos antes<input name="avisar" value="${esc(nums(v.avisar_min))}" placeholder="padrão: ${esc(nums(cfg().avisos_min || [30, 10, 0]))}"><small>Separe por vírgula. 0 é na hora.</small></label><label>Notas<textarea name="notas" maxlength="800">${esc(v.notas)}</textarea></label></div></details>` + pe(ed ? 'Salvar' : 'Marcar');
    const f = $('agdForm'), E = f.elements, sync = () => { $('agdHoras').hidden = E.dia_todo.checked; $('agdSerie').hidden = E.repetir.value !== 'semanal'; $('agdAteDia').hidden = E.repetir.value === 'nenhum'; };
    let mexeuTipo = !!ed; E.categoria.onchange = () => { mexeuTipo = true; }; E.titulo.oninput = () => { if (!mexeuTipo) E.categoria.value = agendaCategoria(E.titulo.value); }; E.dia_todo.onchange = E.repetir.onchange = sync; sync(); E.titulo.focus();
    f.onsubmit = async e => {
      e.preventDefault(); const dt = E.dia_todo.checked, ds = [...f.querySelectorAll('[name=ds]:checked')].map(x => +x.value).sort(), av = E.avisar.value.trim();
      if (!dt && !E.hora.value) return erroF('Diga a hora ou marque “Dia todo”.');
      if (!dt && E.hora_fim.value && E.hora_fim.value <= E.hora.value) return erroF('O fim precisa ser depois do começo.');
      const n = { titulo: E.titulo.value.trim(), data: E.data.value, local: E.local.value.trim(), categoria: E.categoria.value, notas: E.notas.value.trim(), repetir: E.repetir.value, repetir_ate: E.repetir.value === 'nenhum' ? '' : E.repetir_ate.value, dias_semana: E.repetir.value === 'semanal' ? ds : [], avisar_min: av === '' ? null : av };
      const horas = dt ? { dia_todo: true, hora: '' } : { dia_todo: false, hora: E.hora.value, ...(E.hora_fim.value ? { hora_fim: E.hora_fim.value } : {}) };
      let a; if (!ed) a = { ...n, ...horas }; else {
        // só o que mudou: assim uma repetição não perde o primeiro dia nem os avisos próprios
        a = {}; const igual = (x, y) => JSON.stringify(x == null ? '' : x) === JSON.stringify(y == null ? '' : y); for (const k of Object.keys(n)) if (!igual(k === 'avisar_min' ? String(n[k] || '').replace(/\s/g, '') : n[k], k === 'avisar_min' ? (v.avisar_min || []).join(',') : v[k])) a[k] = n[k];
        if (dt !== !!v.dia_todo || (!dt && (horas.hora !== v.hora || (horas.hora_fim || '') !== (v.hora_fim || '')))) Object.assign(a, horas); if (!Object.keys(a).length) return volta(ed);
      }
      try {
        const r = ed ? await sys('agenda_atualizar', { compromisso: ed.id, ...a }) : await sys('agenda_criar', a); if (r.duplicado) return erroF('Esse compromisso já está na agenda.');
        const c = r.compromisso || r.atualizado; mostra(c, ed ? 'Mudado' : 'Marcado', r, ed && ed.repete && !a.data ? ed.data : c.data);
      } catch (er) { erroF(er.message); }
    };
  }
  const volta = o => { S.lado = { t: 'c', id: o.id, data: o.data }; pinta(); };
  // depois de marcar: vai para o dia, abre o detalhe e diz se bateu com outro (com desfazer, quando é novo)
  function mostra(c, verbo, r, data) {
    const h = hojeIso(), k = entre(S.ref, data); if (S.vista === 'prazos') S.vista = 'semana'; if (S.vista !== 'semana') S.ref = data; else if (k < 0 || k > 6) S.ref = data >= h && entre(h, data) < 7 ? h : data;
    S.lado = { t: 'c', id: c.id, data }; const bate = (r.conflitos || [])[0]; carregar();
    avisa(`${verbo}: ${nomeDia(data)}, ${curta(data)}${c.dia_todo ? '' : ', ' + c.hora}.${bate ? ` Bate com ${bate.titulo} (${bate.hora}).` : ''}${r.aviso_passado ? ' ' + r.aviso_passado : ''}`, verbo.startsWith('Marcado') ? () => sys('agenda_apagar', { compromisso: c.id, confirmado: true }) : null);
  }
  function htmlP(P) {
    const ed = P.edita, v = ed || { titulo: '', data: P.dia || soma(hojeIso(), 7), hora: '', prioridade: 'normal', categoria: 'trabalho', descricao: '', avisos_dias: null };
    L.innerHTML = topo(ed ? 'Mudar prazo' : 'Novo prazo') + `<form class="agd-fm" id="agdForm" autocomplete="off"><label>O que precisa entregar<input name="titulo" required maxlength="160" value="${esc(v.titulo)}"></label><div class="agd-d"><label>Até o dia<input type="date" name="data" required value="${v.data}"></label><label>Hora (se tiver)<input type="time" name="hora" value="${esc(v.hora || '')}"></label></div>${ed ? '' : '<label>Etapas, uma por linha (se quiser)<textarea name="etapas"></textarea></label>'}<label>Prioridade<select name="prioridade">${op({ normal: 'Normal', alta: 'Alta', baixa: 'Baixa' }, v.prioridade)}</select></label>
      <details ${ed && (ed.descricao || ed.avisos_dias) ? 'open' : ''}><summary>Mais opções</summary><div><label>Tipo<select name="categoria">${op(CATS, v.categoria)}</select></label><label>Descrição<textarea name="descricao" maxlength="800">${esc(v.descricao)}</textarea></label><label>Avisar quantos dias antes<input name="avisos" value="${esc(nums(v.avisos_dias))}" placeholder="padrão: ${esc(nums(cfg().prazo_dias || [7, 3, 1, 0]))}"><small>Separe por vírgula. 0 é no dia.</small></label></div></details>` + pe(ed ? 'Salvar' : 'Anotar');
    const f = $('agdForm'), E = f.elements; E.titulo.focus();
    f.onsubmit = async e => {
      e.preventDefault(); const av = E.avisos.value.trim(), n = { titulo: E.titulo.value.trim(), data: E.data.value, hora: E.hora.value, prioridade: E.prioridade.value, categoria: E.categoria.value, descricao: E.descricao.value.trim(), avisos_dias: av === '' ? null : av }; let a = n;
      if (!ed) n.etapas = E.etapas.value.split('\n').map(x => x.trim()).filter(Boolean);
      else { a = {}; for (const k of Object.keys(n)) if (String(k === 'avisos_dias' ? String(n[k] || '').replace(/\s/g, '') : n[k] || '') !== String(k === 'avisos_dias' ? (v.avisos_dias || []).join(',') : v[k] || '')) a[k] = n[k]; if (!Object.keys(a).length) { S.lado = { t: 'p', id: ed.id }; return pinta(); } }
      try {
        const r = ed ? await sys('prazo_atualizar', { prazo: ed.id, ...a }) : await sys('prazo_criar', a); if (r.duplicado) return erroF('Esse prazo já está anotado.');
        const p = r.prazo || r.atualizado; S.lado = { t: 'p', id: p.id }; await carregar(); avisa(`${ed ? 'Mudado' : 'Prazo anotado'}: ${nomeDia(p.data)}, ${curta(p.data)}.${r.aviso_passado ? ' ' + r.aviso_passado : ''}`, ed ? null : () => sys('prazo_apagar', { prazo: p.id, confirmado: true }));
      } catch (er) { erroF(er.message); }
    };
  }
  function htmlCfg() {
    const C = cfg();
    L.innerHTML = topo('Avisos e expediente') + `<form class="agd-fm" id="agdForm" autocomplete="off"><label>Compromissos: minutos antes<input name="avisos_min" value="${esc(nums(C.avisos_min))}"><small>Separe por vírgula. 0 é na hora.</small></label><label>Prazos: dias antes<input name="prazo_dias" value="${esc(nums(C.prazo_dias))}"></label><div class="agd-d"><label>Aviso do dia às<input type="time" name="hora_aviso" value="${esc(C.hora_aviso || '09:00')}"></label><label>Prazo com hora: horas antes<input type="number" name="prazo_horas_antes" min="0" max="48" value="${C.prazo_horas_antes == null ? 2 : +C.prazo_horas_antes}"></label></div><div class="agd-d"><label>Expediente das<input type="time" name="expediente_inicio" value="${hm(expediente()[0])}"></label><label>até<input type="time" name="expediente_fim" value="${hm(expediente()[1])}"></label></div><label class="agd-ck"><input type="checkbox" name="telegram" ${C.telegram !== false ? 'checked' : ''}>Avisar também no Telegram</label><small>Os avisos falam e aparecem na tela mesmo com a agenda fechada. Prazo vencido é lembrado todo dia, até 14 dias.</small>` + pe('Salvar');
    $('agdForm').onsubmit = async e => { e.preventDefault(); const E = e.target.elements, a = { prazo_horas_antes: +E.prazo_horas_antes.value, telegram: E.telegram.checked }; for (const k of ['avisos_min', 'prazo_dias', 'hora_aviso', 'expediente_inicio', 'expediente_fim']) a[k] = E[k].value; try { await sys('agenda_config', a); S.lado = null; await carregar(); avisa('Avisos salvos.'); } catch (er) { erroF(er.message); } };
  }

  /* ---------------- ações ---------------- */
  let relogio = 0;
  function avisa(t, desfaz) {
    const a = $('agdAviso'); a.innerHTML = `<span>${esc(t)}</span>${desfaz ? '<button type="button">Desfazer</button>' : ''}`; a.hidden = false;
    if (desfaz) a.querySelector('button').onclick = async () => { a.hidden = true; S.lado = null; try { await desfaz(); await carregar(); } catch (e) { avisa(e.message); } };
    clearTimeout(relogio); relogio = setTimeout(() => { a.hidden = true; }, desfaz ? 9000 : 6000);
  }
  async function faz(fn, msg, desfaz) { try { await fn(); await carregar(); if (msg) avisa(msg, desfaz); } catch (e) { avisa(e.message); } }
  function confirma(b, acao) { if (b.classList.contains('agd-arma')) return acao(); const t = b.textContent; b.classList.add('agd-arma'); b.textContent = 'Apagar mesmo?'; setTimeout(() => { b.classList.remove('agd-arma'); b.textContent = t; }, 3500); }
  $('agdMarcar').onsubmit = async e => {
    e.preventDefault(); const t = $('agdTxt').value.trim(); if (!t) return; const x = agendaFrase(t, hojeIso()), dia = x.data || (S.vista === 'dia' ? S.ref : hojeIso());
    if (x.sem_dia) return avisa('Esse dia não existe no calendário. Confira a data.');
    try {
      if (x.prazo && x.titulo) { const r = await sys('prazo_criar', { titulo: x.titulo, data: x.data, hora: x.hora, categoria: x.categoria === 'outro' ? 'trabalho' : x.categoria }); $('agdTxt').value = ''; if (r.duplicado) return avisa('Esse prazo já está anotado.'); S.lado = { t: 'p', id: r.prazo.id }; await carregar(); return avisa(`Prazo anotado: ${nomeDia(x.data)}, ${curta(x.data)}.${r.aviso_passado ? ' ' + r.aviso_passado : ''}`, () => sys('prazo_apagar', { prazo: r.prazo.id, confirmado: true })); }
      $('agdTxt').value = '';
      if (!x.hora || !x.titulo) return formC({ titulo: x.titulo, data: dia, hora: x.hora, categoria: x.categoria, repetir: x.repetir });   // falta a hora: pergunta, não inventa
      const r = await sys('agenda_criar', { titulo: x.titulo, data: dia, hora: x.hora, ...(x.hora_fim ? { hora_fim: x.hora_fim } : {}), ...(x.repetir ? { repetir: x.repetir } : {}), categoria: x.categoria }); if (r.duplicado) return avisa('Esse compromisso já está na agenda.');
      mostra(r.compromisso, 'Marcado' + (x.repetir ? ', ' + REPETE[x.repetir].toLowerCase() : ''), r, r.compromisso.data);
    } catch (er) { $('agdTxt').value = t; avisa(er.message); }
  };
  $('agdOrganizar').onclick = async () => { try { avisa((await sys('operador_iniciar', { pedido: 'organiza minha semana' })).resposta || 'Acompanhe no Operador.'); } catch (e) { avisa(e.message); } };
  $('agdCfg').onclick = () => { S.lado = { t: 'cfg', novo: true }; pinta(); };
  raiz.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !raiz.contains(b)) return; const d = b.dataset;
    if (d.v) irPara(d.v, d.v === 'semana' ? hojeIso() : null); else if (d.ir) irPara('dia', d.ir);
    else if (d.c) { S.lado = sel('c', d.c, d.dt) ? null : { t: 'c', id: d.c, data: d.dt }; pinta(); } else if (d.p) { S.lado = { t: 'p', id: d.p }; pinta(); }
    else if (d.fecha) fecha(); else if (d.novo) formC({ data: S.ref, hora: d.novo }); else if (d.f) { S.filtro = d.f; pinta(); } else if (d.anota) formP({});
    else if (d.conc) { const p = achaP(d.conc); if (!p) return; const reabrir = p.status === 'concluido'; faz(() => sys('prazo_concluir', { prazo: p.id, reabrir }), reabrir ? '' : 'Entregue: ' + p.titulo, reabrir ? null : () => sys('prazo_concluir', { prazo: p.id, reabrir: true })); }
  });
  function pinta() {
    if (!S.aberto) return;
    // o foco do teclado volta para o mesmo botão depois de redesenhar
    const at = document.activeElement, chave = at && centro.contains(at) ? ['c', 'dt', 'p', 'ir', 'f', 'conc', 'novo'].filter(k => at.dataset[k]).map(k => `[data-${k}="${CSS.escape(at.dataset[k])}"]`).join('') : '', rolou = centro.dataset.v === S.vista ? (centro.querySelector('.agd-prazos,.agd-lista,.agd-mes') || {}).scrollTop : 0;
    $('agdRot').textContent = rotulo(); raiz.querySelector('.agd-tempo').style.visibility = S.vista === 'prazos' ? 'hidden' : ''; for (const b of $('agdVistas').children) b.setAttribute('aria-pressed', b.dataset.v === S.vista);
    lado(); $('agdFrase').innerHTML = frase(); ({ semana, dia, mes, prazos })[S.vista](); centro.dataset.v = S.vista;
    if (rolou) centro.querySelector('.agd-prazos,.agd-lista,.agd-mes').scrollTop = rolou; if (chave) { const f = centro.querySelector(chave); if (f) f.focus({ preventScroll: true }); }
  }

  /* ---------------- abrir / fechar / navegação ---------------- */
  function irPara(vista, dia) { S.vista = vista; if (dia) S.ref = dia; S.lado = null; $('agdAviso').hidden = true; carregar(); }
  function abrir(o) {
    o = o || {};
    for (const el of document.querySelectorAll('.side.open')) if (el.id !== 'drawer') el.classList.remove('open');
    for (const n of ['novaCentral', 'novaAgentes', 'novaComunicacoes']) if (window[n] && window[n].aberta) try { window[n].fechar(); } catch (_) {}
    S.aberto = true; window.__centralAberta = true; raiz.classList.add('agd-on'); $('agdAviso').hidden = true;
    const h = hojeIso(); if (['dia', 'semana', 'mes', 'prazos'].includes(o.vista)) S.vista = o.vista;
    S.ref = /^\d{4}-\d\d-\d\d$/.test(o.data || '') ? o.data : h; if (S.vista === 'semana' && S.ref > h && entre(h, S.ref) < 7) S.ref = h;   // "quinta" já aparece na semana que começa hoje
    if (o.filtro) S.filtro = o.filtro; S.lado = null; pinta();
    if (o.novo === 'compromisso') formC({ data: o.data || h }); if (o.novo === 'prazo') formP({});
    carregar(); clearInterval(S.t); S.t = setInterval(() => { if (S.aberto) carregar(true); }, 20000);
  }
  function fechar() { S.aberto = false; window.__centralAberta = false; raiz.classList.remove('agd-on'); clearInterval(S.t); }
  const passo = n => { if (S.vista === 'prazos') return; if (S.vista === 'mes') { const x = doIso(S.ref); x.setDate(1); x.setMonth(x.getMonth() + n); S.ref = iso(x); } else S.ref = soma(S.ref, S.vista === 'dia' ? n : 7 * n); S.lado = null; carregar(); };
  $('agdAnt').onclick = () => passo(-1); $('agdProx').onclick = () => passo(1); $('agdHoje').onclick = () => { S.ref = hojeIso(); S.lado = null; carregar(); }; $('agdX').onclick = fechar;
  addEventListener('keydown', e => {
    if (!S.aberto) return; const campo = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if (e.key === 'Escape') { if (S.lado) fecha(); else if (campo && raiz.contains(document.activeElement) && $('agdTxt').value) { $('agdTxt').value = ''; } else fechar(); }
    else if (!campo && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) passo(e.key === 'ArrowLeft' ? -1 : 1);
  });
  // é só começar a digitar: o texto entra no "Marcar" daqui (antes ia para o campo da tela inicial, escondido atrás)
  addEventListener('keydown', e => {
    if (!S.aberto || e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey || window.NovaLocked) return;
    const f = document.activeElement; if (/^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) || f.isContentEditable || document.querySelector('.modal.open,dialog[open]')) return;
    $('agdTxt').focus();
  }, true);
  let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (S.aberto && S.vista === 'semana') semana(); }, 120); });
  window.novaAgenda = { abrir, fechar, recarregar: () => S.aberto && carregar(true), get aberta() { return S.aberto; } };
  const bt = $('btnAgenda'); if (bt) bt.onclick = () => abrir();
  (window.__novaCmdHandlers ||= {}).agenda_abrir = d => abrir(d || {});

  /* ---------------- por voz / texto ---------------- */
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[?.!,]+/g, ' ').replace(/\s+/g, ' ').trim();
  // abrir a aba é imediato (sem IA): "agenda", "abrir agenda", "minha agenda", "agenda da semana", "meus prazos"…
  function atalho(raw) {
    const n = norm(raw); if (!n || n.length > 60) return null;
    let m = n.match(/^(?:nova )?(?:(?:abre|abrir|abra|mostra|mostrar|mostre|ver|ve|vamos ver|quero ver|me mostra|me mostre|vai para|ir para|vai pra)\s+)?(?:a |o |minha |meu |a minha |o meu |nossa )*(agenda|calendario|compromissos)(?: completa| toda)?(?: (?:de )?(hoje|da semana|dessa semana|desta semana|do mes|desse mes|deste mes|de amanha|amanha))?$/);
    if (m) { const q = m[2] || ''; return { vista: /semana/.test(q) ? 'semana' : /mes/.test(q) ? 'mes' : /hoje/.test(q) ? 'dia' : /amanha/.test(q) ? 'dia' : 'semana', data: /amanha/.test(q) ? soma(hojeIso(), 1) : hojeIso() }; }
    m = n.match(/^(?:nova )?(?:(?:abre|abrir|abra|mostra|mostrar|mostre|ver|ve|vamos ver|quero ver|me mostra|me mostre)\s+)?(?:os |meus |meu |o |as |minhas )*(prazos?|entregas)$/);
    if (m) return { vista: 'prazos', filtro: 'abertos' };
    return null;
  }
  if (typeof processInput === 'function') {
    const _pi = processInput;
    processInput = async function (raw) {
      if (!window.NovaLocked) { const a = atalho(raw); if (a) { try { addMsg(raw, 'user'); } catch (_) {} abrir(a); const t = a.vista === 'prazos' ? 'Abri seus prazos.' : 'Abri a sua agenda.'; try { addMsg(t, 'bot'); } catch (_) {} return true; } }
      return _pi.apply(this, arguments);
    };
  }
  window.__novaAgendaAtalho = atalho;

  /* ---------------- ferramentas para a IA ---------------- */
  const O = (props, req) => ({ type: 'OBJECT', properties: props || {}, ...(req ? { required: req } : {}) });
  const St = d => ({ type: 'STRING', ...(d ? { description: d } : {}) }), In = d => ({ type: 'INTEGER', ...(d ? { description: d } : {}) }), Bo = d => ({ type: 'BOOLEAN', ...(d ? { description: d } : {}) });
  const comp = St('título ou id do compromisso'), praz = St('título ou id do prazo');
  const refresca = r => { try { window.novaAgenda && window.novaAgenda.recarregar(); } catch (_) {} return r; };
  const com = (nome, instr) => { LOCAL_TOOLS[nome] = async a => { const r = await sysCall(nome, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) return x; refresca(); return instr ? { ...x, instrucao: typeof instr === 'function' ? instr(x) : instr } : x; }; };
  LOCAL_TOOLS.abrir_agenda = async a => { abrir({ vista: (a && a.vista) || 'semana', data: a && a.data ? a.data : undefined, novo: a && a.novo }); return { aberta: true, instrucao: 'Diga em 1 frase curta que abriu a agenda.' }; };
  com('agenda_criar', x => x.duplicado ? 'Avise que esse compromisso já estava na agenda.' : `Confirme em 1-2 frases: título, dia da semana, data e hora${x.avisos_em_minutos ? ' e que vai avisar antes' : ''}. ${(x.conflitos || []).length ? 'AVISE que bate com: ' + x.conflitos.map(c => c.titulo + ' ' + c.hora).join(', ') + '.' : ''} ${x.aviso_passado || ''}`);
  com('agenda_atualizar', x => 'Confirme a mudança em 1 frase.' + ((x.conflitos || []).length ? ' AVISE que agora bate com: ' + x.conflitos.map(c => c.titulo).join(', ') + '.' : ''));
  com('agenda_apagar', x => x.precisa_confirmar ? 'Pergunte ao usuário se confirma apagar (diga o que será apagado). Só depois chame de novo com confirmado=true.' : 'Confirme em 1 frase.');
  com('agenda_concluir', 'Confirme em 1 frase.');
  com('agenda_ver', 'Leia a agenda de forma curta e natural (horário e título; avise dos prazos atrasados ou do dia). Se houver muitos, resuma os mais próximos. Ofereça abrir a agenda completa.');
  com('agenda_proximos', 'Diga o próximo compromisso (horário, em quantos minutos/quando) e os prazos mais urgentes, em poucas frases.');
  com('agenda_livre', 'Diga os horários livres de forma natural. Se não houver, diga isso e ofereça outro dia.');
  com('agenda_config', 'Confirme os avisos configurados em 1 frase.');
  com('prazo_criar', x => x.duplicado ? 'Avise que esse prazo já estava anotado.' : `Confirme em 1-2 frases: o que, até quando (dia da semana e data) e que vai avisar antes. ${x.aviso_passado || ''} Ofereça quebrar em etapas se ele não deu.`);
  com('prazo_atualizar', 'Confirme a mudança em 1 frase.');
  com('prazo_listar', 'Liste curto: título, prazo e situação (atrasados primeiro). Ofereça abrir a aba de prazos.');
  com('prazo_concluir', x => x.prazo && x.prazo.status === 'concluido' ? 'Parabenize em 1 frase curta (e diga se foi dentro do prazo).' : 'Confirme que reabriu.');
  com('prazo_apagar', x => x.precisa_confirmar ? 'Pergunte se confirma apagar o prazo. Só depois chame de novo com confirmado=true.' : 'Confirme em 1 frase.');
  com('prazo_etapas', x => `Confirme em 1 frase e diga o progresso (${x.prazo ? x.prazo.progresso.feitas + ' de ' + x.prazo.progresso.total : ''}).`);
  if (typeof TOOL_DECLS !== 'undefined') TOOL_DECLS.push(
    { name: 'abrir_agenda', description: 'AGENDA da NOVA: abre a aba completa da agenda (compromissos e prazos): "abre minha agenda", "mostra meus prazos", "agenda da semana". vista: dia, semana, mes ou prazos.', parameters: O({ vista: St('dia | semana | mes | prazos'), data: St('AAAA-MM-DD'), novo: St('compromisso | prazo (abre já o formulário)') }) },
    { name: 'agenda_criar', description: 'AGENDA da NOVA: marca um compromisso COM data e hora ("marca dentista amanhã às 15h", "reunião sexta 10h até 11h", "toda segunda 9h academia"). A NOVA avisa 30 e 10 min antes e na hora. Sem hora vira "dia todo". Para tarefa sem horário use criar_tarefa; para lembrete simples, criar_lembrete.', parameters: O({ titulo: St(), data: St('AAAA-MM-DD, ou "amanhã", "sexta", "15/03", "dia 20"'), hora: St('HH:MM ou "15h"; vazio = dia todo'), hora_fim: St('HH:MM; se faltar, 1 hora'), duracao_min: In('alternativa ao hora_fim'), local: St(), notas: St(), categoria: St('trabalho | pessoal | saude | estudo | financeiro | casa | outro'), repetir: St('nenhum | diario | dias_uteis | semanal | mensal | anual'), dias_semana: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'com repetir=semanal: 0=domingo … 6=sábado' }, repetir_ate: St('AAAA-MM-DD'), avisar_min: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'minutos antes, ex. [60,15,0]; vazio = padrão (30,10,0)' } }, ['titulo', 'data']) },
    { name: 'agenda_atualizar', description: 'AGENDA da NOVA: muda um compromisso ("passa o dentista para 16h", "muda a reunião para quinta"). Só informe o que muda.', parameters: O({ compromisso: comp, titulo: St('novo título'), data: St(), hora: St(), hora_fim: St(), local: St(), notas: St(), categoria: St(), repetir: St(), repetir_ate: St(), avisar_min: { type: 'ARRAY', items: { type: 'INTEGER' } } }, ['compromisso']) },
    { name: 'agenda_apagar', description: 'AGENDA da NOVA: apaga/cancela um compromisso. Peça confirmação antes (confirmado=true). Repetido: so_este_dia=true + data tira só um dia.', parameters: O({ compromisso: comp, so_este_dia: Bo(), data: St('AAAA-MM-DD do dia a tirar'), confirmado: Bo('true só depois do usuário confirmar') }, ['compromisso']) },
    { name: 'agenda_concluir', description: 'AGENDA da NOVA: marca um compromisso como feito (ou desfaz com desfazer=true).', parameters: O({ compromisso: comp, data: St(), desfazer: Bo() }, ['compromisso']) },
    { name: 'agenda_ver', description: 'AGENDA da NOVA: o que tem marcado ("o que tenho amanhã?", "minha semana", "agenda do mês", "o que tenho dia 20"). Já inclui o Google Agenda se estiver ligado e os prazos do período. periodo: hoje, amanha, semana, proxima semana, mes, proximos 7 dias; ou data (+dias).', parameters: O({ periodo: St(), data: St(), dias: In() }) },
    { name: 'agenda_proximos', description: 'AGENDA da NOVA: os próximos compromissos e prazos ("qual meu próximo compromisso?", "o que vem aí?").', parameters: O({ quantos: In() }) },
    { name: 'agenda_livre', description: 'AGENDA da NOVA: horários livres de um dia ("tenho horário livre amanhã?", "quando posso marcar 2 horas na quinta?").', parameters: O({ data: St(), duracao_min: In('padrão 60'), inicio: St('HH:MM'), fim: St('HH:MM') }) },
    { name: 'agenda_config', description: 'AGENDA da NOVA: muda os avisos ("avisa 1 hora antes", "me avise dos prazos 10, 5 e 1 dia antes", "avisos às 8h").', parameters: O({ avisos_min: { type: 'ARRAY', items: { type: 'INTEGER' } }, prazo_dias: { type: 'ARRAY', items: { type: 'INTEGER' } }, hora_aviso: St(), prazo_horas_antes: In(), telegram: Bo() }) },
    { name: 'prazo_criar', description: 'PRAZOS da NOVA: anota algo que precisa ser feito/entregue ATÉ uma data ("tenho que entregar o sistema até sexta", "prazo do imposto dia 20"). Avisa 7, 3 e 1 dia antes, no dia, e cobra se atrasar. Aceita etapas (passo a passo).', parameters: O({ titulo: St(), data: St('prazo final: AAAA-MM-DD, "sexta", "15/03"'), hora: St('opcional, HH:MM'), descricao: St(), prioridade: St('baixa | normal | alta'), categoria: St(), etapas: { type: 'ARRAY', items: { type: 'STRING' } }, avisos_dias: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'dias antes; padrão 7,3,1,0' } }, ['titulo', 'data']) },
    { name: 'prazo_atualizar', description: 'PRAZOS da NOVA: muda um prazo (nova data, prioridade, título…). Os avisos recomeçam.', parameters: O({ prazo: praz, titulo: St(), data: St(), hora: St(), descricao: St(), prioridade: St(), categoria: St() }, ['prazo']) },
    { name: 'prazo_listar', description: 'PRAZOS da NOVA: lista prazos ("quais meus prazos?", "o que está atrasado?"). situacao: abertos, atrasados, concluidos, todos.', parameters: O({ situacao: St(), busca: St() }) },
    { name: 'prazo_concluir', description: 'PRAZOS da NOVA: marca como entregue/concluído ("terminei o sistema", "entreguei o relatório"); reabrir=true desfaz.', parameters: O({ prazo: praz, reabrir: Bo() }, ['prazo']) },
    { name: 'prazo_apagar', description: 'PRAZOS da NOVA: apaga um prazo. Peça confirmação (confirmado=true).', parameters: O({ prazo: praz, confirmado: Bo() }, ['prazo']) },
    { name: 'prazo_etapas', description: 'PRAZOS da NOVA: etapas de um prazo ("adiciona a etapa testes ao prazo do sistema", "terminei a etapa API"). acao: adicionar, marcar, desmarcar, remover, renomear; etapa = texto, número ou id.', parameters: O({ prazo: praz, acao: St(), texto: St(), etapa: St(), etapas: { type: 'ARRAY', items: { type: 'STRING' } } }, ['prazo']) });
  if (typeof ACTION_LABEL !== 'undefined') Object.assign(ACTION_LABEL, { abrir_agenda: 'Abrindo a agenda', agenda_criar: 'Marcando na agenda', agenda_atualizar: 'Mudando o compromisso', agenda_apagar: 'Apagando compromisso', agenda_concluir: 'Marcando como feito', agenda_ver: 'Vendo a agenda', agenda_proximos: 'Vendo o que vem aí', agenda_livre: 'Procurando horário livre', agenda_config: 'Ajustando os avisos', prazo_criar: 'Anotando o prazo', prazo_atualizar: 'Mudando o prazo', prazo_listar: 'Vendo os prazos', prazo_concluir: 'Concluindo o prazo', prazo_apagar: 'Apagando o prazo', prazo_etapas: 'Mexendo nas etapas' });

  // a IA precisa saber que dia é hoje (para "sexta", "amanhã", "dia 20") e qual ferramenta usar
  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function (...a) {
      let s = _b.apply(this, a); const h = new Date();
      s += ` AGENDA/PRAZOS DA NOVA (hoje é ${DIASL[h.getDay()]}, ${iso(h)}, ${pad(h.getHours())}:${pad(h.getMinutes())}): compromisso COM horário ("marca/agenda/tenho dentista amanhã 15h") → agenda_criar; "o que tenho amanhã/semana" → agenda_ver; "tenho horário livre?" → agenda_livre; algo a entregar ATÉ uma data ("tenho que entregar X até sexta", "prazo de Y") → prazo_criar (ofereça etapas); "terminei/entreguei X" → prazo_concluir; "abre minha agenda" → abrir_agenda. Converta datas para AAAA-MM-DD e horas para HH:MM. Se faltar o dia ou a hora, pergunte (não invente). Para apagar, peça confirmação. Tarefa sem horário → criar_tarefa; lembrete simples → criar_lembrete.`;
      return s;
    };
  }
})();
