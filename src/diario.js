// NOVA — diário inteligente: registros por voz ou texto, categorias, etiquetas, busca, linha do tempo, resumos e exportação.
// Privacidade: tudo fica em arquivo local; nada vai para a IA sem pedido (o resumo padrão é feito por regras locais, sem inventar
// nada); o texto das anotações não entra na auditoria nem no registro de atividade; nada vira memória da NOVA sem uma ação
// separada (diario_para_memoria); e a NOVA não faz diagnóstico nem tira conclusões sobre emoções a partir das anotações.
const fs = require('fs');
const path = require('path');
const tools = require('./tools');
const B = require('./pessoal-base');

const ARQ = 'diario';
const PADRAO = ['Pessoal', 'Trabalho', 'Ideias', 'Projetos', 'Estudos', 'Conquistas', 'Objetivos', 'Observações'];
let RAIZ = null;
const raizExport = () => RAIZ || path.join(tools.knownFolders().documentos, 'NOVA Diário');
function setRaizExport(d) { RAIZ = d; }

const dados = () => { const d = B.ler(ARQ, { entradas: [], categorias: [] }); if (!Array.isArray(d.entradas)) d.entradas = []; if (!Array.isArray(d.categorias)) d.categorias = []; return d; };
const salvar = d => B.gravar(ARQ, d);
const todasCategorias = d => [...PADRAO, ...d.categorias];
const achaCategoria = (d, nome) => todasCategorias(d).find(c => B.norm(c) === B.norm(nome));
const etiquetas = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,;]+/)).map(x => B.norm(String(x).replace(/^#/, '')).replace(/\s+/g, '-').slice(0, 30)).filter(Boolean))].slice(0, 12);
const hora = iso => new Date(iso).toTimeString().slice(0, 5);
const diaDe = e => B.dia(new Date(e.criado));

// períodos em palavras → intervalo de datas (semana = segunda a domingo)
function intervalo(periodo, hoje = B.dia(), de, ate) {
  if (de || ate) { for (const x of [de, ate]) if (x && !B.ehData(x)) throw new Error('Datas no formato AAAA-MM-DD.'); return { de: de || '0000-00-00', ate: ate || '9999-99-99' }; }
  const p = B.norm(periodo || 'hoje'), d = B.doDia(hoje), seg = B.somaDias(hoje, -((d.getDay() + 6) % 7));
  if (p === 'hoje' || p === 'dia') return { de: hoje, ate: hoje };
  if (p === 'ontem') { const o = B.somaDias(hoje, -1); return { de: o, ate: o }; }
  if (p === 'semana') return { de: seg, ate: B.somaDias(seg, 6) };
  if (p === 'semana passada' || p === 'semana_passada') return { de: B.somaDias(seg, -7), ate: B.somaDias(seg, -1) };
  if (p === 'mes') return { de: hoje.slice(0, 8) + '01', ate: B.somaDias(B.somaMeses(hoje.slice(0, 8) + '01', 1), -1) };
  if (p === 'mes passado' || p === 'mes_passado') { const ini = B.somaMeses(hoje.slice(0, 8) + '01', -1); return { de: ini, ate: B.somaDias(B.somaMeses(ini, 1), -1) }; }
  if (B.ehData(periodo)) return { de: periodo, ate: periodo };
  throw new Error('Período: hoje, ontem, semana, semana_passada, mes, mes_passado ou uma data AAAA-MM-DD.');
}
const noPeriodo = (e, iv) => { const x = diaDe(e); return x >= iv.de && x <= iv.ate; };
const previa = (e, n = 240) => ({ id: e.id, quando: `${B.dia(new Date(e.criado)).split('-').reverse().join('/')} ${hora(e.criado)}`, titulo: e.titulo, categoria: e.categoria, etiquetas: e.etiquetas, favorito: e.favorito, previa: e.texto.length > n ? e.texto.slice(0, n) + '…' : e.texto, anexos: e.anexos.length, memoria: !!e.memoria });

/* ======================= registros ======================= */
async function diario_anotar(a = {}) {
  const d = dados();
  const texto = B.txt(a.texto, 8000); if (!texto) throw new Error('O que devo anotar?');
  let cat = 'Pessoal'; if (a.categoria) { cat = achaCategoria(d, a.categoria); if (!cat) throw new Error(`A categoria "${a.categoria}" não existe. Crie com diario_categoria_criar ou use uma destas: ${todasCategorias(d).join(', ')}.`); }
  if (a.data && !B.ehData(a.data)) throw new Error('Data no formato AAAA-MM-DD.');
  const agora = new Date();
  const criado = a.data ? new Date(`${a.data}T${B.pad(agora.getHours())}:${B.pad(agora.getMinutes())}:00`).toISOString() : agora.toISOString();
  const anexos = [];
  for (const c of [].concat(a.anexos || [])) { const p = tools.resolvePath(c); tools.checkAllowed(p); if (!fs.statSync(p).isFile()) throw new Error('Anexo precisa ser um arquivo.'); anexos.push({ caminho: p, nome: path.basename(p) }); }
  const e = { id: B.novoId(), texto, titulo: B.txt(a.titulo, 100) || texto.split('\n')[0].slice(0, 60), categoria: cat, etiquetas: etiquetas(a.etiquetas), criado, editado: '', favorito: !!a.favorito, anexos, origem: B.txt(a.origem, 30), memoria: false };
  d.entradas.push(e); salvar(d);
  return { anotado: { id: e.id, titulo: e.titulo, categoria: cat, quando: hora(criado) } };
}
async function diario_editar(a = {}) {
  const d = dados(), e = d.entradas.find(x => x.id === a.id); if (!e) throw new Error('Não achei essa anotação.');
  if (a.texto != null) { const t = B.txt(a.texto, 8000); if (!t) throw new Error('O texto não pode ficar vazio.'); e.texto = t; }
  if (a.titulo != null) e.titulo = B.txt(a.titulo, 100) || e.titulo;
  if (a.categoria) { const c = achaCategoria(d, a.categoria); if (!c) throw new Error(`A categoria "${a.categoria}" não existe.`); e.categoria = c; }
  if (a.etiquetas != null) e.etiquetas = etiquetas(a.etiquetas);
  if (a.favorito != null) e.favorito = !!a.favorito;
  e.editado = new Date().toISOString(); salvar(d);
  return { editado: { id: e.id, titulo: e.titulo, categoria: e.categoria } };
}
async function diario_excluir({ ids, id, confirmado } = {}) {
  const d = dados(), lista = [].concat(ids || id || []).filter(Boolean);
  if (!lista.length) throw new Error('Quais anotações? (ids)');
  const alvo = d.entradas.filter(e => lista.includes(e.id)); if (!alvo.length) throw new Error('Não achei essas anotações.');
  if (confirmado !== true) return { precisa_confirmar: true, quantidade: alvo.length, titulos: alvo.slice(0, 10).map(e => e.titulo), aviso: `Vou apagar ${alvo.length} anotação(ões) de vez, sem lixeira. Os arquivos anexados não são apagados. Confirma?` };
  d.entradas = d.entradas.filter(e => !lista.includes(e.id)); salvar(d);
  return { apagadas: alvo.length };
}
async function diario_favoritar({ id, favorito = true } = {}) { return diario_editar({ id, favorito }); }
async function diario_categoria_criar({ nome } = {}) {
  const d = dados(), n = B.txt(nome, 40); if (!n) throw new Error('Qual o nome da categoria?');
  if (achaCategoria(d, n)) return { ja_existia: true, categorias: todasCategorias(d) };
  d.categorias.push(n); salvar(d); return { criada: n, categorias: todasCategorias(d) };
}
async function diario_categorias() {
  const d = dados(); return { categorias: todasCategorias(d).map(c => ({ nome: c, total: d.entradas.filter(e => e.categoria === c).length })) };
}

/* ======================= consulta ======================= */
function filtrar(d, a, hoje) {
  const iv = (a.periodo || a.de || a.ate) ? intervalo(a.periodo, hoje, a.de, a.ate) : null;
  return d.entradas.filter(e => (!iv || noPeriodo(e, iv)) && (!a.categoria || B.norm(e.categoria) === B.norm(a.categoria)) && (!a.etiqueta || e.etiquetas.includes(B.norm(a.etiqueta).replace(/^#/, '').replace(/\s+/g, '-')))
    && (a.favorito == null || !!a.favorito === e.favorito) && (!a.texto || B.casa(`${e.titulo} ${e.texto} ${e.etiquetas.join(' ')}`, a.texto))).sort((x, y) => y.criado.localeCompare(x.criado));
}
// devolve só uma prévia de cada anotação; o texto inteiro só com completo=true (quem lê isso é a IA do provedor: peça só o necessário)
async function diario_buscar(a = {}) {
  const d = dados(), l = filtrar(d, a, B.dia()), lim = Math.min(50, Math.max(1, +a.limite || 15));
  return { total: l.length, mostrando: Math.min(lim, l.length), anotacoes: l.slice(0, lim).map(e => a.completo === true ? { ...previa(e), texto: e.texto } : previa(e)), aviso_privacidade: 'O conteúdo devolvido aqui passa pela IA para responder ao pedido.' };
}
async function diario_linha_do_tempo(a = {}) {
  const d = dados(), l = filtrar(d, { periodo: a.periodo || 'semana', ...a }, B.dia()).sort((x, y) => x.criado.localeCompare(y.criado)), dias = {};
  for (const e of l) (dias[diaDe(e)] ||= []).push({ id: e.id, hora: hora(e.criado), titulo: e.titulo, categoria: e.categoria, favorito: e.favorito });
  return { total: l.length, dias: Object.entries(dias).map(([data, itens]) => ({ data, itens })) };
}

/* ======================= resumo (regras locais) ======================= */
const frases = t => String(t).split(/(?<=[.!?])\s+|\n+/).map(x => x.trim()).filter(Boolean);
const DECISAO = /\b(decidi|decidimos|decisão|decisao|resolvi|ficou decidido|vou adotar|escolhi)\b/i;
const PENDENTE = /\b(preciso|precisamos|tenho que|tenho de|falta|faltam|pendente|pendência|lembrar de|não esquecer|nao esquecer|a fazer|todo)\b/i;
async function diario_resumo(a = {}) {
  const d = dados(), per = ['dia', 'semana', 'mes'].includes(B.norm(a.periodo)) ? B.norm(a.periodo) : 'dia';
  const hoje = B.dia(), ref = B.ehData(a.data) ? a.data : hoje;
  const iv = intervalo(per === 'dia' ? ref : per, ref);
  const l = d.entradas.filter(e => noPeriodo(e, iv)).sort((x, y) => x.criado.localeCompare(y.criado));
  const porCat = {}; for (const e of l) porCat[e.categoria] = (porCat[e.categoria] || 0) + 1;
  const tags = {}; for (const e of l) for (const t of e.etiquetas) tags[t] = (tags[t] || 0) + 1;
  const item = e => ({ id: e.id, data: diaDe(e), titulo: e.titulo });
  const trechos = (re, max = 8) => { const o = []; for (const e of l) for (const f of frases(e.texto)) if (re.test(f) && o.length < max) o.push({ data: diaDe(e), trecho: f.slice(0, 160), id: e.id }); return o; };
  const r = { periodo: per, de: iv.de, ate: iv.ate, total: l.length, por_categoria: porCat, etiquetas_mais_usadas: Object.entries(tags).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([etiqueta, n]) => ({ etiqueta, n })),
    ideias: l.filter(e => e.categoria === 'Ideias').map(item), objetivos: l.filter(e => e.categoria === 'Objetivos').map(item), conquistas: l.filter(e => e.categoria === 'Conquistas').map(item),
    projetos: [...new Set([...l.filter(e => e.categoria === 'Projetos').map(e => e.titulo), ...l.flatMap(e => e.etiquetas.filter(t => t.startsWith('projeto-')).map(t => t.slice(8)))])].slice(0, 12),
    decisoes: trechos(DECISAO), pendencias: trechos(PENDENTE), favoritos: l.filter(e => e.favorito).map(item),
    origem: 'Resumo montado por regras locais, só com o que está escrito; não interpreta sentimentos nem tira conclusões.' };
  if (a.enviar_para_ia === true) { let n = 0; r.textos = []; for (const e of l) { const t = e.texto.slice(0, 1500); if (n + t.length > 12000) break; n += t.length; r.textos.push({ data: diaDe(e), titulo: e.titulo, texto: t }); } r.aviso = 'Os textos acima serão lidos pela IA configurada na NOVA porque o usuário pediu um resumo por IA. Resuma só o que está escrito; não faça diagnóstico nem inferências sobre emoções ou saúde.'; }
  return r;
}

/* ======================= exportar e memória ======================= */
function livre(pasta, base, ext) { let p = path.join(pasta, base + ext), n = 2; while (fs.existsSync(p)) p = path.join(pasta, `${base} (${n++})${ext}`); return p; }
async function diario_exportar(a = {}) {
  const d = dados(), l = filtrar(d, a, B.dia()).sort((x, y) => x.criado.localeCompare(y.criado));
  if (!l.length) throw new Error('Não há anotações nesse período para exportar.');
  const pasta = raizExport(); tools.checkAllowed(pasta); fs.mkdirSync(pasta, { recursive: true });
  const fmt = B.norm(a.formato) === 'json' ? 'json' : 'md', agora = new Date(), nome = `diario-${B.dia(agora)}-${B.pad(agora.getHours())}${B.pad(agora.getMinutes())}${B.pad(agora.getSeconds())}`;
  const f = livre(pasta, nome, '.' + fmt);
  const conteudo = fmt === 'json' ? JSON.stringify(l, null, 1) : '# Diário\n\n' + l.map(e => `## ${e.titulo}\n*${diaDe(e).split('-').reverse().join('/')} ${hora(e.criado)} · ${e.categoria}${e.etiquetas.length ? ' · ' + e.etiquetas.map(t => '#' + t).join(' ') : ''}${e.favorito ? ' · ★' : ''}*\n\n${e.texto}\n${e.anexos.length ? '\nAnexos: ' + e.anexos.map(x => x.caminho).join(', ') + '\n' : ''}`).join('\n');
  fs.writeFileSync(f, conteudo, { flag: 'wx' });   // wx: nunca sobrescreve
  return { exportado: f, anotacoes: l.length, formato: fmt };
}
// só por pedido explícito: copia o texto de UMA anotação para a memória da NOVA (que a IA lê depois em todas as conversas)
async function diario_para_memoria({ id, categoria = 'pessoal' } = {}) {
  const d = dados(), e = d.entradas.find(x => x.id === id); if (!e) throw new Error('Não achei essa anotação.');
  if (!tools.TOOLS.memoria_salvar) throw new Error('A memória da NOVA não está disponível agora.');
  const r = await tools.TOOLS.memoria_salvar({ texto: B.txt(`${e.titulo}: ${e.texto}`, 600), categoria, origem: { tipo: 'manual', nota: 'do diário (pedido do usuário)' } });
  e.memoria = true; salvar(d); return { enviado_para_memoria: e.titulo, memoria: r };
}

const TOOLS = { diario_anotar, diario_editar, diario_excluir, diario_favoritar, diario_categoria_criar, diario_categorias, diario_buscar, diario_linha_do_tempo, diario_resumo, diario_exportar, diario_para_memoria };
module.exports = { TOOLS, setRaizExport, PADRAO, _t: { intervalo, etiquetas } };
