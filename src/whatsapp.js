/* NOVA — mensagens do WhatsApp pelas NOTIFICAÇÕES do Windows (somente leitura, tudo local).
   O WhatsApp não tem API gratuita para ler mensagens pessoais, e automatizar o WhatsApp Web pode bloquear a conta.
   Aqui a NOVA só lê a central de notificações do Windows (wpndatabase.db), onde o WhatsApp Desktop/Web deixa
   o remetente e o texto das mensagens que chegaram. Nada é enviado, apagado ou guardado.
   Limites: só aparecem mensagens que geraram notificação e ainda estão na central (se você limpar as notificações,
   elas somem daqui) e só se a prévia de mensagens estiver ligada no WhatsApp. */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const dbPath = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'Windows', 'Notifications', 'wpndatabase.db');

// aplica o arquivo -wal (alterações recentes ainda não gravadas no .db) sobre uma cópia do banco, em memória
function aplicarWal(db, wal) {
  if (!wal || wal.length < 32) return db;
  const mag = wal.readUInt32BE(0); if (mag !== 0x377f0682 && mag !== 0x377f0683) return db;
  const pagina = wal.readUInt32BE(8), s1 = wal.readUInt32BE(16), s2 = wal.readUInt32BE(20);
  if (!pagina || pagina & (pagina - 1)) return db;
  const frames = new Map(); let pend = new Map(); let tamanhoDb = 0;
  for (let o = 32; o + 24 + pagina <= wal.length; o += 24 + pagina) {
    if (wal.readUInt32BE(o + 8) !== s1 || wal.readUInt32BE(o + 12) !== s2) break;
    pend.set(wal.readUInt32BE(o), o + 24);
    const commit = wal.readUInt32BE(o + 4);
    if (commit) { for (const [p, off] of pend) frames.set(p, off); pend = new Map(); tamanhoDb = commit; }
  }
  if (!frames.size) return db;
  const out = Buffer.alloc(Math.max(db.length, tamanhoDb * pagina)); db.copy(out);
  for (const [p, off] of frames) wal.copy(out, (p - 1) * pagina, off, off + pagina);
  return tamanhoDb ? out.subarray(0, tamanhoDb * pagina) : out;
}
const ent = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
function lerToast(xml) {
  const textos = [...String(xml).matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)].map(m => ent(m[1].replace(/<[^>]+>/g, '')).trim()).filter(Boolean);
  return textos;
}
const fileTime = v => { try { const n = typeof v === 'bigint' ? v : BigInt(Math.trunc(Number(v))); return Number(n / 10000n - 11644473600000n); } catch (_) { return 0; } };

let SQL = null;
async function sql() { if (!SQL) SQL = await require('sql.js')(); return SQL; }
let _ler = null;   // testes injetam { db, wal }
async function whatsapp_mensagens({ quantidade = 20, contato, horas = 72 } = {}) {
  if (process.platform !== 'win32' && !_ler) throw new Error('Só funciona no Windows.');
  let db, wal = null;
  if (_ler) ({ db, wal } = _ler);
  else {
    try { db = await fs.promises.readFile(dbPath()); } catch (e) { throw new Error('Não consegui abrir a central de notificações do Windows (' + e.code + ').'); }
    try { wal = await fs.promises.readFile(dbPath() + '-wal'); } catch (_) {}
  }
  const S = await sql();
  const banco = new S.Database(new Uint8Array(aplicarWal(db, wal)));
  let linhas = [];
  try {
    const r = banco.exec(`SELECT n.Id, n.ArrivalTime, n.Payload, h.PrimaryId FROM Notification n LEFT JOIN NotificationHandler h ON h.RecordId = n.HandlerId WHERE n.Type = 'toast' ORDER BY n.ArrivalTime DESC LIMIT 600`);
    linhas = r.length ? r[0].values : [];
  } finally { banco.close(); }
  const desde = Date.now() - Math.min(24 * 30, +horas || 72) * 3600e3;
  const alvo = contato ? String(contato).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : '';
  const msgs = [];
  for (const [id, chegada, payload, app] of linhas) {
    const xml = payload instanceof Uint8Array ? Buffer.from(payload).toString('utf8') : String(payload || '');
    const doZap = /whatsapp/i.test(app || '') || /web\.whatsapp\.com|whatsapp/i.test(xml.slice(0, 4000));
    if (!doZap) continue;
    const quando = fileTime(chegada); if (quando && quando < desde) continue;
    const t = lerToast(xml); if (!t.length) continue;
    // formatos comuns: [contato, mensagem] ou [grupo, "Fulano: mensagem"]; o WhatsApp Web no Chrome põe "web.whatsapp.com" no fim
    const partes = t.filter(x => !/^web\.whatsapp\.com$/i.test(x));
    const de = partes[0] || 'WhatsApp', texto = partes.slice(1).join(' · ') || '';
    if (/^(whatsapp|\d+ (novas )?mensage[nm]s?( de \d+ conversas?)?)$/i.test(de) && !texto) continue;
    if (alvo && !(de + ' ' + texto).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(alvo)) continue;
    msgs.push({ id, de, texto: texto.slice(0, 500), quando: quando ? new Date(quando).toISOString() : '' });
  }
  // agrupa por conversa (mais recente primeiro)
  const conversas = [];
  for (const m of msgs) { let c = conversas.find(x => x.de === m.de); if (!c) conversas.push(c = { de: m.de, mensagens: [] }); c.mensagens.push({ texto: m.texto, quando: m.quando }); }
  const n = Math.max(1, Math.min(60, +quantidade || 20));
  return { total: msgs.length, conversas: conversas.slice(0, 15).map(c => ({ ...c, mensagens: c.mensagens.slice(0, 8).reverse() })), mensagens: msgs.slice(0, n),
    aviso: msgs.length ? undefined : 'Não há mensagens do WhatsApp na central de notificações agora (ou as notificações/prévias do WhatsApp estão desligadas, ou já foram limpas).',
    limite: 'Só aparecem mensagens que geraram notificação no Windows e ainda não foram limpas.' };
}
module.exports = { TOOLS: { whatsapp_mensagens }, _t: { aplicarWal, lerToast, fileTime, setLer: x => { _ler = x; } } };
