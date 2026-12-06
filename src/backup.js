// NOVA — cópia de segurança dos dados da NOVA (config, memórias, finanças, ideias, projetos, rascunhos, conversas com o
// Claude…) num .zip em Documentos\NOVA Backups. Uma por semana sozinha (guarda as 8 últimas) ou quando você pedir.
// As chaves e senhas já ficam criptografadas pelo Windows dentro do config, então no backup também vão criptografadas
// (num PC novo, é só colar as chaves de novo). Não entram: cache, sessões de sites (logins) e arquivos temporários.
const fs = require('fs');
const path = require('path');
const os = require('os');
const tools = require('./tools');

function userData() { try { const e = require('electron'); if (e && e.app) return e.app.getPath('userData'); } catch (_) {} return path.join(os.tmpdir(), 'nova-test'); }
let DESTINO = null;
const destino = () => DESTINO || path.join(tools.knownFolders().documentos || path.join(os.homedir(), 'Documents'), 'NOVA Backups');
function setDestino(d) { DESTINO = d; }
// o que NÃO vai: cache e sessões de navegador (com logins), e lixo
const FORA = /^(Cache|Code Cache|GPUCache|DawnCache|DawnGraphiteCache|DawnWebGPUCache|blob_storage|Partitions|Session Storage|Local Storage|IndexedDB|Service Worker|Shared Dictionary|Crashpad|logs?|Network|WebStorage|shared_proto_db|VideoDecodeStats|Trust Tokens|Cookies.*|Preferences|TransportSecurity|Local State|clipboard\.json.*|SingletonLock|SingletonCookie|SingletonSocket|lockfile|.*\.tmp|.*\.log)$/i;
const MAX_ARQ = 30 * 1024 * 1024;

function listar(base, rel = '', out = [], prof = 0) {
  if (prof > 4) return out;
  let ents = []; try { ents = fs.readdirSync(path.join(base, rel), { withFileTypes: true }); } catch (_) { return out; }
  for (const e of ents) {
    if (FORA.test(e.name)) continue;
    const r = path.join(rel, e.name);
    if (e.isDirectory()) listar(base, r, out, prof + 1);
    else if (e.isFile()) { try { const st = fs.statSync(path.join(base, r)); if (st.size <= MAX_ARQ) out.push(r); } catch (_) {} }
  }
  return out;
}
async function nova_backup({ motivo = 'pedido' } = {}) {
  const JSZip = require('jszip');
  const base = userData(), arqs = listar(base);
  const zip = new JSZip();
  for (const r of arqs) zip.file(r.split(path.sep).join('/'), fs.readFileSync(path.join(base, r)));
  zip.file('LEIA-ME.txt', `Cópia de segurança da NOVA — ${new Date().toLocaleString('pt-BR')}\r\n\r\nPara restaurar: feche a NOVA, copie estes arquivos para a pasta de dados da NOVA (%APPDATA%\\NOVA) e abra de novo.\r\nAs chaves da IA e senhas estão criptografadas pelo Windows deste usuário: num PC novo, cole as chaves de novo em Configurar.\r\n`);
  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const d = destino(); fs.mkdirSync(d, { recursive: true });
  const n = new Date(), p2 = x => String(x).padStart(2, '0');
  let f = path.join(d, `NOVA-backup-${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())}.zip`);
  for (let i = 2; fs.existsSync(f); i++) f = f.replace(/( \(\d+\))?\.zip$/, ` (${i}).zip`);
  fs.writeFileSync(f, buf);
  // guarda as 8 últimas (só as que a própria NOVA fez); as antigas vão para a Lixeira
  const velhos = fs.readdirSync(d).filter(x => /^NOVA-backup-.*\.zip$/.test(x)).map(x => ({ x, t: fs.statSync(path.join(d, x)).mtimeMs })).sort((a, b) => b.t - a.t).slice(8);
  for (const v of velhos) { try { await tools.TOOLS.enviar_para_lixeira({ caminho: path.join(d, v.x) }); } catch (_) {} }
  const c = tools.getConfig(); c.ultimoBackup = { t: Date.now(), arquivo: f, motivo }; tools.saveConfig();
  return { salvo: f, arquivos: arqs.length, tamanho_mb: +(buf.length / 1048576).toFixed(2), antigos_na_lixeira: velhos.length };
}
async function nova_backup_status() { const u = tools.getConfig().ultimoBackup; return { ultimo: u ? new Date(u.t).toISOString() : null, arquivo: u && u.arquivo, pasta: destino() }; }
// semanal: confere a cada 6 h
let timer = null;
function start() {
  const tenta = () => { const u = tools.getConfig().ultimoBackup; if (!u || Date.now() - u.t > 7 * 864e5) nova_backup({ motivo: 'semanal' }).catch(() => {}); };
  setTimeout(tenta, 5 * 60000); timer = setInterval(tenta, 6 * 3600e3);
}
function stop() { clearInterval(timer); timer = null; }

const TOOLS = { nova_backup, nova_backup_status };
module.exports = { TOOLS, start, stop, setDestino, _t: { listar, FORA } };
