/* NOVA Carro — a NOVA só por voz, para usar dirigindo (celular no Bluetooth do carro; tela pelo espelhamento).
   • Voz: reconhecimento e fala do próprio Android (NovaNative.ouvir / falar). Nada de IA local.
   • IA: Groq (grátis) e Gemini (grátis, com pesquisa do Google para coisas atuais). As chaves ficam no cofre do
     Android (Keystore) e as chamadas saem pelo lado nativo: esta tela nunca vê as chaves.
   • Respostas curtas, sem listas nem símbolos: é para ouvir, não para ler. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const N = window.NovaNative || null;            // ponte nativa (Android); no navegador de teste, um simulador é injetado
  const ls = { get: (k, d) => { try { const v = localStorage.getItem('carro.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
               set: (k, v) => { try { localStorage.setItem('carro.' + k, JSON.stringify(v)); } catch (_) {} } };
  const cfg = { nome: ls.get('nome', 'Gustavo'), cidade: ls.get('cidade', 'São Roque'), continuo: ls.get('continuo', false), gps: ls.get('gps', 'waze'), casa: ls.get('casa', ''), trabalho: ls.get('trabalho', '') };

  /* ---------- relógio ---------- */
  const relogio = () => { $('hora').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  relogio(); setInterval(relogio, 5000);

  /* ---------- estado (núcleo + texto) ---------- */
  let estado = 'idle';
  const ROTULO = { idle: 'Toque no núcleo para falar', listening: 'Ouvindo', thinking: 'Pensando', speaking: 'Falando' };
  function setEstado(s, rotulo) { estado = s; window.nucleoEstado && window.nucleoEstado(s); $('estado').textContent = rotulo || ROTULO[s] || ''; if (s !== 'listening' && s !== 'speaking') window.__vozNivel = 0; }
  const mostrar = t => { $('fala').textContent = t || ''; };

  /* ---------- ponte nativa: IA ---------- */
  const pend = new Map(); let seq = 0;
  window.__novaResp = (id, status, texto) => { const p = pend.get(id); if (!p) return; pend.delete(id); clearTimeout(p.t); p.ok({ status, texto }); };
  function nativo(provedor, caminho, corpo, ms = 40000) {
    if (!N) return Promise.reject(new Error('sem ponte'));
    return new Promise((ok, falha) => { const id = 'r' + (++seq);
      pend.set(id, { ok, t: setTimeout(() => { pend.delete(id); falha(new Error('demorou demais')); }, ms) });
      N.ia(id, provedor, caminho, corpo ? JSON.stringify(corpo) : ''); });
  }
  const temChave = p => { try { return !!(N && N.temChave(p)); } catch (_) { return false; } };

  /* ---------- contexto: hora, clima ---------- */
  let clima = null, climaEm = 0;
  async function atualizarClima() {
    if (Date.now() - climaEm < 30 * 60e3 && clima) return;
    try {
      const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=' + encodeURIComponent(cfg.cidade))).json();
      const l = g.results && g.results[0]; if (!l) return;
      const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${l.latitude}&longitude=${l.longitude}&current=temperature_2m,precipitation,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=2&timezone=auto`)).json();
      const c = w.current || {}, d = w.daily || {};
      clima = `Clima em ${l.name}: agora ${Math.round(c.temperature_2m)}°C${c.precipitation > 0 ? ', chovendo' : ''}; hoje mín ${Math.round(d.temperature_2m_min[0])}° máx ${Math.round(d.temperature_2m_max[0])}°, chance de chuva ${d.precipitation_probability_max[0]}%; amanhã mín ${Math.round(d.temperature_2m_min[1])}° máx ${Math.round(d.temperature_2m_max[1])}°, chuva ${d.precipitation_probability_max[1]}%.`;
      climaEm = Date.now();
    } catch (_) {}
  }
  atualizarClima();
  const agora = () => new Date().toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  function sistema() {
    return `Você é a NOVA, assistente pessoal do ${cfg.nome}, falando com ele pelo som do carro enquanto ele dirige. ` +
      `Responda SEMPRE em português do Brasil, em 1 a 3 frases curtas e naturais para ouvir (nada de listas, markdown, emojis, links ou símbolos). ` +
      `Seja direta e calorosa. Se for algo perigoso para quem dirige (ler textos longos, mexer no celular), sugira deixar para depois. ` +
      `Agora: ${agora()}. Cidade: ${cfg.cidade}. ${clima || ''} ` +
      `Neste modo você abre o GPS ("me leva para…"), toca música no Spotify ("toca…", "pausa", "próxima") e faz ligações ("liga para…"); se ele pedir isso de outro jeito, ensine a frase. Você NÃO tem acesso ao PC, arquivos, e-mails, WhatsApp ou agenda: isso fica para a NOVA do computador. ` +
      `Nunca invente números, horários ou notícias: se não souber, diga que não sabe.`;
  }

  /* ---------- IA ---------- */
  const hist = [];   // [{role:'user'|'assistant', content}]
  const lembrar = (role, content) => { hist.push({ role, content }); while (hist.length > 12) hist.shift(); };
  const PRECISA_WEB = /\b(not[ií]cia|aconteceu|hoje no|resultado|placar|jogo d[eo]|quem ganhou|pre[cç]o|quanto (custa|est[aá])|cota[cç][aã]o|d[oó]lar|euro|bitcoin|tr[aâ]nsito|aberto agora|que horas (abre|fecha)|hor[aá]rio de funcionamento|lan[cç]amento|elei[cç]|pesquis[ae])\b/i;
  const GROQ = ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b', 'llama-3.1-8b-instant'];
  const fora = {};   // modelo → até quando evitar (limite por minuto)
  async function groq(texto) {
    let ultimo = '';
    for (const m of GROQ) {
      if (fora[m] > Date.now()) continue;
      const corpo = { model: m, temperature: .6, max_tokens: 400, messages: [{ role: 'system', content: sistema() }, ...hist, { role: 'user', content: texto }] };
      if (/gpt-oss/.test(m)) corpo.reasoning_effort = 'low';
      const r = await nativo('groq', 'chat/completions', corpo).catch(e => ({ status: 0, texto: e.message }));
      if (r.status === 200) { try { const j = JSON.parse(r.texto); const t = (j.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (t) return t; } catch (_) {} }
      ultimo = `Groq ${r.status}`;
      if (r.status === 429 || r.status === 413 || r.status === 400 || r.status >= 500 || r.status === 0) { fora[m] = Date.now() + (r.status === 429 ? 60e3 : 15e3); continue; }
      break;   // 401 (chave) e afins: não adianta trocar de modelo
    }
    throw new Error(ultimo || 'Groq indisponível');
  }
  async function gemini(texto, web) {
    const contents = [...hist.map(h => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.content }] })), { role: 'user', parts: [{ text: texto }] }];
    const corpo = { systemInstruction: { parts: [{ text: sistema() }] }, contents, generationConfig: { temperature: .5, maxOutputTokens: 500 } };
    if (web) corpo.tools = [{ google_search: {} }];
    let ultimo = '';
    for (const m of ['gemini-3.8-flash', 'gemini-flash-latest']) {
      const r = await nativo('gemini', `models/${m}:generateContent`, corpo).catch(e => ({ status: 0, texto: e.message }));
      if (r.status === 200) { try { const j = JSON.parse(r.texto); const t = (j.candidates[0].content.parts || []).map(p => p.text || '').join('').trim(); if (t) return t; } catch (_) {} }
      ultimo = `Gemini ${r.status}`; if (r.status !== 404) break;
    }
    throw new Error(ultimo || 'Gemini indisponível');
  }
  async function pensar(texto) {
    const g = temChave('groq'), ge = temChave('gemini');
    if (!g && !ge) return 'Ainda não tenho as chaves das IAs. Toque na engrenagem e cole a chave do Groq ou do Gemini.';
    const web = PRECISA_WEB.test(texto);
    const ordem = web ? [ge && (() => gemini(texto, true)), g && (() => groq(texto))] : [g && (() => groq(texto)), ge && (() => gemini(texto, false))];
    let erro = '';
    for (const f of ordem.filter(Boolean)) { try { const t = await f(); return limpar(t); } catch (e) { erro = e.message; } }
    if (/429/.test(erro)) return 'As IAs grátis chegaram no limite agora. Tenta de novo em um minuto.';
    if (/401|403/.test(erro)) return 'A chave da IA não foi aceita. Confira na engrenagem.';
    if (/ 0$|demorou|sem ponte/.test(erro)) return 'Estou sem internet agora.';
    return 'Não consegui pensar nisso agora. Tenta de novo?';
  }
  const limpar = t => String(t).replace(/\*\*|__|`|#+\s?/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/\s+/g, ' ').trim();

  /* ---------- voz ---------- */
  let silencios = 0, falando = false;
  window.__novaVoz = (ev, dado) => {
    if (ev === 'pronto') { setEstado('listening'); $('ouvido').textContent = ''; }
    else if (ev === 'nivel') { window.__vozNivel = Math.max(0, Math.min(1, (+dado + 2) / 12)); }
    else if (ev === 'parcial') { $('ouvido').textContent = dado || ''; }
    else if (ev === 'ouviu') { window.__vozNivel = 0; silencios = 0; tratar(String(dado || '').trim()); }
    else if (ev === 'erro') {
      window.__vozNivel = 0;
      // 6/7 = não ouviu nada; na conversa contínua tenta mais uma vez e depois descansa
      if ((+dado === 6 || +dado === 7) && cfg.continuo && ++silencios < 2) return setTimeout(ouvir, 300);
      silencios = 0; setEstado('idle', +dado === 9 ? 'Permita o microfone nas configurações do Android' : +dado === 6 || +dado === 7 ? 'Não ouvi. Toque para falar' : 'Toque no núcleo para falar');
    }
  };
  window.__novaFala = (ev, dado) => {
    if (ev === 'inicio') { falando = true; setEstado('speaking'); }
    else if (ev === 'nivel') { window.__vozNivel = +dado || 0; }
    else if (ev === 'fim' || ev === 'erro') { falando = false; setEstado('idle'); const ja = ouvirDepois; ouvirDepois = false; if ((cfg.continuo || ja) && ev === 'fim') setTimeout(ouvir, 350); }
  };
  // enquanto fala, o núcleo pulsa num ritmo de fala (o Android não entrega o volume da própria voz)
  setInterval(() => { if (falando) window.__vozNivel = .35 + Math.abs(Math.sin(Date.now() / 140)) * .45 * Math.random(); }, 90);
  function ouvir() { if (!N) return; try { N.calar(); } catch (_) {} N.ouvir(); }
  function falar(t) { mostrar(t); if (N) N.falar(t); else setEstado('idle'); }

  /* ---------- ações: GPS, música, ligação (entendidas direto, sem gastar IA) ---------- */
  const sem = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
  let pendente = null, ouvirDepois = false;
  function perguntar(t, p) { pendente = p; ouvirDepois = true; falar(t); }
  function lugarSalvo(d) { const x = sem(d).replace(/^(a |o |minha |meu )/, '').replace(/^minha /, '');
    if (/^(casa|minha casa)$/.test(x) && cfg.casa) return cfg.casa; if (/^(trabalho|serviço|servico|firma|empresa)$/.test(x) && cfg.trabalho) return cfg.trabalho; return d; }
  function acharContato(nome) {
    const r = N.contatos(nome);
    if (r === 'permissao') return 'permissao'; if (r === 'erro') return null;
    let lista = []; try { lista = JSON.parse(r); } catch (_) {}
    const alvo = sem(nome).replace(/^(a |o |pra |para )/, ''); if (!alvo) return null;
    let melhor = null, nota = 0;
    for (const c of lista) { const n = sem(c.nome); if (!n) continue;
      const k = n === alvo ? 4 : n.startsWith(alvo + ' ') || n.split(' ').includes(alvo) ? 3 : n.startsWith(alvo) ? 2 : n.includes(alvo) ? 1 : 0;
      if (k > nota) { nota = k; melhor = c; } }
    return melhor;
  }
  const falarNumero = n => String(n).replace(/\D/g, '').slice(-4).split('').join(' ');
  function acao(texto) {
    const t = sem(texto);
    // confirmação pendente (ligação)
    if (pendente) {
      const p = pendente; pendente = null;
      // só um "sim" de verdade confirma (resposta curta); "liga pro Fulano" é outro pedido, não confirmação
      if (/^(sim|pode|isso|confirmo|confirma|claro|manda|ok|beleza|positivo|liga|ligar|pode ligar|isso mesmo|sim pode|sim liga|pode sim)( sim| por favor| pode| ligar| liga)?$/.test(t)) {
        const r = N.ligar(p.numero);
        if (r === 'permissao') { pendente = p; return 'Preciso da sua permissão para fazer ligações. Toque em permitir na tela e me peça de novo.'; }
        return r === 'ok' ? '' : 'Não consegui ligar agora.';
      }
      if (/^(nao|cancela|cancelar|deixa|esquece|negativo)\b/.test(t)) return 'Tudo bem, não liguei.';
      // qualquer outra coisa: cancela a ligação e trata como pedido novo
    }
    // música: controles
    if (/^(pausa|pausar|pare a musica|para a musica|para de tocar|silencio)\b/.test(t)) { N.midia('pausar'); return 'Pausei.'; }
    if (/^(proxima|pula|pular|passa|avanca)( musica| faixa)?$/.test(t) || /^(proxima musica|passa a musica|pula essa)/.test(t)) { N.midia('proxima'); return ''; }
    if (/^(volta|voltar|anterior)( a)?( musica| faixa)?( anterior)?$/.test(t) || /^musica anterior/.test(t)) { N.midia('anterior'); return ''; }
    if (/^(continua|continuar|volta a tocar|despausa|play|solta o som)( a musica)?$/.test(t)) { N.midia('continuar'); return ''; }
    let m = /^(toca|tocar|toque|coloca|coloque|poe|bota|bote|quero ouvir)\b/.test(t) || /^(abre|abrir|abra)( o)? spotify$/.test(t);
    if (m) {
      const busca = texto.replace(/^\s*(quero ouvir|toca|tocar|toque|coloca|coloque|p[oõ]e|bota|bote|abre|abrir|abra)\s*/i, '')
        .replace(/\s*\b(no|pelo|do|o)?\s*spotify\b\s*/ig, ' ').trim()
        .replace(/^(a|o|uma|um|as|os)\s+/i, '').replace(/^(m[uú]sicas?|som)\s+(d[aoe]s?\s+)?/i, '').trim();
      const r = N.tocar(busca);
      if (r === 'sem_spotify') return 'Não achei o Spotify instalado neste celular.';
      if (r !== 'ok') return 'Não consegui abrir o Spotify.';
      return busca ? '' : 'Abri o Spotify.';
    }
    // GPS
    m = t.match(/^(?:me )?(?:leva|leve|levar|navega|navegar|me guia|guia|traca (?:uma )?rota|rota)\s+(?:ate o|ate a|ate|para o|para a|para|pra|pro|ao|a|no|na|em)?\s*(.+)$/) ||
        t.match(/^(?:vamos|vai|ir|quero ir|bora)\s+(?:ate o|ate a|ate|para o|para a|para|pra|pro|ao)\s+(.+)$/) ||
        t.match(/^como (?:eu )?(?:chego|faco para chegar|faco pra chegar|vou)\s+(?:ate o|ate a|ate|ao|a|na|no|em|para|pra)\s+(.+)$/);
    let pref = cfg.gps, destino = m ? m[1] : null;
    const ab = t.match(/^(?:abre|abrir|abra)\s+(?:o\s+)?(waze|google maps|maps|gps|mapa)(?:\s+(?:ate o|ate a|ate|para o|para a|para|pra|pro|ao|no|na)\s+(.+))?$/);
    if (ab) { destino = ab[2] || ''; if (ab[1] === 'waze') pref = 'waze'; else if (/maps/.test(ab[1])) pref = 'maps'; }
    if (destino !== null) {
      // o destino fica no fim da frase: pega as mesmas palavras do jeito que foram faladas (com acento e maiúsculas)
      const k = destino.trim() ? destino.trim().split(' ').length : 0;
      if (k) destino = texto.trim().replace(/[.!?]+$/, '').split(/\s+/).slice(-k).join(' ');
      destino = lugarSalvo(destino.trim());
      const r = N.navegar(destino, pref);
      if (r === 'nenhum') return 'Não achei o Waze nem o Google Maps neste celular.';
      if (r === 'erro') return 'Não consegui abrir o GPS.';
      return destino ? `Abrindo a rota para ${destino}.` : 'Abri o GPS.';
    }
    // ligação
    m = t.match(/^(?:liga|ligar|ligue|telefona|telefonar|telefone|faz uma ligacao|faca uma ligacao)\s+(?:para o|para a|pra o|pra a|para|pra|pro)\s+(.+)$/);
    if (m) {
      const alvo = m[1].trim();
      if (/^\d[\d\s-]{6,}$/.test(alvo)) return perguntar(`Ligar para o número ${alvo}?`, { numero: alvo.replace(/\s/g, '') }), null;
      const c = acharContato(alvo);
      if (c === 'permissao') return 'Preciso da permissão para ver seus contatos. Toque em permitir na tela e me peça de novo.';
      if (!c) return `Não achei ${texto.trim().replace(/[.!?]+$/, '').split(/\s+/).slice(-alvo.split(' ').length).join(' ')} nos seus contatos.`;
      return perguntar(`Ligar para ${c.nome}, final ${falarNumero(c.numero)}?`, { numero: c.numero, nome: c.nome }), null;
    }
    return undefined;   // não é uma ação: segue para a IA
  }

  async function tratar(texto) {
    if (!texto) return setEstado('idle');
    $('ouvido').textContent = '“' + texto + '”';
    if (/^(para|pare|chega|tchau|obrigad[oa],? (é|e) s[oó] isso)$/i.test(sem(texto)) || /^(tchau|chega)\b/i.test(sem(texto))) { pendente = null; cfg.continuo = false; ls.set('continuo', false); pintarContinuo(); return falar('Tudo bem. Estou aqui quando precisar.'); }
    if (N && N.navegar) {
      let r; try { r = acao(texto); } catch (e) { r = 'Não consegui fazer isso agora.'; }
      if (r === null) return;                        // perguntou algo e vai ouvir a resposta
      if (r !== undefined) { lembrar('user', texto); if (r) { lembrar('assistant', r); return falar(r); } return setEstado('idle'); }
    }
    setEstado('thinking');
    if (!clima) await atualizarClima();
    const resp = await pensar(texto);
    lembrar('user', texto); lembrar('assistant', resp);
    falar(resp);
  }

  /* ---------- toques ---------- */
  $('orbBox').addEventListener('click', () => {
    if (estado === 'speaking') { try { N && N.calar(); } catch (_) {} return setEstado('idle'); }
    if (estado === 'listening') { try { N && N.pararOuvir(); } catch (_) {} return; }
    if (estado === 'thinking') return;
    silencios = 0; ouvir();
  });
  function pintarContinuo() { const b = $('continuo'); b.classList.toggle('on', !!cfg.continuo); b.textContent = 'Conversa contínua: ' + (cfg.continuo ? 'on' : 'off'); }
  $('continuo').addEventListener('click', () => { cfg.continuo = !cfg.continuo; ls.set('continuo', cfg.continuo); pintarContinuo(); });
  pintarContinuo();

  /* ---------- configurar ---------- */
  function pintarChaves() { [['groq', 'stGroq'], ['gemini', 'stGemini']].forEach(([p, id]) => { const ok = temChave(p); $(id).textContent = ok ? '· salva ✓' : '· não salva'; $(id).className = ok ? 'ok' : 'nao'; }); }
  /* ---------- voz ---------- */
  function pintarVozes() {
    if (!N || !N.vozes) return;
    let l = []; try { l = JSON.parse(N.vozes()); } catch (_) {}
    const sel = $('cVoz'); sel.innerHTML = '';
    let on = 0, off = 0;
    l.forEach(v => { const o = document.createElement('option'); o.value = v.nome;
      // os nomes do Google são códigos (pt-br-x-afs-network): mostra um nome simples, guardando o código
      const cod = (v.nome.match(/-x-([a-z]+)/) || [])[1];
      o.textContent = v.online ? `Voz ${++on} · online, natural${cod ? ' (' + cod + ')' : ''}` : `Voz ${++off} · no aparelho${cod ? ' (' + cod + ')' : ''}`;
      if (v.atual) o.selected = true; sel.appendChild(o); });
    if (!l.length) { const o = document.createElement('option'); o.textContent = 'Padrão do aparelho'; o.value = ''; sel.appendChild(o);
      $('vozDica').textContent = 'Não achei vozes em português do Google. Instale "Serviços de fala do Google" na Play Store e abra o app de novo.'; }
    let a = { tom: 1, velocidade: 1.05 }; try { a = JSON.parse(N.ajustes()); } catch (_) {}
    $('cTom').value = a.tom; $('cVel').value = a.velocidade; $('vTom').textContent = (+a.tom).toFixed(2); $('vVel').textContent = (+a.velocidade).toFixed(2);
  }
  const salvarVoz = () => { $('vTom').textContent = (+$('cTom').value).toFixed(2); $('vVel').textContent = (+$('cVel').value).toFixed(2);
    if (N && N.ajustarVoz) N.ajustarVoz($('cVoz').value, +$('cTom').value, +$('cVel').value); };
  const amostra = () => { salvarVoz(); setTimeout(() => N && N.falar(`Oi, ${cfg.nome}. Essa é a minha voz agora.`), 250); };
  $('cVoz').addEventListener('change', amostra);
  $('cTom').addEventListener('change', amostra); $('cVel').addEventListener('change', amostra);
  $('cTom').addEventListener('input', () => { $('vTom').textContent = (+$('cTom').value).toFixed(2); });
  $('cVel').addEventListener('input', () => { $('vVel').textContent = (+$('cVel').value).toFixed(2); });
  $('vozOuvir').addEventListener('click', amostra);

  $('engrenagem').addEventListener('click', () => { pintarVozes(); $('cNome').value = cfg.nome; $('cCidade').value = cfg.cidade; $('cCasa').value = cfg.casa; $('cTrab').value = cfg.trabalho; $('cGps').value = cfg.gps; pintarChaves(); $('cfg').classList.add('on'); try { $('versao').textContent = 'NOVA Carro ' + (N ? N.versao() : 'teste'); } catch (_) {} });
  document.querySelectorAll('[data-salvar]').forEach(b => b.addEventListener('click', () => {
    const p = b.dataset.salvar, inp = p === 'groq' ? $('kGroq') : $('kGemini'), v = inp.value.trim();
    inp.value = '';   // a chave sai da tela na hora
    if (!v || !N) return; N.salvarChave(p, v); pintarChaves();
  }));
  document.querySelectorAll('[data-apagar]').forEach(b => b.addEventListener('click', () => { if (N) N.apagarChave(b.dataset.apagar); pintarChaves(); }));
  $('cfgOk').addEventListener('click', () => {
    cfg.nome = $('cNome').value.trim() || cfg.nome; const c = $('cCidade').value.trim() || cfg.cidade;
    if (c !== cfg.cidade) { cfg.cidade = c; clima = null; climaEm = 0; atualizarClima(); }
    cfg.casa = $('cCasa').value.trim(); cfg.trabalho = $('cTrab').value.trim(); cfg.gps = $('cGps').value;
    ls.set('casa', cfg.casa); ls.set('trabalho', cfg.trabalho); ls.set('gps', cfg.gps);
    ls.set('nome', cfg.nome); ls.set('cidade', cfg.cidade); $('cfg').classList.remove('on');
  });
  $('cfgTeste').addEventListener('click', () => { $('cfg').classList.remove('on'); falar(`Oi, ${cfg.nome}. Estou pronta para a estrada.`); });

  window.__novaPermissao = (qual, ok) => { if (ok === 'sim' && pendente && qual === 'ligar') falar('Permissão dada. Quer que eu ligue agora? Diga sim.'), ouvirDepois = true; };
  window.__carro = { tratar, pensar, sistema, hist, cfg };   // para testes
  setEstado('idle');
  if (!temChave('groq') && !temChave('gemini')) mostrar('Toque na engrenagem e cole a chave do Groq (grátis) para começar.');
})();
