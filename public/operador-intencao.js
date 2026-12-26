// Mesmo roteamento para o texto, a transcrição final e as ferramentas do Live.
function intencaoOperador(text){
  const s=String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').replace(/^nova[, ]+/,'').trim();
  if(/^(?:(?:abre|abra|abrir|ativar|ative|iniciar) (?:o )?)?(?:modo )?operador[.!?]?$/.test(s))return 'inicio';
  if(/^(?:modo )?operador\b[,: ]+(?:paus\w*|parar|cancele?|cancelar|cancela|continu\w*|retom\w*)[.!]?$/i.test(s))return 'controle';
  if(/^(?:toque|tocar|toca|reproduz\w*|bota|coloc[ae]) (?:a |uma |minha )*playlist\b/.test(s))return '';
  if(/^(como |o que |qual |me ensina |me explique |por que )/.test(s))return '';
  const command=/\b(mont\w*|cri[ea]\w*|faz|fazer|faca|prepar\w*|ger[ae]\w*|organiz\w*|produz\w*|salv\w*|export\w*|transform\w*|coloc\w*|pesquis\w*|busqu\w*|quero|preciso|preench\w*)\b/.test(s);
  if(!/\b(nao|nunca) (?:quero|crie|cria|faca|monte|gera|gere)\b/.test(s)){
    if((command||/^playlist\b/.test(s))&&/\b(playlist|play list|lista de (?:musicas|reproducao))\b/.test(s))return 'spotify';
    if((command||/^planilha\b/.test(s))&&/\b(planilha|excel|xlsx)\b/.test(s))return 'planilha';
  }
  if(/^(?:(?:modo )?operador\b|(?:assum[ae]|control[ae]|us[ae]) (?:o )?(?:meu )?(pc|computador|mouse)\b|(?:faca|faz|execute) (?:isso )?(?:no (?:meu )?(?:pc|computador)|ao vivo)\b)/.test(s))return 'pc';
  return '';
}
if(typeof module!=='undefined')module.exports=intencaoOperador;
