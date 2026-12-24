// NOVA — PRÉVIA DA OFICINA: abre um projeto do usuário rodando no PC, para ele testar antes de aprovar.
// Descobre como abrir (src/sistema-etapas.js: .nova/previa.json → iniciar.bat → npm start → página solta), mostra o comando
// na primeira vez, espera o endereço local responder e diz se dá para mostrar dentro da NOVA ou só no navegador.
// Só endereços deste PC. Página solta vira um servidor local mínimo, preso à pasta do projeto e sem arquivos ocultos.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn, execFile } = require('child_process');

let descobrir = pasta => require('./sistema-etapas')._t.descobrirPrevia(pasta);
let iniciarProcesso = (comando, pasta) => spawn(comando, { cwd: pasta, shell: true, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, NOVA_PREVIA: '1', BROWSER: 'none' } });
const abertas = new Map();   // pasta (minúscula) → { filho | servidor, url, comando, saida, inicio, fim }
const chave = p => path.resolve(p).toLowerCase();
const LOCAL = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d{2,5})?(?:\/[\w\-./?=&%#]*)?/i;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8' };
const portaDaNova = u => { try { return +new URL(u).port === 47811; } catch (_) { return false; } };

/* ---------- página solta: servidor local só de leitura, preso à pasta ---------- */
function servir(raiz, inicial) {
  raiz = fs.realpathSync(raiz);
  const srv = http.createServer((req, res) => {
    const nao = c => { res.writeHead(c); res.end(); };
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '') || !['GET', 'HEAD'].includes(req.method)) return nao(403);
    let rel; try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (_) { return nao(400); }
    if (rel === '/') rel = '/' + inicial;
    if (/\0/.test(rel) || rel.split(/[\\/]/).some(p => p.startsWith('.') && p !== '')) return nao(404);   // nada de .env, .git, ..
    let f; try { f = path.join(raiz, rel); if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); f = fs.realpathSync(f); } catch (_) { return nao(404); }
    if (!f.startsWith(raiz + path.sep)) return nao(403);
    fs.readFile(f, (e, d) => { if (e) return nao(404); res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(req.method === 'HEAD' ? '' : d); });
  });
  return new Promise((ok, erro) => { srv.once('error', erro); srv.listen(0, '127.0.0.1', () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}/` })); });
}

/* ---------- abrir, acompanhar e fechar ---------- */
async function abrir({ pasta, previa, liberado = false }) {
  if (!pasta || !fs.existsSync(pasta)) throw new Error('A pasta do projeto não existe neste PC.');
  const p = previa && previa.comando ? previa : descobrir(pasta);
  if (!p) return { sem_jeito: true, aviso: 'Ainda não sei como abrir este sistema: não achei um iniciar.bat, um "npm start" nem uma página inicial.' };
  const k = chave(pasta), ja = abertas.get(k);
  if (ja && !ja.fim) return { aberta: true, ja_estava: true };
  if (p.arquivo) {
    const f = path.resolve(pasta, p.arquivo); if (!f.startsWith(path.resolve(pasta) + path.sep)) throw new Error('A página fica fora da pasta do projeto.');
    const { srv, url } = await servir(path.dirname(f), path.basename(f));
    abertas.set(k, { servidor: srv, url, comando: null, saida: [], inicio: Date.now() });
    return { aberta: true, url };
  }
  // o comando foi escrito por um agente (ou pelo projeto): na primeira vez, só roda depois que ele vê
  if (!liberado) return { precisa_confirmar: true, comando: p.comando, de: p.de || null };
  const filho = iniciarProcesso(p.comando, pasta);
  const o = { filho, url: LOCAL.test(p.url || '') ? p.url : '', comando: p.comando, saida: [], inicio: Date.now(), abre_sozinho: !!p.abre_sozinho };
  const ouvir = d => { for (const l of String(d).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').split(/\r?\n/)) { if (!l.trim()) continue; o.saida.push(l.slice(0, 300)); if (o.saida.length > 60) o.saida.shift();
    const m = !o.urlDaSaida && l.match(LOCAL); if (m) { o.urlDaSaida = m[0].replace(/[.)]+$/, '').replace('0.0.0.0', 'localhost'); } } };
  filho.stdout && filho.stdout.on('data', ouvir); filho.stderr && filho.stderr.on('data', ouvir);
  filho.on('error', e => { o.fim = Date.now(); o.erro = e.message; }); filho.on('exit', c => { o.fim = Date.now(); o.codigo = c; });
  abertas.set(k, o);
  return { aberta: true, comando: p.comando, url: o.url || null };
}
// o endereço já responde? aceita ser mostrado dentro da NOVA?
function sondar(url) {
  return new Promise(ok => {
    let u; try { u = new URL(url); } catch (_) { return ok(null); }
    const r = (u.protocol === 'https:' ? https : http).get(u, { timeout: 2500, rejectUnauthorized: false }, res => {
      const xf = String(res.headers['x-frame-options'] || ''), csp = String(res.headers['content-security-policy'] || '');
      res.resume(); ok({ status: res.statusCode, embute: !xf && !/frame-ancestors/i.test(csp) && !portaDaNova(url) });
    });
    r.on('timeout', () => { r.destroy(); ok(null); }); r.on('error', () => ok(null));
  });
}
async function estado(pasta) {
  const o = pasta && abertas.get(chave(pasta)); if (!o) return { aberta: false };
  let url = o.url, s = url && !o.fim ? await sondar(url) : null;
  if (!s && o.urlDaSaida && o.urlDaSaida !== url && !o.fim) { s = await sondar(o.urlDaSaida); if (s) url = o.url = o.urlDaSaida; }
  const seg = Math.round((Date.now() - o.inicio) / 1000);
  // terminou sozinho: um .bat que só abre outra janela e sai é normal; com erro, mostra o que o programa disse
  if (o.fim && !s) { const s2 = url ? await sondar(url) : null; if (s2) return { aberta: true, pronta: true, url, embute: s2.embute, segundos: seg }; }
  return { aberta: !o.fim, pronta: !!s, url: url || null, embute: !!(s && s.embute), segundos: seg, comando: o.comando, parou: !!o.fim, codigo: o.codigo ?? null, erro: o.erro || null, saida: o.saida.slice(-12) };
}
function fechar(pasta) {
  const k = chave(pasta), o = abertas.get(k); if (!o) return { fechada: false };
  try { if (o.servidor) { o.servidor.close(); o.servidor.closeAllConnections && o.servidor.closeAllConnections(); }
    else if (!o.fim) { if (process.platform === 'win32') execFile('taskkill', ['/pid', String(o.filho.pid), '/T', '/F'], { windowsHide: true }, () => {}); else try { process.kill(-o.filho.pid, 'SIGTERM'); } catch (_) { o.filho.kill('SIGTERM'); } } } catch (_) {}
  abertas.delete(k); return { fechada: true };
}
const fecharTudo = () => { for (const k of [...abertas.keys()]) fechar(k); };

module.exports = { abrir, estado, fechar, fecharTudo, urlDe: pasta => (abertas.get(chave(pasta)) || {}).url || null, _t: { servir, sondar, setDescobrir: f => { descobrir = f; }, setIniciar: f => { iniciarProcesso = f; }, abertas } };
