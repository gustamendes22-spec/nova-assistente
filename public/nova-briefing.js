/* NOVA — resumo do dia: clima, novidades da cidade, notícias do mundo e "seu dia" (tarefas, lembretes, mensagens, dólar/euro).
   Ela lê um por um, resumido, e fecha cada popup depois de ler.
   Quando aparece: só quando você chama — fala ou escreve uma palavra-chave (cfg.resumoPalavras; padrão: bom dia, boa tarde,
   boa noite; ver nova-resumo-gatilhos.js) ou "resumo do dia", "briefing". Sozinho ao abrir a NOVA só se ligar cfg.aberturaAuto. */
(function () {
  if (typeof sysCall !== 'function') return;
  const C = () => (typeof cfg !== 'undefined' ? cfg : {});
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const comTempo = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error('demorou'); })]);
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
  const semPonto = t => String(t || '').replace(/[\s.!?;:]+$/, '');
  const curto = (t, n) => { t = semPonto(t); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
  function haQuanto(iso) {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000); if (!iso || isNaN(m)) return '';
    return m < 60 ? `há ${Math.max(1, m)} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dia(s)`;
  }
  function cidadeCfg() {
    const raw = C().city || 'São Roque';
    try { const s = splitState(raw); return { nome: s.name || raw, estado: s.state || '' }; } catch (_) { return { nome: String(raw).split(',')[0].trim(), estado: '' }; }
  }
  const UF = { 'sao paulo': 'SP', 'rio de janeiro': 'RJ', 'minas gerais': 'MG', parana: 'PR', 'santa catarina': 'SC', 'rio grande do sul': 'RS', bahia: 'BA', goias: 'GO', pernambuco: 'PE', ceara: 'CE', 'espirito santo': 'ES', 'distrito federal': 'DF' };
  const uf = e => { const k = String(e || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); return UF[k] || (e && e.length <= 3 ? e.toUpperCase() : ''); };

  /* ---------- os 4 blocos: cada um devolve { conteudo (o popup), fala (o que ela diz) } ---------- */
  async function blocoClima() {
    const { nome, estado } = cidadeCfg();
    const p = await geocode(nome, estado); if (!p) throw new Error('cidade');
    const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m&hourly=temperature_2m,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`)).json();
    const c = w.current, d = w.daily, desc = (typeof WMO !== 'undefined' && WMO[c.weather_code]) || '';
    const t = Math.round(c.temperature_2m), max = Math.round(d.temperature_2m_max[0]), min = Math.round(d.temperature_2m_min[0]), chuva = d.precipitation_probability_max[0] ?? 0;
    // próximas horas
    const agora = Date.now(), H = w.hourly || { time: [] };
    const prox = [];
    for (let i = 0; i < H.time.length && prox.length < 3; i++) { const ts = Date.parse(H.time[i]); if (ts > agora && new Date(ts).getHours() % 3 === 0) prox.push(`${String(new Date(ts).getHours()).padStart(2, '0')}h ${Math.round(H.temperature_2m[i])}° · ${H.precipitation_probability[i] ?? 0}%`); }
    const dica = chuva >= 60 ? 'Leve guarda-chuva.' : t >= 30 ? 'Está quente: beba bastante água.' : min <= 12 ? 'Vai esfriar: leve um casaco.' : '';
    return {
      sub: p.name + (estado ? ' · ' + uf(estado) : ''),
      conteudo: { destaque: t + '°', destaque2: desc, linhas: [{ t: `Máxima ${max}° · mínima ${min}°`, s: `Sensação ${Math.round(c.apparent_temperature)}° · umidade ${c.relative_humidity_2m}% · vento ${Math.round(c.wind_speed_10m)} km/h` }, { t: `Chance de chuva hoje: ${chuva}%`, s: dica }], chips: prox },
      fala: `Em ${p.name} agora faz ${t} graus${desc ? ', ' + desc.toLowerCase() : ''}. Máxima de ${max} e mínima de ${min}, com ${chuva}% de chance de chuva. ${dica}`
    };
  }
  async function blocoCidade() {
    const { nome, estado } = cidadeCfg();
    const r = await sysCall('noticias_cidade', { cidade: nome, estado: uf(estado), quantidade: 3, dias: 7 });
    const n = (r.noticias || []).slice(0, 3);
    if (!n.length) return { sub: nome, conteudo: { vazio: `Nenhuma novidade de ${nome} nos últimos 7 dias.` }, vazio: `Nenhuma novidade de ${nome} nos últimos 7 dias.`, fala: `De ${nome}, nenhuma novidade nos últimos dias.` };
    return {
      sub: `${nome} · últimos 7 dias`, intro: `Novidades de ${nome}.`,
      itens: n.map(x => ({ titulo: semPonto(curto(x.titulo, 150)), rodape: [x.fonte, haQuanto(x.data)].filter(Boolean).join(' · ') })),
      conteudo: { linhas: n.map(x => ({ t: curto(x.titulo, 110), s: [x.fonte, haQuanto(x.data)].filter(Boolean).join(' · ') })) },
      fala: `Novidades de ${nome}: ${semPonto(curto(n[0].titulo, 140))}.` + (n[1] ? ` Também: ${semPonto(curto(n[1].titulo, 140))}.` : '')
    };
  }
  async function blocoMundo() {
    const r = await sysCall('noticias', { tema: 'mundo', quantidade: 3 });
    const n = (r.noticias || []).slice(0, 3);
    if (!n.length) throw new Error('sem notícias');
    return {
      sub: 'g1 · Mundo', intro: 'No mundo.',
      itens: n.map(x => ({ titulo: semPonto(curto(x.titulo, 150)), rodape: [x.fonte || 'g1', haQuanto(x.data)].filter(Boolean).join(' · ') })),
      conteudo: { linhas: n.map(x => ({ t: curto(x.titulo, 110) })) },
      fala: `No mundo: ${semPonto(curto(n[0].titulo, 140))}.` + (n[1] ? ` E ainda: ${semPonto(curto(n[1].titulo, 140))}.` : '')
    };
  }
  async function blocoDia() {
    const linhas = [], falas = [];
    try {
      const t = await sysCall('listar_tarefas', { quando: 'hoje' });
      (t.tarefas || []).slice(0, 2).forEach(x => linhas.push({ t: x.texto, s: x.hora ? 'Tarefa · ' + x.hora : 'Tarefa de hoje' }));
      if (t.total) falas.push(`Você tem ${t.total} tarefa${t.total > 1 ? 's' : ''} hoje${t.tarefas && t.tarefas[0] ? ', começando por ' + semPonto(t.tarefas[0].texto) : ''}.`);
    } catch (_) {}
    try {   // agenda da NOVA: compromissos de hoje e prazos que vencem ou já venceram
      const a = await sysCall('agenda_resumo_hoje', {}), ev = a.compromissos || [], pz = a.prazos || [];
      ev.slice(0, 3).forEach(x => linhas.push({ t: x.titulo, s: 'Compromisso · ' + (x.hora || 'dia todo') + (x.local ? ' · ' + x.local : '') }));
      if (ev.length) falas.push(`Na agenda, ${ev.length === 1 ? 'um compromisso' : ev.length + ' compromissos'}: ${semPonto(ev[0].titulo)}${ev[0].hora ? ' às ' + ev[0].hora : ''}${ev.length > 1 ? ', e mais ' + (ev.length - 1) : ''}.`);
      pz.slice(0, 2).forEach(p => linhas.push({ t: p.titulo, s: 'Prazo · ' + (p.situacao === 'atrasado' ? 'ATRASADO' : p.dias_restantes === 0 ? 'vence hoje' : p.dias_restantes === 1 ? 'vence amanhã' : 'em ' + p.dias_restantes + ' dias') }));
      const atr = pz.filter(p => p.situacao === 'atrasado'), hj = pz.filter(p => p.situacao === 'hoje'), ur = pz.filter(p => p.situacao === 'urgente');
      if (atr.length) falas.push(`Atenção: ${atr.length === 1 ? 'um prazo atrasado' : atr.length + ' prazos atrasados'}, ${semPonto(atr[0].titulo)}.`);
      if (hj.length) falas.push(`Vence hoje: ${semPonto(hj[0].titulo)}.`);
      else if (ur.length) falas.push(`O prazo mais próximo é ${semPonto(ur[0].titulo)}, ${ur[0].dias_restantes === 1 ? 'amanhã' : 'em ' + ur[0].dias_restantes + ' dias'}.`);
    } catch (_) {}
    try {
      const hoje = new Date().toLocaleDateString('pt-BR');
      const l = ((await sysCall('listar_lembretes', {})).lembretes || []).filter(x => String(x.quando).startsWith(hoje));
      l.slice(0, 2).forEach(x => linhas.push({ t: x.texto, s: 'Lembrete · ' + String(x.quando).slice(-8, -3) }));
      if (l.length) falas.push(`E ${l.length} lembrete${l.length > 1 ? 's' : ''}: ${semPonto(l[0].texto)} às ${String(l[0].quando).slice(-8, -3)}.`);
    } catch (_) {}
    if (!linhas.length) { linhas.push({ t: 'Agenda livre hoje', s: 'Nenhuma tarefa ou lembrete marcado' }); falas.push('Sua agenda de hoje está livre.'); }
    // mensagens: e-mails não lidos (Gmail, só leitura) e conversas do WhatsApp das últimas horas — cada um com seu tempo-limite
    const [em, zap, ontem] = await Promise.all([
      comTempo(sysCall('email_status', {}).then(st => st && st.conectado ? sysCall('email_listar', { apenas_nao_lidos: true, quantidade: 3, dias: 3 }) : null), 9000).catch(() => null),
      comTempo(sysCall('whatsapp_mensagens', { horas: 12, quantidade: 30 }), 6000).catch(() => null),
      new Date().getHours() < 12 ? comTempo(sysCall('atividade_resumo', { dia: 'ontem' }), 4000).catch(() => null) : null,
    ]);
    const nomeDe = d => semPonto(String(d || '').replace(/<[^>]*>/g, '').replace(/"/g, '').trim()).slice(0, 40);
    if (em && em.nao_lidos_na_caixa) {
      (em.emails || []).slice(0, 2).forEach(e => linhas.push({ t: curto(e.assunto, 60), s: '✉ ' + nomeDe(e.de) }));
      const e0 = (em.emails || [])[0];
      falas.push(`No e-mail, ${em.nao_lidos_na_caixa} não lido${em.nao_lidos_na_caixa > 1 ? 's' : ''}${e0 ? `; o mais recente é de ${nomeDe(e0.de)}, sobre ${curto(e0.assunto, 70)}` : ''}.`);
    }
    if (zap && (zap.conversas || []).length) {
      const cs = zap.conversas.slice(0, 3).map(c => nomeDe(c.de));
      linhas.push({ t: cs.join(', '), s: '💬 WhatsApp · ' + zap.conversas.length + ' conversa' + (zap.conversas.length > 1 ? 's' : '') });
      falas.push(`No WhatsApp, mensagens de ${cs.length > 1 ? cs.slice(0, -1).join(', ') + ' e ' + cs[cs.length - 1] : cs[0]}.`);
    }
    const chips = [];
    if (ontem && ontem.minutos_ativos > 30 && (ontem.programas || [])[0]) {
      const h = Math.floor(ontem.minutos_ativos / 60), m = ontem.minutos_ativos % 60;
      chips.push(`Ontem: ${h ? h + 'h' : ''}${m ? String(m).padStart(h ? 2 : 1, '0') + (h ? '' : ' min') : ''} no PC · ${ontem.programas[0].programa}`);
    }
    try {
      const c = (await sysCall('cotacao', { moedas: 'USD-BRL,EUR-BRL' })).cotacoes || [];
      const real = v => 'R$ ' + (+v).toFixed(2).replace('.', ',');
      c.forEach(x => chips.push(`${/euro/i.test(x.moeda) ? '€ Euro' : '$ Dólar'} ${real(x.compra)} ${+x.variacao_pct >= 0 ? '▲' : '▼'}${Math.abs(+x.variacao_pct).toFixed(1)}%`));
      const usd = c.find(x => !/euro/i.test(x.moeda)); if (usd) falas.push(`O dólar está em ${(+usd.compra).toFixed(2).replace('.', ',')} reais.`);
    } catch (_) {}
    const d = new Date();
    return { sub: d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }), conteudo: { linhas: linhas.slice(0, 6), chips }, fala: falas.join(' ') };
  }

  const BLOCOS = [
    // clima e "seu dia" ficam nos cantos (clima com a varredura, seu dia com a fila de carregamento); as notícias não têm canto:
    // aparecem uma por vez no painel grande do centro
    { id: 'bClima', canto: 'tl', centro: true, modo: 'scan', icone: '🌦️', titulo: 'CLIMA', fn: blocoClima },
    { id: 'bCidade', icone: '📍', titulo: 'NOVIDADES DA CIDADE', fn: blocoCidade },
    { id: 'bMundo', icone: '🌎', titulo: 'MUNDO', fn: blocoMundo },
    { id: 'bDia', canto: 'br', modo: 'sync', icone: '📅', titulo: 'SEU DIA', fn: blocoDia },
  ];

  /* ---------- fala: espera terminar (voz normal) ou estima o tempo (modo Live) ---------- */
  const duracao = t => Math.min(30000, 1800 + t.length * 68 / (+C().rate || 1));
  async function falar(t) {
    if (!t) return;
    if (window.Live && Live.on && window.liveAnnounce) { window.liveAnnounce(t); await sleep(duracao(t) + 1500); return; }
    try { typeof addMsg === 'function' && addMsg(t, 'bot'); } catch (_) {}
    await Promise.race([speak(t), sleep(duracao(t) + 8000)]);
  }

  let rodando = false, abortar = false;
  async function fecharTudo() { for (const b of BLOCOS) if (b.canto) push({ tipo: 'brief', id: b.id, estado: 'fechar' }); push({ tipo: 'noticia', id: 'nz', estado: 'fechar' }); }
  // notícias: uma por vez no painel do centro; cada uma é lida em voz alta
  async function lerNoticias(b, r) {
    if (!r) return;   // sem conexão: pula quieto
    const itens = r.itens || [];
    if (!itens.length) {
      if (!r.vazio) return;
      push({ tipo: 'noticia', id: 'nz', icone: b.icone, categoria: b.titulo, sub: r.sub, vazio: r.vazio, duracao: duracao(r.fala || r.vazio) });
      await falar(r.fala || r.vazio); return;
    }
    for (let k = 0; k < itens.length && !abortar; k++) {
      const it = itens[k], txt = (k === 0 && r.intro ? r.intro + ' ' : '') + it.titulo + '.';
      push({ tipo: 'noticia', id: 'nz', icone: b.icone, categoria: b.titulo, sub: r.sub, titulo: it.titulo, rodape: it.rodape, n: k + 1, total: itens.length, duracao: duracao(txt) });
      await falar(txt);
      if (!abortar) await sleep(250);
    }
  }
  async function abertura(manual) {
    if (rodando) return false;
    rodando = true; abortar = false; document.body.classList.add('briefing');
    ls.set('nova.abertura.ultima', String(Date.now()));
    window.__aberturaFeita = true;
    try {
      // clima (varredura) e "seu dia" (fila de carregamento) aparecem já; as notícias buscam por trás e só aparecem na vez delas
      for (const b of BLOCOS) if (b.canto) { push({ tipo: 'brief', id: b.id, canto: b.centro ? 'cen' : b.canto, modo: b.modo, icone: b.icone, titulo: b.titulo, sub: b.modo === 'scan' ? cidadeCfg().nome : 'lendo suas coisas', carregando: true, conteudo: {} }); await sleep(140); }
      const t0 = Date.now();
      const prom = BLOCOS.map(b => comTempo(b.fn(), 16000).catch(() => null));
      const reveladas = BLOCOS.map((b, i) => !b.canto ? null : prom[i].then(async r => {
        if (b.modo === 'scan') await sleep(Math.max(0, 2600 - (Date.now() - t0)));   // a varredura aparece por pelo menos 2,6 s
        else await sleep(Math.max(0, 1800 - (Date.now() - t0)));
        push({ tipo: 'brief', id: b.id, canto: b.centro ? 'cen' : b.canto, modo: b.modo, icone: b.icone, titulo: b.titulo, sub: r ? r.sub : 'sem conexão', estado: 'espera',
          conteudo: r ? r.conteudo : { vazio: 'Não consegui carregar agora.' } });
      }));
      const res = await Promise.all(prom); await Promise.all(reveladas.filter(Boolean));
      await sleep(900);
      const h = new Date().getHours(), P = window.currentProfile;
      const nome = C().user || (P && (P.apelido || P.nome)) || '';
      if (!abortar) await falar(`${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${nome ? ', ' + nome : ''}. Aqui está o seu resumo.`);
      for (let i = 0; i < BLOCOS.length; i++) {
        const b = BLOCOS[i], r = res[i];
        if (abortar) break;
        if (!b.canto) { await lerNoticias(b, r); continue; }
        push({ tipo: 'noticia', id: 'nz', estado: 'fechar' });   // acabaram as notícias do centro
        if (!r || !r.fala) { push({ tipo: 'brief', id: b.id, estado: 'fechar' }); continue; }
        push({ tipo: 'brief', id: b.id, canto: b.centro ? 'cen' : b.canto, estado: 'lendo', duracao: duracao(r.fala) });
        await falar(r.fala);
        // o clima (grande no centro) volta para o canto e fica lá até o fim do resumo; os outros somem depois de falar
        if (b.centro) { push({ tipo: 'brief', id: b.id, canto: b.canto, estado: 'espera' }); await sleep(1100); }
        else { push({ tipo: 'brief', id: b.id, estado: 'fechar' }); await sleep(450); }
      }
      if (!abortar) {
        // de manhã, com o Protocolo Despertar ligado: música depois do resumo (uma vez por dia)
        const hoje = new Date().toDateString(), c = C();
        if (!manual && window.novaDespertar && window.novaDespertar.should() && c.despertarMusica !== 'nenhuma' && ls.get('nova.abertura.musica') !== hoje && typeof executeTool === 'function') {
          ls.set('nova.abertura.musica', hoje);
          await falar('Vou colocar uma música para começar o dia.');
          const pl = c.despertarMusica === 'playlist' && c.despertarPlaylist;
          try { await executeTool('spotify_tocar', pl ? { o_que: 'playlist', busca: c.despertarPlaylist } : { o_que: 'curtidas' }); } catch (_) {}
        } else await falar('Em que posso ajudar?');
      }
    } finally { await fecharTudo(); rodando = false; setTimeout(() => { if (!rodando) document.body.classList.remove('briefing'); }, 600); }
    return true;
  }
  window.novaAbertura = abertura;
  window.novaAberturaRodando = () => rodando;

  // "Parar voz" ou começar a falar com ela interrompe o resumo
  const parar = () => { if (!rodando) return; abortar = true; document.body.classList.remove('briefing'); try { speechSynthesis.cancel(); } catch (_) {} fecharTudo(); };
  document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('#btnStop')) parar(); }, true);
  if (typeof processInput === 'function') {
    const _pi = processInput;
    processInput = async function (raw) {
      const n = String(raw || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[?.!,]+/g, '').trim();
      // palavras-chave configuráveis (padrão: bom dia, boa tarde, boa noite): falou ou escreveu, ela dá o resumo — toda vez
      const G = window.NovaGatilhos;
      if (!window.NovaLocked && !rodando && G && G.casa(raw, G.palavrasDe(C()))) {
        try { addMsg(raw, 'user'); } catch (_) {}
        return abertura(true);
      }
      if (!window.NovaLocked && /^(\S+\s+)?(resumo do dia|resumo de abertura|briefing|meu resumo|novidades do dia|o que tem de novo|o que eu perdi)$/.test(n)) {
        try { addMsg(raw, 'user'); } catch (_) {}
        if (rodando) return true;
        return abertura(true);
      }
      if (rodando) parar();
      return _pi.apply(this, arguments);
    };
  }

  /* ---------- quando abrir: uma vez por vez que o programa abre (e no máximo 1x por hora) ---------- */
  const presente = () => window.__novaVisivel !== false && document.visibilityState !== 'hidden';
  let jaTentou = false;
  async function talvez() {
    if (jaTentou || C().aberturaAuto !== true) return;   // sozinho ao abrir: só se você ligar em Configurar (padrão: desligado)
    const ult = +ls.get('nova.abertura.ultima') || 0;
    if (Date.now() - ult < 60 * 60e3) { jaTentou = true; return; }
    if (!presente()) return;
    jaTentou = true;
    // espera a tela de abertura, o desbloqueio por rosto e a NOVA ficar livre (até ~60 s)
    for (let i = 0; i < 120; i++) {
      const livre = !(window.novaPronta && !window.novaPronta()) && !window.NovaLocked && (typeof state === 'undefined' || state === 'idle');
      if (livre) break; await sleep(500);
    }
    if (window.NovaLocked || !presente()) { jaTentou = false; return; }
    await sleep(800);
    abertura(false);
  }
  window.addEventListener('nova-visivel', () => setTimeout(talvez, 1500));
  setTimeout(talvez, 4000);
  setInterval(() => { if (!jaTentou) talvez(); }, 5000);

  // a IA também pode consultar as notícias da cidade
  if (typeof TOOL_DECLS !== 'undefined') {
    TOOL_DECLS.push({ name: 'noticias_cidade', description: 'Notícias recentes de uma cidade (ex.: São Roque). Use quando o usuário pedir novidades/notícias de uma cidade.', parameters: { type: 'OBJECT', properties: { cidade: { type: 'STRING' }, estado: { type: 'STRING', description: 'Sigla, ex.: SP' }, quantidade: { type: 'NUMBER' } }, required: ['cidade'] } });
    if (typeof ACTION_LABEL !== 'undefined') ACTION_LABEL.noticias_cidade = 'Notícias da cidade';
  }
})();
