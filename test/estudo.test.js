// Modo estudo: a programação é conta do código, a IA é simulada; nada de rede.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const tools = require('../src/tools'), estudo = require('../src/estudo'), T = estudo.TOOLS, t = estudo._t;

const AULA = { abertura: 'Hoje você soma.', partes: [{ titulo: 'Somar', texto: 'Use **SOMA**.', exemplo: '=SOMA(A1:A3)', pergunta: { texto: 'Qual soma?', opcoes: ['SOMA', 'SE', 'HOJE'], correta: 0, porque: 'Soma os valores.' } }], resumo: ['SOMA soma'], exercicios: [{ enunciado: 'Some', resposta: '3' }], cartoes: [{ frente: 'O que faz SOMA?', verso: 'Soma' }, { frente: 'Intervalo?', verso: 'A1:A3' }], fontes: [{ titulo: 'Boa', url: 'https://ok.com/a' }, { titulo: 'Falsa', url: 'https://ok.com/404' }] };
const CURSO = { visao: 'Você vai somar.', modulos: [{ nivel: 'intermediario', titulo: 'Tabelas', objetivo: 'x', aulas: [{ titulo: 'Filtrar', resumo: 'r', topicos: ['f'], fontes: [] }] }, { nivel: 'basico', titulo: 'Contas', objetivo: 'x', aulas: [{ titulo: 'Somar vendas', resumo: 'r', topicos: ['SOMA'], fontes: [{ titulo: 'Boa', url: 'https://ok.com/a' }, { titulo: 'Falsa', url: 'https://ok.com/404' }] }, { titulo: 'Média', resumo: 'r', topicos: ['MÉDIA'], fontes: [{ titulo: 'Interna', url: 'http://127.0.0.1/x' }] }] }], fontes: [{ titulo: 'Boa', url: 'https://ok.com/a', porque: 'clara' }] };
const Q = n => ({ tipo: 'marcar', pergunta: 'P' + n, opcoes: ['a', 'b', 'c', 'd'], correta: n % 4, explicacao: 'porque sim', topico: n === 0 ? 'SOMA' : 'Outro' });
let pedidos = [], conf = {}, falhar = '', abertos = [];
const responde = p => /Monte um curso/.test(p) ? CURSO : /Escreva a aula|revisão curta/.test(p) ? AULA : /Crie uma prova/.test(p) ? { questoes: [Q(0), Q(1), Q(2), { tipo: 'escrever', pergunta: 'Explique', esperado: 'GABARITO SECRETO', topico: 'SOMA' }] } : /Corrija as respostas/.test(p) ? { correcao: [{ n: 4, nota: 8, comentario: 'Boa.' }] } : 'Porque sim.';
function prepara() {
  t.dep.raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-estudo-t-')); conf = {}; pedidos = []; falhar = ''; abertos = []; t.JOBS.clear();
  tools.getConfig = () => conf; tools.saveConfig = () => {}; t.dep.memoria = async () => {}; t.dep.abrir = async c => { abertos.push(c); return {}; };
  const roda = quem => async (X, prompt, op, reg) => { pedidos.push({ quem, prompt, op }); if (falhar) throw new Error(falhar); const r = responde(prompt); return { texto: typeof r === 'string' ? r : '```json\n' + JSON.stringify(r) + '\n```', modelo: op.modelo }; };
  t.dep.AT = () => ({ rodarClaudeTexto: roda('claude'), rodarCodexTexto: roda('codex') }); t.dep.claude = () => ({ jobs: [] }); t.dep.codex = () => ({});
  t.dep.precos = () => ({ urlSegura: async u => { if (/127\.0\.0\.1/.test(u)) throw new Error('interno'); } }); t.dep.fetch = async u => ({ status: /404/.test(u) ? 404 : 200, body: null });
}
async function criado(op = {}) { prepara(); const r = await T.estudo_criar({ tema: 'Excel básico', minutos_dia: 30, dias_semana: [0, 1, 2, 3, 4, 5, 6], prazo_semanas: 2, ...op }); await t.esperar(); return r.slug; }

test('estudo: monta com o modelo escolhido, tira link que não existe e programa por ordem de nível', async () => {
  const s = await criado({ motores: { pesquisa: { m: 'sol', e: 'high' }, aulas: { m: 'opus', e: 'low' } }, sites: 'https://www.ok.com/x  outra.org' }), p = t.ler(s);
  assert.equal(p.status, 'ativo'); assert.equal(pedidos[0].quem, 'codex'); assert.equal(pedidos[0].op.web, true); assert.equal(pedidos[1].quem, 'claude'); assert.match(pedidos[0].prompt, /SOMENTE nestes sites: ok\.com, outra\.org/);
  assert.deepEqual(p.modulos.map(m => m.titulo), ['Contas', 'Tabelas']); assert.deepEqual(p.modulos[0].aulas[0].fontes.map(f => f.url), ['https://ok.com/a']); assert.equal(p.modulos[0].aulas[1].fontes.length, 0);
  const itens = p.cronograma.flatMap(c => c.itens.map(i => i.ref)); assert.deepEqual(itens, ['M1A1', 'M1A2', 'M1', 'M2A1', 'M2']); assert.equal(p.cronograma[0].data, t.dia()); assert.ok(p.cronograma.every(c => c.data <= p.fim));
  assert.ok(t.lerAula(s, 'M1A1'), 'a primeira aula já fica escrita');
});
test('estudo: erro do modelo aparece e não troca de IA sozinho; dá para tentar com outro', async () => {
  prepara(); falhar = 'Limite do Codex.'; const { slug } = await T.estudo_criar({ tema: 'X', motores: { pesquisa: { m: 'sol' } } }); await t.esperar();
  const v = await T.estudo_ver({ slug }); assert.equal(v.status, 'erro'); assert.match(v.erro, /Limite/); assert.equal(pedidos.length, 1);
  falhar = ''; await T.estudo_tentar({ slug, motores: { pesquisa: { m: 'sonnet' } } }); await t.esperar(); assert.equal(pedidos[1].quem, 'claude'); assert.equal(t.ler(slug).status, 'ativo');
});
test('estudo: a pesquisa que parou quando a NOVA fechou não fica montando para sempre', async () => {
  const s = await criado(); t.mudar(s, p => { p.status = 'pesquisando'; }); assert.equal((await T.estudo_ver({ slug: s })).status, 'erro');
});
test('estudo: concluir aula guarda anotação, cria cartões para amanhã uma vez só e adianta a próxima', async () => {
  const s = await criado(); const r = await T.estudo_concluir_aula({ slug: s, id: 'M1A1', anotacoes: 'lembrar' }); assert.equal(r.cartoes_novos, 2); await T.estudo_reabrir_aula({ slug: s, titulo: 'Somar vendas' }); assert.equal((await T.estudo_concluir_aula({ slug: s, id: 'M1A1' })).cartoes_novos, 0);
  await t.esperar(); const p = t.ler(s); assert.equal(p.modulos[0].aulas[0].anotacoes, 'lembrar'); assert.equal(p.cartoes.length, 2); assert.equal(p.cartoes[0].proxima, t.somaDias(t.dia(), 1)); assert.ok(t.lerAula(s, 'M1A2'));
});
test('estudo: a prova não manda o gabarito; o erro vira uma revisão e um cartão sem refazer a programação', async () => {
  const s = await criado(), { id } = await T.estudo_prova({ slug: s, tipo: 'modulo', ref: 'M1', formato: 'misturada', quantas: 4 }); await t.esperar();
  const v = await T.estudo_prova_ver({ slug: s, id }); assert.equal(v.status, 'pronta'); assert.doesNotMatch(JSON.stringify(v), /correta|SECRETO|porque sim/);
  const antes = t.ler(s).cronograma.map(c => c.data); await T.estudo_corrigir({ slug: s, prova_id: id, respostas: [3, 1, 2, 'minha resposta'] }); await t.esperar();
  const f = await T.estudo_prova_ver({ slug: s, id }), p = t.ler(s); assert.equal(f.status, 'feita'); assert.equal(f.resultado.nota, 70); assert.equal(p.modulos[0].prova.nota, 70); assert.equal(p.revisoes.length, 1); assert.equal(p.revisoes[0].topico, 'SOMA'); assert.equal(p.cartoes.filter(c => c.prova).length, 1);
  assert.ok(antes.every(d => p.cronograma.some(c => c.data === d))); const a = await T.estudo_abrir_aula({ slug: s, id: p.revisoes[0].id }); assert.ok(a.preparando); await t.esperar(); assert.equal((await T.estudo_abrir_aula({ slug: s, id: p.revisoes[0].id })).revisao, true);
});
test('estudo: letras faladas também corrigem', async () => { const s = await criado(), { id } = await T.estudo_prova({ slug: s, tipo: 'livre', tema: 'soma', quantas: 3 }); await t.esperar(); const r = await T.estudo_corrigir({ slug: s, prova_id: id, respostas: 'a b c' }); assert.equal(r.nota, 100); });
test('estudo: dúvida leva a aula e o trecho, guarda a resposta, e falha não se perde', async () => {
  const s = await criado(); await T.estudo_duvida({ slug: s, aula: 'M1A1', texto: 'por quê?', trecho: 'Use SOMA' }); await t.esperar(); let d = t.ler(s).duvidas.M1A1; assert.equal(d[0].r, 'Porque sim.'); assert.match(pedidos.at(-1).prompt, /Use SOMA[\s\S]*A AULA/);
  falhar = 'caiu'; await T.estudo_duvida({ slug: s, aula: 'M1A1', texto: 'e agora?' }); await t.esperar(); falhar = ''; await T.estudo_duvida({ slug: s, aula: 'M1A1', texto: 'e agora?' }); await t.esperar(); d = t.ler(s).duvidas.M1A1; assert.equal(d.length, 2); assert.ok(d[1].r);
});
test('estudo: mover de dia, mudar o prazo e não mover para o passado', async () => {
  const s = await criado(), d = t.somaDias(t.dia(), 20); await T.estudo_mover({ slug: s, tipo: 'aula', ref: 'M1A1', data: d }); let p = t.ler(s); assert.equal(p.cronograma.at(-1).itens.at(-1).ref, 'M1A1'); assert.equal(p.fim, d);
  await assert.rejects(T.estudo_mover({ slug: s, tipo: 'aula', ref: 'M1A2', data: '2020-01-01' }), /ainda vem/); await T.estudo_ajustar({ slug: s, dias_semana: [1], prazo_semanas: 6 }); p = t.ler(s); const seg = p.cronograma.map(c => new Date(c.data + 'T12:00').getDay()); assert.ok(seg.every(x => x === 1));
});
test('estudo: a planilha do Excel tem tudo e nunca passa por cima da anterior', async () => {
  const s = await criado(); await T.estudo_concluir_aula({ slug: s, id: 'M1A1' }); const a = await T.estudo_planilha({ slug: s }), b = await T.estudo_planilha({ slug: s }); assert.notEqual(a.arquivo, b.arquivo); assert.equal(abertos.length, 2);
  const w = new (require('exceljs')).Workbook(); await w.xlsx.readFile(a.arquivo); const f = w.getWorksheet('Programação'); assert.equal(f.rowCount, 6); assert.equal(f.getCell('C2').value, 'Somar vendas'); assert.equal(f.getCell('G2').value, 'Sim'); assert.equal(f.getCell('A2').value.toISOString().slice(0, 10), t.dia());
});
test('estudo: estudos antigos continuam abrindo, com a aula em .md', async () => {
  prepara(); const d = path.join(t.dep.raiz, 'velho'); fs.mkdirSync(path.join(d, 'aulas'), { recursive: true });
  fs.writeFileSync(path.join(d, 'plano.json'), JSON.stringify({ slug: 'velho', tema: 'Velho', horas_semana: 5, dias_semana: [1, 3], prazo_semanas: 4, inicio: t.dia(), fim: t.somaDias(t.dia(), 27), status: 'ativo', modulos: [{ id: 'M1', nivel: 'basico', titulo: 'Um', prova: { feita: false }, aulas: [{ id: 'M1A1', titulo: 'Primeira', resumo: '', topicos: [], fontes: [], minutos: 60, feita: false }] }], provasNivel: {}, revisoes: [], cronograma: [{ data: t.dia(), itens: [{ tipo: 'aula', ref: 'M1A1' }] }] }));
  fs.writeFileSync(path.join(d, 'aulas', 'M1A1 - Primeira.md'), '# Primeira\n\n_Velho · Um_\n\nTexto antigo da aula.\n\n## Minhas anotações\nx'); conf.estudos = { lista: [{ slug: 'velho', tema: 'Velho' }], ativo: 'velho' };
  const v = await T.estudo_ver({}); assert.equal(v.minutos, 150); const a = await T.estudo_abrir_aula({}); assert.equal(a.conteudo.partes[0].texto, 'Texto antigo da aula.');
});
test('estudo: nome de pasta não escapa e resposta fora do formato não vira questão', () => { assert.throws(() => t.ler('../x'), /inválido/); assert.equal(t.questao({ pergunta: 'x', opcoes: ['a', 'b'], correta: 5 }), null); assert.equal(t.questao({ pergunta: 'x', opcoes: ['a', 'b'], correta: 'B' }).correta, 1); assert.deepEqual(t.limpaSites('https://www.a.com/x, b.org lixo'), ['a.com', 'b.org']); });
