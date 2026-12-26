// Somente metadados do catálogo oficial. A seleção continua local até a revisão.
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const live = /\b(ao vivo|live at|live in|live version|live from|live on|live recording|en vivo)\b|[-(\[]\s*live\b/i;
const alternate = /\b(karaoke|tribute|cover|instrumental|remix|sped up|slowed)\b/i;
const genres = { 'rock nacional':'brazilian rock', 'rock brasileiro':'brazilian rock', 'rock classico':'classic rock', 'rock alternativo':'alternative rock', 'rock internacional':'rock', 'funk brasileiro':'funk carioca', 'musica eletronica':'electronic', 'eletronica':'electronic', 'sertanejo universitario':'sertanejo universitario', 'lo fi':'lo-fi', 'hip hop':'hip hop', 'rap nacional':'brazilian hip hop', 'musica classica':'classical' };
const counts={uma:1,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,catorze:14,quatorze:14,quinze:15,dezesseis:16,dezessete:17,dezoito:18,dezenove:19,vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90,cem:100};
function spokenCount(s){
  return norm(s).replace(/\b([a-z]+)(?: e (uma|duas|tres|quatro|cinco|seis|sete|oito|nove))?(?= (?:musicas?|faixas?|sons|cancoes)\b)/g,
    (m,a,b)=>Object.hasOwn(counts,a)?String(counts[a]+(counts[b]||0)):m);
}
function parse(text,{solto}={}){   // solto: quem entende o assunto é o playlist-entender.js
  const request=norm(text);
  const mode=/\b(?:modo rapido|em lote|sem acompanhar|sem abrir o spotify)\b/.test(request)?'fast':
    /\b(?:modo visual|acompanhar|com o mouse|ver (?:o )?mouse|quero ver (?:voce |a nova )?(?:montando|criando))\b/.test(request)?'visual':'live';
  const s=text.trim().replace(/play list/ig,'playlist')
    .replace(/(?:\s*,?\s+(?:e\s+)?(?:eu\s+)?(?:quero\s+)?(?:no modo (?:visual|r[aá]pido|ao vivo)|modo (?:visual|r[aá]pido|ao vivo)|em lote|sem abrir o spotify|sem acompanhar|com o mouse|ver (?:o )?mouse(?: (?:mexendo|se movendo))?|acompanhar(?: (?:ao vivo|a montagem|pelo mouse))?|ver (?:voc[eê] |a nova )?(?:montando|criando)))[.!?]*$/i,'').trim();
  const n=spokenCount(s);
  // "umas 20 musicas" e também "coloca uns 20 rocks"
  const count=n.match(/\b(\d{1,3}) (?:musicas?|sons|faixas?|cancoes)\b/)||n.match(/\b(?:coloca|coloque|bota|bote|poe|ponha|adiciona|adicione|com|umas|uns) (\d{1,3}) (?!anos\b)[a-z]{3,}/);
  const year=n.replace(/\b\d+ (?:musicas?|sons|faixas?|cancoes)\b/g,'').match(/\b(anos |decada de )?((?:19|20)\d{2}|[5-9]0)\b/);
  let range;
  if(year){
    const start=Number(year[2])+(year[2].length===2?1900:0);
    range=[start,start+(year[1]?9:0)];
  }
  const title=s.match(/(?:chamada|nomeada|com (?:o )?nome)\s+["“]([^"”]+)["”]/i)?.[1];
  const chunk=s.replace(/(?:chamada|nomeada|com (?:o )?nome)\s+["“][^"”]+["”]/ig,'');
  let entries=chunk.split(/(?:m[uú]sicas|faixas|canções|playlist|seguintes)\s*[:\n]/i).slice(1).join('\n');
  if(!entries && /[;\n]|open\.spotify\.com\/track\//i.test(chunk))entries=chunk.replace(/^.*?playlist\s*(?:no spotify\s*)?(?:com|de)?\s*/i,'');
  if(!entries && !count && /playlist\b.*\bcom\b.*(?:,| e ).+\b(?:de|do|da|por)\b/i.test(chunk))entries=chunk.replace(/^.*?playlist\b.*?\bcom\s+/i,'');
  if(!entries && /playlist.*\bcom\s+(?:as|estas|essas)\s+(?:m[uú]sicas|faixas)\b/i.test(chunk)){
    entries=chunk.replace(/^.*?\bcom\s+(?:as|estas|essas)\s+(?:m[uú]sicas|faixas)\b/i,'');
  }
  entries=entries.replace(/^\s*(?:(?:as|essas|estas)\s+)?(?:seguintes\s+)?(?:m[uú]sicas|faixas)\s+/i,'');
  // "com as músicas DO fulano" é um pedido pelo artista, não uma lista de títulos
  if(/^\s*d[aeo]s?\s/i.test(entries) && !/[;:\n]/.test(chunk))entries='';
  const spoken=/\bcom\s+(?:(?:as|estas|essas)\s+)?(?:seguintes\s+)?(?:m[uú]sicas|faixas)\s+/i.test(chunk) && !/[;:\n]/.test(chunk);
  const list=entries.split(spoken?/,\s*|\s+e\s+/i:/[;\n]+|,\s+|\s+e\s+(?=[^,;\n]+(?:\s[-–—]\s|\s(?:de|do|da|por)\s))/i)
    .map(x=>x.replace(/^\s*(?:[-•]|\d+[.)])\s*/,'').replace(/\s+no spotify[.!]?$/i,'').trim()).filter(Boolean);
  if(count && !Number(count[1]))throw Error('Peça pelo menos uma faixa.');
  if(list.length>100 || +count?.[1]>100)throw Error('Use até 100 faixas por playlist.');
  const base=spokenCount(chunk).replace(/^.*?(?:playlist|lista de (?:musicas|reproducao))\b/,'')
    .replace(/\b(?:no meu spotify|no spotify|do spotify|spotify|privada|para mim|pra mim|(?:(?:com|umas|uns|de) )*\d+ (?:musicas?|faixas?|sons|cancoes)|musicas|faixas|genero|estilo)\b/g,' ')
    .replace(/\b(?:dos )?(?:anos |decada de )?(?:(?:19|20)\d{2}|[5-9]0)\b/g,' ')
    .replace(/\b(?:sem|evit\w*|nao inclua|para |pra |exclu\w*)\b.*$/,'').trim().replace(/^(?:(?:com|de|do|das|dos|da) +)+/,'').replace(/\s+/g,' ').trim();
  const genre=genres[base]||base;
  if(!solto && !list.length && (!genre || /^(?:de|com|uma|as|das|para)$/.test(genre)))throw Error('Diga um gênero ou escreva “Playlist com as músicas:” e um título por linha.');
  const name=title || (list.length?'Minha seleção':[(base[0]||'').toUpperCase()+base.slice(1),year?.[0]].filter(Boolean).join(' · '));
  return {mode,pediu:!!count||!!list.length,titulo:title||'',name,genre,list,range:list.length?null:range,count:list.length || Number(count?.[1]||20),
    noLive:/\b(?:sem|evit\w*|exclu\w*|nao)\b.*\b(?:ao vivo|live)\b/.test(n)};
}
function track(t){
  if(!t || !/^[A-Za-z0-9]{22}$/.test(t.id) || !t.name || t.is_playable===false || t.is_local || !t.artists?.length)return null;
  return {id:t.id,name:t.name,artist:t.artists.map(a=>a.name).join(', '),autores:t.artists.map(a=>({id:a.id,nome:a.name})),album:t.album?.name||'',year:Number(t.album?.release_date?.slice(0,4))||null};
}
function score(t,q){
  const name=norm(t.name.split(/\s[-–—] (?:remaster|live|\d{4})/i)[0]), artist=norm(t.artist);
  const query=norm(q);
  if(!name || !(' '+query+' ').includes(' '+name+' '))return -1;
  const rest=query.replace(name,'').trim().replace(/^(?:de|do|da|dos|das|por|by) /,'');
  if(rest && !(' '+artist+' ').includes(' '+rest+' '))return -1;
  return (rest?10:0)+(query===norm(t.name)?3:0)-(alternate.test(t.name)||live.test(t.name)?2:0);
}
async function search(plan,{api,step,check,searching=()=>{},aceita}){
  const songs=[],missing=[],seen=new Set();
  const add=t=>{
    if(!t || plan.noLive && live.test(t.name+' '+t.album) || plan.range && (!t.year || t.year<plan.range[0] || t.year>plan.range[1]))return false;
    const key=norm(t.name.replace(/\s*[-(\[]\s*(?:remaster|\d{4} remaster|deluxe|live|ao vivo).*$/i,''))+'|'+norm(t.artist.split(',')[0]);
    if(seen.has(key)||seen.has(t.id))return false;
    seen.add(key);seen.add(t.id);songs.push(t);return true;
  };
  const find=async(q,offset=0)=>{
    const data=await api('GET','/search?'+new URLSearchParams({type:'track',limit:'10',offset:String(offset),q}));
    return {results:(data.tracks?.items||[]).map(track).filter(Boolean),more:!!data.tracks?.next};
  };
  if(plan.list.length){
    for(const entry of plan.list){
      await check();
      searching(entry);
      const id=entry.match(/^(?:spotify:track:|https:\/\/open\.spotify\.com\/(?:intl-\w+\/)?track\/)([a-zA-Z0-9]{22})(?:\?.*)?$/)?.[1];
      let pick;
      if(id) {
        try {pick=track(await api('GET','/tracks/'+id))}catch(e){if(e.code!==404)throw e}
      }else{
        const {results}=await find(entry.replace(/\s+(?:de|do|da|por|[-–—])\s+/i,' '));
        pick=results.filter(t=>score(t,entry)>=0).sort((a,b)=>score(b,entry)-score(a,entry))[0];
      }
      if(!add(pick))missing.push(entry);
      step(songs,missing);
    }
  }else{
    const q='genre:"'+plan.genre+'"'+(plan.range?' year:'+(plan.range[0]===plan.range[1]?plan.range[0]:plan.range.join('-')):'');
    for(let page=0;page<20 && songs.length<plan.count;page++){
      await check();
      searching(plan.genre,page+1);
      const {results,more}=await find(q,page*10);
      for(const t of results){if(!alternate.test(t.name)&&(!aceita||await aceita(t)))add(t);if(songs.length>=plan.count)break}
      step(songs,missing);
      if(!more)break;
    }
  }
  return {songs,missing};
}
// Cria a playlist já privada e vazia (uma vez só por pedido).
async function create(draft,api,check){
  if(!draft.id){
    await check();
    let p;
    try{p=await api('POST','/me/playlists',{name:draft.name,public:false})}
    catch(e){if(e.code)throw e;throw Error('O Spotify não confirmou a criação. Confira suas playlists antes de repetir o pedido.')}
    if(!/^[a-zA-Z0-9]{22}$/.test(p.id))throw Error('Resposta sem ID. Confira suas playlists no Spotify antes de repetir.');
    draft.id=p.id;
  }
  return 'https://open.spotify.com/playlist/'+draft.id;
}
// Nunca repetir um POST ao perder a resposta. Após uma falha, só ler e reconciliar.
async function save(draft,api,check,{live=false,opened=()=>{},progress=()=>{}}={}){
  // Uma escrita por faixa só no modo acompanhado. Uma leitura final verifica a ordem.
  if(!draft.songs.length || draft.songs.length>100 || !draft.name.trim())throw Error('Confira o nome e as faixas.');
  const ids=draft.songs.map(t=>t.id);
  const url=await create(draft,api,check);
  await opened(url);
  const path='/playlists/'+draft.id+'/items';
  const read=async()=>{
    const found=[];
    for(let offset=0;offset<150;offset+=50){
      await check();
      const p=await api('GET',path+'?limit=50&offset='+offset);
      if(!Array.isArray(p.items))throw Error('Não consegui verificar o conteúdo da playlist.');
      found.push(...p.items.map(x=>{const t=x?.item||x?.track;return t?.linked_from?.id||t?.id}));
      if(!p.next)return found;
    }
    throw Error('A playlist foi modificada no Spotify. Confira no aplicativo.');
  };
  function matches(found,count){
    return found.length===count && found.every((id,i)=>id===ids[i]);
  }
  const before=await read();
  if(before.length && !matches(before,ids.length))throw Error('A playlist já tem outras faixas. Confira no Spotify.');
  if(!before.length){
    const size=live?1:ids.length;
    for(let i=0;i<ids.length;i+=size){
      await check();
      await progress('adding',i);
      await check();
      const uris=ids.slice(i,i+size).map(id=>'spotify:track:'+id);
      try{await api('POST',path,{uris})}
      catch(err){
        if(err.code)throw err;
        // Uma resposta perdida pode significar que a faixa já está lá.
        await progress('checking',i);
        if(!matches(await read(),i+size))throw Error('O Spotify não confirmou a gravação. Confira a lista antes de repetir.');
      }
      await progress('added',i+size);
    }
  }
  await progress('verifying',ids.length);
  if(!matches(before.length?before:await read(),ids.length))
    throw Error('O Spotify não confirmou todas as faixas na ordem pedida. Confira a playlist antes de continuar.');
  await check();
  return url;
}
module.exports={parse,search,save,create,score,track,live,alternate,genres,spokenCount};
