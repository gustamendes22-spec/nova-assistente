/* =====================================================================
   NOVA — recursos extras: bloqueio facial/senha, perfis, Modo Live,
   proatividade (resumo do dia, lembretes, avisos) e atualizações.
   Usa as funções globais do script principal (addMsg, reply, speak,
   sysCall, executeTool, askConfirm, TOOL_DECLS, CONFIRM, etc.).
   ===================================================================== */
(function () {
  const $ = id => document.getElementById(id);
  const today = () => new Date().toISOString().slice(0, 10);
  const store = {
    get(k) { try { return localStorage.getItem('nova.' + k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem('nova.' + k, v); } catch (_) {} },
  };

  // carrega o módulo de rosto
  const fm = document.createElement('script'); fm.type = 'module'; fm.src = 'face.js'; document.head.appendChild(fm);
  const faceReady = new Promise(res => { if (window.FaceAuth) res(); else window.addEventListener('faceauth-ready', res, { once: true }); });

  /* ------------------------------------------------------------------ */
  /* Estilos                                                             */
  /* ------------------------------------------------------------------ */
  const css = document.createElement('style');
  css.textContent = `
  .lock{position:fixed;inset:0;z-index:50;display:none;align-items:center;justify-content:center;
    background:radial-gradient(ellipse at 50% 35%,rgb(var(--c11-33-71)) 0%,rgb(var(--c2-8-20)) 65%)}
  .lock.on{display:flex}
  .lockcard{text-align:center;width:min(440px,92vw)}
  .lockbrand{font-family:Orbitron;letter-spacing:.45em;color:var(--cyan2);font-size:22px;margin-bottom:6px}
  .locksub{font-size:12px;letter-spacing:.2em;color:var(--muted);margin-bottom:26px}
  .facering{position:relative;width:260px;height:260px;margin:0 auto;border-radius:50%;overflow:hidden;
    border:2px solid rgba(var(--c56-214-255),.6);box-shadow:0 0 40px rgba(var(--c56-214-255),.35),inset 0 0 30px rgba(var(--c56-214-255),.2);background:#000}
  .facering video,.facering canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
  .facering::after{content:"";position:absolute;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,var(--cyan),transparent);
    box-shadow:0 0 14px var(--cyan);animation:scan 2s linear infinite}
  .facering.ok{border-color:var(--ok);box-shadow:0 0 50px rgba(77,255,176,.5)}
  .facering.bad{border-color:#ff5a6e;box-shadow:0 0 40px rgba(255,90,110,.45)}
  #lockMsg{margin:18px 0 16px;min-height:22px;color:var(--text);font-size:15px}
  .lockrow{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
  .lockpw{display:none;gap:8px;justify-content:center;margin-top:14px}
  .lockpw.on{display:flex}
  .lockpw input,.sec input,.sec textarea{background:rgba(var(--c2-8-20),.7);border:1px solid var(--line);border-radius:10px;padding:10px 12px;color:var(--text);font:inherit;font-size:14px;outline:none}
  .lockpw input{width:220px}
  .sec .face-mini{position:relative;width:160px;height:160px;border-radius:50%;overflow:hidden;margin:12px auto;border:2px solid rgba(var(--c56-214-255),.5);background:#000;display:none}
  .sec .face-mini.on{display:block}
  .sec .face-mini video,.sec .face-mini canvas{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}
  .sec .stat{font-size:13px;color:var(--muted);margin-top:6px;min-height:18px;text-align:center}
  .sec textarea{width:100%;min-height:70px;resize:vertical}
  .sec .sect{border-top:1px solid var(--line);margin-top:18px;padding-top:12px}
  .sec .btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .msg.live{opacity:.92}
  button.live-on{background:rgba(255,181,71,.15);border-color:var(--warn);color:var(--warn)}
  `;
  document.head.appendChild(css);

  /* ------------------------------------------------------------------ */
  /* Perfil                                                              */
  /* ------------------------------------------------------------------ */
  window.currentProfile = null;
  function applyProfile(p) {
    window.currentProfile = p || null;
    if (!p) return;
    cfg.user = p.apelido || p.nome || cfg.user;
    if (p.cidade) cfg.city = p.cidade;
  }

  /* ------------------------------------------------------------------ */
  /* Tela de bloqueio                                                    */
  /* ------------------------------------------------------------------ */
  const lock = document.createElement('div');
  lock.className = 'lock';
  lock.innerHTML = `
    <div class="lockcard">
      <div class="lockbrand">${cfg.name.toUpperCase()}</div>
      <div class="locksub">IDENTIFICAÇÃO NECESSÁRIA</div>
      <div class="facering" id="lockRing"><video id="lockVideo" playsinline muted></video><canvas id="lockCanvas"></canvas></div>
      <div id="lockMsg">Iniciando…</div>
      <div class="lockrow">
        <button id="lockRetry">🧑 Tentar rosto de novo</button>
        <button id="lockUsePw">🔑 Usar senha mestre</button>
      </div>
      <form class="lockpw" id="lockPwForm" autocomplete="off">
        <input type="password" id="lockPw" placeholder="Senha mestre">
        <button class="primary" type="submit">Entrar</button>
      </form>
    </div>`;
  document.body.appendChild(lock);

  let scanAbort = null;
  window.NovaLocked = false;

  async function faceAttempt() {
    const ring = $('lockRing'); ring.classList.remove('ok', 'bad');
    if (scanAbort) scanAbort.abort();
    scanAbort = new AbortController();
    try {
      await faceReady;
      const d = await FaceAuth.scan({ video: $('lockVideo'), canvas: $('lockCanvas'), signal: scanAbort.signal,
        onStatus: t => { $('lockMsg').textContent = t; } });
      if (!d) { $('lockMsg').textContent = 'Não consegui ler seu rosto. Tente de novo ou use a senha mestre.'; ring.classList.add('bad'); return; }
      const r = await sysCall('seg_desbloquear_rosto', { descritor: Array.from(d), descritores: d.amostras || [] });
      if (r.ok) { ring.classList.add('ok'); $('lockMsg').textContent = `Identidade confirmada: ${r.perfil.nome}.`; setTimeout(() => unlocked(r.perfil, 'rosto'), 700); }
      else {
        ring.classList.add('bad');
        const sem = Math.max(0, Math.round((1 - r.distancia) * 100)), prec = Math.round((1 - (r.limite || 0.52)) * 100);
        $('lockMsg').textContent = `Rosto não reconhecido (semelhança ${sem}%, precisa de ${prec}%). ` + (r.distancia < 0.62 ? 'Está perto: melhore a luz no rosto e tente de novo. Depois de entrar com a senha, cadastre o rosto de novo em Segurança.' : 'Tente de novo ou use a senha mestre.');
      }
    } catch (e) {
      ring.classList.add('bad');
      $('lockMsg').textContent = /Permission|NotAllowed/i.test(e.name + e.message) ? 'Sem acesso à câmera. Use a senha mestre.' : e.message;
    }
  }
  $('lockRetry').onclick = faceAttempt;
  $('lockUsePw').onclick = () => { $('lockPwForm').classList.add('on'); $('lockPw').focus(); };
  $('lockPwForm').onsubmit = async e => {
    e.preventDefault();
    try {
      const r = await sysCall('seg_desbloquear_senha', { senha: $('lockPw').value });
      $('lockPw').value = '';
      unlocked(r.perfil, 'senha');
    } catch (err) { $('lockMsg').textContent = err.message; }
  };

  function showLock() {
    window.NovaLocked = true;
    window.novaUltimaFala = null;
    window.novaPresenca?.recolherProjecao();
    window.novaVisuais?.limparDestaque();
    window.novaAtalhos?.fechar();
    window.novaPresenca?.cancelarPesquisa();
    window.novaPresenca?.fechar();
    if (window.Live && Live.on) liveStop();
    speechSynthesis.cancel();
    $('lockPwForm').classList.remove('on');
    lock.classList.add('on');
    faceWhenReady();
  }
  // só liga a câmera quando a janela estiver na tela e a abertura tiver terminado (antes lia escondida e já falhava)
  let readyTimer = null;
  function faceWhenReady() {
    clearInterval(readyTimer);
    if (scanAbort) scanAbort.abort();
    $('lockMsg').textContent = 'Preparando o reconhecimento facial…';
    const ok = () => window.novaPronta ? window.novaPronta() : !/[?&]fundo=1/.test(location.search);
    if (ok()) return faceAttempt();
    readyTimer = setInterval(() => { if (!window.NovaLocked) return clearInterval(readyTimer); if (ok()) { clearInterval(readyTimer); faceAttempt(); } }, 400);
  }
  window.addEventListener('nova-escondida', () => { if (window.NovaLocked && lock.classList.contains('on')) faceWhenReady(); });
  window.lockNova = async function () {
    try { await sysCall('seg_bloquear', {}); } catch (_) {}
    const st = await sysCall('seg_status', {}).catch(() => null);
    if (st && st.configurado) showLock();
    else reply('O bloqueio ainda não está ativado. Abra Configurar, Segurança e perfil, para criar sua senha mestre e cadastrar seu rosto.');
  };
  function unlocked(perfil, how) {
    if (scanAbort) scanAbort.abort();
    lock.classList.remove('on');
    window.NovaLocked = false;
    applyProfile(perfil);
    window.novaPresenca?.tom('rosto');
    dispatchEvent(new Event('nova-desbloqueada'));
    startSession(true);
    // pedido feito por voz enquanto estava bloqueada ("Nova, …"): executa agora que confirmou quem é
    const p = pedidoBloq; pedidoBloq = null;
    if (p && Date.now() - p.t < 3 * 60000) setTimeout(() => { if (p.texto) processInput(p.texto); else if (window.novaLiveWake && window.novaLiveWake('')) {} else speak('Pode falar.'); }, 1800);
  }
  // bloqueada, ela continua ouvindo SÓ o nome: ao ouvir "Nova", abre a janela e confere o rosto; nada é executado antes disso
  let pedidoBloq = null;
  window.novaPedidoBloqueada = texto => {
    pedidoBloq = { texto: String(texto || '').trim(), t: Date.now() };
    sysCall('ui_comando', { cmd: 'abrir_nova' }).catch(() => {});
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance('Só um instante, vou confirmar que é você.'); u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch (_) {}
    if (lock.classList.contains('on')) setTimeout(faceWhenReady, 900); else showLock();
  };

  /* ------------------------------------------------------------------ */
  /* Janela de segurança e perfil                                        */
  /* ------------------------------------------------------------------ */
  const sec = document.createElement('div');
  sec.className = 'modal sec'; sec.id = 'secModal';
  sec.innerHTML = `<div class="card">
    <h3>SEGURANÇA E PERFIL</h3>
    <p class="sub" id="secIntro"></p>
    <div id="secSetup">
      <label>Seu nome</label><input id="secName" placeholder="ex.: Gustavo">
      <label>Crie uma senha mestre (use se o rosto não funcionar)</label><input id="secPw1" type="password">
      <label>Repita a senha</label><input id="secPw2" type="password">
      <div class="btns"><button class="primary" id="secActivate">Ativar bloqueio</button></div>
    </div>
    <div id="secMain">
      <label>Nome</label><input id="secPName">
      <label>Como devo te chamar</label><input id="secPNick" placeholder="ex.: Gu, chefe…">
      <label>Sua cidade</label><input id="secPCity">
      <label>Coisas que eu devo saber sobre você (preferências, trabalho, rotina)</label><textarea id="secPNotes"></textarea>
      <div class="btns"><button class="primary" id="secSaveProfile">Salvar perfil</button></div>
      <div class="sect">
        <div id="secFaces" class="stat" style="text-align:left"></div>
        <div class="btns">
          <button id="secEnroll">🧑 Cadastrar / recadastrar meu rosto</button>
          <button id="secAddPerson">➕ Cadastrar outra pessoa</button>
          <button id="secLockNow">🔒 Bloquear agora</button>
        </div>
      </div>
      <div class="sect">
        <label>Trocar senha mestre</label>
        <div class="btns"><input id="secOld" type="password" placeholder="Senha atual"><input id="secNew" type="password" placeholder="Nova senha"><button id="secChangePw">Trocar</button></div>
        <div class="btns"><button id="secDisable">Desativar bloqueio</button></div>
      </div>
    </div>
    <div class="face-mini" id="secFace"><video id="secVideo" playsinline muted></video><canvas id="secCanvas"></canvas></div>
    <div class="stat" id="secStat"></div>
    <div class="row"><button id="secClose">Fechar</button></div>
  </div>`;
  document.body.appendChild(sec);

  async function refreshSec() {
    const st = await sysCall('seg_status', {});
    $('secSetup').style.display = st.configurado ? 'none' : '';
    $('secMain').style.display = st.configurado ? '' : 'none';
    $('secIntro').textContent = st.configurado
      ? 'Ao abrir, a NOVA pede seu rosto ou a senha mestre. Bloqueada, ela não mexe no computador.'
      : 'Ative o bloqueio: a NOVA vai reconhecer seu rosto e carregar seu perfil. O reconhecimento facial é prático, mas a proteção forte é a senha mestre.';
    if (st.configurado) {
      const p = st.perfil || {};
      $('secPName').value = p.nome || ''; $('secPNick').value = p.apelido || ''; $('secPCity').value = p.cidade || ''; $('secPNotes').value = p.notas || '';
      $('secFaces').textContent = 'Pessoas cadastradas: ' + st.perfis.map(x => `${x.nome} (${x.rostos ? 'rosto ok' : 'sem rosto'})`).join(', ');
    }
    return st;
  }
  async function doEnroll(perfil_id, nome, substituir) {
    $('secFace').classList.add('on');
    try {
      await faceReady;
      const ds = await FaceAuth.enroll({ video: $('secVideo'), canvas: $('secCanvas'), onStatus: t => { $('secStat').textContent = t; } });
      if (!ds) { $('secStat').textContent = 'Não consegui capturar o rosto. Tente com mais luz.'; return; }
      const r = await sysCall('seg_cadastrar_rosto', { perfil_id, nome, descritores: ds, substituir: !!substituir });
      $('secStat').textContent = `Rosto de ${r.perfil.nome} cadastrado!`;
      speak(`Pronto. Agora eu reconheço ${r.perfil.nome}.`);
    } catch (e) { $('secStat').textContent = e.message; }
    finally { $('secFace').classList.remove('on'); refreshSec(); }
  }
  async function openSec() {
    $('settings').classList.remove('open');
    sec.classList.add('open'); $('secStat').textContent = '';
    try { await refreshSec(); } catch (e) { $('secStat').textContent = e.message; }
  }
  $('secClose').onclick = () => { FaceAuth && FaceAuth.stop && FaceAuth.stop(); sec.classList.remove('open'); };
  $('secActivate').onclick = async () => {
    if ($('secPw1').value !== $('secPw2').value) return ($('secStat').textContent = 'As senhas não são iguais.');
    try {
      const r = await sysCall('seg_definir_senha', { senha: $('secPw1').value, nome: $('secName').value.trim() || 'Usuário' });
      applyProfile(r.perfil);
      $('secPw1').value = $('secPw2').value = '';
      $('secStat').textContent = 'Senha criada! Agora vou cadastrar seu rosto: olhe para a câmera.';
      await refreshSec();
      doEnroll(r.perfil.id);
    } catch (e) { $('secStat').textContent = e.message; }
  };
  $('secSaveProfile').onclick = async () => {
    try {
      const r = await sysCall('seg_salvar_perfil', { nome: $('secPName').value, apelido: $('secPNick').value, cidade: $('secPCity').value, notas: $('secPNotes').value });
      applyProfile(r.perfil); setBrand(); $('secStat').textContent = 'Perfil salvo.';
    } catch (e) { $('secStat').textContent = e.message; }
  };
  // recadastrar o próprio rosto começa do zero (apaga leituras antigas que podiam estar atrapalhando)
  $('secEnroll').onclick = () => doEnroll(window.currentProfile && window.currentProfile.id, undefined, true);
  $('secAddPerson').onclick = () => {
    const n = ($('secPName').value || '').trim();
    $('secStat').textContent = 'Digite o nome da nova pessoa no campo "Nome" e clique de novo.';
    if (!sec.dataset.adding) { sec.dataset.adding = '1'; $('secPName').value = ''; $('secPName').focus(); return; }
    delete sec.dataset.adding;
    if (!n) return;
    doEnroll(null, n);
  };
  $('secLockNow').onclick = () => { sec.classList.remove('open'); window.lockNova(); };
  $('secChangePw').onclick = async () => {
    try { await sysCall('seg_definir_senha', { senha_atual: $('secOld').value, senha: $('secNew').value }); $('secOld').value = $('secNew').value = ''; $('secStat').textContent = 'Senha trocada.'; }
    catch (e) { $('secStat').textContent = e.message; }
  };
  $('secDisable').onclick = async () => {
    const ok = await askConfirm('Desativar o bloqueio? A NOVA vai abrir sem pedir rosto nem senha. Digite a senha atual no campo "Senha atual" antes de confirmar.', 'Quer mesmo desativar o bloqueio?');
    if (!ok) return;
    try { await sysCall('seg_desativar', { senha: $('secOld').value }); $('secOld').value = ''; $('secStat').textContent = 'Bloqueio desativado.'; refreshSec(); }
    catch (e) { $('secStat').textContent = e.message; }
  };
  if ($('cfgSecurity')) $('cfgSecurity').onclick = openSec;
  if ($('cfgUpdate')) $('cfgUpdate').onclick = async () => {
    try { const r = await sysCall('verificar_atualizacoes', {}); addMsg(`Versão atual: ${r.versao_atual}. ${r.aviso}`, 'sys'); }
    catch (e) { addMsg('Erro: ' + e.message, 'sys'); }
  };

  /* ------------------------------------------------------------------ */
  /* Modo Live (Gemini Live API)                                         */
  /* ------------------------------------------------------------------ */
  const Live = window.Live = { on: false, ws: null, reconnects: 0 };
  const WS_URL = k => `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(k)}`;
  const LIVE_FALLBACK = 'gemini-2.5-flash-native-audio-preview-12-2025';

  async function liveModelName() {
    if (cfg.liveModel) return cfg.liveModel;
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cfg.key)}&pageSize=300`);
      const j = await r.json();
      const ms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('bidiGenerateContent')).map(m => m.name.replace(/^models\//, ''));
      const native = ms.filter(n => /native-audio/.test(n));
      const pick = (native.length ? native : ms).sort().reverse()[0];
      return pick || LIVE_FALLBACK;
    } catch (_) { return LIVE_FALLBACK; }
  }
  /* ▶ Ouvir uma voz do Live (Configurar): uma conexão curta só para ela dizer uma frase. O áudio fica guardado na memória,
     então ouvir de novo a mesma voz não gasta cota. Não mexe no Live de verdade (conexão e AudioContext próprios). */
  const amostrasLive = {};
  window.novaOuvirVozLive = async function (voz, frase) {
    if (!cfg.key) throw new Error('Para ouvir as vozes do modo ao vivo, cole sua chave do Gemini em Configurar.');
    if (Live.on) throw new Error('Desligue o modo ao vivo para ouvir as outras vozes.');
    const chave = voz + '|' + frase;
    if (!amostrasLive[chave]) amostrasLive[chave] = new Promise(async (ok, falha) => {
      const partes = []; let fim = false;
      const ws = new WebSocket(window.novaLiveUrl ? await window.novaLiveUrl() : WS_URL(cfg.key));
      const t = setTimeout(() => { try { ws.close(); } catch (_) {} if (!fim) falha(new Error('O Gemini demorou para responder. Tente de novo.')); }, 25000);
      const model = await liveModelName();
      ws.onopen = () => ws.send(JSON.stringify({ setup: { model: 'models/' + model,
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voz } } } },
        systemInstruction: { parts: [{ text: 'Você só lê em voz alta, em português do Brasil, com naturalidade e simpatia, exatamente a frase que receber. Não acrescente nada nem responda a ela.' }] } } }));
      ws.onmessage = async ev => {
        let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text()); } catch (_) { return; }
        if (m.setupComplete) ws.send(JSON.stringify({ clientContent: { turns: [{ role: 'user', parts: [{ text: 'Leia: ' + frase }] }], turnComplete: true } }));
        const sc = m.serverContent;
        if (sc) {
          for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) if (p.inlineData && /audio/.test(p.inlineData.mimeType || '')) partes.push(bytesFromB64(p.inlineData.data));
          if (sc.turnComplete) { fim = true; clearTimeout(t); try { ws.close(); } catch (_) {} partes.length ? ok(partes) : falha(new Error('A voz não veio. Tente de novo.')); }
        }
      };
      ws.onclose = ev => { clearTimeout(t); if (!fim) falha(new Error('Não consegui ouvir essa voz' + (ev.reason ? ': ' + ev.reason : '.'))); };
      ws.onerror = () => {};
    });
    let partes;
    try { partes = await amostrasLive[chave]; } catch (e) { delete amostrasLive[chave]; throw e; }
    const total = partes.reduce((n, u) => n + Math.floor(u.length / 2), 0);
    const ctx = new AudioContext({ sampleRate: 24000 }), buf = ctx.createBuffer(1, total, 24000), ch = buf.getChannelData(0);
    let i = 0; for (const u of partes) { const a = new Int16Array(u.buffer, u.byteOffset, Math.floor(u.length / 2)); for (let k = 0; k < a.length; k++) ch[i++] = a[k] / 0x8000; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
    const fecharCtx = () => { if (ctx.state !== 'closed') ctx.close().catch(() => {}); };
    if (window.novaOuvirVozLive.parar) window.novaOuvirVozLive.parar();
    window.novaOuvirVozLive.parar = () => { try { src.stop(); } catch (_) {} fecharCtx(); window.novaOuvirVozLive.parar = null; };
    return new Promise(res => { src.onended = () => { fecharCtx(); res(); }; src.start(); });
  };
  // conexão de trabalho do Live (public/nova-live-trabalho.js): mesmo endereço e modelo da conversa por voz
  window.novaLiveConexao = async () => ({ url: window.novaLiveUrl ? await window.novaLiveUrl() : WS_URL(cfg.key), modelo: await liveModelName() });
  function b64FromBytes(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function bytesFromB64(b) { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

  function send(o) { if (Live.ws && Live.ws.readyState === 1) Live.ws.send(JSON.stringify(o)); }
  window.liveSendVideo = (mime, data) => send({ realtimeInput: { video: { mimeType: mime, data } } });
  window.liveSendText = text => send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } });
  window.liveAnnounce = text => send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `[Aviso do sistema — diga isto ao usuário com suas palavras, de forma breve]: ${text}` }] }], turnComplete: true } });

  const filtroNivel = () => ['desligado', 'normal', 'forte'].includes(cfg.liveFiltro) ? cfg.liveFiltro : 'normal';
  window.novaFiltroNivel = filtroNivel;
  const escuta = window.NovaEscuta.criarJanela();
  const modoAtencao = () => window.NovaEscuta.modo(cfg.liveAtencao);
  const comChamada = () => modoAtencao() !== 'livre';
  function mostrarEscuta(ativa) {
    const btn = $('btnLiveEscuta');
    btn.hidden = !Live.on || !comChamada();
    btn.textContent = ativa ? '⏸ Voltar à espera' : '🎙 Abrir escuta';
    btn.setAttribute('aria-pressed', String(ativa));
    if (Live.on && Live.__setupOk && comChamada() && !falandoAgora()) {
      setState(ativa ? 'listening' : 'idle', ativa ? 'Live ouvindo' : 'Live em espera');
    }
  }
  function fecharEscuta() {
    escuta.fechar();
    Live.seguirConversa = false;
    if (Live.audioEnviado) send({ realtimeInput: { audioStreamEnd: true } });
    Live.audioEnviado = false;
    if (Live.gate) { Live.gate.antes = []; Live.gate.aberto = false; Live.gate.ate = 0; }
    mostrarEscuta(false);
  }
  function abrirEscuta() {
    if (!Live.on || !Live.__setupOk || window.NovaLocked || window.novaPresenca?.privada) return;
    if (!comChamada()) { if (falandoAgora()) interromperNova(); return; }
    if (falandoAgora()) interromperNova();
    Live.pausaTurno = false;
    escuta.abrir(Date.now());
    Live.seguirConversa = modoAtencao() === 'chamar';
    mostrarEscuta(true);
  }
  function pausaSolicitada() {
    const emTurno = Live.audioEnviado || Live.awaiting || falandoAgora();
    if (falandoAgora()) interromperNova();
    fecharEscuta();
    Live.pausaTurno = !!emTurno;
    Live.waitSince = 0;
    Live.awaiting = false;
  }
  $('btnLiveEscuta').onclick = () => escuta.ativa(Date.now()) ? pausaSolicitada() : abrirEscuta();
  window.novaLiveEscutar = abrirEscuta;
  window.novaLiveAtencaoMudou = () => {
    if (!Live.on) return;
    fecharEscuta();
    iniciarInterrupcao();
  };
  async function startMic() {
    const ws = Live.ws;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    if (!Live.on || ws !== Live.ws) { stream.getTracks().forEach(t => t.stop()); return false; }
    Live.stream = stream;
    const micCtx = Live.micCtx = new AudioContext({ sampleRate: 16000 });
    const code = `class P extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice(0));return true}}registerProcessor('pcm-cap',P);`;
    const workletUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    try { await micCtx.audioWorklet.addModule(workletUrl); }
    finally { URL.revokeObjectURL(workletUrl); }
    if (!Live.on || ws !== Live.ws || Live.micCtx !== micCtx) return false;
    const src = Live.micCtx.createMediaStreamSource(Live.stream);
    const node = new AudioWorkletNode(Live.micCtx, 'pcm-cap');
    const mute = Live.micCtx.createGain(); mute.gain.value = 0;
    src.connect(node); node.connect(mute); mute.connect(Live.micCtx.destination);
    let chunks = [], n = 0;
    const gate = Live.gate = { piso: 0.002, aberto: false, ate: 0, antes: [], abriu: 0 };
    const envia = pcm => { Live.audioEnviado = true; send({ realtimeInput: { audio: { data: b64FromBytes(new Uint8Array(pcm.buffer)), mimeType: 'audio/pcm;rate=16000' } } }); };
    node.port.onmessage = e => {
      if (!Live.on || Live.micCtx !== micCtx) return;
      if (comChamada() && (!escuta.ativa(Date.now()) || window.NovaLocked || window.novaPresenca?.privada)) {
        if (Live.audioEnviado || gate.aberto) fecharEscuta();
        chunks = []; n = 0;
        return;
      }
      chunks.push(e.data); n += e.data.length;
      if (n < 1600) return;                                  // ~100 ms
      const pcm = new Int16Array(n); let o = 0, soma = 0;
      for (const c of chunks) for (let i = 0; i < c.length; i++) { const v = Math.max(-1, Math.min(1, c[i])); soma += v * v; pcm[o++] = v < 0 ? v * 0x8000 : v * 0x7fff; }
      chunks = []; n = 0;
      const nivel = filtroNivel();
      if (nivel === 'desligado' && !comChamada()) return envia(pcm);
      // portão de ruído: só passa som bem acima do ruído de fundo (TV, ventilador, teclado); o resto vira silêncio
      const rms = Math.sqrt(soma / pcm.length), agora = Date.now();
      const falandoNova = falandoAgora();
      // limite: acima do ruído de fundo, mas nunca alto demais (antes a voz baixa podia ser "aprendida" como ruído e o microfone ficava surdo)
      const lim = Math.min(nivel === 'forte' ? 0.03 : 0.016, Math.max(gate.piso * (nivel === 'forte' ? 4 : 2.5), nivel === 'forte' ? 0.012 : 0.005));
      if (rms > lim * 1.6) Live.altoEm = agora;
      if (falandoNova && !Live.cortado) {   // ela falando: outras vozes não interrompem (só o nome dela / "espera", pelo reconhecedor local)
        gate.aberto = false; gate.antes.push(pcm); if (gate.antes.length > 3) gate.antes.shift();
        return envia(new Int16Array(pcm.length));
      }
      if (rms > lim) { if (!gate.aberto) { gate.aberto = true; gate.abriu = Date.now(); gate.antes.forEach(envia); } gate.ate = agora + (nivel === 'forte' ? 600 : 800); }
      else if (gate.aberto && agora > gate.ate) gate.aberto = false;
      // ruído de fundo: acompanha devagar quando ninguém fala
      if (!gate.aberto && !falandoNova) gate.piso = Math.min(nivel === 'forte' ? 0.008 : 0.005, rms < gate.piso ? gate.piso * 0.7 + rms * 0.3 : gate.piso * 0.995 + rms * 0.005);
      gate.antes.push(pcm); if (gate.antes.length > 3) gate.antes.shift();   // ~300 ms antes, para não cortar o começo da fala
      Live.nivelMic = rms; Live.portaoAberto = gate.aberto;
      envia(gate.aberto ? pcm : new Int16Array(pcm.length));
    };
    Live.playCtx = new AudioContext({ sampleRate: 24000 });
    Live.nextT = 0; Live.sources = []; Live.cortado = false;
    return true;
  }
  // interromper a NOVA só com o nome dela ou "para/espera/chega" (outras pessoas falando não cortam a explicação)
  function iniciarInterrupcao() {
    pararInterrupcao();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || (filtroNivel() === 'desligado' && !comChamada())) return;
    const nome = norm(cfg.name || 'nova');
    const CORTA = new RegExp(`\\b(${nome}|pare|para ai|espera|espere|chega|silencio|cala a boca|perai|pera ai|stop)\\b`);
    const r = new SR(); r.lang = 'pt-BR'; r.continuous = true; r.interimResults = !comChamada();
    r.onresult = ev => {
      if (!Live.on || Live.interr !== r) return;
      if (comChamada()) {
        if (window.NovaLocked || window.novaPresenca?.privada) return;
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          if (!ev.results[i].isFinal) continue;
          const pedido = window.NovaEscuta.chamado(ev.results[i][0].transcript, cfg.name);
          if (pedido === null) continue;
          if (/^(pausa|pause|feche a escuta|volte a espera|pare)([.!?]|$)/.test(norm(pedido))) {
            pausaSolicitada();
          } else if (pedido) {
            const jaOuvindo = escuta.ativa(Date.now()) && !falandoAgora();
            if (window.novaCapturarCotacao?.(pedido) || window.novaCapturarLista?.(pedido)) { pausaSolicitada(); return; }
            if (jaOuvindo) return; // o Gemini já recebeu o áudio deste turno
            if (falandoAgora()) interromperNova();
            fecharEscuta();
            Live.seguirConversa = modoAtencao() === 'chamar';
            Live.cortado = false; Live.pausaTurno = false;
            window.liveSendText(pedido);
            mostrarEscuta(escuta.ativa(Date.now()));
          } else abrirEscuta();
          return;
        }
        return;
      }
      if (!falandoAgora()) return;
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        // só o começo da frase (ela mesma falando gera frases longas) e com voz forte perto do microfone
        const ini = norm(ev.results[i][0].transcript).split(' ').slice(0, 3).join(' ');
        if (CORTA.test(ini) && Date.now() - (Live.altoEm || 0) < 1500) { interromperNova(); break; }
      }
    };
    r.onend = () => { if (Live.on && Live.interr === r) setTimeout(() => { if (Live.on && Live.interr === r) { try { r.start(); } catch (_) {} } }, 250); };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        pararInterrupcao();
        if (comChamada()) addMsg('O reconhecimento do nome está indisponível. Use Abrir escuta no Live.', 'sys');
      }
    };
    Live.interr = r; try { r.start(); } catch (_) {}
  }
  function pararInterrupcao() { const r = Live.interr; Live.interr = null; if (r) { r.onend = null; try { r.abort(); } catch (_) {} } }
  function interromperNova() {
    Live.cortado = true; clearTimeout(Live.cortadoT); Live.cortadoT = setTimeout(() => { Live.cortado = false; }, 6000);   // nunca fica mudo por mais que isso
    stopPlayback();
    if (Live.gate && !comChamada()) { Live.gate.aberto = true; Live.gate.ate = Date.now() + 1500; (Live.gate.antes || []).forEach(p => send({ realtimeInput: { audio: { data: b64FromBytes(new Uint8Array(p.buffer)), mimeType: 'audio/pcm;rate=16000' } } })); }
  }
  window.novaInterromper = interromperNova;
  function falandoAgora() {
    const c = Live.playCtx; if (!c) return false;
    if (c.state === 'suspended') { try { c.resume(); } catch (_) {} }
    const f = (Live.sources || []).length > 0 && (Live.nextT || 0) > c.currentTime + 0.02;
    if (!f) { Live.falandoDesde = 0; if ((Live.sources || []).length && c.currentTime > (Live.nextT || 0) + 1) Live.sources = []; return false; }
    if (!Live.falandoDesde) Live.falandoDesde = Date.now();
    return Date.now() - Live.falandoDesde < 60000;   // segurança: nunca "falando" por mais de 1 min seguido
  }
  window.novaFalandoAgora = falandoAgora;
  function play(b64) {
    if (Live.cortado) return;   // foi interrompida: descarta o resto da fala desta vez
    const ctx = Live.playCtx; if (!ctx) return;
    const u = bytesFromB64(b64); const i16 = new Int16Array(u.buffer, u.byteOffset, Math.floor(u.length / 2));
    const buf = ctx.createBuffer(1, i16.length, 24000); const ch = buf.getChannelData(0);
    let energia = 0;
    const ganho = window.novaPresenca?.noite() ? .26 : 1;
    for (let i = 0; i < i16.length; i++) { ch[i] = ganho*i16[i]/0x8000; energia += ch[i]*ch[i]; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
    Live.nextT = Math.max(ctx.currentTime + 0.02, Live.nextT);
    src.nivel = Math.min(1, Math.sqrt(energia / (i16.length || 1))*6);
    src.inicio = Live.nextT;
    src.start(Live.nextT); Live.nextT += buf.duration;
    Live.sources.push(src); Live.last = Date.now(); setState('speaking');
    if (!Live.interr) iniciarInterrupcao();
    src.onended = () => { Live.sources = Live.sources.filter(x => x !== src); if (!Live.sources.length) { if (Live.on) setState('listening', 'Ao vivo'); setTimeout(() => { if (!(Live.sources || []).length) pararInterrupcao(); }, 700); } };
  }
  function stopPlayback() { (Live.sources || []).forEach(s => { try { s.stop(); } catch (_) {} }); Live.sources = []; Live.nextT = 0; pararInterrupcao(); if (Live.on) setState('listening', 'Ao vivo'); }

  // transcrições na tela
  let uB = null, bB = null, uT = '', bT = '';
  const cleanT = t => String(t || '').replace(/<\/?(ctrl\d+|noise|unk|silence|pad|music|laugh\w*|breath\w*|cough)>/gi, '').replace(/\[(noise|music|silence|inaudible)\]/gi, '');
  function liveUser(t) { t = cleanT(t); if (!t.trim() && !uT) return; clearTimeout(Live.promessaT); Live.last = Date.now(); Live.awaiting = true; uT += t;
    if (uT.trim().split(/\s+/).length >= 2 || uT.trim().length >= 8) { Live.waitSince = Date.now(); Live.waitText = uT.trim(); Live.tentativa = 0; } if (!uB) { uB = addMsg('', 'user'); uB.classList.add('live'); } uB.textContent = uT.trim(); heardEl.innerHTML = '“<em>' + escapeHtml(uT.trim()) + '</em>”'; logEl.scrollTop = logEl.scrollHeight;
    if (pendingConfirm) { const n = norm(uT); if (/\b(sim|pode|confirmo|claro|isso|manda)\b/.test(n)) pendingConfirm(true); else if (/\b(nao|cancela|deixa|para)\b/.test(n)) pendingConfirm(false); } }
  function liveBot(t) { t = cleanT(t); if (!t.trim() && !bT) return; Live.last = Date.now(); Live.awaiting = false; bT += t; if (!bB) { bB = addMsg('', 'bot'); bB.classList.add('live'); } bB.textContent = bT.trim(); logEl.scrollTop = logEl.scrollHeight; }
  // no filtro forte a IA pode ficar calada de propósito (conversa com outra pessoa): só cobra se chamaram ela ou se ela tinha perguntado algo
  function falouComNova(t) { return filtroNivel() !== 'forte' || Live.semProativo || Live.perguntou || norm(t).includes(norm(cfg.name || 'nova')); }
  function liveTurnDone() { Live.last = Date.now(); if (bT) Live.awaiting = false;
    if (Live.auto && uT && /^\s*(tchau|valeu|obrigad[oa]|brigad[oa]|e so isso|é só isso|so isso|pode ir|ate mais|até mais|nada nao|nada não)\b/i.test(uT.trim())) Live.bye = true;
    if (window.novaGuard && uT && bT) window.novaGuard(uT, bT);
    // a IA disse que ia fazer algo ("vou perguntar ao Claude…") mas não chamou nenhuma ferramenta: cobra na hora
    if (bT && !Live.turnoComFerramenta && window.novaPrometeuSemFazer && window.novaPrometeuSemFazer(bT) && Live.on && !Live.cobrou) {
      const falado = bT; clearTimeout(Live.promessaT);
      Live.promessaT = setTimeout(() => {
        if (!Live.on || Live.turnoComFerramenta || Live.busyTools || pendingConfirm) return;
        Live.cobrou = true; Live.awaiting = true; Live.waitSince = Date.now(); Live.waitText = falado;
        send({ clientContent: { turns: [{ role: 'user', parts: [{ text: '[Sistema: você disse que ia fazer (ou que já fez) isso, mas nenhuma ferramenta foi chamada — nada foi feito de verdade. Chame a ferramenta AGORA, sem perguntar de novo e sem avisar que vai fazer. Se não der, diga que não fez.]' }] }], turnComplete: true } });
      }, 1200);
    }
    // turno terminou sem a IA dizer nada (acontece no Live): reenvia o pedido em ~1,5 s em vez de deixar o usuário repetindo
    if (uT && !bT && !Live.turnoComFerramenta && Live.on && falouComNova(uT)) {
      const pedido = uT.trim(), marca = Live.saida || 0;
      if (pedido.split(/\s+/).length >= 2 || pedido.length >= 8) setTimeout(() => {
        if (!Live.on || (Live.saida || 0) !== marca || Live.busyTools || pendingConfirm || falandoAgora() || !Live.ws || Live.ws.readyState !== 1) return;
        Live.waitSince = Date.now(); Live.waitText = pedido; Live.awaiting = true; Live.tentativa = 1;
        send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `[O usuário disse: "${pedido}". Você não respondeu. Responda agora.]` }] }], turnComplete: true } });
      }, 1500);
    }
    if (bT) Live.perguntou = /\?\s*$/.test(bT.trim());
    if (uT) { Live.turnoComFerramenta = false; Live.cobrou = false; }
    uB = bB = null; uT = bT = ''; }

  async function handleToolCalls(calls) {
    // conta as ações em andamento (podem ser várias ao mesmo tempo): só fica "livre" quando todas terminarem
    Live.last = Date.now(); Live.nTools = (Live.nTools || 0) + 1; Live.busyTools = true; Live.awaiting = true; Live.turnoComFerramenta = true; clearTimeout(Live.promessaT);
    try { return await handleToolCallsInner(calls); } finally { Live.nTools = Math.max(0, (Live.nTools || 1) - 1); Live.busyTools = Live.nTools > 0; Live.last = Date.now(); }
  }
  async function handleToolCallsInner(calls) {
    const responses = [];
    for (const fc of calls) {
      const { id, name, args = {} } = fc;
      let response;
      const chave = name + ':' + JSON.stringify(args);
      // a lista está sendo montada em segundo plano: o Live principal não mexe no navegador nem na lista (as duas se atropelavam)
      if (window.__novaNavegando?.ocupado?.() && /^(fazer_lista|navegador_(abrir|ler|procurar|rolar|clicar|digitar|voltar|extrair_itens)|lista_(criar|adicionar|adicionar_da_pagina|concluir|atualizar_iniciar))$/.test(name)) { responses.push({ id, name, response: { aviso: 'A NOVA já está montando a lista sozinha em segundo plano (tela Navegando). NÃO navegue nem mexa na lista; diga ao usuário em 1 frase que está montando e que avisa quando terminar.' } }); continue; }
      if ((Live.rodando ||= new Set()).has(chave)) { responses.push({ id, name, response: { aviso: 'Essa mesma ação já está em andamento (por exemplo, esperando o login). Avise o usuário e aguarde terminar; não chame de novo.' } }); continue; }
      const conf = CONFIRM[name] && CONFIRM[name](args);
      if (conf) {
        const [txt] = conf;
        const ok = await askConfirm(txt + '\n(diga "sim" ou "não", ou clique)');
        if (!ok) { responses.push({ id, name, response: { cancelado: 'O usuário NÃO autorizou.' } }); continue; }
      }
      // no Live a IA fica calada enquanto a ação roda: mostra que está fazendo
      const aviso = setTimeout(() => { try { addMsg('⏳ ' + ((typeof ACTION_LABEL !== 'undefined' && ACTION_LABEL[name]) || name) + '…', 'sys'); } catch (_) {} }, 2500);
      try {
        Live.rodando.add(chave);
        window.__iaChamando = true;
        const exec = executeTool(name, args).finally(() => { clearTimeout(aviso); Live.rodando.delete(chave); });
        window.__iaChamando = false;
        // enquanto uma ação não termina, o Live fica sem responder nada; se demorar, devolve "em andamento" e avisa o resultado depois
        const DEMORA = Symbol('demora');
        // navegar e montar listas: cada passo precisa do resultado inteiro da página, então espera mais (até 25 s)
        const limite = /^(navegador_|lista_)/.test(name) ? 25000 : 9000;
        let r = await Promise.race([exec, new Promise(ok => setTimeout(() => ok(DEMORA), limite))]);
        if (r === DEMORA) {
          const rotulo = (typeof ACTION_LABEL !== 'undefined' && ACTION_LABEL[name]) || name;
          exec.then(res => {
            logAction(name, args, res);
            const txt = JSON.stringify(res && typeof res === 'object' ? { ...res, __imagem: undefined } : { resultado: res }).slice(0, 1800);
            if (Live.on && window.liveAnnounce) window.liveAnnounce(`A ação "${rotulo}" (${name}) que estava em andamento TERMINOU. Resultado: ${txt}. Conte ao usuário o resultado, curto.`);
            else addMsg('✅ ' + rotulo + ' terminou.', 'sys');
          }, e => { addMsg('⚠ ' + e.message, 'sys'); if (Live.on && window.liveAnnounce) window.liveAnnounce(`A ação "${rotulo}" falhou: ${e.message}`); });
          responses.push({ id, name, response: { em_andamento: true, instrucao: 'A ação ainda está rodando. Diga em UMA frase curta que está fazendo e que avisa quando terminar. NÃO chame de novo nem diga que terminou; o resultado chega depois numa mensagem do sistema.' } });
          continue;
        }
        logAction(name, args, r);
        if (r && r.__imagem) { send({ realtimeInput: { video: { mimeType: r.__imagem.mime, data: r.__imagem.data } } }); r = { ...r, __imagem: undefined, imagem: 'A imagem (tela ou câmera) foi enviada no vídeo agora; analise-a.' }; }
        response = (r && typeof r === 'object' && !Array.isArray(r)) ? r : { resultado: r };
      }
      catch (e) { response = { erro: e.message }; addMsg('⚠ ' + e.message, 'sys'); }
      responses.push({ id, name, response });
    }
    Live.last = Date.now(); Live.waitSince = Date.now(); send({ toolResponse: { functionResponses: responses } });
  }

  async function onMessage(ev) {
    let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text()); } catch (_) { return; }
    // só conta como resposta quando a IA realmente falou/escreveu/chamou ferramenta (um turno vazio NÃO conta)
    { const c = m.serverContent; if (m.toolCall || (c && ((c.outputTranscription && c.outputTranscription.text) || (c.modelTurn && (c.modelTurn.parts || []).length)))) { Live.waitSince = 0; Live.retried = false; Live.tentativa = 0; Live.saida = (Live.saida || 0) + 1; } }
    if (m.setupComplete) {
      Live.__setupOk = true;
      window.novaDiag && window.novaDiag('live-conectou');
      Live.reconnects = 0;
      try { if (!await startMic()) return; } catch (e) { if (!Live.on) return; addMsg('Microfone indisponível: ' + e.message, 'sys'); return liveStop(); }
      Live.last = Date.now();
      if (comChamada()) {
        if (Live.auto && Live.firstText === '') abrirEscuta();
        mostrarEscuta(escuta.ativa(Date.now()));
        iniciarInterrupcao();
      } else setState('listening', 'Ao vivo');
      // reconectou porque o Live tinha travado: reenvia o último pedido
      if (Live.retryText) {
        const t = Live.retryText; Live.retryText = null; Live.pendingHello = false; Live.firstText = null;
        send({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } });
        Live.waitSince = Date.now(); Live.waitText = t; Live.awaiting = true;
        return;
      }
      if (Live.auto) {
        if (Live.reconnects === 0 && Live.firstText != null) {
          const t = Live.firstText; Live.firstText = null; Live.pendingHello = false;
          if (t) { Live.seguirConversa = modoAtencao() === 'chamar'; addMsg(t, 'user'); send({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } }); }
          else send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `[O usuário acabou de te chamar pelo nome. Responda só algo bem curto como "Sim?" ou "Pode falar".]` }] }], turnComplete: true } });
        }
        return;
      }
      addMsg(comChamada() ? 'Live em espera. Chame pelo nome ou clique em Abrir escuta.' : '⚡ Modo Live conectado. Pode falar normalmente.', 'sys');
      if (Live.pendingHello && !comChamada()) { Live.pendingHello = false; window.liveAnnounce(`Cumprimente ${cfg.user || 'o usuário'} rapidamente e diga que o modo ao vivo está ativo.`); }
      return;
    }
    const sc = m.serverContent;
    if (Live.pausaTurno) {
      if (m.toolCall?.functionCalls) send({ toolResponse: { functionResponses: m.toolCall.functionCalls.map(f => ({
        id: f.id, name: f.name, response: { pausado: true }
      })) } });
      if (sc?.turnComplete) { uB = bB = null; uT = bT = ''; Live.pausaTurno = false; mostrarEscuta(false); }
      if (sc || m.toolCall) return;
    }
    if (sc) {
      if (sc.interrupted) { stopPlayback(); liveTurnDone(); }
      if (sc.interrupted || sc.turnComplete) Live.cortado = false;
      if (sc.inputTranscription && sc.inputTranscription.text) {
        if (modoAtencao() === 'chamar') escuta.prolongar(Date.now(), 10000);
        Live.cortado = false; window.novaFalaDoUsuario && window.novaFalaDoUsuario(); liveUser(sc.inputTranscription.text); }
      if (comChamada() && (Live.audioEnviado || escuta.ativa(Date.now())) && (sc.modelTurn || sc.outputTranscription)) {
        const seguir = Live.seguirConversa && modoAtencao() === 'chamar';
        fecharEscuta();
        Live.seguirConversa = seguir;
      }
      if (sc.outputTranscription && sc.outputTranscription.text) liveBot(sc.outputTranscription.text);
      for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) if (p.inlineData && /audio/.test(p.inlineData.mimeType || '')) play(p.inlineData.data);
      if (sc.turnComplete) {
        liveTurnDone();
        if (comChamada()) {
          if (Live.seguirConversa && !window.NovaLocked && !window.novaPresenca?.privada) {
            const restante = Live.playCtx ? Math.max(0, Live.nextT - Live.playCtx.currentTime) : 0;
            escuta.abrir(Date.now(), 8000 + restante * 1000);
          }
          mostrarEscuta(escuta.ativa(Date.now()));
        }
      }
    }
    if (m.toolCall && m.toolCall.functionCalls) handleToolCalls(m.toolCall.functionCalls);
    if (m.sessionResumptionUpdate) { const u = m.sessionResumptionUpdate; if (u.resumable && u.newHandle) { Live.retomada = { h: u.newHandle, t: Date.now() }; try { localStorage.setItem('nova.liveRetomada', JSON.stringify(Live.retomada)); } catch (_) {} } }
    if (m.goAway) { window.novaDiag && window.novaDiag('live-goaway', JSON.stringify(m.goAway)); if (!retomadaValida()) addMsg('Renovando a conexão ao vivo…', 'sys'); reconnect(); }
  }
  window.novaLiveReconectar = () => { if (!Live.on) return; const old = Live.ws; if (old) { old.onclose = null; old.onmessage = null; try { old.close(); } catch (_) {} } cleanupAudio(); Live.reconnects = 0; setTimeout(() => { if (Live.on) liveStart(); }, 600); };
  // usa o handle se for recente: até 2 h (limite do Google) dentro da mesma conversa; numa conversa nova (depois de dormir) só até 20 min
  function retomadaValida() {
    if (!Live.retomada) { try { Live.retomada = JSON.parse(localStorage.getItem('nova.liveRetomada') || 'null'); } catch (_) {} }
    const r = Live.retomada; if (!r || !r.h) return false;
    const idade = Date.now() - r.t; return Live.reconnects > 0 ? idade < 115 * 60e3 : idade < 20 * 60e3;
  }
  window.novaLiveEsquecer = () => { Live.retomada = null; try { localStorage.removeItem('nova.liveRetomada'); } catch (_) {} };
  function reconnect() {
    if (!Live.on) return;
    try { Live.ws && Live.ws.close(); } catch (_) {}
  }

  // com a busca do Google ligada, o Live responde sozinho às perguntas rápidas; pesquisar_web fica para quando ela falhar
  const liveBuscaDica = () => Live.semBusca ? '' : '\nBUSCA NA INTERNET (ao vivo): para perguntas rápidas sobre fatos atuais (preço, cotação, notícia, horário, resultado de jogo, clima de outra cidade), use a sua busca do Google embutida e responda direto. Use pesquisar_web só se a busca embutida falhar, e pesquisa_em_segundo_plano para pesquisas grandes ou que viram arquivo.';
  async function liveStart() {
    if(window.novaPresenca?.privada) return addMsg('Saia do protocolo Privacidade antes de usar o Live.','sys');
    if (!cfg.key) return reply('Para o modo ao vivo, cole sua chave do Gemini em Configurar.');
    if (window.NovaLocked) return;
    if (continuous) $('btnContinuous').click();
    speechSynthesis.cancel();
    Live.on = true; Live.pendingHello = Live.reconnects === 0 && !retomadaValida();
    $('btnLive').textContent = '⚡ Live: on'; $('btnLive').classList.add('live-on');
    setState('thinking', 'Conectando ao vivo');
    const model = await liveModelName();
    if (!Live.on) return;
    Live.__setupOk = false;
    const url = window.novaLiveUrl ? await window.novaLiveUrl() : WS_URL(cfg.key);
    if (!Live.on) return;
    const ws = Live.ws = new WebSocket(url);
    ws.onopen = () => send({ setup: {
      model: 'models/' + model,
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.liveVoice || 'Kore' } } } },
      systemInstruction: { parts: [{ text: buildSystemPrompt(true) + liveBuscaDica() + (filtroNivel() === 'forte' ? `\nAMBIENTE COM OUTRAS PESSOAS: só responda quando a fala for claramente com você (chamaram “${cfg.name || 'Nova'}”, é continuação da conversa com você ou responde a algo que você perguntou). Se for outra pessoa conversando com ${cfg.user || 'o usuário'}, TV ou barulho, fique em silêncio.` : '') }] },
      // busca do Google embutida no Live: perguntas rápidas sobre o mundo atual saem dele mesmo, sem gastar Groq nem a cota do Gemini comum
      tools: [{ functionDeclarations: TOOL_DECLS }, ...(Live.semBusca ? [] : [{ googleSearch: {} }])],
      inputAudioTranscription: {}, outputAudioTranscription: {},
      ...(filtroNivel() === 'forte' && !Live.semProativo ? { proactivity: { proactiveAudio: true } } : {}),   // ignora conversa que não é com ela
      ...(filtroNivel() !== 'desligado' && !Live.semVadCfg ? { realtimeInputConfig: { automaticActivityDetection: filtroNivel() === 'forte' ? { startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', prefixPaddingMs: 300, silenceDurationMs: 700 } : { silenceDurationMs: 700 } } } : {}),
      contextWindowCompression: { slidingWindow: {} },
      // retomada: a conexão do Live renova a cada ~10 min; com o "handle" a conversa continua de onde parou (vale 2 h)
      ...(Live.semRetomada ? {} : { sessionResumption: retomadaValida() ? { handle: Live.retomada.h } : {} }),
    } });
    ws.onmessage = ev => { if (Live.on && Live.ws === ws) return onMessage(ev); };
    ws.onclose = ev => {
      if (Live.ws !== ws) return;
      window.novaDiag && window.novaDiag('live-fechou', ev.code + ' ' + (ev.reason || ''));
      cleanupAudio();
      if (!Live.on) return;
      const why = ev.reason || '';
      const tokenRecusado = Live.__viaToken && !Live.__setupOk && !Live.semToken;
      if (tokenRecusado) Live.semToken = true;   // o token temporário não foi aceito: próxima tentativa usa o último recurso
      if (/model|not found|not supported/i.test(why) && cfg.liveModel !== '') { cfg.liveModel = ''; }
      if (/realtime_?input_?config|activity_?detection|sensitivity|padding|silence_?duration/i.test(why)) Live.semVadCfg = true;   // servidor não aceitou o ajuste: segue sem ele
      if (/proactiv/i.test(why)) Live.semProativo = true;
      const buscaRecusada = !Live.semBusca && !Live.__setupOk && /google_?search|search/i.test(why);
      if (buscaRecusada) Live.semBusca = true;   // servidor recusou a busca embutida: tenta de novo sem ela
      if (/resum|handle|session/i.test(why)) { Live.retomada = null; try { localStorage.removeItem('nova.liveRetomada'); } catch (_) {} if (/unknown name|invalid json/i.test(why)) Live.semRetomada = true; }
      if (Live.reconnects < 3 && (ev.code !== 1008 || tokenRecusado || buscaRecusada)) {
        Live.reconnects++;
        setTimeout(() => { if (Live.on) liveStart(); }, 1200);
      } else {
        addMsg('O modo ao vivo caiu' + (why ? `: ${why}` : '.') + ' Voltando ao modo normal.', 'sys');
        liveStop();
      }
    };
    ws.onerror = () => {};
  }
  function cleanupAudio() {
    escuta.fechar();
    Live.seguirConversa = false;
    Live.audioEnviado = false;
    Live.pausaTurno = false;
    Live.__setupOk = false;
    pararInterrupcao();
    stopPlayback();
    try { Live.stream && Live.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    try { Live.micCtx && Live.micCtx.close(); } catch (_) {}
    try { Live.playCtx && Live.playCtx.close(); } catch (_) {}
    Live.stream = Live.micCtx = Live.playCtx = null;
  }
  function liveStop() {
    Live.on = false; Live.reconnects = 0; Live.auto = false; Live.bye = false; Live.firstText = null; Live.awaiting = false; Live.busyTools = false; Live.nTools = 0; Live.waitSince = 0; Live.retryText = null;
    try { Live.ws && Live.ws.close(); } catch (_) {}
    cleanupAudio(); liveTurnDone();
    mostrarEscuta(false);
    $('btnLive').textContent = '⚡ Live: off'; $('btnLive').classList.remove('live-on');
    setState('idle');
  }
  window.liveStop = liveStop;
  window.liveSendText = t => { Live.last = Date.now(); Live.awaiting = true; Live.waitSince = Date.now(); Live.waitText = t; addMsg(t, 'user'); send({ clientContent: { turns: [{ role: 'user', parts: [{ text: t }] }], turnComplete: true } }); };

  // "Nova, …" → abre o Live só para essa conversa; depois de um tempo em silêncio volta a esperar o nome
  window.novaLiveWake = text => {
    if (cfg.liveChamado === false || !cfg.key || Live.on || window.NovaLocked) { window.novaDiag && window.novaDiag('live-nao', `chamado=${cfg.liveChamado !== false} chave=${!!cfg.key} on=${Live.on} bloq=${!!window.NovaLocked}`); return false; }
    window.novaDiag && window.novaDiag('live-abrindo');
    Live.auto = true; Live.bye = false; Live.firstText = text || ''; Live.last = Date.now();
    liveStart();
    return true;
  };
  // vigia: se o Live ficar mudo depois de um pedido, reconecta e reenvia; se travar de novo, responde pelo modo normal
  setInterval(() => {
    if (!Live.on || !Live.waitSince || Live.busyTools || pendingConfirm || falandoAgora()) return;
    if (Date.now() - Live.waitSince < 8000) return;
    const t = Live.waitText; Live.waitSince = 0;
    if (!t || !falouComNova(t)) return;
    if (!Live.tentativa && Live.ws && Live.ws.readyState === 1) {
      Live.tentativa = 1; Live.waitSince = Date.now(); Live.waitText = t; Live.awaiting = true;
      send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `[O usuário disse: "${t}". Você não respondeu. Responda agora.]` }] }], turnComplete: true } });
      return;
    }
    if (!Live.retried) {
      Live.retried = true; Live.retryText = t;
      addMsg('⚠ O Live não respondeu; reconectando…', 'sys');
      const old = Live.ws; if (old) { old.onclose = null; old.onmessage = null; try { old.close(); } catch (_) {} }
      cleanupAudio(); Live.reconnects = 0;
      setTimeout(() => { if (Live.on) liveStart(); }, 800);
    } else {
      const wasAuto = Live.auto;
      addMsg('⚠ O Live continua sem responder; vou responder pelo modo normal.', 'sys');
      Live.retried = false; liveStop();
      setTimeout(() => { processInput(t); if (wasAuto) backToWake(); }, 300);
    }
  }, 2000);
  function backToWake() {
    if (typeof rec === 'undefined' || !rec || cfg.ouvirSempre === false) return;
    continuous = true; updateContBtn(); rec.continuous = true; recPaused = false;
    setTimeout(() => { try { rec.start(); } catch (_) {} setState('idle'); }, 400);
  }
  setInterval(() => {
    if (Live.on && comChamada() && !escuta.ativa(Date.now()) && !$('btnLiveEscuta').hidden && $('btnLiveEscuta').getAttribute('aria-pressed') === 'true') fecharEscuta();
    if (!Live.on || !Live.auto) return;
    if (falandoAgora() || pendingConfirm || Live.busyTools) { Live.last = Date.now(); return; }
    // o usuário falou e a resposta ainda não veio, ou a conexão está se refazendo: espera mais um pouco
    if ((Live.awaiting || !Live.ws || Live.ws.readyState !== 1) && Date.now() - (Live.last || 0) < 60e3) return;
    const limite = (Live.bye ? 3 : (Number(cfg.liveSilencio) || 25)) * 1000;
    if (Date.now() - (Live.last || 0) < limite) return;
    liveStop(); addMsg(cfg.ouvirSempre === false ? '💤 Live desligado — aperte Espaço para falar de novo.' : `💤 Live em espera — diga “${cfg.name}” para chamar de novo.`, 'sys'); backToWake();
  }, 1500);
  // MODO APERTAR PARA FALAR (cfg.ouvirSempre = false): o microfone fica desligado; Espaço na NOVA (ou Ctrl+Alt+Espaço,
  // ou "Falar" no entalhe) liga o Live só para a conversa; depois de um tempo em silêncio ele desliga e o microfone também
  window.novaApertarFalar = () => {
    if (window.NovaLocked) { window.novaPedidoBloqueada && window.novaPedidoBloqueada(''); return; }   // confere o rosto e depois abre o Live
    if (Live.on) { if (comChamada()) abrirEscuta(); else { liveStop(); setState('idle'); } return; }
    if (!cfg.key) { startListening(); return; }   // sem a chave do Gemini não há Live: escuta uma frase pelo modo normal
    Live.auto = true; Live.bye = false; Live.firstText = ''; Live.last = Date.now();
    liveStart();
  };
  $('btnLive').onclick = () => Live.on ? (liveStop(), addMsg('Modo Live desligado.', 'sys'), backToWake()) : (Live.auto = false, liveStart());

  // anuncia algo: no Live, pede para a IA falar; senão, fala com a voz normal
  // avisos automáticos (ex.: "Downloads com 74 itens") esperam a conversa do Live acabar: senão entram no meio da resposta
  const ocupadoLive = () => Live.awaiting || Live.busyTools || falandoAgora() || Date.now() - (Live.last || 0) < 15000;
  window.announce = text => {
    if (!Live.on) return reply(text);
    const t0 = Date.now(), tentar = () => { if (!Live.on) return reply(text); if (ocupadoLive() && Date.now() - t0 < 5 * 60e3) return setTimeout(tentar, 4000); addMsg(text, 'sys'); window.liveAnnounce(text); };
    tentar();
  };

  /* ------------------------------------------------------------------ */
  /* Proatividade                                                        */
  /* ------------------------------------------------------------------ */
  function onceToday(key) { const k = 'pro.' + key; if (store.get(k) === today()) return false; store.set(k, today()); return true; }
  function greetingWord() { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }

  async function briefing(force) {
    // versão nova (nova-mind.js): briefing com IA e só com o usuário presente
    if (window.novaSmartBriefing) {
      if (force) { await window.novaSmartBriefing(); return true; }
      const vai = window.novaBriefingPendente();
      window.novaTalvezBriefing();
      return vai;
    }
    if (!force && (cfg.proactive === false || !onceToday('briefing'))) return false;
    if (window.novaDespertar && window.novaDespertar.should()) { window.novaDespertar.run(); return true; }
    const parts = [`${greetingWord()}${cfg.user ? ', ' + cfg.user : ''}.`];
    try { parts.push(await weatherText(cfg.city, 0)); } catch (_) {}
    if (DESK) {
      try {
        const l = (await sysCall('listar_lembretes', {})).lembretes || [];
        const hoje = new Date().toLocaleDateString('pt-BR');
        const t = l.filter(x => x.quando.startsWith(hoje));
        if (t.length) parts.push(`Você tem ${t.length} lembrete${t.length > 1 ? 's' : ''} hoje: ${t.slice(0, 3).map(x => x.texto + ' às ' + x.quando.slice(-8, -3)).join('; ')}.`);
      } catch (_) {}
    }
    parts.push('Em que posso ajudar?');
    window.announce(parts.join(' '));
    return true;
  }

  async function pollEvents() {
    if (!DESK || window.NovaLocked) return;
    try {
      const r = await sysCall('eventos', {});
      for (const e of r.eventos || []) {
        if (e.tipo === 'lembrete') {
          beep(); const frase = `Lembrete${cfg.user ? ', ' + cfg.user : ''}: ${e.texto}`;
          if (Live.on) {
            const marca = Live.saida || 0; window.announce(frase);
            setTimeout(() => { if ((Live.saida || 0) === marca) { addMsg('⏰ ' + frase, 'sys'); try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(frase); u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch (_) {} } }, 7000);
          } else window.announce(frase);
        }
        else if (e.tipo === 'modelo3d_pronto') window.novaVisuais?.eventoModelagem(e);
        else if (e.tipo === 'arquivo_baixado' && window.__novaArquivoBaixado) window.__novaArquivoBaixado(e);
        else if (e.tipo === 'zona_azul') {
          // urgente: 10 minutos para regularizar. Bipa três vezes e fala mesmo no Live
          beep(); setTimeout(beep, 450); setTimeout(beep, 900);
          addMsg('🚗 ' + e.texto, 'sys');
          window.announce('Alerta zona azul! ' + String(e.texto || '').replace(/^ATENÇÃO:\s*/i, ''));
        }
        else if (e.tipo === 'codex') { beep(); window.announce(e.texto); try { window.novaFluxo && window.novaFluxo.aoCodex && window.novaFluxo.aoCodex(e); } catch (_) {} }
        else if (e.tipo === 'claude') { beep(); window.announce(e.texto + (e.ok ? ' Quer que eu abra a pasta ou peça algum ajuste?' : '')); window.refreshMemory && window.refreshMemory(); }
        else window.announce(e.texto);
      }
    } catch (_) {}
  }

  async function proactiveChecks() {
    if (!DESK || window.NovaLocked || cfg.proactive === false) return;
    try {
      const d = await sysCall('espaco_em_disco', {});
      const low = (d.discos || []).find(x => x.livre_pct < 10);
      if (low && onceToday('disk')) window.announce(`Atenção: o disco ${low.disco} está com só ${low.livre} livres (${low.livre_pct}%). Quer que eu procure arquivos grandes na pasta Downloads?`);
    } catch (_) {}
    try {
      const l = await sysCall('listar_pasta', { caminho: 'Downloads' });
      if (l.total > 40 && onceToday('downloads')) window.announce(`Sua pasta Downloads está com ${l.total} itens. Quer que eu organize por tipo?`);
    } catch (_) {}
    try {
      if (navigator.getBattery) {
        const b = await navigator.getBattery();
        if (!b.charging && b.level < 0.2 && onceToday('bat' + Math.round(b.level * 10))) window.announce(`Bateria em ${Math.round(b.level * 100)}%. Melhor colocar o carregador.`);
      }
    } catch (_) {}
  }

  /* ------------------------------------------------------------------ */
  /* Início da sessão                                                    */
  /* ------------------------------------------------------------------ */
  let sessionStarted = false;
  function startSession(afterUnlock) {
    if (!sessionStarted) {
      sessionStarted = true;
      setInterval(pollEvents, 10000);
      setTimeout(proactiveChecks, 90 * 1000);
      setInterval(proactiveChecks, 30 * 60 * 1000);
    }
    if (!cfg.key) addMsg('Dica: abra ⚙ Configurar e cole sua chave gratuita do Gemini para liberar a conversa livre e o controle do computador.', 'sys');
    const p = window.currentProfile;
    if (afterUnlock && p) addMsg(`Bem-vindo de volta, ${p.apelido || p.nome}.`, 'bot');
    else addMsg(`Sistemas online. Eu sou ${cfg.name}. Clique no núcleo, aperte Espaço ou digite um comando.`, 'bot');
    setTimeout(async () => {
      const did = await briefing(false);
      if (!did && afterUnlock && p) speak(`Bem-vindo de volta, ${p.apelido || p.nome}.`);
    }, 600);
  }
  window.novaBriefing = () => briefing(true);

  async function boot() {
    if (!DESK) return;
    try {
      const st = await sysCall('seg_status', {});
      if (st.configurado && st.bloqueado) return showLock();
      applyProfile(st.perfil);
      if (!st.configurado && !store.get('secHint')) { store.set('secHint', '1'); setTimeout(() => addMsg('Novo: dá para ativar reconhecimento facial e senha mestre em ⚙ Configurar → Segurança e perfil.', 'sys'), 1500); }
    } catch (e) { addMsg('Não consegui falar com o app: ' + e.message, 'sys'); }
    startSession(false);
  }
  boot();
})();

/* filtro de ruído do Live por voz: "aumenta o filtro de ruído", "desliga o filtro" */
(function () {
  if (typeof LOCAL_TOOLS === 'undefined') return;
  LOCAL_TOOLS.filtro_de_ruido = async a => {
    const nivel = ['desligado', 'normal', 'forte'].includes(a.nivel) ? a.nivel : 'normal';
    cfg.liveFiltro = nivel; saveCfg();
    setTimeout(() => window.novaLiveReconectar && window.novaLiveReconectar(), 6000);   // aplica o ajuste no Google depois que ela confirmar
    return { nivel, aviso: 'Vale a partir da próxima conexão ao vivo (a NOVA reconecta sozinha em seguida).', reconectar: true };
  };
  TOOL_DECLS.push({ name: 'filtro_de_ruido', description: 'Ajusta o filtro de ruído do modo Live (ignorar TV, música, barulho de fundo): "forte" ignora mais sons (fale um pouco mais alto/perto), "normal" é o padrão, "desligado" capta tudo. Use quando o usuário reclamar que a NOVA capta barulho ou não está ouvindo.', parameters: { type: 'OBJECT', properties: { nivel: { type: 'STRING', enum: ['desligado', 'normal', 'forte'] } }, required: ['nivel'] } });
  ACTION_LABEL.filtro_de_ruido = 'Filtro de ruído';
})();
