// NOVA — listas de compras e comparação de produtos. A NOVA NUNCA compra nem paga nada: só organiza.
// Listas com orçamento, itens, "comprado" com o preço pago, totais e comparação com critérios e pesos EXPLICADOS.
// Preços de produtos acompanhados vêm do módulo de preços (com fonte e hora). Faltou informação? Aparece em "faltando", nunca é inventada.
// Dados em <userData>/pessoal/compras.json.
const tools = require('./tools');
const B = require('./pessoal-base');

const ARQ = 'compras';
const dados = () => { const d = B.ler(ARQ, { listas: [] }); d.listas ||= []; return d; };
const salvar = d => B.gravar(ARQ, d);
const acharLista = (d, ref) => { const r = String(ref || ''); return d.listas.find(l => l.id === r) || d.listas.find(l => B.norm(l.nome) === B.norm(r)) || d.listas.find(l => B.casa(l.nome, r)) || (!r && d.listas.length === 1 ? d.listas[0] : null); };
const acharItem = (l, ref) => { const r = String(ref || ''); return l.itens.find(i => i.id === r) || l.itens.find(i => B.norm(i.nome) === B.norm(r)) || l.itens.find(i => B.casa(i.nome, r)); };
const arred = v => Math.round(v * 100) / 100;

function totais(l) {
  const pend = l.itens.filter(i => !i.comprado), comp = l.itens.filter(i => i.comprado);
  const est = pend.reduce((s, i) => s + (i.preco_estimado || 0) * (i.quantidade || 1), 0);
  const pago = comp.reduce((s, i) => s + (i.preco_pago != null ? i.preco_pago : 0) * (i.quantidade || 1), 0);
  const semPreco = pend.filter(i => i.preco_estimado == null).map(i => i.nome);
  const t = { itens: l.itens.length, comprados: comp.length, pendentes: pend.length, estimado_pendente: arred(est), pago: arred(pago), previsto_total: arred(est + pago), pendentes_sem_preco: semPreco };
  if (l.orcamento != null) { t.orcamento = l.orcamento; t.disponivel = arred(l.orcamento - pago - est); t.situacao_orcamento = t.disponivel < 0 ? 'estourado' : t.disponivel < l.orcamento * 0.1 ? 'apertado' : 'dentro'; if (semPreco.length) t.aviso = 'Há itens sem preço estimado; o total previsto pode estar abaixo do real.'; }
  return t;
}
const verItem = i => ({ id: i.id, nome: i.nome, quantidade: i.quantidade, preco_estimado: i.preco_estimado, comprado: i.comprado, preco_pago: i.preco_pago, loja: i.loja || undefined, prioridade: i.prioridade, url: i.url || undefined, acompanhando_preco: !!i.preco_id });

async function compras_lista_criar(a = {}) {
  const d = dados(); const nome = B.txt(a.nome, 80); if (!nome) throw new Error('Qual o nome da lista?');
  if (d.listas.some(l => B.norm(l.nome) === B.norm(nome))) return { criada: false, duplicada: true, aviso: 'Já existe uma lista com esse nome.' };
  if (d.listas.length >= 40) throw new Error('Já são 40 listas; apague alguma.');
  const l = { id: B.novoId(), nome, orcamento: a.orcamento != null ? B.dinheiro(a.orcamento) : null, criada: new Date().toISOString(), itens: [] };
  d.listas.push(l); salvar(d); return { criada: true, lista: { id: l.id, nome: l.nome, orcamento: l.orcamento } };
}
async function compras_item_adicionar(a = {}) {
  const d = dados(); let l = acharLista(d, a.lista);
  if (!l) { if (a.lista && a.criar_lista !== false) { l = { id: B.novoId(), nome: B.txt(a.lista, 80), orcamento: null, criada: new Date().toISOString(), itens: [] }; d.listas.push(l); } else throw new Error(a.lista ? 'Lista não encontrada.' : 'Em qual lista? (diga o nome)'); }
  const nome = B.txt(a.nome, 140); if (!nome) throw new Error('Qual item?');
  if (l.itens.length >= 300) throw new Error('A lista já tem 300 itens.');
  const dup = l.itens.find(i => !i.comprado && B.norm(i.nome) === B.norm(nome));
  if (dup) return { adicionado: false, duplicado: true, item: verItem(dup), aviso: 'Esse item já está na lista (ainda não comprado).' };
  const i = { id: B.novoId(), nome, quantidade: Math.max(1, Math.round(+a.quantidade) || 1), preco_estimado: a.preco_estimado != null ? B.dinheiro(a.preco_estimado) : null, loja: B.txt(a.loja, 80), url: B.txt(a.url, 500), prioridade: ['alta', 'media', 'baixa'].includes(a.prioridade) ? a.prioridade : 'media', notas: B.txt(a.notas, 300), comprado: false, preco_pago: null, data_compra: '', preco_id: '', criado: new Date().toISOString() };
  const out = { adicionado: true };
  if (a.acompanhar_preco === true && i.url && tools.TOOLS.preco_acompanhar) {
    try { const r = await tools.TOOLS.preco_acompanhar({ nome: i.nome, url: i.url, preco_desejado: a.preco_desejado, loja: i.loja }); if (r.produto) { i.preco_id = r.produto.id; if (i.preco_estimado == null && r.produto.preco_atual) i.preco_estimado = r.produto.preco_atual; } out.preco = { acompanhando: !!(r.produto || r.duplicado), aviso: r.aviso }; if (r.duplicado && r.produto) i.preco_id = r.produto.id; } catch (e) { out.preco = { acompanhando: false, aviso: e.message }; }
  }
  l.itens.push(i); salvar(d); out.item = verItem(i); out.totais = totais(l); out.lista = l.nome; return out;
}
async function compras_item_comprado(a = {}) {
  const d = dados(); const l = acharLista(d, a.lista) || d.listas.find(x => acharItem(x, a.item)); if (!l) throw new Error('Lista não encontrada.');
  const i = acharItem(l, a.item); if (!i) throw new Error('Item não encontrado.');
  if (i.comprado && a.corrigir !== true) return { marcado: false, aviso: 'Esse item já está como comprado. Para corrigir o valor, use corrigir=true.', item: verItem(i) };
  const pago = a.preco_pago != null ? B.dinheiro(a.preco_pago) : i.preco_estimado;
  i.comprado = true; i.preco_pago = pago; i.data_compra = B.ehData(a.data) ? a.data : B.dia(); if (a.loja) i.loja = B.txt(a.loja, 80);
  salvar(d);
  const out = { marcado: true, item: verItem(i), totais: totais(l) };
  if (a.preco_pago == null) out.aviso = i.preco_estimado != null ? 'Usei o preço estimado como valor pago; se pagou outro, corrija com corrigir=true e preco_pago.' : 'Sem preço pago informado; o total gasto não inclui esse item.';
  out.sugestao_garantia = { oferta: 'Quer cadastrar a garantia desse produto? Só preciso do prazo (meses) e, se tiver, da nota fiscal.', dados_para_cadastro: { nome: i.nome, data_compra: i.data_compra, valor: i.preco_pago != null ? i.preco_pago : undefined, loja: i.loja || undefined, origem: 'compras', garantia_meses: a.garantia_meses ? Math.round(+a.garantia_meses) : undefined }, cadastrado: false };
  if (a.garantia_meses && tools.TOOLS.garantia_cadastrar && a.cadastrar_garantia === true) { try { const g = await tools.TOOLS.garantia_cadastrar({ ...out.sugestao_garantia.dados_para_cadastro, fonte_prazo: 'usuario' }); out.sugestao_garantia.cadastrado = g.salvo !== false; out.sugestao_garantia.resultado = g.salvo === false ? (g.aviso || g.pergunta) : 'garantia cadastrada'; } catch (e) { out.sugestao_garantia.resultado = e.message; } }
  if (i.preco_id && tools.TOOLS.preco_configurar) { try { await tools.TOOLS.preco_configurar({ produto: i.preco_id, ativo: false }); out.preco_pausado = true; } catch (_) {} }
  return out;
}
async function compras_item_editar(a = {}) {
  const d = dados(); const l = acharLista(d, a.lista); if (!l) throw new Error('Lista não encontrada.');
  const i = acharItem(l, a.item); if (!i) throw new Error('Item não encontrado.');
  if (a.novo_nome) i.nome = B.txt(a.novo_nome, 140); if (a.quantidade != null) i.quantidade = Math.max(1, Math.round(+a.quantidade) || 1);
  if (a.preco_estimado !== undefined) i.preco_estimado = a.preco_estimado === null ? null : B.dinheiro(a.preco_estimado);
  if (['alta', 'media', 'baixa'].includes(a.prioridade)) i.prioridade = a.prioridade; if (a.loja !== undefined) i.loja = B.txt(a.loja, 80); if (a.notas !== undefined) i.notas = B.txt(a.notas, 300);
  salvar(d); return { item: verItem(i), totais: totais(l) };
}
async function compras_item_remover(a = {}) {
  const d = dados(); const l = acharLista(d, a.lista); if (!l) throw new Error('Lista não encontrada.');
  const i = acharItem(l, a.item); if (!i) throw new Error('Item não encontrado.');
  if (a.confirmado !== true) return { removido: false, precisa_confirmar: true, aviso: `Vou tirar "${i.nome}" da lista "${l.nome}". Confirma?` };
  l.itens = l.itens.filter(x => x !== i); salvar(d); return { removido: true, nome: i.nome, totais: totais(l) };
}
async function compras_lista_apagar(a = {}) {
  const d = dados(); const l = acharLista(d, a.lista); if (!l) throw new Error('Lista não encontrada.');
  if (a.confirmado !== true) return { apagada: false, precisa_confirmar: true, aviso: `Vou apagar a lista "${l.nome}" com ${l.itens.length} item(ns). Confirma?` };
  d.listas = d.listas.filter(x => x !== l); salvar(d); return { apagada: true, nome: l.nome };
}
async function compras_orcamento(a = {}) {
  const d = dados(); const l = acharLista(d, a.lista); if (!l) throw new Error('Lista não encontrada.');
  l.orcamento = a.orcamento === null || a.orcamento === '' ? null : B.dinheiro(a.orcamento); salvar(d); return { lista: l.nome, totais: totais(l) };
}
// preços atualizados dos itens acompanhados (vêm do módulo de preços, com fonte e hora)
async function atualizarDePrecos(l) {
  if (!tools.TOOLS.precos_listar) return [];
  const r = await tools.TOOLS.precos_listar({}); const out = [];
  for (const i of l.itens) { if (i.comprado || !i.preco_id) continue; const p = (r.produtos || []).find(x => x.id === i.preco_id); if (p && p.preco_atual) { out.push({ item: i.nome, preco: p.preco_atual, fonte: p.fonte, consultado_em: p.consultado_em }); i.preco_estimado = p.preco_atual; } }
  return out;
}
async function compras_ver(a = {}) {
  const d = dados();
  if (!a.lista && d.listas.length !== 1) return { listas: d.listas.map(l => ({ id: l.id, nome: l.nome, itens: l.itens.length, pendentes: l.itens.filter(i => !i.comprado).length, orcamento: l.orcamento, totais: totais(l) })), total: d.listas.length };
  const l = acharLista(d, a.lista); if (!l) throw new Error('Lista não encontrada.');
  const prec = a.atualizar_precos === false ? [] : await atualizarDePrecos(l); if (prec.length) salvar(d);
  const ord = { alta: 0, media: 1, baixa: 2 };
  return { lista: { id: l.id, nome: l.nome }, pendentes: l.itens.filter(i => !i.comprado).sort((x, y) => ord[x.prioridade] - ord[y.prioridade]).map(verItem), comprados: l.itens.filter(i => i.comprado).map(verItem), totais: totais(l), precos_atualizados: prec };
}

// Comparação explicável: cada critério tem um peso (você define; sem peso = 1). Notas de 0 a 10 (maior = melhor) são SUAS;
// o preço vira nota por regra fixa (o mais barato = 10, proporcional). Critério sem dado para um produto NÃO recebe nota inventada:
// aparece em "faltando" e a pontuação daquele produto é calculada só com o que existe, marcada como parcial.
async function compras_comparar(a = {}) {
  const itens = Array.isArray(a.produtos) ? a.produtos : []; if (itens.length < 2) throw new Error('Preciso de pelo menos 2 produtos para comparar.'); if (itens.length > 8) throw new Error('Compare até 8 produtos por vez.');
  const lista = [];
  let tracked = null;
  for (const x of itens) {
    const nome = B.txt(x.nome, 100); if (!nome) throw new Error('Todo produto precisa de nome.');
    let preco = x.preco != null ? B.dinheiro(x.preco) : null, fonte = preco != null ? 'informado por você' : null, quando = null;
    if (preco == null && tools.TOOLS.precos_listar) { tracked ||= (await tools.TOOLS.precos_listar({})).produtos || []; const t = tracked.find(p => B.norm(p.nome) === B.norm(nome)) || tracked.find(p => B.casa(p.nome, nome)); if (t && t.preco_atual) { preco = t.preco_atual; fonte = t.fonte; quando = t.consultado_em; } }
    const crit = {}; for (const [k, v] of Object.entries(x.criterios || {})) { const n = +v; if (isFinite(n)) crit[B.norm(k)] = Math.min(10, Math.max(0, n)); }
    lista.push({ nome, preco, fonte, quando, crit });
  }
  const nomesCrit = new Set(); lista.forEach(p => Object.keys(p.crit).forEach(k => nomesCrit.add(k))); Object.keys(a.pesos || {}).forEach(k => nomesCrit.add(B.norm(k)));
  const pesos = {}; for (const k of nomesCrit) { const w = a.pesos && Object.entries(a.pesos).find(([n]) => B.norm(n) === k); pesos[k] = w ? Math.max(0, +w[1] || 0) : 1; }
  const precos = lista.map(p => p.preco).filter(v => v != null); const menor = precos.length ? Math.min(...precos) : null;
  const pesoPreco = a.peso_preco != null ? Math.max(0, +a.peso_preco || 0) : 1;
  const linhas = lista.map(p => {
    const partes = [], faltando = []; let soma = 0, pesoTot = 0;
    if (p.preco != null && menor) { const n = menor / p.preco * 10; partes.push({ criterio: 'preço', nota: arred(n), peso: pesoPreco, origem: 'regra: mais barato = 10, proporcional' }); soma += n * pesoPreco; pesoTot += pesoPreco; } else faltando.push('preço');
    for (const k of nomesCrit) { if (p.crit[k] != null) { partes.push({ criterio: k, nota: p.crit[k], peso: pesos[k], origem: 'nota informada por você' }); soma += p.crit[k] * pesos[k]; pesoTot += pesos[k]; } else faltando.push(k); }
    return { produto: p.nome, preco: p.preco, preco_fonte: p.fonte || undefined, preco_consultado_em: p.quando || undefined, pontuacao: pesoTot ? arred(soma / pesoTot) : null, parcial: faltando.length > 0, faltando, detalhe: partes };
  });
  const rank = [...linhas].sort((x, y) => (y.pontuacao ?? -1) - (x.pontuacao ?? -1));
  const completos = rank.filter(r => !r.parcial);
  const out = { criterios_e_pesos: { preço: pesoPreco, ...pesos }, ranking: rank.map((r, n) => ({ posicao: n + 1, produto: r.produto, pontuacao: r.pontuacao, parcial: r.parcial })), detalhes: linhas, como_calculei: 'Média ponderada das notas (0–10) pelos pesos acima. O preço vira nota pela regra fixa; as outras notas são suas. Itens com dado faltando são pontuados só com o que existe e ficam marcados como parciais.' };
  if (rank.some(r => r.parcial)) out.aviso = 'Há produtos com informação faltando (veja "faltando"); o ranking entre completos e parciais não é totalmente justo. Complete os dados para um resultado confiável.';
  if (completos.length && rank[0] && !rank[0].parcial) out.recomendacao = `${rank[0].produto} tem a maior pontuação (${rank[0].pontuacao}) com os critérios e pesos informados.`; else out.recomendacao = null;
  return out;
}
async function compras_dentro_do_orcamento(a = {}) {   // "o que cabe no orçamento": marca os de maior prioridade até o limite
  const d = dados(); const l = acharLista(d, a.lista); if (!l) throw new Error('Lista não encontrada.');
  if (l.orcamento == null) throw new Error('Essa lista não tem orçamento. Defina um com compras_orcamento.');
  const t = totais(l); let resto = l.orcamento - t.pago; const ord = { alta: 0, media: 1, baixa: 2 }; const cabem = [], fora = [], semPreco = [];
  for (const i of l.itens.filter(x => !x.comprado).sort((x, y) => ord[x.prioridade] - ord[y.prioridade])) { if (i.preco_estimado == null) { semPreco.push(i.nome); continue; } const c = i.preco_estimado * i.quantidade; if (c <= resto) { cabem.push({ nome: i.nome, custo: arred(c) }); resto -= c; } else fora.push({ nome: i.nome, custo: arred(c) }); }
  return { orcamento: l.orcamento, ja_gasto: t.pago, cabem, ficam_de_fora: fora, sem_preco: semPreco, sobra: arred(resto), regra: 'Vou pegando por prioridade (alta, média, baixa) enquanto couber.' };
}

const TOOLS = { compras_lista_criar, compras_item_adicionar, compras_item_comprado, compras_item_editar, compras_item_remover, compras_lista_apagar, compras_orcamento, compras_ver, compras_comparar, compras_dentro_do_orcamento };
module.exports = { TOOLS, _t: { totais, dados } };
