// Camada de desenvolvimento da NOVA: entende projetos (linguagens, frameworks, banco, estrutura, Git),
// busca e lê código com número de linha, edita com segurança (só em repositório Git e com ponto de
// recuperação antes), roda testes/comandos (sempre com confirmação na interface) e lista os agentes de
// programação disponíveis no PC (Claude Code, Gemini CLI, Codex, Aider…).
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const tools = require('./tools');
const memory = require('./memory');

const IS_WIN = process.platform === 'win32';
let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
let REG = null;
function regFile() { return REG ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'projetos.json'); }
function setRegFile(f) { REG = f; }
function readReg() { try { return JSON.parse(fs.readFileSync(regFile(), 'utf8')) || {}; } catch (_) { return {}; } }
function writeReg(r) { try { fs.mkdirSync(path.dirname(regFile()), { recursive: true }); fs.writeFileSync(regFile(), JSON.stringify(r, null, 1)); } catch (_) {} }

const SKIP = /^(node_modules|\.git|vendor|dist|build|out|target|bin|obj|\.next|\.nuxt|coverage|__pycache__|\.venv|venv|env|\.idea|\.vscode|storage|cache|\.cache|logs?|tmp|temp|packages)$/i;
const BIN_EXT = /\.(png|jpe?g|gif|webp|ico|bmp|svg|pdf|zip|rar|7z|gz|exe|dll|so|dylib|bin|woff2?|ttf|eot|mp[34]|wav|avi|mov|mkv|db|sqlite|lock|map|min\.js|psd|ai|docx?|xlsx?|pptx?)$/i;
const LANG = { js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript (React)', ts: 'TypeScript', tsx: 'TypeScript (React)', php: 'PHP', py: 'Python', java: 'Java', kt: 'Kotlin',
  cs: 'C#', vb: 'VB.NET', go: 'Go', rs: 'Rust', rb: 'Ruby', c: 'C', h: 'C/C++', cpp: 'C++', swift: 'Swift', dart: 'Dart', vue: 'Vue', svelte: 'Svelte', html: 'HTML', css: 'CSS', scss: 'SCSS', sql: 'SQL', sh: 'Shell', ps1: 'PowerShell', bat: 'Batch' };

function dirOk(pasta) {
  if (!pasta) throw new Error('Diga a pasta do projeto.');
  const d = tools.checkAllowed(tools.resolvePath(pasta));
  if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) throw new Error(`A pasta ${d} não existe.`);
  return d;
}
function run(cmd, args, cwd, timeout = 60000, input) {
  return new Promise(resolve => {
    const c = execFile(cmd, args, { cwd, windowsHide: true, timeout, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' }, (err, out, errOut) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(out || ''), err: String(errOut || (err && !out ? err.message : '') || ''), timeout: !!(err && err.killed) });
    });
    if (input != null) { c.stdin.on('error', () => {}); c.stdin.end(input); }
  });
}
// acha o git mesmo se ele foi instalado depois que a NOVA abriu (o PATH do processo fica desatualizado)
function gitExe() {
  if (!IS_WIN) return 'git';
  const cands = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')]
    .filter(Boolean).map(b => path.join(b, 'Git', 'cmd', 'git.exe'));
  const hit = cands.find(f => { try { return fs.existsSync(f); } catch (_) { return false; } });
  return hit || 'git';
}
const git = (dir, args, t) => run(gitExe(), ['-c', 'core.quotepath=false', '-c', 'color.ui=never', ...args], dir, t || 30000);
async function gitRoot(dir) { const r = await git(dir, ['rev-parse', '--show-toplevel']); return r.code === 0 ? path.resolve(r.out.trim()) : null; }
const cut = (s, n) => (s = String(s || '')).length > n ? s.slice(0, n) + `\n… (cortado, ${s.length - n} caracteres a mais)` : s;

/* ---------------- análise de projeto ---------------- */
async function walk(root, { maxFiles = 6000, deadline = Date.now() + 12000 } = {}) {
  const files = [], dirs = [];
  const q = [[root, 0]];
  while (q.length && files.length < maxFiles && Date.now() < deadline) {
    const [d, depth] = q.shift();
    let es; try { es = await fsp.readdir(d, { withFileTypes: true }); } catch (_) { continue; }
    for (const e of es) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { if (!SKIP.test(e.name) && !e.name.startsWith('.') && depth < 8) { q.push([full, depth + 1]); dirs.push(path.relative(root, full)); } }
      else if (e.isFile()) files.push(path.relative(root, full));
    }
  }
  return { files, dirs, cortado: q.length > 0 };
}
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } }
function readTxt(f, n = 20000) { try { return fs.readFileSync(f, 'utf8').slice(0, n); } catch (_) { return ''; } }

const FW = [
  [/"react"/, 'React'], [/"next"/, 'Next.js'], [/"vue"/, 'Vue'], [/"nuxt"/, 'Nuxt'], [/"svelte"/, 'Svelte'], [/"@angular\/core"/, 'Angular'], [/"express"/, 'Express'],
  [/"@nestjs\/core"/, 'NestJS'], [/"fastify"/, 'Fastify'], [/"electron"/, 'Electron'], [/"vite"/, 'Vite'], [/"tailwindcss"/, 'Tailwind'], [/"jquery"/, 'jQuery'], [/"bootstrap"/, 'Bootstrap'],
  [/"prisma"|"@prisma\/client"/, 'Prisma'], [/"sequelize"/, 'Sequelize'], [/"typeorm"/, 'TypeORM'], [/"mongoose"/, 'Mongoose'], [/"mysql2?"/, 'MySQL (driver)'], [/"pg"/, 'PostgreSQL (driver)'],
  [/"jest"/, 'Jest'], [/"vitest"/, 'Vitest'], [/"mocha"/, 'Mocha'], [/"playwright"|"@playwright\/test"/, 'Playwright'],
];
const PHPFW = [[/laravel\/framework/, 'Laravel'], [/symfony\//, 'Symfony'], [/codeigniter/i, 'CodeIgniter'], [/slim\/slim/, 'Slim'], [/phpunit\/phpunit/, 'PHPUnit'], [/doctrine\//, 'Doctrine']];
const PYFW = [[/django/i, 'Django'], [/flask/i, 'Flask'], [/fastapi/i, 'FastAPI'], [/sqlalchemy/i, 'SQLAlchemy'], [/pytest/i, 'pytest'], [/pandas/i, 'pandas']];

async function profile(dir) {
  const { files, dirs, cortado } = await walk(dir);
  const ext = {};
  for (const f of files) { const e = path.extname(f).slice(1).toLowerCase(); if (LANG[e]) ext[LANG[e]] = (ext[LANG[e]] || 0) + 1; }
  const linguagens = Object.entries(ext).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, n]) => `${l} (${n})`);
  const has = rx => files.some(f => rx.test(f.replace(/\\/g, '/')));
  const frameworks = new Set(), scripts = {}, deps = [];
  const pkg = readJson(path.join(dir, 'package.json'));
  if (pkg) {
    const all = JSON.stringify({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const [rx, n] of FW) if (rx.test(all)) frameworks.add(n);
    Object.assign(scripts, pkg.scripts || {});
    deps.push(...Object.keys(pkg.dependencies || {}).slice(0, 25));
  }
  const composer = readTxt(path.join(dir, 'composer.json'));
  if (composer) for (const [rx, n] of PHPFW) if (rx.test(composer)) frameworks.add(n);
  const py = readTxt(path.join(dir, 'requirements.txt')) + readTxt(path.join(dir, 'pyproject.toml'));
  if (py) for (const [rx, n] of PYFW) if (rx.test(py)) frameworks.add(n);
  if (has(/\.csproj$/)) frameworks.add('.NET');
  if (has(/(^|\/)pom\.xml$/)) frameworks.add('Maven');
  if (has(/(^|\/)build\.gradle(\.kts)?$/)) frameworks.add('Gradle');
  if (has(/(^|\/)go\.mod$/)) frameworks.add('Go modules');
  if (has(/(^|\/)Cargo\.toml$/)) frameworks.add('Cargo');
  if (has(/(^|\/)artisan$/)) frameworks.add('Laravel');
  if (has(/(^|\/)(Dockerfile|docker-compose\.ya?ml)$/)) frameworks.add('Docker');
  // banco de dados (só nomes, nunca valores de .env)
  const banco = new Set();
  const envKeys = readTxt(path.join(dir, '.env.example')) || readTxt(path.join(dir, '.env'));
  const conn = (envKeys.match(/^DB_CONNECTION\s*=\s*(\w+)/m) || [])[1];
  if (conn) banco.add(conn);
  if (/DATABASE_URL/.test(envKeys)) banco.add('DATABASE_URL configurada');
  if (has(/\.sql$/)) banco.add('arquivos .sql');
  if (has(/(^|\/)migrations?\//i)) banco.add('migrations');
  if (has(/schema\.prisma$/)) banco.add('Prisma schema');
  const pastas = [...new Set(dirs.filter(d => !d.includes(path.sep) && !d.includes('/')))].slice(0, 25);
  const entrada = ['index.php', 'public/index.php', 'artisan', 'main.py', 'app.py', 'manage.py', 'src/main.js', 'src/index.js', 'index.js', 'server.js', 'src/main.ts', 'src/index.ts', 'Program.cs', 'main.go']
    .filter(f => fs.existsSync(path.join(dir, f)));
  if (pkg && pkg.main) entrada.unshift(pkg.main);
  const testes = has(/(^|\/)(tests?|__tests__|spec)\//i) || has(/\.(test|spec)\.[jt]sx?$/) || has(/Test\.php$/) || has(/test_.*\.py$/);
  // Git
  let g = null; const root = await gitRoot(dir);
  if (root) {
    const [br, st, lg] = await Promise.all([git(dir, ['rev-parse', '--abbrev-ref', 'HEAD']), git(dir, ['status', '--porcelain']), git(dir, ['log', '-5', '--pretty=format:%h %ad %s', '--date=short'])]);
    const remote = await git(dir, ['remote', 'get-url', 'origin']);
    g = { raiz: root, branch: br.out.trim(), alteracoes_pendentes: st.out.split('\n').filter(Boolean).length, ultimos_commits: lg.out.split('\n').filter(Boolean), remoto: remote.code === 0 ? remote.out.trim().replace(/\/\/[^@/]+@/, '//') : null };
  }
  const readme = readTxt(path.join(dir, 'README.md'), 1500) || readTxt(path.join(dir, 'readme.md'), 1500);
  return {
    nome: (pkg && pkg.name) || path.basename(dir), pasta: dir, arquivos: files.length, cortado, linguagens, frameworks: [...frameworks], banco: [...banco],
    pastas_principais: pastas, entrada: [...new Set(entrada)].slice(0, 6), scripts: Object.fromEntries(Object.entries(scripts).slice(0, 15)), dependencias: deps,
    tem_testes: testes, comando_teste: testCommand(dir, pkg, files), git: g, readme_inicio: readme ? readme.replace(/\s+/g, ' ').slice(0, 500) : undefined,
  };
}
// Python do próprio projeto (.venv/venv/env): as bibliotecas do projeto só existem lá
function pythonDoProjeto(dir) {
  for (const d of ['.venv', 'venv', 'env']) {
    if (fs.existsSync(path.join(dir, d, 'Scripts', 'python.exe'))) return { exe: `${d}\\Scripts\\python`, pytest: fs.existsSync(path.join(dir, d, 'Lib', 'site-packages', 'pytest')) };
    if (fs.existsSync(path.join(dir, d, 'bin', 'python'))) {
      let pytest = false; try { pytest = fs.readdirSync(path.join(dir, d, 'lib')).some(v => fs.existsSync(path.join(dir, d, 'lib', v, 'site-packages', 'pytest'))); } catch (_) {}
      return { exe: `${d}/bin/python`, pytest };
    }
  }
  return null;
}
// nomes das dependências adicionadas (package.json: só as linhas "pacote": "versão"; requirements: só os pacotes)
function nomesDeps(nome, linhas) {
  if (/package\.json$/.test(nome)) return linhas.map(l => (l.match(/^\s*"(@?[\w.\/-]+)"\s*:\s*"(?:[~^<>=]|\d|latest|workspace:|npm:|github:|file:)/) || [])[1]).filter(n => n && !['name', 'version', 'description', 'main', 'module', 'type', 'license', 'author', 'packageManager', 'node', 'npm'].includes(n));
  return linhas.map(l => l.trim()).filter(l => l && !/^[#-]/.test(l) && !/^[{}\[\]]/.test(l)).map(l => (l.match(/^([A-Za-z0-9_.\[\]-]+)/) || [])[1]).filter(Boolean);
}
function subpastaPython(dir, files) {
  const tops = new Set((files || []).map(f => String(f).replace(/\\/g, '/')).filter(f => /(^|\/)(test_[^/]*|[^/]*_test)\.py$/.test(f) && f.includes('/')).map(f => f.split('/')[0]));
  for (const t of tops) {
    const d = path.join(dir, t);
    if (!fs.existsSync(path.join(d, 'pytest.ini')) && !fs.existsSync(path.join(d, 'pyproject.toml')) && !pythonDoProjeto(d)) continue;
    const py = pythonDoProjeto(d), cd = IS_WIN ? `cd /d "${t}" && ` : `cd "${t}" && `;
    if (py && py.pytest) return `${cd}${py.exe} -m pytest -q`;
    if (py) return `${cd}${py.exe} -m unittest discover${fs.existsSync(path.join(d, 'tests')) ? ' -s tests' : ''} -v`;
    return `${cd}python -m pytest -q`;
  }
  return null;
}
function testCommand(dir, pkg, files) {
  if (pkg && pkg.scripts && pkg.scripts.test && !/no test specified/.test(pkg.scripts.test)) return 'npm test';
  if (fs.existsSync(path.join(dir, 'vendor', 'bin', 'phpunit')) || fs.existsSync(path.join(dir, 'phpunit.xml')) || fs.existsSync(path.join(dir, 'phpunit.xml.dist'))) return IS_WIN ? 'vendor\\bin\\phpunit' : 'vendor/bin/phpunit';
  if (fs.existsSync(path.join(dir, 'artisan'))) return 'php artisan test';
  if ((files || []).some(f => /(^|[\\/])(test_.*|.*_test)\.py$/.test(f)) || fs.existsSync(path.join(dir, 'pytest.ini'))) {
    // testes Python numa subpasta (ex.: backend/ com pytest.ini e .venv próprios): roda LÁ, com o Python de lá
    const sub = !fs.existsSync(path.join(dir, 'pytest.ini')) && !pythonDoProjeto(dir) && subpastaPython(dir, files);
    if (sub) return sub;
    const py = pythonDoProjeto(dir);
    if (!py) return 'python -m pytest -q';
    if (py.pytest) return `${py.exe} -m pytest -q`;
    return `${py.exe} -m unittest discover${fs.existsSync(path.join(dir, 'tests')) ? ' -s tests' : ''} -v`;   // sem pytest no .venv
  }
  if ((files || []).some(f => /\.csproj$/.test(f))) return 'dotnet test';
  if (fs.existsSync(path.join(dir, 'go.mod'))) return 'go test ./...';
  if (fs.existsSync(path.join(dir, 'Cargo.toml'))) return 'cargo test';
  return null;
}

async function projeto_analisar({ pasta, nome }) {
  const dir = dirOk(pasta);
  const p = await profile(dir);
  if (nome) p.nome = String(nome).slice(0, 60);
  const reg = readReg();
  const key = p.nome.toLowerCase();
  reg[key] = { nome: p.nome, pasta: dir, linguagens: p.linguagens, frameworks: p.frameworks, banco: p.banco, comando_teste: p.comando_teste, atualizado: new Date().toISOString() };
  writeReg(reg);
  // memória do projeto (uma entrada por projeto, atualizada)
  try {
    const txt = `Projeto ${p.nome} (pasta ${dir}): ${p.linguagens.slice(0, 4).join(', ')}${p.frameworks.length ? '; frameworks: ' + p.frameworks.join(', ') : ''}${p.banco.length ? '; banco: ' + p.banco.join(', ') : ''}${p.comando_teste ? '; testes: ' + p.comando_teste : ''}.`;
    await memory.TOOLS.memoria_salvar({ texto: txt, categoria: 'projeto', projeto: p.nome, origem: { tipo: 'analise_projeto' } });
  } catch (_) {}
  return p;
}
// baixar (clonar) um repositório do GitHub/GitLab/Bitbucket para o computador
function parseRepoUrl(u) {
  let x = String(u || '').trim().replace(/^git\+/, '');
  if (/^[\w.-]+\/[\w.-]+$/.test(x)) x = 'https://github.com/' + x;            // "usuario/repo"
  if (!/^https?:\/\//i.test(x)) x = 'https://' + x;
  const m = x.match(/^https?:\/\/(www\.)?(github\.com|gitlab\.com|bitbucket\.org)\/([\w.-]+)\/([\w.-]+?)(\.git)?\/?(?:[?#].*)?$/i);
  if (!m || m[4] === '.' || m[4] === '..') throw new Error('Não reconheci esse endereço. Use um link do GitHub, GitLab ou Bitbucket, como https://github.com/usuario/projeto');
  return { url: `https://${m[2].toLowerCase()}/${m[3]}/${m[4]}.git`, dono: m[3], nome: m[4] };
}
const CLONANDO = new Map();   // mesmo repositório pedido duas vezes: a 2ª espera a 1ª (não baixa em dobro)
async function git_clonar(args) {
  const k = (() => { try { return parseRepoUrl(args && args.url).url.toLowerCase(); } catch (_) { return ''; } })();
  if (k && CLONANDO.has(k)) { const r = await CLONANDO.get(k); return { ...r, aviso: 'Esse repositório já estava sendo baixado; usei o mesmo download.' }; }
  const p = clonar(args); if (k) CLONANDO.set(k, p.catch(e => { throw e; }));
  try { return await p; } finally { if (k) CLONANDO.delete(k); }
}
async function clonar({ url, pasta }) {
  const r = parseRepoUrl(url);
  const base = tools.checkAllowed(pasta ? tools.resolvePath(pasta) : path.join(tools.resolvePath('documentos'), 'Projetos'));
  await fsp.mkdir(base, { recursive: true });
  let dest = path.join(base, r.nome);
  if (fs.existsSync(dest)) {
    const o = await git(dest, ['remote', 'get-url', 'origin']);
    if (o.code === 0 && o.out.trim().replace(/\.git$/, '').toLowerCase() === r.url.replace(/\.git$/, '').toLowerCase()) {
      const pr = await projeto_analisar({ pasta: dest }).catch(() => null);
      return { ja_existia: true, pasta: dest, projeto: pr && pr.nome, dica: 'Esse repositório já estava baixado nessa pasta; usei a cópia existente.' };
    }
    let i = 2; while (fs.existsSync(dest + '-' + i)) i++; dest = dest + '-' + i;    // nunca sobrescreve
  }
  tools.checkAllowed(dest);
  const t0 = Date.now();
  const res = await new Promise(resolve => {
    execFile(gitExe(), ['-c', 'core.quotepath=false', 'clone', '--', r.url, dest], { cwd: base, windowsHide: true, timeout: 10 * 60000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },   // no Windows o Git Credential Manager abre a janela de login do GitHub se o repositório for privado
    (err, out, e) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : (err.code || 1)) : 0, err: String(e || (err && err.message) || ''), timeout: !!(err && err.killed) }));
  });
  if (res.code === 'ENOENT') throw new Error('O Git não está instalado neste computador. Ofereça instalar agora com instalar_programa (id "Git.Git", pede autorização); depois de instalado, tente baixar de novo (não precisa reiniciar a NOVA).');
  if (res.code !== 0) {
    try { if (fs.existsSync(dest) && !fs.readdirSync(dest).length) fs.rmdirSync(dest); } catch (_) {}
    if (res.timeout) throw new Error('O download demorou mais de 10 minutos e foi interrompido.');
    if (/not found|Authentication failed|could not read Username|terminal prompts disabled|403/i.test(res.err))
      throw new Error('O GitHub não liberou o acesso. Se o repositório for privado, entre na sua conta quando a janela de login do GitHub aparecer (ou rode "git clone" uma vez no terminal para salvar o login) e tente de novo. Confira também se o endereço está certo.');
    throw new Error('Não consegui baixar: ' + cut(res.err.trim(), 400));
  }
  const pr = await projeto_analisar({ pasta: dest }).catch(() => null);
  return { baixado: true, pasta: dest, url: r.url, segundos: Math.round((Date.now() - t0) / 1000), projeto: pr && pr.nome, perfil: pr || undefined };
}

/* ---------- publicar (commit + push) SÓ com autorização ----------
   1ª chamada (previa=true): mostra exatamente o que vai subir e gera um código de autorização (vale 10 min).
   2ª chamada (autorizacao=código): só funciona se nada mudou desde a prévia. Nunca força (sem --force). */
const PREVIAS = new Map();
async function estadoRepo(r) {
  const [br, st, head, up, ab] = await Promise.all([git(r, ['rev-parse', '--abbrev-ref', 'HEAD']), git(r, ['status', '--porcelain']), git(r, ['rev-parse', 'HEAD']),
    git(r, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']), git(r, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])]);
  const [atras, frente] = ab.code === 0 ? ab.out.trim().split(/\s+/).map(Number) : [0, null];
  return { branch: br.out.trim(), status: st.out, head: head.out.trim(), upstream: up.code === 0 ? up.out.trim() : '', atras, frente };
}
async function git_publicar({ pasta, mensagem, previa = false, autorizacao }) {
  const r = await repo(pasta);
  const e = await estadoRepo(r);
  if (!e.branch || e.branch === 'HEAD') throw new Error('O repositório não está numa branch (HEAD solto).');
  const arquivos = e.status.split('\n').filter(Boolean);
  if (!arquivos.length && e.frente === 0) throw new Error('Não há nada novo para enviar.');
  const msg = String(mensagem || '').trim().slice(0, 300);
  const chave = crypto.createHash('sha256').update([r, e.branch, e.head, e.status, msg].join('|')).digest('hex');
  if (previa) {
    const remoto = (await git(r, ['remote', 'get-url', 'origin'])).out.trim();
    if (!remoto) throw new Error('Esse repositório não tem um GitHub (remote origin) configurado.');
    const stat = arquivos.length ? (await git(r, ['diff', 'HEAD', '--stat'])).out.trim().split('\n').slice(-1)[0] : '';
    const token = crypto.randomBytes(6).toString('hex');
    PREVIAS.set(token, { chave, ate: Date.now() + 10 * 60e3 });
    return { previa: true, autorizacao: token, repositorio: r, remoto, branch: e.branch, destino: e.upstream || `origin/${e.branch} (nova no GitHub)`,
      arquivos: arquivos.slice(0, 40).map(l => l.slice(3) + (l.startsWith('??') && require('./trabalho-fluxo').segredo(l.slice(3)) ? ' (segredo: fica fora)' : '')), total_arquivos: arquivos.length, resumo: stat, commits_ja_prontos: e.frente || 0, atras_do_github: e.atras || 0, mensagem: msg || undefined };
  }
  const p = PREVIAS.get(String(autorizacao || ''));
  if (!p || p.ate < Date.now() || p.chave !== chave) throw new Error('Publicação sem autorização válida (ou algo mudou desde a prévia). Peça de novo para eu mostrar o que vai subir.');
  PREVIAS.delete(String(autorizacao));
  if (e.atras) throw new Error(`O GitHub tem ${e.atras} commit(s) mais novos nessa branch. Antes é preciso atualizar (git pull) — não vou forçar o envio.`);
  if (arquivos.length) {
    if (!msg) throw new Error('Falta a mensagem do commit.');
    const a = await git(r, ['add', '-A']); if (a.code !== 0) throw new Error('git add falhou: ' + a.err.trim());
    const novosAdd = (await git(r, ['diff', '--cached', '--name-only', '--diff-filter=A', '-z'])).out.split('\0').filter(Boolean);
    const fora = novosAdd.filter(f => require('./trabalho-fluxo').segredo(f));   // segredo novo nunca sobe
    if (fora.length) await git(r, ['reset', '-q', '--', ...fora]);
    if ((await git(r, ['diff', '--cached', '--name-only'])).out.trim()) {
      const c = await git(r, ['commit', '-m', msg]); if (c.code !== 0) throw new Error('git commit falhou: ' + cut(c.err || c.out, 500));
    }
  }
  const ps = await new Promise(resolve => execFile(gitExe(), ['push', ...(e.upstream ? [] : ['-u']), 'origin', 'HEAD'], { cwd: r, windowsHide: true, timeout: 5 * 60000, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
    (err, out, se) => resolve({ code: err ? 1 : 0, err: String(se || (err && err.message) || '') })));
  if (ps.code !== 0) {
    if (/rejected|non-fast-forward|fetch first/i.test(ps.err)) throw new Error('O GitHub recusou: tem mudanças mais novas lá. O commit ficou salvo no PC; atualize (git pull) e peça para publicar de novo.');
    if (/Authentication|could not read Username|403|denied/i.test(ps.err)) throw new Error('O GitHub não aceitou o login. O commit ficou salvo no PC; entre na sua conta do GitHub (janela de login do Git) e peça de novo.');
    throw new Error('O envio falhou (o commit ficou salvo no PC): ' + cut(ps.err.trim(), 400));
  }
  const novo = (await git(r, ['log', '-1', '--format=%h %s'])).out.trim();
  return { publicado: true, branch: e.branch, commit: novo, repositorio: r };
}

async function projeto_listar() {
  const reg = readReg();
  // cadastrados (fixos) primeiro, depois os usados mais recentemente
  return { projetos: Object.entries(reg).map(([chave, x]) => ({ ...x, chave })).filter(x => !x.oculto).sort((a, b) => (!!b.fixo - !!a.fixo) || (b.usado || b.atualizado || '').localeCompare(a.usado || a.atualizado || '')).map(x => ({ ...x, existe: !!x.pasta && fs.existsSync(x.pasta) })) };
}
/* ---------------- modo trabalho: lista de repositórios cadastrados ---------------- */
async function remoteDe(dir) { const o = await git(dir, ['remote', 'get-url', 'origin']); return o.code === 0 ? o.out.trim().replace(/^(https?:\/\/)[^@/]+@/, '$1') : ''; }
// cadastra por link (GitHub/GitLab/Bitbucket) e/ou pasta do PC. Não baixa nada: o download só acontece quando ele escolher trabalhar no projeto.
async function projeto_cadastrar({ url, pasta, nome, descricao } = {}) {
  if (!url && !pasta) throw new Error('Me passe o link do repositório (ex.: github.com/usuario/projeto) ou a pasta do projeto no PC.');
  const antes = readReg();
  let item = {};
  if (pasta) {
    const p = await projeto_analisar({ pasta, nome });
    item = { ...readReg()[p.nome.toLowerCase()] };
    if (!url) { const rm = await remoteDe(item.pasta).catch(() => ''); if (rm) { try { item.url = parseRepoUrl(rm).url.replace(/\.git$/, ''); } catch (_) {} } }
  }
  if (url) {
    const r = parseRepoUrl(url); item.url = r.url.replace(/\.git$/, '');
    if (!item.nome) item.nome = String(nome || r.nome).slice(0, 60);
    if (!item.pasta) {                                   // já baixado em Documentos\Projetos?
      const prov = path.join(tools.resolvePath('documentos'), 'Projetos', r.nome);
      if (fs.existsSync(prov) && (await remoteDe(prov).catch(() => '')).toLowerCase().replace(/\.git$/, '') === r.url.toLowerCase().replace(/\.git$/, '')) item.pasta = prov;
    }
  }
  const atual = readReg();
  // mesmo link ou mesma pasta já cadastrados: atualiza em vez de duplicar
  const achar = r => Object.keys(r).find(k => (item.url && r[k].url && r[k].url.toLowerCase() === item.url.toLowerCase()) || (item.pasta && r[k].pasta === item.pasta && r[k].fixo));
  const igual = achar(antes);
  const key = Object.keys(atual).find(k => (item.url && atual[k].url && atual[k].url.toLowerCase() === item.url.toLowerCase()) || (item.pasta && atual[k].pasta === item.pasta)) || item.nome.toLowerCase();
  atual[key] = { ...(atual[key] || {}), ...item, nome: (atual[key] && atual[key].nome) || item.nome, descricao: descricao ? String(descricao).slice(0, 200) : ((atual[key] || {}).descricao || ''), fixo: true, oculto: false, atualizado: (atual[key] || {}).atualizado || new Date().toISOString() };
  writeReg(atual);
  return { cadastrado: true, ja_existia: !!igual, projeto: atual[key], total: Object.values(atual).filter(x => x.fixo).length };
}
/* ---------------- modo trabalho automático: acha os repositórios sozinho e as logos ---------------- */
const LOGO_RX = /(^|\/)(logo|icon|icone|ícone|favicon|app-?icon|apple-touch-icon|logo192|logo512)[\w.-]*\.(png|svg|ico|jpe?g|webp)$/i;
const MIME = { png: 'image/png', svg: 'image/svg+xml', ico: 'image/x-icon', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
function melhorLogo(caminhos) {
  const nota = c => { const n = c.toLowerCase(); let p = 0;
    if (/(^|\/)logo[^/]*$/.test(n)) p += 6; if (/(^|\/)(app-?)?ic(o|on|one)[^/]*$/.test(n)) p += 5; if (/favicon/.test(n)) p += 3; if (/apple-touch|logo512|logo192|512|256/.test(n)) p += 2;
    if (/\.svg$/.test(n)) p += 2; if (/\.png$/.test(n)) p += 1; if (/\.ico$/.test(n)) p -= 1;
    if (/^(public|static|assets|build|resources|src\/assets|app\/static)\//.test(n)) p += 2;
    if (/node_modules|vendor|test|exemplo|example|docs?\//.test(n)) p -= 8; return p - n.split('/').length * 0.3; };
  return caminhos.filter(c => LOGO_RX.test(c)).sort((a, b) => nota(b) - nota(a))[0] || null;
}
async function logoLocal(dir) {
  const { files } = await walk(dir, { maxFiles: 4000, deadline: Date.now() + 2500 });
  const c = melhorLogo(files.map(f => f.split(path.sep).join('/'))); if (!c) return '';
  const f = path.join(dir, c); const st = await fsp.stat(f).catch(() => null); if (!st || st.size > 200000) return '';
  return `data:${MIME[path.extname(f).slice(1).toLowerCase()] || 'image/png'};base64,${(await fsp.readFile(f)).toString('base64')}`;
}
async function logoGithub(url) {
  const m = String(url || '').match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?$/i); if (!m) return '';
  const t = await ghJson(`https://api.github.com/repos/${m[1]}/${m[2]}/git/trees/HEAD?recursive=1`, 8000);
  const c = melhorLogo((t.tree || []).filter(x => x.type === 'blob' && (x.size || 0) <= 200000).map(x => x.path)); if (!c) return '';
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 8000);
  try { const r = await fetch(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/${c.split('/').map(encodeURIComponent).join('/')}`, { signal: ctrl.signal }); if (!r.ok) return '';
    const b = Buffer.from(await r.arrayBuffer()); return b.length <= 200000 ? `data:${MIME[c.split('.').pop().toLowerCase()] || 'image/png'};base64,${b.toString('base64')}` : ''; }
  finally { clearTimeout(to); }
}
let ghCache = { t: 0, donos: '', lista: [] };
async function reposGithub(donos) {
  const k = donos.join(','); if (ghCache.donos === k && Date.now() - ghCache.t < 3600e3) return ghCache.lista;
  const lista = [];
  for (const d of donos.slice(0, 3)) {
    try { const r = await ghJson(`https://api.github.com/users/${encodeURIComponent(d)}/repos?per_page=100&sort=pushed`, 10000);
      for (const x of r || []) if (!x.fork && !x.archived) lista.push({ nome: x.name, url: x.html_url, descricao: x.description || '', atualizado: x.pushed_at, linguagens: x.language ? [x.language] : [] }); } catch (_) {}
  }
  ghCache = { t: Date.now(), donos: k, lista }; return lista;
}
// junta: cadastrados + pastas com git em Documentos\Projetos + repositórios públicos do(s) seu(s) usuário(s) do GitHub. Busca as logos (guardadas por 7 dias).
async function projeto_descobrir({ github = true, logos = true } = {}) {
  const reg = readReg();
  const achou = { local: 0, github: 0 };
  // 1) pastas em Documentos\Projetos que são repositórios git
  let base = null; try { base = path.join(tools.resolvePath('documentos'), 'Projetos'); } catch (_) {}
  if (base && fs.existsSync(base)) {
    for (const e of await fsp.readdir(base, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || !fs.existsSync(path.join(base, e.name, '.git'))) continue;
      const dir = path.join(base, e.name);
      if (Object.values(reg).some(x => x.pasta === dir)) continue;
      let url = ''; try { url = parseRepoUrl(await remoteDe(dir)).url.replace(/\.git$/, ''); } catch (_) {}
      const dup = url && Object.keys(reg).find(k => (reg[k].url || '').toLowerCase() === url.toLowerCase());
      if (dup) { if (!reg[dup].pasta) reg[dup].pasta = dir; continue; }
      reg[e.name.toLowerCase()] = { nome: e.name, pasta: dir, url, fixo: true, auto: 'pasta', atualizado: new Date().toISOString() }; achou.local++;
    }
  }
  // 2) repositórios do GitHub dos donos que já aparecem nos seus projetos
  if (github) {
    const donos = [...new Set(Object.values(reg).map(x => (String(x.url || '').match(/github\.com\/([\w.-]+)\//i) || [])[1]).filter(Boolean))];
    for (const r of await reposGithub(donos)) {
      const k = Object.keys(reg).find(x => (reg[x].url || '').toLowerCase() === r.url.toLowerCase());
      if (k) { if (!reg[k].descricao && r.descricao) reg[k].descricao = r.descricao; if (!(reg[k].linguagens || []).length) reg[k].linguagens = r.linguagens; continue; }
      const key = reg[r.nome.toLowerCase()] ? r.nome.toLowerCase() + '-gh' : r.nome.toLowerCase();
      reg[key] = { nome: r.nome, url: r.url, descricao: r.descricao, linguagens: r.linguagens, fixo: true, auto: 'github', atualizado: r.atualizado }; achou.github++;
    }
  }
  // 3) logos (local primeiro; senão pelo GitHub)
  if (logos) {
    const fila = Object.keys(reg).filter(k => reg[k].fixo && !reg[k].oculto && (reg[k].logo === undefined || Date.now() - (reg[k].logoTs || 0) > 7 * 864e5));
    await Promise.all(fila.slice(0, 16).map(async k => {
      let l = ''; try { if (reg[k].pasta && fs.existsSync(reg[k].pasta)) l = await logoLocal(reg[k].pasta); if (!l && reg[k].url) l = await logoGithub(reg[k].url); } catch (_) {}
      reg[k].logo = l; reg[k].logoTs = Date.now();
    }));
  }
  writeReg(reg);
  return { ...(await projeto_listar()), novos: achou };
}
// atualiza o projeto com o GitHub (só se não houver alterações locais; nunca sobrescreve nada)
async function projeto_atualizar({ pasta } = {}) {
  const dir = projectDir(pasta);
  const st = await git(dir, ['status', '--porcelain']);
  if (st.out.trim()) throw new Error('Há alterações locais não salvas no git; não vou atualizar para não misturar. Faça commit ou guarde antes.');
  const r = await git(dir, ['pull', '--ff-only'], 60000);
  if (r.code !== 0) throw new Error('Não deu para atualizar só avançando (o histórico divergiu): ' + (r.err || r.out).trim().slice(0, 200));
  return { atualizado: true, saida: r.out.trim().slice(0, 400) };
}
// abre a pasta do projeto no VS Code (se não tiver o VS Code, abre no Explorador)
async function projeto_abrir_editor({ pasta } = {}) {
  const dir = projectDir(pasta);
  const cands = process.platform === 'win32' ? [path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft VS Code', 'Code.exe')] : [];
  const exe = cands.find(f => f && fs.existsSync(f));
  if (exe) { spawn(exe, [dir], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); return { aberto_no: 'VS Code', pasta: dir }; }
  const r = await run(process.platform === 'win32' ? 'cmd' : 'code', process.platform === 'win32' ? ['/c', 'code', dir] : [dir], dir, 8000);
  if (r.code === 0) return { aberto_no: 'VS Code', pasta: dir };
  try { const { shell } = require('electron'); if (shell) { await shell.openPath(dir); return { aberto_no: 'Explorador (VS Code não encontrado)', pasta: dir }; } } catch (_) {}
  throw new Error('Não achei o VS Code neste computador.');
}
async function projeto_remover({ nome } = {}) {
  const reg = readReg(), k = String(nome || '').toLowerCase().trim();
  const key = reg[k] ? k : Object.keys(reg).find(x => x.includes(k) || (reg[x].url || '').toLowerCase().endsWith('/' + k));
  if (!k || !key) throw new Error('Não achei esse projeto na lista.');
  const it = reg[key]; if (it.auto) reg[key] = { ...it, oculto: true, fixo: false }; else delete reg[key]; writeReg(reg);
  return { removido: it.nome, aviso: 'Só tirei da lista; nenhum arquivo foi apagado.' };
}
// escolhe o projeto para trabalhar: garante a cópia no PC (baixa se precisar) e devolve um resumo do estado
async function projeto_abrir_trabalho({ nome, chave } = {}) {   // chave = a entrada exata da lista (dois sistemas podem ter o mesmo nome)
  const reg = readReg(), k = String(chave && reg[chave] ? chave : nome || '').toLowerCase().trim();
  const key = chave && reg[chave] ? chave : reg[k] ? k : Object.keys(reg).find(x => x.includes(k) || (reg[x].url || '').toLowerCase().includes(k));
  if (!k || !key) throw new Error('Não achei esse projeto na lista. Diga "vamos trabalhar" para ver a lista.');
  let it = reg[key], baixou = false;
  if (!it.pasta || !fs.existsSync(it.pasta)) {
    if (!it.url) throw new Error(`A pasta de ${it.nome} não existe mais e não tenho o link para baixar.`);
    const c = await git_clonar({ url: it.url }); baixou = !c.ja_existia;
    const r2 = readReg(); r2[key] = { ...r2[key], ...it, pasta: c.pasta }; writeReg(r2); it = r2[key];
  }
  const r3 = readReg(); r3[key] = { ...r3[key], usado: new Date().toISOString() }; writeReg(r3);
  if (it.url) await git(it.pasta, ['fetch', '--quiet', 'origin'], 15000).catch(() => null);
  const st = await git_status({ pasta: it.pasta }).catch(() => null);
  const lg = await git_log({ pasta: it.pasta, quantidade: 3 }).catch(() => null);
  return { projeto: it.nome, pasta: it.pasta, url: it.url || '', baixou, linguagens: it.linguagens || [], frameworks: it.frameworks || [], comando_teste: it.comando_teste || '',
    branch: st && st.branch, alterados: st ? st.total_alterados : null, a_enviar: st && st.commits_a_enviar, a_receber: st && st.commits_a_receber, ultimos_commits: lg && (lg.commits || lg.log || lg) };
}
function projectDir(pasta) {
  // aceita o nome de um projeto já analisado no lugar da pasta
  const reg = readReg(), k = String(pasta || '').toLowerCase().trim();
  if (reg[k]) return dirOk(reg[k].pasta);
  return dirOk(pasta);
}

/* ---------------- busca e leitura de código ---------------- */
async function codigo_buscar({ pasta, termo, regex = false, extensoes, max = 40, diferenciar_maiusculas = false }) {
  const dir = projectDir(pasta);
  if (!termo) throw new Error('Diga o que procurar no código.');
  let rx;
  try { rx = regex ? new RegExp(termo, diferenciar_maiusculas ? '' : 'i') : new RegExp(String(termo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), diferenciar_maiusculas ? '' : 'i'); }
  catch (e) { throw new Error('Expressão inválida: ' + e.message); }
  const exts = extensoes ? String(extensoes).split(/[,\s]+/).filter(Boolean).map(e => '.' + e.replace(/^\./, '').toLowerCase()) : null;
  const { files } = await walk(dir, { deadline: Date.now() + 8000 });
  const out = []; let lidos = 0; const deadline = Date.now() + 12000;
  for (const f of files) {
    if (out.length >= Math.min(200, +max || 40) || Date.now() > deadline) break;
    if (BIN_EXT.test(f) || (exts && !exts.includes(path.extname(f).toLowerCase()))) continue;
    const full = path.join(dir, f);
    let st; try { st = fs.statSync(full); } catch (_) { continue; }
    if (st.size > 1.5e6) continue;
    const txt = readTxt(full, 1.5e6); lidos++;
    if (!rx.test(txt)) continue;
    const lines = txt.split(/\r?\n/);
    for (let i = 0; i < lines.length && out.length < (+max || 40); i++) if (rx.test(lines[i])) out.push({ arquivo: f, linha: i + 1, trecho: lines[i].trim().slice(0, 200) });
  }
  return { pasta: dir, termo, encontrados: out.length, resultados: out, arquivos_lidos: lidos };
}
async function codigo_ler({ caminho, inicio = 1, fim }) {
  const p = tools.checkAllowed(tools.resolvePath(caminho));
  if (BIN_EXT.test(p)) throw new Error('Esse arquivo não é de texto.');
  const txt = readTxt(p, 3e6);
  const lines = txt.split(/\r?\n/);
  const a = Math.max(1, +inicio || 1), b = Math.min(lines.length, +fim || a + 299, a + 399);
  return { caminho: p, total_linhas: lines.length, de: a, ate: b, conteudo: lines.slice(a - 1, b).map((l, i) => `${String(a + i).padStart(5)}| ${l}`).join('\n'), continua: b < lines.length };
}

/* ---------------- Git: estado, diferenças, pontos de recuperação, área isolada ---------------- */
async function repo(pasta) { const d = projectDir(pasta); const r = await gitRoot(d); if (!r) throw new Error('Essa pasta não é um repositório Git.'); return r; }
async function git_status({ pasta }) {
  const r = await repo(pasta);
  const [br, st, ab] = await Promise.all([git(r, ['rev-parse', '--abbrev-ref', 'HEAD']), git(r, ['status', '--porcelain']), git(r, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])]);
  const [atras, frente] = ab.code === 0 ? ab.out.trim().split(/\s+/).map(Number) : [null, null];
  return { repositorio: r, branch: br.out.trim(), alterados: st.out.split('\n').filter(Boolean).slice(0, 80), total_alterados: st.out.split('\n').filter(Boolean).length, commits_a_enviar: frente, commits_a_receber: atras };
}
async function git_log({ pasta, quantidade = 15, arquivo }) {
  const r = await repo(pasta);
  const args = ['log', `-${Math.min(100, +quantidade || 15)}`, '--pretty=format:%h|%ad|%an|%s', '--date=short'];
  if (arquivo) args.push('--', String(arquivo));
  const l = await git(r, args);
  return { repositorio: r, commits: l.out.split('\n').filter(Boolean).map(x => { const [h, d, a, ...s] = x.split('|'); return { hash: h, data: d, autor: a, mensagem: s.join('|') }; }) };
}
const REF = /^[\w./~^@{}-]{1,80}$/;
async function git_diff({ pasta, de, para, arquivo, resumo = false, limite }) {
  const LIM = Math.max(24000, Math.min(600000, +limite || 24000));   // a auditoria pede mais (o pacote divide em partes / o Codex lê tudo)
  const r = await repo(pasta);
  for (const x of [de, para]) if (x && !REF.test(x)) throw new Error('Referência inválida: ' + x);
  const args = ['diff', ...(de ? [de] : []), ...(para ? [para] : [])];
  const stat = await git(r, [...args, '--stat', ...(arquivo ? ['--', arquivo] : [])]);
  // arquivos NOVOS (ainda fora do Git) não aparecem no "git diff": entram aqui, senão a revisão esconde metade do trabalho
  const novos = (de || para) ? [] : await arquivosNovos(r, arquivo);
  let resumoTxt = stat.out;
  if (novos.length) {
    const linhas = stat.out.split('\n').filter(Boolean), fim = linhas.length ? linhas.pop() : '';
    const total = novos.reduce((s, n) => s + n.linhas, 0);
    resumoTxt = [...linhas, ...novos.map(n => ` ${n.caminho} | novo${n.binario ? '' : ', ' + n.linhas + ' linhas'}`),
      ` ${fim ? fim.trim() + ' · ' : ''}${novos.length} arquivo${novos.length > 1 ? 's' : ''} novo${novos.length > 1 ? 's' : ''} (${total} linhas)`].join('\n');
  }
  if (resumo) return { repositorio: r, resumo: cut(resumoTxt, 6000), arquivos_novos: novos.length || undefined };
  const d = await git(r, [...args, '-U3', ...(arquivo ? ['--', arquivo] : [])]);
  let dif = d.out;
  for (const n of novos) { if (dif.length > LIM) break; dif += `\n--- arquivo novo: ${n.caminho}\n` + (n.binario ? '(binário)\n' : n.texto.split('\n').map(l => '+' + l).join('\n') + '\n'); }
  return { repositorio: r, resumo: cut(resumoTxt, 3000), diferencas: cut(dif, LIM), comparando: de ? `${de}${para ? ' → ' + para : ' → arquivos atuais'}` : 'alterações ainda não commitadas' };
}
async function arquivosNovos(r, arquivo) {
  const l = await git(r, ['ls-files', '--others', '--exclude-standard', '-z', ...(arquivo ? ['--', arquivo] : [])]);
  const out = [];
  for (const c of l.out.split('\0').filter(Boolean).slice(0, 200)) {
    let buf = null; try { const st = await fsp.stat(path.join(r, c)); if (st.size <= 400000) buf = await fsp.readFile(path.join(r, c)); } catch (_) { continue; }
    const binario = !buf || buf.includes(0);
    const texto = binario ? '' : buf.toString('utf8');
    out.push({ caminho: c, binario, linhas: binario ? 0 : texto.split('\n').length - (texto.endsWith('\n') ? 1 : 0), texto: texto.slice(0, 12000) });
  }
  return out;
}
async function git_ponto_recuperacao({ pasta, descricao = '' }) {
  const r = await repo(pasta);
  const head = (await git(r, ['rev-parse', 'HEAD'])).out.trim();
  if (!head) throw new Error('O repositório ainda não tem nenhum commit.');
  // "git stash create" guarda o estado atual (com alterações não commitadas) SEM mexer nos arquivos
  const sc = await git(r, ['stash', 'create', `NOVA: ${String(descricao).slice(0, 80)}`]);
  const sha = sc.out.trim() || head;
  const nome = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const ref = `refs/nova/pontos/${nome}`;
  const u = await git(r, ['update-ref', '-m', `NOVA: ${String(descricao).slice(0, 80)}`, ref, sha]);
  if (u.code !== 0) throw new Error('Não consegui criar o ponto de recuperação: ' + u.err.trim());
  return { criado: true, repositorio: r, ponto: nome, commit: sha.slice(0, 10), incluiu_alteracoes_pendentes: !!sc.out.trim(), como_voltar: `git stash apply ${ref}  (ou: git checkout ${ref} -- .)` };
}
async function git_pontos_listar({ pasta }) {
  const r = await repo(pasta);
  const l = await git(r, ['for-each-ref', '--sort=-refname', '--format=%(refname:short)|%(objectname:short)|%(contents:subject)', 'refs/nova/pontos/']);
  return { repositorio: r, pontos: l.out.split('\n').filter(Boolean).slice(0, 30).map(x => { const [ref, c, ...m] = x.split('|'); return { ponto: ref.replace(/^nova\/pontos\//, ''), commit: c, descricao: m.join('|') }; }) };
}
async function git_area_isolada({ pasta, nome }) {
  const r = await repo(pasta);
  const n = String(nome || 'tarefa').toLowerCase().normalize('NFD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'tarefa';
  const branch = `nova/${n}`;
  const dest = path.join(path.dirname(r), `${path.basename(r)}-nova-${n}`);
  tools.checkAllowed(dest);
  if (fs.existsSync(dest)) throw new Error(`Já existe ${dest}.`);
  const w = await git(r, ['worktree', 'add', '-b', branch, dest], 120000);
  if (w.code !== 0) throw new Error('Não consegui criar a área isolada: ' + (w.err || w.out).trim().slice(0, 300));
  return { criada: true, pasta: dest, branch, original: r, aviso: 'As alterações nesta pasta não mexem na pasta original. Depois de revisar, dá para juntar com git merge ' + branch + '.' };
}

/* ---------------- edição segura de código ---------------- */
const lastCheckpoint = new Map();   // repositório → horário do último ponto automático
async function ensureCheckpoint(root, motivo) {
  const t = lastCheckpoint.get(root.toLowerCase());
  if (t && Date.now() - t < 60 * 60e3) return null;
  const r = await git_ponto_recuperacao({ pasta: root, descricao: motivo });
  lastCheckpoint.set(root.toLowerCase(), Date.now());
  return r;
}
async function codigo_editar({ caminho, procurar, substituir = '', todas = false }) {
  const p = tools.checkAllowed(tools.resolvePath(caminho));
  if (procurar == null || procurar === '') throw new Error('Diga o trecho exato a substituir (procurar).');
  if (!fs.existsSync(p)) throw new Error(`Não encontrei ${p}.`);
  const root = await gitRoot(path.dirname(p));
  if (!root) throw new Error('Por segurança só edito código dentro de um repositório Git (assim dá para desfazer). Para outro arquivo, crie um novo com escrever_arquivo_texto.');
  const txt = fs.readFileSync(p, 'utf8');
  const n = txt.split(procurar).length - 1;
  if (!n) throw new Error('Não achei esse trecho exato no arquivo. Leia o arquivo com codigo_ler e copie o trecho igualzinho.');
  if (n > 1 && !todas) throw new Error(`O trecho aparece ${n} vezes. Inclua mais linhas ao redor para ficar único, ou use todas=true.`);
  const ponto = await ensureCheckpoint(root, 'antes de editar ' + path.basename(p));
  const novo = todas ? txt.split(procurar).join(substituir) : txt.replace(procurar, () => substituir);
  fs.writeFileSync(p, novo, 'utf8');
  const d = await git(root, ['diff', '-U2', '--', p]);
  return { editado: p, substituicoes: todas ? n : 1, ponto_recuperacao: ponto ? ponto.ponto : 'já existe um ponto recente', diferenca: cut(d.out, 4000) };
}
async function codigo_criar_arquivo({ caminho, conteudo = '' }) {
  const p = tools.checkAllowed(tools.resolvePath(caminho));
  if (fs.existsSync(p)) throw new Error(`Já existe ${p}. Para mudar um arquivo existente use codigo_editar.`);
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(p, String(conteudo), 'utf8');
  return { criado: p, linhas: String(conteudo).split('\n').length };
}

/* ---------------- terminal e testes (a interface sempre pede confirmação) ---------------- */
const PERIGO = [/\bformat\s+[a-z]:/i, /\brm\s+-[a-z]*r[a-z]*f?\s+(\/|~|[a-z]:\\?)(\s|$)/i, /\b(del|erase)\s+.*\/s.*\s[a-z]:\\?(\s|$)/i, /\brd\s+\/s\s+\/q\s+[a-z]:\\?(\s|$)/i,
  /\bdiskpart\b/i, /\bbcdedit\b/i, /\breg\s+delete\s+hk(lm|ey_local_machine)/i, /\bshutdown\b/i, /\bcipher\s+\/w/i, /\bvssadmin\s+delete/i, /\bgit\s+push\b.*(--force|-f\b)/i,
  /\bgit\s+push\b/i, /\bnpm\s+publish\b/i, /\bInvoke-WebRequest\b.*\|\s*iex/i, /\b(curl|wget)\b.*\|\s*(sh|bash|iex)/i, /Remove-Item\s+.*-Recurse.*\s[a-z]:\\?(\s|$)/i];
async function terminal_executar({ pasta, comando, tempo_max = 120 }) {
  const dir = projectDir(pasta || '~');
  const cmd = String(comando || '').trim();
  if (!cmd) throw new Error('Diga o comando.');
  if (cmd.length > 1000) throw new Error('Comando longo demais.');
  // "cd /d "backend" && …": o cmd do Windows recebe as aspas escapadas e não acha a pasta; roda direto na subpasta (que precisa estar dentro do projeto)
  { const m = cmd.match(/^cd\s+(?:\/d\s+)?"?([^"&]+?)"?\s*&&\s*([\s\S]+)$/i);
    if (m) { const sub = path.resolve(dir, m[1].trim()), rel = path.relative(dir, sub);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel) && fs.existsSync(sub)) return terminal_executar({ pasta: sub, comando: m[2].trim(), tempo_max }).then(r => ({ ...r, pasta: dir, subpasta: rel, comando: cmd })); } }
  if (PERIGO.some(rx => rx.test(cmd))) throw new Error('Esse comando pode causar dano sério ou publicar algo (formatar, apagar disco, git push, publicar pacote…). Por segurança, não executo; rode você mesmo se tiver certeza.');
  const t0 = Date.now();
  const r = IS_WIN ? await run('cmd.exe', ['/d', '/s', '/c', cmd], dir, Math.min(600, +tempo_max || 120) * 1000) : await run('/bin/sh', ['-c', cmd], dir, Math.min(600, +tempo_max || 120) * 1000);
  return { pasta: dir, comando: cmd, codigo_saida: r.code, ok: r.code === 0, segundos: Math.round((Date.now() - t0) / 100) / 10, saida: cut(r.out, 12000), erros: cut(r.err, 6000), tempo_esgotado: r.timeout || undefined };
}
async function projeto_testar({ pasta, comando }) {
  const dir = projectDir(pasta);
  const cmd = comando || testCommand(dir, readJson(path.join(dir, 'package.json')), (await walk(dir, { maxFiles: 3000, deadline: Date.now() + 5000 })).files);
  if (!cmd) throw new Error('Não identifiquei como rodar os testes deste projeto. Diga o comando.');
  const r = await terminal_executar({ pasta: dir, comando: cmd, tempo_max: 600 });
  const all = r.saida + '\n' + r.erros;
  const m = all.match(/(\d+)\s+(passed|passing|passaram)/i), f = all.match(/(\d+)\s+(failed|failing|falharam)/i);
  // "falhou" porque falta instalar biblioteca não é defeito do código: diz qual falta
  const falta = !r.ok && [...all.matchAll(/(?:ModuleNotFoundError: No module named|Cannot find module|ImportError: No module named|python(?:\.exe)?: No module named) ['"]?([\w.@/-]+)/g)].map(x => x[1].split('.')[0]);
  const faltando = falta && falta.length ? [...new Set(falta)].slice(0, 6) : undefined;
  // o motivo de verdade quando não passou (antes era só "Há testes falhando ou erro ao rodar")
  const ult = all.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(-4).join(' | ').slice(0, 300);
  const motivo = r.tempo_esgotado ? 'Os testes passaram de 10 minutos e foram interrompidos (pode ser teste travado esperando algo)'
    : f ? `${f[1]} teste(s) falharam${m ? ' e ' + m[1] + ' passaram' : ''}`
    : m ? `${m[1]} passaram, mas o comando terminou com erro (código ${r.codigo_saida}): ${ult}`
    : `Os testes não chegaram a rodar (código ${r.codigo_saida}): ${ult}`;
  return { ...r, resumo: r.ok ? 'Testes passaram' + (m ? ` (${m[1]})` : '') : faltando ? 'Testes não rodaram: falta instalar ' + faltando.join(', ') : motivo, ultimas_linhas: r.ok ? undefined : ult, faltam_bibliotecas: faltando, passaram: m ? +m[1] : undefined, falharam: f ? +f[1] : undefined };
}

/* ---------------- agentes de programação disponíveis ---------------- */
function which(bin) {
  return new Promise(res => execFile(IS_WIN ? 'where.exe' : 'which', [bin], { windowsHide: true, timeout: 5000 }, (e, out) => res(!e && String(out).trim() ? String(out).trim().split(/\r?\n/)[0] : null)));
}
async function dev_agentes() {
  const [claude, gemini, codex, aider, gitBin, node, php, python] = await Promise.all(['claude', 'gemini', 'codex', 'aider', 'git', 'node', 'php', 'python'].map(which));
  return {
    agentes: [
      { id: 'claude', nome: 'Claude Code', instalado: !!claude, uso: 'claude_programar (edita, testa e resume; integração completa)' },
      { id: 'nativo', nome: 'NOVA (ferramentas próprias)', instalado: true, uso: 'projeto_analisar, codigo_buscar, codigo_ler, codigo_editar, git_*, projeto_testar — funciona com Gemini ou Groq' },
      { id: 'gemini', nome: 'Gemini CLI', instalado: !!gemini, uso: gemini ? 'detectado; integração direta ainda não ativada' : 'não instalado' },
      { id: 'codex', nome: 'Codex CLI', instalado: !!codex, uso: codex ? 'detectado; integração direta ainda não ativada' : 'não instalado' },
      { id: 'aider', nome: 'Aider', instalado: !!aider, uso: aider ? 'detectado; integração direta ainda não ativada' : 'não instalado' },
    ],
    ferramentas: { git: !!gitBin, node: !!node, php: !!php, python: !!python },
  };
}


/* ---------------- analisar um repositório SÓ LENDO (não baixa, não altera nada) ----------------
   GitHub: lê pela API pública (descrição, linguagens, árvore de arquivos, commits recentes e os arquivos-chave).
   Pasta do PC: lê os arquivos direto (pula node_modules, .git, build…). Devolve um "dossiê" para a IA explicar. */
const CHAVE = [/^readme(\.\w+)?$/i, /^package\.json$/i, /^composer\.json$/i, /^requirements\.txt$/i, /^pyproject\.toml$/i, /^setup\.py$/i, /^pom\.xml$/i, /^build\.gradle(\.kts)?$/i,
  /^cargo\.toml$/i, /^go\.mod$/i, /^gemfile$/i, /^dockerfile$/i, /^docker-compose\.ya?ml$/i, /^\.env\.example$/i, /^manage\.py$/i, /^vercel\.json$/i, /^netlify\.toml$/i, /^tsconfig\.json$/i,
  /^vite\.config\.\w+$/i, /^next\.config\.\w+$/i, /^angular\.json$/i, /^schema\.prisma$/i, /\.sql$/i, /^app\.json$/i, /^index\.html$/i];
const ENTRADA = /^(src\/|app\/|lib\/|server\/|backend\/|api\/)?(index|main|app|server|bot|cli|run|wsgi|asgi|program|start)\.(js|ts|mjs|cjs|jsx|tsx|py|php|go|rs|java|kt|cs|rb|dart)$/i;
function escolherArquivos(lista) {
  // lista: [{ caminho, tamanho }] → arquivos para ler (chave primeiro, depois entradas e fontes centrais)
  const ok = lista.filter(f => !BIN_EXT.test(f.caminho) && !f.caminho.split('/').some(seg => SKIP.test(seg)) && (f.tamanho || 0) < 200000);
  const nome = f => f.caminho.split('/').pop();
  const prof = f => f.caminho.split('/').length;
  const chave = ok.filter(f => CHAVE.some(r => r.test(nome(f))) && prof(f) <= 3 && !(/\.sql$/i.test(f.caminho) && (f.tamanho || 0) > 30000)).sort((a, b) => prof(a) - prof(b)).slice(0, 10);
  const ent = ok.filter(f => ENTRADA.test(f.caminho) && !chave.includes(f)).slice(0, 5);
  const fonte = ok.filter(f => LANG[(f.caminho.split('.').pop() || '').toLowerCase()] && !chave.includes(f) && !ent.includes(f) && !/(^|\/)(test|tests|__tests__|spec|docs?|examples?)\//i.test(f.caminho) && !/\.(test|spec)\./i.test(f.caminho))
    .sort((a, b) => prof(a) - prof(b) || (b.tamanho || 0) - (a.tamanho || 0)).slice(0, 8);
  return [...chave, ...ent, ...fonte];
}
function arvoreResumo(lista, max = 160) {
  const pastas = {};
  for (const f of lista) { const parts = f.caminho.split('/'); const k = parts.length > 1 ? parts.slice(0, Math.min(2, parts.length - 1)).join('/') + '/' : '(raiz)'; pastas[k] = (pastas[k] || 0) + 1; }
  const linhas = Object.entries(pastas).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} — ${n} arquivo(s)`);
  const raiz = lista.filter(f => !f.caminho.includes('/')).map(f => f.caminho).slice(0, 40);
  return { total_arquivos: lista.length, pastas: linhas, arquivos_na_raiz: raiz, amostra: lista.slice(0, max).map(f => f.caminho) };
}
async function ghJson(url, ms = 10000) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NOVA-assistente', Accept: 'application/vnd.github+json' } });
    if (r.status === 404) { const e = new Error('404'); e.code = 404; throw e; }
    if (r.status === 403 || r.status === 429) { const e = new Error('limite'); e.code = 403; throw e; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(to); }
}
async function ghTexto(url, ms = 10000) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'NOVA-assistente' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
  finally { clearTimeout(to); }
}
async function lerGithub(dono, nome) {
  const base = `https://api.github.com/repos/${encodeURIComponent(dono)}/${encodeURIComponent(nome)}`;
  const info = await ghJson(base);
  const ramo = info.default_branch || 'main';
  const [langs, arv, commits] = await Promise.all([
    ghJson(base + '/languages').catch(() => ({})),
    ghJson(`${base}/git/trees/${encodeURIComponent(ramo)}?recursive=1`).catch(() => ({ tree: [] })),
    ghJson(base + '/commits?per_page=12').catch(() => []),
  ]);
  const lista = (arv.tree || []).filter(x => x.type === 'blob').map(x => ({ caminho: x.path, tamanho: x.size || 0 }));
  const escolhidos = escolherArquivos(lista);
  let total = 0; const arquivos = [];
  for (const f of escolhidos) {
    if (total > 42000) break;
    try {
      const t = await ghTexto(`https://raw.githubusercontent.com/${encodeURIComponent(dono)}/${encodeURIComponent(nome)}/${encodeURIComponent(ramo)}/${f.caminho.split('/').map(encodeURIComponent).join('/')}`);
      const lim = /^readme/i.test(f.caminho.split('/').pop()) ? 9000 : 4500;
      arquivos.push({ caminho: f.caminho, conteudo: cut(t, lim) }); total += Math.min(t.length, lim);
    } catch (_) {}
  }
  const somaL = Object.values(langs).reduce((a, b) => a + b, 0) || 1;
  return {
    origem: 'github', repositorio: `${dono}/${nome}`, link: info.html_url, descricao: info.description || '', site: info.homepage || '', topicos: info.topics || [],
    estrelas: info.stargazers_count, forks: info.forks_count, issues_abertas: info.open_issues_count, licenca: info.license && info.license.name, arquivado: !!info.archived,
    criado: info.created_at, atualizado: info.pushed_at, ramo_principal: ramo, privado: !!info.private,
    linguagens: Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, b]) => `${l} ${Math.round(100 * b / somaL)}%`),
    estrutura: arvoreResumo(lista), arvore_incompleta: !!arv.truncated,
    commits_recentes: (Array.isArray(commits) ? commits : []).slice(0, 12).map(c => ({ data: c.commit && c.commit.author && c.commit.author.date, autor: c.commit && c.commit.author && c.commit.author.name, mensagem: String(c.commit && c.commit.message || '').split('\n')[0].slice(0, 120) })),
    arquivos_lidos: arquivos,
  };
}
async function listarLocal(dir, rel = '', out = [], prof = 0) {
  if (out.length > 4000 || prof > 8) return out;
  let ents = []; try { ents = await fsp.readdir(path.join(dir, rel), { withFileTypes: true }); } catch (_) { return out; }
  for (const e of ents) {
    if (e.isSymbolicLink()) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { if (!SKIP.test(e.name) && !/^\./.test(e.name)) await listarLocal(dir, r, out, prof + 1); }
    else if (e.isFile()) { let t = 0; try { t = (await fsp.stat(path.join(dir, r))).size; } catch (_) {} out.push({ caminho: r, tamanho: t }); }
  }
  return out;
}
async function lerLocal(dir) {
  const lista = await listarLocal(dir);
  const p = await profile(dir).catch(() => ({}));
  const arquivos = []; let total = 0;
  for (const f of escolherArquivos(lista)) {
    if (total > 42000) break;
    try { const t = await fsp.readFile(path.join(dir, f.caminho), 'utf8'); const lim = /^readme/i.test(f.caminho.split('/').pop()) ? 9000 : 4500; arquivos.push({ caminho: f.caminho, conteudo: cut(t, lim) }); total += Math.min(t.length, lim); } catch (_) {}
  }
  let commits = [], remoto = '';
  try { const l = await git(dir, ['log', '-12', '--date=short', '--pretty=format:%ad|%an|%s']); if (l.code === 0) commits = l.out.trim().split('\n').filter(Boolean).map(x => { const [data, autor, ...m] = x.split('|'); return { data, autor, mensagem: m.join('|').slice(0, 120) }; }); } catch (_) {}
  try { const o = await git(dir, ['remote', 'get-url', 'origin']); if (o.code === 0) remoto = o.out.trim().replace(/\/\/[^@/]+@/, '//'); } catch (_) {}
  return { origem: 'pasta', pasta: dir, remoto, linguagens: p.linguagens || [], frameworks: p.frameworks || [], banco: p.banco || [], comando_teste: p.comando_teste || '',
    estrutura: arvoreResumo(lista), commits_recentes: commits, arquivos_lidos: arquivos };
}
async function repositorio_ler({ url, pasta } = {}) {
  if (pasta && !url) return lerLocal(dirOk(pasta));
  const r = parseRepoUrl(url || pasta);
  if (!/github\.com/i.test(r.url)) throw new Error('Por enquanto eu leio direto só do GitHub. Para GitLab/Bitbucket, baixe com git_clonar e analise a pasta.');
  try { return await lerGithub(r.dono, r.nome); }
  catch (e) {
    // privado (ou o GitHub limitou): usa a cópia já baixada, se houver
    const local = path.join(tools.resolvePath('documentos'), 'Projetos', r.nome);
    if (fs.existsSync(path.join(local, '.git'))) { const d = await lerLocal(local); d.aviso = 'Li a cópia que já está no seu computador (' + local + '), porque o GitHub não liberou a leitura direta.'; return d; }
    if (e.code === 404) throw new Error(`Não consegui ler ${r.dono}/${r.nome} pelo GitHub: ou ele é privado, ou o nome está errado. Se for privado, ofereça baixar com git_clonar (pede autorização) e depois analisar a pasta.`);
    if (e.code === 403) throw new Error('O GitHub limitou as consultas por agora (limite de 60 por hora sem login). Tente de novo mais tarde, ou baixe com git_clonar e analise a pasta.');
    throw new Error('Não consegui acessar o GitHub agora: ' + e.message);
  }
}

/* ---------------- oficina (modo trabalho): rascunho do pedido, aprovar e desfazer ---------------- */
// rascunho do que vai ser pedido ao Claude Code, por projeto; vai sendo preenchido enquanto o usuário conversa com a NOVA
const RASC_CAMPOS = ['objetivo', 'contexto', 'publico', 'mudancas', 'tecnologias', 'arquivos', 'fora_do_escopo', 'criterios', 'restricoes', 'duvidas'];
function rascFile() { return path.join(path.dirname(regFile()), 'rascunhos.json'); }
function lerRasc() { try { return JSON.parse(fs.readFileSync(rascFile(), 'utf8')) || {}; } catch (_) { return {}; } }
function gravarRasc(r) { try { fs.mkdirSync(path.dirname(rascFile()), { recursive: true }); fs.writeFileSync(rascFile(), JSON.stringify(r, null, 1)); } catch (_) {} }
const lista = v => (Array.isArray(v) ? v : String(v || '').split(/\n|;\s*/)).map(x => String(x).replace(/^[-•*\d.)\s]+/, '').trim()).filter(Boolean).map(x => x.slice(0, 300));
async function rascunho_ver({ projeto = 'geral' } = {}) {
  const r = lerRasc()[String(projeto).toLowerCase()];
  return r || { projeto, vazio: true };
}
// mesclar: listas somam itens novos (sem repetir); "remover" tira itens; texto substitui
async function rascunho_atualizar({ projeto = 'geral', remover = {}, substituir = false, ...campos } = {}) {
  const all = lerRasc(), k = String(projeto).toLowerCase();
  const r = substituir ? { projeto } : (all[k] || { projeto });
  for (const c of RASC_CAMPOS) {
    if (campos[c] === undefined) continue;
    if (c === 'objetivo' || c === 'contexto' || c === 'publico') { r[c] = String(campos[c] || '').trim().slice(0, 1500); continue; }
    const novos = lista(campos[c]), atuais = r[c] || [];
    r[c] = [...atuais, ...novos.filter(n => !atuais.some(a => a.toLowerCase() === n.toLowerCase()))].slice(0, 25);
  }
  for (const c of Object.keys(remover || {})) if (Array.isArray(r[c])) { const tira = lista(remover[c]).map(x => x.toLowerCase()); r[c] = r[c].filter(x => !tira.some(t => x.toLowerCase().includes(t))); }
  r.atualizado = new Date().toISOString(); delete r.vazio;
  all[k] = r; gravarRasc(all);
  return r;
}
async function rascunho_limpar({ projeto = 'geral', guardar_como_enviado = false } = {}) {
  const all = lerRasc(), k = String(projeto).toLowerCase(); const r = all[k];
  if (r && guardar_como_enviado) { (all.__enviados ||= []).unshift({ ...r, enviado: new Date().toISOString() }); all.__enviados = all.__enviados.slice(0, 30); }
  delete all[k]; gravarRasc(all); return { limpo: true };
}
// prompt final para o Claude Code a partir do rascunho. Projeto NOVO (pasta recém-criada) e projeto EXISTENTE têm
// instruções de trabalho diferentes; o que o usuário não decidiu vira padrão sensato (sem custo, sem publicar, com testes).
function promptDoRascunho(r, extra, info = {}) {
  const tem = v => v && (Array.isArray(v) ? v.length : String(v).trim());
  const sec = (t, v, padrao) => { const lista = [...(Array.isArray(v) ? v : tem(v) ? [v] : []), ...(padrao || [])];
    return lista.length ? `\n## ${t}\n${Array.isArray(v) || padrao ? lista.map(x => '- ' + x).join('\n') : v}\n` : ''; };
  const novo = !!info.novo;
  const SEMPRE = ['Sem serviços pagos nem chaves/senhas escritas no código; se algo precisar de chave, leia de variável de ambiente e documente num .env.example',
    'Não faça commit, push nem crie repositório remoto: o usuário revisa e salva depois'];
  const cab = novo
    ? `# Projeto novo: ${info.nome || r.projeto || ''}\nVocê vai criar este sistema do zero nesta pasta (por enquanto ela só tem README.md e .gitignore).\n\n## Objetivo\n${r.objetivo || '(veja os itens abaixo)'}\n`
    : `# Objetivo\n${r.objetivo || '(veja os itens abaixo)'}\n`;
  const corpo = sec('Contexto', r.contexto) + sec('Para quem / como vai ser usado', r.publico) +
    sec(novo ? 'Funcionalidades da primeira versão' : 'O que mudar', r.mudancas) +
    sec('Tecnologias', r.tecnologias, novo && !tem(r.tecnologias) ? ['Nada decidido: escolha a opção mais simples e popular para esse caso (que rode no Windows sem instalar muita coisa) e justifique em 2 linhas no README'] : null) +
    (novo ? '' : sec('Arquivos que provavelmente envolvem', r.arquivos)) +
    sec('Fora do escopo agora (não faça)', r.fora_do_escopo) +
    sec('Pronto quando', r.criterios, novo ? ['Roda localmente com um comando que está no README', 'Tem testes automáticos da lógica principal, e eles passam'] : ['Os testes que já existem continuam passando']) +
    sec('Restrições (respeite)', r.restricoes, SEMPRE) +
    sec('Dúvidas em aberto (decida pelo mais simples e explique no resumo)', r.duvidas);
  const como = novo
    ? ['Antes de programar, planeje rápido a estrutura de pastas e as dependências mínimas.',
       'Faça primeiro uma versão mínima que funcione de ponta a ponta; depois complete as funcionalidades.',
       'Rode o projeto e os testes você mesmo e corrija o que falhar antes de terminar.',
       'Escreva o README: o que é, como instalar, como rodar e como testar (em português).',
       'Mantenha o .gitignore cobrindo dependências, builds e arquivos .env.']
    : ['Leia os arquivos envolvidos antes de mudar e siga o estilo e os padrões que o projeto já usa.',
       'Faça mudanças pequenas e focadas no pedido; não refatore nem mexa no que não foi pedido.',
       'Rode os testes do projeto (e acrescente testes para o que mudou quando fizer sentido).',
       'Se algo do pedido for arriscado ou ambíguo, escolha o caminho mais seguro e explique no resumo.'];
  return cab + corpo + `\n## Como trabalhar\n${como.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n` + (extra ? `\n## Ajuste pedido agora\n${extra}\n` : '');
}
async function rascunho_prompt({ projeto = 'geral', ajuste } = {}) {
  const r = lerRasc()[String(projeto).toLowerCase()];
  if (!r && !ajuste) throw new Error('O rascunho está vazio: conversem sobre o que fazer primeiro.');
  if (r && !r.objetivo && !(r.mudancas || []).length && !ajuste) throw new Error('O rascunho ainda não tem objetivo nem mudanças.');
  // projeto novo = criado pela NOVA e ainda sem código (só o commit inicial)
  const reg = Object.values(readReg()).find(x => String(x.nome).toLowerCase() === String(projeto).toLowerCase());
  let novo = false;
  if (reg && reg.pasta && reg.criado_pela_nova) { try { const n = (await git(reg.pasta, ['rev-list', '--count', 'HEAD'])).out.trim(); const f = (await git(reg.pasta, ['ls-files'])).out.split('\n').filter(Boolean).length; novo = +n <= 1 && f <= 3; } catch (_) {} }
  return { prompt: promptDoRascunho(r || {}, ajuste, { novo: novo && !ajuste, nome: reg && reg.nome }), rascunho: r || null, projeto_novo: novo };
}
/* ---------------- projeto novo: pasta + git + README, já cadastrado no modo trabalho ---------------- */
const slugProj = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s.-]/g, '').trim().replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 60);
const IDENT = 'O Git deste PC ainda não sabe seu nome e e-mail (precisa uma vez só).';
async function projeto_criar({ nome, descricao = '', pasta_base } = {}) {
  const nomeLimpo = String(nome || '').replace(/[\r\n#]/g, ' ').trim().slice(0, 60);
  const slug = slugProj(nomeLimpo);
  if (!slug) throw new Error('Diga o nome do projeto.');
  const base = tools.checkAllowed(pasta_base ? tools.resolvePath(pasta_base) : path.join(tools.resolvePath('documentos'), 'Projetos'));
  fs.mkdirSync(base, { recursive: true });
  const dir = path.join(base, slug);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`Já existe uma pasta "${slug}" com arquivos em ${base}. Escolha outro nome (não vou mexer nela).`);
  // identidade antes de criar qualquer coisa (o primeiro commit precisa dela)
  const gn = (await git(base, ['config', 'user.name'])).out.trim(), ge = (await git(base, ['config', 'user.email'])).out.trim();
  if (!gn || !ge) throw new Error(IDENT + ' Me diga o nome e o e-mail que você quer usar nos commits.');
  fs.mkdirSync(dir, { recursive: true });
  const desc = String(descricao || '').trim().slice(0, 300);
  fs.writeFileSync(path.join(dir, 'README.md'), `# ${nomeLimpo}\n\n${desc || 'Projeto criado com a NOVA.'}\n`, { flag: 'wx' });
  fs.writeFileSync(path.join(dir, '.gitignore'), ['node_modules/', 'dist/', 'build/', '.venv/', 'venv/', '__pycache__/', '*.pyc', '.env', '.env.*', '!.env.example', '*.log', '.DS_Store', 'Thumbs.db', ''].join('\n'), { flag: 'wx' });
  let r = await git(dir, ['init', '-b', 'main']);
  if (r.code !== 0) { r = await git(dir, ['init']); if (r.code !== 0) throw new Error('git init falhou: ' + cut(r.err, 300)); await git(dir, ['checkout', '-b', 'main']); }
  await git(dir, ['add', '-A']);
  const c = await git(dir, ['commit', '-m', 'Início do projeto']);
  if (c.code !== 0) throw new Error(/identity unknown|tell me who you are|user\.email/i.test(c.err + c.out) ? IDENT : 'O primeiro commit falhou: ' + cut(c.err || c.out, 300));
  const cad = await projeto_cadastrar({ pasta: dir, nome: nomeLimpo, descricao: desc });
  const reg = readReg(); const k = Object.keys(reg).find(x => reg[x].pasta === dir);
  if (k) { reg[k].criado_pela_nova = true; reg[k].criado = new Date().toISOString(); writeReg(reg); }
  return { criado: true, nome: nomeLimpo, pasta: dir, projeto: cad.projeto, proximo: 'Abra o projeto no modo trabalho e conversem sobre o sistema; quando o rascunho estiver bom, mande para o Claude Code.' };
}
// GitHub: cria um repositório (privado por padrão) com a conta do usuário, se o GitHub CLI (gh) estiver instalado e logado;
// senão devolve o link da página "novo repositório" já preenchida para ele criar e depois ligar com projeto_github_ligar.
// Não envia código: o envio é sempre pelo git_publicar (prévia + confirmação).
async function projeto_github_criar({ pasta, nome, privado = true, descricao = '' } = {}) {
  const r = await repo(pasta);
  if ((await git(r, ['remote', 'get-url', 'origin'])).code === 0) throw new Error('Esse projeto já está ligado a um repositório remoto (origin).');
  const nm = slugProj(nome || path.basename(r)) || path.basename(r);
  const gh = await which('gh');
  if (gh) {
    const st = await run(gh, ['auth', 'status'], r, 15000);
    if (st.code === 0) {
      const cr = await run(gh, ['repo', 'create', nm, privado === false ? '--public' : '--private', '--source', r, '--remote', 'origin', ...(descricao ? ['--description', String(descricao).slice(0, 200)] : [])], r, 60000);
      if (cr.code !== 0) throw new Error('O GitHub não criou o repositório: ' + cut((cr.err || cr.out).trim(), 300));
      const url = (await git(r, ['remote', 'get-url', 'origin'])).out.trim();
      await projeto_cadastrar({ pasta: r }).catch(() => {});
      return { criado: true, url, privado: privado !== false, aviso: 'Repositório criado e ligado. O código ainda não foi enviado: peça para publicar quando quiser (mostro a prévia antes).' };
    }
  }
  return { manual: true, link: `https://github.com/new?name=${encodeURIComponent(nm)}&visibility=${privado === false ? 'public' : 'private'}${descricao ? '&description=' + encodeURIComponent(String(descricao).slice(0, 200)) : ''}`,
    instrucao: 'O GitHub CLI não está instalado/logado. Abra o link (já vem com o nome e privado), crie o repositório SEM README, e me passe o endereço dele para eu ligar (projeto_github_ligar).' };
}
async function projeto_github_ligar({ pasta, url } = {}) {
  const r = await repo(pasta);
  const u = parseRepoUrl(url).url.replace(/\.git$/, '') + '.git';
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(u)) throw new Error('Me passe o endereço do repositório no GitHub (github.com/usuario/projeto).');
  const atual = await git(r, ['remote', 'get-url', 'origin']);
  if (atual.code === 0) { if (atual.out.trim().replace(/\.git$/, '') === u.replace(/\.git$/, '')) return { ligado: true, url: u, ja_estava: true }; throw new Error('Esse projeto já está ligado a outro repositório (' + atual.out.trim() + ').'); }
  const a = await git(r, ['remote', 'add', 'origin', u]); if (a.code !== 0) throw new Error('Não consegui ligar: ' + cut(a.err, 200));
  await projeto_cadastrar({ pasta: r }).catch(() => {});
  return { ligado: true, url: u, codigo_enviado: false, aviso: 'Ligado. Para enviar o código, peça para publicar (mostro a prévia antes).',
    instrucao: 'Diga com estas palavras: "Liguei a pasta ao repositório, mas o código ainda NÃO foi enviado: no GitHub ele continua vazio até você publicar. Quer que eu mostre a prévia e publique agora?" Não diga só "ligado".' };
}
// aprovar: commit LOCAL de tudo que mudou (não envia ao GitHub)
async function git_commit_local({ pasta, mensagem }) {
  const r = await repo(pasta);
  const st = (await git(r, ['status', '--porcelain'])).out.trim();
  if (!st) return { commit: false, aviso: 'Não há alterações para salvar.' };
  const msg = String(mensagem || '').trim().slice(0, 200) || 'Alterações feitas com a NOVA';
  const a = await git(r, ['add', '-A']); if (a.code !== 0) throw new Error('git add falhou: ' + cut(a.err, 300));
  // arquivo de segredo NOVO (.env, chave .pem, credenciais…) nunca entra no commit, mesmo sem .gitignore
  const novosAdd = (await git(r, ['diff', '--cached', '--name-only', '--diff-filter=A', '-z'])).out.split('\0').filter(Boolean);
  const fora = novosAdd.filter(f => require('./trabalho-fluxo').segredo(f));
  if (fora.length) await git(r, ['reset', '-q', '--', ...fora]);
  if (!(await git(r, ['diff', '--cached', '--name-only'])).out.trim()) return { commit: false, aviso: `Só havia arquivo de segredo para salvar (${fora.join(', ')}); ele fica fora do Git.`, fora_do_commit: fora };
  const c = await git(r, ['commit', '-m', msg]);
  if (c.code !== 0) {
    if (/identity unknown|tell me who you are|user\.email/i.test(c.err + c.out)) throw new Error('O Git deste PC ainda não sabe seu nome e e-mail (precisa uma vez só). Num terminal: git config --global user.name "Seu Nome" e git config --global user.email "seu@email.com" — depois aprove de novo. As alterações continuam lá.');
    throw new Error('git commit falhou: ' + cut(c.err || c.out, 400));
  }
  const sha = (await git(r, ['rev-parse', '--short', 'HEAD'])).out.trim();
  return { commit: true, sha, arquivos: st.split('\n').length - fora.length, mensagem: msg, aviso: 'Salvo só no PC. Para enviar ao GitHub, peça para publicar.' + (fora.length ? ` Deixei fora do commit (segredo): ${fora.join(', ')}.` : ''), fora_do_commit: fora.length ? fora : undefined };
}
// nome/e-mail que o Git usa nos commits (global, uma vez só). Só grava o que o usuário informou; não troca um já existente sem "substituir".
async function git_configurar_identidade({ nome, email, substituir } = {}) {
  nome = String(nome || '').replace(/[\r\n"]/g, ' ').trim().slice(0, 80);
  email = String(email || '').trim().slice(0, 120);
  if (nome.length < 2) throw new Error('Diga o nome que vai aparecer nos commits.');
  if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) throw new Error('Esse e-mail não parece válido.');
  const dir = require('os').homedir();
  const atualN = (await git(dir, ['config', '--global', 'user.name'])).out.trim(), atualE = (await git(dir, ['config', '--global', 'user.email'])).out.trim();
  if ((atualN || atualE) && !substituir && (atualN !== nome || atualE !== email) && atualN && atualE) return { ok: false, aviso: `O Git já está configurado como ${atualN} <${atualE}>. Para trocar, peça de novo dizendo para substituir.`, atual: { nome: atualN, email: atualE } };
  const a = await git(dir, ['config', '--global', 'user.name', nome]); if (a.code !== 0) throw new Error('Não consegui configurar o nome: ' + cut(a.err, 200));
  const b = await git(dir, ['config', '--global', 'user.email', email]); if (b.code !== 0) throw new Error('Não consegui configurar o e-mail: ' + cut(b.err, 200));
  return { ok: true, nome, email, aviso: 'Git configurado: os próximos commits saem com esse nome e e-mail.' };
}
// desfazer: volta os arquivos ao ponto de recuperação. Antes guarda o estado atual (dá para desfazer o desfazer);
// arquivos NOVOS criados depois do ponto vão para a Lixeira (nunca apaga direto); arquivos soltos que já existiam ficam.
async function git_voltar_ponto({ pasta, ponto, novos_desde }) {
  const r = await repo(pasta);
  const ref = `refs/nova/pontos/${String(ponto || '').replace(/[^\w-]/g, '')}`;
  const alvo = (await git(r, ['rev-parse', '--verify', ref])).out.trim();
  if (!alvo) throw new Error('Não achei esse ponto de recuperação.');
  const seguranca = await git_ponto_recuperacao({ pasta: r, descricao: 'antes de desfazer (para voltar se precisar)' });
  const ehStash = (await git(r, ['rev-parse', '--verify', '--quiet', alvo + '^2'])).code === 0;
  const base = ehStash ? (await git(r, ['rev-parse', alvo + '^1'])).out.trim() : alvo;
  // arquivos soltos criados depois do ponto
  const soltosAgora = (await git(r, ['ls-files', '--others', '--exclude-standard'])).out.split('\n').filter(Boolean);
  const antes = new Set(Array.isArray(novos_desde) ? novos_desde : []);
  const paraLixeira = Array.isArray(novos_desde) ? soltosAgora.filter(f => !antes.has(f)) : [];
  const rs = await git(r, ['reset', '--hard', base]); if (rs.code !== 0) throw new Error('Não consegui voltar: ' + cut(rs.err, 300));
  if (ehStash) { const ap = await git(r, ['stash', 'apply', alvo]); if (ap.code !== 0) throw new Error('Voltei o código, mas não consegui reaplicar suas alterações de antes: ' + cut(ap.err || ap.out, 300) + ` (elas estão guardadas no ponto ${ponto})`); }
  let lixeira = 0;
  for (const f of paraLixeira.slice(0, 300)) { try { await tools.TOOLS.enviar_para_lixeira({ caminho: path.join(r, f) }); lixeira++; } catch (_) {} }
  return { voltou: true, ponto, arquivos_novos_para_lixeira: lixeira, ponto_antes_de_desfazer: seguranca.ponto, aviso: `Se quiser o estado de antes de desfazer, ele ficou guardado no ponto ${seguranca.ponto}.` };
}
async function git_soltos({ pasta }) { const r = await repo(pasta); return { arquivos: (await git(r, ['ls-files', '--others', '--exclude-standard'])).out.split('\n').filter(Boolean) }; }

// revisão pela NOVA antes do "Aprovar": lê o que mudou (inclusive arquivos novos) e aponta riscos em linguagem simples.
// Sem IA: regras fixas (rápido, de graça, não inventa). A IA só conta o resultado.
function analisarDiff(diff) {
  const riscos = [], add = (nivel, texto) => { if (!riscos.some(r => r.texto === texto)) riscos.push({ nivel, texto }); };
  const arquivos = []; let cur = null;
  for (const l of String(diff).split('\n')) {
    let m;
    if ((m = l.match(/^diff --git a\/(.+?) b\/(.+)$/))) { cur = { caminho: m[2], mais: [], menos: [], apagado: false, novo: false }; arquivos.push(cur); continue; }
    if ((m = l.match(/^--- arquivo novo: (.+)$/))) { cur = { caminho: m[1].trim(), mais: [], menos: [], apagado: false, novo: true }; arquivos.push(cur); continue; }
    if (!cur) continue;
    if (/^deleted file mode/.test(l)) cur.apagado = true;
    else if (/^new file mode/.test(l)) cur.novo = true;
    else if (/^\+(?!\+\+)/.test(l)) cur.mais.push(l.slice(1));
    else if (/^-(?!--)/.test(l)) cur.menos.push(l.slice(1));
  }
  const TESTE = /(^|\/)(tests?|__tests__|spec)\/|(^|\/)test_[^/]+\.py$|_test\.(py|go)$|\.(test|spec)\.[jt]sx?$/i;
  const SENS = /(auth|login|senha|password|secret|token|crypt|secur|permiss|session|\.env\b|credential)/i;
  for (const f of arquivos) {
    const nome = f.caminho, mais = f.mais.join('\n'), menos = f.menos.join('\n');
    if (f.apagado && TESTE.test(nome)) add('alto', `apagou o arquivo de testes ${nome}`);
    else if (f.apagado) add('medio', `apagou o arquivo ${nome}`);
    const testesFora = (menos.match(/^\s*(def test_|async def test_|(it|test|describe)\s*\()/gm) || []).length - (mais.match(/^\s*(def test_|async def test_|(it|test|describe)\s*\()/gm) || []).length;
    if (!f.apagado && testesFora > 0) add('alto', `removeu ${testesFora} teste${testesFora > 1 ? 's' : ''} em ${nome}`);
    if (/@unittest\.skip\b(?!If|Unless)|pytest\.mark\.skip\b(?!if)|\b(xit|xdescribe)\s*\(|\.(skip|only)\s*\(/.test(mais)) add('medio', `desativou/limitou testes em ${nome}`);
    else if (/pytest\.mark\.skipif|@unittest\.skip(If|Unless)/.test(mais)) add('info', `tem teste que só roda em certas condições (skipif) em ${nome}: confira o motivo`);
    if (/(api[_-]?key|secret|token|senha|password|passwd)\s*[:=]\s*['"][^'"\s]{6,}['"]|\b(gsk_[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-][0-9A-Za-z_.-]{19,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,})/i.test(mais)) add('alto', `parece ter escrito uma senha/chave direto no código em ${nome}`);
    if (/(^|\/)\.env(\.[\w-]+)*\.(example|sample|exemplo|modelo|template|dist)$/i.test(nome) && (f.mais.length || f.menos.length)) add('info', `mexeu no modelo de configuração ${nome}: confira se só tem valores de exemplo`);
    else if (SENS.test(nome) && (f.mais.length || f.menos.length)) add('medio', `mexeu num arquivo sensível (login/senha/segurança): ${nome}`);
    if (/\bDROP\s+TABLE\b|\bTRUNCATE\b|\bDELETE\s+FROM\s+\w+\s*;/i.test(mais)) add('alto', `tem comando que apaga dados do banco em ${nome}`);
    else if (/\b(CREATE|ALTER)\s+TABLE\b|(^|\/)migrations?\//i.test(mais + '\n' + nome)) add('medio', `muda a estrutura do banco de dados (${nome})`);
    if (/\brm\s+-rf\b|shutil\.rmtree|os\.remove\(|os\.unlink\(|fs\.(rm|unlink|rmdir)(Sync)?\(|Remove-Item/.test(mais)) add('medio', `passou a apagar arquivos pelo programa (${nome})`);
    if (/\bos\.system\(|subprocess\.|child_process|\beval\(|\bexec\(/.test(mais)) add('medio', `passou a rodar comandos/código dinâmico (${nome})`);
    // internet: só quando chama um endereço de FORA (o próprio backend, localhost e os serviços do docker não contam); e-mail sempre
    const DEP = /(^|\/)(requirements[^/]*\.txt|constraints[^/]*\.txt|package(-lock)?\.json|pyproject\.toml|Pipfile(\.lock)?|poetry\.lock)$/.test(nome);
    if (!DEP && (/smtplib|nodemailer/.test(mais) || (/\brequests\.(get|post|put)|\bfetch\(|urllib|http\.client|axios|httpx/.test(mais) && /https?:\/\/(?!localhost\b|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|backend\b|frontend\b|db\b|\$\{)[\w-]+\.[\w.-]+/.test(mais)))) add('info', `passou a acessar a internet ou mandar e-mail (${nome})`);
    if (DEP && !/lock/.test(nome) && f.mais.length) { const novas = nomesDeps(nome, f.mais); if (novas.length) add('info', `adicionou dependências em ${nome}: ${novas.slice(0, 8).join(', ')}${novas.length > 8 ? '…' : ''}`); }
    if (f.menos.length > 150 && !f.apagado) add('info', `apagou ${f.menos.length} linhas em ${nome}`);
    if (/\b(TODO|FIXME|XXX)\b/.test(mais)) add('info', `deixou pendências (TODO/FIXME) em ${nome}`);
  }
  const ordem = { alto: 0, medio: 1, info: 2 };
  riscos.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
  return { riscos, arquivos: arquivos.length };
}
async function revisar_mudancas({ pasta } = {}) {
  const d = await git_diff({ pasta });
  const r = analisarDiff(d.diferencas || '');
  const altos = r.riscos.filter(x => x.nivel === 'alto').length, medios = r.riscos.filter(x => x.nivel === 'medio').length;
  return { ...r, resumo: altos ? `${altos} ponto(s) importante(s) para conferir antes de aprovar` : medios ? `${medios} ponto(s) de atenção` : r.riscos.length ? 'só observações' : 'nada preocupante encontrado' };
}
// painel do projeto: último commit, o que está sem salvar, testes (último resultado), ideias aprovadas esperando
async function projeto_painel({ pasta } = {}) {
  const r = await repo(pasta);
  const log = await git(r, ['log', '-1', '--date=format:%d/%m %H:%M', '--format=%h|%s|%cd']).catch(() => ({ out: '' }));
  const st = await git(r, ['status', '--porcelain']).catch(() => ({ out: '' }));
  const linhas = st.out.split('\n').filter(Boolean);
  const [h, msg, quando] = (log.out.trim() || '||').split('|');
  const ahead = await git(r, ['rev-list', '--count', '@{u}..HEAD']).catch(() => ({ out: '' }));
  return { pasta: r, ultimo_commit: h ? { id: h, mensagem: msg, quando } : null, sem_salvar: linhas.length, novos: linhas.filter(l => l.startsWith('??')).length, alterados: linhas.filter(l => !l.startsWith('??')).length,
    nao_publicados: ahead.code === 0 && /^\d+$/.test(ahead.out.trim()) ? +ahead.out.trim() : null, exemplos: linhas.slice(0, 6).map(l => l.slice(3)) };
}

const TOOLS = { revisar_mudancas, projeto_painel, projeto_criar, projeto_github_criar, projeto_github_ligar, git_configurar_identidade, rascunho_ver, rascunho_atualizar, rascunho_limpar, rascunho_prompt, git_commit_local, git_voltar_ponto, git_soltos, repositorio_ler, git_clonar, git_publicar, projeto_analisar, projeto_listar, projeto_cadastrar, projeto_remover, projeto_abrir_trabalho, projeto_abrir_editor, projeto_descobrir, projeto_atualizar, codigo_buscar, codigo_ler, codigo_editar, codigo_criar_arquivo, git_status, git_log, git_diff, git_ponto_recuperacao, git_pontos_listar, git_area_isolada,
  terminal_executar, projeto_testar, dev_agentes };
module.exports = { _git: gitExe, TOOLS, setRegFile, ensureCheckpoint, gitRoot, git, PERIGO, _t: { analisarDiff, profile, testCommand, pythonDoProjeto, parseRepoUrl, escolherArquivos, arvoreResumo, melhorLogo, promptDoRascunho } };
