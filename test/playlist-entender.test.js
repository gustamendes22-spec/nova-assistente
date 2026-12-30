// O pedido de playlist precisa ser entendido certo. As frases são as que falharam de verdade.
const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
require('../src/pessoal-base').setBase(fs.mkdtempSync(path.join(os.tmpdir(),'nova-ent-')));
const E=require('../src/playlist-entender'),P=require('../src/playlist');
const {assunto,genero,obra,parecido,nrm}=E._t;
const id=s=>{let h=7;for(const c of s)h=(h*131+c.charCodeAt(0))>>>0;return ('K'+h.toString(36)+'0'.repeat(22)).slice(0,22)};
const DISCO={'Chitãozinho & Xororó':['Evidências','Fio de Cabelo','Sinônimos','Evidências - Ao Vivo','Galopeira','No Rancho Fundo','Alô'],'Jorge & Mateus':['Sosseguei','Os Anjos Cantam','Propaganda','Logo Eu','Duas Metades','Flor'],
  'Queen':['Bohemian Rhapsody','We Will Rock You','Radio Ga Ga'],'AC/DC':['Thunderstruck','Back In Black'],'Nirvana':['Come As You Are'],'Legião Urbana':['Tempo Perdido'],'Sepultura':['Roots Bloody Roots'],'Academia':['Som Qualquer']};
const PAIS={Queen:'GB','AC/DC':'AU',Nirvana:'US','Legião Urbana':'BR',Sepultura:'BR'};
const FAIXAS=Object.entries(DISCO).flatMap(([a,l])=>l.map(n=>({id:id(a+n),name:n,artists:[{id:id(a),name:a}],album:{name:'Disco',release_date:'1990-01-01'}})));
const api=async(m,url)=>{
  assert.equal(m,'GET');const q=new URL(url,'https://x.y').searchParams,s=q.get('q')||'',o=+q.get('offset')||0;
  if(q.get('type')==='artist')return {artists:{items:Object.keys(DISCO).filter(a=>parecido(a,s)>.3).map(a=>({id:id(a),name:a}))}};
  if(q.get('type')==='album')return {albums:{items:[]}};
  const ar=s.match(/^artist:"(.+)"$/)?.[1],l=ar?FAIXAS.filter(t=>t.artists[0].name===ar):/^genre:/.test(s)?FAIXAS.filter(t=>PAIS[t.artists[0].name]):FAIXAS.filter(t=>nrm(s).includes(nrm(t.name)));
  return {tracks:{items:l.slice(o,o+10),next:l.length>o+10}};
};
const NOTICIA={titulo:'Turnê Entretempos: despedida de Chitãozinho & Xororó',url:'https://jornal.exemplo/a',trecho:'Chitãozinho & Xororó e Jorge & Mateus anunciam a Turnê Entretempos, com estreia em março de 2027.',texto:'A Turnê Entretempos terá sucessos como Evidências e Fio de Cabelo.'};
const LEITURA={achou:true,nome:'Turnê Entretempos',artistas:['Chitãozinho & Xororó','Jorge & Mateus','Artista Que Não Está Na Página'],aconteceu:false,musicas:[['Evidências','Chitãozinho & Xororó'],['Título Inventado','X'],['Fio de Cabelo','']]};
const SUGESTAO={musicas:[['Tempo Perdido','Legião Urbana','BR',1986],['Bohemian Rhapsody','Queen','GB',1975],['Roots Bloody Roots','Sepultura','US',1996],['Thunderstruck','AC/DC','AU',1990],['Come As You Are','Nirvana','US',1991],['Canção Inventada','Banda X','US',1990]]};
async function pede(frase,{ia,correcao,think=true}={}){
  const uso=[];
  const r=await E.montar(P.parse(frase,{solto:true}),frase,{api,check:()=>{},correcao,origem:async n=>PAIS[n]||'',
    web:async q=>{uso.push('web');return {resultados:/entre ?tempos/i.test(q)?[NOTICIA]:[{titulo:'Outra notícia',url:'https://b.c',trecho:'nada',texto:''}]}},
    think:think?async o=>{uso.push(o.titulo);const v=(ia||(t=>/entender Entre|entender entre/.test(t)?LEITURA:SUGESTAO))(o.titulo,o.prompt),d=v&&o.valida(v);if(!d)throw Error('sem resposta');return {dados:d}}:undefined});
  return {...r,nomes:r.songs.map(s=>s.name),de:[...new Set(r.songs.map(s=>s.artist))],uso};
}
test('Playlist · tira do pedido o que não é assunto (quantidade, Spotify, mouse) e acha gênero, origem e show',()=>{
  for(const [frase,quero,n] of [
    ['cria uma playlist de rock no meu spotify e coloca uns 20 rocks','rock',20],['cria uma playlist de rock, umas 20 musicas','rock',20],
    ['monta uma playlist com as musicas do xitaozinho e xororo','xitaozinho e xororo',20],['cria uma playlist com as melhores do Queen, 15 músicas com o mouse','queen',15],
    ['monta uma playlist com as musicas da turne do entre tempos','turne do entre tempos',20],['playlist da banda Charlie Brown Jr','banda charlie brown jr',20]]){
    assert.equal(assunto(frase).texto,quero,frase);assert.equal(P.parse(frase,{solto:true}).count,n,frase);assert.deepEqual(P.parse(frase,{solto:true}).list,[],frase);
  }
  assert.equal(assunto('playlist da academia').definido,false);   // momento, não artista
  assert.equal(genero('rock internacional').origem,'fora');assert.equal(genero('rock nacional').origem,'brasil');assert.equal(genero('rock').origem,'');assert.equal(genero('xitaozinho e xororo'),null);
  for(const s of ['show entre tempos','turne do entre tempos','turne entre tempos'])assert.equal(obra(s).obra,'entre tempos');
  assert.equal(obra('trilha sonora do filme shrek').obra,'shrek');
  assert.ok(parecido('xitaozinho e chororo','Chitãozinho & Xororó')>.95);assert.ok(parecido('linking park','Linkin Park')>.85);assert.ok(parecido('queen','Nirvana')<.5);assert.ok(parecido('banda charlie brown jr','Charlie Brown Jr.')>.9);assert.ok(parecido('grupo revelacao','Grupo Revelação')>parecido('grupo revelacao','Revelação'));
});
test('Playlist · dupla com o nome falado errado: acha o artista sem gastar IA e não repete a versão ao vivo',async()=>{
  for(const f of ['monta uma playlist com as musicas do xitaozinho e xororo com 5 musicas','cria uma playlist do chitãozinho e xororó com 5 músicas']){
    const r=await pede(f);assert.deepEqual(r.de,['Chitãozinho & Xororó']);assert.equal(r.name,'Chitãozinho & Xororó');assert.equal(r.songs.length,5);assert.ok(!r.nomes.includes('Evidências - Ao Vivo'));assert.deepEqual(r.uso,[]);
  }
  const duas=await pede('playlist com músicas do Jorge e Mateus e do Chitãozinho e Xororó com 4 músicas');
  assert.deepEqual(duas.de,['Jorge & Mateus','Chitãozinho & Xororó']);assert.equal(duas.songs.length,4);
});
test('Playlist · rock internacional não leva banda brasileira, nem quando a IA erra o país',async()=>{
  const r=await pede('monta uma playlist de rock internacional com 4 músicas');
  assert.equal(r.songs.length,4);assert.ok(!r.de.some(a=>PAIS[a]==='BR'),r.de.join());assert.ok(r.missing.some(m=>/Sepultura \(é do Brasil\)/.test(m)));assert.match(r.entendi,/fora do Brasil/);
  assert.ok(!r.nomes.includes('Canção Inventada'));
  const semIA=await pede('monta uma playlist de rock internacional com 4 músicas',{think:false});
  assert.ok(semIA.songs.length>=4);assert.ok(!semIA.de.some(a=>PAIS[a]==='BR'));assert.match(semIA.aviso,/IA/);
  const br=await pede('playlist de rock nacional com 2 músicas');assert.ok(br.de.every(a=>PAIS[a]==='BR'));
});
test('Playlist · show Entre Tempos: descobre na internet quem toca, só aceita o que está escrito e diz que ainda não estreou',async()=>{
  for(const f of ['monta uma playlist do show entre tempos com 8 músicas','monta uma playlist com as musicas da turne do entre tempos com 8 músicas']){
    const r=await pede(f);assert.equal(r.name,'Entretempos');assert.deepEqual(r.de,['Chitãozinho & Xororó','Jorge & Mateus']);assert.equal(r.songs.length,8);
    assert.deepEqual(r.nomes.slice(0,2),['Evidências','Fio de Cabelo']);assert.match(r.aviso,/não estreou/);assert.ok(!/Não Está/.test(r.entendi));assert.equal(r.fontes[0].url,NOTICIA.url);
  }
  const jaFoi=await pede('playlist do show entre tempos',{ia:()=>({...LEITURA,aconteceu:true,musicas:[]})});assert.match(jaFoi.aviso,/Não achei o repertório/);
});
test('Playlist · na dúvida pergunta em vez de montar errado, e a correção vale mais',async()=>{
  const r=await pede('monta uma playlist do show zumbido lunar');assert.match(r.duvida,/zumbido lunar/);assert.equal(r.songs.length,0);
  const c=await pede('monta uma playlist do show zumbido lunar',{correcao:'é do Queen',ia:(t,p)=>{assert.match(p,/A correção dele.*é do Queen/s);return {tipo:'artista',artistas:['Queen']}}});
  assert.deepEqual(c.de,['Queen']);
  const nada=await pede('playlist para treinar',{ia:()=>null});assert.ok(nada.duvida);
});

// 26/12/2026: ele pediu 20 e vieram 8, mesmo corrigindo. As notícias citam uns 8 sucessos das duplas e isso virou "o repertório inteiro".
const D2={'Chitãozinho & Xororó':18,'Jorge & Mateus':18,'Dupla Curta':3},F2=Object.entries(D2).flatMap(([a,n])=>Array.from({length:n},(_,i)=>({id:id(a+i),name:'Canção '+a.split(' ')[0]+' '+'abcdefghijklmnopqrstuvwxyz'[i].repeat(3),artists:[{id:id(a),name:a}],album:{name:'Disco',release_date:'1990-01-01'}})));
const api2=async(m,url)=>{const q=new URL(url,'https://x.y').searchParams,s=q.get('q')||'',o=+q.get('offset')||0;if(q.get('type')==='artist')return {artists:{items:Object.keys(D2).filter(a=>parecido(a,s)>.3).map(a=>({id:id(a),name:a}))}};
  const ar=s.match(/^artist:"(.+)"$/)?.[1],l=ar?F2.filter(t=>t.artists[0].name===ar):F2.filter(t=>nrm(s).includes(nrm(t.name)));return {tracks:{items:l.slice(o,o+10),next:l.length>o+10}}};
const cita=n=>F2.filter((_,i)=>i%5===0||i%5===2).filter(t=>t.artists[0].name!=='Dupla Curta').slice(0,n).map(t=>[t.name,t.artists[0].name]);
async function show(frase,{musicas=cita(8),aconteceu=true,completo,artistas=['Chitãozinho & Xororó','Jorge & Mateus'],quantas}={}){
  const plan=P.parse(frase,{solto:true});if(quantas){plan.count=quantas;plan.pediu=true}let prompt='';
  const pg={titulo:'Turnê Entretempos em Curitiba',url:'https://jornal.exemplo/b',trecho:'Turnê Entretempos: '+artistas.join(' e ')+'.',texto:'Entretempos. '+F2.map(t=>t.name).join(', ')};
  const r=await E.montar(plan,frase,{api:api2,check:()=>{},origem:async()=>'BR',web:async()=>({resultados:[pg]}),think:async o=>{prompt=o.prompt;const v=/entender o pedido/.test(o.titulo)?{tipo:'obra',obra:'entre tempos',que:'show'}:{achou:true,nome:'Turnê Entretempos',artistas,aconteceu,completo,musicas};return {dados:o.valida(v)}}});
  return {...r,prompt};
}
test('Playlist · pediu 20, são 20: sucessos citados numa notícia não são o repertório inteiro',async()=>{
  for(const f of ['monta uma playlist para a turne do show entre tempos, quero 20 musicas','monta uma playlist do show entre tempos com 20 músicas','monta uma playlist do show entre tempos, observação: 20 músicas','monta uma playlist do show entre tempos']){
    const r=await show(f);assert.equal(r.songs.length,20,f);assert.equal(r.total,20);assert.equal(new Set(r.songs.map(s=>s.id)).size,20);assert.deepEqual(r.songs.slice(0,8).map(s=>s.name),cita(8).map(m=>m[0]),'as citadas vêm primeiro');
    assert.match(r.aviso,/completei com sucessos de Chitãozinho & Xororó e Jorge & Mateus/);assert.match(r.prompt,/^Hoje é \d+ de [a-zç]+ de \d{4}\. Se as datas dos shows são depois de hoje/);
  }
  // o setlist publicado inteiro continua mandando quando ele não disse quantas; dizendo, completa
  const st=await show('playlist do show entre tempos',{completo:true,musicas:cita(10)});assert.equal(st.songs.length,10);assert.match(st.aviso,/10 de 10/);
  const mais=await show('playlist do show entre tempos com 20 músicas',{completo:true,musicas:cita(10)});assert.equal(mais.songs.length,20);assert.match(mais.aviso,/Repertório publicado.*Completei com sucessos/);
  const menos=await show('playlist do show entre tempos com 5 músicas',{completo:true,musicas:cita(10)});assert.equal(menos.songs.length,5);assert.match(menos.aviso,/5 de 5/);
  // um dos artistas tem poucas músicas: os outros completam; se não houver mesmo, ela diz quantas achou
  assert.equal((await show('playlist do show entre tempos com 20 músicas',{musicas:[],artistas:['Dupla Curta','Jorge & Mateus']})).songs.length,20);
  const falta=await show('playlist do show entre tempos com 30 músicas',{musicas:[],artistas:['Dupla Curta','Jorge & Mateus']});assert.equal(falta.songs.length,21);assert.match(falta.aviso,/Só achei 21 músicas/);
});
test('Playlist · a observação entende quantas músicas ele quer, sem confundir com ano nem com nome de banda',()=>{
  for(const [f,achadas,n,so] of [['quero 20 músicas',8,20,true],['eu pedi 20',8,20,true],['só veio 8 músicas, eu pedi 20',8,20,true],['20',8,20,true],['são vinte músicas',8,20,true],['faltaram 12',8,20,true],['coloca mais 10',8,18,true],['mais ou menos 20',8,20,true],['8 em vez de 20',8,20,true],['só 10 músicas',20,10,true],
    ['completa',8,0,true],['faltou música',8,0,true],['veio só 8',8,0,true],['quero 15 músicas só do Jorge e Mateus',8,15,false],['coloca 5 do Queen e 5 do Nirvana',20,10,false],
    ['só bandas dos anos 90',20,0,false],['só músicas de 2010',20,0,false],['é do CPM 22',20,0,false],['quero Maroon 5',20,0,false],['tira as ao vivo',20,0,false],['mais animadas',20,0,false]]){
    const q=E.quantas(f,achadas);assert.deepEqual([q.n,q.so],[n,so],f);}
  assert.ok(E.quantas('quero 300 músicas',8).demais);
});

// 26/12/2026, de novo: pediu 25 e vieram 8. A IA leu "Chitãozinho" e "Xororó" como duas pessoas (ou não disse quem canta) e não havia de quem completar.
test('Playlist · completa a quantidade mesmo quando a IA erra o nome das duplas ou o Spotify para na primeira página',async()=>{
  const f='monta uma playlist da turne entre tempos com 25 musicas',duplas=['Chitãozinho & Xororó','Jorge & Mateus'];
  const roda=async(artistas,{musicas=cita(8),umaPagina,ia}={})=>{
    const pg={titulo:'Turnê Entretempos',url:'https://jornal.exemplo/c',trecho:'Turnê Entretempos: '+duplas.join(' e ')+'.',texto:'Entretempos. '+F2.map(t=>t.name).join(', ')};
    return E.montar(P.parse(f,{solto:true}),f,{check:()=>{},origem:async()=>'BR',web:async()=>({resultados:[pg]}),api:umaPagina?async(m,u)=>/offset=[1-9]/.test(u)?{tracks:{items:[]}}:api2(m,u):api2,
      think:async o=>{if(/escolher/.test(o.titulo)){if(!ia)throw Error('sem cota');return {dados:o.valida({musicas:[['Bohemian Rhapsody','Queen'],...F2.map(t=>[t.name,t.artists[0].name])]})}}return {dados:o.valida({achou:true,nome:'Turnê Entretempos',artistas,aconteceu:false,musicas})}}});
  };
  for(const a of [['Chitãozinho','Xororó','Jorge','Mateus'],['Chitãozinho y Xororó','Jorge and Mateus'],[],duplas]){
    const r=await roda(a);assert.equal(r.songs.length,25,a.join()||'sem artistas');assert.equal(new Set(r.songs.map(s=>s.id)).size,25);assert.ok(r.songs.every(s=>duplas.includes(s.artist)));
  }
  const p=await roda(duplas,{umaPagina:true,ia:true});assert.equal(p.songs.length,25);assert.ok(p.songs.every(s=>duplas.includes(s.artist)),'a IA só completa com quem é do show');
  const semDono=await roda([],{musicas:cita(8).map(m=>[m[0],''])});assert.equal(semDono.songs.length,25);
  const curta=await roda(duplas,{umaPagina:true});assert.ok(curta.songs.length<25);assert.match(curta.aviso,/Só achei \d+ músicas/);
});

// 30/12/2026: "musicas dos velozes e furiosos" virou sucessos de Vin Diesel, Paul Weller e Michelle Rodriguez
test('Playlist · filme usa a trilha, nunca músicas dos atores',async()=>{
  const nomes={'Wiz Khalifa':['See You Again'],'Flo Rida':['GDFR','Whistle'],'Teriyaki Boyz':['Tokyo Drift'],'Vin Diesel':['Feel Like I Do','Days Are Gone']},T3=Object.entries(nomes).flatMap(([a,l])=>l.map(n=>({id:id(a+n),name:n,artists:[{id:id(a),name:a}],album:{name:'x',release_date:'2015-01-01'}})));
  const api=async(m,u)=>{const q=new URL(u,'https://x.y').searchParams,s=nrm(q.get('q')||'');return q.get('type')==='artist'?{artists:{items:Object.keys(nomes).map(a=>({id:id(a),name:a}))}}:{tracks:{items:T3.filter(t=>s.includes(nrm(t.name))||s.includes(nrm(t.artists[0].name)))}}};
  const f='monta uma playlist com as musicas do filme velozes e furiosos umas 3 musicas',regras=[];
  const roda=(musicas,ia)=>E.montar(P.parse(f,{solto:true}),f,{api,check:()=>{},origem:async()=>'US',web:async()=>({resultados:[{titulo:'Trilha de Velozes e Furiosos',url:'https://cinema.exemplo/a',trecho:'Velozes e Furiosos com Vin Diesel',texto:'Velozes e Furiosos. See You Again, Wiz Khalifa. Vin Diesel.'}]}),
    think:async o=>{if(/escolher/.test(o.titulo)){regras.push(o.prompt);return {dados:o.valida({musicas:ia})}}return {dados:o.valida(/entender o pedido/.test(o.titulo)?{tipo:'obra',obra:'Velozes e Furiosos',que:'filme'}:{achou:true,nome:'Velozes e Furiosos',artistas:['Vin Diesel'],aconteceu:true,musicas})}}});
  const r=await roda([['See You Again','Wiz Khalifa']],[['GDFR','Flo Rida'],['Tokyo Drift','Teriyaki Boyz']]);
  assert.deepEqual(r.songs.map(s=>s.name),['See You Again','GDFR','Tokyo Drift']);assert.doesNotMatch(r.entendi+r.aviso,/Diesel/);assert.match(r.aviso,/1 música citada.*2 foram escolhidas pela IA/);assert.match(regras[0],/nem músicas gravadas por atores/);
  const nada=await roda([],[]);assert.equal(nada.songs.length,0);assert.match(nada.duvida,/não descobri as músicas da trilha/);
});
