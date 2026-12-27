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

// usa a ASSINATURA do usuário (Pro/Max), nunca a API paga: se houver ANTHROPIC_API_KEY no sistema,
// o Claude Code cobraria pela API — então ela é retirada do ambiente, a menos que o usuário autorize nas configurações.
// No Windows o Claude Code roda os comandos dele num "bash". Se apontar para um ATALHO que abre janela
// (ucrt64.exe, msys2_shell.cmd, git-bash.exe, mintty), cada comando abre uma janela de terminal vazia na sua tela e
// o trabalho pode travar esperando. Aqui garantimos o bash.exe "de verdade" (Git for Windows ou MSYS2), sem janela.
let bashCache;
function bashSemJanela(env) {
  if (!IS_WIN) return null;
  if (bashCache !== undefined) return bashCache;
  const fs = require('fs'), path = require('path');
  const atual = env.CLAUDE_CODE_GIT_BASH_PATH;
  if (atual && /^bash\.exe$/i.test(path.basename(atual)) && fs.existsSync(atual)) return (bashCache = atual);
  const pf = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432].filter(Boolean);
  const cand = [
    ...pf.map(p => path.join(p, 'Git', 'bin', 'bash.exe')),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'Git', 'bin', 'bash.exe'),
    'C:\\msys64\\usr\\bin\\bash.exe', 'C:\\tools\\msys64\\usr\\bin\\bash.exe',
  ].filter(Boolean);
  return (bashCache = cand.find(c => { try { return fs.existsSync(c); } catch (_) { return false; } }) || null);
}
// tudo que faria o Claude Code cobrar fora da assinatura (chave de API, token, outro endereço, Bedrock/Vertex/Foundry)
const VARS_API = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];
function claudeEnv() {
  const env = { ...process.env };
  for (const k of VARS_API) delete env[k];   // sempre: a NOVA só usa a assinatura (a opção antiga "usar API" não vale mais)
  const b = bashSemJanela(env);
  if (b) env.CLAUDE_CODE_GIT_BASH_PATH = b;
  else if (env.CLAUDE_CODE_GIT_BASH_PATH && !/bash\.exe$/i.test(env.CLAUDE_CODE_GIT_BASH_PATH)) delete env.CLAUDE_CODE_GIT_BASH_PATH;   // atalho com janela: melhor deixar o Claude procurar
  return env;
}
function temChaveApi() { return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN); }
// 2ª trava, na hora: o Claude Code diz no começo de cada execução de onde veio a autorização (apiKeySource).
// Assinatura = "none". Qualquer chave (variável, apiKeyHelper do settings.json…) → a NOVA para na hora.
function fonteApi(ev) {
  if (!ev || ev.type !== 'system' || ev.subtype !== 'init' || ev.apiKeySource == null) return null;
  const f = String(ev.apiKeySource);
  return /^(none|oauth|claude\.?ai|subscription)$/i.test(f) ? null : f;
}
const MSG_API = f => `Parei o Claude Code: ele ia usar uma CHAVE DE API (${f}), que é cobrada à parte. A NOVA só usa a sua assinatura. Tire a chave do Claude Code (apiKeyHelper ou "env" no arquivo .claude\\settings.json) e entre de novo pela conta com "claude /login".`;
const MODELOS = ['sonnet', 'opus', 'haiku'];
// apelidos (opus/sonnet/haiku) ou o nome completo de um modelo Claude (ex.: claude-haiku-5-5)
const APELIDO = { 'claude-opus-5-6': 'opus', 'claude-sonnet-5-6': 'sonnet', 'claude-haiku-5-5': 'haiku' };   // a conta não aceitou a versão pelo nome: pede a mais nova que ela tiver
function modelo(m) { m = String(m || cfg().claudeModelo || '').toLowerCase(); if (APELIDO[m] && (cfg().oficinaRecusados || []).includes(m)) m = APELIDO[m]; return MODELOS.includes(m) || /^claude-[a-z0-9][a-z0-9.\-]{2,40}$/.test(m) ? m : ''; }
function spawnClaude(exe, args, opts) {
  const useShell = IS_WIN && /\.cmd$/i.test(exe);
  const spawnArgs = useShell ? args.map(a => a === '' ? '""' : /[\s(),*"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a) : args;
  return spawn(useShell ? `"${exe}"` : exe, spawnArgs, { windowsHide: true, shell: useShell, env: claudeEnv(), ...opts });
}
const NAO_INSTALADO = 'Não encontrei o Claude Code neste computador. Instale pelo site code.claude.com (no Windows, no PowerShell: irm https://claude.ai/install.ps1 | iex), abra um terminal, rode "claude" uma vez para fazer login com sua conta, e tente de novo.';
function erroAmigavel(t) {
  t = String(t || '');
  if (/usage limit|limit reached|rate.?limit|weekly limit|5-hour/i.test(t)) return 'Seu limite de uso do Claude acabou por enquanto (ele renova sozinho). Tente mais tarde ou use outra IA.';
  // o login por linha de comando tem prazo e vence sozinho, mesmo com o aplicativo do Claude aberto e logado
  if (/reached its time limit|login expired|session expired|token (?:has )?expired|could not be refreshed|cannot be renewed/i.test(t)) return 'O login do Claude Code neste PC venceu: ele tem prazo e precisa ser refeito de vez em quando. O aplicativo e o site do Claude têm um login separado, por isso podem continuar abertos. Entre de novo e repita o pedido.';
  if (/not logged in|please run \/login|invalid api key|authenticat|unauthorized|\b401\b|oauth token/i.test(t)) return 'O Claude Code deste PC não está logado na sua conta. Entre com a conta do Claude e repita o pedido. Detalhe: ' + t.slice(0, 160);
  return t.slice(0, 300);
}

// o Python do projeto (.venv/venv) também: é com ele que os testes de um projeto Python rodam
const VENV = ['.venv', 'venv'].flatMap(d => [`${d}\\Scripts\\python`, `${d}\\Scripts\\python.exe`, `${d}/Scripts/python`, `${d}/Scripts/python.exe`, `./${d}/Scripts/python`, `./${d}/Scripts/python.exe`, `${d}/bin/python`, `./${d}/bin/python`,
  `${d}\\Scripts\\pytest`, `${d}/Scripts/pytest`, `${d}/bin/pytest`].map(x => `Bash(${x} *)`));
// projeto Python com .venv: diz o comando exato (é o que está liberado; caminho completo seria bloqueado)
function dicaPython(dir) {
  try { const py = require('./dev')._t.pythonDoProjeto(dir); if (!py) return ''; return `Python deste projeto: use exatamente "${py.exe}" com caminho relativo (ex.: ${py.exe} -m ${py.pytest ? 'pytest -q' : 'unittest discover -s tests -v'}); não use o caminho completo nem "cd" antes, senão o comando é bloqueado.`; } catch (_) { return ''; }
}
const TEST_BASE = ['Bash(npm *)', 'Bash(npx *)', 'Bash(node *)', 'Bash(pnpm *)', 'Bash(yarn *)', 'Bash(python *)', 'Bash(python3 *)', 'Bash(py *)', 'Bash(pip *)',
  'Bash(pytest *)', 'Bash(dotnet *)', 'Bash(git status *)', 'Bash(git diff *)', 'Bash(git log *)', ...VENV,
  // só para descobrir o que está instalado (leitura)
  'Bash(where *)', 'Bash(where.exe *)', 'Bash(which *)', 'Bash(node --version)', 'Bash(npm --version)', 'Bash(python --version)', 'Bash(py --version)'];
// no Windows o Claude Code também roda comandos pela ferramenta PowerShell: as MESMAS liberações valem para ela
// (sem isso, "npm test" pelo PowerShell ficava pedindo aprovação e a etapa não conseguia testar)
const TEST_TOOLS = [...TEST_BASE, ...TEST_BASE.map(r => r.replace(/^Bash\(/, 'PowerShell(')), 'PowerShell(Get-Command *)'].join(',');

/* Uma sessão só: a NOVA não usa mais agentes (revisor, segurança…), que multiplicavam o gasto do limite.
   A ferramenta interna "Task" (subagentes) também fica desligada em toda execução. Auditoria agora é com o ChatGPT
   (copiar/colar, sem automação) pelo fluxo do modo trabalho (src/trabalho-fluxo.js). */
const SEM_SUBAGENTES = 'Task,Agent';   // o nome da ferramenta de subagentes mudou entre versões do Claude Code
// aceita a pasta ou o nome de um projeto cadastrado/analisado
async function pastaDoProjeto(pasta) {
  if (!pasta) return null;
  try { const p = tools.resolvePath(pasta); if (fs.existsSync(p)) return p; } catch (_) {}
  try {
    const n = String(pasta).toLowerCase().trim();
    const l = (await require('./dev').TOOLS.projeto_listar()).projetos || [];
    const x = l.find(p => String(p.nome || '').toLowerCase() === n) || l.find(p => String(p.nome || '').toLowerCase().includes(n));
    if (x && x.pasta) return x.pasta;
  } catch (_) {}
  return tools.resolvePath(pasta);
}
const ESFORCOS = ['low', 'medium', 'high', 'xhigh', 'max'];
async function claude_programar({ pasta, tarefa, continuar = false, criar_pasta = false, modelo: modeloEtapa, esforco, origem } = {}) {
  tarefa = String(tarefa || '').trim();
  if (!tarefa) throw new Error('Diga o que o Claude deve fazer.');
  if (!pasta) throw new Error('Diga em qual pasta do projeto o Claude deve trabalhar.');
  const dir = await pastaDoProjeto(pasta);
  tools.checkAllowed(dir);
  if (!fs.existsSync(dir)) {
    if (!criar_pasta) throw new Error(`A pasta ${dir} não existe. Para criar um projeto novo, peça com criar_pasta.`);
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.statSync(dir).isDirectory()) throw new Error('O caminho precisa ser uma pasta.');
  // uma sessão por pasta: se já tem uma trabalhando ali, espera
  if (jobs.some(j => j.status === 'rodando' && !j.soLeitura && j.pasta.toLowerCase() === dir.toLowerCase())) throw new Error('O Claude já está trabalhando nessa pasta. Espere terminar ou cancele.');

  const exe = await findClaude();
  if (!exe) throw new Error(NAO_INSTALADO);

  // antes de deixar o Claude mexer: ponto de recuperação no Git (não altera nenhum arquivo)
  let ponto = null, gitRaiz = null;
  try { const dev = require('./dev'); gitRaiz = await dev.gitRoot(dir); if (gitRaiz) ponto = (await dev.TOOLS.git_ponto_recuperacao({ pasta: gitRaiz, descricao: 'antes do Claude Code: ' + tarefa.slice(0, 60) })).ponto; } catch (_) {}

  const projeto = path.basename(dir);
  const c = cfg();
  const modo = c.claudeModo || 'editar_e_testar';
  const sessions = (c.claudeSessions ||= {});
  const chaveSessao = dir.toLowerCase();
  const prev = continuar ? sessions[chaveSessao] : null;

  const ctx = memory.contextFor(projeto, tarefa);
  const prompt = `${tarefa}\n\n` +
    (ctx ? `Memória do usuário (decisões técnicas, problemas anteriores, tecnologias) — use como contexto:\n${ctx}\n\n` : '') +
    `Instruções: você está na pasta do projeto "${projeto}". Se for um projeto novo, crie os arquivos necessários. Trabalhe sozinho nesta sessão (sem subagentes). ` +
    (dicaPython(dir) ? dicaPython(dir) + ' ' : '') +
    `Teste o que for possível. No final, escreva uma linha começando com "RESUMO:" em português do Brasil, com no máximo 2 frases ` +
    `dizendo o que foi feito e como o usuário testa. Depois, se houver decisões técnicas importantes, escreva linhas começando com "DECISAO:" (no máximo 3).`;

  // stream-json: um evento por linha (cada leitura/edição aparece na hora); o último é o resultado, igual ao json
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', modo === 'auto' ? 'auto' : 'acceptEdits'];
  args.push('--disallowedTools', SEM_SUBAGENTES);
  if (modo === 'editar_e_testar') args.push('--allowedTools', TEST_TOOLS);
  if (prev) args.push('--resume', prev);
  // etapas de um sistema (src/sistema-etapas.js) escolhem o modelo e o esforço de cada etapa
  const mod = modelo(modeloEtapa);
  if (mod) args.push('--model', mod);
  if (ESFORCOS.includes(String(esforco || ''))) args.push('--effort', String(esforco));

  const child = spawnClaude(exe, args, { cwd: dir });

  let soltosAntes = null; try { if (gitRaiz) soltosAntes = (await require('./dev').TOOLS.git_soltos({ pasta: gitRaiz })).arquivos; } catch (_) {}
  const job = { id: Math.random().toString(36).slice(2, 8), pasta: dir, projeto, ponto, gitRaiz, soltosAntes, chaveSessao, tarefa: tarefa.slice(0, 300), status: 'rodando', inicio: new Date().toISOString(), modo, continuou: !!prev, modelo: mod || undefined, origem: origem || undefined };
  jobs.unshift(job); if (jobs.length > 20) jobs.pop();
  job.child = child;
  // Central de Controle: o processo do Claude Code vira uma execução (cancelar usa o mecanismo de sempre)
  try { const A = require('./ai-activity'), c = A.ctx(), pai = c && c.exec ? A.ativa(c.exec) : null;
    A.iniciar({ id: 'claude:' + job.id, titulo: tarefa.split('\n')[0], objetivo: tarefa, origem: pai ? pai.origem : 'trabalho', provedor: 'claude', modelo: modelo() || 'padrão da assinatura', projeto, pasta: dir, etapa: 'implementação',
      controles: ['cancelar', 'abrir_projeto', 'arquivos'], ref: { tipo: 'claude', id: job.id }, descricao: `Claude Code iniciado no projeto ${projeto}${ponto ? ' (ponto de recuperação criado)' : ''}` }); } catch (_) {}
  let out = '', err = '', resto = '';
  job.passos = []; job.arquivos = []; job.ultimaAcao = 'começando'; job.textoParcial = '';
  job.conversa = [{ de: 'nova', texto: prompt.slice(0, 20000), t: Date.now() }];   // a conversa NOVA ↔ Claude, para o usuário ver
  child.stdout.on('data', d => {
    out += d; if (out.length > 4e6) out = out.slice(-4e6);
    resto += d; const linhas = resto.split(/\r?\n/); resto = linhas.pop();
    for (const l of linhas) { if (!l.trim()) continue; let ev; try { ev = JSON.parse(l); } catch (_) { continue; } andamento(job, ev); }
  });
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

// eventos do stream-json → o que o Claude está fazendo agora (para o painel ao vivo)
const ROTULO = { Read: 'lendo', Edit: 'editando', MultiEdit: 'editando', Write: 'criando', Bash: 'rodando', Grep: 'procurando', Glob: 'procurando arquivos', LS: 'listando', TodoWrite: 'planejando', WebSearch: 'pesquisando', WebFetch: 'lendo página', Task: 'delegando' };
// o Claude Code diz, no começo de cada conversa, qual versão respondeu de verdade (o apelido "opus" pode ser qualquer uma)
function anotarVersao(pedido, ev) {
  if (ev && ev.type === 'result' && ev.is_error && APELIDO[pedido] && /issue with the selected model|model.{0,60}(?:not (?:found|exist|supported|available)|may not exist)|not_found_error/i.test(String(ev.result || ''))) {
    const c = cfg(); c.oficinaRecusados = [...new Set([...(c.oficinaRecusados || []), pedido])].slice(-20); try { tools.saveConfig(); } catch (_) {} return;
  }
  if (!pedido || !ev || ev.type !== 'system' || ev.subtype !== 'init' || !/^claude-[\w.-]{3,60}/.test(String(ev.model || ''))) return;
  const real = String(ev.model).replace(/\[.*$/, '').replace(/-20\d{6}$/, ''), c = cfg(), v = c.claudeVersoes && typeof c.claudeVersoes === 'object' ? c.claudeVersoes : {}, dia = new Date().toLocaleDateString('sv');
  if (v[pedido] && v[pedido].m === real && v[pedido].d === dia) return; c.claudeVersoes = { ...v, [pedido]: { m: real, d: dia } }; try { tools.saveConfig(); } catch (_) {}
}
function andamento(job, ev) {
  anotarVersao(job.modelo, ev);
  const api = fonteApi(ev);
  if (api && !job.apiBloqueada) { job.apiBloqueada = api; job.ultimaAcao = 'parado: chave de API'; try { if (job.child) kill(job.child); } catch (_) {} return; }
  if (ev.type === 'assistant' && ev.message && Array.isArray(ev.message.content)) {
    for (const c of ev.message.content) {
      if (c.type === 'text' && c.text) { job.textoParcial = String(c.text).slice(-400); conversa(job, 'claude', String(c.text)); }
      if (c.type !== 'tool_use') continue;
      const inp = c.input || {}, alvo = inp.file_path || inp.path || inp.pattern || inp.command || inp.query || inp.url || '';
      const curto = String(alvo).replace(/\\/g, '/').split('/').slice(-2).join('/').slice(0, 90);
      const passo = { acao: ROTULO[c.name] || c.name, alvo: curto, t: Date.now() };
      job.passos.push(passo); if (job.passos.length > 40) job.passos.shift();
      job.ultimaAcao = `${passo.acao} ${curto}`.trim();
      try { require('./ai-activity').evento('claude:' + job.id, 'tool_started', { ferramenta: /^[A-Za-z]+$/.test(c.name) ? c.name.toLowerCase() : 'ferramenta', descricao: job.ultimaAcao, arquivos: /^(Edit|MultiEdit|Write)$/.test(c.name) && curto ? [curto] : undefined }); } catch (_) {}
      if (/^(Edit|MultiEdit|Write)$/.test(c.name) && curto && !job.arquivos.includes(curto)) job.arquivos.push(curto);
      conversa(job, 'acao', c.name === 'TodoWrite' && Array.isArray(inp.todos) ? 'plano: ' + inp.todos.map(t => (t.status === 'completed' ? '✓ ' : '· ') + (t.content || '')).join(' | ') : `${passo.acao} ${c.name === 'Bash' ? String(alvo).slice(0, 300) : curto}`.trim());
    }
  }
  // resultado de comando com erro (ex.: teste falhando) também entra na conversa
  if (ev.type === 'user' && ev.message && Array.isArray(ev.message.content)) {
    for (const c of ev.message.content) if (c.type === 'tool_result' && c.is_error) conversa(job, 'erro', (Array.isArray(c.content) ? c.content.map(x => x.text || '').join(' ') : String(c.content || '')).slice(0, 600));
  }
}
function conversa(job, de, texto) {
  if (!job.conversa || !String(texto).trim()) return;
  job.conversa.push({ de, texto: String(texto).slice(0, 4000), t: Date.now() });
  if (job.conversa.length > 400) job.conversa.splice(1, job.conversa.length - 400);   // mantém o pedido (item 0)
}
function salvarConversa(job) {
  try {
    const dir = path.join(electronUserData(), 'claude-conversas'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, job.id + '.json'), JSON.stringify({ id: job.id, projeto: job.projeto, pasta: job.pasta, tarefa: job.tarefa, inicio: job.inicio, fim: job.fim, status: job.status, conversa: job.conversa }));
    const arqs = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const x of arqs.slice(30)) fs.unlinkSync(path.join(dir, x.f));   // guarda as 30 últimas (são só textos da NOVA)
  } catch (_) {}
}
async function claude_conversa({ id } = {}) {
  let j = id ? jobs.find(x => x.id === id) : jobs[0];
  if (!j) {   // depois de reiniciar a NOVA: a última salva
    try { const dir = path.join(electronUserData(), 'claude-conversas'); const f = fs.readdirSync(dir).filter(x => x.endsWith('.json')).map(x => ({ x, t: fs.statSync(path.join(dir, x)).mtimeMs })).sort((a, b) => b.t - a.t).find(o => !id || o.x === id + '.json'); if (f) j = JSON.parse(fs.readFileSync(path.join(dir, f.x), 'utf8')); } catch (_) {}
  }
  if (!j) throw new Error('Ainda não há conversa com o Claude Code.');
  return { id: j.id, projeto: j.projeto, tarefa: j.tarefa, status: j.status, inicio: j.inicio, fim: j.fim, conversa: (j.conversa || []).map(c => ({ de: c.de, texto: c.texto, t: c.t })) };
}
function kill(child) {
  if (IS_WIN) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else child.kill('SIGTERM');
}

async function finish(job, j, errMsg, code) {
  if (job.status !== 'rodando') return;
  delete job.child;
  job.fim = new Date().toISOString();
  try { return await finish2(job, j, errMsg, code); } finally {
    salvarConversa(job);
    try { require('./ai-activity').concluir('claude:' + job.id, { ok: job.status === 'concluido', cancelado: job.status === 'cancelado', resultado: job.resumo, erro: job.erro }); } catch (_) {}
  }
}
async function finish2(job, j, errMsg, code) {
  if (job.cancelado) { job.status = 'cancelado'; return; }
  if (job.apiBloqueada) { job.status = 'erro'; job.erro = MSG_API(job.apiBloqueada); tools.pushEvent('claude', job.erro, { id: job.id, ok: false }); return; }
  const text = j && typeof j.result === 'string' ? j.result : '';
  if (j && j.session_id) { (cfg().claudeSessions ||= {})[job.chaveSessao || job.pasta.toLowerCase()] = j.session_id; tools.saveConfig(); }
  if (j && typeof j.total_cost_usd === 'number') job.custo_usd = +j.total_cost_usd.toFixed(3);
  const failed = !j || j.is_error || errMsg || job.timeout;
  const m = text.match(/RESUMO:\s*([\s\S]+?)(?:\n(?:DECISAO:|$)|$)/i);
  job.resumo = (m ? m[1] : text).trim().replace(/\s+/g, ' ').slice(0, 500);
  job.resposta_completa = text.slice(0, 8000);
  if (failed) {
    job.status = 'erro';
    job.erro = job.timeout ? 'Passou de 1 hora e foi interrompido.' : erroAmigavel(errMsg || job.resumo || 'Falhou sem explicação.');
    tools.pushEvent('claude', `O Claude Code teve um problema no projeto ${job.projeto}: ${job.erro.slice(0, 220)}`, { id: job.id, ok: false });
    return;
  }
  job.status = 'concluido';
  // o que mudou (para revisão)
  if (job.gitRaiz) { try { const dev = require('./dev'); job.alteracoes = (await dev.TOOLS.git_diff({ pasta: job.gitRaiz, resumo: true })).resumo.trim().split('\n').slice(-1)[0]; } catch (_) {} }
  tools.pushEvent('claude', `O Claude terminou no projeto ${job.projeto}. ${job.resumo || 'Tarefa concluída.'}`, { id: job.id, ok: true });
  // memória automática
  try {
    await memory.save({ texto: `Tarefa: ${job.tarefa} → Resultado: ${job.resumo}`.slice(0, 1000), categoria: 'problema_resolvido', projeto: job.projeto, origem: { tipo: 'claude_code', ref: job.id } });
    for (const d of (text.match(/^DECISAO:\s*(.+)$/gim) || []).slice(0, 3)) await memory.save({ texto: d.replace(/^DECISAO:\s*/i, ''), categoria: 'decisao_tecnica', projeto: job.projeto, origem: { tipo: 'claude_code', ref: job.id } });
  } catch (_) {}
}

async function claude_status({ id } = {}) {
  const pub = j => ({ id: j.id, projeto: j.projeto, pasta: j.pasta, status: j.status, tarefa: j.tarefa, inicio: j.inicio, fim: j.fim, resumo: j.resumo, erro: j.erro, custo_estimado_usd: j.custo_usd,
    agora: j.ultimaAcao, passos: (j.passos || []).slice(-10), arquivos_editados: j.arquivos || [], soltos_antes: j.soltosAntes || undefined, ponto: j.ponto, ponto_recuperacao: j.ponto, alteracoes: j.alteracoes,
    ...(id ? { resposta_completa: j.resposta_completa } : {}) });
  if (id) { const j = jobs.find(x => x.id === id); if (!j) throw new Error('Tarefa não encontrada.'); return pub(j); }
  return { claude_instalado: !!(await findClaude()), claude_caminho: await findClaude(), tarefas: jobs.slice(0, 8).map(pub) };
}
async function claude_cancelar({ id }) {
  const j = id ? jobs.find(x => x.id === id) : jobs.find(x => x.status === 'rodando');
  if (!j || j.status !== 'rodando') throw new Error('Nenhuma tarefa do Claude rodando.');
  j.cancelado = true; if (j.child) kill(j.child);
  j.status = 'cancelado'; j.fim = new Date().toISOString();
  salvarConversa(j);
  try { require('./ai-activity').concluir('claude:' + j.id, { cancelado: true }); } catch (_) {}
  return { cancelado: j.projeto };
}
async function claude_config({ modo, modelo: m, uso, usar_api } = {}) {
  const c = cfg();
  if (modo != null) { if (!['editar', 'editar_e_testar', 'auto'].includes(modo)) throw new Error('Modo inválido.'); c.claudeModo = modo; }
  if (m != null) c.claudeModelo = MODELOS.includes(String(m).toLowerCase()) ? String(m).toLowerCase() : '';
  if (uso != null) c.claudeUso = ['desligado', 'quando_pedir', 'automatico'].includes(uso) ? uso : 'quando_pedir';
  if (usar_api) throw new Error('A NOVA não usa a API paga do Claude: só a sua assinatura.');
  delete c.claudeUsarApi;
  tools.saveConfig();
  return { modo: c.claudeModo, modelo: c.claudeModelo || 'padrão', uso: c.claudeUso || 'quando_pedir', chave_api_no_sistema: temChaveApi(), usando_api: false, aviso_chave: temChaveApi() ? 'Há uma chave de API do Claude no Windows; a NOVA a retira antes de abrir o Claude Code.' : undefined };
}

/* ---------- revisão SÓ LEITURA de uma pasta (etapas de sistema: o Claude revisa o que o Codex construiu) ---------- */
// Lê os arquivos e roda só comandos de leitura do Git; não edita nada (sem Edit/Write, modo dontAsk nega o resto).
const REVISAO_TOOLS = ['Read', 'Grep', 'Glob', 'LS', 'Bash(git diff *)', 'Bash(git log *)', 'Bash(git status *)', 'Bash(git show *)'].join(',');
function rodarClaude(exe, args, prompt, dir, segundos, job) {
  return new Promise(resolve => {
    const child = spawnClaude(exe, args, { cwd: dir });
    if (job) job.child = child;
    let out = '', err = '', resto = '', api = null;
    child.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-4e6);
      resto += d; const ls = resto.split(/\r?\n/); resto = ls.pop();
      for (const l of ls) { if (!l.trim()) continue; let ev; try { ev = JSON.parse(l); } catch (_) { continue; } const f = fonteApi(ev); if (f && !api) { api = f; try { kill(child); } catch (_) {} } if (job) andamento(job, ev); } });
    child.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-1e5); });
    child.stdin.on('error', () => {}); child.stdin.end(prompt);
    const timer = setTimeout(() => { try { kill(child); } catch (_) {} resolve({ timeout: true }); }, segundos * 1000);
    child.on('error', e => { clearTimeout(timer); resolve({ err: e.message }); });
    child.on('close', code => { clearTimeout(timer); let j = null; try { j = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop()); } catch (_) {} resolve({ j, code, err, api }); });
  });
}
async function claude_revisar({ pasta, pedido, modelo: m, esforco } = {}) {
  pedido = String(pedido || '').trim(); if (!pedido) throw new Error('O que o Claude deve revisar?');
  const dir = tools.checkAllowed(await pastaDoProjeto(pasta));
  if (!fs.existsSync(dir)) throw new Error('A pasta do projeto não existe.');
  const exe = await findClaude(); if (!exe) throw new Error(NAO_INSTALADO);
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--permission-mode', 'dontAsk', '--tools', REVISAO_TOOLS.replace(/Bash\([^)]*\)/g, 'Bash').split(',').filter((x, i, a) => a.indexOf(x) === i).join(','),
    '--allowedTools', REVISAO_TOOLS, '--disallowedTools', SEM_SUBAGENTES + ',Edit,MultiEdit,Write,NotebookEdit',
    '--append-system-prompt', 'Você está REVISANDO o trabalho de outro agente. Não altere nenhum arquivo. Responda em português do Brasil.'];
  const mm = modelo(m); if (mm) args.push('--model', mm);
  if (ESFORCOS.includes(String(esforco || ''))) args.push('--effort', String(esforco));
  const t0 = Date.now();
  // a revisão também aparece na lista de tarefas (e na tela dos agentes ao vivo), passo a passo
  const job = { id: Math.random().toString(36).slice(2, 8), tipo: 'revisao', pasta: dir, projeto: path.basename(dir), tarefa: 'Revisão (só leitura)', status: 'rodando', inicio: new Date().toISOString(), modelo: mm || undefined,
    passos: [], arquivos: [], ultimaAcao: 'revisando', textoParcial: '', conversa: [{ de: 'nova', texto: pedido.slice(0, 20000), t: Date.now() }] };
  jobs.unshift(job); if (jobs.length > 20) jobs.pop();
  try { require('./ai-activity').iniciar({ id: 'claude:' + job.id, titulo: 'Revisão do Claude: ' + job.projeto, origem: 'trabalho', provedor: 'claude', modelo: mm || 'padrão da assinatura', projeto: job.projeto, pasta: dir, etapa: 'revisão', controles: [], ref: { tipo: 'claude', id: job.id } }); } catch (_) {}
  const r = await rodarClaude(exe, args, pedido.slice(0, 40000), dir, 40 * 60, job);
  delete job.child; job.fim = new Date().toISOString();
  const j = r.j;
  const falha = r.api ? MSG_API(r.api) : r.timeout ? 'A revisão do Claude passou de 40 minutos e foi interrompida.' : (!j || j.is_error || !j.result) ? erroAmigavel((j && (j.result || j.subtype)) || r.err || `código ${r.code}`) : null;
  job.status = falha ? 'erro' : 'concluido'; job.erro = falha || undefined; if (!falha) job.resumo = String(j.result).replace(/\s+/g, ' ').slice(0, 300);
  try { require('./ai-activity').concluir('claude:' + job.id, { ok: !falha, erro: falha || undefined }); } catch (_) {}
  if (falha) throw new Error(falha);
  return { texto: String(j.result).slice(0, 60000), modelo: mm || 'padrão', segundos: Math.round((Date.now() - t0) / 1000) };
}

/* ---------- "pergunta pro Claude": qualquer assunto, pela assinatura do usuário ---------- */
let perguntando = 0;
async function claude_perguntar({ pergunta, contexto = '', modelo: m, pesquisar_web = false }, modelagem) {
  pergunta = String(pergunta || '').trim();
  if (!pergunta) throw new Error('Qual é a pergunta para o Claude?');
  if ((cfg().claudeUso || 'quando_pedir') === 'desligado') throw new Error('O modo Claude está desligado nas configurações.');
  if (perguntando >= 2) throw new Error('Já tem perguntas em andamento no Claude; espere terminar.');
  const exe = await findClaude();
  if (!exe) throw new Error(NAO_INSTALADO);
  const dir = path.join(electronUserData(), 'claude-perguntas');
  fs.mkdirSync(dir, { recursive: true });
  const ferramentas = pesquisar_web ? 'WebSearch,WebFetch' : '';
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--tools', ferramentas, '--max-turns', pesquisar_web ? '8' : '2',
    '--append-system-prompt', 'Você está respondendo a um pedido que chegou pela NOVA, a assistente pessoal do usuário no Windows. Responda em português do Brasil, direto ao ponto e bem organizado. Não há arquivos nem ferramentas além das liberadas; trabalhe só com o que foi enviado.'];
  if (pesquisar_web) args.push('--allowedTools', ferramentas);
  if (modelagem) args.push('--strict-mcp-config','--setting-sources','');
  const mm = modelo(m); if (mm) args.push('--model', mm);
  const prompt = (contexto ? `Contexto (enviado pela NOVA):\n${String(contexto).slice(0, 20000)}\n\n` : '') + pergunta.slice(0, 20000);
  perguntando++;
  const t0 = Date.now();
  try {
    const r = await new Promise(resolve => {
      const env = modelagem ? claudeEnv() : undefined;
      if (env) delete env.ANTHROPIC_CUSTOM_HEADERS;
      const child = spawnClaude(exe, args, { cwd: dir, ...(env ? {env} : {}) });
      let out = '', err = '', resto = '', api = null;
      const cancelar = () => { try {kill(child);} catch (_) {} resolve({cancelado:true}); };
      const limpar = () => {clearTimeout(timer);modelagem?.removeEventListener('abort',cancelar);};
      child.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-4e6);
        resto += d; const ls = resto.split(/\r?\n/); resto = ls.pop();
        for (const l of ls) { if (api || !l.trim()) continue; try { const f = fonteApi(JSON.parse(l)); if (f) { api = f; kill(child); } } catch (_) {} } });
      child.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-1e5); });
      child.stdin.on('error', () => {}); child.stdin.end(prompt);
      const timer = setTimeout(() => { limpar(); try { kill(child); } catch (_) {} resolve({ timeout: true }); }, (pesquisar_web ? 300 : 180) * 1000);
      modelagem?.addEventListener('abort',cancelar,{once:true});
      if(modelagem?.aborted)cancelar();
      child.on('error', e => { limpar(); resolve({ err: e.message }); });
      child.on('close', code => { limpar(); let j = null; try { j = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop()); } catch (_) {} resolve({ j, code, err, api }); });
    });
    if (r.api) throw Error(MSG_API(r.api));
    if (r.cancelado) throw Error('Cancelado.');
    if (r.timeout) throw new Error('O Claude demorou demais para responder e eu cancelei.');
    const j = r.j;
    if (!j || j.is_error || !j.result) {
      const detalhe = (j && (j.result || j.subtype)) || r.err || `código ${r.code}`;
      if (modelagem) {
        if (/usage limit|limit reached|rate.?limit|weekly limit/i.test(detalhe)) throw Error('O Claude Code atingiu o limite da conta.');
        if (/not logged in|\/login|authentication|unauthorized|401/i.test(detalhe)) throw Error('Faça login no Claude Code com sua conta do Claude.');
        throw Error('O Claude Code não respondeu à modelagem. Confira o login e se a CLI está atualizada.');
      }
      throw Error(erroAmigavel(detalhe));
    }
    const modelosUsados = modelagem ? Object.keys(j.modelUsage || {}).filter(k=>/^[\w.-]{1,100}$/.test(k)).slice(0,4) : [];
    return { resposta: String(j.result).slice(0, 30000), modelo: modelosUsados.join(', ') || mm || 'padrão do Claude Code', segundos: Math.round((Date.now() - t0) / 1000) };
  } finally { perguntando--; }
}
function electronUserData() {
  try { const e = require('electron'); if (e && e.app) return e.app.getPath('userData'); } catch (_) {}
  return path.join(require('os').tmpdir(), 'nova-test');
}

/* ---------- continuar no PC uma sessão do Claude Code da web (claude.ai/code) ---------- */
function sessaoId(s) { const m = String(s || '').match(/session_[A-Za-z0-9]{8,64}/); if (!m) throw new Error('Não achei o código da sessão. Cole o link da conversa do Claude Code (claude.ai/code/session_…).'); return m[0]; }
async function claude_continuar_sessao({ sessao, pasta }) {
  const id = sessaoId(sessao);
  if (!pasta) throw new Error('Diga a pasta do repositório no computador (se ainda não estiver baixado, baixe com git_clonar).');
  const dev = require('./dev');
  const dir = tools.checkAllowed(tools.resolvePath(pasta));
  if (!fs.existsSync(dir)) throw new Error(`A pasta ${dir} não existe.`);
  const raiz = await dev.gitRoot(dir);
  if (!raiz) throw new Error('Essa pasta não é um repositório Git. A sessão só continua dentro de uma cópia do mesmo repositório.');
  const st = await dev.TOOLS.git_status({ pasta: raiz });
  const exe = await findClaude();
  if (!exe) throw new Error(NAO_INSTALADO);
  if (!IS_WIN) throw new Error('Só disponível no Windows.');
  // abre um terminal visível (é uma conversa interativa); o Claude Code baixa a branch e o histórico da sessão
  const c = spawn('cmd.exe', ['/d', '/c', 'start', 'Claude Code - NOVA', '/D', raiz, 'cmd.exe', '/k', exe, '--teleport', id], { detached: true, stdio: 'ignore', windowsHide: false, env: claudeEnv() });
  c.unref();
  return { aberto: true, sessao: id, pasta: raiz, alteracoes_pendentes: st && st.total_alterados ? st.total_alterados : undefined,
    aviso: 'Abri o Claude Code num terminal continuando essa sessão. Se ele reclamar de alterações não salvas no Git, faça commit ou guarde (stash) antes.' };
}

/* ---------- login do Claude Code (abre um terminal; o próprio usuário entra) ---------- */
async function claude_login() {
  const exe = await findClaude();
  if (!exe) throw new Error(NAO_INSTALADO);
  if (!IS_WIN) throw new Error('Só disponível no Windows.');
  const c = spawn('cmd.exe', ['/d', '/c', 'start', 'Login do Claude Code - NOVA', 'cmd.exe', '/k', exe, 'auth', 'login'], { detached: true, stdio: 'ignore', windowsHide: false, env: claudeEnv() });
  c.unref();
  return { aberto: true, claude: exe, instrucoes: 'Abri um terminal com o Claude Code. Escolha entrar com a conta do Claude (assinatura Pro/Max), autorize no navegador e, quando terminar, pode fechar o terminal e pedir de novo.' };
}

const modelar = (pergunta,signal) => claude_perguntar({pergunta},signal);
const TOOLS = { claude_programar, claude_status, claude_conversa, claude_cancelar, claude_config, claude_perguntar, claude_revisar, claude_continuar_sessao, claude_login };
// para o chat com o Claude Code (src/chat-agentes.js): os mesmos pedaços seguros (ambiente sem chave, trava do apiKeySource, passo a passo)
const _chat = { spawnClaude, andamento, fonteApi, MSG_API, modelo, SEM_SUBAGENTES, TEST_TOOLS, ESFORCOS, erroAmigavel, kill, findClaude, jobs, NAO_INSTALADO };
module.exports = { _chat, modelar, TEST_TOOLS, TOOLS, findClaude, jobDe: id => jobs.find(j => j.id === id) || null, _t: { fonteApi, claudeEnv, TEST_TOOLS, REVISAO_TOOLS, dicaPython, sessaoId, claudeEnv, erroAmigavel, andamento, jobs, setExe: p => { exePath = p; } } };
