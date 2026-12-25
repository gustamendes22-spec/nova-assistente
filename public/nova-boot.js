/* NOVA — sequência de inicialização e tela cheia. A abertura é a cinematográfica (nova-cine.js): completa na primeira vez do
   dia, curta nas outras. O terminal daqui ficou de reserva (sem WebGL ou com "menos movimento" ligado no Windows).
   Roda quando a janela abre. Com a NOVA escondida, a tela já fica preta esperando, para não aparecer a interface antes. */
(function () {
  const DEF = { boot: 'sempre', bootTelaCheia: false, bootSom: true };
  for (const k in DEF) if (cfg[k] === undefined) cfg[k] = DEF[k];
  const FUNDO = /[?&]fundo=1/.test(location.search);
  const ver = (window.NOVA_DESKTOP && window.NOVA_DESKTOP.version) || '';

  const css = document.createElement('style');
  css.textContent = `
  #novaBoot { position:fixed; inset:0; z-index:99999; background:#000; color:rgb(var(--c56-214-255)); font-family:Consolas,'Cascadia Mono','Courier New',monospace;
    overflow:hidden; cursor:default; transition:opacity .7s ease, filter .7s ease; }
  #novaBoot.hide { opacity:0; filter:blur(6px) brightness(2); pointer-events:none; }
  #novaBoot::before { content:''; position:absolute; inset:0; pointer-events:none; z-index:3;
    background:repeating-linear-gradient(0deg, rgba(0,0,0,.35) 0 1px, transparent 1px 3px); animation:bootFlick .12s infinite; }
  #novaBoot::after { content:''; position:absolute; inset:0; pointer-events:none; z-index:3; background:radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,.85)); }
  @keyframes bootFlick { 50% { opacity:.85; } }
  #novaBoot .cur { display:inline-block; width:.6em; height:1.05em; background:rgb(var(--c56-214-255)); vertical-align:-2px; animation:bootBlink .8s steps(1) infinite; box-shadow:0 0 8px rgb(var(--c56-214-255)); }
  @keyframes bootBlink { 50% { opacity:0; } }
  #bootArm { position:absolute; top:28px; left:34px; font-size:16px; }
  #bootMain { position:absolute; top:28px; left:34px; right:420px; bottom:110px; font-size:15px; line-height:1.55; text-shadow:0 0 6px rgba(var(--c56-214-255),.55); overflow:hidden; }
  #bootMain .l { white-space:pre; overflow:hidden; text-overflow:ellipsis; }
  #bootMain .ok { color:#3dffa8; text-shadow:0 0 8px rgba(61,255,168,.7); }
  #bootMain .warn { color:#ffc94d; } #bootMain .dim { color:rgb(var(--c43-125-153)); }
  #bootMain .hd { color:rgb(var(--c232-246-255)); font-weight:700; letter-spacing:.12em; }
  #bootSide { position:absolute; top:28px; right:34px; width:360px; bottom:300px; font-size:11px; color:rgb(var(--c31-143-179)); line-height:1.45; overflow:hidden; opacity:.85; }
  #bootSide .h { color:rgb(var(--c56-214-255)); } #bootSide b { color:#3dffa8; font-weight:400; }
  #bootRing { position:absolute; right:140px; bottom:115px; width:150px; height:150px; border-radius:50%; border:2px solid rgba(var(--c56-214-255),.18);
    border-top-color:rgb(var(--c56-214-255)); border-right-color:rgb(var(--c123-108-255)); animation:bootSpin 1.1s linear infinite; box-shadow:0 0 30px rgba(var(--c56-214-255),.25) inset; }
  #bootRing::after { content:''; position:absolute; inset:18px; border-radius:50%; border:1px dashed rgba(var(--c56-214-255),.45); animation:bootSpin 3s linear infinite reverse; }
  @keyframes bootSpin { to { transform:rotate(360deg); } }
  #bootBar { position:absolute; left:34px; right:34px; bottom:52px; height:6px; background:rgba(var(--c56-214-255),.12); border:1px solid rgba(var(--c56-214-255),.3); }
  #bootBar i { display:block; height:100%; width:0; background:linear-gradient(90deg,rgb(var(--c56-214-255)),rgb(var(--c123-108-255))); box-shadow:0 0 14px rgb(var(--c56-214-255)); transition:width .25s; }
  #bootPct { position:absolute; left:34px; right:34px; bottom:66px; font-size:12px; display:flex; justify-content:space-between; color:rgb(var(--c43-159-198)); letter-spacing:.15em; }
  #bootEnd { position:absolute; inset:0; display:none; flex-direction:column; align-items:center; justify-content:center; z-index:2; background:#000; }
  #bootEnd .logo { font-family:Orbitron,Consolas,monospace; font-size:clamp(48px,9vw,120px); font-weight:900; letter-spacing:.35em; color:rgb(var(--c232-246-255));
    text-shadow:0 0 18px rgb(var(--c56-214-255)), 0 0 42px rgb(var(--c56-214-255)); animation:bootGlitch 1.4s steps(1) 1; padding-left:.35em; }
  @keyframes bootGlitch { 0% { opacity:0; transform:scale(1.4); filter:blur(10px); } 10% { opacity:1; transform:none; filter:none; text-shadow:-6px 0 #ff3d6e, 6px 0 rgb(var(--c56-214-255)); }
    18% { text-shadow:4px 0 #ff3d6e, -4px 0 rgb(var(--c56-214-255)); transform:translateX(3px); } 26% { text-shadow:0 0 18px rgb(var(--c56-214-255)), 0 0 42px rgb(var(--c56-214-255)); transform:none; }
    60% { opacity:.7; } 64% { opacity:1; } }
  #bootEnd .s1 { margin-top:16px; color:#3dffa8; letter-spacing:.5em; font-size:15px; text-shadow:0 0 10px rgba(61,255,168,.8); }
  #bootEnd .s2 { margin-top:12px; color:rgb(var(--c159-220-240)); font-size:18px; letter-spacing:.06em; }
  #bootEnd .s3 { margin-top:34px; color:rgb(var(--c56-214-255)); font-size:13px; letter-spacing:.3em; animation:bootBlink 1.1s steps(1) infinite; display:none; }
  #bootSkip { position:absolute; right:34px; bottom:16px; font-size:11px; color:rgb(var(--c31-111-140)); letter-spacing:.2em; z-index:4; }
  #btnFull.on { border-color:rgb(var(--c56-214-255)); }`;
  document.head.appendChild(css);

  const el = document.createElement('div'); el.id = 'novaBoot'; el.style.display = 'none';
  document.body.appendChild(el);

  const libera = () => document.documentElement.classList.remove('preboot');   // tira a tela preta do primeiro quadro (index.html)
  let state = 'off', runId = 0, skipFast = false, armTimer = null;
  // a janela está de fato na tela? (aberta em segundo plano começa invisível)
  window.__novaVisivel = !FUNDO;
  window.novaPronta = () => window.__novaVisivel && state === 'off';
  const setVis = v => { window.__novaVisivel = v; window.dispatchEvent(new Event(v ? 'nova-visivel' : 'nova-escondida')); };
  const sleep = ms => new Promise(r => setTimeout(r, skipFast ? Math.min(ms, 8) : ms));
  let actx = null;
  function beep(f = 1250, d = 0.035, v = 0.025) {
    if (cfg.bootSom === false || skipFast) return;
    try { actx = actx || new AudioContext(); const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.value = v;
      o.connect(g); g.connect(actx.destination); o.start(); g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d); o.stop(actx.currentTime + d + 0.02); } catch (_) {}
  }

  // tela preta esperando (enquanto a janela está escondida)
  function arm() {
    if (!shouldPlay() || state === 'running') return;
    state = 'armed'; el.style.display = 'block'; el.classList.remove('hide'); libera();
    el.innerHTML = temCine() ? '' : '<div id="bootArm"><span class="cur"></span></div>';
    clearInterval(armTimer);
    // se a janela aparecer sem o aviso de "boot", começa sozinha
    armTimer = setInterval(() => { if (state === 'armed' && !document.hidden && document.hasFocus()) { if (!window.__novaVisivel) setVis(true); play(); } }, 700);
  }
  const today = () => new Date().toDateString();
  const temCine = () => !!window.novaCine && window.novaCine.disponivel();
  const menosMovimento = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  function saudacao() {
    const h = new Date().getHours(), s = h < 5 || h >= 18 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde', n = cfg.user || cfg.userName || '';
    return s + (n ? ', ' + n : '') + '.';
  }
  // com o tema do cavalo, a abertura é a dele (nova-cavalo.js), a não ser que se escolha "A nova" em Configurar
  const doCavalo = () => cfg.abertura !== 'nova' && window.NovaCavalo && NovaCavalo.ligado && window.novaCavaloTela && novaCavaloTela.montado ? novaCavaloTela.abertura : null;
  // abertura cinematográfica; devolve false se não der para tocar (aí entra o terminal)
  async function cinema(my, versao) {
    try {
      // a tela do cavalo é montada por um arquivo que carrega depois deste: espera, com a tela preta, no máximo 4 s
      const quer = () => window.NovaCavalo && NovaCavalo.ligado && cfg.abertura !== 'nova';
      if (quer()) { for (const t0 = performance.now(); (document.readyState !== 'complete' || !window.novaCavaloTela) && performance.now() - t0 < 4000 && my === runId;) await new Promise(r => setTimeout(r, 40)); if (my !== runId || state !== 'running') return true; }
      const cav = doCavalo();
      const foi = await (cav || window.novaCine).tocar(el, { versao, som: cfg.bootSom !== false, nomeIA: cfg.name || 'Nova', saudacao: saudacao() });
      if (my === runId) { state = 'off'; clearInterval(armTimer); libera(); el.style.display = 'none'; el.innerHTML = ''; }
      return foi || true;
    } catch (e) { console.warn('abertura:', e.message); return false; }
  }
  function shouldPlay() {
    if (cfg.boot === 'off') return false;
    try { if (cfg.boot === 'dia' && localStorage.getItem('nova.bootDia') === today()) return false; } catch (_) {}
    return true;
  }
  function finish(myRun) {
    if (myRun !== runId) return;
    state = 'off'; clearInterval(armTimer); libera();
    el.classList.add('hide');
    setTimeout(() => { if (state === 'off') { el.style.display = 'none'; el.innerHTML = ''; } }, 750);
  }
  const hex = () => '0x' + Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0');
  const MODS = ['nucleo_neural.sys', 'voz_ptbr.dll', 'visao_tela.mod', 'memoria_lp.db', 'rotinas.cfg', 'hud_holo.gpu', 'seguranca.kex', 'groq_link.net', 'gemini_live.ws', 'diario.idx', 'telegram.ch', 'spotify.ctl', 'pesquisa_web.eng', 'galeria.img', 'agenda.tmr'];

  // versao: 'completa' | 'curta' (pedida à mão); sem ela, completa na primeira vez do dia e curta depois
  async function play(force, versao) {
    clearInterval(armTimer);
    if (!force && state !== 'armed' && !shouldPlay()) return;
    if (state === 'running') return;
    const my = ++runId; state = 'running'; skipFast = false;
    let primeira = true; try { primeira = localStorage.getItem('nova.bootDia') !== today(); localStorage.setItem('nova.bootDia', today()); } catch (_) {}
    el.style.display = 'block'; el.classList.remove('hide'); libera();
    if (temCine() && (versao || !menosMovimento())) { if (await cinema(my, versao || (primeira ? 'completa' : 'curta'))) return; if (my !== runId || state !== 'running') return; }
    el.innerHTML = `<div id="bootMain"></div><div id="bootSide"></div><div id="bootRing"></div>
      <div id="bootPct"><span id="bootStage">INICIALIZANDO</span><span id="bootNum">0%</span></div><div id="bootBar"><i></i></div>
      <div id="bootEnd"><div class="logo">N.O.V.A</div><div class="s1">SISTEMA ONLINE</div><div class="s2"></div><div class="s3">PRESSIONE QUALQUER TECLA PARA ENTRAR</div></div>
      <div id="bootSkip">CLIQUE OU ESC PARA PULAR</div>`;
    const main = el.querySelector('#bootMain'), side = el.querySelector('#bootSide'), bar = el.querySelector('#bootBar i'), num = el.querySelector('#bootNum'), stage = el.querySelector('#bootStage');
    const setPct = (p, s) => { bar.style.width = p + '%'; num.textContent = Math.round(p) + '%'; if (s) stage.textContent = s; };

    // dados reais, buscados em paralelo
    const data = { mem: null, cpu: null, ram: null };
    const pMem = sysCall('memoria_listar', { limite: 1 }).then(r => { data.mem = r.total; }).catch(() => {});
    const pPc = sysCall('status_pc', { rapido: true }).then(r => { data.cpu = r.cpu_pct; data.ram = r.ram_pct != null ? `${r.ram_pct}% de ${r.ram_total_gb} GB` : ''; }).catch(() => {});

    // coluna da direita: fluxo de dados
    let sideOn = true;
    (async () => {
      const lines = [];
      while (sideOn && my === runId) {
        const m = MODS[Math.floor(Math.random() * MODS.length)];
        lines.push(Math.random() < .25 ? `<span class="h">${hex()}</span> ▸ <b>MAP</b> ${m}` : `${hex()}  ${Array.from({ length: 6 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join(' ')}  ${Math.random() < .5 ? 'LOAD' : 'SYNC'}`);
        if (lines.length > 60) lines.shift();
        side.innerHTML = lines.join('<br>');
        await new Promise(r => setTimeout(r, 45));
      }
    })();

    async function type(text, cls) {
      const d = document.createElement('div'); d.className = 'l ' + (cls || ''); main.appendChild(d);
      for (let i = 0; i < text.length; i += 4) { if (my !== runId) return d; d.textContent = text.slice(0, i + 4); await sleep(7); }
      d.textContent = text; main.scrollTop = main.scrollHeight; return d;
    }
    async function step(label, result, cls = 'ok', ms = 150) {
      const d = await type(label.padEnd(54, ' '));
      for (let k = 0; k < 3; k++) { d.textContent += '.'; await sleep(ms / 3); }
      const s = document.createElement('span'); s.className = cls; s.textContent = '  [ ' + (cls === 'ok' ? ' OK ' : cls === 'warn' ? 'AVISO' : '....') + ' ]  ' + (result || '');
      d.appendChild(s); beep(cls === 'ok' ? 1350 : 700); main.scrollTop = main.scrollHeight;
    }

    const hora = new Date().getHours(), saud = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
    const nome = cfg.user || cfg.userName || '';
    await type(`NOVA OS ${ver ? 'v' + ver : ''} — NÚCLEO NEURAL · BUILD ${hex().slice(2)}`, 'hd'); beep(900, .06);
    await type(`(c) Assistente pessoal · sessão ${hex()} · ${new Date().toLocaleString('pt-BR')}`, 'dim');
    await type(' ');
    setPct(6, 'VERIFICANDO HARDWARE');
    await step('Verificando integridade do núcleo', 'checksum ' + hex().slice(2, 8));
    await Promise.race([pPc, sleep(500)]);
    await step('Telemetria do processador e memória', data.cpu != null ? `CPU ${data.cpu}%${data.ram ? ' · RAM ' + data.ram : ''}` : 'sensores ativos');
    setPct(22, 'CARREGANDO MEMÓRIA');
    await Promise.race([pMem, sleep(400)]);
    await step('Montando matriz de memória de longo prazo', data.mem ? `${data.mem} registros indexados` : 'índice pronto');
    await step('Sincronizando módulos de ação', `${(typeof TOOL_DECLS !== 'undefined' ? TOOL_DECLS.length : 90)} módulos`);
    setPct(45, 'ESTABELECENDO CONEXÕES');
    await step('Link neural com Gemini', cfg.key ? 'conectado · ' + (cfg.model || 'flash') : 'sem chave', cfg.key ? 'ok' : 'warn');
    await step('Link de reserva com Groq', cfg.groqKey ? 'em espera' : 'não configurado', cfg.groqKey ? 'ok' : 'warn');
    await step('Calibrando reconhecimento de voz (pt-BR)', `palavra de ativação: “${cfg.name || 'Nova'}”`);
    setPct(68, 'PROTOCOLOS DE SEGURANÇA');
    await step('Protocolos de segurança e criptografia', 'confirmação antes de ações de risco');
    await step('Diário de atividade e rotinas', 'local · privado');
    await step('Renderizando interface holográfica', 'HUD v' + (ver || '2'));
    setPct(92, 'FINALIZANDO');
    await type(' ');
    await type('>> Todos os sistemas operacionais.', 'ok'); beep(1600, .08, .03);
    setPct(100, 'PRONTO');
    await sleep(450);
    sideOn = false;
    if (my !== runId) return;

    // logo final
    const end = el.querySelector('#bootEnd'); end.style.display = 'flex';
    end.querySelector('.s2').textContent = `${saud}${nome ? ', ' + nome : ''}. Como posso ajudar?`;
    el.querySelector('#bootSkip').style.display = 'none';
    beep(520, .12, .03); setTimeout(() => beep(1040, .18, .03), 140);
    if (cfg.bootTelaCheia && !DESK && !document.fullscreenElement) {
      end.querySelector('.s3').style.display = 'block';
      state = 'await';
      const t0 = Date.now();
      while (state === 'await' && Date.now() - t0 < 9000 && my === runId) await new Promise(r => setTimeout(r, 100));
    } else await sleep(1500);
    finish(my);
  }

  // pular / entrar
  function onInput(ev) {
    if (el.style.display === 'none' || state === 'off') return;
    if (ev.type === 'keydown' && ev.key === 'F11') return;   // deixa o F11 seguir
    ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation && ev.stopImmediatePropagation();
    if (state === 'await') { goFull(true); state = 'off'; finish(runId); return; }
    if (state === 'armed') { play(true); return; }
    if (state === 'running') { if (ev.type === 'keydown' && !/^(Escape|Enter| )$/.test(ev.key)) return;
      const cav = doCavalo(); if (cav && cav.tocando()) { if (cfg.bootTelaCheia && !DESK) goFull(true); cav.pular(); return; }
      if (window.novaCine && window.novaCine.tocando()) { if (cfg.bootTelaCheia && !DESK) goFull(true); window.novaCine.pular(); return; } skipFast = true; }
  }
  window.addEventListener('keydown', onInput, true);
  el.addEventListener('mousedown', onInput, true);

  /* ---------- tela cheia ---------- */
  function goFull(on) {
    try {
      if (on === undefined) on = !document.fullscreenElement;
      if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } catch (_) {}
  }
  window.novaFullscreen = goFull;
  // tela cheia automática: no app, pede ao Windows um F11 na janela da NOVA (o navegador não deixa entrar sozinho)
  const isFull = () => { try { if (document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches) return true; } catch (_) {}
    return Math.abs(outerWidth - screen.width) <= 4 && Math.abs(outerHeight - screen.height) <= 4; };
  let fullTry = 0;
  // pressiona o F11 no máximo UMA vez por abertura (antes repetia e a tela entrava e saía)
  async function ensureFull(n = 0) {
    if (!cfg.bootTelaCheia || !DESK || isFull()) return;
    const my = ++fullTry;
    await new Promise(r => setTimeout(r, n ? 1200 : 1300));
    if (my !== fullTry || isFull()) return;
    if (document.hidden) { if (n < 6) ensureFull(n + 1); return; }
    let r = null; try { r = await sysCall('ui_janela', { acao: 'telacheia' }); } catch (_) {}
    if (r && /sem-foco/.test(r.estado || '') && n < 3 && my === fullTry) return ensureFull(n + 1);   // só tenta de novo se o F11 nem foi enviado
    if (r && r.estado && !/^(ok|ja|reiniciando)$/.test(r.estado) && my === fullTry) {
      await new Promise(rr => setTimeout(rr, 800));
      if (!isFull()) try { addMsg(`Não consegui abrir em tela cheia (código: ${r.estado}). Se puder, mande um print disto pro suporte. Use F11 por enquanto.`, 'sys'); } catch (_) {}
    }
  }
  window.novaEnsureFull = ensureFull;
  const syncPref = () => { if (DESK) sysCall('ui_janela', { acao: 'pref_telacheia', valor: !!cfg.bootTelaCheia }).catch(() => {}); };
  syncPref();
  const bf = document.createElement('button'); bf.id = 'btnFull'; bf.textContent = '⛶ Tela cheia'; bf.title = 'Tela cheia (F11)';
  bf.onclick = () => { if (DESK && !document.fullscreenElement) sysCall('ui_janela', { acao: 'telacheia', alternar: true }).catch(() => goFull()); else goFull(); };
  const bs = $('btnSettings'); if (bs) bs.parentNode.insertBefore(bf, bs);
  const upd = () => { const f = isFull(); bf.textContent = f ? '⛶ Sair da tela cheia' : '⛶ Tela cheia'; bf.classList.toggle('on', f); };
  document.addEventListener('fullscreenchange', upd); window.addEventListener('resize', () => setTimeout(upd, 150));
  // no app o F11 fica com o próprio navegador (antes a página também entrava em tela cheia e as duas brigavam)
  if (!DESK) window.addEventListener('keydown', e => { if (e.key === 'F11') { e.preventDefault(); goFull(); } });

  /* ---------- comandos vindos do app ---------- */
  window.__novaCmdHandlers = window.__novaCmdHandlers || {};
  window.__novaCmdHandlers.boot = () => { if (!window.__novaVisivel) setVis(true); ensureFull(); if (state === 'armed' || shouldPlay()) play(true); else finish(runId); };
  window.__novaCmdHandlers.preboot = () => { const noMeio = window.novaCine && window.novaCine.tocando(); setVis(false);
    if (noMeio) { window.novaCine.pular(true); runId++; state = 'off'; }   // fechou no meio da abertura: para e já deixa a tela preta pronta
    arm(); };
  window.novaBoot = versao => play(true, versao === 'curta' ? 'curta' : 'completa');

  // ao carregar: escondida → tela preta esperando; aberta direto → toca agora
  if (FUNDO) arm(); else { ensureFull(); if (shouldPlay()) play(true); }
  if (state === 'off') libera();   // sem animação: mostra a interface já

  /* ---------- configurações ---------- */
  const box = document.createElement('div');
  box.innerHTML = `
    <label>Tela de inicialização (ao abrir a janela)</label>
    <select id="cfgBoot"><option value="sempre">Sempre que abrir (completa na 1ª vez do dia, depois a curta)</option><option value="dia">Só na primeira vez do dia</option><option value="off">Desligada</option></select>
    <label>Cena da abertura</label>
    <select id="cfgCena"><option value="cavalo">O cavalo, desenhado pela luz</option><option value="nova">A nova, com a explosão da estrela</option></select>
    <div class="check"><input type="checkbox" id="cfgBootFull"><span>Abrir sempre em tela cheia</span></div>
    <div class="check"><input type="checkbox" id="cfgBootSom"><span>Sons da inicialização</span></div>
    <div class="row" style="margin-top:6px"><button type="button" id="cfgBootTest">▶ Ver a abertura</button><button type="button" id="cfgBootCurta">▶ Ver a versão curta</button></div>`;
  const anchor = $('claudeBox') || $('cfgMusicApp');
  if (anchor) anchor.parentNode.insertBefore(box, anchor);
  $('btnSettings').addEventListener('click', () => { $('cfgBoot').value = cfg.boot || 'sempre'; $('cfgCena').value = cfg.abertura === 'nova' ? 'nova' : 'cavalo'; $('cfgBootFull').checked = !!cfg.bootTelaCheia; $('cfgBootSom').checked = cfg.bootSom !== false; });
  $('cfgBootTest').onclick = () => { $('settings').classList.remove('open'); window.novaBoot(); };
  $('cfgBootCurta').onclick = () => { $('settings').classList.remove('open'); window.novaBoot('curta'); };
  $('cfgSave').addEventListener('click', () => { cfg.boot = $('cfgBoot').value; cfg.abertura = $('cfgCena').value; cfg.bootTelaCheia = $('cfgBootFull').checked; cfg.bootSom = $('cfgBootSom').checked; saveCfg(); syncPref(); if (cfg.bootTelaCheia) ensureFull(); });
})();
