/* NOVA — mente: memória por significado (vetores do Gemini), lembrança automática do que tem a ver com o pedido,
   resumo diário e briefing/avisos proativos quando o usuário está presente. */
(function () {
  if (typeof DESK === 'undefined' || !DESK || typeof sysCall !== 'function') return;
  const DEF = { memoriaSignificado: true, resumoDia: true, briefingIA: true, avisosPC: true, avisosAgenda: true };
  for (const k in DEF) if (cfg[k] === undefined) cfg[k] = DEF[k];
  const store = { get: k => { try { return localStorage.getItem('nova.' + k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem('nova.' + k, v); } catch (_) {} } };
  const dkey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const once = (k, per) => { const kk = 'once.' + k, v = per || dkey(); if (store.get(kk) === v) return false; store.set(kk, v); return true; };
  let projCache = null, projT = 0;
  const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const present = () => !window.NovaLocked && window.__novaVisivel !== false;

  /* ---------------- vetores de significado (Gemini embeddings) ---------------- */
  const EMB = 'gemini-embedding-001', DIM = 256;
  let embOff = 0, embSimple = false;
  function fit(v) {
    v = v.slice(0, DIM); let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1;
    return v.map(x => Math.round(x / n * 1e5) / 1e5);
  }
  async function embed(texts, task) {
    if (!cfg.key || cfg.memoriaSignificado === false || Date.now() < embOff || !texts.length) return null;
    if (window.novaSensivel && texts.some(t => window.novaSensivel(t))) return null;   // dado sensível não sai do PC para virar vetor (fica a busca por palavra)
    const req = t => embSimple ? { model: 'models/' + EMB, content: { parts: [{ text: String(t).slice(0, 2000) }] } }
      : { model: 'models/' + EMB, content: { parts: [{ text: String(t).slice(0, 2000) }] }, taskType: task, outputDimensionality: DIM };
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${EMB}:batchEmbedContents?key=${encodeURIComponent(cfg.key)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requests: texts.map(req) }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 400 && !embSimple) { embSimple = true; return embed(texts, task); }
      if (!r.ok) { embOff = Date.now() + (r.status === 429 ? 10 : 30) * 60e3; return null; }
      const out = (j.embeddings || []).map(e => e && Array.isArray(e.values) ? fit(e.values) : null);
      return out.length === texts.length ? out : null;
    } catch (_) { embOff = Date.now() + 5 * 60e3; return null; }
  }
  window.novaEmbed = embed;

  let syncing = false;
  async function syncVectors() {
    if (syncing || !cfg.key || cfg.memoriaSignificado === false) return;
    syncing = true;
    try {
      for (let round = 0; round < 5; round++) {
        const p = await sysCall('memoria_vetores_pendentes', { max: 40 });
        if (!p.pendentes || !p.pendentes.length) break;
        const v = await embed(p.pendentes.map(x => x.texto), 'RETRIEVAL_DOCUMENT');
        if (!v) break;
        await sysCall('memoria_definir_vetores', { itens: p.pendentes.map((x, i) => ({ id: x.id, vec: v[i] })).filter(x => x.vec) });
        await sleep(1500);
      }
    } catch (_) {} finally { syncing = false; }
  }
  window.novaSyncMemoria = syncVectors;
  let syncT = null;
  const syncSoon = () => { clearTimeout(syncT); syncT = setTimeout(syncVectors, 3000); };

  // memoria_buscar passa a procurar por significado; memoria_salvar ganha vetor logo depois
  const _exec = executeTool;
  executeTool = async function (name, args) {
    if (name === 'memoria_lembrar' && args && args.pergunta && !args.vetor) {
      const v = await timeout(embed([args.pergunta], 'RETRIEVAL_QUERY'), 3500);
      if (v && v[0]) args = { ...args, vetor: v[0] };
    }
    if (name === 'memoria_buscar' && args && args.termo && !args.vetor) {
      const v = await timeout(embed([args.termo], 'RETRIEVAL_QUERY'), 3500);
      if (v && v[0]) args = { ...args, vetor: v[0] };
    }
    const r = await _exec(name, args);
    if (name === 'memoria_salvar' && r && r.salvo) syncSoon();
    if (/^(memoria_salvar|memoria_editar|projeto_analisar)$/.test(name)) projCache = null;   // projeto novo passa a ser reconhecido na hora
    return r;
  };

  /* ---------------- lembrar sozinha do que tem a ver com o pedido ---------------- */
  window.NOVA_MEM_REL = '';
  // nomes de projetos conhecidos (memória + projetos analisados), cache de 5 min
  async function projetos() {
    if (projCache && Date.now() - projT < (projCache.length ? 300000 : 30000)) return projCache;
    const nomes = new Set();
    try { const a = await sysCall('memoria_projetos', {}); (a.projetos || []).forEach(p => p.nome && nomes.add(p.nome)); } catch (_) {}
    try { const b = await sysCall('projeto_listar', {}); (b.projetos || []).forEach(p => p.nome && nomes.add(p.nome)); } catch (_) {}
    projCache = [...nomes]; projT = Date.now(); return projCache;
  }
  const nrm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function projetoCitado(text, nomes) {
    const t = ' ' + nrm(text).replace(/[^a-z0-9]+/g, ' ') + ' ';
    return nomes.filter(n => n.length >= 3).sort((a, b) => b.length - a.length)
      .find(n => { const k = nrm(n).replace(/[^a-z0-9]+/g, ' ').trim(); return k.length >= 3 && t.includes(' ' + k + ' '); }) || '';
  }
  window.__novaProjetoCitado = projetoCitado;
  async function recall(text) {
    window.NOVA_MEM_REL = '';
    const t = String(text || '').trim();
    if (t.length < 8 || window.NovaLocked) return;
    try {
      const v = await timeout(embed([t], 'RETRIEVAL_QUERY'), 2500);
      const proj = projetoCitado(t, await timeout(projetos(), 1500).catch(() => []) || []);
      // memória associativa (src/cerebro.js): significado + conexões + projeto; se falhar, a busca de antes
      let r = await timeout(sysCall('memoria_lembrar', { pergunta: t, max: 6, automatico: true, ...(proj ? { projeto: proj } : {}), ...(v && v[0] ? { vetor: v[0] } : {}) }), 2500).catch(() => null);
      if (r && r.result) r = r.result;
      if (!r || r.error || !Array.isArray(r.memorias)) r = await timeout(sysCall('memoria_buscar', { termo: t, max: 6, sem_registro: true, ...(proj ? { projeto: proj, somente_projeto: true } : {}), ...(v && v[0] ? { vetor: v[0] } : {}) }), 2500);
      const recent = String(window.NOVA_MEM || '');
      const items = ((r && r.memorias) || []).filter(m => !recent.includes(m.texto));
      if (items.length) window.NOVA_MEM_REL = items.map(m => `- [${m.categoria}${m.projeto ? ' · ' + m.projeto : ''}, ${m.data}${m.status === 'hipotese' || m.derivada ? ', HIPÓTESE' : ''}] ${m.texto}${m.outro_projeto ? ' (de outro projeto: conferir se vale aqui)' : ''}`).join('\n');
    } catch (_) {}
  }
  const _ask = askAI;
  askAI = async function (text, ...rest) {
    await recall(text);
    try { return await _ask.call(this, text, ...rest); } finally { window.NOVA_MEM_REL = ''; }
  };
  const _bsp = buildSystemPrompt;
  buildSystemPrompt = function (...a) {
    const base = _bsp.apply(this, a);
    return window.NOVA_MEM_REL ? base + `\nMEMÓRIAS RELACIONADAS A ESTE PEDIDO (use naturalmente se ajudarem; não diga "segundo minhas memórias"):\n${window.NOVA_MEM_REL}\n` : base;
  };

  /* ---------------- resumo do dia (vira memória "diario") ---------------- */
  async function resumoDoDia() {
    if (cfg.resumoDia === false || (!cfg.key && !cfg.groqKey) || !window.novaInternal) return;
    const ontem = new Date(Date.now() - 864e5), k = dkey(ontem);
    if (store.get('resumo.feito') === k) return;
    try {
      const md = await sysCall('memoria_do_dia', { dia: k });
      if (md.ja_resumido) { store.set('resumo.feito', k); return; }
      let at = null; try { at = await sysCall('atividade_resumo', { dia: k }); } catch (_) {}
      // privacidade: só nomes de programas e minutos (sem títulos de janelas/sites) + o que ela já tinha memorizado
      const progs = ((at && at.programas) || []).filter(p => p.minutos >= 5).slice(0, 8).map(p => `${p.programa} ${p.minutos} min`);
      const usos = ((at && at.pedidos_a_nova) || []).slice(0, 10).map(x => `${x.acao} (${x.vezes}x)`);
      const mems = (md.memorias || []).map(m => m.texto).slice(0, 15);
      if (!mems.length && (!at || (at.minutos_ativos || 0) < 20)) { store.set('resumo.feito', k); return; }
      const dia = ontem.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
      const dados = `Dia: ${dia}\nUso do computador: ${at && at.inicio ? `das ${at.inicio} às ${at.fim}, ${at.minutos_ativos} min ativos` : 'sem registro'}\nProgramas: ${progs.join('; ') || '—'}\nAções pedidas à assistente: ${usos.join('; ').slice(0, 600) || '—'}\nFatos aprendidos no dia: ${mems.join(' | ') || '—'}`;
      const parts = await window.novaInternal('Você escreve memórias pessoais curtas e fiéis. Português do Brasil. Sem inventar nada além dos dados.',
        [{ role: 'user', parts: [{ text: `Resuma em 2 a 3 frases o dia do usuário para ele lembrar depois (projetos, decisões, no que trabalhou). Comece com "Em ${dia}". Não liste programas de sistema. Dados:\n${dados}` }] }]);
      const texto = (parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').replace(/\s+/g, ' ').trim();
      if (texto.length > 20) { await sysCall('memoria_salvar_diario', { dia: k, texto }); syncSoon(); window.refreshMemory && window.refreshMemory(); }
      store.set('resumo.feito', k);
    } catch (_) {}
  }
  window.novaResumoDoDia = resumoDoDia;

  /* ---------------- briefing inteligente ---------------- */
  async function coletar() {
    const d = { hoje: new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), hora: new Date().toTimeString().slice(0, 5) };
    const jobs = [
      (async () => { try { d.clima = await weatherText(cfg.city, 0); } catch (_) {} })(),
      (async () => { try { const t = await sysCall('listar_tarefas', { quando: 'hoje' }); d.tarefas = (t.tarefas || []).slice(0, 6).map(x => x.texto + (x.hora ? ' às ' + x.hora : '') + (x.prioridade === 'alta' ? ' (alta prioridade)' : '')); } catch (_) {} })(),
      (async () => { try { const l = (await sysCall('listar_lembretes', {})).lembretes || []; const h = new Date().toLocaleDateString('pt-BR'); d.lembretes = l.filter(x => x.quando.startsWith(h)).slice(0, 4).map(x => x.texto + ' às ' + x.quando.slice(-8, -3)); } catch (_) {} })(),
      (async () => { try { const m = await sysCall('memoria_listar', { categoria: 'diario', limite: 1 }); d.ontem = m.memorias && m.memorias[0] && m.memorias[0].texto; } catch (_) {} })(),
      (async () => { try { const m = await sysCall('memoria_listar', { categoria: 'projeto', limite: 4 }); d.projetos = (m.memorias || []).map(x => x.texto); } catch (_) {} })(),
      (async () => { try { const a = await sysCall('agenda_eventos', { dia: 'hoje' }); d.agenda = (a.eventos || []).slice(0, 6).map(e => e.titulo + ' (' + e.quando.replace(/^\S+ /, '') + ')'); } catch (_) {} })(),
      (async () => { try { const h = await sysCall('habitos_ver', {}); d.habitos = (h.habitos || []).filter(x => x.hoje_conta && !x.feito_hoje).map(x => x.nome + (x.horarios && x.horarios[0] ? ' às ' + x.horarios[0] : '')); } catch (_) {} })(),
      (async () => { try { const n = await sysCall('noticias', { tema: 'geral', quantidade: 3 }); d.noticias = (n.noticias || []).map(x => x.titulo); } catch (_) {} })(),
    ];
    await timeout(Promise.all(jobs), 9000);
    return d;
  }
  function modelo(d, nome) {
    const h = new Date().getHours(), parts = [`${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? ', ' + nome : ''}.`];
    if (d.clima) parts.push(d.clima);
    if (d.tarefas && d.tarefas.length) parts.push(`Hoje você tem ${d.tarefas.length} tarefa${d.tarefas.length > 1 ? 's' : ''}: ${d.tarefas.slice(0, 3).join('; ')}.`);
    if (d.lembretes && d.lembretes.length) parts.push(`Lembretes: ${d.lembretes.join('; ')}.`);
    if (d.agenda && d.agenda.length) parts.push(`Na agenda: ${d.agenda.slice(0, 4).join('; ')}.`);
    if (d.habitos && d.habitos.length) parts.push(`Hábitos de hoje: ${d.habitos.slice(0, 4).join('; ')}.`);
    parts.push('Em que posso ajudar?');
    return parts.join(' ');
  }
  async function smartBriefing() {
    const P = window.currentProfile, nome = cfg.user || (P && (P.apelido || P.nome)) || '';
    const d = await coletar();
    let texto = '';
    if (cfg.briefingIA !== false && (cfg.key || cfg.groqKey) && window.novaInternal) {
      try {
        const parts = await timeout(window.novaInternal(
          `Você é ${cfg.name}, assistente pessoal estilo Jarvis: calorosa, confiante, um toque de humor. Português do Brasil, texto para ser FALADO (sem listas, sem emojis, sem markdown).`,
          [{ role: 'user', parts: [{ text: `Faça o briefing de abertura do dia${nome ? ' para ' + nome : ''} em 4 a 6 frases curtas: cumprimento, clima, compromissos e tarefas de hoje (se houver), uma ligação com o que ele fez ontem ou com um projeto em andamento (se houver), no máximo 1 notícia relevante, e termine oferecendo ajuda com algo concreto do dia. Não invente nada fora dos dados. Dados: ${JSON.stringify(d)}` }] }]), 15000);
        texto = ((parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('') || '').replace(/[*#_`]/g, '').replace(/\s+/g, ' ').trim();
      } catch (_) {}
    }
    if (texto.length < 30) texto = modelo(d, nome);
    window.announce(texto);
    return true;
  }
  window.novaSmartBriefing = smartBriefing;

  // o briefing só acontece com o usuário presente: quando a janela aparece ou na primeira conversa do dia
  let briefPend = false;
  async function talvezBriefing() {
    if (cfg.proactive === false || briefPend || !present()) return;
    if (cfg.aberturaResumo !== false && window.novaAbertura) return;   // o resumo de abertura com popups (nova-briefing.js) substitui este
    const h = new Date().getHours(); if (h < 5) return;
    if (store.get('brief.dia') === dkey()) return;
    briefPend = true;
    try {
      await sleep(1500);
      // espera a tela de abertura terminar e a NOVA ficar livre (até ~25 s)
      for (let i = 0; i < 50 && ((window.novaPronta && !window.novaPronta()) || (typeof state !== 'undefined' && state !== 'idle')); i++) await sleep(500);
      if (!present() || (window.novaPronta && !window.novaPronta()) || (typeof state !== 'undefined' && state !== 'idle')) return;
      store.set('brief.dia', dkey());
      if (window.novaDespertar && window.novaDespertar.should()) await window.novaDespertar.run(); else await smartBriefing();
    } catch (_) {} finally { briefPend = false; }
  }
  window.novaTalvezBriefing = talvezBriefing;
  window.novaBriefingPendente = () => cfg.proactive !== false && present() && new Date().getHours() >= 5 && store.get('brief.dia') !== dkey();
  window.addEventListener('nova-visivel', () => setTimeout(talvezBriefing, 2500));

  /* ---------------- avisos proativos ---------------- */
  let pcHist = [];
  async function vigiar() {
    if (cfg.proactive === false || window.NovaLocked) return;
    const now = new Date();
    // compromissos: avisa 10 minutos antes
    if (cfg.avisosAgenda !== false) {
      try {
        const t = await sysCall('listar_tarefas', { quando: 'hoje' });
        for (const x of t.tarefas || []) {
          if (!x.hora || x.data !== dkey(now)) continue;
          const [hh, mm] = x.hora.split(':').map(Number); const at = new Date(now); at.setHours(hh, mm, 0, 0);
          const falta = (at - now) / 60000;
          if (falta > 0 && falta <= 10 && once('tarefa.' + x.id + '.' + x.hora)) window.announce(`Daqui a ${Math.max(1, Math.round(falta))} minuto${Math.round(falta) > 1 ? 's' : ''}: ${x.texto}.`);
        }
      } catch (_) {}
    }
    // PC muito pesado por vários minutos seguidos
    if (cfg.avisosPC !== false && now.getMinutes() % 2 === 0) {
      try {
        const s = await sysCall('status_pc', { rapido: true });
        pcHist.push({ cpu: s.cpu_pct || 0, ram: s.ram_pct || 0 }); pcHist = pcHist.slice(-3);
        const cpuAlta = pcHist.length === 3 && pcHist.every(x => x.cpu >= 90), ramAlta = pcHist.length >= 2 && pcHist.slice(-2).every(x => x.ram >= 92);
        if ((cpuAlta || ramAlta) && once('pcpesado', dkey() + '-' + Math.floor(now.getHours() / 2))) {
          window.announce(cpuAlta ? `Seu processador está acima de 90% há alguns minutos. Quer que eu veja o que está pesando?` : `A memória do PC está quase cheia (${s.ram_pct}%). Quer que eu veja quais programas estão consumindo mais?`);
          window.novaOferta(cpuAlta ? verPesoCpu : verPesoRam);
        }
      } catch (_) {}
    }
  }

  /* ---------------- ofertas: "Quer que eu…?" que a NOVA faz sozinha entendem "sim"/"não" ---------------- */
  let oferta = null;   // { acao, ate }
  window.novaOferta = (acao, minutos = 10) => { oferta = { acao, ate: Date.now() + minutos * 60000 }; };
  async function verPesoCpu() {
    try { const r = await sysCall('processos_pesados', {}); window.announce(r.resumo); }
    catch (e) { window.announce('Não consegui ver os programas agora: ' + e.message); }
  }
  async function verPesoRam() {
    try {
      const s = await sysCall('status_pc', {});
      const top = (s.mais_pesados || []).slice(0, 4).map(p => `${p.programa} (${(p.memoria_mb / 1024).toFixed(1).replace('.', ',')} GB)`);
      window.announce(top.length ? `Memória em ${s.ram_pct}%. Os que mais ocupam: ${top.join(', ')}.` : `Memória em ${s.ram_pct}%.`);
    } catch (e) { window.announce('Não consegui ver os programas agora: ' + e.message); }
  }
  const _piOf = processInput;
  processInput = async function (raw, ...rest) {
    const n = String(raw || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
    const confirmando = typeof pendingConfirm !== 'undefined' && pendingConfirm;
    if (oferta && !confirmando && !window.NovaLocked && !(window.Live && Live.on) && n.length <= 30) {
      if (Date.now() > oferta.ate) oferta = null;
      else if (/^(sim|quero|pode|claro|ok|isso|vai|ve|veja|por favor|beleza|bora|manda ver|uhum|aham)\b/.test(n)) { const a = oferta.acao; oferta = null; addMsg(raw, 'user'); return a(); }
      else if (/^(nao|agora nao|deixa|depois|esquece|nem precisa)\b/.test(n)) { oferta = null; addMsg(raw, 'user'); return window.announce('Tudo bem.'); }
    }
    if (!window.NovaLocked && !(window.Live && Live.on) && /\b(o que|qual programa|quais programas|quem)\b.*\b(esta|ta|tah)\b.*\b(pesando|travando|deixando (o pc|o computador)? ?lento|usando (o |a )?(processador|cpu))\b/.test(n)) { oferta = null; addMsg(raw, 'user'); return verPesoCpu(); }
    return _piOf.call(this, raw, ...rest);
  };
  TOOL_DECLS.push({ name: 'processos_pesados', description: 'Mede quais programas estão usando o processador AGORA (duas leituras com 1,5 s) e explica o que é cada um. Use para "o que está pesando/travando o PC".', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.processos_pesados = 'Vendo o que pesa no PC';

  // agenda: começa depois de desbloquear
  setTimeout(syncVectors, 20000); setInterval(syncVectors, 10 * 60e3);
  setTimeout(resumoDoDia, 3 * 60e3); setInterval(resumoDoDia, 2 * 3600e3);
  setInterval(vigiar, 60e3); window.novaVigiar = vigiar;

  /* ---------------- configurações ---------------- */
  const box = document.getElementById('cfgProactive');
  if (box && box.closest('.check')) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <div class="check"><input type="checkbox" id="cfgMemSig"><span>Memória por significado (usa o Gemini para entender as memórias)</span></div>
      <div class="check"><input type="checkbox" id="cfgResumoDia"><span>Resumo automático do dia anterior (só programas e fatos, sem títulos de janelas)</span></div>
      <div class="check"><input type="checkbox" id="cfgBriefIA"><span>Briefing do dia com IA ao abrir a NOVA</span></div>
      <div class="check"><input type="checkbox" id="cfgAvAgenda"><span>Avisar 10 min antes das tarefas com horário</span></div>
      <div class="check"><input type="checkbox" id="cfgAvPC"><span>Avisar quando o PC ficar muito pesado</span></div>
      <div class="check"><button type="button" id="cfgBriefTest" style="font-size:12px">▶ Ouvir o briefing agora</button></div>`;
    box.closest('.check').after(...Array.from(wrap.children));
    const map = { cfgMemSig: 'memoriaSignificado', cfgResumoDia: 'resumoDia', cfgBriefIA: 'briefingIA', cfgAvAgenda: 'avisosAgenda', cfgAvPC: 'avisosPC' };
    const btnS = document.getElementById('btnSettings');
    if (btnS) btnS.addEventListener('click', () => { for (const id in map) { const el = document.getElementById(id); if (el) el.checked = cfg[map[id]] !== false; } });
    const save = document.getElementById('cfgSave');
    if (save) save.addEventListener('click', () => { for (const id in map) { const el = document.getElementById(id); if (el) cfg[map[id]] = el.checked; } try { saveCfg(); } catch (_) {} if (cfg.memoriaSignificado !== false) syncSoon(); }, true);
    const bt = document.getElementById('cfgBriefTest'); if (bt) bt.onclick = () => smartBriefing();
  }
})();
