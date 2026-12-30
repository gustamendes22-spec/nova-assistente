// Vitrine: a configuração lida pela foto. Um erro aqui vira anúncio errado, então o código confere o que o modelo respondeu.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const V = require('../src/vitrine-config'), X = V._t, F = require('../public/vitrine-ficha');
const jpeg = 'data:image/jpeg;base64,' + Buffer.from('ffd8ff' + '11'.repeat(40) + 'ffd9', 'hex').toString('base64');
const i = (campo, valor, trecho = valor, certeza = 'alta') => ({ campo, valor, trecho, certeza }), J = (itens, o = {}) => JSON.stringify({ tipo: 'notebook', aviso: '', itens, ...o });
test('Vitrine · as contas da configuração são do código', () => {
  for (const [a, b] of [['11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz   2.42 GHz', 'Intel Core i5-1135G7, 11ª geração'], ['Intel(R) Core(TM) i5-7200U CPU @ 2.50GHz', 'Intel Core i5-7200U, 7ª geração'], ['i7 10750H', 'Intel Core i7-10750H, 10ª geração'], ['AMD Ryzen 5 5500U with Radeon Graphics 2.10 GHz', 'AMD Ryzen 5 5500U'], ['Intel(R) Core(TM) Ultra 5 125U', 'Intel Core Ultra 5 125U'], ['i5 7ª geração', 'Intel Core i5, 7ª geração'], ['Intel Celeron N4020 CPU @ 1.10GHz', 'Intel Celeron N4020']]) assert.equal(X.cpu(a), b);
  for (const [a, b, d] of [['8,00 GB (utilizável: 7,83 GB)', '8 GB'], ['15.8 GB', '16 GB'], ['2x8GB DDR4', '16 GB DDR4'], ['5 GB', '5 GB', 1]]) { const r = X.ram(a); assert.equal(r.v, b); assert.equal(!!r.duvida, !!d); }
  for (const [a, b, d] of [['477 GB SSD NVMe', 'SSD NVMe 512 GB'], ['238 GB', '256 GB'], ['SSD 256GB + HD 1TB', 'SSD 256 GB + HD 1 TB'], ['931 GB', '1 TB'], ['200 GB', '200 GB', 1]]) { const r = X.disco(a); assert.equal(r.v, b); assert.equal(!!r.duvida, !!d, a); }
  assert.equal(X.sistema('Microsoft Windows 11 Home Single Language 23H2'), 'Windows 11 Home Single Language');
});
test('Vitrine · só entra o que está escrito na foto, e série e chave nunca voltam', () => {
  const r = X.lerResposta(J([i('Marca', 'DELL'), i('Modelo', 'Inspiron 15 3511', 'DELL Inspiron 15 3511 S/N 7XK2J93'), i('Processador', 'i5-1135G7', 'Core i5'), i('Memória RAM', '8 GB', 'RAM instalada 8,00 GB'), i('Tela', 'Full HD 15,6"', ''), i('Sistema', 'Windows 11 Pro', 'Windows 11 Pro VK7JG-NPHTM-C97JM-9MPGT-3V66T')]));
  assert.deepEqual(Object.keys(r.campos), ['Marca', 'Modelo', 'Memória RAM', 'Sistema']); assert.deepEqual(r.soltos, ['Processador', 'Tela'], 'sem prova na foto, sai'); assert.equal(r.campos.Marca.valor, 'Dell');
  assert.doesNotMatch(JSON.stringify(r), /7XK2J93|VK7JG/); assert.equal(X.lerResposta('não sei'), null);
  assert.match(X.lerResposta(J([i('Modelo', 'P75F')])).campos.Modelo.duvida, /código interno/); assert.match(X.lerResposta(J([i('Processador', 'Core i5')])).campos.Processador.duvida, /faltou o modelo/);
});
test('Vitrine · duas leituras iguais conferem; diferentes ficam vazias até ele escolher', () => {
  const a = X.lerResposta(J([i('Marca', 'Lenovo'), i('Modelo', 'IdeaPad 3'), i('Processador', 'i5-1135G7'), i('Memória RAM', '8 GB'), i('Armazenamento', '256 GB SSD'), i('Bateria', '45 Wh')])), b = X.lerResposta(J([i('Marca', 'LENOVO'), i('Modelo', 'IdeaPad 3 15ITL6'), i('Processador', '11th Gen Intel(R) Core(TM) i5-1155G7'), i('Memória RAM', '8,00 GB'), i('Armazenamento', '238 GB')]));
  const r = Object.fromEntries(X.comparar(a, b).map(x => [x.campo, x])); assert.equal(r.Marca.estado, 'certo'); assert.equal(r.Modelo.valor, 'IdeaPad 3 15ITL6'); assert.equal(r['Memória RAM'].estado, 'certo'); assert.equal(r.Armazenamento.estado, 'certo'); assert.equal(r.Armazenamento.valor, 'SSD 256 GB');
  assert.equal(r.Processador.valor, ''); assert.equal(r.Processador.estado, 'escolher'); assert.deepEqual(r.Processador.opcoes, ['Intel Core i5-1135G7, 11ª geração', 'Intel Core i5-1155G7, 11ª geração']); assert.equal(r.Bateria.estado, 'conferir');
  assert.ok(X.comparar(a, null).every(x => x.estado !== 'certo'), 'uma leitura só nunca aparece como conferida');
});
test('Vitrine · lê com dois modelos, sem trocar de conta, e apaga as fotos', async () => {
  const usou = []; let dir; const cli = { codex_status: async () => ({ login: 'chatgpt' }), execCodex: async o => { usou.push(o.modelo); dir = o.dir; assert.equal(o.sandbox, 'read-only'); assert.equal(o.imagens.length, 3); const s = JSON.parse(fs.readFileSync(o.esquemaSaida, 'utf8')); assert.deepEqual(s.required, Object.keys(s.properties)); return { ok: true, texto: J([i('Memória RAM', '8 GB')]) }; } };
  let r = await V.vitrine_config_ler({ fotos: [jpeg, jpeg, jpeg], modelo: 'gpt-6.2-sol' }, cli); assert.deepEqual(usou.sort(), ['gpt-6.2-sol', 'gpt-6.3-astra']); assert.equal(r.leituras, 2); assert.equal(r.itens[0].estado, 'certo'); assert.ok(!fs.existsSync(dir));
  r = await V.vitrine_config_ler({ fotos: [jpeg] }, { ...cli, execCodex: async o => o.modelo === 'gpt-6.3-astra' ? { ok: true, texto: J([i('Memória RAM', '8 GB')]) } : { ok: false, erro: 'x' } }); assert.equal(r.leituras, 1); assert.equal(r.itens[0].estado, 'conferir');
  await assert.rejects(V.vitrine_config_ler({ fotos: [jpeg] }, { ...cli, execCodex: async () => ({ ok: false, erro: 'Limite de uso' }) }), /Limite/); await assert.rejects(V.vitrine_config_ler({ fotos: [jpeg] }, { codex_status: async () => ({ login: 'api' }) }), /ChatGPT/); await assert.rejects(V.vitrine_config_ler({ fotos: ['file:///x'] }, cli), /inválida/);
});
test('Vitrine · avisa quando o texto dele e a foto não combinam, e a foto manda nos destaques', () => {
  const c = { Processador: 'Intel Core i5-1135G7, 11ª geração', 'Memória RAM': '8 GB', Armazenamento: 'SSD 256 GB' };
  assert.equal(F.conflitos('Notebook i5 com 8gb de ram e ssd 256', c).length, 0); assert.equal(F.conflitos('valor 1800, garantia 90 dias', c).length, 0);
  const l = F.conflitos('i7, 16gb de memória, ssd de 480gb', c); assert.equal(l.length, 3); assert.match(l[0], /você escreveu “i7” e a foto mostra/);
  assert.deepEqual(F.comConfig(['Processador: i7', 'Conservação: marcas leves'], c), ['Processador: Core i5-1135G7, 11ª geração', 'Memória RAM: 8 GB', 'Armazenamento: SSD 256 GB', 'Conservação: marcas leves']);
  assert.deepEqual(F.spec('Processador: ' + c.Processador), ['cpu', 'Intel Core i5-1135G7', '11ª geração']);
});
