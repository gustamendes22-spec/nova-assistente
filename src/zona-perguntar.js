// NOVA — a zona azul que pergunta sozinha. O histórico do Gustavo mostrou dois trabalhos repetidos: ligar a vigia dos carros toda manhã,
// perto da mesma hora, e clicar "Saí" e "Estacionei" de novo quando as 4 horas acabavam. Então ela faz duas perguntas:
//  • "Estacionou?" — na hora em que ele costuma estacionar (aprende pelos últimos dias; dá para fixar), um botão por carro;
//  • "Ainda está na vaga?" — 10 minutos antes de a vigia acabar. Sem resposta, continua vigiando mais 1 hora (até 2 vezes):
//    vigiar à toa não custa nada, e deixar de vigiar pode custar uma multa.
// Aparece no robô e no Telegram (cada um desliga sozinho). Os botões só ligam, renovam ou desligam a vigia: não pagam nem emitem nada.
const tools = require('./tools');
const za = require('./zonaazul');
const B = require('./pessoal-base');

const PADRAO = { ligado: true, telegram: true, robo: true, renovar: true, hora: '09:45', hora2: '13:30', dias: [1, 2, 3, 4, 5, 6] };
const JANELA1 = 150, JANELA2 = 90;                    // minutos em que cada pergunta ainda faz sentido (PC ligado mais tarde)
const HORAS = 4, ANTES_MIN = 10, JUNTAR_MIN = 25;     // carros que acabam quase juntos viram uma pergunta só
const EXTRA_MIN = 60, EXTRAS = 2, ATE_TARDE = 19 * 60;
const norm = B.norm, pad = B.pad;
const hhmm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const emMin = h => { const m = String(h || '').match(/^(\d{1,2})[:h](\d{2})?$/); if (!m) return null; const v = +m[1] * 60 + +(m[2] || 0); return v < 1440 && +(m[2] || 0) < 60 ? v : null; };
const deMin = v => pad(Math.floor(v / 60)) + ':' + pad(v % 60);
const e = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];

const C = () => (tools.getConfig().zonaPergunta ||= {});
const op = () => { const c = { ...PADRAO, ...C() }; if (!Array.isArray(c.dias) || !c.dias.length) c.dias = PADRAO.dias; return c; };
const save = () => tools.saveConfig();
let hooks = { telegram: null, mudou: null, travada: () => { try { return require('./security').isLocked(); } catch (_) { return false; } } };
function setHooks(h) { hooks = { ...hooks, ...h }; }

let pend = null, seq = 0, timer = null, ocupado = false, extras = {};      // pend: { id, tipo, t, texto, placas, botoes, msg }
const carros = () => za._t.carros();
const nome = c => c.apelido || c.placa;
const doDia = agora => { const c = C(), d = B.dia(new Date(agora)); if (!c.hoje || c.hoje.data !== d) c.hoje = { data: d, perguntou: 0, nao: false }; return c.hoje; };

/* ---------- a hora em que ele costuma estacionar ---------- */
function anotarChegada(agora = Date.now()) {
  const c = C(), d = new Date(agora), dia = B.dia(d), m = d.getHours() * 60 + d.getMinutes(); if (m > 13 * 60) return;
  c.chegadas = (Array.isArray(c.chegadas) ? c.chegadas : []).filter(x => x && x.dia);
  if (c.chegadas.some(x => x.dia === dia)) return;      // só a primeira do dia
  c.chegadas = [...c.chegadas, { dia, m }].slice(-15); save();
}
function horaDaPergunta() {
  const c = C(); if (c.hora && emMin(c.hora) != null) return { m: emMin(c.hora), de: 'fixa' };
  const l = (c.chegadas || []).map(x => +x.m).filter(x => x > 5 * 60).sort((a, b) => a - b);
  if (l.length < 5) return { m: emMin(PADRAO.hora), de: 'padrao' };
  const meio = l.length % 2 ? l[(l.length - 1) / 2] : (l[l.length / 2 - 1] + l[l.length / 2]) / 2;
  return { m: Math.max(6 * 60, Math.floor((meio - 5) / 5) * 5), de: 'aprendida' };
}

/* ---------- mostrar, trocar e encerrar a pergunta ---------- */
const linhas = p => { const b = p.botoes.map(x => ({ t: x.r, k: `z:${p.id}:${x.k}` })), l = []; for (const x of b) { const u = l[l.length - 1]; if (u && u.length < 2 && (u[0].t + x.t).length < 34) u.push(x); else l.push([x]); } return l; };
async function mostrar(p) {
  pend = p; const c = op();
  if (c.telegram && hooks.telegram) try { p.msg = await hooks.telegram.enviar('🚗 ' + p.texto, linhas(p)); } catch (_) {}
  try { hooks.mudou && hooks.mudou(); } catch (_) {}
}
async function trocar(p, texto, botoes) {
  p.texto = texto; p.botoes = botoes || [];
  if (!p.botoes.length && pend === p) pend = null;
  if (p.msg && hooks.telegram) try { await hooks.telegram.editar(p.msg, '🚗 ' + texto, linhas(p)); } catch (_) {}
  try { hooks.mudou && hooks.mudou(); } catch (_) {}
}
const novo = (tipo, texto, placas, botoes) => ({ id: (++seq).toString(36) + Date.now().toString(36).slice(-4), tipo, t: Date.now(), texto, placas, botoes });

async function perguntarChegada(agora) {
  const l = carros(); if (!l.length) return null; const h = doDia(agora); h.perguntou++; save();
  const botoes = l.length === 1 ? [{ k: 'c0', r: 'Estacionei', pri: 1 }] : [{ k: 't', r: l.length === 2 ? 'Os dois' : 'Todos', pri: 1 }, ...l.map((c, i) => ({ k: 'c' + i, r: nome(c) }))];
  const p = novo('chegou', l.length === 1 ? 'Estacionou? Eu ligo a vigia da zona azul.' : 'Estacionou? Escolha o carro e eu ligo a vigia da zona azul.', l.map(c => c.placa), [...botoes, { k: 'n', r: 'Hoje não' }]);
  p.t = agora; await mostrar(p); return p;
}
async function perguntarRenovar(alvo, agora) {
  const acaba = hhmm(Math.min(...alvo.map(c => Date.parse(c.ate)))), um = alvo.length === 1;
  const botoes = um ? [{ k: 't', r: `Ainda está, mais ${HORAS} h`, pri: 1 }, { k: 'n', r: 'Já saí' }]
    : [{ k: 't', r: alvo.length === 2 ? 'Os dois ainda estão' : 'Todos ainda estão', pri: 1 }, ...alvo.map((c, i) => ({ k: 'c' + i, r: 'Só ' + nome(c) })), { k: 'n', r: 'Já saí' }];
  const p = novo('renovar', `A vigia de ${e(alvo.map(nome))} acaba às ${acaba}. Ainda ${um ? 'está' : 'estão'} na vaga?`, alvo.map(c => c.placa), botoes);
  p.t = agora; await mostrar(p); return p;
}

/* ---------- a resposta (botão do robô ou do Telegram, ou por escrito) ---------- */
async function fazer(tool, args) {                    // como o servidor faz: executa, deixa no registro e dá para desfazer
  const A = (() => { try { return require('./audit'); } catch (_) { return null; } })();
  try { const r = await tools.runTool(tool, args); A && A.registrar(tool, args, true); return r; } catch (x) { A && A.registrar(tool, args, false, x.message); throw x; }
}
async function ligar(placas) {
  const sim = [], nao = [], avisos = []; let ate = '', login = false;
  for (const placa of placas) {
    const c = za._t.acharCarro({ placa }); if (!c) continue;
    if (login) { nao.push(nome(c)); continue; }
    try { const r = await fazer('zona_azul_estacionei', { placa }); if (r.ligado) { sim.push(nome(c)); ate = r.ate; for (const a of r.avisos_em_aberto_agora || []) avisos.push(`${nome(c)}: aviso ${a.aviso} de ${a.data}`); } else { login = !!r.precisa_login; nao.push(nome(c)); } }
    catch (x) { nao.push(`${nome(c)} (${x.message})`); }
  }
  return [sim.length ? `De olho em ${e(sim)} até ${ate}.` : '', avisos.length ? `Atenção, já tem aviso em aberto: ${avisos.join('; ')}.` : '',
    nao.length ? `Não liguei ${e(nao)}.${login ? ' O login do portal caiu: entre na janela que abri no computador e toque de novo ou diga "estacionei".' : ''}` : ''].filter(Boolean).join(' ');
}
async function responder({ id, resposta } = {}) {
  const p = pend; if (!p || (id && id !== p.id)) return { ok: false, resposta: 'Essa pergunta já passou.' };
  if (ocupado) return { ok: false, resposta: 'Só um instante, estou cuidando da resposta anterior.' };
  const k = String(resposta || ''), b = p.botoes.find(x => x.k === k); if (!b && k !== 'x') return { ok: false, resposta: 'Não entendi a resposta.' };
  ocupado = true;
  try {
    if (k === 'x') { await trocar(p, p.texto.split('?')[0] + '? Pergunta fechada.'); return { ok: true, resposta: 'Certo.' }; }
    const qual = k === 't' ? p.placas : k[0] === 'c' ? [p.placas[+k.slice(1)]] : [];
    let texto = '', resto = [];
    if (p.tipo === 'chegou') {
      if (k === 'n') { doDia(Date.now()).nao = true; save(); texto = 'Certo, hoje não pergunto mais. Se estacionar, é só dizer "estacionei".'; }
      else {
        await trocar(p, `Ligando a vigia de ${e(qual.map(x => nome(za._t.acharCarro({ placa: x }) || { placa: x })))}…`, p.botoes); pend = p;
        texto = await ligar(qual);
        // escolheu um carro só: os outros continuam a um toque
        if (k !== 't') resto = p.botoes.filter(x => x.k[0] === 'c' && x.k !== k).map(x => ({ ...x, r: /também$/.test(x.r) ? x.r : x.r + ' também', pri: 0 }));
        if (/^Não liguei/.test(texto)) resto = p.botoes;     // nada ligou: deixa tentar de novo
      }
    } else {
      const fora = p.placas.filter(x => !qual.includes(x));
      if (qual.length) { const r = await fazer('zona_azul_renovar', { placas: qual, horas: HORAS }); texto = `Continuo de olho em ${e(r.renovados)} até ${r.ate}.`; }
      for (const placa of fora) await fazer('zona_azul_sai', { placa });
      if (fora.length) texto = [texto, `Parei de vigiar ${e(fora.map(x => nome(za._t.acharCarro({ placa: x }) || { placa: x })))}.`].filter(Boolean).join(' ');
    }
    await trocar(p, texto, resto); return { ok: true, resposta: texto };
  } catch (x) { await trocar(p, 'Não deu certo: ' + x.message, p.botoes); return { ok: false, resposta: x.message }; }
  finally { ocupado = false; }
}
// resposta escrita no Telegram. "Sim" sozinho não vale: pode ser para outra pergunta. Devolve null se não for para cá
async function porTexto(t) {
  if (!pend) return null; const n = norm(t).replace(/[.!]+$/, ''), tem = k => pend.botoes.some(b => b.k === k);
  let k = null;
  if (/^(os dois|as duas|todos|ambos|os 2)( ainda estao)?$/.test(n) && tem('t')) k = 't';
  else if (pend.tipo === 'chegou' && /^(hoje nao|nao estacionei)$/.test(n)) k = 'n';
  else if (pend.tipo === 'renovar' && /^(ja sai|ja tirei( o carro)?)$/.test(n)) k = 'n';
  else if (pend.tipo === 'renovar' && /^ainda (esta|estao|estou|to)( na vaga)?$/.test(n)) k = 't';
  else { const i = pend.placas.findIndex(x => { const c = za._t.acharCarro({ placa: x }); return c && c.apelido && norm(c.apelido) === n; }); if (i >= 0 && tem('c' + i)) k = 'c' + i; }
  if (!k) return null; const id = pend.id, comMsg = !!pend.msg, r = await responder({ id, resposta: k });
  return comMsg && r.ok ? '🚗 ' + r.resposta : r.resposta;
}

/* ---------- o relógio ---------- */
async function tick(agora = Date.now()) {
  const c = op(); if (ocupado || !c.ligado) return;
  const d = new Date(agora), m = d.getHours() * 60 + d.getMinutes(), l = carros(), ativos = l.filter(x => x.ativo && x.ate && Date.parse(x.ate) > agora);
  // sem resposta até a hora de acabar: continua por mais 1 hora, em vez de parar calada
  if (c.renovar) for (const x of ativos) {
    if (Date.parse(x.ate) - agora > 60000 || !pend || pend.tipo !== 'renovar' || !pend.placas.includes(x.placa)) continue;
    const ch = B.dia(d) + x.placa; if ((extras[ch] || 0) >= EXTRAS || m + EXTRA_MIN > ATE_TARDE) continue;
    const juntos = pend.placas.map(y => za._t.acharCarro({ placa: y })).filter(y => y && y.ativo); for (const y of juntos) { const k = B.dia(d) + y.placa; extras[k] = (extras[k] || 0) + 1; }
    const ate = za.prolongar(juntos.map(y => y.placa), EXTRA_MIN / 60, agora);
    await trocar(pend, `Você não respondeu, então continuo de olho em ${e(juntos.map(nome))} até ${ate}. Ainda ${juntos.length === 1 ? 'está' : 'estão'} na vaga?`, pend.botoes); break;
  }
  if (pend) {
    // outro carro também está para acabar: a pergunta passa a valer para todos
    if (pend.tipo === 'renovar' && c.renovar) { const mais = ativos.filter(x => Date.parse(x.ate) - agora <= ANTES_MIN * 60000 && !pend.placas.includes(x.placa) && (extras[B.dia(d) + x.placa] || 0) < EXTRAS); if (mais.length) { const todos = ativos.filter(x => mais.includes(x) || pend.placas.includes(x.placa)); await trocar(pend, 'Juntei esta pergunta com a do outro carro, logo abaixo.'); return void await perguntarRenovar(todos, agora); } }
    const velha = pend.tipo === 'chegou' ? agora - pend.t > JANELA1 * 60000 : !pend.placas.some(x => { const y = za._t.acharCarro({ placa: x }); return y && y.ativo; });
    if (velha) await trocar(pend, pend.tipo === 'chegou' ? 'Estacionou? (sem resposta)' : 'A vigia acabou. Se ainda estiver na vaga, diga "estacionei".');
    else return;
  }
  if (!l.length || hooks.travada()) return;
  if (c.renovar) {
    const perto = ativos.filter(x => Date.parse(x.ate) - agora <= ANTES_MIN * 60000);
    // já ganhou as horas extras e ninguém respondeu: deixa acabar
    if (perto.some(x => (extras[B.dia(d) + x.placa] || 0) < EXTRAS)) return void await perguntarRenovar(ativos.filter(x => Date.parse(x.ate) - agora <= JUNTAR_MIN * 60000), agora);
  }
  const h = doDia(agora); if (h.nao || ativos.length || !c.dias.includes(d.getDay())) return;
  if (l.some(x => x.inicio && B.dia(new Date(x.inicio)) === h.data)) return;          // hoje ele já estacionou
  const m1 = horaDaPergunta().m, m2 = emMin(c.hora2);
  if (h.perguntou < 1 && m >= m1 && m < m1 + JANELA1) return void await perguntarChegada(agora);
  if (m2 != null && h.perguntou < 2 && m >= m2 && m < m2 + JANELA2 && m2 > m1 + JANELA1) return void await perguntarChegada(agora);
}
// ele mesmo ligou ou desligou a vigia por outro caminho: a pergunta perde o sentido
function mudouVigia(o, c) {
  if (o === 'ligou') { anotarChegada(); delete extras[B.dia() + c.placa]; }
  if (ocupado || !pend) return;
  if (pend.tipo === 'chegou' && o === 'ligou') { const falta = pend.placas.filter(x => { const y = za._t.acharCarro({ placa: x }); return y && !y.ativo; }); trocar(pend, `De olho em ${nome(c)} até ${hhmm(Date.parse(c.ate))}.`, pend.botoes.filter(b => b.k[0] === 'c' && falta.includes(pend.placas[+b.k.slice(1)])).map(b => ({ ...b, r: /também$/.test(b.r) ? b.r : b.r + ' também', pri: 0 }))).catch(() => {}); }
  else if (pend.tipo === 'renovar' && pend.placas.includes(c.placa)) trocar(pend, o === 'saiu' ? `Parei de vigiar ${nome(c)}.` : `Continuo de olho em ${nome(c)} até ${hhmm(Date.parse(c.ate))}.`).catch(() => {});
}
function start() { za.setHooks({ mudouVigia }); if (!timer) timer = setInterval(() => tick().catch(() => {}), 20000); }
function stop() { clearInterval(timer); timer = null; }
// o robô mostra só se ele quiser ver por lá
const estado = () => (pend && op().robo && op().ligado ? { id: pend.id, tipo: pend.tipo, texto: pend.texto, botoes: pend.botoes.map(b => ({ k: b.k, r: b.r, pri: !!b.pri })) } : null);

/* ---------- ferramentas ---------- */
async function zona_azul_perguntas(a = {}) {
  const c = C();
  for (const k of ['ligado', 'telegram', 'robo', 'renovar']) if (a[k] != null) c[k] = a[k] === true || a[k] === 'true';
  if (a.hora != null) { if (!a.hora || /^(auto|automatic[oa]|aprende)/.test(norm(a.hora))) delete c.hora; else { const m = emMin(String(a.hora).trim()); if (m == null) throw new Error('Não entendi o horário (ex.: 09:45).'); c.hora = deMin(m); } }
  if (Object.keys(a).length) { save(); if (!op().ligado && pend) await trocar(pend, 'Perguntas da zona azul desligadas.'); try { hooks.mudou && hooks.mudou(); } catch (_) {} }
  const o = op(), h = horaDaPergunta();
  return { ligado: o.ligado, telegram: o.telegram, robo: o.robo, renovar: o.renovar, hora: deMin(h.m), hora_de: h.de, segunda: o.hora2, dias: o.dias };
}
const zona_azul_responder = a => responder(a);
module.exports = { TOOLS: { zona_azul_perguntas, zona_azul_responder }, start, stop, setHooks, estado, porTexto,
  botao: async (q, x) => { const [, id, k] = String(q.data || '').match(/^z:(\w+):(\w{1,2})$/) || []; const r = await responder({ id: id || '-', resposta: k });
    if (!r.ok && /já passou/.test(r.resposta) && q.message) { await x.api('editMessageReplyMarkup', { chat_id: x.chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {}); await x.send('🚗 ' + r.resposta + ' Se estacionou, me diga "estacionei".'); } },
  _t: { tick, horaDaPergunta, anotarChegada, linhas, get pend() { return pend; }, zera: () => { pend = null; extras = {}; ocupado = false; } } };
