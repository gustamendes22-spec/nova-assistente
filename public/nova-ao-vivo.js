/* NOVA — AGENTES AO VIVO. Duas visões do mesmo dado real (ferramenta agentes_ao_vivo, src/agentes-vivo.js):
   - NÚCLEO: a NOVA no centro e os agentes em órbita; quem trabalha pulsa e troca pacotes com o núcleo;
   - TERMINAIS: uma janela por tarefa do Claude Code / Codex, com a saída aparecendo linha a linha.
   Nada é inventado: as linhas, estados e a intensidade das barras vêm dos jobs e da Central de Controle.
   A animação (anéis, pacotes, digitação das linhas novas) só enfeita o que chegou de verdade. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const D = document;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = r && r.result !== undefined ? r.result : r; if (x && x.error) throw new Error(x.error); return x || {}; };
  const hora = t => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR'); };
  const dur = q => { const s = Math.max(0, Math.floor((Date.now() - Date.parse(q)) / 1000)); return s < 60 ? s + ' s' : s < 3600 ? Math.floor(s / 60) + ' min' : Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' min'; };
  const ESTADO = { rodando: 'RODANDO', concluido: 'CONCLUÍDO', erro: 'ERRO', cancelado: 'CANCELADO' };
  const POS = [[191, 167], [449, 167], [493, 420], [132, 388], [252, 508], [400, 520]];

  const css = D.createElement('style');
  css.textContent = `
  #aoVivo{margin:0;width:100vw;height:100vh;max-width:none;max-height:none;border:0;padding:0;background:#020507;color:#cfefff;font:15px/1.4 Rajdhani,'Segoe UI',system-ui,sans-serif;--hud:var(--id-destaque,#6fe3ff)}
  #aoVivo::backdrop{background:#000}
  #aoVivo[open]{display:flex;flex-direction:column}
  #aoVivo .fundo{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 44%,color-mix(in srgb,var(--hud) 22%,transparent) 0,#031018 36%,#020507 70%),repeating-linear-gradient(0deg,#ffffff06 0 1px,transparent 1px 40px),repeating-linear-gradient(90deg,#ffffff06 0 1px,transparent 1px 40px)}
  #aoVivo .topo{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:14px;padding:14px 22px;border-bottom:1px solid color-mix(in srgb,var(--hud) 25%,transparent)}
  #aoVivo h1{margin:0;flex:1 1 300px;font-size:21px;font-weight:700;letter-spacing:.36em;color:#e6fbff}
  #aoVivo h1 span{color:var(--hud);font-weight:500;letter-spacing:.2em;font-size:14px}
  #aoVivo .mono{font-family:'JetBrains Mono',Consolas,ui-monospace,monospace}
  #aoVivo button{font:inherit;font-weight:600;letter-spacing:.06em;color:#cfefff;background:#06141bcc;border:1px solid color-mix(in srgb,var(--hud) 40%,transparent);padding:7px 14px;min-height:38px;cursor:pointer;border-radius:3px}
  #aoVivo button:hover{border-color:var(--hud)} #aoVivo button.on{background:var(--hud);color:#021015}
  #aoVivo .corpo{position:relative;flex:1;min-height:0;overflow:auto;padding:16px 22px}
  #aoVivo .painel{border:1px solid color-mix(in srgb,var(--hud) 28%,transparent);background:#04121acc;border-radius:4px;padding:12px 14px}
  #aoVivo .rot{font-size:12.5px;letter-spacing:.24em;color:var(--hud);font-weight:600}
  #aoVivo .term{height:240px;overflow:hidden;margin-top:8px;background:#030507;border:1px solid #ffffff14;padding:8px 10px;box-sizing:border-box;font:11.5px/1.6 'JetBrains Mono',Consolas,monospace;color:#d8e6ee;display:flex;flex-direction:column;justify-content:flex-end}
  #aoVivo .term div{white-space:pre-wrap;word-break:break-word}
  #aoVivo .term .acao{color:#9fd3e6} #aoVivo .term .erro{color:#ff9b9b} #aoVivo .term .novo{animation:digita .7s steps(28) both}
  @keyframes digita{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
  @keyframes gira{to{transform:rotate(360deg)}} @keyframes volta{to{transform:rotate(-360deg)}}
  @keyframes fluxo{to{stroke-dashoffset:-40}} @keyframes onda{0%{transform:scale(1);opacity:.7}100%{transform:scale(1.9);opacity:0}} @keyframes pisca{50%{opacity:0}}
  #aoVivo .gira{transform-box:view-box;transform-origin:320px 320px;animation:gira 40s linear infinite}
  #aoVivo .volta{transform-box:view-box;transform-origin:320px 320px;animation:volta 70s linear infinite}
  #aoVivo .pacote{animation:fluxo .9s linear infinite} #aoVivo .onda{transform-box:fill-box;transform-origin:center;animation:onda 1.8s ease-out infinite}
  #aoVivo .giraNo{transform-box:fill-box;transform-origin:center;animation:gira 2.4s linear infinite}
  #aoVivo .cursor{animation:pisca 1s steps(1) infinite}
  #aoVivo .grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:12px}
  #aoVivo .jan{border:1px solid #ffffff1f;background:#05090ccc;border-radius:6px;display:flex;flex-direction:column;min-width:0}
  #aoVivo .jan.ativa{border-color:var(--c)} #aoVivo .jan header{display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid #ffffff14;font-size:13px}
  #aoVivo .jan header b{flex:1;min-width:0;letter-spacing:.12em;color:var(--c);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #aoVivo .chip{font:11px 'JetBrains Mono',monospace;padding:2px 7px;border-radius:3px;border:1px solid #ffffff26;color:#cfe3ec;white-space:nowrap}
  #aoVivo .jan .term{height:max(260px,calc(50vh - 150px));margin:0;border:0;border-radius:0}
  #aoVivo .grade.poucas .jan .term{height:max(300px,calc(100vh - 220px))}
  #aoVivo .jan footer{display:flex;align-items:center;gap:8px;padding:7px 10px;border-top:1px solid #ffffff14;font:12px 'JetBrains Mono',monospace;color:#9fb6c2}
  #aoVivo .jan footer span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #aoVivo .barras{display:flex;align-items:flex-end;gap:3px;height:44px;border-bottom:1px solid #ffffff1f}
  #aoVivo .barras i{flex:1;transition:height .25s}
  @media (prefers-reduced-motion:reduce){#aoVivo *{animation:none!important;transition:none!important}}`;
  D.head.append(css);

  const dlg = D.createElement('dialog'); dlg.id = 'aoVivo'; D.body.append(dlg);
  dlg.innerHTML = `<div class="fundo"></div><div class="topo"><h1>N.O.V.A <span>· AGENTES AO VIVO</span></h1><span class="mono" id="avRot" style="font-size:13px;color:#8fd8ee"></span>
    <span class="mono" id="avRel" style="font-size:15px;color:#e6fbff"></span><button data-v="nucleo">Núcleo</button><button data-v="terminais">Terminais</button><button data-a="fechar">Fechar</button></div><div class="corpo" id="avCorpo"></div>`;
  const corpo = dlg.querySelector('#avCorpo');
  let modo = 'nucleo', dados = null, timer = 0, relT = 0, vezAntes = null, passeAte = 0, falhas = 0;
  const termEstado = new Map();   // id do terminal → chave da última linha desenhada

  /* ---------- terminal: acrescenta só as linhas novas (com o efeito de digitação) ---------- */
  function pintarTerminal(el, t, max) {
    if (!el) return;
    const ls = (t ? t.linhas : []).slice(-max), chave = l => l.t + '|' + l.txt;
    const ult = termEstado.get(el.dataset.chave);
    const i = ult ? ls.findIndex(l => chave(l) === ult) : -1;
    const novos = ult && i >= 0 ? ls.slice(i + 1) : null;
    const linha = (l, novo) => `<div class="${l.tipo}${novo ? ' novo' : ''}">${esc(l.txt)}</div>`;
    if (!novos) el.innerHTML = ls.map(l => linha(l, false)).join('') || '<div style="color:#6f8792">sem saída ainda</div>';
    else if (novos.length) { el.querySelectorAll('.cursor').forEach(c => c.remove()); el.insertAdjacentHTML('beforeend', novos.map((l, k) => linha(l, k >= novos.length - 4)).join('')); while (el.children.length > max) el.firstElementChild.remove(); }
    el.querySelectorAll('.cursor').forEach(c => c.remove());
    if (t && t.status === 'rodando') el.insertAdjacentHTML('beforeend', '<div><span class="cursor" style="color:var(--c,#6fe3ff)">▌</span></div>');
    if (ls.length) termEstado.set(el.dataset.chave, chave(ls[ls.length - 1]));
  }

  /* ---------- NÚCLEO ---------- */
  function svgNucleo(d) {
    const ags = d.agentes.slice(0, POS.length), et = d.etapa;
    const P = id => { const i = ags.findIndex(a => a.id === id); return i >= 0 ? POS[i] : null; };
    let linhas = '', nos = '';
    ags.forEach((a, i) => {
      const [x, y] = POS[i], trab = a.estado === 'trabalhando', fila = a.estado === 'na_fila', lim = a.estado === 'limite', apag = a.estado === 'parado' || a.estado === 'desligado';
      linhas += trab ? `<line class="pacote" x1="320" y1="320" x2="${x}" y2="${y}" stroke="${a.cor}" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 39"></line>`
        : `<line x1="320" y1="320" x2="${x}" y2="${y}" stroke="${a.cor}" stroke-opacity="${apag ? .12 : .35}" stroke-dasharray="2 6"></line>`;
      nos += `<g opacity="${apag ? .55 : 1}">${trab ? `<circle class="onda" cx="${x}" cy="${y}" r="30" fill="none" stroke="${a.cor}" stroke-width="2"></circle>` : ''}
        <circle cx="${x}" cy="${y}" r="30" fill="#05090c" stroke="${a.cor}" stroke-width="1.5"${fila ? ' stroke-dasharray="4 4"' : ''}></circle>
        <circle cx="${x}" cy="${y}" r="38" fill="none" stroke="${a.cor}" stroke-opacity=".2" stroke-width="4"></circle>
        ${trab ? `<circle class="giraNo" cx="${x}" cy="${y}" r="38" fill="none" stroke="${a.cor}" stroke-width="4" stroke-dasharray="60 179"></circle>` : lim ? `<circle cx="${x}" cy="${y}" r="38" fill="none" stroke="${a.cor}" stroke-width="4" stroke-dasharray="4 6"></circle>` : ''}
        <text x="${x}" y="${y + 7}" text-anchor="middle" fill="${a.cor}" font-family="Rajdhani,sans-serif" font-weight="700" font-size="20">${esc(a.sigla)}</text>
        <text x="${x}" y="${y + 58}" text-anchor="middle" fill="#e6f2f6" font-family="Rajdhani,sans-serif" font-weight="700" font-size="15">${esc(a.nome.toUpperCase())}</text>
        <text x="${x}" y="${y + 74}" text-anchor="middle" fill="${a.cor}" font-family="JetBrains Mono,monospace" font-size="10.5">${esc(a.rotulo)}</text></g>`;
    });
    // troca de vez entre quem construiu e quem revisa (só quando a etapa REALMENTE mudou de mão)
    let passe = '';
    if (Date.now() < passeAte && et) { const a = P(et.constroi), b = P(et.revisa); if (a && b) passe = `<path class="pacote" d="M${a[0]} ${a[1]} Q320 70 ${b[0]} ${b[1]}" fill="none" stroke="#e6fbff" stroke-width="6" stroke-linecap="round" stroke-dasharray="1 39"></path><text x="320" y="96" text-anchor="middle" fill="#e6fbff" font-family="JetBrains Mono,monospace" font-size="11">PASSANDO A VEZ</text>`; }
    const fase = d.trabalhando ? (et && et.status === 'testando' ? 'TESTANDO' : 'ORQUESTRANDO') : et ? 'AGUARDANDO' : 'EM REPOUSO';
    return `<svg viewBox="0 0 640 640" style="width:100%;max-width:640px;height:auto;display:block" role="img" aria-label="Núcleo da NOVA com os agentes em órbita">
      <defs><radialGradient id="avNuc"><stop offset="0" stop-color="#e6fbff"></stop><stop offset=".35" stop-color="var(--hud)" style="stop-color:var(--hud)"></stop><stop offset="1" stop-color="#6fe3ff" stop-opacity="0"></stop></radialGradient></defs>
      <g class="gira"><circle cx="320" cy="320" r="282" fill="none" stroke="var(--hud)" stroke-opacity=".5" stroke-width="10" stroke-dasharray="1.5 7"></circle><path d="M320 30 A290 290 0 0 1 566 168" fill="none" stroke="var(--hud)" stroke-width="2"></path><path d="M74 474 A290 290 0 0 1 42 360" fill="none" stroke="var(--hud)" stroke-width="2"></path></g>
      <g class="volta"><circle cx="320" cy="320" r="250" fill="none" stroke="var(--hud)" stroke-opacity=".35" stroke-dasharray="40 10 4 10"></circle></g>
      <circle cx="320" cy="320" r="200" fill="none" stroke="var(--hud)" stroke-opacity=".22"></circle>
      <g class="gira"><circle cx="320" cy="320" r="112" fill="none" stroke="var(--hud)" stroke-opacity=".55" stroke-dasharray="70 18"></circle></g>
      ${linhas}${passe}
      ${d.trabalhando ? '<circle class="onda" cx="320" cy="320" r="58" fill="none" stroke="var(--hud)" stroke-width="2"></circle>' : ''}
      <circle cx="320" cy="320" r="78" fill="url(#avNuc)" opacity="${d.trabalhando ? .6 : .3}"></circle>
      <circle cx="320" cy="320" r="56" fill="#041820" stroke="var(--hud)" stroke-width="2"></circle>
      <text x="320" y="318" text-anchor="middle" fill="#e6fbff" font-family="Rajdhani,sans-serif" font-weight="700" font-size="24" letter-spacing="5">NOVA</text>
      <text x="320" y="340" text-anchor="middle" fill="var(--hud)" font-family="JetBrains Mono,monospace" font-size="11">${fase}</text>${nos}</svg>`;
  }
  function cabTerm(t, ag) {
    if (!t) return `<div class="rot" style="color:${ag.cor}">${esc(ag.nome.toUpperCase())}</div><div style="color:#8aa3ad;margin-top:6px">Sem tarefa agora.</div>`;
    return `<div style="display:flex;gap:8px;align-items:center"><span class="rot" style="color:${ag.cor};flex:1">${esc(ag.nome.toUpperCase())}${t.modelo ? ' · ' + esc(t.modelo.toUpperCase()) : ''}</span>
      <span class="chip" style="${t.status === 'rodando' ? `background:${ag.cor};color:#061015;border-color:transparent` : ''}">${ESTADO[t.status] || t.status}</span></div>
      <div style="font-size:13.5px;color:#b9cdd6">${esc(t.tipo)} · ${esc(t.projeto || '')}${t.status === 'rodando' ? ' · há ' + dur(t.inicio) : ''}</div>`;
  }
  // um painel de terminal: o cabeçalho e a linha "agora" mudam; o terminal só ganha linhas novas
  function painelTerm(box, t, ag) {
    const sig = t ? t.id : '-';
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig; box.style.setProperty('--c', ag.cor); box.style.borderColor = t ? ag.cor + '55' : '';
      box.innerHTML = `<div data-cab></div>${t ? `<div class="term" data-chave="${esc(t.id)}"></div><div class="mono" data-agora style="font-size:12px;color:#b9cdd6;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>` : ''}`;
      if (t) termEstado.delete(t.id);
    }
    box.querySelector('[data-cab]').innerHTML = cabTerm(t, ag);
    if (!t) return;
    box.querySelector('[data-agora]').textContent = t.status === 'rodando' ? 'agora: ' + (t.agora || '…') : (t.resumo || '');
    pintarTerminal(box.querySelector('.term'), t, 13);
  }
  function vistaNucleo(d) {
    const ag = id => d.agentes.find(a => a.id === id) || { id, nome: id === 'claude' ? 'Claude Code' : id === 'codex' ? 'Codex' : id, cor: '#9fb6c2' };
    const base = d.agentes.map(a => a.id).join(',');
    if (corpo.dataset.base !== 'nucleo:' + base) {   // esqueleto: só quando muda a lista de agentes
      corpo.dataset.base = 'nucleo:' + base; corpo.dataset.ids = '';
      corpo.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;max-width:1500px;margin:0 auto">
        <div style="flex:1 1 330px;min-width:0;display:flex;flex-direction:column;gap:12px"><div class="painel" id="avC"></div><div id="avEt"></div></div>
        <div style="flex:1.6 1 480px;min-width:0;display:flex;justify-content:center" id="avSvg"></div>
        <div style="flex:1 1 330px;min-width:0;display:flex;flex-direction:column;gap:12px"><div class="painel" id="avX"></div><div class="painel" id="avIas"></div></div></div>
        <div style="display:flex;flex-wrap:wrap;gap:16px;max-width:1500px;margin:16px auto 0">
        <div class="painel" style="flex:2 1 560px;min-width:0"><div class="rot">ATIVIDADE · ÚLTIMOS 15 S</div><div style="display:grid;grid-template-columns:repeat(${d.agentes.length},minmax(0,1fr));gap:14px;margin-top:8px">
          ${d.agentes.map(a => `<div><div class="barras" data-ag="${a.id}">${'<i></i>'.repeat(12)}</div><div style="font-size:13px;font-weight:600;color:${a.cor};margin-top:4px">${esc(a.nome)}</div></div>`).join('')}</div></div>
        <div class="painel" style="flex:1 1 340px;min-width:0;height:160px;box-sizing:border-box;overflow:hidden"><div class="rot">FLUXO AO VIVO</div><div class="mono" id="avEv" style="font-size:11.5px;line-height:1.7;color:#a9dcec;margin-top:4px"></div></div></div>`;
    }
    // o núcleo só é redesenhado quando algo nele muda (senão os anéis recomeçariam a girar)
    const et = d.etapa, passe = Date.now() < passeAte;
    const sigSvg = d.agentes.map(a => a.id + a.estado).join() + (et ? et.status + et.vez : '') + passe + d.trabalhando;
    const svg = corpo.querySelector('#avSvg'); if (svg.dataset.sig !== sigSvg) { svg.dataset.sig = sigSvg; svg.innerHTML = svgNucleo(d); }
    painelTerm(corpo.querySelector('#avC'), d.terminais.find(t => t.agente === 'claude'), ag('claude'));
    painelTerm(corpo.querySelector('#avX'), d.terminais.find(t => t.agente === 'codex'), ag('codex'));
    corpo.querySelector('#avEt').innerHTML = et ? `<div class="painel"><div class="rot">ETAPA EM ANDAMENTO</div><div style="font-size:19px;font-weight:700;color:#e6fbff">${esc(et.sistema)}</div><div style="color:#8fd8ee">Etapa ${et.n} de ${et.total} · ${esc(et.titulo)}</div>
      <div style="display:grid;grid-template-columns:repeat(${et.total},minmax(0,1fr));gap:4px;margin-top:8px">${Array.from({ length: et.total }, (_, i) => `<span style="height:8px;${i < et.aprovadas ? 'background:var(--hud)' : i === et.n - 1 ? 'background:#ffb27a' : 'border:1px solid #6fe3ff55'}"></span>`).join('')}</div>
      <div class="mono" style="font-size:12px;color:#b9cdd6;margin-top:8px">${esc(et.status)}${et.agora ? ' · ' + esc(et.agora) : ''}</div></div>` : '';
    const outros = d.agentes.filter(a => !['claude', 'codex'].includes(a.id));
    corpo.querySelector('#avIas').innerHTML = `<div class="rot">IAS DA NOVA</div>${outros.map(a => `<div style="display:flex;gap:10px;align-items:center;margin-top:8px"><span style="width:10px;height:10px;border-radius:50%;background:${a.cor};opacity:${a.estado === 'trabalhando' ? 1 : .35}"></span>
      <b style="flex:1;color:${a.cor}">${esc(a.nome)}</b><span class="mono" style="font-size:12px;color:#b9cdd6">${esc(a.rotulo)} · ${a.tarefas_hoje} hoje</span></div>`).join('') || '<div style="color:#8aa3ad">—</div>'}`;
    corpo.querySelector('#avEv').innerHTML = d.eventos.slice(0, 6).map((e, i) => `<div style="opacity:${i ? .75 : 1};white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span style="color:#4f8a9c">${hora(e.t)}</span> <span style="color:${ag(e.quem).cor}">${esc(String(e.quem).toUpperCase())}</span> ${esc(e.txt)}</div>`).join('') || '<div style="color:#6f8792">Nada aconteceu ainda hoje.</div>';
  }

  /* ---------- TERMINAIS ---------- */
  function vistaTerminais(d) {
    if (!d.terminais.length) { corpo.dataset.base = 'vazio'; corpo.innerHTML = `<div class="painel" style="max-width:640px;margin:60px auto;text-align:center"><div class="rot">TERMINAIS</div><p style="font-size:17px;color:#cfe3ec">Nenhuma tarefa do Claude Code ou do Codex ainda.</p><p style="color:#8aa3ad">Quando um deles começar a trabalhar (por um sistema, uma tarefa ou uma revisão), a janela dele aparece aqui e a saída vai surgindo linha a linha.</p></div>`; return; }
    const ids = d.terminais.map(t => t.id).join(',');
    if (corpo.dataset.ids !== ids || corpo.dataset.base !== 'terminais') {   // muda a grade só quando entram/saem janelas; senão só acrescenta linhas
      corpo.dataset.ids = ids; corpo.dataset.base = 'terminais';
      corpo.innerHTML = `<div class="grade${d.terminais.length <= 3 ? ' poucas' : ''}">${d.terminais.map((t, i) => { const a = d.agentes.find(x => x.id === t.agente) || { cor: '#9fb6c2', nome: t.agente };
        return `<section class="jan${t.status === 'rodando' ? ' ativa' : ''}" style="--c:${a.cor}" data-id="${esc(t.id)}"><header><b>${i + 1} · ${esc(t.titulo.toUpperCase())}</b><span class="chip" style="color:${a.cor}">${esc(a.nome)}</span>${t.modelo ? `<span class="chip">${esc(t.modelo)}</span>` : ''}<span class="chip" data-st></span></header>
          <div class="term" data-chave="${esc(t.id)}"></div><footer><span data-agora></span>${t.status === 'rodando' ? `<button data-cancelar="${esc(t.id)}" style="min-height:30px;padding:3px 10px;font-size:12px">Cancelar</button>` : ''}</footer></section>`; }).join('')}</div>`;
      termEstado.clear();
    }
    for (const t of d.terminais) {
      const jan = corpo.querySelector(`.jan[data-id="${CSS.escape(t.id)}"]`); if (!jan) continue;
      jan.classList.toggle('ativa', t.status === 'rodando');
      jan.querySelector('[data-st]').textContent = (ESTADO[t.status] || t.status) + (t.status === 'rodando' ? ' · ' + dur(t.inicio) : '');
      jan.querySelector('[data-agora]').textContent = t.status === 'rodando' ? '› ' + (t.agora || '…') : (t.resumo || '');
      const b = jan.querySelector('[data-cancelar]'); if (b && t.status !== 'rodando') b.remove();
      pintarTerminal(jan.querySelector('.term'), t, 80);
    }
  }

  /* ---------- barras: altura = atividade real (pulso), o balanço é só animação ---------- */
  function animarBarras() {
    if (!dlg.open || modo !== 'nucleo' || !dados) return;
    const t = Date.now() / 1000;
    for (const a of dados.agentes) {
      const box = corpo.querySelector(`.barras[data-ag="${a.id}"]`); if (!box) continue;
      const f = Math.min(1, (a.pulso || 0) / 8);
      [...box.children].forEach((b, i) => { const h = f ? 6 + 36 * f * Math.abs(Math.sin(t * 3.1 + i * 1.7 + a.id.length)) : 2; b.style.height = h.toFixed(0) + 'px'; b.style.background = a.cor; b.style.opacity = f ? .9 : .3; });
    }
  }
  let barrasT = 0;

  async function atualizar() {
    try { dados = await sys('agentes_ao_vivo', { linhas: 80 }); falhas = 0; } catch (e) { if (++falhas === 3) corpo.insertAdjacentHTML('afterbegin', `<div class="painel" style="border-color:#ff9b9b;color:#ffbcbc;margin-bottom:12px">Não consegui ler os agentes: ${esc(e.message)}</div>`); return; }
    const et = dados.etapa, vez = et && et.vez;
    if (vezAntes && vez && vezAntes !== vez && et && vezAntes === et.constroi && vez !== 'nova') passeAte = Date.now() + 4000;
    if (vez && vez !== 'nova') vezAntes = vez;
    dlg.querySelector('#avRot').textContent = dados.rotulo;
    if (modo === 'nucleo') vistaNucleo(dados); else vistaTerminais(dados);
  }
  async function abrir(m) {
    if (m === 'terminais' || m === 'nucleo') modo = m;
    dlg.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === modo));
    if (!dlg.open) dlg.showModal();
    corpo.dataset.ids = ''; corpo.dataset.base = ''; termEstado.clear();
    await atualizar();
    clearInterval(timer); timer = setInterval(() => { if (dlg.open) atualizar(); }, 1000);
    clearInterval(relT); relT = setInterval(() => { dlg.querySelector('#avRel').textContent = new Date().toLocaleTimeString('pt-BR'); }, 500);
    clearInterval(barrasT); barrasT = setInterval(animarBarras, 120);
  }
  function fechar() { clearInterval(timer); clearInterval(relT); clearInterval(barrasT); if (dlg.open) dlg.close(); }
  dlg.addEventListener('close', fechar);
  dlg.addEventListener('click', async ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'fechar') return fechar();
    if (b.dataset.v) return abrir(b.dataset.v);
    if (b.dataset.cancelar) {
      const [ag, job] = b.dataset.cancelar.split(':');
      const et = dados && dados.etapa;
      if (!confirm(et ? `Cancelar a etapa ${et.n} (${et.titulo}) do sistema ${et.sistema}?` : `Cancelar esta tarefa do ${ag === 'claude' ? 'Claude Code' : 'Codex'}?`)) return;
      try { if (et) await sys('sistema_etapa_cancelar', { id: et.id }); else await sys(ag === 'claude' ? 'claude_cancelar' : 'codex_cancelar', { id: job }); b.textContent = 'Cancelando…'; b.disabled = true; } catch (e) { alert(e.message); }
    }
  });

  window.__novaAoVivo = { abrir, fechar };
  TOOL_DECLS.push({ name: 'abrir_ao_vivo', description: 'Abre a tela AGENTES AO VIVO: mostra quem está trabalhando agora (Claude Code, Codex, Gemini, Groq), a etapa de sistema em andamento e a saída de cada agente. modo "nucleo" (a NOVA no centro, agentes em órbita) ou "terminais" (uma janela por agente, lado a lado). Use para "quem está trabalhando", "mostra os agentes", "abre os terminais".', parameters: { type: 'OBJECT', properties: { modo: { type: 'STRING', enum: ['nucleo', 'terminais'] } } } });
  LOCAL_TOOLS.abrir_ao_vivo = async a => { await abrir(a && a.modo); return { na_tela: true, trabalhando: dados ? dados.trabalhando : undefined, instrucao: 'Diga em uma frase quem está trabalhando agora (ou que está tudo em repouso).' }; };
  if (typeof ACTION_LABEL !== 'undefined') ACTION_LABEL.abrir_ao_vivo = '🛰 Agentes ao vivo';
  const RE_T = /^(nova,? )?((abr[ea]|mostr[ea]|ver) (os )?terminais( dos agentes)?|terminais( dos agentes)?)$/;
  const RE_N = /^(nova,? )?((abr[ea]|mostr[ea]|ver) (os )?agentes( ao vivo| trabalhando)?|agentes ao vivo|quem (esta|ta) trabalhando( agora)?)$/;
  window.__novaAoVivoRE = { RE_T, RE_N };
  if (typeof processInput === 'function') {
    const orig = processInput;
    processInput = async function (txt, ...r) {
      const t = String(txt || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[!?.]+$/, '').trim();
      const m = RE_T.test(t) ? 'terminais' : RE_N.test(t) ? 'nucleo' : null;
      if (m && !window.NovaLocked) { addMsg(String(txt).trim(), 'user'); await abrir(m); try { (window.announce || reply)(dados && dados.trabalhando ? dados.rotulo.toLowerCase() + '.' : 'Tudo em repouso agora.'); } catch (_) {} return; }
      return orig.call(this, txt, ...r);
    };
  }
})();
