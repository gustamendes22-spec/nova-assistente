// Equipe (fortes planejam e conferem, leves constroem) e chat livre com prints: o caminho inteiro, com Git de verdade e agentes de mentira.
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'), path = require('path'); const { execFileSync } = require('child_process');
const BASE = path.join(__dirname, '..', '.tmp-testes'); fs.mkdirSync(BASE, { recursive: true }); const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(BASE, 'c-')));
const tools = require('../src/tools'), B = require('../src/pessoal-base'), SN = require('../src/sistema-novo'), SE = require('../src/sistema-etapas'), P = require('../src/prototipo'), dev = require('../src/dev'), OF = require('../src/oficina'), CH = require('../src/oficina-chat');
const T = { ...OF.TOOLS, ...CH.TOOLS }, g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
tools.loadConfig(path.join(TMP, 'config.json')); Object.assign(tools.getConfig(), { allowedRoots: [TMP], oficinaAvisar: 'nada' }); tools.saveConfig();
B.setBase(path.join(TMP, 'pessoal')); SN._t.setArquivo(path.join(TMP, 'sistemas.json')); dev.setRegFile(path.join(TMP, 'projetos.json'));
process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = 'T'; process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = 't@t';
const pedidos = []; let responde = () => 'ok';
const X = { execCodex: async o => { pedidos.push(o); const t = await responde(o); return t instanceof Error ? { ok: false, erro: t.message } : { ok: true, texto: t, modelo_usado: o.modelo }; }, nomeModelo: m => m, ESFORCO: ['low', 'medium', 'high', 'xhigh', 'max'] };
P._t.setDep({ codex: () => X, atividade: () => null }); OF._t.setDep({ codex: () => X, telegram: async () => {}, espera: 10, dentroDaNova: () => false });
const q = (m, e = 'medium') => ({ m, e }), time = { d1: q('astra', 'high'), d2: q('sol'), c: q('luna'), r: q('sol'), c2: null, r2: null };   // só Codex, para os testes não chamarem o Claude de verdade
const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2]).toString('base64');
const ate = async (f, ms = 9000) => { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) throw new Error('demorou demais'); await new Promise(k => setTimeout(k, 20)); } };
const feitas = [], revisoes = []; let testesOk = () => true;
SE._t.setExec({ async construir(ag, a) { feitas.push({ ag, ...a }); fs.writeFileSync(path.join(a.pasta, 'conserto.js'), 'v' + feitas.length); const f = (a.tarefa.match(/\.nova\/roteiros\/[\w-]+\.json/) || [])[0]; if (f) { fs.mkdirSync(path.dirname(path.join(a.pasta, f)), { recursive: true }); fs.writeFileSync(path.join(a.pasta, f), JSON.stringify([{ funcao: 'Nome aparece', como: 'abra a lista', esperado: 'o nome' }])); } return { ok: true }; },
  async testar() { const ok = testesOk(); return { ok, resumo: ok ? 'ok' : 'falhou', saida: '' }; }, async revisar(ag, a) { revisoes.push({ ag, ...a }); return { ok: true, texto: '=== REVISÃO ===\nCONCLUSÃO: APROVADO\n=== FIM ===' }; }, avisar() {}, async cancelar() {} });
const projeto = async nome => { const pasta = path.join(TMP, nome.toLowerCase()); fs.mkdirSync(pasta); g(pasta, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(pasta, 'app.js'), 'x'); g(pasta, 'add', '-A'); g(pasta, 'commit', '-qm', 'i'); await dev.TOOLS.projeto_cadastrar({ pasta, nome }); return pasta; };
const ver = p => T.oficina_chat_ver({ projeto: p }), ultima = async p => (await ver(p)).msgs.at(-1);

test('Equipe · o padrão é: fortes planejam e conferem, leves constroem, e um confere o que o da outra empresa fez', async () => {
  B.gravar('oficina', { pedidos: [], gh: {}, liberados: {}, padrao: { d1: q('opus'), d2: null, c: q('opus'), r: q('sol') } });   // escolha antiga: a nova divisão entra uma vez
  const i = await T.oficina_inicio(), m = i.padrao; assert.deepEqual([m.d1.m, m.d2.m, m.c.m, m.r.m, m.c2.m, m.r2.m], ['opus', 'astra', 'sonnet', 'astra', 'sol', 'opus']); assert.deepEqual(i.presets.eqp.motores, m); assert.equal(i.config.reforco, 'forte');
  const I = OF._int, forte = ['opus', 'fable', 'astra']; for (const [c, r] of [[m.c, m.r], [m.c2, m.r2]]) { assert.ok(!forte.includes(c.m) && forte.includes(r.m)); assert.notEqual(I.motor(c.m).agente, I.motor(r.m).agente); }
  await T.oficina_motores_salvar({ motores: { ...m, d1: q('fable'), c2: null } }); const n = (await T.oficina_inicio()).padrao; assert.deepEqual([n.d1.m, n.c2, n.r2], ['fable', null, null], 'depois disso vale o que ele escolher');
  assert.equal((await T.oficina_config({ reforco: 'mesmo' })).reforco, 'mesmo'); await T.oficina_config({ reforco: 'forte' });
});
test('Equipe · quem planeja é o forte; as etapas alternam o construtor e cada uma tem o seu revisor', async () => {
  const pasta = await projeto('Agenda'); responde = o => o.tipo === 'prototipo' ? '<!DOCTYPE html><html><body><h1>a</h1><button data-novo>x</button></body></html>' : JSON.stringify({ titulo: 'Três partes', resumo: 'r', etapas: ['a', 'b', 'c'].map(t => ({ titulo: t, descricao: t, teste: t })) });
  const { id } = await T.oficina_criar({ texto: 'mudar três coisas', tipo: 'mudanca', projeto: 'Agenda', motores: { ...time, d2: null, c2: q('terra'), r2: q('astra', 'high') } }); await OF._t.esperar(id);
  await T.oficina_aprovar_prototipo({ id, n: 1 }); await OF._t.esperar(id); assert.deepEqual([pedidos.at(-1).modelo, pedidos.at(-1).esforco, pedidos.at(-1).dir], ['gpt-6.3-astra', 'high', pasta], 'o plano é do forte');
  const E = (await T.oficina_ver({ id })).plano.etapas; assert.deepEqual(E.map(e => [e.motor.m, e.motor_revisao.m]), [['luna', 'sol'], ['terra', 'astra'], ['luna', 'sol']]);
  await T.oficina_descartar({ id, confirmado: true });
});
test('Chat · só conversar: os dois fortes leem o projeto e o print, sem alterar nada', async () => {
  await T.oficina_motores_salvar({ motores: time }); const pasta = path.join(TMP, 'agenda'), antes = g(pasta, 'rev-parse', 'HEAD'); pedidos.length = 0; responde = o => 'Resposta do ' + o.modelo;
  await assert.rejects(T.oficina_chat_enviar({ projeto: 'Agenda', texto: ' ' }), /mande um print/); await assert.rejects(T.oficina_chat_anexar({ projeto: 'Agenda', nome: 'a.exe', base64: PNG }), /Não aceito/);
  const { anexo } = await T.oficina_chat_anexar({ projeto: 'Agenda', nome: 'tela do erro.png', base64: PNG }); assert.equal(anexo, 'tela-do-erro.png'); assert.match((await T.oficina_chat_imagem({ projeto: 'Agenda', nome: anexo })).imagem, /^data:image\/png;base64,iVBO/); assert.equal((await T.oficina_chat_imagem({ projeto: 'Agenda', nome: '../../oficina-chat.json' })).imagem, null);
  await T.oficina_chat_enviar({ projeto: 'Agenda', texto: 'por que ficou assim?', anexos: [anexo, 'nao-existe.png'], quem: 'dois' }); await assert.rejects(T.oficina_chat_enviar({ projeto: 'Agenda', texto: 'e aí' }), /Espere/); await CH._t.esperar('Agenda');
  assert.deepEqual(pedidos.map(o => o.modelo).sort(), ['gpt-6.2-sol', 'gpt-6.3-astra']); for (const o of pedidos) { assert.equal(o.sandbox, 'read-only'); assert.equal(o.dir, pasta); assert.equal(o.imagens.length, 1); assert.match(o.prompt, /não altere nada[\s\S]*Círculo vermelho[\s\S]*por que ficou assim/); }
  const v = await ver('Agenda'); assert.deepEqual(v.msgs.map(m => m.de).sort(), ['astra', 'sol', 'voce']); assert.deepEqual([v.msgs[0].anexos, v.quem, v.respondendo], [[anexo], ['astra', 'sol'], []]); assert.equal(g(pasta, 'rev-parse', 'HEAD'), antes);
  await T.oficina_chat_enviar({ texto: 'tive uma ideia' }); await CH._t.esperar(null); assert.equal((await ver()).msgs.length, 2, 'a conversa geral é separada'); assert.notEqual(pedidos.at(-1).dir, pasta); await assert.rejects(T.oficina_chat_enviar({ texto: 'arruma', modo: 'corrigir' }), /em qual sistema/);
});
test('Chat · pode corrigir: forte acha a causa → construtor corrige → outro confere → ele testa; se continua, um mais forte assume', async () => {
  const pasta = await projeto('Oficina'), principal = g(pasta, 'rev-parse', 'main'); feitas.length = revisoes.length = pedidos.length = 0;
  responde = () => '```json\n' + JSON.stringify({ corrigir: true, resposta: 'O nome vem vazio do cadastro.', titulo: 'Nome vazio na lista', tarefa: 'Em app.js, usar o nome salvo.', teste: 'abrir a lista', pronto_quando: 'aparece o nome' }) + '\n```';
  const { anexo } = await T.oficina_chat_anexar({ projeto: 'Oficina', nome: 'erro.png', base64: PNG });
  await T.oficina_chat_enviar({ projeto: 'Oficina', texto: 'aparece undefined', anexos: [anexo], modo: 'corrigir' }); await CH._t.esperar('Oficina');
  const m = await ate(async () => { const x = await ultima('Oficina'); return x.obra && x.obra.fase === 4 && x; });
  assert.deepEqual([feitas.length, feitas[0].modelo, revisoes[0].modelo], [1, 'gpt-6-luna', 'gpt-6.2-sol']); assert.match(feitas[0].tarefa, /aparece undefined[\s\S]*usar o nome salvo[\s\S]*erro\.png/); assert.ok(!/VISUAL APROVADO/.test(feitas[0].tarefa)); assert.equal(feitas[0].imagens.length, 1, 'quem corrige também vê o print');
  assert.deepEqual(m.obra.roteiro, [{ funcao: 'Nome aparece', como: 'abra a lista' }]); assert.equal(g(pasta, 'rev-parse', 'main'), principal, 'a versão principal não muda antes de ele aprovar');
  const ped = await T.oficina_ver({ id: m.pedido }); assert.deepEqual([ped.correcao, ped.fase, ped.prototipos.length, ped.gh], [true, 4, 0, 'pc']);
  // continua errado: quem planeja (mais forte) assume, e quem confere continua sendo o outro
  await assert.rejects(T.oficina_chat_resultado({ projeto: 'Oficina', msg: m.id, resolveu: false }), /Conte o que ainda/);
  const novo = (await T.oficina_chat_anexar({ projeto: 'Oficina', nome: 'erro.png', base64: PNG })).anexo; assert.equal(novo, 'erro-2.png');
  await T.oficina_chat_resultado({ projeto: 'Oficina', msg: m.id, resolveu: false, nota: 'agora some a linha', anexos: [novo] });
  const m2 = await ate(async () => { const x = await ultima('Oficina'); return x.obra && x.obra.fase === 4 && feitas.length === 2 && x; });
  assert.deepEqual([feitas[1].modelo, revisoes[1].modelo, m2.obra.constroi], ['gpt-6.3-astra', 'gpt-6.2-sol', 'astra']); assert.match(feitas[1].tarefa, /agora some a linha/); assert.equal((await ver('Oficina')).msgs.find(x => x.id === m.id).velho, true);
  await T.oficina_chat_resultado({ projeto: 'Oficina', msg: m2.id, resolveu: true }); const f = (await ultima('Oficina')).obra; assert.deepEqual([f.fase, f.estado, f.fim, f.constroi], [5, 'Decidir a entrega', null, 'astra']); assert.equal(g(pasta, 'rev-parse', 'main'), principal, 'juntar e enviar continuam sendo decisão dele');
  await T.oficina_guardar({ id: m.pedido }); assert.notEqual(g(pasta, 'rev-parse', 'main'), principal);
});
test('Chat · dúvida não vira conserto; alteração solta pede licença; mudança aberta recebe o conserto; erro do agente aparece', async () => {
  const pasta = await projeto('Estoque'); feitas.length = 0; const J = o => JSON.stringify({ corrigir: true, resposta: 'r', titulo: 'Conserto', tarefa: 't', ...o });
  responde = () => J({ corrigir: false, resposta: 'Isso é uma tela nova: comece por Novo pedido.' }); await T.oficina_chat_enviar({ projeto: 'Estoque', texto: 'quero uma tela nova', modo: 'corrigir' }); await CH._t.esperar('Estoque'); assert.match((await ultima('Estoque')).texto, /Novo pedido/); assert.equal(feitas.length, 0);
  responde = () => 'não sei responder em JSON'; await T.oficina_chat_enviar({ projeto: 'Estoque', texto: 'x', modo: 'corrigir' }); await CH._t.esperar('Estoque'); assert.equal((await ultima('Estoque')).texto, 'não sei responder em JSON'); assert.equal(feitas.length, 0);
  responde = () => new Error('limite de uso atingido'); await T.oficina_chat_enviar({ projeto: 'Estoque', texto: 'x' }); await CH._t.esperar('Estoque'); assert.match((await ultima('Estoque')).texto, /Astra 6\.3 parou: .*limite/);
  fs.writeFileSync(path.join(pasta, 'solto.txt'), 'meu'); responde = () => J(); await T.oficina_chat_enviar({ projeto: 'Estoque', texto: 'arruma', modo: 'corrigir' }); await CH._t.esperar('Estoque'); let m = await ultima('Estoque'); assert.deepEqual([m.salvar.total, feitas.length, m.obra.comecou], [1, 0, false]);
  await T.oficina_chat_comecar({ projeto: 'Estoque', msg: m.id }); m = await ate(async () => { const x = await ultima('Estoque'); return x.obra.fase === 4 && x; }); assert.equal(m.salvar, null); assert.equal(g(pasta, 'show', 'main:solto.txt'), 'meu');
  // outro erro no mesmo sistema enquanto a correção espera o teste: entra nela, sem abrir outra
  await T.oficina_chat_enviar({ projeto: 'Estoque', texto: 'e o botão também', modo: 'corrigir' }); await CH._t.esperar('Estoque'); const n = await ultima('Estoque'); assert.equal(n.pedido, m.pedido); assert.match(n.texto, /já estava aberta/); await ate(async () => (await ultima('Estoque')).obra.fase === 4 && feitas.length === 2); assert.match(feitas[1].tarefa, /e o botão também/);
});
test('Etapas · testes que falham duas vezes passam para o mais forte, e dá para desligar', async () => {
  await projeto('Caixa'); responde = () => JSON.stringify({ corrigir: true, resposta: 'r', titulo: 'C', tarefa: 't' });
  for (const [cfg, quer] of [['forte', ['gpt-6-luna', 'gpt-6-luna', 'gpt-6.3-astra']], ['mesmo', ['gpt-6-luna', 'gpt-6-luna', 'gpt-6-luna']]]) {
    await T.oficina_config({ reforco: cfg }); feitas.length = 0; testesOk = () => feitas.length >= 3; await T.oficina_chat_enviar({ projeto: 'Caixa', texto: 'y', modo: 'corrigir' }); await CH._t.esperar('Caixa');
    const m = await ate(async () => { const x = await ultima('Caixa'); return x.obra && x.obra.fase === 4 && x; }); assert.deepEqual(feitas.map(f => f.modelo), quer, cfg); await T.oficina_descartar({ id: m.pedido, confirmado: true });
  } testesOk = () => true;
});
test('Tela · o chat é ligado à Oficina e tudo o que ela chama existe no servidor', () => {
  const R = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8'), js = R('oficina-chat.js'); assert.match(R('oficina.html'), /oficina-chat\.js/); for (const n of js.matchAll(/api\('(\w+)'/g)) assert.ok(T[n[1]], n[1]);
  assert.match(R('oficina.js'), /window\.novaOficina = \{/); assert.match(R('oficina.js'), /data-a="chat"/);
});
/* ---------- sessões e memória ---------- */
const S = require('../src/oficina-sessoes'), dorme = (p, id, h = 24 * 8) => { const d = S.ler(), s = d.conversas[S.chave(p)].sessoes.find(x => x.id === id); s.criada -= h * 36e5; s.msgs.forEach(m => { m.t -= h * 36e5; }); B.gravar('oficina-chat', d); };
const NOTA = (o = {}) => JSON.stringify({ nome: 'Fechamento do caixa', resumo: 'Arrumamos o fechamento.', itens: [{ tipo: 'decidido', texto: 'Cartão entra no dia da venda, para bater com a maquininha.' }, { tipo: 'pendente', texto: 'Fazer o relatório por mês.' }, { tipo: 'inventado', texto: 'x' }, { tipo: 'feito', texto: 'a chave é sk-abcdefghijklmnopqrstuvwxyz123' }], ...o });
test('Sessões · a conversa antiga vira a primeira sessão, sem perder nada', async () => {
  await projeto('Velho'); B.gravar('oficina-chat', { ...S.ler(), conversas: { ...S.ler().conversas, [S.chave('Velho')]: { msgs: [{ id: 'a', t: Date.now() - 9e9, de: 'voce', texto: 'arruma o botão de salvar' }, { id: 'b', t: Date.now() - 9e9, de: 'astra', texto: 'feito' }] } } });
  const v = await ver('Velho'); assert.deepEqual([v.sessao, v.msgs.length, v.sessoes.length, v.sessoes[0].nome], [null, 0, 1, 'arruma o botão de salvar'], 'parada há dias: abre uma nova'); assert.equal((await T.oficina_chat_ver({ projeto: 'Velho', sessao: v.sessoes[0].id })).msgs.length, 2);
});
test('Sessões · encerrar anota a memória; a seguinte começa sabendo, lê o que mudou no código e resolve a pendência', async () => {
  const pasta = await projeto('Loja'), P2 = 'Loja'; responde = o => /cuida da MEMÓRIA/.test(o.prompt) ? NOTA() : 'Feito.'; await T.oficina_chat_enviar({ projeto: P2, texto: 'o cartão entra em que dia?' }); await CH._t.esperar(P2); const s1 = (await ver(P2)).sessao.id;
  assert.equal((await T.oficina_sessao_encerrar({ projeto: P2, sessao: s1 })).anotando, true); await S.anotar(S.chave(P2), s1); await new Promise(k => setTimeout(k, 300));
  let m = await T.oficina_memoria_ver({ projeto: P2 }); assert.deepEqual(m.itens.map(i => i.tipo).sort(), ['decidido', 'pendente'], 'tipo inventado e chave ficam de fora'); assert.deepEqual([m.sessoes[0].nome, !!m.sessoes[0].fim, m.itens[0].sessao], ['Fechamento do caixa', true, 'Fechamento do caixa']); assert.equal(pedidos.at(-1).modelo, 'gpt-6-luna', 'quem anota é o leve');
  dorme(P2, s1); fs.writeFileSync(path.join(pasta, 'n.js'), '1'); g(pasta, 'add', '-A'); g(pasta, 'commit', '-qm', 'Troca a cor do topo'); S._t.VISTO.clear();
  const v = await ver(P2); assert.equal(v.sessao, null); assert.deepEqual([v.abertura.ultima.nome, v.abertura.pendentes[0].texto], ['Fechamento do caixa', 'Fazer o relatório por mês.']); assert.deepEqual((await T.oficina_sessao_novidades({ projeto: P2 })).commits.map(c => c.texto), ['Troca a cor do topo']);
  pedidos.length = 0; await T.oficina_chat_enviar({ projeto: P2, sessao: 'nova', texto: 'vamos ao relatório' }); await CH._t.esperar(P2); const pr = pedidos.at(-1); assert.match(pr.prompt, /FICOU PENDENTE[\s\S]*relatório por mês[\s\S]*GUSTAVO DECIDIU[\s\S]*maquininha[\s\S]*Troca a cor do topo[\s\S]*Fechamento do caixa/); assert.ok(!pr.prompt.includes('o cartão entra em que dia'), 'a conversa antiga não é relida inteira');
  const arq = path.join(S.pastaDe(S.chave(P2)), 'sessoes', s1 + '.md'); assert.match(fs.readFileSync(arq, 'utf8'), /o cartão entra em que dia/); assert.ok(pr.prompt.includes(path.dirname(arq)));
  // a pendência resolvida sai; o que ele escreveu, a IA não apaga
  const pend = m.itens.find(i => i.tipo === 'pendente').id; await T.oficina_memoria_salvar({ projeto: P2, tipo: 'cuidado', texto: 'Não mexer no login.' }); const meu = (await T.oficina_memoria_ver({ projeto: P2 })).itens.find(i => i.meu).id, s2 = (await ver(P2)).sessao.id; assert.notEqual(s2, s1);
  responde = o => /cuida da MEMÓRIA/.test(o.prompt) ? NOTA({ nome: 'Relatório', itens: [{ tipo: 'feito', texto: 'Relatório por mês pronto.' }], resolvidos: [pend], trocados: [meu] }) : 'ok'; await S.anotar(S.chave(P2), s2); m = await T.oficina_memoria_ver({ projeto: P2 }); assert.deepEqual(m.itens.map(i => i.tipo).sort(), ['cuidado', 'decidido', 'feito']);
  // o pedido de mudança também recebe a memória
  responde = () => 'x'; pedidos.length = 0; const { id } = await T.oficina_criar({ texto: 'mudar o topo', tipo: 'mudanca', projeto: P2, motores: time, planta: true }); await OF._t.esperar(id); assert.match(pedidos[0].prompt, /Não mexer no login/);
});
test('Sessões · esqueceu de encerrar: anota antes de a nova responder; se a anotação falhar, o fim da conversa vai junto', async () => {
  await projeto('Fila'); responde = () => 'Resposta um.'; await T.oficina_chat_enviar({ projeto: 'Fila', texto: 'primeira conversa' }); await CH._t.esperar('Fila'); const a = (await ver('Fila')).sessao.id; dorme('Fila', a);
  responde = o => /cuida da MEMÓRIA/.test(o.prompt) ? new Error('limite') : 'ok'; await T.oficina_chat_enviar({ projeto: 'Fila', texto: 'segunda' }); await CH._t.esperar('Fila'); assert.match(pedidos.at(-1).prompt, /FIM DA ÚLTIMA SESSÃO[\s\S]*primeira conversa/); assert.match((await T.oficina_memoria_ver({ projeto: 'Fila' })).sessoes.find(s => s.id === a).erro, /limite/);
  const b = (await ver('Fila')).sessao.id; dorme('Fila', b); responde = o => /cuida da MEMÓRIA/.test(o.prompt) ? NOTA() : 'ok'; await T.oficina_chat_enviar({ projeto: 'Fila', texto: 'terceira' }); await CH._t.esperar('Fila'); const L = (await ver('Fila')).sessoes; assert.equal(L.length, 3); assert.equal(L.filter(s => s.falta).length, 1, 'só a de agora falta');
  // apagar vai para a Lixeira e a memória fica; reabrir uma antiga continua nela
  const lixo = []; OF._t.setDep({ lixeira: async p => { lixo.push(path.basename(p)); fs.unlinkSync(p); } }); assert.ok((await T.oficina_sessao_apagar({ projeto: 'Fila', sessao: a })).precisa_confirmar); await T.oficina_sessao_apagar({ projeto: 'Fila', sessao: a, confirmado: true }); assert.equal(lixo.length, 1); assert.ok((await T.oficina_memoria_ver({ projeto: 'Fila' })).itens.length);
  await T.oficina_chat_enviar({ projeto: 'Fila', sessao: b, texto: 'voltando' }); await CH._t.esperar('Fila'); assert.equal((await T.oficina_chat_ver({ projeto: 'Fila', sessao: b })).msgs.at(-2).texto, 'voltando'); await assert.rejects(T.oficina_memoria_salvar({ projeto: 'Fila', tipo: 'feito', texto: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789' }), /senha ou chave/);
});
