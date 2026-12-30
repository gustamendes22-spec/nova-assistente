// Monta o "Vigia da Vaga" (android/zona): um app só com a zona azul, para quem não usa a NOVA. O código da vigia é o MESMO do app da
// NOVA (copiado daqui, com outro nome), então correção feita lá vale nos dois. Rode: node android/gerar-zona.js (depois do gerar-nucleo.js)
const fs = require('fs'), path = require('path');
const de = path.join(__dirname, 'app/src/main'), para = path.join(__dirname, 'zona/gerado'), J = 'java/com/nova/carro/', JZ = 'java/vigia/zona/';
fs.rmSync(para, { recursive: true, force: true });
const ler = f => fs.readFileSync(path.join(de, f), 'utf8').replace(/\r/g, ''), grava = (f, t) => { const d = path.join(para, f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, t); };
const NOME = 'Vigia da Vaga';
const TROCAS = {
  Zona: [['Abra a NOVA e toque de novo.', 'Abra o app e toque de novo.'], ['Abra a NOVA para ela voltar a vigiar.', 'Abra o app para voltar a vigiar.']],
  ZonaLogin: [['Entre na sua conta. A NOVA não vê a senha.', 'Entre na sua conta. O app não vê a senha.']],
  Fixa: [['NOVA sempre à mão', 'Notificação fixa']],
  Avisos: [['"Chamadas da NOVA"', '"Aviso do fiscal"'], ['Avisos que tocam como chamada (lembretes, zona azul, agenda)', 'Toca como chamada quando sai um aviso da zona azul'], ['"Avisos da NOVA"', '"Avisos perdidos"'], ['"NOVA está chamando"', '"Saiu um aviso da zona azul"'], ['.setContentText(rotulo(origem))', '.setContentText(texto)'], ['"Chamada perdida da NOVA · " + rotulo(origem)', '"Você não viu o aviso da zona azul"'], ['"Atender"', '"Ver o aviso"'], ['"Recusar"', '"Parar o toque"']],
  Chamada: [['nome.setText("NOVA")', 'nome.setText("' + NOME + '")'], ['nome.setTextSize(40)', 'nome.setTextSize(30)'], ['        try { if (Build.VERSION.SDK_INT >= 26) letra = getResources().getFont(R.font.arreio); } catch (Exception ignored) {}\n', ''], ['botao("Recusar", false)', 'botao("Parar o toque", false)'], ['botao("Atender", true)', 'botao("Ver o aviso", true)'], ['b.setTextSize(20)', 'b.setTextSize(17)']],
};
for (const c of ['Zona', 'ZonaRegras', 'ZonaLeitor', 'Vigia', 'ZonaLogin', 'Fixa', 'FixaRegras', 'WidgetZona', 'Avisos', 'Chamada', 'Alarmes']) {
  let t = ler(J + c + '.java'); for (const [a, b] of TROCAS[c] || []) { if (!t.includes(a)) throw new Error(c + '.java mudou: ' + a.slice(0, 60)); t = t.split(a).join(b); }
  t = t.replace('package com.nova.carro;', 'package vigia.zona;').replace(/R\.drawable\.cavalo\b/g, 'R.drawable.marca').replace(/R\.drawable\.ic_nova_mono/g, 'R.drawable.ic_mono');
  // nada com o nome da NOVA pode aparecer para quem usa este app
  const sobra = (t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').match(/"[^"\n]*\bNOVA\b[^"\n]*"/g) || []).filter(x => x !== '"NOVA"'); if (sobra.length || t.includes('com.nova')) throw new Error(c + '.java ainda fala da NOVA: ' + sobra.join(' '));
  grava(JZ + c + '.java', t);
}
for (const f of ['fixa_aberta', 'fixa_fechada', 'widget_zona']) grava(`res/layout/${f}.xml`, ler(`res/layout/${f}.xml`).replace('@drawable/cavalo', '@drawable/marca').replace('contentDescription="NOVA"', `contentDescription="${NOME}"`));
for (const f of ['fixa_barra', 'fixa_cheio', 'fixa_fundo', 'fixa_vazado', 'widget_falar', 'widget_fundo']) grava(`res/drawable/${f}.xml`, ler(`res/drawable/${f}.xml`));
for (const f of ['widget_zona_info', 'rede']) grava(`res/xml/${f}.xml`, ler(`res/xml/${f}.xml`)); grava('res/values/estilos.xml', ler('res/values/estilos.xml').replace('name="Nova"', 'name="App"'));
grava('assets/zona-leitura.js', ler('assets/zona-leitura.js')); fs.mkdirSync(path.join(para, 'assets/www'), { recursive: true }); fs.copyFileSync(path.join(de, 'assets/www/archivo.woff2'), path.join(para, 'assets/www/archivo.woff2'));
grava('assets/www/cel.css', ler('assets/www/cel.css').replace(/@font-face\{font-family:Arreio;[^}]*\}/, '').replace('--tit:Arreio,"Archivo Black",sans-serif', '--tit:Archivo,Roboto,sans-serif').replace('--ab:62px', '--ab:0px').replace(/font:400 (\S+) var\(--tit\)/g, 'font:700 $1 var(--tit)').replace('h1,h2{font-family:var(--tit);font-weight:400', 'h1,h2{font-family:var(--tit);font-weight:700'));
let z = ler('assets/www/zona.js'); for (const [a, b] of [["topo('Zona azul', 'volta')", `topo('${NOME}', 'volta')`], ['A NOVA não vê.', 'O app não vê.'], ['mande este texto no chat com o Claude.', 'mande este texto para quem te passou o app.'], ['São três passos, uma vez só.', 'São três passos, uma vez só. Este não é o aplicativo oficial da zona azul.']]) { if (!z.includes(a)) throw new Error('zona.js mudou: ' + a); z = z.split(a).join(b); }
grava('assets/www/zona.js', z.replace(/^\/\*[\s\S]*?\*\//, '/* tela da zona azul (gerada de android/app) */')); console.log('Vigia da Vaga: código, telas e desenhos copiados');
