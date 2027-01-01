/* NOVA (celular) — conversa por voz e por texto, modo carro, lembretes que tocam como chamada, memória sobre você.
   • Voz: reconhecimento e fala do próprio Android (NovaNative.ouvir / falar). Nada de IA local.
   • IA: Groq e Gemini (grátis). As chaves ficam no cofre do Android (Keystore) e as chamadas saem pelo lado nativo:
     esta tela nunca vê as chaves (o modo Live usa um token temporário, como no PC).
   • Sincroniza com a NOVA do PC pela rede de casa (sinc.js): agenda e prazos, lembretes, memória, notas e tarefas.
     Sem parear (ou longe de casa), funciona sozinha com o que tem aqui. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const N = window.NovaNative || null;            // ponte nativa (Android); no navegador de teste, um simulador é injetado

  /* ---------- guardado no celular ---------- */
  const ls = { get: (k, d) => { try { let v = localStorage.getItem('nova.' + k); if (v == null) v = localStorage.getItem('carro.' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
               set: (k, v) => { try { localStorage.setItem('nova.' + k, JSON.stringify(v)); } catch (_) {} } };
  const PADRAO = { assistente: 'Nova', nome: 'Gustavo', cidade: 'São Roque', ia: 'groq', modeloGemini: '', modeloGroq: '', continuo: false, gps: 'waze', casa: '', trabalho: '',
    musica: 'spotify', vozLive: 'Kore', carro: false, lembreteChamada: true, atenderLive: true, telegram: false, bot: '' };
  const cfg = {}; Object.keys(PADRAO).forEach(k => { cfg[k] = ls.get(k, PADRAO[k]); });
  const salvarCfg = () => { Object.keys(PADRAO).forEach(k => ls.set(k, cfg[k])); if (N && N.alertasCfg) N.alertasCfg(!!cfg.telegram, cfg.bot || '', !!cfg.lembreteChamada); };

  /* ---------- tela ---------- */
  const relogio = () => { $('hora').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  relogio(); setInterval(relogio, 5000);
  let estado = 'idle', ditando = null;
  const ROTULO = { idle: 'Toque no núcleo para falar', listening: 'Ouvindo', thinking: 'Pensando', speaking: 'Falando' };
  function setEstado(s, rotulo) { estado = s; window.nucleoEstado && window.nucleoEstado(s); $('estado').textContent = rotulo || ROTULO[s] || ''; if (window.Gota && !ditando) window.Gota.fase(s, rotulo || (s === 'idle' ? '' : ROTULO[s])); if (s !== 'listening' && s !== 'speaking') window.__vozNivel = 0; $('mic').classList.toggle('on', s === 'listening'); }
  const chatSalvo = ls.get('chat', []);
  function addMsg(texto, quem, salvar = true) {
    if (!texto) return;
    const d = document.createElement('div'); d.className = 'msg ' + quem + (String(texto).length > 140 || !salvar ? ' longa' : ''); d.textContent = texto;
    if (window.Gota) window.Gota.antes(quem);   // a conversa anterior sai da frente (continua em Tudo, Conversa)
    $('chat').appendChild(d); if (window.__iniciou && window.Gota) window.Gota.abrir(); $('chat').scrollTop = $('chat').scrollHeight;
    if (quem === 'ela') $('fala').textContent = texto;
    if (salvar) { chatSalvo.push({ t: texto, q: quem }); while (chatSalvo.length > 80) chatSalvo.shift(); ls.set('chat', chatSalvo); }
    return d;
  }
  chatSalvo.forEach(m => addMsg(m.t, m.q, false));
  const guardarChat = (t, q) => { chatSalvo.push({ t, q }); while (chatSalvo.length > 80) chatSalvo.shift(); ls.set('chat', chatSalvo); };
  function modoCarro(on) {
    cfg.carro = !!on; ls.set('carro', cfg.carro);
    document.body.classList.toggle('carro', cfg.carro); $('bCarro').classList.toggle('on', cfg.carro);
    try { N && N.modoCarro && N.modoCarro(cfg.carro); } catch (_) {}
  }

  /* ---------- ponte nativa: IA ---------- */
  const pend = new Map(); let seq = 0;
  window.__novaResp = (id, status, texto) => { const p = pend.get(id); if (!p) return; pend.delete(id); clearTimeout(p.t); p.ok({ status, texto }); };
  function esperar(chamar, ms) {
    if (!N) return Promise.reject(new Error('sem ponte'));
    return new Promise((ok, falha) => { const id = 'r' + (++seq);
      pend.set(id, { ok, t: setTimeout(() => { pend.delete(id); falha(new Error('demorou demais')); }, ms) });
      chamar(id); });
  }
  const nativo = (provedor, caminho, corpo, ms = 45000) => esperar(id => N.ia(id, provedor, caminho, corpo ? JSON.stringify(corpo) : ''), ms);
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
  const pad = n => String(n).padStart(2, '0');
  const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const agoraTxt = () => new Date().toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  /* ---------- memória e lembretes ---------- */
  const sem = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
  let memoria = ls.get('memoria', []);          // [texto]
  let lembretes = ls.get('lembretes', []);      // [{id, quando, texto}]
  const podarLembretes = () => { lembretes = lembretes.filter(l => l.quando > Date.now() - 60e3); ls.set('lembretes', lembretes); };
  podarLembretes();
  // garante que o Android tem todos agendados (ex.: depois de atualizar o app)
  try { lembretes.forEach(l => N && N.agendar && N.agendar(String(l.id), String(l.quando), l.texto)); } catch (_) {}
  let idSeq = 0;
  const novoIdAlarme = () => Math.floor(Date.now() / 1000) % 2000000000 + (++idSeq);
  const S = () => window.Sinc;   // sinc.js (carrega depois)
  // a sincronia mexe nas listas daqui por este objeto
  window.NOVA_DADOS = {
    get lembretes() { return lembretes; }, set lembretes(v) { lembretes = v; }, salvarLembretes: () => ls.set('lembretes', lembretes),
    get memoria() { return memoria; }, set memoria(v) { memoria = v; }, salvarMemoria: () => ls.set('memoria', memoria),
    novoIdAlarme,
  };
  const quandoFalado = ms => { const d = new Date(ms), hoje = new Date(), am = new Date(Date.now() + 864e5);
    const dia = d.toDateString() === hoje.toDateString() ? 'hoje' : d.toDateString() === am.toDateString() ? 'amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    return `${dia} às ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  function sistema(live) {
    // a memória do PC pode ser grande: as 40 mais recentes vão sempre; o resto, por consultar_memoria
    const mem = memoria.length ? 'O QUE VOCÊ SABE SOBRE ELE (memória' + (memoria.length > 40 ? `, as 40 mais recentes de ${memoria.length}; procure o resto com consultar_memoria` : '') + '): ' + memoria.slice(0, 40).map(m => '• ' + m).join(' ') + ' ' : '';
    const ag = S() ? S().contexto() : '';
    const lem = lembretes.length ? 'LEMBRETES MARCADOS: ' + lembretes.map(l => `• ${quandoFalado(l.quando)}: ${l.texto}`).join(' ') + ' ' : '';
    return `Você é a ${cfg.assistente || 'Nova'}, assistente pessoal do ${cfg.nome}, no celular dele${cfg.carro ? ', falando pelo som do carro enquanto ele dirige' : ''}. ` +
      `Responda SEMPRE em português do Brasil, de forma curta e natural para ouvir (1 a 3 frases; nada de listas, markdown, emojis, links ou símbolos). Seja direta e calorosa. ` +
      (cfg.carro ? 'Ele está dirigindo: nada que exija olhar ou mexer no celular. ' : '') +
      `Agora: ${agoraTxt()} (horário local: ${isoLocal(new Date())}). Cidade: ${cfg.cidade}. ${clima || ''} ${mem}${lem}${ag}` +
      `FERRAMENTAS: criar_lembrete (use o horário local no formato AAAA-MM-DDTHH:MM; "daqui 10 minutos" = agora + 10 min), listar_lembretes, cancelar_lembrete, memorizar (quando ele disser "lembra que…" ou contar algo pessoal que valha guardar), esquecer, abrir_gps, tocar_musica, controlar_musica, ligar (SEMPRE pergunte antes e só chame com confirmado=true depois que ele disser sim), ver_agenda, criar_compromisso, criar_prazo, criar_tarefa, concluir_tarefa, anotar, ver_notas_tarefas, consultar_memoria, ver_compras, adicionar_compra, ver_estudo` +
      (live ? ', abrir_link (só para o link de um aviso que você recebeu)' : '') + '. ' +
      `Só diga que fez algo depois que a ferramenta confirmar. A agenda, os prazos, as tarefas, as notas, os lembretes e a memória são os mesmos da NOVA do PC (sincronizados pela rede de casa). Você NÃO acessa arquivos, programas, e-mails ou WhatsApp do PC: isso fica para a NOVA do computador. ` +
      `Nunca invente números, horários ou notícias: se não souber, diga que não sabe.`;
  }

  /* ---------- ferramentas (as mesmas para o modo normal e o Live) ---------- */
  const TOOLS = [
    { name: 'criar_lembrete', description: 'Marca um lembrete que toca como chamada da NOVA no celular.', parameters: { type: 'OBJECT', properties: { quando: { type: 'STRING', description: 'Data e hora local AAAA-MM-DDTHH:MM' }, texto: { type: 'STRING', description: 'O que lembrar, curto' } }, required: ['quando', 'texto'] } },
    { name: 'listar_lembretes', description: 'Lista os lembretes marcados.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'cancelar_lembrete', description: 'Cancela um lembrete pelo texto ou horário.', parameters: { type: 'OBJECT', properties: { qual: { type: 'STRING' } }, required: ['qual'] } },
    { name: 'memorizar', description: 'Guarda um fato sobre o usuário para lembrar nas próximas conversas.', parameters: { type: 'OBJECT', properties: { fato: { type: 'STRING' } }, required: ['fato'] } },
    { name: 'esquecer', description: 'Apaga da memória um fato sobre o usuário.', parameters: { type: 'OBJECT', properties: { fato: { type: 'STRING' } }, required: ['fato'] } },
    { name: 'abrir_gps', description: 'Abre o GPS (Waze ou Google Maps) com rota para um destino. "casa" e "trabalho" usam os endereços salvos.', parameters: { type: 'OBJECT', properties: { destino: { type: 'STRING' } }, required: ['destino'] } },
    { name: 'tocar_musica', description: 'Toca uma música, artista ou playlist no app de música.', parameters: { type: 'OBJECT', properties: { busca: { type: 'STRING' } }, required: ['busca'] } },
    { name: 'controlar_musica', description: 'Pausa, continua, passa ou volta a música que está tocando.', parameters: { type: 'OBJECT', properties: { acao: { type: 'STRING', description: 'pausar | continuar | proxima | anterior' } }, required: ['acao'] } },
    { name: 'ligar', description: 'Liga para um contato ou número. Primeiro chame sem confirmado para achar o contato e PERGUNTE; só chame com confirmado=true depois do sim.', parameters: { type: 'OBJECT', properties: { contato: { type: 'STRING' }, confirmado: { type: 'BOOLEAN' } }, required: ['contato'] } },
  ];
  const TOOL_LIVE_EXTRA = [{ name: 'abrir_link', description: 'Abre no navegador o link do último aviso (ex.: portal da zona azul).', parameters: { type: 'OBJECT', properties: {} } }];

  function lugarSalvo(d) { const x = sem(d).replace(/^(a |o |minha |meu )/, '').replace(/^minha /, '');
    if (/^(casa|minha casa)$/.test(x) && cfg.casa) return cfg.casa; if (/^(trabalho|servico|firma|empresa)$/.test(x) && cfg.trabalho) return cfg.trabalho; return d; }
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
  let ultimoAlerta = null;   // {texto, url}
  const tocarMusica = busca => { const r = N.tocarEm ? N.tocarEm(busca, cfg.musica) : N.tocar(busca);
    return r === 'ok' ? { ok: true } : { ok: false, erro: r === 'sem_spotify' ? 'Spotify não instalado' : r === 'sem_app' ? 'YouTube Music não instalado' : 'não consegui abrir o app de música' }; };

  async function executar(nome, a) {
    a = a || {};
    try {
      switch (nome) {
        case 'criar_lembrete': {
          const d = new Date(String(a.quando || '').trim().slice(0, 16));
          if (isNaN(d)) return { ok: false, erro: 'horário inválido; use AAAA-MM-DDTHH:MM' };
          if (d.getTime() < Date.now() + 20e3) return { ok: false, erro: `esse horário já passou (agora é ${isoLocal(new Date())})` };
          if (d.getTime() > Date.now() + 366 * 864e5) return { ok: false, erro: 'muito distante' };
          const l = { id: novoIdAlarme(), quando: d.getTime(), texto: String(a.texto || 'Lembrete').slice(0, 300) };
          lembretes.push(l); ls.set('lembretes', lembretes);
          N && N.agendar && N.agendar(String(l.id), String(l.quando), l.texto);
          if (S()) S().ganchos.lembreteCriado(l);
          return { ok: true, marcado_para: quandoFalado(l.quando), texto: l.texto, como: cfg.lembreteChamada ? 'chamada da NOVA' : 'notificação' };
        }
        case 'listar_lembretes': podarLembretes(); return { lembretes: lembretes.map(l => ({ quando: quandoFalado(l.quando), texto: l.texto })) };
        case 'cancelar_lembrete': {
          const q = sem(a.qual); const l = lembretes.find(x => sem(x.texto).includes(q) || q.includes(sem(x.texto)) || sem(quandoFalado(x.quando)).includes(q));
          if (!l) return { ok: false, erro: 'não achei esse lembrete' };
          lembretes = lembretes.filter(x => x !== l); ls.set('lembretes', lembretes); N && N.cancelarLembrete && N.cancelarLembrete(String(l.id));
          if (S()) S().ganchos.lembreteApagado(l);
          return { ok: true, cancelado: l.texto };
        }
        case 'memorizar': { const f = String(a.fato || '').trim().slice(0, 240); if (!f) return { ok: false };
          if (!memoria.some(m => sem(m) === sem(f))) { memoria.unshift(f); while (memoria.length > 400) memoria.pop(); ls.set('memoria', memoria); if (S()) S().ganchos.memoriaCriada(f); } return { ok: true, guardado: f }; }
        case 'esquecer': { const q = sem(a.fato); if (!q) return { ok: false };
          const sai = memoria.filter(m => a.exato ? sem(m) === q : (sem(m).includes(q) || (q.includes(sem(m)) && sem(m).length > 3)));
          memoria = memoria.filter(m => !sai.includes(m)); ls.set('memoria', memoria);
          if (S()) sai.forEach(m => S().ganchos.memoriaApagada(m));
          return { ok: sai.length > 0, apagados: sai.length }; }
        case 'abrir_gps': { const d = lugarSalvo(String(a.destino || '')); const r = N.navegar(d, cfg.gps); return r === 'nenhum' ? { ok: false, erro: 'sem Waze ou Maps' } : r === 'erro' ? { ok: false } : { ok: true, app: r, destino: d }; }
        case 'tocar_musica': return tocarMusica(String(a.busca || ''));
        case 'controlar_musica': { const ac = sem(a.acao); const m = /paus|para/.test(ac) ? 'pausar' : /prox|pula|avan/.test(ac) ? 'proxima' : /ant|volt/.test(ac) ? 'anterior' : 'continuar'; N.midia(m); return { ok: true, feito: m }; }
        case 'ligar': {
          const alvo = String(a.contato || '').trim();
          let c = /^\+?\d[\d\s()-]{6,}$/.test(alvo) ? { nome: alvo, numero: alvo.replace(/[^\d+]/g, '') } : acharContato(alvo);
          if (c === 'permissao') return { ok: false, erro: 'falta a permissão de contatos (ele precisa tocar em Permitir)' };
          if (!c) return { ok: false, erro: 'contato não encontrado' };
          if (!a.confirmado) { pendente = { numero: c.numero, nome: c.nome }; return { precisa_confirmar: true, contato: c.nome, final: falarNumero(c.numero), instrucao: `Pergunte: "Ligar para ${c.nome}, final ${falarNumero(c.numero)}?" e espere o sim.` }; }
          const r = N.ligar(c.numero); pendente = null;
          return r === 'ok' ? { ok: true, ligando: c.nome } : { ok: false, erro: r === 'permissao' ? 'falta a permissão de ligar' : 'não consegui ligar' };
        }
        case 'abrir_link': return ultimoAlerta && ultimoAlerta.url && N.abrirLink(ultimoAlerta.url) ? { ok: true } : { ok: false, erro: 'não há link no último aviso' };
        default: { const r = S() && S().executar(nome, a); if (r !== undefined && r !== false) return r; }
      }
    } catch (e) { return { ok: false, erro: e.message }; }
    return { ok: false, erro: 'ferramenta desconhecida' };
  }

  /* ---------- IA (texto) ---------- */
  const hist = ls.get('hist', []);   // [{role:'user'|'assistant', content}]
  const lembrar = (role, content) => { hist.push({ role, content }); while (hist.length > 12) hist.shift(); ls.set('hist', hist); };
  const PRECISA_WEB = /\b(not[ií]cias?|aconteceu|hoje no|resultado|placar|jogo d[eo]|quem ganhou|pre[cç]o|quanto (custa|est[aá])|cota[cç][aã]o|d[oó]lar|euro|bitcoin|tr[aâ]nsito|aberto agora|que horas (abre|fecha)|hor[aá]rio de funcionamento|lan[cç]amento|elei[cç]|pesquis[ae])\b/i;
  const GROQ = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];   // llama 3.x desligados no plano grátis (16/08/2026)
  const fora = {};
  const oai = x => { if (Array.isArray(x)) return x.map(oai); if (!x || typeof x !== 'object') return x; const o = {};
    for (const [k, v] of Object.entries(x)) o[k] = k === 'type' && typeof v === 'string' ? v.toLowerCase() : oai(v); return o; };
  const GROQ_TOOLS = TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: oai(t.parameters) } }));
  async function groq(texto) {
    let ultimo = '';
    const lista = cfg.modeloGroq ? [cfg.modeloGroq] : GROQ;
    for (const m of lista) {
      if (fora[m] > Date.now()) continue;
      const msgs = [{ role: 'system', content: sistema(false) }, ...hist, { role: 'user', content: texto }];
      let falhou = false;
      for (let passo = 0; passo < 4; passo++) {
        const corpo = { model: m, temperature: .5, max_tokens: 500, messages: msgs, tools: GROQ_TOOLS, tool_choice: 'auto' };
        if (/gpt-oss/.test(m)) corpo.reasoning_effort = 'low';
        else if (/qwen/.test(m)) { corpo.reasoning_format = 'hidden'; corpo.reasoning_effort = 'none'; }
        const r = await nativo('groq', 'chat/completions', corpo).catch(e => ({ status: 0, texto: e.message }));
        if (r.status !== 200) { ultimo = `Groq ${r.status}`; falhou = true;
          if (r.status === 401 || r.status === 403) throw new Error(ultimo);
          fora[m] = Date.now() + (r.status === 429 ? 60e3 : 15e3); break; }
        let msg; try { msg = JSON.parse(r.texto).choices[0].message; } catch (_) { falhou = true; break; }
        if (msg.tool_calls && msg.tool_calls.length) {
          msgs.push({ role: 'assistant', content: msg.content || null, tool_calls: msg.tool_calls });
          for (const tc of msg.tool_calls) { let args = {}; try { args = JSON.parse(tc.function.arguments || '{}'); } catch (_) {}
            const res = await executar(tc.function.name, args); msgs.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(res) }); }
          continue;
        }
        const t = String(msg.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
        if (t) return t; falhou = true; break;
      }
      if (!falhou) return 'Feito.';
    }
    throw new Error(ultimo || 'Groq indisponível');
  }
  async function gemini(texto, web) {
    const contents = [...hist.map(h => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.content }] })), { role: 'user', parts: [{ text: texto }] }];
    let ultimo = '';
    const modelos = cfg.modeloGemini ? [cfg.modeloGemini, 'gemini-flash-latest'] : ['gemini-3.8-flash', 'gemini-flash-latest'];
    for (const m of modelos) {
      for (let passo = 0; passo < 4; passo++) {
        const corpo = { systemInstruction: { parts: [{ text: sistema(false) }] }, contents, generationConfig: { temperature: .5, maxOutputTokens: 600 } };
        corpo.tools = web ? [{ google_search: {} }] : [{ functionDeclarations: TOOLS }];
        const r = await nativo('gemini', `models/${m}:generateContent`, corpo).catch(e => ({ status: 0, texto: e.message }));
        if (r.status !== 200) { ultimo = `Gemini ${r.status}`; break; }
        let c; try { c = JSON.parse(r.texto).candidates[0].content; } catch (_) { break; }
        const parts = c.parts || [];
        const chamadas = parts.filter(p => p.functionCall);
        if (chamadas.length) {
          contents.push({ role: 'model', parts });
          const resp = [];
          for (const p of chamadas) resp.push({ functionResponse: { name: p.functionCall.name, response: await executar(p.functionCall.name, p.functionCall.args) } });
          contents.push({ role: 'user', parts: resp });
          continue;
        }
        const t = parts.map(p => p.text || '').join('').trim();
        if (t) return t; break;
      }
      if (!/404/.test(ultimo)) break;
    }
    throw new Error(ultimo || 'Gemini indisponível');
  }
  async function pensar(texto) {
    const g = temChave('groq'), ge = temChave('gemini');
    if (!g && !ge) return 'Ainda não tenho as chaves das IAs. Abra Tudo, Ajustes, Inteligência, e cole a chave do Groq ou do Gemini.';
    const web = PRECISA_WEB.test(texto) && ge;
    const fG = g && (() => groq(texto)), fGe = ge && (() => gemini(texto, false));
    const ordem = web ? [() => gemini(texto, true), fG, fGe] : cfg.ia === 'gemini' ? [fGe, fG] : [fG, fGe];
    let erro = '';
    for (const f of ordem.filter(Boolean)) { try { return limpar(await f()); } catch (e) { erro = e.message; } }
    if (/429/.test(erro)) return 'As IAs grátis chegaram no limite agora. Tenta de novo em um minuto.';
    if (/401|403/.test(erro)) return 'A chave da IA não foi aceita. Confira em Ajustes.';
    if (/ 0$|demorou|sem ponte/.test(erro)) return 'Estou sem internet agora.';
    return 'Não consegui pensar nisso agora. Tenta de novo?';
  }
  // dúvida de uma aula: outra conversa, sem ferramentas e sem misturar com o histórico
  async function explicar(sis, antes, p) {
    const ms = antes.flatMap(x => [['user', x.p], ['assistant', x.r]]).concat([['user', p]]);
    if (temChave('gemini')) { for (const m of [cfg.modeloGemini || 'gemini-3.8-flash', 'gemini-flash-latest']) { const r = await nativo('gemini', `models/${m}:generateContent`, { systemInstruction: { parts: [{ text: sis }] }, contents: ms.map(([q, t]) => ({ role: q === 'user' ? 'user' : 'model', parts: [{ text: t }] })), generationConfig: { temperature: .4, maxOutputTokens: 1500 } }).catch(() => ({ status: 0 })); if (r.status === 200) { try { const t = JSON.parse(r.texto).candidates[0].content.parts.map(x => x.text || '').join('').trim(); if (t) return t; } catch (_) {} } if (r.status !== 404) break; } }
    if (temChave('groq')) { const r = await nativo('groq', 'chat/completions', { model: cfg.modeloGroq || GROQ[0], temperature: .4, max_tokens: 1500, messages: [{ role: 'system', content: sis }, ...ms.map(([role, content]) => ({ role, content }))], ...(/gpt-oss/.test(cfg.modeloGroq || GROQ[0]) ? { reasoning_effort: 'low' } : {}) }).catch(() => ({ status: 0 })); if (r.status === 200) { try { const t = String(JSON.parse(r.texto).choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim(); if (t) return t; } catch (_) {} } if (r.status === 429) return 'A IA grátis chegou no limite agora. Tente de novo em um minuto.'; }
    return temChave('gemini') || temChave('groq') ? 'Não consegui responder agora. Confira a internet e pergunte de novo.' : 'Faltam as chaves das IAs. Abra Tudo, Ajustes, Inteligência, e cole a do Groq ou a do Gemini.';
  }
  const limpar = t => String(t).replace(/\*\*|__|`|#+\s?/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/^\s*[-•]\s+/gm, '').replace(/\s+/g, ' ').trim();

  /* ---------- voz ---------- */
  let silencios = 0, falando = false, ouvirDepois = false, pendente = null, vozAtiva = false;
  // ditado de uma tela (ideias): a fala vira texto no campo, não vira pedido
  const fimDitado = (t, e) => { const f = ditando; window.__vozNivel = 0; setEstado('idle'); ditando = null; f(t, e); };
  function ditar(f) { if (!N || ditando || estado !== 'idle' || window.Live && window.Live.on) return false; ditando = f; ouvir(); return true; }
  const pararDitado = () => { try { N && N.pararOuvir(); } catch (_) {} };
  window.__novaVoz = (ev, dado) => {
    if (window.Live && window.Live.on) return;
    if (ignora) return;   // ele cancelou: o que o Android ainda mandar desta fala não vira pedido
    if (ditando && ev === 'ouviu') { const t = String(dado || '').trim(); return fimDitado(t, t ? '' : 'Não ouvi nada.'); }
    if (ditando && ev === 'erro') return fimDitado('', +dado === 9 ? 'Permita o microfone nas configurações do Android.' : 'Não ouvi nada. Fale mais perto.');
    if (ev === 'pronto') { setEstado('listening'); $('ouvido').textContent = ''; }
    else if (ev === 'nivel') { window.__vozNivel = Math.max(0, Math.min(1, (+dado + 2) / 12)); }
    else if (ev === 'parcial') { $('ouvido').textContent = dado || ''; }
    else if (ev === 'ouviu') { window.__vozNivel = 0; silencios = 0; vozAtiva = true; tratar(String(dado || '').trim()); }
    else if (ev === 'erro') {
      window.__vozNivel = 0;
      if ((+dado === 6 || +dado === 7) && (cfg.continuo || ouvirAinda) && ++silencios < 2) return setTimeout(ouvir, 300);
      silencios = 0; ouvirAinda = false;
      setEstado('idle', +dado === 9 ? 'Permita o microfone nas configurações do Android' : +dado === 6 || +dado === 7 ? 'Não ouvi. Toque para falar' : 'Não consegui ouvir agora. Tente de novo');
    }
  };
  let ouvirAinda = false, ignora = false;
  window.__novaFala = (ev, dado) => {
    if (ev === 'inicio') { falando = true; setEstado('speaking'); }
    else if (ev === 'fim' || ev === 'erro') { falando = false; setEstado('idle'); const ja = ouvirDepois; ouvirDepois = false; ouvirAinda = ja; if ((cfg.continuo || ja) && ev === 'fim') setTimeout(ouvir, 350); }
  };
  setInterval(() => { if (falando) window.__vozNivel = .35 + Math.abs(Math.sin(Date.now() / 140)) * .45 * Math.random(); }, 90);
  function ouvir() { if (!N) return; ignora = false; try { N.calar(); } catch (_) {} N.ouvir(); }
  function falar(t) { if (N) N.falar(t); else setEstado('idle'); }
  function responder(t, comVoz) { addMsg(t, 'ela'); if (comVoz) falar(t); else setEstado('idle'); }
  function perguntar(t, p, comVoz) { pendente = p; if (comVoz) ouvirDepois = true; responder(t, comVoz); }

  /* ---------- ações diretas (sem gastar IA): GPS, música, ligação ---------- */
  function acao(texto, comVoz) {
    const t = sem(texto);
    if (pendente) {
      const p = pendente; pendente = null;
      if (/^(sim|pode|isso|confirmo|confirma|claro|manda|ok|beleza|positivo|liga|ligar|pode ligar|isso mesmo|sim pode|sim liga|pode sim)( sim| por favor| pode| ligar| liga)?$/.test(t)) {
        const r = N.ligar(p.numero);
        if (r === 'permissao') { pendente = p; return 'Preciso da sua permissão para fazer ligações. Toque em permitir e me peça de novo.'; }
        return r === 'ok' ? '' : 'Não consegui ligar agora.';
      }
      if (/^(nao|cancela|cancelar|deixa|esquece|negativo)\b/.test(t)) return 'Tudo bem, não liguei.';
    }
    { const r = window.Ideias && window.Ideias.falar(texto); if (r) return r; }
    { const n = window.NOVA_NUCLEOS && window.__nucleoNuvem && window.NOVA_NUCLEOS.pedido(texto); if (n) { try { return `Pronto, núcleo ${window.novaNucleo.trocar(n).nucleo}.`; } catch (e) { return e.message; } } }
    if (/^(pausa|pausar|pare a musica|para a musica|para de tocar|silencio)\b/.test(t)) { N.midia('pausar'); return 'Pausei.'; }
    if (/^(proxima|pula|pular|passa|avanca)( musica| faixa)?$/.test(t) || /^(proxima musica|passa a musica|pula essa)/.test(t)) { N.midia('proxima'); return ''; }
    if (/^(volta|voltar|anterior)( a)?( musica| faixa)?( anterior)?$/.test(t) || /^musica anterior/.test(t)) { N.midia('anterior'); return ''; }
    if (/^(continua|continuar|volta a tocar|despausa|play|solta o som)( a musica)?$/.test(t)) { N.midia('continuar'); return ''; }
    let m = /^(toca|tocar|toque|coloca|coloque|poe|bota|bote|quero ouvir)\b/.test(t) || /^(abre|abrir|abra)( o)? (spotify|youtube music)$/.test(t);
    if (m) {
      const busca = texto.replace(/^\s*(quero ouvir|toca|tocar|toque|coloca|coloque|p[oõ]e|bota|bote|abre|abrir|abra)\s*/i, '')
        .replace(/\s*\b(no|pelo|do|o)?\s*(spotify|youtube music)\b\s*/ig, ' ').trim()
        .replace(/^(a|o|uma|um|as|os)\s+/i, '').replace(/^(m[uú]sicas?|som)\s+(d[aoe]s?\s+)?/i, '').trim();
      const r = tocarMusica(busca);
      if (!r.ok) return 'Não consegui: ' + r.erro + '.';
      return busca ? '' : 'Abri o app de música.';
    }
    m = t.match(/^(?:me )?(?:leva|leve|levar|navega|navegar|me guia|guia|traca (?:uma )?rota|rota)\s+(?:ate o|ate a|ate|para o|para a|para|pra|pro|ao|a|no|na|em)?\s*(.+)$/) ||
        t.match(/^(?:vamos|vai|ir|quero ir|bora)\s+(?:ate o|ate a|ate|para o|para a|para|pra|pro|ao)\s+(.+)$/) ||
        t.match(/^como (?:eu )?(?:chego|faco para chegar|faco pra chegar|vou)\s+(?:ate o|ate a|ate|ao|a|na|no|em|para|pra)\s+(.+)$/);
    let pref = cfg.gps, destino = m ? m[1] : null;
    const ab = t.match(/^(?:abre|abrir|abra)\s+(?:o\s+)?(waze|google maps|maps|gps|mapa)(?:\s+(?:ate o|ate a|ate|para o|para a|para|pra|pro|ao|no|na)\s+(.+))?$/);
    if (ab) { destino = ab[2] || ''; if (ab[1] === 'waze') pref = 'waze'; else if (/maps/.test(ab[1])) pref = 'maps'; }
    if (destino !== null) {
      const k = destino.trim() ? destino.trim().split(' ').length : 0;
      if (k) destino = texto.trim().replace(/[.!?]+$/, '').split(/\s+/).slice(-k).join(' ');
      destino = lugarSalvo(destino.trim());
      const r = N.navegar(destino, pref);
      if (r === 'nenhum') return 'Não achei o Waze nem o Google Maps neste celular.';
      if (r === 'erro') return 'Não consegui abrir o GPS.';
      return destino ? `Abrindo a rota para ${destino}.` : 'Abri o GPS.';
    }
    m = t.match(/^(?:liga|ligar|ligue|telefona|telefonar|telefone|faz uma ligacao|faca uma ligacao)\s+(?:para o|para a|pra o|pra a|para|pra|pro)\s+(.+)$/);
    if (m) {
      const alvo = m[1].trim();
      if (/^\d[\d\s-]{6,}$/.test(alvo)) return perguntar(`Ligar para o número ${alvo}?`, { numero: alvo.replace(/\s/g, '') }, comVoz), null;
      const c = acharContato(alvo);
      if (c === 'permissao') return 'Preciso da permissão para ver seus contatos. Toque em permitir e me peça de novo.';
      if (!c) return `Não achei ${texto.trim().replace(/[.!?]+$/, '').split(/\s+/).slice(-alvo.split(' ').length).join(' ')} nos seus contatos.`;
      return perguntar(`Ligar para ${c.nome}, final ${falarNumero(c.numero)}?`, { numero: c.numero, nome: c.nome }, comVoz), null;
    }
    if (ultimoAlerta && ultimoAlerta.url && /^(abre|abrir|abra)\s+(o |a )?(portal|link|site|pagina)/.test(t)) return N.abrirLink(ultimoAlerta.url) ? 'Abri o link do aviso.' : 'Não consegui abrir o link.';
    // "me liga": testa a chamada da NOVA (toca em 10 s)
    if (/^(nova )?((me )?liga (pra|para) mim|me liga( agora| no celular)?|testa(r)? a (chamada|ligacao)|(faz|faca|fazer) uma (ligacao|chamada)( de)? teste|ligacao( de)? teste|chamada( de)? teste)$/.test(t)) {
      if (!N || !N.testarChamada) return 'Não consigo fazer a chamada de teste aqui.';
      N.testarChamada(); return 'Combinado: a chamada da NOVA toca em 10 segundos. Pode bloquear o celular.';
    }
    if (S()) {
      if (/^(nova )?(sincroniza|sincronizar|sincroniza com o (pc|computador|notebook)|atualiza (a agenda|os dados)|puxa (a agenda|os dados) do (pc|computador|notebook))$/.test(t)) {
        if (!S().pareado()) return 'Ainda não estou pareada com o PC. No PC, abra Configurar e toque em Celular; aqui, em Ajustes, em Ligar com o PC.';
        S().agora().then(r => responder(r.ok ? `Pronto, sincronizei com o PC${r.enviados ? ` e mandei ${r.enviados} mudança${r.enviados > 1 ? 's' : ''}` : ''}.` : 'Não consegui falar com o PC: ' + r.erro + '.', comVoz));
        return '';
      }
      const ag = t.match(/^(?:nova )?(?:(?:abre|abrir|mostra|mostrar|ver)(?: a)? )?(?:minha agenda|agenda|meus compromissos|o que (?:eu )?tenho(?: marcado)?(?: pra| para)?( hoje| amanha)?|como (?:esta|ta) (?:minha|a) agenda(?: de| pra| para)?( hoje| amanha)?)( de hoje| de amanha| hoje| amanha)?$/);
      if (ag) {
        const am = /amanha/.test(t); S().abrir('agenda');
        const d = new Date(Date.now() + (am ? 864e5 : 0)), k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        const l = S().dados.compromissos.filter(c => c.data === k && !c.cancelado).sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
        const quando = am ? 'Amanhã' : 'Hoje';
        if (!l.length) return `${quando} não tem nada marcado na agenda.`;
        return `${quando} você tem ${l.length === 1 ? 'um compromisso' : l.length + ' compromissos'}: ` + l.map(c => `${c.hora ? 'às ' + c.hora.replace(':00', '') + ', ' : ''}${c.titulo}`).join('; ') + '.';
      }
    }
    return undefined;
  }

  async function tratar(texto, porTexto) {
    const comVoz = !porTexto || cfg.carro;
    if (!texto) return setEstado('idle');
    if (window.Live && window.Live.on) { window.Live.enviarTexto(texto); return; }
    addMsg(texto, 'eu'); $('ouvido').textContent = '';
    if (/^(para|pare|chega|tchau|obrigad[oa],? (e|é) s[oó] isso)$/.test(sem(texto)) || /^(tchau|chega)\b/.test(sem(texto))) {
      pendente = null; ouvirAinda = false; cfg.continuo = false; ls.set('continuo', false); pintarContinuo(); return responder('Tudo bem. Estou aqui quando precisar.', comVoz); }
    if (N && N.navegar) {
      let r; try { r = acao(texto, comVoz); } catch (e) { r = 'Não consegui fazer isso agora.'; }
      if (r === null) return;
      if (r !== undefined) { lembrar('user', texto); if (r) { lembrar('assistant', r); return responder(r, comVoz); } setEstado('idle'); return window.Gota && window.Gota.fechar(900); }
    }
    setEstado('thinking');
    if (!clima) await atualizarClima();
    const resp = await pensar(texto);
    lembrar('user', texto); lembrar('assistant', resp);
    if (pendente && comVoz) ouvirDepois = true;   // a IA perguntou "ligar para…?": ouve a resposta
    responder(resp, comVoz);
    pintarListas();
  }

  /* ---------- aviso atendido (chamada da NOVA) ---------- */
  window.__novaAlerta = (texto, url, origem) => {
    ultimoAlerta = { texto, url };
    const rot = { zona: 'Zona azul', agenda: 'Agenda', lembrete: 'Lembrete', teste: 'Teste' }[origem] || 'Aviso';
    addMsg(`Chamada atendida, ${rot}: ${texto}`, 'sis');
    const t1 = origem === 'lembrete' ? texto : texto.charAt(0).toLowerCase() + texto.slice(1);
    const fala = `${cfg.nome}, ${origem === 'lembrete' ? 'você pediu para eu te lembrar: ' : ''}${t1}${url ? ' Se quiser, diga "abre o portal".' : ''}`;
    if (cfg.atenderLive && temChave('gemini') && window.Live) {
      window.Live.iniciar({ primeiro: `Você acabou de ligar para o ${cfg.nome} e ele atendeu. Dê este aviso agora, em voz, de forma natural e curta, e depois pergunte se ele quer algo: "${texto}".${url ? ' Há um link para regularizar: se ele pedir, use abrir_link.' : ''}`, seFalhar: () => { ouvirDepois = true; responder(fala, true); } });
    } else { ouvirDepois = true; responder(fala, true); }
  };

  /* ---------- toques ---------- */
  function clicarNucleo() {
    if (window.Live && window.Live.on) return;   // no Live ela já está ouvindo
    if (estado === 'speaking') { try { N && N.calar(); } catch (_) {} return setEstado('idle'); }
    if (estado === 'listening') { try { N && N.pararOuvir(); } catch (_) {} return; }
    if (estado === 'thinking') return;
    silencios = 0; if (window.Gota) window.Gota.fase('listening', 'Um instante'); ouvir();
  }
  // os botões da gota: parar (de ouvir, de falar ou o ao vivo), e sim/não quando ela perguntou se liga
  function pararTudo() { ouvirDepois = ouvirAinda = false; if (window.Live && window.Live.on) return window.Live.parar(); if (estado === 'speaking') { falando = false; try { N && N.calar(); } catch (_) {} setEstado('idle'); } else if (estado !== 'thinking') { ignora = true; silencios = 0; try { N && N.pararOuvir(); } catch (_) {} setEstado('idle'); } }
  function decidir(t) { pararTudo(); tratar(t, true); }
  $('orbBox').addEventListener('click', clicarNucleo);
  $('mic').addEventListener('click', clicarNucleo);
  const enviarTxt = () => { const v = $('txt').value.trim(); if (!v) return; $('txt').value = ''; vozAtiva = false; tratar(v, true); };
  $('enviar').addEventListener('click', enviarTxt);
  $('txt').addEventListener('keydown', e => { if (e.key === 'Enter') enviarTxt(); });
  $('bCarro').addEventListener('click', () => { if (window.Gota) window.Gota.fechar(); if (window.Telas) window.Telas.ir('conversa'); modoCarro(!cfg.carro); }); $('bCarroSai').addEventListener('click', () => modoCarro(false));
  function pintarContinuo() { const b = $('continuo'); b.classList.toggle('on', !!cfg.continuo); b.textContent = 'Conversa contínua: ' + (cfg.continuo ? 'on' : 'off'); }
  $('continuo').addEventListener('click', () => { cfg.continuo = !cfg.continuo; ls.set('continuo', cfg.continuo); pintarContinuo(); });

  /* ---------- configurar ---------- */
  function pintarChaves() { [['groq', 'stGroq'], ['gemini', 'stGemini']].forEach(([p, id]) => { const ok = temChave(p); $(id).textContent = ok ? 'salva' : 'não salva'; $(id).className = ok ? 'ok' : 'nao'; }); }
  function pintarVozes() {
    if (!N || !N.vozes) return;
    let l = []; try { l = JSON.parse(N.vozes()); } catch (_) {}
    const sel = $('cVoz'); sel.innerHTML = ''; let on = 0, off = 0;
    l.forEach(v => { const o = document.createElement('option'); o.value = v.nome; const cod = (v.nome.match(/-x-([a-z]+)/) || [])[1];
      o.textContent = v.online ? `Voz ${++on} · online, natural${cod ? ' (' + cod + ')' : ''}` : `Voz ${++off} · no aparelho${cod ? ' (' + cod + ')' : ''}`;
      if (v.atual) o.selected = true; sel.appendChild(o); });
    if (!l.length) { const o = document.createElement('option'); o.textContent = 'Padrão do aparelho'; o.value = ''; sel.appendChild(o);
      $('vozDica').textContent = 'Não achei vozes em português do Google. Instale "Serviços de fala do Google" na Play Store e abra o app de novo.'; }
    let a = { tom: 1, velocidade: 1.05 }; try { a = JSON.parse(N.ajustes()); } catch (_) {}
    $('cTom').value = a.tom; $('cVel').value = a.velocidade; $('vTom').textContent = (+a.tom).toFixed(2); $('vVel').textContent = (+a.velocidade).toFixed(2);
  }
  const salvarVoz = () => { $('vTom').textContent = (+$('cTom').value).toFixed(2); $('vVel').textContent = (+$('cVel').value).toFixed(2);
    if (N && N.ajustarVoz) N.ajustarVoz($('cVoz').value, +$('cTom').value, +$('cVel').value); };
  const amostra = () => { salvarVoz(); setTimeout(() => N && N.falar(`Oi, ${$('cNome').value || cfg.nome}. Essa é a minha voz agora.`), 250); };
  $('cVoz').addEventListener('change', amostra); $('cTom').addEventListener('change', amostra); $('cVel').addEventListener('change', amostra);
  $('cTom').addEventListener('input', () => { $('vTom').textContent = (+$('cTom').value).toFixed(2); });
  $('cVel').addEventListener('input', () => { $('vVel').textContent = (+$('cVel').value).toFixed(2); });
  $('vozOuvir').addEventListener('click', amostra);
  function pintarAlertas() {
    let s = {}; try { s = JSON.parse(N.alertasStatus()); } catch (_) {}
    const linha = (ok, sim, nao) => `<div class="st ${ok ? 'ok' : 'nao'}">${ok ? sim : nao}</div>`;
    $('stAlertas').innerHTML = !N ? '' :
      linha(s.notificacoes, 'Notificações permitidas', 'Notificações bloqueadas (toque em "Notificações")') +
      linha(s.telaCheia, 'Chamada em tela cheia permitida', 'Tela cheia bloqueada (toque em "Tela cheia")') +
      linha(s.alarmesExatos, 'Lembretes na hora exata', 'Lembretes podem atrasar uns minutos (toque em "Alarmes exatos")') +
      linha(s.bateria, 'Bateria sem restrição', 'O sistema pode fechar a NOVA (toque em "Bateria sem restrição")') +
      (cfg.telegram ? linha(s.acessoNotificacoes, 'Acesso às notificações ligado', 'Para os avisos do Telegram: toque em "Acesso às notificações" e ligue a NOVA') : '');
  }
  function pintarListas() {
    podarLembretes();
    $('listaLemb').innerHTML = ''; $('listaMem').innerHTML = '';
    if (!lembretes.length) $('listaLemb').innerHTML = '<div class="dica">Nenhum. Diga "me lembra às 18h de…".</div>';
    lembretes.slice().sort((a, b) => a.quando - b.quando).forEach(l => { const d = document.createElement('div'); d.className = 'item';
      d.innerHTML = '<span></span><button>Cancelar</button>'; d.querySelector('span').textContent = `${quandoFalado(l.quando)} · ${l.texto}`;
      d.querySelector('button').onclick = () => { executar('cancelar_lembrete', { qual: l.texto }); pintarListas(); }; $('listaLemb').appendChild(d); });
    if (!memoria.length) $('listaMem').innerHTML = '<div class="dica">Vazia. Diga "lembra que eu…".</div>';
    memoria.forEach((m, i) => { const d = document.createElement('div'); d.className = 'item'; d.innerHTML = '<span></span><button>Apagar</button>';
      d.querySelector('span').textContent = m; d.querySelector('button').onclick = () => { executar('esquecer', { fato: m, exato: true }).then(pintarListas); }; $('listaMem').appendChild(d); });
  }
  const CAMPOS = { cAssist: 'assistente', cNome: 'nome', cCidade: 'cidade', cIa: 'ia', cModGemini: 'modeloGemini', cModGroq: 'modeloGroq', cVozLive: 'vozLive', cGps: 'gps', cCasa: 'casa', cTrab: 'trabalho', cMusica: 'musica', cBot: 'bot' };
  const MARCAS = { cContinuo: 'continuo', cLembChamada: 'lembreteChamada', cAtenderLive: 'atenderLive', cTelegram: 'telegram' };
  $('bCfg').addEventListener('click', () => {
    Object.entries(CAMPOS).forEach(([id, k]) => { $(id).value = cfg[k] || ''; });
    Object.entries(MARCAS).forEach(([id, k]) => { $(id).checked = !!cfg[k]; });
    pintarVozes(); pintarChaves(); pintarAlertas(); pintarListas();
    $('cfg').classList.add('on'); try { $('versao').textContent = 'NOVA ' + (N ? N.versao() : 'teste'); } catch (_) {}
  });
  document.querySelectorAll('[data-salvar]').forEach(b => b.addEventListener('click', () => {
    const p = b.dataset.salvar, inp = p === 'groq' ? $('kGroq') : $('kGemini'), v = inp.value.trim();
    inp.value = '';   // a chave sai da tela na hora
    if (!v || !N) return; N.salvarChave(p, v); pintarChaves(); if (window.Inicio) window.Inicio.pintar();
  }));
  document.querySelectorAll('[data-apagar]').forEach(b => b.addEventListener('click', () => { if (N) N.apagarChave(b.dataset.apagar); pintarChaves(); }));
  if (N && N.fixaLigar) { $('lFixa').hidden = false; $('cFixa').checked = N.fixa(); $('cFixa').addEventListener('change', e => N.fixaLigar(e.target.checked)); }
  document.querySelectorAll('[data-ajuste]').forEach(b => b.addEventListener('click', () => { N && N.abrirAjuste(b.dataset.ajuste); }));
  $('cTelegram').addEventListener('change', () => { cfg.telegram = $('cTelegram').checked; pintarAlertas(); });
  $('testeChamada').addEventListener('click', () => { lerCampos(); salvarCfg(); N && N.testarChamada(); addMsg('Teste marcado: a chamada da NOVA toca em 10 segundos. Pode bloquear o celular.', 'sis'); $('cfg').classList.remove('on'); });
  $('limparChat').addEventListener('click', () => { chatSalvo.length = 0; ls.set('chat', []); hist.length = 0; ls.set('hist', []); $('chat').innerHTML = ''; });
  function lerCampos() {
    const cidadeAntes = cfg.cidade;
    Object.entries(CAMPOS).forEach(([id, k]) => { const v = $(id).value.trim(); cfg[k] = v || (['assistente', 'nome', 'cidade'].includes(k) ? cfg[k] : ''); });
    Object.entries(MARCAS).forEach(([id, k]) => { cfg[k] = $(id).checked; });
    if (cfg.cidade !== cidadeAntes) { clima = null; climaEm = 0; atualizarClima(); }
  }
  $('cfgOk').addEventListener('click', () => { lerCampos(); salvarCfg(); pintarContinuo(); $('cfg').classList.remove('on'); });
  // voltar do Android fecha o configurar (e a agenda)
  window.__novaVoltar = () => { if (window.Gota && window.Gota.aberta()) { window.Gota.fechar(); return true; } if ($('cfg').classList.contains('on')) { $('cfgOk').click(); return true; } return window.Pecas ? window.Pecas.voltar() : false; };

  window.__novaPermissao = (qual, ok) => {
    if (ok === 'sim' && pendente && qual === 'ligar') { ouvirDepois = true; responder('Permissão dada. Quer que eu ligue agora? Diga sim.', true); }
    if ($('cfg').classList.contains('on')) pintarAlertas();
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('cfg').classList.contains('on')) pintarAlertas(); });

  // para o modo Live e para os testes
  window.NOVA = { ditar, pararDitado, explicar, cfg, ls, guardarChat, sistema, TOOLS, GROQ_TOOLS, oai, TOOL_LIVE_EXTRA, executar, addMsg, setEstado, falar, responder, tratar, pensar, nativo, esperar, temChave, hist, lembrar, pintarListas, get estado() { return estado; }, get pergunta() { return !!pendente; }, get ditando() { return !!ditando; }, falarAgora: clicarNucleo, pararTudo, decidir };
  // widget, bloco rápido e assistente do Android: abrir já ouvindo ou na agenda
  window.__novaAcao = a => {
    if (a === 'agenda') { $('cfg').classList.remove('on'); if (S()) S().abrir('agenda'); return; }
    if (a === 'ouvir') { if (window.Leitor) window.Leitor.fechar(); if (window.Telas) window.Telas.ir('conversa'); $('cfg').classList.remove('on'); if (window.Live && window.Live.on) return; if (estado === 'idle') { silencios = 0; ouvir(); } }
  };
  window.__iniciou = true;
  salvarCfg();
  pintarContinuo();
  modoCarro(cfg.carro);
  setEstado('idle');
})();
