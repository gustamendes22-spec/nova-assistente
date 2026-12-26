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
