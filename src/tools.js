// Ferramentas que a NOVA pode usar no computador.
// Tudo que mexe em arquivo passa por resolvePath() + checkAllowed().
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
const shell = electron && electron.shell;
const app = electron && electron.app;

const IS_WIN = process.platform === 'win32';
const HOME = os.homedir();

/* ------------------------------------------------------------------ */
/* Pastas conhecidas e configuração                                    */
/* ------------------------------------------------------------------ */
function getPathSafe(name, fallback) {
  try { return app ? app.getPath(name) : fallback; } catch (_) { return fallback; }
}
function knownFolders() {
  return {
    home: HOME,
    desktop: getPathSafe('desktop', path.join(HOME, 'Desktop')),
    documentos: getPathSafe('documents', path.join(HOME, 'Documents')),
    downloads: getPathSafe('downloads', path.join(HOME, 'Downloads')),
    imagens: getPathSafe('pictures', path.join(HOME, 'Pictures')),
    musicas: getPathSafe('music', path.join(HOME, 'Music')),
    videos: getPathSafe('videos', path.join(HOME, 'Videos')),
  };
}
const ALIASES = {
  'area de trabalho': 'desktop', desktop: 'desktop', 'mesa': 'desktop',
  documentos: 'documentos', documents: 'documentos', 'meus documentos': 'documentos',
  downloads: 'downloads', download: 'downloads', baixados: 'downloads',
  imagens: 'imagens', fotos: 'imagens', pictures: 'imagens', 'minhas imagens': 'imagens',
  musicas: 'musicas', musica: 'musicas', music: 'musicas',
  videos: 'videos', video: 'videos',
  home: 'home', 'pasta pessoal': 'home', usuario: 'home', 'pasta do usuario': 'home', '~': 'home',
};

// Pastas liberadas (por padrão: a pasta do usuário inteira)
let config = { allowedRoots: [HOME] };
let configFile = null;
// A config guarda tudo que é dele (chaves cifradas, tarefas, lembretes, zona azul): gravação segura com cópia, em src/arquivo-seguro.js.
const seguro = require('./arquivo-seguro');
let configGravada = '', configPresa = null, configEstado = 'ok', configRelogio = null;   // configPresa: como estava quando o arquivo não pôde ser lido
function loadConfig(file) {
  configFile = file; configPresa = null; configGravada = '';
  const r = seguro.ler(file, { vezes: 25, ms: 100, valida: j => !!j && typeof j === 'object' && !Array.isArray(j) });
  configEstado = r.estado;
  if (r.dados) config = { ...config, ...r.dados };
  if (!Array.isArray(config.allowedRoots) || !config.allowedRoots.length) config.allowedRoots = [HOME];
  if (r.estado === 'preso') { configPresa = foto(config); tentarDepois(); }   // existe, mas não deu para ler: não grava nada por cima até conseguir
  else if (r.estado !== 'ok') saveConfig();
  return config;
}
const foto = c => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, JSON.stringify(v)]));
const tentarDepois = () => { if (!configRelogio) { configRelogio = setTimeout(() => { configRelogio = null; saveConfig(); }, 3000); configRelogio.unref?.(); } };
// o arquivo soltou: vale o que está nele, menos o que mudou aqui enquanto ele estava preso
function soltarConfig() {
  const r = seguro.ler(configFile, { vezes: 1, valida: j => !!j && typeof j === 'object' && !Array.isArray(j) });
  if (r.estado === 'preso') return false;
  for (const [k, v] of Object.entries(r.dados || {})) if (JSON.stringify(config[k]) === configPresa[k]) config[k] = v;
  configPresa = null; configEstado = r.estado; return true;
}
function saveConfig() {
  if (!configFile) return;
  if (configPresa && !soltarConfig()) return tentarDepois();
  try {
    const t = JSON.stringify(config, null, 2); if (t === configGravada && fs.existsSync(configFile)) return;
    seguro.gravar(configFile, t); configGravada = t;
  } catch (_) { tentarDepois(); }
}
// o que dizer a ele quando a leitura não foi normal ('' = tudo certo)
function avisoConfig() {
  return configEstado === 'copia' ? 'O arquivo das suas configurações estava danificado. Voltei com a cópia de segurança; confira se falta alguma mudança recente.'
    : configEstado === 'perdido' ? 'O arquivo das suas configurações estava danificado e não havia cópia ao lado. Guardei o arquivo antigo. A cópia semanal fica em Documentos, na pasta NOVA Backups.'
    : configEstado === 'preso' ? 'Outro programa está segurando o arquivo das suas configurações. Nada foi apagado: assim que ele soltar, eu leio de novo.' : '';
}
function addAllowedRoot(dir) {
  const r = path.resolve(dir);
  if (!config.allowedRoots.some(x => samePath(x, r))) { config.allowedRoots.push(r); saveConfig(); }
}

// Partes do sistema que ela nunca toca, mesmo dentro de uma pasta liberada
const BLOCKED = [/[\\/]AppData([\\/]|$)/i, /[\\/]\.ssh([\\/]|$)/i, /[\\/]\.gnupg([\\/]|$)/i, /[\\/]\.aws([\\/]|$)/i,
  /[\\/]NTUSER\.DAT/i, /[\\/]\$Recycle\.Bin/i, /^[A-Z]:[\\/]Windows([\\/]|$)/i];

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}
function samePath(a, b) { return IS_WIN ? a.toLowerCase() === b.toLowerCase() : a === b; }
function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolvePath(input) {
  if (!input || typeof input !== 'string') throw new Error('Caminho vazio.');
  let p = input.trim().replace(/^["']|["']$/g, '');
  const kf = knownFolders();
  // "~/algo"
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) p = path.join(HOME, p.slice(1));
  // "Downloads/algo", "Área de Trabalho\\algo", "pasta downloads"
  if (!path.isAbsolute(p)) {
    const parts = p.replace(/^pasta\s+(de\s+|do\s+|da\s+)?/i, '').split(/[\\/]/);
    const first = norm(parts[0]);
    if (ALIASES[first]) p = path.join(kf[ALIASES[first]], ...parts.slice(1));
    else p = path.join(HOME, p);
  }
  return corrigeUsuario(path.resolve(p));
}
// A IA às vezes inventa a pasta do usuário ("C:\\Users\\Gustavo\\Desktop" quando a real é "C:\\Users\\DELL\\…", ou a
// Área de Trabalho fica no OneDrive). Se a pasta de usuário citada não existe, troca pela real; "Desktop/Documentos…"
// que não existem dentro dela viram as pastas conhecidas de verdade.
function corrigeUsuario(p, o = {}) {
  if (!(o.win ?? IS_WIN)) return p;
  const W = path.win32, existe = o.existe || (x => fs.existsSync(x)), home = W.resolve(o.home || HOME), kf = o.kf || knownFolders();
  const igual = (a, b) => a.toLowerCase() === b.toLowerCase();
  const m = p.match(/^([A-Za-z]:\\Users\\)([^\\]+)(?:\\(.*))?$/i);
  if (!m) return p;
  const usuarioCitado = W.join(m[1], m[2]);
  if (!igual(usuarioCitado, home) && !/^(public|default|all users)$/i.test(m[2]) && !existe(usuarioCitado)) p = m[3] ? W.join(home, m[3]) : home;
  const rel = W.relative(home, p);
  if (rel && !rel.startsWith('..') && !W.isAbsolute(rel)) {
    const partes = rel.split('\\'), al = ALIASES[norm(partes[0])];
    if (al && al !== 'home' && !existe(W.join(home, partes[0]))) p = W.join(kf[al], ...partes.slice(1));
  }
  return p;
}
// Caminho real (segue links simbólicos e junctions). Para algo que ainda não existe, resolve o
// ancestral mais próximo que existe e completa o resto — assim um link dentro de uma pasta liberada
// não consegue levar a NOVA para fora dela.
function realOf(p) {
  let cur = p; const rest = [];
  for (let i = 0; i < 80; i++) {
    try { const r = fs.realpathSync.native(cur); return rest.length ? path.join(r, ...rest.reverse()) : r; }
    catch (_) { const parent = path.dirname(cur); if (parent === cur) return p; rest.push(path.basename(cur)); cur = parent; }
  }
  return p;
}
function rootsReal() { return config.allowedRoots.map(r => { const a = path.resolve(r); return [a, realOf(a)]; }); }
function checkAllowed(p) {
  p = path.resolve(p);
  const real = realOf(p);
  if (BLOCKED.some(rx => rx.test(p) || rx.test(real))) throw new Error('Essa pasta é protegida do sistema e eu não mexo nela.');
  const roots = rootsReal();
  const inRoot = x => roots.some(([a, r]) => isInside(x, a) || isInside(x, r));
  // o caminho pedido E o destino real precisam estar dentro de uma pasta liberada
  if (!inRoot(p) || !inRoot(real)) {
    if (inRoot(p)) throw new Error(`${p} é um atalho (link/junction) que aponta para fora das pastas permitidas (${real}). Por segurança, não sigo esse atalho.`);
    throw new Error(`Não tenho permissão para a pasta ${p}. Libere em "Pastas permitidas" no ícone da NOVA na bandeja.`);
  }
  return p;
}
const safe = input => checkAllowed(resolvePath(input));

/* ------------------------------------------------------------------ */
/* Arquivos                                                             */
/* ------------------------------------------------------------------ */
function human(n) {
  if (n == null) return null;
  const u = ['B', 'KB', 'MB', 'GB']; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`;
}

async function listar_pasta({ caminho, mostrar_ocultos = false }) {
  const dir = safe(caminho || 'home');
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    if (!mostrar_ocultos && (e.name.startsWith('.') || /^(desktop\.ini|thumbs\.db|ntuser)/i.test(e.name))) continue;
    const full = path.join(dir, e.name);
    let st = null; try { st = await fsp.stat(full); } catch (_) {}
    out.push({
      nome: e.name,
      tipo: e.isDirectory() ? 'pasta' : 'arquivo',
      tamanho: st && !e.isDirectory() ? human(st.size) : undefined,
      modificado: st ? st.mtime.toISOString().slice(0, 16).replace('T', ' ') : undefined,
    });
  }
  out.sort((a, b) => (a.tipo === b.tipo ? a.nome.localeCompare(b.nome, 'pt') : a.tipo === 'pasta' ? -1 : 1));
  return { pasta: dir, total: out.length, itens: out.slice(0, 200), cortado: out.length > 200 };
}

const SKIP_DIRS = /^(node_modules|\.git|AppData|\$Recycle\.Bin|Windows|Program Files.*|ProgramData|\.cache|\.npm|\.vscode|__pycache__|venv|\.venv)$/i;
async function buscar_arquivos({ termo, pasta, extensao, max = 30 }) {
  if (!termo && !extensao) throw new Error('Diga o que procurar.');
  const roots = pasta ? [safe(pasta)] : config.allowedRoots.map(r => path.resolve(r));
  const words = norm(termo || '').split(/\s+/).filter(Boolean);
  const ext = extensao ? '.' + norm(extensao).replace(/^\./, '') : null;
  const results = [];
  const deadline = Date.now() + 10000;
  const queue = roots.map(r => [r, 0]);
  let scanned = 0;
  while (queue.length && results.length < max && Date.now() < deadline) {
    const [dir, depth] = queue.shift();
    let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (BLOCKED.some(rx => rx.test(full))) continue;
      scanned++;
      const n = norm(e.name);
      const match = words.every(w => n.includes(w)) && (!ext || n.endsWith(ext));
      if (match) results.push({ nome: e.name, caminho: full, tipo: e.isDirectory() ? 'pasta' : 'arquivo' });
      if (e.isDirectory() && depth < 7 && !SKIP_DIRS.test(e.name)) queue.push([full, depth + 1]);
      if (results.length >= max) break;
    }
  }
  return { encontrados: results.length, resultados: results, itens_verificados: scanned, tempo_esgotado: Date.now() >= deadline };
}

// Se o caminho exato não existir, procura o arquivo parecido (ex.: "nome (2).txt" ou o mesmo nome em outra pasta comum).
function acharParecido(p) {
  const ext = path.extname(p), base = norm(path.basename(p, ext)).replace(/[_\s]+/g, ' ');
  const key = n => norm(path.basename(n, path.extname(n))).replace(/\s*\(\d+\)$/, '').replace(/[_\s]+/g, ' ');
  const home = os.homedir();
  const dirs = [path.dirname(p), path.join(home, 'Desktop'), path.join(home, 'OneDrive', 'Desktop'), path.join(home, 'OneDrive', 'Área de Trabalho'), path.join(home, 'Documents'), path.join(home, 'Downloads')];
  const seen = new Set(), found = [];
  const walk = (d, depth) => {
    if (seen.has(d) || depth > 2) return; seen.add(d);
    let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of es) {
      const full = path.join(d, e.name);
      if (e.isFile() && key(e.name) === base && (!ext || path.extname(e.name).toLowerCase() === ext.toLowerCase())) found.push(full);
      else if (e.isDirectory() && !/^(node_modules|\.)/.test(e.name)) walk(full, depth + 1);
    }
  };
  for (const d of dirs) walk(d, 0);
  found.sort((a, b) => { try { return fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs; } catch (_) { return 0; } });
  return found[0];
}

async function abrir({ caminho }) {
  let p = safe(caminho);
  if (!fs.existsSync(p)) { const alt = acharParecido(p); if (alt) p = safe(alt); else throw new Error(`Não encontrei ${p}.`); }
  if (!shell) throw new Error('Abrir arquivos só funciona dentro do app.');
  const err = await shell.openPath(p);
  if (err) throw new Error(err);
  return { aberto: p };
}

async function mostrar_no_explorador({ caminho }) {
  const p = safe(caminho);
  if (!shell) throw new Error('Só funciona dentro do app.');
  shell.showItemInFolder(p);
  return { mostrado: p };
}

async function criar_pasta({ caminho }) {
  const p = safe(caminho);
  await fsp.mkdir(p, { recursive: true });
  return { criada: p };
}

async function moveOne(origem, destino, copiar) {
  const src = safe(origem);
  let dst = safe(destino);
  if (!fs.existsSync(src)) throw new Error(`Não encontrei ${src}.`);
  // se o destino é uma pasta existente, coloca dentro dela
  try { if ((await fsp.stat(dst)).isDirectory()) dst = path.join(dst, path.basename(src)); } catch (_) {}
  if (fs.existsSync(dst)) throw new Error(`Já existe ${dst}. Não vou sobrescrever.`);
  await fsp.mkdir(path.dirname(dst), { recursive: true });
  if (copiar) await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false });
  else {
    try { await fsp.rename(src, dst); }
    catch (e) {
      if (e.code !== 'EXDEV') throw e;            // outro disco: copia e apaga
      await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false });
      await fsp.rm(src, { recursive: true });
    }
  }
  return { de: src, para: dst };
}
async function mover({ origem, destino }) { return moveOne(origem, destino, false); }
async function copiar({ origem, destino }) { return moveOne(origem, destino, true); }
async function mover_varios({ itens }) {
  if (!Array.isArray(itens) || !itens.length) throw new Error('Lista vazia.');
  const feitos = [], erros = [];
  for (const it of itens.slice(0, 500)) {
    try { feitos.push(await moveOne(it.origem, it.destino, false)); }
    catch (e) { erros.push({ origem: it.origem, erro: e.message }); }
  }
  return { movidos: feitos.length, erros };
}

async function renomear({ caminho, novo_nome }) {
  const src = safe(caminho);
  if (!novo_nome || /[\\/:*?"<>|]/.test(novo_nome)) throw new Error('Nome inválido.');
  const dst = checkAllowed(path.join(path.dirname(src), novo_nome));
  if (fs.existsSync(dst)) throw new Error(`Já existe ${dst}.`);
  await fsp.rename(src, dst);
  return { de: src, para: dst };
}

async function enviar_para_lixeira({ caminho }) {
  const p = safe(caminho);
  if (!fs.existsSync(p)) throw new Error(`Não encontrei ${p}.`);
  if (config.allowedRoots.some(r => samePath(path.resolve(r), p)) || Object.values(knownFolders()).some(k => samePath(k, p)))
    throw new Error('Não vou apagar uma pasta principal do sistema.');
  if (!shell) throw new Error('Só funciona dentro do app.');
  await shell.trashItem(p);
  return { enviado_para_lixeira: p };
}

const TEXT_EXT = /\.(txt|md|csv|json|log|ini|xml|html?|css|js|ts|py|java|c|cpp|cs|sql|yml|yaml|bat|ps1|srt)$/i;
async function ler_arquivo_texto({ caminho }) {
  const p = safe(caminho);
  if (!TEXT_EXT.test(p)) throw new Error('Só consigo ler arquivos de texto (txt, md, csv, json, código…).');
  const st = await fsp.stat(p);
  const buf = Buffer.alloc(Math.min(st.size, 20000));
  const fh = await fsp.open(p, 'r'); await fh.read(buf, 0, buf.length, 0); await fh.close();
  return { caminho: p, tamanho: human(st.size), conteudo: buf.toString('utf8'), cortado: st.size > 20000 };
}

async function escrever_arquivo_texto({ caminho, conteudo, adicionar = false }) {
  let p = safe(caminho);
  if (!TEXT_EXT.test(p)) throw new Error('Só escrevo arquivos de texto (txt, md, csv, json…).');
  await fsp.mkdir(path.dirname(p), { recursive: true });
  if (!adicionar && fs.existsSync(p)) { // nunca sobrescreve: cria "nome (2).txt"
    const ext = path.extname(p), b = p.slice(0, p.length - ext.length);
    for (let i = 2; fs.existsSync(p); i++) p = `${b} (${i})${ext}`;
  }
  if (adicionar) await fsp.appendFile(p, String(conteudo ?? ''), 'utf8');
  else await fsp.writeFile(p, String(conteudo ?? ''), 'utf8');
  return { salvo: p };
}

/* ------------------------------------------------------------------ */
/* Programas                                                            */
/* ------------------------------------------------------------------ */
const BUILTIN = {
  'explorador de arquivos': 'explorer.exe', explorador: 'explorer.exe', explorer: 'explorer.exe', 'meu computador': 'explorer.exe',
  calculadora: 'calc.exe', 'bloco de notas': 'notepad.exe', notepad: 'notepad.exe', paint: 'mspaint.exe',
  'gerenciador de tarefas': 'taskmgr.exe', cmd: 'cmd.exe', 'prompt de comando': 'cmd.exe', terminal: 'wt.exe', powershell: 'powershell.exe',
  'painel de controle': 'control.exe', 'ferramenta de captura': 'ms-screenclip:',
  configuracoes: 'ms-settings:', 'configuracoes do windows': 'ms-settings:', 'wi-fi': 'ms-settings:network-wifi', wifi: 'ms-settings:network-wifi',
  bluetooth: 'ms-settings:bluetooth', som: 'ms-settings:sound', 'configuracoes de som': 'ms-settings:sound', tela: 'ms-settings:display',
  'atualizacoes': 'ms-settings:windowsupdate', 'windows update': 'ms-settings:windowsupdate',
  'lixeira': 'shell:RecycleBinFolder',
};

let appsCache = { at: 0, list: [] };
function getStartApps() {
  if (appsCache.teste) return Promise.resolve(appsCache.list);
  if (!IS_WIN) return Promise.resolve([]);
  if (Date.now() - appsCache.at < 10 * 60 * 1000 && appsCache.list.length) return Promise.resolve(appsCache.list);
  return new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress'],
      { windowsHide: true, timeout: 15000, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
        if (err) return resolve(appsCache.list);
        try {
          let list = JSON.parse(stdout); if (!Array.isArray(list)) list = [list];
          appsCache = { at: Date.now(), list: list.filter(a => a && a.Name && a.AppID) };
        } catch (_) {}
        resolve(appsCache.list);
      });
  });
}
function launchDetached(cmd, args = []) {
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
  child.on('error', () => {});
  child.unref();
}

async function listar_programas({ filtro } = {}) {
  const apps = await getStartApps();
  const f = norm(filtro || '');
  const names = apps.map(a => a.Name).filter(n => !f || norm(n).includes(f));
  return { total: names.length, programas: names.slice(0, 150) };
}

const SITE_FALLBACK = { youtube: 'https://www.youtube.com', 'you tube': 'https://www.youtube.com', netflix: 'https://www.netflix.com', gmail: 'https://mail.google.com', 'google drive': 'https://drive.google.com', drive: 'https://drive.google.com', instagram: 'https://www.instagram.com', facebook: 'https://www.facebook.com', twitter: 'https://x.com', x: 'https://x.com', chatgpt: 'https://chatgpt.com', github: 'https://github.com', linkedin: 'https://www.linkedin.com', 'prime video': 'https://www.primevideo.com', twitch: 'https://www.twitch.tv', tiktok: 'https://www.tiktok.com', 'mercado livre': 'https://www.mercadolivre.com.br', 'whatsapp web': 'https://web.whatsapp.com', 'google agenda': 'https://calendar.google.com', 'google tradutor': 'https://translate.google.com' };
// distância de edição (erros de digitação: "fotoshop" → photoshop, "exel" → excel)
function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[b.length];
}
// nota de quanto um nome do menu Iniciar combina com o pedido (0 = nada)
function notaPrograma(n, q) {
  let s = 0;
  if (n === q) s = 100; else if (n.startsWith(q)) s = 80; else if (n.split(/\s+/).includes(q)) s = 70; else if (n.includes(q)) s = 50;
  else if (q.split(/\s+/).every(w => n.includes(w))) s = 40;
  else if (q.length >= 4 && !/\s/.test(q)) {
    // só para nomes curtos de uma palavra: tolera 1 letra errada (2 em nomes compridos)
    const lim = q.length >= 7 ? 2 : 1;
    if (n.split(/[\s\-_.]+/).some(w => w.length >= 3 && (distancia(w, q) <= lim || (w.length > q.length && distancia(w.slice(0, q.length), q) <= lim && q.length >= 5)))) s = 35;
  }
  if (s && /desinstal|uninstall|readme|leia-me|help|ajuda/.test(n)) s -= 60;
  return s > 0 ? s - n.length * 0.05 : 0;
}
let lancarApp = a => launchDetached('explorer.exe', [`shell:AppsFolder\\${a.AppID}`]);
const escolhas = () => { const c = config; return (c.programaEscolhas && typeof c.programaEscolhas === 'object') ? c.programaEscolhas : (c.programaEscolhas = {}); };
// confirmar_duvida: quem pede (a NOVA/robô conversando) prefere perguntar quando há 2+ programas quase empatados.
// Sem ele (rotinas, atalhos salvos) continua como antes: abre o mais provável.
// lembrar_como: depois que ele escolhe, guarda "pedido → programa" para não perguntar de novo.
async function abrir_programa({ nome, confirmar_duvida, lembrar_como } = {}) {
  const limpa = v => norm(v).replace(/[.!?,]+$/, '').replace(/\s+(pra|para|pro)\s+(mim|gente|nos)\b.*$/, '').replace(/\s+(de novo|novamente|outra vez|por favor|agora|ai|aí|rapidinho)$/g, '').replace(/\s+(de novo|novamente|outra vez|por favor)$/g, '').trim()
    .replace(/^(o|a|os|as)\s+/, '').replace(/^(programa|aplicativo|app)\s+/, '');
  const q = limpa(nome);
  if (!q) throw new Error('Qual programa?');
  if (BUILTIN[q]) {
    const target = BUILTIN[q];
    if (/:/.test(target) && shell) await shell.openExternal(target);
    else if (IS_WIN) launchDetached(target);
    return { aberto: nome };
  }
  const apps = await getStartApps();
  const abre = (a, extra = {}) => {
    const lc = lembrar_como && limpa(lembrar_como);
    if (lc && lc !== norm(a.Name)) { escolhas()[lc] = a.Name; try { saveConfig(); } catch (_) {} }
    lancarApp(a);
    return { aberto: a.Name, ...extra };
  };
  // já escolheu antes para esse mesmo pedido
  const lembrada = escolhas()[q] && apps.find(a => a.Name === escolhas()[q]);
  if (lembrada) return abre(lembrada);
  const scored = apps.map(a => ({ a, s: notaPrograma(norm(a.Name), q) })).filter(x => x.s > 0).sort((x, y) => y.s - x.s);
  if (!scored.length && SITE_FALLBACK[q]) {
    if (!shell) throw new Error('Só funciona dentro do app.');
    await shell.openExternal(SITE_FALLBACK[q]); return { aberto: q, site: SITE_FALLBACK[q] };
  }
  if (!scored.length) {
    const sug = apps.filter(a => q.split(/\s+/).some(w => w.length > 2 && norm(a.Name).includes(w))).slice(0, 5).map(a => a.Name);
    throw new Error(`Não achei o programa "${nome}" no menu Iniciar.` + (sug.length ? ` Parecidos: ${sug.join(', ')}.` : ''));
  }
  const top = scored[0];
  const empatados = scored.filter(x => x.s >= top.s - 6 && x.a.Name !== top.a.Name);
  if (confirmar_duvida && top.s < 95 && empatados.length) {
    const opcoes = [top, ...empatados].slice(0, 4).map(x => x.a.Name);
    return { aberto: null, ambiguo: true, opcoes, pergunta: `Achei mais de um programa parecido com "${nome}": ${opcoes.join(', ')}. Qual deles? (para abrir, chame abrir_programa com o nome exato e lembrar_como: "${q}")` };
  }
  return abre(top.a, top.s < 45 ? { aviso: `Não achei "${nome}" exato; abri o mais parecido.` } : {});
}

async function abrir_site({ url, navegador }) {
  let u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  const parsed = new URL(u);
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('Só abro links http/https.');
  if (!shell) throw new Error('Só funciona dentro do app.');
  if (navegador === 'chrome') return { aberto: parsed.href, navegador: require('./vitrine-postar').abrirNoChrome(parsed.href) };   // ele pediu no Chrome (sem Chrome, vai no padrão)
  await shell.openExternal(parsed.href);
  return { aberto: parsed.href };
}

async function info_sistema() {
  const kf = knownFolders();
  return {
    sistema: `${os.type()} ${os.release()}`, usuario: os.userInfo().username, computador: os.hostname(),
    memoria_total: human(os.totalmem()), memoria_livre: human(os.freemem()),
    processador: (os.cpus()[0] || {}).model, nucleos: os.cpus().length,
    ligado_ha_horas: +(os.uptime() / 3600).toFixed(1),
    pastas: kf, pastas_permitidas: config.allowedRoots,
  };
}

/* ------------------------------------------------------------------ */
/* Eventos para a interface (lembretes, instalações…)                   */
/* ------------------------------------------------------------------ */
const events = [];
let hooks = { notify: () => {}, checkUpdates: null, version: '', hud: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }
function pushEvent(tipo, texto, extra = {}) {
  events.push({ tipo, texto, quando: new Date().toISOString(), ...extra });
  if (events.length > 100) events.splice(0, events.length - 100);
}
// o cérebro (Edge) busca os eventos a cada 10 s; se parou (fechado ou bloqueado), quem fala o alerta é o robô
let ultimoPollEventos = 0;
async function eventos() { ultimoPollEventos = Date.now(); return { eventos: events.splice(0) }; }
const cerebroOuvindo = () => Date.now() - ultimoPollEventos < 25000;

/* ------------------------------------------------------------------ */
/* PDF                                                                  */
/* ------------------------------------------------------------------ */
function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function inline(t) {
  return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<i>$2</i>').replace(/`(.+?)`/g, '<code>$1</code>');
}
// Markdown simples -> HTML (títulos, listas, checklists, tabelas, negrito)
function mdToHtml(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  let html = '', list = null, table = null;
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  const closeTable = () => {
    if (!table) return;
    const [head, ...rows] = table.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r.join('')));
    html += '<table><thead><tr>' + head.map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
    table = null;
  };
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(l)) { closeList(); (table ||= []).push(l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())); continue; }
    closeTable();
    let m;
    if (!l.trim()) { closeList(); continue; }
    if ((m = l.match(/^(#{1,3})\s+(.*)/))) { closeList(); html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; continue; }
    if ((m = l.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)/))) { if (list !== 'ul') { closeList(); html += '<ul class="check">'; list = 'ul'; } html += `<li><span class="box">${m[1].trim() ? '☑' : '☐'}</span> ${inline(m[2])}</li>`; continue; }
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { closeList(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { closeList(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if (/^---+$/.test(l.trim())) { closeList(); html += '<hr>'; continue; }
    closeList(); html += `<p>${inline(l)}</p>`;
  }
  closeList(); closeTable();
  return html;
}
async function criar_pdf({ caminho, titulo, conteudo, abrir_depois = true }) {
  let p = safe(caminho);
  if (!/\.pdf$/i.test(p)) p += '.pdf';
  if (fs.existsSync(p)) throw new Error(`Já existe ${p}. Escolha outro nome.`);
  if (!electron || !electron.BrowserWindow) throw new Error('Criar PDF só funciona dentro do app.');
  const date = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page{size:A4;margin:18mm 16mm}
    body{font-family:'Segoe UI',Arial,sans-serif;color:#1d2433;font-size:11pt;line-height:1.5}
    header{border-bottom:3px solid #1aa8e0;padding-bottom:8px;margin-bottom:18px}
    header h1{margin:0;font-size:20pt;color:#0b2545}header .d{color:#6b7a90;font-size:9pt;margin-top:2px}
    h1{font-size:16pt;color:#0b2545}h2{font-size:13.5pt;color:#0b2545;margin-top:18px;border-bottom:1px solid #dde3ec;padding-bottom:3px}h3{font-size:12pt;color:#13315c}
    ul,ol{padding-left:22px}li{margin:3px 0}ul.check{list-style:none;padding-left:4px}.box{font-size:13pt;margin-right:4px}
    table{border-collapse:collapse;width:100%;margin:10px 0;font-size:10pt}th{background:#0b2545;color:#fff;text-align:left}
    th,td{border:1px solid #cfd7e3;padding:6px 8px}tr:nth-child(even) td{background:#f3f6fa}
    code{background:#eef2f7;padding:1px 4px;border-radius:3px}hr{border:none;border-top:1px solid #dde3ec;margin:16px 0}
    footer{position:fixed;bottom:0;left:0;right:0;text-align:right;font-size:8pt;color:#9aa7b8}
  </style></head><body><header><h1>${esc(titulo || path.basename(p, '.pdf'))}</h1><div class="d">${esc(date)}</div></header>
  ${mdToHtml(conteudo)}<footer>Gerado pela NOVA</footer></body></html>`;
  const win = new electron.BrowserWindow({ show: false, webPreferences: { javascript: false, offscreen: false } });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(doc));
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, pdf);
  } finally { win.destroy(); }
  if (abrir_depois && shell) shell.openPath(p);
  return { pdf_criado: p };
}

/* ------------------------------------------------------------------ */
/* Instalar programas (winget, o instalador oficial do Windows)         */
/* ------------------------------------------------------------------ */
function runCapture(cmd, args, timeout = 90000) {
  return new Promise(resolve => {
    execFile(cmd, args, { windowsHide: true, timeout, maxBuffer: 20 * 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
      resolve({ code: err ? (err.code ?? 1) : 0, out: String(stdout || ''), err: String(stderr || (err && err.message) || '') });
    });
  });
}
function parseWingetTable(out) {
  // o winget desenha uma animação com \r; fica só com o que sobrou em cada linha
  const lines = out.split('\n').map(l => l.split('\r').pop().replace(/\x08/g, ''));
  const sep = lines.findIndex(l => /^-{10,}/.test(l.trim()));
  if (sep < 1) return [];
  const header = lines[sep - 1];
  const starts = []; const re = /\S+/g; let m;
  while ((m = re.exec(header))) starts.push(m.index);
  const cols = starts.map((st, i) => [st, starts[i + 1] ?? 9999]);
  return lines.slice(sep + 1).filter(l => l.trim()).map(l => cols.map(([a, b]) => l.slice(a, b).trim()));
}
const ID_OK = /^[\w.+\-]{2,120}$/;
async function procurar_programa_instalavel({ nome }) {
  if (!IS_WIN) throw new Error('Só funciona no Windows.');
  if (!nome) throw new Error('Qual programa?');
  const r = await runCapture('winget', ['search', String(nome), '--accept-source-agreements', '--disable-interactivity']);
  const rows = parseWingetTable(r.out).filter(c => c[1] && ID_OK.test(c[1]));
  if (!rows.length) return { encontrados: 0, aviso: 'Nada encontrado no winget. ' + (r.err || '').slice(0, 200) };
  return { encontrados: rows.length, opcoes: rows.slice(0, 8).map(c => ({ nome: c[0], id: c[1], versao: c[2], origem: c[c.length - 1] })) };
}
const jobs = {};
function wingetJob(kind, id, nome) {
  const jobId = `${kind}-${Date.now()}`;
  const args = kind === 'instalar'
    ? ['install', '--id', id, '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity']
    : ['uninstall', '--id', id, '-e', '--silent', '--disable-interactivity'];
  jobs[jobId] = { tipo: kind, id, nome: nome || id, status: 'em andamento', inicio: new Date().toISOString() };
  const child = spawn('winget', args, { windowsHide: true });
  let out = '';
  child.stdout.on('data', d => { out += d; if (out.length > 20000) out = out.slice(-20000); });
  child.stderr.on('data', d => { out += d; });
  const done = (ok, msg) => {
    jobs[jobId].status = ok ? 'concluído' : 'falhou';
    jobs[jobId].detalhe = msg;
    const verbo = kind === 'instalar' ? 'instalação' : 'desinstalação';
    const texto = ok ? `A ${verbo} de ${jobs[jobId].nome} terminou.` : `A ${verbo} de ${jobs[jobId].nome} falhou.`;
    pushEvent(kind, texto, { ok, id });
    hooks.notify('NOVA', texto);
  };
  child.on('error', e => done(false, e.message));
  child.on('close', code => done(code === 0, out.split('\n').filter(l => l.trim()).slice(-3).join(' | ')));
  return jobId;
}
async function instalar_programa({ id, nome }) {
  if (!IS_WIN) throw new Error('Só funciona no Windows.');
  if (!ID_OK.test(String(id || ''))) throw new Error('Use o ID exato retornado por procurar_programa_instalavel.');
  const job = wingetJob('instalar', id, nome);
  return { iniciado: true, job, aviso: 'Instalação em andamento em segundo plano. Pode aparecer uma janela do Windows pedindo permissão. Eu aviso quando terminar.' };
}
async function desinstalar_programa({ id, nome }) {
  if (!IS_WIN) throw new Error('Só funciona no Windows.');
  if (!ID_OK.test(String(id || ''))) throw new Error('Informe o ID exato do programa (use listar_programas_instalados_winget).');
  const job = wingetJob('desinstalar', id, nome);
  return { iniciado: true, job };
}
async function status_instalacoes() { return { trabalhos: jobs }; }

/* ------------------------------------------------------------------ */
/* Lembretes (tocam mesmo com a janela fechada)                         */
/* ------------------------------------------------------------------ */
function reminders() { return (config.lembretes ||= []); }
async function criar_lembrete({ texto, data_hora, em_minutos, repetir }) {
  if (!texto) throw new Error('O que devo lembrar?');
  let at;
  if (em_minutos != null && !isNaN(+em_minutos)) at = Date.now() + (+em_minutos) * 60000;
  else if (data_hora) { at = new Date(data_hora).getTime(); }
  if (!at || isNaN(at)) throw new Error('Data/hora inválida. Use em_minutos ou data_hora no formato 2026-11-28T09:00.');
  if (at < Date.now() - 60000) throw new Error('Essa data/hora já passou.');
  const r = { id: 'L' + Date.now().toString(36), texto: String(texto), at, repetir: ['diario', 'semanal', 'dias_uteis'].includes(repetir) ? repetir : null };
  reminders().push(r); saveConfig();
  return { criado: true, id: r.id, quando: new Date(at).toLocaleString('pt-BR'), repetir: r.repetir };
}
async function listar_lembretes() {
  return { lembretes: reminders().sort((a, b) => a.at - b.at).map(r => ({ id: r.id, texto: r.texto, quando: new Date(r.at).toLocaleString('pt-BR'), repetir: r.repetir })) };
}
async function cancelar_lembrete({ id }) {
  const before = reminders().length;
  config.lembretes = reminders().filter(r => r.id !== id);
  saveConfig();
  if (config.lembretes.length === before) throw new Error('Lembrete não encontrado.');
  return { cancelado: id };
}
function nextOccurrence(r) {
  const d = new Date(r.at);
  do {
    d.setDate(d.getDate() + (r.repetir === 'semanal' ? 7 : 1));
  } while (r.repetir === 'dias_uteis' && (d.getDay() === 0 || d.getDay() === 6));
  return d.getTime();
}
function startScheduler() {
  setInterval(() => {
    const now = Date.now(); let changed = false;
    for (const r of [...reminders()]) {
      if (r.at <= now) {
        pushEvent('lembrete', r.texto, { id: r.id });
        hooks.notify('Lembrete da NOVA', r.texto);
        // aparece na tela mesmo se a voz falhar (fica até ele fechar)
        try { hooks.hud && hooks.hud({ id: 'lem-' + r.id + '-' + now, tipo: 'lembrete', texto: r.texto, quando: new Date(r.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }); } catch (_) {}
        if (r.repetir) r.at = nextOccurrence(r);
        else config.lembretes = reminders().filter(x => x !== r);
        changed = true;
      }
    }
    if (changed) saveConfig();
  }, 15000);
}

/* ------------------------------------------------------------------ */
/* Disco e atualizações                                                 */
/* ------------------------------------------------------------------ */
async function espaco_em_disco() {
  const drives = IS_WIN ? 'CDEFGH'.split('').map(l => l + ':\\') : ['/'];
  const out = [];
  for (const d of drives) {
    try {
      const st = await fsp.statfs(d);
      const total = st.blocks * st.bsize, livre = st.bavail * st.bsize;
      if (total > 0) out.push({ disco: d, total: human(total), livre: human(livre), livre_pct: Math.round(livre / total * 100) });
    } catch (_) {}
  }
  return { discos: out };
}
async function verificar_atualizacoes() {
  if (hooks.checkUpdates) hooks.checkUpdates(true);
  return { versao_atual: hooks.version, verificando: !!hooks.checkUpdates, aviso: hooks.checkUpdates ? 'Se houver versão nova, ela baixa sozinha e pergunta se pode reiniciar.' : 'Atualização automática só funciona na versão instalada.' };
}

/* ---------------- organizar uma pasta (ex.: Downloads) por tipo de arquivo ----------------
   Prévia primeiro (simular), depois move de uma vez. Só mexe nos ARQUIVOS soltos da pasta (subpastas ficam onde estão),
   nunca sobrescreve (se já existir, vira "nome (2).ext"), pula downloads em andamento e arquivos recém-alterados,
   e guarda um registro para desfazer. */
const CATEGORIAS = [
  ['Imagens', /\.(jpe?g|png|gif|webp|bmp|svg|heic|heif|tiff?|ico|avif|raw|cr2|nef)$/i],
  ['Vídeos', /\.(mp4|mkv|avi|mov|wmv|webm|flv|m4v|3gp|mpe?g)$/i],
  ['Músicas', /\.(mp3|wav|flac|m4a|aac|ogg|wma|opus|mid)$/i],
  ['PDFs', /\.pdf$/i],
  ['Documentos', /\.(docx?|odt|rtf|txt|md|pages|epub)$/i],
  ['Planilhas', /\.(xlsx?|xlsm|ods|csv|numbers)$/i],
  ['Apresentações', /\.(pptx?|odp|key)$/i],
  ['Compactados', /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|iso)$/i],
  ['Instaladores', /\.(exe|msi|msix|appx|bat|cmd|apk|dmg|pkg|deb|rpm)$/i],
  ['Código', /\.(js|ts|py|java|c|cpp|cs|php|html?|css|json|xml|ya?ml|sql|sh|ps1|ipynb)$/i],
  ['Fontes', /\.(ttf|otf|woff2?)$/i],
  ['Torrents', /\.torrent$/i],
];
const EM_ANDAMENTO = /\.(crdownload|part|partial|download|tmp|opdownload)$/i;
const catDe = nome => (CATEGORIAS.find(([, rx]) => rx.test(nome)) || ['Outros'])[0];
function livre(dst) {
  if (!fs.existsSync(dst)) return dst;
  const ext = path.extname(dst), base = dst.slice(0, dst.length - ext.length);
  for (let i = 2; i < 1000; i++) { const c = `${base} (${i})${ext}`; if (!fs.existsSync(c)) return c; }
  throw new Error('Nomes demais repetidos: ' + dst);
}
const desfazerFile = () => path.join(configFile ? path.dirname(configFile) : os.tmpdir(), 'organizar-desfazer.json');
async function organizar_pasta({ pasta = 'downloads', simular = true, por = 'tipo' } = {}) {
  const dir = safe(pasta);
  const st = await fsp.stat(dir).catch(() => null); if (!st || !st.isDirectory()) throw new Error('Pasta não encontrada: ' + dir);
  const ents = await fsp.readdir(dir, { withFileTypes: true });
  const plano = [], pulados = []; const agora = Date.now();
  for (const e of ents) {
    if (!e.isFile()) continue;
    const nome = e.name, src = path.join(dir, nome);
    if (/^(desktop\.ini|thumbs\.db)$/i.test(nome) || nome.startsWith('~$') || nome.startsWith('.')) continue;
    if (EM_ANDAMENTO.test(nome)) { pulados.push({ nome, motivo: 'download em andamento' }); continue; }
    const s2 = await fsp.stat(src).catch(() => null); if (!s2) continue;
    if (agora - s2.mtimeMs < 2 * 60e3) { pulados.push({ nome, motivo: 'alterado agora há pouco' }); continue; }
    const grupo = por === 'data' ? `${new Date(s2.mtimeMs).getFullYear()}-${String(new Date(s2.mtimeMs).getMonth() + 1).padStart(2, '0')}` : catDe(nome);
    plano.push({ nome, grupo, tamanho: s2.size, src });
  }
  const resumo = {}; for (const x of plano) { resumo[x.grupo] = resumo[x.grupo] || { arquivos: 0, bytes: 0, exemplos: [] }; resumo[x.grupo].arquivos++; resumo[x.grupo].bytes += x.tamanho; if (resumo[x.grupo].exemplos.length < 3) resumo[x.grupo].exemplos.push(x.nome); }
  const grupos = Object.entries(resumo).sort((a, b) => b[1].arquivos - a[1].arquivos).map(([g, v]) => ({ pasta: g, arquivos: v.arquivos, tamanho: human(v.bytes), exemplos: v.exemplos }));
  if (simular) return { pasta: dir, simulacao: true, total: plano.length, grupos, pulados: pulados.slice(0, 20), subpastas_intocadas: ents.filter(e => e.isDirectory()).length };
  if (!plano.length) return { pasta: dir, movidos: 0, grupos: [], aviso: 'Nada para organizar: não há arquivos soltos nessa pasta.' };
  const feitos = [], erros = [];
  for (const x of plano.slice(0, 5000)) {
    try {
      const destDir = path.join(dir, x.grupo); await fsp.mkdir(destDir, { recursive: true });
      const dst = livre(path.join(destDir, x.nome));
      await fsp.rename(x.src, dst); feitos.push({ de: x.src, para: dst });
    } catch (e) { erros.push({ nome: x.nome, erro: e.code === 'EBUSY' || e.code === 'EPERM' ? 'em uso por outro programa' : e.message }); }
  }
  try { await fsp.writeFile(desfazerFile(), JSON.stringify({ quando: new Date().toISOString(), pasta: dir, itens: feitos })); } catch (_) {}
  return { pasta: dir, movidos: feitos.length, grupos, erros: erros.slice(0, 20), total_erros: erros.length, pode_desfazer: true };
}
// desfaz a última organização (devolve cada arquivo para onde estava, sem sobrescrever nada)
async function desfazer_organizacao() {
  let reg; try { reg = JSON.parse(await fsp.readFile(desfazerFile(), 'utf8')); } catch (_) { throw new Error('Não há organização recente para desfazer.'); }
  let voltaram = 0; const erros = [];
  for (const it of (reg.itens || []).reverse()) {
    try { const para = safe(it.para), de = safe(it.de); if (!fs.existsSync(para)) continue; if (fs.existsSync(de)) { erros.push({ nome: path.basename(de), erro: 'já existe outro arquivo com esse nome' }); continue; } await fsp.rename(para, de); voltaram++; }
    catch (e) { erros.push({ nome: path.basename(it.de || ''), erro: e.message }); }
  }
  // tira as pastas que ficaram vazias
  for (const g of new Set((reg.itens || []).map(x => path.dirname(x.para)))) { try { if (!(await fsp.readdir(g)).length) await fsp.rmdir(g); } catch (_) {} }
  await fsp.rm(desfazerFile(), { force: true });
  return { pasta: reg.pasta, voltaram, erros: erros.slice(0, 20) };
}

const TOOLS = {
  organizar_pasta, desfazer_organizacao,
  listar_pasta, buscar_arquivos, abrir, mostrar_no_explorador, criar_pasta, mover, copiar, mover_varios, renomear,
  enviar_para_lixeira, ler_arquivo_texto, escrever_arquivo_texto, listar_programas, abrir_programa, abrir_site, info_sistema,
  criar_pdf, procurar_programa_instalavel, instalar_programa, desinstalar_programa, status_instalacoes,
  criar_lembrete, listar_lembretes, cancelar_lembrete, espaco_em_disco, verificar_atualizacoes, eventos,
};

async function runTool(name, args) {
  const fn = TOOLS[name];
  if (!fn) throw new Error(`Ferramenta desconhecida: ${name}`);
  // desfazer: guarda o "contrário" de cada ação que dá para voltar atrás
  if (/^(copiar|gerar_senha|tela_|tarefa_|prancheta_)/.test(name)) module.exports.ultimaFerramenta = { name, t: Date.now() };   // a área de transferência inteligente ignora o que a própria NOVA copiou
  let D = null, ctx = null; try { D = require('./desfazer'); ctx = D.antes(name, args || {}); } catch (_) {}
  const r = await fn(args || {});
  try { D && D.depois(name, args || {}, r, ctx); } catch (_) {}
  return r;
}

module.exports = { programas: getStartApps, cerebroOuvindo, _corrigeUsuario: corrigeUsuario, _notaPrograma: notaPrograma, _programasTeste: (list, lancar) => { appsCache = { at: Date.now(), list, teste: !!list }; if (lancar) lancarApp = lancar; }, realOf, runTool, loadConfig, saveConfig, avisoConfig, addAllowedRoot, knownFolders, resolvePath, checkAllowed, getConfig: () => config, TOOLS,
  setHooks, pushEvent, startScheduler, mdToHtml, parseWingetTable };
