// Oficina (modo trabalho novo): o caminho inteiro de um pedido, com Git de verdade e agentes de mentira.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http');
const { execFileSync } = require('child_process');
const { EventEmitter } = require('events');

// dentro do projeto, como nos testes do núcleo: no Windows o temporário fica em AppData, que a NOVA (corretamente) não toca
const BASE = path.join(__dirname, '..', '.tmp-testes'); fs.mkdirSync(BASE, { recursive: true });
const TMP = fs.realpathSync.native(fs.mkdtempSync(path.join(BASE, 'o-')));   // no Windows, o nome longo da pasta (o Git devolve ele)
const tools = require('../src/tools'), B = require('../src/pessoal-base'), SN = require('../src/sistema-novo'), SE = require('../src/sistema-etapas'), P = require('../src/prototipo'), dev = require('../src/dev'), OF = require('../src/oficina'), PV = require('../src/oficina-previa');
const T = OF.TOOLS, g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const cfg = { allowedRoots: [TMP], oficinaAvisar: 'tudo' };
tools.loadConfig(path.join(TMP, 'config.json')); Object.assign(tools.getConfig(), cfg); try { tools.saveConfig(); } catch (_) {}
B.setBase(path.join(TMP, 'pessoal')); SN._t.setArquivo(path.join(TMP, 'sistemas.json')); dev.setRegFile(path.join(TMP, 'projetos.json'));
process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = 'T'; process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = 't@t';
const pagina = t => `<!DOCTYPE html><html><head><title>x</title></head><body><h1>${t}</h1><button>Salvar</button></body></html>`;
const telegram = [], pedidosAgente = [];
let respostaHtml = () => pagina('tela'), plano = null;
const execCodex = async o => { pedidosAgente.push(o); if (o.tipo === 'prototipo') { const r = respostaHtml(o); return r instanceof Error ? { ok: false, erro: r.message } : { ok: true, texto: r, modelo_usado: o.modelo }; }
  return { ok: true, texto: o.tipo === 'chat' ? 'É grátis e roda no seu PC.' : '```json\n' + JSON.stringify(plano) + '\n```', modelo_usado: o.modelo }; };
const X = { execCodex, nomeModelo: m => m, ESFORCO: ['low', 'medium', 'high', 'xhigh', 'max'] };
P._t.setDep({ codex: () => X, atividade: () => null });
OF._t.setDep({ codex: () => X, telegram: async t => { telegram.push(t); }, espera: 10, dentroDaNova: () => false });
const M = (d2, c = 'sol', r = 'astra') => ({ d1: { m: 'sol', e: 'high' }, d2: d2 ? { m: d2, e: 'medium' } : null, c: { m: c, e: 'xhigh' }, r: { m: r, e: 'high' } });
const ate = async (f, ms = 8000) => { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) throw new Error('demorou demais'); await new Promise(k => setTimeout(k, 20)); } };

test('sistema novo: perguntas → protótipo de dois motores → ajuste → plano → etapas testadas → guardado no PC', async () => {
  const feitas = [];
  SE._t.setExec({ async construir(ag, a) { feitas.push({ ag, ...a }); const n = feitas.length; fs.mkdirSync(path.join(a.pasta, '.nova', 'roteiros'), { recursive: true }); fs.writeFileSync(path.join(a.pasta, `parte${n}.js`), 'ok ' + n); fs.writeFileSync(path.join(a.pasta, '.nova', 'roteiros', `etapa-0${n}.json`), JSON.stringify([{ funcao: 'Cadastrar', como: 'clique', esperado: 'aparece' }])); return { ok: true, texto: 'RESUMO: feito' }; },
    async testar() { return { ok: true, resumo: 'Testes passaram (3)', saida: '' }; }, async revisar() { return { ok: true, texto: '=== REVISÃO ===\nCONCLUSÃO: APROVADO\n=== FIM ===' }; }, avisar() {}, async cancelar() {} });
  await assert.rejects(T.oficina_criar({ texto: '  ' }), /Escreva o que você quer/);
  await assert.rejects(T.oficina_criar({ texto: 'x', motores: { d1: { m: 'nao-existe' } } }), /não está na lista/);
  const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2]).toString('base64');
  const { id } = await T.oficina_criar({ texto: 'quero um sistema para as garantias que eu dou. Simples.', motores: M('luna') });
  await assert.rejects(T.oficina_anexar({ id, nome: 'virus.exe', base64: 'AAAA' }), /Não aceito \.exe/); await assert.rejects(T.oficina_anexar({ id, nome: 'falsa.png', base64: 'AAAAAAAAAAAAAAAAAAAA' }), /defeito/);
  await T.oficina_anexar({ id, nome: 'tela que gostei.png', base64: png }); await T.oficina_anexar({ id, nome: 'logo.png', base64: png, uso: 'usar' });
  let v = await T.oficina_ver({ id });
  assert.deepEqual([v.fase, v.vez, v.estado, v.titulo, v.anexos.map(a => [a.nome, a.uso])], [0, true, 'Responder as perguntas', 'Quero um sistema para as garantias que eu dou', [['tela-que-gostei.png', 'visual'], ['logo.png', 'usar']]]);
  assert.equal(v.msgs.filter(m => /^Anexei/.test(m.texto)).length, 1, 'anexos seguidos viram um recado só');
  respostaHtml = () => pagina('tela').replace('<h1>', '<img src="anexo:logo.png"><img src="anexo:../../segredo.png"><h1>');
  await T.oficina_desenhar({ id, respostas: { quem: 'Só eu', onde: 'invasor', senha: 'Não' } }); await OF._t.esperar(id);
  assert.equal(pedidosAgente.length, 2);
  assert.deepEqual(pedidosAgente.map(o => [o.modelo, o.esforco, o.sandbox, o.imagens.length]), [['gpt-6.2-sol', 'high', 'read-only', 2], ['gpt-6-luna', 'medium', 'read-only', 2]]);
  assert.match(pedidosAgente[0].prompt, /ele quer PARECIDO com isto:\n- tela-que-gostei\.png[\s\S]*Não copie logotipo[\s\S]*PARA USAR NO SISTEMA[\s\S]*anexo:logo\.png/); assert.match(pedidosAgente[0].imagens[0], /tela-que-gostei\.png$/, 'o modelo de visual vai primeiro');
  assert.match(pedidosAgente[0].prompt, /Quem vai usar\? Só eu/); assert.ok(!/invasor/.test(pedidosAgente[0].prompt));
  v = await T.oficina_ver({ id });
  assert.deepEqual([v.fase, v.vez, v.prototipos.map(x => x.motor).sort()], [1, true, ['luna', 'sol']]);
  assert.match(telegram.at(-1), /veja o protótipo/i);
  // comentário marcado na tela: quem fez a versão é quem ajusta, com o lugar exato
  const vl = v.prototipos.find(x => x.motor === 'luna');
  { const h = (await T.oficina_prototipo({ id, n: vl.n })).html; assert.match(h, /elementFromPoint/); assert.match(h, /src="data:image\/png;base64,iVBO/, 'a logo anexada aparece no protótipo'); assert.ok(!/anexo:/.test(h)); }
  await assert.rejects(T.oficina_desenhar({ id, base: vl.n }), /Marque na tela/);
  await T.oficina_desenhar({ id, base: vl.n, comentarios: [{ t: 'maior', onde: 'botão “Salvar”' }] }); await OF._t.esperar(id);
  assert.equal(pedidosAgente.at(-1).modelo, 'gpt-6-luna'); assert.match(pedidosAgente.at(-1).prompt, /\[botão “Salvar”\] maior/);
  // refazer com outro motor
  await T.oficina_desenhar({ id, base: vl.n, motor: { m: 'terra' } }); await OF._t.esperar(id);
  assert.equal(pedidosAgente.at(-1).modelo, 'gpt-6.1-terra');
  // plano
  plano = { nome: 'Garantias GSM', titulo: 'Controle de garantias', resumo: 'Guarda as garantias.', tecnologias: [{ nome: 'Node.js', motivo: 'grátis' }], etapas: [{ titulo: 'Cadastro', descricao: 'tela', teste: 'cadastrar uma garantia', pronto_quando: 'salva' }, { titulo: 'Busca', teste: 'achar pelo nome' }] };
  await assert.rejects(T.oficina_comecar({ id }), /plano ainda não/);
  await T.oficina_aprovar_prototipo({ id, n: 3 }); await OF._t.esperar(id);
  v = await T.oficina_ver({ id });
  assert.deepEqual([v.fase, v.titulo, v.plano.etapas.length, v.plano.etapas[0].motor, v.plano.etapas[1].motor_revisao], [2, 'Controle de garantias', 2, { m: 'sol', e: 'xhigh' }, { m: 'astra', e: 'high' }]);
  await T.oficina_motores_salvar({ id, etapa: 2, papel: 'c', motor: { m: 'terra', e: 'low' } });
  await T.oficina_plano_refazer({ id, pedido: 'junta tudo' }); await OF._t.esperar(id);
  assert.match(pedidosAgente.at(-1).prompt, /PLANO ATUAL[\s\S]*junta tudo/);
  // construção
  const pasta = path.join(TMP, 'garantias-gsm'); fs.mkdirSync(pasta); g(pasta, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(pasta, 'README.md'), 'x'); g(pasta, 'add', '-A'); g(pasta, 'commit', '-qm', 'i');
  SN._t.setDev(() => ({ projeto_criar: async () => ({ criado: true, nome: 'Garantias GSM', pasta }), git_commit_local: async () => { g(pasta, 'add', '-A'); g(pasta, 'commit', '-qm', 'plano'); } }));
  await T.oficina_comecar({ id }); await SE._t.esperar((await SN.ler()).sistemas[0].id);
  assert.match(fs.readFileSync(path.join(pasta, 'prototipo', 'index.html'), 'utf8'), /src="\.\.\/\.nova\/anexos\/logo\.png"/, 'o protótipo aprovado vai junto do projeto e acha a logo');
  assert.ok(fs.existsSync(path.join(pasta, '.nova', 'anexos', 'logo.png'))); assert.equal(g(pasta, 'ls-files', '.nova/anexos'), '', 'anexo não entra no Git'); assert.match(feitas[0].tarefa, /pasta: \.nova\/anexos[\s\S]*Copie para a pasta certa do sistema/); assert.equal(feitas[0].imagens.length, 2);
  // print do erro durante o teste: chega à correção
  await T.oficina_anexar({ id, nome: 'erro.png', base64: png, uso: 'info' }); assert.ok(fs.existsSync(path.join(pasta, '.nova', 'anexos', 'erro.png'))); assert.match(SN.ler().sistemas.find(s => s.oficina === id).anexos.texto, /SÓ INFORMAÇÃO:\n- erro\.png/);
  await T.oficina_anexo_mudar({ id, nome: 'erro.png', tirar: true }); assert.ok(!/erro\.png/.test(SN.ler().sistemas.find(s => s.oficina === id).anexos.texto));
  assert.deepEqual([feitas[0].ag, feitas[0].modelo, feitas[0].esforco], ['codex', 'gpt-6.2-sol', 'xhigh']);
  v = await T.oficina_ver({ id }); assert.deepEqual([v.fase, v.vez, v.estado, v.etapa.roteiro.length], [4, true, 'Testar a etapa 1 de 2', 1]);
  assert.match(telegram.at(-1), /teste a etapa 1/);
  await assert.rejects(T.oficina_aprovar_etapa({ id }), /Faltam 1/);
  await T.oficina_testar({ id, i: 0, resultado: 'ok' }); await T.oficina_aprovar_etapa({ id });
  await ate(async () => (await T.oficina_ver({ id })).fase === 4);
  assert.equal(feitas.length, 2, 'a próxima etapa começou sozinha depois da aprovação');
  await T.oficina_testar({ id, i: 0, resultado: 'ok' }); await T.oficina_aprovar_etapa({ id });
  v = await T.oficina_ver({ id }); assert.deepEqual([v.fase, v.estado], [5, 'Decidir a entrega']);
  const e = await T.oficina_entrega({ id });
  assert.ok(e.arquivos.some(a => a.arquivo === 'parte2.js')); assert.ok(!e.arquivos.some(a => a.arquivo.startsWith('.nova/'))); assert.equal(e.github.ligado, false); assert.ok(e.conferido.testes && e.conferido.revisado && e.conferido.testado);
  await assert.rejects(T.oficina_enviar({ id }), /só no meu PC/); await assert.rejects(T.oficina_publicar({ id, frase: 'pode' }), /pode publicar/); await assert.rejects(T.oficina_publicar({ id, frase: 'pode publicar' }), /não está no GitHub/);
  await T.oficina_guardar({ id }); assert.equal((await T.oficina_ver({ id })).fim, 'guardado');
});

test('mudança num sistema pronto: antes e depois, ramo separado, principal intocado até a entrega, envio e publicação', async () => {
  const remoto = path.join(TMP, 'loja.git'), pasta = path.join(TMP, 'loja'); fs.mkdirSync(remoto); g(remoto, 'init', '-q', '--bare', '-b', 'main'); g(TMP, 'clone', '-q', remoto, pasta);
  fs.writeFileSync(path.join(pasta, 'index.html'), '<h1>Loja</h1>'); fs.writeFileSync(path.join(pasta, 'wrangler.toml'), 'name="x"'); g(pasta, 'checkout', '-q', '-B', 'main'); g(pasta, 'add', '-A'); g(pasta, 'commit', '-qm', 'loja'); g(pasta, 'push', '-q', '-u', 'origin', 'main');
  dev.TOOLS.projeto_cadastrar && await dev.TOOLS.projeto_cadastrar({ pasta, nome: 'Loja' });
  const feitas = [], revs = []; let problema = false;
  SE._t.setExec({ async construir(ag, a) { feitas.push(a); fs.writeFileSync(path.join(a.pasta, 'filtro.js'), 'versao ' + feitas.length); const f = a.tarefa.match(/\.nova\/roteiros\/[\w-]+\.json/)[0]; fs.writeFileSync(path.join(a.pasta, f), JSON.stringify([{ funcao: 'Filtrar', como: 'x', esperado: 'y' }, { funcao: 'A vitrine continua abrindo', como: 'x', esperado: 'y' }])); return { ok: true }; },
    async testar() { return { ok: true, resumo: 'ok', saida: '' }; }, async revisar(ag, a) { revs.push(a.pedido); return { ok: true, texto: '=== REVISÃO ===\nCONCLUSÃO: APROVADO\n=== FIM ===' }; }, avisar() {}, async cancelar() {} });
  respostaHtml = o => { assert.equal(o.dir, pasta, 'o desenho lê o projeto de verdade'); assert.equal(o.sandbox, 'read-only'); assert.match(o.prompt, /data-antigo/); return pagina('Loja').replace('<button>', '<button data-novo>'); };
  plano = { titulo: 'Filtro por preço', resumo: 'Só a vitrine muda.', etapas: [{ titulo: 'Filtro', descricao: 'faixas', teste: 'filtrar' }] };
  await assert.rejects(T.oficina_criar({ texto: 'filtro', tipo: 'mudanca', projeto: 'outro', motores: M() }), /qual sistema/);
  const { id } = await T.oficina_criar({ texto: 'põe um filtro por preço', tipo: 'mudanca', projeto: 'Loja', motores: M() });
  await OF._t.esperar(id); let v = await T.oficina_ver({ id });
  assert.deepEqual([v.fase, v.vez, v.erro], [1, true, null]);
  const n = v.prototipos[0].n;
  assert.match((await T.oficina_prototipo({ id, n, estado: 'antes' })).html, /\[data-novo\]\{display:none/); assert.match((await T.oficina_prototipo({ id, n, estado: 'depois' })).html, /\[data-antigo\]\{display:none/);
  await T.oficina_aprovar_prototipo({ id, n }); await OF._t.esperar(id);
  assert.equal(pedidosAgente.at(-1).dir, pasta);
  await T.oficina_gh({ projeto: 'Loja', nivel: 'ramo' }); assert.equal((await T.oficina_ver({ id })).gh, 'ramo');
  // alteração solta no projeto: avisa antes, não mistura
  fs.writeFileSync(path.join(pasta, 'rascunho.txt'), 'dele'); const ps = await T.oficina_comecar({ id }); assert.deepEqual([ps.precisa_salvar, ps.arquivos], [true, ['rascunho.txt']]);
  await T.oficina_comecar({ id, salvar_soltos: true });
  const sid = SN.ler().sistemas.find(s => s.oficina === id).id; await SE._t.esperar(sid);
  const mae = g(pasta, 'rev-parse', 'main');
  assert.match(feitas[0].ramo, /^nova-etapa\/filtro-por-preco-\w{4}-01$/); assert.match(feitas[0].tarefa, /JÁ EXISTE[\s\S]*VISUAL APROVADO: abra \.nova\/prototipo-/); assert.ok(!/PLANO\.md/.test(feitas[0].tarefa)); assert.match(revs[0], /nada do que já funcionava foi quebrado/); assert.match(revs[0], /git diff nova\/filtro-por-preco/);
  v = await T.oficina_ver({ id }); assert.deepEqual([v.fase, v.estado, v.etapa.roteiro.map(r => r.funcao)], [4, 'Testar a mudança', ['Filtrar', 'A vitrine continua abrindo']]);
  // outra mudança no mesmo sistema espera a primeira
  const b = await T.oficina_criar({ texto: 'outra coisa', tipo: 'mudanca', projeto: 'Loja', motores: M() }); await OF._t.esperar(b.id); await T.oficina_aprovar_prototipo({ id: b.id, n: 1 }); await OF._t.esperar(b.id);
  await assert.rejects(T.oficina_comecar({ id: b.id }), /já tem outra mudança em construção/); await T.oficina_descartar({ id: b.id, confirmado: true });
  // deu problema → volta corrigido
  await T.oficina_testar({ id, i: 0, resultado: 'problema', nota: '1500 fica de fora' }); await T.oficina_corrigir({ id }); await SE._t.esperar(sid);
  assert.match(feitas[1].tarefa, /1500 fica de fora/);
  await T.oficina_testar({ id, i: 0, resultado: 'ok' }); await T.oficina_testar({ id, i: 1, resultado: 'ok' }); await T.oficina_aprovar_etapa({ id });
  assert.equal(g(pasta, 'rev-parse', 'main'), mae, 'o principal não muda com a aprovação da etapa'); assert.ok(!fs.existsSync(path.join(pasta, 'PROJETO.md')), 'projeto que já existia não ganha caderno');
  const e = await T.oficina_entrega({ id });
  assert.deepEqual(e.arquivos.map(a => a.arquivo), ['filtro.js']); assert.equal(e.publica_sozinho, 'wrangler.toml'); assert.deepEqual(e.segredos, []);
  assert.ok((await T.oficina_arquivo({ id, arquivo: 'filtro.js' })).linhas.includes('+versao 2')); await assert.rejects(T.oficina_arquivo({ id, arquivo: '--output=/tmp/x' }), /inválido/);
  // ramo separado no GitHub
  OF._t.setDep({ pub: () => ({ _gh: async () => ({ code: 0, out: 'https://github.com/u/loja/pull/7\n' }), TOOLS: { publicar_receita: async () => ({ receita: { tipo: 'enviar' } }), publicar_previa: async a => { assert.equal(g(a.pasta, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main'); return { token: 'abc' }; }, publicar_executar: async a => { assert.equal(a.token, 'abc'); g(a.pasta, 'push', '-q', 'origin', 'main'); }, publicar_estado: async () => ({ status: 'concluido', passos: [], versao: null }) } }) });
  const en = await T.oficina_enviar({ id }); assert.deepEqual([en.enviado, en.link], ['ramo', 'https://github.com/u/loja/pull/7']);
  assert.match(g(remoto, 'branch', '--list'), /nova\/filtro-por-preco/); assert.equal(g(remoto, 'rev-parse', 'main'), g(pasta, 'rev-parse', 'origin/main')); assert.throws(() => g(remoto, 'show', 'main:filtro.js'));
  // enquanto isso, alguém mexeu no projeto pelo GitHub E havia um commit só no PC: a NOVA junta os dois sem forçar
  const outroPc = path.join(TMP, 'outro-pc'); g(TMP, 'clone', '-q', remoto, outroPc); fs.writeFileSync(path.join(outroPc, 'novo.txt'), 'do github'); g(outroPc, 'add', '-A'); g(outroPc, 'commit', '-qm', 'pelo github'); g(outroPc, 'push', '-q');
  // no principal, quando isso já coloca no ar: só com a frase
  await T.oficina_gh({ id, nivel: 'principal' }); await assert.rejects(T.oficina_enviar({ id }), /já coloca no ar/);
  await T.oficina_publicar({ id, frase: 'Pode publicar' });
  assert.match(g(remoto, 'show', 'main:filtro.js'), /versao 2/); assert.equal(g(remoto, 'show', 'main:novo.txt'), 'do github'); assert.equal(g(remoto, 'show', 'main:rascunho.txt'), 'dele'); assert.equal((await T.oficina_ver({ id })).fim, 'publicado');
});

test('descartar guarda o trabalho no ramo e devolve o projeto à versão principal; segredo segura o envio', async () => {
  const pasta = path.join(TMP, 'erp'); fs.mkdirSync(pasta); g(pasta, 'init', '-q', '-b', 'main'); fs.writeFileSync(path.join(pasta, 'a.js'), '1'); g(pasta, 'add', '-A'); g(pasta, 'commit', '-qm', 'i');
  await dev.TOOLS.projeto_cadastrar({ pasta, nome: 'ERP' });
  SE._t.setExec({ async construir(ag, a) { fs.writeFileSync(path.join(a.pasta, '.env.producao'), 'X=1'); fs.writeFileSync(path.join(a.pasta, 'k.js'), `const senha = "abc123456789";`); return { ok: true }; } });
  respostaHtml = () => 'SEM TELA\nO cálculo passa a arredondar para cima. <b>x</b>';
  plano = { titulo: 'Arredondar', etapas: [{ titulo: 'Conta' }] };
  const { id } = await T.oficina_criar({ texto: 'arredonda', tipo: 'mudanca', projeto: 'ERP', motores: M() }); await OF._t.esperar(id);
  let v = await T.oficina_ver({ id }); assert.equal(v.prototipos[0].sem_tela, true); assert.match((await T.oficina_prototipo({ id, n: 1 })).html, /não aparece na tela[\s\S]*&lt;b&gt;/);
  await T.oficina_aprovar_prototipo({ id, n: 1 }); await OF._t.esperar(id); await T.oficina_comecar({ id });
  const sid = SN.ler().sistemas.find(s => s.oficina === id).id; await SE._t.esperar(sid);
  await T.oficina_aprovar_etapa({ id, mesmo_assim: true });
  const e = await T.oficina_entrega({ id }); assert.ok(e.segredos.length >= 1, JSON.stringify(e.segredos)); assert.equal(e.conferido.testado, false);
  await T.oficina_gh({ id, nivel: 'ramo' }); await assert.rejects(T.oficina_enviar({ id }), /senha ou chave/);
  assert.equal((await T.oficina_descartar({ id })).precisa_confirmar, true);
  const r = await T.oficina_descartar({ id, confirmado: true });
  assert.equal(g(pasta, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main'); assert.ok(!fs.existsSync(path.join(pasta, 'k.js'))); assert.match(g(pasta, 'show', r.ramo + ':k.js'), /senha/, 'nada foi apagado');
});

test('mudança enviada num ramo: terminar não junta no PC; "seguir sozinho" das telas antigas não aprova por ele', async () => {
  tools.getConfig().sistemaSeguirSozinho = true; const pasta = path.join(TMP, 'loja');
  SE._t.setExec({ async construir(ag, a) { fs.writeFileSync(path.join(a.pasta, 'mais.js'), 'x'); return { ok: true }; } }); respostaHtml = () => pagina('Loja'); plano = { titulo: 'Mais uma', etapas: [{ titulo: 'Uma' }, { titulo: 'Duas' }] };
  const { id } = await T.oficina_criar({ texto: 'mais uma', tipo: 'mudanca', projeto: 'Loja', motores: M() }); await OF._t.esperar(id); await T.oficina_aprovar_prototipo({ id, n: 1 }); await OF._t.esperar(id); await T.oficina_gh({ id, nivel: 'ramo' }); await T.oficina_comecar({ id });
  const sid = SN.ler().sistemas.find(s => s.oficina === id).id; await SE._t.esperar(sid);
  let v = await T.oficina_ver({ id }); assert.deepEqual([v.fase, v.etapa.n], [4, 1], 'a etapa 1 espera o teste dele');
  await assert.rejects(T.oficina_previa_abrir({ projeto: 'Loja' }), /no meio de uma mudança/);
  await T.oficina_aprovar_etapa({ id, mesmo_assim: true }); await SE._t.esperar(sid); await T.oficina_aprovar_etapa({ id, mesmo_assim: true }); tools.getConfig().sistemaSeguirSozinho = false;
  const antes = g(pasta, 'rev-parse', 'main'); await T.oficina_enviar({ id }); await T.oficina_guardar({ id });
  assert.equal(g(pasta, 'rev-parse', 'main'), antes); assert.equal(g(pasta, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main'); assert.equal((await T.oficina_ver({ id })).fim, 'enviado');
});

test('erros e motores: conta que não aceita um motor, plano fora do formato, conversa e presets', async () => {
  respostaHtml = o => o.modelo === 'gpt-6.3-astra' ? new Error('The model gpt-6.3-astra does not exist') : pagina('ok');
  const { id } = await T.oficina_criar({ texto: 'teste', motores: M('astra') }); await T.oficina_desenhar({ id }); await OF._t.esperar(id);
  let v = await T.oficina_ver({ id }); assert.equal(v.prototipos.length, 1); assert.equal(v.erro, null, 'um dos dois deu certo'); assert.ok(v.msgs.some(m => /Astra 6\.3 não conseguiu/.test(m.texto)));
  assert.equal((await T.oficina_inicio()).motores.find(m => m.id === 'astra').recusado, true);
  await T.oficina_msg({ id, texto: 'é grátis?', para: 'luna' }); await OF._t.esperar(id);
  v = await T.oficina_ver({ id }); assert.deepEqual([v.msgs.at(-1).de, v.msgs.at(-1).texto], ['luna', 'É grátis e roda no seu PC.']);
  plano = { etapas: [] }; await T.oficina_aprovar_prototipo({ id, n: 1 }); await OF._t.esperar(id);
  v = await T.oficina_ver({ id }); assert.match(v.erro, /sem etapas/); assert.equal(v.vez, true);
  await assert.rejects(T.oficina_motor_testar({ agente: 'claude', modelo: 'opus; rm' }), /nome completo/);
  const t = await T.oficina_motor_testar({ agente: 'codex', modelo: 'gpt-7-nova', nome: 'Nova 7' }); assert.equal(t.motor.id, 'gpt-7-nova'); assert.ok((await T.oficina_inicio()).motores.some(m => m.nome === 'Nova 7'));
  await T.oficina_motores_salvar({ motores: M(null, 'gpt-7-nova') }); assert.equal((await T.oficina_inicio()).padrao.c.m, 'gpt-7-nova');
  assert.deepEqual(await T.oficina_config({ avisar: 'robo', limite: 'parar', reforco: 'forte' }), { avisar: 'robo', limite: 'parar', reforco: 'forte' }); await assert.rejects(T.oficina_config({ avisar: 'x' }), /inválida/);
  assert.equal(OF._t.tituloDe('coloca um botão! E mais.'), 'Coloca um botão');
});

test('Claude no desenho: só leitura na pasta do projeto, sem segredos, e a pasta nunca é apagada', async () => {
  const pasta = path.join(TMP, 'proj-claude'); fs.mkdirSync(pasta); fs.writeFileSync(path.join(pasta, 'a.txt'), '1'); let usado;
  const C = { findClaude: async () => 'claude', SEM_SUBAGENTES: 'Task,Agent', modelo: m => m, ESFORCOS: ['xhigh'], jobs: [], andamento() {}, kill() {}, erroAmigavel: x => x,
    spawnClaude: (exe, args, op) => { usado = { args, cwd: op.cwd }; const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter(); c.stdin = Object.assign(new EventEmitter(), { end: t => { usado.prompt = t; setImmediate(() => { c.stdout.emit('data', JSON.stringify({ type: 'result', result: 'ok' }) + '\n'); c.emit('close', 0); }); } }); return c; } };
  const AT = require('../src/agente-texto'), val = k => usado.args[usado.args.indexOf(k) + 1];
  await AT.rodarClaudeTexto(C, 'oi', { modelo: 'opus', esforco: 'xhigh', pasta, leitura: path.join(TMP, 'img') });
  assert.equal(usado.cwd, pasta); assert.equal(val('--tools'), 'Read,Grep,Glob'); assert.equal(val('--permission-mode'), 'dontAsk'); assert.match(val('--disallowedTools'), /Read\(\*\*\/\.env\)/); assert.equal(val('--add-dir'), path.join(TMP, 'img')); assert.equal(val('--effort'), 'xhigh');
  assert.ok(fs.existsSync(path.join(pasta, 'a.txt')));
  await AT.rodarClaudeTexto(C, 'oi', {}); assert.equal(val('--tools'), ''); assert.ok(!fs.existsSync(usado.cwd), 'a pasta temporária some');
});

test('anexos: modelo em .zip aberto com segurança, documento vira texto, páginas do PDF viram imagem, e a mudança espera os arquivos', async () => {
  const Z = new (require('jszip'))(); Z.file('modelo/index.html', '<h1>Modelo</h1>'); Z.file('modelo/estilo.css', 'body{}'); Z.file('modelo/.env', 'S=1'); Z.file('modelo/instala.bat', 'x'); Z.file('modelo/node_modules/a.js', 'x'); Z.file('modelo/programa.exe', 'x'); Z.file('../fora.txt', 'x'); Z.file('modelo/a.png', Buffer.from('x'));
  const zip = await Z.generateAsync({ type: 'base64' }), jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 1, 2]).toString('base64');
  OF._t.setDep({ extrair: async f => /\.pdf$/.test(f) ? 'texto do pdf' : '' }); respostaHtml = () => pagina('Loja'); const antes = pedidosAgente.length;
  const { id } = await T.oficina_criar({ texto: 'deixa parecido', tipo: 'mudanca', projeto: 'Loja', motores: M(), esperar: true });
  const r = await T.oficina_anexar({ id, nome: 'Modelo bonito.zip', base64: zip }); assert.deepEqual([r.anexo.nome, r.anexo.pasta, r.anexo.arquivos, r.anexo.uso], ['Modelo-bonito', true, 4, 'visual']); assert.match(r.aviso, /ficaram de fora/);
  const dir = path.join(TMP, 'pessoal', 'oficina-anexos', id); assert.ok(fs.existsSync(path.join(dir, 'Modelo-bonito', 'modelo', 'index.html'))); for (const x of ['.env', 'instala.bat', 'programa.exe']) assert.ok(!fs.existsSync(path.join(dir, 'Modelo-bonito', 'modelo', x)), x); assert.ok(!fs.existsSync(path.join(dir, 'fora.txt')), 'nada sai da pasta do modelo');
  await T.oficina_anexar({ id, nome: 'layout.pdf', base64: Buffer.from('%PDF').toString('base64'), paginas: [jpg, jpg, 'data:text/html;base64,AAAA'] }); await T.oficina_anexar({ id, nome: 'layout.pdf', base64: Buffer.from('%PDF').toString('base64') });
  assert.equal(pedidosAgente.length, antes, 'nada começa antes dos arquivos chegarem');
  await assert.rejects(T.oficina_anexar({ id, nome: 'vazio.zip', base64: await new (require('jszip'))().generateAsync({ type: 'base64' }) }), /nada aproveitável/);
  await T.oficina_desenhar({ id }); await OF._t.esperar(id); const o = pedidosAgente.at(-1);
  assert.equal(o.dir, path.join(TMP, 'loja'), 'a mudança leu o projeto'); assert.match(o.prompt, /Modelo-bonito\/ \(pasta com 4 arquivos/); assert.match(o.prompt, /layout\.pdf \(o texto está em layout\.pdf\.txt\) \(as páginas como imagem: layout\.pdf\.pagina-1\.jpg a layout\.pdf\.pagina-2\.jpg\)/); assert.match(o.prompt, /layout-2\.pdf/);
  assert.deepEqual(o.imagens.map(f => path.basename(f)), ['layout.pdf.pagina-1.jpg', 'layout.pdf.pagina-2.jpg']);
  await T.oficina_anexo_mudar({ id, nome: 'layout-2.pdf', uso: 'info' }); await assert.rejects(T.oficina_anexo_mudar({ id, nome: 'layout.pdf', uso: 'x' }), /inválido/); await assert.rejects(T.oficina_anexo_mudar({ id, nome: '../x', tirar: true }), /não está/); await T.oficina_descartar({ id, confirmado: true });
});

test('prévia: página solta servida só neste PC, sem arquivos ocultos; comando só roda depois de confirmado', async () => {
  const pasta = path.join(TMP, 'site'); fs.mkdirSync(path.join(pasta, 'public'), { recursive: true }); fs.writeFileSync(path.join(pasta, 'public', 'index.html'), '<h1>oi</h1>'); fs.writeFileSync(path.join(pasta, 'public', '.env'), 'S=1'); fs.writeFileSync(path.join(pasta, 'fora.txt'), 'x');
  PV._t.setDescobrir(() => ({ arquivo: 'public/index.html' }));
  const r = await PV.abrir({ pasta }), pega = p => new Promise((ok, no) => http.get(r.url.replace(/\/$/, '') + p, s => { let t = ''; s.on('data', d => t += d); s.on('end', () => ok([s.statusCode, t])); }).on('error', no));
  assert.match(r.url, /^http:\/\/127\.0\.0\.1:\d+\/$/); assert.deepEqual(await pega('/'), [200, '<h1>oi</h1>']); assert.equal((await pega('/.env'))[0], 404); assert.equal((await pega('/%2e%2e/fora.txt'))[0], 404); assert.equal((await pega('/..%5cfora.txt'))[0], 404);
  const e = await PV.estado(pasta); assert.deepEqual([e.pronta, e.embute], [true, true]); assert.equal(PV.fechar(pasta).fechada, true); assert.equal((await PV.estado(pasta)).aberta, false);
  // servidor de verdade iniciado por comando, com o endereço descoberto pela saída
  const f = path.join(pasta, 's.js'); fs.writeFileSync(f, `require('http').createServer((q,r)=>{r.setHeader('x-frame-options','DENY');r.end('ok')}).listen(0,'127.0.0.1',function(){console.log('rodando em http://localhost:'+this.address().port+'/')})`);
  PV._t.setDescobrir(() => ({ comando: `"${process.execPath}" s.js`, url: '' }));
  const c = await PV.abrir({ pasta }); assert.equal(c.precisa_confirmar, true); assert.equal((await PV.estado(pasta)).aberta, false);
  await PV.abrir({ pasta, liberado: true }); const s = await ate(async () => { const x = await PV.estado(pasta); return x.pronta && x; }); assert.equal(s.embute, false, 'página que recusa moldura abre no navegador'); PV.fechar(pasta);
});
test.after(() => { PV.fecharTudo(); try { fs.rmSync(TMP, { recursive: true, force: true }); fs.rmdirSync(BASE); } catch (_) {} });
