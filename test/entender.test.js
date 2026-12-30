// A NOVA faz o que ele pediu, no programa que ele citou: casos reais do registro (Spotify que virou Google, WhatsApp que virou Bloco de Notas).
const test = require('node:test'), assert = require('node:assert/strict');
const tools = require('../src/tools'), RT = require('../src/robo-tarefas'), Z = require('../src/whatsapp-escrever'), robo = require('../src/robo'), T = RT._t, d = T.dep;
tools.saveConfig = () => {}; const c = tools.getConfig(); c.robo = { atalhos: [] };
const passos = t => { const e = T.entender(t); return [...e.passos.map(p => [p.acao, p.alvo, p.onde || p.texto_msg || ''].join('|')), ...(e.resto ? ['RESTO ' + e.resto] : [])]; };

test('entender: "o meu Spotify" é o Spotify, e tocar nunca vira pesquisa', () => {
  for (const [t, e] of [
    ['Abre o meu Spotify e toca uma playlist de rock.', ['tocar|uma playlist de rock|spotify']], ['Toca uma playlist de rock no meu Spotify.', ['tocar|uma playlist de rock|spotify']],
    ['Abre o meu Spotify.', ['programa|spotify|']], ['abre o meu youtube e coloca Racionais', ['tocar|Racionais|youtube']], ['abre o meu site', ['atalho|Meu site|']],
    ['abre o meu gmail e procura nota fiscal da peça', ['pesquisar|nota fiscal da peça|gmail']], ['abre meu whatsapp', ['programa|whatsapp|']],
    ['abre meu spotify e põe pra tocar uma playlist de rock', ['tocar|uma playlist de rock|spotify']], ['quero ouvir uma playlist de rock', ['tocar|uma playlist de rock|']], ['abre o Spotify, procura uma playlist de rock e dá play', ['tocar|uma playlist de rock|spotify']],
  ]) assert.deepEqual(passos(t), e, t);
});
test('entender: WhatsApp com pessoa e texto, do jeito que ele fala', () => {
  for (const [t, e] of [
    ['abre o whatsapp e digita uma mensagem para a Vó', ['mensagem|Vó|']], ['abre o meu whatsapp e escreve uma mensagem para a Vó', ['mensagem|Vó|']],
    ['Abre o WhatsApp e manda uma mensagem para a Vó dizendo que eu já estou indo e vou levar pão', ['mensagem|Vó|Eu já estou indo e vou levar pão']],
    ['escreve no zap para o João: chego às 8', ['mensagem|João|Chego às 8']], ['manda bom dia para a Marina Alves no WhatsApp', ['mensagem|Marina Alves|Bom dia']],
    ['avisa a Marina no WhatsApp que a peça chegou', ['mensagem|Marina|A peça chegou']], ['manda uma mensagem para o Pedro perguntando se ele vem hoje', ['mensagem|Pedro|Ele vem hoje?']],
    ['manda mensagem pra minha mãe pedindo para ela trazer o carregador', ['mensagem|mãe|Pode trazer o carregador?']],
    ['abre o whatsapp, procura a Vó e escreve oi vó', ['mensagem|Vó|Oi vó']], ['responde a Marina no zap', ['mensagem|Marina|']], ['manda uma mensagem para o grupo da família dizendo bom dia', ['mensagem|família|Bom dia']], ['abre o whatsapp e pesquisa relé no google', ['programa|whatsapp|', 'pesquisar|relé|google']],
    ['abre o whatsapp e abre a conversa da Marina', ['mensagem|Marina|']],
    ['abre o whatsapp e escreve uma mensagem para a Vó e depois abre o youtube', ['mensagem|Vó|', 'site|https://www.youtube.com|']],
  ]) assert.deepEqual(passos(t), e, t);
  // não é WhatsApp
  for (const t of ['manda um email para a Marina dizendo oi', 'escreve comprar pão', 'me manda uma mensagem amanhã às 9', 'manda uma mensagem no telegram para o João', 'cria uma nota para o Pedro', 'manda a impressora imprimir para o Pedro', 'faz uma lista para a Marina', 'fala que horas são', 'escreve um texto para o anúncio do iPhone', 'cria uma mensagem para os clientes avisando do feriado', 'manda um áudio para a Vó no whatsapp', 'manda a foto do cliente para o João no zap', 'escreve uma mensagem de aniversário para a Vó no whatsapp'])
    assert.ok(!passos(t).some(x => x.startsWith('mensagem')), t + ' → ' + passos(t));
});
test('entender: o plano da IA que troca o pedido por outra coisa não vale; a Terra refaz', async t => {
  const o = { ...d }, g = { m: c.roboMotor, l: c.roboLunaPorDia, u: c.roboLunaUso }; delete c.roboMotor; delete c.roboLunaPorDia; delete c.roboLunaUso; t.after(() => { Object.assign(d, o); delete d.pausa; T.zerar(); c.roboMotor = g.m; c.roboLunaPorDia = g.l; c.roboLunaUso = g.u; });
  const usou = [], feitas = [], P = x => JSON.stringify({ passos: x }); let resp = []; d.pausa = 0; d.conferir = () => ({ ...require('../src/robo-conferir'), antes: async () => null, anotar() {} }); d.central = () => ({ iniciar() {}, evento() {}, concluir() {} }); d.codex = async a => { usou.push(a.modelo); return { ok: true, texto: resp.shift() }; };
  d.robo = () => ({ ...robo, TOOLS: { ...robo.TOOLS, robo_executar: async ({ nome, args }) => { feitas.push([nome, args]); return nome === 'spotify_tocar' ? { tocando: 'Rock BR' } : nome === 'tarefa_autonoma' ? { iniciada: true } : nome === 'tarefa_status' ? { tarefa: null } : { aberto: 'x' }; } } });
  resp = [P([{ acao: 'programa', alvo: 'spotify' }, { acao: 'pesquisar', alvo: 'playlist de rock', onde: 'google' }]), P([{ acao: 'tocar', alvo: 'playlist de rock', onde: 'spotify' }])];
  RT.tentar('dá um jeito aí no Spotify, depois toca aquela playlist de rock pra gente'); await T.atual().promessa; assert.deepEqual(feitas.map(x => x[0]), ['spotify_tocar']); assert.deepEqual(usou, ['gpt-6-luna', 'gpt-6.1-terra']);
  assert.deepEqual(T.passosValidos({ passos: [{ acao: 'pesquisar', alvo: 'rock', onde: 'spotify' }] }).map(p => [p.acao, p.onde]), [['tocar', 'spotify']]);
  assert.deepEqual(T.passosValidos({ passos: [{ acao: 'mensagem', alvo: 'Chego às 8', onde: 'Vó' }, { acao: 'mensagem', alvo: 'x', onde: '' }] }).map(p => [p.alvo, p.texto_msg]), [['Vó', 'Chego às 8']]);
  // mexer dentro de um programa: a tarefa recebe a frase inteira
  feitas.length = 0; resp = [P([{ acao: 'pc', alvo: 'escrever comprar pão' }])]; RT.tentar('abre o excel e escreve comprar pão'); await T.atual().promessa;
  assert.match(feitas.find(x => x[0] === 'tarefa_autonoma')[1].objetivo, /escrever comprar pão[\s\S]*abre o excel[\s\S]*Já feito: Abrir Excel/);
});

/* ---------- a tela do WhatsApp, de mentira ---------- */
function tela(contatos, op = {}) {
  const e = { busca: '', conversa: op.conversa || '', caixa: '', clicou: [], digitou: [], aberto: op.aberto !== false }, r = (x, y, w, h) => ({ x, y, w, h });
  const ui = { ehWhats: require('../src/visao').whatsUI.ehWhats, janelas: async () => e.aberto ? [{ hwnd: 1, titulo: 'WhatsApp', programa: 'WhatsApp.Root' }] : [], focar: async () => {},
    ler: async () => { const L = contatos.filter(n => !e.busca || Z._t.limpo(n).includes(Z._t.limpo(e.busca)));
      return { janela: { hwnd: 1, titulo: e.fugiu ? 'Word' : 'WhatsApp', programa: e.fugiu ? 'WINWORD' : 'WhatsApp.Root', ret: r(0, 0, 1000, 700) },
        itens: [{ tipo: 'Edit', nome: 'Pesquisar ou começar uma nova conversa', valor: e.busca, ret: r(20, 60, 300, 36) }, ...(e.conversa ? [{ tipo: 'Edit', nome: 'Digite uma mensagem', valor: e.caixa || (e.conversa === 'Pedro' ? 'rascunho' : ''), ret: r(400, 650, 480, 36) }] : [])],
        rotulos: [...L.map((n, i) => ({ nome: n, ret: r(70, 120 + i * 70, 120, 20) })), ...(e.conversa ? [{ nome: e.conversa, ret: r(420, 20, 120, 20) }] : []), { nome: 'A Vó vem domingo?', ret: r(420, 300, 160, 20) }, { nome: 'Vó Maria mandou um áudio', ret: r(335, 340, 160, 20) }] }; },
    clicar: async (l, x) => { e.clicou.push(x.nome); if (!op.naoAbre) e.conversa = x.nome; }, escrever: async (l, x, t, o) => { e.digitou.push([x.nome.slice(0, 9), t, !!(o && o.limpar)]); if (o && o.limpar) e.busca = t; else e.caixa = t; } };
  return { ui, e };
}
const com = async (s, a) => { const o = { ...Z._t.dep }; Object.assign(Z._t.dep, { ui: () => s.ui, espera: async () => {}, tools: () => ({ getConfig: () => c, saveConfig() {}, runTool: async () => { s.e.aberto = true; return {}; } }) }); try { return await Z.escrever(a); } finally { Object.assign(Z._t.dep, o); } };
test('WhatsApp: acha, confere a conversa e só escreve; na dúvida pergunta e não toca em rascunho', async t => {
  t.after(() => delete c.whatsNomes); delete c.whatsNomes; const N = ['Família', 'Vó ❤️', 'Marina Alves', 'Marina Souza', 'Pedro', 'Ana Silva'];
  let s = tela(N, { aberto: false }); assert.deepEqual(await com(s, { contato: 'Vó', texto: 'Já vou' }), { nome: 'Vó ❤️', escrito: true, conferido: true }); assert.deepEqual(s.e.clicou, ['Vó ❤️']); assert.deepEqual(s.e.digitou, [['Pesquisar', 'Vó', true], ['Digite um', 'Já vou', false]]);
  s = tela(N, { conversa: 'Vó ❤️' }); await com(s, { contato: 'Vó', texto: 'oi' }); assert.equal(s.e.clicou.length, 0, 'a conversa já estava aberta');
  s = tela(N); assert.deepEqual(await com(s, { contato: 'Ana' }), { nome: 'Ana Silva', falta: true }); assert.equal(s.e.caixa, '');
  s = tela(N); await assert.rejects(com(s, { contato: 'Marina', texto: 'x' }), e => /Marina Alves, Marina Souza/.test(e.message) && e.pergunta === 'nome'); assert.equal(s.e.clicou.length, 0);
  s = tela(N); await assert.rejects(com(s, { contato: 'esposa', texto: 'x' }), /Como essa pessoa está salva/);
  s = tela(N); await assert.rejects(com(s, { contato: 'Pedro', texto: 'x' }), /rascunho/); assert.equal(s.e.caixa, '');
  s = tela(N, { naoAbre: true }); await assert.rejects(com(s, { contato: 'Vó', texto: 'x' }), /não tive certeza/); assert.equal(s.e.caixa, '');
  s = tela(N); s.e.fugiu = true; await assert.rejects(com(s, { contato: 'Vó', texto: 'x' }), /saiu da frente/);
  s = tela(N); assert.equal((await com(s, { contato: 'avó', texto: 'oi' })).nome, 'Vó ❤️', 'fala "avó", está salvo "Vó"'); assert.deepEqual(s.e.digitou.slice(0, 2).map(x => x[1]), ['avó', 'vó']);
  s = tela(['Vó', 'Vô']); assert.equal((await com(s, { contato: 'Vô', texto: 'oi' })).nome, 'Vô');
  // do jeito do WhatsApp do Windows: célula com o nome dentro da linha inteira, e a prévia da mensagem ao lado
  const linha = (n, m, y) => [{ tipo: 'DataItem', nome: `${n} ${m} 12:07`, valor: '', ret: { x: 20, y, w: 300, h: 64 } }, { tipo: 'DataItem', nome: n, valor: '', ret: { x: 70, y: y + 8, w: 120, h: 20 } }, { tipo: 'DataItem', nome: m, valor: '', ret: { x: 70, y: y + 34, w: 120, h: 20 } }];
  const L0 = { janela: { ret: { x: 0, y: 0, w: 1000, h: 700 } }, rotulos: [], itens: [{ tipo: 'Edit', nome: 'Pesquisar ou começar uma nova conversa', valor: '', ret: { x: 20, y: 60, w: 300, h: 36 } }, ...linha('Vania Mae', 'Que bom', 120), ...linha('Marina Alves', 'oi', 190), ...linha('Marina Souza', 'Vania saiu', 260)] }, quem = c => Z._t.achados(L0, c).map(x => x.nome);
  assert.deepEqual(quem('Vania Mae'), ['Vania Mae']); assert.deepEqual(quem('mãe'), ['Vania Mae']); assert.deepEqual(quem('Marina'), ['Marina Alves', 'Marina Souza']);
  // tela que não dá para ler: deixa o texto copiado e guarda um retrato SEM nomes nem mensagens
  s = tela(N); const l0 = s.ui.ler, fotos = []; s.ui.ler = async () => ({ ...(await l0()), itens: [{ tipo: 'Button', nome: 'Segredo da Marina', valor: '', ret: { x: 1, y: 1, w: 9, h: 9 } }], paginas: 0 }); Z._t.dep.gravar = d => fotos.push(d);
  await assert.rejects(com(s, { contato: 'Vó', texto: 'x' }), /texto copiado/); assert.equal(fotos[0].motivo, 'sem busca'); assert.doesNotMatch(JSON.stringify(fotos), /Marina|Segredo|domingo/); delete Z._t.dep.gravar;
  const w = require('../src/visao').whatsUI.ehWhats; assert.ok(w({ programa: 'msedge', titulo: '(3) WhatsApp - Pessoal - Edge' })); assert.ok(!w({ programa: 'WINWORD', titulo: 'conversa whatsapp.docx' }));
});
test('WhatsApp: faltou o texto ou o nome, ela pergunta, e a próxima fala é a resposta', async t => {
  const o = { ...d }, pediu = []; t.after(() => { Object.assign(d, o); delete d.pausa; T.zerar(); delete c.whatsNomes; }); d.pausa = 0; d.conferir = () => ({ ...require('../src/robo-conferir'), antes: async () => null, anotar() {} }); d.central = () => ({ iniciar() {}, evento() {}, concluir() {} }); d.zapLivre = () => true;
  d.zap = () => ({ ...Z, escrever: async a => { pediu.push([a.contato, a.texto]); if (a.contato === 'esposa' && !(c.whatsNomes || {}).esposa) throw Object.assign(new Error('Não achei'), { pergunta: 'nome' }); return a.texto ? { nome: a.contato, escrito: true } : { nome: a.contato, falta: true }; } });
  const diz = async x => { const r = RT.tentar(x); if (r && r.pedido) await T.atual().promessa; return r; };
  await diz('abre o whatsapp e digita uma mensagem para a Vó'); let e = (await RT.TOOLS.pedido_estado()).pedido; assert.equal(e.pergunta, 'mensagem'); assert.match(e.passos[0].detalhe, /O que eu escrevo/); assert.equal(e.passos[0].estado, 'feito');
  await diz('fala que eu chego às oito'); assert.deepEqual(pediu.at(-1), ['Vó', 'Eu chego às oito']); assert.match(T.atual().passos[0].detalhe, /aperte Enter/);
  await diz('manda uma mensagem para a minha esposa dizendo que vou atrasar'); assert.equal(T.atual().pergunta, 'nome'); await diz('está salva como Amor'); assert.equal(c.whatsNomes.esposa, 'Amor'); assert.deepEqual(pediu.at(-1), ['esposa', 'Vou atrasar']);
  await diz('escreve uma mensagem para a Vó'); assert.match((await diz('deixa pra lá')).resposta, /deixei como estava/); assert.equal(await diz('chego já'), null, 'depois de cancelar, a frase é um pedido comum');
  await diz('escreve uma mensagem para a Vó'); const n = pediu.length; d.robo = () => ({ ...robo, TOOLS: { ...robo.TOOLS, robo_executar: async () => ({}) } }); await diz('abre o gmail'); assert.equal(pediu.length, n, 'um pedido novo passa na frente');
});

/* ---------- 30/12/2026: erros achados nos registros da NOVA ---------- */
test('entender: abrir site no Chrome, clicar no primeiro link e o "pra mim" (frases reais)', () => {
  const v = f => { const e = T.entender(f); assert.equal(e.resto, '', f); return e.passos.map(p => [p.acao, p.alvo, !!p.chrome]); };
  const G = 'https://chatgpt.com';
  for (const [f, r] of [['Abre o chat GPT no Google Chrome.', [['site', G, true]]], ['entra no chatgpt pelo google', [['site', G, false]]], ['abre o claude no chrome', [['site', 'https://claude.ai', true]]], ['abre o mercado livre no google', [['site', 'https://www.mercadolivre.com.br', false]]],
    ['abre o google chrome', [['programa', 'google chrome', false]]], ['Eu estou com o Google Chrome aberto aqui, você consegue pesquisar chat GPT e clicar no primeiro link?', [['site', G, true]]],
    ['pesquisa oficina mecânica são roque e abre o primeiro resultado', [['primeiro', 'oficina mecânica são roque', false]]], ['pesquisa Queen no youtube e clica no primeiro', [['tocar', 'Queen', false]]],
    ['Toca uma playlist de Linkin Park pra mim?', [['tocar', 'uma playlist de Linkin Park', false]]], ['pesquisa oficina no google e abre o gmail', [['pesquisar', 'oficina', false], ['site', 'https://mail.google.com', false]]]]) assert.deepEqual(v(f), r, f);
  assert.ok(T.entender('abre o claude').resto, 'sem dizer navegador, pode ser o programa');
});
test('primeiro resultado: pula endereço suspeito e, sem resultado, não diz que clicou; correção da playlist toca de novo', async t => {
  const o = { ...d }; t.after(() => { Object.assign(d, o); delete d.pausa; T.zerar(); }); d.pausa = 0; d.conferir = () => ({ ...require('../src/robo-conferir'), antes: async () => null, anotar() {} }); d.central = () => ({ iniciar() {}, evento() {}, concluir() {} });
  const fez = []; let web = [{ url: 'https://ganhe-premio.top/x' }, { url: 'https://oficina.com.br/a' }];
  d.robo = () => ({ ...robo, TOOLS: { ...robo.TOOLS, robo_executar: async ({ nome, args }) => { fez.push([nome, args]); return nome === 'buscar_na_web' ? { resultados: web } : nome === 'spotify_tocar' ? (/no metal/.test(args.busca) ? { erro: 'Não achei uma playlist sua com o nome “no metal” no Spotify.' } : { tocando: 'Nu Metal' }) : {}; } } });
  RT.tentar('pesquisa oficina mecânica e abre o primeiro resultado'); await T.atual().promessa; assert.deepEqual(fez.at(-1), ['abrir_site', { url: 'https://oficina.com.br/a' }]); assert.equal(T.atual().passos[0].estado, 'feito');
  web = []; RT.tentar('pesquisa oficina mecânica e abre o primeiro resultado'); await T.atual().promessa; assert.equal(T.atual().passos[0].estado, 'falhou'); assert.match(T.atual().passos[0].detalhe, /Clique você/);
  assert.equal(T.corrige('É playlist de New Metal, NU.'), null, 'sem playlist que falhou, não é correção');
  RT.tentar('Toca a minha playlist de no metal no Spotify.'); await T.atual().promessa; assert.equal(T.atual().passos[0].estado, 'falhou');
  RT.tentar('É playlist de New Metal, NU.'); await T.atual().promessa; assert.deepEqual(fez.at(-1), ['spotify_tocar', { busca: 'minha playlist de New Metal' }]); assert.equal(T.atual().passos[0].estado, 'feito');
});
test('Spotify: nome mal ouvido acha a playlist dele; na dúvida não chuta', () => {
  const { maisParecida, parecidas } = require('../src/spotify')._t, L = ['Nu Metal', 'Rock BR', 'Treino'].map(name => ({ name })), n = q => maisParecida(L, q)?.name || '';
  assert.equal(n('no metal'), 'Nu Metal'); assert.equal(n('new metal'), 'Nu Metal'); for (const q of ['sertanejo', 'pagode', 'metal gospel']) assert.equal(n(q), '', q);
  assert.equal(maisParecida([{ name: 'Rock 80' }, { name: 'Rock 90' }], 'rock 70'), null, 'duas iguais de parecidas: não escolhe'); assert.equal(parecidas(L, 'rock')[0].pl.name, 'Rock BR');
});
