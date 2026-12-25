// NOVA — dia a dia: revisão semanal, rotinas "vou dormir/cheguei", papéis pessoais com vencimento, assinaturas,
// modo pressa e o painel "o que a NOVA fez hoje". Tudo local, sem IA e sem serviço pago: só junta dados que a NOVA já
// guarda (finanças, hábitos, tarefas, foco, auditoria). Não apaga nada; copiar arquivo nunca sobrescreve.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tools = require('./tools');

const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const pad = n => String(n).padStart(2, '0');
const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const brl = v => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const novoId = () => crypto.randomBytes(4).toString('hex');
const doDia = s => { const [a, m, d] = String(s).split('-').map(Number); return new Date(a, m - 1, d, 12, 0, 0); };   // meio-dia: não vira o dia por fuso/horário de verão
const soma = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/* ======================= 1) revisão semanal ======================= */
// semana = segunda a domingo (hora local). semanas_atras: 0 = a semana atual, 1 = a passada.
function limitesSemana(agora = new Date(), atras = 0) {
  const ini = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), 12);
  ini.setDate(ini.getDate() - ((ini.getDay() + 6) % 7) - 7 * Math.max(0, +atras || 0));
  return { de: dia(ini), ate: dia(soma(ini, 6)), dias: Array.from({ length: 7 }, (_, i) => dia(soma(ini, i))) };
}
function gastosEntre(de, ate) {
  let l = []; try { l = require('./vida').financas.ler().lancamentos || []; } catch (_) {}
  const sel = l.filter(x => x.tipo === 'gasto' && x.data >= de && x.data <= ate);
  const porCat = {}; for (const x of sel) porCat[x.categoria] = Math.round(((porCat[x.categoria] || 0) + x.valor) * 100) / 100;
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([categoria, valor]) => ({ categoria, valor }));
  return { total: Math.round(sel.reduce((s, x) => s + x.valor, 0) * 100) / 100, lancamentos: sel.length, categorias: cats };
}
async function revisao_semanal({ semanas_atras = 0 } = {}, agora = new Date()) {
  const w = limitesSemana(agora, semanas_atras), ant = limitesSemana(agora, (+semanas_atras || 0) + 1);
  const g = gastosEntre(w.de, w.ate), ga = gastosEntre(ant.de, ant.ate);
  const habitos = (Array.isArray(cfg().habitos) ? cfg().habitos : []).map(h => {
    const reg = h.registro || {}, porDia = h.por_dia || 1;
    const feitos = w.dias.filter(d => (reg[d] || 0) >= porDia).length;
    const meta = h.frequencia === 'semanal' ? (h.vezes_por_semana || 1) : 7;
    return { nome: h.nome, feitos, meta, bateu: feitos >= meta };
  });
  const tar = Array.isArray(cfg().tarefas) ? cfg().tarefas : [];
  const feitas = tar.filter(t => t.feita && t.feita_em && dia(new Date(t.feita_em)) >= w.de && dia(new Date(t.feita_em)) <= w.ate).length;
  const hoje = dia(agora);
  const atrasadas = tar.filter(t => !t.feita && t.data && t.data < hoje && t.data <= w.ate).map(t => t.texto);
  const fd = ((cfg().foco || {}).dias) || {};
  const focoMin = Math.round(w.dias.reduce((s, d) => s + (+fd[d] || 0), 0));
  const cobr = proximasCobrancas(7, agora);
  const dif = ga.total ? Math.round(100 * (g.total - ga.total) / ga.total) : null;
  // meta sugerida por regra simples (sem IA): o hábito mais longe da meta; senão, a categoria que mais pesou
  const longe = habitos.filter(h => !h.bateu).sort((a, b) => (b.meta - b.feitos) - (a.meta - a.feitos))[0];
  const meta_sugerida = longe ? `Fazer "${longe.nome}" ${longe.meta} vez(es) na próxima semana (nesta foram ${longe.feitos}).`
    : atrasadas.length ? `Resolver as ${atrasadas.length} tarefa(s) atrasada(s), começando por "${atrasadas[0]}".`
    : g.categorias[0] ? `Ficar abaixo de ${brl(g.categorias[0].valor)} em ${g.categorias[0].categoria}, que foi o que mais pesou.` : 'Manter o ritmo.';
  const bem = [], escorregou = [];
  for (const h of habitos) (h.bateu ? bem : escorregou).push(`${h.nome}: ${h.feitos}/${h.meta}`);
  if (dif != null) (dif <= 0 ? bem : escorregou).push(`gastos ${dif <= 0 ? 'caíram' : 'subiram'} ${Math.abs(dif)}% (${brl(g.total)} contra ${brl(ga.total)})`);
  if (atrasadas.length) escorregou.push(`${atrasadas.length} tarefa(s) atrasada(s)`);
  if (feitas) bem.push(`${feitas} tarefa(s) concluída(s)`);
  if (focoMin) bem.push(`${focoMin} min de foco`);
  return { semana: { de: w.de, ate: w.ate }, gastos: { ...g, semana_anterior: ga.total, variacao_pct: dif }, habitos, tarefas: { concluidas: feitas, atrasadas }, foco_minutos: focoMin,
    proximas_cobrancas: cobr, foi_bem: bem, escorregou, meta_sugerida };
}

/* ======================= 2) rotinas "vou dormir" / "cheguei em casa" ======================= */
// Monta em cima das rotinas por comando que já existem (activity.rotina_criar). Só usa ferramentas da lista segura delas.
const MODELOS = {
  dormir: { nome: 'Vou dormir', frase: 'vou dormir', acoes: [{ tool: 'listar_tarefas', args: { quando: 'hoje' } }, { tool: 'controlar_midia', args: { acao: 'parar' } }] },
  cheguei: { nome: 'Cheguei em casa', frase: 'cheguei em casa', acoes: [{ tool: 'listar_tarefas', args: { quando: 'hoje' } }] }
};
async function rotina_modo_criar({ modo = 'dormir', frase } = {}) {
  const m = MODELOS[norm(modo).replace(/\s+/g, '_')] || MODELOS[/cheg/.test(norm(modo)) ? 'cheguei' : 'dormir'];
  const f = String(frase || m.frase).trim().slice(0, 60);
  const r = await tools.TOOLS.rotina_criar({ nome: m.nome, quando: { tipo: 'comando', frase: f }, acoes: m.acoes, origem: 'dia-a-dia' });
  return { ...r, aviso: 'Ela mostra as tarefas de hoje' + (m.acoes.some(a => a.tool === 'controlar_midia') ? ' e para a música' : '') + '. Silenciar avisos e travar a NOVA ficam de fora porque as rotinas só aceitam ações seguras.' };
}

/* ======================= 3) papéis pessoais (cofre de documentos) ======================= */
let RAIZ = null;
const raizPapeis = () => RAIZ || path.join(tools.knownFolders().documentos, 'NOVA Papéis');
function setRaizPapeis(d) { RAIZ = d; }
const P = () => (Array.isArray(cfg().papeis) ? cfg().papeis : (cfg().papeis = []));
const limpaNome = s => String(s || '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Outros';
function destinoLivre(pasta, nome) {
  const ext = path.extname(nome), base = path.basename(nome, ext);
  let p = path.join(pasta, nome), n = 2;
  while (fs.existsSync(p)) p = path.join(pasta, `${base} (${n++})${ext}`);
  return p;
}
async function papeis_guardar({ caminho, ...op } = {}) {
  const origem = tools.resolvePath(caminho); tools.checkAllowed(origem);
  const st = fs.statSync(origem); if (!st.isFile()) throw new Error('Só guardo arquivos, não pastas.');
  const r = await arquivar(path.basename(origem), dest => fs.copyFileSync(origem, dest, fs.constants.COPYFILE_EXCL), op);   // nunca sobrescreve; o original continua onde estava
  return { guardado: r.guardado, original_mantido: origem, lembrete_em: r.lembrete_em };
}
// o que chega sem arquivo no PC (foto pelo Telegram): mesmo cofre, mesmas regras
const guardarConteudo = (buf, { nome, ...op }) => arquivar(nome, dest => fs.writeFileSync(dest, buf, { flag: 'wx' }), op);
async function arquivar(nome, poe, { tipo = 'Outros', titulo, vencimento, lembrar_dias_antes = 7, ano } = {}) {
  if (vencimento && !/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) throw new Error('Vencimento no formato AAAA-MM-DD.');
  const a = String(ano || (vencimento ? vencimento.slice(0, 4) : dia().slice(0, 4))).replace(/\D/g, '').slice(0, 4) || dia().slice(0, 4);
  const pasta = path.join(raizPapeis(), a, limpaNome(tipo));
  tools.checkAllowed(pasta);
  fs.mkdirSync(pasta, { recursive: true });
  const dest = destinoLivre(pasta, limpaNome(nome));
  poe(dest);
  const p = { id: novoId(), titulo: String(titulo || path.basename(nome, path.extname(nome))).slice(0, 120), tipo: limpaNome(tipo), ano: a, arquivo: dest, vencimento: vencimento || '', criado: new Date().toISOString() };
  P().push(p); save();
  let lembrete = null;
  if (vencimento && tools.TOOLS.criar_lembrete) {
    const quando = soma(doDia(vencimento), -Math.max(0, +lembrar_dias_antes || 0)); quando.setHours(9, 0, 0, 0);
    if (quando > new Date()) { try { await tools.TOOLS.criar_lembrete({ texto: `Vence em ${Math.max(0, +lembrar_dias_antes || 0)} dia(s): ${p.titulo}`, data_hora: `${dia(quando)}T09:00:00` }); lembrete = dia(quando); } catch (_) {} }
  }
  return { guardado: { id: p.id, titulo: p.titulo, tipo: p.tipo, ano: p.ano, arquivo: dest, vencimento: p.vencimento }, lembrete_em: lembrete };
}
async function papeis_buscar({ texto = '', tipo, ano } = {}) {
  const q = norm(texto).split(' ').filter(Boolean);
  const l = P().filter(p => (!tipo || norm(p.tipo) === norm(tipo)) && (!ano || p.ano === String(ano)) &&
    q.every(w => norm(`${p.titulo} ${p.tipo} ${path.basename(p.arquivo)}`).includes(w)));
  return { total: l.length, papeis: l.slice(0, 20).map(p => ({ id: p.id, titulo: p.titulo, tipo: p.tipo, ano: p.ano, vencimento: p.vencimento, arquivo: p.arquivo, existe: fs.existsSync(p.arquivo) })) };
}
async function papeis_vencimentos({ dias = 30 } = {}, agora = new Date()) {
  const hoje = dia(agora), lim = dia(soma(agora, Math.max(1, +dias || 30)));
  const l = P().filter(p => p.vencimento && p.vencimento >= hoje && p.vencimento <= lim).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const atrasados = P().filter(p => p.vencimento && p.vencimento < hoje).sort((a, b) => b.vencimento.localeCompare(a.vencimento)).slice(0, 10);
  const f = p => ({ id: p.id, titulo: p.titulo, tipo: p.tipo, vencimento: p.vencimento, falta_dias: Math.round((doDia(p.vencimento) - doDia(hoje)) / 864e5) });
  return { proximos: l.map(f), vencidos: atrasados.map(f) };
}

/* ======================= 4) assinaturas e contas recorrentes ======================= */
const chaveDesc = s => norm(s).replace(/[0-9]+/g, ' ').replace(/\b(pagamento|pgto|compra|debito|credito|mensalidade|assinatura)\b/g, ' ').replace(/\s+/g, ' ').trim();
const mediana = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// procura gastos que se repetem todo mês (mesma descrição, valor parecido, ~30 dias entre eles)
function candidatas() {
  let l = []; try { l = require('./vida').financas.ler().lancamentos || []; } catch (_) {}
  const grupos = {};
  for (const x of l) if (x.tipo === 'gasto' && chaveDesc(x.descricao)) (grupos[chaveDesc(x.descricao)] ||= []).push(x);
  const out = [];
  for (const [k, g] of Object.entries(grupos)) {
    g.sort((a, b) => a.data.localeCompare(b.data));
    const meses = new Set(g.map(x => x.data.slice(0, 7)));
    if (g.length < 2 || meses.size < 2) continue;
    const med = mediana(g.map(x => x.valor));
    const parecidos = g.filter(x => Math.abs(x.valor - med) <= med * 0.35);
    if (parecidos.length < 2) continue;
    // reajuste: a última cobrança mensal ainda conta mesmo com preço bem diferente (até o dobro/metade), para dar para avisar do aumento
    const fim = g[g.length - 1], base = parecidos[parecidos.length - 1];
    if (fim !== base && fim.data > base.data) { const dd = (doDia(fim.data) - doDia(base.data)) / 864e5; if (dd >= 25 && dd <= 35 && fim.valor >= base.valor * 0.5 && fim.valor <= base.valor * 2) parecidos.push(fim); }
    const gaps = []; for (let i = 1; i < parecidos.length; i++) gaps.push((doDia(parecidos[i].data) - doDia(parecidos[i - 1].data)) / 864e5);
    const mensais = gaps.filter(d => d >= 25 && d <= 35).length;
    if (!mensais || mensais < Math.ceil(gaps.length / 2)) continue;
    const ult = parecidos[parecidos.length - 1], pen = parecidos[parecidos.length - 2];
    out.push({ nome: ult.descricao, chave: k, valor: ult.valor, valor_anterior: pen.valor, subiu: ult.valor > pen.valor * 1.05, ultimo: ult.data, dia_do_mes: +ult.data.slice(8, 10), ocorrencias: parecidos.length, proxima: dia(soma(doDia(ult.data), 30)) });
  }
  return out.sort((a, b) => b.valor - a.valor);
}
const A = () => (Array.isArray(cfg().assinaturas) ? cfg().assinaturas : (cfg().assinaturas = []));
async function assinaturas_detectar() {
  const ja = new Set(A().map(a => a.chave));
  const c = candidatas().filter(x => !ja.has(x.chave));
  return { candidatas: c, dica: c.length ? 'Para acompanhar uma delas, use assinatura_confirmar com o nome.' : 'Não achei gastos mensais repetidos ainda (preciso de 2 meses de lançamentos parecidos).' };
}
async function assinatura_confirmar({ nome, valor, dia_do_mes } = {}) {
  nome = String(nome || '').trim(); if (!nome) throw new Error('Qual assinatura?');
  const k = chaveDesc(nome), c = candidatas().find(x => x.chave === k || norm(x.nome) === norm(nome));
  const v = valor != null ? Math.abs(+String(valor).replace(',', '.')) : c && c.valor;
  const d = Math.round(+dia_do_mes || (c && c.dia_do_mes) || 0);
  if (!v || !isFinite(v)) throw new Error('Qual o valor mensal?');
  if (!(d >= 1 && d <= 31)) throw new Error('Qual o dia do mês da cobrança?');
  const velha = A().find(a => a.chave === (c ? c.chave : k));
  const a = { id: velha ? velha.id : novoId(), nome: c ? c.nome : nome, chave: c ? c.chave : k, valor: Math.round(v * 100) / 100, dia_do_mes: d };
  cfg().assinaturas = velha ? A().map(x => x === velha ? a : x) : [...A(), a]; save();
  return { acompanhando: a, substituiu: !!velha };
}
async function assinatura_remover({ nome } = {}) {
  const k = chaveDesc(nome), a = A().find(x => x.chave === k || norm(x.nome) === norm(nome)); if (!a) throw new Error('Não achei essa assinatura.');
  cfg().assinaturas = A().filter(x => x !== a); save(); return { removida: a.nome };
}
// próxima data de cobrança de uma assinatura (dia do mês; meses curtos caem no último dia)
function proximaData(a, agora = new Date()) {
  for (let i = 0; i < 2; i++) {
    const m = new Date(agora.getFullYear(), agora.getMonth() + i, 1, 12), ultimo = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const d = new Date(m.getFullYear(), m.getMonth(), Math.min(a.dia_do_mes, ultimo), 12);
    if (dia(d) >= dia(agora)) return dia(d);
  }
  return null;
}
function proximasCobrancas(dias = 7, agora = new Date()) {
  const lim = dia(soma(agora, dias));
  return A().map(a => ({ nome: a.nome, valor: a.valor, quando: proximaData(a, agora) })).filter(x => x.quando && x.quando <= lim).sort((a, b) => a.quando.localeCompare(b.quando));
}
async function assinaturas_ver({ dias = 30 } = {}, agora = new Date()) {
  const cand = candidatas();
  const lista = A().map(a => {
    const c = cand.find(x => x.chave === a.chave);
    const subiu = c && c.valor > a.valor * 1.03 ? { de: a.valor, para: c.valor } : null;
    return { nome: a.nome, valor: a.valor, dia_do_mes: a.dia_do_mes, proxima: proximaData(a, agora), aumento: subiu };
  });
  return { total_mensal: Math.round(lista.reduce((s, a) => s + a.valor, 0) * 100) / 100, assinaturas: lista, proximas: proximasCobrancas(+dias || 30, agora), com_aumento: lista.filter(a => a.aumento).map(a => a.nome) };
}

/* ======================= 6) modo pressa ======================= */
async function modo_pressa({ ligado } = {}) {
  const c = cfg();
  if (typeof ligado === 'boolean') { c.pressa = { ligado, desde: ligado ? new Date().toISOString() : '' }; save(); }
  return { ligado: !!(c.pressa && c.pressa.ligado), desde: (c.pressa && c.pressa.desde) || '' };
}

/* ======================= 7) o que a NOVA fez hoje ======================= */
async function nova_hoje({ dia: d, limite = 400 } = {}) {
  const alvo = /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : dia();
  const { acoes } = await require('./audit').TOOLS.auditoria_listar({ limite });
  const doDiaL = acoes.filter(x => x.t && dia(new Date(x.t)) === alvo && x.acao !== 'desfazer');
  const grupos = {};
  for (const x of doDiaL) { const g = (grupos[x.acao] ||= { acao: x.acao, vezes: 0, falhas: 0, ultima: '' }); g.vezes++; if (!x.ok) g.falhas++; g.ultima = new Date(x.t).toTimeString().slice(0, 5); }
  const lista = Object.values(grupos).sort((a, b) => b.vezes - a.vezes);
  let desfazer = []; try { desfazer = (await require('./desfazer').TOOLS.desfazer_listar()).itens; } catch (_) {}
  return { dia: alvo, total: doDiaL.length, falhas: doDiaL.filter(x => !x.ok).length, por_acao: lista, desfazer, recentes: doDiaL.slice(0, 10).map(x => ({ hora: new Date(x.t).toTimeString().slice(0, 5), acao: x.acao, ok: x.ok, erro: x.erro || undefined })) };
}

const TOOLS = { revisao_semanal, rotina_modo_criar, papeis_guardar, papeis_buscar, papeis_vencimentos, assinaturas_detectar, assinatura_confirmar, assinatura_remover, assinaturas_ver, modo_pressa, nova_hoje };
module.exports = { TOOLS, setRaizPapeis, guardarConteudo, _t: { limitesSemana, candidatas, proximaData, proximasCobrancas, chaveDesc } };
