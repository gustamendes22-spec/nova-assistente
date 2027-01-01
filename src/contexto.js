// NOVA — CONTEXTO, RECEITAS, OBJETIVOS e RETOMADA de tarefas.
// • contexto_vivo: um resumo curto da situação para a IA entender melhor o pedido (o que estava aberto antes de falar
//   com a NOVA, lembretes/tarefas/agenda de hoje, foco, zona azul, objetivos em andamento, tarefa pausada e "receitas"
//   de tarefas parecidas que já deram certo). Tudo daqui do PC; nada novo vai para fora além do que já ia para a IA.
// • receitas: ao terminar uma tarefa com plano, guarda o que funcionou e o que deu errado; da próxima vez parecida,
//   a NOVA já parte disso. Depois de 3 parecidas que deram certo, sugere virar uma habilidade.
// • objetivos (projetos de vários dias): marcos com prazo; de manhã ela avisa o que é para hoje e o que atrasou.
// • retomada: tarefa pausada pela cota grátis da IA volta sozinha na hora em que a cota libera.
const tools = require('./tools');
const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const pad = n => String(n).padStart(2, '0');
const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const PARADAS = new Set('para pela pelo com sem uma umas uns que como mais isso esse essa este esta minha meu meus minhas sua seu nos das dos por favor nova pode quero faz fazer voce agora tudo todo toda'.split(' '));
const palavras = t => [...new Set(norm(t).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !PARADAS.has(w)))];
let hooks = { notify: null, telegram: null, retomar: null, idle: null, hud: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

/* ======================= receitas (aprender com o que fez) ======================= */
const RC = () => (Array.isArray(cfg().receitas) ? cfg().receitas : (cfg().receitas = []));
function parecido(a, b) { const x = new Set(palavras(a)), y = palavras(b); if (!x.size || !y.length) return 0; let c = 0; for (const w of y) if (x.has(w)) c++; return c / Math.max(1, Math.min(x.size, y.length)); }
async function receita_salvar({ pedido = '', objetivo = '', etapas = [], acoes = [], deu_certo = true } = {}) {
  const r = {
    id: 'R' + Date.now().toString(36), data: dia(), pedido: String(pedido).slice(0, 300), objetivo: String(objetivo).slice(0, 160), deu_certo: !!deu_certo,
    etapas: (etapas || []).slice(0, 12).map(e => ({ texto: String(e.texto || '').slice(0, 120), ok: e.estado === 'ok', resultado: e.resultado ? String(e.resultado).slice(0, 100) : undefined })),
    ferramentas: [...new Set((acoes || []).filter(a => a.ok && !/^(replanejar|replanejar_tarefa|planejar_tarefa|etapa_concluida)$/.test(a.ferramenta)).map(a => a.ferramenta))].slice(0, 15),
    problemas: (acoes || []).filter(a => !a.ok && a.ferramenta !== 'replanejar').slice(-4).map(a => `${a.ferramenta}: ${String(a.resumo || '').slice(0, 90)}`),
  };
  const l = RC(); l.push(r); while (l.length > 120) l.shift(); save();
  const irmas = l.filter(x => x !== r && x.deu_certo && parecido(x.objetivo + ' ' + x.pedido, r.objetivo + ' ' + r.pedido) >= .6);
  const sugerir = r.deu_certo && irmas.length >= 2 && !(cfg().receitasSugeridas || []).some(k => parecido(k, r.objetivo) >= .6);
  if (sugerir) { cfg().receitasSugeridas = [...(cfg().receitasSugeridas || []), r.objetivo].slice(-50); save(); }
  return { salva: r.id, parecidas_antes: irmas.length, sugerir_habilidade: sugerir || undefined };
}
function receitasPara(texto, max = 2) {
  if (!texto) return [];
  return RC().map(r => ({ r, s: parecido(r.objetivo + ' ' + r.pedido, texto) })).filter(x => x.s >= .5).sort((a, b) => b.s - a.s || (b.r.data > a.r.data ? 1 : -1)).slice(0, max).map(x => x.r);
}
const receitaTexto = r => `"${r.objetivo}" (${r.data.split('-').reverse().join('/')}, ${r.deu_certo ? 'deu certo' : 'teve falhas'}): ${r.etapas.map(e => (e.ok ? '✓' : '✗') + e.texto).join(' → ')}${r.ferramentas.length ? ` · ferramentas: ${r.ferramentas.join(', ')}` : ''}${r.problemas.length ? ` · evitar: ${r.problemas.join('; ')}` : ''}`;
async function receitas_ver({ texto } = {}) { const l = texto ? receitasPara(texto, 5) : RC().slice(-10).reverse(); return { receitas: l.map(receitaTexto) }; }

/* ======================= objetivos (projetos de vários dias) ======================= */
const OB = () => (Array.isArray(cfg().objetivos) ? cfg().objetivos : (cfg().objetivos = []));
const dataOk = s => { if (!s) return ''; const m = String(s).match(/(\d{4})-(\d{2})-(\d{2})/) || String(s).match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/); if (!m) return ''; if (m[0].includes('-')) return m[0]; const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : new Date().getFullYear(); return `${y}-${pad(+m[2])}-${pad(+m[1])}`; };
function acharObjetivo(nome) {
  const l = OB().filter(o => !o.arquivado); if (!nome) return l.length === 1 ? l[0] : null;
  const n = norm(nome); return l.find(o => norm(o.nome) === n) || l.find(o => norm(o.nome).includes(n) || n.includes(norm(o.nome))) || l.find(o => parecido(o.nome + ' ' + o.objetivo, nome) >= .5) || null;
}
const proximo = o => o.marcos.find(m => !m.feito);
const vistaObjetivo = o => ({ nome: o.nome, objetivo: o.objetivo, criado: o.criado, prazo: o.prazo || undefined, feitos: o.marcos.filter(m => m.feito).length, total: o.marcos.length,
  marcos: o.marcos.map((m, i) => ({ n: i + 1, texto: m.texto, prazo: m.prazo || undefined, feito: !!m.feito, atrasado: !m.feito && m.prazo && m.prazo < dia() || undefined, nota: m.nota || undefined })),
  proximo: proximo(o) ? proximo(o).texto : null, notas: (o.notas || []).slice(-5) });
async function objetivo_criar({ nome, objetivo = '', prazo = '', marcos = [] } = {}) {
  nome = String(nome || '').trim().slice(0, 60); if (!nome) throw new Error('Qual o nome do objetivo?');
  if (acharObjetivo(nome) && norm(acharObjetivo(nome).nome) === norm(nome)) throw new Error(`Já existe o objetivo "${nome}".`);
  const ms = (Array.isArray(marcos) ? marcos : []).map(m => typeof m === 'string' ? { texto: m } : m).filter(m => m && m.texto).slice(0, 20)
    .map(m => ({ texto: String(m.texto).slice(0, 140), prazo: dataOk(m.prazo), feito: false }));
  if (ms.length < 2) throw new Error('Mande pelo menos 2 marcos (etapas grandes) para o objetivo.');
  const o = { id: 'O' + Date.now().toString(36), nome, objetivo: String(objetivo).slice(0, 300), prazo: dataOk(prazo), criado: dia(), marcos: ms, notas: [] };
  OB().push(o); save(); mudou();
  return { criado: vistaObjetivo(o), instrucao: 'Diga em 1 frase o que foi criado e qual é o primeiro marco. Todo dia de manhã a NOVA avisa o que é para hoje.' };
}
async function objetivo_ver({ nome } = {}) {
  const o = acharObjetivo(nome); if (!o) { const l = OB().filter(x => !x.arquivado); if (!l.length) throw new Error('Não há objetivos ainda.'); return { qual: 'Mais de um objetivo: diga qual.', objetivos: l.map(x => x.nome) }; }
  return vistaObjetivo(o);
}
async function objetivos_listar() { return { objetivos: OB().filter(o => !o.arquivado).map(o => ({ nome: o.nome, feitos: o.marcos.filter(m => m.feito).length, total: o.marcos.length, proximo: proximo(o) ? proximo(o).texto : 'tudo feito', prazo: o.prazo || undefined })) }; }
function marcoDe(o, marco) {
  if (marco == null || marco === '') return proximo(o);
  const n = +marco; if (n >= 1 && n <= o.marcos.length && String(+marco) === String(marco).trim()) return o.marcos[n - 1];
  return o.marcos.find(m => norm(m.texto).includes(norm(marco))) || o.marcos.find(m => parecido(m.texto, marco) >= .5);
}
async function objetivo_marco({ nome, marco, feito = true, nota = '', prazo } = {}) {
  const o = acharObjetivo(nome); if (!o) throw new Error('Qual objetivo?');
  const m = marcoDe(o, marco); if (!m) throw new Error('Não achei esse marco.');
  const antes = { ...m };
  if (feito != null) { m.feito = !!feito; m.feito_em = m.feito ? dia() : undefined; }
  if (nota) m.nota = String(nota).slice(0, 200);
  if (prazo !== undefined) m.prazo = dataOk(prazo);
  save(); mudou();
  const p = proximo(o);
  return { objetivo: o.nome, marco: m.texto, feito: !!m.feito, proximo: p ? p.texto : null, concluido: !p || undefined, _antes: antes, _objetivo: o.id };
}
async function objetivo_marco_repor({ objetivo, texto, estado } = {}) { const o = OB().find(x => x.id === objetivo); const m = o && o.marcos.find(x => x.texto === texto); if (!m) throw new Error('Não achei o marco.'); Object.assign(m, estado); if (!estado.feito) delete m.feito_em; save(); mudou(); return { ok: true }; }
async function objetivo_editar({ nome, adicionar_marcos = [], nota = '', prazo, novo_nome } = {}) {
  const o = acharObjetivo(nome); if (!o) throw new Error('Qual objetivo?');
  for (const m of (adicionar_marcos || []).map(x => typeof x === 'string' ? { texto: x } : x).filter(x => x && x.texto)) if (o.marcos.length < 30) o.marcos.push({ texto: String(m.texto).slice(0, 140), prazo: dataOk(m.prazo), feito: false });
  if (nota) (o.notas ||= []).push(`${dia()}: ${String(nota).slice(0, 200)}`);
  if (prazo !== undefined) o.prazo = dataOk(prazo);
  if (novo_nome) o.nome = String(novo_nome).slice(0, 60);
  save(); mudou(); return vistaObjetivo(o);
}
async function objetivo_arquivar({ nome } = {}) { const o = acharObjetivo(nome); if (!o) throw new Error('Qual objetivo?'); o.arquivado = dia(); save(); mudou(); return { arquivado: o.nome }; }
async function objetivo_desarquivar({ id } = {}) { const o = OB().find(x => x.id === id); if (o) { delete o.arquivado; save(); mudou(); } return { ok: !!o }; }
// o que é para hoje / atrasado (para o aviso da manhã, o robô e o contexto)
function hojeObjetivos() {
  const h = dia(), out = [];
  for (const o of OB().filter(x => !x.arquivado)) {
    const p = proximo(o); if (!p) continue;
    const atras = o.marcos.filter(m => !m.feito && m.prazo && m.prazo < h), hoje = o.marcos.filter(m => !m.feito && m.prazo === h);
    out.push({ nome: o.nome, proximo: p.texto, prazo_proximo: p.prazo || '', atrasados: atras.map(m => m.texto), hoje: hoje.map(m => m.texto), feitos: o.marcos.filter(m => m.feito).length, total: o.marcos.length });
  }
  return out;
}
const mudou = () => { try { hooks.mudou && hooks.mudou(); } catch (_) {} };
function checarManha(agora = new Date()) {
  const c = cfg(); const hora = c.objetivosHora || '09:00';
  if (hhmm(agora) < hora || c.objetivosAvisado === dia(agora)) return null;
  const l = hojeObjetivos(); c.objetivosAvisado = dia(agora); save();
  if (!l.length) return null;
  const partes = l.map(o => `${o.nome}: ${o.atrasados.length ? `⚠ atrasado: ${o.atrasados[0]}${o.atrasados.length > 1 ? ` (+${o.atrasados.length - 1})` : ''}` : o.hoje.length ? `hoje: ${o.hoje.join(', ')}` : `próximo: ${o.proximo}`} (${o.feitos}/${o.total})`);
  const t = `🎯 Seus objetivos: ${partes.join(' · ')}. Quer que eu ajude com algum agora?`;
  try { hooks.notify && hooks.notify('NOVA · objetivos', t); } catch (_) {}
  try { hooks.telegram && hooks.telegram(t); } catch (_) {}
  try { tools.pushEvent('objetivos', t); } catch (_) {}
  return t;
}

/* ======================= tarefa pausada pela cota → retoma sozinha ======================= */
// limite do dia do Gemini zera à meia-noite do Pacífico (≈ 5h em Brasília): calcula o próximo
function proximaMeiaNoitePacifico(agora = new Date()) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  const p = f.formatToParts(agora), h = +p.find(x => x.type === 'hour').value, m = +p.find(x => x.type === 'minute').value;
  return new Date(agora.getTime() + ((24 - h) * 60 - m) * 60000 + 5 * 60000);   // + 5 min de folga
}
async function tarefa_pausar_cota({ id, espera_ms, motivo = '' } = {}) {
  const at = require('./agenttasks');
  const t = await at.TOOLS.tarefa_agente_ver({ id });
  const quando = espera_ms > 0 ? new Date(Date.now() + Math.min(espera_ms, 26 * 3600e3) + 30000) : proximaMeiaNoitePacifico();
  t.status = 'pausada'; t.retomar_em = quando.toISOString(); t.motivo_pausa = String(motivo).slice(0, 160);
  await at.TOOLS.tarefa_agente_salvar({ tarefa: t });
  const feitas = (t.etapas || []).filter(e => e.estado === 'ok').length;
  const msg = `⏸ Pausei a tarefa "${t.objetivo}" na etapa ${Math.min(feitas + 1, (t.etapas || []).length)} de ${(t.etapas || []).length}: a cota grátis da IA acabou por agora. Retomo sozinha às ${hhmm(quando)}${quando.toDateString() !== new Date().toDateString() ? ' de amanhã' : ''}.`;
  try { hooks.notify && hooks.notify('NOVA · tarefa pausada', msg); } catch (_) {}
  try { hooks.telegram && hooks.telegram(msg); } catch (_) {}
  pausaCache = [t, ...pausaCache.filter(x => x.id !== t.id)]; mudou();
  return { pausada: true, retomar_em: hhmm(quando), mensagem: msg };
}
async function tarefa_retomar_agora({ id } = {}) {
  const at = require('./agenttasks'); const l = (await at.TOOLS.tarefa_agente_listar({ limite: 50 })).tarefas;
  const t = id ? l.find(x => x.id === id) : l.find(x => x.status === 'pausada'); if (!t) throw new Error('Não há tarefa pausada.');
  return disparar(t, true);
}
let ultimoDisparo = 0;
async function disparar(t, agora) {
  // se a tarefa mexe na tela e ele está usando o PC, espera ele ficar parado (até 1 h); senão segue
  const usaTela = (await require('./agenttasks').TOOLS.tarefa_agente_ver({ id: t.id }).catch(() => ({ acoes: [] }))).acoes.some(a => /^(tela_|clicar_tela|digitar|teclas)/.test(a.ferramenta));
  const ocioso = hooks.idle ? hooks.idle() : 999;
  if (!agora && usaTela && ocioso < 120 && Date.now() - Date.parse(t.retomar_em) < 3600e3) return { esperando_voce: true };
  ultimoDisparo = Date.now();
  // continua "pausada" até a NOVA completa pegar o comando (se não pegar, tenta de novo em 10 min)
  const at = require('./agenttasks'); const full = await at.TOOLS.tarefa_agente_ver({ id: t.id }); full.retomar_em = new Date(Date.now() + 10 * 60000).toISOString(); await at.TOOLS.tarefa_agente_salvar({ tarefa: full });
  try { hooks.retomar && hooks.retomar(t.id); } catch (_) {}
  const msg = `▶ Retomando a tarefa "${t.objetivo}" de onde parei.`;
  try { hooks.notify && hooks.notify('NOVA', msg); } catch (_) {}
  mudou();
  return { retomando: t.objetivo };
}
let pausaCache = [];
async function checarPausadas() {
  let l; try { l = (await require('./agenttasks').TOOLS.tarefa_agente_listar({ limite: 50 })).tarefas; } catch (_) { return; }
  pausaCache = l.filter(x => x.status === 'pausada');
  if (Date.now() - ultimoDisparo < 60000) return;
  const t = l.find(x => x.status === 'pausada' && x.retomar_em && Date.parse(x.retomar_em) <= Date.now());
  if (t) await disparar(t, false);
}
async function pausadas() { try { return (await require('./agenttasks').TOOLS.tarefa_agente_listar({ limite: 50 })).tarefas.filter(x => x.status === 'pausada'); } catch (_) { return []; } }

/* ======================= contexto vivo ======================= */
async function contexto_vivo({ pedido = '' } = {}) {
  const L = [];
  const agora = new Date();
  try { const w = require('./activity').ultimaForaDaNova(); if (w && w.janela && w.janela !== '(privado)') L.push(`Antes de falar com a NOVA ele estava em: ${w.programa} — "${w.janela}"${w.ha_min ? ` (há ${w.ha_min} min)` : ''}.`); } catch (_) {}
  try { const s = await require('./situacao').texto(); if (s) L.push(s); } catch (_) {}
  try {
    const lem = (cfg().lembretes || []).filter(l => l.at > Date.now() && new Date(l.at).toDateString() === agora.toDateString()).sort((a, b) => a.at - b.at).slice(0, 4);
    if (lem.length) L.push('Lembretes de hoje: ' + lem.map(l => `${hhmm(new Date(l.at))} ${l.texto}`).join('; ') + '.');
  } catch (_) {}
  try { const t = await tools.TOOLS.listar_tarefas({ quando: 'hoje' }); if (t.total) L.push(`Tarefas de hoje (${t.total}): ` + t.tarefas.slice(0, 5).map(x => x.texto + (x.hora ? ' ' + x.hora : '')).join('; ') + '.'); } catch (_) {}
  try { if (ctxAgenda.dia === dia() && ctxAgenda.txt) L.push(ctxAgenda.txt); else if (cfg().agendaIcal) atualizarAgenda(); } catch (_) {}
  try { const a = await tools.TOOLS.agenda_resumo_hoje(); if (a.compromissos.length) L.push('Compromissos de hoje (agenda da NOVA): ' + a.compromissos.slice(0, 6).map(c => (c.hora ? c.hora + ' ' : '') + c.titulo).join('; ') + '.'); if (a.prazos.length) L.push('Prazos: ' + a.prazos.slice(0, 4).map(p => `${p.titulo} (${p.situacao === 'atrasado' ? 'ATRASADO' : p.dias_restantes === 0 ? 'vence hoje' : 'em ' + p.dias_restantes + ' d'})`).join('; ') + '.'); } catch (_) {}
  try { const x = require('./robo-extras').estado(); if (x.foco) L.push(`Modo foco ligado (${x.foco.fase}${x.foco.tarefa ? ': ' + x.foco.tarefa : ''}).`); } catch (_) {}
  try { const z = require('./zonaazul').resumo(); if (z && !z.soTiquete) L.push(`Zona azul vigiando ${z.placa}.`); } catch (_) {}
  try { const o = hojeObjetivos(); if (o.length) L.push('Objetivos em andamento: ' + o.map(x => `${x.nome} (${x.feitos}/${x.total}; próximo: ${x.proximo}${x.atrasados.length ? '; ATRASADO: ' + x.atrasados[0] : ''})`).join('; ') + '.'); } catch (_) {}
  try { const p = await pausadas(); if (p.length) L.push(`Tarefa pausada pela cota: "${p[0].objetivo}" (retoma às ${p[0].retomar_em ? hhmm(new Date(p[0].retomar_em)) : '?'}).`); } catch (_) {}
  const rec = receitasPara(pedido, 2);
  if (rec.length) L.push('Já fez algo parecido antes (use como ponto de partida, sem repetir os erros):\n' + rec.map(r => '- ' + receitaTexto(r)).join('\n'));
  const evitar = [...new Set(receitasPara(pedido, 6).flatMap(r => r.problemas))].filter(p => !rec.some(r => r.problemas.includes(p))).slice(0, 4);
  if (evitar.length) L.push('Em vezes anteriores deu problema (evite): ' + evitar.join('; ') + '.');
  return { texto: L.join('\n').slice(0, 4400), receitas: rec.length };
}
// agenda (calendário .ics): busca no máximo a cada 30 min, em segundo plano, para não atrasar a resposta
let ctxAgenda = { dia: '', txt: '', t: 0 };
async function atualizarAgenda() {
  if (Date.now() - ctxAgenda.t < 30 * 60000) return; ctxAgenda.t = Date.now();
  try { const r = await tools.TOOLS.agenda_eventos({ dia: 'hoje' }); ctxAgenda = { dia: dia(), t: Date.now(), txt: r.eventos && r.eventos.length ? 'Agenda de hoje: ' + r.eventos.slice(0, 5).map(e => `${e.quando} ${e.titulo}`).join('; ') + '.' : '' }; } catch (_) {}
}

/* ======================= para o robô / Central ======================= */
function andamento() {
  const out = [];
  for (const t of pausaCache.slice(0, 1)) out.push({ tipo: 'tarefa_pausada', titulo: `⏸ ${t.objetivo}`, detalhe: `pausada pela cota da IA · retomo às ${t.retomar_em ? hhmm(new Date(t.retomar_em)) : '?'}` });
  for (const o of hojeObjetivos()) out.push({ tipo: 'objetivo', titulo: `🎯 ${o.nome} · ${o.feitos}/${o.total}`, detalhe: o.atrasados.length ? `atrasado: ${o.atrasados[0]}` : `próximo: ${o.proximo}` });
  return out;
}

let timer = null;
function start() { stop(); timer = setInterval(() => { checarManha(); checarPausadas().catch(() => {}); }, 30000); }
function stop() { clearInterval(timer); timer = null; }

const TOOLS = { contexto_vivo, receita_salvar, receitas_ver, objetivo_criar, objetivo_ver, objetivos_listar, objetivo_marco, objetivo_marco_repor, objetivo_editar, objetivo_arquivar, objetivo_desarquivar, tarefa_pausar_cota, tarefa_retomar_agora };
module.exports = { TOOLS, setHooks, start, stop, andamento, pausadas, _t: { parecido, receitasPara, hojeObjetivos, checarManha, checarPausadas, proximaMeiaNoitePacifico, disparar } };
