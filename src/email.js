/* NOVA — ler e-mails do Gmail (SOMENTE LEITURA).
   Conecta pelo IMAP do próprio Gmail com uma "senha de app" (gratuita, criada pelo usuário em myaccount.google.com/apppasswords).
   - a senha fica criptografada pelo Windows (safeStorage/DPAPI) no config; nunca vai para a IA, logs ou relatórios;
   - abre a caixa em modo só-leitura e lê com BODY.PEEK: nada é apagado, movido nem marcado como lido;
   - não envia e-mails. */
'use strict';
const tools = require('./tools');

let safe = null;
try { const e = require('electron'); safe = e && e.safeStorage; } catch (_) { safe = null; }
let _cripto = null;   // testes podem injetar { cifrar, decifrar }
const cripto = () => _cripto || (safe && safe.isEncryptionAvailable && safe.isEncryptionAvailable()
  ? { cifrar: t => safe.encryptString(t).toString('base64'), decifrar: b => safe.decryptString(Buffer.from(b, 'base64')) } : null);

let _conectar = null; // testes podem injetar um cliente falso
function novoCliente(usuario, senha) {
  if (_conectar) return _conectar(usuario, senha);
  const { ImapFlow } = require('imapflow');
  return new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, auth: { user: usuario, pass: senha }, logger: false, socketTimeout: 30000 });
}
const conta = () => tools.getConfig().gmail || null;

async function abrir() {
  const c = conta();
  if (!c || !c.usuario || !c.senha) throw new Error('O Gmail ainda não está conectado. Abra Configurar → E-mail (Gmail) e cole o seu e-mail e uma senha de app do Google.');
  const k = cripto(); if (!k) throw new Error('Não consegui acessar o cofre do Windows para ler a senha do e-mail.');
  const cli = novoCliente(c.usuario, k.decifrar(c.senha));
  try { await cli.connect(); }
  catch (e) { throw new Error(/auth|credential|login|invalid/i.test(e.message + (e.responseText || '')) ? 'O Gmail recusou o login. A senha de app pode ter sido revogada; gere outra em myaccount.google.com/apppasswords.' : 'Não consegui conectar ao Gmail: ' + e.message); }
  return cli;
}
async function comCaixa(fn, caixa = 'INBOX') {
  const cli = await abrir();
  try { await cli.mailboxOpen(caixa, { readOnly: true }); return await fn(cli); }
  finally { try { await cli.logout(); } catch (_) {} }
}

const limpa = s => String(s || '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
const quem = a => (a && a[0]) ? (a[0].name ? `${a[0].name} <${a[0].address}>` : a[0].address) : '';
async function parse(buf) { const { simpleParser } = require('mailparser'); return simpleParser(buf, { skipImageLinks: true, skipTextToHtml: true }); }
function textoDe(m) {
  let t = m.text || '';
  if (!t && m.html) t = String(m.html).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  // corta o histórico citado ("Em ... escreveu:") para não repetir a conversa inteira
  t = t.split(/\n(?:Em .{5,120} escreveu:|On .{5,120} wrote:|-{2,} ?Mensagem original|-{2,} ?Original Message)/)[0];
  return limpa(t);
}

async function email_status() { const c = conta(); return { conectado: !!(c && c.usuario && c.senha), usuario: c ? c.usuario : '' }; }
// só pela tela de Configurar (a senha não passa pela IA)
async function email_conectar({ usuario, senha } = {}) {
  usuario = String(usuario || '').trim(); senha = String(senha || '').replace(/\s+/g, '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(usuario)) throw new Error('Digite o seu endereço de e-mail completo.');
  if (senha.length < 8) throw new Error('Cole a senha de app de 16 letras gerada pelo Google.');
  const k = cripto(); if (!k) throw new Error('O cofre do Windows não está disponível; não vou guardar a senha sem criptografia.');
  const cli = novoCliente(usuario, senha);
  try { await cli.connect(); } catch (e) { throw new Error('O Gmail recusou: confira o e-mail e a senha de app (precisa ter a verificação em duas etapas ligada). ' + (e.responseText || e.message || '')); }
  try { await cli.logout(); } catch (_) {}
  tools.getConfig().gmail = { usuario, senha: k.cifrar(senha) }; tools.saveConfig();
  return { conectado: true, usuario };
}
async function email_desconectar() { delete tools.getConfig().gmail; tools.saveConfig(); return { desconectado: true }; }

async function email_listar({ quantidade = 10, apenas_nao_lidos = false, busca, de, dias } = {}) {
  const n = Math.max(1, Math.min(25, +quantidade || 10));
  return comCaixa(async cli => {
    const crit = {};
    if (apenas_nao_lidos) crit.seen = false;
    if (de) crit.from = String(de);
    if (dias) crit.since = new Date(Date.now() - Math.min(365, +dias) * 864e5);
    let uids;
    if (busca) { try { uids = await cli.search({ ...crit, gmailRaw: String(busca) }, { uid: true }); } catch (_) { uids = await cli.search({ ...crit, body: String(busca) }, { uid: true }); } }
    else uids = await cli.search(Object.keys(crit).length ? crit : { all: true }, { uid: true });
    uids = (uids || []).sort((a, b) => b - a);
    const total = uids.length; uids = uids.slice(0, n);
    const out = [];
    if (uids.length) for await (const m of cli.fetch(uids, { uid: true, envelope: true, flags: true, source: { start: 0, maxLength: 24000 } }, { uid: true })) {
      let trecho = ''; try { trecho = textoDe(await parse(m.source)).replace(/\s+/g, ' ').slice(0, 220); } catch (_) {}
      out.push({ id: m.uid, de: quem(m.envelope.from), assunto: m.envelope.subject || '(sem assunto)', data: m.envelope.date ? new Date(m.envelope.date).toISOString() : '', lido: m.flags ? m.flags.has('\\Seen') : true, trecho });
    }
    out.sort((a, b) => b.id - a.id);
    const naoLidos = apenas_nao_lidos ? total : (await cli.search({ seen: false }, { uid: true }).catch(() => [])).length;
    return { conta: conta().usuario, total_encontrados: total, nao_lidos_na_caixa: naoLidos, emails: out };
  });
}
async function email_ler({ id } = {}) {
  const uid = +id; if (!uid) throw new Error('Diga qual e-mail (o número da lista).');
  return comCaixa(async cli => {
    const m = await cli.fetchOne(String(uid), { uid: true, envelope: true, source: { start: 0, maxLength: 3e6 } }, { uid: true });
    if (!m) throw new Error('Não achei esse e-mail (pode ter sido apagado ou movido).');
    const p = await parse(m.source);
    const texto = textoDe(p);
    return { id: uid, de: quem(m.envelope.from), para: quem(m.envelope.to), assunto: m.envelope.subject || '(sem assunto)', data: m.envelope.date ? new Date(m.envelope.date).toISOString() : '',
      texto: texto.slice(0, 9000), cortado: texto.length > 9000, anexos: (p.attachments || []).map(a => a.filename || a.contentType).slice(0, 12),
      link: `https://mail.google.com/mail/u/0/#search/rfc822msgid:${encodeURIComponent(String(p.messageId || '').replace(/[<>]/g, ''))}` };
  });
}

// SINCRONIZAÇÃO INCREMENTAL (Central de Comunicações): só os e-mails com UID maior que o último visto (somente leitura,
// BODY.PEEK — nada marcado como lido). Traz o que o filtro precisa: cabeçalhos de lista/automático, Reply-To,
// resultado de autenticação (SPF/DKIM), links e anexos (só o nome/tipo; nada é aberto nem executado).
async function emailNovos({ desde_uid = 0, uid_validity, max = 40, dias = 3 } = {}) {
  const lim = Math.max(1, Math.min(80, +max || 40));
  return comCaixa(async cli => {
    const val = String((cli.mailbox && cli.mailbox.uidValidity) || '');
    const recomeca = !desde_uid || (uid_validity && String(uid_validity) !== val);
    let uids = recomeca ? await cli.search({ since: new Date(Date.now() - Math.min(30, +dias || 3) * 864e5) }, { uid: true }) : await cli.search({ uid: `${(+desde_uid) + 1}:*` }, { uid: true });
    uids = (uids || []).filter(u => recomeca || u > +desde_uid).sort((a, b) => a - b);
    const pulados = Math.max(0, uids.length - lim); uids = uids.slice(-lim);
    const out = [];
    if (uids.length) for await (const m of cli.fetch(uids, { uid: true, envelope: true, flags: true, source: { start: 0, maxLength: 400000 } }, { uid: true })) {
      let p = null; try { p = await parse(m.source); } catch (_) {}
      const h = k => { try { const v = p && p.headers && p.headers.get(k); return v == null ? '' : typeof v === 'string' ? v : (v.text || v.value || JSON.stringify(v)); } catch (_) { return ''; } };
      const de = (m.envelope.from && m.envelope.from[0]) || {};
      const html = p && p.html ? String(p.html) : '';
      const links = [...new Set([...(html.matchAll(/href\s*=\s*["']([^"']+)["']/gi))].map(x => x[1]).concat([...String((p && p.text) || '').matchAll(/https?:\/\/[^\s<>"')\]]+/g)].map(x => x[0])))].filter(u => /^https?:/i.test(u)).slice(0, 40);
      out.push({ uid: m.uid, msgid: String((p && p.messageId) || m.envelope.messageId || '').replace(/[<>\s]/g, '').slice(0, 300), de: quem(m.envelope.from), de_email: String(de.address || '').toLowerCase(), de_nome: de.name || '', para: quem(m.envelope.to),
        assunto: m.envelope.subject || '(sem assunto)', data: m.envelope.date ? new Date(m.envelope.date).toISOString() : '', lido: m.flags ? m.flags.has('\\Seen') : true,
        texto: p ? textoDe(p).slice(0, 6000) : '', links,
        anexos: ((p && p.attachments) || []).map(a => ({ nome: a.filename || '', tipo: a.contentType || '', tamanho: a.size || 0 })).slice(0, 15),
        cab: { list_unsubscribe: h('list-unsubscribe') || (() => { try { const l = p && p.headers && p.headers.get('list'); return l && (l.unsubscribe || l.id) ? JSON.stringify(l.unsubscribe || l.id) : ''; } catch (_) { return ''; } })(), precedence: h('precedence'), auto_submitted: h('auto-submitted'), reply_to: quem(m.envelope.replyTo), autenticacao: h('authentication-results').slice(0, 600) } });
    }
    const prox = cli.mailbox && cli.mailbox.uidNext ? cli.mailbox.uidNext - 1 : 0;
    return { uid_validity: val, ultimo_uid: Math.max(out.length ? Math.max(...out.map(x => x.uid)) : 0, +desde_uid || 0, prox), recomecou: recomeca, pulados, emails: out };
  });
}

// PARA QUEM ele já respondeu (Mensagens): só o destinatário e a hora dos enviados, somente leitura; o texto não é baixado
async function emailEnviados({ dias = 8, max = 200 } = {}) {
  const cli = await abrir(), out = [];
  try {
    const cx = (await cli.list()).find(c => c.specialUse === '\\Sent'); if (!cx) return out;
    await cli.mailboxOpen(cx.path, { readOnly: true });
    const uids = ((await cli.search({ since: new Date(Date.now() - Math.min(30, +dias || 8) * 864e5) }, { uid: true })) || []).sort((a, b) => a - b).slice(-max);
    if (uids.length) for await (const m of cli.fetch(uids, { uid: true, envelope: true }, { uid: true })) out.push({ data: m.envelope.date ? new Date(m.envelope.date).toISOString() : '', para: [...(m.envelope.to || []), ...(m.envelope.cc || [])].map(a => String(a.address || '').toLowerCase()).filter(Boolean) });
    return out;
  } finally { try { await cli.logout(); } catch (_) {} }
}

module.exports = { emailNovos, emailEnviados, TOOLS: { email_status, email_conectar, email_desconectar, email_listar, email_ler }, _t: { textoDe, setCripto: c => { _cripto = c; }, setConectar: f => { _conectar = f; } } };
