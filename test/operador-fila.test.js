const test=require('node:test');
const assert=require('node:assert/strict');
const {setTimeout:wait}=require('node:timers/promises');
const {create,intent}=require('../src/operador');
const {dividir}=require('../src/operador-fila');
const until=async(fn,m)=>{for(let i=0;i<200;i++){if(await fn())return;await wait(15)}throw Error('O estado esperado não chegou: '+m)};
const corta=s=>dividir(s).map(x=>x.kind+': '+x.text);
test('Fila · separa os pedidos de uma frase, sem quebrar o que é um pedido só',()=>{
  assert.deepEqual(corta('Organiza minha semana, monta a planilha de gastos e faz uma playlist'),['agenda: Organiza minha semana','planilha: monta a planilha de gastos','spotify: faz uma playlist']);
  assert.deepEqual(corta('organiza minha semana, pesquisa 10 notebooks até 3 mil e monta uma planilha'),['agenda: organiza minha semana','planilha: pesquisa 10 notebooks até 3 mil e monta uma planilha']);
  assert.deepEqual(corta('cria uma playlist do chitãozinho e xororó e outra de rock nacional'),['spotify: cria uma playlist do chitãozinho e xororó','spotify: cria uma playlist de rock nacional']);
  assert.deepEqual(corta('Operador, abre o bloco de notas e escreve minha lista, e depois monta uma playlist do Queen'),['pc: Operador, abre o bloco de notas e escreve minha lista','spotify: monta uma playlist do Queen']);
  assert.deepEqual(corta('monta uma planilha de gastos e uma playlist de sertanejo'),['planilha: monta uma planilha de gastos','spotify: cria uma playlist de sertanejo']);
  assert.deepEqual(corta('Organiza minha semana\nMonta a planilha de gastos'),['agenda: Organiza minha semana','planilha: Monta a planilha de gastos']);
  for(const s of ['cria uma playlist de rock internacional dos anos 80, sem música brasileira, e coloca umas 20','monta uma playlist com as músicas Faz parte do meu show, Exagerado e Cria do morro',
    'monta uma planilha com os gastos, organiza por data e cria um total','pesquisa 10 notebooks e monta uma planilha','Operador, abre o Spotify e monta uma playlist de rock','playlist: Evidências; Faz Parte; Cria','Cria uma playlist\nEvidências\nFio de cabelo'])
    assert.deepEqual(dividir(s).map(x=>x.text),[s]);
  for(const s of ['Operador, para tudo','operador, cancela tudo','operador, pausa'])assert.equal(intent(s),'controle',s);
  assert.notEqual(intent('operador, para a música'),'controle');
});
function montar(extra={}){
  const feito=[],usadas=[];let chamou=0;
  const o=create({locked:()=>extra.travada?.()||false,intervalo:20,attention:()=>chamou++,dir:()=>'/tmp',open:async f=>{usadas.push(['abrir',f])},
    think:async()=>({}),auto:{resumoTarefa:()=>null},
    sheet:{plan:async t=>{if(/quebra/.test(t))throw Error('Sem dados');if(/devagar/.test(t))await wait(120);return {title:t,cols:['a'],rows:[[1]],totals:[],moneyCols:[]}},write:async(t,{progress})=>{progress(1);feito.push(t.title);return {file:'/tmp/'+t.title+'.xlsx'}}},
    agenda:{organizar:async()=>({nome:'Semana',blocos:[{id:'b1',titulo:'A'}],entendi:'',aviso:''}),gravar:require('../src/agenda-organizar').gravar},
    tool:async(n,a)=>{usadas.push([n,a.titulo||a.id]);return {compromisso:{id:'c-'+a.titulo}}}});
  return {o,feito,usadas,chamou:()=>chamou};
}
test('Fila · faz um depois do outro, espera a revisão da agenda e deixa abrir ou desfazer o que já terminou',async()=>{
  const {o,feito,usadas,chamou}=montar();
  const r=await o.request({pedido:'monta uma planilha de gastos, organiza minha semana e faz uma planilha de estoque'});
  assert.match(r.resposta,/uma coisa por vez: a planilha, a agenda e a planilha/);assert.equal(o.status().fila.length,2);
  await until(()=>o.status().state==='revisar','agenda na revisão');
  assert.deepEqual(feito,['monta uma planilha de gastos']);assert.ok(chamou()>=1,'a janela chama quando precisa dele');
  await wait(80);assert.equal(o.status().kind,'agenda','não passa na frente da revisão');assert.equal(o.status().feitos.length,1);
  const agenda=o.status().id;await o.handle('save',{id:agenda,selected:['b1']});
  await until(()=>feito.length===2,'última planilha');await until(()=>o.status().state==='fim','fim');
  const s=o.status();assert.equal(s.fila.length,0);assert.deepEqual(s.feitos.map(x=>[x.kind,x.abrir,x.desfazer]),[['agenda',false,true],['planilha',true,false]]);
  await o.handle('open',{id:s.feitos[1].id});assert.deepEqual(usadas.at(-1),['abrir','/tmp/monta uma planilha de gastos.xlsx']);
  await o.handle('undo',{id:agenda});assert.deepEqual(usadas.at(-1),['agenda_apagar','c-A']);assert.equal(o.status().kind,'planilha','desfazer o antigo não troca o atual');
});
test('Fila · pedido novo entra no fim, repetido não entra, dá para tirar, esperar e parar tudo',async()=>{
  const {o,feito}=montar();
  await o.request({pedido:'cria uma planilha devagar'});
  assert.match((await o.request({pedido:'cria uma planilha B'})).resposta,/na fila: a planilha/);
  assert.match((await o.request({pedido:'cria uma planilha B'})).resposta,/já está/);assert.match((await o.request({pedido:'cria uma planilha devagar'})).resposta,/já está/);
  await o.request({pedido:'cria uma planilha C'});assert.deepEqual(o.status().fila.map(x=>x.text),['cria uma planilha B','cria uma planilha C']);
  await o.handle('tirar',{item:o.status().fila[0].id});assert.equal(o.status().fila.length,1);
  await o.handle('segurar');await until(()=>o.status().state==='fim','primeira');await wait(80);
  assert.deepEqual(feito,['cria uma planilha devagar']);assert.equal(o.status().parada,true);
  await o.handle('seguir');await until(()=>feito.length===2,'C');
  // cancelar só a atual segue a fila; parar tudo esvazia
  await until(()=>o.status().state==='fim','C pronta');
  await o.request({pedido:'cria uma planilha devagar 2'});await o.request({pedido:'cria uma planilha D'});await o.handle('cancel',{id:o.status().id});
  await until(()=>feito.includes('cria uma planilha D')&&o.status().state==='fim','D depois do cancelamento');assert.ok(!feito.includes('cria uma planilha devagar 2'));
  await o.request({pedido:'cria uma planilha devagar 3'});await o.request({pedido:'cria uma planilha E'});await o.request({pedido:'Operador, cancela tudo'});
  await wait(200);assert.equal(o.status().state,'cancelada');assert.equal(o.status().fila.length,0);assert.ok(!feito.includes('cria uma planilha E'));
});
test('Fila · erro em um não derruba os outros, fechar a janela no intervalo segura, bloqueada espera',async()=>{
  let travada=false;const {o,feito}=montar({travada:()=>travada});
  await o.request({pedido:'cria uma planilha quebra e uma planilha boa'});
  await until(()=>feito.length===1,'a boa');assert.deepEqual(o.status().feitos.map(x=>[x.state,x.msg]),[['erro','Sem dados']]);
  await until(()=>o.status().state==='fim','fim');
  const lento=create({locked:()=>false,intervalo:60000,sheet:{plan:async()=>({title:'x',cols:[],rows:[],totals:[],moneyCols:[]}),write:async()=>({file:'/tmp/x'})},dir:()=>'/tmp',auto:{resumoTarefa:()=>null}});
  await lento.request({pedido:'cria uma planilha A1 e uma planilha A2'});await until(()=>lento.status().state==='fim','A1');
  assert.ok(lento.status().proximo>50);assert.equal(lento.pause(),true);assert.equal(lento.status().proximo,0);assert.equal(lento.status().parada,true);
  await lento.handle('seguir');await until(()=>lento.status().feitos.length===1&&lento.status().state==='fim','A2');
  await assert.rejects(o.request({pedido:Array.from({length:9},(_,i)=>'cria uma planilha '+i).join('\n')}),/até 8/);
  travada=true;assert.deepEqual(o.status(),{state:'bloqueada'});await assert.rejects(o.request({pedido:'cria uma planilha'}),/Desbloqueie/);
});
