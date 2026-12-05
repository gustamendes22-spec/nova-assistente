// Saúde da NOVA (diagnóstico) e relatório de erros. (A IA local foi removida: o projeto não usa IA local.)
const fs = require('fs');
const path = require('path');
const os = require('os');
const tools = require('./tools');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const app = electron && electron.app;
const userData = () => app ? app.getPath('userData') : os.tmpdir();

async function getJson(url, opts = {}, ms = 4000) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ctrl.signal }); const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || ('HTTP ' + r.status)), { status: r.status }); return j; }
  finally { clearTimeout(to); }
}

/* ---------------- diagnóstico ---------------- */
async function saude() {
  const c = tools.getConfig();
  const out = { versao: app ? app.getVersion() : 'dev', sistema: `${os.type()} ${os.release()}`, memoria_livre_gb: +(os.freemem() / 1e9).toFixed(1), memoria_total_gb: +(os.totalmem() / 1e9).toFixed(1) };
  try { const p = await require('./claude').findClaude(); out.claude = p ? { instalado: true, caminho: p } : { instalado: false }; } catch (_) { out.claude = { instalado: false }; }
  try { out.spotify = await tools.TOOLS.spotify_status({}); } catch (e) { out.spotify = { erro: e.message }; }
  try { out.telegram = await tools.TOOLS.telegram_status({}); } catch (_) {}
  out.atividade = { ligado: (c.atividade || {}).ligado !== false, pausado: Date.now() < ((c.atividade || {}).pausado_ate || 0), rotinas: (c.rotinas || []).length };
  out.entalhe = c.entalhe !== false;
  out.pastas_permitidas = (c.allowedRoots || []).length;
  try { out.internet = !!(await getJson('https://api.github.com/zen', {}, 5000).catch(e => e.status ? true : Promise.reject(e))); } catch (_) { out.internet = false; }
  try { const l = fs.readFileSync(path.join(userData(), 'nova.log'), 'utf8').split('\n').filter(x => /erro/i.test(x)).slice(-8); out.erros_recentes = l; } catch (_) { out.erros_recentes = []; }
  return out;
}

/* ---------------- relatório para enviar ao suporte ---------------- */
const SECRET = /(token|key|chave|secret|senha|password|hash|salt|refresh|access|client_?id|pin)/i;
function redact(o, depth = 0) {
  if (depth > 6) return '…';
  if (Array.isArray(o)) return o.slice(0, 50).map(x => redact(x, depth + 1));
  if (o && typeof o === 'object') { const r = {}; for (const [k, v] of Object.entries(o)) r[k] = SECRET.test(k) ? (v ? '[oculto]' : v) : /^(rostos|faces|descritores|embeddings|notas|textosRapidos|tarefas|lembretes)$/i.test(k) ? `[${Array.isArray(v) ? v.length + ' itens' : 'oculto'}]` : redact(v, depth + 1); return r; }
  return o;
}
async function gerar_relatorio({ registro = '', estado = null } = {}) {
  const c = tools.getConfig();
  let log = ''; try { log = fs.readFileSync(path.join(userData(), 'nova.log'), 'utf8').split('\n').slice(-300).join('\n'); } catch (_) {}
  const s = await saude().catch(e => ({ erro: e.message }));
  const txt = [
    `RELATÓRIO DA NOVA — ${new Date().toLocaleString('pt-BR')}`,
    'Este arquivo não contém senhas, chaves nem o conteúdo das suas notas, tarefas ou rostos.', '',
    '== Diagnóstico ==', JSON.stringify(s, null, 1), '',
    '== Estado da janela ==', JSON.stringify(estado || {}, null, 1), '',
    '== Configuração (sem segredos) ==', JSON.stringify(redact(c), null, 1), '',
    '== Registro da conversa (últimas mensagens) ==', String(registro).slice(-20000), '',
    '== nova.log (últimas linhas) ==', log.replace(/(key|token)=[^&\s]+/gi, '$1=[oculto]').replace(/gsk_[A-Za-z0-9]{8,}/g, 'gsk_[oculto]'),
  ].join('\n');
  const desk = tools.knownFolders().desktop;
  try { fs.mkdirSync(desk, { recursive: true }); } catch (_) {}
  const d = new Date(), pd = n => String(n).padStart(2, '0');
  let p = path.join(desk, `NOVA-relatorio-${d.getFullYear()}-${pd(d.getMonth() + 1)}-${pd(d.getDate())}-${pd(d.getHours())}h${pd(d.getMinutes())}.txt`);
  for (let i = 2; fs.existsSync(p); i++) p = p.replace(/(?: \(\d+\))?\.txt$/, ` (${i}).txt`);
  fs.writeFileSync(p, txt, 'utf8');
  return { salvo: p };
}

// Groq (IA na nuvem, grátis e rápida): a chave vem do navegador a cada pedido e não fica salva aqui
async function groq_chat({ chave, corpo, listar } = {}) {
  chave = String(chave || '').trim();
  if (chave === 'gsk_cofre') chave = require('./cofre').chave('groq');   // a tela só tem o marcador; a chave real vem do cofre
  if (!/^gsk_[A-Za-z0-9]{20,}$/.test(chave)) throw new Error('Chave do Groq inválida (ela começa com gsk_).');
  const url = 'https://api.groq.com/openai/v1/' + (listar ? 'models' : 'chat/completions');
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 40000);
  let r, j = {};
  try {
    r = await fetch(url, { method: listar ? 'GET' : 'POST', signal: ctrl.signal,
      headers: { Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' }, body: listar ? undefined : JSON.stringify(corpo || {}) });
    try { j = await r.json(); } catch (_) {}
  } catch (e) { throw new Error('Groq: sem conexão (' + (e.name === 'AbortError' ? 'demorou demais' : e.message) + ')'); }
  finally { clearTimeout(to); }
  // o Groq diz quanto esperar (cabeçalho retry-after e/ou "try again in 12.3s"): vai junto no erro para a NOVA tentar sozinha
  const ra = r.headers && r.headers.get && r.headers.get('retry-after');
  if (!r.ok) throw new Error(`Groq HTTP ${r.status}: ${String((j.error && j.error.message) || '').replace(/gsk_\w+/g, 'gsk_…').slice(0, 300)}${ra && /^\d+(\.\d+)?$/.test(ra) ? ` [retry-after=${ra}s]` : ''}`);
  return j;
}
const TOOLS = { saude, gerar_relatorio, groq_chat };
module.exports = { TOOLS };
