// NOVA — CODEX CLI como AUDITOR automático do modo trabalho (OpenAI, pela conta do ChatGPT do usuário).
// Igual ao Claude Code: um programa no PC que usa a ASSINATURA/conta do usuário — nunca a API paga.
//   · só roda em modo SÓ LEITURA (--sandbox read-only): lê o código e pode rodar os testes, mas não altera nada;
//   · a chave OPENAI_API_KEY/CODEX_API_KEY é tirada do ambiente, e se o login for por chave de API a NOVA recusa;
//   · o login é do usuário (rodando "codex" no terminal); a NOVA nunca digita senha;
//   · o relatório volta no formato da auditoria e é importado na tarefa do Painel de desenvolvimento.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const tools = require('./tools');

const IS_WIN = process.platform === 'win32';
let exeCache = null, exeT = 0;
const jobs = [];   // auditorias em andamento/recentes (só na memória)

/* ---------- achar o Codex (mesmo instalado depois que a NOVA abriu: o PATH do processo fica velho) ---------- */
function rodar(cmd, args, opts = {}) {
  // .cmd/.bat (instalação pelo npm) só roda com shell no Windows (senão o Node dá "spawn EINVAL")
  const shell = IS_WIN && /\.(cmd|bat)$/i.test(cmd);
  const a = shell ? args.map(x => /[\s"&|<>^]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x) : args;
  return new Promise(res => { try { execFile(shell ? `"${cmd}"` : cmd, a, { windowsHide: true, shell, timeout: opts.timeout || 15000, env: opts.env || ambiente(), encoding: 'utf8' }, (e, out, err) => res({ ok: !e, out: String(out || ''), err: String(err || (e && e.message) || '') })); } catch (e) { res({ ok: false, out: '', err: e.message }); } });
}
async function pathsDoUsuario() {
  if (!IS_WIN) return (process.env.PATH || '').split(path.delimiter);
  const r = await rodar('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetEnvironmentVariable('Path','User') + ';' + [Environment]::GetEnvironmentVariable('Path','Machine')"]);
  return [...(process.env.PATH || '').split(';'), ...r.out.trim().split(';')].map(s => s.trim()).filter(Boolean);
}
async function findCodex(forcar) {
  if (!forcar && exeCache && Date.now() - exeT < 5 * 60e3 && fs.existsSync(exeCache)) return exeCache;
  const nomes = IS_WIN ? ['codex.exe', 'codex.cmd'] : ['codex'];
  const dirs = [...await pathsDoUsuario()];
  const h = os.homedir(), la = process.env.LOCALAPPDATA || path.join(h, 'AppData', 'Local'), ad = process.env.APPDATA || path.join(h, 'AppData', 'Roaming');
  dirs.push(path.join(h, '.codex', 'bin'), path.join(h, '.local', 'bin'), path.join(la, 'Programs', 'codex'), path.join(la, 'Programs', 'Codex', 'bin'), path.join(la, 'OpenAI', 'Codex', 'bin'), path.join(ad, 'npm'), '/usr/local/bin', '/opt/homebrew/bin');
  for (const n of nomes) for (const d of dirs) { const p = path.join(d, n); try { if (fs.existsSync(p) && fs.statSync(p).isFile()) { exeCache = p; exeT = Date.now(); return p; } } catch (_) {} }
  exeCache = null; return null;
}
// nunca a API paga: as chaves da OpenAI saem do ambiente do processo do Codex
function ambiente() { const e = { ...process.env }; delete e.OPENAI_API_KEY; delete e.CODEX_API_KEY; delete e.OPENAI_BASE_URL; return e; }
function spawnCodex(exe, args, opts) {
  const shell = IS_WIN && /\.cmd$/i.test(exe);
  const a = shell ? args.map(x => /[\s"&|<>^]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x) : args;
  return spawn(shell ? `"${exe}"` : exe, a, { windowsHide: true, shell, env: ambiente(), ...opts });
}

// a Central consulta o estado do Codex sem rodar o programa a toda hora
let ultimo = null, ultimoT = 0;
async function statusCache() { if (ultimo && Date.now() - ultimoT < 120e3) return ultimo; try { await codex_status(); } catch (_) {} return ultimo; }
const NAO_INSTALADO = 'O Codex CLI não está instalado. No PowerShell: powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex" — depois rode "codex" uma vez e entre com a sua conta do ChatGPT.';
async function codex_status() {
  const exe = await findCodex(true);
  if (!exe) { ultimo = { instalado: false }; ultimoT = Date.now(); return { instalado: false, como_instalar: NAO_INSTALADO }; }
  const v = await rodar(exe, ['--version']);
  const l = await rodar(exe, ['login', 'status']);
  const txt = (l.out + ' ' + l.err).trim();
  const login = /chatgpt/i.test(txt) && !/not logged|não/i.test(txt) ? 'chatgpt' : /api key|api_key|apikey/i.test(txt) && !/not logged/i.test(txt) ? 'api' : /not logged|no credentials|não está/i.test(txt) ? 'nenhum' : 'desconhecido';
  ultimo = { instalado: true, login, versao: (v.out.match(/[\d.]+/) || [''])[0] || undefined }; ultimoT = Date.now();
  return { instalado: true, caminho: exe, versao: (v.out.match(/[\d.]+/) || [''])[0] || undefined, login, login_texto: txt.slice(0, 200),
    rodando: jobs.filter(j => j.status === 'rodando').map(pubJob),
    aviso: login === 'api' ? 'O Codex está logado com CHAVE DE API (cobrança por uso). A NOVA só usa a conta do ChatGPT: rode "codex logout" e depois "codex" para entrar com o ChatGPT.' : login === 'nenhum' ? 'O Codex não está logado. Abra o PowerShell, rode "codex" e escolha "Sign in with ChatGPT".' : undefined };
}

/* ---------- auditoria ---------- */
const pubJob = j => ({ id: j.id, tarefa: j.tarefa, projeto: j.projeto, status: j.status, inicio: j.inicio, fim: j.fim, erro: j.erro, agora: j.agora, importado: j.importado, conclusao: j.conclusao });
async function codex_auditar({ id } = {}) {
  const F = require('./trabalho-fluxo').TOOLS;
  if (jobs.some(j => j.status === 'rodando' && j.tarefa === id)) throw new Error('O Codex já está auditando essa tarefa.');
  const st = await codex_status();
  if (!st.instalado) throw new Error(NAO_INSTALADO);
  if (st.login === 'api') throw new Error(st.aviso);
  if (st.login === 'nenhum') throw new Error(st.aviso);
  // testes de AGORA (o registro da execução pode ser antigo); se não der para rodar, segue com o que tem
  try { const tv = await F.tarefa_ver({ id }); const tst = await require('./dev').TOOLS.projeto_testar({ pasta: tv.pasta }); await F.tarefa_atualizar_testes({ id, testes: tst }); } catch (_) {}
  const pac = await F.tarefa_pacote_auditoria({ id, para: 'codex' });
  const t = pac.tarefa;
  const dir = tools.checkAllowed(t.pasta);
  const saida = path.join(os.tmpdir(), `nova-codex-${crypto.randomBytes(4).toString('hex')}.md`);
  // no Windows, sem escolher uma sandbox o Codex recusa TODO comando ("blocked by policy"), até ler arquivo:
  // a "unelevated" não precisa de administrador e continua só leitura
  const args = ['exec', '--sandbox', 'read-only', ...(IS_WIN ? ['-c', 'windows.sandbox="unelevated"'] : []), '--skip-git-repo-check', '--color', 'never', '-C', dir, '-o', saida, '-'];
  const job = { id: 'X' + Date.now().toString(36), tarefa: id, projeto: t.projeto, pasta: dir, status: 'rodando', inicio: new Date().toISOString(), agora: 'lendo o projeto' };
  jobs.unshift(job); if (jobs.length > 10) jobs.pop();
  let A = null; try { A = require('./ai-activity'); A.iniciar({ id: 'codex:' + job.id, titulo: 'Auditoria do Codex: ' + t.titulo, origem: 'trabalho', provedor: 'codex', modelo: 'Codex CLI (conta do ChatGPT)', projeto: t.projeto, pasta: dir, etapa: 'auditoria', controles: [], ref: { tipo: 'codex', id: job.id }, descricao: 'Codex auditando (só leitura)' }); } catch (_) {}
  const filho = spawnCodex(st.caminho, args, { cwd: dir });
  job.filho = filho;
  let err = '';
  filho.stderr.on('data', d => { err += d; if (err.length > 2e5) err = err.slice(-2e5); const l = String(d).trim().split(/\r?\n/).filter(Boolean).pop(); if (l) { job.agora = l.replace(/\x1b\[[0-9;]*m/g, '').slice(0, 140); try { A && A.evento('codex:' + job.id, 'task_progress', { descricao: job.agora, leve: true }); } catch (_) {} } });
  filho.stdout.on('data', () => {});
  filho.stdin.on('error', () => {}); filho.stdin.end(pac.texto);
  const limite = setTimeout(() => { job.timeout = true; matar(filho); }, 40 * 60e3);
  filho.on('error', e => fim(job, null, e.message));
  filho.on('close', code => { clearTimeout(limite); let txt = ''; try { txt = fs.readFileSync(saida, 'utf8'); fs.unlinkSync(saida); } catch (_) {} fim(job, txt, code ? (err.trim().split('\n').slice(-3).join(' ') || `código ${code}`) : null); });
  return { iniciado: true, job: job.id, tarefa: id, aviso: 'O Codex está auditando em segundo plano (só leitura). Leva alguns minutos; o relatório entra sozinho na tarefa.' };
}
function matar(filho) { try { if (IS_WIN) execFile('taskkill', ['/pid', String(filho.pid), '/T', '/F'], { windowsHide: true }, () => {}); else filho.kill('SIGTERM'); } catch (_) {} }
async function fim(job, texto, erro) {
  if (job.status !== 'rodando') return;
  delete job.filho; job.fim = new Date().toISOString();
  const A = (() => { try { return require('./ai-activity'); } catch (_) { return null; } })();
  if (job.cancelado) { job.status = 'cancelado'; try { A && A.concluir('codex:' + job.id, { cancelado: true }); } catch (_) {} return; }
  const t = String(texto || '');
  if (!/=+\s*AUDITORIA\s*=+/i.test(t)) {
    job.status = 'erro'; job.erro = job.timeout ? 'Passou de 40 minutos e foi interrompido.' : amigavel(erro || (t ? 'O Codex respondeu fora do formato da auditoria.' : 'O Codex terminou sem resposta.'));
    job.resposta = t.slice(0, 20000);
    try { A && A.concluir('codex:' + job.id, { ok: false, erro: job.erro }); } catch (_) {}
    tools.pushEvent('codex', `A auditoria do Codex no projeto ${job.projeto} não deu certo: ${job.erro.slice(0, 200)}`, { id: job.id, tarefa: job.tarefa, ok: false });
    return;
  }
  try {
    const r = await require('./trabalho-fluxo').TOOLS.tarefa_importar_auditoria({ id: job.tarefa, texto: t, via: 'codex' });
    job.status = 'concluido'; job.importado = true; job.conclusao = r.tarefa && r.tarefa.auditorias.length ? r.tarefa.auditorias[r.tarefa.auditorias.length - 1].conclusao : undefined;
    try { A && A.concluir('codex:' + job.id, { ok: true, resultado: 'Auditoria: ' + (job.conclusao || 'importada') }); } catch (_) {}
    tools.pushEvent('codex', `O Codex terminou a auditoria do projeto ${job.projeto}: ${job.conclusao || 'relatório importado'}. Está no Painel de desenvolvimento.`, { id: job.id, tarefa: job.tarefa, ok: true });
  } catch (e) {
    job.status = 'erro'; job.erro = 'Não consegui importar o relatório: ' + e.message; job.resposta = t.slice(0, 20000);
    try { A && A.concluir('codex:' + job.id, { ok: false, erro: job.erro }); } catch (_) {}
    tools.pushEvent('codex', job.erro, { id: job.id, tarefa: job.tarefa, ok: false });
  }
}
function amigavel(m) {
  m = String(m || '');
  if (/usage limit|rate limit|quota|429/i.test(m)) return 'A conta do ChatGPT bateu no limite de uso do Codex por agora. Tente mais tarde (ou use o pacote manual).';
  if (/not logged|login|auth|401|unauthori/i.test(m)) return 'O Codex não está logado. Abra o PowerShell, rode "codex" e entre com a sua conta do ChatGPT.';
  return m.slice(0, 300);
}
async function codex_auditoria_status({ id, tarefa } = {}) {
  const j = id ? jobs.find(x => x.id === id) : jobs.find(x => x.tarefa === tarefa);
  if (!j) return { job: null };
  return { job: { ...pubJob(j), resposta: j.status === 'erro' ? j.resposta : undefined } };
}
async function codex_cancelar({ id, tarefa } = {}) {
  const j = jobs.find(x => x.status === 'rodando' && (x.id === id || x.tarefa === tarefa));
  if (!j) throw new Error('Nenhuma auditoria do Codex rodando.');
  j.cancelado = true; if (j.filho) matar(j.filho);
  return { cancelado: true };
}
const rodando = () => jobs.filter(j => j.status === 'rodando').length;

module.exports = { TOOLS: { codex_status, codex_auditar, codex_auditoria_status, codex_cancelar }, findCodex, rodando, statusCache, _t: { jobs, fim, ultimoStatus: () => ultimo, setExe: p => { exeCache = p; exeT = Date.now(); }, amigavel } };
