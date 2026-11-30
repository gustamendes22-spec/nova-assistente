// Gera o núcleo do app do carro a partir do MESMO desenho da NOVA do PC (public/index.html + public/orb-gl.js),
// sem alterar nada no PC. Rode: node android/gerar-nucleo.js
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), saida = path.join(__dirname, 'app/src/main/assets/www');
const html = fs.readFileSync(path.join(raiz, 'public/index.html'), 'utf8');
const ini = html.indexOf('let t = 0, level = 0, targetLevel = 0;');
const fimDraw = html.indexOf('let ORB_BK = null, orbLast = 0;');
const iniDraw = html.indexOf('function drawOrb(now = 0){');
const fim = html.indexOf('requestAnimationFrame(drawOrb);', iniDraw + 40);
if (ini < 0 || fimDraw < 0 || iniDraw < 0 || fim < 0) throw new Error('não achei o desenho do núcleo no index.html');
let partes = html.slice(ini, fimDraw).replace("const OURO = () => document.documentElement.classList.contains('ouro');", 'const OURO = () => true;');
let draw = html.slice(iniDraw, fim);
// ritmo do carro: 30 quadros/s com o app na tela; nada de economia do PC (foco da janela, bateria)
draw = draw.replace(/const fpsAlvo = window\.novaOrbFps\(\);[\s\S]*?orbLast = now;\s*\/\/ até 10[^\n]*\n/, m => {
  if (!/dtk = Math\.min\(10/.test(m)) throw new Error('trecho do ritmo mudou');
  return `if (document.hidden || now - orbLast < 1000 / 30 - 2) return;
  const dtReal = Math.min(.5, Math.max(0, (now - orbLast) / 1000));
  const dtk = Math.min(10, (now - orbLast) / 16.7) || 1; orbLast = now;\n`; });
draw = draw.replace("if (window.__jvGirar) window.__jvGirar(dtReal, state !== 'idle');", '');
// a voz de verdade (volume do microfone/da fala) mexe no núcleo
draw = draw.replace('const want = Math.min(1.3, want0', 'const want = Math.min(1.3, want0 + (window.__vozNivel || 0) * .5');
if (!/__vozNivel/.test(draw)) throw new Error('não liguei o nível da voz');
const js = `/* GERADO por android/gerar-nucleo.js a partir de public/index.html — não edite aqui. */
(function () {
const cv = document.getElementById('orb');
const cx = (() => { if (window.OrbGL) { try { const g = OrbGL.criar(cv); if (g) return g; } catch (e) {} } return cv.getContext('2d'); })();
const novoCaminho = () => cx.novaPath ? cx.novaPath() : new Path2D();
const ORB_LOG = 840;
function orbTamanho(){ const r = cv.getBoundingClientRect(); if (!r.width) return;
  const alvo = Math.max(256, Math.min(ORB_LOG, Math.round(r.width * (window.devicePixelRatio || 1))));
  if (cv.width !== alvo) { cv.width = alvo; cv.height = alvo; } }
addEventListener('resize', orbTamanho); setTimeout(orbTamanho, 0);
let state = 'idle';
window.nucleoEstado = s => { state = s; };
${partes}
let ORB_BK = null, orbLast = 0;
${draw}
requestAnimationFrame(drawOrb);
})();
`;
fs.writeFileSync(path.join(saida, 'nucleo.js'), js);
fs.copyFileSync(path.join(raiz, 'public/orb-gl.js'), path.join(saida, 'orb-gl.js'));
console.log('núcleo gerado:', js.length, 'bytes');
