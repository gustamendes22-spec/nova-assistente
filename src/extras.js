// v1.5: entalhe (comunicação NOVA ↔ entalhe), tarefas, notas, textos rápidos, cotação, notícias, estado do PC, desligar.
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const tools = require('./tools');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const IS_WIN = process.platform === 'win32';
const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const id = () => crypto.randomBytes(3).toString('hex');
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const run = (cmd, args, timeout = 15000) => new Promise((res, rej) => execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' }, (e, out) => e ? rej(e) : res(out)));

/* ---------------- canal NOVA (janela principal) ↔ entalhe ---------------- */
let ui = { ts: 0 };
const cmds = [];
// Um pedido pendente por fila. Acordar não consome o item, só o leitor conectado faz isso.
const leitores = new Map();
function avisar(fila) { leitores.get(fila)?.(); }
function esperarUI(nome, args, resposta, prazo = 5000) {
  const fila = nome === 'ui_comandos' ? cmds : args.destino === 'nova' ? novaQ : hudQ;
  if (fila.length || leitores.has(fila) || resposta.destroyed) return;
  return new Promise(resolve => {
    const timer = setTimeout(fim, prazo);
    function fim() {
      clearTimeout(timer);
      resposta.off('close', fim);
      leitores.delete(fila);
      resolve();
    }
    leitores.set(fila, fim);
    resposta.once('close', fim);
  });
}
let hooks = {};
function setHooks(h) { hooks = { ...hooks, ...h }; }
async function ui_publicar({ estado }) {
  const antes = ui;
  ui = { ...ui, ...(estado || {}), ts: Date.now() };
  if (antes.tema !== ui.tema || antes.modo !== ui.modo) { avisar(hudQ); avisar(novaQ); }
  try { require('./robo').espelhar(estado); } catch (_) {}
  return { ok: true };
}
// o que a NOVA está vigiando agora (zona azul, vigias de e-mail/sites) — para o entalhe e a Central mostrarem sem perguntar
function emAndamento() {
  const out = [];
  try { const z = require('./zonaazul').resumo(); if (z) out.push(z.soTiquete ? { tipo: 'zona_azul', icone: '', titulo: `Tíquete da zona azul${z.placa ? ' · ' + z.placa : ''}`, detalhe: `vence às ${z.tiquete} · aviso 10 min antes` } : { tipo: 'zona_azul', icone: '', titulo: `Zona azul · ${z.placa}`, detalhe: `${z.ultima ? 'conferido às ' + z.ultima : 'começando'} · a cada ${z.a_cada_min} min · até ${z.ate}${z.tiquete ? ' · tíquete até ' + z.tiquete : ''}`, erro: z.erro || undefined }); } catch (_) {}
  try { out.push(...require('./contexto').andamento()); } catch (_) {}
  try { const vs = (cfg().vigias || []).filter(v => v.ativo && !v.concluido); if (vs.length) out.push({ tipo: 'vigias', icone: '', titulo: `${vs.length} vigia${vs.length > 1 ? 's' : ''} ativa${vs.length > 1 ? 's' : ''}`, detalhe: vs.slice(0, 3).map(v => v.nome || v.tipo || 'vigia').join(' · ') }); } catch (_) {}
  return out;
}
async function ui_estado() { return { ...ui, cerebro_ativo: Date.now() - ui.ts < 6000, tela_cheia: !!(hooks.isFullscreen && hooks.isFullscreen()), andamento: emAndamento() }; }
async function em_andamento() { return { itens: emAndamento() }; }
const brainAlive = () => Date.now() - ui.ts < 6000;
async function ui_comando({ cmd, dados }) {
  if (cmd === 'cotacao' && !require('./security').isLocked()) {
    if (brainAlive() && ui.privacidade) return { ok: false };
    enfileirar(cmd, { pedido: String(dados?.pedido || '').slice(0, 3600),
      agente: dados?.agente === 'claude' ? 'claude' : 'codex' }, false);
    hooks.openUI?.();
    return { ok: true };
  }
  if (cmd === 'vitrine' && !require('./security').isLocked()) { enfileirar(cmd, null, false); hooks.openUI?.(); return { ok: true }; }   // a Vitrine é uma tela da NOVA completa: abre a janela já nela
  if (cmd === 'ideias' && !require('./security').isLocked()) { enfileirar(cmd, { id: String(dados?.id || '').slice(0, 20), nova: !!dados?.nova }, false); hooks.openUI?.(); return { ok: true }; }
  if ((cmd === 'tela' || cmd === 'automacao') && !require('./security').isLocked()) { enfileirar(cmd, { id: String(dados?.id || '').slice(0, 20), aba: String(dados?.aba || '').slice(0, 12), item: String(dados?.item || '').slice(0, 20), comando: String(dados?.comando || '').slice(0, 60), texto: String(dados?.texto || '').slice(0, 600) }, false); hooks.openUI?.(); return { ok: true }; }   // barra rápida e robô: abre a NOVA já na tela pedida
  if (cmd === 'abrir_nova') { hooks.openUI && hooks.openUI(); return { ok: true }; }
  // modo robô: com a NOVA completa fechada, o robô resolve sozinho e ela só abre quando ele clicar em "Abrir NOVA"
  if (!brainAlive() && require('./robo').modoRobo()) return comandoNoRobo(String(cmd), dados || {});
  cmds.push({ cmd: String(cmd), dados: dados || null, ts: Date.now() });
  if (cmds.length > 20) cmds.shift(); avisar(cmds);
  if (!brainAlive()) { if (hooks.wakeBrain) hooks.wakeBrain(); else if (hooks.openUI) hooks.openUI(); } // NOVA fechada: liga escondida
  return { ok: true, acordando: !brainAlive() };
}
async function comandoNoRobo(cmd, dados) {
  const robo = require('./robo');
  if (cmd === 'ouvir') { if (hooks.roboOuvir) hooks.roboOuvir(); return { ok: true, robo: true }; }   // Ctrl+Alt+Espaço / Falar: Live no robô
  if (cmd === 'agua') { const a = await robo.TOOLS.robo_agua({ mais: 1 }); return { ok: true, robo: true, ...a }; }
  if (cmd === 'remoto') {   // pedido pelo Telegram: o robô responde (com as ferramentas dele)
    // estava esperando o PIN de uma ação pedida antes? confere primeiro
    if (robo.temPinPendente()) { const p = await robo.TOOLS.robo_pin_resposta({ texto: dados.texto }); if (p.resposta) { try { await require('./telegram').send(p.resposta); } catch (_) {} return { ok: true, robo: true }; } }
    const r = await robo.TOOLS.robo_perguntar({ texto: dados.texto, origem: dados.origem || 'telegram' }).catch(e => ({ resposta: 'Não consegui: ' + e.message }));
    try { if (dados.origem === 'telegram' || !dados.origem) await require('./telegram').send(r.resposta); } catch (_) {}
    return { ok: true, robo: true };
  }
  if (cmd === 'rotina') {   // rotinas precisam da NOVA completa: avisa em vez de abrir sozinha
    try { await hud_popup({ id: 'rot-' + Date.now(), tipo: 'lembrete', quando: 'ROTINA', texto: `Hora da rotina "${(dados && dados.nome) || 'rotina'}". Ela roda na NOVA completa: clique em "Abrir NOVA" no robô para executar.`, semAdiar: true }); } catch (_) {}
    return { ok: true, robo: true, adiado: true };
  }
  // botões do estudo (ex.: "Abrir o estudo" no lembrete da noite): o estudo é na NOVA completa, então ela abre
  if (/^estudo_/.test(cmd)) { cmds.push({ cmd, dados: dados || null, ts: Date.now() }); if (cmds.length > 20) cmds.shift(); avisar(cmds); if (hooks.openUI) hooks.openUI(); return { ok: true, abrindo: true }; }
  if (cmd === 'aviso_saude' && dados.texto) { try { await hud_popup({ id: 'saude-' + Date.now(), tipo: 'lembrete', quando: 'SAÚDE DO PC', texto: dados.texto, semAdiar: true }); } catch (_) {} return { ok: true, robo: true }; }
  return { ok: true, robo: true, ignorado: cmd };   // boot/preboot e afins: nada a fazer com a NOVA fechada
}
/* Detector local de palmas. Só o evento chega ao processo principal. */
let estadoSensor = { status: 'desligado' };
let ultimaDupla = 0, testarPalmasAte = 0;
const sensPalmas = valor => ['baixa', 'alta'].includes(valor) ? valor : 'normal';
function palmasEstado() {
  const c = cfg();
  return { ativo: c.duasPalmas === true, sensibilidade: sensPalmas(c.sensPalmas),
    escutar: c.duasPalmas === true && !require('./security').isLocked() && !(brainAlive() && ui.privacidade === true),
    sensor: c.duasPalmas === true ? estadoSensor : { status: 'desligado' },
    ultima: ultimaDupla, em_teste: Date.now() < testarPalmasAte };
}
async function palmas_configurar({ ativo, sensibilidade } = {}) {
  if (!hooks.palmas) throw new Error('As palmas precisam do aplicativo NOVA na bandeja.');
  const c = cfg();
  c.duasPalmas = ativo === true; c.sensPalmas = sensPalmas(sensibilidade);
  estadoSensor = { status: c.duasPalmas ? 'iniciando' : 'desligado' };
  if (!c.duasPalmas) testarPalmasAte = 0;
  save();
  hooks.palmas(c.duasPalmas);
  return palmasEstado();
}
async function palmas_estado() { return palmasEstado(); }
async function palmas_sensor({ status, erro } = {}) {
  if (cfg().duasPalmas && ['ouvindo','erro'].includes(status)) estadoSensor = { status, erro: erro ? String(erro).slice(0, 180) : undefined };
  return { ok: true };
}
async function palmas_testar() {
  if (!palmasEstado().escutar) throw new Error('Ative a detecção antes de testar.');
  testarPalmasAte = Date.now() + 12000;
  return palmasEstado();
}
async function palmas_detectadas() {
  const e = palmasEstado();
  if (!e.escutar || Date.now() - ultimaDupla < 1800) return { aceito: false };
  if (!e.em_teste && brainAlive() && ui.state === 'speaking') return { aceito: false };
  ultimaDupla = Date.now();
  if (e.em_teste) { testarPalmasAte = 0; return { aceito: true, teste: true }; }
  if (!brainAlive() && require('./robo').modoRobo()) {
    // Abre a NOVA completa para que as condições do Live também se apliquem no primeiro uso.
    cmds.push({ cmd: 'palmas', ts: Date.now() }); if (cmds.length > 20) cmds.shift(); avisar(cmds);
    hooks.openUI?.();
  } else await ui_comando({ cmd: 'palmas' });
  return { aceito: true };
}
async function ui_janela({ acao, alternar, valor }) {
  if (acao === 'pref_telacheia') { const c = cfg(); if (c.telaCheia !== !!valor) { c.telaCheia = !!valor; save(); } return { ok: true }; }
  if (acao === 'mostrar') { hooks.openUI && hooks.openUI(); return { ok: true }; }
  if (acao === 'telacheia') { const r = hooks.fullBrain ? await hooks.fullBrain(!!alternar) : { n: 0 }; return { ok: r.n > 0, estado: r.estado }; }
  const n = hooks.hideBrain ? await hooks.hideBrain() : 0;
  return { escondida: n > 0 };
}
// o próprio programa manda um comando para a NOVA completa (ex.: retomar tarefa pausada pela cota): liga escondida se estiver fechada
function enfileirar(cmd, dados, acordar = true) { cmds.push({ cmd: String(cmd), dados: dados || null, ts: Date.now() }); if (cmds.length > 20) cmds.shift(); avisar(cmds); if (acordar && !brainAlive() && hooks.wakeBrain) hooks.wakeBrain(); }
async function ui_comandos() { const out = cmds.filter(c => Date.now() - c.ts < (c.cmd === 'tarefa_retomar' ? 300000 : c.cmd === 'lista' ? 120000 : 45000)); cmds.length = 0; return { comandos: out }; }
async function entalhe_mouse({ ignorar }) { hooks.notchMouse && hooks.notchMouse(!!ignorar); return { ok: true }; }
async function entalhe_tamanho({ aberto, estado }) { const caixa = hooks.notchSize && hooks.notchSize(estado || (aberto ? 'big' : 'small')); return { ok: true, ...(caixa ? { caixa } : {}) }; }
async function entalhe_mover({ dx = 0, fim = false, centro = false } = {}) { return hooks.notchMove ? hooks.notchMove(+dx || 0, !!fim, !!centro) : { ok: false }; }
async function entalhe_mostrar({ mostrar }) { hooks.notchShow && hooks.notchShow(mostrar !== false); return { ok: true }; }

/* ---------------- música tocando (título da janela do Spotify) ---------------- */
let lastMusic = { t: 0, v: null };
// títulos das janelas do Spotify → o que está tocando ("Artista - Música"; só "Spotify…" = pausado)
function musicaDeTitulos(titles, aberto = titles.length > 0) {
  let v = { tocando: null, app_aberto: aberto };
  const t = titles.find(x => x.includes(' - ') && !/^N\/A$/i.test(x));
  if (t) { const i = t.indexOf(' - '); v = { tocando: t.slice(i + 3).trim(), artista: t.slice(0, i).trim(), app_aberto: true }; }
  else if (titles.some(x => /^spotify/i.test(x))) v.pausado = true;
  return v;
}
// leve: usa o que o PowerShell de atividade (já aberto) viu nos últimos 45 s, sem abrir o tasklist /v
// (que lê o título de todas as janelas do PC); sem esse dado, cai na consulta completa
async function musica_atual({ leve = false } = {}) {
  if (!IS_WIN) return { tocando: null };
  if (Date.now() - lastMusic.t < 2500) return lastMusic.v;
  if (leve) { let m = null; try { m = require('./activity').musicaRecente(); } catch (_) {}
    if (m && Date.now() - m.t < 45000) return m.titulo == null ? { tocando: null, app_aberto: false } : musicaDeTitulos(m.titulo ? [m.titulo] : [], true); }
  let v = { tocando: null, app_aberto: false };
  try {
    const out = await run('tasklist', ['/v', '/fo', 'csv', '/nh', '/fi', 'imagename eq Spotify.exe'], 8000);
    v = musicaDeTitulos(out.split(/\r?\n/).map(l => (l.match(/"([^"]*)"\s*$/) || [])[1]).filter(Boolean));
  } catch (_) {}
  lastMusic = { t: Date.now(), v };
  return v;
}

/* ---------------- tarefas ---------------- */
const tasks = () => (cfg().tarefas ||= []);
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };   // data LOCAL (antes era UTC: depois das 21h virava amanhã)
async function criar_tarefa({ texto, data, hora, prioridade = 'normal', avisar = false }) {
  texto = String(texto || '').trim(); if (!texto) throw new Error('Diga a tarefa.');
  const t = { id: id(), texto: texto.slice(0, 200), data: data || hoje(), hora: hora || '', prioridade: ['alta', 'normal', 'baixa'].includes(prioridade) ? prioridade : 'normal', feita: false, criada: new Date().toISOString() };
  tasks().push(t); save();
  let lembrete = null;
  if (avisar && hora && tools.TOOLS.criar_lembrete) {
    try { lembrete = await tools.TOOLS.criar_lembrete({ texto, data_hora: `${t.data}T${hora.length === 5 ? hora + ':00' : hora}` }); } catch (_) {}
  }
  return { criada: t, lembrete: lembrete ? 'criado' : undefined };
}
async function listar_tarefas({ quando = 'hoje', incluir_feitas = false } = {}) {
  let l = tasks().slice();
  const diaLocal = iso => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  if (quando === 'hoje') l = l.filter(t => t.data <= hoje() && (!t.feita || diaLocal(t.feita_em) === hoje()));
  if (!incluir_feitas) l = l.filter(t => !t.feita);
  const pr = { alta: 0, normal: 1, baixa: 2 };
  l.sort((a, b) => (a.feita - b.feita) || (pr[a.prioridade] - pr[b.prioridade]) || (a.hora || '99').localeCompare(b.hora || '99'));
  return { total: l.length, tarefas: l.map(t => ({ id: t.id, texto: t.texto, data: t.data, hora: t.hora, prioridade: t.prioridade, feita: t.feita })) };
}
function findTask(a) { const l = tasks(); return l.find(t => t.id === a.id) || l.find(t => !t.feita && norm(t.texto).includes(norm(a.texto || '@@'))); }
async function concluir_tarefa(a) {
  if (a && a.desfazer) { const t = tasks().find(x => x.id === a.id) || tasks().find(x => x.feita && norm(x.texto).includes(norm(a.texto || '@@'))); if (!t) throw new Error('Tarefa não encontrada.'); t.feita = false; delete t.feita_em; save(); return { reaberta: t.texto }; }
  const t = findTask(a); if (!t) throw new Error('Tarefa não encontrada.'); t.feita = true; t.feita_em = new Date().toISOString(); save(); return { concluida: t.texto };
}
async function apagar_tarefa(a) { const t = findTask(a); if (!t) throw new Error('Tarefa não encontrada.'); cfg().tarefas = tasks().filter(x => x !== t); save(); return { apagada: t.texto }; }

/* ---------------- notas e textos rápidos ---------------- */
async function anotar({ texto }) {
  texto = String(texto || '').trim(); if (!texto) throw new Error('Diga o que anotar.');
  (cfg().notas ||= []).push({ id: id(), texto: texto.slice(0, 2000), quando: new Date().toISOString() }); save();
  return { anotado: texto, total: cfg().notas.length };
}
async function listar_notas({ termo } = {}) {
  let l = (cfg().notas || []).slice().reverse();
  if (termo) l = l.filter(n => norm(n.texto).includes(norm(termo)));
  return { total: l.length, notas: l.slice(0, 30).map(n => ({ id: n.id, texto: n.texto, data: n.quando.slice(0, 10) })) };
}
async function apagar_nota({ id: nid }) { const before = (cfg().notas || []).length; cfg().notas = (cfg().notas || []).filter(n => n.id !== nid); save(); return { apagada: before !== cfg().notas.length }; }
async function salvar_texto_rapido({ nome, texto }) {
  if (!nome || !texto) throw new Error('Diga o nome e o texto.');
  (cfg().textos ||= {})[norm(nome)] = { nome, texto: String(texto).slice(0, 4000) }; save();
  return { salvo: nome };
}
async function copiar_texto_rapido({ nome }) {
  const all = cfg().textos || {};
  const k = Object.keys(all).find(k => k === norm(nome)) || Object.keys(all).find(k => k.includes(norm(nome)) || norm(nome).includes(k));
  if (!k) return { erro: 'Não tenho esse texto salvo.', disponiveis: Object.values(all).map(x => x.nome) };
  if (!electron || !electron.clipboard) throw new Error('Área de transferência indisponível.');
  electron.clipboard.writeText(all[k].texto);
  return { copiado: all[k].nome, aviso: 'Está na área de transferência, é só colar com Ctrl+V.' };
}
async function copiar_para_area_de_transferencia({ texto }) {
  if (!electron || !electron.clipboard) throw new Error('Área de transferência indisponível.');
  electron.clipboard.writeText(String(texto || '')); return { copiado: true };
}

/* ---------------- cotação e notícias ---------------- */
async function cotacao({ moedas = 'USD-BRL' } = {}) {
  const list = String(moedas).toUpperCase().replace(/\s/g, '').split(',').map(m => m.includes('-') ? m : m + '-BRL').slice(0, 5).join(',');
  const r = await fetch('https://economia.awesomeapi.com.br/json/last/' + list);
  if (!r.ok) throw new Error('Não consegui consultar a cotação agora.');
  const j = await r.json();
  return { cotacoes: Object.values(j).map(c => ({ moeda: c.name, compra: (+c.bid).toFixed(4), variacao_pct: c.pctChange, atualizado: c.create_date })) };
}
const FEEDS = { geral: 'https://g1.globo.com/rss/g1/', tecnologia: 'https://g1.globo.com/rss/g1/tecnologia/', economia: 'https://g1.globo.com/rss/g1/economia/',
  esportes: 'https://ge.globo.com/rss/ge/', politica: 'https://g1.globo.com/rss/g1/politica/', mundo: 'https://g1.globo.com/rss/g1/mundo/' };
async function noticias({ tema = 'geral', quantidade = 5 } = {}) {
  const url = FEEDS[norm(tema)] || FEEDS.geral;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 NOVA' } });
  if (!r.ok) throw new Error('Não consegui buscar as notícias agora.');
  const xml = await r.text();
  const dec = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, Math.min(10, quantidade | 0 || 5)).map(m => {
    const g = tag => dec((m[1].match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || '');
    return { titulo: g('title'), resumo: g('description').slice(0, 220), link: g('link') };
  });
  return { tema: FEEDS[norm(tema)] ? tema : 'geral', fonte: 'g1', noticias: items };
}

// notícias de uma cidade (Google Notícias, gratuito, sem chave): as mais recentes dos últimos dias
async function noticias_cidade({ cidade, estado = '', quantidade = 5, dias = 7 } = {}) {
  const c = String(cidade || '').trim().slice(0, 60); if (!c) throw new Error('Notícias de qual cidade?');
  const q = `"${c}"${estado ? ' ' + String(estado).slice(0, 30) : ''} when:${Math.max(1, Math.min(30, +dias || 7))}d`;
  const xml = await getText('https://news.google.com/rss/search?hl=pt-BR&gl=BR&ceid=BR:pt-419&q=' + encodeURIComponent(q), 9000);
  const itens = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => {
    const g = tag => ent(((m[1].match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1] || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
    const fonte = g('source'); let titulo = g('title');
    if (fonte && titulo.endsWith(' - ' + fonte)) titulo = titulo.slice(0, -(fonte.length + 3));
    const data = Date.parse(g('pubDate')) || 0;
    return { titulo, fonte, link: g('link'), data: data ? new Date(data).toISOString() : '' };
  }).filter(x => x.titulo);
  const vistos = new Set();
  const lista = itens.sort((a, b) => (b.data > a.data ? 1 : -1)).filter(x => { const k = x.titulo.toLowerCase().slice(0, 50); return !vistos.has(k) && vistos.add(k); })
    .slice(0, Math.max(1, Math.min(10, +quantidade || 5)));
  return { cidade: c, fonte: 'Google Notícias', noticias: lista };
}


/* ---------------- busca na web (sem depender da cota de pesquisa do Gemini) ---------------- */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const ent = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;|&#160;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
async function getText(url, ms = 8000, max = 3e6) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9', Accept: 'text/html,application/xhtml+xml' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.text(); return t.slice(0, max);
  } finally { clearTimeout(to); }
}
function parseDDG(html) {
  const out = [];
  for (const blk of html.split(/(?=<a[^>]+class="result__a")/).slice(1)) {
    const a = blk.match(/^<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); if (!a) continue;
    const sn = blk.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/);
    let u = a[1].replace(/&amp;/g, '&');
    const q = u.match(/[?&]uddg=([^&]+)/); if (q) u = decodeURIComponent(q[1]);
    if (u.startsWith('//')) u = 'https:' + u;
    if (!/^https?:\/\//.test(u) || /duckduckgo\.com\/y\.js|bing\.com\/aclick/.test(u)) continue;
    out.push({ titulo: ent(a[2]), url: u, trecho: ent(sn ? sn[1] : '') });
    if (out.length >= 12) break;
  }
  return out;
}
function parseBing(html) {
  const out = [];
  for (const blk of html.split(/<li class="b_algo"/).slice(1)) {
    const a = blk.match(/<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/); if (!a) continue;
    const p = blk.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    let u = a[1].replace(/&amp;/g, '&');
    const enc = u.match(/[?&]u=a1([^&]+)/); if (enc) { try { u = Buffer.from(enc[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch (_) {} }
    if (!/^https?:\/\//.test(u)) continue;
    out.push({ titulo: ent(a[2]), url: u, trecho: ent(p ? p[1] : '') });
    if (out.length >= 12) break;
  }
  return out;
}
function pageText(html) {
  const title = ent((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const metas = [...html.matchAll(/<meta[^>]+(?:name|property)="(?:description|og:description|product:price:amount|og:price:amount)"[^>]+content="([^"]*)"/gi)].map(m => ent(m[1]));
  const prices = [...new Set((html.match(/"price"\s*:\s*"?\d+[.,]?\d*"?/g) || []).slice(0, 6))];
  const body = ent(html.replace(/<(script|style|noscript|svg|head|nav|footer)[\s\S]*?<\/\1>/gi, ' '));
  return [title, metas.join(' | '), prices.length ? 'Dados de preço na página: ' + prices.join(', ') : '', body].filter(Boolean).join('\n').slice(0, 5000);
}
async function buscar_na_web({ consulta, paginas = 4 } = {}) {
  consulta = String(consulta || '').trim(); if (!consulta) throw new Error('Diga o que buscar.');
  let res = [], fonte = 'you.com';
  try { // busca gratuita sem chave da You.com (ideia do OpenJarvis); depois DuckDuckGo e Bing
    const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 12000);
    const r = await fetch('https://api.you.com/v1/agents/search?count=10&query=' + encodeURIComponent(consulta), { signal: ctrl.signal, headers: { Accept: 'application/json', 'User-Agent': 'nova-assistente/1.5 (Windows)' } }).finally(() => clearTimeout(to));
    if (r.ok) { const j = await r.json(); const R = (j && j.results) || {};
      res = [...(R.web || []), ...(R.news || [])].filter(x => x && /^https?:/.test(x.url || '')).slice(0, 12).map(x => ({ titulo: ent(x.title || ''), url: x.url, trecho: ent((x.snippets || []).join(' ') || x.description || '').slice(0, 1500) })); }
  } catch (_) {}
  if (res.length < 3) { fonte = 'duckduckgo'; try { res = parseDDG(await getText('https://html.duckduckgo.com/html/?kl=br-pt&q=' + encodeURIComponent(consulta))); } catch (_) {} }
  if (res.length < 3) { try { const b = parseBing(await getText('https://www.bing.com/search?setlang=pt-BR&cc=BR&q=' + encodeURIComponent(consulta))); if (b.length > res.length) { res = b; fonte = 'bing'; } } catch (_) {} }
  if (!res.length) throw new Error('A busca na internet não respondeu agora (sem conexão ou bloqueada).');
  const n = Math.max(0, Math.min(6, paginas | 0));
  await Promise.all(res.slice(0, n).map(async r => { try { r.texto = pageText(await getText(r.url, 8000)); } catch (e) { r.texto = ''; } }));
  return { consulta, fonte, resultados: res };
}

/* ---------------- estado do PC ---------------- */
function cpuSample() { return os.cpus().map(c => c.times); }
// quem está usando o processador AGORA: duas leituras do tempo de CPU de cada processo, com 1,5 s entre elas
const NOMES_PROC = [[/^(claude|claude-code)$/i, 'Claude Code'], [/^node$/i, 'Node.js (pode ser o Claude Code ou outro programa)'], [/^(python|pythonw|python3)$/i, 'Python (pode ser um sistema seu rodando, como o Painel ML)'],
  [/^msmpeng$/i, 'Antivírus do Windows (Defender) fazendo verificação'], [/^(msedge|msedgewebview2)$/i, 'Microsoft Edge / páginas abertas'], [/^chrome$/i, 'Google Chrome'], [/^code$/i, 'VS Code'],
  [/^(nova|electron)$/i, 'a própria NOVA'], [/^(searchindexer|searchprotocolhost)$/i, 'Indexação de arquivos do Windows'], [/^(tiworker|trustedinstaller|wuauserv|usocoreworker)$/i, 'Windows Update'], [/^(git|git-remote-https)$/i, 'Git']];
const nomeAmigavel = n => (NOMES_PROC.find(([re]) => re.test(n)) || [])[1] || n;
let lerProcessos = async () => {
  if (IS_WIN) {
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "$a=@{}; Get-Process | ForEach-Object { $a[$_.Id]=$_.CPU }; Start-Sleep -Milliseconds 1500; $n=[Environment]::ProcessorCount; " +
      "Get-Process | ForEach-Object { $d = if ($a.ContainsKey($_.Id) -and $_.CPU -ne $null -and $a[$_.Id] -ne $null) { $_.CPU - $a[$_.Id] } else { 0 }; [pscustomobject]@{n=$_.ProcessName; p=[math]::Round(100*$d/1.5/$n,1); m=[math]::Round($_.WorkingSet64/1MB)} } | " +
      "Group-Object n | ForEach-Object { [pscustomobject]@{n=$_.Name; p=($_.Group | Measure-Object p -Sum).Sum; m=($_.Group | Measure-Object m -Sum).Sum; q=$_.Count} } | Sort-Object p -Descending | Select-Object -First 8 | ConvertTo-Json -Compress"], 25000);
    const j = JSON.parse(out || '[]'); return (Array.isArray(j) ? j : [j]).map(x => ({ nome: x.n, cpu_pct: Math.round(x.p * 10) / 10, memoria_mb: x.m, processos: x.q }));
  }
  const out = await run('/bin/sh', ['-c', 'ps -eo comm=,pcpu=,rss= --sort=-pcpu | head -8'], 10000);
  return String(out || '').trim().split('\n').filter(Boolean).map(l => { const p = l.trim().split(/\s+/); return { nome: p[0], cpu_pct: +p[1], memoria_mb: Math.round(+p[2] / 1024), processos: 1 }; });
};
async function processos_pesados() {
  const lista = (await lerProcessos()).filter(p => p.nome && !/^(idle|system idle process)$/i.test(p.nome));
  const top = lista.filter(p => p.cpu_pct >= 3).slice(0, 5).map(p => ({ ...p, o_que_e: nomeAmigavel(p.nome) }));
  const resumo = !top.length ? 'Agora nenhum programa está pesando no processador; o pico já passou.'
    : 'O que mais usa o processador agora: ' + top.map(p => `${p.o_que_e === p.nome ? p.nome : p.o_que_e} (${String(p.cpu_pct).replace('.', ',')}%)`).join(', ') + '.';
  return { programas: top, resumo };
}
async function status_pc({ rapido } = {}) {
  const a = cpuSample(); await new Promise(r => setTimeout(r, 600)); const b = cpuSample();
  let idle = 0, total = 0;
  b.forEach((t, i) => { const p = a[i]; const d = k => t[k] - p[k]; const tot = d('user') + d('nice') + d('sys') + d('idle') + d('irq'); total += tot; idle += d('idle'); });
  const cpu = total ? Math.round(100 * (1 - idle / total)) : null;
  const memTotal = os.totalmem(), memFree = os.freemem();
  let top = [];
  if (IS_WIN && !rapido) {
    try {
      const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        "Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{n=$_.Name; m=[math]::Round(($_.Group | Measure-Object WorkingSet64 -Sum).Sum/1MB); c=[math]::Round(($_.Group | Measure-Object CPU -Sum).Sum)} } | Sort-Object m -Descending | Select-Object -First 8 | ConvertTo-Json -Compress"], 20000);
      top = JSON.parse(out || '[]').map(p => ({ programa: p.n, memoria_mb: p.m, cpu_segundos: p.c }));
    } catch (_) {}
  }
  let discos = [];
  if (!rapido) try { discos = (await tools.TOOLS.espaco_em_disco()).discos; } catch (_) {}
  const ram = Math.round(100 * (1 - memFree / memTotal));
  const alertas = [];
  if (cpu > 85) alertas.push('processador muito ocupado');
  if (ram > 85) alertas.push('memória quase cheia');
  for (const d of discos) if (d.livre_pct < 10) alertas.push(`disco ${d.disco} quase cheio`);
  return { cpu_pct: cpu, ram_pct: ram, ram_total_gb: +(memTotal / 1073741824).toFixed(1), ligado_ha_horas: +(os.uptime() / 3600).toFixed(1), discos, mais_pesados: top, alertas };
}
async function fechar_programa({ nome }) {
  if (!IS_WIN) throw new Error('Só no Windows.');
  const n = String(nome || '').replace(/\.exe$/i, '').trim();
  if (!/^[\w .()+-]{1,60}$/.test(n)) throw new Error('Nome de programa inválido.');
  if (/^(explorer|svchost|csrss|winlogon|lsass|services|system|smss|wininit|dwm|nova|electron)$/i.test(n)) throw new Error('Esse processo é do sistema; não vou fechar.');
  try { await run('taskkill', ['/im', n + '.exe', '/t']); } catch (e) { throw new Error(`Não consegui fechar ${n}. Ele está aberto?`); }
  return { fechado: n };
}
async function agendar_desligamento({ minutos, acao = 'desligar' }) {
  if (!IS_WIN) throw new Error('Só no Windows.');
  const s = Math.max(0, Math.min(24 * 3600, Math.round((+minutos || 0) * 60)));
  const flag = acao === 'reiniciar' ? '/r' : '/s';
  await run('shutdown', [flag, '/t', String(s)]);
  return { agendado: acao, em_minutos: s / 60, cancelar: 'Diga "cancela o desligamento".' };
}
async function cancelar_desligamento() { if (!IS_WIN) throw new Error('Só no Windows.'); try { await run('shutdown', ['/a']); } catch (_) { return { aviso: 'Não havia desligamento agendado.' }; } return { cancelado: true }; }


/* ---------------- diagnóstico da escuta (eventos do reconhecimento de voz; sem áudio) ---------------- */
async function diag_voz_salvar({ linhas } = {}) {
  const fs = require('fs'), path = require('path');
  let dir; try { dir = require('electron').app.getPath('userData'); } catch (_) { dir = require('os').tmpdir(); }
  const f = path.join(dir, 'diag-voz.log');
  try { const st = fs.statSync(f); if (st.size > 300000) fs.renameSync(f, f + '.old'); } catch (_) {}
  fs.appendFileSync(f, (Array.isArray(linhas) ? linhas : []).slice(-300).map(l => new Date().toISOString().slice(0, 10) + ' ' + String(l).slice(0, 160)).join('\n') + '\n');
  return { ok: true };
}
/* ---------------- popups do HUD e imagens das pesquisas ---------------- */
const hudQ = []; let hudSeq = 0;
// cada janela de aviso fica num lugar só: pedida DENTRO da NOVA → aparece só dentro da tela da NOVA ("nova");
// pedida com outro programa na frente (ex.: navegador) → aparece por cima dele e só enquanto ele estiver na frente ("dono").
// Lembretes e vigias continuam aparecendo em qualquer lugar.
const novaQ = [];
const destinos = new Map();   // id -> { destino, dono, t }
const GLOBAL = /^(lembrete)$/;
async function hud_popup(p) {
  const it = { ...(p || {}), id: (p && p.id) || ('h' + (++hudSeq)), ts: Date.now() };
  const ref = it.tipo === 'fechar' ? it.alvo : it.id;
  const ant = destinos.get(ref);
  let destino, dono = null;
  if (ant && Date.now() - ant.t < 10 * 60e3) { destino = ant.destino; dono = ant.dono; }   // atualização de um painel já aberto: mesmo lugar
  else {
    destino = it.destino === 'nova' ? 'nova' : 'tela';
    // aviso que vem de dentro da NOVA (zona azul, vigias, lembretes) com a NOVA na frente → fica só dentro dela
    if (!it.destino && hooks.foreground && hooks.foreground() === 'nova') destino = 'nova';
    if (destino === 'tela' && !GLOBAL.test(it.tipo || '') && it.global !== true && hooks.foreground) dono = hooks.foreground() || null;
  }
  if (!/fechar$/.test(it.tipo || '')) destinos.set(ref, { destino, dono, t: Date.now() });
  if (destinos.size > 300) destinos.delete(destinos.keys().next().value);
  delete it.destino; if (dono) it.dono = dono;
  // lembretes/zona azul na tela: janela própria e opaca (o clique sempre chega; a camada transparente às vezes deixava atravessar)
  // listas simples com botões ("Isso ainda vale?", escolhas): também na janela própria — na camada transparente o clique não chegava.
  // Listas com fotos/logos/grade (galerias, músicas) continuam na camada, que tem o espaço grande.
  const listaSimples = it.tipo === 'lista' && !it.grade && !it.grande && !(it.itens || []).some(x => x && (x.img || x.sigla));
  if (destino === 'tela' && (it.tipo === 'lembrete' || listaSimples) && hooks.aviso) { try { if (hooks.aviso(it)) return { id: it.id, destino: 'janela' }; } catch (_) {} }
  // atualização ("lista_aviso") e fechamento ("lista_fechar") de uma lista que está na janela
  if ((it.tipo === 'lista_fechar' || it.tipo === 'lista_aviso') && hooks.avisoLista) { try { hooks.avisoLista(it); } catch (_) {} }
  if (it.tipo === 'fechar' && hooks.avisoFechar) { try { hooks.avisoFechar(it.alvo); } catch (_) {} }
  const q = destino === 'nova' ? novaQ : hudQ;
  q.push(it); avisar(q); if (q.length > 60) q.splice(0, q.length - 60);
  if (destino === 'tela') hooks.hudShow && hooks.hudShow();
  return { id: it.id, destino };
}
async function ui_hud({ destino } = {}) { return { itens: (destino === 'nova' ? novaQ : hudQ).splice(0), tema: ui.tema || 'cavalo', modo: ui.modo || 'central' }; }
async function hud_diagnostico() { if (!hooks.hudDiagnostico) throw new Error('Só no app.'); return hooks.hudDiagnostico(); }
async function hud_fechar_avisos() { if (!hooks.hudFecharAvisos) throw new Error('Só no app.'); return hooks.hudFecharAvisos(); }
async function ui_hud_mouse({ capturar, forcar }) { hooks.hudMouse && hooks.hudMouse(!!capturar, !!forcar); return { ok: true }; }

const decEnt = s => String(s || '').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function parseBingImages(html) {
  const out = [], re = /\bm="(\{[^"]*?\})"/g; let m;
  while ((m = re.exec(html))) {
    try {
      const j = JSON.parse(decEnt(m[1]));
      if (j.murl) out.push({ thumb: j.turl || j.murl, imagem: j.murl, pagina: j.purl || '', titulo: String(j.t || '').replace(/[]/g, '').trim() });
    } catch (_) {}
  }
  return out;
}
async function bingImages(q) {
  return parseBingImages(await getText('https://www.bing.com/images/search?form=HDRSC2&adlt=strict&setlang=pt-br&q=' + encodeURIComponent(q), 8000));
}
async function ddgImages(q) {
  const enc = encodeURIComponent(q);
  const h = await getText(`https://duckduckgo.com/?q=${enc}&iax=images&ia=images&kp=1`, 7000);
  const v = (h.match(/vqd=["']?([\d-]+)/) || [])[1]; if (!v) return [];
  const j = JSON.parse(await getText(`https://duckduckgo.com/i.js?l=br-pt&o=json&kp=1&q=${enc}&vqd=${v}&f=,,,,,&p=1`, 7000));
  return (j.results || []).map(r => ({ thumb: r.thumbnail, imagem: r.image, pagina: r.url, titulo: r.title || '' }));
}
async function commonsImages(q) {
  const j = JSON.parse(await getText('https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url&iiurlwidth=480&format=json&gsrsearch=' + encodeURIComponent(q), 7000));
  return Object.values((j.query && j.query.pages) || {}).map(p => { const ii = (p.imageinfo || [])[0] || {}; return { thumb: ii.thumburl, imagem: ii.url, pagina: ii.descriptionurl, titulo: String(p.title || '').replace(/^(File|Arquivo):/, '').replace(/\.\w+$/, '') }; })
    .filter(x => x.thumb && /\.(jpe?g|png|webp)$/i.test(x.imagem || ''));
}
async function buscar_imagens({ consulta, quantidade }) {
  const q = String(consulta || '').trim().slice(0, 200); if (!q) throw new Error('Imagens de quê?');
  const n = Math.max(1, Math.min(12, Number(quantidade) || 6));
  let fonte = '', imgs = [];
  for (const [nome, fn] of [['Bing', bingImages], ['DuckDuckGo', ddgImages], ['Wikimedia', commonsImages]]) {
    try { imgs = (await fn(q)).filter(x => /^https:\/\//.test(x.thumb || '')); } catch (_) { imgs = []; }
    if (imgs.length) { fonte = nome; break; }
  }
  const seen = new Set();
  imgs = imgs.filter(x => !seen.has(x.thumb) && seen.add(x.thumb)).slice(0, n);
  return { consulta: q, fonte, imagens: imgs };
}

// baixa imagens para uma pasta (nunca sobrescreve)
const limpaNome = t => String(t || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
function pastaDestino(pasta, assunto) {
  const path = require('path');
  const destino = pasta ? tools.resolvePath(pasta) : path.join(tools.knownFolders().desktop, 'Imagens - ' + (limpaNome(assunto).slice(0, 60) || 'NOVA'));
  tools.checkAllowed(destino);
  require('fs').mkdirSync(destino, { recursive: true });
  return destino;
}
async function baixarPara(destino, lista, n, nomeBase) {
  const fs = require('fs'), path = require('path');
  const salvos = [];
  for (const im of lista) {
    if (salvos.length >= n) break;
    for (const url of [im.imagem, im.thumb]) {
      if (!/^https?:\/\//.test(url || '')) continue;
      try {
        const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 12000);
        let resp; try { resp = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA, Referer: im.pagina || '' } }); } finally { clearTimeout(to); }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (!resp.ok || !/^image\/(jpeg|jpg|png|webp|gif)/.test(ct)) continue;
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length < 2000 || buf.length > 15e6) continue;
        const ext = ct.includes('png') ? '.png' : ct.includes('webp') ? '.webp' : ct.includes('gif') ? '.gif' : '.jpg';
        const baseNome = (im.numero ? im.numero + ' - ' : '') + (limpaNome(im.titulo || nomeBase).slice(0, 50) || 'imagem');
        let f = path.join(destino, baseNome + ext), k = 2;
        while (fs.existsSync(f)) f = path.join(destino, `${baseNome} (${k++})${ext}`);
        fs.writeFileSync(f, buf, { flag: 'wx' });
        salvos.push(f); break;
      } catch (_) {}
    }
  }
  return salvos;
}
async function baixar_imagens({ consulta, quantidade, pasta }) {
  const q = String(consulta || '').trim(); if (!q) throw new Error('Imagens de quê?');
  const n = Math.max(1, Math.min(15, Number(quantidade) || 6));
  const destino = pastaDestino(pasta, q);
  const r = await buscar_imagens({ consulta: q, quantidade: Math.min(12, n + 4) });
  const salvos = await baixarPara(destino, r.imagens, n, q);
  if (!salvos.length) throw new Error('Não consegui baixar nenhuma imagem (os sites bloquearam ou não achei imagens).');
  if (shellOpen) shellOpen(salvos[0]);
  return { salvo: true, pasta: destino, baixadas: salvos.length, arquivos: salvos.map(f => require('path').basename(f)) };
}
// salva imagens específicas que já apareceram na tela (lista vinda do painel de imagens)
async function salvar_imagens({ imagens, pasta, assunto }) {
  const lista = (Array.isArray(imagens) ? imagens : []).slice(0, 15).filter(x => x && /^https?:\/\//.test(x.imagem || x.thumb || ''));
  if (!lista.length) throw new Error('Não há imagens para salvar.');
  const destino = pastaDestino(pasta, assunto);
  const salvos = await baixarPara(destino, lista, lista.length, assunto);
  if (!salvos.length) throw new Error('Não consegui baixar essas imagens (o site bloqueou).');
  if (shellOpen) shellOpen(salvos[0]);
  return { salvo: true, pasta: destino, baixadas: salvos.length, de: lista.length, arquivos: salvos.map(f => require('path').basename(f)) };
}
// mostra o arquivo selecionado no Explorador (só dentro do app)
let shellOpen = null;
try { const { shell } = require('electron'); if (shell && shell.showItemInFolder) shellOpen = f => shell.showItemInFolder(f); } catch (_) {}

const TOOLS = { palmas_configurar, palmas_estado, palmas_sensor, palmas_testar, palmas_detectadas, hud_diagnostico, hud_fechar_avisos, em_andamento, diag_voz_salvar, noticias_cidade, buscar_na_web, buscar_imagens, baixar_imagens, salvar_imagens, hud_popup, ui_hud, ui_hud_mouse, ui_janela, ui_publicar, ui_estado, ui_comando, ui_comandos, entalhe_mouse, entalhe_tamanho, entalhe_mover, entalhe_mostrar, musica_atual,
  criar_tarefa, listar_tarefas, concluir_tarefa, apagar_tarefa, anotar, listar_notas, apagar_nota, salvar_texto_rapido, copiar_texto_rapido,
  copiar_para_area_de_transferencia, cotacao, noticias, status_pc, fechar_programa, agendar_desligamento, cancelar_desligamento };
TOOLS.processos_pesados = processos_pesados;
module.exports = { notchVez: on => { try { hooks.notchVez && hooks.notchVez(!!on); } catch (_) {} }, esperarUI, enfileirar, TOOLS, setHooks, brainAlive, _t: { musicaDeTitulos, setLerProcessos: f => { lerProcessos = f; }, nomeAmigavel, parseBingImages, parseDDG, parseBing, pageText } };
