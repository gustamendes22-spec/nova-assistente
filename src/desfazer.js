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

// listas guardadas no config: "criar" some com o item novo; "apagar"/"editar" põe de volta como estava
const COLECAO = { rotina_criar: 'rotinas', rotina_apagar: 'rotinas', vigia_criar: 'vigias', vigia_apagar: 'vigias', habito_criar: 'habitos', habito_apagar: 'habitos',
  objetivo_editar: 'objetivos', objetivo_arquivar: 'objetivos', objetivo_desarquivar: 'objetivos' };
const ROTULO_COL = { rotinas: 'rotina', vigias: 'vigia', habitos: 'hábito', objetivos: 'objetivo' };
const nomeDe = x => curto(x && (x.nome || x.texto || x.titulo || x.id), 40);
const fotoCol = col => { const l = cfg()[col]; return Array.isArray(l) ? copia(l) : []; };

const semVetor = l => l.map(m => { const c = { ...m }; delete c.vec; return c; });   // o vetor é refeito sozinho depois
// antes de rodar: guarda o que precisa para voltar atrás (o item que vai ser apagado, por exemplo)
function antes(nome, a = {}) {
  try {
    const c = cfg();
    if (COLECAO[nome]) return { col: COLECAO[nome], lista: fotoCol(COLECAO[nome]) };
    if (nome === 'financa_apagar') return { lancamentos: copia(require('./vida').financas.ler().lancamentos) };
    if (nome === 'ideia_apagar') return { ideias: copia(require('./ideias').arquivoDados.ler().ideias) };
    if (nome === 'robo_atalho_apagar') return { antes: copia(((c.robo || {}).atalhos || []).find(x => x.nome === a.nome) || null) };
    if (nome === 'enviar_para_lixeira') { try { return { caminho: T().resolvePath(a.caminho) }; } catch (_) { return null; } }
    if (nome === 'cancelar_lembrete') { const r = (c.lembretes || []).find(x => x.id === a.id); return r && copia(r); }
    if (nome === 'apagar_tarefa') { const n = s => String(s || '').toLowerCase(); const t = (c.tarefas || []).find(x => (a.id && x.id === a.id) || (a.texto && n(x.texto).includes(n(a.texto)))); return t && copia(t); }
    if (nome === 'apagar_nota') { const x = (c.notas || []).find(y => y.id === a.id); return x && copia(x); }
    if (nome === 'criar_pasta' || nome === 'escrever_arquivo_texto') { try { return { existia: fs.existsSync(T().resolvePath(a.caminho)) }; } catch (_) { return null; } }
    if (nome === 'memoria_apagar' || nome === 'memoria_editar') return semVetor(require('./memory').copiaDe([a.id]));
    if (nome === 'cerebro_sugestao' || nome === 'cerebro_aplicar_lote') { const C = require('./cerebro'); return C.foto(C.idsDaSugestao(a.sid || a.sids)); }
    if (nome === 'cerebro_conectar' || nome === 'cerebro_sinapse') return require('./cerebro').foto([]);
    if (nome === 'memoria_aplicar_sugestao') return semVetor(require('./memory').copiaDe(require('./memoria-mapa').idsDaSugestao(a.sid)));
    if (nome === 'robo_atalho_salvar') { const at = ((c.robo || {}).atalhos || []).find(x => x.nome.toLowerCase() === String(a.nome || '').toLowerCase()); return { antes: at ? copia(at) : null }; }
  } catch (_) {}
  return null;
}
// depois que deu certo: monta o "contrário"
function inverso(nome, a = {}, r = {}, ctx) {
  r = r || {};
  if (COLECAO[nome] && ctx && ctx.lista) {
    const depoisL = fotoCol(ctx.col), id = x => x && (x.id || x.nome);
    const antesIds = new Set(ctx.lista.map(id)), depoisIds = new Set(depoisL.map(id));
    const novos = depoisL.filter(x => !antesIds.has(id(x))), sumiram = ctx.lista.filter(x => !depoisIds.has(id(x)));
    const mudados = ctx.lista.filter(x => depoisIds.has(id(x)) && JSON.stringify(x) !== JSON.stringify(depoisL.find(y => id(y) === id(x))));
    const rot = ROTULO_COL[ctx.col];
    if (novos.length) return { d: `${rot} "${nomeDe(novos[0])}" criado(a)`, interno: 'colecao_tirar', args: { col: ctx.col, ids: novos.map(id) } };
    if (sumiram.length || mudados.length) return { d: sumiram.length ? `${rot} apagado(a) ("${nomeDe(sumiram[0])}")` : `mudança no ${rot} "${nomeDe(mudados[0])}"`, interno: 'colecao_repor', args: { col: ctx.col, itens: [...sumiram, ...mudados] } };
    return null;
  }
  switch (nome) {
    case 'memoria_salvar': return r.id && !r.ja_existia && !r.atualizado && { d: `memória "${curto(a.texto)}"`, interno: 'memoria_tirar', args: { ids: [r.id] } };
    case 'memoria_claude_md': return r.gravado && r.desfazer_id && { d: `memória do projeto no ${path.basename(path.dirname(r.arquivo))}/CLAUDE.md`, interno: 'claude_md_voltar', args: { id: r.desfazer_id } };
    case 'financa_apagar': { if (!ctx || !ctx.lancamentos) return null; const ids = new Set(require('./vida').financas.ler().lancamentos.map(x => x.id)); const s = ctx.lancamentos.filter(x => !ids.has(x.id)); return s.length && { d: `lançamento apagado (${curto(s[0].descricao || s[0].categoria, 30)})`, interno: 'repor_lancamentos', args: { itens: s } }; }
    case 'ideia_apagar': { if (!ctx || !ctx.ideias) return null; const ids = new Set(require('./ideias').arquivoDados.ler().ideias.map(x => x.id)); const s = ctx.ideias.filter(x => !ids.has(x.id)); return s.length && { d: `ideia apagada ("${curto(s[0].titulo, 40)}")`, interno: 'repor_ideias', args: { itens: s } }; }
    case 'enviar_para_lixeira': return r.enviado_para_lixeira && { d: `${path.basename(r.enviado_para_lixeira)} enviado para a Lixeira (volta para o lugar)`, interno: 'restaurar_lixeira', args: { caminhos: [r.enviado_para_lixeira] } };
    case 'limpeza_executar': return r.caminhos && r.caminhos.length && { d: `limpeza (${r.enviados_para_lixeira} item(ns) para a Lixeira, ${r.liberado})`, interno: 'restaurar_lixeira', args: { caminhos: r.caminhos } };
    case 'criar_lembrete': return r.id && { d: `lembrete "${curto(a.texto)}"`, tool: 'cancelar_lembrete', args: { id: r.id } };
    case 'cancelar_lembrete': return ctx && { d: `cancelamento do lembrete "${curto(ctx.texto)}"`, interno: 'repor_lembrete', args: ctx };
    case 'mensagens_decidir': return a.como !== 'voltar' && { d: 'mudança na fila de Mensagens', tool: 'mensagens_decidir', args: { ids: a.ids, como: 'voltar' } };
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
    case 'robo_atalho_apagar': return ctx && ctx.antes && { d: `atalho apagado ("${curto(ctx.antes.nome, 30)}")`, interno: 'repor_atalho', args: { nome: ctx.antes.nome, antes: ctx.antes } };
    case 'zona_azul_estacionei': return r.ligado && { d: `vigia da zona azul ligada (${r.carro || r.placa})`, tool: 'zona_azul_sai', args: r.todos ? {} : { placa: r.placa } };
    case 'zona_azul_sai': return r.estava_ligado && (r.desligados || []).length <= 1 && { d: 'vigia da zona azul desligada', tool: 'zona_azul_estacionei', args: { placa: r.placa } };
    case 'memoria_apagar': return ctx && ctx.length && { d: `memória apagada ("${curto(ctx[0].texto)}")`, interno: 'repor_memorias', args: { itens: ctx } };
    case 'memoria_editar': return ctx && ctx.length && { d: `edição da memória "${curto(ctx[0].texto)}"`, interno: 'repor_memorias', args: { itens: ctx } };
    case 'cerebro_sugestao': return ctx && r.aplicada && { d: `consolidação da memória (${r.resumo})`, interno: 'cerebro_repor', args: { foto: ctx } };
    case 'cerebro_aplicar_lote': return ctx && r.aplicadas && { d: `consolidação da memória (${r.aplicadas} sugestões)`, interno: 'cerebro_repor', args: { foto: ctx } };
    case 'cerebro_conectar': return ctx && r.conectada && { d: 'conexão entre memórias', interno: 'cerebro_repor', args: { foto: ctx } };
    case 'cerebro_sinapse': return ctx && r.ok && { d: 'mudança numa conexão da memória', interno: 'cerebro_repor', args: { foto: ctx } };
    case 'pesquisa_apagar': return r._copia && { d: `pesquisa apagada ("${curto(r.apagada)}")`, tool: 'pesquisa_repor', args: { item: r._copia } };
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
  if (x.interno === 'cerebro_repor') return require('./cerebro').reporFoto(x.args.foto);
  if (x.interno === 'repor_memorias') return require('./memory').repor(x.args.itens);
  if (x.interno === 'memoria_tirar') return { tiradas: require('./memory').remover(x.args.ids) };
  if (x.interno === 'claude_md_voltar') return require('./memoria-extra').desfazerClaudeMd(x.args.id);
  if (x.interno === 'colecao_tirar') { const ids = new Set(x.args.ids); c[x.args.col] = (c[x.args.col] || []).filter(y => !ids.has(y.id || y.nome)); return { ok: true }; }
  if (x.interno === 'colecao_repor') { const l = (c[x.args.col] ||= []); for (const it of x.args.itens) { const k = it.id || it.nome; const i = l.findIndex(y => (y.id || y.nome) === k); if (i >= 0) l[i] = it; else l.push(it); } return { ok: true }; }
  if (x.interno === 'repor_lancamentos') { const F = require('./vida').financas, d = F.ler(); for (const it of x.args.itens) if (!d.lancamentos.some(y => y.id === it.id)) d.lancamentos.push(it); F.gravar(d); return { ok: true }; }
  if (x.interno === 'repor_ideias') { const I = require('./ideias').arquivoDados, d = I.ler(); for (const it of x.args.itens) if (!d.ideias.some(y => y.id === it.id)) d.ideias.push(it); I.gravar(d); return { ok: true }; }
  if (x.interno === 'restaurar_lixeira') { const r = await restaurar(x.args.caminhos); if (!r.restaurados) throw new Error('Não achei na Lixeira (pode já ter sido esvaziada). Se ainda estiver lá, é só abrir a Lixeira e restaurar.'); return r; }
  throw new Error('não sei desfazer isso');
}
// tira da Lixeira do Windows e põe de volta no lugar original (o mais recente com aquele caminho)
let restaurar = async caminhos => {
  if (process.platform !== 'win32') throw new Error('Só no Windows.');
  const ps = String.raw`$ErrorActionPreference='SilentlyContinue'
$want = $env:NOVA_RESTAURAR | ConvertFrom-Json
$rb = (New-Object -ComObject Shell.Application).Namespace(10)
$itens = @($rb.Items())
$ok = 0; $faltou = @()
foreach ($orig in $want) {
  $pasta = [IO.Path]::GetDirectoryName($orig); $nome = [IO.Path]::GetFileName($orig); $ext = [IO.Path]::GetExtension($orig)
  $cands = $itens | Where-Object { $_.ExtendedProperty('System.Recycle.DeletedFrom') -eq $pasta -and ($_.Name -eq $nome -or ($_.Name -eq [IO.Path]::GetFileNameWithoutExtension($nome) -and [IO.Path]::GetExtension($_.Path) -eq $ext)) } | Sort-Object { $_.ExtendedProperty('System.Recycle.DateDeleted') } -Descending
  $it = $cands | Select-Object -First 1
  if (-not $it -or (Test-Path -LiteralPath $orig)) { $faltou += $orig; continue }
  $r = $it.Path
  Move-Item -LiteralPath $r -Destination $orig
  if (Test-Path -LiteralPath $orig) { $ok++; $i = Join-Path ([IO.Path]::GetDirectoryName($r)) ('$I' + [IO.Path]::GetFileName($r).Substring(2)); Remove-Item -LiteralPath $i -Force } else { $faltou += $orig }
}
@{ restaurados = $ok; faltaram = $faltou } | ConvertTo-Json -Compress`;
  const { execFile } = require('child_process');
  const out = await new Promise((res, rej) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 120000, maxBuffer: 4 << 20, env: { ...process.env, NOVA_RESTAURAR: JSON.stringify((caminhos || []).slice(0, 3000)) } }, (e, so) => e ? rej(e) : res(so)));
  const j = JSON.parse(String(out).trim() || '{}');
  return { restaurados: +j.restaurados || 0, faltaram: [].concat(j.faltaram || []).length };
};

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
  return { itens: P().filter(x => agora - x.t < 24 * 3600e3).slice(-15).reverse().map(x => ({ id: x.id, o_que: x.d, quando: new Date(x.t).toTimeString().slice(0, 5) })) };
}
module.exports = { restaurar: l => restaurar(l), antes, depois, TOOLS: { desfazer_ultima, desfazer_listar }, _t: { inverso, setRestaurar: f => { restaurar = f; } } };
