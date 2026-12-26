const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../src/agenda-organizar');
const agora=new Date(2026,11,25,20,0);   // sexta à noite
const dados={compromissos:[{id:'r',titulo:'Reunião da escola',data:'2026-12-28',hora:'08:00',hora_fim:'10:00'},{id:'s',titulo:'Entrega',data:'2026-12-28',hora:'09:30',hora_fim:'10:30'}],
  prazos:[{titulo:'Dell da Marina',data:'2026-12-29',status:'aberto',prioridade:'alta',etapas:[]},{titulo:'Nota fiscal',data:'2026-12-20',status:'aberto',prioridade:'normal',etapas:[]},{titulo:'Já feito',data:'2026-12-29',status:'concluido'}]};
const criados=[];
const tool=async(n,a)=>n==='agenda_intervalo'?{...dados,config:{expediente:['08:00','18:00']}}:n==='listar_tarefas'?{tarefas:[{texto:'Comprar tela',data:'2026-12-25',prioridade:'normal'}]}:(criados.push([n,a]),{salvo:true,compromisso:{id:'c'+criados.length}});
const M=h=>+h.slice(0,2)*60+ +h.slice(3);
const semChoque=l=>{for(const [i,a] of l.entries())for(const b of [...l.slice(i+1),...dados.compromissos])if(a.data===b.data)assert.ok(M(a.hora)>=M(b.hora_fim)||M(b.hora)>=M(a.hora_fim),a.titulo+' × '+b.titulo)};
test('Agenda · sem IA encaixa tudo em horário livre, no expediente, fora do almoço e antes do prazo; não grava nada',async()=>{
  const r=await A.organizar({texto:'organiza minha semana',tool,agora});
  assert.deepEqual(r.blocos.map(b=>b.titulo).sort(),['Comprar tela','Dell da Marina','Nota fiscal']);semChoque(r.blocos);
  for(const b of r.blocos){assert.ok(b.hora>='08:00'&&b.hora_fim<='18:00');assert.ok(!(b.hora<'13:00'&&b.hora_fim>'12:00'));assert.ok(!['sábado','domingo'].includes(b.dia))}
  assert.ok(r.blocos.find(b=>b.titulo==='Dell da Marina').data<='2026-12-29');assert.match(r.aviso,/Reunião da escola e Entrega batem/);assert.deepEqual(criados,[]);
});
test('Agenda · com IA: horário que ele disse vale, item inventado sai e pendência esquecida volta',async()=>{
  const think=async o=>({dados:o.valida({itens:[{ref:'',titulo:'Dentista',minutos:60,dia:'2026-12-28',hora:'09:00',fixo:true,categoria:'saude'},{ref:'',titulo:'Comprar iate',minutos:60},{ref:'p1',minutos:120,dia:'2026-12-28',hora:'09:00'}],dica:''})});
  const r=await A.organizar({texto:'organiza minha semana, segunda às 9h tenho dentista',tool,think,agora});
  const d=r.blocos.find(b=>b.titulo==='Dentista');assert.equal(d.hora,'09:00');assert.equal(d.conflito,'Reunião da escola');assert.equal(d.categoria,'saude');
  assert.ok(!r.blocos.some(b=>/iate/.test(b.titulo)));assert.equal(r.blocos.length,4);semChoque(r.blocos.filter(b=>!b.fixo));
});
test('Agenda · sem nada em aberto pergunta, e grava só o que foi aprovado',async()=>{
  const vazio=await A.organizar({texto:'organiza minha agenda',agora,tool:async n=>n==='agenda_intervalo'?{compromissos:[],prazos:[],config:{}}:{tarefas:[]}});assert.match(vazio.duvida,/Não achei/);
  const r=await A.organizar({texto:'organiza minha semana',tool,agora});criados.length=0;
  assert.deepEqual(await A.gravar(r.blocos.slice(0,1),tool),['c1']);assert.equal(criados.length,1);assert.equal(criados[0][0],'agenda_criar');assert.equal(criados[0][1].titulo,r.blocos[0].titulo);
});
test('Agenda · período do pedido',()=>{
  const p=t=>A._t.periodo(t,'2026-12-25');
  assert.equal(p('organiza a semana que vem').de,'2026-12-28');assert.deepEqual([p('organiza meu dia de amanhã').de,p('organiza meu dia de amanhã').dias],['2026-12-26',1]);assert.equal(p('organiza minha agenda, amanhã às 9 dentista').dias,7);assert.equal(p('organiza meu mês').dias,30);
});
