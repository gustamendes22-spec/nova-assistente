const test = require('node:test');
const assert = require('node:assert/strict');
const {payment,spec} = require('../public/vitrine-ficha');
const {interpretar} = require('../src/vitrine-gsm');
const {validScreen,plan} = require('../public/vitrine-alinhamento');

test('GSM · parcelas exatas e total sem presumir juros ou condições', ()=>{
  const pay=payment(1300,'à vista ou R$ 1.500,00 em até 10x no cartão');
  assert.deepEqual(pay,{cash:true,line:'ou até 10x de R$ 150,00 no cartão',total:'Total parcelado de R$ 1.500,00'});
  assert.equal(payment(1300,'R$ 1.300 à vista').cash,true);
  for(const s of ['à vista ou 1500,04 em até 10x','R$ 1.400 à vista','somente Pix','à vista ou 1500 em 0x','10x de R$ 150 sem juros']){
    assert.deepEqual(payment(1300,s),{cash:false,line:s,total:''});
  }
  assert.equal(payment(null,'à vista').cash,false);
});
test('GSM · destaca especificações e mantém dados de armazenamento combinado',()=>{
  assert.deepEqual(spec('Processador: Intel Core i5 de 3ª geração'),['cpu','Intel Core i5','3ª geração']);
  assert.deepEqual(spec('Memória RAM: 8GB DDR3'),['ram','8 GB','RAM DDR3']);
  assert.deepEqual(spec('SSD NVMe: 256 GB'),['disk','256 GB','SSD NVMe']);
  assert.equal(spec('SSD 120 GB + HD 1 TB')[1],'SSD 120 GB + HD 1 TB');
});
const outer=[[120,100],[865,93],[870,600],[960,850],[31,870],[118,599]];
const quad=[[148,130],[821,122],[825,550],[144,560]];
test('GSM · tela por foto, sem decorar PC ou fotos com geometria ausente ou inválida',()=>{
  const ficha={tipo:'notebook',contornos:[outer,outer,outer,outer,[]],telas:[quad,[],quad.slice().reverse(),[[2,2],...quad.slice(1)],quad]};
  assert.deepEqual(interpretar(JSON.stringify(ficha),5).telas,[quad,[],[],[],[]]);
  assert.deepEqual(interpretar(JSON.stringify({...ficha,tipo:'pc'}),1).telas,[[]]);
  assert.deepEqual(interpretar('{}',1).telas,[[]]);
  for(const q of [null,{},[...quad,quad[0]],[quad[0],quad[2],quad[1],quad[3]],quad.map(()=>[0,0])])assert.equal(validScreen(q),false);
});
test('GSM · tela e recorte compartilham a projeção após corrigir a perspectiva',()=>{
  const p=plan(outer);
  assert.deepEqual(outer.map(p.project),p.mapped);
  assert.ok(quad.map(p.project).flat().every(Number.isFinite));
});
