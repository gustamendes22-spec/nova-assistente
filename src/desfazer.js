// NOVA — DESFAZER EM TUDO.
// Toda ação que dá para voltar atrás registra aqui o "contrário" dela (no ponto central por onde todas as ferramentas
// passam). "Desfaz isso" / o botão ↶ do robô desfazem a última, mostrando antes o que vai desfazer.
// Só dentro de 24 h, e nunca nada que apague de vez: arquivos voltam de lugar ou vão para a Lixeira.
const path = require('path');
const fs = require('fs');

let tools = null; const T = () => (tools ||= require('./tools'));
const cfg = () => T().getConfig();
const P = () => { const c = cfg(); if (!Array.isArray(c.desfazer)) c.desfazer = []; return c.desfazer; };
let desfazendo = false;
const curto = (t, n = 60) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const copia = o => JSON.parse(JSON.stringify(o));

const semVetor = l => l.map(m => { const c = { ...m }; delete c.vec; return c; });   // o vetor é refeito sozinho depois
// antes de rodar: guarda o que precisa para voltar atrás (o item que vai ser apagado, por exemplo)
function antes(nome, a = {}) {
  try {
    const c = cfg();
    if (nome === 'cancelar_lembrete') { const r = (c.lembretes || []).find(x => x.id === a.id); return r && copia(r); }
    if (nome === 'apagar_tarefa') { const n = s => String(s || '').toLowerCase(); const t = (c.tarefas || []).find(x => (a.id && x.id === a.id) || (a.texto && n(x.texto).includes(n(a.texto)))); return t && copia(t); }
    if (nome === 'apagar_nota') { const x = (c.notas || []).find(y => y.id === a.id); return x && copia(x); }
    if (nome === 'criar_pasta' || nome === 'escrever_arquivo_texto') { try { return { existia: fs.existsSync(T().resolvePath(a.caminho)) }; } catch (_) { return null; } }
    if (nome === 'memoria_apagar' || nome === 'memoria_editar') return semVetor(require('./memory').copiaDe([a.id]));
    if (nome === 'memoria_aplicar_sugestao') return semVetor(require('./memory').copiaDe(require('./memoria-mapa').idsDaSugestao(a.sid)));
    if (nome === 'robo_atalho_salvar') { const at = ((c.robo || {}).atalhos || []).find(x => x.nome.toLowerCase() === String(a.nome || '').toLowerCase()); return { antes: at ? copia(at) : null }; }
  } catch (_) {}
  return null;
}
// depois que deu certo: monta o "contrário"
function inverso(nome, a = {}, r = {}, ctx) {
  r = r || {};
  switch (nome) {
    case 'criar_lembrete': return r.id && { d: `lembrete "${curto(a.texto)}"`, tool: 'cancelar_lembrete', args: { id: r.id } };
    case 'cancelar_lembrete': return ctx && { d: `cancelamento do lembrete "${curto(ctx.texto)}"`, interno: 'repor_lembrete', args: ctx };
    case 'criar_tarefa': return r.criada && r.criada.id && { d: `tarefa "${curto(r.criada.texto)}"`, tool: 'apagar_tarefa', args: { id: r.criada.id } };
    case 'concluir_tarefa': return r.concluida && !a.desfazer && { d: `tarefa marcada como feita ("${curto(r.concluida)}")`, tool: 'concluir_tarefa', args: { texto: r.concluida, desfazer: true } };
    case 'apagar_tarefa': return ctx && { d: `tarefa apagada ("${curto(ctx.texto)}")`, interno: 'repor_tarefa', args: ctx };
    case 'anotar': { const n = (cfg().notas || []).slice(-1)[0]; return n && { d: `anotação "${curto(n.texto)}"`, tool: 'apagar_nota', args: { id: n.id } }; }
    case 'apagar_nota': return ctx && { d: `anotação apagada ("${curto(ctx.texto)}")`, interno: 'repor_nota', args: ctx };
    case 'financa_lancar': return r.lancado && r.lancado.id && { d: `lançamento de ${r.lancado.valor_txt || r.lancado.valor} (${curto(r.lancado.descricao || r.lancado.categoria, 30)})`, tool: 'financa_apagar', args: { id: r.lancado.id } };
    case 'habito_marcar': return { d: `hábito ${a.desfazer ? 'desmarcado' : 'marcado'}`, tool: 'habito_marcar', args: { id: a.id, nome: a.nome, data: a.data, desfazer: !a.desfazer } };
    case 'mover': return r.de && r.para && { d: `arquivo movido (${path.basename(r.para)})`, tool: 'mover', args: { origem: r.para, destino: r.de } };
    case 'renomear': return r.de && r.para && { d: `renomeação para "${path.basename(r.para)}"`, tool: 'renomear', args: { caminho: r.para, novo_nome: path.basename(r.de) } };
    case 'copiar': return r.para && { d: `cópia de ${path.basename(r.para)} (vai para a Lixeira)`, tool: 'enviar_para_lixeira', args: { caminho: r.para } };
    case 'criar_pasta': return r.criada && ctx && !ctx.existia && { d: `pasta criada (${path.basename(r.criada)}) — só se ainda estiver vazia`, interno: 'apagar_pasta_vazia', args: { caminho: r.criada } };
    case 'escrever_arquivo_texto': return r.salvo && ctx && !ctx.existia && !a.adicionar && { d: `arquivo criado (${path.basename(r.salvo)}) — vai para a Lixeira`, tool: 'enviar_para_lixeira', args: { caminho: r.salvo } };
    case 'organizar_pasta': return a.simular === false && { d: 'organização da pasta', tool: 'desfazer_organizacao', args: {} };
    case 'robo_agua': return { d: `${+a.mais || 1} copo(s) de água`, tool: 'robo_agua', args: { mais: -(+a.mais || 1) } };
    case 'robo_atalho_salvar': return ctx && { d: `atalho "${curto(a.nome, 30)}"`, interno: 'repor_atalho', args: { nome: a.nome, antes: ctx.antes } };
    case 'robo_atalho_apagar': return null;
    case 'zona_azul_estacionei': return r.ligado && { d: `vigia da zona azul ligada (${r.carro || r.placa})`, tool: 'zona_azul_sai', args: { placa: r.placa } };
    case 'zona_azul_sai': return r.estava_ligado && (r.desligados || []).length <= 1 && { d: 'vigia da zona azul desligada', tool: 'zona_azul_estacionei', args: { placa: r.placa } };
    case 'memoria_apagar': return ctx && ctx.length && { d: `memória apagada ("${curto(ctx[0].texto)}")`, interno: 'repor_memorias', args: { itens: ctx } };
    case 'memoria_editar': return ctx && ctx.length && { d: `edição da memória "${curto(ctx[0].texto)}"`, interno: 'repor_memorias', args: { itens: ctx } };
    case 'memoria_aplicar_sugestao': return ctx && ctx.length && r.resumo && { d: `organização da memória (${r.resumo})`, interno: 'repor_memorias', args: { itens: ctx } };
    case 'objetivo_marco': return r._antes && { d: `marco "${curto(r.marco)}" do objetivo ${r.objetivo}`, tool: 'objetivo_marco_repor', args: { objetivo: r._objetivo, texto: r.marco, estado: r._antes } };
    case 'objetivo_criar': return r.criado && { d: `objetivo "${r.criado.nome}" criado`, tool: 'objetivo_arquivar', args: { nome: r.criado.nome } };
    case 'estudo_cartao_responder': return r._antes && { d: `resposta do cartão ${r.id}`, tool: 'estudo_cartao_repor', args: { id: r.id, ...r._antes } };
    case 'estudo_concluir_aula': return r.aula && { d: `aula marcada como feita ("${curto(r.aula)}")`, tool: 'estudo_reabrir_aula', args: { titulo: r.aula } };
  }
  return null;
}
function depois(nome, a, r, ctx) {
  if (desfazendo) return;
  try {
    const inv = inverso(nome, a, r, ctx); if (!inv) return;
    const l = P(); l.push({ id: 'U' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), t: Date.now(), acao: nome, ...inv });
    if (l.length > 30) l.splice(0, l.length - 30);
    T().saveConfig();
  } catch (_) {}
}

async function executarInterno(x) {
  const c = cfg();
  if (x.interno === 'repor_lembrete') { (c.lembretes ||= []).push(x.args); return { reposto: x.args.texto }; }
  if (x.interno === 'repor_tarefa') { (c.tarefas ||= []).push(x.args); return { reposta: x.args.texto }; }
  if (x.interno === 'repor_nota') { (c.notas ||= []).push(x.args); return { reposta: x.args.texto }; }
  if (x.interno === 'repor_atalho') { const r = (c.robo ||= {}); r.atalhos = (r.atalhos || []).filter(y => y.nome.toLowerCase() !== String(x.args.nome).toLowerCase()); if (x.args.antes) r.atalhos.push(x.args.antes); return { ok: true }; }
  if (x.interno === 'apagar_pasta_vazia') { const p = x.args.caminho; if (fs.existsSync(p) && fs.readdirSync(p).length) throw new Error('A pasta já tem arquivos: não apago.'); if (fs.existsSync(p)) fs.rmdirSync(p); return { apagada: p }; }
  if (x.interno === 'repor_memorias') return require('./memory').repor(x.args.itens);
  throw new Error('não sei desfazer isso');
}
async function desfazer_ultima({ id } = {}) {
  const l = P(), agora = Date.now();
  const i = id ? l.findIndex(x => x.id === id) : l.length - 1;
  const x = l[i];
  if (!x || agora - x.t > 24 * 3600e3) return { desfeito: false, motivo: 'Não há nada recente para desfazer (só as últimas 24 h).' };
  desfazendo = true;
  try {
    const r = x.interno ? await executarInterno(x) : await T().runTool(x.tool, x.args);
    l.splice(i, 1); T().saveConfig();
    try { require('./audit').registrar('desfazer', { o_que: x.d }, true); } catch (_) {}
    return { desfeito: true, o_que: x.d, resultado: r };
  } catch (e) {
    l.splice(i, 1); T().saveConfig();
    return { desfeito: false, o_que: x.d, motivo: e.message };
  } finally { desfazendo = false; }
}
async function desfazer_listar() {
  const agora = Date.now();
  return { itens: P().filter(x => agora - x.t < 24 * 3600e3).slice(-10).reverse().map(x => ({ id: x.id, o_que: x.d, quando: new Date(x.t).toTimeString().slice(0, 5) })) };
}
module.exports = { antes, depois, TOOLS: { desfazer_ultima, desfazer_listar }, _t: { inverso } };
