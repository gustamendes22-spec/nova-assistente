// NOVA — "ligação" no celular para avisos urgentes (por enquanto: aviso novo da zona azul).
// Usa o CallMeBot (gratuito, NÃO oficial do Telegram): o celular toca como uma ligação do Telegram e uma voz lê o aviso.
// Segurança (autorizado por ele em 03/12/2026, "só verifica se é seguro"):
//  - desligado até ele configurar o @usuário; ele mesmo autoriza o CallMeBot no Telegram (a NOVA não cria conta nem chave)
//  - só HTTPS, só o host api.callmebot.com, nunca cai para http
//  - texto mínimo: sem nome, sem e-mail, sem CPF; a placa vai só com os 4 últimos caracteres
//  - no máximo 1 ligação por aviso e LIMITE_DIA por dia (não vira spam nem martela o serviço)
//  - se falhar, não tenta de novo: o aviso já foi também por tela, voz e mensagem do Telegram
const tools = require('./tools');

const HOST = 'https://api.callmebot.com/start.php';
const LIMITE_DIA = 6;
const cfg = () => tools.getConfig();
const L = () => (cfg().ligacao ||= { ligado: false, usuario: '', feitas: [] });
const hoje = () => new Date().toISOString().slice(0, 10);

function usuarioOk(u) {
  const s = String(u || '').trim();
  if (/^@[A-Za-z0-9_]{5,32}$/.test(s)) return s;
  if (/^[A-Za-z0-9_]{5,32}$/.test(s) && /[A-Za-z]/.test(s)) return '@' + s;
  if (/^\+\d{10,15}$/.test(s.replace(/[\s()-]/g, ''))) return s.replace(/[\s()-]/g, '');
  throw new Error('Me diga o seu @usuário do Telegram (ex.: @gustavo) ou o número com +55.');
}
// só o final da placa: o suficiente para saber qual carro, sem mandar a placa inteira para fora
const placaCurta = p => { const s = String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return s ? 'final ' + s.slice(-4).split('').join(' ') : ''; };
function limpa(t) {
  return String(t || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '').replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '').replace(/\s+/g, ' ').trim().slice(0, 240);
}

let fetchImpl = (...a) => fetch(...a);
async function chamar(texto) {
  const l = L();
  const url = new URL(HOST);
  url.searchParams.set('user', l.usuario);
  url.searchParams.set('text', limpa(texto));
  url.searchParams.set('lang', 'pt-BR-Standard-A');
  url.searchParams.set('rpt', '2');
  url.searchParams.set('cc', 'missed');   // texto só se você não atender
  if (url.protocol !== 'https:' || url.hostname !== 'api.callmebot.com') throw new Error('endereço inesperado');
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetchImpl(url.toString(), { signal: ctrl.signal, redirect: 'error' });
    const corpo = String(await r.text().catch(() => '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!r.ok) throw new Error('o serviço respondeu ' + r.status);
    if (/not authori[sz]ed|authori[sz]e|unauthori/i.test(corpo) && !/queued|calling|call (was )?(made|sent|started)/i.test(corpo)) throw new Error('o CallMeBot ainda não está autorizado a te ligar. No Telegram, abra @CallMeBot_txtbot e mande /start.');
    return corpo;
  } finally { clearTimeout(t); }
}

// usado pela zona azul: liga uma vez por chave (aviso), respeitando o limite do dia
async function ligar({ chave, texto }) {
  const l = L();
  if (!l.ligado || !l.usuario) return { ligou: false, motivo: 'desligado' };
  l.feitas = (l.feitas || []).filter(f => f.dia === hoje());
  if (chave && l.feitas.some(f => f.chave === chave)) return { ligou: false, motivo: 'já liguei para esse aviso' };
  if (l.feitas.length >= LIMITE_DIA) return { ligou: false, motivo: 'limite de ' + LIMITE_DIA + ' ligações por dia' };
  l.feitas.push({ dia: hoje(), chave: chave || 'x' + Date.now(), quando: new Date().toISOString() });
  tools.saveConfig();
  try { await chamar(texto); l.ultimoErro = null; tools.saveConfig(); return { ligou: true }; }
  catch (e) { l.ultimoErro = e.message; tools.saveConfig(); return { ligou: false, motivo: e.message }; }
}

const TOOLS = {
  // "me liga quando aparecer aviso da zona azul" / "meu telegram é @fulano"
  async ligacao_configurar({ usuario, ligado = true } = {}) {
    const l = L();
    if (usuario) l.usuario = usuarioOk(usuario);
    if (ligado && !l.usuario) return { precisa_usuario: true, instrucao: 'Pergunte o @usuário do Telegram dele (ou o número com +55).' };
    l.ligado = !!ligado; tools.saveConfig();
    return { ligado: l.ligado, usuario: l.usuario || undefined, quando: 'aviso novo da zona azul (1 ligação por aviso, até ' + LIMITE_DIA + ' por dia)',
      instrucao: l.ligado ? 'Explique: antes da primeira ligação ele precisa autorizar uma vez — no Telegram, abrir @CallMeBot_txtbot e mandar /start. Depois ele pode dizer "testar ligação". É um serviço gratuito e não oficial do Telegram; o texto vai sem nome e só com o final da placa.' : 'Ligações desligadas.' };
  },
  async ligacao_testar() {
    const l = L();
    if (!l.usuario) return { precisa_usuario: true, instrucao: 'Pergunte o @usuário do Telegram dele primeiro.' };
    try { await chamar('Teste da NOVA. Se você está ouvindo isto, a ligação de aviso da zona azul está funcionando.'); return { ok: true, instrucao: 'Diga que o celular deve tocar em instantes pelo Telegram (pode demorar um pouco: a fila do serviço é compartilhada).' }; }
    catch (e) { return { ok: false, erro: e.message }; }
  },
  async ligacao_status() {
    const l = L(); const d = (l.feitas || []).filter(f => f.dia === hoje()).length;
    return { ligado: !!l.ligado, usuario: l.usuario || '', ligacoes_hoje: d, limite_dia: LIMITE_DIA, ultimo_erro: l.ultimoErro || undefined };
  },
};

module.exports = { TOOLS, ligar, placaCurta, _t: { usuarioOk, limpa, set fetch(f) { fetchImpl = f; }, L } };
