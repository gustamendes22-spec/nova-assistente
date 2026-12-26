// NOVA — MODO TRABALHO: coordenador de tarefas de desenvolvimento.
//   ChatGPT (site, pela conta do usuário; a NOVA só prepara textos e importa o que ele colar — sem API, sem automação,
//   sem cookies) planeja e audita · Claude Code (uma sessão só, assinatura já logada) executa · a NOVA coordena.
// Máquina de estados por tarefa, salva em userData/trabalho-tarefas.json (retoma depois de fechar a NOVA).
// Tudo que vai para o ChatGPT passa pela sanitização: arquivos proibidos ficam de fora e chaves/senhas viram «REMOVIDO».
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'trabalho-tarefas.json');
const ler = () => { try { const j = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); return Array.isArray(j.tarefas) ? j : { tarefas: [] }; } catch (_) { return { tarefas: [] }; } };
const gravar = d => { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); const tmp = arquivo() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(d)); fs.renameSync(tmp, arquivo()); };
const dev = () => require('./dev');
const tools = () => require('./tools');
const M = () => require('./memory');
const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const agora = () => new Date().toISOString();
const MAX_RODADAS = 2;

/* ---------------- estados ---------------- */
const ESTADOS = ['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY', 'EXECUTING', 'WAITING_AUDIT', 'AUDITING', 'CORRECTION_REQUIRED', 'CORRECTING', 'RE_AUDITING', 'COMPLETED', 'FAILED', 'SECURITY_BLOCKED'];
const PODE = {
  PLANNING: ['WAITING_CHATGPT', 'PROMPT_READY', 'FAILED'],
  WAITING_CHATGPT: ['PROMPT_READY', 'PLANNING', 'FAILED'],
  PROMPT_READY: ['EXECUTING', 'WAITING_CHATGPT', 'FAILED'],
  EXECUTING: ['WAITING_AUDIT', 'PROMPT_READY', 'FAILED'],
  WAITING_AUDIT: ['AUDITING', 'RE_AUDITING', 'COMPLETED', 'FAILED'],
  AUDITING: ['CORRECTION_REQUIRED', 'SECURITY_BLOCKED', 'COMPLETED', 'WAITING_AUDIT', 'FAILED'],
  RE_AUDITING: ['CORRECTION_REQUIRED', 'SECURITY_BLOCKED', 'COMPLETED', 'WAITING_AUDIT', 'FAILED'],
  CORRECTION_REQUIRED: ['CORRECTING', 'COMPLETED', 'FAILED'],
  CORRECTING: ['WAITING_AUDIT', 'CORRECTION_REQUIRED', 'FAILED'],
  SECURITY_BLOCKED: ['CORRECTING', 'COMPLETED', 'FAILED'],
  COMPLETED: [], FAILED: [],
};
const ETAPA = { PLANNING: 'planejamento', WAITING_CHATGPT: 'planejamento', PROMPT_READY: 'planejamento', EXECUTING: 'execução', WAITING_AUDIT: 'auditoria', AUDITING: 'auditoria', RE_AUDITING: 'auditoria',
  CORRECTION_REQUIRED: 'correção', CORRECTING: 'correção', SECURITY_BLOCKED: 'auditoria', COMPLETED: 'conclusão', FAILED: 'conclusão' };
function mudar(t, para, nota) {
  if (t.estado === para) return;
  if (!(PODE[t.estado] || []).includes(para)) throw new Error(`Essa tarefa está em ${t.estado}; não dá para ir para ${para} agora.`);
  t.historico.push({ de: t.estado, para, quando: agora(), nota: nota ? String(nota).slice(0, 300) : undefined });
  t.estado = para; t.atualizado = agora();
  // Central de Controle: cada mudança de etapa da missão aparece no feed (só registra)
  try { require('./ai-activity').registrar({ tipo: para === 'COMPLETED' ? 'task_completed' : para === 'FAILED' ? 'task_failed' : ['WAITING_CHATGPT', 'WAITING_AUDIT'].includes(para) ? 'waiting_approval' : 'task_progress',
    origem: 'trabalho', projeto: t.projeto, etapa: ETAPA[para], provedor: ['EXECUTING', 'CORRECTING'].includes(para) ? 'claude' : ['WAITING_CHATGPT', 'WAITING_AUDIT'].includes(para) ? 'chatgpt' : undefined,
    descricao: `Missão "${t.titulo}": ${ROTULO_FLUXO[para] || para}`, meta: { missao: 'missao:' + t.id } }); } catch (_) {}
}
const ROTULO_FLUXO = { PLANNING: 'planejando', WAITING_CHATGPT: 'esperando você colar o plano do ChatGPT', PROMPT_READY: 'prompt pronto para o Claude Code', EXECUTING: 'Claude Code implementando', WAITING_AUDIT: 'esperando você colar a auditoria do ChatGPT',
  AUDITING: 'NOVA lendo a auditoria', RE_AUDITING: 'nova auditoria', CORRECTION_REQUIRED: 'precisa de correção', CORRECTING: 'Claude Code corrigindo', SECURITY_BLOCKED: 'bloqueada por problema crítico', COMPLETED: 'concluída', FAILED: 'encerrada sem concluir' };
function achar(d, id) { const t = d.tarefas.find(x => x.id === id); if (!t) throw new Error('Tarefa não encontrada.'); return t; }
const pub = t => ({ ...t, etapa: ETAPA[t.estado], max_rodadas: MAX_RODADAS });

/* ---------------- sanitização (antes de qualquer texto ir para o ChatGPT) ---------------- */
const PROIBIDOS = [/(^|\/)\.env($|\.(?!example$|sample$|exemplo$)[^/]*$)/i, /\.(pem|key|p12|pfx|keystore|jks|kdbx|ppk|asc|gpg)$/i, /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
  /(^|\/)(credentials?|secrets?|service[-_]?account|token|tokens|cookies?)[^/]*\.(json|ya?ml|txt|ini|env)$/i, /\.(sqlite3?|db|mdb|accdb|bak|dump)$/i, /(^|\/)\.(npmrc|pypirc|netrc|git-credentials|htpasswd)$/i,
  /(^|\/)(node_modules|\.venv|venv|\.git|vendor|dist|build|__pycache__)\//i];
const proibido = f => PROIBIDOS.some(re => re.test(String(f || '').replace(/\\/g, '/')));
// só os arquivos de segredo (sem as pastas de dependências): usado para nunca entrarem num commit novo
const segredo = f => PROIBIDOS.slice(0, 6).some(re => re.test(String(f || '').replace(/\\/g, '/')));
const REDACOES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, 'chave privada'],
  [/\b(sk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-][0-9A-Za-z_.-]{19,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|cci_[a-z_]+_live_[A-Za-z0-9_-]{10,}|AKIA[0-9A-Z]{16}|APP_USR-[0-9a-f-]{20,}|sk-or-(?:v1-)?[A-Za-z0-9]{20,})\b/g, 'chave de API'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, 'token'],
  // senha dentro de endereço (postgresql://usuario:SENHA@host)
  [/(\b[a-z][\w+.-]*:\/\/[^\s:\/@'"]+:)([^\s@'"\/]{3,})(?=@)/gi, 'senha em endereço', 2],
  [/((?:password|passwd|senha|secret|segredo|token|api[_-]?key|apikey|client[_-]?secret|access[_-]?token|refresh[_-]?token|private[_-]?key|authorization)\s*["']?\s*[:=]\s*["']?)([^"'\s,;]{6,})/gi, 'valor sensível', 2],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, 'CPF'], [/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, 'CNPJ'],
  [/\b(?:\d[ -]?){15,18}\d\b/g, 'número de cartão'],
  [/\b[\w.+-]+@(?!example\.|exemplo\.|test\.|teste\.|localhost|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b)[\w-]+\.[\w.-]+\b/g, 'e-mail'],
];
// valor que claramente NÃO é segredo: referência a variável de ambiente ou texto de exemplo/teste
const exemplo = v => { const x = String(v || ''); return /^(\$\{|\$[A-Z_]|%[A-Z_]+%|<[^>]+>|\{\{)/.test(x) || /^(os\.getenv|os\.environ|process\.env|env\(|settings\.|config\.)/i.test(x)
  || /^(troque|change|changeme|your|seu|sua|minha|meu|example|exemplo|xxx+|\*{3,}|placeholder|dummy|fake|teste?|senha(secreta)?|password|secret|segredo|senhasecreta|123456|abc123)([-_].*)?$/i.test(x) || /^(troque|change|your|sua|seu|coloque|defina|insira)[-_ ]/i.test(x); };
function sanitizar(texto) {
  let t = String(texto || ''); const achados = {};
  for (const [re, nome, grupo] of REDACOES) {
    t = t.replace(re, (...m) => {
      if (grupo && exemplo(m[2])) return m[0];   // ${VARIAVEL}, %VAR%, "troque-esta-senha", "senhasecreta" de teste: não é segredo de verdade
      achados[nome] = (achados[nome] || 0) + 1; return grupo ? m[1] + '«REMOVIDO»' : '«REMOVIDO: ' + nome + '»';
    });
  }
  return { texto: t, achados };
}
// tira do diff os blocos de arquivos proibidos (diff --git a/X b/X … e os "--- arquivo novo: X" da NOVA)
function filtrarDiff(diff) {
  const partes = String(diff || '').split(/(?=^diff --git |^--- arquivo novo: )/m), omitidos = [];
  const ok = partes.filter(p => { const m = p.match(/^diff --git a\/(\S+)|^--- arquivo novo: (.+)$/m); const f = m && (m[1] || m[2] || '').trim(); if (f && proibido(f)) { omitidos.push(f); return false; } return true; });
  return { diff: ok.join(''), omitidos };
}
const juntarAchados = (...as) => { const r = {}; for (const a of as) for (const [k, v] of Object.entries(a || {})) r[k] = (r[k] || 0) + v; return r; };
const textoAchados = a => Object.entries(a).map(([k, v]) => `${v} ${k}`).join(', ');
const cortar = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n) + '\n[… cortado pela NOVA para caber no ChatGPT]' : t; };
const lerTrecho = (dir, nome, n) => { const f = path.join(dir, nome); try { if (proibido(nome) || !fs.existsSync(f)) return ''; return cortar(fs.readFileSync(f, 'utf8'), n); } catch (_) { return ''; } };

/* ---------------- tarefas ---------------- */
// título legível: nada de "=== PLANO ===" ou "{" — usa o nome do plano colado ou a primeira frase de verdade
function tituloDe(obj) {
  const t = String(obj || '');
  const nome = (t.match(/"nome"\s*:\s*"([^"]{2,60})"/) || [])[1];
  if (nome && planoInteiro(t)) return (nome + ' — plano completo').slice(0, 90);
  const l = t.split('\n').map(x => x.trim()).find(x => x && !/^[=#*_{}\[\]\-\s]+$/.test(x) && !/^=+.*=+$/.test(x) && !/^[{\[]/.test(x) && !/^"\w+"\s*:/.test(x));
  return (l || nome || 'Tarefa').replace(/^#+\s*/, '').slice(0, 90);
}
// o texto é o plano de um sistema inteiro (e não uma tarefa)? Então o caminho certo é construir por etapas
const planoInteiro = t => /=+\s*PLANO\s*=+/i.test(t) || (/"funcionalidades(_v1)?"\s*:|"etapas"\s*:|"fora_da_v1"\s*:/.test(t) && t.length > 800);
async function tarefa_criar({ projeto, pasta, objetivo } = {}) {
  const dir = tools().checkAllowed(pasta);
  if (!fs.existsSync(dir)) throw new Error('A pasta do projeto não existe.');
  const obj = String(objetivo || '').trim(); if (obj.length < 5) throw new Error('Descreva o que você quer fazer.');
  const d = ler();
  if (d.tarefas.some(t => N(t.pasta) === N(dir) && ['EXECUTING', 'CORRECTING'].includes(t.estado))) throw new Error('Já tem uma tarefa com o Claude trabalhando nesse projeto. Espere terminar.');
  const t = { id: 'T' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), projeto: String(projeto || path.basename(dir)).slice(0, 80), pasta: dir, titulo: tituloDe(obj), objetivo: obj.slice(0, 12000), plano_inteiro: planoInteiro(obj) || undefined,
    estado: 'PLANNING', historico: [{ de: null, para: 'PLANNING', quando: agora() }], criado: agora(), atualizado: agora(), rodadas_correcao: 0, execucoes: [], auditorias: [] };
  d.tarefas.unshift(t); d.tarefas = d.tarefas.slice(0, 200); gravar(d);
  return pub(t);
}
async function tarefa_listar({ pasta, projeto, limite = 30 } = {}) {
  const d = ler();
  const l = d.tarefas.filter(t => (!pasta || N(t.pasta) === N(pasta)) && (!projeto || N(t.projeto) === N(projeto))).slice(0, Math.max(1, Math.min(100, +limite || 30)));
  return { tarefas: l.map(t => ({ id: t.id, titulo: t.titulo, projeto: t.projeto, estado: t.estado, etapa: ETAPA[t.estado], status_final: t.relatorio && t.relatorio.status, rodadas_correcao: t.rodadas_correcao, atualizado: t.atualizado })) };
}
async function tarefa_ver({ id } = {}) { return pub(achar(ler(), id)); }
// a tarefa em aberto mais recente do projeto (para retomar)
async function tarefa_aberta({ pasta } = {}) {
  const t = ler().tarefas.find(x => N(x.pasta) === N(pasta) && !['COMPLETED', 'FAILED'].includes(x.estado));
  return { tarefa: t ? pub(t) : null };
}
async function tarefa_cancelar({ id, motivo } = {}) {
  if (!id) return require('./autonomia').TOOLS.tarefa_cancelar();   // mesmo nome da tarefa autônoma do PC: sem o código de uma missão, é ela que ele quer parar
  const d = ler(), t = achar(d, id);
  if (['EXECUTING', 'CORRECTING'].includes(t.estado)) throw new Error('O Claude ainda está trabalhando nessa tarefa. Cancele a execução primeiro.');
  mudar(t, 'FAILED', motivo || 'cancelada pelo usuário'); t.relatorio = montarRelatorio(t, 'CANCELADA'); gravar(d);
  return pub(t);
}

/* ---------------- ETAPA 1: planejamento com o ChatGPT ---------------- */
const REGRAS = ['Não usar APIs pagas, assinaturas ou serviços com custo sem autorização explícita do usuário.', 'Chaves e senhas nunca no código: ficam em .env (fora do Git).',
  'Não reescrever o projeto do zero nem duplicar funcionalidades; mudanças pequenas e testáveis.', 'Não alterar o que já funciona sem necessidade.',
  'Não publicar, fazer deploy, apagar dados ou rodar migrações destrutivas sem autorização.', 'Uma funcionalidade só está pronta depois de testada.'];
function memoriaDoProjeto(projeto, dir) {
  try {
    const np = N(projeto);
    return M().todas().filter(m => N(m.projeto) === np && m.status !== 'desatualizado' && !M().privada(m) && m.categoria !== 'diario').slice(-20).map(m => {
      // confere se o que a memória cita ainda existe no código atual
      const citados = (m.texto.match(/[\w.-]+\/[\w./-]+\.\w{1,5}/g) || []).filter(f => !fs.existsSync(path.join(dir, f)));
      return `- [${m.categoria}] ${m.texto}${citados.length ? ` (atenção: ${citados.join(', ')} não existe mais no projeto)` : ''}`;
    });
  } catch (_) { return []; }
}
async function contextoProjeto(t) {
  const dir = t.pasta;
  let p = {}; try { p = await dev()._t.profile(dir); } catch (_) {}
  const anteriores = ler().tarefas.filter(x => x.id !== t.id && N(x.pasta) === N(dir) && x.relatorio).slice(0, 5).map(x => `- ${x.titulo} → ${x.relatorio.status}`);
  const L = [`## Projeto: ${t.projeto}`,
    `- Linguagens: ${(p.linguagens || []).join(', ') || '?'}`, `- Frameworks: ${(p.frameworks || []).join(', ') || 'nenhum detectado'}`, `- Banco de dados: ${(p.banco || []).join(', ') || 'não detectado'}`,
    `- Pastas principais: ${(p.pastas || []).filter(x => !proibido(x + '/')).slice(0, 20).join(', ') || '?'}`, `- Entrada: ${(p.entrada || []).join(', ') || '?'}`, `- Testes: ${p.comando_teste || (p.testes ? 'há testes' : 'sem testes automáticos detectados')}`];
  const docs = [['README.md', 2500], ['CLAUDE.md', 2500], ['PLANO.md', 3500]].map(([f, n]) => [f, lerTrecho(dir, f, n)]).filter(([, x]) => x.trim());
  for (const [f, x] of docs) L.push('', `### ${f} (trecho)`, x.trim());
  const mem = memoriaDoProjeto(t.projeto, dir);
  if (mem.length) L.push('', '### Decisões e problemas conhecidos (memória da NOVA)', ...mem);
  if (anteriores.length) L.push('', '### Tarefas anteriores neste projeto', ...anteriores);
  return L.join('\n');
}
async function tarefa_contexto_planejamento({ id } = {}) {
  const d = ler(), t = achar(d, id);
  if (!['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY'].includes(t.estado)) throw new Error('Essa tarefa já passou do planejamento.');
  const corpo = `# Planejamento de uma tarefa de desenvolvimento\n\nVocê é o ARQUITETO e planejador deste trabalho. Quem vai programar é o Claude Code (uma sessão, no PC do usuário, com acesso aos arquivos). O usuário não é programador: explique em português simples, faça no máximo 3 perguntas por vez e só as que mudam o resultado; sugira a opção mais simples, gratuita e segura.\n\n${await contextoProjeto(t)}\n\n## Regras que valem sempre\n${REGRAS.map(r => '- ' + r).join('\n')}\n\n## O que o usuário quer\n${t.objetivo}\n\n## Como responder\nConverse comigo até a ideia ficar clara. Quando eu disser "pode gerar" (ou quando não houver mais dúvidas importantes), responda EXATAMENTE neste formato:\n\n=== ESPECIFICAÇÃO ===\n(o que será feito, para quem, funcionalidades, o que fica de fora, critérios de pronto, riscos)\n=== FIM DA ESPECIFICAÇÃO ===\n\n=== PROMPT PARA O CLAUDE CODE ===\n(instruções completas e autocontidas para o Claude Code, em português: objetivo, arquivos prováveis, passo a passo, testes que ele deve escrever e rodar, o que NÃO fazer, e como saber que terminou)\n=== FIM DO PROMPT ===`;
  const s = sanitizar(corpo);
  if (t.estado !== 'WAITING_CHATGPT') mudar(t, 'WAITING_CHATGPT', 'contexto preparado para o ChatGPT');
  t.contexto_planejamento = { quando: agora(), tamanho: s.texto.length, achados: s.achados };
  gravar(d);
  return { texto: s.texto, tamanho: s.texto.length, removidos: s.achados, aviso_sensivel: Object.keys(s.achados).length ? `Tirei do texto: ${textoAchados(s.achados)}. Confira antes de colar.` : undefined, tarefa: pub(t) };
}
function blocoEntre(texto, ini, fim) {
  const re = new RegExp(`=+\\s*${ini}\\s*=+([\\s\\S]*?)=+\\s*${fim}\\s*=+`, 'i');
  const m = String(texto || '').match(re); return m ? m[1].trim() : '';
}
async function tarefa_importar_prompt({ id, texto } = {}) {
  const d = ler(), t = achar(d, id);
  if (!['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY'].includes(t.estado)) throw new Error('Essa tarefa já passou do planejamento.');
  const bruto = String(texto || '').trim(); if (bruto.length < 20) throw new Error('Cole a resposta do ChatGPT (com o prompt para o Claude Code).');
  const espec = blocoEntre(bruto, 'ESPECIFICA[CÇ][AÃ]O', 'FIM DA ESPECIFICA[CÇ][AÃ]O');
  let prompt = blocoEntre(bruto, 'PROMPT PARA O CLAUDE CODE', 'FIM DO PROMPT');
  const semFormato = !prompt;
  if (!prompt) prompt = bruto;                                   // sem os marcadores: usa o texto todo (avisando)
  const s = sanitizar(prompt);                                   // nada de chave indo para o Claude por engano
  t.especificacao = espec.slice(0, 20000); t.prompt = s.texto.slice(0, 40000); t.prompt_origem = 'chatgpt';
  mudar(t, 'PROMPT_READY', semFormato ? 'prompt importado sem os marcadores' : 'prompt importado do ChatGPT');
  gravar(d);
  return { tarefa: pub(t), sem_formato: semFormato || undefined, aviso: semFormato ? 'Não achei os marcadores "=== PROMPT PARA O CLAUDE CODE ===": usei o texto inteiro como prompt. Confira antes de enviar.' : undefined, removidos: Object.keys(s.achados).length ? s.achados : undefined };
}
// prompt escrito à mão ou vindo de outra parte da NOVA (ex.: etapa do Novo sistema)
async function tarefa_definir_prompt({ id, prompt, especificacao } = {}) {
  const d = ler(), t = achar(d, id);
  if (!['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY'].includes(t.estado)) throw new Error('Essa tarefa já passou do planejamento.');
  const p = String(prompt || '').trim(); if (p.length < 10) throw new Error('O prompt está vazio.');
  t.prompt = sanitizar(p).texto.slice(0, 40000); if (especificacao != null) t.especificacao = String(especificacao).slice(0, 20000);
  mudar(t, 'PROMPT_READY', 'prompt definido'); gravar(d);
  return pub(t);
}

/* ---------------- ETAPA 2: execução com o Claude Code (a tela envia; aqui só registra e protege) ---------------- */
async function tarefa_pre_execucao({ id } = {}) {
  const t = achar(ler(), id);
  const g = dev().git; const raiz = await dev().gitRoot(t.pasta);
  if (!raiz) return { git: false, aviso: 'Esse projeto não tem Git: não há ponto de recuperação automático. Recomendo criar o Git antes.' };
  const [br, st] = await Promise.all([g(raiz, ['rev-parse', '--abbrev-ref', 'HEAD']), g(raiz, ['status', '--porcelain'])]);
  const pend = st.out.split('\n').filter(Boolean);
  const daTarefa = t.execucoes.length > 0;
  return { git: true, repositorio: raiz, branch: br.out.trim(), alteracoes_pendentes: pend.length, exemplos: pend.slice(0, 5).map(l => l.slice(3)),
    aviso: pend.length && !daTarefa ? `Há ${pend.length} alteração(ões) não salvas que não são desta tarefa. Elas ficam guardadas no ponto de recuperação, mas vão se misturar com o trabalho do Claude.` : undefined };
}
async function tarefa_branch({ id } = {}) {
  const d = ler(), t = achar(d, id);
  const g = dev().git; const raiz = await dev().gitRoot(t.pasta); if (!raiz) throw new Error('Sem Git, não dá para criar branch.');
  const atual = (await g(raiz, ['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim();
  const nome = 'nova/' + t.id.toLowerCase();
  if (atual === nome) return { branch: nome, ja_estava: true };
  const r = await g(raiz, ['checkout', '-b', nome]);
  if (r.code !== 0) throw new Error('Não consegui criar a branch: ' + (r.err || r.out).slice(0, 200));
  t.branch = { nome, base: atual }; t.atualizado = agora(); gravar(d);
  return { branch: nome, base: atual };
}
async function tarefa_execucao_inicio({ id, job_id, ponto, soltos } = {}) {
  const d = ler(), t = achar(d, id);
  const correcao = ['CORRECTION_REQUIRED', 'SECURITY_BLOCKED'].includes(t.estado);
  if (!correcao && t.estado !== 'PROMPT_READY') throw new Error('Essa tarefa não está pronta para executar.');
  if (correcao && t.rodadas_correcao >= MAX_RODADAS && t.estado !== 'SECURITY_BLOCKED') throw new Error(`Já foram ${MAX_RODADAS} rodadas de correção. Decida como continuar: finalizar com ressalvas ou abrir uma nova tarefa.`);
  if (correcao) t.rodadas_correcao++;
  mudar(t, correcao ? 'CORRECTING' : 'EXECUTING', correcao ? `rodada de correção ${t.rodadas_correcao}` : 'enviado ao Claude Code');
  if (!t.ponto_inicial && ponto) { t.ponto_inicial = ponto; t.soltos_inicial = Array.isArray(soltos) ? soltos.slice(0, 2000) : undefined; }
  t.execucoes.push({ rodada: t.rodadas_correcao, job_id: job_id || null, inicio: agora(), tipo: correcao ? 'correcao' : 'implementacao' });
  gravar(d);
  return pub(t);
}
async function tarefa_execucao_fim({ id, ok, cancelado, erro, resumo, arquivos, testes, alteracoes, riscos } = {}) {
  const d = ler(), t = achar(d, id);
  if (!['EXECUTING', 'CORRECTING'].includes(t.estado)) return pub(t);   // já registrado
  const ex = t.execucoes[t.execucoes.length - 1] || {};
  Object.assign(ex, { fim: agora(), ok: !!ok, cancelado: !!cancelado || undefined, erro: erro ? String(erro).slice(0, 600) : undefined, resumo: String(resumo || '').slice(0, 1500),
    arquivos: (arquivos || []).slice(0, 100), alteracoes: String(alteracoes || '').slice(0, 300), riscos: (riscos || []).slice(0, 10),
    testes: testes ? { ok: testes.ok === true, comando: testes.comando, resumo: String(testes.resumo || testes.erro || '').slice(0, 1500), saida: String(testes.saida || testes.stdout || '').slice(-3000) } : null });
  if (cancelado) { if (t.estado === 'EXECUTING') mudar(t, 'PROMPT_READY', 'execução cancelada'); else { t.rodadas_correcao = Math.max(0, t.rodadas_correcao - 1); mudar(t, 'CORRECTION_REQUIRED', 'correção cancelada'); } }
  else if (!ok) mudar(t, 'FAILED', 'o Claude Code falhou: ' + String(erro || '').slice(0, 200));
  else mudar(t, 'WAITING_AUDIT', t.estado === 'CORRECTING' ? 'correção concluída' : 'implementação concluída');
  if (t.estado === 'FAILED') t.relatorio = montarRelatorio(t);
  gravar(d);
  return pub(t);
}

/* ---------------- ETAPA 3: pacote de auditoria ---------------- */
const DEPS = /(^|\/)(package(-lock)?\.json|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|Pipfile(\.lock)?|composer\.(json|lock)|go\.(mod|sum)|Cargo\.(toml|lock)|Gemfile(\.lock)?|pom\.xml|build\.gradle(\.kts)?|.*\.csproj)$/i;
const LIMITE_PACOTE = 45000;
// junta o diff por arquivo: código primeiro (menores antes), documentação por último e resumida; o que não couber fica listado
const DOC = /\.(md|txt|rst|adoc)$|(^|\/)(LICENSE|CHANGELOG)[^/]*$/i;
const POR_PARTE = 36000, MAX_PARTES = 6;
function blocosDiff(diff) {
  const bl = String(diff || '').split(/(?=^diff --git |^--- arquivo novo: )/m).filter(b => b.trim()).map(b => {
    const mm = b.match(/^diff --git a\/(\S+)|^--- arquivo novo: (.+)$/m); const nome = mm ? (mm[1] || mm[2] || '').trim() : '?';
    const doc = DOC.test(nome); let txt = b;
    if (doc) { const l = b.split('\n'); if (l.length > 45) txt = l.slice(0, 45).join('\n') + `\n[… ${l.length - 45} linhas de documentação omitidas]\n`; }
    return { nome, doc, txt, inteiro: txt === b };
  });
  return bl.sort((a, b) => (a.doc - b.doc) || (/readme/i.test(a.nome) - /readme/i.test(b.nome)) || (a.txt.length - b.txt.length));
}
// várias mensagens: cada arquivo inteiro (um arquivo enorme vai em pedaços numerados); até MAX_PARTES
function partesDiff(diff, por = POR_PARTE) {
  const pedacos = [];
  for (const b of blocosDiff(diff)) {
    if (b.txt.length <= por) { pedacos.push(b); continue; }
    const grupos = []; let g = '';   // corta só entre linhas
    for (const l of b.txt.split('\n')) { if (g.length + l.length + 1 > por - 300 && g) { grupos.push(g); g = ''; } g += l + '\n'; }
    if (g) grupos.push(g);
    grupos.forEach((x, k) => pedacos.push({ nome: b.nome, txt: (k ? `[${b.nome} — continuação, pedaço ${k + 1} de ${grupos.length}]\n` : '') + x + (k < grupos.length - 1 ? `[${b.nome} — continua no próximo pedaço]\n` : '') }));
  }
  const partes = [], fora = []; let cur = '';
  for (const p of pedacos) {
    if (cur.length + p.txt.length > por && cur) { partes.push(cur); cur = ''; }
    if (partes.length >= MAX_PARTES) { if (!fora.includes(p.nome)) fora.push(p.nome); continue; }
    cur += p.txt;
  }
  if (cur && partes.length < MAX_PARTES) partes.push(cur);
  return { partes: partes.length ? partes : ['(sem diferenças)'], fora };
}
function montarDiff(diff, limite) {
  const blocos = String(diff || '').split(/(?=^diff --git |^--- arquivo novo: )/m).filter(b => b.trim()).map(b => {
    const mm = b.match(/^diff --git a\/(\S+)|^--- arquivo novo: (.+)$/m); const nome = mm ? (mm[1] || mm[2] || '').trim() : '?';
    const doc = DOC.test(nome); let txt = b;
    if (doc) { const l = b.split('\n'); if (l.length > 45) txt = l.slice(0, 45).join('\n') + `\n[… ${l.length - 45} linhas de documentação omitidas]\n`; }
    return { nome, doc, txt, inteiro: txt === b };
  });
  blocos.sort((a, b) => (a.doc - b.doc) || (/readme/i.test(a.nome) - /readme/i.test(b.nome)) || (a.txt.length - b.txt.length));
  let usado = 0; const sai = [], fora = [], parciais = [];
  for (const b of blocos) {
    if (usado + b.txt.length <= limite) { sai.push(b.txt); usado += b.txt.length; if (!b.inteiro) parciais.push(b.nome + ' (documentação resumida)'); continue; }
    const sobra = limite - usado;
    if (sobra > 2500 && !b.doc) { sai.push(b.txt.slice(0, sobra - 200) + '\n[… resto deste arquivo cortado para caber]\n'); usado = limite; parciais.push(b.nome); continue; }
    fora.push(b.nome);
  }
  return { texto: sai.join(''), fora, parciais };
}
// a NOVA roda os testes de novo antes da auditoria: o auditor recebe o resultado de AGORA, não o da execução antiga
async function tarefa_atualizar_testes({ id, testes } = {}) {
  const d = ler(), t = d.tarefas.find(x => x.id === id); if (!t) throw new Error('Tarefa não encontrada.');
  const ex = t.execucoes[t.execucoes.length - 1]; if (!ex || !testes) return pub(t);
  ex.testes = { ok: testes.ok === true, comando: testes.comando, resumo: String([testes.resumo || testes.erro, testes.passaram != null ? `${testes.passaram} passaram` : '', testes.falharam ? `${testes.falharam} falharam` : ''].filter(Boolean).join(' · ')).slice(0, 1500), saida: String(testes.saida || '').slice(-3000), quando: agora() };
  t.atualizado = agora(); gravar(d); return pub(t);
}
async function tarefa_pacote_auditoria({ id, para } = {}) {
  const d = ler(), t = achar(d, id);
  if (!['WAITING_AUDIT', 'AUDITING', 'RE_AUDITING'].includes(t.estado)) throw new Error('A auditoria vem depois que o Claude termina.');
  const ex = t.execucoes[t.execucoes.length - 1] || {};
  let dif = { resumo: '', diferencas: '' }; try { dif = await dev().TOOLS.git_diff({ pasta: t.pasta, limite: 400000, ...(t.base_diff ? { de: t.base_diff } : {}) }); } catch (e) { dif = { resumo: 'não consegui ler o diff: ' + e.message, diferencas: '' }; }
  const f = filtrarDiff(dif.diferencas);
  const sd = sanitizar(f.diff), sr = sanitizar(ex.resumo || ''), st = sanitizar(ex.testes ? ex.testes.saida : ''), so = sanitizar(t.objetivo), se = sanitizar(t.especificacao || '');
  const achados = juntarAchados(sd.achados, sr.achados, st.achados, so.achados, se.achados);
  const linhas = String(dif.resumo || '').split('\n').map(l => l.trim()).filter(Boolean);
  const novos = linhas.filter(l => /\|\s*novo/.test(l)).map(l => l.split('|')[0].trim());
  const modificados = linhas.filter(l => /\|/.test(l) && !/\|\s*novo/.test(l)).map(l => l.split('|')[0].trim());
  const deps = [...novos, ...modificados].filter(x => DEPS.test(x));
  const rodada = t.rodadas_correcao;
  const anteriores = rodada > 0 && t.auditorias.length ? t.auditorias[t.auditorias.length - 1].itens.filter(i => i.gravidade !== 'APROVADO') : [];
  const cab = [`# Auditoria independente — projeto ${t.projeto}${t.sistema_completo ? ' — SISTEMA COMPLETO (várias etapas)' : ''}${rodada ? ` (nova auditoria depois da correção ${rodada})` : ''}`, '',
    'Você é um AUDITOR independente. Analise só o que está abaixo. Aponte apenas problemas CONCRETOS (com arquivo, gravidade e solução); não invente problemas para encher o relatório. Diferencie o que você só LEU (análise estática) do que foi TESTADO de verdade (a NOVA rodou os testes do projeto no PC; o resultado está abaixo). Não diga que algo funciona só por ter lido o código.', '',
    '## Tarefa original', so.texto.length > 3000 ? cortar(so.texto, 3000) + '\n(o plano completo está no PLANO.md do projeto)' : so.texto, ...(se.texto ? ['', '## Especificação aprovada', cortar(se.texto, 5000)] : []), '',
    '## Escopo desta auditoria', t.sistema_completo ? 'Avalie o SISTEMA construído nas etapas listadas acima, como um todo (funcionamento, integração entre as etapas, segurança e testes). O diff é de tudo desde o começo da sequência. Etapas do plano que ainda não foram feitas não são problema.' : `Avalie SÓ o que foi pedido e feito NESTA execução${t.plano_inteiro ? ' (o texto acima é o plano do sistema inteiro; o Claude Code implementa uma etapa por vez — veja o resumo dele abaixo)' : ''}. Funcionalidades de etapas futuras não são problema desta entrega: no máximo cite como observação.`, '',
    '## O que o Claude Code disse que fez', sr.texto || '(sem resumo)', '',
    `## Arquivos criados (${novos.length})`, novos.length ? novos.map(x => '- ' + x).join('\n') : '- nenhum', '',
    `## Arquivos modificados (${modificados.length})`, modificados.length ? modificados.map(x => '- ' + x).join('\n') : '- nenhum', '',
    '## Dependências', deps.length ? deps.map(x => `- ${x} mudou: confira pacotes novos e vulnerabilidades conhecidas`).join('\n') : '- nenhum arquivo de dependências mudou', '',
    '## Testes executados pela NOVA (de verdade, no PC)', ex.testes ? `- Comando: ${ex.testes.comando || '?'}\n- Resultado: ${ex.testes.ok ? 'PASSARAM' : 'FALHARAM ou não rodaram'}\n- Resumo: ${ex.testes.resumo || '-'}${st.texto ? '\n- Final da saída:\n```\n' + cortar(st.texto, 2500) + '\n```' : ''}` : '- não foram rodados', '',
    '## Verificações locais da NOVA', (ex.riscos || []).length ? ex.riscos.map(r => `- [${r.nivel}] ${r.texto}`).join('\n') : '- nenhum ponto levantado', ...(Object.keys(achados).length ? [`- A NOVA tirou do material, por precaução, ${textoAchados(achados)} (aparecem como «REMOVIDO»). Avalie pelo contexto: senha/chave real fixa no código de produção é CRÍTICO; valor de exemplo (.env.example) ou de teste não é. Referências como \${VARIAVEL} não foram removidas.`] : []),
    ...(f.omitidos.length ? [`- Arquivos sensíveis fora do pacote (não foram enviados): ${f.omitidos.join(', ')}`] : []),
    ...(anteriores.length ? ['', '## Problemas apontados na auditoria anterior (confira se foram resolvidos)', ...anteriores.map(i => `- [${i.gravidade}] ${i.arquivo}: ${i.problema}`)] : []), '',
    '## O que investigar', '- Bugs e funcionamento: erros de lógica, funcionalidades incompletas, integração, interface, compatibilidade, regressões no que já existia.',
    '- Segurança: credenciais expostas, autenticação, autorização, acesso indevido a dados, banco de dados (injeção, consultas sem filtro), isolamento entre empresas/usuários quando houver, dados sensíveis, dependências vulneráveis.',
    '- Qualidade: duplicação, arquitetura, exceções mal tratadas, consultas ineficientes, desempenho, validação de entrada, manutenção futura.', ''];
  const formato = ['## Formato OBRIGATÓRIO da resposta (a NOVA lê automaticamente)', '=== AUDITORIA ===', 'ITEM | GRAVIDADE | ARQUIVO | PROBLEMA | SOLUÇÃO',
    '(uma linha por item; GRAVIDADE = CRÍTICO, ALTO, MÉDIO, BAIXO ou APROVADO; use APROVADO para o que você verificou e está certo)', 'TESTES: (o que foi realmente testado e o que você só analisou lendo)', 'CONCLUSÃO: APROVADO  ou  CONCLUSÃO: PRECISA DE CORREÇÕES', '=== FIM DA AUDITORIA ==='];
  let texto = cab.join('\n'); const resto = LIMITE_PACOTE - texto.length - formato.join('\n').length - 1200;
  // Codex CLI: roda DENTRO do projeto (só leitura), então recebe o diff inteiro e pode abrir qualquer arquivo e rodar os testes
  if (para === 'codex') {
    const cmdTeste = (ex.testes && ex.testes.comando) || '';
    texto += `\n## Você está DENTRO do projeto (Codex CLI, modo só leitura)\n- Você pode abrir qualquer arquivo do projeto: leia os arquivos COMPLETOS que importam (não só o diff), inclusive os testes.\n- Para ver as mudanças: ${t.base_diff ? `git diff ${t.base_diff}` : 'git diff HEAD e git status'}.\n- Rode os testes você mesmo se conseguir${cmdTeste ? ` (a NOVA usou: ${cmdTeste})` : ''}. A pasta é só leitura: se precisar, use PYTHONDONTWRITEBYTECODE=1 e "-p no:cacheprovider" no pytest. Diga claramente o que rodou de verdade e o resultado.\n- NÃO altere nenhum arquivo. Não acesse a internet.\n- Não abra .env nem arquivos de chaves/credenciais.\n` +
      `\n## Diferenças do código (git diff completo)\n\`\`\`diff\n${sd.texto.length > 300000 ? sd.texto.slice(0, 300000) + '\n[… muito grande: veja o resto com git diff]' : (sd.texto || '(sem diferenças)')}\n\`\`\`\n\n${formato.join('\n')}\nResponda SÓ com o bloco === AUDITORIA === … === FIM DA AUDITORIA ===.`;
    mudar(t, rodada > 0 ? 'RE_AUDITING' : 'AUDITING', 'auditoria automática pelo Codex');
    t.pacote = { quando: agora(), tamanho: texto.length, via: 'codex', achados, omitidos: f.omitidos }; gravar(d);
    return { texto, tamanho: texto.length, via: 'codex', tarefa: pub(t) };
  }
  // não cabe numa mensagem só: divide em partes (o ChatGPT recebe TODO o código, sem cortar o arquivo mais importante)
  if (sd.texto.length > resto) {
    const pd = partesDiff(sd.texto, POR_PARTE), N = pd.partes.length;
    const partes = pd.partes.map((d, i) => {
      const ult = i === N - 1, topo = i === 0 ? texto + `\n## ATENÇÃO: este pacote veio em ${N} PARTES (o código não cabe numa mensagem). NÃO responda ainda: depois desta parte, diga só "recebido, aguardando a parte 2".\n`
        : `# Auditoria do projeto ${t.projeto} — PARTE ${i + 1} de ${N} (continuação do diff)\n${ult ? '' : `Não responda ainda: diga só "recebido, aguardando a parte ${i + 2}".\n`}`;
      return topo + `\n## Diferenças do código — parte ${i + 1} de ${N} (código e testes primeiro, documentação resumida no fim)\n\`\`\`diff\n${d}\n\`\`\`\n` +
        (ult ? (pd.fora.length ? `\n## Arquivos que NÃO couberam nem nas partes (não foram vistos)\n${pd.fora.map(x => '- ' + x).join('\n')}\n` : '') + `\nAgora você recebeu as ${N} partes: audite TUDO junto e responda.\n\n${formato.join('\n')}` : '');
    });
    mudar(t, rodada > 0 ? 'RE_AUDITING' : 'AUDITING', `pacote de auditoria preparado (${N} partes)`);
    t.pacote = { quando: agora(), tamanho: partes.reduce((a, x) => a + x.length, 0), partes: N, cortado: pd.fora.length > 0, achados, omitidos: f.omitidos };
    gravar(d);
    return { texto: partes[0], partes, tamanho: t.pacote.tamanho, cortado: pd.fora.length > 0 || undefined, removidos: achados, omitidos: f.omitidos, aviso_sensivel: Object.keys(achados).length || f.omitidos.length ? `Tirei ${[textoAchados(achados), f.omitidos.length ? f.omitidos.length + ' arquivo(s) sensível(is)' : ''].filter(Boolean).join(' e ')}. Confira antes de colar.` : undefined, tarefa: pub(t) };
  }
  const m = montarDiff(sd.texto, resto), cortado = m.fora.length > 0 || m.parciais.length > 0;
  texto += `\n## Diferenças do código (git diff — código primeiro, documentação resumida no fim${cortado ? '; NEM TUDO COUBE: veja a lista abaixo e diga que essa parte não foi vista' : ''})\n\`\`\`diff\n${m.texto || '(sem diferenças)'}\n\`\`\`\n` +
    (m.parciais.length ? `\n## Arquivos mostrados só em parte\n${m.parciais.map(x => '- ' + x).join('\n')}\n` : '') +
    (m.fora.length ? `\n## Arquivos que NÃO couberam (não foram vistos — não aprove nem reprove o que não viu)\n${m.fora.map(x => '- ' + x).join('\n')}\n` : '') + `\n${formato.join('\n')}`;
  mudar(t, rodada > 0 ? 'RE_AUDITING' : 'AUDITING', 'pacote de auditoria preparado');
  t.pacote = { quando: agora(), tamanho: texto.length, cortado, achados, omitidos: f.omitidos };
  gravar(d);
  return { texto, tamanho: texto.length, cortado: cortado || undefined, removidos: achados, omitidos: f.omitidos, aviso_sensivel: Object.keys(achados).length || f.omitidos.length ? `Tirei ${[textoAchados(achados), f.omitidos.length ? f.omitidos.length + ' arquivo(s) sensível(is)' : ''].filter(Boolean).join(' e ')}. Confira antes de colar.` : undefined, tarefa: pub(t) };
}

/* ---------------- ETAPA 3b/4: importar a auditoria e montar a correção ---------------- */
const GRAV = [['CRÍTICO', /^cr[ií]tic|^critical/i], ['ALTO', /^alt[oa]|^high/i], ['MÉDIO', /^m[eé]di|^medium/i], ['BAIXO', /^baix|^low/i], ['APROVADO', /^aprovad|^ok$|^approved|^pass/i]];
const gravidade = g => (GRAV.find(([, re]) => re.test(String(g || '').trim().replace(/[*_`]/g, ''))) || [])[0];
function lerAuditoria(texto) {
  const bloco = blocoEntre(texto, 'AUDITORIA', 'FIM DA AUDITORIA') || String(texto || '');
  const itens = [];
  for (const l0 of bloco.split(/\r?\n/)) {
    const l = l0.trim().replace(/^[-*]\s*/, '');
    if (!l.includes('|')) continue;
    const c = l.replace(/^\|/, '').replace(/\|$/, '').split('|').map(x => x.trim().replace(/^\*\*|\*\*$/g, ''));
    let i = 0; if (/^item\b/i.test(c[0]) || /^\d+$/.test(c[0])) i = 1;
    const g = gravidade(c[i]); if (!g) continue;                          // cabeçalho, separador ou linha sem gravidade
    itens.push({ gravidade: g, arquivo: (c[i + 1] || '-').slice(0, 200), problema: (c[i + 2] || '').slice(0, 1500), solucao: (c.slice(i + 3).join(' | ') || '').slice(0, 1500) });
  }
  const conc = (bloco.match(/CONCLUS[AÃ]O\s*:\s*\**\s*([^\n]+)/i) || [])[1] || '';
  const testes = ((bloco.match(/TESTES\s*:\s*([^\n]+(?:\n(?!\s*(?:CONCLUS|ITEM|===))[^\n]+)*)/i) || [])[1] || '').trim().slice(0, 1500);
  const conclusao = /precisa|corre[cç]|reprovad|not approved|changes required/i.test(conc) ? 'PRECISA DE CORREÇÕES' : /aprovad|approved/i.test(conc) ? 'APROVADO' : '';
  return { itens, conclusao, testes };
}
async function tarefa_importar_auditoria({ id, texto, via } = {}) {
  const d = ler(), t = achar(d, id);
  if (!['AUDITING', 'RE_AUDITING', 'WAITING_AUDIT'].includes(t.estado)) throw new Error('Essa tarefa não está esperando auditoria.');
  const a = lerAuditoria(texto);
  if (!a.itens.length && !a.conclusao) throw new Error('Não reconheci o relatório. Peça ao ChatGPT para responder no formato "=== AUDITORIA === … ITEM | GRAVIDADE | ARQUIVO | PROBLEMA | SOLUÇÃO … CONCLUSÃO: …".');
  if (t.estado === 'WAITING_AUDIT') mudar(t, t.rodadas_correcao > 0 ? 'RE_AUDITING' : 'AUDITING', 'relatório colado sem pacote novo');
  const cont = g => a.itens.filter(i => i.gravidade === g).length;
  const resumo = { 'CRÍTICO': cont('CRÍTICO'), 'ALTO': cont('ALTO'), 'MÉDIO': cont('MÉDIO'), 'BAIXO': cont('BAIXO'), 'APROVADO': cont('APROVADO') };
  const problemas = resumo['CRÍTICO'] + resumo['ALTO'] + resumo['MÉDIO'];
  const conclusao = problemas ? 'PRECISA DE CORREÇÕES' : (a.conclusao || 'APROVADO');
  t.auditorias.push({ rodada: t.rodadas_correcao, quando: agora(), itens: a.itens, resumo, conclusao, testes: a.testes, texto: String(texto).slice(0, 30000), via: via === 'codex' ? 'codex' : 'chatgpt' });
  let proximo;
  if (resumo['CRÍTICO']) { mudar(t, 'SECURITY_BLOCKED', `${resumo['CRÍTICO']} problema(s) crítico(s)`); proximo = 'Há problema CRÍTICO (segurança ou perda de dados). A finalização normal está bloqueada: você decide se corrige, desfaz ou encerra.'; }
  else if (conclusao === 'PRECISA DE CORREÇÕES') { mudar(t, 'CORRECTION_REQUIRED', `${problemas} problema(s) para corrigir`); proximo = t.rodadas_correcao >= MAX_RODADAS ? `Já foram ${MAX_RODADAS} rodadas de correção: decida se finaliza com ressalvas ou abre uma nova tarefa.` : `Dá para mandar as correções ao Claude (rodada ${t.rodadas_correcao + 1} de ${MAX_RODADAS}).`; }
  else proximo = resumo['BAIXO'] ? 'Aprovado, com melhorias pequenas sugeridas. Pode finalizar.' : 'Aprovado. Pode finalizar.';
  gravar(d);
  return { tarefa: pub(t), resumo, conclusao, proximo, limite_atingido: t.rodadas_correcao >= MAX_RODADAS || undefined };
}
async function tarefa_prompt_correcao({ id, incluir_baixo = false } = {}) {
  const t = achar(ler(), id);
  if (!['CORRECTION_REQUIRED', 'SECURITY_BLOCKED'].includes(t.estado)) throw new Error('Não há correções pendentes nessa tarefa.');
  const au = t.auditorias[t.auditorias.length - 1];
  const itens = au.itens.filter(i => ['CRÍTICO', 'ALTO', 'MÉDIO'].includes(i.gravidade) || (incluir_baixo && i.gravidade === 'BAIXO'));
  if (!itens.length) throw new Error('A auditoria não apontou nada para corrigir.');
  const L = [`Correções apontadas na auditoria da tarefa "${t.titulo}" (rodada ${t.rodadas_correcao + 1} de ${MAX_RODADAS}).`, '',
    'Para cada item: confirme no código se o problema existe de verdade; se existir, corrija; se discordar, explique por quê no resumo. Não mexa em nada fora do que for preciso.', ''];
  itens.forEach((i, k) => L.push(`${k + 1}. [${i.gravidade}] ${i.arquivo}`, `   Problema: ${i.problema}`, `   Comportamento esperado / solução recomendada: ${i.solucao || '(defina a melhor solução)'}`, ''));
  L.push('Restrições:', ...REGRAS.map(r => '- ' + r), '', 'Depois rode os testes do projeto e diga exatamente o que passou e o que não foi possível testar.');
  return { prompt: L.join('\n'), itens: itens.length };
}
async function tarefa_finalizar({ id, sem_auditoria = false, decisao } = {}) {
  const d = ler(), t = achar(d, id);
  if (['COMPLETED', 'FAILED'].includes(t.estado)) return pub(t);
  if (t.estado === 'SECURITY_BLOCKED' && decisao !== 'encerrar_com_risco') throw new Error('Há problema CRÍTICO em aberto: confirme que quer encerrar mesmo assim (decisão do usuário).');
  if (t.estado === 'WAITING_AUDIT' && !sem_auditoria) throw new Error('Ainda não houve auditoria. Faça a auditoria ou finalize "sem auditoria".');
  if (['PLANNING', 'WAITING_CHATGPT', 'PROMPT_READY', 'EXECUTING', 'CORRECTING'].includes(t.estado)) throw new Error('A tarefa ainda não foi executada até o fim.');
  const au = t.auditorias[t.auditorias.length - 1];
  let status;
  if (t.estado === 'SECURITY_BLOCKED') status = 'INTERROMPIDO POR SEGURANÇA';
  else if (t.estado === 'WAITING_AUDIT') status = 'CONCLUÍDO COM RESSALVAS';
  else if (t.estado === 'CORRECTION_REQUIRED') status = 'PENDENTE DE CORREÇÃO';
  else status = au && au.resumo['BAIXO'] ? 'CONCLUÍDO COM RESSALVAS' : 'CONCLUÍDO';
  mudar(t, 'COMPLETED', status + (sem_auditoria ? ' (sem auditoria)' : ''));
  t.relatorio = montarRelatorio(t, status, sem_auditoria);
  gravar(d);
  // memória do projeto: histórico e problemas que ficaram (sem nada sensível)
  try {
    const mem = M().TOOLS.memoria_salvar;
    const ex = t.execucoes.filter(e => e.ok);
    await mem({ texto: sanitizar(`Tarefa "${t.titulo}" (${new Date().toLocaleDateString('pt-BR')}): ${status}. ${(ex[ex.length - 1] || {}).resumo || ''}`).texto.slice(0, 900), categoria: 'projeto', projeto: t.projeto, origem: { tipo: 'trabalho', ref: t.id } });
    for (const i of (t.relatorio.pendencias || []).slice(0, 5)) await mem({ texto: sanitizar(`Problema conhecido (${i.gravidade}) em ${i.arquivo}: ${i.problema}`).texto.slice(0, 600), categoria: 'problema_resolvido', projeto: t.projeto, status: 'hipotese', origem: { tipo: 'trabalho', ref: t.id, nota: 'pendência apontada na auditoria' } });
  } catch (_) {}
  return pub(t);
}
/* ---------------- SEQUÊNCIA: todas as etapas do plano, uma depois da outra, e UMA auditoria do sistema no fim ---------------- */
const ARVORE_VAZIA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';   // "antes do primeiro commit" no Git
async function tarefa_sequencia_inicio({ pasta } = {}) {
  const dir = tools().checkAllowed(pasta);
  const raiz = await dev().gitRoot(dir);
  if (!raiz) throw new Error('Para fazer as etapas em sequência o projeto precisa de Git: é ele que guarda cada etapa (commit local) e permite desfazer.');
  if (ler().tarefas.some(t => N(t.pasta) === N(dir) && ['EXECUTING', 'CORRECTING'].includes(t.estado))) throw new Error('Já tem uma tarefa com o Claude trabalhando nesse projeto.');
  const h = await dev().git(raiz, ['rev-parse', 'HEAD']);
  const st = (await dev().git(raiz, ['status', '--porcelain'])).out.trim();
  return { base: h.code === 0 && /^[0-9a-f]{7,40}$/.test(h.out.trim()) ? h.out.trim() : ARVORE_VAZIA, alteracoes_pendentes: st ? st.split('\n').length : 0 };
}
// fim da sequência: uma tarefa já "esperando auditoria", com o diff de TUDO desde o começo da sequência
async function tarefa_auditoria_sistema({ pasta, projeto, base, etapas = [], parada } = {}) {
  const dir = tools().checkAllowed(pasta);
  if (!/^[0-9a-f]{7,40}$/.test(String(base || ''))) throw new Error('Não sei de onde a sequência começou.');
  const l = (Array.isArray(etapas) ? etapas : []).slice(0, 40);
  if (!l.length) throw new Error('Nenhuma etapa foi concluída na sequência.');
  const faixa = l.length > 1 ? `etapas ${l[0].n} a ${l[l.length - 1].n}` : `etapa ${l[0].n}`;
  const d = ler(), ult = l[l.length - 1];
  const t = { id: 'T' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), projeto: String(projeto || path.basename(dir)).slice(0, 80), pasta: dir,
    titulo: `${String(projeto || path.basename(dir)).slice(0, 50)} — auditoria do sistema (${faixa})`,
    objetivo: `Auditoria do sistema construído em sequência (${faixa} do PLANO.md):\n${l.map(e => `- Etapa ${e.n}: ${String(e.titulo || '').slice(0, 120)}`).join('\n')}${parada ? `\n\nA sequência parou antes do fim: ${String(parada).slice(0, 300)}` : ''}`,
    estado: 'WAITING_AUDIT', historico: [{ de: null, para: 'WAITING_AUDIT', quando: agora(), nota: `sequência concluída (${faixa}); auditoria do sistema` }], criado: agora(), atualizado: agora(),
    rodadas_correcao: 0, auditorias: [], base_diff: base, sistema_completo: true,
    execucoes: [{ rodada: 0, tipo: 'implementacao', inicio: agora(), fim: agora(), ok: true, arquivos: [...new Set(l.flatMap(e => e.arquivos || []))].slice(0, 100),
      resumo: l.map(e => `Etapa ${e.n} (${String(e.titulo || '').slice(0, 80)}): ${String(e.resumo || 'concluída').slice(0, 400)}${e.testes ? ` [testes: ${e.testes}]` : ''}`).join('\n').slice(0, 3000),
      testes: ult.testes_obj || null, riscos: [] }] };
  d.tarefas.unshift(t); d.tarefas = d.tarefas.slice(0, 200); gravar(d);
  try { require('./ai-activity').registrar({ tipo: 'waiting_approval', origem: 'trabalho', projeto: t.projeto, provedor: 'chatgpt', descricao: `Missão "${t.titulo}": esperando você colar a auditoria do ChatGPT`, meta: { missao: 'missao:' + t.id } }); } catch (_) {}
  return pub(t);
}
function montarRelatorio(t, status, semAuditoria) {
  const exs = t.execucoes, au = t.auditorias[t.auditorias.length - 1];
  const arquivos = [...new Set(exs.flatMap(e => e.arquivos || []))];
  const ultT = [...exs].reverse().find(e => e.testes);
  const pend = au ? au.itens.filter(i => ['CRÍTICO', 'ALTO', 'MÉDIO', 'BAIXO'].includes(i.gravidade)) : [];
  return { status: status || (t.estado === 'FAILED' ? 'FALHOU' : t.estado), quando: agora(), objetivo: t.objetivo, resumo: (exs.filter(e => e.ok).map(e => e.resumo).filter(Boolean).pop() || ''),
    implementacao: exs.filter(e => e.tipo === 'implementacao').map(e => e.resumo).filter(Boolean), correcoes: exs.filter(e => e.tipo === 'correcao').map(e => ({ rodada: e.rodada, resumo: e.resumo, ok: e.ok })),
    arquivos, testes: ultT ? { ok: ultT.testes.ok, resumo: ultT.testes.resumo } : null,
    auditoria: au ? { rodadas: t.auditorias.length, conclusao: au.conclusao, resumo: au.resumo } : (semAuditoria ? { pulada: true } : null), pendencias: pend, rodadas_correcao: t.rodadas_correcao,
    branch: t.branch || undefined };
}

module.exports = { TOOLS: { tarefa_criar, tarefa_listar, tarefa_ver, tarefa_aberta, tarefa_cancelar, tarefa_contexto_planejamento, tarefa_importar_prompt, tarefa_definir_prompt, tarefa_pre_execucao, tarefa_branch,
  tarefa_execucao_inicio, tarefa_execucao_fim, tarefa_pacote_auditoria, tarefa_importar_auditoria, tarefa_prompt_correcao, tarefa_finalizar, tarefa_sequencia_inicio, tarefa_auditoria_sistema, tarefa_atualizar_testes },
  segredo, _t: { sanitizar, montarDiff, partesDiff, tituloDe, planoInteiro, filtrarDiff, proibido, lerAuditoria, blocoEntre, setArquivo: f => { ARQ = f; }, ESTADOS, PODE, MAX_RODADAS } };
