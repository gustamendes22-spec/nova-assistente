// Falar com a NOVA pelo Telegram (bot próprio do usuário). Só o chat pareado com o código é atendido.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tools = require('./tools');

const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const T = () => (cfg().telegram ||= {});
let running = false, offset = 0, botName = '', lastError = '', hooks = {};
const interceptores = [];   // respostas que um módulo espera (ex.: o captcha da zona azul) antes de virar pedido para a NOVA
function interceptar(f) { interceptores.push(f); }
async function sendPhoto(png, legenda) { if (!T().chatId || !png) return; const fd = new FormData(); fd.append('chat_id', String(T().chatId)); if (legenda) fd.append('caption', String(legenda).slice(0, 1000)); fd.append('photo', new Blob([png], { type: 'image/png' }), 'captcha.png'); await api('sendPhoto', fd, 60000).catch(e => { lastError = e.message; }); }
// como arquivo, a imagem chega no celular igual à original (o envio como foto recomprime). Lança erro se não chegar.
async function sendDocument(buf, nome, tipo, legenda) {
  if (!T().token || !T().chatId) throw new Error('O Telegram não está conectado. Ligue em Configurar → Telegram.');
  const manda = () => { const fd = new FormData(); fd.append('chat_id', String(T().chatId)); if (legenda) fd.append('caption', String(legenda).slice(0, 1000)); fd.append('document', new Blob([buf], { type: tipo }), nome); return api('sendDocument', fd, 60000); };
  try { return await manda(); } catch (e) { if (e.name !== 'TypeError') throw e; await new Promise(r => setTimeout(r, 1500)); return manda(); }   // caiu antes de chegar no Telegram: tenta mais uma vez
}
function setHooks(h) { hooks = { ...hooks, ...h }; }

async function api(method, body, ms = 20000) {
  const tok = T().token; if (!tok) throw new Error('Telegram não configurado.');
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms);
  try {
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const r = await fetch(`https://api.telegram.org/bot${tok}/${method}`, { method: 'POST', signal: ctrl.signal, headers: isForm ? undefined : { 'Content-Type': 'application/json' }, body: isForm ? body : JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) throw new Error(j.description || ('HTTP ' + r.status));
    return j.result;
  } finally { clearTimeout(to); }
}
async function send(text, chatId = T().chatId) {
  text = String(text || '').trim();
  // avisos que viram ligação (🚨 ⏱ 📅) também vão direto para o app do celular pelo Firebase, quando configurado
  if (text && chatId === T().chatId) try { require('./celular-push').seForChamada(text); } catch (_) {}
  if (!text || !chatId) return;
  for (let i = 0; i < text.length; i += 3900) await api('sendMessage', { chat_id: chatId, text: text.slice(i, i + 3900) }).catch(e => { lastError = e.message; });
}
async function handle(u) {
  const m = u.message || u.edited_message; if (!m || !m.chat) return;
  const t = T(), text = String(m.text || m.caption || '').trim();
  if (!t.chatId) {
    if (t.codigo && text.replace(/\D/g, '') === t.codigo) {
      t.chatId = m.chat.id; t.chatNome = [m.chat.first_name, m.chat.last_name].filter(Boolean).join(' ') || m.chat.username || ''; t.codigo = ''; save();
      await send('✅ Pronto! Este Telegram está ligado à sua NOVA. Pode mandar pedidos como: "toca minhas curtidas", "pesquisa preços de SSD e salva um txt", "como está meu PC?".');
      hooks.notify && hooks.notify('NOVA', 'Telegram conectado: ' + (t.chatNome || m.chat.id));
    } else await api('sendMessage', { chat_id: m.chat.id, text: 'Para ligar este Telegram à NOVA, envie aqui o código de 6 números que aparece em Configurar → Telegram.' }).catch(() => {});
    return;
  }
  if (m.chat.id !== t.chatId) { await api('sendMessage', { chat_id: m.chat.id, text: 'Este bot é particular.' }).catch(() => {}); return; }
  if (/^\/start|^\/ajuda|^\/help/i.test(text)) return send('Sou a NOVA. Me mande pedidos em texto, como faria por voz. /status mostra se o PC está ligado.');
  if (/^\/status/i.test(text)) { const ui = await tools.TOOLS.ui_estado().catch(() => ({})); return send(`PC ligado ✅ · NOVA ${ui.cerebro_ativo ? 'ativa' : 'dormindo (vou acordar no próximo pedido)'}${ui.bloqueada ? ' · 🔒 bloqueada' : ''}`); }
  if (!text) return send('Por enquanto eu só entendo mensagens de texto.');
  try { if (require('./security').isLocked()) return send('🔒 A NOVA está bloqueada no computador. Desbloqueie lá (rosto ou senha) para usar pelo Telegram.'); } catch (_) {}
  for (const f of interceptores) { let r = null; try { r = await f(text); } catch (e) { r = '⚠ ' + e.message; } if (r) return send(r); }
  await api('sendChatAction', { chat_id: t.chatId, action: 'typing' }).catch(() => {});
  await tools.TOOLS.ui_comando({ cmd: 'remoto', dados: { texto: text.slice(0, 2000), origem: 'telegram' } });
}
async function loop() {
  if (running) return; running = true;
  while (running && T().token) {
    try {
      const ups = await api('getUpdates', { offset, timeout: 45, allowed_updates: ['message', 'edited_message'] }, 60000);
      for (const u of ups) { offset = u.update_id + 1; try { await handle(u); } catch (e) { lastError = e.message; } }
      lastError = '';
    } catch (e) { lastError = e.message; if (/Unauthorized|Not Found/i.test(e.message)) { running = false; break; } await new Promise(r => setTimeout(r, 8000)); }
  }
  running = false;
}
function start() { if (T().token && T().ligado !== false) loop(); }

async function telegram_config({ token }) {
  token = String(token || '').trim();
  if (!/^\d{5,}:[\w-]{20,}$/.test(token)) throw new Error('Token inválido. Pegue o token com o @BotFather no Telegram (/newbot).');
  const t = T(); const old = t.token; t.token = token;
  let me; try { me = await api('getMe'); } catch (e) { t.token = old; throw new Error('O Telegram recusou o token: ' + e.message); }
  botName = me.username; t.bot = me.username; t.ligado = true;
  if (old !== token) { t.chatId = null; t.chatNome = ''; }
  if (!t.chatId) t.codigo = String(crypto.randomInt(100000, 999999));
  save(); running = false; setTimeout(start, 1500);
  return { bot: '@' + me.username, codigo: t.chatId ? undefined : t.codigo, conectado: !!t.chatId };
}
async function telegram_status() { const t = T(); return { configurado: !!t.token, bot: t.bot ? '@' + t.bot : null, conectado: !!t.chatId, conta: t.chatNome || null, codigo: !t.chatId && t.token ? t.codigo : undefined, rodando: running, erro: lastError || undefined }; }
async function telegram_desconectar() { const t = T(); cfg().telegram = { }; save(); running = false; return { desconectado: true, bot: t.bot || null }; }
async function telegram_enviar({ texto }) { if (!T().chatId) throw new Error('Telegram não conectado.'); await send(texto); return { enviado: true }; }
async function telegram_enviar_arquivo({ caminho, legenda }) {
  if (!T().chatId) throw new Error('Telegram não conectado.');
  const p = tools.resolvePath(caminho); tools.checkAllowed(p);
  const st = fs.statSync(p); if (!st.isFile()) throw new Error('Não é um arquivo.'); if (st.size > 45 * 1024 * 1024) throw new Error('Arquivo grande demais para o Telegram (máx. 50 MB).');
  const fd = new FormData();
  fd.append('chat_id', String(T().chatId));
  if (legenda) fd.append('caption', String(legenda).slice(0, 1000));
  fd.append('document', new Blob([fs.readFileSync(p)]), path.basename(p));
  await api('sendDocument', fd, 120000);
  return { enviado: path.basename(p) };
}
// teste da "ligação" no celular: o app NOVA do Android vira chamada as mensagens do bot que começam com 🚨, ⏱ ou 📅.
// A hora no texto evita que o celular ignore um segundo teste igual (ele descarta repetidas por 2 minutos).
async function telegram_ligacao_teste() {
  const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const texto = `📅 Teste de ligação da NOVA (${hora}). Se o celular tocou como uma chamada, os avisos da zona azul e da agenda também vão te ligar.`;
  // com o Firebase configurado, o teste vai direto ao app; pelo Telegram vai o MESMO texto (o celular descarta a repetição)
  let push = null; try { const cp = require('./celular-push'); if (cp.configurado()) push = await cp.avisar(texto).catch(e => ({ enviado: false, motivo: e.message })); } catch (_) {}
  const t = T();
  if (push && push.enviado && !(t.token && t.chatId)) return { enviado: true, hora, firebase: true, telegram: false, dica: 'Foi pelo Firebase: o celular deve tocar em segundos, mesmo com o app fechado.' };
  if (!t.token) throw new Error('O Telegram não está configurado na NOVA (Configurar → Telegram).' + (push ? ' Firebase: ' + push.motivo : ''));
  if (!t.chatId) throw new Error('O Telegram ainda não está ligado a você: mande o código de 6 números ao bot (Configurar → Telegram).' + (push ? ' Firebase: ' + push.motivo : ''));
  await api('sendMessage', { chat_id: t.chatId, text: texto });
  return { enviado: true, hora, ...(push ? { firebase: !!push.enviado, ...(push.enviado ? {} : { firebase_erro: push.motivo }) } : {}), dica: 'Se chegou só a notificação e não tocou: no app NOVA do celular, ligue "Avisos pelo Telegram", confira o nome do bot (como aparece no topo da conversa) e as permissões (acesso às notificações, tela cheia, bateria sem restrições).' };
}
const TOOLS = { telegram_ligacao_teste, telegram_config, telegram_status, telegram_desconectar, telegram_enviar, telegram_enviar_arquivo };
module.exports = { TOOLS, start, setHooks, send, sendPhoto, sendDocument, interceptar, _t: { handle } };
