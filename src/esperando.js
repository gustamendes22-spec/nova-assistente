/* NOVA — "O QUE ESPERA POR VOCÊ": a linha da tela inicial ("3 coisas esperam você") e a lista que ela abre.
   Só junta, pelo código e sem IA, o que os outros módulos já guardam neste PC: prazos e compromissos de hoje, mensagens
   de pessoas que pedem resposta, ações preparadas, preço que chegou na meta, pedido do modo trabalho parado em você.
   Não sincroniza nada, não abre rede e não muda nenhum dado. Um módulo com problema não derruba os outros. */
const MAX = 9;
let dep = { agenda: () => require('./agenda').TOOLS, com: () => require('./comunicacoes').TOOLS, precos: () => require('./precos').TOOLS, oficina: () => require('./oficina'), autonomia: () => require('./autonomia') };
const curto = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const reais = v => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
// "Marina Alves <marina@x.com>" → "Marina Alves"
const nome = de => curto(String(de || '').replace(/<[^>]*>/g, '').replace(/["']/g, '').trim() || String(de || '').replace(/[<>]/g, ''), 34);

async function esperando_voce() {
  const itens = [], tenta = async f => { try { await f(); } catch (_) {} };
  await tenta(async () => { const r = await dep.agenda().agenda_resumo_hoje();
    for (const p of r.prazos) itens.push({ peso: p.situacao === 'atrasado' ? 0 : 1, tipo: 'agenda', titulo: curto(p.titulo, 60), detalhe: p.situacao === 'atrasado' ? 'Prazo atrasado, era ' + p.prazo : p.situacao === 'hoje' ? 'O prazo é hoje' : 'Prazo em ' + p.prazo });
    for (const c of r.compromissos.slice(0, 3)) itens.push({ peso: 3, tipo: 'agenda', titulo: curto(c.titulo, 60), detalhe: [c.hora ? 'Hoje, ' + c.hora : 'Hoje', c.local].filter(Boolean).join(', ') }); });
  await tenta(async () => { const r = await dep.com().comunicacoes_listar({ caixa: 'pessoas', situacao: 'nova', limite: 60 });
    for (const m of r.itens.filter(i => i.prioridade === 'urgente' || i.prioridade === 'importante').slice(0, 4)) itens.push({ peso: m.prioridade === 'urgente' ? 1 : 2, tipo: 'comunicacoes', titulo: 'Responder ' + nome(m.de), detalhe: curto((m.analise && m.analise.resumo) || m.assunto || m.texto, 90) });
    if (r.acoes_pendentes) itens.push({ peso: 2, tipo: 'comunicacoes', titulo: r.acoes_pendentes === 1 ? 'Uma ação pronta para você aprovar' : `${r.acoes_pendentes} ações prontas para você aprovar`, detalhe: 'Preparadas a partir das mensagens' }); });
  await tenta(async () => { const r = await dep.precos().precos_listar({});
    for (const p of r.produtos.filter(p => p.ativo !== false && p.preco_desejado > 0 && p.preco_atual > 0 && p.disponivel !== false && p.preco_atual <= p.preco_desejado).slice(0, 3)) itens.push({ peso: 2, tipo: 'precos', titulo: curto(`${p.nome} por ${reais(p.preco_atual)}`, 60), detalhe: `Chegou na sua meta de ${reais(p.preco_desejado)}` }); });
  await tenta(async () => { for (const p of dep.oficina().esperando().slice(0, 3)) itens.push({ peso: 2, tipo: 'trabalho', titulo: p.estado, detalhe: curto(p.titulo, 80) }); });
  await tenta(async () => { const t = dep.autonomia().resumoTarefa(); if (t && t.status === 'aguardando') itens.push({ peso: 1, tipo: 'tarefa', titulo: curto(t.pergunta || 'A tarefa parou e precisa de você', 90), detalhe: curto(t.objetivo, 80) }); });
  itens.sort((a, b) => a.peso - b.peso);
  return { total: itens.length, itens: itens.slice(0, MAX).map(({ peso, ...i }) => i) };
}
module.exports = { TOOLS: { esperando_voce }, _t: { setDep: o => { dep = { ...dep, ...o }; }, nome, reais } };
