// Os problemas achados simulando o uso: perder as configurações, repetir ação, datas por extenso, playlist, Vitrine, clima e escolha das ferramentas.
const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nova-sim-'));
const TMP = dir(), pub = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const seguro = require('../src/arquivo-seguro'), tools = require('../src/tools');
const cheia = { allowedRoots: ['C:/x'], notas: [{ texto: 'a' }], tarefas: [1, 2], zonaAzul: { carros: 2 } };
const novoTools = () => { const k = require.resolve('../src/tools'), a = require.cache[k]; delete require.cache[k]; const t = require('../src/tools'); require.cache[k] = a; return t; };   // uma NOVA recém-aberta
const presa = (f, vezes) => { const rd = fs.readFileSync; let n = 0; fs.readFileSync = (p, ...a) => { if (String(p) === f && n++ < vezes) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return rd(p, ...a); }; return () => { fs.readFileSync = rd; }; };
const le = f => JSON.parse(fs.readFileSync(f, 'utf8'));

test('Configurações · arquivo cortado (queda de luz) volta pela cópia e o estragado fica guardado', () => {
  const d = dir(), f = path.join(d, 'config.json'), t = novoTools(); fs.writeFileSync(f, JSON.stringify(cheia));
  const c = t.loadConfig(f); c.notas.push({ texto: 'b' }); t.saveConfig(); c.notas.push({ texto: 'c' }); t.saveConfig(); assert.equal(t.avisoConfig(), '');
  const inteiro = fs.readFileSync(f, 'utf8');
  for (const ruim of [inteiro.slice(0, 40), '', '\0'.repeat(200), 'null', '[]']) {
    fs.writeFileSync(f, ruim); const n = novoTools(), r = n.loadConfig(f);
    assert.deepEqual([r.tarefas, r.zonaAzul], [[1, 2], { carros: 2 }]); assert.ok(r.notas.length >= 2); assert.match(n.avisoConfig(), /cópia de segurança/); assert.deepEqual(le(f).tarefas, [1, 2]);
  }
  assert.ok(fs.readdirSync(d).some(x => /corrompido/.test(x)));
});
test('Configurações · arquivo preso por outro programa nunca é trocado por um vazio', async () => {
  const f = path.join(dir(), 'config.json'); fs.writeFileSync(f, JSON.stringify(cheia)); const antes = fs.readFileSync(f, 'utf8');
  let solta = presa(f, 2); let t = novoTools(); try { assert.deepEqual(t.loadConfig(f).tarefas, [1, 2]); } finally { solta(); }   // soltou logo: lê normal
  solta = presa(f, 1e9); t = novoTools(); let c;
  try { c = t.loadConfig(f); assert.match(t.avisoConfig(), /Nada foi apagado/); c.novidade = 1; t.saveConfig(); } finally { solta(); }
  assert.equal(fs.readFileSync(f, 'utf8'), antes, 'não gravou por cima');
  t.saveConfig(); assert.deepEqual([le(f).tarefas, le(f).novidade, c.zonaAzul], [[1, 2], 1, { carros: 2 }], 'quando solta, junta o que estava no arquivo com o que mudou');
});
test('Configurações · primeira vez cria o arquivo; sem cópia, avisa e guarda o estragado', () => {
  const d = dir(), f = path.join(d, 'config.json'); let t = novoTools(); t.loadConfig(f); assert.equal(t.avisoConfig(), ''); assert.ok(fs.existsSync(f));
  const g = path.join(dir(), 'config.json'); fs.writeFileSync(g, '{"tarefas":[1'); t = novoTools(); t.loadConfig(g); assert.match(t.avisoConfig(), /NOVA Backups/); assert.equal(fs.readFileSync(path.join(path.dirname(g), fs.readdirSync(path.dirname(g)).find(x => /corrompido/.test(x))), 'utf8'), '{"tarefas":[1');
});
test('Dados · leitura segura: cópia, primeira vez e arquivo preso', () => {
  const f = path.join(dir(), 'x.json'); assert.deepEqual(seguro.lerOu(f, { a: 0 }), { a: 0 });
  seguro.gravar(f, '{"a":1}'); seguro.gravar(f, '{"a":2}'); assert.deepEqual([le(f).a, le(f + '.bak').a, fs.existsSync(f + '.tmp')], [2, 1, false]);
  const solta = presa(f, 1e9); try { assert.throws(() => seguro.lerOu(f, {}, { vezes: 2, ms: 1 }), /Outro programa/); } finally { solta(); }
  fs.writeFileSync(f, '{"a":'); assert.equal(seguro.lerOu(f, {}).a, 1);
});

/* ---------- o robô e as IAs que caem no meio ---------- */
tools.loadConfig(path.join(TMP, 'config.json')); const cofre = require('../src/cofre'), robo = require('../src/robo');
const lembrete = { tool: 'criar_lembrete', args: { texto: 'pagar o aluguel', data_hora: '2030-01-02T09:00' } };
async function comIAs(seq, texto) {
  const guarda = { fetch: global.fetch, chave: cofre.chave, run: tools.runTool, agora: Date.now }, feitas = [], vistos = [];
  comIAs.t = (comIAs.t || guarda.agora()) + 10 * 60e3; Date.now = () => comIAs.t;   // cada caso começa com todas as IAs livres
  const motor0 = tools.getConfig().roboMotor; tools.getConfig().roboMotor = 'rapido';   // aqui o assunto é a IA grátis
  cofre.chave = n => n === 'groq' ? 'gsk_x' : n === 'gemini' ? 'AIza_x' : '';
  tools.runTool = async (n, a) => { if (n === 'memoria_listar') return { memorias: [] }; feitas.push([n, a]); return { ok: true, id: String(feitas.length) }; };
  global.fetch = async (u, o) => { const g = /generativelanguage/.test(u), x = seq.shift() || { s: 429 }; vistos.push(o.body);
    const j = x.tool ? (g ? { candidates: [{ content: { parts: [{ functionCall: { name: x.tool, args: x.args } }] } }] } : { choices: [{ message: { tool_calls: [{ id: 'c1', function: { name: x.tool, arguments: JSON.stringify(x.args) } }] } }] })
      : x.txt ? (g ? { candidates: [{ content: { parts: [{ text: x.txt }] } }] } : { choices: [{ message: { content: x.txt } }] }) : { error: {} };
    return { ok: !!(x.tool || x.txt), status: x.s || 200, headers: { get: () => null }, json: async () => j, text: async () => JSON.stringify(j) }; };
  try { return { r: await robo.TOOLS.robo_perguntar({ texto }), feitas, vistos }; } finally { tools.getConfig().roboMotor = motor0; global.fetch = guarda.fetch; cofre.chave = guarda.chave; tools.runTool = guarda.run; Date.now = guarda.agora; }
}
test('Robô · o limite da IA estoura depois da ação: a próxima vê o que já foi feito e não repete', async () => {
  let x = await comIAs([lembrete, { s: 429 }, lembrete, { txt: 'Pronto.' }], 'me lembra amanhã às 9 de pagar o aluguel');
  assert.equal(x.feitas.length, 1); assert.equal(x.r.resposta, 'Pronto.'); assert.match(x.vistos[2], /"role":"tool"/, 'o segundo modelo recebe o resultado do primeiro');
  x = await comIAs([lembrete, ...Array(9).fill({ s: 500 }).slice(0, 1), { s: 429 }, { s: 429 }, { ...lembrete, args: { ...lembrete.args, texto: 'Pagar aluguel' } }, { txt: 'Feito!' }], 'me lembra de pagar o aluguel 2');
  assert.equal(x.feitas.length, 1, 'nem com a reserva Gemini'); assert.ok(x.vistos.some(b => /NÃO repita/.test(b)));
});
test('Robô · todas caíram depois da ação: diz o que fez, sem "tenta de novo"; dois lembretes diferentes continuam valendo', async () => {
  let x = await comIAs([lembrete], 'me lembra de pagar o aluguel 3'); assert.equal(x.feitas.length, 1); assert.match(x.r.resposta, /^Já fiz: criar um lembrete \(pagar o aluguel\)/); assert.doesNotMatch(x.r.resposta, /tenta de novo/i);
  x = await comIAs([lembrete, { s: 429 }, { tool: 'criar_lembrete', args: { texto: 'ligar para a Marina', data_hora: '2030-01-02T10:00' } }, { txt: 'Os dois estão marcados.' }], 'me lembra do aluguel e de ligar para a Marina'); assert.equal(x.feitas.length, 2);
  x = await comIAs([{ tool: 'robo_volume', args: { acao: 'mais' } }, { tool: 'robo_volume', args: { acao: 'mais' } }, { txt: 'Aumentei.' }], 'sobe bastante aquilo'); assert.equal(x.feitas.length, 2, 'a mesma IA pode repetir de propósito');
  x = await comIAs([], 'me conta uma curiosidade'); assert.match(x.r.resposta, /limite/);
});

/* ---------- agenda ---------- */
test('Agenda · datas por extenso, "e meia", "daqui a" e repetição', () => {
  const { agendaFrase } = require('../public/agenda-frase'), f = t => { const x = agendaFrase(t, '2026-12-26'); return [x.titulo, x.data, x.hora, x.hora_fim, x.repetir].join('|'); };
  for (const [t, e] of [['prova 10 de janeiro às 9h', 'Prova|2027-01-10|09:00||'], ['consulta dia 10 de março às 14h', 'Consulta|2027-03-10|14:00||'], ['festa 1º de março', 'Festa|2027-03-01|||'], ['viagem 31 de dezembro 6h', 'Viagem|2026-12-31|06:00||'],
    ['prova 10 de março de 2028 8h', 'Prova|2028-03-10|08:00||'], ['reunião às 8 e meia', 'Reunião||08:30||'], ['reunião amanhã às oito e meia da noite', 'Reunião|2026-12-27|20:30||'], ['curso das 8 e meia às 10 e meia terça', 'Curso|2026-12-29|08:30|10:30|'],
    ['dentista daqui a 2 semanas às 15h', 'Dentista|2027-01-09|15:00||'], ['retorno daqui a um mês 9h', 'Retorno|2027-01-26|09:00||'], ['academia toda segunda às 7h', 'Academia|2026-12-28|07:00||semanal'], ['aluguel todo dia 5 às 9h', 'Aluguel|2027-01-05|09:00||mensal'], ['remédio todos os dias às 22h', 'Remédio|2026-12-26|22:00||diario'],
    ['comprar 10 de cada peça sexta 9h', 'Comprar 10 de cada peça|2027-01-01|09:00||'], ['trocar tela às 3 e pegar peça', 'Trocar tela e pegar peça||03:00||']]) assert.equal(f(t), e, t);
  assert.ok(agendaFrase('entregar até 15 de janeiro', '2026-12-26').prazo);
  for (const t of ['pagar 30 de fevereiro 9h', 'x dia 31/2 9h', 'x todo dia 40 9h']) assert.ok(agendaFrase(t, '2026-12-26').sem_dia, t); assert.ok(!agendaFrase('x 9h', '2026-12-26').sem_dia);
});

/* ---------- música, Vitrine, clima ---------- */
test('Spotify · "minha playlist de rock" é a playlist dele, mesmo pedida como música', async () => {
  const S = require('../src/spotify'), c = tools.getConfig(), g = global.fetch; c.spotify = { client_id: 'x', refresh: 'r', access: 'a', exp: Date.now() + 9e6 }; let tocou = '';
  global.fetch = async (u, o = {}) => { u = String(u); let j = {}; if (/me\/playlists/.test(u)) j = { items: [{ name: 'Rock do Gustavo', uri: 'spotify:playlist:DELE' }, { name: 'Nu metal', uri: 'spotify:playlist:NU' }] }; else if (/devices/.test(u)) j = { devices: [{ id: 'pc', is_active: true, name: 'PC' }] };
    else if (/search/.test(u)) j = { tracks: { items: [{ name: 'Faixa', uri: 'spotify:track:F', artists: [] }] }, playlists: { items: [{ name: 'De outro', uri: 'spotify:playlist:OUTRO' }] } }; else if (/player\/play/.test(u)) tocou = o.body; return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => JSON.stringify(j) }; };
  const toca = async a => { tocou = ''; await S.TOOLS.spotify_tocar(a); return (tocou.match(/spotify:\w+:\w+/) || [])[0]; };
  try {
    assert.equal(await toca({ busca: 'minha playlist de rock' }), 'spotify:playlist:DELE'); assert.equal(await toca({ o_que: 'musica', busca: 'abre o spotify e toca minha playlist de nu metal' }), 'spotify:playlist:NU'); assert.equal(await toca({ busca: 'a playlist nu metal' }), 'spotify:playlist:NU');
    assert.equal(await toca({ busca: 'AC/DC' }), 'spotify:track:F'); assert.equal(await toca({ busca: 'playlist de samba' }), 'spotify:playlist:OUTRO'); await assert.rejects(toca({ busca: 'minha playlist de samba' }), /Não achei uma playlist sua/);
  } finally { global.fetch = g; delete c.spotify; }
});
test('Spotify · acabou de abrir e ainda responde "Not found": espera e toca', async () => {
  const S = require('../src/spotify'), c = tools.getConfig(), g = global.fetch; c.spotify = { client_id: 'x', refresh: 'r', access: 'a', exp: Date.now() + 9e6 }; let n = 0;
  global.fetch = async (u, o = {}) => { u = String(u); let j = {}, st = 200; if (/me\/playlists/.test(u)) j = { items: [{ name: 'Nu metal', uri: 'spotify:playlist:NU' }] }; else if (/devices/.test(u)) j = { devices: [{ id: 'pc' + n, name: 'PC' }] }; else if (/player\/play/.test(u) && ++n === 1) { st = 404; j = { error: { status: 404, message: 'Not found.' } }; }
    else if (/player\/play/.test(u)) assert.match(u, /pc1/, 'procura o aparelho de novo'); return { ok: st < 400, status: st, headers: { get: () => null }, json: async () => j, text: async () => JSON.stringify(j) }; };
  try { const r = await S.TOOLS.spotify_tocar({ busca: 'a playlist de NU metal' }); assert.equal(r.tocando, 'Nu metal'); assert.equal(n, 2); } finally { global.fetch = g; delete c.spotify; }
});
test('Ao vivo · a frase inteira fica no registro, mesmo sem ser entendida; ideia não', async () => {
  const A = require('../src/audit'), o = A.registrar, L = []; A.registrar = (...a) => L.push(a);
  const F = require('../src/robo-tarefas').TOOLS.pedido_falando; try { await F({ fala: 'reg1', texto: 'e aquela coisa' }); assert.equal(L.length, 0, 'só no fim'); await F({ fala: 'reg1', texto: 'e aquela coisa de ontem', fim: true }); await F({ fala: 'reg1', texto: 'e aquela coisa de ontem', fim: true }); } finally { A.registrar = o; }
  assert.equal(L.length, 1); assert.equal(L[0][0], 'robo_ao_vivo'); assert.match(L[0][1].texto, /coisa de ontem/); assert.match(fs.readFileSync(path.join(__dirname, '../src/audit.js'), 'utf8'), /nome === 'robo_ao_vivo'\) && require/);
});
test('Vitrine e clima · reconhece o pedido e não confunde com outra coisa', () => {
  const P = require('../public/pedidos-simples'), E = require('../src/robo-tarefas')._t.entender;
  for (const t of ['abre a vitrine', 'Vitrine do sistema, para fazer anuncios', 'abrir vitrine gsm', 'cria um anúncio do notebook Dell i5', 'nova, abra a vitrine!']) assert.ok(P.vitrine(t), t);
  for (const t of ['a vitrine da padaria quebrou', 'quanto custa um anúncio no Google', 'publica o anúncio', 'abre o anúncio que fiz ontem']) assert.ok(!P.vitrine(t), t);
  assert.deepEqual(E('abre a vitrine e abre o gmail').passos.map(p => p.acao), ['tela', 'site']); assert.deepEqual(E('vitrine do sistema, para fazer anuncios').passos.map(p => p.acao), ['tela']);
  for (const t of ['como está o tempo?', 'vai chover amanhã?', 'qual o clima em Sorocaba', 'previsão para amanhã', 'temperatura em São Roque', 'tá frio hoje?', 'tempo amanhã', 'que tempo vai fazer amanhã', 'preciso de guarda-chuva?', 'tempo em Ubatuba']) assert.ok(P.clima(t), t);
  for (const t of ['qual a temperatura do processador?', 'qual a temperatura da minha placa de vídeo?', 'gastei muito tempo nisso', 'perdi tempo com esse cliente', 'clima da equipe está ruim', 'previsão de quando fica pronto?', 'qual o tempo de garantia', 'me dá um tempo', 'quanto tempo falta']) assert.ok(!P.clima(t), t);
});
test('Vitrine · o robô abre a janela da NOVA já nela', async () => {
  const ex = require('../src/extras'); Object.assign(tools.TOOLS, ex.TOOLS); let abriu = 0; ex.setHooks({ openUI: () => { abriu++; } }); await ex.TOOLS.ui_comandos();
  const r = await robo.TOOLS.robo_perguntar({ texto: 'abre a vitrine' }); assert.match(r.resposta, /Vitrine/); await new Promise(r => setTimeout(r, 300));
  assert.equal(abriu, 1); assert.deepEqual((await ex.TOOLS.ui_comandos()).comandos.map(c => c.cmd), ['vitrine']); assert.match(pub('nova-kobi.js'), /c\.cmd === 'vitrine'/);
  await robo.TOOLS.robo_executar({ nome: 'abrir_nova', args: {} }); assert.equal(abriu, 2); assert.equal((await ex.TOOLS.ui_comandos()).comandos.length, 0); ex.setHooks({ openUI: null });
});
test('Cérebro · o pedido do dia a dia leva a ferramenta certa para o Groq', () => {
  const el = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : el()), set: () => true, apply: () => el() });
  const src = fs.readdirSync(path.join(__dirname, '../public')).filter(f => /\.(js|html)$/.test(f)).map(pub).join('\n'), nomes = [...new Set([...src.matchAll(/name: ?'([a-z]+_[a-z_]+|cotacao|anotar)', ?description/g)].map(m => m[1]))];
  const w = { cfg: { groqKey: 'gsk_x' }, TOOL_DECLS: nomes.map(name => ({ name, description: '', parameters: { type: 'OBJECT', properties: {} } })), LOCAL_TOOLS: {}, addMsg: () => {}, saveCfg: () => {}, setInterval: () => 0, setTimeout: () => 0, clearTimeout: () => {}, console, URL, Date, document: el(), $: () => el(), localStorage: el(), addEventListener: () => {}, norm: s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), sysCall: async () => ({}), geminiWithFallback: async () => {}, buildSystemPrompt: () => '', processInput: async () => true };
  w.window = w; vm.createContext(w); vm.runInContext(pub('nova-groq.js'), w);
  const p = f => w.novaGroq._t.pickTools([{ role: 'user', parts: [{ text: f }] }]).map(t => t.function.name);
  for (const [f, n] of [['paguei 120 de luz', 'financa_lancar'], ['recebi 350 do cliente Marcos', 'financa_lancar'], ['cancela o dentista de terça', 'agenda_apagar'], ['quanto está o dólar?', 'cotacao'], ['apaga o arquivo teste.txt', 'enviar_para_lixeira'], ['qual a temperatura do processador?', 'notebook_saude'], ['vence a conta de luz dia 10', 'prazo_criar'], ['apaga esse gasto', 'financa_apagar']]) assert.ok(p(f).includes(n), f + ' → ' + n);
  for (const f of ['oi, tudo bem?', 'me explica o que é DNS']) for (const n of ['financa_lancar', 'agenda_apagar', 'enviar_para_lixeira']) assert.ok(!p(f).includes(n), f + ' não leva ' + n);
});
