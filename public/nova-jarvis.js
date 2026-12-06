/* NOVA — "tela limpa" estilo Jarvis.
   Deixa na tela só o núcleo, a hora e o clima. Os botões ficam escondidos e aparecem quando o mouse
   chega perto da parte de baixo da tela; os avisos aparecem como notificação rápida e somem sozinhos.
   Liga/desliga em Configurar → "Tela limpa estilo Jarvis" (cfg.telaLimpa, padrão: ligado). */
(function () {
  if (typeof document === 'undefined') return;
  const css = `
  body.limpa #pFeed, body.limpa #deckwrap { display:none !important; }
  body.limpa .heard:has(kbd) { visibility:hidden; }
  /* o mais limpo possível: sem a frase que ela entendeu e sem o aviso de repouso ("Aperte Espaço…"); "Ouvindo/Processando" continuam aparecendo */
  body.limpa #heard { display:none; }
  body.limpa #status.repouso { visibility:hidden; }
  body.limpa .caption { min-height:40px; }

  /* barra de botões escondida: só abre ao CLICAR na linha de baixo (não abre mais ao levar o mouse até lá) */
  body.limpa .controls.dock { position:fixed; left:50%; bottom:16px; z-index:30; margin:0; max-width:94vw; padding:9px 12px;
    background:rgba(var(--c3-14-52),.78); border:1px solid var(--hudline); border-radius:16px; backdrop-filter:blur(10px);
    box-shadow:0 0 26px rgba(var(--c111-227-255),.28), inset 0 0 22px rgba(var(--c111-227-255),.08);
    transform:translate(-50%, 160%); opacity:0; pointer-events:none; transition:transform .35s cubic-bezier(.2,.9,.3,1.1), opacity .25s; }
  body.limpa.dock-on .controls.dock { transform:translate(-50%, 0); opacity:1; pointer-events:auto; }
  #jvHandle { display:none; }
  body.limpa #jvHandle { display:flex; position:fixed; left:50%; bottom:10px; transform:translateX(-50%); z-index:29; flex-direction:column; align-items:center; gap:4px;
    font-family:Orbitron, sans-serif; font-size:0; letter-spacing:.45em; color:var(--hud); opacity:.4; cursor:pointer; transition:opacity .3s; padding:6px 22px; }
  body.limpa #jvHandle::before { content:""; width:120px; height:2px; border-radius:2px; background:linear-gradient(90deg, transparent, var(--hud), transparent);
    box-shadow:0 0 10px var(--hud); animation:jvPulse 2.6s ease-in-out infinite; }
  body.limpa #jvHandle:hover { opacity:.9; }
  body.limpa.dock-on #jvHandle { opacity:0; }
  @keyframes jvPulse { 50% { opacity:.35; transform:scaleX(.7); } }

  /* anéis holográficos em volta do núcleo */
  #jvRings { display:none; position:absolute; left:50%; top:50%; pointer-events:none; z-index:1;
    width:calc(min(48vh,440px) * 1.32); height:calc(min(48vh,440px) * 1.32); transform:translate(-50%,-50%); }
  body.limpa #jvRings { display:block; }
  /* cada anel é uma camada própria girada pela placa de vídeo (sem redesenhar o SVG a cada quadro);
     o giro é feito junto com o quadro do núcleo (window.__jvGirar), no mesmo ritmo */
  #jvRings .jvCam { position:absolute; inset:0; will-change:transform; }
  #jvRings svg { width:100%; height:100%; overflow:visible; display:block; }
  #jvRings text { font-family:Orbitron, sans-serif; font-size:9px; letter-spacing:4px; fill:var(--hud); opacity:.75; }

  /* moldura nos cantos da tela */
  .jvCorner { display:none; position:fixed; width:46px; height:46px; pointer-events:none; z-index:2; border:0 solid var(--hud); opacity:.55; filter:drop-shadow(0 0 5px var(--hud)); }
  body.limpa .jvCorner { display:block; }
  .jvCorner.a { left:12px; top:12px; border-left-width:2px; border-top-width:2px; }
  .jvCorner.b { right:12px; top:12px; border-right-width:2px; border-top-width:2px; }
  .jvCorner.c { left:12px; bottom:12px; border-left-width:2px; border-bottom-width:2px; }
  .jvCorner.d { right:12px; bottom:12px; border-right-width:2px; border-bottom-width:2px; }

  /* clima com cara de HUD */
  body.limpa #pWeather { overflow:hidden; }
  body.limpa #pWeather .wbig::after { content:""; position:absolute; left:0; right:0; top:0; height:40%; pointer-events:none;
    background:linear-gradient(180deg, transparent, rgba(var(--c111-227-255),.10), transparent); animation:jvScan 5s ease-in-out infinite; }
  @keyframes jvScan { from { transform:translateY(-100%); } to { transform:translateY(260%); } }

  /* durante o resumo de abertura os popups dos cantos assumem: esconde o painel do clima e o aviso rápido */
  #pWeather, #jvToast { transition:opacity .4s; }
  body.briefing #pWeather, body.briefing #jvToast { opacity:0 !important; pointer-events:none; }
  /* aviso rápido (no lugar da Central de avisos fixa) */
  #jvToast { position:fixed; top:92px; right:28px; width:min(300px,30vw); z-index:25; padding:12px 14px 12px 16px; display:none;
    background:rgba(var(--c6-24-96),.72); border:1px solid var(--hudline); border-left:3px solid var(--hud); border-radius:10px; backdrop-filter:blur(8px);
    box-shadow:0 0 22px rgba(var(--c111-227-255),.3); color:rgba(var(--c230-245-255),.95); font-size:13px; line-height:1.4;
    opacity:0; transform:translateX(30px); transition:opacity .35s, transform .35s; cursor:pointer; }
  body.limpa #jvToast { display:block; }
  #jvToast.on { opacity:1; transform:none; }
  #jvToast small { display:block; font-family:Orbitron, sans-serif; font-size:9px; letter-spacing:.2em; color:var(--hud); margin-bottom:4px; }
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const $ = id => document.getElementById(id);
  const cfgObj = () => (typeof cfg !== 'undefined' ? cfg : {});
  const ligado = () => cfgObj().telaLimpa !== false;

  // ---- anéis ----
  function aneis() {
    const box = $('orbbox'); if (!box || $('jvRings')) return;
    const ticks = Array.from({ length: 72 }, (_, i) => {
      const a = i * 5 * Math.PI / 180, r1 = 262, r2 = i % 6 ? 270 : 280;
      return `<line x1="${(300 + r1 * Math.cos(a)).toFixed(1)}" y1="${(300 + r1 * Math.sin(a)).toFixed(1)}" x2="${(300 + r2 * Math.cos(a)).toFixed(1)}" y2="${(300 + r2 * Math.sin(a)).toFixed(1)}"/>`;
    }).join('');
    const d = document.createElement('div'); d.id = 'jvRings';
    const sv = (cls, corpo, defs) => `<div class="jvCam ${cls}"><svg viewBox="0 0 600 600" fill="none" stroke="var(--hud)">${defs || ''}<defs><filter id="jvBrilho${cls}" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="0" stdDeviation="3" style="flood-color:var(--hud);flood-opacity:.9"/></filter></defs><g class="g">${corpo}</g></svg></div>`;
    d.innerHTML =
      sv('r1', `<g stroke-opacity=".55" stroke-width="1.2">${ticks}</g>`) +
      sv('r2', `<circle cx="300" cy="300" r="248" stroke-opacity=".35" stroke-dasharray="2 7"/>
        <path d="M300 48 A252 252 0 0 1 518 174" stroke-width="3" stroke-opacity=".85" stroke-linecap="round"/>
        <path d="M82 426 A252 252 0 0 1 52 300" stroke-width="3" stroke-opacity=".6" stroke-linecap="round"/>`) +
      sv('r3', `<circle cx="300" cy="300" r="290" stroke-opacity=".18"/>
        <path d="M300 10 A290 290 0 0 1 451 52" stroke-width="2" stroke-opacity=".7"/>
        <path d="M300 590 A290 290 0 0 1 149 548" stroke-width="2" stroke-opacity=".7"/>`) +
      sv('r4', `<g stroke="none"><text><textPath href="#jvTxt" startOffset="0">N.O.V.A · NÚCLEO NEURAL · ONLINE · </textPath></text>
        <text><textPath href="#jvTxt" startOffset="50%">SISTEMA · SEGURO · ESCUTA ATIVA · </textPath></text></g>`,
        `<defs><path id="jvTxt" d="M300,300 m-232,0 a232,232 0 1,1 464,0 a232,232 0 1,1 -464,0"/></defs>`);
    const cams = ['r1', 'r2', 'r3', 'r4'].map(c => d.querySelector(".jvCam." + c));
    // brilho quando ativa: filtro dentro do SVG (desenhado uma vez na camada), não em cima da animação
    const brilho = on => cams.forEach((c, i) => c.querySelector('.g').setAttribute('filter', on ? `url(#jvBrilhor${i + 1})` : ''));
    // voltas por segundo (sinal = sentido); ativa gira mais rápido nos três primeiros
    const VEL = [[1 / 60, 1 / 14], [-1 / 38, -1 / 9], [1 / 24, 1 / 6], [-1 / 90, -1 / 90]], ang = [0, 0, 0, 0];
    let ativoAntes = null;
    window.__jvGirar = (dt, ativoNucleo) => {
      if (!document.body.classList.contains('limpa')) return;
      const ativo = d.classList.contains('ativo');
      if (ativo !== ativoAntes) { ativoAntes = ativo; brilho(ativo); }
      for (let i = 0; i < 4; i++) { ang[i] = (ang[i] + VEL[i][ativo ? 1 : 0] * 360 * dt) % 360; cams[i].style.transform = `rotate(${ang[i].toFixed(2)}deg)`; }
    };
    box.appendChild(d);
    // gira mais rápido enquanto ela ouve, pensa ou fala
    const s = $('status');
    const upd = () => { const t = (s && s.textContent || '').toLowerCase(); d.classList.toggle('ativo', /ouvindo|falando|pensando|executando|processando|live/.test(t) && !/aguardando/.test(t)); if (s) s.classList.toggle('repouso', /aperte|pronto|aguardando/.test(t)); };
    if (s) new MutationObserver(upd).observe(s, { childList: true, characterData: true, subtree: true });
    upd();
  }

  // ---- barra de botões ----
  let dockT = null;
  function dock(on) {
    clearTimeout(dockT);
    if (on) document.body.classList.add('dock-on');
    else dockT = setTimeout(() => document.body.classList.remove('dock-on'), 900);
  }
  function barra() {
    if ($('jvHandle')) return;
    const h = document.createElement('div'); h.id = 'jvHandle'; h.textContent = 'MENU'; h.title = 'Mostrar os botões';
    h.addEventListener('click', () => dock(!document.body.classList.contains('dock-on')));
    document.body.appendChild(h);
    const d = document.querySelector('.controls.dock');
    // aberta só por clique; fecha quando o mouse sai da barra (ou com Esc / clique fora). Levar o mouse para baixo NÃO abre.
    window.addEventListener('mousemove', e => {
      if (!document.body.classList.contains('limpa') || !document.body.classList.contains('dock-on')) return;
      const sobre = (d && d.contains(e.target)) || h.contains(e.target);
      if (sobre) dock(true); else dock(false);
    }, { passive: true });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('dock-on')) { clearTimeout(dockT); document.body.classList.remove('dock-on'); } });
    document.addEventListener('mousedown', e => { if (document.body.classList.contains('dock-on') && !(d && d.contains(e.target)) && !h.contains(e.target)) { clearTimeout(dockT); document.body.classList.remove('dock-on'); } });
    document.addEventListener('focusin', e => { if (d && d.contains(e.target) && document.body.classList.contains('dock-on')) dock(true); });
    ['a', 'b', 'c', 'd'].forEach(k => { const c = document.createElement('i'); c.className = 'jvCorner ' + k; document.body.appendChild(c); });
  }

  // ---- avisos rápidos ----
  function avisos() {
    const list = $('feedList'); if (!list || $('jvToast')) return;
    const t = document.createElement('div'); t.id = 'jvToast'; document.body.appendChild(t);
    let ultimo = list.firstElementChild ? list.firstElementChild.textContent : '', tm = null;
    const esconder = () => t.classList.remove('on');
    t.addEventListener('click', esconder);
    new MutationObserver(() => {
      const f = list.firstElementChild; if (!f) return;
      const txt = f.textContent; if (txt === ultimo) return; ultimo = txt;
      if (!document.body.classList.contains('limpa')) return;
      t.innerHTML = f.innerHTML; t.classList.add('on');
      clearTimeout(tm); tm = setTimeout(esconder, Math.max(6000, txt.length * 80));
    }).observe(list, { childList: true, subtree: true, characterData: true });
  }

  function aplicar() { document.body.classList.toggle('limpa', ligado()); if (!ligado()) document.body.classList.remove('dock-on'); }
  window.novaTelaLimpa = aplicar;
  function init() { aneis(); barra(); avisos(); aplicar(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
