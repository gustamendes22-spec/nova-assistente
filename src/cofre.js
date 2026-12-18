// NOVA — cofre de chaves e proteções do servidor.
//  • As chaves do Gemini e do Groq ficam criptografadas pelo Windows (DPAPI/safeStorage) no config da NOVA, e não mais
//    na tela: a tela usa marcadores ("cofre-gemini", "gsk_cofre") e as chamadas à IA passam por aqui, que põe a chave real.
//  • O modo Live (WebSocket direto do Google) recebe um token temporário de uso único (ephemeral token), não a chave.
const tools = require('./tools');

let safe = null; try { const e = require('electron'); safe = e && e.safeStorage; } catch (_) {}
const cfg = () => tools.getConfig();
const MARCA = { gemini: 'cofre-gemini', groq: 'gsk_cofre', openrouter: 'sk-or-cofre', artesp: 'cci_cofre', artesp_trilhos: 'cci_trilhos_cofre' };
// Gemini: formato antigo (AIza…) e o novo do Google AI Studio (AQ.…, "auth key", desde 2026)
const FORMATO = { gemini: /^(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,})$/, groq: /^gsk_[A-Za-z0-9]{20,}$/, openrouter: /^sk-or-(v1-)?[A-Za-z0-9]{20,}$/, artesp: /^cci_rodovias_ocorrencias_live_[A-Za-z0-9_-]{16,}$/, artesp_trilhos: /^cci_metro_status_live_[A-Za-z0-9_-]{16,}$/ };
const NOME = { gemini: 'Gemini', groq: 'Groq', openrouter: 'OpenRouter', artesp: 'ARTESP', artesp_trilhos: 'API Trilhos da ARTESP' };

function cifra(t) {
  try { if (safe && safe.isEncryptionAvailable()) return 'dpapi:' + safe.encryptString(t).toString('base64'); } catch (_) {}
  return 'b64:' + Buffer.from(t, 'utf8').toString('base64');   // sem DPAPI (testes/Linux): ao menos fora do texto puro
}
function decifra(v) {
  if (!v) return '';
  try {
    if (v.startsWith('dpapi:')) return safe.decryptString(Buffer.from(v.slice(6), 'base64'));
    if (v.startsWith('b64:')) return Buffer.from(v.slice(4), 'base64').toString('utf8');
  } catch (_) {}
  return '';
}
function chave(nome) { return decifra((cfg().cofre || {})[nome]); }

async function cofre_guardar({ gemini, groq, openrouter, artesp, artesp_trilhos } = {}) {
  const c = (cfg().cofre ||= {}), feito = [];
  for (const [nome, v] of [['gemini', gemini], ['groq', groq], ['openrouter', openrouter], ['artesp', artesp], ['artesp_trilhos', artesp_trilhos]]) {
    if (v == null || v === '' || v === MARCA[nome]) continue;
    const t = String(v).trim();
    if (!FORMATO[nome].test(t)) throw new Error(`A chave ${/^artesp/.test(nome) ? 'da' : 'do'} ${NOME[nome]} não parece válida.`);
    c[nome] = cifra(t); feito.push(nome);
  }
  if (feito.length) tools.saveConfig();
  return { guardadas: feito, criptografia: !!(safe && safe.isEncryptionAvailable()), marcadores: MARCA };
}
async function cofre_status() { const c = cfg().cofre || {}; return { gemini: !!c.gemini, groq: !!c.groq, openrouter: !!c.openrouter, artesp: !!c.artesp, artesp_trilhos: !!c.artesp_trilhos, criptografia_windows: !!(safe && safe.isEncryptionAvailable()) }; }
async function cofre_apagar({ nome } = {}) { const c = cfg().cofre || {}; if (nome in MARCA) { delete c[nome]; tools.saveConfig(); } return { apagada: nome }; }

// chamadas ao Gemini vindas da tela: só para o Google, troca o marcador pela chave real
const HOSTS_IA = new Set(['generativelanguage.googleapis.com']);
async function ia_proxy({ url, method = 'GET', headers = {}, body } = {}) {
  let u; try { u = new URL(String(url)); } catch (_) { throw new Error('Endereço inválido.'); }
  if (u.protocol !== 'https:' || !HOSTS_IA.has(u.hostname)) throw new Error('O cofre só fala com a IA do Google.');
  const k = chave('gemini'); if (!k) throw new Error('A chave do Gemini não está no cofre. Cole-a de novo em Configurar.');
  if (u.searchParams.get('key') === MARCA.gemini) u.searchParams.set('key', k);
  const h = {}; for (const [n, v] of Object.entries(headers || {})) { if (/^(content-type|accept|x-goog-api-client)$/i.test(n)) h[n] = String(v); }
  if (String((headers || {})['x-goog-api-key'] || '') === MARCA.gemini) h['x-goog-api-key'] = k;
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(u, { method: /^(GET|POST)$/i.test(method) ? method.toUpperCase() : 'GET', headers: h, body: method.toUpperCase() === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body || {})) : undefined, signal: ctrl.signal });
    const corpo = (await r.text()).split(k).join('[chave]');   // a chave nunca volta para a tela, nem em mensagem de erro
    return { status: r.status, tipo: r.headers.get('content-type') || 'application/json', corpo };
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'O servidor da IA demorou demais para responder.' : 'Sem conexão com a IA: ' + e.message); }
  finally { clearTimeout(to); }
}
// Live: token temporário (uso único, 30 min) em vez da chave
async function ia_token_live() {
  const k = chave('gemini'); if (!k) throw new Error('A chave do Gemini não está no cofre.');
  const agora = Date.now();
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', { method: 'POST', headers: { 'x-goog-api-key': k, 'Content-Type': 'application/json' },
    body: JSON.stringify({ uses: 1, expireTime: new Date(agora + 30 * 60000).toISOString(), newSessionExpireTime: new Date(agora + 2 * 60000).toISOString() }), signal: AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.name) throw new Error('O Google não deu o token temporário' + (j.error && j.error.message ? ': ' + String(j.error.message).split(k).join('[chave]').slice(0, 160) : '.'));
  return { token: j.name };
}
// último recurso para o Live, se o token temporário não funcionar: a chave vai só para a memória da tela (nunca é salva lá)
async function ia_chave_live() { const k = chave('gemini'); if (!k) throw new Error('A chave do Gemini não está no cofre.'); return { k }; }

// PIN do Telegram: ações sensíveis pedidas de longe exigem o PIN (guardado só como hash; 3 erros = 15 min bloqueado)
const crypto = require('crypto');
let errosPin = 0, bloqueadoAte = 0;
async function seg_pin_definir({ pin } = {}) {
  const p = String(pin || '').trim();
  if (!p) { delete cfg().telegramPin; tools.saveConfig(); return { pin: false }; }
  if (!/^\d{4,8}$/.test(p)) throw new Error('O PIN deve ter de 4 a 8 números.');
  const salt = crypto.randomBytes(16).toString('hex');
  cfg().telegramPin = { salt, hash: crypto.scryptSync(p, salt, 32).toString('hex') }; tools.saveConfig();
  return { pin: true };
}
async function seg_pin_status() { return { pin: !!cfg().telegramPin, bloqueado_ate: bloqueadoAte > Date.now() ? new Date(bloqueadoAte).toISOString() : undefined }; }
async function seg_pin_conferir({ pin } = {}) {
  const c = cfg().telegramPin; if (!c) return { ok: true, sem_pin: true };
  if (Date.now() < bloqueadoAte) return { ok: false, bloqueado: true };
  const h = crypto.scryptSync(String(pin || '').trim(), c.salt, 32);
  const ok = crypto.timingSafeEqual(h, Buffer.from(c.hash, 'hex'));
  if (ok) { errosPin = 0; return { ok: true }; }
  if (++errosPin >= 3) { errosPin = 0; bloqueadoAte = Date.now() + 15 * 60000; return { ok: false, bloqueado: true }; }
  return { ok: false, restam: 3 - errosPin };
}

const TOOLS = { cofre_guardar, cofre_status, cofre_apagar, ia_proxy, ia_token_live, ia_chave_live, seg_pin_definir, seg_pin_status, seg_pin_conferir };
module.exports = { TOOLS, chave, MARCA, _t: { cifra, decifra } };
