// Zona azul no celular: as regras em Java (ZonaRegras/ZonaLeitor) e o que o app copia do PC. O serviço em si é testado num Android de verdade
// pelo workflow android.yml (emulador: android/teste/emulador.sh).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const R = path.join(__dirname, '..'), J = path.join(R, 'android/app/src/main/java/com/nova/carro'), W = path.join(R, 'android/app/src/main/assets');
const java = c => spawnSync(process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', c) : c, ['-version']).status === 0;
test('Zona azul no celular: quando toca, quando pergunta, prazo, falhas e leitura do site', { skip: java('javac') ? false : 'sem Java neste computador' }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-zc-')), ex = c => process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', c) : c;
  const c = spawnSync(ex('javac'), ['-encoding', 'UTF-8', '-d', d, path.join(J, 'ZonaRegras.java'), path.join(J, 'ZonaLeitor.java'), path.join(J, 'FixaRegras.java'), path.join(__dirname, 'apoio/ZonaTeste.java')], { encoding: 'utf8' }); assert.equal(c.status, 0, c.stderr);
  const r = spawnSync(ex('java'), ['-cp', d, 'com.nova.carro.ZonaTeste'], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /ok \d+/);
});
test('Zona azul no celular: lê o site com o mesmo script do PC, não paga e não guarda senha', () => {
  const s = fs.readFileSync(path.join(W, 'zona-leitura.js'), 'utf8').replace(/\r/g, ''), pc = require('../src/zonaportal')._t.script('@@', true).replace(/\r/g, '').replace(/\("@@", true\)$/, '(__PLACA__, __PESQUISAR__)');
  assert.ok(s.includes(pc), 'rode node android/gerar-nucleo.js'); const f = ['Vigia', 'Zona', 'ZonaLogin', 'ZonaLeitor', 'WidgetZona'].map(x => fs.readFileSync(path.join(J, x + '.java'), 'utf8')).join('\n') + s;
  assert.doesNotMatch(f, /gerar e-?tiquete|setHttpAuth|onReceivedSslError|\.proceed\(/i); assert.doesNotMatch(f, /type=password[^;]{0,60}\.value/);
  assert.match(fs.readFileSync(path.join(R, 'android/app/build.gradle'), 'utf8'), /'"https:\/\/www\.estacionamentofacil\.com\.br\/efacil\/\?actusuario\/regularizaV2"'/); assert.equal(require('../src/zonaazul').PORTAL, 'https://www.estacionamentofacil.com.br/efacil/?actusuario/regularizaV2');
});
