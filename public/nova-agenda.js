/* NOVA — AGENDA: aba completa com compromissos (dia, semana, mês), prazos com etapas e avisos. Servidor: src/agenda.js.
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
  const brd = s => (s ? s.split('-').reverse().join('/') : '');
  const emMin = h => { const m = String(h || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], DIASL = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const CATS = { trabalho: ['Trabalho', '#4da3ff'], pessoal: ['Pessoal', '#b58cff'], saude: ['Saúde', '#3ddc97'], estudo: ['Estudo', '#ffc857'], financeiro: ['Financeiro', '#ff8a5c'], casa: ['Casa', '#5ce0e0'], outro: ['Outro', '#9aa7bd'], google: ['Google Agenda', '#7c8aa6'] };
  const cor = c => (CATS[c] || CATS.outro)[1];
  const H = 48;   // altura de uma hora na grade
  const SIT = { atrasado: ['ATRASADO', 'var(--sem-erro)'], hoje: ['HOJE', 'var(--sem-aviso)'], urgente: ['URGENTE', 'var(--sem-aviso)'], semana: ['ESTA SEMANA', 'var(--id-destaque)'], folga: ['COM FOLGA', 'rgba(255,255,255,.45)'], concluido: ['CONCLUÍDO', 'var(--ok)'] };
  const diasTxt = p => p.situacao === 'concluido' ? 'concluído' : p.dias_restantes < 0 ? `há ${-p.dias_restantes} dia${p.dias_restantes === -1 ? '' : 's'}` : p.dias_restantes === 0 ? 'hoje' + (p.hora ? ' às ' + p.hora : '') : p.dias_restantes === 1 ? 'amanhã' : `em ${p.dias_restantes} dias`;

  /* ---------------- estilo ---------------- */
  const css = document.createElement('style');
  css.textContent = `
  #agdC{position:fixed;inset:0;z-index:95;display:none;color:#e6eefb;font-family:Inter,system-ui,sans-serif;
    background:radial-gradient(ellipse 70% 60% at 30% 20%,rgba(var(--id-rgb),.10),transparent 60%),radial-gradient(ellipse at 50% 40%,#0a1424,#03060d 75%);
    grid-template-rows:auto minmax(0,1fr);gap:10px;padding:12px 14px;overflow:hidden}
  #agdC.on{display:grid;animation:agdEntra .35s ease} @keyframes agdEntra{from{opacity:0;transform:scale(1.01)}}
  #agdC ::-webkit-scrollbar{width:6px;height:6px} #agdC ::-webkit-scrollbar-thumb{background:rgba(var(--id-rgb),.3);border-radius:6px}
  #agdC .v{background:linear-gradient(160deg,rgba(255,255,255,.045),rgba(255,255,255,.012));border:1px solid rgba(var(--id-clara-rgb),.16);border-radius:14px;backdrop-filter:blur(10px)}
  #agdC button.ab{background:rgba(var(--id-rgb),.08);color:inherit;border:1px solid rgba(var(--id-clara-rgb),.25);border-radius:8px;padding:5px 11px;font-size:12px;cursor:pointer;font-family:inherit}
  #agdC button.ab:hover{background:rgba(var(--id-rgb),.2);border-color:var(--id-destaque)} #agdC button.ab.on{background:rgba(var(--id-rgb),.3);border-color:var(--id-destaque)}
  #agdC button.ab.pri{background:rgba(var(--id-rgb),.32);border-color:var(--id-destaque);font-weight:600} #agdC button.ab.perigo{border-color:var(--sem-erro);color:var(--sem-erro)} #agdC button.ab.perigo.arma{background:var(--sem-erro);color:#fff}
  #agdC input,#agdC select,#agdC textarea{background:rgba(0,0,0,.35);color:inherit;border:1px solid rgba(var(--id-clara-rgb),.22);border-radius:8px;padding:6px 8px;font-size:12.5px;font-family:inherit;min-width:0;color-scheme:dark}
  #agdC textarea{resize:vertical;min-height:54px}
  .agd-top{display:flex;align-items:center;gap:10px;padding:9px 14px;flex-wrap:wrap}
  .agd-top b.t{font-family:Orbitron,Inter;letter-spacing:.2em;font-size:13px;color:var(--id-destaque)}
  .agd-nav{display:flex;gap:4px;align-items:center} .agd-rot{font-size:15px;font-weight:600;min-width:190px} .agd-rot::first-letter{text-transform:uppercase}
  .agd-kpis{display:flex;gap:6px;flex:1;flex-wrap:wrap;justify-content:flex-end}
  .agd-kpi{padding:4px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.07);background:rgba(0,0,0,.25);min-width:64px;cursor:pointer}
  .agd-kpi b{display:block;font-family:Orbitron,Inter;font-size:16px;line-height:1.1} .agd-kpi small{font-size:9px;letter-spacing:.1em;opacity:.6;text-transform:uppercase}
  .agd-kpi.alerta b{color:var(--sem-erro)}
  .agd-meio{display:grid;grid-template-columns:262px minmax(0,1fr) 344px;gap:10px;min-height:0}
  .agd-lado,.agd-dir{padding:11px;display:flex;flex-direction:column;gap:9px;overflow:auto;min-height:0} .agd-lado>*,.agd-dir>*{flex:none}
  .agd-lado h5,.agd-dir h5{margin:4px 2px 0;font-size:9.5px;letter-spacing:.18em;opacity:.55;font-weight:500;text-transform:uppercase}
  .agd-mini{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;font-size:11px;text-align:center}
  .agd-mini .h{opacity:.45;font-size:9.5px;padding:2px 0} .agd-mini .d{padding:5px 0;border-radius:7px;cursor:pointer;position:relative} .agd-mini .d:hover{background:rgba(var(--id-rgb),.15)}
  .agd-mini .d.fora{opacity:.35} .agd-mini .d.hoje{border:1px solid var(--id-destaque)} .agd-mini .d.sel{background:rgba(var(--id-rgb),.35)}
  .agd-mini .d i{position:absolute;left:50%;bottom:1px;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:var(--id-destaque)} .agd-mini .d i.p{background:var(--sem-aviso);margin-left:2px}
  .agd-mininav{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:600} .agd-mininav span::first-letter{text-transform:uppercase}
  .agd-pz{border:1px solid rgba(255,255,255,.07);border-left:3px solid var(--k);border-radius:9px;padding:6px 9px;background:rgba(0,0,0,.22);cursor:pointer;display:grid;grid-template-columns:minmax(0,1fr);gap:3px;min-width:0}
  .agd-pz:hover{background:rgba(var(--id-rgb),.1)} .agd-pz .l1{display:flex;justify-content:space-between;gap:6px;font-size:12px} .agd-pz .l1 span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0} .agd-pz .l1 em{flex:none}
  .agd-pz .l1 em{font-style:normal;font-size:10px;white-space:nowrap;color:var(--k)} .agd-pz small{font-size:10.5px;opacity:.6}
  .agd-bar{height:4px;border-radius:3px;background:rgba(255,255,255,.1);overflow:hidden} .agd-bar i{display:block;height:100%;background:var(--id-destaque);border-radius:3px}
  .agd-leg{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:10.5px;opacity:.75} .agd-leg span::before{content:"";display:inline-block;width:8px;height:8px;border-radius:2px;background:var(--k);margin-right:5px}
  .agd-centro{display:flex;flex-direction:column;min-height:0;overflow:hidden}
  .agd-cab{display:grid;border-bottom:1px solid rgba(255,255,255,.08);flex:none}
  .agd-cab .c{padding:6px 6px 4px;text-align:center;border-left:1px solid rgba(255,255,255,.05);min-width:0;cursor:pointer} .agd-cab .c:first-child{border-left:none}
  .agd-cab .c small{display:block;font-size:10px;letter-spacing:.14em;opacity:.55;text-transform:uppercase} .agd-cab .c b{font-size:17px;font-weight:600}
  .agd-cab .c.hoje b{background:var(--id-destaque);color:#04101c;border-radius:50%;display:inline-block;width:28px;line-height:28px}
  .agd-dt{display:grid;gap:2px;padding:2px 3px 4px;border-bottom:1px solid rgba(255,255,255,.08);flex:none;max-height:92px;overflow:auto}
  .agd-chip{font-size:11px;padding:2px 7px;border-radius:6px;border-left:3px solid var(--k);background:color-mix(in srgb,var(--k) 20%,transparent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
  .agd-chip:hover{background:color-mix(in srgb,var(--k) 40%,transparent)} .agd-chip.pz{border-left-color:var(--sem-aviso);background:rgba(255,181,71,.12)} .agd-chip.feito{opacity:.5;text-decoration:line-through} .agd-chip.g{border-left-style:dashed}
  .agd-corpo{flex:1;overflow:auto;position:relative;min-height:0} .agd-grade{display:grid;position:relative}
  .agd-hrs{position:relative} .agd-hrs span{position:absolute;right:6px;font-size:10px;opacity:.5;transform:translateY(-50%)}
  .agd-col{position:relative;border-left:1px solid rgba(255,255,255,.06);cursor:cell;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px);background-size:100% ${H}px}
  .agd-col.hoje{background-color:rgba(var(--id-rgb),.05)}
  .agd-ev{position:absolute;border-radius:7px;border-left:3px solid var(--k);background:color-mix(in srgb,var(--k) 26%,rgba(8,16,30,.85));padding:2px 6px;font-size:11px;line-height:1.25;overflow:hidden;cursor:pointer;box-shadow:0 1px 6px rgba(0,0,0,.35)}
  .agd-ev:hover{z-index:5;background:color-mix(in srgb,var(--k) 42%,rgba(8,16,30,.9))} .agd-ev.sel{outline:2px solid var(--id-destaque);z-index:6} .agd-ev b{font-weight:600} .agd-ev small{display:block;opacity:.7;font-size:10px}
  .agd-ev.g{border-left-style:dashed;background:color-mix(in srgb,var(--k) 14%,rgba(8,16,30,.8))} .agd-ev.feito{opacity:.45} .agd-ev.feito b{text-decoration:line-through}
  .agd-agora{position:absolute;left:0;right:0;height:0;border-top:2px solid var(--sem-erro);z-index:4;pointer-events:none} .agd-agora::before{content:"";position:absolute;left:-4px;top:-5px;width:8px;height:8px;border-radius:50%;background:var(--sem-erro)}
  .agd-mes{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));flex:1;min-height:0;grid-auto-rows:1fr} .agd-mes .h{padding:5px;text-align:center;font-size:10px;letter-spacing:.14em;opacity:.55;text-transform:uppercase;grid-auto-rows:auto}
  .agd-cel{border-top:1px solid rgba(255,255,255,.06);border-left:1px solid rgba(255,255,255,.05);padding:3px 4px;display:flex;flex-direction:column;gap:2px;min-width:0;min-height:0;overflow:hidden;cursor:cell}
  .agd-cel:hover{background:rgba(var(--id-rgb),.06)} .agd-cel.fora{opacity:.4} .agd-cel.hoje .n{background:var(--id-destaque);color:#04101c;border-radius:50%;width:22px;line-height:22px;text-align:center} .agd-cel.sel{background:rgba(var(--id-rgb),.12)}
  .agd-cel .n{font-size:11.5px;font-weight:600;align-self:flex-start} .agd-cel .mais{font-size:10px;opacity:.65;padding-left:4px}
  .agd-prazos{overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px;min-height:0}
  .agd-abas{display:flex;gap:6px;flex-wrap:wrap;align-items:center} .agd-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:10px}
  .agd-card{border:1px solid rgba(255,255,255,.08);border-top:3px solid var(--k);border-radius:12px;padding:10px 12px;background:rgba(0,0,0,.25);display:grid;gap:6px;cursor:pointer;min-width:0}
  .agd-card:hover{background:rgba(var(--id-rgb),.09)} .agd-card.sel{outline:2px solid var(--id-destaque)} .agd-card h4{margin:0;font-size:13.5px;line-height:1.3}
  .agd-card .m{display:flex;justify-content:space-between;gap:8px;font-size:11.5px;opacity:.8} .agd-card .pill{font-size:9.5px;letter-spacing:.1em;padding:1px 8px;border-radius:999px;border:1px solid var(--k);color:var(--k);white-space:nowrap}
  .agd-vazio{font-size:12.5px;opacity:.6;padding:16px;line-height:1.6}
  .agd-dir h3{margin:0;font-size:15px;line-height:1.35} .agd-grade2{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:12.5px} .agd-grade2 span:nth-child(odd){opacity:.55}
  .agd-lin{display:flex;gap:6px;flex-wrap:wrap;align-items:center} .agd-nota{font-size:11.5px;opacity:.7;line-height:1.5} .agd-txt{white-space:pre-wrap;font-size:12.5px;line-height:1.5;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.06);border-radius:10px;padding:8px 10px}
  .agd-form{display:grid;gap:8px} .agd-form label{display:grid;gap:3px;font-size:10.5px;letter-spacing:.1em;opacity:.9;text-transform:uppercase} .agd-form label>span{opacity:.6}
  .agd-form .lin2{display:grid;grid-template-columns:1fr 1fr;gap:8px} .agd-form .ck{display:flex;align-items:center;gap:7px;font-size:12px;text-transform:none;letter-spacing:0;opacity:.9;grid-template-columns:none}
  .agd-form .dsem{display:flex;gap:4px;flex-wrap:wrap} .agd-form .dsem label{display:inline-flex;align-items:center;gap:3px;padding:3px 8px;border:1px solid rgba(var(--id-clara-rgb),.25);border-radius:999px;font-size:11px;letter-spacing:0;text-transform:none;opacity:1;cursor:pointer}
  .agd-form .dsem label:has(input:checked){background:rgba(var(--id-rgb),.3);border-color:var(--id-destaque)}
  .agd-et{display:flex;align-items:center;gap:7px;padding:4px 2px;font-size:12.5px;border-bottom:1px solid rgba(255,255,255,.05)} .agd-et.f span{opacity:.5;text-decoration:line-through} .agd-et span{flex:1;min-width:0;overflow-wrap:anywhere}
  .agd-et button{background:none;border:none;color:inherit;opacity:.45;cursor:pointer;font-size:14px;padding:0 4px} .agd-et button:hover{opacity:1;color:var(--sem-erro)}
  .agd-conf{border:1px solid var(--sem-aviso);border-radius:10px;padding:7px 10px;font-size:12px;background:rgba(255,181,71,.08)} .agd-erro{border:1px solid var(--sem-erro);border-radius:10px;padding:7px 10px;font-size:12px;background:rgba(255,77,109,.08)}
  @media (max-width:1250px){ .agd-meio{grid-template-columns:minmax(0,1fr) 330px} .agd-lado{display:none} }
  @media (max-width:900px){ .agd-meio{grid-template-columns:1fr;overflow:auto} #agdC{overflow:auto} }`;
  document.head.append(css);

  const raiz = document.createElement('div'); raiz.id = 'agdC';
  raiz.innerHTML = `
    <div class="agd-top v"><b class="t">📅 AGENDA</b>
      <div class="agd-nav"><button class="ab" id="agdAnt" title="Anterior">‹</button><button class="ab" id="agdHoje">Hoje</button><button class="ab" id="agdProx" title="Próximo">›</button></div>
      <div class="agd-rot" id="agdRot"></div>
      <div class="agd-nav" id="agdVistas"><button class="ab" data-v="dia">Dia</button><button class="ab" data-v="semana">Semana</button><button class="ab" data-v="mes">Mês</button><button class="ab" data-v="prazos">⏳ Prazos</button></div>
      <div class="agd-kpis" id="agdKpis"></div>
      <button class="ab pri" id="agdNovoC">＋ Compromisso</button><button class="ab pri" id="agdNovoP">＋ Prazo</button>
      <button class="ab" id="agdCfg" title="Avisos e expediente">⚙</button><button class="ab" id="agdX" title="Fechar (Esc)">✕</button></div>
    <div class="agd-meio"><aside class="agd-lado v" id="agdLado"></aside><section class="agd-centro v" id="agdCentro"></section><aside class="agd-dir v" id="agdDir"></aside></div>`;
  document.body.append(raiz);

  /* ---------------- estado ---------------- */
  const S = { aberto: false, vista: 'semana', ref: iso(new Date()), dados: null, painel: { t: 'dia' }, filtroP: 'abertos', t: 0, erro: '' };
  const hojeIso = () => iso(new Date());
  const inicioSemana = s => { const d = doIso(s); return soma(s, -((d.getDay() + 6) % 7)); };   // segunda
  function janela() {
    if (S.vista === 'dia') return [S.ref, S.ref];
    if (S.vista === 'semana') { const a = inicioSemana(S.ref); return [a, soma(a, 6)]; }
    const d = doIso(S.ref), p = iso(new Date(d.getFullYear(), d.getMonth(), 1, 12)), a = inicioSemana(p), fim = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
    return [a, soma(inicioSemana(fim), 6)];
  }
  async function carregar(silencioso) {
    let [de, ate] = janela();
    // o painel esquerdo (mini calendário) também precisa do mês inteiro
    const d = doIso(S.ref), m1 = iso(new Date(d.getFullYear(), d.getMonth(), 1, 12)), m2 = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)), a1 = inicioSemana(m1), a2 = soma(inicioSemana(m2), 6);
    if (a1 < de) de = a1; if (a2 > ate) ate = a2;
    try { S.dados = await sys('agenda_intervalo', { de, ate }); S.erro = ''; }
    catch (e) { S.erro = e.message; if (!silencioso) S.dados = S.dados || null; }
    desenha();
  }
  const dados = () => S.dados || { compromissos: [], prazos: [], hoje: hojeIso(), config: {}, categorias: [] };
  const evsDoDia = dia => dados().compromissos.filter(o => o.data === dia);
  const pzDoDia = dia => dados().prazos.filter(p => p.status !== 'concluido' && p.data === dia);
  const achaC = (id, data) => dados().compromissos.find(o => o.id === id && (!data || o.data === data)) || dados().compromissos.find(o => o.id === id);
  const achaP = id => dados().prazos.find(p => p.id === id);

  /* ---------------- desenho ---------------- */
  function rotulo() {
    const d = doIso(S.ref);
    if (S.vista === 'dia') return `${DIASL[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
    if (S.vista === 'semana') { const a = doIso(inicioSemana(S.ref)), b = doIso(soma(inicioSemana(S.ref), 6)); return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} de ${MESES[a.getMonth()]} de ${a.getFullYear()}` : `${a.getDate()} ${MESES[a.getMonth()].slice(0, 3)} – ${b.getDate()} ${MESES[b.getMonth()].slice(0, 3)} ${b.getFullYear()}`; }
    if (S.vista === 'mes') return `${MESES[d.getMonth()]} de ${d.getFullYear()}`;
    return 'Prazos e entregas';
  }
  function desenha() {
    if (!S.aberto) return;
    $('agdRot').textContent = rotulo(); $('agdAnt').style.visibility = $('agdProx').style.visibility = S.vista === 'prazos' ? 'hidden' : 'visible';
    for (const b of $('agdVistas').children) b.classList.toggle('on', b.dataset.v === S.vista);
    kpis(); lado();
    if (S.vista === 'prazos') centroPrazos(); else if (S.vista === 'mes') centroMes(); else centroGrade();
    direita();
  }
  function kpis() {
    const D = dados(), ab = D.prazos.filter(p => p.status !== 'concluido'), hoje = D.compromissos.filter(o => o.data === D.hoje && !o.feito).length, atr = ab.filter(p => p.situacao === 'atrasado').length;
    const sem = D.compromissos.filter(o => o.data >= D.hoje && o.data <= soma(D.hoje, 6) && !o.feito).length;
    $('agdKpis').innerHTML = `<div class="agd-kpi" data-k="hoje"><b>${hoje}</b><small>hoje</small></div><div class="agd-kpi" data-k="semana"><b>${sem}</b><small>7 dias</small></div>
      <div class="agd-kpi" data-k="prazos"><b>${ab.length}</b><small>prazos abertos</small></div><div class="agd-kpi ${atr ? 'alerta' : ''}" data-k="atrasados"><b>${atr}</b><small>atrasados</small></div>`;
    for (const k of $('agdKpis').children) k.onclick = () => { const t = k.dataset.k; if (t === 'hoje') irPara('dia', D.hoje); else if (t === 'semana') irPara('semana', D.hoje); else { S.filtroP = t === 'atrasados' ? 'atrasados' : 'abertos'; irPara('prazos'); } };
  }
  function lado() {
    const D = dados(), ref = doIso(S.ref), ano = ref.getFullYear(), mes = ref.getMonth();
    const primeiro = new Date(ano, mes, 1, 12), ini = inicioSemana(iso(primeiro));
    let h = `<div class="agd-mininav"><button class="ab" data-mm="-1">‹</button><span>${MESES[mes]} ${ano}</span><button class="ab" data-mm="1">›</button></div><div class="agd-mini">` + DIAS3.slice(1).concat(DIAS3[0]).map(x => `<span class="h">${x[0].toUpperCase()}</span>`).join('');
    for (let i = 0; i < 42; i++) {
      const dia = soma(ini, i), dd = doIso(dia), tem = D.compromissos.some(o => o.data === dia), pz = D.prazos.some(p => p.status !== 'concluido' && p.data === dia);
      h += `<div class="d ${dd.getMonth() !== mes ? 'fora' : ''} ${dia === D.hoje ? 'hoje' : ''} ${dia === S.ref ? 'sel' : ''}" data-d="${dia}">${dd.getDate()}${tem ? '<i></i>' : ''}${pz ? '<i class="p"></i>' : ''}</div>`;
    }
    h += '</div><h5>⏳ Prazos mais próximos</h5>';
    const ab = D.prazos.filter(p => p.status !== 'concluido').slice(0, 6);
    h += ab.length ? ab.map(p => `<div class="agd-pz" data-p="${p.id}" style="--k:${SIT[p.situacao][1]}"><div class="l1"><span>${esc(p.titulo)}</span><em>${diasTxt(p)}</em></div>${p.progresso.total ? `<div class="agd-bar"><i style="width:${p.progresso.pct}%"></i></div>` : ''}<small>${brd(p.data)}${p.hora ? ' ' + p.hora : ''}${p.prioridade === 'alta' ? ' · prioridade alta' : ''}</small></div>`).join('') : '<div class="agd-nota">Nenhum prazo aberto. Use “＋ Prazo” para anotar uma entrega.</div>';
    h += '<h5>Categorias</h5><div class="agd-leg">' + Object.entries(CATS).filter(([k]) => k !== 'google' || D.google_ligado).map(([k, v]) => `<span style="--k:${v[1]}">${v[0]}</span>`).join('') + '</div>';
    $('agdLado').innerHTML = h;
    for (const b of $('agdLado').querySelectorAll('[data-mm]')) b.onclick = () => { const d = doIso(S.ref); d.setDate(1); d.setMonth(d.getMonth() + +b.dataset.mm); S.ref = iso(d); carregar(); };
    for (const x of $('agdLado').querySelectorAll('[data-d]')) x.onclick = () => { S.ref = x.dataset.d; S.painel = { t: 'dia' }; if (S.vista === 'prazos') S.vista = 'semana'; carregar(); };
    for (const x of $('agdLado').querySelectorAll('[data-p]')) x.onclick = () => { S.painel = { t: 'p', id: x.dataset.p }; desenha(); };
  }
  const nomeEv = o => `${o.origem === 'google' ? '' : (o.repete ? '↻ ' : '')}${esc(o.titulo)}`;
  const chipC = o => `<div class="agd-chip ${o.feito ? 'feito' : ''} ${o.origem === 'google' ? 'g' : ''}" data-c="${esc(o.id)}" data-dt="${o.data}" style="--k:${cor(o.categoria)}" title="${esc(o.titulo)}">${o.hora ? o.hora + ' ' : ''}${nomeEv(o)}</div>`;
  const chipP = p => `<div class="agd-chip pz" data-p="${p.id}" title="Prazo: ${esc(p.titulo)}">⏳ ${esc(p.titulo)}${p.hora ? ' · ' + p.hora : ''}</div>`;

  function layout(evs) {   // lado a lado quando se sobrepõem
    const l = evs.map(o => { const a = emMin(o.hora) || 0; let b = emMin(o.hora_fim); if (b == null || b <= a) b = a + 60; return { o, a, b }; }).sort((x, y) => x.a - y.a || y.b - x.b);
    let grupo = [], fimGrupo = -1; const flush = () => { const cols = []; for (const e of grupo) { let c = 0; while (cols[c] != null && cols[c] > e.a) c++; cols[c] = e.b; e.col = c; } grupo.forEach(e => e.n = cols.length); grupo = []; };
    for (const e of l) { if (grupo.length && e.a >= fimGrupo) { flush(); fimGrupo = -1; } grupo.push(e); fimGrupo = Math.max(fimGrupo, e.b); }
    if (grupo.length) flush(); return l;
  }
  function centroGrade() {
    const D = dados(), dias = S.vista === 'dia' ? [S.ref] : Array.from({ length: 7 }, (_, i) => soma(inicioSemana(S.ref), i)), n = dias.length, col = `54px repeat(${n},minmax(0,1fr))`;
    let h = `<div class="agd-cab" style="grid-template-columns:${col}"><div></div>` + dias.map(d => { const dd = doIso(d); return `<div class="c ${d === D.hoje ? 'hoje' : ''}" data-d="${d}"><small>${DIAS3[dd.getDay()]}</small><b>${dd.getDate()}</b></div>`; }).join('') + '</div>';
    const temDia = dias.some(d => evsDoDia(d).some(o => o.dia_todo) || pzDoDia(d).length);
    if (temDia) h += `<div class="agd-dt" style="grid-template-columns:${col}"><div></div>` + dias.map(d => `<div style="display:grid;gap:2px;align-content:start;min-width:0">${evsDoDia(d).filter(o => o.dia_todo).map(chipC).join('')}${pzDoDia(d).map(chipP).join('')}</div>`).join('') + '</div>';
    h += `<div class="agd-corpo" id="agdCorpo"><div class="agd-grade" style="grid-template-columns:${col};height:${24 * H}px"><div class="agd-hrs">` + Array.from({ length: 24 }, (_, i) => i ? `<span style="top:${i * H}px">${pad(i)}:00</span>` : '').join('') + '</div>';
    for (const d of dias) {
      h += `<div class="agd-col ${d === D.hoje ? 'hoje' : ''}" data-col="${d}">`;
      for (const e of layout(evsDoDia(d).filter(o => !o.dia_todo))) {
        const w = 100 / e.n, top = e.a / 60 * H, alt = Math.max(20, (e.b - e.a) / 60 * H - 2), o = e.o, sel = S.painel.t === 'c' && S.painel.id === o.id && S.painel.data === o.data;
        h += `<div class="agd-ev ${o.feito ? 'feito' : ''} ${o.origem === 'google' ? 'g' : ''} ${sel ? 'sel' : ''}" data-c="${esc(o.id)}" data-dt="${o.data}" style="--k:${cor(o.categoria)};top:${top}px;height:${alt}px;left:calc(${e.col * w}% + 2px);width:calc(${w}% - 5px)"><b>${nomeEv(o)}</b>${alt > 30 ? `<small>${o.hora}${o.hora_fim ? '–' + o.hora_fim : ''}${o.local ? ' · ' + esc(o.local) : ''}</small>` : ''}</div>`;
      }
      if (d === D.hoje) { const ag = new Date(); h += `<div class="agd-agora" id="agdAgora" style="top:${(ag.getHours() * 60 + ag.getMinutes()) / 60 * H}px"></div>`; }
      h += '</div>';
    }
    h += '</div></div>';
    const rolou = $('agdCorpo') ? $('agdCorpo').scrollTop : null, manter = rolou != null && S._vistaAnt === S.vista;
    $('agdCentro').innerHTML = h;
    const agora = new Date(); $('agdCorpo').scrollTop = manter ? rolou : Math.max(0, (dias.includes(D.hoje) ? agora.getHours() + agora.getMinutes() / 60 - 2 : 7) * H);
    S._vistaAnt = S.vista;
    ligaEventos();
    for (const c of $('agdCentro').querySelectorAll('.agd-col')) c.onclick = e => {
      if (e.target !== c) return; const r = c.getBoundingClientRect(), min = Math.max(0, Math.min(23 * 60 + 45, Math.round(((e.clientY - r.top) / H * 60) / 15) * 15));
      formC({ data: c.dataset.col, hora: `${pad(Math.floor(min / 60))}:${pad(min % 60)}` });
    };
    for (const c of $('agdCentro').querySelectorAll('.agd-cab .c')) c.onclick = () => { S.ref = c.dataset.d; S.painel = { t: 'dia' }; if (S.vista === 'semana') S.vista = 'dia'; carregar(); };
  }
  function centroMes() {
    const D = dados(), ref = doIso(S.ref), mes = ref.getMonth(), ini = janela()[0];
    let h = '<div class="agd-mes" style="flex:none">' + DIAS3.slice(1).concat(DIAS3[0]).map(x => `<div class="h">${x}</div>`).join('') + '</div><div class="agd-mes">';
    const semanas = Math.ceil((1 + (doIso(janela()[1]) - doIso(ini)) / 864e5) / 7);
    for (let i = 0; i < semanas * 7; i++) {
      const dia = soma(ini, i), dd = doIso(dia), ev = evsDoDia(dia), pz = pzDoDia(dia), itens = [...ev.filter(o => o.dia_todo), ...ev.filter(o => !o.dia_todo)].map(chipC).concat(pz.map(chipP)), max = 3;
      h += `<div class="agd-cel ${dd.getMonth() !== mes ? 'fora' : ''} ${dia === D.hoje ? 'hoje' : ''} ${dia === S.ref ? 'sel' : ''}" data-cel="${dia}"><span class="n">${dd.getDate()}</span>${itens.slice(0, max).join('')}${itens.length > max ? `<span class="mais" data-d="${dia}">+${itens.length - max} mais</span>` : ''}</div>`;
    }
    $('agdCentro').innerHTML = h + '</div>'; S._vistaAnt = S.vista;
    ligaEventos();
    for (const c of $('agdCentro').querySelectorAll('.agd-cel')) { c.onclick = e => { if (e.target.closest('[data-c],[data-p]')) return; S.ref = c.dataset.cel; S.painel = { t: 'dia' }; desenha(); }; c.ondblclick = e => { if (e.target.closest('[data-c],[data-p]')) return; formC({ data: c.dataset.cel }); }; }
    for (const m of $('agdCentro').querySelectorAll('.mais')) m.onclick = e => { e.stopPropagation(); S.ref = m.dataset.d; S.vista = 'dia'; S.painel = { t: 'dia' }; carregar(); };
  }
  function ligaEventos() {
    for (const e of $('agdCentro').querySelectorAll('[data-c]')) e.onclick = ev => { ev.stopPropagation(); S.painel = { t: 'c', id: e.dataset.c, data: e.dataset.dt }; desenha(); };
    for (const e of $('agdCentro').querySelectorAll('[data-p]')) e.onclick = ev => { ev.stopPropagation(); S.painel = { t: 'p', id: e.dataset.p }; desenha(); };
  }
  function centroPrazos() {
    const D = dados(), f = S.filtroP, todos = D.prazos;
    const lista = todos.filter(p => f === 'abertos' ? p.status !== 'concluido' : f === 'atrasados' ? p.situacao === 'atrasado' : f === 'concluidos' ? p.status === 'concluido' : true);
    const cont = { abertos: todos.filter(p => p.status !== 'concluido').length, atrasados: todos.filter(p => p.situacao === 'atrasado').length, concluidos: todos.filter(p => p.status === 'concluido').length, todos: todos.length };
    let h = `<div class="agd-prazos"><div class="agd-abas">` + [['abertos', 'Abertos'], ['atrasados', 'Atrasados'], ['concluidos', 'Concluídos'], ['todos', 'Todos']].map(([k, n]) => `<button class="ab ${f === k ? 'on' : ''}" data-f="${k}">${n} (${cont[k]})</button>`).join('') + `<span style="flex:1"></span><button class="ab pri" id="agdNovoP2">＋ Novo prazo</button></div>`;
    h += lista.length ? '<div class="agd-grid">' + lista.map(p => {
      const s = SIT[p.situacao], sel = S.painel.t === 'p' && S.painel.id === p.id;
      return `<div class="agd-card ${sel ? 'sel' : ''}" data-p="${p.id}" style="--k:${s[1]}"><div class="m"><span class="pill">${s[0]}</span><span>${diasTxt(p)}</span></div><h4>${esc(p.titulo)}</h4>
        <div class="m"><span>📆 ${brd(p.data)}${p.hora ? ' às ' + p.hora : ''}</span><span style="color:${cor(p.categoria)}">${(CATS[p.categoria] || CATS.outro)[0]}</span></div>
        ${p.progresso.total ? `<div class="agd-bar"><i style="width:${p.progresso.pct}%"></i></div><div class="m"><span>${p.progresso.feitas} de ${p.progresso.total} etapas</span><span>${p.progresso.pct}%</span></div>` : ''}
        ${p.prioridade === 'alta' ? '<div class="m" style="color:var(--sem-aviso)">▲ prioridade alta</div>' : ''}</div>`;
    }).join('') + '</div>' : `<div class="agd-vazio">${f === 'abertos' ? 'Nenhum prazo aberto. Anote o que precisa entregar e até quando: eu aviso 7, 3 e 1 dia antes, no dia, e cobro se atrasar.<br>Dica: diga “anota um prazo: entregar o sistema até sexta”.' : 'Nada nesta lista.'}</div>`;
    $('agdCentro').innerHTML = h + '</div>'; S._vistaAnt = S.vista;
    for (const b of $('agdCentro').querySelectorAll('[data-f]')) b.onclick = () => { S.filtroP = b.dataset.f; desenha(); };
    for (const c of $('agdCentro').querySelectorAll('[data-p]')) c.onclick = () => { S.painel = { t: 'p', id: c.dataset.p }; desenha(); };
    $('agdNovoP2').onclick = () => formP({});
  }

  /* ---------------- painel da direita ---------------- */
  const catSel = (v) => `<select name="categoria">${Object.entries(CATS).filter(([k]) => k !== 'google').map(([k, c]) => `<option value="${k}" ${k === (v || 'outro') ? 'selected' : ''}>${c[0]}</option>`).join('')}</select>`;
  function direita() {
    const P = S.painel, el = $('agdDir');
    if (P.t === 'form-c') return formCHtml(el);
    if (P.t === 'form-p') return formPHtml(el);
    if (P.t === 'cfg') return cfgHtml(el);
    if (P.t === 'c') { const o = achaC(P.id, P.data); if (o) return detalheC(el, o); S.painel = { t: 'dia' }; }
    if (P.t === 'p') { const p = achaP(P.id); if (p) return detalheP(el, p); S.painel = { t: 'dia' }; }
    return diaHtml(el);
  }
  function diaHtml(el) {
    const D = dados(), dia = S.ref, dd = doIso(dia), ev = evsDoDia(dia), pz = pzDoDia(dia);
    let h = `<h3>${DIASL[dd.getDay()]}, ${dd.getDate()} de ${MESES[dd.getMonth()]}${dia === D.hoje ? ' · hoje' : ''}</h3><div class="agd-lin"><button class="ab pri" id="agdAddC">＋ Compromisso neste dia</button><button class="ab" id="agdAddP">＋ Prazo</button></div>`;
    h += '<h5>Compromissos</h5>' + (ev.length ? ev.map(o => `<div class="agd-pz" data-c="${esc(o.id)}" data-dt="${o.data}" style="--k:${cor(o.categoria)}"><div class="l1"><span>${nomeEv(o)}</span><em>${o.dia_todo ? 'dia todo' : o.hora + (o.hora_fim ? '–' + o.hora_fim : '')}</em></div>${o.local ? `<small>📍 ${esc(o.local)}</small>` : ''}${o.origem === 'google' ? '<small>Google Agenda</small>' : ''}</div>`).join('') : '<div class="agd-nota">Nada marcado neste dia.</div>');
    if (pz.length) h += '<h5>Prazos que vencem hoje</h5>' + pz.map(p => `<div class="agd-pz" data-p="${p.id}" style="--k:${SIT[p.situacao][1]}"><div class="l1"><span>⏳ ${esc(p.titulo)}</span><em>${p.hora || 'hoje'}</em></div></div>`).join('');
    h += `<h5>Horários livres</h5><div class="agd-nota" id="agdLivres">calculando…</div>`;
    el.innerHTML = h;
    $('agdAddC').onclick = () => formC({ data: dia }); $('agdAddP').onclick = () => formP({ data: dia });
    for (const x of el.querySelectorAll('[data-c]')) x.onclick = () => { S.painel = { t: 'c', id: x.dataset.c, data: x.dataset.dt }; desenha(); };
    for (const x of el.querySelectorAll('[data-p]')) x.onclick = () => { S.painel = { t: 'p', id: x.dataset.p }; desenha(); };
    sys('agenda_livre', { data: dia, duracao_min: 60 }).then(r => { const e = $('agdLivres'); if (e && S.ref === dia) e.innerHTML = r.livres.length ? `Com 1 h livre (${r.expediente}):<br>${r.livres.map(x => `<b>${x}</b>`).join(' · ')}` : `Sem uma hora livre no expediente (${r.expediente}).`; }).catch(() => { const e = $('agdLivres'); if (e) e.textContent = ''; });
  }
  function confirma(btn, acao) { if (btn.classList.contains('arma')) return acao(); btn.classList.add('arma'); const t = btn.textContent; btn.textContent = 'Confirmar?'; setTimeout(() => { btn.classList.remove('arma'); btn.textContent = t; }, 3500); }
  const apagou = async (fn) => { try { await fn(); S.painel = { t: 'dia' }; await carregar(); } catch (e) { erro(e.message); } };
  function erro(m) { const el = $('agdDir'); const e = document.createElement('div'); e.className = 'agd-erro'; e.textContent = '⚠ ' + m; el.prepend(e); setTimeout(() => e.remove(), 6000); }
  function detalheC(el, o) {
    const rep = { diario: 'todo dia', dias_uteis: 'dias úteis', semanal: 'toda semana', mensal: 'todo mês', anual: 'todo ano' }[o.repetir];
    const ext = o.origem !== 'local';
    let h = `<div class="agd-lin"><button class="ab" id="agdVoltar">‹ ${brd(o.data)}</button></div><h3>${o.feito ? '✔ ' : ''}${esc(o.titulo)}</h3>
      <div class="agd-grade2"><span>Quando</span><span>${DIASL[doIso(o.data).getDay()]}, ${brd(o.data)}${o.dia_todo ? ' · dia todo' : ' · ' + o.hora + (o.hora_fim ? ' às ' + o.hora_fim : '')}</span>
      ${o.local ? `<span>Local</span><span>${esc(o.local)}</span>` : ''}<span>Categoria</span><span style="color:${cor(o.categoria)}">${(CATS[o.categoria] || CATS.outro)[0]}</span>${rep ? `<span>Repete</span><span>${rep}</span>` : ''}</div>`;
    if (o.notas) h += `<div class="agd-txt">${esc(o.notas)}</div>`;
    if (ext) h += '<div class="agd-nota">Vem do Google Agenda (somente leitura aqui). Para mudar, edite no Google.</div>';
    else h += `<div class="agd-lin"><button class="ab" id="agdFeito">${o.feito ? '↩ Desfazer feito' : '✔ Feito'}</button><button class="ab" id="agdEdit">✎ Editar</button></div><div class="agd-lin"><button class="ab perigo" id="agdDel">🗑 Apagar${o.repete ? ' todas' : ''}</button>${o.repete ? '<button class="ab perigo" id="agdDel1">Só este dia</button>' : ''}</div>`;
    el.innerHTML = h; $('agdVoltar').onclick = () => { S.painel = { t: 'dia' }; S.ref = o.data; carregar(); };
    if (ext) return;
    $('agdFeito').onclick = () => apagou2(() => sys('agenda_concluir', { compromisso: o.id, data: o.data, desfazer: o.feito }));
    $('agdEdit').onclick = () => formC({ edita: o });
    $('agdDel').onclick = e => confirma(e.currentTarget, () => apagou(() => sys('agenda_apagar', { compromisso: o.id, confirmado: true })));
    if ($('agdDel1')) $('agdDel1').onclick = e => confirma(e.currentTarget, () => apagou(() => sys('agenda_apagar', { compromisso: o.id, so_este_dia: true, data: o.data })));
  }
  const apagou2 = async fn => { try { await fn(); await carregar(); } catch (e) { erro(e.message); } };
  function detalheP(el, p) {
    const s = SIT[p.situacao];
    let h = `<div class="agd-lin"><button class="ab" id="agdVoltar">‹ Voltar</button><span class="agd-chip pz" style="border-left-color:${s[1]};cursor:default">${s[0]} · ${diasTxt(p)}</span></div><h3>⏳ ${esc(p.titulo)}</h3>
      <div class="agd-grade2"><span>Prazo</span><span>${DIASL[doIso(p.data).getDay()]}, ${brd(p.data)}${p.hora ? ' às ' + p.hora : ''}</span><span>Categoria</span><span style="color:${cor(p.categoria)}">${(CATS[p.categoria] || CATS.outro)[0]}</span><span>Prioridade</span><span>${p.prioridade}</span></div>`;
    if (p.descricao) h += `<div class="agd-txt">${esc(p.descricao)}</div>`;
    h += `<h5>Etapas${p.progresso.total ? ` · ${p.progresso.feitas}/${p.progresso.total} (${p.progresso.pct}%)` : ''}</h5>${p.progresso.total ? `<div class="agd-bar"><i style="width:${p.progresso.pct}%"></i></div>` : ''}`;
    h += (p.etapas.length ? p.etapas.map((e, i) => `<div class="agd-et ${e.feito ? 'f' : ''}"><input type="checkbox" data-e="${e.id}" ${e.feito ? 'checked' : ''}><span>${esc(e.texto)}</span><button data-x="${e.id}" title="Remover">×</button></div>`).join('') : '<div class="agd-nota">Quebre o prazo em passos (ex.: modelagem, API, testes) para acompanhar o progresso.</div>');
    h += `<div class="agd-lin"><input id="agdNovaEt" placeholder="Nova etapa… (Enter)" style="flex:1"><button class="ab" id="agdAddEt">＋</button></div>`;
    h += `<div class="agd-lin"><button class="ab ${p.status === 'concluido' ? '' : 'pri'}" id="agdConc">${p.status === 'concluido' ? '↩ Reabrir' : '✔ Concluir prazo'}</button><button class="ab" id="agdEditP">✎ Editar</button><button class="ab perigo" id="agdDelP">🗑 Apagar</button></div>`;
    el.innerHTML = h; $('agdVoltar').onclick = () => { S.painel = { t: 'dia' }; desenha(); };
    for (const c of el.querySelectorAll('[data-e]')) c.onchange = () => apagou2(() => sys('prazo_etapas', { prazo: p.id, acao: c.checked ? 'marcar' : 'desmarcar', etapa: c.dataset.e }));
    for (const x of el.querySelectorAll('[data-x]')) x.onclick = () => apagou2(() => sys('prazo_etapas', { prazo: p.id, acao: 'remover', etapa: x.dataset.x }));
    const add = () => { const v = $('agdNovaEt').value.trim(); if (v) apagou2(() => sys('prazo_etapas', { prazo: p.id, acao: 'adicionar', texto: v })); };
    $('agdAddEt').onclick = add; $('agdNovaEt').onkeydown = e => { if (e.key === 'Enter') add(); };
    $('agdConc').onclick = () => apagou2(() => sys('prazo_concluir', { prazo: p.id, reabrir: p.status === 'concluido' }));
    $('agdEditP').onclick = () => formP({ edita: p });
    $('agdDelP').onclick = e => confirma(e.currentTarget, () => apagou(() => sys('prazo_apagar', { prazo: p.id, confirmado: true })));
  }

  /* ---------------- formulários ---------------- */
  function formC(o) { S.painel = { t: 'form-c', o }; desenha(); const t = $('agdDir').querySelector('[name=titulo]'); if (t) t.focus(); }
  function formP(o) { S.painel = { t: 'form-p', o }; desenha(); const t = $('agdDir').querySelector('[name=titulo]'); if (t) t.focus(); }
  const val = (f, n) => (f.elements[n] ? f.elements[n].value : '');
  function formCHtml(el) {
    const ed = S.painel.o.edita, v = ed || { data: S.painel.o.data || S.ref, hora: S.painel.o.hora || '09:00', hora_fim: '' }, dia_todo = ed ? !!ed.dia_todo : false;
    const dsem = ed && ed.repetir === 'semanal' ? (ed.dias_semana || []) : [];
    el.innerHTML = `<div class="agd-lin"><button class="ab" id="agdCancel">‹ Cancelar</button></div><h3>${ed ? 'Editar compromisso' : 'Novo compromisso'}</h3>
      <form class="agd-form" id="agdForm" autocomplete="off">
        <label>Título<input name="titulo" required maxlength="160" value="${esc(ed ? ed.titulo : '')}" placeholder="Ex.: Reunião com cliente"></label>
        <div class="lin2"><label>Dia<input type="date" name="data" required value="${v.data}"></label><label class="ck" style="align-self:end;padding-bottom:6px"><input type="checkbox" name="dia_todo" ${dia_todo ? 'checked' : ''}>Dia todo</label></div>
        <div class="lin2" id="agdHoras"><label>Início<input type="time" name="hora" value="${esc(v.hora || '')}"></label><label>Fim<input type="time" name="hora_fim" value="${esc(v.hora_fim || '')}"></label></div>
        <label>Local<input name="local" maxlength="120" value="${esc(ed ? ed.local : '')}" placeholder="Opcional"></label>
        <div class="lin2"><label>Categoria${catSel(ed ? ed.categoria : 'pessoal')}</label><label>Repetir<select name="repetir">${[['nenhum', 'Não repete'], ['diario', 'Todo dia'], ['dias_uteis', 'Dias úteis'], ['semanal', 'Toda semana'], ['mensal', 'Todo mês'], ['anual', 'Todo ano']].map(([k, n]) => `<option value="${k}" ${k === (ed ? ed.repetir : 'nenhum') ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <div id="agdRepete" style="display:none;gap:8px;grid-auto-flow:row" class="agd-form"><div class="dsem">${DIAS3.slice(1).concat(DIAS3[0]).map((n, i) => { const k = (i + 1) % 7; return `<label><input type="checkbox" name="ds" value="${k}" ${dsem.includes(k) ? 'checked' : ''}>${n}</label>`; }).join('')}</div>
          <label>Repetir até (opcional)<input type="date" name="repetir_ate" value="${esc(ed ? ed.repetir_ate : '')}"></label></div>
        <label>Avisar antes (minutos, separados por vírgula)<input name="avisar" value="${ed && ed.avisar_min ? ed.avisar_min.join(', ') : ''}" placeholder="padrão: ${esc((dados().config.avisos_min || [30, 10, 0]).join(', '))}  (0 = na hora)"></label>
        <label>Notas<textarea name="notas" maxlength="800" placeholder="Opcional">${esc(ed ? ed.notas : '')}</textarea></label>
        <div class="agd-lin"><button class="ab pri" type="submit">${ed ? 'Salvar' : 'Marcar na agenda'}</button></div></form><div id="agdAviso"></div>`;
    const f = $('agdForm'), sync = () => { $('agdHoras').style.display = f.elements.dia_todo.checked ? 'none' : 'grid'; $('agdRepete').style.display = val(f, 'repetir') === 'nenhum' ? 'none' : 'grid'; $('agdRepete').querySelector('.dsem').style.display = val(f, 'repetir') === 'semanal' ? 'flex' : 'none'; };
    f.elements.dia_todo.onchange = sync; f.elements.repetir.onchange = sync; sync();
    $('agdCancel').onclick = () => { S.painel = { t: 'dia' }; desenha(); };
    f.onsubmit = async e => {
      e.preventDefault();
      const a = { titulo: val(f, 'titulo'), data: val(f, 'data'), local: val(f, 'local'), categoria: val(f, 'categoria'), notas: val(f, 'notas'), repetir: val(f, 'repetir'), repetir_ate: val(f, 'repetir_ate') };
      if (f.elements.dia_todo.checked) { a.dia_todo = true; a.hora = ''; } else { a.hora = val(f, 'hora'); a.hora_fim = val(f, 'hora_fim'); if (!a.hora) return aviso('Diga o horário de início ou marque “Dia todo”.', true); a.dia_todo = false; if (!a.hora_fim) delete a.hora_fim; }
      if (a.repetir === 'semanal') a.dias_semana = [...f.querySelectorAll('[name=ds]:checked')].map(x => +x.value);
      const av = val(f, 'avisar').trim(); a.avisar_min = av === '' ? null : av;
      try {
        const r = ed ? await sys('agenda_atualizar', { compromisso: ed.id, ...a }) : await sys('agenda_criar', a);
        if (r.duplicado) return aviso('Esse compromisso já está na agenda.', true);
        const cf = (r.conflitos || []).length ? `Atenção: bate com ${r.conflitos.map(c => `“${c.titulo}” (${c.hora}–${c.hora_fim})`).join(', ')}.` : '';
        const id = ed ? ed.id : r.compromisso.id, data = (r.compromisso || r.atualizado).data;
        S.ref = data; S.painel = { t: 'c', id, data }; await carregar();
        if (cf) { const x = document.createElement('div'); x.className = 'agd-conf'; x.textContent = '⚠ ' + cf; $('agdDir').prepend(x); }
      } catch (er) { aviso(er.message, true); }
    };
    function aviso(m) { $('agdAviso').innerHTML = `<div class="agd-erro">⚠ ${esc(m)}</div>`; }
  }
  function formPHtml(el) {
    const ed = S.painel.o.edita, v = ed || { data: S.painel.o.data || soma(S.ref > hojeIso() ? S.ref : hojeIso(), 7), prioridade: 'normal', categoria: 'trabalho' };
    el.innerHTML = `<div class="agd-lin"><button class="ab" id="agdCancel">‹ Cancelar</button></div><h3>${ed ? 'Editar prazo' : 'Novo prazo'}</h3>
      <form class="agd-form" id="agdForm" autocomplete="off">
        <label>O que precisa entregar<input name="titulo" required maxlength="160" value="${esc(ed ? ed.titulo : '')}" placeholder="Ex.: Entregar o sistema multiempresa"></label>
        <div class="lin2"><label>Até o dia<input type="date" name="data" required value="${v.data}"></label><label>Hora (opcional)<input type="time" name="hora" value="${esc(ed ? ed.hora : '')}"></label></div>
        <div class="lin2"><label>Prioridade<select name="prioridade">${['baixa', 'normal', 'alta'].map(k => `<option value="${k}" ${k === v.prioridade ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}</select></label><label>Categoria${catSel(ed ? ed.categoria : 'trabalho')}</label></div>
        <label>Descrição<textarea name="descricao" maxlength="800" placeholder="Opcional">${esc(ed ? ed.descricao : '')}</textarea></label>
        ${ed ? '' : '<label>Etapas (uma por linha, opcional)<textarea name="etapas" placeholder="Modelagem&#10;API&#10;Tela de login&#10;Dockerfile"></textarea></label>'}
        <label>Avisar quantos dias antes<input name="avisos" placeholder="padrão: ${esc((dados().config.prazo_dias || [7, 3, 1, 0]).join(', '))}  (0 = no dia)"></label>
        <div class="agd-lin"><button class="ab pri" type="submit">${ed ? 'Salvar' : 'Anotar prazo'}</button></div></form><div id="agdAviso"></div>`;
    $('agdCancel').onclick = () => { S.painel = ed ? { t: 'p', id: ed.id } : { t: 'dia' }; desenha(); };
    $('agdForm').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      const a = { titulo: val(f, 'titulo'), data: val(f, 'data'), hora: val(f, 'hora'), prioridade: val(f, 'prioridade'), categoria: val(f, 'categoria'), descricao: val(f, 'descricao') };
      const av = val(f, 'avisos').trim(); a.avisos_dias = av === '' ? null : av;
      if (!ed) a.etapas = val(f, 'etapas').split('\n').map(x => x.trim()).filter(Boolean);
      try {
        const r = ed ? await sys('prazo_atualizar', { prazo: ed.id, ...a }) : await sys('prazo_criar', a);
        if (r.duplicado) return ($('agdAviso').innerHTML = '<div class="agd-erro">⚠ Esse prazo já está anotado.</div>');
        const id = (r.prazo || r.atualizado).id; S.painel = { t: 'p', id }; await carregar();
        if (r.aviso_passado) { const x = document.createElement('div'); x.className = 'agd-conf'; x.textContent = '⚠ ' + r.aviso_passado; $('agdDir').prepend(x); }
      } catch (er) { $('agdAviso').innerHTML = `<div class="agd-erro">⚠ ${esc(er.message)}</div>`; }
    };
  }
  function cfgHtml(el) {
    const C = dados().config;
    el.innerHTML = `<div class="agd-lin"><button class="ab" id="agdCancel">‹ Voltar</button></div><h3>⚙ Avisos da agenda</h3>
      <form class="agd-form" id="agdForm" autocomplete="off">
        <label>Compromissos: avisar (minutos antes)<input name="avisos_min" value="${esc((C.avisos_min || []).join(', '))}"><span class="agd-nota" style="text-transform:none;letter-spacing:0">0 = na hora. Pode ser mudado em cada compromisso.</span></label>
        <label>Prazos: avisar (dias antes)<input name="prazo_dias" value="${esc((C.prazo_dias || []).join(', '))}"></label>
        <div class="lin2"><label>Hora do aviso diário<input type="time" name="hora_aviso" value="${esc(C.hora_aviso || '09:00')}"></label><label>Prazo com hora: avisar (h antes)<input type="number" name="prazo_horas_antes" min="0" max="48" value="${C.prazo_horas_antes == null ? 2 : C.prazo_horas_antes}"></label></div>
        <div class="lin2"><label>Expediente (início)<input type="time" name="expediente_inicio" value="${esc((C.expediente || ['08:00'])[0])}"></label><label>Expediente (fim)<input type="time" name="expediente_fim" value="${esc((C.expediente || [0, '18:00'])[1])}"></label></div>
        <label class="ck"><input type="checkbox" name="telegram" ${C.telegram !== false ? 'checked' : ''}>Também avisar no Telegram (se configurado)</label>
        <div class="agd-nota">Os avisos falam em voz alta, aparecem na tela e continuam funcionando com esta janela fechada. Prazos atrasados são lembrados todo dia, até 14 dias.</div>
        <div class="agd-lin"><button class="ab pri" type="submit">Salvar</button></div></form><div id="agdAviso"></div>`;
    $('agdCancel').onclick = () => { S.painel = { t: 'dia' }; desenha(); };
    $('agdForm').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await sys('agenda_config', { avisos_min: val(f, 'avisos_min'), prazo_dias: val(f, 'prazo_dias'), hora_aviso: val(f, 'hora_aviso'), prazo_horas_antes: +val(f, 'prazo_horas_antes'), expediente_inicio: val(f, 'expediente_inicio'), expediente_fim: val(f, 'expediente_fim'), telegram: f.elements.telegram.checked }); S.painel = { t: 'dia' }; await carregar(); } catch (er) { $('agdAviso').innerHTML = `<div class="agd-erro">⚠ ${esc(er.message)}</div>`; } };
  }

  /* ---------------- abrir / fechar / navegação ---------------- */
  function irPara(vista, dia) { S.vista = vista; if (dia) S.ref = dia; S.painel = { t: 'dia' }; carregar(); }
  function abrir(o) {
    for (const el of document.querySelectorAll('.side.open')) if (el.id !== 'drawer') el.classList.remove('open');
    for (const n of ['novaCentral', 'novaAgentes', 'novaComunicacoes']) if (window[n] && window[n].aberta) try { window[n].fechar(); } catch (_) {}
    S.aberto = true; window.__centralAberta = true; raiz.classList.add('on');
    if (o && o.vista) S.vista = o.vista; if (o && o.data) S.ref = o.data; if (o && o.filtro) S.filtroP = o.filtro; S.painel = { t: 'dia' };
    if (o && o.novo === 'compromisso') S.painel = { t: 'form-c', o: { data: S.ref } }; if (o && o.novo === 'prazo') S.painel = { t: 'form-p', o: {} };
    carregar(); clearInterval(S.t); S.t = setInterval(() => { if (S.aberto && !/form|cfg/.test(S.painel.t) && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) carregar(true); }, 20000);
  }
  function fechar() { S.aberto = false; window.__centralAberta = false; raiz.classList.remove('on'); clearInterval(S.t); }
  const passo = d => { const n = d; if (S.vista === 'dia') S.ref = soma(S.ref, n); else if (S.vista === 'semana') S.ref = soma(S.ref, 7 * n); else if (S.vista === 'mes') { const x = doIso(S.ref); x.setDate(1); x.setMonth(x.getMonth() + n); S.ref = iso(x); } else return; carregar(); };
  $('agdAnt').onclick = () => passo(-1); $('agdProx').onclick = () => passo(1); $('agdHoje').onclick = () => { S.ref = hojeIso(); S.painel = { t: 'dia' }; carregar(); };
  for (const b of $('agdVistas').children) b.onclick = () => irPara(b.dataset.v);
  $('agdNovoC').onclick = () => formC({ data: S.ref }); $('agdNovoP').onclick = () => formP({}); $('agdCfg').onclick = () => { S.painel = { t: 'cfg' }; desenha(); }; $('agdX').onclick = fechar;
  addEventListener('keydown', e => { if (!S.aberto || e.key !== 'Escape') return; if (/form|cfg/.test(S.painel.t)) { S.painel = { t: 'dia' }; desenha(); } else fechar(); });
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
