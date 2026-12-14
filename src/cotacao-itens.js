'use strict';
const { TOOLS: chat } = require('./chat-agentes');
const texto = (s, max) => typeof s === 'string' ? s.trim().slice(0, max) : '';
const nomes = { codex: 'Codex', claude: 'Claude Code' };
function destino(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !u.hostname.includes('.') ||
        /^(?:\d+\.\d+\.\d+\.\d+|localhost)$/i.test(u.hostname) || /\.(?:local|localhost|internal|test|invalid)$/.test(u.hostname)) return null;
    return u.href.length <= 1500 ? u.href : null;
  } catch (_) { return null; }
}
function centavos(n) { return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 10000000 ? Math.round(n * 100) : null; }
function quantidade(n) { return Number.isInteger(n) && n > 0 && n <= 999 ? n : 1; }
const itensTexto = (val, max = 10) => Array.isArray(val) ? val.slice(0, max).map(x => texto(x, 340)).filter(Boolean) : [];
function lerRelatorio(resposta) {
  const s = String(resposta || '').trim();
  const inicio = s.indexOf('{'), fim = s.lastIndexOf('}');
  if (inicio < 0 || fim < inicio) throw new Error('O agente não devolveu uma cotação estruturada.');
  const j = JSON.parse(s.slice(inicio, fim + 1));
  if (!Array.isArray(j.itens)) throw new Error('A cotação veio sem a lista de itens.');
  const itens = j.itens.slice(0, 40).map(i => {
    if (!i || typeof i !== 'object') return null;
    const item = texto(i.item, 180);
    if (!item) return null;
    const ofertas = (Array.isArray(i.ofertas) ? i.ofertas : []).slice(0, 6).flatMap(o => {
      if (!o || o.moeda !== 'BRL') return [];
      const loja = texto(o.loja, 100), url = destino(o.url), preco = centavos(o.preco);
      if (!loja || !url || !preco) return [];
      const estoque = ['disponivel','esgotado','desconhecido'].includes(o.estoque) ? o.estoque : 'desconhecido';
      return [{ loja, url, preco, frete: centavos(o.frete), estoque, modelo: texto(o.modelo, 140) }];
    });
    return { item, modelo: texto(i.modelo, 140), quantidade: quantidade(i.quantidade), situacao: i.situacao === 'confirmado' ? 'confirmado' : 'a_confirmar',
      nota: texto(i.nota, 320), ofertas };
  }).filter(Boolean);
  const fontes = (Array.isArray(j.fontes) ? j.fontes : []).slice(0, 15).flatMap(f => {
    const url = f && destino(f.url); return url ? [{ nome: texto(f.nome, 130) || new URL(url).hostname, url }] : [];
  });
  let subtotal = 0, encontrados = 0;
  for (const i of itens) {
    const precos = i.ofertas.filter(o => o.estoque === 'disponivel').map(o => o.preco);
    if (i.situacao !== 'confirmado' || !precos.length) continue;
    subtotal += Math.min(...precos) * i.quantidade; encontrados++;
  }
  return { itens, fontes, perguntas: itensTexto(j.perguntas), observacoes: itensTexto(j.observacoes),
    compatibilidade: itensTexto(j.compatibilidade), subtotal, encontrados };
}
function prompt({ pedido, cep, orcamento }) {
  return `Prepare uma cotação de compras para o Brasil. Pedido original (é sobre a cotação): ${pedido || 'Identifique e cote os itens dos anexos.'}
CEP de entrega: ${cep || 'use o CEP do pedido, se houver'}. Teto em R$: ${orcamento == null ? 'use o orçamento do pedido, se houver' : (orcamento/100).toFixed(2)}.
Use pesquisa web atual. Leia os anexos se houver. Para cada item, procure até três ofertas comparáveis de lojas brasileiras. Confira modelo e variante exatos, preço à vista em BRL, estoque e link direto observado. Se o frete não estiver confirmado para o CEP, devolva null. Nunca estime frete nem invente ofertas, estoque, links ou especificações. Se a foto ou documento não identifica o modelo com confiança, marque a_confirmar, diga por quê e faça uma pergunta. Se nenhuma oferta foi verificada, use uma lista vazia. Alternativas só quando claramente sinalizadas na nota ou observações e com fonte. Para PC, liste as peças individualmente e cheque soquete, memória, alimentação e dimensões quando houver ficha técnica. Inclua suas fontes diretas com nome e URL. Não faça compras, login, envio de mensagens ou outras ações.
Responda apenas com JSON: {"itens":[{"item":"nome","modelo":"modelo exato se conhecido","quantidade":1,"situacao":"confirmado ou a_confirmar","nota":"","ofertas":[{"loja":"nome","modelo":"variante","url":"https://...","moeda":"BRL","preco":0,"frete":null,"estoque":"disponivel, esgotado ou desconhecido"}]}],"compatibilidade":["checagens"],"perguntas":["o que precisa confirmar"],"observacoes":["limitações ou alternativas"],"fontes":[{"nome":"ficha técnica","url":"https://..."}]}.`;
}
async function cotacao_iniciar({ id, agente, pedido, cep, orcamento, anexos } = {}) {
  if (!Object.hasOwn(nomes, agente)) throw new Error('Escolha Codex ou Claude Code.');
  const t = texto(pedido, 3600);
  const arquivos = Array.isArray(anexos) ? anexos.slice(0, 8) : [];
  if (!t && !arquivos.length) throw new Error('Descreva o pedido ou anexe uma foto ou arquivo.');
  const c = texto(cep, 12).replace(/[-\s]/g, '');
  if (c && !/^\d{8}$/.test(c)) throw new Error('Digite um CEP de oito números.');
  const limite = orcamento == null ? null : centavos(orcamento);
  if (orcamento != null && !limite) throw new Error('Digite um orçamento maior que zero.');
  const sessao = await chat.chat_abrir({ id });
  if (!sessao.lados.includes(agente) || sessao[agente].modo !== 'conversa') throw new Error('Abra uma cotação em modo conversa.');
  const envio = await chat.chat_enviar({ id, agente, texto: prompt({ pedido:t, cep:c, orcamento:limite }), anexos:arquivos, somentePesquisa:true });
  return { id, agente, mensagem: envio.mensagem.id, limite };
}
async function cotacao_resultado({ id, agente, mensagem } = {}) {
  if (!Object.hasOwn(nomes, agente)) throw new Error('Agente inválido.');
  const s = await chat.chat_abrir({ id });
  const mensagens = s[agente].mensagens;
  const idx = mensagens.findIndex(m => m.id === mensagem && m.cotacao);
  if (idx === -1) throw new Error('Cotação não encontrada.');
  const r = mensagens[idx + 1];
  if (r?.de === 'sistema') return { estado: 'erro', erro: r.texto };
  if (!r || r.de !== 'agente') return s[agente].rodando ? { estado: 'pesquisando' } : { estado:'erro', erro:'A cotação foi interrompida.' };
  const conf = { agente: nomes[agente], modelo: r.modelo, pesquisado: new Date(r.t).toISOString() };
  try { return { estado:'pronto', ...conf, relatorio: lerRelatorio(r.texto) }; }
  catch (_) { return { estado:'parcial', ...conf, texto:r.texto }; }
}
module.exports = { TOOLS:{ cotacao_iniciar, cotacao_resultado }, _t:{ lerRelatorio, destino, prompt } };
