// "cadastra cliente", "faz o cadastrar cliente", "repete cadastrar cliente" = a tarefa que ele ensinou com o nome "cadastrar cliente".
function mesmoNomeTarefa(dito,nome){
  const fora=new Set('a o as os um uma de do da dos das no na meu minha tarefa novo nova para pra mim favor por ai agora novamente operador'.split(' '));
  const limpa=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(w=>w&&!fora.has(w));
  let a=limpa(dito);const b=limpa(nome);
  if(!b.length)return false;
  if(a.length===b.length+1&&/^(?:faz|faca|fazer|repete|repita|repetir|executa|execute|executar|roda|rode|rodar)$/.test(a[0]))a=a.slice(1);
  // o verbo vem no nome como "cadastrar" e na fala como "cadastra" ou "cadastre"
  const raiz=w=>w.replace(/(?:ar|er|ir|a|e|o)$/,'');
  return a.length===b.length&&a.every((w,i)=>w===b[i]||(i===0&&raiz(w).length>2&&raiz(w)===raiz(b[0])));
}
// Mesmo roteamento para o texto, a transcrição final e as ferramentas do Live.
function intencaoOperador(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').replace(/^nova[, ]+/,'').trim();
  if(/^(?:(?:abre|abra|abrir|ativar|ative|iniciar) (?:o )?)?(?:modo )?operador[.!?]?$/.test(s))return 'inicio';
  if(/^(?:modo )?operador\b[,: ]+(?:(?:paus\w*|parar|cancele?|cancelar|cancela|continu\w*|retom\w*)(?: (?:tudo|a fila))?|par[ae] (?:tudo|a fila))[.!]?$/i.test(s))return 'controle';
  // "aprende isso", "aprende a cadastrar cliente", "deixa eu te ensinar uma coisa": ele vai mostrar no PC
  const x=s.replace(/^(?:modo )?operador[,: ]+/,'');
  if(/^(?:aprend[ae] (?:isso|isto|ess[ae] tarefa|est[ae] tarefa|uma (?:nova )?tarefa|uma coisa|o que eu (?:vou|for)|comigo|como (?:eu )?|a \w+(?:ar|er|ir|or)\b)|(?:grav[ae]|memoriz[ae]) (?:isso que eu|o que eu (?:vou|for)|uma (?:nova )?tarefa|ess[ae] tarefa|(?:os )?meus passos|os passos)|(?:eu )?(?:vou|quero|deixa eu|deixe eu|posso) te ensinar\b)/.test(x))return 'aprender';
  if(/^(?:(?:o )?que (?:voce|vc) (?:ja )?aprendeu|(?:mostra|mostre|abre|lista|quais) (?:sao )?(?:as )?tarefas (?:(?:que )?(?:voce|vc|eu) (?:ja )?(?:te )?(?:aprendeu|ensinei)|ensinadas|aprendidas))\b/.test(x))return 'inicio';
  if(x.length<120&&intencaoOperador.nomes().some(n=>mesmoNomeTarefa(x,n)))return 'repetir';
  if(/^(?:toque|tocar|toca|reproduz\w*|bota|coloc[ae]) (?:a |uma |minha )*playlist\b/.test(s))return '';
  if(/^(como |o que |qual |me ensina |me explique |por que )/.test(s))return '';
  const command=/\b(mont\w*|cri[ea]\w*|faz|fazer|faca|prepar\w*|ger[ae]\w*|organiz\w*|produz\w*|salv\w*|export\w*|transform\w*|coloc\w*|pesquis\w*|busqu\w*|quero|preciso|preench\w*)\b/.test(s);
  if(!/\b(nao|nunca) (?:quero|crie|cria|faca|monte|gera|gere)\b/.test(s)){
    if((command||/^playlist\b/.test(s))&&/\b(playlist|play list|lista de (?:musicas|reproducao))\b/.test(s))return 'spotify';
    if((command||/^planilha\b/.test(s))&&/\b(planilha|excel|xlsx)\b/.test(s))return 'planilha';
    // organizar a agenda, a semana, os prazos… (com um programa citado, é tarefa no PC)
    if(/\b(?:organiz\w*|arrum[ae]\w*|encaix\w*|planej\w*|distribu\w*|mont\w*|ajeit\w*)\b(?: \S+){0,5} (?:agenda|semana|compromissos|prazos|(?:minhas|as) tarefas|meu dia|rotina|horarios?)\b/.test(s)&&!/\b(?:bloco de notas|word|excel|to ?do|notion|google|arquivos?|pastas?|viagem|aula|horario de estudo|plano de)\b/.test(s))return 'agenda';
  }
  if(/^(?:(?:modo )?operador\b|(?:assum[ae]|control[ae]|us[ae]) (?:o )?(?:meu )?(pc|computador|mouse)\b|(?:faca|faz|execute) (?:isso )?(?:no (?:meu )?(?:pc|computador)|ao vivo)\b)/.test(s))return 'pc';
  return '';
}
intencaoOperador.nomes=()=>[];   // quem usa liga a lista das tarefas ensinadas
intencaoOperador.mesmoNome=mesmoNomeTarefa;
if(typeof module!=='undefined')module.exports=intencaoOperador;
