// Gera o núcleo do app do carro a partir do MESMO desenho da NOVA do PC (public/index.html + public/orb-gl.js),
// sem alterar nada no PC. Rode: node android/gerar-nucleo.js
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..'), saida = path.join(__dirname, 'app/src/main/assets/www');
const html = fs.readFileSync(path.join(raiz, 'public/index.html'), 'utf8');
const ini = html.indexOf('let t = 0, level = 0, targetLevel = 0;');
const fimDraw = html.indexOf('let ORB_BK = null, orbLast = 0;');
const iniDraw = html.indexOf('let quadroClassico = 0;');
const fim = html.indexOf('\niniciarClassico();', iniDraw);
if (ini < 0 || fimDraw < 0 || iniDraw < 0 || fim < 0) throw new Error('não achei o desenho do núcleo no index.html');
let partes = html.slice(ini, fimDraw).replace("const OURO = () => document.documentElement.classList.contains('ouro');", 'const OURO = () => true;');
let draw = html.slice(iniDraw, fim);
// ritmo do carro: 30 quadros/s com o app na tela; nada de economia do PC (foco da janela, bateria)
draw = draw.replace(/const fpsAlvo = window\.novaOrbFps\(\);[\s\S]*?orbLast = now;\s*\/\/ até 10[^\n]*\n/, m => {
  if (!/dtk = Math\.min\(10/.test(m)) throw new Error('trecho do ritmo mudou');
  return `if (window.__nucleoNuvem || document.hidden || now - orbLast < 1000 / 30 - 2) return;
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
iniciarClassico();
})();
`;
fs.writeFileSync(path.join(saida, 'nucleo.js'), js);
fs.copyFileSync(path.join(raiz, 'public/orb-gl.js'), path.join(saida, 'orb-gl.js'));
console.log('núcleo gerado:', js.length, 'bytes');

// ---------- núcleo "nuvem de pontos" (o padrão do PC desde a v2.59) ----------
// Mesmo arquivo do PC (public/nova-nucleo.js), com o que é do celular: caixa #orbBox, tamanho da caixa, menos pontos,
// voz de verdade (volume do microfone/da fala), 30 quadros/s e nada quando o app está escondido.
// Sem WebGL, ela desiste sozinha e o núcleo clássico (nucleo.js) volta a desenhar.
let nv = fs.readFileSync(path.join(raiz, 'public/nova-nucleo.js'), 'utf8');
const troca = (de, para) => { if (!nv.includes(de)) throw new Error('nova-nucleo.js mudou: ' + de.slice(0, 60)); nv = nv.split(de).join(para); };
troca("if (!window.__nucleoNuvem) return;", "window.__nucleoNuvem = true;");
troca("document.getElementById('orbbox')", "document.getElementById('orbBox')");
nv = nv.replace(/css\.textContent = `[\s\S]*?`;/, () => "css.textContent = `canvas#nuvem{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:118%;height:118%;pointer-events:none} html.nucleo-nuvem canvas#orb{opacity:0}`;");
if (!/width:118%/.test(nv)) throw new Error('não troquei o estilo da nuvem');
troca("const NV = 34000,", "const NV = 24000,");
troca("const estadoAgora = () => { try { return state; } catch (_) { return 'idle'; } };", "let estadoCel = 'idle'; const antes = window.nucleoEstado; window.nucleoEstado = s => { estadoCel = s; if (antes) antes(s); }; const estadoAgora = () => estadoCel;");
troca("let fps = window.novaOrbFps ? window.novaOrbFps() : 30;", "if (document.hidden) { ult = agora; return; } let fps = 30;");
troca("const vozAlvo = st === 'speaking' ?", "const vozAlvo = (window.__vozNivel || 0) * .8 + (st === 'speaking' && !window.__vozNivel) *");
troca("Math.max(0, .55 + .45 * Math.sin(tt * 9.1) * Math.sin(tt * 2.3) + .25 * Math.sin(tt * 17.7)) : 0;", "Math.max(0, .55 + .45 * Math.sin(tt * 9.1) * Math.sin(tt * 2.3) + .25 * Math.sin(tt * 17.7));");
const nuvem = `/* GERADO por android/gerar-nucleo.js a partir de public/nova-nucleo.js — não edite aqui. */\n` + nv;
fs.writeFileSync(path.join(saida, 'nuvem.js'), nuvem);
// os outros desenhos (Véu, Eclipse): a mesma fórmula do PC, com menos pontos para a placa do celular
let ds = fs.readFileSync(path.join(raiz, 'public/nova-nucleo-desenhos.js'), 'utf8').replace(/\r/g, ''), trocados = 0;
ds = ds.replace(/\bn: (\d{5})\b/g, (_, n) => { trocados++; return 'n: ' + Math.round(n * 24 / 34); });
if (trocados !== 3) throw new Error('nova-nucleo-desenhos.js mudou');
fs.writeFileSync(path.join(saida, 'nucleos.js'), '/* GERADO por android/gerar-nucleo.js a partir de public/nova-nucleo-desenhos.js — não edite aqui. */\n' + ds);
console.log('nuvem gerada:', nuvem.length, 'bytes');

// ---------- o que é igual ao PC: marca, letras, microfone, leitor da agenda e o texto das aulas ----------
for (const f of ['cavalo-luz.svg', 'cavalo-luz-pequeno.svg', 'nova-mic.js', 'agenda-frase.js', 'pedidos-simples.js', 'fontes/arreio.woff2', 'fontes/archivo.woff2']) fs.copyFileSync(path.join(raiz, 'public', f), path.join(saida, path.basename(f)));
const est = fs.readFileSync(path.join(raiz, 'public/estudo.js'), 'utf8').replace(/\r/g, ''), a0 = est.indexOf('function md(t) {'), a1 = est.indexOf('\n}\n', a0);
if (a0 < 0 || a1 < 0) throw new Error('não achei o md() no estudo.js');
fs.writeFileSync(path.join(saida, 'md.js'), "/* GERADO por android/gerar-nucleo.js a partir de public/estudo.js — não edite aqui. */\nconst md = (() => {\nconst esc = s => String(s ?? '').replace(/[&<>\"']/g, c => '&#' + c.charCodeAt(0) + ';');\n" + est.slice(a0, a1 + 3) + 'return md;\n})();\n');
console.log('marca, letras, microfone, agenda e aulas copiados');

// ---------- zona azul: o mesmo leitor do site que o PC usa (src/zonaportal.js), devolvendo texto simples para o ZonaLeitor.java ----------
const leitor = require('../src/zonaportal')._t.script('@@', true).replace(/\r/g, '').replace(/\("@@", true\)$/, '(__PLACA__, __PESQUISAR__)');
if (!leitor.endsWith('(__PLACA__, __PESQUISAR__)')) throw new Error('o script do zonaportal.js mudou');
fs.writeFileSync(path.join(saida, '../zona-leitura.js'), `(function () { try { var r = ${leitor}; var b = function (k, v) { return k + '=' + (v ? 1 : 0); }, t = function (s) { return String(s || '').replace(/[\\u0001-\\u0004]/g, ' '); };
return ['nz=1', b('pw', r.pw), b('semPraca', r.semPraca), b('semResultado', r.semResultado), b('mesma', r.mesma), b('clicou', r.clicou), b('campo', r.achouCampo), b('botao', r.achouBotao), 'menu=' + t((r.menu || [])[0])].join('\\u0002') + (r.linhas || []).map(function (l) { return '\\u0003' + [l.aviso, l.data, l.placa, l.local, l.motivo, l.situacao].map(t).join('\\u0004'); }).join(''); } catch (e) { return ''; } })()\n`);
console.log('leitor da zona azul copiado');
