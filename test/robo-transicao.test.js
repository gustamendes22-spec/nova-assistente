// O robô de verdade numa janela do Windows, filmado: do quadro para o painel e de volta, sem tranco (a janela não muda de lugar nem de tamanho).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const J = require('../src/robo-janela');
test('janela do robô: sempre do mesmo tamanho; só a forma muda, e nunca sai da tela', () => {
  const tela = { x: 0, y: 0, width: 1536, height: 864 }, js = new Set();
  for (const e of Object.keys(J.NOTCH)) for (const x of [undefined, 0, 0.1, 0.5, 0.93, 1]) {
    const l = J.lugar(e, tela, x), ini = l.janela.x + l.forma.x; js.add(l.janela.width + 'x' + l.janela.height);
    assert.ok(l.forma.x >= 0 && l.forma.x + l.forma.width <= l.janela.width, e + x); assert.ok(ini >= 0 && ini + l.forma.width <= 1536, e + x);
    if (x === undefined) assert.equal(ini + l.forma.width / 2, 768, 'no meio');
  }
  assert.equal(js.size, 1); assert.equal(J.lugar('xx', tela).estado, 'small'); assert.equal(J.lugar(true, tela).estado, 'big');
  for (const x of [0.2, 0.5, 0.8]) assert.equal(J.lugar('small', tela, x).janela.x, J.lugar('big', tela, x).janela.x, 'abrir não mexe a janela');
  // arrastar soma, para na borda e volta
  let f = 0.5; for (let i = 0; i < 40; i++) f = J.arrastar('small', tela, f, 50); assert.equal(J.lugar('small', tela, f).janela.x + J.lugar('small', tela, f).forma.x, 1536 - 312); assert.ok(J.arrastar('small', tela, f, -100) < f);
  // tela menor que o painel
  const p = J.lugar('big', { x: 0, y: 0, width: 1024, height: 768 }); assert.deepEqual([p.janela.x, p.janela.width, p.forma.x, p.forma.width], [0, 1024, 0, 1024]);
  // aplicar: não repete a mesma forma nem move sem precisar; nav troca a janela e tira o recorte
  const log = []; let b = { x: 0, y: 0, width: 1, height: 1 }; const w = { getBounds: () => b, setBounds: n => { b = n; log.push('lugar'); }, setShape: s => log.push(s.length ? 'forma' : 'livre') };
  J.aplicar(w, J.lugar('small', tela)); J.aplicar(w, J.lugar('small', tela)); J.aplicar(w, J.lugar('big', tela)); J.aplicar(w, J.lugar('nav', tela, 0.5, { x: 1100, y: 0, width: 400, height: 800 })); J.aplicar(w, J.lugar('small', tela));
  assert.deepEqual(log, ['livre', 'lugar', 'forma', 'forma', 'livre', 'lugar', 'livre', 'livre', 'lugar', 'forma']);
});
let electron = ''; try { electron = require('electron'); } catch (_) {}
test('Robô · filmado no Windows: abre, vira painel e volta sem tranco', { skip: process.platform !== 'win32' || typeof electron !== 'string' || !fs.existsSync(electron), timeout: 240000 }, async t => {
  const modos = process.env.NOVA_ROBO_COMPARA ? ['antes', 'agora'] : ['agora'];
  for (const modo of modos) {
    const P = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-robo-')), arq = n => path.join(P, n), espera = async (n, s = 60) => { const t0 = Date.now(); while (!fs.existsSync(arq(n))) { if (fs.existsSync(arq('erro'))) throw Error(fs.readFileSync(arq('erro'), 'utf8')); if (Date.now() - t0 > s * 1000) throw Error('esperando ' + n); await new Promise(r => setTimeout(r, 20)); } await new Promise(r => setTimeout(r, 30)); const x = fs.readFileSync(arq(n), 'utf8'); fs.unlinkSync(arq(n)); return JSON.parse(x); };
    const env = { ...process.env, ROBO_PASTA: P, ROBO_MODO: modo }; delete env.ELECTRON_RUN_AS_NODE;
    const app = spawn(electron, [path.join(__dirname, 'apoio', 'robo-transicao.js')], { env, stdio: 'ignore' }); t.after(() => { app.kill(); });
    const ini = await espera('pronto', 90), E = ini.escala, W = Math.min(1100, ini.tela.width), X = Math.round((ini.tela.width - W) / 2 * E), ordem = async c => { fs.writeFileSync(arq('ordem.tmp'), c); fs.renameSync(arq('ordem.tmp'), arq('ordem')); return espera('feito'); };
    t.diagnostic(modo + ': ' + JSON.stringify(ini));
    const filma = async (nome, codigo) => {
      const p = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'apoio', 'filma-tela.ps1'), '-X', X, '-W', Math.round(W * E), '-H', Math.round(660 * E), '-Ms', 1500, '-Saida', arq(nome), '-Sinal', arq('filmando')], { stdio: 'ignore' }), fim = new Promise(r => p.on('exit', r));
      await espera('filmando', 60); await new Promise(r => setTimeout(r, 200)); const f = await ordem(codigo); await fim; assert.deepEqual(f.erros || [], [], 'erro na página'); assert.ok(!f.erro, f.erro);
      const q = fs.readFileSync(arq(nome + '.txt'), 'utf8').trim().split(/\r?\n/).map(l => l.split(' ').map(Number)).map(([tt, a, b, h], i) => ({ i, t: tt - f.t, a, b, h, larg: b - a, meio: (a + b) / 2 }));
      t.diagnostic(modo + ' ' + nome + ' (' + q.length + ' fotos): ' + q.filter((x, i) => !i || x.a !== q[i - 1].a || x.b !== q[i - 1].b || x.h !== q[i - 1].h).map(x => `${x.t}:${x.a}-${x.b}/${x.h}`).join(' '));
      if (process.env.NOVA_TESTE_FOTO) { const mud = q.filter((x, i) => i && (x.a !== q[i - 1].a || x.b !== q[i - 1].b || x.h !== q[i - 1].h)).slice(0, 5); for (const x of mud) console.log('FOTO ' + modo + '-' + nome + '-' + x.i + ' ' + fs.readFileSync(arq(nome + '-' + x.i + '.jpg')).toString('base64')); }
      return q;
    };
    const quadro = await filma('abre', '(async()=>{const t=Date.now();abrirPainel();return t})()');
    const cresce = await filma('cresce', '(()=>{document.getElementById("bPainel").click();return 1})()'), encolhe = await filma('encolhe', '(()=>{document.getElementById("bPainel").click();return 1})()');
    if (modo === 'agora') {
      // onde é transparente, o clique passa para o programa de trás; em cima do robô, fica nele
      const est = await ordem('hwnd'), { hwnd } = est; t.diagnostic('agora janela: ' + JSON.stringify(est)); if (process.env.NOVA_TESTE_FOTO) console.log('FOTO agora-parado ' + fs.readFileSync(arq('encolhe-3.jpg')).toString('base64')); const dono = (x, y) => require('child_process').execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -Namespace N -Name W -MemberDefinition '[StructLayout(LayoutKind.Sequential)]public struct P{public int x;public int y;}[DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(P p);[DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr h,uint f);[DllImport("user32.dll")]public static extern int GetWindowThreadProcessId(IntPtr h,out int p);[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int i);'; $q=0; $p=New-Object N.W+P; $p.x=${Math.round(x * E)}; $p.y=${Math.round(y * E)}; $h=[N.W]::GetAncestor([N.W]::WindowFromPoint($p),2); $h.ToInt64(); [N.W]::GetWindowThreadProcessId($h,[ref]$q)|Out-Null; (Get-Process -Id $q).ProcessName; ([N.W]::GetWindowLong($h,-20) -band 8)`], { encoding: 'utf8' }).trim().split(/\s+/);
      const c = ini.tela.width / 2; const em = dono(c, 100); assert.equal(em[0], hwnd, 'em cima do quadro está: ' + em.join(' ')); assert.notEqual(dono(c, 400)[0], hwnd, 'embaixo do quadro o clique passa'); assert.notEqual(dono(c - 450, 60)[0], hwnd, 'do lado do quadro o clique passa');
      // arrastado para o lado: o desenho vai junto com a janela
      await ordem('lado 0.65'); const lado = await filma('lado', '1'); assert.ok(Math.abs(lado.at(-1).a - (W / 2 + 0.15 * ini.tela.width - 324) * E) <= 6 * E, 'arrastado: ' + JSON.stringify(lado.at(-1)));
    }
    fs.writeFileSync(arq('ordem'), 'sair');
    if (modo !== 'agora') continue;
    // o meio nunca sai do lugar e o tamanho só anda para um lado
    const meio = W * E / 2, folga = 6 * E;
    for (const [nome, q, s] of [['abre', quadro, 1], ['cresce', cresce, 1], ['encolhe', encolhe, -1]]) {
      for (const x of q) if (x.a >= 0) assert.ok(Math.abs(x.meio - meio) <= folga, `${nome}: aos ${x.t} ms o robô foi para o lado (${x.a}-${x.b})`);
      for (let i = 1; i < q.length; i++) { assert.ok((q[i].larg - q[i - 1].larg) * s >= -folga || q[i].a < 0 && s < 0, `${nome}: aos ${q[i].t} ms a largura voltou`); assert.ok((q[i].h - q[i - 1].h) * s >= -folga, `${nome}: aos ${q[i].t} ms a altura voltou`); }
    }
    assert.ok(cresce.at(-1).larg > 960 * E && encolhe.at(-1).larg < 660 * E, 'chegou no tamanho');
  }
});
