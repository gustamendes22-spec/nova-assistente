// A conta do GitHub no modo trabalho: login do próprio Git, só leitura, sem guardar a chave. Tudo de mentira: nem rede, nem conta.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-gh-')), B = require('../src/pessoal-base'), dev = require('../src/dev'), G = require('../src/github-conta'), T = require('../src/oficina').TOOLS;
B.setBase(path.join(TMP, 'pessoal')); dev.setRegFile(path.join(TMP, 'projetos.json'));
const CH = 'segredo-que-nao-pode-aparecer'; let guardado = null, janela = null, vale = CH, git = [], rotas = [];
const rp = (n, o = {}) => ({ full_name: 'gus/' + n, name: n, owner: { login: 'gus' }, private: true, pushed_at: '2026-12-01T10:00:00Z', size: 5, permissions: { push: true }, ...o });
const TODOS = [...Array(100).keys()].map(i => rp('r' + i)).concat([rp('Loja'), rp('vazio', { size: 0 }), rp('Loja', { full_name: 'outra/Loja', owner: { login: 'outra' }, private: false, permissions: { push: false } })]);
Object.assign(G._t.dep, { gh: async () => ({ ok: false, out: '' }),
  git: async (a, o) => { git.push(a[1]); if (a[1] === 'approve') guardado = CH; if (a[1] === 'reject') guardado = null; if (a[1] !== 'fill') return { ok: true, out: '' }; const s = o.env.GCM_INTERACTIVE === 'auto' ? guardado || janela : guardado; return { ok: !!s, out: s ? `protocol=https\nhost=github.com\nusername=gus\npassword=${s}\n` : '' }; },
  fetch: async (u, o) => { rotas.push(u); const ok = o.headers.Authorization === 'Bearer ' + vale, p = +(u.match(/[?&]page=(\d+)/) || [])[1]; return { ok, status: ok ? 200 : 401, json: async () => /\/user$/.test(u) ? { login: 'gus' } : /commits/.test(u) ? [{ sha: 'abcdef123', commit: { message: 'Primeira\n\nx', committer: { date: '2026-12-01T10:00:00Z' } } }] : TODOS.slice((p - 1) * 100, p * 100) }; } });
test('GitHub: antes de conectar nada é lido; conectar sem login abre a janela, e desistir explica', async () => {
  assert.equal((await T.oficina_github_repos()).ligado, false); assert.equal(git.length, 0); await assert.rejects(T.oficina_github_conectar(), /não foi concluído/);
});
test('GitHub: login velho é trocado, a lista vem inteira com os privados, e a chave não fica em arquivo', async () => {
  guardado = 'velho'; janela = CH; const r = await T.oficina_github_conectar(); assert.ok(git.includes('reject') && git.includes('approve')); assert.equal(r.repos.length, 103); assert.equal(r.usuario, 'gus'); assert.ok(r.repos[0].privado);
  for (const f of fs.readdirSync(path.join(TMP, 'pessoal'))) assert.ok(!fs.readFileSync(path.join(TMP, 'pessoal', f), 'utf8').includes(CH)); assert.ok(!JSON.stringify(r).includes(CH)); assert.ok(rotas.every(u => !u.includes(CH)));
});
test('GitHub: abrir um repositório põe na lista sem baixar; nome igual de outro dono não se mistura', async () => {
  const a = await T.oficina_github_usar({ repo: 'gus/Loja' }), b = await T.oficina_github_usar({ repo: 'outra/Loja' }); assert.notEqual(a.chave, b.chave); assert.equal((await T.oficina_github_usar({ repo: 'gus/loja' })).chave, a.chave);
  const L = (await T.oficina_inicio()).projetos, x = L.find(p => p.chave === a.chave), y = L.find(p => p.chave === b.chave); assert.deepEqual([x.repo, x.gh, x.no_pc, y.repo, y.gh], ['gus/Loja', 'ramo', false, 'outra/Loja', 'pc']);
  assert.equal((await T.oficina_projeto({ nome: a.chave })).historico[0].texto, 'Primeira'); await assert.rejects(T.oficina_github_usar({ repo: 'gus/vazio' }), /vazio/); await assert.rejects(T.oficina_github_usar({ repo: 'x/y' }), /não está na sua lista/);
});
test('GitHub: login que venceu depois mostra a lista guardada e avisa; desconectar limpa', async () => {
  vale = 'outra'; const r = await T.oficina_github_repos({ atualizar: true }); assert.ok(r.venceu && r.repos.length === 103); await T.oficina_github_desligar(); assert.equal((await T.oficina_github_repos()).ligado, false);
});
