// AVISOS NO CELULAR PELO FIREBASE CLOUD MESSAGING (grátis, sem forma de pagamento)
// O PC manda o aviso para o Google, que acorda o app NOVA do celular mesmo fechado; o app decifra e liga.
// • O conteúdo vai cifrado com a chave do pareamento (src/sincronia.js): o Google só transporta um pacote ilegível.
// • A chave da conta de serviço do Firebase fica no cofre (DPAPI) e nunca vai para o celular nem para o registro.
// • A configuração pública do app (google-services.json) vai para o celular pela sincronia; o celular devolve o "token"
//   (endereço do aparelho no Firebase) também pela sincronia.
// • Disparado junto com os avisos 🚨 ⏱ 📅 que já iam para o Telegram (zona azul, tíquete, agenda e prazos).
const crypto = require('crypto');
const tools = require('./tools');

const S = () => (tools.getConfig().sincronia ||= {});
const F = () => (S().firebase ||= {});
const save = () => tools.saveConfig();
const cofre = () => require('./cofre')._t;
let doFetch = (...a) => fetch(...a);
let acesso = null;       // { token, ate } — token OAuth do Google (vale 1 hora)
let ultimoErro = '';

/* ---------- configuração ---------- */
function lerJson(txt, rotulo) {
  if (txt && typeof txt === 'object') return txt;
  try { return JSON.parse(String(txt || '')); } catch (_) { throw new Error(`O arquivo ${rotulo} não é um JSON válido.`); }
}
// google-services.json → só o que o app precisa (é público por natureza: vai dentro de qualquer app)
function clienteDe(gs) {
  const pi = gs && gs.project_info, cl = (gs && gs.client || []).find(c => c.client_info && c.client_info.android_client_info && c.client_info.android_client_info.package_name === 'com.nova.carro');
  if (!pi || !pi.project_id) throw new Error('Esse não parece o google-services.json (falta project_info). Baixe em Configurações do projeto → Seus apps → app Android.');
  if (!cl) throw new Error('O google-services.json não tem o app com.nova.carro. No Firebase, adicione um app Android com esse nome de pacote e baixe o arquivo de novo.');
  const apiKey = (cl.api_key || [])[0] && cl.api_key[0].current_key;
  if (!apiKey || !cl.client_info.mobilesdk_app_id || !pi.project_number) throw new Error('O google-services.json está incompleto.');
  return { projectId: pi.project_id, senderId: String(pi.project_number), appId: cl.client_info.mobilesdk_app_id, apiKey };
}
function contaDe(sa) {
  if (!sa || sa.type !== 'service_account' || !sa.private_key || !sa.client_email || !sa.project_id) throw new Error('Esse não parece o arquivo da conta de serviço. Gere em Configurações do projeto → Contas de serviço → Gerar nova chave privada.');
  if (!/BEGIN PRIVATE KEY/.test(sa.private_key)) throw new Error('A chave privada da conta de serviço está em formato estranho.');
  return { client_email: sa.client_email, private_key: sa.private_key, project_id: sa.project_id };
}
function conta() { const c = F().conta; if (!c) return null; try { return JSON.parse(cofre().decifra(c)); } catch (_) { return null; } }
function cliente() { return F().cliente || null; }
const configurado = () => !!(cliente() && F().conta);

/* ---------- Google: token de acesso (JWT assinado com a chave da conta de serviço) ---------- */
const b64u = b => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
async function tokenAcesso(forcar) {
  if (!forcar && acesso && acesso.ate > Date.now() + 60e3) return acesso.token;
  const sa = conta(); if (!sa) throw new Error('Firebase não configurado no PC.');
  const agora = Math.floor(Date.now() / 1000);
  const cab = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const corpo = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 }));
  const ass = crypto.createSign('RSA-SHA256').update(cab + '.' + corpo).sign(sa.private_key);
  const r = await doFetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: cab + '.' + corpo + '.' + b64u(ass) }).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('O Google recusou a conta de serviço: ' + (j.error_description || j.error || 'HTTP ' + r.status));
  acesso = { token: j.access_token, ate: Date.now() + (j.expires_in || 3600) * 1000 };
  return acesso.token;
}

/* ---------- mandar um aviso ---------- */
const ORIGEM = t => /^🚨|^⏱/.test(t) ? 'zona' : 'agenda';
async function avisar(texto, { origem } = {}) {
  texto = String(texto || '').trim(); if (!texto) return { enviado: false, motivo: 'vazio' };
  if (!configurado()) return { enviado: false, motivo: 'Firebase não configurado' };
  const tok = S().push && S().push.token; if (!tok) return { enviado: false, motivo: 'o celular ainda não se registrou (sincronize o celular uma vez)' };
  const sinc = require('./sincronia'); const k = sinc._t.chaveAtual(); if (!k) return { enviado: false, motivo: 'o celular não está pareado' };
  // campos em texto (o celular lê sem biblioteca de JSON); a hora evita que um aviso velho, entregue atrasado, toque
  const env = sinc._t.cifrar(k, { ts: String(Date.now()), nonce: crypto.randomBytes(8).toString('hex'), origem: origem || ORIGEM(texto), texto: texto.slice(0, 1500) });
  const msg = { message: { token: tok, data: { n: JSON.stringify(env) }, android: { priority: 'HIGH', ttl: '900s' } } };
  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(cliente().projectId)}/messages:send`;
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const r = await doFetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + await tokenAcesso(tentativa > 0), 'Content-Type': 'application/json' }, body: JSON.stringify(msg) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { ultimoErro = ''; F().ultimo = { quando: new Date().toISOString(), ok: true }; save(); return { enviado: true, id: j.name }; }
    if (r.status === 401 && tentativa === 0) continue;   // token de acesso venceu: pega outro
    const cod = j.error && (j.error.details || []).map(d => d.errorCode).filter(Boolean)[0] || (j.error && j.error.status) || 'HTTP ' + r.status;
    if (cod === 'UNREGISTERED' || r.status === 404) { S().push = null; }   // o app foi desinstalado ou trocou de token: espera o próximo registro
    ultimoErro = `${cod}: ${(j.error && j.error.message || '').slice(0, 160)}`;
    F().ultimo = { quando: new Date().toISOString(), ok: false, erro: ultimoErro }; save();
    return { enviado: false, motivo: ultimoErro };
  }
}
// chamado pelo telegram.send: avisos que viram ligação no celular (os mesmos que o app reconhece no Telegram)
const ehChamada = t => /^(🚨|⏱|📅)/u.test(String(t || '').trim());
function seForChamada(texto) { if (ehChamada(texto) && configurado()) avisar(texto).catch(e => { ultimoErro = e.message; }); }

/* ---------- ferramentas (Configurar → 📱 Celular) ---------- */
async function celular_firebase_configurar({ google_services, chave_servico }) {
  const cl = clienteDe(lerJson(google_services, 'google-services.json'));
  const sa = contaDe(lerJson(chave_servico, 'da conta de serviço'));
  if (sa.project_id !== cl.projectId) throw new Error(`Os dois arquivos são de projetos diferentes (${cl.projectId} e ${sa.project_id}).`);
  F().cliente = cl; F().conta = cofre().cifra(JSON.stringify(sa)); acesso = null; save();
  // confere já com o Google se a chave funciona
  try { await tokenAcesso(true); } catch (e) { return { configurado: true, aviso: e.message }; }
  return { configurado: true, projeto: cl.projectId, proximo: 'Abra o app NOVA no celular (ou toque em ⟳ na Agenda) para ele receber a configuração e se registrar. Depois use "Testar aviso".' };
}
async function celular_firebase_status() {
  const p = S().push;
  return { configurado: configurado(), projeto: cliente() && cliente().projectId, celular_registrado: !!(p && p.token), registrado_em: p && p.quando, ultimo: F().ultimo || null, erro: ultimoErro || undefined };
}
async function celular_firebase_remover() { const f = F(); delete f.cliente; delete f.conta; S().push = null; acesso = null; save(); return { removido: true }; }
async function celular_aviso_teste() {
  const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const r = await avisar(`📅 Teste de aviso da NOVA pelo Firebase (${hora}).`, { origem: 'agenda' });
  if (!r.enviado) throw new Error('Não enviei: ' + r.motivo);
  return { enviado: true, hora, dica: 'O celular deve tocar em poucos segundos, mesmo com o app fechado. Se não tocar: no app NOVA, confira as permissões (tela cheia, bateria sem restrições e, no Xiaomi, início automático).' };
}

const TOOLS = { celular_firebase_configurar, celular_firebase_status, celular_firebase_remover, celular_aviso_teste };
module.exports = { TOOLS, avisar, seForChamada, ehChamada, configurado, cliente, _t: { setFetch: f => { doFetch = f; acesso = null; }, clienteDe, contaDe, tokenAcesso } };
