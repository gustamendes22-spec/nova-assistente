// NOVA — planejamento de viagens. Só ORGANIZA: não reserva, não compra e não paga nada.
// Regras: horário, preço, funcionamento e exigências de entrada só entram com FONTE e data da consulta; sem fonte, a atividade
// fica marcada como "não verificada". A NOVA não sugere medicamentos: só guarda os que VOCÊ cadastrar.
// Pesquisa de roteiro usa as buscas que já existem; aqui ficam o roteiro, a checklist, os gastos, as fontes e os lembretes.
// Dados em <userData>/pessoal/viagens.json.
const tools = require('./tools');
const B = require('./pessoal-base');

const ARQ = 'viagens';
const dados = () => { const d = B.ler(ARQ, { viagens: [] }); d.viagens ||= []; return d; };
const salvar = d => B.gravar(ARQ, d);
const arred = v => Math.round(v * 100) / 100;
const achar = (d, ref) => { const r = String(ref || ''); return d.viagens.find(v => v.id === r) || d.viagens.find(v => B.norm(v.destino) === B.norm(r)) || d.viagens.find(v => B.casa(v.destino, r)) || (!r && d.viagens.length === 1 ? d.viagens[0] : null); };
const exige = (d, ref) => { const v = achar(d, ref); if (!v) throw new Error(d.viagens.length ? 'Qual viagem? (diga o destino)' : 'Nenhuma viagem cadastrada ainda.'); return v; };
const urlOk = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.toString() : ''; } catch (_) { return ''; } };

const CHECKLIST_PADRAO = {
  Documentos: ['Documento de identidade/passaporte dentro da validade', 'Passagens e comprovantes de hospedagem', 'Verificar exigências de entrada do destino (visto, vacinas) em fonte oficial', 'Seguro-viagem (se for contratar)'],
  Dinheiro: ['Cartões e dinheiro para o destino', 'Avisar o banco sobre a viagem (se necessário)'],
  Eletrônicos: ['Celular e carregador', 'Adaptador de tomada (conferir o padrão do destino)', 'Fones de ouvido'],
  Roupas: ['Roupas conforme a previsão do tempo na data', 'Calçados confortáveis'],
  Higiene: ['Itens de higiene pessoal'],
};

const resumo = v => ({ id: v.id, destino: v.destino, inicio: v.inicio, fim: v.fim, dias: B.diasEntre(v.inicio, v.fim) + 1, faltam_dias: B.diasEntre(B.dia(), v.inicio), orcamento: v.orcamento });
const gasto = v => arred(v.gastos.reduce((s, g) => s + g.valor, 0));
const situacaoOrc = v => { if (v.orcamento == null) return { orcamento: null, aviso: 'Sem orçamento definido.' }; const g = gasto(v); const rest = arred(v.orcamento - g); const hoje = B.dia(); const diasRest = hoje < v.inicio ? B.diasEntre(v.inicio, v.fim) + 1 : Math.max(1, B.diasEntre(hoje, v.fim) + 1); return { orcamento: v.orcamento, gasto: g, disponivel: rest, situacao: rest < 0 ? 'estourado' : rest < v.orcamento * 0.1 ? 'apertado' : 'dentro', por_dia_restante: rest > 0 ? arred(rest / diasRest) : 0 }; };

async function viagem_criar(a = {}) {
  const d = dados(); const destino = B.txt(a.destino, 80); if (!destino) throw new Error('Qual o destino?');
  if (!B.ehData(a.inicio) || !B.ehData(a.fim)) throw new Error('Preciso das datas de ida e volta (AAAA-MM-DD).');
  if (a.fim < a.inicio) throw new Error('A volta não pode ser antes da ida.'); if (B.diasEntre(a.inicio, a.fim) > 120) throw new Error('Viagem longa demais (máximo 120 dias).');
  if (d.viagens.some(v => B.norm(v.destino) === B.norm(destino) && v.inicio === a.inicio)) return { criada: false, duplicada: true, aviso: 'Essa viagem já existe.' };
  const v = { id: B.novoId(), destino, inicio: a.inicio, fim: a.fim, viajantes: Math.max(1, Math.round(+a.viajantes) || 1), orcamento: a.orcamento != null ? B.dinheiro(a.orcamento) : null, observacoes: B.txt(a.observacoes, 400), atividades: [], checklist: [], gastos: [], fontes: [], lembretes: [], criada: new Date().toISOString() };
  if (a.checklist_padrao !== false) for (const [cat, its] of Object.entries(CHECKLIST_PADRAO)) for (const it of its) v.checklist.push({ id: B.novoId(), categoria: cat, item: it, feito: false, origem: 'modelo' });
  d.viagens.push(v); salvar(d); return { criada: true, viagem: resumo(v), checklist_itens: v.checklist.length, aviso: 'A checklist é um modelo geral. Exigências do destino (visto, vacinas, tomadas) precisam ser conferidas em fonte oficial; registre a fonte com viagem_fonte_registrar.' };
}
async function viagem_listar() { const d = dados(); return { total: d.viagens.length, viagens: d.viagens.sort((x, y) => x.inicio.localeCompare(y.inicio)).map(resumo) }; }
async function viagem_ver(a = {}) {
  const d = dados(); const v = exige(d, a.viagem); const feitos = v.checklist.filter(c => c.feito).length;
  const sem = v.atividades.filter(x => !x.verificado).length;
  return { viagem: resumo(v), orcamento: situacaoOrc(v), checklist: { feitos, total: v.checklist.length, pendentes: v.checklist.filter(c => !c.feito).length }, roteiro: { atividades: v.atividades.length, sem_fonte: sem, dias_com_atividade: new Set(v.atividades.map(x => x.dia)).size }, fontes: v.fontes.length, lembretes: v.lembretes.length, aviso: sem ? `${sem} atividade(s) sem fonte: horários e preços ainda não foram confirmados.` : undefined };
}
async function viagem_roteiro_adicionar(a = {}) {
  const d = dados(); const v = exige(d, a.viagem); const titulo = B.txt(a.titulo, 140); if (!titulo) throw new Error('Qual atividade?');
  if (!B.ehData(a.dia) || a.dia < v.inicio || a.dia > v.fim) throw new Error(`O dia precisa estar entre ${v.inicio} e ${v.fim} (AAAA-MM-DD).`);
  if (a.hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.hora)) throw new Error('Hora no formato HH:MM.');
  const url = a.fonte_url ? urlOk(a.fonte_url) : ''; if (a.fonte_url && !url) throw new Error('O link da fonte precisa ser http/https.');
  const fonte = B.txt(a.fonte_titulo, 120) || (url ? new URL(url).hostname : '');
  const x = { id: B.novoId(), dia: a.dia, hora: a.hora || '', titulo, local: B.txt(a.local, 160), tipo: B.txt(a.tipo, 30), notas: B.txt(a.notas, 400), custo_estimado: a.custo_estimado != null ? B.dinheiro(a.custo_estimado) : null,
    fonte, fonte_url: url, consultado_em: fonte ? (B.ehData(a.consultado_em) ? a.consultado_em : B.dia()) : '', verificado: !!fonte };
  v.atividades.push(x); salvar(d);
  return { adicionada: true, atividade: x, aviso: x.verificado ? undefined : 'Sem fonte: horário, preço e funcionamento NÃO foram confirmados. Pesquise e registre a fonte antes de contar com isso.' };
}
async function viagem_roteiro_ver(a = {}) {
  const d = dados(); const v = exige(d, a.viagem); const dias = {};
  for (const x of v.atividades.filter(x => !a.dia || x.dia === a.dia).sort((p, q) => (p.dia + (p.hora || '99:99')).localeCompare(q.dia + (q.hora || '99:99')))) (dias[x.dia] ||= []).push(x);
  const dias_sem = []; for (let dia = v.inicio, n = 0; dia <= v.fim && n < 130; dia = B.somaDias(dia, 1), n++) if (!dias[dia] && !a.dia) dias_sem.push(dia);
  const custo = arred(v.atividades.filter(x => x.custo_estimado).reduce((s, x) => s + x.custo_estimado, 0));
  return { viagem: resumo(v), roteiro: Object.entries(dias).map(([dia, itens]) => ({ dia, atividades: itens })), dias_sem_atividade: dias_sem, custo_estimado_das_atividades: custo, sem_fonte: v.atividades.filter(x => !x.verificado).map(x => x.titulo) };
}
async function viagem_roteiro_remover(a = {}) {
  const d = dados(); const v = exige(d, a.viagem); const x = v.atividades.find(i => i.id === a.id) || v.atividades.find(i => B.casa(i.titulo, a.titulo || a.id || ''));
  if (!x) throw new Error('Atividade não encontrada.'); if (a.confirmado !== true) return { removida: false, precisa_confirmar: true, aviso: `Vou tirar "${x.titulo}" (${x.dia}) do roteiro. Confirma?` };
  v.atividades = v.atividades.filter(i => i !== x); salvar(d); return { removida: true, titulo: x.titulo };
}
async function viagem_checklist(a = {}) {
  const d = dados(); const v = exige(d, a.viagem); const acao = a.acao || 'ver';
  const item = () => { const i = v.checklist.find(c => c.id === a.id) || v.checklist.find(c => B.casa(c.item, a.item || '')); if (!i) throw new Error('Item da checklist não encontrado.'); return i; };
  if (acao === 'adicionar') { const t = B.txt(a.item, 140); if (!t) throw new Error('Qual item?'); if (v.checklist.length >= 200) throw new Error('Checklist cheia (200).'); const c = { id: B.novoId(), categoria: B.txt(a.categoria, 30) || 'Outros', item: t, feito: false, origem: 'usuario' }; v.checklist.push(c); salvar(d); return { adicionado: c }; }
  if (acao === 'marcar' || acao === 'desmarcar') { const i = item(); i.feito = acao === 'marcar'; salvar(d); return { item: i, feitos: v.checklist.filter(c => c.feito).length, total: v.checklist.length }; }
  if (acao === 'remover') { const i = item(); if (a.confirmado !== true) return { removido: false, precisa_confirmar: true, aviso: `Vou tirar "${i.item}" da checklist. Confirma?` }; v.checklist = v.checklist.filter(c => c !== i); salvar(d); return { removido: true }; }
  const porCat = {}; for (const c of v.checklist.filter(c => a.somente_pendentes ? !c.feito : true)) (porCat[c.categoria] ||= []).push({ id: c.id, item: c.item, feito: c.feito, origem: c.origem });
  return { viagem: resumo(v), feitos: v.checklist.filter(c => c.feito).length, total: v.checklist.length, categorias: porCat };
}
async function viagem_medicamento_registrar(a = {}) {   // só o que o usuário cadastra; a NOVA não recomenda remédios
  const d = dados(); const v = exige(d, a.viagem); const nome = B.txt(a.nome, 100); if (!nome) throw new Error('Qual medicamento você precisa levar?');
  if (v.checklist.some(c => c.categoria === 'Medicamentos' && B.norm(c.item).startsWith(B.norm(nome)))) return { adicionado: false, duplicado: true };
  const c = { id: B.novoId(), categoria: 'Medicamentos', item: nome + (a.observacao ? ' — ' + B.txt(a.observacao, 120) : ''), feito: false, origem: 'usuario' }; v.checklist.push(c); salvar(d);
  return { adicionado: c, aviso: 'Guardei só o que você informou. Para quantidades, receita e regras de transporte do destino, fale com seu médico/farmácia e confira fonte oficial.' };
}
async function viagem_gasto_registrar(a = {}) {
  const d = dados(); const v = exige(d, a.viagem); const val = B.dinheiro(a.valor); if (!val) throw new Error('Qual o valor?');
  const g = { id: B.novoId(), descricao: B.txt(a.descricao, 120) || 'Gasto', valor: val, categoria: B.txt(a.categoria, 30) || 'Outros', data: B.ehData(a.data) ? a.data : B.dia() }; v.gastos.push(g); salvar(d);
  return { registrado: g, orcamento: situacaoOrc(v) };
}
async function viagem_orcamento(a = {}) {
  const d = dados(); const v = exige(d, a.viagem);
  if (a.orcamento !== undefined) { v.orcamento = a.orcamento === null || a.orcamento === '' ? null : B.dinheiro(a.orcamento); salvar(d); }
  const porCat = {}; for (const g of v.gastos) porCat[g.categoria] = arred((porCat[g.categoria] || 0) + g.valor);
  return { viagem: resumo(v), ...situacaoOrc(v), por_categoria: porCat, custo_estimado_do_roteiro: arred(v.atividades.filter(x => x.custo_estimado).reduce((s, x) => s + x.custo_estimado, 0)), gastos: v.gastos.slice(-15) };
}
async function viagem_fonte_registrar(a = {}) {   // resultado de uma pesquisa: guarda de onde veio e quando foi consultado
  const d = dados(); const v = exige(d, a.viagem); const url = a.url ? urlOk(a.url) : ''; if (a.url && !url) throw new Error('O link precisa ser http/https.'); const titulo = B.txt(a.titulo, 140) || (url ? new URL(url).hostname : ''); if (!titulo) throw new Error('Qual a fonte? (título ou link)');
  const f = { id: B.novoId(), titulo, url, nota: B.txt(a.nota, 400), consultado_em: B.ehData(a.consultado_em) ? a.consultado_em : B.dia() }; v.fontes.push(f); salvar(d); return { registrada: f, total_fontes: v.fontes.length };
}
async function viagem_fontes(a = {}) { const d = dados(); const v = exige(d, a.viagem); return { viagem: resumo(v), fontes: v.fontes, aviso: 'Informações de lugares mudam; confira a data da consulta de cada fonte.' }; }
async function viagem_lembrar(a = {}) {   // lembretes antes da ida: dias_antes (padrão 7 e 1) — usa a ferramenta de lembretes que já existe
  const d = dados(); const v = exige(d, a.viagem); const dias = (Array.isArray(a.dias_antes) && a.dias_antes.length ? a.dias_antes : [7, 1]).map(n => Math.round(+n)).filter(n => n >= 0 && n <= 365).slice(0, 6);
  for (const l of v.lembretes) await B.cancelarLembrete(tools, l.id); v.lembretes = [];
  for (const n of dias) { const data = B.somaDias(v.inicio, -n); const pend = v.checklist.filter(c => !c.feito).length; const r = await B.lembrar(tools, n === 0 ? `Hoje é a ida: ${v.destino}. Confira a checklist.` : `Faltam ${n} dia(s) para a viagem a ${v.destino}${pend ? ` · ${pend} item(ns) pendente(s) na checklist` : ''}.`, data); if (r) v.lembretes.push({ data: r.data, id: r.id, dias_antes: n }); }
  salvar(d); return { lembretes: v.lembretes.map(l => ({ data: l.data, dias_antes: l.dias_antes })), ignorados_por_ja_passar: dias.length - v.lembretes.length };
}
async function viagem_compras(a = {}) {   // lista de compras da viagem, dentro do orçamento (usa o módulo de compras)
  const d = dados(); const v = exige(d, a.viagem); if (!tools.TOOLS.compras_lista_criar) throw new Error('Compras indisponível.');
  const itens = Array.isArray(a.itens) ? a.itens.slice(0, 40) : []; if (!itens.length) throw new Error('Quais itens vão na lista?');
  const sit = situacaoOrc(v); const orc = a.orcamento != null ? B.dinheiro(a.orcamento) : (sit.disponivel > 0 ? sit.disponivel : null); const nome = 'Viagem: ' + v.destino;
  await tools.TOOLS.compras_lista_criar({ nome, orcamento: orc }); if (orc != null) await tools.TOOLS.compras_orcamento({ lista: nome, orcamento: orc });
  for (const i of itens) await tools.TOOLS.compras_item_adicionar({ lista: nome, nome: i.nome, preco_estimado: i.preco_estimado, quantidade: i.quantidade, prioridade: i.prioridade });
  const cab = orc != null ? await tools.TOOLS.compras_dentro_do_orcamento({ lista: nome }) : null; return { lista: nome, itens: itens.length, orcamento: orc, cabem: cab && cab.cabem, ficam_de_fora: cab && cab.ficam_de_fora, sem_preco: cab && cab.sem_preco };
}
async function viagem_diario_anotar(a = {}) {   // só a pedido; o texto vai direto ao diário
  const d = dados(); const v = exige(d, a.viagem); if (!tools.TOOLS.diario_anotar) throw new Error('Diário indisponível.'); const t = B.txt(a.texto, 4000); if (!t) throw new Error('O que anotar?');
  const r = await tools.TOOLS.diario_anotar({ texto: `[Viagem · ${v.destino}] ${t}`, categoria: 'Pessoal' }); return { anotado: true, nota: r && (r.id || (r.anotacao && r.anotacao.id)) };
}
async function viagem_apagar(a = {}) {
  const d = dados(); const v = exige(d, a.viagem);
  if (a.confirmado !== true) return { apagada: false, precisa_confirmar: true, aviso: `Vou apagar a viagem a ${v.destino} (${v.atividades.length} atividade(s), ${v.gastos.length} gasto(s), ${v.fontes.length} fonte(s)). Confirma?` };
  for (const l of v.lembretes) await B.cancelarLembrete(tools, l.id); d.viagens = d.viagens.filter(x => x !== v); salvar(d); return { apagada: true, destino: v.destino };
}

const TOOLS = { viagem_criar, viagem_listar, viagem_ver, viagem_roteiro_adicionar, viagem_roteiro_ver, viagem_roteiro_remover, viagem_checklist, viagem_medicamento_registrar, viagem_gasto_registrar, viagem_orcamento, viagem_fonte_registrar, viagem_fontes, viagem_lembrar, viagem_compras, viagem_diario_anotar, viagem_apagar };
module.exports = { TOOLS, _t: { situacaoOrc, CHECKLIST_PADRAO } };
