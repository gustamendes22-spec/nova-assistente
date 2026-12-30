// O robô confere o que fez: "Feito" só quando apareceu; na dúvida não acusa; e "não era isso" refaz de outro jeito.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-conf-')), B = require('../src/pessoal-base'), tools = require('../src/tools'), V = require('../src/robo-conferir'), RT = require('../src/robo-tarefas'), T = RT._t, robo = require('../src/robo');
B.setBase(path.join(TMP, 'pessoal')); require('../src/audit').setDir?.(path.join(TMP, 'aud')); const c = { robo: { atalhos: [] }, spotify: { refresh: 'x' } }; tools.getConfig = () => c; tools.saveConfig = () => {};
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
let L = [], rel = 0; const W = (hwnd, programa, titulo) => ({ hwnd, programa, titulo }); Object.assign(V._t.dep, { janelas: async () => { if (!L) throw Error('sem Windows'); return L.map(x => ({ ...x })); }, espera: async ms => { rel += ms; }, agora: () => 1.8e12 + rel, tocando: async () => ({ conectado: false }) });
const CG = { url: 'https://chatgpt.com', nome: 'chatgpt' };
test('conferir · página que apareceu, guia vazia, dúvida e janela protegida', async () => {
  const A = [W(1, 'chrome', 'GSM - Google Chrome')]; L = [W(1, 'chrome', 'ChatGPT - Google Chrome')]; assert.equal(await V.site(CG, A), 'sim'); L = [W(2, 'chrome', 'Nova guia - Google Chrome')]; assert.equal(await V.site(CG, []), 'nada', 'foi o caso de 30/12'); L = []; assert.equal(await V.site(CG, []), 'nada');
  L = A; assert.equal(await V.site(CG, A), '', 'navegador aberto em outra página: não acusa'); L = [W(1, 'chrome', 'Entrar - Google Chrome')]; assert.equal(await V.site(CG, A), 'sim', 'a página mudou'); L = []; assert.equal(await V.site({ url: 'https://www.nubank.com.br' }, []), '', 'banco não se olha'); assert.equal(await V.site(CG, null), '');
  L = [W(1, 'msedge', 'Caixa de entrada (3) - Gmail e mais 4 páginas - Pessoal — Microsoft Edge')]; assert.equal(await V.site({ url: 'https://mail.google.com', nome: 'gmail' }, []), 'sim');
  L = [W(9, 'notepad', 'Sem título - Bloco de Notas')]; assert.equal(await V.programa('Bloco de Notas', []), 'sim'); L = [W(1, 'chrome', 'x')]; assert.equal(await V.programa('Steam', L), 'nada'); L = null; assert.equal(await V.antes(), null);
});
test('conferir · Spotify tem de estar tocando, e o nome tem de lembrar o pedido', async t => {
  const d = V._t.dep, o = d.tocando; t.after(() => { d.tocando = o; }); assert.deepEqual(await V.spotify('Queen', {}), { ok: '' });
  d.tocando = async () => ({ tocando: 'Numb', artistas: 'Linkin Park', pausado: true }); assert.equal((await V.spotify('playlist de Linkin Park', {})).ok, 'nada'); d.tocando = async () => ({ tocando: 'Numb', artistas: 'Linkin Park' }); let r = await V.spotify('uma playlist de Linkin Park', { tocando: 'This Is Linkin Park' }); assert.deepEqual([r.ok, r.estranho], ['sim', false]);
  assert.equal((await V.spotify('Racionais', { tocando: 'Numb' })).estranho, true); assert.equal((await V.spotify('minha playlist de treino', { tocando: 'Academia' })).estranho, false, 'playlist dele: ele sabe o que tem dentro'); for (const [a, b] of [['linking park', 'Linkin Park'], ['xitaozinho', 'Chitãozinho & Xororó'], ['rock', 'Rock Classics']]) assert.ok(V._t.combina(a, b), a);
});
// o robô de ponta a ponta, com um PC de mentira
function pc(t, op = {}) {
  const d = T.dep, o = { ...d }, fez = [], codex = []; T.zerar(); d.pausa = 0; d.perguntar = async () => { throw Error('não devia perguntar'); }; d.central = () => ({ iniciar() {}, evento() {}, concluir() {} }); d.codex = async a => { codex.push(a); return { ok: true, texto: JSON.stringify({ passos: op.plano || [] }) }; };
  d.robo = () => ({ ...robo, TOOLS: { ...robo.TOOLS, robo_executar: async ({ nome, args }) => { fez.push([nome, args]); return (op.faz && op.faz(nome, args, fez)) || {}; } } }); t.after(() => { Object.assign(d, o); delete d.pausa; T.zerar(); }); B.gravar('robo-erros', []); return { fez, codex };
}
test('conferir · o site não apareceu: tenta de novo; se não der, diz que não deu e anota', async t => {
  const p = pc(t, { faz: (n, a, f) => { if (n === 'abrir_site' && f.length === 2) L = [W(1, 'chrome', 'ChatGPT - Google Chrome')]; } }); L = []; RT.tentar('abre o chat GPT no Google Chrome'); await T.atual().promessa; assert.equal(p.fez.length, 2); assert.equal(T.atual().passos[0].estado, 'feito'); assert.equal(V.ler().length, 0);
  T.zerar(); L = [W(1, 'chrome', 'Nova guia - Google Chrome')]; p.fez.length = 5; p.fez.fill(['x']); RT.tentar('abre o chatgpt'); await T.atual().promessa; assert.equal(T.atual().passos[0].estado, 'falhou'); assert.match(T.atual().passos[0].detalhe, /página não apareceu/); assert.equal(V.ler()[0].tipo, 'falhou'); assert.match(V.resposta('o que voce errou essa semana'), /Anotei 1 erro/);
});
test('conferir · "não era isso" refaz de outro jeito com o modelo forte, e o certo dito na hora vale', async t => {
  L = null; const p = pc(t, { plano: [{ acao: 'site', alvo: 'https://www.youtube.com' }] }); RT.tentar('abre o youtube'); await T.atual().promessa; let r = RT.tentar('não era isso, era o gmail'); assert.match(r.resposta, /Certo\. Abrir o Gmail/); await T.atual().promessa; assert.equal(p.fez.at(-1)[1].url, 'https://mail.google.com/'.replace(/\/$/, '')); assert.equal(p.codex.length, 0); assert.equal(V.ler()[0].tipo, 'disse');
  RT.tentar('abre o youtube'); await T.atual().promessa; const n = p.fez.length; r = RT.tentar('Abriu errado.'); assert.match(r.resposta, /outro jeito/); await T.atual().promessa; assert.equal(p.codex[0].modelo, 'gpt-6.1-terra'); assert.match(p.codex[0].prompt, /NÃO deu certo[\s\S]*Abrir o YouTube[\s\S]*Abriu errado/); assert.equal(p.fez.length, n, 'o mesmo plano de antes é recusado'); assert.equal(T.atual().passos[0].estado, 'falhou'); assert.match(T.atual().passos[0].detalhe, /Não achei outro jeito/);
});
test('conferir · lembrete e mensagem nunca são refeitos sozinhos, e reclamação sem nada antes é um pedido comum', async t => {
  L = null; const p = pc(t); assert.equal(T.reclamacao('não era isso', 'nao era isso'), null); RT.anotarIA({ pedido: 'me lembra do dentista', fez: 'criar_lembrete', acoes: ['criar_lembrete'] }); assert.match(RT.tentar('não era isso').resposta, /Diga como era/); assert.equal(p.codex.length, 0);
  RT.anotarIA({ pedido: 'escreve para a Vó que eu a amo', fez: 'x', acoes: ['mensagem'] }); RT.tentar('ficou errado'); RT.tentar('deu errado'); assert.doesNotMatch(JSON.stringify(V.ler()), /amo|Vó/);
});
test('conferir · pedir a mesma coisa: a segunda repete e anota, a terceira muda o jeito', async t => {
  L = null; const p = pc(t, { plano: [{ acao: 'site', alvo: 'https://m.youtube.com' }] }); for (let i = 0; i < 2; i++) { RT.tentar('abre o youtube'); await T.atual().promessa; } assert.equal(V.ler()[0].tipo, 'repetiu'); assert.equal(p.codex.length, 0); assert.match(RT.tentar('abre o youtube').resposta, /outro jeito/); await T.atual().promessa; assert.equal(p.fez.at(-1)[1].url, 'https://m.youtube.com/');
});
