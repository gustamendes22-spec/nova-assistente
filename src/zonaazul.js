// NOVA — zona azul (eFácil São Roque). O app não avisa quando o fiscal registra um aviso de irregularidade,
// e só há 10 minutos para regularizar. Enquanto o usuário estiver estacionado ("estacionei" … "saí"), a NOVA
// abre o portal do eFácil numa janela escondida — com o login que o PRÓPRIO usuário fez nessa janela (a NOVA
// nunca vê nem guarda a senha) — pesquisa a placa como ele faria e avisa alto (voz, tela, Telegram) quando
// aparece um aviso novo que não está "Regularizado"/"Cancelado". Não regulariza (isso custa R$ 10).
// CANCELAR COM E-TÍQUETE (v2.49): emitir um e-Tíquete de R$ 2 dentro dos 10 minutos cancela o aviso sozinho. Com um aviso
// novo, a NOVA abre a emissão já preenchida (placa, 1 hora, saldo) e para no captcha: você digita na janela ou responde a
// imagem no Telegram (aí ela digita a sua resposta e clica em Gerar). Travas: só a placa do aviso, só o valor exato,
// só com saldo, só dentro do prazo, até 3 por dia; ela nunca resolve captcha sozinha nem digita senha.
const tools = require('./tools');

const PORTAL = 'https://www.estacionamentofacil.com.br/efacil/?actusuario/regularizaV2';
const INTERVALO_MIN = 2;          // confere a cada 2 min: sobra tempo dos 10 para agir, sem martelar o site
const HORAS_PADRAO = 4, HORAS_MAX = 12;
const PRAZO_MIN = 10;
const TIQUETE_ANTES_MIN = 10;   // aviso antes do tíquete vencer

const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const Z = () => { const z = (cfg().zonaAzul ||= { placa: '', ativo: false, vistos: [] }); if (z.url && !/^https:\/\/www\./.test(z.url)) delete z.url; return z; };
// VÁRIOS CARROS: o 1º carro continua sendo o próprio cfg.zonaAzul (igual antes); os outros ficam em zonaAzul.outros,
// cada um com os mesmos campos (placa, apelido, ativo, ate, tíquete…). Os avisos já vistos são da conta (lista única).
const MAX_CARROS = 4;
function carros() { const z = Z(); if (!Array.isArray(z.outros)) z.outros = []; return [z, ...z.outros].filter(c => c.placa); }
const nomeCarro = c => c.apelido ? `${c.apelido} (${c.placa})` : c.placa;
const soPlaca = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// acha o carro pela placa, pelo apelido ou por um texto que cite um deles ("estacionei o carro da esposa")
function acharCarro({ placa, carro } = {}) {
  const l = carros();
  if (placa) { const p = soPlaca(placa); const c = l.find(x => soPlaca(x.placa) === p); if (c) return c; }
  if (carro) {
    const t = norm(carro), tp = soPlaca(carro);
    const c = l.find(x => x.apelido && norm(x.apelido) === t) || l.find(x => soPlaca(x.placa) && tp.includes(soPlaca(x.placa)))
      || l.find(x => x.apelido && t.includes(norm(x.apelido)))
      || l.find(x => x.apelido && norm(x.apelido).split(' ').filter(w => w.length > 3 && !/^(carro|moto)$/.test(w)).some(w => new RegExp('\\b' + w + '\\b').test(t)));
    if (c) return c;
  }
  return null;
}
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
let hooks = { lerPortal: null, abrirPortal: null, hud: null, telegram: null, notify: null, prepararEmissao: null, emitir: null, telegramFoto: null, mudouVigia: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

function placaOk(p) {
  const s = String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(s)) throw new Error('Placa inválida (ex.: ABC-1234 ou ABC1D23).');
  return s.slice(0, 3) + '-' + s.slice(3);
}
const resolvido = sit => /regulariz|cancelad|pago|quitad/.test(norm(sit));
const hhmm = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// "29/11/2026 14:32" → Date (horário local)
function dataDoAviso(s) {
  const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})\D+(\d{1,2}):(\d{2})/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) : null;
}

async function ler(z = Z()) {
  if (!hooks.lerPortal) throw new Error('O portal só pode ser lido com a NOVA aberta no PC.');
  const r = await hooks.lerPortal({ placa: z.placa, url: Z().url || PORTAL });
  if (r.precisaLogin) {
    // guarda ONDE caiu (sem dados pessoais) para entender por que o portal pediu login
    try { const zz = Z(); zz.ultimoLogin = { quando: new Date().toISOString(), onde: r.onde || '', senha_na_tela: !!r.senha_na_tela }; save(); } catch (_) {}
    const e = new Error(r.sem_cidade ? 'O portal do eFácil perdeu a cidade e o login. Na janela que abri: Praças de Estacionamento → São Roque → Entrar.' : 'Você não está logado no portal do eFácil nesta janela da NOVA.' + (r.onde ? ` (o portal abriu: ${r.onde})` : '')); e.login = true; throw e;
  }
  // as células da tabela vêm com quebras de linha ("24/11/2026\n12:54"): deixa tudo numa linha só
  const linhas = (r.linhas || []).filter(l => l.aviso).map(l => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, String(v || '').replace(/\s+/g, ' ').trim()])));
  // confere que a tabela é mesmo da placa pesquisada (se a pesquisa não trocou de placa, não vigia o carro errado em silêncio)
  const so = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const alvo = so(z.placa), comPlaca = linhas.filter(l => so(l.placa));
  if (comPlaca.length && !comPlaca.some(l => so(l.placa) === alvo)) throw new Error(`o portal mostrou avisos de outra placa (${comPlaca[0].placa}), não da ${z.placa}. Tente de novo em instantes.`);
  return linhas.filter(l => !so(l.placa) || so(l.placa) === alvo);
}

function alertar(av, z = Z()) {
  const varios = carros().length > 1;
  const dt = dataDoAviso(av.data);
  const limite = dt ? new Date(dt.getTime() + PRAZO_MIN * 60000) : new Date(Date.now() + PRAZO_MIN * 60000);
  const resta = Math.round((limite - Date.now()) / 60000);
  const texto = `ATENÇÃO: aviso de zona azul ${varios && z.apelido ? 'no ' + z.apelido + ', placa ' : 'na placa '}${z.placa}${av.local ? ' em ' + av.local : ''}. ` +
    (resta > 0 ? `Você tem até ${hhmm(limite)} (uns ${resta} minuto${resta === 1 ? '' : 's'}) para regularizar.` : `O prazo de ${PRAZO_MIN} minutos pode já ter passado (aviso das ${dt ? hhmm(dt) : '?'}).`);
  tools.pushEvent('zona_azul', texto, { aviso: av.aviso, ate: limite.toISOString() });
  try { hooks.hud && hooks.hud({ id: 'za-' + av.aviso, tipo: 'lembrete', texto: '🚗 ' + texto, quando: 'ZONA AZUL · até ' + hhmm(limite), ate: limite.toISOString(), semAdiar: true, acoes: [{ rotulo: 'Abrir o portal', cmd: 'zona_azul_portal' }] }); } catch (_) {}
  try { hooks.notify && hooks.notify('Zona azul — ' + z.placa, texto); } catch (_) {}
  // só o robô aberto (cérebro fechado ou bloqueado): o robô fala "Alerta zona azul" em voz alta
  try { hooks.alertaRobo && hooks.alertaRobo(texto); } catch (_) {}
  try { hooks.telegram && hooks.telegram(`🚨 ${texto}\n${av.motivo ? 'Motivo: ' + av.motivo + '\n' : ''}Aviso ${av.aviso}${cancelamento().ligado && hooks.prepararEmissao ? '\nVou abrir a emissão do e-Tíquete para cancelar (R$ ' + reais(cancelamento().valor) + ').' : '\nRegularizar: ' + (Z().url || PORTAL)}`); } catch (_) {}
  // ligação no celular (CallMeBot, se ele ligou): texto curto, sem nome, só o final da placa
  try { const lg = require('./ligacao'); lg.ligar({ chave: 'za-' + av.aviso, texto: `Atenção. Aviso de zona azul no carro de placa ${lg.placaCurta(z.placa)}. ${resta > 0 ? 'Você tem até ' + hhmm(limite) + ' para regularizar.' : 'O prazo pode já ter passado.'}` }).catch(() => {}); } catch (_) {}
  if (resta > 0) prepararCancelamento(av, z, limite.getTime()).catch(() => {});
  return texto;
}

async function conferir(z = Z()) {
  const conta = Z();
  const linhas = await ler(z);
  const vistos = new Set(conta.vistos || []);
  const novos = linhas.filter(l => !vistos.has(l.aviso) && !resolvido(l.situacao));
  for (const l of linhas) vistos.add(l.aviso);
  conta.vistos = [...vistos].slice(-2000);
  z.ultimaVez = new Date().toISOString(); z.erro = null; z.falhas = 0; z.avisouLogin = false;
  const textos = novos.map(av => alertar(av, z));
  if (novos.length) z.ultimoAviso = new Date().toISOString();
  const esp = conta.aguardandoCancelamento && linhas.find(l => l.aviso === conta.aguardandoCancelamento);
  if (esp && resolvido(esp.situacao)) { conta.aguardandoCancelamento = null; const t = `✅ O aviso ${esp.aviso} da placa ${z.placa} aparece como "${esp.situacao}" no portal.`; tools.pushEvent('zona_azul', t); try { hooks.telegram && hooks.telegram(t); } catch (_) {} }
  if (pend && linhas.some(l => l.aviso === pend.aviso && resolvido(l.situacao))) pend = null;   // ele mesmo emitiu na janela
  save();
  return { linhas, novos, textos };
}

/* ---------- cancelar o aviso com um e-Tíquete (o captcha é sempre com o usuário) ---------- */
const VALOR_PADRAO = 2, MAX_DIA = 3, TENTATIVAS = 3;
const reais = v => (+v).toFixed(2).replace('.', ',');
const diaHoje = () => new Date().toISOString().slice(0, 10);
function cancelamento() { const z = Z(); return { ligado: z.cancelarComTiquete !== false, valor: +z.valorTiquete > 0 ? +z.valorTiquete : VALOR_PADRAO }; }
let pend = null;   // { aviso, placa, limite, tentativas, saldo }
function avisarTudo(t, tg = true) {
  tools.pushEvent('zona_azul', t);
  try { hooks.hud && hooks.hud({ id: 'za-tq-emissao', tipo: 'lembrete', texto: '🚗 ' + t, quando: 'ZONA AZUL · E-TÍQUETE', semAdiar: true }); } catch (_) {}
  if (tg) try { hooks.telegram && hooks.telegram(t); } catch (_) {}
}
async function prepararCancelamento(av, z, limite, novaTentativa) {
  const c = cancelamento(); if (!c.ligado || !hooks.prepararEmissao) return { pulado: true };
  const conta = Z();
  if (!novaTentativa) {
    const cont = conta.tiquetesAuto && conta.tiquetesAuto.dia === diaHoje() ? conta.tiquetesAuto.n : 0;
    if (cont >= MAX_DIA) { avisarTudo(`Já emiti ${cont} e-Tíquetes para cancelar avisos hoje (limite ${MAX_DIA}). Este você resolve no app.`); return { limite: true }; }
  }
  if (Date.now() > limite - 45000) { avisarTudo('Não dá mais tempo de cancelar com e-Tíquete (passou dos 10 minutos).'); return { tarde: true }; }
  let r;
  try { r = await hooks.prepararEmissao({ placa: z.placa, url: conta.url || PORTAL, urlEmissao: conta.urlEmissao, valor: c.valor }); }
  catch (e) { avisarTudo(`Não consegui abrir a emissão do e-Tíquete (${e.message}). Emita pelo app para cancelar o aviso.`); return { erro: e.message }; }
  if (r.precisaLogin) { avisarTudo('O login do portal caiu: abri a janela para você entrar e emitir o e-Tíquete.'); return { login: true }; }
  if (r.url && /estacionamentofacil\.com\.br/.test(r.url)) { conta.urlEmissao = r.url; save(); }
  const so = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const problema = so(r.placa) !== so(z.placa) ? `a placa na tela é ${r.placa || '?'}, não ${z.placa}`
    : r.total == null || Math.abs(r.total - c.valor) > 0.001 ? `o total na tela é R$ ${r.total == null ? '?' : reais(r.total)}, não R$ ${reais(c.valor)} (tarifa: ${r.tarifa || '?'}; períodos: ${r.periodos || '?'}${(r.opcoesTarifa || []).length ? '; opções de tarifa: ' + r.opcoesTarifa.join(' | ') : ''})`
    : !/saldo/i.test(r.pagamento || '') ? 'não consegui escolher "Utilizar saldo atual"'
    : r.saldo != null && r.saldo < c.valor ? `o saldo é R$ ${reais(r.saldo)}, menor que R$ ${reais(c.valor)}: compre crédito ou emita pelo app`
    : !r.temCaptcha || !r.temBotao ? 'não achei o captcha ou o botão Gerar' : '';
  if (problema) { pend = null; avisarTudo(`Não vou emitir o e-Tíquete: ${problema}.`); return { problema }; }
  pend = { aviso: av.aviso, placa: z.placa, limite, tentativas: novaTentativa ? pend.tentativas : 0, saldo: r.saldo };
  const ate = hhmm(new Date(limite));
  avisarTudo(`Abri a emissão do e-Tíquete já preenchida (placa ${z.placa}, 1 hora, R$ ${reais(c.valor)} do saldo${r.saldo != null ? ' de R$ ' + reais(r.saldo) : ''}). Digite o captcha na janela e clique em "Gerar e-Tíquete" até ${ate}${r.captchaPng && hooks.telegramFoto ? ' — ou responda o captcha no Telegram' : ''}.`, false);
  if (r.captchaPng && hooks.telegramFoto) { try { await hooks.telegramFoto(r.captchaPng, `${novaTentativa ? 'Captcha novo. ' : ''}Para CANCELAR o aviso ${av.aviso} (até ${ate}): responda com as letras/números desta imagem (maiúsculas). Vou usar R$ ${reais(c.valor)} do saldo${r.saldo != null ? ' (saldo R$ ' + reais(r.saldo) + ')' : ''}. Responda "não" para não emitir.`); } catch (_) {} }
  else try { hooks.telegram && hooks.telegram(`Para cancelar o aviso ${av.aviso}, emita o e-Tíquete de R$ ${reais(c.valor)} até ${ate} (abri a tela no PC; o captcha é com você).`); } catch (_) {}
  return { pronto: true, saldo: r.saldo, total: r.total };
}
// resposta do usuário ao captcha (Telegram ou "o captcha é …" na NOVA). Devolve a mensagem para ele, ou null se não for para cá
async function responderCaptcha(texto) {
  if (!pend) return null;
  const t = String(texto || '').trim();
  if (/^(n[aã]o|n|cancela|deixa|nao emite|não emite)$/i.test(t)) { pend = null; return 'Certo, não emiti o e-Tíquete.'; }
  if (!/^[A-Za-z0-9]{4,8}$/.test(t)) return null;
  if (Date.now() > pend.limite) { pend = null; return 'Passou o prazo de 10 minutos: não emiti (o aviso não seria mais cancelado).'; }
  if (!hooks.emitir) { pend = null; return 'A emissão só funciona com a NOVA aberta no PC.'; }
  const c = cancelamento(), p = pend; p.tentativas++;
  let r; try { r = await hooks.emitir({ placa: p.placa, captcha: t.toUpperCase(), valor: c.valor }); } catch (e) { pend = null; return `Não consegui emitir: ${e.message}`; }
  if (r.recusado) { pend = null; return `Não emiti: ${r.recusado}.`; }
  const tx = String(r.texto || ''), n = norm(tx);
  const capErrado = /(captcha|codigo)[^.]{0,40}(invalid|incorret|errad|nao confere)|(invalid|incorret|errad)[^.]{0,40}(captcha|codigo)/.test(n);
  const ok = !capErrado && /sucesso|gerad[oa]|emitid[oa]/.test(n) && !/insuficiente|erro/.test(n);
  if (ok) {
    pend = null;
    const conta = Z(); conta.tiquetesAuto = { dia: diaHoje(), n: (conta.tiquetesAuto && conta.tiquetesAuto.dia === diaHoje() ? conta.tiquetesAuto.n : 0) + 1 };
    conta.aguardandoCancelamento = p.aviso;
    const carro = acharCarro({ placa: p.placa }); if (carro) { carro.tiqueteAte = new Date(Date.now() + 60 * 60000).toISOString(); carro.tiqueteAvisado = false; carro.ultimoCiclo = 0; }
    save();
    tools.pushEvent('zona_azul', `e-Tíquete de R$ ${reais(c.valor)} emitido para ${p.placa}. Vou conferir se o aviso ${p.aviso} foi cancelado.`);
    return `✅ e-Tíquete gerado (R$ ${reais(c.valor)}, 1 hora, placa ${p.placa}). Vou conferir no portal se o aviso ${p.aviso} foi cancelado e te aviso antes do tíquete vencer.`;
  }
  if (capErrado && p.tentativas < TENTATIVAS && Date.now() < p.limite - 45000) {
    const z = acharCarro({ placa: p.placa }) || Z();
    const nv = await prepararCancelamento({ aviso: p.aviso }, z, p.limite, true).catch(() => null);
    return nv && nv.pronto ? 'O captcha não conferiu. Mandei um novo: responda com as letras dele.' : 'O captcha não conferiu e não consegui um novo. Emita pelo app.';
  }
  pend = null;
  return `Não consegui emitir o e-Tíquete. O portal respondeu: "${tx.replace(/\s+/g, ' ').slice(0, 160)}". Emita pelo app para cancelar o aviso.`;
}
let rodando = false, timer = null;
function avisoTiquete(agora = Date.now(), z = Z()) {
  const varios = carros().length > 1; if (!z.tiqueteAte || z.tiqueteAvisado) return null;
  const fim = Date.parse(z.tiqueteAte), falta = fim - agora;
  if (falta > TIQUETE_ANTES_MIN * 60000) return null;
  z.tiqueteAvisado = true; save();
  if (falta < -5 * 60000) return null;   // NOVA estava fechada quando venceu: não avisa atrasado demais
  const min = Math.max(0, Math.round(falta / 60000));
  const qual = z.placa ? ' (' + (varios ? nomeCarro(z) : z.placa) + ')' : '';
  const t = min > 0 ? `Seu tíquete da zona azul${qual} vence às ${hhmm(new Date(fim))}, daqui a ${min} minuto${min === 1 ? '' : 's'}. Renove no app se ainda for ficar.` : `Seu tíquete da zona azul${qual} venceu agora (${hhmm(new Date(fim))}). Renove no app se ainda estiver na vaga.`;
  tools.pushEvent('zona_azul', t, { tiquete: true });
  try { hooks.hud && hooks.hud({ id: 'za-tq-' + z.tiqueteAte, tipo: 'lembrete', texto: '⏱ ' + t, quando: 'ZONA AZUL · TÍQUETE', semAdiar: true }); } catch (_) {}
  try { hooks.notify && hooks.notify('Zona azul — tíquete', t); } catch (_) {}
  try { hooks.telegram && hooks.telegram('⏱ ' + t); } catch (_) {}
  return t;
}
// confere todos os carros com vigia ligada, um depois do outro (a mesma janela do portal)
async function ciclo(agora = Date.now()) {
  const l = carros(); if (!l.length) { avisoTiquete(agora); return; }
  for (const c of l) avisoTiquete(agora, c);
  if (rodando) return;
  for (const c of l) await cicloCarro(c, agora);
}
async function cicloCarro(z, agora) {
  if (rodando || !z.ativo) return;
  if (z.ate && agora > Date.parse(z.ate)) {
    z.ativo = false; save();
    tools.pushEvent('zona_azul_fim', `Parei de vigiar a zona azul ${carros().length > 1 ? 'do ' + nomeCarro(z) : 'da placa ' + z.placa}: passou o tempo que você pediu. Se ainda estiver estacionado, é só dizer "estacionei" de novo.`);
    return;
  }
  if (agora - (z.ultimoCiclo || 0) < INTERVALO_MIN * 60000 - 5000) return;
  z.ultimoCiclo = agora; rodando = true;
  try { await conferir(z); }
  catch (e) {
    z.erro = e.message; z.falhas = (z.falhas || 0) + 1; save();
    // sessão caiu: avisa uma vez (com Telegram, porque ele pode estar longe do PC) e segue tentando
    if (e.login && !z.avisouLogin) { z.avisouLogin = true; save(); const t = 'O login do portal da zona azul caiu, então não consigo conferir os avisos. Abra a NOVA e diga "entrar no portal da zona azul".'; tools.pushEvent('zona_azul_erro', t); try { hooks.telegram && hooks.telegram('⚠ ' + t); } catch (_) {} }
    else if (!e.login && z.falhas === 3) { const t = `Não estou conseguindo ler o portal da zona azul (${e.message}). Sigo tentando.`; tools.pushEvent('zona_azul_erro', t); try { hooks.telegram && hooks.telegram('⚠ ' + t); } catch (_) {} }
  } finally { rodando = false; }
}
// a NOVA estava fechada quando a vigia acabou: ao abrir, não mostra como ligada (era o que obrigava a clicar "Saí" antes de "Estacionei")
function expirar(agora = Date.now()) { let n = 0; for (const c of carros()) if (c.ativo && c.ate && agora > Date.parse(c.ate)) { c.ativo = false; n++; } if (n) save(); return n; }
function start() { try { expirar(); } catch (_) {} if (!timer) timer = setInterval(() => ciclo().catch(() => {}), 30000); }
function stop() { clearInterval(timer); timer = null; }

// mais tempo de vigia para quem continua na vaga (sem desligar e ligar de novo)
const contar = (o, c) => { try { hooks.mudouVigia && hooks.mudouVigia(o, c); } catch (_) {} };
function prolongar(placas, horas = HORAS_PADRAO, agora = Date.now()) {
  const ate = new Date(agora + Math.min(HORAS_MAX, Math.max(0.25, +horas || HORAS_PADRAO)) * 3600e3).toISOString();
  for (const c of carros()) if (placas.includes(c.placa)) c.ate = ate;
  save(); return hhmm(new Date(ate));
}
const TODOS = /\b(os dois|as duas|os 2|ambos|todos( os carros)?|os carros)\b/;

/* ---------- ferramentas ---------- */
async function zona_azul_renovar({ placas, placa, carro, horas } = {}) {
  const l = carros().filter(c => c.ativo); if (!l.length) throw new Error('Nenhuma vigia está ligada. Diga "estacionei" para ligar.');
  const um = placa || carro ? acharCarro({ placa, carro }) : null, alvo = Array.isArray(placas) && placas.length ? l.filter(c => placas.includes(c.placa)) : um ? l.filter(c => c === um) : l;
  if (!alvo.length) throw new Error('A vigia desse carro não está ligada.');
  const ate = prolongar(alvo.map(c => c.placa), horas); for (const c of alvo) contar('ligou', c);
  return { ate, renovados: alvo.map(c => c.apelido || c.placa) };
}
// "estacionei os dois": liga um depois do outro (a mesma janela do portal)
async function estacionarTodos(horas) {
  const l = carros(), r = []; for (const c of l) { const x = await zona_azul_estacionei({ placa: c.placa, horas }); if (x.precisa_login) return x; r.push(x); }
  return { ...r[r.length - 1], placa: l.map(c => c.placa).join(' e '), carro: l.map(nomeCarro).join(' e '), apelido: undefined, todos: l.map(c => c.apelido || c.placa), outros_vigiando: [], avisos_no_historico: r.reduce((n, x) => n + x.avisos_no_historico, 0), avisos_em_aberto_agora: r.flatMap(x => x.avisos_em_aberto_agora) };
}
async function zona_azul_estacionei({ placa, carro, horas } = {}) {
  if (!placa && carro && carros().length > 1 && TODOS.test(norm(carro))) return estacionarTodos(horas);
  const z = Z(); let c = acharCarro({ placa, carro });
  if (!c && placa) {
    const p = placaOk(placa);
    if (!z.placa) { z.placa = p; c = z; }
    else if (carros().length >= MAX_CARROS) throw new Error(`Já tenho ${MAX_CARROS} carros cadastrados. Tire um antes ("zona azul: remover carro …").`);
    else { c = { placa: p, apelido: '', ativo: false }; z.outros.push(c); save(); }
  }
  if (!c) {
    const l = carros();
    if (!l.length) return { ligado: false, precisa_placa: true, instrucao: 'Pergunte só a placa do carro e, quando ele responder, chame zona_azul_estacionei de novo com a placa.' };
    if (l.length === 1) c = l[0];
    else return { ligado: false, precisa_carro: true, carros: l.map(x => ({ placa: x.placa, apelido: x.apelido || '' })), instrucao: `Pergunte qual carro: ${l.map(nomeCarro).join(' ou ')}. Depois chame de novo com a placa.` };
  }
  const h = Math.min(HORAS_MAX, Math.max(0.25, +horas || HORAS_PADRAO));
  // primeira leitura: confirma o login e marca os avisos antigos como já vistos (não avisa do passado)
  let linhas;
  try { linhas = await ler(c); }
  catch (e) {
    if (e.login) { try { hooks.abrirPortal && hooks.abrirPortal(z.url || PORTAL); } catch (_) {} return { ligado: false, precisa_login: true, instrucao: 'Abri o portal do eFácil numa janela da NOVA. Peça para ele fazer o login ali (se aparecer a página geral: Praças de Estacionamento → São Roque → Entrar; a NOVA não vê a senha) e depois dizer "estacionei" de novo.' }; }
    throw e;
  }
  const abertos = linhas.filter(l => !resolvido(l.situacao));
  z.vistos = [...new Set([...(z.vistos || []), ...linhas.map(l => l.aviso)])].slice(-2000);
  Object.assign(c, { ativo: true, inicio: new Date().toISOString(), ate: new Date(Date.now() + h * 3600e3).toISOString(), ultimoCiclo: Date.now(), ultimaVez: new Date().toISOString(), erro: null, falhas: 0, avisouLogin: false });
  save(); contar('ligou', c);
  let saldo; const cc = cancelamento();
  // (o "Estacionei" NÃO abre mais a tela de emissão só para ler o saldo: navegar pelo e-Tíquete no meio da vigia
  //  tirava o portal da tela de "Regularizar" e as conferências seguintes não achavam a pesquisa. O saldo é lido
  //  só quando chega um aviso de verdade.)
  return { ligado: true, placa: c.placa, saldo: saldo != null ? 'R$ ' + reais(saldo) : undefined, saldo_baixo: saldo != null && saldo < cc.valor ? true : undefined, apelido: c.apelido || undefined, carro: nomeCarro(c), confere_a_cada_min: INTERVALO_MIN, ate: hhmm(new Date(c.ate)), telegram: !!(cfg().telegram && cfg().telegram.chatId),
    outros_vigiando: carros().filter(x => x !== c && x.ativo).map(nomeCarro),
    avisos_no_historico: linhas.length, avisos_em_aberto_agora: abertos.map(l => ({ aviso: l.aviso, data: l.data, local: l.local, motivo: l.motivo, situacao: l.situacao })),
    instrucao: [abertos.length ? 'Existe aviso que não está regularizado: conte isso a ele já.' : '', saldo != null && saldo < cc.valor ? `O saldo do eFácil é R$ ${reais(saldo)}: se vier um aviso não dá para cancelar com o e-Tíquete de R$ ${reais(cc.valor)}. Avise para ele comprar crédito.` : ''].filter(Boolean).join(' ') || undefined };
}
// sem dizer o carro: desliga todos (como antes); com placa/apelido: só aquele
async function zona_azul_sai({ placa, carro } = {}) {
  const c = acharCarro({ placa, carro });
  if ((placa || carro) && !c && carros().length > 1) throw new Error(`Não achei esse carro. Tenho: ${carros().map(nomeCarro).join(', ')}.`);
  const alvo = c ? [c] : carros(), estavam = alvo.filter(x => x.ativo);
  for (const x of alvo) x.ativo = false;
  if (!carros().length) Z().ativo = false;
  save(); for (const x of estavam) contar('saiu', x);
  return { desligado: true, estava_ligado: estavam.length > 0, placa: (c || estavam[0] || Z()).placa || undefined, desligados: estavam.map(nomeCarro), ainda_vigiando: carros().filter(x => x.ativo).map(nomeCarro) };
}
const statusCarro = z => ({ placa: z.placa, apelido: z.apelido || undefined, ligado: !!z.ativo, ate: z.ativo && z.ate ? hhmm(new Date(z.ate)) : undefined, ultima_conferida: z.ativo && z.ultimaVez ? hhmm(new Date(z.ultimaVez)) : undefined, tiquete_ate: z.tiqueteAte && Date.parse(z.tiqueteAte) > Date.now() ? hhmm(new Date(z.tiqueteAte)) : undefined, erro: z.ativo && z.erro || undefined });
async function zona_azul_status() {
  const z = Z(), l = carros(), ativo = l.find(c => c.ativo) || z;
  return { ligado: l.some(c => c.ativo), placa: ativo.placa || undefined, ate: ativo.ativo && ativo.ate ? hhmm(new Date(ativo.ate)) : undefined, ultima_conferida: ativo.ultimaVez ? hhmm(new Date(ativo.ultimaVez)) : undefined, ultimo_aviso: z.ultimoAviso || undefined, erro: ativo.erro || undefined,
    carros: l.length > 1 ? l.map(statusCarro) : undefined };
}
async function zona_azul_conferir_agora({ placa, carro } = {}) {
  const l = carros(); if (!l.length) throw new Error('Ainda não sei a placa. Diga "estacionei, placa …".');
  const c = acharCarro({ placa, carro });
  const alvo = c ? [c] : l, res = [];
  for (const x of alvo) { const r = await conferir(x); res.push({ placa: x.placa, apelido: x.apelido || undefined, avisos: r.linhas.slice(0, 8).map(a => ({ aviso: a.aviso, data: a.data, local: a.local, motivo: a.motivo, situacao: a.situacao })), novos: r.novos.length }); }
  return alvo.length === 1 ? res[0] : { placa: res[0].placa, avisos: res[0].avisos, novos: res.reduce((n, r) => n + r.novos, 0), carros: res };
}
// cadastro dos carros: listar, adicionar (placa + apelido), dar apelido, remover
async function zona_azul_carros({ adicionar, apelido, placa, remover } = {}) {
  const z = Z(); carros();
  if (adicionar || (placa && !acharCarro({ placa }))) {
    const p = placaOk(adicionar || placa);
    if (acharCarro({ placa: p })) throw new Error(`A placa ${p} já está cadastrada.`);
    if (!z.placa) Object.assign(z, { placa: p, apelido: String(apelido || '').trim().slice(0, 30) });
    else { if (carros().length >= MAX_CARROS) throw new Error(`Cabem até ${MAX_CARROS} carros.`); z.outros.push({ placa: p, apelido: String(apelido || '').trim().slice(0, 30), ativo: false }); }
  } else if (placa && apelido != null) { const c = acharCarro({ placa }); c.apelido = String(apelido).trim().slice(0, 30); }
  if (remover) {
    const c = acharCarro({ placa: remover, carro: remover }); if (!c) throw new Error('Não achei esse carro.');
    if (c === z) {   // o 1º sai: o próximo vira o principal (com os dados dele)
      const prox = z.outros.shift();
      const manter = { vistos: z.vistos, url: z.url, outros: z.outros };
      for (const k of Object.keys(z)) delete z[k];
      Object.assign(z, prox || { placa: '', ativo: false }, manter);
    } else z.outros = z.outros.filter(x => x !== c);
  }
  save();
  return { carros: carros().map(statusCarro) };
}
async function zona_azul_entrar() {
  if (!hooks.abrirPortal) throw new Error('Só funciona com a NOVA aberta no PC.');
  hooks.abrirPortal(Z().url || PORTAL);
  return { aberto: true, instrucao: 'Abri o portal do eFácil numa janela da NOVA. Ele faz o login ali mesmo (a NOVA não vê a senha); o login fica guardado só nessa janela.' };
}

// resumo curto para a tela (entalhe e Central): só quando a vigia está ligada (ou há tíquete)
function resumoCarro(z) {
  const tq = z.tiqueteAte && Date.parse(z.tiqueteAte) > Date.now() - 5 * 60000 ? hhmm(new Date(z.tiqueteAte)) : '';
  if (!z.ativo) return tq ? { soTiquete: true, placa: z.placa, apelido: z.apelido || '', tiquete: tq } : null;
  const prox = z.ultimoCiclo ? new Date(z.ultimoCiclo + INTERVALO_MIN * 60000) : null;
  return { placa: z.placa, apelido: z.apelido || '', tiquete: tq, ate: z.ate ? hhmm(new Date(z.ate)) : '', ultima: z.ultimaVez ? hhmm(new Date(z.ultimaVez)) : '', proxima: prox ? hhmm(prox) : '', erro: z.erro || '', a_cada_min: INTERVALO_MIN };
}
function resumo() {
  const z = cfg().zonaAzul; if (!z) return null;
  const l = [z, ...(Array.isArray(z.outros) ? z.outros : [])].filter(c => c.placa || c === z);
  const rs = l.map(resumoCarro).filter(Boolean);
  if (!rs.length) return null;
  const r = rs.find(x => !x.soTiquete) || rs[0];
  return rs.length > 1 ? { ...r, placa: rs.map(x => x.apelido || x.placa).join(' + '), varios: rs } : r;
}
// para o cartão do robô: todos os carros cadastrados, cada um com o seu estado
function carrosTela() { return carros().map(c => ({ placa: c.placa, apelido: c.apelido || '', ...(resumoCarro(c) || {}), ativo: !!c.ativo })); }
// "ativei a zona azul por 1 hora" / "meu tíquete vence às 15:30": avisa 10 min antes de vencer
async function zona_azul_tiquete({ minutos, ate, cancelar = false, placa, carro } = {}) {
  // de qual carro: o dito; senão o único com vigia ligada; senão o principal
  const l = carros(), ativos = l.filter(c => c.ativo);
  const z = acharCarro({ placa, carro }) || (ativos.length === 1 ? ativos[0] : null) || Z();
  if (cancelar) { delete z.tiqueteAte; z.tiqueteAvisado = false; save(); return { cancelado: true }; }
  let fim;
  if (ate) { const m = String(ate).match(/(\d{1,2})[:h](\d{2})?/); if (!m) throw new Error('Não entendi o horário (ex.: 15:30).'); fim = new Date(); fim.setHours(+m[1], +(m[2] || 0), 0, 0); if (fim < Date.now() - 60000) fim.setDate(fim.getDate() + 1); }
  else { const mn = +minutos; if (!(mn > 0 && mn <= 12 * 60)) throw new Error('Por quanto tempo você ativou o tíquete?'); fim = new Date(Date.now() + mn * 60000); }
  z.tiqueteAte = fim.toISOString(); z.tiqueteAvisado = false; save();
  const aviso = new Date(fim.getTime() - TIQUETE_ANTES_MIN * 60000);
  return { tiquete_ate: hhmm(fim), aviso_as: hhmm(aviso < new Date() ? new Date() : aviso), vigia_ligada: !!z.ativo, carro: l.length > 1 ? nomeCarro(z) : undefined, telegram: !!(cfg().telegram && cfg().telegram.chatId) };
}
async function zona_azul_cancelamento({ ligado, valor } = {}) {
  const z = Z(); if (ligado != null) z.cancelarComTiquete = !!ligado;
  if (valor != null) { const v = +String(valor).replace(',', '.'); if (!(v > 0 && v <= 10)) throw new Error('Valor do e-Tíquete inválido (até R$ 10).'); z.valorTiquete = v; }
  save(); const c = cancelamento(); return { ligado: c.ligado, valor: 'R$ ' + reais(c.valor), pendente: pend ? { aviso: pend.aviso, ate: hhmm(new Date(pend.limite)) } : null, hoje: z.tiquetesAuto && z.tiquetesAuto.dia === diaHoje() ? z.tiquetesAuto.n : 0, limite_dia: MAX_DIA };
}
async function zona_azul_captcha({ texto } = {}) { const r = await responderCaptcha(texto); return { resposta: r || 'Não há e-Tíquete esperando captcha agora.' }; }
const TOOLS = { zona_azul_cancelamento, zona_azul_captcha, zona_azul_carros, zona_azul_tiquete, zona_azul_estacionei, zona_azul_renovar, zona_azul_sai, zona_azul_status, zona_azul_conferir_agora, zona_azul_entrar };
module.exports = { TOOLS, start, stop, setHooks, prolongar, resumo, carrosTela, PORTAL, responderCaptcha, _t: { expirar, prepararCancelamento, get pend() { return pend; }, set pend(v) { pend = v; }, cancelamento, acharCarro, carros, ciclo, conferir, placaOk, dataDoAviso, resolvido, avisoTiquete } };
