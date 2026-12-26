const test = require('node:test'); const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const tools = require('../src/tools'); tools.loadConfig(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nova-zp-')), 'config.json'));
const za = require('../src/zonaazul'), zp = require('../src/zona-perguntar'), tg = require('../src/telegram');
Object.assign(tools.TOOLS, za.TOOLS, zp.TOOLS);
const cfg = tools.getConfig(); let agora = 0; const real = Date.now;
const em = (dia, h, m = 0) => new Date(2026, 11, dia, h, m).getTime();      // 14/12/2026 é segunda
const vai = t => { agora = t; Date.now = () => agora; };
const tick = async t => { vai(t); await zp._t.tick(t); await za._t.ciclo(t); };
let msgs, edits, travada, login;
async function comeca(n = 2) {
  zp._t.zera(); delete cfg.zonaPergunta; delete cfg.zonaAzul; msgs = []; edits = []; travada = false; login = false;
  za.setHooks({ lerPortal: async () => login ? { precisaLogin: true } : { linhas: [] }, abrirPortal: () => {}, hud: null, telegram: null, notify: null, prepararEmissao: null });
  zp.setHooks({ travada: () => travada, telegram: { enviar: async (t, l) => { msgs.push({ t, l }); return msgs.length; }, editar: async (id, t, l) => edits.push({ id, t, l }) } }); zp.start(); zp.stop();
  vai(em(13, 8)); await za.TOOLS.zona_azul_carros({ adicionar: 'AAA1A11', apelido: 'Gol' }); if (n > 1) await za.TOOLS.zona_azul_carros({ adicionar: 'BBB2B22', apelido: 'Moto' });
}
const ligados = () => za._t.carros().filter(c => c.ativo).map(c => c.apelido);
const rotulos = l => l.flat().map(b => b.t);
test.after(() => { Date.now = real; zp.stop(); za.stop(); });

test('Zona azul · pergunta na hora certa, uma vez, com um botão por carro, e liga os dois', async () => {
  await comeca(); await tick(em(14, 9, 40)); assert.equal(msgs.length, 0, 'antes da hora não pergunta');
  await tick(em(14, 9, 45)); await tick(em(14, 9, 46)); assert.equal(msgs.length, 1);
  assert.match(msgs[0].t, /^🚗 Estacionou\?/, 'não começa com 🚨 ⏱ 📅, que fazem o celular tocar'); assert.deepEqual(rotulos(msgs[0].l), ['Os dois', 'Gol', 'Moto', 'Hoje não']);
  assert.ok(!/AAA|BBB/.test(JSON.stringify(msgs)), 'a placa não vai na mensagem nem no botão');
  assert.deepEqual(zp.estado().botoes.map(b => b.k), ['t', 'c0', 'c1', 'n']);
  const r = await zp.TOOLS.zona_azul_responder({ id: zp.estado().id, resposta: 't' }); assert.match(r.resposta, /De olho em Gol e Moto até 13:46/);
  assert.deepEqual(ligados(), ['Gol', 'Moto']); assert.equal(zp.estado(), null); assert.deepEqual(edits.at(-1).l, []);
  assert.equal((await zp.TOOLS.zona_azul_responder({ id: 'velha', resposta: 't' })).ok, false);
});
test('Zona azul · um carro só: o outro continua a um toque; "hoje não" cala o dia inteiro', async () => {
  await comeca(); await tick(em(14, 9, 50)); let id = zp.estado().id; await zp.TOOLS.zona_azul_responder({ id, resposta: 'c1' });
  assert.deepEqual(ligados(), ['Moto']); assert.deepEqual(zp.estado().botoes.map(b => b.r), ['Gol também']);
  await zp.TOOLS.zona_azul_responder({ id, resposta: 'c0' }); assert.deepEqual(ligados(), ['Gol', 'Moto']); assert.equal(zp.estado(), null);
  await comeca(); await tick(em(14, 9, 50)); await zp.TOOLS.zona_azul_responder({ id: zp.estado().id, resposta: 'n' });
  await tick(em(14, 13, 35)); assert.equal(msgs.length, 1); await tick(em(15, 9, 45)); assert.equal(msgs.length, 2, 'no dia seguinte volta');
});
test('Zona azul · sem resposta de manhã, pergunta de novo à tarde; domingo, travada, já estacionado e desligada não perguntam', async () => {
  await comeca(); await tick(em(14, 9, 45)); await tick(em(14, 12, 20)); assert.equal(zp.estado(), null, 'a pergunta da manhã sai da tela'); await tick(em(14, 13, 30)); assert.equal(msgs.length, 2); await tick(em(14, 15, 5)); await tick(em(14, 15, 6)); assert.equal(msgs.length, 2);
  await comeca(); await tick(em(13, 9, 45)); assert.equal(msgs.length, 0, 'domingo');
  await comeca(); travada = true; await tick(em(14, 9, 45)); assert.equal(msgs.length, 0); travada = false; await tick(em(14, 10, 20)); assert.equal(msgs.length, 1, 'destravou: pergunta');
  await comeca(); vai(em(14, 9, 20)); await za.TOOLS.zona_azul_estacionei({ carro: 'Gol' }); await tick(em(14, 9, 45)); assert.equal(msgs.length, 0);
  await comeca(); await zp.TOOLS.zona_azul_perguntas({ ligado: false }); await tick(em(14, 9, 45)); assert.equal(msgs.length, 0);
  await comeca(); await zp.TOOLS.zona_azul_perguntas({ telegram: false }); await tick(em(14, 9, 45)); assert.equal(msgs.length, 0); assert.ok(zp.estado());
  await comeca(); await zp.TOOLS.zona_azul_perguntas({ robo: false }); await tick(em(14, 9, 45)); assert.equal(msgs.length, 1); assert.equal(zp.estado(), null);
});
test('Zona azul · disse "estacionei" por conta própria: a pergunta sai da frente', async () => {
  await comeca(1); await tick(em(14, 9, 45)); assert.deepEqual(rotulos(msgs[0].l), ['Estacionei', 'Hoje não']); await za.TOOLS.zona_azul_estacionei({}); assert.equal(zp.estado(), null); assert.match(edits.at(-1).t, /De olho em Gol/);
  await comeca(); vai(em(14, 9, 0)); const r = await za.TOOLS.zona_azul_estacionei({ carro: 'estacionei os dois' }); assert.deepEqual(r.todos, ['Gol', 'Moto']); assert.deepEqual(ligados(), ['Gol', 'Moto']);
});
test('Zona azul · antes de acabar pergunta uma vez pelos dois carros; "ainda estão" renova sem desligar', async () => {
  await comeca(); vai(em(14, 9, 50)); await za.TOOLS.zona_azul_estacionei({ carro: 'Gol' }); vai(em(14, 9, 58)); await za.TOOLS.zona_azul_estacionei({ carro: 'Moto' });
  await tick(em(14, 13, 39)); assert.equal(msgs.length, 0); await tick(em(14, 13, 41)); assert.equal(msgs.length, 1); assert.match(msgs[0].t, /A vigia de Gol e Moto acaba às 13:50\. Ainda estão na vaga\?/);
  assert.deepEqual(rotulos(msgs[0].l), ['Os dois ainda estão', 'Só Gol', 'Só Moto', 'Já saí']);
  const r = await zp.TOOLS.zona_azul_responder({ id: zp.estado().id, resposta: 't' }); assert.match(r.resposta, /até 17:41/); assert.deepEqual(ligados(), ['Gol', 'Moto']);
  await tick(em(14, 17, 35)); await zp.TOOLS.zona_azul_responder({ id: zp.estado().id, resposta: 'c0' }); assert.deepEqual(ligados(), ['Gol'], 'só o Gol continua'); assert.equal(msgs.length, 2);
  await za.TOOLS.zona_azul_sai({});
});
test('Zona azul · sem resposta, continua mais 1 hora (até 2 vezes) e depois para', async () => {
  await comeca(1); vai(em(14, 9, 0)); await za.TOOLS.zona_azul_estacionei({}); for (let m = 12 * 60 + 40; m <= 13 * 60 + 5; m++) await tick(em(14, 0, m) + 30000);
  assert.deepEqual(ligados(), ['Gol'], 'passou das 13:00 e continua'); assert.match(edits.at(-1).t, /continuo de olho em Gol até 1[34]:\d\d/); assert.equal(msgs.length, 1, 'não manda outra mensagem: troca o texto da mesma');
  for (let m = 13 * 60 + 6; m <= 16 * 60; m++) await tick(em(14, 0, m) + 30000);
  assert.deepEqual(ligados(), [], 'sem resposta nenhuma, uma hora para'); assert.equal(zp.estado(), null); assert.equal(msgs.length, 1);
});
test('Zona azul · login do portal caído: explica e deixa tentar de novo; "já saí" desliga', async () => {
  await comeca(); await tick(em(14, 9, 45)); login = true; const id = zp.estado().id, r = await zp.TOOLS.zona_azul_responder({ id, resposta: 't' }); assert.match(r.resposta, /Não liguei Gol e Moto\. O login do portal caiu/); assert.equal(zp.estado().botoes.length, 4);
  login = false; await zp.TOOLS.zona_azul_responder({ id, resposta: 't' }); assert.deepEqual(ligados(), ['Gol', 'Moto']);
  await tick(em(14, 13, 40)); await zp.TOOLS.zona_azul_responder({ id: zp.estado().id, resposta: 'n' }); assert.deepEqual(ligados(), []);
});
test('Zona azul · aprende a hora pelos últimos dias, aceita hora fixa e volta para a automática', async () => {
  await comeca(1); assert.deepEqual([(await zp.TOOLS.zona_azul_perguntas()).hora, (await zp.TOOLS.zona_azul_perguntas()).hora_de], ['09:45', 'padrao']);
  for (const [d, h, m] of [[1, 10, 8], [2, 9, 59], [3, 9, 56], [4, 10, 33], [7, 10, 2], [7, 11, 40]]) { vai(em(d, h, m)); await za.TOOLS.zona_azul_estacionei({}); await za.TOOLS.zona_azul_sai({}); }
  let r = await zp.TOOLS.zona_azul_perguntas(); assert.deepEqual([r.hora, r.hora_de], ['09:55', 'aprendida'], 'meio dos dias, 5 min antes; a 2ª vez do dia não conta');
  r = await zp.TOOLS.zona_azul_perguntas({ hora: '10h' }); assert.deepEqual([r.hora, r.hora_de], ['10:00', 'fixa']); await assert.rejects(zp.TOOLS.zona_azul_perguntas({ hora: 'cedo' }), /horário/); await assert.rejects(zp.TOOLS.zona_azul_perguntas({ hora: '25:00' }), /horário/);
  assert.equal((await zp.TOOLS.zona_azul_perguntas({ hora: 'automática' })).hora_de, 'aprendida');
});
test('Zona azul · resposta escrita só vale se for clara; vigia vencida com a NOVA fechada não aparece ligada', async () => {
  await comeca(); assert.equal(await zp.porTexto('os dois'), null, 'sem pergunta, não é para cá'); await tick(em(14, 9, 45));
  for (const t of ['sim', 'não', 'qual a previsão do tempo?', 'quero os dois tênis']) assert.equal(await zp.porTexto(t), null, t);
  assert.match(await zp.porTexto('Moto'), /De olho em Moto/); assert.deepEqual(ligados(), ['Moto']);
  vai(em(15, 9, 30)); assert.equal(za._t.expirar(), 1); assert.deepEqual(ligados(), []);
});
test('Telegram · botão da zona azul vai para o módulo certo e os de foto continuam onde estavam', async () => {
  const f = global.fetch, idas = []; global.fetch = async (u, o) => { idas.push([String(u).split('/').pop(), JSON.parse(o.body)]); return { json: async () => ({ ok: true, result: { message_id: 7 } }) }; };
  const antes = cfg.telegram; cfg.telegram = { token: '12345:abcdefghijklmnopqrstuvwxyz', chatId: 5 };
  try {
    const vistos = []; tg.aoBotao('zt:', q => vistos.push(q.data)); await tg._t.handle({ callback_query: { id: '1', data: 'zt:abc:t', message: { message_id: 7, chat: { id: 5 } } } }); assert.deepEqual(vistos, ['zt:abc:t']);
    await tg._t.handle({ callback_query: { id: '2', data: 'zt:abc:t', message: { message_id: 7, chat: { id: 99 } } } }); assert.equal(vistos.length, 1, 'outro chat não aperta');
    assert.equal(await tg.enviarBotoes('oi', [[{ t: 'A', k: 'zt:1:t' }]]), 7); const m = idas.at(-1); assert.equal(m[0], 'sendMessage'); assert.deepEqual(m[1].reply_markup, { inline_keyboard: [[{ text: 'A', callback_data: 'zt:1:t' }]] });
    await tg.editarBotoes(7, 'pronto', []); assert.deepEqual(idas.at(-1)[1].reply_markup, { inline_keyboard: [] });
  } finally { global.fetch = f; if (antes) cfg.telegram = antes; else delete cfg.telegram; }
});
