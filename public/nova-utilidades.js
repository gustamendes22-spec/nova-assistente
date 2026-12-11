/* NOVA — utilidades (v2.39):
   • PERGUNTAR ANTES: planejar_tarefa aceita "duvidas"; em tarefa grande/difícil de desfazer com dúvida que muda o resultado,
     ela pergunta (1 ou 2 perguntas) antes de montar o plano, em vez de adivinhar.
   • USO DA IA: "quanto eu usei de IA?" mostra pedidos, tokens, vezes no limite e quanto custaria num plano pago.
   • DESFAZER: "o que dá para desfazer?" mostra o histórico (24 h) com um botão para cada item.
   • ÁUDIO: arraste um áudio ou diga "grava a reunião" → transcreve (Whisper do Groq, grátis), resume e sugere tarefas/lembretes.
   • CLAUDE COM CONTEXTO: "manda isso pro Claude" abre o Claude com a tela, o documento, a tarefa e a conversa escritos na caixa.
   • LIMPEZA: "limpa o PC" mostra temporários velhos, Downloads esquecidos e duplicados; o que ele marcar vai para a Lixeira. */
(function () {
  if (typeof processInput !== 'function' || typeof TOOL_DECLS === 'undefined') return;
  const S = d => ({ type: 'STRING', description: d });
  const fala = m => { try { (window.announce || reply)(m); } catch (_) { addMsg(m, 'bot'); } };
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return (r && r.result) || r || {}; };
  const el = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; };
  const botoes = l => { const b = el('div'); b.className = 'confirm'; b.style.flexWrap = 'wrap'; for (const [t, f] of l) { const x = el('button', '', t); x.onclick = f; b.append(x); } return b; };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

  /* ================= 1. perguntar antes quando o pedido for ambíguo ================= */
  let perguntou = null;   // { t, pedido } — depois de perguntar, o próximo plano segue sem perguntar de novo
  const _plan = LOCAL_TOOLS.planejar_tarefa;
  if (_plan) {
    LOCAL_TOOLS.planejar_tarefa = async a => {
      const duv = (Array.isArray(a.duvidas) ? a.duvidas : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 2);
      const pedido = String(window.__ultimoPedido || '');
      const retomando = /^Retome a tarefa/.test(pedido) || window.__novaRemotoTarefa;
      const jaPerguntei = perguntou && Date.now() - perguntou.t < 15 * 60000;
      if (duv.length && !retomando && !jaPerguntei && !window.__agentPlan) {
        perguntou = { t: Date.now(), pedido };
        return { aguardando_resposta: true, perguntas: duv, instrucao: 'NÃO comece a tarefa ainda. Faça ao usuário estas perguntas (curtas, numa mensagem só, oferecendo uma opção padrão quando houver) e PARE. Quando ele responder, chame planejar_tarefa de novo já com as respostas (sem "duvidas").' };
      }
      if (jaPerguntei) perguntou = null;
      return _plan(a);
    };
    const d = TOOL_DECLS.find(x => x.name === 'planejar_tarefa');
    if (d) {
      d.parameters.properties.duvidas = { type: 'ARRAY', items: { type: 'STRING' }, description: '1 ou 2 perguntas, SÓ se faltar algo que muda o resultado e a tarefa for grande ou difícil de desfazer' };
      d.description += ' Se faltar informação que muda o resultado (qual pasta, critério, formato, destino) e errar custaria caro, mande "duvidas" que eu pergunto antes.';
    }
    const _bsp = buildSystemPrompt;
    buildSystemPrompt = function (...a) {
      return _bsp.apply(this, a) + '\nFIM DAS RESPOSTAS: responda e pare. Nada de "Que tal…?" nem oferecer o que ele não pediu.' + '\nAMBIGUIDADE: em tarefa GRANDE ou difícil de desfazer (mover/apagar muitos arquivos, enviar algo, mexer em projeto), se faltar algo que muda o resultado, chame planejar_tarefa com "duvidas" (1 ou 2 perguntas) e espere a resposta. Se um padrão razoável e fácil de desfazer resolve, não pergunte: faça e diga qual padrão usou.';
    };
  }

  // tira um "Que tal …?" pendurado no fim da resposta da IA (a regra acima nem sempre é seguida)
  if (typeof reply === 'function') {
    const _reply = reply;
    reply = function (text, ...rest) {
      if (typeof text === 'string') { const t = text.replace(/\s*(?:Que tal|E que tal)\b[^.!?]*\?\s*$/i, '').trim(); if (t && t !== text.trim()) text = t; }
      return _reply.call(this, text, ...rest);
    };
  }

  /* ================= 2. contador de uso da IA ================= */
  TOOL_DECLS.push({ name: 'ia_uso', description: 'Uso da IA (Groq/Gemini) por dia e no mês: pedidos, tokens, vezes que bateu no limite e quanto custaria num plano pago.', parameters: { type: 'OBJECT', properties: { dias: { type: 'NUMBER', description: 'quantos dias olhar (padrão 30)' } } } });
  ACTION_LABEL.ia_uso = 'Vendo o uso da IA';
  const mil = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' mi' : n >= 1e3 ? Math.round(n / 1e3) + ' mil' : String(n);
  async function mostrarUso() {
    const r = await sys('ia_uso', { dias: 14 });
    const box = el('div', 'margin-top:8px;font-size:12.5px;line-height:1.5');
    const linha = (rot, x) => `${rot}: ${x.pedidos} pedidos · ${mil(x.tokens_entrada + x.tokens_saida)} tokens${x.audio_min ? ` · ${x.audio_min} min de áudio` : ''}${x.vezes_no_limite ? ` · ${x.vezes_no_limite}× no limite` : ''}`;
    box.append(el('div', '', linha('Hoje', r.hoje)), el('div', '', linha('No mês', r.mes)));
    const max = Math.max(1, ...r.por_dia.map(d => d.tokens));
    // últimos 14 dias, um por coluna (dia sem uso fica só com a linha de base), com o dia do mês embaixo
    const graf = el('div', 'display:flex;align-items:flex-end;gap:4px;height:58px;margin:10px 0 0;border-bottom:1px solid rgba(110,225,255,.25)');
    const datas = el('div', 'display:flex;gap:4px;margin-top:3px');
    const ultimo = r.por_dia.length - 1;
    r.por_dia.forEach((d, i) => {
      const h = d.tokens ? Math.max(4, Math.round(54 * d.tokens / max)) : 0;
      const col = el('div', 'flex:1;display:flex;align-items:flex-end;height:100%');
      const b = el('div', `width:100%;height:${h}px;border-radius:3px 3px 0 0;background:${d.limite ? '#ffb454' : i === ultimo ? 'rgba(110,225,255,.95)' : 'rgba(110,225,255,.6)'}`);
      col.title = `${d.dia.split('-').reverse().join('/')}: ${d.pedidos ? `${d.pedidos} pedidos, ${mil(d.tokens)} tokens${d.limite ? `, ${d.limite}× no limite` : ''}` : 'sem uso'}`;
      col.append(b); graf.append(col);
      datas.append(el('div', `flex:1;text-align:center;font-size:10px;opacity:${i === ultimo ? .9 : .5}`, i === ultimo ? 'hoje' : String(+d.dia.slice(8))));
    });
    box.append(graf, datas, el('div', 'opacity:.6;font-size:11px;margin-top:2px', 'tokens por dia nas últimas 2 semanas (laranja = bateu no limite)'));
    if (r.mes.por_modelo.length) box.append(el('div', 'margin-top:6px;opacity:.85', 'Mais usados no mês: ' + r.mes.por_modelo.slice(0, 4).map(m => `${m.modelo} (${mil(m.tokens)})`).join(', ')));
    const est = r.estimativa_mes_cheio || [];
    box.append(el('div', 'margin-top:8px;font-weight:600', 'Se fosse pago, um mês como este custaria:'));
    for (const c of est) box.append(el('div', '', `• ${c.opcao}: ~R$ ${String(c.reais_aprox.toFixed(2)).replace('.', ',')} (US$ ${c.dolares.toFixed(2)})`));
    box.append(el('div', 'margin-top:6px;opacity:.6;font-size:11px', `Hoje você paga R$ 0 (cotas grátis). Preços conferidos em ${r.precos_conferidos_em}; o modo Live de voz não entra na conta.`));
    addMsg('📊 Uso da IA', 'bot', box);
    const barato = est.slice().sort((a, b) => a.reais_aprox - b.reais_aprox)[0];
    try { speak(`Hoje foram ${r.hoje.pedidos} pedidos à IA${r.hoje.vezes_no_limite ? `, e bateu no limite ${r.hoje.vezes_no_limite} vezes` : ''}. ${barato ? `Pago, um mês assim sairia em torno de ${Math.ceil(barato.reais_aprox)} reais na opção mais barata.` : ''}`); } catch (_) {}
  }

  /* ================= 3. desfazer: histórico ================= */
  async function mostrarDesfazer() {
    const r = await sys('desfazer_listar', {});
    const itens = r.itens || [];
    if (!itens.length) return fala('Não há nada recente para desfazer (guardo só as últimas 24 horas).');
    const box = el('div', 'margin-top:8px;display:grid;gap:6px;font-size:12.5px');
    for (const it of itens) {
      const ln = el('div', 'display:flex;align-items:center;gap:8px');
      const b = el('button', 'padding:3px 10px;font-size:12px', '↶ Desfazer');
      b.onclick = async () => { b.disabled = true; try { const x = await sys('desfazer_ultima', { id: it.id }); ln.style.opacity = .5; b.textContent = x.desfeito ? '✓ desfeito' : '✗'; if (!x.desfeito) addMsg(`Não consegui desfazer ${x.o_que || ''}: ${x.motivo || ''}`, 'sys'); } catch (e) { b.textContent = '✗'; addMsg('Não consegui: ' + e.message, 'sys'); } };
      ln.append(el('span', 'opacity:.6;min-width:38px', it.quando), el('span', 'flex:1', it.o_que), b);
      box.append(ln);
    }
    addMsg('↶ O que dá para desfazer (últimas 24 h, mais recente primeiro):', 'bot', box);
    try { speak(`Tem ${itens.length} ${itens.length === 1 ? 'coisa' : 'coisas'} que dá para desfazer. O mais recente: ${itens[0].o_que}.`); } catch (_) {}
  }

  /* ================= 4. transcrever áudios e reuniões ================= */
  const AUDIO = /\.(mp3|m4a|wav|ogg|oga|opus|webm|flac|mp4|mpeg|mpga|aac)$/i;
  const PARTE = 20 * 1024 * 1024;
  const b64De = blob => new Promise((ok, er) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => er(r.error); r.readAsDataURL(blob); });
  const espera = ms => new Promise(r => setTimeout(r, ms));
  // manda uma parte; se o Groq pedir para esperar (limite por minuto/hora), espera até 3 min e tenta de novo
  async function enviarParte(blob, nome, sessao, parte, total, status) {
    for (let tent = 0; tent < 4; tent++) {
      try { return await sys('audio_transcrever', { b64: await b64De(blob), nome, mime: blob.type, sessao, parte, total }); }
      catch (e) {
        const m = String(e.message || e).match(/retry-after=(\d+(?:\.\d+)?)s/) || String(e.message || e).match(/try again in (?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
        const seg = m ? (m.length > 2 ? (+(m[1] || 0) * 60 + +m[2]) : +m[1]) : 0;
        if (!/HTTP 429/.test(e.message) || !seg || seg > 180) throw e;
        status && status(`limite do Groq: espero ${Math.ceil(seg)} s e continuo…`);
        await espera((seg + 2) * 1000);
      }
    }
    throw new Error('O Groq continuou no limite.');
  }
  // WAV 16 kHz mono a partir de um pedaço do áudio decodificado
  function wav(amostras) {
    const buf = new ArrayBuffer(44 + amostras.length * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + amostras.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, amostras.length * 2, true);
    for (let i = 0; i < amostras.length; i++) { const s = Math.max(-1, Math.min(1, amostras[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([buf], { type: 'audio/wav' });
  }
  async function partesDo(f) {
    if (f.size <= PARTE) return [f];
    if (f.size > 400 * 1024 * 1024) throw new Error('Esse áudio é grande demais (mais de 400 MB). Corte em partes menores.');
    // arquivo grande: decodifica a 16 kHz e corta em pedaços de 10 min (≈19 MB cada)
    const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 16000, 16000);
    const dec = await ctx.decodeAudioData(await f.arrayBuffer());
    const mono = new Float32Array(dec.length);
    for (let c = 0; c < dec.numberOfChannels; c++) { const d = dec.getChannelData(c); for (let i = 0; i < d.length; i++) mono[i] += d[i] / dec.numberOfChannels; }
    const passo = 16000 * 600, out = [];
    for (let i = 0; i < mono.length; i += passo) out.push(wav(mono.subarray(i, i + passo)));
    return out;
  }
  async function transcreverArquivo(f) {
    const msg = addMsg(`🎙 Transcrevendo "${f.name}"…`, 'sys');
    const status = t => { msg.textContent = `🎙 "${f.name}": ${t}`; };
    try {
      status('preparando o áudio…');
      const partes = await partesDo(f);
      const sessao = 'A' + Date.now().toString(36);
      for (let i = 0; i < partes.length; i++) {
        status(partes.length > 1 ? `transcrevendo parte ${i + 1} de ${partes.length}…` : 'transcrevendo…');
        await enviarParte(partes[i], partes.length > 1 ? f.name.replace(/\.\w+$/, '') + `-${i + 1}.wav` : f.name, sessao, i + 1, partes.length, status);
      }
      status('resumindo…');
      await resumir(sessao, f.name);
      msg.remove();
    } catch (e) { status('não consegui: ' + (e.message || e)); }
  }
  // painel com o resumo e as tarefas/lembretes sugeridos (ele marca o que quer criar)
  async function resumir(sessao, nome) {
    const r = await sys('audio_resumir', { sessao });
    const box = el('div', 'margin-top:8px;font-size:12.5px;line-height:1.5;display:grid;gap:6px');
    if (r.resumo) box.append(el('div', '', r.resumo)); else box.append(el('div', 'opacity:.7', 'Não consegui resumir agora (IA sem cota?), mas a transcrição foi salva.'));
    if (r.decisoes && r.decisoes.length) { box.append(el('div', 'font-weight:600', 'Decisões')); r.decisoes.forEach(x => box.append(el('div', '', '• ' + x))); }
    const marcados = [];
    const item = (tipo, x, rot) => { const lb = el('label', 'display:flex;gap:6px;align-items:flex-start;cursor:pointer'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = true; lb.append(cb, el('span', '', rot)); marcados.push({ tipo, x, cb }); return lb; };
    if (r.tarefas && r.tarefas.length) { box.append(el('div', 'font-weight:600', 'Tarefas sugeridas')); r.tarefas.forEach(t => box.append(item('tarefa', t, t.texto + (t.data ? ` (${t.data.split('-').reverse().join('/')})` : '')))); }
    if (r.lembretes && r.lembretes.length) { box.append(el('div', 'font-weight:600', 'Lembretes sugeridos')); r.lembretes.forEach(l => box.append(item('lembrete', l, l.texto + (l.quando ? ` (${l.quando.replace('T', ' ').split(' ').map((p, i) => i ? p : p.split('-').reverse().join('/')).join(' ')})` : ' (sem horário: não dá para criar)')))); }
    const acoes = [];
    if (marcados.length) acoes.push(['Criar os marcados', async ev => {
      ev.target.disabled = true;
      const tarefas = marcados.filter(m => m.tipo === 'tarefa' && m.cb.checked).map(m => m.x), lembretes = marcados.filter(m => m.tipo === 'lembrete' && m.cb.checked).map(m => m.x);
      try { const x = await sys('audio_criar_itens', { tarefas, lembretes }); fala(`Criei ${x.criados.length} ${x.criados.length === 1 ? 'item' : 'itens'}.${x.erros.length ? ' Não deu: ' + x.erros.join('; ') : ''}`); } catch (e) { fala('Não consegui criar: ' + e.message); }
    }]);
    acoes.push(['Abrir a transcrição', () => sys('abrir', { caminho: r.arquivo }).catch(e => addMsg('Não consegui abrir: ' + e.message, 'sys'))]);
    box.append(botoes(acoes));
    box.append(el('div', 'opacity:.6;font-size:11px', `${r.duracao} · salva em ${r.arquivo}. Pode perguntar sobre o que foi falado.`));
    addMsg(`🎙 ${r.titulo || nome}`, 'bot', box);
    try { speak(`Pronto, transcrevi ${r.titulo || 'o áudio'}. ${r.resumo ? String(r.resumo).split(/(?<=[.!?])\s/)[0] : ''} ${marcados.length ? 'Marquei as tarefas e lembretes que achei; é só conferir e criar.' : ''}`); } catch (_) {}
  }
  // soltar um áudio na janela
  addEventListener('drop', e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f || !AUDIO.test(f.name) || window.NovaLocked) return;
    e.preventDefault();
    if (!DESK) return addMsg('🎙 Transcrever áudio só funciona no app NOVA.', 'sys');
    transcreverArquivo(f);
  });
  // gravar uma reunião (microfone; com "som do PC" também o áudio do computador): partes de 20 min transcritas enquanto grava
  let grav = null;
  async function gravarReuniao(comPC) {
    if (grav) return fala('Já estou gravando. Diga "para de gravar" quando terminar.');
    let mic;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { return fala('Não consegui usar o microfone: ' + e.message); }
    const tracks = [mic];
    let stream = mic, ac = null, tela = null;
    if (comPC) {
      try {
        tela = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        if (tela.getAudioTracks().length) {
          ac = new AudioContext(); const dst = ac.createMediaStreamDestination();
          ac.createMediaStreamSource(mic).connect(dst); ac.createMediaStreamSource(new MediaStream(tela.getAudioTracks())).connect(dst);
          stream = dst.stream; tracks.push(tela);
        } else { tela.getTracks().forEach(t => t.stop()); tela = null; addMsg('Não veio o som do PC (marque "compartilhar áudio do sistema"). Vou gravar só o microfone.', 'sys'); }
      } catch (_) { addMsg('Sem o som do PC: vou gravar só o microfone.', 'sys'); }
    }
    const sessao = 'R' + Date.now().toString(36), mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    grav = { sessao, inicio: Date.now(), parte: 0, envios: [], parando: false, rec: null, timer: null, tracks, ac };
    const barra = el('div', 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:9998;background:rgba(40,6,12,.9);border:1px solid rgba(255,90,110,.7);color:#ffd9de;border-radius:999px;padding:6px 14px;font:600 13px system-ui;display:flex;gap:10px;align-items:center');
    const tempo = el('span', '', '● 00:00'), parar = el('button', 'padding:2px 10px;font-size:12px', 'Parar');
    parar.onclick = () => pararGravacao(); barra.append(tempo, parar); document.body.append(barra); grav.barra = barra;
    grav.relogio = setInterval(() => { const s = Math.floor((Date.now() - grav.inicio) / 1000); tempo.textContent = `● ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000);
    const novaParte = () => {
      const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24000 }), pedacos = [];
      const n = ++grav.parte;
      rec.ondataavailable = ev => ev.data && ev.data.size && pedacos.push(ev.data);
      rec.onstop = () => { const blob = new Blob(pedacos, { type: 'audio/webm' }); if (blob.size > 2000) grav.envios.push(enviarParte(blob, `reuniao-${n}.webm`, sessao, n, n, null).catch(e => ({ erro: e.message }))); };
      rec.start(10000); grav.rec = rec;
    };
    novaParte();
    grav.timer = setInterval(() => { if (grav && !grav.parando) { grav.rec.stop(); novaParte(); } }, 20 * 60000);
    fala(`Gravando a reunião${tela ? ' com o som do PC' : ''}. Quando terminar, diga "para de gravar" ou clique em Parar.`);
  }
  async function pararGravacao() {
    if (!grav) return fala('Não estou gravando nada.');
    const g = grav; g.parando = true; clearInterval(g.timer); clearInterval(g.relogio);
    await new Promise(r => { g.rec.addEventListener('stop', () => setTimeout(r, 50), { once: true }); g.rec.stop(); });
    g.tracks.forEach(s => s.getTracks().forEach(t => t.stop())); try { g.ac && g.ac.close(); } catch (_) {}
    g.barra.remove(); grav = null;
    const msg = addMsg('🎙 Terminando a transcrição da reunião…', 'sys');
    const res = await Promise.all(g.envios);
    const falhas = res.filter(x => x && x.erro);
    if (falhas.length === res.length) { msg.textContent = '🎙 Não consegui transcrever: ' + (falhas[0] ? falhas[0].erro : 'a gravação ficou vazia'); return; }
    try { await resumir(g.sessao, 'Reunião'); msg.remove(); } catch (e) { msg.textContent = '🎙 Transcrevi, mas não consegui resumir: ' + e.message; }
  }
  window.novaGravando = () => !!grav;
  LOCAL_TOOLS.gravar_reuniao = async a => { if (a.parar) { pararGravacao(); return { ok: true, instrucao: 'Diga só que está terminando a transcrição.' }; } gravarReuniao(!!a.som_do_pc); return { ok: true, instrucao: 'A gravação começou; não diga mais nada além de confirmar.' }; };
  TOOL_DECLS.push({ name: 'gravar_reuniao', description: 'Grava uma reunião ou conversa pelo microfone (e o som do PC, se pedir) e no fim transcreve, resume e sugere tarefas. parar=true termina.', parameters: { type: 'OBJECT', properties: { parar: { type: 'BOOLEAN' }, som_do_pc: { type: 'BOOLEAN', description: 'gravar também o áudio do computador (reunião online)' } } } },
    { name: 'audio_resumir', description: 'Resume de novo a última transcrição de áudio (resumo, decisões, tarefas e lembretes sugeridos).', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { gravar_reuniao: 'Gravando a reunião', audio_resumir: 'Resumindo o áudio', limpeza_analisar: 'Vendo o que dá para limpar', limpeza_executar: 'Mandando para a Lixeira', claude_contexto: 'Levando o contexto para o Claude', desfazer_listar: 'Vendo o que dá para desfazer' });

  /* ================= 7. levar o contexto para o Claude ================= */
  function contextoDaTela() {
    const p = window.__agentPlan;
    const tarefa = p ? `${p.objetivo}\n` + p.etapas.map((e, i) => `${i + 1}. [${e.estado}] ${e.texto}${e.resultado ? ' → ' + e.resultado : ''}`).join('\n') : '';
    let conversa = '';
    try { conversa = (history || []).slice(-6).map(h => `${h.role === 'user' ? 'Eu' : 'NOVA'}: ${(h.parts || []).map(x => x.text || '').join(' ').replace(/\s+/g, ' ').slice(0, 300)}`).filter(x => x.length > 6).join('\n'); } catch (_) {}
    return { tarefa, conversa };
  }
  async function levarProClaude(pedido) {
    try {
      const r = await sys('claude_contexto', { pedido, ...contextoDaTela() });
      fala(`Abri o Claude com o pedido e o contexto escritos (${r.partes} ${r.partes === 1 ? 'parte' : 'partes'}). Confira, apague o que não quiser mandar e envie.`);
    } catch (e) { fala('Não consegui levar para o Claude: ' + e.message); }
  }
  LOCAL_TOOLS.claude_contexto = async a => { const r = await sys('claude_contexto', { pedido: a.pedido || '', ...contextoDaTela() }); return r; };
  TOOL_DECLS.push({ name: 'claude_contexto', description: 'Abre o Claude (claude.ai) com o pedido e o contexto do que ele está fazendo (erro na tela, documento aberto, tarefa atual, conversa) escritos na caixa, para ELE conferir e enviar.', parameters: { type: 'OBJECT', properties: { pedido: S('o que perguntar ao Claude (opcional)') } } });

  /* ================= 8. limpeza segura do PC ================= */
  async function mostrarLimpeza() {
    const msg = addMsg('🧹 Procurando temporários velhos, Downloads esquecidos e duplicados…', 'sys');
    let r; try { r = await sys('limpeza_analisar', {}); } catch (e) { msg.textContent = '🧹 Não consegui analisar: ' + e.message; return; }
    msg.remove();
    const cats = r.categorias.filter(c => c.itens);
    if (!cats.length) return fala('Olhei os temporários, a pasta Downloads e os duplicados: não tem nada que valha limpar agora.');
    const box = el('div', 'margin-top:8px;font-size:12.5px;line-height:1.45;display:grid;gap:8px');
    const marc = [];
    for (const c of cats) {
      const lb = el('label', 'display:flex;gap:6px;align-items:flex-start;cursor:pointer'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = c.chave !== 'downloads';   // Downloads: ele decide
      const t = el('div'); t.append(el('div', 'font-weight:600', `${c.titulo} — ${c.tamanho} (${c.itens} ${c.itens === 1 ? 'item' : 'itens'})`), el('div', 'opacity:.7;font-size:11.5px', c.exemplos.map(x => x.nome + (x.igual_a ? ` = ${x.igual_a}` : '') + ` (${x.tamanho})`).join(' · ') + (c.itens > c.exemplos.length ? ' …' : '')));
      lb.append(cb, t); box.append(lb); marc.push({ c, cb });
    }
    box.append(botoes([['Mandar os marcados para a Lixeira', async ev => {
      const categorias = marc.filter(m => m.cb.checked).map(m => m.c.chave);
      if (!categorias.length) return addMsg('Nada marcado.', 'sys');
      ev.target.disabled = true; ev.target.textContent = 'Mandando…';
      try { const x = await sys('limpeza_executar', { analise: r.analise, categorias }); fala(`Pronto: ${x.enviados_para_lixeira} ${x.enviados_para_lixeira === 1 ? 'item foi' : 'itens foram'} para a Lixeira (${x.liberado}).${x.total_erros ? ` ${x.total_erros} ficaram (estavam em uso ou sumiram).` : ''} Dá para voltar com "desfaz isso"; o espaço só libera quando esvaziar a Lixeira.`); ev.target.textContent = '✓ Feito'; }
      catch (e) { fala('Não consegui limpar: ' + e.message); ev.target.disabled = false; ev.target.textContent = 'Tentar de novo'; }
    }]]));
    box.append(el('div', 'opacity:.6;font-size:11px', 'Nada é apagado de vez: vai para a Lixeira. Não mexo em programas nem no Windows.'));
    addMsg(`🧹 Dá para liberar até ${r.total}. Marque o que pode ir para a Lixeira:`, 'bot', box);
    try { speak(`Achei até ${r.total} para liberar. Marque o que pode ir para a Lixeira e confirme no botão.`); } catch (_) {}
  }
  TOOL_DECLS.push({ name: 'limpeza_analisar', description: 'Limpeza do PC: procura arquivos temporários velhos, Downloads sem mexer há 90 dias e arquivos duplicados, com o tamanho de cada grupo. Não apaga nada.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'limpeza_executar', description: 'Manda para a Lixeira as categorias escolhidas da última limpeza_analisar (temporarios, downloads, duplicados). Só depois do sim dele.', parameters: { type: 'OBJECT', properties: { analise: S('id da análise'), categorias: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['categorias'] } });
  if (typeof CONFIRM !== 'undefined') CONFIRM.limpeza_executar = a => [`Mandar para a Lixeira: ${(a.categorias || []).join(', ')}? (dá para recuperar da Lixeira)`, 'Posso mandar esses arquivos para a Lixeira?'];

  /* ================= atalhos diretos (sem depender da IA) ================= */
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      const vai = async f => { addMsg(t, 'user'); try { await f(); } catch (e) { fala('Não consegui: ' + (e.message || e)); } };
      if (/^(nova,? )?((quanto|quantos tokens) (eu )?(ja )?(usei|gastei|gasto|uso) (de |da )?(ia|inteligencia artificial)|uso da ia|consumo da ia|contador (de uso )?da ia|gasto da ia)( hoje| no mes| esse mes)?$/.test(n)) return vai(mostrarUso);
      if (/^(nova,? )?(o que (da|eu posso|posso|voce pode) (pra |para )?desfazer|historico (do |de )?desfazer|lista (o que da pra |do )?desfazer|desfazer o que)$/.test(n)) return vai(mostrarDesfazer);
      if (/^(nova,? )?(limpa|limpar|faz uma limpeza|faca uma limpeza|limpeza)( segura)?( d[oa]| n[oa]| [oa]| meu| minha)? (pc|computador|notebook|note)$/.test(n)) return vai(mostrarLimpeza);
      if (/^(nova,? )?(grava|gravar|comeca a gravar|comece a gravar|transcreve|transcrever)( a| essa| esta| uma)? (reuniao|aula|conversa|ligacao|chamada)( (com|e) o (som|audio) do (pc|computador))?$/.test(n)) { addMsg(t, 'user'); return gravarReuniao(/som|audio/.test(n)); }
      if (grav && /^(nova,? )?(para|pare|parar|termina|terminar|encerra|encerrar|finaliza)( de gravar| a gravacao| a reuniao| a gravação)?$/.test(n)) { addMsg(t, 'user'); return pararGravacao(); }
      if (/^(nova,? )?(fecha|fechar|tira|tirar|some com|limpa|limpar)( os| todos os| esses| esse| o| a| essa)? (avisos?|popups?|pop ups?|lembretes? da tela|notificac\w+ da tela)( da tela)?$/.test(n)) return vai(async () => { const r = await sys('hud_fechar_avisos', {}); fala(r.fechados ? `Fechei ${r.fechados} ${r.fechados === 1 ? 'aviso' : 'avisos'}.` : 'Não tinha aviso aberto na tela.'); });
      if (/^(nova,? )?((me )?(liga|ligue|ligar|chama|chame)( pra mim| para mim| no (meu )?(celular|telefone|telegram))?|(faz|faca|fazer|manda|mande)( uma)? (ligacao|chamada)( de)?( teste)?( no (meu )?(celular|telefone|telegram))?|(testa|testar|teste)( a| da)? (ligacao|chamada)( no (celular|telefone|telegram))?|ligacao (de )?teste)$/.test(n)) return vai(async () => { const r = await sys('telegram_ligacao_teste'); fala(`Pronto, mandei a ligação de teste pelo Telegram às ${r.hora}. Se o celular não tocar como chamada: ${r.dica}`); });
      if (/^(nova,? )?diagnostico (dos|do) (avisos?|popups?|hud)( em \d{1,2} ?(s|seg\w*))?$/.test(n)) return vai(async () => { const seg = +((n.match(/em (\d{1,2})/) || [])[1] || 0); if (seg) { addMsg(`⏳ Em ${seg} segundos eu leio os avisos: deixe o mouse parado em cima do botão do aviso (sem clicar).`, 'sys'); await new Promise(r => setTimeout(r, seg * 1000)); } const r = await sys('hud_diagnostico', {}); const pre = el('pre', 'white-space:pre-wrap;font-size:11px;max-height:340px;overflow:auto;margin-top:6px', JSON.stringify(r, null, 1)); addMsg('🩺 Diagnóstico dos avisos (mande um print disso para o Claude se um aviso não fechar):', 'bot', pre); });
      const cl = t.match(/^(?:nova[,\s]+)?(?:manda|mande|leva|leve|envia|envie|passa|passe)\s+(?:isso|isto|esse erro|essa tela|o contexto|tudo)\s+(?:pro|pra o|para o|ao)\s+claude(?:\s*[:,]\s*|\s+e\s+(?:pergunta|pede|diz)\s+)?(.*)$/i);
      if (cl && !/\bclaude\s+code\b/i.test(t)) { addMsg(t, 'user'); return levarProClaude(cl[1].trim()); }
    }
    return _pi.call(this, raw, ...rest);
  };
  window.novaUtil = { mostrarUso, mostrarDesfazer, mostrarLimpeza, gravarReuniao, pararGravacao, levarProClaude };
})();
