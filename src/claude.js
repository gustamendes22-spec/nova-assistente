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
function claudeEnv() {
  const env = { ...process.env };
  if (!cfg().claudeUsarApi) { delete env.ANTHROPIC_API_KEY; delete env.ANTHROPIC_AUTH_TOKEN; }
  const b = bashSemJanela(env);
  if (b) env.CLAUDE_CODE_GIT_BASH_PATH = b;
  else if (env.CLAUDE_CODE_GIT_BASH_PATH && !/bash\.exe$/i.test(env.CLAUDE_CODE_GIT_BASH_PATH)) delete env.CLAUDE_CODE_GIT_BASH_PATH;   // atalho com janela: melhor deixar o Claude procurar
  return env;
}
function temChaveApi() { return !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN); }
const MODELOS = ['sonnet', 'opus', 'haiku'];
function modelo(m) { m = String(m || cfg().claudeModelo || '').toLowerCase(); return MODELOS.includes(m) ? m : ''; }
function spawnClaude(exe, args, opts) {
  const useShell = IS_WIN && /\.cmd$/i.test(exe);
  const spawnArgs = useShell ? args.map(a => a === '' ? '""' : /[\s(),*"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a) : args;
  return spawn(useShell ? `"${exe}"` : exe, spawnArgs, { windowsHide: true, shell: useShell, env: claudeEnv(), ...opts });
}
const NAO_INSTALADO = 'Não encontrei o Claude Code neste computador. Instale pelo site code.claude.com (no Windows, no PowerShell: irm https://claude.ai/install.ps1 | iex), abra um terminal, rode "claude" uma vez para fazer login com sua conta, e tente de novo.';
function erroAmigavel(t) {
  t = String(t || '');
  if (/usage limit|limit reached|rate.?limit|weekly limit|5-hour/i.test(t)) return 'Seu limite de uso do Claude acabou por enquanto (ele renova sozinho). Tente mais tarde ou use outra IA.';
  if (/not logged in|please run \/login|invalid api key|authenticat|unauthorized|\b401\b|oauth token/i.test(t)) return 'O Claude Code deste PC ainda não está logado na sua conta. Ofereça abrir o login com claude_login (abre um terminal; o usuário entra com a conta do Claude). Detalhe: ' + t.slice(0, 160);
  return t.slice(0, 300);
}

// o Python do projeto (.venv/venv) também: é com ele que os testes de um projeto Python rodam
const VENV = ['.venv', 'venv'].flatMap(d => [`${d}\\Scripts\\python`, `${d}\\Scripts\\python.exe`, `${d}/Scripts/python`, `${d}/Scripts/python.exe`, `./${d}/Scripts/python`, `./${d}/Scripts/python.exe`, `${d}/bin/python`, `./${d}/bin/python`,
  `${d}\\Scripts\\pytest`, `${d}/Scripts/pytest`, `${d}/bin/pytest`].map(x => `Bash(${x} *)`));
// projeto Python com .venv: diz o comando exato (é o que está liberado; caminho completo seria bloqueado)
function dicaPython(dir) {
  try { const py = require('./dev')._t.pythonDoProjeto(dir); if (!py) return ''; return `Python deste projeto: use exatamente "${py.exe}" com caminho relativo (ex.: ${py.exe} -m ${py.pytest ? 'pytest -q' : 'unittest discover -s tests -v'}); não use o caminho completo nem "cd" antes, senão o comando é bloqueado.`; } catch (_) { return ''; }
}
const TEST_TOOLS = ['Bash(npm *)', 'Bash(npx *)', 'Bash(node *)', 'Bash(pnpm *)', 'Bash(yarn *)', 'Bash(python *)', 'Bash(python3 *)', 'Bash(py *)', 'Bash(pip *)',
  'Bash(pytest *)', 'Bash(dotnet *)', 'Bash(git status *)', 'Bash(git diff *)', 'Bash(git log *)', ...VENV].join(',');

/* ---------- agentes do Claude Code (.claude/agents do projeto e da pasta do usuário) ----------
   O construtor é a sessão normal (edita). Os outros (revisor, segurança, testador, ideias…) vêm dos arquivos .md
   com "name:" no cabeçalho; o do projeto vale mais que o geral quando o nome é igual. Agente sem Edit/Write
   nas ferramentas só lê: pode rodar junto com outros e não precisa de ponto de recuperação. */
let pastaUsuario = () => path.join(require('os').homedir(), '.claude', 'agents');
function lerAgentes(dir, origem) {
  const out = [];
  const andar = (d, nivel) => {
    let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of l) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (nivel < 2) andar(f, nivel + 1); continue; }
      if (!/\.md$/i.test(e.name)) continue;
      let t = ''; try { t = fs.readFileSync(f, 'utf8').slice(0, 4000); } catch (_) { continue; }
      const fm = t.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/); if (!fm) continue;
      const campo = k => { const m = fm[1].match(new RegExp('^' + k + ':\\s*(.+)$', 'mi')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : ''; };
      const nome = campo('name'); if (!/^[\w.-]{1,60}$/.test(nome)) continue;
      const ferr = campo('tools');
      out.push({ nome, descricao: campo('description').slice(0, 300), ferramentas: ferr || 'todas', so_le: !!ferr && !/\b(Edit|Write|MultiEdit|NotebookEdit)\b/.test(ferr), web: /\bWeb(Search|Fetch)\b/.test(ferr), origem });
    }
  };
  andar(dir, 0);
  return out;
}
function agentesDe(dir) {
  const mapa = new Map();
  for (const a of lerAgentes(pastaUsuario(), 'geral')) mapa.set(a.nome.toLowerCase(), a);
  if (dir) for (const a of lerAgentes(path.join(dir, '.claude', 'agents'), 'projeto')) mapa.set(a.nome.toLowerCase(), a);
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome));
}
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
async function claude_agentes({ pasta } = {}) {
  const dir = pasta ? await pastaDoProjeto(pasta) : null;
  const ag = agentesDe(dir && fs.existsSync(dir) ? dir : null);
  return {
    pasta: dir || undefined,
    construtor: { nome: 'construtor', descricao: 'A sessão principal do Claude Code: é quem edita o código (com ponto de recuperação antes).', so_le: false },
    agentes: ag,
    instrucao: ag.length ? undefined : 'Nenhum agente encontrado. Eles ficam em .claude/agents (no projeto) ou em C:\\Users\\<você>\\.claude\\agents (para todos os projetos).',
  };
}

async function claude_programar({ pasta, tarefa, continuar = false, criar_pasta = false, agente } = {}) {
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
  // agente escolhido (vazio ou "construtor" = sessão normal, que edita)
  let ag = null;
  if (agente && !/^(construtor|principal|padrao|padrão)$/i.test(String(agente).trim())) {
    const lista = agentesDe(dir), q = String(agente).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    ag = lista.find(a => a.nome.toLowerCase() === q) || lista.find(a => a.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').startsWith(q.slice(0, 5)));
    if (!ag) throw new Error(`Não achei o agente "${agente}" nesse projeto nem nos gerais. Disponíveis: ${lista.map(a => a.nome).join(', ') || 'nenhum'}.`);
  }
  const soLe = !!(ag && ag.so_le);
  // quem edita trabalha sozinho na pasta; agentes que só leem podem rodar juntos (com outros que só leem)
  const ocupados = jobs.filter(j => j.status === 'rodando' && j.pasta.toLowerCase() === dir.toLowerCase());
  if (ocupados.length && (!soLe || ocupados.some(j => !j.soLe))) throw new Error(ocupados.some(j => !j.soLe) ? 'O Claude (construtor) está editando essa pasta. Espere terminar ou cancele.' : 'Tem agentes revisando essa pasta agora; o construtor começa quando eles terminarem.');

  const exe = await findClaude();
  if (!exe) throw new Error(NAO_INSTALADO);

  // antes de deixar o Claude mexer: ponto de recuperação no Git (não altera nenhum arquivo). Agente que só lê não mexe.
  let ponto = null, gitRaiz = null;
  try { const dev = require('./dev'); gitRaiz = await dev.gitRoot(dir); if (gitRaiz && !soLe) ponto = (await dev.TOOLS.git_ponto_recuperacao({ pasta: gitRaiz, descricao: 'antes do Claude Code: ' + tarefa.slice(0, 60) })).ponto; } catch (_) {}

  const projeto = path.basename(dir);
  const c = cfg();
  const modo = c.claudeModo || 'editar_e_testar';
  const sessions = (c.claudeSessions ||= {});
  const chaveSessao = dir.toLowerCase() + (ag ? '|' + ag.nome.toLowerCase() : '');
  const prev = continuar ? sessions[chaveSessao] : null;

  const ctx = memory.contextFor(projeto, tarefa);
  const prompt = `${tarefa}\n\n` +
    (ctx ? `Memória do usuário (decisões técnicas, problemas anteriores, tecnologias) — use como contexto:\n${ctx}\n\n` : '') +
    (soLe ? `Instruções: você está na pasta do projeto "${projeto}" como o agente "${ag.nome}". NÃO altere arquivos do projeto. ` : `Instruções: você está na pasta do projeto "${projeto}". Se for um projeto novo, crie os arquivos necessários. `) +
    (dicaPython(dir) ? dicaPython(dir) + ' ' : '') +
    `Teste o que for possível. No final, escreva uma linha começando com "RESUMO:" em português do Brasil, com no máximo 2 frases ` +
    `dizendo o que foi feito e como o usuário testa. Depois, se houver decisões técnicas importantes, escreva linhas começando com "DECISAO:" (no máximo 3).`;

  // stream-json: um evento por linha (cada leitura/edição aparece na hora); o último é o resultado, igual ao json
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', modo === 'auto' ? 'auto' : 'acceptEdits'];
  if (ag) args.push('--agent', ag.nome);
  if (modo === 'editar_e_testar' || soLe) args.push('--allowedTools', TEST_TOOLS + (ag && ag.web ? ',WebSearch,WebFetch' : ''));
  if (prev) args.push('--resume', prev);
  if (modelo()) args.push('--model', modelo());

  const child = spawnClaude(exe, args, { cwd: dir });

  let soltosAntes = null; try { if (gitRaiz) soltosAntes = (await require('./dev').TOOLS.git_soltos({ pasta: gitRaiz })).arquivos; } catch (_) {}
  const job = { id: Math.random().toString(36).slice(2, 8), pasta: dir, projeto, ponto, gitRaiz, soltosAntes, agente: ag ? ag.nome : 'construtor', soLe, chaveSessao, tarefa: tarefa.slice(0, 300), status: 'rodando', inicio: new Date().toISOString(), modo, continuou: !!prev };
  jobs.unshift(job); if (jobs.length > 20) jobs.pop();
  job.child = child;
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
  return { iniciado: true, id: job.id, projeto, pasta: dir, modo, agente: job.agente, so_le: soLe || undefined, ponto_recuperacao: ponto || (gitRaiz ? undefined : 'sem Git: não há como desfazer automaticamente'), aviso: 'O Claude Code está trabalhando em segundo plano. Eu aviso quando terminar.' };
}

// eventos do stream-json → o que o Claude está fazendo agora (para o painel ao vivo)
const ROTULO = { Read: 'lendo', Edit: 'editando', MultiEdit: 'editando', Write: 'criando', Bash: 'rodando', Grep: 'procurando', Glob: 'procurando arquivos', LS: 'listando', TodoWrite: 'planejando', WebSearch: 'pesquisando', WebFetch: 'lendo página', Task: 'delegando' };
function andamento(job, ev) {
  if (ev.type === 'assistant' && ev.message && Array.isArray(ev.message.content)) {
    for (const c of ev.message.content) {
      if (c.type === 'text' && c.text) { job.textoParcial = String(c.text).slice(-400); conversa(job, 'claude', String(c.text)); }
      if (c.type !== 'tool_use') continue;
      const inp = c.input || {}, alvo = inp.file_path || inp.path || inp.pattern || inp.command || inp.query || inp.url || '';
      const curto = String(alvo).replace(/\\/g, '/').split('/').slice(-2).join('/').slice(0, 90);
      const passo = { acao: ROTULO[c.name] || c.name, alvo: curto, t: Date.now() };
      job.passos.push(passo); if (job.passos.length > 40) job.passos.shift();
      job.ultimaAcao = `${passo.acao} ${curto}`.trim();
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
  try { return await finish2(job, j, errMsg, code); } finally { salvarConversa(job); }
}
async function finish2(job, j, errMsg, code) {
  if (job.cancelado) { job.status = 'cancelado'; return; }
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
  // agentes que só leem: quem chamou (o painel dos agentes) mostra o relatório; aviso extra seria repetido. Nem vira memória.
  if (job.soLe) return;
  tools.pushEvent('claude', `${job.agente && job.agente !== 'construtor' ? 'O agente ' + job.agente : 'O Claude'} terminou no projeto ${job.projeto}. ${job.resumo || 'Tarefa concluída.'}`, { id: job.id, ok: true, agente: job.agente });
  // memória automática
  try {
    await memory.save({ texto: `Tarefa: ${job.tarefa} → Resultado: ${job.resumo}`.slice(0, 1000), categoria: 'problema_resolvido', projeto: job.projeto });
    for (const d of (text.match(/^DECISAO:\s*(.+)$/gim) || []).slice(0, 3)) await memory.save({ texto: d.replace(/^DECISAO:\s*/i, ''), categoria: 'decisao_tecnica', projeto: job.projeto });
  } catch (_) {}
}

async function claude_status({ id } = {}) {
  const pub = j => ({ id: j.id, projeto: j.projeto, pasta: j.pasta, agente: j.agente, so_le: j.soLe || undefined, status: j.status, tarefa: j.tarefa, inicio: j.inicio, fim: j.fim, resumo: j.resumo, erro: j.erro, custo_estimado_usd: j.custo_usd,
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
  return { cancelado: j.projeto };
}
async function claude_config({ modo, modelo: m, uso, usar_api } = {}) {
  const c = cfg();
  if (modo != null) { if (!['editar', 'editar_e_testar', 'auto'].includes(modo)) throw new Error('Modo inválido.'); c.claudeModo = modo; }
  if (m != null) c.claudeModelo = MODELOS.includes(String(m).toLowerCase()) ? String(m).toLowerCase() : '';
  if (uso != null) c.claudeUso = ['desligado', 'quando_pedir', 'automatico'].includes(uso) ? uso : 'quando_pedir';
  if (usar_api != null) c.claudeUsarApi = !!usar_api;
  tools.saveConfig();
  return { modo: c.claudeModo, modelo: c.claudeModelo || 'padrão', uso: c.claudeUso || 'quando_pedir', chave_api_no_sistema: temChaveApi(), usando_api: !!c.claudeUsarApi };
}

/* ---------- "pergunta pro Claude": qualquer assunto, pela assinatura do usuário ---------- */
let perguntando = 0;
async function claude_perguntar({ pergunta, contexto = '', modelo: m, pesquisar_web = false }) {
  pergunta = String(pergunta || '').trim();
  if (!pergunta) throw new Error('Qual é a pergunta para o Claude?');
  if ((cfg().claudeUso || 'quando_pedir') === 'desligado') throw new Error('O modo Claude está desligado nas configurações.');
  if (perguntando >= 2) throw new Error('Já tem perguntas em andamento no Claude; espere terminar.');
  const exe = await findClaude();
  if (!exe) throw new Error(NAO_INSTALADO);
  const dir = path.join(electronUserData(), 'claude-perguntas');
  fs.mkdirSync(dir, { recursive: true });
  const ferramentas = pesquisar_web ? 'WebSearch,WebFetch' : '';
  const args = ['-p', '--output-format', 'json', '--no-session-persistence', '--tools', ferramentas, '--max-turns', pesquisar_web ? '8' : '2',
    '--append-system-prompt', 'Você está respondendo a um pedido que chegou pela NOVA, a assistente pessoal do usuário no Windows. Responda em português do Brasil, direto ao ponto e bem organizado. Não há arquivos nem ferramentas além das liberadas; trabalhe só com o que foi enviado.'];
  if (pesquisar_web) args.push('--allowedTools', ferramentas);
  const mm = modelo(m); if (mm) args.push('--model', mm);
  const prompt = (contexto ? `Contexto (enviado pela NOVA):\n${String(contexto).slice(0, 20000)}\n\n` : '') + pergunta.slice(0, 20000);
  perguntando++;
  const t0 = Date.now();
  try {
    const r = await new Promise(resolve => {
      const child = spawnClaude(exe, args, { cwd: dir });
      let out = '', err = '';
      child.stdout.on('data', d => { out += d; if (out.length > 4e6) out = out.slice(-4e6); });
      child.stderr.on('data', d => { err += d; if (err.length > 1e5) err = err.slice(-1e5); });
      child.stdin.on('error', () => {}); child.stdin.end(prompt);
      const timer = setTimeout(() => { try { kill(child); } catch (_) {} resolve({ timeout: true }); }, (pesquisar_web ? 300 : 180) * 1000);
      child.on('error', e => { clearTimeout(timer); resolve({ err: e.message }); });
      child.on('close', code => { clearTimeout(timer); let j = null; try { j = JSON.parse(out.trim().split(/\r?\n/).filter(Boolean).pop()); } catch (_) {} resolve({ j, code, err }); });
    });
    if (r.timeout) throw new Error('O Claude demorou demais para responder e eu cancelei.');
    const j = r.j;
    if (!j || j.is_error || !j.result) throw new Error(erroAmigavel((j && (j.result || j.subtype)) || r.err || `código ${r.code}`));
    return { resposta: String(j.result).slice(0, 30000), modelo: mm || 'padrão do Claude Code', segundos: Math.round((Date.now() - t0) / 1000),
      ...(cfg().claudeUsarApi && typeof j.total_cost_usd === 'number' ? { custo_api_usd: +j.total_cost_usd.toFixed(3) } : {}) };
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
  const c = spawn('cmd.exe', ['/d', '/c', 'start', 'Login do Claude Code - NOVA', 'cmd.exe', '/k', exe, '/login'], { detached: true, stdio: 'ignore', windowsHide: false, env: claudeEnv() });
  c.unref();
  return { aberto: true, claude: exe, instrucoes: 'Abri um terminal com o Claude Code. Escolha entrar com a conta do Claude (assinatura Pro/Max), autorize no navegador e, quando terminar, pode fechar o terminal e pedir de novo.' };
}

const TOOLS = { claude_agentes, claude_programar, claude_status, claude_conversa, claude_cancelar, claude_config, claude_perguntar, claude_continuar_sessao, claude_login };
module.exports = { TEST_TOOLS, TOOLS, findClaude, _t: { dicaPython, sessaoId, claudeEnv, erroAmigavel, andamento, jobs, agentesDe, setPastaUsuario: f => { pastaUsuario = f; }, setExe: p => { exePath = p; } } };
