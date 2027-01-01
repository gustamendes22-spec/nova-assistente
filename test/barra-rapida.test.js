// Barra rápida: acha programa, arquivo, tela e site sem IA, faz conta, cria lembrete, aprende o que ele mais usa; apagar pergunta antes.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-barra-')), tools = require('../src/tools'), B = require('../src/barra-rapida'), A = require('../src/aviso-robo'), T = B.TOOLS, X = B._t;
require('../src/pessoal-base').setBase(path.join(TMP, 'pessoal')); const c = { robo: { atalhos: [{ nome: 'Meu site', alvo: 'https://exemplo.com.br' }] }, lembretes: [], allowedRoots: [TMP] }; tools.getConfig = () => c; tools.saveConfig = () => {}; tools.knownFolders = () => Object.fromEntries(['home', 'desktop', 'documentos', 'downloads', 'imagens', 'musicas', 'videos'].map(k => [k, k === 'home' ? TMP : path.join(TMP, k)]));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const APPS = ['CorelDRAW 2024', 'Corel PHOTO-PAINT', 'Google Chrome', 'WhatsApp', 'Spotify', 'Excel', 'Bloco de Notas', 'Calculadora', 'Visual Studio Code'], abertos = []; tools._programasTeste(APPS.map(Name => ({ Name, AppID: Name })), a => abertos.push(a.Name));
const lem = async () => { const r = await tools.TOOLS.listar_lembretes(); return r.lembretes || r; };
const arq = (...p) => { const f = path.join(TMP, ...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); return f; };
for (const a of [['documentos', 'Contas de janeiro.xlsx'], ['documentos', 'Contrato do aluguel.pdf'], ['documentos', 'Artes', 'Banner promoção.cdr'], ['downloads', 'baixando.pdf.crdownload'], ['documentos', 'node_modules', 'contas', 'x.js'], ['documentos', '~$Contas.xlsx']]) arq(...a);
const acha = async t => (await T.barra_buscar({ texto: t })).itens, nomes = async t => (await acha(t)).map(i => i.nome), faz = async (t, n) => { const l = await acha(t), i = l.find(x => x.nome === n) || l.find(x => x.nome.startsWith(n)); assert.ok(i, n + ' em ' + l.map(x => x.nome)); return T.barra_fazer({ id: i.id }); };
test('Barra · conta com vírgula, milhar, porcentagem e parênteses; palavra não é conta', () => {
  for (const [q, r] of [['129,90 x 3', '389,70'], ['1.299,90/12', '108,325'], ['10+5*2', '20'], ['(10+5)*2', '30'], ['15% de 200', '30'], ['200 + 10%', '220'], ['200-10%', '180'], ['-5+8', '3'], ['0,1+0,2', '0,30'], ['1.000 x 2', '2.000'], ['R$ 50 x 4', '200'], ['10/4', '2,50']]) { const v = X.conta(q); assert.ok(v && (v === r || v.startsWith(r)), `${q} = ${v}, esperado ${r}`); }
  for (const q of ['corel', '10', '12/', '1/0', '1,2,3+1', 'x 3', '(1+2', '10 de maio', '']) assert.equal(X.conta(q), null, q);
});
test('Barra · lembrete com dia, hora ou daqui a pouco; sem isso, pede', () => {
  const a = new Date(2027, 0, 1, 12, 0); assert.deepEqual(X.lembrete('lembra de ligar para o João amanhã às 9h', a), { texto: 'Ligar para o João', data_hora: '2027-01-02T09:00:00', repetir: undefined, quando: 'amanhã às 09:00' });
  assert.equal(X.lembrete('me lembra de ver o forno em 20 minutos', a).em_minutos, 20); assert.equal(X.lembrete('lembra daqui a duas horas de sair', a).em_minutos, 120); assert.equal(X.lembrete('lembra daqui a 1 hora de sair', a).texto, 'Sair');
  assert.equal(X.lembrete('lembra de sair às 10h', a).data_hora, '2027-01-02T10:00:00', 'hora que já passou é amanhã'); assert.equal(X.lembrete('lembrete pagar a conta dia 10', a).data_hora, '2027-01-10T09:00:00'); assert.deepEqual(X.lembrete('lembra de comprar café', a), { texto: 'Comprar café', falta: true }); assert.equal(X.lembrete('lembranças da viagem', a), null); assert.match(X.lembrete('lembra de pagar todo dia 5', a).quando, /só desta vez/);
});
test('Barra · acha pelo começo, pelo meio, sem acento e pelas iniciais, e sempre oferece perguntar', async () => {
  await B.reler(0); let n = await nomes('cor'); assert.deepEqual(n.slice(0, 2).sort(), ['Corel PHOTO-PAINT', 'CorelDRAW 2024']); assert.equal(n.at(-1), 'Perguntar à NOVA: cor'); assert.equal((await nomes('promocao'))[0], 'Banner promoção.cdr'); assert.equal((await nomes('vsc'))[0], 'Visual Studio Code'); assert.equal((await nomes('abrir o spotify'))[0], 'Spotify');
  n = await nomes('contas'); assert.deepEqual(n.slice(0, 1), ['Contas de janeiro.xlsx']); assert.ok(!n.some(x => /~\$|x\.js/.test(x)), 'nem temporário nem node_modules'); assert.ok(!(await nomes('baixando')).some(x => /crdownload/.test(x))); assert.equal((await acha('exemplo.com.br'))[0].tipo, 'Abrir o site'); assert.ok((await nomes('meu site')).includes('Meu site')); assert.equal((await nomes('orcamento'))[0], 'Montar PC');
  const r = await T.barra_buscar({ texto: 'xyzw qualquer' }); assert.equal(r.itens.length, 1); assert.equal(r.titulo, 'Não achei no computador'); assert.equal(JSON.stringify(r).includes(TMP), false, 'o caminho não vai para a tela');
});
test('Barra · abre, aprende o mais usado e o que ele usa sobe', async () => {
  assert.equal((await T.barra_buscar({})).titulo, 'Para começar'); await faz('photo', 'Corel PHOTO'); await faz('photo', 'Corel PHOTO'); assert.deepEqual(abertos, ['Corel PHOTO-PAINT', 'Corel PHOTO-PAINT']); const r = await T.barra_buscar({}); assert.equal(r.titulo, 'O que você mais usa'); assert.equal(r.itens[0].nome, 'Corel PHOTO-PAINT'); assert.equal((await nomes('cor'))[0], 'Corel PHOTO-PAINT');
  await assert.rejects(T.barra_fazer({ id: 'b1' }), /já mudou/); await T.barra_esquecer(); assert.equal((await T.barra_buscar({})).titulo, 'Para começar');
});
test('Barra · conta copia, pergunta vai para o robô e lembrete desfaz', async () => {
  const cop = [], ped = []; B.setHooks({ copiar: t => cop.push(t), pedir: t => ped.push(t) }); A._t.zerar(); await faz('129,90 x 3', '389,70'); assert.deepEqual(cop, ['389,70']); assert.equal(A.estado().texto, 'Copiei 389,70'); await faz('que horas abre o correio', 'Perguntar'); assert.deepEqual(ped, ['que horas abre o correio']);
  await faz('lembra de ligar em 30 min', 'Ligar'); assert.equal((await lem()).length, 1); const e = A.estado(); assert.match(e.texto, /^Lembrete criado: Ligar/); assert.equal(e.botoes[0].r, 'Desfazer'); assert.match((await A.TOOLS.robo_recado_botao({ id: e.id, k: 0 })).resposta, /Tirei/); assert.equal((await lem()).length, 0);
  const f = await faz('lembra de comprar café', 'Comprar café'); assert.ok(f.fica); assert.match(f.aviso, /dia ou a hora/); assert.equal((await lem()).length, 0);
});
test('Barra · esvaziar a Lixeira só depois do clique, e o recado comum não tira a pergunta', async () => {
  A._t.zerar(); await faz('lixeira', 'Esvaziar a Lixeira'); let e = A.estado(); assert.ok(e.pergunta); assert.match(e.texto, /some de vez/); A.mostrar({ texto: 'Abri x' }); assert.equal(A.estado().id, e.id); assert.equal((await A.TOOLS.robo_recado_botao({ id: e.id, k: 1 })).resposta, 'Deixei como estava.'); assert.equal(A.estado().texto, 'Abri x'); assert.equal((await A.TOOLS.robo_recado_botao({ id: e.id, k: 0 })).ok, false, 'pergunta velha não vale');
});
test('Barra · atalho ocupado volta ao anterior; as telas são as do menu', async () => {
  let ocupado = false; B.setHooks({ atalho: () => !(ocupado && c.barraRapida.atalho === 'Alt+Space') }); assert.equal((await T.barra_config({})).atalho, 'Control+Space'); ocupado = true; await assert.rejects(T.barra_config({ atalho: 'Alt+Space' }), /já usa Alt \+ Espaço/); assert.equal(B.config().atalho, 'Control+Space'); ocupado = false; assert.equal((await T.barra_config({ atalho: 'Alt+Space' })).atalho, 'Alt+Space'); assert.equal((await T.barra_config({ ligada: false })).ligada, false); await assert.rejects(T.barra_config({ atalho: 'F5' }), /Não conheço/);
  const m = fs.readFileSync(path.join(__dirname, '../public/nova-cavalo.js'), 'utf8'); for (const [id] of B.TELAS) assert.ok(new RegExp(`\\['?${id}'?, ?'`).test(m), id + ' não está no menu');
});
