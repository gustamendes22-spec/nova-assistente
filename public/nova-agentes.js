/* NOVA — CENTRAL DOS ESPECIALISTAS: tela no estilo da Central de Controle, só para os especialistas.
   Mostra quem está trabalhando agora (com o passo da pesquisa), a agenda, os relatórios e os erros.
   Só lê o que o servidor já guarda (src/especialistas.js); as ações são as mesmas do painel antigo
   (executar, pausar/retomar, pesquisa profunda), com um clique de confirmação. */
(function () {
  if (typeof sysCall !== 'function') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const hm = iso => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  const dia = iso => { if (!iso) return ''; const d = new Date(iso), h = new Date(); const ontem = new Date(Date.now() - 864e5);
    return d.toDateString() === h.toDateString() ? 'hoje ' + hm(iso) : d.toDateString() === ontem.toDateString() ? 'ontem ' + hm(iso) : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + hm(iso); };
  const dur = ms => { ms = Math.max(0, ms | 0); const s = Math.round(ms / 1000); return s < 60 ? s + 's' : Math.floor(s / 60) + 'min ' + String(s % 60).padStart(2, '0') + 's'; };
  const nomeE = e => (window.__novaApelidos && window.__novaApelidos['esp:' + e.arquivo]) || e.nome;

  // estado de cada especialista → cor e rótulo
  function estado(e) {
    if (e.trabalhando) return { k: 'trab', cor: 'var(--id-destaque)', rot: 'TRABALHANDO' };
    if (e.pausado) return { k: 'pausa', cor: 'var(--sem-neutro)', rot: 'PAUSADO' };
    if (e.ultima && e.ultima.ok === false) return { k: 'erro', cor: 'var(--sem-erro)', rot: 'ÚLTIMA FALHOU' };
    if (e.ultima) return { k: 'ok', cor: 'var(--sem-sucesso)', rot: e.agenda ? 'AGENDADO' : 'PRONTO' };
    return { k: 'novo', cor: 'var(--sem-info)', rot: e.agenda ? 'AGENDADO' : 'NUNCA RODOU' };
  }

  const css = document.createElement('style');
  css.textContent = `
  #escC{position:fixed;inset:0;z-index:95;display:none;color:#e6eefb;font-family:Inter,system-ui,sans-serif;
    background:radial-gradient(ellipse 70% 60% at 40% 42%,rgba(var(--id-rgb),.10),transparent 60%),radial-gradient(ellipse at 50% 40%,#0a1424,#03060d 75%);
    grid-template-rows:auto minmax(0,1fr) minmax(170px,32vh);gap:10px;padding:12px 14px;overflow:hidden}
  #escC.on{display:grid;animation:escEntra .45s ease} @keyframes escEntra{from{opacity:0;transform:scale(1.015)}}
  #escC ::-webkit-scrollbar{width:6px} #escC ::-webkit-scrollbar-thumb{background:rgba(var(--id-rgb),.3);border-radius:6px}
  #escC .v{background:linear-gradient(160deg,rgba(255,255,255,.045),rgba(255,255,255,.012));border:1px solid rgba(var(--id-clara-rgb),.16);border-radius:14px;backdrop-filter:blur(10px);box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 10px 30px rgba(0,0,0,.35)}
  #escC button.cb{background:rgba(var(--id-rgb),.08);color:inherit;border:1px solid rgba(var(--id-clara-rgb),.25);border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer}
  #escC button.cb:hover{background:rgba(var(--id-rgb),.2);border-color:var(--id-destaque)} #escC button.cb.conf{background:rgba(var(--id-rgb),.3);border-color:var(--id-destaque)}
  #escC button.cb:disabled{opacity:.4;cursor:not-allowed}
  .esc-top{display:flex;align-items:center;gap:14px;padding:9px 14px;flex-wrap:wrap}
  .esc-marca{display:flex;align-items:center;gap:10px;min-width:240px}
  .esc-logo{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-size:17px;border:1px solid var(--id-borda);box-shadow:0 0 18px rgba(var(--id-rgb),.35)}
  .esc-marca b{font-family:Orbitron,Inter;letter-spacing:.2em;font-size:13px;color:var(--id-destaque);display:block}
  .esc-marca small{font-size:10.5px;letter-spacing:.14em;opacity:.75}
  .esc-kpis{display:flex;gap:6px;flex:1;flex-wrap:wrap}
  .esc-kpi{padding:5px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.07);background:rgba(0,0,0,.25);min-width:78px}
  .esc-kpi b{display:block;font-family:Orbitron,Inter;font-size:17px;line-height:1.1} .esc-kpi small{font-size:9.5px;letter-spacing:.12em;opacity:.6;text-transform:uppercase}
  .esc-meio{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,370px);gap:10px;min-height:0}
  .esc-palco{position:relative;min-height:0;overflow:hidden}
  .esc-palco svg{position:absolute;inset:0;width:100%;height:100%}
  .esc-palco svg line{stroke:rgba(var(--id-clara-rgb),.16);stroke-width:1.2}
  .esc-palco svg line.trab{stroke:var(--id-destaque);stroke-width:2;stroke-dasharray:6 8;animation:escFlui 1s linear infinite} @keyframes escFlui{to{stroke-dashoffset:-14}}
  .esc-nucleo{position:absolute;transform:translate(-50%,-50%);width:120px;height:120px;border-radius:50%;display:grid;place-items:center;text-align:center;
    background:radial-gradient(circle at 40% 35%,rgba(var(--id-rgb),.45),rgba(0,0,0,.7) 70%);border:1.5px solid var(--id-destaque);box-shadow:0 0 40px rgba(var(--id-rgb),.45),inset 0 0 30px rgba(var(--id-rgb),.35)}
  .esc-nucleo b{font-family:Orbitron,Inter;letter-spacing:.3em;font-size:13px;color:var(--id-brilho)} .esc-nucleo small{display:block;font-size:10px;opacity:.8;margin-top:3px}
  .esc-nucleo.vivo{animation:escRespira 2.4s ease-in-out infinite} @keyframes escRespira{50%{box-shadow:0 0 70px rgba(var(--id-rgb),.7),inset 0 0 40px rgba(var(--id-rgb),.5)}}
  .esc-no{position:absolute;transform:translate(-50%,-50%);width:168px;display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;cursor:pointer}
  .esc-no:hover{filter:brightness(1.25)}
  .esc-orbe{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;font-size:24px;position:relative;
    background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.18),rgba(0,0,0,.55) 70%);border:1.5px solid var(--c);box-shadow:0 0 14px color-mix(in srgb,var(--c) 45%,transparent)}
  .esc-no.trab .esc-orbe{animation:escPulsa 1.3s ease-in-out infinite} @keyframes escPulsa{50%{box-shadow:0 0 30px var(--c);transform:scale(1.06)}}
  .esc-no.pausa .esc-orbe{filter:grayscale(.85);opacity:.55}
  .esc-no b{font-size:12.5px;max-width:168px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .esc-no em{font-style:normal;font-size:9.5px;letter-spacing:.12em;color:var(--c)}
  .esc-no small{font-size:10px;opacity:.65;max-width:168px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .esc-barra{width:120px;height:4px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden} .esc-barra i{display:block;height:100%;background:var(--id-progresso,var(--id-destaque));transition:width .6s}
  .esc-faixa{position:absolute;left:12px;right:12px;bottom:10px;font-size:12px;padding:7px 12px;border-radius:10px;border:1px solid var(--id-destaque);background:rgba(0,0,0,.55);display:none}
  .esc-faixa.on{display:block} .esc-faixa i{font-style:normal;color:var(--id-destaque)}
  .esc-vazio{position:absolute;inset:0;display:grid;place-items:center;text-align:center;font-size:13px;opacity:.7;padding:30px;line-height:1.6}
  .esc-lado{display:flex;flex-direction:column;min-height:0;overflow:hidden}
  .esc-tit{font-size:10px;letter-spacing:.2em;opacity:.6;padding:10px 12px 4px;text-transform:uppercase}
  .esc-lista{overflow:auto;padding:6px 8px 10px;display:grid;gap:7px;align-content:start;flex:1}
  .esc-card{border:1px solid rgba(255,255,255,.07);border-left:3px solid var(--c);border-radius:10px;padding:8px 10px;background:rgba(0,0,0,.25);cursor:pointer;display:grid;gap:4px}
  .esc-card:hover{background:rgba(var(--id-rgb),.08)} .esc-card .l1{display:flex;justify-content:space-between;gap:8px;align-items:center}
  .esc-card .tt{font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .esc-card .sub{font-size:10.5px;opacity:.68;line-height:1.45}
  .esc-badge{font-size:9px;letter-spacing:.12em;padding:2px 7px;border-radius:999px;border:1px solid currentColor;white-space:nowrap;color:var(--c)}
  .esc-baixo{display:flex;flex-direction:column;min-height:0;overflow:hidden}
  .esc-abas{display:flex;gap:2px;padding:6px 6px 0;border-bottom:1px solid rgba(255,255,255,.06)}
  .esc-abas button{background:none;border:none;color:inherit;opacity:.55;font-size:11.5px;letter-spacing:.1em;padding:7px 10px;border-bottom:2px solid transparent;cursor:pointer;text-transform:uppercase}
  .esc-abas button.on{opacity:1;border-bottom-color:var(--id-destaque);color:var(--id-destaque)}
  .esc-corpo{overflow:auto;padding:6px 10px;flex:1;min-height:0}
  .esc-tab{width:100%;border-collapse:collapse;font-size:12px} .esc-tab th{text-align:left;font-size:9.5px;letter-spacing:.14em;opacity:.55;font-weight:500;padding:4px 6px;text-transform:uppercase}
  .esc-tab td{padding:5px 6px;border-top:1px solid rgba(255,255,255,.05);vertical-align:top} .esc-tab tr{cursor:pointer} .esc-tab tr:hover td{background:rgba(255,255,255,.03)}
  .esc-tab td.r{max-width:0;width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.8}
  .esc-det{position:absolute;top:12px;right:12px;bottom:12px;width:min(520px,94vw);transform:translateX(110%);transition:transform .35s cubic-bezier(.2,.8,.2,1);z-index:3;display:flex;flex-direction:column;overflow:hidden}
  .esc-det.on{transform:none} .esc-det-x{position:absolute;top:10px;right:10px;z-index:2}
  .esc-det-c{overflow:auto;padding:16px 16px 20px;display:grid;gap:12px;align-content:start}
  .esc-det h3{margin:0;font-size:15px;padding-right:36px} .esc-det h4{margin:4px 0 0;font-size:10px;letter-spacing:.2em;opacity:.6;font-weight:500;text-transform:uppercase}
  .esc-grade{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:12px} .esc-grade span:nth-child(odd){opacity:.55}
  .esc-rel{white-space:pre-wrap;font-size:12.5px;line-height:1.55;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.06);border-radius:10px;padding:10px 12px}
  .esc-linha{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .esc-nota{font-size:11.5px;opacity:.7;line-height:1.5}
  @media (max-width:1000px){ #escC{grid-template-rows:auto auto auto;overflow:auto;align-content:start} .esc-meio{grid-template-columns:1fr} .esc-palco{height:56vh} .esc-lado{max-height:50vh} .esc-baixo{min-height:260px} }
  @media (prefers-reduced-motion: reduce){ #escC *{animation:none!important;transition:none!important} }`;
  document.head.append(css);

  const raiz = document.createElement('div'); raiz.id = 'escC';
  raiz.innerHTML = `
    <div class="esc-top v">
      <div class="esc-marca"><span class="esc-logo">🧑‍🔧</span><div><b>CENTRAL DOS ESPECIALISTAS</b><small id="escGeral">carregando…</small></div></div>
      <div class="esc-kpis" id="escKpis"></div>
      <button class="cb" id="escNovo" title="Criar um especialista pela conversa">＋ Novo</button>
      <button class="cb" id="escX" title="Fechar (Esc)">✕</button>
    </div>
    <div class="esc-meio">
      <div class="esc-palco v" id="escPalco"><svg id="escSvg"></svg><div id="escNos"></div><div class="esc-faixa" id="escFaixa"></div></div>
      <aside class="esc-lado v"><div class="esc-tit">Especialistas</div><div class="esc-lista" id="escLista"></div></aside>
    </div>
    <div class="esc-baixo v"><nav class="esc-abas" id="escAbas"><button data-a="res" class="on">Relatórios e execuções</button><button data-a="ag">Agenda</button></nav><div class="esc-corpo" id="escCorpo"></div></div>
    <div class="esc-det v" id="escDet"><button class="cb esc-det-x" id="escDetX">✕</button><div class="esc-det-c" id="escDetC"></div></div>`;
  document.body.append(raiz);

  const S = { aberto: false, l: [], hist: [], aba: 'res', det: null, t: 0, conf: null };

  async function carregar() {
    try {
      const [a, b] = await Promise.all([sys('especialistas_listar'), sys('especialista_historico', { limite: 60 })]);
      S.l = a.especialistas || []; S.hist = b.execucoes || [];
    } catch (e) { $('escGeral').textContent = '⚠ ' + e.message; return; }
    render();
  }
  function render() {
    const trab = S.l.filter(e => e.trabalhando), hoje = S.l.reduce((s, e) => s + (e.hoje || 0), 0);
    const erros = S.l.filter(e => !e.trabalhando && e.ultima && e.ultima.ok === false).length, pausados = S.l.filter(e => e.pausado).length;
    const prox = S.l.filter(e => e.proxima && !e.pausado).sort((a, b) => Date.parse(a.proxima) - Date.parse(b.proxima))[0];
    $('escGeral').textContent = trab.length ? `${trab.length} trabalhando agora` : prox ? `próximo: ${nomeE(prox)} ${dia(prox.proxima)}` : S.l.length ? 'todos parados' : 'nenhum especialista';
    $('escKpis').innerHTML = [[S.l.length, 'especialistas'], [trab.length, 'trabalhando'], [hoje, 'execuções hoje'], [S.l.filter(e => e.agenda && !e.pausado).length, 'com agenda'], [erros, 'com erro'], [pausados, 'pausados']]
      .map(([n, r], i) => `<div class="esc-kpi"><b style="${i === 4 && n ? 'color:var(--sem-erro)' : i === 1 && n ? 'color:var(--id-destaque)' : ''}">${n}</b><small>${r}</small></div>`).join('');
    renderPalco(); renderLista(); renderBaixo();
    if (S.det) abrirDet(S.det, true);
  }
  function renderPalco() {
    const p = $('escPalco'), W = p.clientWidth, H = p.clientHeight, cx = W / 2, cy = H / 2 - 10;
    const n = S.l.length, R = Math.max(90, Math.min(W * 0.38, H * 0.36));
    const trab = S.l.filter(e => e.trabalhando);
    let svg = '', nos = `<div class="esc-nucleo ${trab.length ? 'vivo' : ''}" style="left:${cx}px;top:${cy}px"><div><b>NOVA</b><small>${trab.length ? trab.length + ' trabalhando' : n + ' especialista' + (n === 1 ? '' : 's')}</small></div></div>`;
    if (!n) nos += '<div class="esc-vazio">Nenhum especialista ainda.<br>Peça na conversa: "cria um especialista que todo dia às 8h pesquisa…"</div>';
    S.l.forEach((e, i) => {
      const a = -Math.PI / 2 + i * 2 * Math.PI / n, x = cx + R * Math.cos(a), y = cy + R * Math.sin(a) * 0.92, st = estado(e);
      svg += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="${st.k === 'trab' ? 'trab' : ''}"/>`;
      const t = e.trabalhando, pct = t && t.total ? Math.round(100 * t.passo / t.total) : 0;
      nos += `<div class="esc-no ${st.k}" style="left:${x}px;top:${y}px;--c:${st.cor}" data-arq="${esc(e.arquivo)}">
        <div class="esc-orbe">${e.profundo ? '🔎' : '🧑‍🔧'}</div><b>${esc(nomeE(e))}</b><em>${st.rot}</em>
        ${t ? `<div class="esc-barra"><i style="width:${pct || 8}%"></i></div><small>${esc(t.etapa || 'trabalhando')}</small>` : `<small>${e.pausado ? 'pausado' : e.proxima ? 'próx. ' + dia(e.proxima) : 'só quando você chamar'} · hoje ${e.hoje}/${e.limite_dia}</small>`}</div>`;
    });
    $('escSvg').setAttribute('viewBox', `0 0 ${W} ${H}`); $('escSvg').innerHTML = svg; $('escNos').innerHTML = nos;
    const f = $('escFaixa'), t0 = trab[0];
    f.classList.toggle('on', !!t0);
    if (t0) f.innerHTML = `<i>◉ ${esc(nomeE(t0))}</i> · ${esc(t0.trabalhando.etapa || 'trabalhando')} · há ${dur(Date.now() - Date.parse(t0.trabalhando.desde))}`;
    $('escNos').querySelectorAll('.esc-no').forEach(el => el.onclick = () => abrirDet({ tipo: 'esp', id: el.dataset.arq }));
  }
  function renderLista() {
    const ord = { trab: 0, erro: 1, ok: 2, novo: 3, pausa: 4 };
    const l = [...S.l].sort((a, b) => ord[estado(a).k] - ord[estado(b).k] || String(a.proxima || 'z').localeCompare(String(b.proxima || 'z')));
    $('escLista').innerHTML = l.map(e => { const st = estado(e); return `<div class="esc-card" style="--c:${st.cor}" data-arq="${esc(e.arquivo)}">
      <div class="l1"><span class="tt">${esc(nomeE(e))}</span><span class="esc-badge">${st.rot}</span></div>
      <div class="sub">${esc(e.funcao || '')}</div>
      <div class="sub">${e.agenda ? '🕒 ' + esc(e.agenda) : 'só quando você chamar'}${e.proxima && !e.pausado ? ' · próx. ' + dia(e.proxima) : ''} · hoje ${e.hoje}/${e.limite_dia} · ${e.profundo ? '🔎 pesquisa profunda' : 'pesquisa rápida'}</div>
      ${e.ultima && !e.trabalhando ? `<div class="sub">última: ${dia(e.ultima.quando)} ${e.ultima.ok === false ? '⚠ ' : '✓ '}${esc(String(e.ultima.resultado || '').replace(/\s+/g, ' ').slice(0, 110))}</div>` : ''}</div>`; }).join('') || '<div class="esc-nota" style="padding:8px">Nenhum especialista.</div>';
    $('escLista').querySelectorAll('.esc-card').forEach(el => el.onclick = () => abrirDet({ tipo: 'esp', id: el.dataset.arq }));
  }
  function renderBaixo() {
    const c = $('escCorpo');
    if (S.aba === 'res') {
      c.innerHTML = S.hist.length ? `<table class="esc-tab"><tr><th>Quando</th><th>Especialista</th><th>Situação</th><th>Tempo</th><th>Resultado</th></tr>${S.hist.map(x => {
        const k = x.ok == null ? ['◉ rodando', 'var(--id-destaque)'] : x.ok === false ? ['✕ falhou', 'var(--sem-erro)'] : x.nada ? ['– nada a avisar', 'var(--sem-neutro)'] : ['✔ concluído', 'var(--sem-sucesso)'];
        return `<tr data-run="${esc(x.id)}"><td>${dia(x.quando)}</td><td>${esc(x.nome)}${x.origem === 'agendado' ? ' <small style="opacity:.55">agendado</small>' : ''}</td><td style="color:${k[1]}">${k[0]}</td><td>${x.fim ? dur(Date.parse(x.fim) - Date.parse(x.quando)) : '—'}</td><td class="r">${esc(String(x.resultado || '').replace(/\s+/g, ' '))}</td></tr>`; }).join('')}</table>`
        : '<div class="esc-nota">Ainda não há execuções. Elas aparecem aqui com o relatório completo.</div>';
      c.querySelectorAll('tr[data-run]').forEach(tr => tr.onclick = () => abrirDet({ tipo: 'run', id: tr.dataset.run }));
    } else {
      const l = S.l.filter(e => e.agenda).sort((a, b) => String(a.proxima || 'z').localeCompare(String(b.proxima || 'z')));
      c.innerHTML = l.length ? `<table class="esc-tab"><tr><th>Próxima</th><th>Especialista</th><th>Agenda</th><th>Hoje</th></tr>${l.map(e => `<tr data-arq="${esc(e.arquivo)}"><td>${e.pausado ? '⏸ pausado' : e.proxima ? dia(e.proxima) : '—'}</td><td>${esc(nomeE(e))}</td><td>${esc(e.agenda)}</td><td>${e.hoje}/${e.limite_dia}</td></tr>`).join('')}</table>
        <div class="esc-nota" style="margin-top:8px">A agenda roda sozinha quando a NOVA está aberta e livre, um especialista por vez. Se o PC estiver desligado na hora, ela espera a próxima.</div>`
        : '<div class="esc-nota">Nenhum especialista com agenda. Diga, por exemplo: "muda a agenda do especialista de valores para todo dia 8h".</div>';
      c.querySelectorAll('tr[data-arq]').forEach(tr => tr.onclick = () => abrirDet({ tipo: 'esp', id: tr.dataset.arq }));
    }
  }
  // botão de duas etapas: o 1º clique pede confirmação, o 2º faz
  function botao(id, rot, rotConf) { const c = S.conf === id; return `<button class="cb ${c ? 'conf' : ''}" data-b="${esc(id)}">${c ? rotConf : rot}</button>`; }
  async function clicar(id, fazer) {
    if (S.conf !== id) { S.conf = id; render(); clearTimeout(S.ct); S.ct = setTimeout(() => { S.conf = null; if (S.aberto) render(); }, 5000); return; }
    S.conf = null; try { await fazer(); } catch (e) { alertaFaixa('⚠ ' + e.message); } carregar();
  }
  function alertaFaixa(t) { const f = $('escFaixa'); f.classList.add('on'); f.textContent = t; setTimeout(() => carregar(), 4000); }
  function abrirDet(d, silencioso) {
    S.det = d; const c = $('escDetC');
    if (d.tipo === 'esp') {
      const e = S.l.find(x => x.arquivo === d.id); if (!e) { fecharDet(); return; }
      const st = estado(e), t = e.trabalhando;
      const ult = S.hist.find(x => x.arquivo === e.arquivo && x.ok != null);
      c.innerHTML = `<h3>${esc(nomeE(e))} <span class="esc-badge" style="--c:${st.cor}">${st.rot}</span></h3>
        ${t ? `<div class="esc-rel" style="border-color:var(--id-destaque)">◉ ${esc(t.etapa || 'trabalhando')} · há ${dur(Date.now() - Date.parse(t.desde))}${t.total ? ` · passo ${t.passo} de ${t.total}` : ''}</div>` : ''}
        <div class="esc-grade"><span>Função</span><span>${esc(e.funcao || '—')}</span><span>Chama com</span><span>${esc((e.frases || []).join(' · '))}</span>
          <span>Agenda</span><span>${esc(e.agenda || 'só quando você chamar')}</span><span>Próxima</span><span>${e.pausado ? 'pausado' : e.proxima ? dia(e.proxima) : '—'}</span>
          <span>Hoje</span><span>${e.hoje} de ${e.limite_dia} execuções</span><span>Pesquisa</span><span>${e.profundo ? '🔎 profunda (várias buscas + relatório)' : 'rápida (uma busca)'}</span>
          <span>Ferramentas</span><span>${esc((e.ferramentas || []).join(', ') || 'as da NOVA')}</span></div>
        <div class="esc-linha">${t ? botao('parar:' + e.arquivo, '■ Parar', '■ Confirmar: parar') : botao('rodar:' + e.arquivo, '▶ Executar agora', '▶ Confirmar: executar')}${botao('pausa:' + e.arquivo, e.pausado ? '▶ Retomar' : '⏸ Pausar', e.pausado ? 'Confirmar: retomar' : 'Confirmar: pausar')}
          ${botao('prof:' + e.arquivo, e.profundo ? 'Usar pesquisa rápida' : '🔎 Usar pesquisa profunda', 'Confirmar: mudar a pesquisa')}</div>
        <h4>Agenda</h4><div class="esc-linha"><input id="escAg" value="${esc(e.agenda || '')}" placeholder="ex.: todo dia 08:00 · dias úteis 9h · a cada 3 horas" style="flex:1;min-width:200px;background:rgba(0,0,0,.35);color:inherit;border:1px solid rgba(var(--id-clara-rgb),.22);border-radius:8px;padding:6px 8px;font-size:12px">${botao('ag:' + e.arquivo, 'Salvar agenda', 'Confirmar: salvar')}</div>
        <div class="esc-nota">Deixe vazio para ele rodar só quando você chamar.</div>
        <h4>Instruções</h4><div class="esc-nota">${esc(e.instrucoes || '')}</div>
        <h4>Último relatório</h4>${ult ? `<div class="esc-nota">${dia(ult.quando)} · ${ult.ok === false ? '⚠ falhou' : 'concluído'}${ult.fim ? ' em ' + dur(Date.parse(ult.fim) - Date.parse(ult.quando)) : ''}</div><div class="esc-rel">${esc(ult.resultado || '')}</div>${(ult.fontes || []).length ? `<div class="esc-nota">Fontes: ${esc(ult.fontes.join(' · '))}</div>` : ''}` : '<div class="esc-nota">Ainda não rodou.</div>'}`;
      const ag = $('escAg'); if (ag) { if (S.agenda != null && S.agendaDe === e.arquivo) ag.value = S.agenda; ag.oninput = () => { S.agenda = ag.value; S.agendaDe = e.arquivo; }; if (S.focoAg) { ag.focus(); ag.setSelectionRange(ag.value.length, ag.value.length); } ag.onfocus = () => { S.focoAg = true; }; ag.onblur = () => { S.focoAg = false; }; }
      c.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
        const [acao, arq] = b.dataset.b.split(/:(.+)/);
        clicar(b.dataset.b, async () => {
          if (acao === 'parar') { if (!window.__especialistas || !window.__especialistas.parar()) throw new Error('Não achei a execução para parar (ela termina sozinha em alguns minutos).'); await new Promise(r => setTimeout(r, 600)); }
          else if (acao === 'ag') { await sys('especialista_ajustar', { arquivo: arq, agenda: S.agenda != null ? S.agenda : (e.agenda || '') }); try { await window.__novaHab.carregar(); } catch (_) {} S.agenda = null; }
          else if (acao === 'rodar') { if (!window.__especialistas) throw new Error('Especialistas indisponíveis.'); window.__especialistas.executar({ arquivo: arq }, 'manual'); await new Promise(r => setTimeout(r, 900)); }
          else if (acao === 'pausa') await sys('especialista_pausar', { arquivo: arq, pausado: !e.pausado });
          else if (acao === 'prof') { await sys('especialista_ajustar', { arquivo: arq, profundo: !e.profundo }); try { await window.__novaHab.carregar(); } catch (_) {} }
        });
      });
    } else {
      const x = S.hist.find(r => r.id === d.id); if (!x) { fecharDet(); return; }
      c.innerHTML = `<h3>${esc(x.nome)}</h3><div class="esc-grade"><span>Quando</span><span>${dia(x.quando)} (${x.origem === 'agendado' ? 'agendado' : 'você chamou'})</span>
        <span>Situação</span><span>${x.ok == null ? '◉ rodando' : x.ok === false ? '✕ falhou' : '✔ concluído'}</span><span>Tempo</span><span>${x.fim ? dur(Date.parse(x.fim) - Date.parse(x.quando)) : '—'}</span></div>
        <h4>${x.ok === false ? 'Erro' : 'Relatório'}</h4><div class="esc-rel">${esc(x.resultado || (x.ok == null ? 'Ainda trabalhando…' : '—'))}</div>
        ${(x.fontes || []).length ? `<div class="esc-nota">Fontes: ${esc(x.fontes.join(' · '))}</div>` : ''}
        <div class="esc-linha"><button class="cb" data-ve="${esc(x.arquivo)}">🧑‍🔧 Ver especialista</button></div>`;
      const b = c.querySelector('[data-ve]'); if (b) b.onclick = () => abrirDet({ tipo: 'esp', id: b.dataset.ve });
    }
    $('escDet').classList.add('on');
  }
  function fecharDet() { S.det = null; $('escDet').classList.remove('on'); }

  function abrir(o) {
    if (window.novaCentral && window.novaCentral.aberta) try { window.novaCentral.fechar(); } catch (_) {}
    for (const el of document.querySelectorAll('.side.open')) if (el.id !== 'drawer') el.classList.remove('open');
    S.aberto = true; window.__centralAberta = true; raiz.classList.add('on');
    carregar().then(() => { if (o && o.run) abrirDet({ tipo: 'run', id: o.run }); });
    clearInterval(S.t); S.t = setInterval(() => { if (S.aberto && !S.conf && !S.focoAg) carregar(); }, 2500);
    return { aberto: true };
  }
  function fechar() { S.aberto = false; window.__centralAberta = false; raiz.classList.remove('on'); clearInterval(S.t); fecharDet(); }
  $('escX').onclick = fechar; $('escDetX').onclick = fecharDet;
  $('escNovo').onclick = () => { fechar(); const i = document.getElementById('textInput') || document.querySelector('#chatInput, textarea, input[type=text]'); if (i) { i.value = 'cria um especialista que todo dia às 8h '; i.focus(); } };
  $('escAbas').querySelectorAll('button').forEach(b => b.onclick = () => { S.aba = b.dataset.a; $('escAbas').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderBaixo(); });
  addEventListener('keydown', e => { if (S.aberto && e.key === 'Escape') { if (S.det) fecharDet(); else fechar(); } });
  addEventListener('resize', () => { if (S.aberto) renderPalco(); });

  window.novaAgentes = { abrir, fechar, get aberta() { return S.aberto; } };
  const bt = $('btnEsp'); if (bt) bt.onclick = () => abrir();
  (window.__novaCmdHandlers ||= {}).central_especialistas = () => abrir();
})();
