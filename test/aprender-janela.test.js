// O "aprende isso" no Windows de verdade: o gravador olha cliques reais numa janela, e a NOVA repete com o mouse
// depois que a tela mudou de lugar. Só roda no Windows (é o que o gerador do instalador usa).
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {spawn}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
let electron='';try{electron=require('electron')}catch{}
test('Aprender · grava cliques e textos reais numa janela do Windows e repete com a tela mudada',{skip:process.platform!=='win32'||typeof electron!=='string'||!fs.existsSync(electron),timeout:240000},async t=>{
  const A=require('../src/aprender'),visao=require('../src/visao'),ui=visao.aprenderUI,salvos=[];
  const srv=http.createServer((q,r)=>{const p=new URL(q.url,'http://x').searchParams;if(p.has('nome'))salvos.push([p.get('nome'),p.get('fone'),p.get('senha')]);r.end()});await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));
  const exe=path.join(path.dirname(electron),'SistemaTeste.exe');fs.copyFileSync(electron,exe);
  const env={...process.env,NOVA_PAGINA:'formulario.html',NOVA_FALSO:'porta='+srv.address().port};delete env.ELECTRON_RUN_AS_NODE;
  const app=spawn(exe,[path.join(__dirname,'apoio','janela-falsa.js')],{env,stdio:'ignore'});let g;
  t.after(async()=>{await g?.parar();visao.parar();app.kill();srv.close();await wait(1200);try{fs.rmSync(exe,{force:true})}catch{}});
  let janela;for(let i=0;i<60&&!janela;i++){await wait(500);janela=(await visao.janelas().catch(()=>[])).find(w=>w.programa==='SistemaTeste')}
  assert.ok(janela,'a janela de teste não abriu');await wait(1500);
  try{await visao.focar(janela)}catch(e){t.diagnostic('SEM ÁREA DE TRABALHO: '+e.message);return t.skip(e.message)}
  const acha=async(tipo,nome)=>{for(let i=0;i<20;i++){const x=(await ui.ler()).itens.find(x=>x.tipo===tipo&&x.nome.startsWith(nome));if(x)return x.n;await wait(300)}throw Error('não vi '+nome+': '+visao._t.ultimo.itens.map(x=>x.tipo+' '+x.nome).join(', '))};
  g=A.gravar({fora:j=>visao.proibida(j)||visao.terminal(j)});await g.comecou;await wait(1200);
  await ui.clicar(await acha('Button','Novo cliente'));await wait(900);
  await ui.clicar(await acha('Edit','Nome'));await wait(400);await ui.digitar(await acha('Edit','Nome'),'Marina Alves',false);await wait(500);
  await ui.clicar(await acha('Edit','Telefone'));await wait(400);await ui.digitar(await acha('Edit','Telefone'),'(11) 90000-0000',false);await wait(500);
  await ui.clicar(await acha('Edit','Senha'));await wait(500);await ui.teclas('a b c');await wait(400);
  await ui.clicar(await acha('Button','Salvar cadastro'));await wait(900);
  const passos=await g.parar();g=null;const ver=passos.map(A.rotulo);t.diagnostic('passos: '+ver.join(' | '));
  assert.deepEqual(salvos,[['Marina Alves','(11) 90000-0000','3']]);
  assert.deepEqual(ver.slice(1),['Clicar em “Novo cliente”','Escrever “Marina Alves” em “Nome”','Escrever “(11) 90000-0000” em “Telefone”','Esperar você preencher “Senha do portal”','Clicar em “Salvar cadastro”']);
  assert.equal(passos[0].tipo,'janela');assert.equal(passos[0].janela.programa,'SistemaTeste');assert.doesNotMatch(JSON.stringify(passos),/abc/);
  // de novo, com outro nome, a tela em outro lugar e o botão de salvar fora da vista
  passos[2].texto='João Reis';const ajudas=[];
  await A.repetir(passos,{ui,sleep:wait,check:async()=>{},ajuda:async m=>{ajudas.push(m);if(ajudas.length>3)throw Error('parou: '+ajudas.join(' / '));
    if(/Senha/.test(m)){await ui.clicar(await acha('Edit','Senha'));await wait(400);await ui.teclas('d e')}return ''}});
  await wait(900);t.diagnostic('ajudas: '+ajudas.join(' | '));
  assert.deepEqual(salvos[1],['João Reis','(11) 90000-0000','2'],ajudas.join(' | '));assert.equal(ajudas.length,1);
});
