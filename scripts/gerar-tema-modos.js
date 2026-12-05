// Gera public/tema-modos.css (NOVA DYNAMIC IDENTITY) a partir do tema preto de public/tema.css e do registro
// public/nova-identidade.js. Rode de novo sempre que mudar uma cor ou registrar um modo: node scripts/gerar-tema-modos.js
const fs = require('fs'), path = require('path');
const I = require('../public/nova-identidade.js');
const tema = fs.readFileSync(path.join(__dirname, '..', 'public', 'tema.css'), 'utf8');
const bloco = (tema.match(/html\.ouro\{([\s\S]*?)\}/) || [])[1];
if (!bloco) throw new Error('não achei o bloco html.ouro em tema.css');
const canais = [...bloco.matchAll(/(--c[\d-]+):(\d+),(\d+),(\d+);/g)].map(m => [m[1], [+m[2], +m[3], +m[4]]]);
const linhas = ['/* NOVA DYNAMIC IDENTITY — GERADO por scripts/gerar-tema-modos.js (não edite à mão). */',
  ':root{' + Object.entries(I.SEMANTICAS).map(([k, v]) => `--sem-${k}:${v};`).join('') + '}'];
for (const { id } of I.lista()) {
  const idv = Object.entries(I.identidade(id)).map(([k, v]) => `${k}:${v};`).join('');
  if (id === 'central') { linhas.push(`:root,html.modo-central{${idv}}`); continue; }
  const cor = I.MODOS[id].cor;
  linhas.push(`html.modo-${id}{${idv}${canais.map(([k, rgb]) => `${k}:${I.rematizar(rgb, cor).join(',')};`).join('')}}`);
  linhas.push(`html.modo-${id} .brand,html.modo-${id} .clock b,html.modo-${id} .wbig b{text-shadow:0 0 12px var(--id-halo) !important}`);
  // o fundo do tema dourado (index.html: html.ouro body usa --fundo-1..3) também ganha o tom do modo — continua escuro
  linhas.push(`html.modo-${id}{${['#2a1704', '#120a02', '#050301'].map((h, k) => `--fundo-${k + 1}:rgb(${I.rematizar(I.hex(h), cor).join(',')});`).join('')}}`);
}
// núcleo: continua branco-azulado; o modo só acende um halo suave em volta (com transição)
linhas.push('.orbbox{position:relative}',
  '.orbbox::before{content:"";position:absolute;left:50%;top:50%;width:118%;height:118%;transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;z-index:0;background:radial-gradient(circle,var(--id-halo) 0%,transparent 62%);opacity:var(--id-halo-forca);transition:background .6s ease,opacity .6s ease}',
  'html.leve .orbbox::before{opacity:.35}',
  /* troca de modo: transição curta de cores (só durante a troca, para não pesar) */
  'html.trocando-modo *,html.trocando-modo *::before,html.trocando-modo *::after{transition:color .45s ease,background-color .45s ease,border-color .45s ease,box-shadow .45s ease,fill .45s ease,stroke .45s ease !important}');
fs.writeFileSync(path.join(__dirname, '..', 'public', 'tema-modos.css'), linhas.join('\n') + '\n');
console.log('tema-modos.css gerado:', I.lista().length, 'modos,', canais.length, 'canais por modo');
