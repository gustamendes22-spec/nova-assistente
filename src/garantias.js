// NOVA — controle de garantias: produtos comprados, data final da garantia, lembretes (30/15/7/1 dias por padrão),
// nota fiscal e comprovantes (guardados pelos papéis do dia-a-dia, sem duplicar nem sobrescrever) e histórico de manutenção.
// Tudo local. O prazo guardado é o que VOCÊ ou o VENDEDOR informou (garantia contratual); direitos previstos em lei
// existem à parte e dependem do caso: a NOVA não calcula nem afirma esses prazos (veja AVISO_LEGAL).
const fs = require('fs');
const tools = require('./tools');
const B = require('./pessoal-base');

const ARQ = 'garantias';
const PADRAO_LEMBRETES = [30, 15, 7, 1];
const ABERTAS = new Set(['aberto', 'enviado', 'em_reparo']);
const SITUACOES = ['aberto', 'enviado', 'em_reparo', 'concluido', 'negado'];
const AVISO_LEGAL = 'Este prazo é o que você ou o vendedor informou (garantia contratual). Direitos do consumidor previstos em lei existem à parte e dependem do caso; eu não os calculo nem os afirmo: confira no Procon ou em fonte oficial.';
let hooks = { hud: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

const dados = () => { const d = B.ler(ARQ, { produtos: [], config: {} }); if (!Array.isArray(d.produtos)) d.produtos = []; d.config ||= {}; return d; };
const salvar = d => B.gravar(ARQ, d);
const lemb = d => (Array.isArray(d.config.lembrete_dias) && d.config.lembrete_dias.length ? d.config.lembrete_dias : PADRAO_LEMBRETES);
const br = s => (s ? String(s).split('-').reverse().join('/') : '');
const listaDias = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,; ]+/)).map(x => Math.round(+x)).filter(x => x >= 0 && x <= 730))].sort((a, b) => b - a);

function situacao(p, hoje = B.dia()) {
  if (!p.garantia_fim) return { situacao: 'sem_prazo', dias_restantes: null };
  const dias = B.diasEntre(hoje, p.garantia_fim);
  return { situacao: dias < 0 ? 'expirada' : dias <= 30 ? 'vencendo' : 'ativa', dias_restantes: dias };
}
const emManutencao = p => (p.manutencoes || []).some(m => ABERTAS.has(m.situacao));
const resumo = (p, hoje) => ({ id: p.id, nome: p.nome, marca: p.marca, modelo: p.modelo, categoria: p.categoria, valor: p.valor, data_compra: p.data_compra, garantia_fim: p.garantia_fim || '',
  fonte_prazo: p.fonte_prazo, ...situacao(p, hoje), em_manutencao: emManutencao(p) });

function achar(d, ref) {
  const r = String(ref || '').trim(); if (!r) throw new Error('Qual produto?');
  const porId = d.produtos.find(p => p.id === r); if (porId) return porId;
  const exato = d.produtos.filter(p => B.norm(p.nome) === B.norm(r)); if (exato.length === 1) return exato[0];
  const l = d.produtos.filter(p => B.casa(`${p.nome} ${p.marca} ${p.modelo} ${p.serie}`, r));
  if (l.length === 1) return l[0];
  if (!l.length) throw new Error(`Não achei "${r}" nas garantias.`);
  throw new Error(`Achei mais de um: ${l.slice(0, 5).map(p => p.nome + (p.modelo ? ' ' + p.modelo : '')).join('; ')}. Qual deles?`);
}

// calcula a data final: a informada vale; senão, data da compra + meses de garantia
function calcularFim({ data_compra, garantia_meses, garantia_fim }) {
  if (garantia_fim) { if (!B.ehData(garantia_fim)) throw new Error('Data final da garantia no formato AAAA-MM-DD.'); return garantia_fim; }
  const m = Math.round(+garantia_meses);
  if (data_compra && m > 0 && m <= 240) return B.somaMeses(data_compra, m);
  return '';
}

async function agendarLembretes(p, d) {
  const criados = [];
  if (!p.garantia_fim) return criados;
  const dias = p.lembrete_dias && p.lembrete_dias.length ? p.lembrete_dias : lemb(d);
  p.lembretes ||= [];
  for (const n of dias) {
    const data = B.somaDias(p.garantia_fim, -n);
    if (p.lembretes.some(l => l.data === data)) continue;
    const r = await B.lembrar(tools, n === 0 ? `Hoje termina a garantia: ${p.nome}` : `A garantia de ${p.nome} termina em ${n} dia${n === 1 ? '' : 's'} (${br(p.garantia_fim)}).`, data);
    if (r) { p.lembretes.push({ data: r.data, id: r.id, dias_antes: n }); criados.push(r.data); }
  }
  return criados;
}
async function cancelarLembretes(p) { for (const l of p.lembretes || []) await B.cancelarLembrete(tools, l.id); p.lembretes = []; }

/* ======================= cadastro ======================= */
async function garantia_cadastrar(a = {}) {
  const d = dados();
  const nome = B.txt(a.nome, 120); if (!nome) throw new Error('Qual é o produto?');
  if (a.data_compra && !B.ehData(a.data_compra)) throw new Error('Data da compra no formato AAAA-MM-DD.');
  const fim = calcularFim(a);
  const faltam = []; if (!a.data_compra) faltam.push('data da compra'); if (!fim) faltam.push('prazo da garantia (em meses ou a data final)');
  if (faltam.length && a.salvar_incompleto !== true) return { salvo: false, faltam, pergunta: `Para cadastrar "${nome}" ainda preciso de: ${faltam.join(' e ')}. Se quiser guardar assim mesmo, diga que pode salvar incompleto.` };
  const dup = d.produtos.find(p => B.norm(p.nome) === B.norm(nome) && ((a.serie && p.serie && B.norm(a.serie) === B.norm(p.serie)) || (!a.serie && p.data_compra === (a.data_compra || ''))));
  if (dup) return { salvo: false, duplicado: true, produto: resumo(dup), aviso: 'Esse produto já está cadastrado. Use garantia_atualizar para mudar algo.' };
  const fonte = ['vendedor', 'usuario'].includes(a.fonte_prazo) ? a.fonte_prazo : (fim ? 'usuario' : 'desconhecida');
  const p = { id: B.novoId(), nome, categoria: B.txt(a.categoria, 60), marca: B.txt(a.marca, 60), modelo: B.txt(a.modelo, 80), serie: B.txt(a.serie, 80), data_compra: a.data_compra || '', valor: B.dinheiro(a.valor),
    loja: B.txt(a.loja, 100), garantia_meses: Math.round(+a.garantia_meses) || null, garantia_fim: fim, fonte_prazo: fonte, endereco_suporte: B.txt(a.endereco_suporte, 200), observacoes: B.txt(a.observacoes, 500),
    lembrete_dias: a.lembrete_dias ? listaDias(a.lembrete_dias) : null, documentos: [], manutencoes: [], lembretes: [], origem: B.txt(a.origem, 30), criado: new Date().toISOString() };
  d.produtos.push(p);
  const criados = await agendarLembretes(p, d);
  salvar(d);
  return { salvo: true, produto: resumo(p), lembretes_criados: criados, sem_prazo: !fim, observacao: AVISO_LEGAL };
}
async function garantia_atualizar(a = {}) {
  const d = dados(), p = achar(d, a.produto || a.id);
  const campos = ['nome', 'categoria', 'marca', 'modelo', 'serie', 'loja', 'endereco_suporte', 'observacoes'];
  for (const c of campos) if (a[c] != null) p[c] = B.txt(a[c], c === 'observacoes' ? 500 : 120);
  if (a.valor != null) p.valor = B.dinheiro(a.valor);
  if (a.data_compra != null) { if (a.data_compra && !B.ehData(a.data_compra)) throw new Error('Data da compra no formato AAAA-MM-DD.'); p.data_compra = a.data_compra; }
  if (a.fonte_prazo && ['vendedor', 'usuario'].includes(a.fonte_prazo)) p.fonte_prazo = a.fonte_prazo;
  if (a.lembrete_dias != null) p.lembrete_dias = listaDias(a.lembrete_dias);
  const mudouPrazo = a.garantia_fim != null || a.garantia_meses != null || a.data_compra != null || a.lembrete_dias != null;
  if (mudouPrazo) {
    if (a.garantia_meses != null) p.garantia_meses = Math.round(+a.garantia_meses) || null;
    const fim = calcularFim({ data_compra: p.data_compra, garantia_meses: p.garantia_meses, garantia_fim: a.garantia_fim || '' });
    if (fim !== p.garantia_fim || a.lembrete_dias != null) { p.garantia_fim = fim; await cancelarLembretes(p); }
    await agendarLembretes(p, d);
  }
  salvar(d);
  return { atualizado: resumo(p), lembretes: (p.lembretes || []).map(l => l.data) };
}
async function garantia_apagar({ produto, confirmado } = {}) {
  const d = dados(), p = achar(d, produto);
  if (confirmado !== true) return { precisa_confirmar: true, produto: p.nome, aviso: `Vou apagar o cadastro de "${p.nome}", o histórico de manutenção e os lembretes. Os arquivos guardados em Papéis continuam no PC. Confirma?` };
  await cancelarLembretes(p);
  d.produtos = d.produtos.filter(x => x !== p); salvar(d);
  return { apagado: p.nome, arquivos_mantidos: p.documentos.length };
}
async function garantia_config({ lembrete_dias } = {}) {
  const d = dados();
  if (lembrete_dias != null) { const l = listaDias(lembrete_dias); if (!l.length) throw new Error('Diga quantos dias antes quer ser avisado (ex.: 60, 30, 7).'); d.config.lembrete_dias = l; salvar(d); }
  return { lembrete_dias: lemb(d), observacao: 'Vale para os próximos cadastros; para um produto já cadastrado use garantia_atualizar com lembrete_dias.' };
}

/* ======================= consulta ======================= */
async function garantia_ver({ produto } = {}) {
  const d = dados(), p = achar(d, produto), hoje = B.dia();
  const s = situacao(p, hoje);
  const quando = s.situacao === 'sem_prazo' ? 'Sem prazo de garantia informado.' : s.situacao === 'expirada' ? `A garantia informada terminou em ${br(p.garantia_fim)} (há ${-s.dias_restantes} dia(s)).` : `A garantia informada termina em ${br(p.garantia_fim)} (faltam ${s.dias_restantes} dia(s)).`;
  return { produto: { ...p, ...s }, resumo: quando, prazo_informado_por: p.fonte_prazo === 'vendedor' ? 'vendedor' : p.fonte_prazo === 'usuario' ? 'você' : 'não informado', observacao: AVISO_LEGAL };
}
async function garantia_buscar({ texto = '' } = {}) {
  const d = dados(), hoje = B.dia();
  const l = d.produtos.filter(p => !texto || B.casa(`${p.nome} ${p.marca} ${p.modelo} ${p.serie} ${p.loja} ${p.categoria}`, texto));
  return { total: l.length, produtos: l.slice(0, 30).map(p => resumo(p, hoje)) };
}
async function garantias_painel({ dias = 30 } = {}) {
  const d = dados(), hoje = B.dia(), lim = Math.max(1, +dias || 30);
  const todos = d.produtos.map(p => resumo(p, hoje));
  const vencendo = todos.filter(p => p.situacao !== 'sem_prazo' && p.dias_restantes >= 0 && p.dias_restantes <= lim).sort((a, b) => a.dias_restantes - b.dias_restantes);
  const r = { total_produtos: todos.length, ativas: todos.filter(p => p.situacao === 'ativa' || p.situacao === 'vencendo').length, vencendo, expiradas: todos.filter(p => p.situacao === 'expirada'),
    sem_prazo: todos.filter(p => p.situacao === 'sem_prazo').map(p => p.nome), em_manutencao: todos.filter(p => p.em_manutencao),
    valor_total: Math.round(d.produtos.reduce((s, p) => s + (+p.valor || 0), 0) * 100) / 100, janela_dias: lim, observacao: AVISO_LEGAL };
  return r;
}

/* ======================= documentos ======================= */
// usa os papéis do dia-a-dia: copia (nunca sobrescreve), organiza por ano e tipo e mantém o original onde estava
async function guardarArquivo(caminho, tipo, titulo, ano) {
  if (!tools.TOOLS.papeis_guardar) throw new Error('Os papéis (cópia de documentos) não estão disponíveis agora.');
  return tools.TOOLS.papeis_guardar({ caminho, tipo, titulo, ano });
}
async function garantia_documento_associar({ produto, caminho, tipo = 'Nota fiscal' } = {}) {
  const d = dados(), p = achar(d, produto);
  const r = await guardarArquivo(caminho, B.txt(tipo, 40) || 'Nota fiscal', `${tipo} — ${p.nome}`, (p.data_compra || '').slice(0, 4) || undefined);
  const doc = { papel_id: r.guardado.id, tipo: r.guardado.tipo, arquivo: r.guardado.arquivo, em: B.dia() };
  p.documentos.push(doc); salvar(d);
  return { associado: p.nome, documento: doc, original_mantido: r.original_mantido };
}
async function garantia_nota_buscar({ produto } = {}) {
  const d = dados(), p = achar(d, produto);
  const docs = [...(p.documentos || []), ...(p.manutencoes || []).flatMap(m => m.arquivos || [])].map(x => ({ tipo: x.tipo, arquivo: x.arquivo, existe: fs.existsSync(x.arquivo), em: x.em }));
  let extra = [];
  if (!docs.length && tools.TOOLS.papeis_buscar) { try { extra = (await tools.TOOLS.papeis_buscar({ texto: p.nome })).papeis || []; } catch (_) {} }
  return { produto: p.nome, documentos: docs, possiveis_nos_papeis: extra.map(x => ({ titulo: x.titulo, tipo: x.tipo, arquivo: x.arquivo, existe: x.existe })),
    dica: docs.length || extra.length ? undefined : 'Não há nota fiscal guardada para esse produto. Use garantia_documento_associar com o caminho do arquivo.' };
}

/* ======================= manutenção ======================= */
async function garantia_manutencao_registrar(a = {}) {
  const d = dados(), p = achar(d, a.produto);
  const descricao = B.txt(a.descricao, 500); if (!descricao) throw new Error('Qual foi o defeito?');
  for (const c of ['data_problema', 'data_envio']) if (a[c] && !B.ehData(a[c])) throw new Error(`${c === 'data_problema' ? 'Data do problema' : 'Data de envio'} no formato AAAA-MM-DD.`);
  const situacaoM = SITUACOES.includes(a.situacao) ? a.situacao : (a.data_envio ? 'enviado' : 'aberto');
  const m = { id: B.novoId(), data_problema: a.data_problema || B.dia(), descricao, assistencia: B.txt(a.assistencia, 120), data_envio: a.data_envio || '', situacao: situacaoM, arquivos: [], historico: [{ em: B.dia(), situacao: situacaoM }] };
  for (const c of [].concat(a.arquivos || [])) { const r = await guardarArquivo(c, 'Manutenção', `Manutenção — ${p.nome}`, m.data_problema.slice(0, 4)); m.arquivos.push({ tipo: 'Manutenção', arquivo: r.guardado.arquivo, em: B.dia() }); }
  p.manutencoes.push(m); salvar(d);
  const s = situacao(p);
  return { registrado: m, produto: p.nome, garantia: s.situacao, aviso: s.situacao === 'expirada' ? 'A garantia informada já tinha terminado nessa data; isso não elimina direitos legais, mas eles precisam ser verificados fora da NOVA.' : undefined };
}
async function garantia_manutencao_atualizar(a = {}) {
  const d = dados(), p = achar(d, a.produto);
  const m = a.manutencao_id ? p.manutencoes.find(x => x.id === a.manutencao_id) : p.manutencoes[p.manutencoes.length - 1];
  if (!m) throw new Error('Esse produto não tem registro de manutenção.');
  if (a.situacao) { if (!SITUACOES.includes(a.situacao)) throw new Error('Situação: ' + SITUACOES.join(', ') + '.'); if (a.situacao !== m.situacao) { m.situacao = a.situacao; m.historico.push({ em: B.dia(), situacao: a.situacao }); } }
  if (a.data_envio) { if (!B.ehData(a.data_envio)) throw new Error('Data de envio no formato AAAA-MM-DD.'); m.data_envio = a.data_envio; }
  if (a.assistencia) m.assistencia = B.txt(a.assistencia, 120);
  if (a.descricao) m.descricao = B.txt(a.descricao, 500);
  for (const c of [].concat(a.arquivos || [])) { const r = await guardarArquivo(c, 'Manutenção', `Manutenção — ${p.nome}`, m.data_problema.slice(0, 4)); m.arquivos.push({ tipo: 'Manutenção', arquivo: r.guardado.arquivo, em: B.dia() }); }
  salvar(d); return { atualizado: m, produto: p.nome };
}
async function garantia_manutencao_ver({ produto } = {}) {
  const d = dados(), p = achar(d, produto);
  return { produto: p.nome, total: p.manutencoes.length, em_aberto: p.manutencoes.filter(m => ABERTAS.has(m.situacao)).length, manutencoes: p.manutencoes.map(m => ({ ...m, arquivos: m.arquivos.map(x => x.arquivo) })).reverse() };
}

const TOOLS = { garantia_cadastrar, garantia_atualizar, garantia_apagar, garantia_config, garantia_ver, garantia_buscar, garantias_painel, garantia_documento_associar, garantia_nota_buscar,
  garantia_manutencao_registrar, garantia_manutencao_atualizar, garantia_manutencao_ver };
module.exports = { TOOLS, setHooks, AVISO_LEGAL, _t: { situacao, calcularFim, achar } };
