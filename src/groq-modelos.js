// Modelos do Groq usados pelos módulos do processo principal (a tela usa public/nova-groq.js).
// llama-3.3-70b-versatile e llama-3.1-8b-instant foram desligados no plano grátis em 16/08/2026;
// o substituto indicado pelo Groq é a família qwen 27b.
const LISTA = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];

// Ajusta o corpo do pedido conforme o modelo:
// gpt-oss usa reasoning_effort; qwen manda o "pensamento" dentro do texto (<think>) se não for escondido,
// o que quebra JSON e ferramentas — por isso reasoning_format 'hidden' sempre.
function ajustar(corpo, esforco = 'low') {
  const m = String(corpo && corpo.model || '');
  if (/gpt-oss/.test(m)) corpo.reasoning_effort = esforco;
  else if (/qwen/.test(m)) { corpo.reasoning_format = 'hidden'; corpo.reasoning_effort = esforco === 'medium' || esforco === 'high' ? 'low' : 'none'; }
  return corpo;
}

const limpar = t => String(t == null ? '' : t).replace(/<think>[\s\S]*?<\/think>/g, '').trim();

module.exports = { LISTA, ajustar, limpar };
