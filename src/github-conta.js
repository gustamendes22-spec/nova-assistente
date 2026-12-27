// NOVA — a conta do GitHub dele no modo trabalho: lista TODOS os repositórios (privados também), só para ler.
// Não pede nem guarda senha ou chave: usa o login que o próprio Git já tem neste PC (Gerenciador de Credenciais do Git, ou o gh).
// Sem login, "Conectar" faz o Git abrir a janela oficial do GitHub, e quem entra é ele. A chave só passa pela memória, nunca vai
// para arquivo, registro ou tela. Antes de ele clicar em Conectar, nada disso é lido. Enviar código continua no src/oficina.js.
const os = require('os');
const { execFile } = require('child_process');
const B = require('./pessoal-base');
const IS_WIN = process.platform === 'win32', ARQ = 'github', VALE = 10 * 60000, LIMITE = 1000;

function rodar(exe, args, { entrada = '', env = {}, tempo = 15000 } = {}) {   // na pasta do usuário: a configuração de um projeto não interfere
  return new Promise(res => { const c = execFile(exe, args, { cwd: os.homedir(), windowsHide: true, timeout: tempo, maxBuffer: 1024 * 1024, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1', ...env } },
    (e, out) => res({ ok: !e, falta: !!e && e.code === 'ENOENT', demorou: !!(e && e.killed), out: String(out || '') })); c.stdin.on('error', () => {}); c.stdin.end(entrada); });
}
const dep = { git: (args, o) => rodar(require('./dev')._git(), args, o), gh: args => rodar(IS_WIN ? 'gh.exe' : 'gh', args), fetch: (...a) => fetch(...a) };
const ler = () => { const d = B.ler(ARQ, { ligado: false, usuario: '', em: 0, repos: [] }); d.repos ||= []; return d; };
const gravar = d => B.gravar(ARQ, d);
let chave = null;   // { token, usuario, senha } só na memória
const PEDE = 'protocol=https\nhost=github.com\n';
const campo = (t, k) => (t.match(new RegExp('^' + k + '=(.*)$', 'm')) || [])[1] || '';
async function doGit(janela) {
  const r = await dep.git(['credential', 'fill'], { entrada: PEDE + '\n', env: { GCM_INTERACTIVE: janela ? 'auto' : 'never' }, tempo: janela ? 5 * 60000 : 15000 });
  if (r.falta) throw new Error('O Git não está instalado neste computador. Peça para a NOVA instalar e tente de novo.');
  const token = campo(r.out, 'password').trim(); return token ? { token, git: `${PEDE}username=${campo(r.out, 'username').trim()}\npassword=${token}\n\n` } : null;
}
const doGh = async () => { const r = await dep.gh(['auth', 'token', '--hostname', 'github.com']); const t = r.ok ? r.out.trim() : ''; return t ? { token: t } : null; };
async function api(rota, c = chave) {
  const ct = new AbortController(), t = setTimeout(() => ct.abort(), 20000); let r;
  try { r = await dep.fetch('https://api.github.com' + rota, { signal: ct.signal, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'NOVA', Authorization: 'Bearer ' + c.token } }); } catch (_) { throw new Error('Não consegui falar com o GitHub. Confira a internet.'); } finally { clearTimeout(t); }
  if (r.status === 401) { const e = new Error('O seu login do GitHub neste PC venceu. Conecte de novo.'); e.venceu = true; throw e; }
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'O GitHub pediu para esperar um pouco. Tente daqui a alguns minutos.' : `O GitHub respondeu com erro (${r.status}).`); return r.json();
}
// acha um login que funciona; com janela = pode abrir a do GitHub
async function entrar(janela) {
  let git = null, falhaGit = null; try { git = await doGit(false); } catch (e) { falhaGit = e; }
  for (const c of [git, git ? null : await doGh()]) { if (!c) continue; try { const u = await api('/user', c); chave = { ...c, usuario: u.login }; return chave; } catch (e) { if (!e.venceu) throw e; } }
  const gh = git && await doGh(); if (gh) { try { const u = await api('/user', gh); chave = { ...gh, usuario: u.login }; return chave; } catch (e) { if (!e.venceu) throw e; } }
  chave = null; if (!janela) { const e = new Error('O seu login do GitHub neste PC venceu. Conecte de novo.'); e.venceu = true; throw e; } if (falhaGit) throw falhaGit;
  if (git) await dep.git(['credential', 'reject'], { entrada: git.git });   // o login guardado já não vale: sem isto o Git devolveria o mesmo
  const c = await doGit(true); if (!c) throw new Error('O login do GitHub não foi concluído. Clique em Conectar e entre na janela que o Git abrir.');
  const u = await api('/user', c); await dep.git(['credential', 'approve'], { entrada: c.git }); chave = { ...c, usuario: u.login }; return chave;
}
async function comLogin(f) { if (!chave) await entrar(false); try { return await f(); } catch (e) { if (!e.venceu) throw e; chave = null; await entrar(false); return f(); } }
async function baixarLista() {
  return comLogin(async () => {
    const out = []; for (let p = 1; p <= LIMITE / 100; p++) { const l = await api(`/user/repos?per_page=100&page=${p}&sort=pushed&affiliation=owner,collaborator,organization_member`); out.push(...l); if (l.length < 100) break; }
    const repos = out.filter(x => /^[\w.-]+\/[\w.-]+$/.test(x.full_name || '')).map(x => ({ repo: x.full_name, nome: x.name, dono: (x.owner || {}).login || '', privado: !!x.private, descricao: String(x.description || '').slice(0, 160), em: x.pushed_at || '', linguagem: x.language || '', arquivado: !!x.archived, vazio: x.size === 0, escreve: !x.permissions || !!x.permissions.push }));
    const d = { ligado: true, usuario: chave.usuario, em: Date.now(), repos }; gravar(d); return d;
  });
}
let baixando = null, conectando = null; const atualizar = () => baixando ||= baixarLista().finally(() => { baixando = null; });
const conectar = () => conectando ||= (async () => { await entrar(true); return atualizar(); })().finally(() => { conectando = null; });
function desligar() { chave = null; gravar({ ligado: false, usuario: '', em: 0, repos: [] }); }   // o login do Git continua no PC: ele é usado para baixar e enviar
async function lista(agora) { const d = ler(); if (!d.ligado) return d; if (!agora && Date.now() - d.em < VALE) return d; try { return await atualizar(); } catch (e) { return { ...d, erro: e.message, venceu: !!e.venceu }; } }
// o histórico de um repositório que ainda não foi baixado
async function historico(repo) { if (!ler().ligado || !/^[\w.-]+\/[\w.-]+$/.test(repo || '')) return []; return comLogin(async () => (await api(`/repos/${repo}/commits?per_page=12`)).map(c => ({ commit: String(c.sha).slice(0, 7), quando: ((c.commit || {}).committer || {}).date || '', texto: String((c.commit || {}).message || '').split('\n')[0].slice(0, 160) }))); }
module.exports = { ler, lista, conectar, desligar, historico, _t: { dep, esquece: () => { chave = null; } } };
