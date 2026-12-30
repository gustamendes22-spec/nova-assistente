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
  // "guarda uma ideia: avisar o cliente. Mandar o valor e o horário" → título e texto; "abre as minhas ideias" → só abre a tela
  const IDEIA = /^\s*(?:(?:ei|oi|ok|nova|por favor)[, ]+)*(?:me )?(?:guard(?:a|e|ar)|salv(?:a|e|ar)|anot(?:a|e|ar)|registr(?:a|e|ar)|(?:eu )?(tive|tenho|tô com|estou com))\s+(?:a[íi] )?(?:uma|essa|esta|a|mais uma|minha)\s+(?:nova |outra )?id[ée]ia(?![\p{L}])\s*(?:nova |a[íi] |para mim |pra mim )*/iu;
  function ideia(s) {
    s = String(s || '').trim(); const n = N(s); if (/^(?:(?:abr[ea]|abrir|mostr[ae]|mostrar|ver|quero ver|vai para|entra em|entra n?as)\s+)?(?:as |a tela (?:de|das) |nas )?(?:minhas )?ideias(?: guardadas)?$/.test(n)) return { abrir: true };
    if (/^\W*nova id[ée]ia\W*$/i.test(s)) return { abrir: true, nova: true };   // N() tira o "nova" do começo
    if (/^(?:nova ideia|(?:quero )?(?:escrever|criar|cria|anotar|anota|guardar) (?:uma )?(?:nova )?ideia(?: nova)?|(?:guarda|anota|salva|registra) (?:uma|essa|esta) ideia)$/.test(n)) return { abrir: true, nova: true };
    const m = s.match(IDEIA); if (!m) return null; let r = s.slice(m[0].length); if (m[1] && !/^[:,.\-–]/.test(r)) return null;   // "tive uma ideia de presente" é conversa
    if (/^(?:no|n[ao] meu|no meu) di[áa]rio\b/i.test(r)) return null;
    let titulo = ''; const c = r.match(/^\s*(?:com o |chamada |com )?(?:t[íi]tulo|nome)?\s*["“]([^"”]{2,120})["”]\s*[:,.\-–]?\s*/i) || r.match(/^\s*(?:com o )?t[íi]tulo\s+([^:.\n]{2,120})\s*[:.]\s*/i); if (c) { titulo = c[1].trim(); r = r.slice(c[0].length); }
    r = r.replace(/^\s*[:,.\-–]+\s*/, '').replace(/^(?:que [ée]|[ée])\s+/i, '').trim(); if (!c) r = r.replace(/^(?:de|sobre)\s+/i, ''); if (!r && !titulo) return { abrir: true, nova: true };
    if (!titulo) { const f = r.match(/^([^\n]{3,110}?)(?:[.!?]+(?=\s|$)|\n|$)\s*/); if (f) { titulo = f[1].trim(); r = r.slice(f[0].length).trim(); } else { const w = r.slice(0, 80); titulo = (w.match(/^(.{20,}?),/) || [0, w.replace(/\s+\S*$/, '')])[1].trim() + '…'; } }
    const M = t => t.replace(/^\p{Ll}/u, x => x.toUpperCase()); return { titulo: M(titulo).slice(0, 160), descricao: M(r) };
  }
  const api = { vitrine, clima, ideia };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.novaPedidos = api;
})(typeof window !== 'undefined' ? window : globalThis);
