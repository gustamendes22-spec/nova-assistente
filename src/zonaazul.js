// NOVA — zona azul (eFácil São Roque). O app não avisa quando o fiscal registra um aviso de irregularidade,
// e só há 10 minutos para regularizar. Enquanto o usuário estiver estacionado ("estacionei" … "saí"), a NOVA
// abre o portal do eFácil numa janela escondida — com o login que o PRÓPRIO usuário fez nessa janela (a NOVA
// nunca vê nem guarda a senha) — pesquisa a placa como ele faria e avisa alto (voz, tela, Telegram) quando
// aparece um aviso novo que não está "Regularizado"/"Cancelado". Só leitura: não paga, não regulariza nada.
const tools = require('./tools');

const PORTAL = 'https://www.estacionamentofacil.com.br/efacil/?actusuario/regularizaV2';
const INTERVALO_MIN = 2;          // confere a cada 2 min: sobra tempo dos 10 para agir, sem martelar o site
const HORAS_PADRAO = 4, HORAS_MAX = 12;
const PRAZO_MIN = 10;
const TIQUETE_ANTES_MIN = 10;   // aviso antes do tíquete vencer

const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const Z = () => { const z = (cfg().zonaAzul ||= { placa: '', ativo: false, vistos: [] }); if (z.url && !/^https:\/\/www\./.test(z.url)) delete z.url; return z; };
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
let hooks = { lerPortal: null, abrirPortal: null, hud: null, telegram: null, notify: null };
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

async function ler() {
  const z = Z();
  if (!hooks.lerPortal) throw new Error('O portal só pode ser lido com a NOVA aberta no PC.');
  const r = await hooks.lerPortal({ placa: z.placa, url: z.url || PORTAL });
  if (r.precisaLogin) { const e = new Error('Você não está logado no portal do eFácil nesta janela da NOVA.'); e.login = true; throw e; }
  // as células da tabela vêm com quebras de linha ("24/11/2026\n12:54"): deixa tudo numa linha só
  const linhas = (r.linhas || []).filter(l => l.aviso).map(l => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, String(v || '').replace(/\s+/g, ' ').trim()])));
  // confere que a tabela é mesmo da placa pesquisada (se a pesquisa não trocou de placa, não vigia o carro errado em silêncio)
  const so = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const alvo = so(z.placa), comPlaca = linhas.filter(l => so(l.placa));
  if (comPlaca.length && !comPlaca.some(l => so(l.placa) === alvo)) throw new Error(`o portal mostrou avisos de outra placa (${comPlaca[0].placa}), não da ${z.placa}. Tente de novo em instantes.`);
  return linhas.filter(l => !so(l.placa) || so(l.placa) === alvo);
}

function alertar(av) {
  const z = Z();
  const dt = dataDoAviso(av.data);
  const limite = dt ? new Date(dt.getTime() + PRAZO_MIN * 60000) : new Date(Date.now() + PRAZO_MIN * 60000);
  const resta = Math.round((limite - Date.now()) / 60000);
  const texto = `ATENÇÃO: aviso de zona azul na placa ${z.placa}${av.local ? ' em ' + av.local : ''}. ` +
    (resta > 0 ? `Você tem até ${hhmm(limite)} (uns ${resta} minuto${resta === 1 ? '' : 's'}) para regularizar.` : `O prazo de ${PRAZO_MIN} minutos pode já ter passado (aviso das ${dt ? hhmm(dt) : '?'}).`);
  tools.pushEvent('zona_azul', texto, { aviso: av.aviso, ate: limite.toISOString() });
  try { hooks.hud && hooks.hud({ id: 'za-' + av.aviso, tipo: 'lembrete', texto: '🚗 ' + texto, quando: 'ZONA AZUL · até ' + hhmm(limite), semAdiar: true, acoes: [{ rotulo: 'Abrir o portal', cmd: 'zona_azul_portal' }] }); } catch (_) {}
  try { hooks.notify && hooks.notify('Zona azul — ' + z.placa, texto); } catch (_) {}
  try { hooks.telegram && hooks.telegram(`🚨 ${texto}\n${av.motivo ? 'Motivo: ' + av.motivo + '\n' : ''}Aviso ${av.aviso}\nRegularizar: ${z.url || PORTAL}`); } catch (_) {}
  return texto;
}

async function conferir() {
  const z = Z();
  const linhas = await ler();
  const vistos = new Set(z.vistos || []);
  const novos = linhas.filter(l => !vistos.has(l.aviso) && !resolvido(l.situacao));
  for (const l of linhas) vistos.add(l.aviso);
  z.vistos = [...vistos].slice(-2000);
  z.ultimaVez = new Date().toISOString(); z.erro = null; z.falhas = 0;
  const textos = novos.map(alertar);
  if (novos.length) z.ultimoAviso = new Date().toISOString();
  save();
  return { linhas, novos, textos };
}

let rodando = false, timer = null;
function avisoTiquete(agora = Date.now()) {
  const z = Z(); if (!z.tiqueteAte || z.tiqueteAvisado) return null;
  const fim = Date.parse(z.tiqueteAte), falta = fim - agora;
  if (falta > TIQUETE_ANTES_MIN * 60000) return null;
  z.tiqueteAvisado = true; save();
  if (falta < -5 * 60000) return null;   // NOVA estava fechada quando venceu: não avisa atrasado demais
  const min = Math.max(0, Math.round(falta / 60000));
  const t = min > 0 ? `Seu tíquete da zona azul${z.placa ? ' (' + z.placa + ')' : ''} vence às ${hhmm(new Date(fim))}, daqui a ${min} minuto${min === 1 ? '' : 's'}. Renove no app se ainda for ficar.` : `Seu tíquete da zona azul${z.placa ? ' (' + z.placa + ')' : ''} venceu agora (${hhmm(new Date(fim))}). Renove no app se ainda estiver na vaga.`;
  tools.pushEvent('zona_azul', t, { tiquete: true });
  try { hooks.hud && hooks.hud({ id: 'za-tq-' + z.tiqueteAte, tipo: 'lembrete', texto: '⏱ ' + t, quando: 'ZONA AZUL · TÍQUETE', semAdiar: true }); } catch (_) {}
  try { hooks.notify && hooks.notify('Zona azul — tíquete', t); } catch (_) {}
  try { hooks.telegram && hooks.telegram('⏱ ' + t); } catch (_) {}
  return t;
}
async function ciclo(agora = Date.now()) {
  const z = Z();
  avisoTiquete(agora);
  if (rodando || !z.ativo) return;
  if (z.ate && agora > Date.parse(z.ate)) {
    z.ativo = false; save();
    tools.pushEvent('zona_azul_fim', `Parei de vigiar a zona azul da placa ${z.placa}: passou o tempo que você pediu. Se ainda estiver estacionado, é só dizer "estacionei" de novo.`);
    return;
  }
  if (agora - (z.ultimoCiclo || 0) < INTERVALO_MIN * 60000 - 5000) return;
  z.ultimoCiclo = agora; rodando = true;
  try { await conferir(); }
  catch (e) {
    z.erro = e.message; z.falhas = (z.falhas || 0) + 1; save();
    // sessão caiu: avisa uma vez (com Telegram, porque ele pode estar longe do PC) e segue tentando
    if (e.login && !z.avisouLogin) { z.avisouLogin = true; save(); const t = 'O login do portal da zona azul caiu, então não consigo conferir os avisos. Abra a NOVA e diga "entrar no portal da zona azul".'; tools.pushEvent('zona_azul_erro', t); try { hooks.telegram && hooks.telegram('⚠ ' + t); } catch (_) {} }
    else if (!e.login && z.falhas === 3) { const t = `Não estou conseguindo ler o portal da zona azul (${e.message}). Sigo tentando.`; tools.pushEvent('zona_azul_erro', t); try { hooks.telegram && hooks.telegram('⚠ ' + t); } catch (_) {} }
  } finally { rodando = false; }
}
function start() { if (!timer) timer = setInterval(() => ciclo().catch(() => {}), 30000); }
function stop() { clearInterval(timer); timer = null; }

/* ---------- ferramentas ---------- */
async function zona_azul_estacionei({ placa, horas } = {}) {
  const z = Z();
  if (placa) z.placa = placaOk(placa);
  if (!z.placa) return { ligado: false, precisa_placa: true, instrucao: 'Pergunte só a placa do carro e, quando ele responder, chame zona_azul_estacionei de novo com a placa.' };
  const h = Math.min(HORAS_MAX, Math.max(0.25, +horas || HORAS_PADRAO));
  // primeira leitura: confirma o login e marca os avisos antigos como já vistos (não avisa do passado)
  let linhas;
  try { linhas = await ler(); }
  catch (e) {
    if (e.login) { try { hooks.abrirPortal && hooks.abrirPortal(z.url || PORTAL); } catch (_) {} return { ligado: false, precisa_login: true, instrucao: 'Abri o portal do eFácil numa janela da NOVA. Peça para ele fazer o login ali (a NOVA não vê a senha) e depois dizer "estacionei" de novo.' }; }
    throw e;
  }
  const abertos = linhas.filter(l => !resolvido(l.situacao));
  z.vistos = [...new Set([...(z.vistos || []), ...linhas.map(l => l.aviso)])].slice(-2000);
  Object.assign(z, { ativo: true, inicio: new Date().toISOString(), ate: new Date(Date.now() + h * 3600e3).toISOString(), ultimoCiclo: Date.now(), ultimaVez: new Date().toISOString(), erro: null, falhas: 0, avisouLogin: false });
  save();
  return { ligado: true, placa: z.placa, confere_a_cada_min: INTERVALO_MIN, ate: hhmm(new Date(z.ate)), telegram: !!(cfg().telegram && cfg().telegram.chatId),
    avisos_no_historico: linhas.length, avisos_em_aberto_agora: abertos.map(l => ({ aviso: l.aviso, data: l.data, local: l.local, motivo: l.motivo, situacao: l.situacao })),
    instrucao: abertos.length ? 'Existe aviso que não está regularizado: conte isso a ele já.' : undefined };
}
async function zona_azul_sai() {
  const z = Z(); const estava = !!z.ativo; z.ativo = false; save();
  return { desligado: true, estava_ligado: estava, placa: z.placa || undefined };
}
async function zona_azul_status() {
  const z = Z();
  return { ligado: !!z.ativo, placa: z.placa || undefined, ate: z.ativo && z.ate ? hhmm(new Date(z.ate)) : undefined, ultima_conferida: z.ultimaVez ? hhmm(new Date(z.ultimaVez)) : undefined, ultimo_aviso: z.ultimoAviso || undefined, erro: z.erro || undefined };
}
async function zona_azul_conferir_agora() {
  const z = Z(); if (!z.placa) throw new Error('Ainda não sei a placa. Diga "estacionei, placa …".');
  const r = await conferir();
  return { placa: z.placa, avisos: r.linhas.slice(0, 8).map(l => ({ aviso: l.aviso, data: l.data, local: l.local, motivo: l.motivo, situacao: l.situacao })), novos: r.novos.length };
}
async function zona_azul_entrar() {
  if (!hooks.abrirPortal) throw new Error('Só funciona com a NOVA aberta no PC.');
  hooks.abrirPortal(Z().url || PORTAL);
  return { aberto: true, instrucao: 'Abri o portal do eFácil numa janela da NOVA. Ele faz o login ali mesmo (a NOVA não vê a senha); o login fica guardado só nessa janela.' };
}

// resumo curto para a tela (entalhe e Central): só quando a vigia está ligada
function resumo() {
  const z = cfg().zonaAzul; if (!z) return null;
  const tq = z.tiqueteAte && Date.parse(z.tiqueteAte) > Date.now() - 5 * 60000 ? hhmm(new Date(z.tiqueteAte)) : '';
  if (!z.ativo) return tq ? { soTiquete: true, placa: z.placa, tiquete: tq } : null;
  const prox = z.ultimoCiclo ? new Date(z.ultimoCiclo + INTERVALO_MIN * 60000) : null;
  return { placa: z.placa, tiquete: tq, ate: z.ate ? hhmm(new Date(z.ate)) : '', ultima: z.ultimaVez ? hhmm(new Date(z.ultimaVez)) : '', proxima: prox ? hhmm(prox) : '', erro: z.erro || '', a_cada_min: INTERVALO_MIN };
}
// "ativei a zona azul por 1 hora" / "meu tíquete vence às 15:30": avisa 10 min antes de vencer
async function zona_azul_tiquete({ minutos, ate, cancelar = false } = {}) {
  const z = Z();
  if (cancelar) { delete z.tiqueteAte; z.tiqueteAvisado = false; save(); return { cancelado: true }; }
  let fim;
  if (ate) { const m = String(ate).match(/(\d{1,2})[:h](\d{2})?/); if (!m) throw new Error('Não entendi o horário (ex.: 15:30).'); fim = new Date(); fim.setHours(+m[1], +(m[2] || 0), 0, 0); if (fim < Date.now() - 60000) fim.setDate(fim.getDate() + 1); }
  else { const mn = +minutos; if (!(mn > 0 && mn <= 12 * 60)) throw new Error('Por quanto tempo você ativou o tíquete?'); fim = new Date(Date.now() + mn * 60000); }
  z.tiqueteAte = fim.toISOString(); z.tiqueteAvisado = false; save();
  const aviso = new Date(fim.getTime() - TIQUETE_ANTES_MIN * 60000);
  return { tiquete_ate: hhmm(fim), aviso_as: hhmm(aviso < new Date() ? new Date() : aviso), vigia_ligada: !!z.ativo, telegram: !!(cfg().telegram && cfg().telegram.chatId) };
}
const TOOLS = { zona_azul_tiquete, zona_azul_estacionei, zona_azul_sai, zona_azul_status, zona_azul_conferir_agora, zona_azul_entrar };
module.exports = { TOOLS, start, stop, setHooks, resumo, PORTAL, _t: { ciclo, conferir, placaOk, dataDoAviso, resolvido, avisoTiquete } };
