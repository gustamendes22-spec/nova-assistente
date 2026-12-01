// NOVA — vida: finanças por conversa, hábitos com lembrete e agenda do Google (pelo endereço iCal secreto, só leitura).
// Tudo fica no PC (arquivos da NOVA); nada pago, nenhuma conta nova.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const tools = require('./tools');

let BASE = null;
function base() {
  if (BASE) return BASE;
  let b; try { const e = require('electron'); b = e && e.app ? e.app.getPath('userData') : null; } catch (_) {}
  return (BASE = b || path.join(os.tmpdir(), 'nova-test'));
}
function setBase(d) { BASE = d; }
const arq = n => path.join(base(), n);
function ler(n, padrao) { try { return JSON.parse(fs.readFileSync(arq(n), 'utf8')); } catch (_) { return padrao; } }
function gravar(n, d) { fs.mkdirSync(base(), { recursive: true }); const t = arq(n) + '.tmp'; fs.writeFileSync(t, JSON.stringify(d, null, 1)); fs.renameSync(t, arq(n)); }
const cfg = () => tools.getConfig();
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const id = () => crypto.randomBytes(4).toString('hex');
const pad = n => String(n).padStart(2, '0');
const diaLocal = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const brl = v => 'R$ ' + (+v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* ======================= FINANÇAS ======================= */
const CATS = [
  ['Mercado', /mercad|supermerc|atacad|hortifrut|padaria|acougue|feira/],
  ['Combustível', /gasolin|etanol|alcool|diesel|combust|posto|abastec/],
  ['Alimentação', /restaurant|lanche|ifood|pizza|hamburg|almoc|jantar|cafe|marmit|delivery|sorvete|bar\b/],
  ['Transporte', /uber|99|onibus|metro|pedagio|estacionament|zona azul|taxi|passagem/],
  ['Carro', /oficina|mecanic|pneu|oleo|revisao|lava ?jato|seguro do carro|ipva|licenciament|multa/],
  ['Contas da casa', /\bluz\b|energia|agua\b|sabesp|internet|telefone|celular|aluguel|condominio|gas\b|iptu/],
  ['Saúde', /farmac|remedio|medic|consulta|exame|dentist|academia|plano de saude/],
  ['Lazer', /cinema|show|viagem|netflix|spotify|jogo|steam|passeio|ingresso/],
  ['Compras', /roupa|tenis|loja|shopping|amazon|mercado livre|shopee|presente|eletronic/],
  ['Trabalho', /peca|ferrament|fornecedor|material|estoque|componente/],
];
function categoria(desc, dada) {
  if (dada) return String(dada).trim().replace(/^./, c => c.toUpperCase()).slice(0, 40);
  const n = norm(desc); for (const [c, re] of CATS) if (re.test(n)) return c; return 'Outros';
}
const FIN = 'financas.json';
const fin = () => { const d = ler(FIN, { lancamentos: [] }); d.lancamentos ||= []; return d; };
function mesDe(s) { const m = String(s || '').match(/^(\d{4})-(\d{2})$/); if (m) return s; const d = new Date(); if (/passad|anterior/.test(norm(s))) d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }

async function financa_lancar({ valor, descricao = '', categoria: cat, tipo = 'gasto', data } = {}) {
  const v = Math.round(Math.abs(+String(valor).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100) / 100;
  if (!v || !isFinite(v)) throw new Error('Qual foi o valor?');
  if (v > 1e7) throw new Error('Valor alto demais; confira.');
  const d = fin();
  const l = { id: id(), tipo: tipo === 'entrada' ? 'entrada' : 'gasto', valor: v, descricao: String(descricao).trim().slice(0, 120), categoria: tipo === 'entrada' ? (cat || 'Entrada') : categoria(descricao, cat), data: /^\d{4}-\d{2}-\d{2}$/.test(data || '') ? data : diaLocal(), t: Date.now() };
  d.lancamentos.push(l); gravar(FIN, d);
  const mes = l.data.slice(0, 7);
  const doMes = d.lancamentos.filter(x => x.data.startsWith(mes) && x.tipo === 'gasto');
  return { lancado: { ...l, valor_txt: brl(l.valor) }, total_gasto_no_mes: brl(doMes.reduce((s, x) => s + x.valor, 0)), na_categoria_no_mes: brl(doMes.filter(x => x.categoria === l.categoria).reduce((s, x) => s + x.valor, 0)) };
}
async function financa_apagar({ id: i } = {}) {
  const d = fin(); const l = d.lancamentos.find(x => x.id === i) || (!i ? d.lancamentos[d.lancamentos.length - 1] : null);
  if (!l) throw new Error('Lançamento não encontrado.');
  d.lancamentos = d.lancamentos.filter(x => x !== l); gravar(FIN, d);
  return { apagado: { descricao: l.descricao, valor: brl(l.valor), data: l.data } };
}
async function financa_resumo({ mes, categoria: cat } = {}) {
  const m = mesDe(mes), d = fin();
  const doMes = d.lancamentos.filter(x => x.data.startsWith(m) && (!cat || norm(x.categoria) === norm(cat) || norm(x.descricao).includes(norm(cat))));
  const gastos = doMes.filter(x => x.tipo === 'gasto'), entradas = doMes.filter(x => x.tipo === 'entrada');
  const porCat = {}; for (const g of gastos) porCat[g.categoria] = (porCat[g.categoria] || 0) + g.valor;
  const [a, mm] = m.split('-').map(Number); const ant = `${mm === 1 ? a - 1 : a}-${pad(mm === 1 ? 12 : mm - 1)}`;
  const gAnt = d.lancamentos.filter(x => x.data.startsWith(ant) && x.tipo === 'gasto').reduce((s, x) => s + x.valor, 0);
  const tg = gastos.reduce((s, x) => s + x.valor, 0), te = entradas.reduce((s, x) => s + x.valor, 0);
  return { mes: m, total_gastos: +tg.toFixed(2), total_entradas: +te.toFixed(2), saldo: +(te - tg).toFixed(2),
    por_categoria: Object.entries(porCat).sort((x, y) => y[1] - x[1]).map(([c, v]) => ({ categoria: c, valor: +v.toFixed(2), pct: tg ? Math.round(100 * v / tg) : 0 })),
    mes_anterior_gastos: +gAnt.toFixed(2), lancamentos: doMes.length,
    maiores: gastos.sort((x, y) => y.valor - x.valor).slice(0, 5).map(x => ({ descricao: x.descricao, valor: x.valor, data: x.data, categoria: x.categoria })) };
}
async function financa_listar({ mes, categoria: cat, limite = 30 } = {}) {
  const m = mesDe(mes);
  return { mes: m, lancamentos: fin().lancamentos.filter(x => x.data.startsWith(m) && (!cat || norm(x.categoria) === norm(cat))).sort((a, b) => b.t - a.t).slice(0, Math.min(200, limite)).map(x => ({ id: x.id, tipo: x.tipo, valor: x.valor, descricao: x.descricao, categoria: x.categoria, data: x.data })) };
}

/* ======================= HÁBITOS ======================= */
const H = () => (cfg().habitos ||= []);
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
function achaHab(a = {}) { const n = norm(a.nome || a.habito || ''); return H().find(h => h.id === a.id) || H().find(h => norm(h.nome) === n) || (n ? H().find(h => norm(h.nome).includes(n) || n.includes(norm(h.nome))) : null); }
function semana(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }   // segunda-feira
function progresso(h, agora = new Date()) {
  const reg = h.registro || {}, hoje = diaLocal(agora);
  const feitoHoje = (reg[hoje] || 0) >= (h.por_dia || 1);
  const ini = semana(agora); let naSemana = 0;
  for (let i = 0; i < 7; i++) { const d = new Date(ini); d.setDate(d.getDate() + i); if ((reg[diaLocal(d)] || 0) >= (h.por_dia || 1)) naSemana++; }
  // sequência: dias seguidos (diário) ou semanas seguidas batendo a meta (semanal)
  let seq = 0;
  if (h.frequencia === 'semanal') {
    for (let w = 0; w < 52; w++) { const s = new Date(ini); s.setDate(s.getDate() - 7 * w); let n = 0; for (let i = 0; i < 7; i++) { const d = new Date(s); d.setDate(d.getDate() + i); if ((reg[diaLocal(d)] || 0) >= (h.por_dia || 1)) n++; } if (n >= (h.vezes_por_semana || 1)) seq++; else if (w > 0) break; }
  } else {
    const d = new Date(agora); if (!feitoHoje) d.setDate(d.getDate() - 1);
    while ((reg[diaLocal(d)] || 0) >= (h.por_dia || 1) && seq < 3650) { seq++; d.setDate(d.getDate() - 1); }
  }
  const hojeConta = h.frequencia === 'semanal' ? true : (!h.dias || !h.dias.length || h.dias.includes(DIAS[agora.getDay()]));
  return { feito_hoje: feitoHoje, vezes_hoje: reg[hoje] || 0, na_semana: naSemana, meta_semana: h.frequencia === 'semanal' ? (h.vezes_por_semana || 1) : (h.dias && h.dias.length ? h.dias.length : 7), sequencia: seq, hoje_conta: hojeConta };
}
const pubHab = h => ({ id: h.id, nome: h.nome, frequencia: h.frequencia, vezes_por_semana: h.vezes_por_semana, por_dia: h.por_dia || 1, horarios: h.horarios, dias: h.dias, ...progresso(h) });
async function habito_criar({ nome, frequencia = 'diario', vezes_por_semana, por_dia = 1, horarios = [], dias = [] } = {}) {
  nome = String(nome || '').trim().slice(0, 60); if (!nome) throw new Error('Qual hábito?');
  if (achaHab({ nome })) throw new Error('Já existe um hábito com esse nome.');
  if (H().length >= 20) throw new Error('Já tenho 20 hábitos; apague algum antes.');
  const hs = (Array.isArray(horarios) ? horarios : String(horarios).split(/[,;e ]+/)).map(x => String(x).trim().replace(/^(\d{1,2})h?$/, '$1:00').replace(/^(\d):/, '0$1:')).filter(x => /^\d{2}:\d{2}$/.test(x)).slice(0, 6);
  const ds = (Array.isArray(dias) ? dias : String(dias).split(/[,; ]+/)).map(x => norm(x).slice(0, 3)).filter(x => DIAS.includes(x));
  const h = { id: id(), nome, frequencia: frequencia === 'semanal' ? 'semanal' : 'diario', vezes_por_semana: frequencia === 'semanal' ? Math.max(1, Math.min(7, +vezes_por_semana || 3)) : undefined, por_dia: Math.max(1, Math.min(20, +por_dia || 1)), horarios: hs, dias: ds, registro: {}, criado: new Date().toISOString(), avisados: {} };
  H().push(h); tools.saveConfig();
  return pubHab(h);
}
async function habito_marcar({ id: i, nome, desfazer = false, data } = {}) {
  const h = achaHab({ id: i, nome }); if (!h) throw new Error('Não achei esse hábito.');
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(data || '') ? data : diaLocal();
  h.registro ||= {}; h.registro[dia] = Math.max(0, (h.registro[dia] || 0) + (desfazer ? -1 : 1)); if (!h.registro[dia]) delete h.registro[dia];
  tools.saveConfig(); return pubHab(h);
}
async function habitos_ver() { return { habitos: H().map(pubHab) }; }
async function habito_apagar({ id: i, nome } = {}) { const h = achaHab({ id: i, nome }); if (!h) throw new Error('Não achei esse hábito.'); cfg().habitos = H().filter(x => x !== h); tools.saveConfig(); return { apagado: h.nome }; }
// cutucadas: no horário do hábito, se ainda não foi feito (e se for dia dele / a meta da semana ainda não bateu)
function habitosDevidos(agora = new Date()) {
  const hm = `${pad(agora.getHours())}:${pad(agora.getMinutes())}`, hoje = diaLocal(agora), out = [];
  for (const h of H()) {
    const p = progresso(h, agora);
    if (p.feito_hoje || !p.hoje_conta) continue;
    if (h.frequencia === 'semanal' && p.na_semana >= (h.vezes_por_semana || 1)) continue;
    for (const t of h.horarios || []) {
      if (t > hm) continue;
      const k = hoje + ' ' + t; h.avisados ||= {};
      if (h.avisados[k]) continue;
      const [hh, mm] = t.split(':').map(Number); const quando = new Date(agora); quando.setHours(hh, mm, 0, 0);
      if (agora - quando > 30 * 60000) { h.avisados[k] = 1; continue; }   // NOVA estava fechada: não cutuca horas depois
      h.avisados[k] = 1; out.push({ h, t });
    }
    for (const k of Object.keys(h.avisados || {})) if (k.slice(0, 10) < diaLocal(new Date(agora - 3 * 864e5))) delete h.avisados[k];
  }
  if (out.length) tools.saveConfig();
  return out;
}

/* ======================= AGENDA (iCal) ======================= */
let cacheIcs = { url: '', t: 0, eventos: [] };
function desdobra(txt) { return String(txt).replace(/\r?\n[ \t]/g, ''); }
function parseData(v, params = '') {
  const m = String(v).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/); if (!m) return null;
  if (!m[4]) return { d: new Date(+m[1], +m[2] - 1, +m[3]), diaTodo: true };
  if (m[7]) return { d: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))) };
  const tz = (params.match(/TZID=([^;:]+)/) || [])[1];
  if (tz && tz !== Intl.DateTimeFormat().resolvedOptions().timeZone) {
    // hora "de parede" de outro fuso → converte pelo deslocamento daquele fuso
    try { const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(guess)).reduce((o, p) => (o[p.type] = p.value, o), {});
      const off = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - guess;
      return { d: new Date(guess - off) }; } catch (_) {}
  }
  return { d: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) };
}
function parseIcs(txt, de, ate) {
  const out = [], blocos = desdobra(txt).split(/BEGIN:VEVENT/).slice(1);
  const unesc = s => String(s || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  for (const b of blocos) {
    const corpo = b.split(/END:VEVENT/)[0]; const P = {};
    for (const linha of corpo.split(/\r?\n/)) { const m = linha.match(/^([A-Z-]+)((?:;[^:]*)?):(.*)$/); if (m && !(m[1] in P)) P[m[1]] = { p: m[2], v: m[3] }; else if (m && m[1] === 'EXDATE') (P.EXDATES ||= []).push(m[3]); }
    if (!P.DTSTART || /CANCELLED/i.test((P.STATUS || {}).v || '')) continue;
    const ini = parseData(P.DTSTART.v, P.DTSTART.p); if (!ini) continue;
    const fim = P.DTEND ? parseData(P.DTEND.v, P.DTEND.p) : null;
    const dur = fim ? fim.d - ini.d : (ini.diaTodo ? 864e5 : 3600e3);
    const ev = { titulo: unesc((P.SUMMARY || {}).v) || '(sem título)', local: unesc((P.LOCATION || {}).v) || undefined, dia_todo: !!ini.diaTodo };
    const exd = new Set((P.EXDATES || []).flatMap(x => x.split(',')).map(x => { const r = parseData(x.trim()); return r ? r.d.getTime() : 0; }));
    const add = d => { if (exd.has(d.getTime())) return; const f = new Date(d.getTime() + dur); if (f > de && d < ate) out.push({ ...ev, inicio: d.toISOString(), fim: f.toISOString() }); };
    const rr = P.RRULE && P.RRULE.v;
    if (!rr) { add(ini.d); continue; }
    const R = Object.fromEntries(rr.split(';').map(kv => kv.split('=')));
    const intv = Math.max(1, +R.INTERVAL || 1), count = +R.COUNT || 0, until = R.UNTIL ? (parseData(R.UNTIL) || {}).d : null;
    const byday = R.BYDAY ? R.BYDAY.split(',').map(x => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(x.slice(-2))) : null;
    let n = 0; const d = new Date(ini.d);
    for (let it = 0; it < 2000; it++) {
      if (until && d > until) break; if (count && n >= count) break; if (d > ate) break;
      if (R.FREQ === 'WEEKLY' && byday) {
        const s = new Date(d); s.setDate(s.getDate() - s.getDay());   // domingo da semana
        for (const wd of byday.sort()) { const x = new Date(s); x.setDate(x.getDate() + wd); x.setHours(ini.d.getHours(), ini.d.getMinutes(), 0, 0); if (x < ini.d) continue; if (until && x > until) break; if (count && n >= count) break; n++; add(x); }
        d.setDate(d.getDate() + 7 * intv); continue;
      }
      n++; add(new Date(d));
      if (R.FREQ === 'DAILY') d.setDate(d.getDate() + intv); else if (R.FREQ === 'WEEKLY') d.setDate(d.getDate() + 7 * intv);
      else if (R.FREQ === 'MONTHLY') d.setMonth(d.getMonth() + intv); else if (R.FREQ === 'YEARLY') d.setFullYear(d.getFullYear() + intv); else break;
    }
  }
  return out.sort((a, b) => a.inicio.localeCompare(b.inicio));
}
async function baixarIcs(forcar) {
  const url = cfg().agendaIcal; if (!url) throw new Error('A agenda ainda não está ligada. Peça: "ligar minha agenda do Google" e cole o endereço secreto iCal.');
  if (!forcar && cacheIcs.url === url && Date.now() - cacheIcs.t < 10 * 60000) return cacheIcs.txt;
  let r; try { r = await fetch(url, { headers: { 'user-agent': 'NOVA' }, signal: AbortSignal.timeout(15000) }); } catch (_) { throw new Error('não consegui acessar a agenda agora (sem internet?).'); }
  if (!r.ok) throw new Error(`A agenda não respondeu (HTTP ${r.status}). O endereço secreto pode ter sido trocado.`);
  const txt = await r.text(); if (!/BEGIN:VCALENDAR/.test(txt)) throw new Error('Esse endereço não é de uma agenda iCal.');
  cacheIcs = { url, t: Date.now(), txt }; return txt;
}
async function agenda_configurar({ url } = {}) {
  const u = String(url || '').trim().replace(/^webcal:/i, 'https:');
  if (!u) { delete cfg().agendaIcal; tools.saveConfig(); return { desligada: true }; }
  if (!/^https:\/\/[^\s]+$/i.test(u)) throw new Error('Cole o "Endereço secreto no formato iCal" (começa com https://).');
  cfg().agendaIcal = u; cacheIcs = { url: '', t: 0 };
  try { const txt = await baixarIcs(true); const ev = parseIcs(txt, new Date(), new Date(Date.now() + 7 * 864e5)); tools.saveConfig(); return { ligada: true, proximos_7_dias: ev.length }; }
  catch (e) { delete cfg().agendaIcal; throw e; }
}
function janelaDia(dia) {
  const n = norm(dia), d = new Date(); d.setHours(0, 0, 0, 0);
  if (/amanha/.test(n)) d.setDate(d.getDate() + 1);
  else if (/depois de amanha/.test(n)) d.setDate(d.getDate() + 2);
  else { const m = String(dia || '').match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/); if (m) { d.setFullYear(+(m[3] || d.getFullYear()), +m[2] - 1, +m[1]); } else { const w = DIAS.findIndex(x => n.startsWith(x)); if (w >= 0) { let k = (w - d.getDay() + 7) % 7; d.setDate(d.getDate() + k); } } }
  return d;
}
async function agenda_eventos({ dia = 'hoje', dias = 1 } = {}) {
  const ini = janelaDia(dia), fim = new Date(ini); fim.setDate(fim.getDate() + Math.max(1, Math.min(31, +dias || 1)));
  const ev = parseIcs(await baixarIcs(), ini, fim);
  const hh = s => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return { de: diaLocal(ini), dias: +dias || 1, eventos: ev.map(e => ({ titulo: e.titulo, quando: e.dia_todo ? 'dia todo ' + new Date(e.inicio).toLocaleDateString('pt-BR') : new Date(e.inicio).toLocaleDateString('pt-BR') + ' ' + hh(e.inicio) + '–' + hh(e.fim), local: e.local, inicio: e.inicio })) };
}
// avisos 15 min antes (chamado a cada minuto pelo main)
const avisadosAgenda = new Set();
async function agendaProximos(agora = new Date()) {
  if (!cfg().agendaIcal) return [];
  let ev; try { ev = parseIcs(await baixarIcs(), agora, new Date(agora.getTime() + 16 * 60000)); } catch (_) { return []; }
  const out = [];
  for (const e of ev) { if (e.dia_todo) continue; const k = e.titulo + e.inicio; const falta = new Date(e.inicio) - agora; if (falta < 0 || falta > 15.5 * 60000 || avisadosAgenda.has(k)) continue; avisadosAgenda.add(k); out.push({ ...e, minutos: Math.max(0, Math.round(falta / 60000)) }); }
  return out;
}

/* ======================= relógio (cutucadas e avisos) ======================= */
let hooks = { hud: null, telegram: null };
let timer = null;
function setHooks(h) { hooks = { ...hooks, ...h }; }
async function tick(agora = new Date()) {
  for (const { h } of habitosDevidos(agora)) {
    const t = `Hora de: ${h.nome}.`;
    tools.pushEvent('habito', t, { habito: h.id });
    try { hooks.hud && hooks.hud({ id: 'hab-' + h.id + '-' + diaLocal(agora), tipo: 'lembrete', texto: '🔁 ' + t + (progresso(h, agora).sequencia ? ` Sequência: ${progresso(h, agora).sequencia}.` : ''), quando: 'HÁBITO', semAdiar: false, acoes: [{ rotulo: '✓ Feito', cmd: 'habito_feito', dados: { id: h.id } }] }); } catch (_) {}
  }
  for (const e of await agendaProximos(agora)) {
    const t = `Em ${e.minutos} minuto${e.minutos === 1 ? '' : 's'}: ${e.titulo}${e.local ? ' (' + e.local + ')' : ''}.`;
    tools.pushEvent('agenda', t);
    try { hooks.hud && hooks.hud({ id: 'ag-' + e.inicio + e.titulo.slice(0, 20), tipo: 'lembrete', texto: '📅 ' + t, quando: 'AGENDA · ' + new Date(e.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), semAdiar: true }); } catch (_) {}
    try { hooks.telegram && hooks.telegram('📅 ' + t); } catch (_) {}
  }
}
function start() { if (!timer) timer = setInterval(() => tick().catch(() => {}), 60000); }
function stop() { clearInterval(timer); timer = null; }

const TOOLS = { financa_lancar, financa_apagar, financa_resumo, financa_listar, habito_criar, habito_marcar, habitos_ver, habito_apagar, agenda_configurar, agenda_eventos };
module.exports = { TOOLS, start, stop, setHooks, setBase, financas: { ler: () => fin(), gravar: d => gravar(FIN, d) }, _t: { parseIcs, categoria, progresso, habitosDevidos, tick, diaLocal } };
