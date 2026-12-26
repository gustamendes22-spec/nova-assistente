// NOVA — AGENDA própria: compromissos com horário (e repetição), prazos com etapas e um monitor que avisa quando chegar perto.
// Tudo local (<userData>/pessoal/agenda.json, gravação segura com .bak). O Google Agenda (iCal, src/vida.js) continua
// sendo só leitura e aparece junto na tela, sem duplicar: os avisos dele seguem sendo os do vida.js; aqui avisamos só o que é daqui.
// Avisos: compromisso → X min antes (padrão 30, 10 e na hora); prazo → 7, 3, 1 dia antes e no dia (09:00), 2 h antes se tiver hora,
// e todo dia enquanto estiver atrasado (até 14 dias). O que já foi avisado é guardado em disco (reiniciar o PC não repete).
const tools = require('./tools');
const B = require('./pessoal-base');

const ARQ = 'agenda';
const CATEGORIAS = ['trabalho', 'pessoal', 'saude', 'estudo', 'financeiro', 'casa', 'outro'];
const PRIORIDADES = ['baixa', 'normal', 'alta'];
const REPETE = ['nenhum', 'diario', 'dias_uteis', 'semanal', 'mensal', 'anual'];
const PADRAO = { avisos_min: [30, 10, 0], prazo_dias: [7, 3, 1, 0], hora_aviso: '09:00', prazo_horas_antes: 2, telegram: true, expediente: ['08:00', '18:00'] };
const DIAS_NOME = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const DIAS_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const GRACA_MS = 15 * 60000;          // se o PC estava desligado na hora do aviso, ainda avisa até 15 min depois do horário do aviso
const MAX_ATRASO_DIAS = 14;

let hooks = { hud: null, telegram: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

/* ======================= dados ======================= */
const dados = () => {
  const d = B.ler(ARQ, { compromissos: [], prazos: [], config: {}, alertados: {} });
  if (!Array.isArray(d.compromissos)) d.compromissos = []; if (!Array.isArray(d.prazos)) d.prazos = [];
  d.config ||= {}; d.alertados ||= {}; return d;
};
const salvar = d => B.gravar(ARQ, d);
const cfgDe = d => ({ ...PADRAO, ...(d.config || {}) });
const pad = B.pad;
const hhmm = ms => { const x = new Date(ms); return `${pad(x.getHours())}:${pad(x.getMinutes())}`; };
const br = s => (s ? String(s).split('-').reverse().join('/') : '');
const emMin = h => { const m = String(h || '').match(/^(\d{1,2}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : null; };
const deMin = n => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const ms = (data, hora) => { const [a, m, d] = data.split('-').map(Number); const [h, mi] = (hora || '00:00').split(':').map(Number); return new Date(a, m - 1, d, h, mi, 0, 0).getTime(); };
const diaSemana = s => B.doDia(s).getDay();
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

/* ======================= datas e horas em português ======================= */
// 'hoje', 'amanhã', 'depois de amanhã', 'segunda', 'dia 15', '15/03', '15/03/2027', '2027-03-15', 'em 3 dias', 'daqui a 2 semanas' → AAAA-MM-DD (ou null)
function lerData(entrada, agora = new Date()) {
  if (entrada == null || entrada === '') return null;
  const s = B.norm(entrada).replace(/[.,!?]+$/g, '');
  const hoje = B.dia(agora);
  if (B.ehData(s)) return s;
  let m;
  if (/^hoje$/.test(s)) return hoje;
  if (/^depois de amanha$/.test(s)) return B.somaDias(hoje, 2);
  if (/^amanha$/.test(s)) return B.somaDias(hoje, 1);
  if ((m = s.match(/^(?:em|daqui a|daqui)\s+(\d{1,3})\s+(dia|dias|semana|semanas|mes|meses)$/))) {
    const n = +m[1]; return /^dia/.test(m[2]) ? B.somaDias(hoje, n) : /^semana/.test(m[2]) ? B.somaDias(hoje, 7 * n) : B.somaMeses(hoje, n);
  }
  if ((m = s.match(/^(?:proxim[ao]\s+|na\s+|no\s+|neste\s+|nesta\s+)?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira| feira)?$/))) {
    const alvo = DIAS_NOME.indexOf(m[1]); let k = (alvo - agora.getDay() + 7) % 7; if (k === 0) k = 7; return B.somaDias(hoje, k);   // "segunda" = a próxima segunda
  }
  if ((m = s.match(/^(?:dia\s+)?(\d{1,2})(?:\s*(?:\/|-|de)\s*(\d{1,2}|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s*(?:\/|-|de)\s*(\d{2,4}))?)?$/))) {
    const dia = +m[1]; if (dia < 1 || dia > 31) return null;
    const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    const ano0 = agora.getFullYear();
    let mes = m[2] == null ? null : (/^\d+$/.test(m[2]) ? +m[2] - 1 : MESES.indexOf(m[2])), ano = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : null;
    if (mes != null && (mes < 0 || mes > 11)) return null;
    const ok = (a, me, d) => { const x = new Date(a, me, d, 12); return x.getMonth() === me && x.getDate() === d ? B.dia(x) : null; };
    if (mes == null) {   // só "dia 15": o próximo dia 15 (este mês se ainda não passou)
      for (let k = 0; k < 14; k++) { const x = new Date(ano0, agora.getMonth() + k, 1); const r = ok(x.getFullYear(), x.getMonth(), dia); if (r && r >= hoje) return r; }
      return null;
    }
    if (ano == null) { let r = ok(ano0, mes, dia); if (r && r < hoje) r = ok(ano0 + 1, mes, dia); return r; }
    return ok(ano, mes, dia);
  }
  return null;
}
// '15:30', '15h', '15h30', '9', '3 da tarde', 'meio-dia', 'meia noite' → HH:MM (ou null)
function lerHora(entrada) {
  if (entrada == null || entrada === '') return null;
  const s = B.norm(entrada).replace(/[.,!?]+$/g, '');
  if (/^meio[- ]?dia$/.test(s)) return '12:00';
  if (/^meia[- ]?noite$/.test(s)) return '00:00';
  const m = s.match(/^(?:as\s+)?(\d{1,2})(?:\s*(?::|h|horas?)\s*(\d{2})?)?\s*(?:h|horas?)?\s*(?:da\s+(manha|tarde|noite|madrugada))?$/);
  if (!m) return null;
  let h = +m[1]; const mi = m[2] == null ? 0 : +m[2];
  if (m[3] && /tarde|noite/.test(m[3]) && h < 12) h += 12;
  if (m[3] === 'manha' && h === 12) h = 0;
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}
const listaMin = v => [...new Set((Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,; ]+/)).filter(x => x !== '').map(x => Math.round(+x)).filter(x => x >= 0 && x <= 10080))].sort((a, b) => b - a);
const listaDiasPrazo = v => [...new Set((Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,; ]+/)).filter(x => x !== '').map(x => Math.round(+x)).filter(x => x >= 0 && x <= 365))].sort((a, b) => b - a);

/* ======================= compromissos: ocorrências ======================= */
function bate(c, dataStr) {
  const base = c.data; if (dataStr < base) return false;
  if (c.repetir_ate && dataStr > c.repetir_ate) return false;
  const rep = c.repetir || 'nenhum';
  if (rep === 'nenhum') return dataStr === base;
  const dw = diaSemana(dataStr);
  if (rep === 'diario') return true;
  if (rep === 'dias_uteis') return dw >= 1 && dw <= 5;
  if (rep === 'semanal') return (Array.isArray(c.dias_semana) && c.dias_semana.length ? c.dias_semana : [diaSemana(base)]).includes(dw);
  const [ab, mb, db] = base.split('-').map(Number), [a, m, d] = dataStr.split('-').map(Number);
  if (rep === 'anual') return m === mb && (d === db || (db === 29 && mb === 2 && d === 28 && new Date(a, 2, 0).getDate() === 28));
  if (rep === 'mensal') { const ultimo = new Date(a, m, 0).getDate(); return d === Math.min(db, ultimo); }
  return false;
}
// ocorrências do compromisso entre duas datas (inclusive). Cancelamentos de um dia só ficam em c.excecoes[data].
function ocorrencias(c, de, ate, incluirCancelados = false) {
  const out = []; if (!c || !c.data) return out;
  const rep = c.repetir || 'nenhum';
  const mk = data => {
    const ex = (c.excecoes || {})[data];
    if (ex === 'cancelado' && !incluirCancelados) return null;
    const dia_todo = !!c.dia_todo || !c.hora;
    return { id: c.id, chave: c.id + '@' + data, origem: 'local', titulo: c.titulo, data, hora: dia_todo ? '' : c.hora, hora_fim: dia_todo ? '' : (c.hora_fim || ''), dia_todo,
      local: c.local || '', notas: c.notas || '', categoria: c.categoria || 'outro', repete: rep !== 'nenhum', repetir: rep, desde: c.data, dias_semana: c.dias_semana || [], repetir_ate: c.repetir_ate || '', avisar_min: c.avisar_min != null ? listaMin(c.avisar_min) : null, feito: ex === 'feito', cancelado: ex === 'cancelado',
      inicio: dia_todo ? null : ms(data, c.hora), fim: dia_todo ? null : ms(data, c.hora_fim || c.hora) };
  };
  if (rep === 'nenhum') { if (c.data >= de && c.data <= ate) { const o = mk(c.data); if (o) out.push(o); } return out; }
  let d = c.data > de ? c.data : de; const fim = c.repetir_ate && c.repetir_ate < ate ? c.repetir_ate : ate;
  for (let i = 0; i < 800 && d <= fim; i++, d = B.somaDias(d, 1)) if (bate(c, d)) { const o = mk(d); if (o) out.push(o); }
  return out;
}
const ordena = (a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : (a.dia_todo ? 0 : 1) - (b.dia_todo ? 0 : 1) || String(a.hora).localeCompare(String(b.hora)) || String(a.titulo).localeCompare(String(b.titulo)));
function todasOcorrencias(d, de, ate) { return d.compromissos.flatMap(c => ocorrencias(c, de, ate)).sort(ordena); }
function conflitos(d, o, ignorarId) {
  if (o.dia_todo) return [];
  const ini = o.inicio, fim = o.fim > o.inicio ? o.fim : o.inicio + 1;
  return todasOcorrencias(d, o.data, o.data).filter(x => x.id !== ignorarId && !x.dia_todo && !x.feito).filter(x => ini < (x.fim > x.inicio ? x.fim : x.inicio + 1) && x.inicio < fim)
    .map(x => ({ id: x.id, titulo: x.titulo, hora: x.hora, hora_fim: x.hora_fim }));
}

/* ======================= prazos ======================= */
const etapasDe = p => (Array.isArray(p.etapas) ? p.etapas : []);
function progresso(p) { const e = etapasDe(p), f = e.filter(x => x.feito).length; return { total: e.length, feitas: f, pct: e.length ? Math.round(100 * f / e.length) : (p.status === 'concluido' ? 100 : 0) }; }
function situacaoPrazo(p, agora = new Date()) {
  if (p.status === 'concluido') return { situacao: 'concluido', dias_restantes: null };
  const hoje = B.dia(agora), dias = B.diasEntre(hoje, p.data);
  let atrasado = dias < 0;
  if (!atrasado && dias === 0 && p.hora && agora.getTime() > ms(p.data, p.hora)) atrasado = true;
  return { situacao: atrasado ? 'atrasado' : dias === 0 ? 'hoje' : dias <= 3 ? 'urgente' : dias <= 7 ? 'semana' : 'folga', dias_restantes: dias };
}
const resumoPrazo = (p, agora) => ({ id: p.id, titulo: p.titulo, descricao: p.descricao || '', data: p.data, hora: p.hora || '', categoria: p.categoria || 'outro', prioridade: p.prioridade || 'normal', status: p.status || 'aberto',
  etapas: etapasDe(p).map(e => ({ id: e.id, texto: e.texto, feito: !!e.feito })), progresso: progresso(p), avisos_dias: p.avisos_dias != null ? listaDiasPrazo(p.avisos_dias) : null, concluido_em: p.concluido_em || '', ...situacaoPrazo(p, agora) });
const ORDEM_SIT = { atrasado: 0, hoje: 1, urgente: 2, semana: 3, folga: 4, concluido: 5 };
const ordenaPrazos = (a, b) => (ORDEM_SIT[a.situacao] - ORDEM_SIT[b.situacao]) || (a.data < b.data ? -1 : a.data > b.data ? 1 : 0) || (PRIORIDADES.indexOf(b.prioridade) - PRIORIDADES.indexOf(a.prioridade));

/* ======================= avisos (o monitor) ======================= */
// devolve os avisos que devem ser dados agora e os marca em d.alertados (quem chama grava). Puro: não fala nada.
function avisosDevidos(d, agora = new Date()) {
  const C = cfgDe(d), t = agora.getTime(), out = [], marca = k => { d.alertados[k] = agora.toISOString(); };
  const jaFoi = k => k in d.alertados;
  const hoje = B.dia(agora), amanha = B.somaDias(hoje, 1);
  // ---- compromissos de hoje e de amanhã de madrugada (aviso de 24 h não existe; só até 7 dias com hora ainda não chegou) ----
  for (const o of todasOcorrencias(d, hoje, B.somaDias(hoje, 1))) {
    if (o.feito) continue;
    if (o.dia_todo) {
      if (o.data !== hoje) continue;
      const k = `c:${o.chave}:dia`;
      if (t >= ms(hoje, C.hora_aviso) && !jaFoi(k)) { marca(k); out.push({ tipo: 'compromisso', chave: k, titulo: o.titulo, texto: `Hoje: ${o.titulo}${o.local ? ' (' + o.local + ')' : ''}.`, quando: 'AGENDA · hoje', item: o }); }
      continue;
    }
    if (t > o.inicio + GRACA_MS) continue;   // já começou há muito tempo
    const c = d.compromissos.find(x => x.id === o.id);
    const avisos = listaMin(c && c.avisar_min != null ? c.avisar_min : C.avisos_min);
    const chaveM = m => `c:${o.chave}:${m}`;
    const novos = avisos.filter(m => t >= o.inicio - m * 60000 && !jaFoi(chaveM(m)));   // avisos cuja hora já chegou e ainda não foram dados
    if (!novos.length) continue;
    const m = Math.min(...novos);                                                          // PC dormindo? marca todos e fala só o mais próximo
    for (const x of novos) marca(chaveM(x));
    if (t - (o.inicio - m * 60000) > GRACA_MS) continue;                                   // passou tempo demais: não vale falar
    const falta = Math.round((o.inicio - t) / 60000), onde = o.local ? ' (' + o.local + ')' : '';
    out.push({ tipo: 'compromisso', chave: chaveM(m), titulo: o.titulo, minutos: Math.max(0, falta),
      texto: falta <= 0 ? `Começou: ${o.titulo}${onde}.` : `Em ${plural(falta, 'minuto', 'minutos')}: ${o.titulo}${onde}, às ${o.hora}.`, quando: `AGENDA · ${o.hora}`, item: o });
  }
  // ---- prazos ----
  for (const p of d.prazos) {
    if (p.status === 'concluido') continue;
    const sit = situacaoPrazo(p, agora), pr = progresso(p);
    const etapas = pr.total ? ` ${pr.feitas} de ${pr.total} etapas feitas.` : '';
    const alvoDia = ms(hoje, C.hora_aviso);
    const dias = B.diasEntre(hoje, p.data);
    if (sit.situacao === 'atrasado') {
      const atraso = Math.max(0, -dias);
      if (atraso > MAX_ATRASO_DIAS) continue;
      const k = `p:${p.id}:atraso:${hoje}`;
      if (t >= alvoDia && !jaFoi(k)) { marca(k); out.push({ tipo: 'prazo', chave: k, titulo: p.titulo, texto: `Prazo vencido${atraso ? ` há ${plural(atraso, 'dia', 'dias')}` : ' hoje'}: ${p.titulo}.${etapas}`, quando: 'PRAZO · ATRASADO', item: resumoPrazo(p, agora), urgente: true }); }
      continue;
    }
    // aviso de horas antes (prazo com hora marcada)
    if (p.hora && dias === 0 && C.prazo_horas_antes > 0) {
      const alvo = ms(p.data, p.hora) - C.prazo_horas_antes * 3600000, k = `p:${p.id}:h${C.prazo_horas_antes}:${p.data}`;
      if (t >= alvo && !jaFoi(k)) { marca(k); const falta = Math.max(1, Math.round((ms(p.data, p.hora) - t) / 60000)); out.push({ tipo: 'prazo', chave: k, titulo: p.titulo, texto: `O prazo vence hoje às ${p.hora} (${falta >= 90 ? 'em ' + Math.round(falta / 60) + ' horas' : 'em ' + plural(falta, 'minuto', 'minutos')}): ${p.titulo}.${etapas}`, quando: 'PRAZO · ' + p.hora, item: resumoPrazo(p, agora), urgente: true }); }
    }
    // aviso por dias restantes (09:00 do dia): marca todos os já vencidos e fala só o mais próximo
    const candidatos = listaDiasPrazo(p.avisos_dias != null ? p.avisos_dias : C.prazo_dias).filter(n => n >= dias);   // n >= dias: o dia do aviso já chegou
    const novos = candidatos.filter(n => !jaFoi(`p:${p.id}:d${n}`));
    if (!novos.length) continue;
    const n = Math.min(...novos), alvo = ms(B.somaDias(p.data, -n), C.hora_aviso);
    if (t < alvo) continue;
    for (const x of novos) if (ms(B.somaDias(p.data, -x), C.hora_aviso) <= t) marca(`p:${p.id}:d${x}`);
    const txt = dias === 0 ? `O prazo vence hoje${p.hora ? ' às ' + p.hora : ''}: ${p.titulo}.` : dias === 1 ? `O prazo vence amanhã: ${p.titulo}.` : `Faltam ${dias} dias para o prazo: ${p.titulo}, em ${br(p.data)}.`;
    out.push({ tipo: 'prazo', chave: `p:${p.id}:d${n}`, titulo: p.titulo, texto: txt + etapas, quando: dias <= 1 ? 'PRAZO · ' + (dias === 0 ? 'HOJE' : 'AMANHÃ') : `PRAZO · ${dias} DIAS`, item: resumoPrazo(p, agora), urgente: dias <= 1 });
  }
  // limpa avisos com mais de 45 dias
  const corte = t - 45 * 864e5; for (const k of Object.keys(d.alertados)) { const x = Date.parse(d.alertados[k]); if (x && x < corte) delete d.alertados[k]; }
  return out;
}
// prazo recém-criado/mudado: os avisos cuja hora já passou ficam como "dados" (senão avisaria na hora, logo depois de você anotar)
function preMarcar(d, p, agora = new Date()) {
  const C = cfgDe(d), t = agora.getTime(), marca = k => { d.alertados[k] = agora.toISOString(); };
  for (const n of listaDiasPrazo(p.avisos_dias != null ? p.avisos_dias : C.prazo_dias)) if (ms(B.somaDias(p.data, -n), C.hora_aviso) <= t) marca(`p:${p.id}:d${n}`);
  if (p.hora && C.prazo_horas_antes > 0 && ms(p.data, p.hora) - C.prazo_horas_antes * 3600000 <= t) marca(`p:${p.id}:h${C.prazo_horas_antes}:${p.data}`);
}
function dispara(a) {
  try { tools.pushEvent('agenda', a.texto); } catch (_) {}                       // o cérebro fala (voz) quando está aberto
  B.popup(hooks, { id: 'agd-' + a.chave, tipo: 'lembrete', texto: (a.tipo === 'prazo' ? '⏳ ' : '📅 ') + a.texto, quando: a.quando, semAdiar: true, acoes: [] });
  try { if (hooks.telegram && cfgDe(dados()).telegram) hooks.telegram((a.tipo === 'prazo' ? '📅 ⏳ ' : '📅 ') + a.texto); } catch (_) {}
}
async function tick(agora = new Date()) {
  const d = dados(), antes = JSON.stringify(d.alertados), av = avisosDevidos(d, agora);
  if (JSON.stringify(d.alertados) !== antes) salvar(d);
  for (const a of av) dispara(a);
  return av;
}
let timer = null;
function start() { if (!timer) { timer = setInterval(() => tick().catch(() => {}), 30000); setTimeout(() => tick().catch(() => {}), 8000); } }
function stop() { clearInterval(timer); timer = null; }

/* ======================= compromissos: ferramentas ======================= */
const resumoC = c => ({ id: c.id, titulo: c.titulo, data: c.data, hora: c.hora || '', hora_fim: c.hora_fim || '', dia_todo: !!c.dia_todo || !c.hora, local: c.local || '', notas: c.notas || '', categoria: c.categoria || 'outro',
  repetir: c.repetir || 'nenhum', dias_semana: c.dias_semana || [], repetir_ate: c.repetir_ate || '', avisar_min: c.avisar_min != null ? listaMin(c.avisar_min) : null });
function acharC(d, ref) {
  const q = String(ref == null ? '' : ref).trim(); if (!q) throw new Error('Qual compromisso? Diga o título ou o id.');
  const porId = d.compromissos.find(c => c.id === q); if (porId) return porId;
  const l = d.compromissos.filter(c => B.casa(c.titulo + ' ' + (c.local || ''), q));
  if (l.length === 1) return l[0];
  if (!l.length) throw new Error(`Não achei compromisso "${q}".`);
  const futuros = l.filter(c => c.repetir !== 'nenhum' || c.data >= B.dia()); if (futuros.length === 1) return futuros[0];
  throw new Error(`Achei ${l.length} compromissos parecidos (${l.slice(0, 5).map(c => `${c.titulo} ${br(c.data)}${c.hora ? ' ' + c.hora : ''}`).join('; ')}). Diga qual (título e data).`);
}
function montaC(a, base) {
  const c = { ...(base || {}) };
  if (a.titulo != null) { c.titulo = B.txt(a.titulo, 160); if (!c.titulo) throw new Error('Dê um título ao compromisso.'); }
  if (a.data != null) { const dt = lerData(a.data); if (!dt) throw new Error(`Não entendi a data "${a.data}". Use AAAA-MM-DD, "amanhã", "sexta" ou "15/03".`); c.data = dt; }
  if (a.hora !== undefined) { if (a.hora === '' || a.hora === null) { c.hora = ''; c.hora_fim = ''; c.dia_todo = true; } else { const h = lerHora(a.hora); if (!h) throw new Error(`Não entendi a hora "${a.hora}". Use 15:30 ou "15h".`); c.hora = h; c.dia_todo = false; } }
  if (a.dia_todo === true) { c.dia_todo = true; c.hora = ''; c.hora_fim = ''; } else if (a.dia_todo === false && !c.hora) throw new Error('Diga o horário do compromisso.');
  if (c.hora) {
    if (a.hora_fim !== undefined && a.hora_fim !== '') { const f = lerHora(a.hora_fim); if (!f) throw new Error(`Não entendi o horário de fim "${a.hora_fim}".`); c.hora_fim = f; }
    else if (a.duracao_min != null && +a.duracao_min > 0) c.hora_fim = deMin(Math.min(23 * 60 + 59, emMin(c.hora) + Math.round(+a.duracao_min)));
    else if (a.hora !== undefined && a.hora_fim === undefined && base && base.hora && base.hora_fim && emMin(base.hora_fim) > emMin(base.hora)) c.hora_fim = deMin(Math.min(23 * 60 + 59, emMin(c.hora) + emMin(base.hora_fim) - emMin(base.hora)));   // mudou só a hora: mantém a duração
    else if (a.hora !== undefined && a.hora_fim === undefined) c.hora_fim = deMin(Math.min(23 * 60 + 59, emMin(c.hora) + 60));   // sem fim: 1 hora
    if (a.hora_fim === '') c.hora_fim = deMin(Math.min(23 * 60 + 59, emMin(c.hora) + 60));
    if (c.hora_fim && emMin(c.hora_fim) <= emMin(c.hora)) throw new Error('O fim precisa ser depois do início (compromissos que viram a noite: crie dois).');
  }
  if (a.local !== undefined) c.local = B.txt(a.local, 120);
  if (a.notas !== undefined) c.notas = B.txt(a.notas, 800);
  if (a.categoria !== undefined) c.categoria = CATEGORIAS.includes(B.norm(a.categoria)) ? B.norm(a.categoria) : 'outro';
  if (a.repetir !== undefined) { const r = B.norm(a.repetir).replace(/ /g, '_'); const map = { nao: 'nenhum', nunca: 'nenhum', todo_dia: 'diario', diariamente: 'diario', semanalmente: 'semanal', mensalmente: 'mensal', anualmente: 'anual', util: 'dias_uteis', uteis: 'dias_uteis' }; const v = map[r] || r; if (!REPETE.includes(v)) throw new Error('Repetição: nenhum, diario, dias_uteis, semanal, mensal ou anual.'); c.repetir = v; }
  if (a.dias_semana !== undefined) c.dias_semana = [...new Set((Array.isArray(a.dias_semana) ? a.dias_semana : String(a.dias_semana).split(/[,; ]+/)).map(x => { const n = DIAS_NOME.indexOf(B.norm(x).replace(/-feira$/, '')); return n >= 0 ? n : Math.round(+x); }).filter(x => x >= 0 && x <= 6))].sort();
  if (a.repetir_ate !== undefined) { if (a.repetir_ate === '' || a.repetir_ate === null) c.repetir_ate = ''; else { const f = lerData(a.repetir_ate); if (!f) throw new Error('Não entendi até quando repetir.'); c.repetir_ate = f; } }
  if (a.avisar_min !== undefined) { if (a.avisar_min === null || a.avisar_min === '') delete c.avisar_min; else { const l = listaMin(a.avisar_min); c.avisar_min = l; } }
  if (!c.data) throw new Error('Diga o dia do compromisso.');
  if (!c.titulo) throw new Error('Dê um título ao compromisso.');
  if (c.repetir && c.repetir !== 'nenhum' && c.repetir_ate && c.repetir_ate < c.data) throw new Error('"Repetir até" não pode ser antes do primeiro dia.');
  return c;
}
async function agenda_criar(a = {}) {
  const d = dados(), c = montaC(a, { id: B.novoId(), categoria: 'outro', repetir: 'nenhum', excecoes: {}, criado_em: new Date().toISOString() });
  if (d.compromissos.some(x => x.titulo === c.titulo && x.data === c.data && (x.hora || '') === (c.hora || '') && (x.repetir || 'nenhum') === (c.repetir || 'nenhum'))) return { salvo: false, duplicado: true, aviso: 'Esse compromisso já está na agenda.' };
  const o = ocorrencias(c, c.data, c.data)[0], conf = o ? conflitos(d, o) : [];
  if (o && o.dia_todo && c.data === B.dia() && new Date().getTime() >= ms(c.data, cfgDe(d).hora_aviso)) d.alertados[`c:${o.chave}:dia`] = new Date().toISOString();
  d.compromissos.push(c); salvar(d);
  const passado = !c.dia_todo && c.hora && ms(c.data, c.hora) < Date.now();
  return { salvo: true, compromisso: resumoC(c), dia_da_semana: DIAS_LONGO[diaSemana(c.data)], conflitos: conf, aviso_passado: passado ? 'Esse horário já passou; não vai haver aviso.' : undefined,
    avisos_em_minutos: listaMin(c.avisar_min != null ? c.avisar_min : cfgDe(d).avisos_min) };
}
async function agenda_atualizar(a = {}) {
  const d = dados(), c = acharC(d, a.compromisso || a.id || a.titulo_atual);
  const novo = montaC({ ...a, titulo: a.titulo, id: undefined }, c); Object.assign(c, novo);
  // se mudou o dia/hora, os avisos desse compromisso podem disparar de novo
  for (const k of Object.keys(d.alertados)) if (k.startsWith(`c:${c.id}@`)) delete d.alertados[k];
  const o = ocorrencias(c, c.data, c.data)[0], conf = o ? conflitos(d, o, c.id) : [];
  salvar(d); return { atualizado: resumoC(c), conflitos: conf };
}
async function agenda_apagar({ compromisso, id, data, so_este_dia, confirmado } = {}) {
  const d = dados(), c = acharC(d, compromisso || id);
  const serie = c.repetir && c.repetir !== 'nenhum';
  if (serie && so_este_dia) {
    const dia = lerData(data) || B.dia(); if (!bate(c, dia)) throw new Error(`Esse compromisso não acontece em ${br(dia)}.`);
    (c.excecoes ||= {})[dia] = 'cancelado'; salvar(d); return { cancelado_somente: dia, compromisso: c.titulo, observacao: 'As outras repetições continuam.' };
  }
  if (confirmado !== true) return { precisa_confirmar: true, compromisso: c.titulo, aviso: serie ? `Vou apagar "${c.titulo}" e todas as repetições. Para tirar só um dia, diga o dia.` : `Vou apagar "${c.titulo}" de ${br(c.data)}${c.hora ? ' às ' + c.hora : ''}.` };
  d.compromissos = d.compromissos.filter(x => x !== c); for (const k of Object.keys(d.alertados)) if (k.startsWith(`c:${c.id}@`)) delete d.alertados[k];
  salvar(d); return { apagado: c.titulo };
}
async function agenda_concluir({ compromisso, id, data, desfazer } = {}) {
  const d = dados(), c = acharC(d, compromisso || id), dia = lerData(data) || (c.repetir && c.repetir !== 'nenhum' ? B.dia() : c.data);
  if (!bate(c, dia)) throw new Error(`Esse compromisso não acontece em ${br(dia)}.`);
  (c.excecoes ||= {}); if (desfazer) delete c.excecoes[dia]; else c.excecoes[dia] = 'feito';
  salvar(d); return { compromisso: c.titulo, dia, feito: !desfazer };
}

/* ======================= consultas ======================= */
function janela(periodo, data, dias, agora = new Date()) {
  const hoje = B.dia(agora), p = B.norm(periodo || '');
  if (data) { const dt = lerData(data, agora); if (!dt) throw new Error(`Não entendi a data "${data}".`); return { de: dt, ate: B.somaDias(dt, Math.max(1, Math.min(366, Math.round(+dias) || 1)) - 1), rotulo: dt === hoje ? 'hoje' : br(dt) }; }
  if (/amanha/.test(p) && !/depois/.test(p)) return { de: B.somaDias(hoje, 1), ate: B.somaDias(hoje, 1), rotulo: 'amanhã' };
  if (/depois de amanha/.test(p)) return { de: B.somaDias(hoje, 2), ate: B.somaDias(hoje, 2), rotulo: 'depois de amanhã' };
  if (/semana/.test(p)) { const dw = agora.getDay(), seg = B.somaDias(hoje, -((dw + 6) % 7)); return /proxim/.test(p) ? { de: B.somaDias(seg, 7), ate: B.somaDias(seg, 13), rotulo: 'semana que vem' } : { de: hoje, ate: B.somaDias(seg, 6), rotulo: 'esta semana' }; }
  if (/mes/.test(p)) { const [a, m] = hoje.split('-').map(Number); const ult = new Date(a, m, 0).getDate(); return /proxim/.test(p) ? { de: B.dia(new Date(a, m, 1, 12)), ate: B.dia(new Date(a, m + 1, 0, 12)), rotulo: 'mês que vem' } : { de: hoje, ate: `${a}-${pad(m)}-${pad(ult)}`, rotulo: 'este mês' }; }
  if (/proxim|7|sete/.test(p)) return { de: hoje, ate: B.somaDias(hoje, 6), rotulo: 'próximos 7 dias' };
  return { de: hoje, ate: B.somaDias(hoje, Math.max(1, Math.min(366, Math.round(+dias) || 1)) - 1), rotulo: 'hoje' };
}
// eventos do Google Agenda (iCal), só leitura; some se não estiver ligado
async function doGoogle(de, ate) {
  try {
    if (!tools.TOOLS.agenda_eventos || !tools.getConfig().agendaIcal) return [];
    const n = Math.min(31, B.diasEntre(de, ate) + 1);
    const r = await tools.TOOLS.agenda_eventos({ dia: br(de), dias: n });
    return (r.eventos || []).map(e => { const dt = new Date(e.inicio), todo = /^dia todo/.test(String(e.quando || '')), data = B.dia(dt);
      return { id: 'g:' + data + e.titulo, chave: 'g:' + e.inicio + e.titulo, origem: 'google', titulo: e.titulo, data, hora: todo ? '' : hhmm(dt.getTime()), hora_fim: todo ? '' : (String(e.quando).split('–')[1] || '').trim(), dia_todo: todo, local: e.local || '', categoria: 'google', repete: false, feito: false, inicio: todo ? null : dt.getTime() }; });
  } catch (_) { return []; }
}
async function agenda_intervalo({ de, ate, google = true } = {}) {
  const d = dados(), agora = new Date(), hoje = B.dia(agora);
  const a = lerData(de) || hoje, b = lerData(ate) || B.somaDias(a, 6);
  if (b < a) throw new Error('A data final vem antes da inicial.');
  if (B.diasEntre(a, b) > 400) throw new Error('Intervalo grande demais (máximo ~13 meses).');
  const loc = todasOcorrencias(d, a, b);
  const ext = google ? await doGoogle(a, b) : [];
  const prazos = d.prazos.map(p => resumoPrazo(p, agora)).sort(ordenaPrazos);
  return { hoje, de: a, ate: b, compromissos: [...loc, ...ext].sort(ordena), prazos, config: cfgDe(d), categorias: CATEGORIAS, google_ligado: !!(tools.getConfig && tools.getConfig().agendaIcal) };
}
async function agenda_ver({ periodo, data, dias } = {}) {
  const w = janela(periodo, data, dias), d = dados(), agora = new Date();
  const loc = todasOcorrencias(d, w.de, w.ate), ext = await doGoogle(w.de, w.ate);
  const todos = [...loc, ...ext].sort(ordena).map(o => ({ titulo: o.titulo, dia: br(o.data), dia_da_semana: DIAS_LONGO[diaSemana(o.data)], horario: o.dia_todo ? 'dia todo' : o.hora + (o.hora_fim && o.hora_fim !== o.hora ? '–' + o.hora_fim : ''), local: o.local || undefined, feito: o.feito || undefined, origem: o.origem === 'google' ? 'Google Agenda' : undefined, id: o.origem === 'local' ? o.id : undefined }));
  const prazos = d.prazos.filter(p => p.status !== 'concluido' && ((p.data >= w.de && p.data <= w.ate) || situacaoPrazo(p, agora).situacao === 'atrasado')).map(p => resumoPrazo(p, agora)).sort(ordenaPrazos)
    .map(p => ({ titulo: p.titulo, prazo: br(p.data) + (p.hora ? ' ' + p.hora : ''), situacao: p.situacao, dias_restantes: p.dias_restantes, etapas: p.progresso.total ? `${p.progresso.feitas}/${p.progresso.total}` : undefined, id: p.id }));
  return { periodo: w.rotulo, de: br(w.de), ate: br(w.ate), total_compromissos: todos.length, compromissos: todos.slice(0, 60), prazos_no_periodo_ou_atrasados: prazos };
}
async function agenda_proximos({ quantos = 5 } = {}) {
  const d = dados(), agora = new Date(), t = agora.getTime(), hoje = B.dia(agora);
  const l = todasOcorrencias(d, hoje, B.somaDias(hoje, 60)).filter(o => !o.feito && (o.dia_todo ? o.data >= hoje : o.fim >= t - 5 * 60000 || o.inicio >= t)).slice(0, Math.max(1, Math.min(20, +quantos || 5)));
  const pz = d.prazos.filter(p => p.status !== 'concluido').map(p => resumoPrazo(p, agora)).sort(ordenaPrazos).slice(0, 5);
  return { proximos: l.map(o => ({ titulo: o.titulo, dia: br(o.data), dia_da_semana: DIAS_LONGO[diaSemana(o.data)], horario: o.dia_todo ? 'dia todo' : o.hora, local: o.local || undefined, em_minutos: o.dia_todo ? undefined : Math.round((o.inicio - t) / 60000) })),
    prazos: pz.map(p => ({ titulo: p.titulo, prazo: br(p.data), situacao: p.situacao, dias_restantes: p.dias_restantes })) };
}
// horários livres de um dia (dentro do expediente) para uma duração
async function agenda_livre({ data, duracao_min = 60, inicio, fim } = {}) {
  const d = dados(), dia = lerData(data) || B.dia(), C = cfgDe(d), dur = Math.max(5, Math.min(600, Math.round(+duracao_min) || 60));
  const i0 = emMin(lerHora(inicio) || C.expediente[0]), f0 = emMin(lerHora(fim) || C.expediente[1]);
  const ocup = [...todasOcorrencias(d, dia, dia), ...(await doGoogle(dia, dia))].filter(o => !o.dia_todo && !o.feito).map(o => [emMin(o.hora), emMin(o.hora_fim) || emMin(o.hora) + 60]).filter(x => x[0] != null).sort((a, b) => a[0] - b[0]);
  const livres = []; let cur = i0;
  for (const [s, e] of ocup) { if (s - cur >= dur) livres.push([cur, s]); cur = Math.max(cur, e); }
  if (f0 - cur >= dur) livres.push([cur, f0]);
  const agoraMin = dia === B.dia() ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
  const ajust = livres.map(([s, e]) => [Math.max(s, agoraMin > s ? Math.ceil(agoraMin / 5) * 5 : s), e]).filter(([s, e]) => e - s >= dur);
  return { dia: br(dia), dia_da_semana: DIAS_LONGO[diaSemana(dia)], duracao_min: dur, expediente: `${deMin(i0)}–${deMin(f0)}`, livres: ajust.map(([s, e]) => `${deMin(s)}–${deMin(e)}`), ocupado: ocup.map(([s, e]) => `${deMin(s)}–${deMin(e)}`) };
}

/* ======================= prazos: ferramentas ======================= */
function acharP(d, ref) {
  const q = String(ref == null ? '' : ref).trim(); if (!q) throw new Error('Qual prazo? Diga o título ou o id.');
  const porId = d.prazos.find(p => p.id === q); if (porId) return porId;
  const l = d.prazos.filter(p => B.casa(p.titulo + ' ' + (p.descricao || ''), q));
  const abertos = l.filter(p => p.status !== 'concluido');
  if (abertos.length === 1) return abertos[0]; if (l.length === 1) return l[0];
  if (!l.length) throw new Error(`Não achei prazo "${q}".`);
  throw new Error(`Achei ${l.length} prazos parecidos (${l.slice(0, 5).map(p => `${p.titulo} ${br(p.data)}`).join('; ')}). Diga qual.`);
}
function montaP(a, base) {
  const p = { ...(base || {}) };
  if (a.titulo != null) { p.titulo = B.txt(a.titulo, 160); if (!p.titulo) throw new Error('Dê um título ao prazo.'); }
  if (a.data != null) { const dt = lerData(a.data); if (!dt) throw new Error(`Não entendi a data "${a.data}". Use AAAA-MM-DD, "sexta" ou "15/03".`); p.data = dt; }
  if (a.hora !== undefined) { if (a.hora === '' || a.hora === null) p.hora = ''; else { const h = lerHora(a.hora); if (!h) throw new Error(`Não entendi a hora "${a.hora}".`); p.hora = h; } }
  if (a.descricao !== undefined) p.descricao = B.txt(a.descricao, 800);
  if (a.categoria !== undefined) p.categoria = CATEGORIAS.includes(B.norm(a.categoria)) ? B.norm(a.categoria) : 'outro';
  if (a.prioridade !== undefined) { const v = B.norm(a.prioridade).replace('media', 'normal').replace('média', 'normal'); p.prioridade = PRIORIDADES.includes(v) ? v : 'normal'; }
  if (a.avisos_dias !== undefined) { if (a.avisos_dias === null || a.avisos_dias === '') delete p.avisos_dias; else p.avisos_dias = listaDiasPrazo(a.avisos_dias); }
  if (!p.data) throw new Error('Diga até quando é o prazo.');
  if (!p.titulo) throw new Error('Dê um título ao prazo.');
  return p;
}
const novaEtapa = t => ({ id: B.novoId(), texto: B.txt(t, 160), feito: false });
async function prazo_criar(a = {}) {
  const d = dados(), p = montaP(a, { id: B.novoId(), status: 'aberto', categoria: 'outro', prioridade: 'normal', etapas: [], criado_em: new Date().toISOString() });
  if (Array.isArray(a.etapas)) p.etapas = a.etapas.map(x => B.txt(typeof x === 'string' ? x : x && x.texto, 160)).filter(Boolean).slice(0, 40).map(novaEtapa);
  if (d.prazos.some(x => x.titulo === p.titulo && x.data === p.data && x.status !== 'concluido')) return { salvo: false, duplicado: true, aviso: 'Esse prazo já está anotado.' };
  d.prazos.push(p); preMarcar(d, p); salvar(d);
  const r = resumoPrazo(p, new Date());
  return { salvo: true, prazo: r, dia_da_semana: DIAS_LONGO[diaSemana(p.data)], aviso_passado: r.situacao === 'atrasado' ? 'Essa data já passou; o prazo já nasce atrasado.' : undefined,
    avisos_dias_antes: listaDiasPrazo(p.avisos_dias != null ? p.avisos_dias : cfgDe(d).prazo_dias) };
}
async function prazo_atualizar(a = {}) {
  const d = dados(), p = acharP(d, a.prazo || a.id);
  Object.assign(p, montaP({ ...a, titulo: a.titulo }, p));
  for (const k of Object.keys(d.alertados)) if (k.startsWith(`p:${p.id}:`)) delete d.alertados[k];   // mudou o prazo: os avisos recomeçam
  preMarcar(d, p); salvar(d); return { atualizado: resumoPrazo(p, new Date()) };
}
async function prazo_listar({ situacao = 'abertos', busca } = {}) {
  const d = dados(), agora = new Date(), s = B.norm(situacao);
  let l = d.prazos.map(p => resumoPrazo(p, agora));
  if (/aberto|pendente/.test(s)) l = l.filter(p => p.status !== 'concluido'); else if (/conclu|feito/.test(s)) l = l.filter(p => p.status === 'concluido'); else if (/atras/.test(s)) l = l.filter(p => p.situacao === 'atrasado');
  if (busca) l = l.filter(p => B.casa(p.titulo + ' ' + p.descricao, busca));
  l.sort(ordenaPrazos);
  return { total: l.length, prazos: l.slice(0, 50).map(p => ({ id: p.id, titulo: p.titulo, prazo: br(p.data) + (p.hora ? ' ' + p.hora : ''), dia_da_semana: DIAS_LONGO[diaSemana(p.data)], situacao: p.situacao, dias_restantes: p.dias_restantes, prioridade: p.prioridade, etapas: p.progresso.total ? `${p.progresso.feitas}/${p.progresso.total}` : undefined, status: p.status })) };
}
async function prazo_concluir({ prazo, id, reabrir } = {}) {
  const d = dados(), p = acharP(d, prazo || id);
  if (reabrir) { p.status = 'aberto'; delete p.concluido_em; for (const k of Object.keys(d.alertados)) if (k.startsWith(`p:${p.id}:`)) delete d.alertados[k]; }
  else { p.status = 'concluido'; p.concluido_em = new Date().toISOString(); for (const e of etapasDe(p)) e.feito = true; }
  salvar(d); const r = resumoPrazo(p, new Date());
  return { prazo: r, noPrazo: !reabrir ? (B.dia() <= p.data) : undefined };
}
async function prazo_apagar({ prazo, id, confirmado } = {}) {
  const d = dados(), p = acharP(d, prazo || id);
  if (confirmado !== true) return { precisa_confirmar: true, prazo: p.titulo, aviso: `Vou apagar o prazo "${p.titulo}" (${br(p.data)}) e as ${etapasDe(p).length} etapas dele.` };
  d.prazos = d.prazos.filter(x => x !== p); for (const k of Object.keys(d.alertados)) if (k.startsWith(`p:${p.id}:`)) delete d.alertados[k];
  salvar(d); return { apagado: p.titulo };
}
// etapas (o passo a passo para chegar no prazo): adicionar, marcar, desmarcar, remover, renomear
async function prazo_etapas({ prazo, id, acao = 'adicionar', texto, etapa, etapas } = {}) {
  const d = dados(), p = acharP(d, prazo || id); p.etapas = etapasDe(p); const a = B.norm(acao);
  const achaE = ref => { const q = String(ref == null ? '' : ref).trim(); if (/^\d+$/.test(q) && p.etapas[+q - 1]) return p.etapas[+q - 1]; return p.etapas.find(e => e.id === q) || p.etapas.find(e => B.casa(e.texto, q)) || (() => { throw new Error(`Não achei a etapa "${q}".`); })(); };
  if (/adicion|criar|nova/.test(a)) {
    const novos = (Array.isArray(etapas) ? etapas : [texto]).map(x => B.txt(x, 160)).filter(Boolean); if (!novos.length) throw new Error('Qual é a etapa?');
    if (p.etapas.length + novos.length > 40) throw new Error('Máximo de 40 etapas por prazo.'); p.etapas.push(...novos.map(novaEtapa));
    if (p.status === 'concluido') { p.status = 'aberto'; delete p.concluido_em; }
  } else if (/desmarc|reabr/.test(a)) achaE(etapa || texto).feito = false;
  else if (/marc|conclu|feito|fiz/.test(a)) { achaE(etapa || texto).feito = true; }
  else if (/remov|apag|tirar/.test(a)) { const e = achaE(etapa || texto); p.etapas = p.etapas.filter(x => x !== e); }
  else if (/renom|edit/.test(a)) { const e = achaE(etapa); e.texto = B.txt(texto, 160); if (!e.texto) throw new Error('Qual é o novo texto?'); }
  else throw new Error('Ação: adicionar, marcar, desmarcar, remover ou renomear.');
  salvar(d); return { prazo: resumoPrazo(p, new Date()) };
}

/* ======================= configuração e painel ======================= */
async function agenda_config(a = {}) {
  const d = dados(); const C = d.config;
  if (a.avisos_min != null) { const l = listaMin(a.avisos_min); if (!l.length) throw new Error('Diga com quantos minutos de antecedência avisar (ex.: 30, 10, 0).'); C.avisos_min = l; }
  if (a.prazo_dias != null) { const l = listaDiasPrazo(a.prazo_dias); if (!l.length) throw new Error('Diga quantos dias antes avisar dos prazos (ex.: 7, 3, 1, 0).'); C.prazo_dias = l; }
  if (a.hora_aviso != null) { const h = lerHora(a.hora_aviso); if (!h) throw new Error('Hora inválida.'); C.hora_aviso = h; }
  if (a.prazo_horas_antes != null) C.prazo_horas_antes = Math.max(0, Math.min(48, Math.round(+a.prazo_horas_antes) || 0));
  if (a.telegram != null) C.telegram = !!a.telegram;
  if (a.expediente_inicio != null || a.expediente_fim != null) { const i = lerHora(a.expediente_inicio) || cfgDe(d).expediente[0], f = lerHora(a.expediente_fim) || cfgDe(d).expediente[1]; if (emMin(f) <= emMin(i)) throw new Error('O fim do expediente precisa ser depois do início.'); C.expediente = [i, f]; }
  salvar(d); return { config: cfgDe(d) };
}
async function agenda_painel() {
  const d = dados(), agora = new Date(), hoje = B.dia(agora);
  const hojeL = todasOcorrencias(d, hoje, hoje), sem = todasOcorrencias(d, hoje, B.somaDias(hoje, 6));
  const pz = d.prazos.map(p => resumoPrazo(p, agora)); const abertos = pz.filter(p => p.status !== 'concluido');
  return { hoje: hojeL.length, proximos_7_dias: sem.length, prazos_abertos: abertos.length, prazos_atrasados: abertos.filter(p => p.situacao === 'atrasado').length, prazos_vencendo: abertos.filter(p => ['hoje', 'urgente'].includes(p.situacao)).length };
}
// resumo curto para o "Seu dia" do resumo de abertura e para o contexto da IA
async function agenda_resumo_hoje() {
  const d = dados(), agora = new Date(), hoje = B.dia(agora), t = agora.getTime();
  const ev = todasOcorrencias(d, hoje, hoje).filter(o => !o.feito && (o.dia_todo || o.fim >= t));
  const pz = d.prazos.map(p => resumoPrazo(p, agora)).filter(p => p.status !== 'concluido' && ['atrasado', 'hoje', 'urgente'].includes(p.situacao)).sort(ordenaPrazos);
  return { compromissos: ev.map(o => ({ titulo: o.titulo, hora: o.dia_todo ? '' : o.hora, local: o.local })), prazos: pz.map(p => ({ titulo: p.titulo, situacao: p.situacao, dias_restantes: p.dias_restantes, prazo: br(p.data) + (p.hora ? ' ' + p.hora : '') })) };
}

const TOOLS = { agenda_criar, agenda_atualizar, agenda_apagar, agenda_concluir, agenda_ver, agenda_proximos, agenda_livre, agenda_intervalo, agenda_config, agenda_painel, agenda_resumo_hoje,
  prazo_criar, prazo_atualizar, prazo_listar, prazo_concluir, prazo_apagar, prazo_etapas };
module.exports = { TOOLS, start, stop, setHooks, tick, _t: { lerData, lerHora, ocorrencias, bate, avisosDevidos, conflitos, janela, situacaoPrazo, progresso, dados, preMarcar } };
