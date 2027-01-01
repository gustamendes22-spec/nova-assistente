// NOVA — o botão de microfone (robô e modo trabalho): recebe a gravação, devolve o texto e esquece o áudio.
// Quem OUVE é o Whisper do Groq (cota grátis de áudio, separada da de texto); quem FAZ é o caminho do pedido escrito (robo_perguntar → código → Codex).
// Aqui nada é executado nem guardado. A regra de "sim"/"não" por voz fica em resposta(): é código, não IA.
const dep = { transcrever: (...a) => require('./transcricao').transcrever(...a) };
const LIMITE = 12 * 1024 * 1024;
// o que o Whisper inventa quando só há silêncio
const VAZIO = /^\W*(legendas? (pela|por|da) .*|.*amara\.org.*|obrigad[oa] por assistir\W*|(e a[íi],? )?tchau,? tchau\W*|\W*)$/i;
// nomes que ele costuma falar: ajuda o Whisper a escrever certo
const NOMES = 'NOVA, abre o Spotify, YouTube, Gmail, Excel, Mercado Livre, GitHub, Claude, Codex, GSM, São Roque, playlist, planilha.';
async function voz_transcrever({ b64, mime = 'audio/webm', barra } = {}) {
  if (!b64) throw new Error('Não chegou nenhum áudio.');
  const buf = Buffer.from(String(b64).replace(/^data:[^,]*,/, ''), 'base64');
  if (buf.length > LIMITE) throw new Error('A gravação ficou grande demais. Fale em partes menores.');
  if (buf.length < 800) return { texto: '', vazio: true };
  const ext = /ogg/.test(mime) ? 'ogg' : /mp4|m4a/.test(mime) ? 'm4a' : /wav/.test(mime) ? 'wav' : 'webm';
  let r; try { r = await dep.transcrever(buf, 'fala.' + ext, String(mime).split(';')[0], barra ? await require('./barra-rapida').dicas() : NOMES); }
  catch (e) {
    const m = String(e.message || e);
    if (/429|rate.?limit/i.test(m)) throw new Error('A cota grátis de áudio do Groq acabou por agora. Dá para escrever o pedido enquanto isso.');
    if (/401|invalid api key/i.test(m)) throw new Error('A chave do Groq não foi aceita. Confira em Configurar.');
    throw new Error(m.slice(0, 200));
  }
  const t = String(r.texto || '').replace(/\s+/g, ' ').trim();
  if (!t || r.silencio || VAZIO.test(t) || t === NOMES || /^abre o? ?\.?$/i.test(t)) return { texto: '', vazio: true };
  return { texto: t.slice(0, 4000), segundos: Math.round(r.seg || 0) };
}
module.exports = { TOOLS: { voz_transcrever }, _t: { dep, VAZIO } };
