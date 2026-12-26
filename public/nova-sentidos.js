/* NOVA — câmera, documentos e escrever no programa aberto.
   - Câmera: botão "📷 Câmera" no modo ao vivo (ela vê o que você mostra, ~1 imagem/s) e ver_camera ("o que é isso que estou segurando?")
   - ler_documento: PDF, Word e planilhas (lidos no PC; planilhas já com soma/média por coluna)
   - escrever_no_programa: cola um texto onde está o cursor no programa que você estava usando (WhatsApp, Word, e-mail…), sem apertar Enter */
(function () {
  if (typeof sysCall !== 'function' || typeof TOOL_DECLS === 'undefined') return;
  const $ = id => document.getElementById(id);

  /* ---------------- avisos (popups) no lugar certo ---------------- */
  // pedido com a NOVA na frente → os avisos aparecem só dentro dela; senão, por cima do programa que estava na frente
  const fr = document.createElement('iframe');
  fr.id = 'hudNova'; fr.src = 'hud-popups.html?nova=1'; fr.setAttribute('aria-hidden', 'true');
  fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;background:transparent;pointer-events:none;z-index:70';
  fr.allowTransparency = true;
  document.body.appendChild(fr);
  window.__hudNovaCapturar = on => { fr.style.pointerEvents = on ? 'auto' : 'none'; };
  addEventListener('mousemove', e => {   // o mouse em cima de um aviso → o aviso recebe o clique
    try { const w = fr.contentWindow; if (w && w.__sobre && w.__sobre(e.clientX, e.clientY)) fr.style.pointerEvents = 'auto'; } catch (_) {}
  }, { passive: true });
  const _sc = sysCall;
  sysCall = function (name, args, ...r) {
    if (name === 'hud_popup' && args && !args.destino) args = { ...args, destino: document.hasFocus() && !document.hidden ? 'nova' : 'tela' };
    return _sc.call(this, name, args, ...r);
  };

  /* ---------------- câmera ---------------- */
  let stream = null, video = null, prev = null, camTimer = null, camAoVivo = false;
  async function abrirCam() {
    if(window.novaPresenca?.privada)throw Error('Protocolo Privacidade ativo.');
    if (stream && stream.active) return;
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play();
    // miniatura no canto: você vê o que a NOVA está vendo
    prev = document.createElement('div'); prev.id = 'camPrev';
    prev.style.cssText = 'position:fixed;left:18px;bottom:92px;width:220px;aspect-ratio:16/9;border-radius:12px;overflow:hidden;z-index:60;border:1px solid rgba(var(--c56-214-255),.55);box-shadow:0 0 18px rgba(var(--c56-214-255),.25);background:#000';
    video.style.cssText = 'width:100%;height:100%;object-fit:cover;transform:scaleX(-1)';
    const tag = document.createElement('span'); tag.textContent = '● câmera'; tag.style.cssText = 'position:absolute;left:8px;top:6px;font:600 11px Segoe UI,sans-serif;color:#ff5a5a;text-shadow:0 0 4px #000';
    prev.append(video, tag); document.body.appendChild(prev);
  }
  function fecharCam() {
    try { stream && stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    stream = null; video = null; if (prev) { prev.remove(); prev = null; }
  }
  function quadro(largura = 960) {
    if (!video || !video.videoWidth) throw new Error('A câmera ainda não mostrou imagem.');
    const c = document.createElement('canvas'); c.width = largura; c.height = Math.round(largura * video.videoHeight / video.videoWidth);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return { mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.78).split(',')[1] };
  }
  const btn = document.createElement('button'); btn.id = 'btnCam'; btn.textContent = '📷 Câmera: off'; btn.title = 'No modo ao vivo, a NOVA vê pela câmera o que você mostrar';
  const ref = $('btnScreen'); if (ref && ref.parentNode) ref.parentNode.insertBefore(btn, ref.nextSibling);
  window.novaEncerrarCamera = () => setCamAoVivo(false);
  function setCamAoVivo(on) {
    clearInterval(camTimer); camTimer = null; camAoVivo = !!on;
    btn.textContent = on ? '📷 Câmera: on' : '📷 Câmera: off'; btn.classList.toggle('on', !!on);
    if (!on) { fecharCam(); return; }
    // uma fonte de vídeo por vez no ao vivo: desliga o compartilhamento de tela
    const bs = $('btnScreen'); if (bs && bs.classList.contains('on')) bs.click();
    const tick = () => {
      if (!(window.Live && Live.on)) return setCamAoVivo(false);
      try { const q = quadro(800); window.liveSendVideo && window.liveSendVideo(q.mime, q.data); } catch (_) {}
    };
    setTimeout(tick, 900); camTimer = setInterval(tick, 1000);
  }
  btn.onclick = async () => {
    if (camAoVivo) return setCamAoVivo(false);
    if (!(window.Live && Live.on)) return reply('Para eu ver pela câmera ao vivo, ligue o modo ao vivo primeiro (Espaço). Fora dele, é só pedir: "olha o que estou segurando".');
    try { await abrirCam(); } catch (e) { return addMsg('⚠ Não consegui abrir a câmera: ' + e.message, 'sys'); }
    setCamAoVivo(true);
    window.liveSendText && window.liveSendText('[Sistema: o usuário ligou a câmera. Você agora recebe uma imagem da câmera por segundo. Confirme em uma frase curta e comente só o que ele perguntar.]');
  };
  // a tela ao vivo liga → a câmera desliga
  if (ref) ref.addEventListener('click', () => setTimeout(() => { if (ref.classList.contains('on') && camAoVivo) setCamAoVivo(false); }, 50));

  LOCAL_TOOLS.ver_camera = async () => {
    const jaAberta = !!(stream && stream.active);
    try { await abrirCam(); } catch (e) { throw new Error('Não consegui abrir a câmera: ' + e.message); }
    try {
      if (!jaAberta) await new Promise(r => setTimeout(r, 1300));   // tempo para a câmera ajustar luz e foco
      const img = quadro(1024);
      return { __imagem: img, instrucao: 'A imagem da câmera vem anexada: descreva/responda o que o usuário perguntou sobre ela.' };
    } finally { if (!camAoVivo) setTimeout(fecharCam, jaAberta ? 0 : 400); }
  };
  TOOL_DECLS.push({ name: 'ver_camera', description: 'Tira uma foto pela CÂMERA (webcam) e olha: use para "o que é isso que estou segurando/mostrando?", "lê esse rótulo", "que planta é essa", "descreve o que você está vendo pela câmera". (Para a TELA do PC use ver_tela.)', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.ver_camera = 'Olhando pela câmera';

  /* ---------------- documentos ---------------- */
  LOCAL_TOOLS.ler_documento = async a => {
    if (window.novaDeixaLerImagem && !await window.novaDeixaLerImagem(a)) return { recusado: true, instrucao: 'Ele NÃO deixou mandar o documento para o Gemini. Não tente de novo.' };
    const r = await sysCall('ler_documento', a);
    // o chat principal (Groq) tem limite pequeno por minuto; no ao vivo cabe bem mais
    const lim = window.Live && Live.on ? 40000 : 12000;
    if (r.texto && r.texto.length > lim) { r.texto = r.texto.slice(0, lim); r.cortado = true; }
    if (r.cortado) r.instrucao = 'O documento é longo e veio cortado: se a resposta estiver nas partes que faltam, leia de novo pedindo pagina_inicio/pagina_fim.';
    (r.planilhas || []).forEach(p => { if (p.conteudo && p.conteudo.length > lim / 2) { p.conteudo = p.conteudo.slice(0, lim / 2); p.conteudo_cortado = true; } });
    return r;
  };
  TOOL_DECLS.push({ name: 'ler_documento', description: 'Lê PDF, Word (.docx) e planilhas (.xlsx, .csv) do PC para resumir, explicar, achar informações ou fazer contas ("resume esse PDF", "o que diz o contrato sobre multa", "soma a coluna de vendas"). Planilhas vêm com soma/média/mín./máx. de cada coluna numérica — use esses números. Se não souber o caminho, procure antes com buscar_arquivos.',
    parameters: { type: 'OBJECT', properties: { caminho: { type: 'STRING' }, pagina_inicio: { type: 'NUMBER', description: 'PDF: primeira página a ler' }, pagina_fim: { type: 'NUMBER' }, planilha: { type: 'STRING', description: 'Nome da aba' }, max_linhas: { type: 'NUMBER', description: 'Planilha: linhas mostradas (padrão 200)' }, ler_imagem: { type: 'BOOLEAN', description: 'PDF escaneado: true só depois de ele deixar mandar as páginas para o Gemini' } }, required: ['caminho'] } });
  ACTION_LABEL.ler_documento = 'Lendo o documento';

  /* ---------------- escrever no programa aberto ---------------- */
  LOCAL_TOOLS.escrever_no_programa = a => sysCall('escrever_no_programa', { texto: a.texto });
  TOOL_DECLS.push({ name: 'escrever_no_programa', description: 'ESCREVE um texto no programa que o usuário estava usando (WhatsApp, Word, e-mail, navegador…), colando onde está o cursor. NÃO aperta Enter/não envia. Use para "escreve aí…", "digita…", "responde dizendo que…" (escreva o texto final, já pronto, em "texto").',
    parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING', description: 'O texto exato a colar' } }, required: ['texto'] } });
  ACTION_LABEL.escrever_no_programa = 'Escrevendo';

  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function (...a) {
      return _b.apply(this, a) + ' CÂMERA: perguntas sobre algo que ele mostra/segura → ver_camera (a TELA é ver_tela).' +
        ' DOCUMENTOS: PDF/Word/Excel/CSV → ler_documento (para contas em planilhas use os totais que ela devolve).' +
        ' ESCREVER: "escreve/digita/responde dizendo…" num app → escrever_no_programa com o texto final pronto (não envia; diga que é só ele apertar Enter). Nunca use para senhas.';
    };
  }

  /* ---------------- poderes (gestos com a câmera) pelo Live e confirmação por joinha ---------------- */
  // a confirmação aberta fica visível para o gesto 👍 (que só responde "sim" nas que não são arriscadas)
  if (typeof askConfirm === 'function') {
    const _ac = askConfirm;
    askConfirm = function (text, ...r) {
      window.__confirmTexto = String(text || '');
      const p = _ac.call(this, text, ...r);
      Promise.resolve(p).finally(() => { if (window.__confirmTexto === String(text || '')) window.__confirmTexto = null; });
      return p;
    };
  }
  window.__responderConfirm = ok => { if (typeof pendingConfirm === 'function') { pendingConfirm(!!ok); return true; } return false; };
  LOCAL_TOOLS.poderes = async a => {
    if (!window.Vision) throw new Error('O módulo da câmera ainda está carregando; tente em alguns segundos.');
    if (a && a.ligar === false) { const r = window.Vision.stopPowers(); return { ...r, instrucao: 'Diga em 1 frase que desligou os poderes e a câmera.' }; }
    const r = await window.Vision.startPowers({ quieto: true });
    return { ...r, instrucao: 'Poderes ligados (a ajuda dos gestos está escrita na tela). Diga em 1 frase: apontar move o cursor, pinça clica, mão aberta parada fecha o painel, e que desliga sozinha sem mãos.' };
  };
  LOCAL_TOOLS.escanear_rosto = async () => { if (!window.Vision) throw new Error('O módulo da câmera ainda está carregando.'); window.Vision.scanFace(); return { iniciado: true, instrucao: 'Diga só "olhe para a câmera".' }; };
  TOOL_DECLS.push(
    { name: 'poderes', description: 'Liga (ligar=true) ou desliga (ligar=false) os PODERES: controlar a NOVA com gestos das mãos pela câmera (cursor, pinça para clicar, fechar painel, rolar). Use para "liga os poderes", "modo gestos", "desliga os poderes". Não é a câmera de "ver o que estou mostrando" (essa é ver_camera).',
      parameters: { type: 'OBJECT', properties: { ligar: { type: 'BOOLEAN' } }, required: ['ligar'] } },
    { name: 'escanear_rosto', description: 'Efeito visual de escanear o rosto pela câmera (não é reconhecimento nem login).', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { poderes: 'Poderes', escanear_rosto: 'Escaneando o rosto' });
})();
