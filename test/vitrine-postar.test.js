const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const tools = require('../src/tools');
const V = require('../src/vitrine-postar');
const F = require('../public/vitrine-ficha');
const T = V.TOOLS, O = 'https://gsm-site.exemplo.workers.dev';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-postar-'));
const jpeg = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(60), Buffer.from([255, 217])]).toString('base64');
const item = { nome: 'Dell Inspiron 15', tipo: 'notebook', estado: 'Seminovo', preco: 2189.9, especificacoes: { Processador: 'Core i5', Inventado: 'x' } };
let srv, base, aberto = '', huds = [], catalogo = [];
test.before(async () => {
  fs.writeFileSync(path.join(dir, 'c.json'), '{}'); tools.loadConfig(path.join(dir, 'c.json'));
  V.setHooks({ abrir: u => { aberto = u; return 'Chrome'; }, hud: h => huds.push(h.texto), buscar: async () => ({ json: async () => catalogo }), intervalo: 1 });
  srv = http.createServer(V.ponte); await new Promise(r => srv.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${srv.address().port}/`;
});
test.after(() => srv.close());
const falar = async (corpo, origem = O) => { const r = await fetch(base, { method: 'POST', headers: { Origin: origem, 'Content-Type': 'text/plain' }, body: JSON.stringify(corpo) }); return { s: r.status, cors: r.headers.get('access-control-allow-origin'), j: await r.json().catch(() => null) }; };
const novo = async () => { await T.vitrine_site_postar({ item, fotos: [jpeg] }); return aberto.split('#nova=')[1]; };

test('Postar no site · endereço: só o painel da GSM, guardado sem texto puro e nunca devolvido', async () => {
  await assert.rejects(T.vitrine_site_postar({ item, fotos: [jpeg] }), /endereço do painel/);
  for (const u of ['x', 'http://gsm-site.exemplo.workers.dev/segredo-longo', 'https://outro.workers.dev/segredo-longo', 'https://gsm-site.exemplo.workers.dev.mau.com/segredo-longo', O + '/gestao', O]) await assert.rejects(T.vitrine_site_config({ endereco: u }));
  const r = await T.vitrine_site_config({ endereco: O + '/segredo-longo/' });
  assert.deepEqual(r, { configurado: true, site: 'gsm-site.exemplo.workers.dev' });
  assert.ok(!fs.readFileSync(path.join(dir, 'c.json'), 'utf8').includes('segredo-longo'));
});
test('Postar no site · dados: só os campos do site, sem publicar foto ou preço inválido', async () => {
  for (const ruim of [{ nome: ' ' }, { tipo: 'x' }, { estado: 'Quase novo' }, { preco: -1 }, { preco: 'abc' }]) await assert.rejects(T.vitrine_site_postar({ item: { ...item, ...ruim }, fotos: [jpeg] }));
  for (const fotos of [[], Array(7).fill(jpeg), ['data:image/png;base64,AAAA'], [jpeg.slice(0, -8)]]) await assert.rejects(T.vitrine_site_postar({ item, fotos }));
  const c = await novo();
  assert.match(aberto, /^https:\/\/gsm-site\.exemplo\.workers\.dev\/segredo-longo#nova=[a-f0-9]{48}$/);
  const { j } = await falar({ codigo: c, acao: 'pegar' });
  assert.equal(j.item.especificacoes.Processador, 'Core i5'); assert.equal(j.item.especificacoes.Garantia, ''); assert.ok(!('Inventado' in j.item.especificacoes)); assert.equal(j.fotos.length, 1);
});
test('Postar no site · ponte: outra origem, código errado, código antigo e pedido estranho são recusados', async () => {
  const velho = await novo(), c = await novo();
  const fora = await falar({ codigo: c, acao: 'pegar' }, 'https://mau.example'); assert.equal(fora.s, 403); assert.equal(fora.cors, null);
  assert.equal((await fetch(base, { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await falar({ codigo: velho, acao: 'pegar' })).s, 410);
  for (const codigo of [undefined, '', 'a', c + 'a', { length: 48 }]) assert.equal((await falar({ codigo, acao: 'pegar' })).s, 410);
  assert.equal((await falar({ codigo: c, acao: 'estado', estado: 'abrindo' })).s, 400);
  assert.equal((await falar({ codigo: c, acao: 'apagar' })).s, 400);
  assert.equal((await falar({ codigo: c, acao: 'pegar' })).cors, O);
});
test('Postar no site · nada é publicado antes do preenchimento e sem a sua ordem', async () => {
  const c = await novo(); huds = [];
  await falar({ codigo: c, acao: 'pegar' });
  await assert.rejects(T.vitrine_site_decidir({ acao: 'publicar' }), /terminar/);
  assert.match(V.falar('publica'), /Ainda estou preenchendo/);
  assert.equal((await falar({ codigo: c, acao: 'estado', estado: 'pronto', feito: 9, total: 9 })).j.comando, null);
  assert.equal(huds.length, 1);
  assert.equal((await falar({ codigo: c, acao: 'estado', estado: 'pronto' })).j.comando, null);
  for (const f of ['que horas são', 'para a música', 'publica a atualização da nova', 'cancela o alarme', 'pode', 'sim']) assert.equal(V.falar(f), null, f);
  assert.match(V.falar('Nova, pode publicar o anúncio no site.'), /Publicando Dell/);
  assert.equal((await falar({ codigo: c, acao: 'estado', estado: 'pronto' })).j.comando, 'publicar');
  assert.equal((await falar({ codigo: c, acao: 'estado', estado: 'publicando' })).j.comando, null);
  await assert.rejects(T.vitrine_site_postar({ item, fotos: [jpeg] }), /sendo enviado/);
  assert.equal((await falar({ codigo: c, acao: 'pegar' })).s, 409);
  catalogo = [{ nome: item.nome, preco: item.preco }];
  await falar({ codigo: c, acao: 'estado', estado: 'publicado' }); await new Promise(r => setTimeout(r, 30));
  const e = await T.vitrine_site_estado(); assert.equal(e.estado, 'publicado'); assert.equal(e.conferido, true);
  assert.equal((await falar({ codigo: c, acao: 'estado', estado: 'publicado' })).s, 410);
  assert.equal(V.falar('publica'), null);
});
test('Postar no site · se o anúncio não aparece na vitrine, a NOVA não diz que deu certo', async () => {
  for (const [lista, frase] of [[[], /não encontrei/], [[{ nome: item.nome, preco: 21.89 }], /preço diferente/]]) {
    catalogo = lista; const c = await novo(); await falar({ codigo: c, acao: 'pegar' });
    await falar({ codigo: c, acao: 'estado', estado: 'publicado' }); await new Promise(r => setTimeout(r, 60));
    const e = await T.vitrine_site_estado(); assert.equal(e.conferido, false); assert.match(e.mensagem, frase);
  }
});
test('Postar no site · ficha técnica encaixa só o que foi informado', () => {
  const r = F.site({ estado: 'Seminovo, muito conservado', garantia: '90 dias', destaques: ['Processador: Intel Core i5 de 8ª geração', 'Memória RAM: 16 GB DDR4', 'SSD: 512 GB', 'Cor: prata'] }, 'Notebook Dell\nBateria: dura 3 horas\nValor: 2.189,90');
  assert.equal(r.condicao, 'Seminovo'); assert.deepEqual(r.sobras, ['Cor: prata']);
  assert.deepEqual(Object.fromEntries(Object.entries(r.ficha).filter(x => x[1])), { Processador: 'Intel Core i5 de 8ª geração', 'Memória RAM': '16 GB DDR4', Armazenamento: 'SSD 512 GB', Bateria: 'dura 3 horas', Garantia: '90 dias' });
  assert.equal(F.site({ destaques: ['SSD 120 GB + HD 1 TB'] }).ficha.Armazenamento, 'SSD 120 GB + HD 1 TB');
  assert.equal(F.site({ especificacoes: { Tela: '15,6"' }, destaques: ['Tela: outra'] }).ficha.Tela, '15,6"');
  for (const [e, c] of [['usado', 'Usado'], ['Novo, lacrado', 'Novo'], ['semi-novo', 'Seminovo'], ['Recondicionado', 'Recondicionado'], ['', ''], ['bom estado', '']]) assert.equal(F.condicao ? F.condicao(e) : F.site({ estado: e }).condicao, c);
  assert.deepEqual(V.CAMPOS, F.CAMPOS); assert.deepEqual(V.CONDICOES, F.CONDICOES);
});

test('Status no celular · vai como arquivo para o Telegram só depois de conferido na vitrine, e uma vez', async () => {
  const enviados = []; let falha = null;
  V.setHooks({ telegram: async (...a) => { if (falha) throw falha; enviados.push(a); } });
  const rodar = async (final, lista) => {
    enviados.length = 0; catalogo = lista;
    await T.vitrine_site_postar({ item: { ...item, nome: 'Acer Aspire É1' }, fotos: [jpeg], status: jpeg });
    const c = aberto.split('#nova=')[1]; await falar({ codigo: c, acao: 'pegar' }); await falar({ codigo: c, acao: 'estado', estado: 'pronto' });
    assert.equal(enviados.length, 0); assert.equal((await T.vitrine_site_estado()).celular, 'esperando');
    await falar({ codigo: c, acao: 'estado', estado: final }); await falar({ codigo: c, acao: 'estado', estado: final });
    await new Promise(r => setTimeout(r, 60)); return T.vitrine_site_estado();
  };
  let e = await rodar('publicado', [{ nome: 'Acer Aspire É1', preco: item.preco }]);
  assert.equal(e.celular, 'enviado'); assert.equal(enviados.length, 1);
  const [buf, nome, tipo, legenda] = enviados[0];
  assert.ok(Buffer.isBuffer(buf)); assert.equal(nome, 'Status-Acer-Aspire-E1.jpg'); assert.equal(tipo, 'image/jpeg');
  assert.match(legenda, /Acer Aspire É1/); assert.match(legenda, /workers\.dev\/#vitrine/); assert.ok(!legenda.includes('segredo-longo')); assert.doesNotMatch(legenda, /^(🚨|⏱|📅)/u);
  e = await rodar('publicado', [{ nome: 'Acer Aspire É1', preco: 999 }]); assert.equal(enviados.length, 0); assert.equal(e.celular, 'nao_enviado');
  for (const f of ['rascunho', 'cancelado']) { e = await rodar(f, []); assert.equal(enviados.length, 0); assert.equal(e.celular, ''); }
  falha = new Error('Bad Request'); huds = [];
  e = await rodar('publicado', [{ nome: 'Acer Aspire É1', preco: item.preco }]);
  assert.equal(e.estado, 'publicado'); assert.equal(e.conferido, true); assert.equal(e.celular, 'falhou'); assert.ok(huds.some(h => /não chegou/.test(h)));
  await assert.rejects(T.vitrine_status_celular({ imagem: jpeg, nome: 'X' }), /Bad Request/); falha = null;
  await assert.rejects(T.vitrine_status_celular({ imagem: 'data:image/png;base64,AAAA', nome: 'X' })); await assert.rejects(T.vitrine_status_celular({ imagem: jpeg }));
  assert.deepEqual(await T.vitrine_status_celular({ imagem: jpeg, nome: 'X' }), { enviado: true, nome: 'X' });
});
test('Telegram · sendDocument manda o arquivo original, avisa quando não está conectado e repete só queda de rede', async () => {
  const tg = require('../src/telegram'), cfg = tools.getConfig(), real = global.fetch; let n = 0, corpo;
  delete cfg.telegram; await assert.rejects(tg.sendDocument(Buffer.from('a'), 'a.jpg', 'image/jpeg'), /não está conectado/);
  cfg.telegram = { token: '12345:' + 'x'.repeat(30), chatId: 77 };
  try {
    global.fetch = async (u, o) => { n++; if (n === 1) throw new TypeError('fetch failed'); corpo = o.body; assert.match(u, /\/sendDocument$/); return { json: async () => ({ ok: true, result: {} }) }; };
    await tg.sendDocument(Buffer.from('original'), 'Status.jpg', 'image/jpeg', 'oi');
    assert.equal(n, 2); assert.equal(corpo.get('chat_id'), '77'); assert.equal(corpo.get('caption'), 'oi'); assert.equal(corpo.get('document').name, 'Status.jpg'); assert.equal(await corpo.get('document').text(), 'original');
    n = 5; global.fetch = async () => { n++; return { json: async () => ({ ok: false, description: 'Forbidden' }) }; };
    await assert.rejects(tg.sendDocument(Buffer.from('a'), 'a.jpg', 'image/jpeg'), /Forbidden/); assert.equal(n, 6);
  } finally { global.fetch = real; delete cfg.telegram; }
});
