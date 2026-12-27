// O botão de microfone (robô e modo trabalho), o "sim" por voz, o Codex fazendo os pedidos soltos e a versão real do Claude.
const test = require('node:test'), assert = require('node:assert/strict');
const tools = require('../src/tools'), voz = require('../src/voz'), conf = require('../src/confirmar'), RT = require('../src/robo-tarefas'), robo = require('../src/robo');
tools.saveConfig = () => {};
const c = tools.getConfig(), b64 = Buffer.alloc(3000, 1).toString('base64');

test('microfone: devolve só o texto, ignora silêncio e o que o Whisper inventa, e explica os erros', async () => {
  const d = voz._t.dep, o = d.transcrever, T = voz.TOOLS.voz_transcrever; let visto;
  try {
    d.transcrever = async (b, nome, mime, dica) => { visto = { n: b.length, nome, mime, dica }; return { texto: '  abre o  Spotify ', seg: 2 }; };
    assert.deepEqual(await T({ b64, mime: 'audio/webm;codecs=opus' }), { texto: 'abre o Spotify', segundos: 2 }); assert.equal(visto.nome, 'fala.webm'); assert.equal(visto.mime, 'audio/webm'); assert.match(visto.dica, /Mercado Livre/);
    for (const r of [{ texto: 'Obrigado por assistir!' }, { texto: 'Legendas pela comunidade Amara.org' }, { texto: '' }, { texto: 'oi', silencio: true }, { texto: visto.dica }]) { d.transcrever = async () => r; assert.equal((await T({ b64 })).vazio, true, r.texto); }
    assert.equal((await T({ b64: 'AAAA' })).vazio, true); await assert.rejects(T({}), /nenhum áudio/); await assert.rejects(T({ b64: 'A'.repeat(17 * 1024 * 1024) }), /grande demais/);
    d.transcrever = async () => { throw new Error('Groq 429 rate limit'); }; await assert.rejects(T({ b64 }), /cota grátis de áudio/);
  } finally { d.transcrever = o; }
});

test('sim por voz: só vale para a pergunta da tela, e apagar, pagar ou publicar exigem o clique', async () => {
  const R = conf.TOOLS.robo_confirmar; let p = conf.pedir('Posso enviar a mensagem "oi" no WhatsApp?'), e = conf.estado(); assert.equal(e.clique, undefined);
  assert.equal((await R({ sim: true, voz: true })).ok, false, 'sem o número da pergunta não vale'); assert.equal((await R({ id: e.id + 1, sim: true, voz: true })).ok, false); assert.equal((await R({ id: e.id, sim: true, voz: true })).ok, true); assert.equal(await p, true);
  for (const t of ['Posso apagar a pasta Fotos?', 'Posso clicar em "Excluir"?', 'Posso clicar em "Publicar"?', 'Posso clicar em "Pagar"?', 'Posso apertar delete no Explorador?', 'Posso clicar em "Comprar agora"?']) {
    p = conf.pedir(t); e = conf.estado(); assert.equal(e.clique, true, t); assert.match((await R({ id: e.id, sim: true, voz: true })).erro, /clique/); assert.ok(conf.estado(), 'a pergunta continua na tela'); await R({ id: e.id, sim: false, voz: true }); assert.equal(await p, false);
  }
  p = conf.pedir('Posso apagar X?'); await R({ id: conf.estado().id, sim: true }); assert.equal(await p, true, 'com o clique funciona');
});

test('pedido solto: a Luna decide, a NOVA executa pela lista de sempre, e a IA grátis só entra com o sim dele', async t => {
  const d = RT._t.dep, o = { ...d }, g = {}; for (const k of ['roboMotor', 'roboLunaUso', 'roboLunaPorDia', 'roboGratisDia']) { g[k] = c[k]; delete c[k]; }
  const feitas = [], pediu = [], run = tools.runTool, fetch0 = global.fetch; let redes = 0; t.after(() => { Object.assign(d, o); tools.runTool = run; global.fetch = fetch0; for (const k in g) g[k] === undefined ? delete c[k] : c[k] = g[k]; });
  tools.runTool = async (n, a) => { if (n === 'memoria_listar') return { memorias: [] }; feitas.push([n, a]); return n === 'listar_lembretes' ? { itens: ['aluguel às 9h'] } : { ok: true }; }; global.fetch = async () => { redes++; throw new Error('rede'); };
  let resp = []; d.codex = async a => { pediu.push(a); const x = resp.shift(); return x === undefined ? { ok: false, motivo: 'limite' } : { ok: true, texto: typeof x === 'string' ? x : JSON.stringify(x) }; };
  assert.equal((await RT.TOOLS.pedido_estado()).uso.limite, 150);
  resp = [{ acoes: [{ nome: 'criar_lembrete', args: { texto: 'pagar o aluguel', em_minutos: 10 } }, { nome: 'apagar_tudo', args: {} }], resposta: 'Marquei para daqui a 10 minutos.' }];
  let r = await robo.TOOLS.robo_perguntar({ texto: 'me lembra daqui a pouco de pagar o aluguel' }); assert.equal(r.resposta, 'Marquei para daqui a 10 minutos.'); assert.deepEqual(feitas.map(x => x[0]), ['criar_lembrete'], 'ação fora da lista não passa'); assert.equal(pediu[0].modelo, 'gpt-6-luna'); assert.equal(redes, 0);
  // precisa ver o resultado: volta para ela com o que veio
  feitas.length = 0; pediu.length = 0; resp = [{ acoes: [{ nome: 'listar_lembretes', args: {} }], resposta: '' }, { acoes: [], resposta: 'Só o aluguel, às 9h.' }];
  r = await robo.TOOLS.robo_perguntar({ texto: 'o que eu tenho marcado por aí' }); assert.equal(r.resposta, 'Só o aluguel, às 9h.'); assert.match(pediu[1].prompt, /JÁ EXECUTADO[\s\S]*aluguel às 9h/);
  // a Luna errou o formato: a Terra corrige
  pediu.length = 0; resp = ['desculpe', { acoes: [], resposta: 'Oi!' }]; r = await robo.TOOLS.robo_perguntar({ texto: 'tudo certo contigo' }); assert.equal(r.resposta, 'Oi!'); assert.deepEqual(pediu.map(x => x.modelo), ['gpt-6-luna', 'gpt-6.1-terra']);
  // acabou o limite: pergunta; com "não", nada sai para a IA grátis
  const perg = []; d.perguntar = async x => { perg.push(x); return false; }; resp = []; r = await robo.TOOLS.robo_perguntar({ texto: 'me conta uma curiosidade' }); assert.match(perg[0], /limite da sua conta do Codex[\s\S]*IA grátis/); assert.match(r.resposta, /Não fiz/); assert.equal(redes, 0);
  c.roboLunaPorDia = 1; r = await robo.TOOLS.robo_perguntar({ texto: 'me conta uma curiosidade' }); assert.match(perg[1], /limite que você deixou/);
  // com "sim", vale o resto do dia
  d.perguntar = async x => { perg.push(x); return true; }; await robo.TOOLS.robo_perguntar({ texto: 'me conta outra curiosidade' }); await robo.TOOLS.robo_perguntar({ texto: 'e mais uma curiosidade' }); assert.equal(perg.length, 3, 'pergunta uma vez só');
  // do Telegram continua como era: ele não está no PC para responder
  delete c.roboGratisDia; pediu.length = 0; await robo.TOOLS.robo_perguntar({ texto: 'me conta uma curiosidade', origem: 'telegram' }); assert.equal(pediu.length, 0); assert.equal(perg.length, 3);
});

test('login do Claude Code vencido: explica em português, sem instrução para a IA, e o teste de versões não culpa o modelo', async t => {
  const C = require('../src/claude'), O = require('../src/oficina'), m = C._t.erroAmigavel('Failed to authenticate: this login reached its time limit and cannot be renewed. Run `claude auth login` to sign in again, or use `claude setup-token` and set CLAUDE_CODE_OAUTH_TOKEN');
  assert.match(m, /login do Claude Code neste PC venceu/); assert.doesNotMatch(m, /claude_login|Ofereça|limite de uso/); assert.match(C._t.erroAmigavel('Not logged in · Please run /login'), /não está logado/); assert.match(C._t.erroAmigavel("You've hit your usage limit"), /limite de uso/);
  const r = c.oficinaRecusados; t.after(() => { O._t.setDep({ AT: () => require('../src/agente-texto') }); c.oficinaRecusados = r; }); c.oficinaRecusados = []; O._t.setDep({ AT: () => ({ rodarClaudeTexto: async () => { throw new Error(m); } }) }); await assert.rejects(O.TOOLS.oficina_versoes(), /venceu/); assert.deepEqual(c.oficinaRecusados, []);
});
test('versão real do Claude: vem do Claude Code, aparece com nome e, se a conta não aceitar, usa a mais nova que ela tem', async t => {
  const C = require('../src/claude'), O = require('../src/oficina'), g = { v: c.claudeVersoes, r: c.oficinaRecusados }; delete c.claudeVersoes; delete c.oficinaRecusados; t.after(() => { c.claudeVersoes = g.v; c.oficinaRecusados = g.r; });
  const L = () => Object.fromEntries(O._t.motores().map(m => [m.id, m])), chat = C._chat || C._t, ini = m => ({ type: 'system', subtype: 'init', apiKeySource: 'none', model: m }), job = m => ({ modelo: m, passos: [], arquivos: [], conversa: [] });
  assert.deepEqual(['opus', 'sonnet', 'haiku', 'fable'].map(k => L()[k].nome), ['Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5', 'Fable 5.2']); assert.equal(L().opus.visto, null);
  chat.andamento(job('claude-opus-5-6'), ini('claude-opus-5-6-20261015')); assert.equal(L().opus.visto.nome, 'Opus 5.6'); assert.equal(L().opus.visto.outro, false);
  chat.andamento(job('claude-sonnet-5-6'), ini('claude-sonnet-5-5')); assert.deepEqual([L().sonnet.visto.nome, L().sonnet.visto.outro], ['Sonnet 5.5', true]);
  // recusado: passa para o apelido, e o nome mostra a versão que respondeu
  chat.andamento(job('claude-opus-5-6'), { type: 'result', is_error: true, result: "There's an issue with the selected model (claude-opus-5-6). It may not exist or you may not have access to it." });
  assert.equal(chat.modelo('claude-opus-5-6'), 'opus'); assert.equal(L().opus.modelo, 'opus'); assert.equal(L().opus.nome, 'Opus mais novo'); assert.equal(L().opus.recusado, false);
  chat.andamento(job('opus'), ini('claude-opus-5-5')); assert.equal(L().opus.nome, 'Opus 5.5');
  chat.andamento(job('claude-haiku-5-5'), { type: 'result', is_error: true, result: 'Usage limit reached' }); assert.equal(L().haiku.modelo, 'claude-haiku-5-5', 'limite não é recusa');
});
