// NOVA PESQUISA — o ambiente de investigação. A pesquisa em si é a que a NOVA já tem (Gemini com a busca do Google;
// sem cota, a busca da própria NOVA e a IA só organiza). Aqui fica o que faltava: histórico, pesquisas em andamento,
// fontes de verdade (as que a busca devolveu), o que é CONFIRMADO, o que é HIPÓTESE e as CONCLUSÕES, organizado por
// assunto ou projeto, comparação, relatório em arquivo e "guardar conclusão na memória".
// Nada de fonte inventada: só entra link que veio da busca; sem fonte, o achado vira hipótese.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'pesquisas.json');
const ler = () => { try { const j = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); return Array.isArray(j.pesquisas) ? j : { pesquisas: [] }; } catch (_) { return { pesquisas: [] }; } };
const gravar = d => { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); const t = arquivo() + '.tmp'; fs.writeFileSync(t, JSON.stringify(d)); fs.renameSync(t, arquivo()); };
const agora = () => new Date().toISOString();
const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const achar = (d, id) => { const p = d.pesquisas.find(x => x.id === id); if (!p) throw new Error('Pesquisa não encontrada.'); return p; };
const urlOk = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (_) { return null; } };
const dominio = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };

async function pesquisa_criar({ pergunta, assunto = '', projeto = '' } = {}) {
  const q = String(pergunta || '').trim(); if (q.length < 3) throw new Error('O que você quer pesquisar?');
  const d = ler();
  const p = { id: 'Q' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), pergunta: q.slice(0, 600), assunto: String(assunto || '').trim().slice(0, 80), projeto: String(projeto || '').trim().slice(0, 80),
    estado: 'em_andamento', criado: agora(), atualizado: agora(), fontes: [], achados: [], resumo: '', salva: false, conclusoes: [] };
  // Central de Controle: dentro de uma conversa vira uma etapa dela; sozinha, vira uma execução própria
  try { const A = require('./ai-activity'), c = A.ctx(), ex = c && c.exec ? A.ativa(c.exec) : null;
    if (ex) A.evento(ex.id, 'task_progress', { etapa: 'pesquisa na internet', descricao: 'Pesquisa iniciada: ' + q });
    else A.iniciar({ id: 'pesq:' + p.id, titulo: 'Pesquisa: ' + q, origem: 'pesquisa', projeto: p.projeto || undefined, etapa: 'pesquisa na internet' });
    p.exec_central = ex ? ex.id : 'pesq:' + p.id; } catch (_) {}
  d.pesquisas.unshift(p); d.pesquisas = d.pesquisas.slice(0, 300); gravar(d);
  return p;
}
// lê a resposta no formato pedido (RESUMO / CONFIRMADO / HIPÓTESES / CONCLUSÃO) e liga cada fato às fontes [n]
function lerResposta(texto, fontes) {
  const nFontes = Array.isArray(fontes) ? fontes.length : +fontes || 0, lista = Array.isArray(fontes) ? fontes : [];
  const t = String(texto || '');
  const sec = nome => { const m = t.match(new RegExp(`(?:^|\\n)\\s*#*\\s*\\**${nome}\\**\\s*:?\\s*\\**\\s*\\n?([\\s\\S]*?)(?=\\n\\s*#*\\s*\\**(?:RESUMO|CONFIRMADO|HIP[ÓO]TESES?|CONCLUS[ÃA]O|LACUNAS?)\\b|$)`, 'i')); return m ? m[1].trim() : ''; };
  const itens = s => s.split('\n').map(l => l.replace(/^\s*[-*•\d.)]+\s*/, '').trim()).filter(l => l.length > 3);
  // fonte citada como [n] (busca da NOVA, numerada) ou pelo site, "(fonte: site.com)" (pesquisa do Google, que não numera)
  const refs = l => { const nl = l.toLowerCase(); return [...new Set([...[...l.matchAll(/\[(\d{1,2})\]/g)].map(m => +m[1]).filter(n => n >= 1 && n <= nFontes),
    ...lista.filter(f => (f.dominio && nl.includes(f.dominio.toLowerCase())) || (f.titulo && /\.[a-z]{2,}$/i.test(f.titulo) && nl.includes(f.titulo.toLowerCase()))).map(f => f.n)])].sort((a, b) => a - b); };
  const achados = [];
  for (const l of itens(sec('CONFIRMADO'))) { const r = refs(l); achados.push({ tipo: r.length ? 'confirmado' : 'hipotese', texto: l.slice(0, 600), fontes: r, ...(r.length ? {} : { nota: 'sem fonte citada: tratado como hipótese' }) }); }
  for (const l of itens(sec('HIP[ÓO]TESES?'))) achados.push({ tipo: 'hipotese', texto: l.slice(0, 600), fontes: refs(l) });
  for (const l of itens(sec('LACUNAS?'))) achados.push({ tipo: 'lacuna', texto: l.slice(0, 400), fontes: [] });
  const conc = sec('CONCLUS[ÃA]O');
  if (conc) achados.push({ tipo: 'conclusao', texto: conc.slice(0, 1500), fontes: refs(conc), autor: 'ia' });
  return { resumo: sec('RESUMO').slice(0, 800), achados, formatado: achados.length > 0 };
}
async function pesquisa_resultado({ id, texto, fontes = [], erro, via } = {}) {
  const d = ler(), p = achar(d, id);
  const central = (ok, desc) => { try { const A = require('./ai-activity'); if (!p.exec_central) return; if (p.exec_central.startsWith('pesq:')) A.concluir(p.exec_central, { ok, resultado: ok ? desc : undefined, erro: ok ? undefined : desc }); else A.evento(p.exec_central, 'task_progress', { etapa: 'organizando a resposta', descricao: desc }); } catch (_) {} };
  if (erro) { p.estado = 'falhou'; p.erro = String(erro).slice(0, 300); p.atualizado = agora(); gravar(d); central(false, 'Pesquisa falhou: ' + p.erro); return p; }
  const fs_ = []; const vistas = new Set();
  for (const f of (Array.isArray(fontes) ? fontes : []).slice(0, 20)) { const u = urlOk(f && f.url); if (!u || vistas.has(u)) continue; vistas.add(u); fs_.push({ n: fs_.length + 1, titulo: String(f.titulo || dominio(u)).slice(0, 160), url: u, dominio: dominio(u) }); }
  const r = lerResposta(texto, fs_);
  p.fontes = fs_; p.achados = r.achados; p.resumo = r.resumo || String(texto || '').slice(0, 400); p.texto = String(texto || '').slice(0, 20000);
  p.via = via === 'google' ? 'Google (pelo Gemini)' : via === 'busca' ? 'busca da NOVA + IA' : (via || '');
  p.estado = 'concluida'; p.atualizado = agora(); p.sem_formato = !r.formatado || undefined;
  if (!fs_.length) p.aviso = 'A busca não devolveu fontes com endereço: trate o resultado como não verificado.';
  gravar(d); central(true, `Resultados recebidos: ${fs_.length} fonte(s), ${p.achados.length} achado(s)`); return p;
}
async function pesquisa_listar({ assunto, projeto, salvas, texto, limite = 60 } = {}) {
  const d = ler(); const q = N(texto);
  const l = d.pesquisas.filter(p => (!assunto || N(p.assunto) === N(assunto)) && (!projeto || N(p.projeto) === N(projeto)) && (!salvas || p.salva) && (!q || N(p.pergunta + ' ' + p.resumo).includes(q)));
  const grupos = {}; for (const p of d.pesquisas) { const k = p.projeto ? '📁 ' + p.projeto : p.assunto ? '# ' + p.assunto : 'Sem assunto'; grupos[k] = (grupos[k] || 0) + 1; }
  return { pesquisas: l.slice(0, Math.max(1, Math.min(300, +limite || 60))).map(p => ({ id: p.id, pergunta: p.pergunta, assunto: p.assunto || undefined, projeto: p.projeto || undefined, estado: p.estado, salva: p.salva, criado: p.criado,
    fontes: p.fontes.length, confirmados: p.achados.filter(a => a.tipo === 'confirmado').length, hipoteses: p.achados.filter(a => a.tipo === 'hipotese').length, conclusoes: (p.conclusoes || []).length + p.achados.filter(a => a.tipo === 'conclusao').length })),
    em_andamento: d.pesquisas.filter(p => p.estado === 'em_andamento').length, grupos };
}
async function pesquisa_ver({ id } = {}) { return achar(ler(), id); }
async function pesquisa_editar({ id, salva, assunto, projeto } = {}) {
  const d = ler(), p = achar(d, id);
  if (salva != null) p.salva = !!salva; if (assunto != null) p.assunto = String(assunto).trim().slice(0, 80); if (projeto != null) p.projeto = String(projeto).trim().slice(0, 80);
  p.atualizado = agora(); gravar(d); return p;
}
// a conclusão do USUÁRIO (separada da conclusão da IA)
async function pesquisa_concluir({ id, texto } = {}) {
  const t = String(texto || '').trim(); if (!t) throw new Error('Escreva a conclusão.');
  const d = ler(), p = achar(d, id);
  (p.conclusoes ||= []).push({ texto: t.slice(0, 2000), quando: agora(), autor: 'voce' }); p.atualizado = agora(); gravar(d); return p;
}
async function pesquisa_apagar({ id } = {}) { const d = ler(); const p = achar(d, id); d.pesquisas = d.pesquisas.filter(x => x !== p); gravar(d); return { apagada: p.pergunta, _copia: p }; }
async function pesquisa_repor({ item } = {}) { const d = ler(); if (item && item.id && !d.pesquisas.some(x => x.id === item.id)) { d.pesquisas.unshift(item); gravar(d); } return { ok: true }; }
// lado a lado: o que cada uma confirma, as fontes em comum e onde divergem (sem IA; a análise com IA é opcional, na tela)
async function pesquisa_comparar({ ids } = {}) {
  const d = ler(), ps = [].concat(ids || []).map(id => achar(d, id)); if (ps.length < 2) throw new Error('Escolha pelo menos duas pesquisas.');
  const doms = ps.map(p => new Set(p.fontes.map(f => f.dominio)));
  const comum = [...doms[0]].filter(x => doms.every(s => s.has(x)));
  return { pesquisas: ps.map(p => ({ id: p.id, pergunta: p.pergunta, resumo: p.resumo, quando: p.criado, confirmados: p.achados.filter(a => a.tipo === 'confirmado').map(a => a.texto), hipoteses: p.achados.filter(a => a.tipo === 'hipotese').map(a => a.texto),
    conclusoes: [...p.achados.filter(a => a.tipo === 'conclusao').map(a => 'IA: ' + a.texto), ...(p.conclusoes || []).map(c => 'Você: ' + c.texto)], fontes: p.fontes.length })), fontes_em_comum: comum };
}
const nomeArq = s => String(s || 'pesquisa').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'pesquisa';
async function pesquisa_relatorio({ ids, pasta } = {}) {
  const tools = require('./tools'); const d = ler(), ps = [].concat(ids || []).map(id => achar(d, id)); if (!ps.length) throw new Error('Escolha a pesquisa.');
  const dir = tools.checkAllowed(tools.resolvePath(pasta || 'documentos')); fs.mkdirSync(dir, { recursive: true });
  const base = path.join(dir, `Pesquisa - ${nomeArq(ps.length === 1 ? ps[0].pergunta : ps.length + ' pesquisas')} ${new Date().toISOString().slice(0, 10)}`);
  let f = base + '.md'; for (let i = 2; fs.existsSync(f); i++) f = `${base} (${i}).md`;   // nunca sobrescreve
  const T = { confirmado: 'Confirmado (com fonte)', hipotese: 'Hipóteses (não confirmadas)', lacuna: 'O que não foi encontrado', conclusao: 'Conclusão da IA' };
  const md = ps.map(p => [`# ${p.pergunta}`, '', `Pesquisado em ${new Date(p.criado).toLocaleString('pt-BR')}${p.via ? ' · ' + p.via : ''}${p.assunto ? ' · assunto: ' + p.assunto : ''}${p.projeto ? ' · projeto: ' + p.projeto : ''}`, '',
    p.resumo ? `**Resumo:** ${p.resumo}` : '', '',
    ...['confirmado', 'hipotese', 'lacuna', 'conclusao'].flatMap(t => { const l = p.achados.filter(a => a.tipo === t); return l.length ? [`## ${T[t]}`, '', ...l.map(a => `- ${a.texto}${a.fontes.length ? ' ' + a.fontes.map(n => `[${n}]`).join('') : ''}`), ''] : []; }),
    ...((p.conclusoes || []).length ? ['## Suas conclusões', '', ...p.conclusoes.map(c => `- ${c.texto} _(${new Date(c.quando).toLocaleDateString('pt-BR')})_`), ''] : []),
    '## Referências', '', ...(p.fontes.length ? p.fontes.map(x => `${x.n}. ${x.titulo} — ${x.url}`) : ['(a busca não devolveu fontes com endereço)']), ''].join('\n')).join('\n---\n\n');
  fs.writeFileSync(f, md + `\nGerado pela NOVA em ${new Date().toLocaleString('pt-BR')}.\n`, 'utf8');
  return { salvo: f };
}
// conclusão aprovada vira memória (região Conhecimento), com a origem e as fontes
async function pesquisa_para_memoria({ id, texto } = {}) {
  const d = ler(), p = achar(d, id);
  const t = String(texto || '').trim(); if (!t) throw new Error('Qual conclusão guardar?');
  const r = await require('./memory').TOOLS.memoria_salvar({ texto: `${t} (pesquisa de ${new Date(p.criado).toLocaleDateString('pt-BR')}${p.fontes.length ? '; fontes: ' + [...new Set(p.fontes.map(f => f.dominio))].slice(0, 4).join(', ') : ''})`.slice(0, 1200),
    categoria: 'conhecimento', projeto: p.projeto || '', origem: { tipo: 'pesquisa', ref: p.id } });
  (p.memorias ||= []).push(r.id); gravar(d);
  return r;
}

module.exports = { TOOLS: { pesquisa_criar, pesquisa_resultado, pesquisa_listar, pesquisa_ver, pesquisa_editar, pesquisa_concluir, pesquisa_apagar, pesquisa_repor, pesquisa_comparar, pesquisa_relatorio, pesquisa_para_memoria },
  _t: { lerResposta, setArquivo: f => { ARQ = f; } } };
