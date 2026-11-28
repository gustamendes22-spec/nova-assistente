// Ponte NOVA → Claude Code (o "claude" instalado no PC do usuário, com o login dele).
// A NOVA manda a tarefa de programação, o Claude Code trabalha na pasta do projeto em segundo plano
// e, quando termina, a NOVA avisa por voz e guarda o que foi feito na memória.
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const tools = require('./tools');
const memory = require('./memory');

const IS_WIN = process.platform === 'win32';
const jobs = [];
let exePath = null;

function cfg() { return tools.getConfig(); }

function findClaude() {
  if (exePath) return Promise.resolve(exePath);
  return new Promise(resolve => {
    const done = p => { exePath = p; resolve(p); };
    if (!IS_WIN) return execFile('which', ['claude'], (e, out) => done(!e && out.trim() ? out.trim().split('\n')[0] : null));
    execFile('where.exe', ['claude'], { windowsHide: true }, (e, out) => {
      const list = (out || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const exe = list.find(p => /\.exe$/i.test(p)) || list.find(p => /\.cmd$/i.test(p)) || null;
      if (exe) return done(exe);
      // instalador nativo: %USERPROFILE%\.local\bin\claude.exe
      const guess = path.join(process.env.USERPROFILE || '', '.local', 'bin', 'claude.exe');
      done(fs.existsSync(guess) ? guess : null);
    });
  });
}

const TEST_TOOLS = ['Bash(npm *)', 'Bash(npx *)', 'Bash(node *)', 'Bash(pnpm *)', 'Bash(yarn *)', 'Bash(python *)', 'Bash(py *)', 'Bash(pip *)',
  'Bash(pytest *)', 'Bash(dotnet *)', 'Bash(git status *)', 'Bash(git diff *)', 'Bash(git log *)'].join(',');

async function claude_programar({ pasta, tarefa, continuar = false, criar_pasta = false }) {
  tarefa = String(tarefa || '').trim();
  if (!tarefa) throw new Error('Diga o que o Claude deve fazer.');
  if (!pasta) throw new Error('Diga em qual pasta do projeto o Claude deve trabalhar.');
  const dir = tools.resolvePath(pasta);
  tools.checkAllowed(dir);
  if (!fs.existsSync(dir)) {
    if (!criar_pasta) throw new Error(`A pasta ${dir} não existe. Para criar um projeto novo, peça com criar_pasta.`);
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.statSync(dir).isDirectory()) throw new Error('O caminho precisa ser uma pasta.');
  if (jobs.some(j => j.status === 'rodando' && j.pasta.toLowerCase() === dir.toLowerCase())) throw new Error('O Claude já está trabalhando nessa pasta. Espere terminar ou cancele.');

  const exe = await findClaude();
  if (!exe) throw new Error('Não encontrei o Claude Code neste computador. Instale pelo site code.claude.com (no Windows, no PowerShell: irm https://claude.ai/install.ps1 | iex), abra um terminal, rode "claude" uma vez para fazer login, e tente de novo.');

  // antes de deixar o Claude mexer: ponto de recuperação no Git (não altera nenhum arquivo)
  let ponto = null, gitRaiz = null;
  try { const dev = require('./dev'); gitRaiz = await dev.gitRoot(dir); if (gitRaiz) ponto = (await dev.TOOLS.git_ponto_recuperacao({ pasta: gitRaiz, descricao: 'antes do Claude Code: ' + tarefa.slice(0, 60) })).ponto; } catch (_) {}

  const projeto = path.basename(dir);
  const c = cfg();
  const modo = c.claudeModo || 'editar_e_testar';
  const sessions = (c.claudeSessions ||= {});
  const prev = continuar ? sessions[dir.toLowerCase()] : null;

  const ctx = memory.contextFor(projeto, tarefa);
  const prompt = `${tarefa}\n\n` +
    (ctx ? `Memória do usuário (decisões técnicas, problemas anteriores, tecnologias) — use como contexto:\n${ctx}\n\n` : '') +
    `Instruções: você está na pasta do projeto "${projeto}". Se for um projeto novo, crie os arquivos necessários. ` +
    `Teste o que for possível. No final, escreva uma linha começando com "RESUMO:" em português do Brasil, com no máximo 2 frases ` +
    `dizendo o que foi feito e como o usuário testa. Depois, se houver decisões técnicas importantes, escreva linhas começando com "DECISAO:" (no máximo 3).`;

  const args = ['-p', '--output-format', 'json', '--permission-mode', modo === 'auto' ? 'auto' : 'acceptEdits'];
  if (modo === 'editar_e_testar') args.push('--allowedTools', TEST_TOOLS);
  if (prev) args.push('--resume', prev);

  const useShell = IS_WIN && /\.cmd$/i.test(exe);
  const spawnArgs = useShell ? args.map(a => /[\s(),*]/.test(a) ? `"${a}"` : a) : args;
  const child = spawn(useShell ? `"${exe}"` : exe, spawnArgs, { cwd: dir, windowsHide: true, shell: useShell, env: { ...process.env } });

  const job = { id: Math.random().toString(36).slice(2, 8), pasta: dir, projeto, ponto, gitRaiz, tarefa: tarefa.slice(0, 300), status: 'rodando', inicio: new Date().toISOString(), modo, continuou: !!prev };
  jobs.unshift(job); if (jobs.length > 20) jobs.pop();
  job.child = child;
  let out = '', err = '';
  child.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-4e6); });
  child.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-1e5); });
  child.stdin.on('error', () => {});
  child.stdin.end(prompt);
  const timer = setTimeout(() => { try { kill(child); } catch (_) {} job.timeout = true; }, 60 * 60 * 1000);

  child.on('error', e => { clearTimeout(timer); finish(job, null, e.message); });
  child.on('close', code => {
    clearTimeout(timer);
    let j = null; try { j = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop()); } catch (_) { try { j = JSON.parse(out); } catch (_) {} }
    finish(job, j, (code && !j) ? (err.trim().split('\n').slice(-3).join(' ') || `código ${code}`) : null, code);
  });
  return { iniciado: true, id: job.id, projeto, pasta: dir, modo, ponto_recuperacao: ponto || (gitRaiz ? undefined : 'sem Git: não há como desfazer automaticamente'), aviso: 'O Claude Code está trabalhando em segundo plano. Eu aviso quando terminar.' };
}

function kill(child) {
  if (IS_WIN) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else child.kill('SIGTERM');
}

async function finish(job, j, errMsg, code) {
  if (job.status !== 'rodando') return;
  delete job.child;
  job.fim = new Date().toISOString();
  if (job.cancelado) { job.status = 'cancelado'; return; }
  const text = j && typeof j.result === 'string' ? j.result : '';
  if (j && j.session_id) { (cfg().claudeSessions ||= {})[job.pasta.toLowerCase()] = j.session_id; tools.saveConfig(); }
  if (j && typeof j.total_cost_usd === 'number') job.custo_usd = +j.total_cost_usd.toFixed(3);
  const failed = !j || j.is_error || errMsg || job.timeout;
  const m = text.match(/RESUMO:\s*([\s\S]+?)(?:\n(?:DECISAO:|$)|$)/i);
  job.resumo = (m ? m[1] : text).trim().replace(/\s+/g, ' ').slice(0, 500);
  job.resposta_completa = text.slice(0, 8000);
  if (failed) {
    job.status = 'erro';
    job.erro = job.timeout ? 'Passou de 1 hora e foi interrompido.' : (errMsg || job.resumo || 'Falhou sem explicação.');
    tools.pushEvent('claude', `O Claude Code teve um problema no projeto ${job.projeto}: ${job.erro.slice(0, 220)}`, { id: job.id, ok: false });
    return;
  }
  job.status = 'concluido';
  // o que mudou (para revisão)
  if (job.gitRaiz) { try { const dev = require('./dev'); job.alteracoes = (await dev.TOOLS.git_diff({ pasta: job.gitRaiz, resumo: true })).resumo.trim().split('\n').slice(-1)[0]; } catch (_) {} }
  tools.pushEvent('claude', `O Claude terminou no projeto ${job.projeto}. ${job.resumo || 'Tarefa concluída.'}`, { id: job.id, ok: true });
  // memória automática
  try {
    await memory.save({ texto: `Tarefa: ${job.tarefa} → Resultado: ${job.resumo}`.slice(0, 1000), categoria: 'problema_resolvido', projeto: job.projeto });
    for (const d of (text.match(/^DECISAO:\s*(.+)$/gim) || []).slice(0, 3)) await memory.save({ texto: d.replace(/^DECISAO:\s*/i, ''), categoria: 'decisao_tecnica', projeto: job.projeto });
  } catch (_) {}
}

async function claude_status({ id } = {}) {
  const pub = j => ({ id: j.id, projeto: j.projeto, status: j.status, tarefa: j.tarefa, inicio: j.inicio, fim: j.fim, resumo: j.resumo, erro: j.erro, custo_estimado_usd: j.custo_usd, ponto_recuperacao: j.ponto, alteracoes: j.alteracoes,
    ...(id ? { resposta_completa: j.resposta_completa } : {}) });
  if (id) { const j = jobs.find(x => x.id === id); if (!j) throw new Error('Tarefa não encontrada.'); return pub(j); }
  return { claude_instalado: !!(await findClaude()), tarefas: jobs.slice(0, 8).map(pub) };
}
async function claude_cancelar({ id }) {
  const j = id ? jobs.find(x => x.id === id) : jobs.find(x => x.status === 'rodando');
  if (!j || j.status !== 'rodando') throw new Error('Nenhuma tarefa do Claude rodando.');
  j.cancelado = true; if (j.child) kill(j.child);
  j.status = 'cancelado'; j.fim = new Date().toISOString();
  return { cancelado: j.projeto };
}
async function claude_config({ modo }) {
  if (!['editar', 'editar_e_testar', 'auto'].includes(modo)) throw new Error('Modo inválido.');
  cfg().claudeModo = modo; tools.saveConfig(); return { modo };
}

const TOOLS = { claude_programar, claude_status, claude_cancelar, claude_config };
module.exports = { TOOLS, findClaude };
