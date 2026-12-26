// NOVA — pedidos que o código reconhece sozinho, iguais no cérebro, no robô e nos testes. Recebe a frase como foi dita.
(function (raiz) {
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().replace(/^(?:(?:ei|oi|ok|nova|por favor)[, ]+)+/, '').replace(/[.!?]+$/, '').trim();
  // "abre a vitrine", "vitrine do sistema, para fazer anúncios", "cria um anúncio do notebook"
  const vitrine = s => { const n = N(s); return n.length <= 90 && (
    /^(?:(?:abr[ea]|abrir|mostr[ae]|mostrar|entra(?:r)? na|vai (?:para|pra)|quero(?: abrir)?)\s+)?(?:a |na |minha )?vitrine(?: gsm| da gsm| da loja| do sistema| da nova)?(?:,? (?:para|pra) (?:eu )?(?:fazer|criar|montar) .*anuncios?.*)?$/.test(n)
    || /^(?:quero |preciso |vamos |bora )?(?:cri(?:a|e|ar)|fa(?:z|ca|zer)|mont(?:a|e|ar)) (?:um |o |outro )?(?:novo )?anuncio(?: (?:do|da|de|para o site|pro site|na vitrine)\b.{0,60})?$/.test(n)); };
  // é o tempo lá fora? "gastei muito tempo", "temperatura do processador" e "clima da equipe" não são
  const DE_COISA = /\b(processador|cpu|gpu|placa|pc|computador|notebook|celular|bateria|ssd|hd|forno|geladeira|agua|cafe|corpo|febre|solda|ferro|estacao de|impressora|motor|carro|cooler|pasta termica|equipe|filme|musica|jogo)\b/;
  const NAO_CLIMA = /(quanto tempo|tempo de|faz tempo|ao mesmo tempo|pronto|termin|demor|claude|projeto|sistema|entrega|quando vai|quando fica)/;
  const LUGAR = '(?:hoje|amanha|agora|depois de amanha|la fora|ai fora|aqui|em|no|na|nos|nas|para|pra|de hoje|de amanha|essa semana|esta semana|segunda|terca|quarta|quinta|sexta|sabado|domingo)';
  const clima = s => { const n = N(s);
    if (NAO_CLIMA.test(n) && !/previsao do tempo|\b(chover|chuva|chovendo)\b/.test(n)) return false;
    if (/previsao( do tempo| de chuva| (pra|para|em|de hoje|de amanha)\b.*|$)/.test(n)) return !/\bprevisao (?:para|pra|de) (?:ficar|entreg|consert)/.test(n);
    if (/\b(chuva|chover|chovendo|chove|guarda.?chuva)\b/.test(n)) return !/^(?:anota|escreve|cria|toca|toque|tocar|pesquis|me lembra)/.test(n);
    if (DE_COISA.test(n)) return false;
    if (/\bclima\b/.test(n)) return true;
    if (/\btemperatura\b/.test(n)) return true;
    if (/\b(calor|frio)\b/.test(n)) return /\b(vai|esta|ta|estar|faz|fazer|fazendo|estara)\b/.test(n) && n.split(' ').length <= 9;
    return /^(?:o )?tempo$/.test(n) || /\bque tempo (?:vai )?faz(?:er)?\b/.test(n) || new RegExp('\\b(?:como|qual|que)\\b.{0,25}\\btempo\\b(?: ' + LUGAR + '\\b.*)?$').test(n) || new RegExp('^(?:me (?:diz|fala|mostra) )?(?:ver )?(?:o )?tempo (?:esta |ta |vai estar |fica )?' + LUGAR + '\\b').test(n);
  };
  const api = { vitrine, clima };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.novaPedidos = api;
})(typeof window !== 'undefined' ? window : globalThis);
