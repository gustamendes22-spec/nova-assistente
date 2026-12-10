// NOVA — MODO ESTUDO.
// Você diz o que quer estudar; a NOVA pergunta o que você já sabe, o objetivo, o tempo e o prazo, PESQUISA o conteúdo
// (Gemini com a pesquisa do Google, links das fontes) e monta: módulos em básico / intermediário / avançado, aulas com
// materiais grátis, provas por módulo e por nível, e um CRONOGRAMA com datas reais até o prazo (1, 2, 3 meses…).
// Conforme você avança, tudo vai sendo salvo em Documentos\NOVA Estudos\<tema>: o plano, cada aula, as provas
// corrigidas e o progresso. Erros nas provas viram revisões alguns dias depois; atrasou, o cronograma é refeito.
// O cronograma é calculado no código (previsível); a IA só escreve o conteúdo.
const fs = require('fs');
const { ajustar: ajustarGroq, limpar: limparGroq } = require('./groq-modelos');
const path = require('path');
const tools = require('./tools');

const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const E = () => { const c = cfg(); const e = (c.estudos && typeof c.estudos === 'object') ? c.estudos : (c.estudos = {});
  if (!Array.isArray(e.lista)) e.lista = []; if (!e.hora) e.hora = '20:00'; if (e.lembrete == null) e.lembrete = true; return e; };
let hooks = { hud: null, notify: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }
const pad = n => String(n).padStart(2, '0');
const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDia = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const somaDias = (s, n) => { const d = parseDia(s); d.setDate(d.getDate() + n); return dia(d); };
const diaBR = s => { const d = parseDia(s); return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }); };
const chave = p => { try { return require('./cofre').chave(p) || ''; } catch (_) { return ''; } };
const NIVEIS = ['basico', 'intermediario', 'avancado'];
const NIVEL_TXT = { basico: 'Básico', intermediario: 'Intermediário', avancado: 'Avançado' };

/* ---------- pastas e arquivos ---------- */
function raiz() { return path.join(tools.knownFolders().documentos, 'NOVA Estudos'); }
const slugDe = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'estudo';
const pasta = slug => path.join(raiz(), slug);
const nomeArq = t => String(t).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 70);
function ler(slug) { try { return JSON.parse(fs.readFileSync(path.join(pasta(slug), 'plano.json'), 'utf8')); } catch (_) { return null; } }
function gravar(p) {
  fs.mkdirSync(path.join(pasta(p.slug), 'aulas'), { recursive: true }); fs.mkdirSync(path.join(pasta(p.slug), 'provas'), { recursive: true });
  fs.writeFileSync(path.join(pasta(p.slug), 'plano.json'), JSON.stringify(p, null, 1));
  fs.writeFileSync(path.join(pasta(p.slug), 'Plano de estudo.md'), planoMd(p));
}
function planoMd(p) {
  const pr = progresso(p);
  let s = `# ${p.tema}\n\nObjetivo: ${p.objetivo || '—'} · Começou em ${diaBR(p.inicio)} · Prazo: ${diaBR(p.fim)} (${p.prazo_semanas} semanas)\n` +
    `Tempo: ${p.horas_semana} h por semana · Dias: ${p.dias_semana.map(d => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d]).join(', ')}\n\n` +
    `**Progresso: ${pr.pct}%** (${pr.feitas} de ${pr.total} aulas) · ${pr.atrasadas ? `⚠ ${pr.atrasadas} atrasada(s)` : 'em dia'}\n\n`;
  for (const nv of NIVEIS) {
    const ms = p.modulos.filter(m => m.nivel === nv); if (!ms.length) continue;
    s += `## ${NIVEL_TXT[nv]}${p.provasNivel[nv] && p.provasNivel[nv].feita ? ` — prova do nível: ${p.provasNivel[nv].nota}%` : ''}\n\n`;
    for (const m of ms) {
      s += `### ${m.titulo}${m.prova && m.prova.feita ? ` — prova: ${m.prova.nota}%` : ''}\n${m.objetivo ? m.objetivo + '\n' : ''}\n`;
      for (const a of m.aulas) s += `- [${a.feita ? 'x' : ' '}] ${a.titulo} (${a.minutos} min)${a.feitaEm ? ' — feita em ' + diaBR(a.feitaEm) : ''}\n${(a.fontes || []).map(f => `    - ${f.titulo}: ${f.url}`).join('\n')}${(a.fontes || []).length ? '\n' : ''}`;
      s += '\n';
    }
  }
  s += `## Cronograma\n\n| Dia | O que estudar |\n|---|---|\n` + p.cronograma.map(c => `| ${diaBR(c.data)} | ${c.itens.map(i => rotulo(p, i)).join(' + ')} |`).join('\n') + '\n';
  return s;
}

/* ---------- consultas no plano ---------- */
const todasAulas = p => p.modulos.flatMap(m => m.aulas.map(a => ({ ...a, modulo: m.id, nivel: m.nivel })));
function acharAula(p, id) { for (const m of p.modulos) { const a = m.aulas.find(x => x.id === id); if (a) return { m, a }; } return null; }
function rotulo(p, i) {
  if (i.tipo === 'aula') { const r = acharAula(p, i.ref); return r ? r.a.titulo : i.ref; }
  if (i.tipo === 'prova_modulo') { const m = p.modulos.find(x => x.id === i.ref); return `📝 Prova: ${m ? m.titulo : i.ref}`; }
  if (i.tipo === 'prova_nivel') return `🏁 Prova final do nível ${NIVEL_TXT[i.ref] || i.ref}`;
  if (i.tipo === 'revisao') { const r = p.revisoes.find(x => x.id === i.ref); return `🔁 Revisão: ${r ? r.topico : ''}`; }
  return i.tipo;
}
function feito(p, i) {
  if (i.tipo === 'aula') { const r = acharAula(p, i.ref); return !!(r && r.a.feita); }
  if (i.tipo === 'prova_modulo') { const m = p.modulos.find(x => x.id === i.ref); return !!(m && m.prova && m.prova.feita); }
  if (i.tipo === 'prova_nivel') return !!(p.provasNivel[i.ref] && p.provasNivel[i.ref].feita);
  if (i.tipo === 'revisao') { const r = p.revisoes.find(x => x.id === i.ref); return !!(r && r.feita); }
  return false;
}
function progresso(p) {
  const aulas = todasAulas(p), feitas = aulas.filter(a => a.feita).length, hoje = dia();
  const atrasadas = p.cronograma.filter(c => c.data < hoje).reduce((n, c) => n + c.itens.filter(i => !feito(p, i)).length, 0);
  return { total: aulas.length, feitas, pct: aulas.length ? Math.round(100 * feitas / aulas.length) : 0, atrasadas };
}
function deHoje(p) {
  const hoje = dia();
  const atrasados = p.cronograma.filter(c => c.data < hoje).flatMap(c => c.itens.filter(i => !feito(p, i)));
  const hj = (p.cronograma.find(c => c.data === hoje) || { itens: [] }).itens.filter(i => !feito(p, i));
  const proximo = p.cronograma.find(c => c.data > hoje && c.itens.some(i => !feito(p, i)));
  return { atrasados, hoje: hj, proximo: proximo ? { data: proximo.data, itens: proximo.itens.filter(i => !feito(p, i)) } : null };
}

/* ---------- cronograma (no código: previsível) ---------- */
function diasDeEstudo(p, desde) {
  const out = []; let d = desde;
  while (d <= p.fim && out.length < 400) { if (p.dias_semana.includes(parseDia(d).getDay())) out.push(d); d = somaDias(d, 1); }
  return out;
}
function sequencia(p) {   // a ordem do curso: aulas → prova do módulo → (fim do nível) prova do nível
  const seq = [];
  NIVEIS.forEach(nv => {
    const ms = p.modulos.filter(m => m.nivel === nv); if (!ms.length) return;
    ms.forEach(m => { m.aulas.forEach(a => seq.push({ tipo: 'aula', ref: a.id })); seq.push({ tipo: 'prova_modulo', ref: m.id }); });
    seq.push({ tipo: 'prova_nivel', ref: nv });
  });
  return seq;
}
function montarCronograma(p, desde = dia()) {
  const pendentes = sequencia(p).filter(i => !feito(p, i));
  // revisões pendentes mantêm a data delas (se já passou, vão para o primeiro dia de estudo)
  const revs = p.revisoes.filter(r => !r.feita);
  const passado = p.cronograma.filter(c => c.data < desde).map(c => ({ data: c.data, itens: c.itens.filter(i => feito(p, i)) })).filter(c => c.itens.length);
  let dias = diasDeEstudo(p, desde);
  if (!dias.length) dias = [desde];
  // espalha por igual até o prazo (sem amontoar no começo nem terminar cedo demais)
  const novo = [];
  pendentes.forEach((it, k) => { const d = dias[Math.min(dias.length - 1, Math.floor(k * dias.length / pendentes.length))]; let c = novo.find(x => x.data === d); if (!c) novo.push(c = { data: d, itens: [] }); c.itens.push(it); });
  for (const r of revs) {
    const alvo = dias.find(d => d >= (r.quando < desde ? desde : r.quando)) || dias[dias.length - 1];
    let c = novo.find(x => x.data === alvo); if (!c) novo.push(c = { data: alvo, itens: [] });
    c.itens.unshift({ tipo: 'revisao', ref: r.id });
  }
  p.cronograma = [...passado, ...novo.sort((a, b) => a.data < b.data ? -1 : 1)];
  return p;
}

/* ---------- IA ---------- */
async function gemini(prompt, { buscar = false, json = false, max = 6000 } = {}) {
  const k = chave('gemini'); if (!k) throw new Error('sem chave do Gemini');
  let ultimo = '';
  for (const m of ['gemini-3.8-flash', 'gemini-flash-latest']) {
    const corpo = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: .4, maxOutputTokens: max, ...(json ? { responseMimeType: 'application/json' } : {}) } };
    if (buscar) corpo.tools = [{ google_search: {} }];
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': k, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(120000) });
      if (!r.ok) { ultimo = 'Gemini ' + r.status; continue; }
      const j = await r.json(); const c = j.candidates && j.candidates[0];
      const texto = ((c && c.content && c.content.parts) || []).map(p => p.text || '').join('').trim();
      const fontes = ((c && c.groundingMetadata && c.groundingMetadata.groundingChunks) || []).map(g => g.web).filter(Boolean).map(w => ({ titulo: String(w.title || 'fonte').slice(0, 90), url: w.uri }));
      if (texto) return { texto, fontes };
    } catch (e) { ultimo = e.message; }
  }
  throw new Error(ultimo || 'Gemini sem resposta');
}
async function groq(prompt, { json = false, max = 4000 } = {}) {
  const k = chave('groq'); if (!k) throw new Error('sem chave do Groq');
  for (const m of require('./groq-modelos').LISTA) {
    try {
      const corpo = { model: m, temperature: .4, max_tokens: max, messages: [{ role: 'user', content: prompt }], ...(json ? { response_format: { type: 'json_object' } } : {}) };
      ajustarGroq(corpo, 'low');
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(90000) });
      if (!r.ok) continue;
      const t = limparGroq((await r.json()).choices[0].message.content); if (t) return { texto: t, fontes: [] };
    } catch (_) {}
  }
  throw new Error('Groq sem resposta');
}
async function ia(prompt, op = {}) {   // pesquisa → Gemini com Google; o resto: Gemini, e o Groq de reserva
  try { return await gemini(prompt, op); } catch (e) { if (op.buscar && !chave('groq')) throw e; return groq(prompt, op); }
}
const jsonDe = t => { const s = String(t).replace(/^```(json)?|```$/gm, ''); const i = s.indexOf('{'), f = s.lastIndexOf('}'); return JSON.parse(s.slice(i, f + 1)); };

/* ---------- criar o plano (demora alguns minutos: roda em segundo plano e avisa) ---------- */
const jobs = {};
async function estudo_criar({ tema, objetivo = '', nivel_atual = 'iniciante', horas_semana = 5, dias_semana, prazo_semanas = 8, comeca = '', documento = null } = {}) {
  tema = String(tema || '').trim().slice(0, 120); if (!tema) throw new Error('Qual o tema do estudo?');
  const p = {
    slug: slugDe(tema), tema, objetivo: String(objetivo).slice(0, 300), nivel_atual: String(nivel_atual).slice(0, 200),
    horas_semana: Math.max(1, Math.min(60, +horas_semana || 5)), prazo_semanas: Math.max(1, Math.min(52, Math.round(+prazo_semanas || 8))),
    dias_semana: (Array.isArray(dias_semana) && dias_semana.length ? dias_semana.map(Number).filter(d => d >= 0 && d <= 6) : [1, 2, 3, 4, 5]),
    criado: new Date().toISOString(), modulos: [], provasNivel: {}, revisoes: [], cronograma: [], historicoProvas: [], status: 'pesquisando',
  };
  if (ler(p.slug) && ler(p.slug).status === 'ativo') p.slug += '-' + Date.now().toString(36).slice(-4);
  p.inicio = /^\d{4}-\d{2}-\d{2}$/.test(comeca) ? comeca : dia();
  p.fim = somaDias(p.inicio, p.prazo_semanas * 7 - 1);
  const e = E(); e.lista = e.lista.filter(x => x.slug !== p.slug); e.lista.push({ slug: p.slug, tema: p.tema, criado: p.criado }); e.ativo = p.slug; save();
  // estudo a partir de um documento (apostila, edital, livro): o material fica na pasta do estudo e é a base do curso
  if (documento && documento.texto) {
    fs.mkdirSync(pasta(p.slug), { recursive: true });
    fs.writeFileSync(path.join(pasta(p.slug), 'material.txt'), String(documento.texto));
    p.documento = { nome: String(documento.nome || 'documento').slice(0, 120), caracteres: String(documento.texto).length };
  }
  gravar(p);
  jobs[p.slug] = { etapa: p.documento ? 'Lendo o documento' : 'Pesquisando o conteúdo', inicio: Date.now() };
  mostrar(p.slug);
  gerarPlano(p).catch(err => { p.status = 'erro'; p.erro = err.message; gravar(p); delete jobs[p.slug]; avisar(`Não consegui montar o plano de ${p.tema}: ${err.message}`); });
  return { iniciado: true, slug: p.slug, aviso: 'Estou pesquisando e montando o plano (leva alguns minutos). Aviso quando estiver pronto.' };
}
async function gerarPlano(p) {
  const dias = diasDeEstudo(p, p.inicio).length, minSessao = Math.round(p.horas_semana * 60 / Math.max(1, p.dias_semana.length));
  const nAulas = Math.max(6, Math.min(80, Math.round(dias * 0.8)));   // ~20% dos dias ficam para provas e revisões
  // 1) pesquisa (com fontes) — ou o documento que ele mandou
  const mat = material(p);
  const pesq = mat ? { texto: mat.slice(0, chave('gemini') ? 200000 : 14000), fontes: [] } : await ia(`Pesquise na internet um conteúdo programático completo para estudar "${p.tema}"${p.objetivo ? ` com o objetivo: ${p.objetivo}` : ''}. ` +
    `O aluno hoje: ${p.nivel_atual}. Liste os tópicos do básico ao avançado, na ordem de aprendizado, e as melhores fontes GRATUITAS (de preferência em português): documentação oficial, cursos gratuitos, vídeos, artigos. Inclua os links.`, { buscar: true, max: 8000 });
  p.pesquisa = { texto: mat ? '(material: ' + p.documento.nome + ')' : pesq.texto.slice(0, 20000), fontes: pesq.fontes.slice(0, 40) };
  jobs[p.slug] = { etapa: 'Montando módulos e aulas', inicio: jobs[p.slug].inicio }; mostrar(p.slug);
  // 2) estrutura em JSON
  const est = await ia(`Com base ${mat ? 'neste MATERIAL (o documento que o aluno mandou: siga a ordem e o conteúdo dele, sem inventar assuntos fora dele)' : 'nesta pesquisa'}, monte o curso "${p.tema}" (objetivo: ${p.objetivo || 'aprender bem'}; aluno: ${p.nivel_atual}).
Responda SÓ JSON: {"modulos":[{"nivel":"basico|intermediario|avancado","titulo":"","objetivo":"1 frase","aulas":[{"titulo":"","resumo":"2 frases do que aprende","topicos":["..."],"fontes":[{"titulo":"","url":""}]}]}]}
Regras: exatamente ${nAulas} aulas no total (cabem no prazo de ${p.prazo_semanas} semanas, ${minSessao} minutos por dia de estudo); divida em módulos de 3 a 6 aulas; os três níveis, nessa ordem${/avan|intermedi/i.test(p.nivel_atual) ? ' (o aluno já sabe o básico: o nível básico pode ser curto, só revisão)' : ''}; use nas fontes SÓ links que aparecem na pesquisa abaixo (se não houver, deixe a lista vazia). Em português.
${mat ? 'MATERIAL' : 'PESQUISA'}:\n${pesq.texto.slice(0, mat && chave('gemini') ? 200000 : 14000)}\nLINKS DA PESQUISA:\n${pesq.fontes.map(f => `${f.titulo}: ${f.url}`).join('\n')}`, { json: true, max: 12000 });
  const j = jsonDe(est.texto);
  let mi = 0;
  p.modulos = (j.modulos || []).filter(m => m && m.titulo && Array.isArray(m.aulas) && m.aulas.length).map(m => {
    mi++; let ai = 0;
    return { id: 'M' + mi, nivel: NIVEIS.includes(m.nivel) ? m.nivel : 'basico', titulo: String(m.titulo).slice(0, 100), objetivo: String(m.objetivo || '').slice(0, 200), prova: { feita: false },
      aulas: m.aulas.filter(a => a && a.titulo).map(a => ({ id: `M${mi}A${++ai}`, titulo: String(a.titulo).slice(0, 120), resumo: String(a.resumo || '').slice(0, 300), topicos: (a.topicos || []).map(String).slice(0, 8),
        fontes: (a.fontes || []).filter(f => f && /^https?:\/\//.test(f.url)).slice(0, 4).map(f => ({ titulo: String(f.titulo || 'fonte').slice(0, 90), url: String(f.url) })), minutos: minSessao, feita: false })) };
  });
  // os níveis na ordem certa, mesmo se a IA misturar
  p.modulos.sort((a, b) => NIVEIS.indexOf(a.nivel) - NIVEIS.indexOf(b.nivel));
  if (!p.modulos.length) throw new Error('a IA não devolveu os módulos');
  montarCronograma(p, p.inicio);
  p.status = 'ativo'; delete p.erro; gravar(p); delete jobs[p.slug];
  const pr = progresso(p);
  avisar(`📚 Plano de ${p.tema} pronto: ${p.modulos.length} módulos, ${pr.total} aulas, até ${diaBR(p.fim)}. Diga "o que eu estudo hoje?".`);
  mostrar(p.slug);
}
function avisar(t) { try { hooks.notify && hooks.notify('NOVA · estudo', t); } catch (_) {} try { tools.pushEvent('estudo', t); } catch (_) {} }

function material(p) { if (!p.documento) return ''; try { return fs.readFileSync(path.join(pasta(p.slug), 'material.txt'), 'utf8'); } catch (_) { return ''; } }
const semAcento = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// os pedaços do material que mais falam do assunto da aula (por palavras), na ordem do documento
function trechoDoMaterial(p, assunto, max = 12000) {
  const t = material(p); if (!t) return '';
  if (t.length <= max) return t;
  const ws = [...new Set(semAcento(assunto).match(/[a-z0-9]{4,}/g) || [])];
  const blocos = []; for (let i = 0; i < t.length; i += 1500) blocos.push({ i, txt: t.slice(i, i + 1500) });
  for (const b of blocos) { const x = semAcento(b.txt); b.n = ws.reduce((s, w) => s + (x.split(w).length - 1), 0); }
  const melhores = blocos.filter(b => b.n > 0).sort((a, b) => b.n - a.n).slice(0, Math.floor(max / 1500)).sort((a, b) => a.i - b.i);
  return (melhores.length ? melhores : blocos.slice(0, Math.floor(max / 1500))).map(b => b.txt).join('\n[...]\n');
}

/* ---------- flashcards (repetição espaçada: caixas de 1, 2, 4, 8, 16 e 30 dias) ---------- */
const CAIXAS = [1, 2, 4, 8, 16, 30];
async function gerarCartoes(slug, aulaId) {
  const p = ler(slug); if (!p) return; const r = acharAula(p, aulaId); if (!r) return;
  p.cartoes = p.cartoes || []; if (p.cartoes.some(c => c.aula === aulaId)) return;
  let conteudo = ''; try { conteudo = fs.readFileSync(path.join(pasta(p.slug), 'aulas', `${r.a.id} - ${nomeArq(r.a.titulo)}.md`), 'utf8'); } catch (_) {}
  const g = await ia(`Crie 5 flashcards para revisar a aula "${r.a.titulo}" (${p.tema}). Cada um: pergunta curta na frente, resposta curta (1-2 frases) no verso. Só o que é importante lembrar. Em português.
Responda SÓ JSON: {"cartoes":[{"frente":"","verso":""}]}\nAULA:\n${(conteudo || r.a.resumo + '\n' + r.a.topicos.join('; ')).slice(0, 9000)}`, { json: true, max: 2500 });
  const novos = (jsonDe(g.texto).cartoes || []).filter(c => c && c.frente && c.verso).slice(0, 6);
  const atual = ler(slug); if (!atual) return; atual.cartoes = atual.cartoes || [];
  if (atual.cartoes.some(c => c.aula === aulaId)) return;
  let n = atual.cartoes.length;
  for (const c of novos) atual.cartoes.push({ id: 'C' + (++n), aula: aulaId, frente: String(c.frente).slice(0, 300), verso: String(c.verso).slice(0, 500), caixa: 0, proxima: somaDias(dia(), 1) });
  gravar(atual);
}
const cartoesHoje = p => (p.cartoes || []).filter(c => c.proxima <= dia());
async function estudo_cartoes_hoje({ slug, mostrar: ver = true } = {}) {
  const p = planoAtivo(slug); const h = cartoesHoje(p);
  if (ver) mostrar(p.slug, { cartoes: h.slice(0, 30).map(c => ({ id: c.id, frente: c.frente, verso: c.verso, caixa: c.caixa })) });
  return { para_revisar_hoje: h.length, total: (p.cartoes || []).length, cartoes: h.slice(0, 30).map(c => ({ id: c.id, frente: c.frente, verso: c.verso })),
    instrucao: h.length ? 'Os cartões estão no painel. Se ele quiser revisar por voz: leia a frente, espere a resposta, mostre o verso e marque com estudo_cartao_responder (errei, dificil ou facil).' : 'Nenhum cartão para hoje.' };
}
async function estudo_cartao_responder({ id, nota = 'facil', slug } = {}) {
  const p = planoAtivo(slug); const c = (p.cartoes || []).find(x => x.id === id); if (!c) throw new Error('Cartão não encontrado.');
  const antes = { caixa: c.caixa, proxima: c.proxima };
  if (nota === 'errei') c.caixa = 0;
  else if (nota === 'facil') c.caixa = Math.min(CAIXAS.length - 1, c.caixa + 1);
  c.proxima = somaDias(dia(), nota === 'errei' ? 1 : CAIXAS[c.caixa]); c.revisado = dia();
  gravar(p);
  return { ok: true, id: c.id, proxima: diaBR(c.proxima), restam_hoje: cartoesHoje(p).length, _antes: antes };
}
async function estudo_cartao_repor({ id, caixa, proxima, slug } = {}) { const p = planoAtivo(slug); const c = (p.cartoes || []).find(x => x.id === id); if (!c) throw new Error('Cartão não encontrado.'); c.caixa = caixa; c.proxima = proxima; gravar(p); return { ok: true }; }

/* ---------- aulas ---------- */
async function estudo_abrir_aula({ id, slug } = {}) {
  const p = planoAtivo(slug); const r = id ? acharAula(p, id) : (() => { const h = deHoje(p); const it = [...h.atrasados, ...h.hoje].find(i => i.tipo === 'aula'); return it && acharAula(p, it.ref); })();
  if (!r) throw new Error('Não achei essa aula.');
  const { m, a } = r, arq = path.join(pasta(p.slug), 'aulas', `${a.id} - ${nomeArq(a.titulo)}.md`);
  let conteudo = ''; try { conteudo = fs.readFileSync(arq, 'utf8'); } catch (_) {}
  if (!conteudo) {
    const trecho = trechoDoMaterial(p, [a.titulo, ...a.topicos].join(' '));
    const g = await ia(`Escreva a AULA "${a.titulo}" do curso "${p.tema}" (módulo "${m.titulo}", nível ${NIVEL_TXT[m.nivel]}), para estudar em ${a.minutos} minutos. Tópicos: ${a.topicos.join('; ')}.${trecho ? `\nBASE PRINCIPAL: o documento do aluno ("${p.documento.nome}"). Explique o que está nele, com as palavras e os exemplos dele quando ajudar; complemente só o necessário. Trechos:\n${trecho}\n` : ''}
Em português, didático: 1) explicação clara com exemplos práticos (passo a passo quando fizer sentido); 2) "Resumo" com 4 a 6 pontos; 3) "Exercícios" com 3 a 5 exercícios; 4) "Gabarito" no final. Pesquise para não errar. Use markdown simples (títulos ##, listas, blocos de código se for programação).`, { buscar: !trecho, max: 9000 });
    const fontes = [...(a.fontes || []), ...g.fontes.slice(0, 5)].filter((f, i, l) => l.findIndex(x => x.url === f.url) === i);
    conteudo = `# ${a.titulo}\n\n_${p.tema} · ${m.titulo} · ${NIVEL_TXT[m.nivel]} · ${a.minutos} min_\n\n${g.texto}\n\n## Fontes para conferir\n${fontes.map(f => `- ${f.titulo}: ${f.url}`).join('\n') || '- (sem links desta vez)'}\n\n## Minhas anotações\n`;
    fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.writeFileSync(arq, conteudo);
  }
  mostrar(p.slug, { aula: { id: a.id, titulo: a.titulo, modulo: m.titulo, nivel: NIVEL_TXT[m.nivel], conteudo, feita: a.feita, arquivo: arq } });
  return { aula: a.titulo, modulo: m.titulo, arquivo: arq, conteudo: conteudo.slice(0, 6000), instrucao: 'A aula está no painel. Explique em 2 a 3 frases do que ela trata e pergunte se ele quer que você explique algum ponto. Quando ele terminar, use estudo_concluir_aula.' };
}
async function estudo_concluir_aula({ id, anotacoes = '', slug } = {}) {
  const p = planoAtivo(slug);
  const it = id ? { ref: id } : [...deHoje(p).atrasados, ...deHoje(p).hoje].find(i => i.tipo === 'aula');
  const r = it && acharAula(p, it.ref); if (!r) throw new Error('Não achei a aula para marcar.');
  r.a.feita = true; r.a.feitaEm = dia(); if (anotacoes) r.a.anotacoes = String(anotacoes).slice(0, 4000);
  // as anotações ficam no arquivo da aula
  const arq = path.join(pasta(p.slug), 'aulas', `${r.a.id} - ${nomeArq(r.a.titulo)}.md`);
  try { if (anotacoes) fs.appendFileSync(arq, `\n(${diaBR(dia())}) ${String(anotacoes).slice(0, 4000)}\n`); } catch (_) {}
  gravar(p); mostrar(p.slug);
  gerarCartoes(p.slug, r.a.id).catch(() => {});   // 5 flashcards da aula para revisar nos próximos dias
  // o que foi estudado entra no cérebro (região Aprendizado), com origem no modo estudo
  require('./memory').TOOLS.memoria_salvar({ texto: `Estudei "${r.a.titulo}" (${p.tema})${anotacoes ? ': ' + String(anotacoes).slice(0, 600) : '.'}`, categoria: 'aprendizado', origem: { tipo: 'estudo', ref: p.slug } }).catch(() => {});
  const h = deHoje(p), pr = progresso(p);
  return { ok: true, aula: r.a.titulo, flashcards: 'criando 5 cartões desta aula para revisar', progresso: pr.pct + '%', proximo_hoje: h.hoje.map(i => rotulo(p, i)), instrucao: `Parabenize em 1 frase. Progresso ${pr.pct}%.${h.hoje.length ? ' Ainda tem hoje: ' + h.hoje.map(i => rotulo(p, i)).join(', ') : ' Hoje está feito.'}` };
}

/* ---------- provas ---------- */
async function estudo_prova({ tipo = 'modulo', ref = '', tema = '', slug } = {}) {
  let p = null, assunto = tema, nQ = 8, desc = '';
  if (tipo !== 'nivelamento') {
    p = planoAtivo(slug);
    if (!ref) { const it = [...deHoje(p).atrasados, ...deHoje(p).hoje].find(i => /prova/.test(i.tipo)); if (it) { tipo = it.tipo === 'prova_nivel' ? 'nivel' : 'modulo'; ref = it.ref; } }
    if (tipo === 'modulo') { const m = p.modulos.find(x => x.id === ref) || p.modulos.find(x => !x.prova.feita); if (!m) throw new Error('Não há prova de módulo pendente.'); ref = m.id; desc = `do módulo "${m.titulo}" (${NIVEL_TXT[m.nivel]})`; assunto = m.aulas.map(a => a.titulo + ': ' + a.topicos.join(', ')).join(' | '); }
    else { if (!NIVEIS.includes(ref)) ref = NIVEIS.find(n => p.modulos.some(m => m.nivel === n) && !(p.provasNivel[n] && p.provasNivel[n].feita)) || 'basico'; nQ = 12; desc = `final do nível ${NIVEL_TXT[ref]}`; assunto = p.modulos.filter(m => m.nivel === ref).map(m => m.titulo + ': ' + m.aulas.map(a => a.titulo).join(', ')).join(' | '); }
  } else { nQ = 10; desc = 'de nivelamento'; if (!assunto) throw new Error('Qual o tema do teste de nivelamento?'); }
  const g = await ia(`Crie uma prova ${desc} sobre ${p ? `"${p.tema}" — conteúdo: ${assunto}` : `"${assunto}" (misture questões básicas, intermediárias e avançadas, nessa ordem, para descobrir o nível do aluno)`}.
${nQ} questões de múltipla escolha, 4 opções cada, só UMA correta, em português, claras e sem pegadinhas. Responda SÓ JSON:
{"questoes":[{"pergunta":"","opcoes":["","","",""],"correta":0,"explicacao":"por que essa é a certa (1-2 frases)","topico":"assunto da questão","nivel":"basico|intermediario|avancado"}]}`, { json: true, max: 8000 });
  const q = (jsonDe(g.texto).questoes || []).filter(x => x && x.pergunta && Array.isArray(x.opcoes) && x.opcoes.length >= 2).slice(0, nQ)
    .map(x => ({ pergunta: String(x.pergunta), opcoes: x.opcoes.map(String).slice(0, 5), correta: Math.max(0, Math.min(x.opcoes.length - 1, +x.correta || 0)), explicacao: String(x.explicacao || ''), topico: String(x.topico || ''), nivel: x.nivel || '' }));
  if (!q.length) throw new Error('Não consegui montar a prova agora.');
  const prova = { id: 'P' + Date.now().toString(36), tipo, ref, slug: p ? p.slug : '', tema: p ? p.tema : assunto, titulo: `Prova ${desc}`, questoes: q, criada: new Date().toISOString() };
  const dir = p ? path.join(pasta(p.slug), 'provas') : path.join(raiz(), '_nivelamento'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, prova.id + '.json'), JSON.stringify(prova, null, 1));
  E().provaAberta = { id: prova.id, dir }; save();
  const semGabarito = { id: prova.id, titulo: prova.titulo, questoes: q.map((x, i) => ({ n: i + 1, pergunta: x.pergunta, opcoes: x.opcoes })) };
  mostrar(p ? p.slug : null, { prova: semGabarito });
  return { ...semGabarito, instrucao: 'A prova está no painel: ele marca as respostas e clica em Corrigir. Se ele quiser fazer por voz, leia UMA questão por vez e no fim chame estudo_corrigir com as respostas (letras ou números, na ordem).' };
}
async function estudo_corrigir({ prova_id, respostas = [] } = {}) {
  const ab = E().provaAberta; const id = prova_id || (ab && ab.id); if (!id || !ab) throw new Error('Não há prova aberta.');
  const prova = JSON.parse(fs.readFileSync(path.join(ab.dir, id + '.json'), 'utf8'));
  const resp = (Array.isArray(respostas) ? respostas : String(respostas).split(/[\s,;]+/)).map(r => typeof r === 'number' ? r : /^[a-e]$/i.test(String(r).trim()) ? 'abcde'.indexOf(String(r).trim().toLowerCase()) : +r - 1);
  let certas = 0; const erros = [];
  const correcao = prova.questoes.map((q, i) => { const ok = resp[i] === q.correta; if (ok) certas++; else erros.push(q); return { n: i + 1, ok, sua: resp[i] != null && resp[i] >= 0 ? q.opcoes[resp[i]] : '(em branco)', certa: q.opcoes[q.correta], explicacao: q.explicacao, topico: q.topico }; });
  const nota = Math.round(100 * certas / prova.questoes.length);
  prova.respondida = { em: new Date().toISOString(), nota, correcao }; fs.writeFileSync(path.join(ab.dir, id + '.json'), JSON.stringify(prova, null, 1));
  fs.writeFileSync(path.join(ab.dir, `${id} - ${nomeArq(prova.titulo)} (${nota}%).md`), `# ${prova.titulo}\n\nNota: ${nota}% (${certas} de ${prova.questoes.length}) · ${diaBR(dia())}\n\n` +
    correcao.map(c => `${c.n}. ${c.ok ? '✓' : '✗'} ${prova.questoes[c.n - 1].pergunta}\n   - Sua resposta: ${c.sua}\n   - Certa: ${c.certa}\n   - ${c.explicacao}`).join('\n\n') + '\n');
  E().provaAberta = null; save();
  let nivelSugerido = null;
  if (prova.tipo === 'nivelamento') {
    const acerto = n => { const qs = correcao.filter((c, i) => prova.questoes[i].nivel === n); return qs.length ? qs.filter(c => c.ok).length / qs.length : 0; };
    nivelSugerido = acerto('avancado') >= .6 && acerto('intermediario') >= .6 ? 'já domina bastante (pode focar no avançado)' : acerto('intermediario') >= .6 && acerto('basico') >= .7 ? 'sabe o básico (pode começar no intermediário)' : acerto('basico') >= .5 ? 'conhece um pouco do básico' : 'iniciante';
  } else {
    const p = planoAtivo(prova.slug);
    if (prova.tipo === 'modulo') { const m = p.modulos.find(x => x.id === prova.ref); if (m) m.prova = { feita: true, nota, em: dia() }; }
    else p.provasNivel[prova.ref] = { feita: true, nota, em: dia() };
    // o que errou volta para revisão: daqui 2 dias e daqui 7 dias
    const topicos = [...new Set(erros.map(q => q.topico).filter(Boolean))].slice(0, 5);
    topicos.forEach(t => { [2, 7].forEach(d => p.revisoes.push({ id: 'R' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), topico: t, quando: somaDias(dia(), d), feita: false })); });
    p.historicoProvas.push({ id, tipo: prova.tipo, ref: prova.ref, nota, data: dia(), erros: topicos });
    if (topicos.length) require('./memory').TOOLS.memoria_salvar({ texto: `Dificuldade no estudo de ${p.tema} (prova ${diaBR(dia())}, nota ${nota}%): ${topicos.join(', ')}.`, categoria: 'aprendizado', origem: { tipo: 'estudo', ref: p.slug } }).catch(() => {});
    montarCronograma(p); gravar(p);
  }
  mostrar(prova.slug || null, { resultado: { titulo: prova.titulo, nota, certas, total: prova.questoes.length, correcao, nivelSugerido } });
  return { nota, certas, total: prova.questoes.length, erros: erros.map(q => q.topico), nivel_sugerido: nivelSugerido,
    instrucao: prova.tipo === 'nivelamento' ? `Diga a nota e o nível (${nivelSugerido}) e use isso em nivel_atual ao criar o plano.` : `Diga a nota em 1 frase${erros.length ? ' e que os assuntos que ele errou voltam para revisão em 2 e 7 dias' : ' e parabenize'}.` };
}
async function estudo_reabrir_aula({ id, titulo, slug } = {}) {
  const p = planoAtivo(slug); const a = todasAulas(p).find(x => (id && x.id === id) || (titulo && x.titulo === titulo)); if (!a) throw new Error('Aula não encontrada.');
  const r = acharAula(p, a.id); r.a.feita = false; delete r.a.feitaEm; gravar(p); mostrar(p.slug); return { reaberta: r.a.titulo };
}
async function estudo_revisao_feita({ id, slug } = {}) {
  const p = planoAtivo(slug); const r = id ? p.revisoes.find(x => x.id === id) : p.revisoes.find(x => !x.feita && x.quando <= dia());
  if (!r) throw new Error('Nenhuma revisão pendente.'); r.feita = true; gravar(p); mostrar(p.slug); return { ok: true, topico: r.topico };
}

/* ---------- estado, hoje, listas ---------- */
function planoAtivo(slug) {
  const s = slug || E().ativo; const p = s && ler(s);
  if (!p) throw new Error('Nenhum estudo ativo. Diga o que você quer estudar.');
  if (p.status === 'pesquisando') throw new Error('O plano ainda está sendo montado (' + ((jobs[p.slug] || {}).etapa || 'pesquisando') + ').');
  if (p.status === 'erro') throw new Error('O plano não ficou pronto: ' + (p.erro || 'erro') + '. Peça para criar de novo.');
  return p;
}
function resumoHoje(p) {
  const h = deHoje(p), pr = progresso(p);
  return { tema: p.tema, progresso: pr, hoje: h.hoje.map(i => ({ ...i, rotulo: rotulo(p, i) })), atrasados: h.atrasados.map(i => ({ ...i, rotulo: rotulo(p, i) })),
    proximo: h.proximo ? { data: diaBR(h.proximo.data), itens: h.proximo.itens.map(i => rotulo(p, i)) } : null, fim: diaBR(p.fim) };
}
async function estudo_hoje({ slug } = {}) {
  const p = planoAtivo(slug); const r = resumoHoje(p); mostrar(p.slug);
  return { ...r, instrucao: r.atrasados.length > 2 ? 'Ele está atrasado: ofereça estudo_replanejar (refaz o cronograma até o prazo).' : 'Diga em 1-2 frases o que tem hoje e ofereça abrir a aula (estudo_abrir_aula) ou a prova (estudo_prova).' };
}
async function estudo_status({ slug } = {}) {
  const s = slug || E().ativo; const p = s && ler(s);
  if (!p) return { ativo: null, estudos: E().lista };
  if (p.status !== 'ativo') return { tema: p.tema, status: p.status, etapa: (jobs[p.slug] || {}).etapa || '', erro: p.erro || '' };
  return { status: 'ativo', ...resumoHoje(p), modulos: p.modulos.map(m => ({ id: m.id, nivel: NIVEL_TXT[m.nivel], titulo: m.titulo, aulas: m.aulas.length, feitas: m.aulas.filter(a => a.feita).length, prova: m.prova.feita ? m.prova.nota + '%' : '' })), pasta: pasta(p.slug) };
}
async function estudo_replanejar({ slug } = {}) { const p = planoAtivo(slug); montarCronograma(p); gravar(p); mostrar(p.slug); const pr = progresso(p); return { ok: true, ate: diaBR(p.fim), pendentes: sequencia(p).filter(i => !feito(p, i)).length, atrasadas: pr.atrasadas }; }
async function estudo_prazo({ semanas, slug } = {}) { const p = planoAtivo(slug); p.prazo_semanas = Math.max(1, Math.min(52, Math.round(+semanas))); p.fim = somaDias(p.inicio, p.prazo_semanas * 7 - 1); montarCronograma(p); gravar(p); mostrar(p.slug); return { ok: true, novo_fim: diaBR(p.fim) }; }
async function estudo_listar() { return { ativo: E().ativo || null, estudos: E().lista.map(x => { const p = ler(x.slug); return { slug: x.slug, tema: x.tema, status: p ? p.status : 'sumiu', progresso: p && p.status === 'ativo' ? progresso(p).pct + '%' : '' }; }) }; }
async function estudo_escolher({ slug, tema } = {}) {
  const x = E().lista.find(e => e.slug === slug) || E().lista.find(e => tema && e.tema.toLowerCase().includes(String(tema).toLowerCase()));
  if (!x) throw new Error('Não achei esse estudo.'); E().ativo = x.slug; save(); mostrar(x.slug); return { ativo: x.tema };
}
async function estudo_config({ hora, lembrete } = {}) {
  const e = E();
  if (hora != null) { if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(hora))) throw new Error('Hora no formato HH:MM.'); const [h, m] = String(hora).split(':'); e.hora = `${pad(+h)}:${m}`; }
  if (lembrete != null) e.lembrete = !!lembrete;
  save(); return { hora: e.hora, lembrete: e.lembrete };
}
async function estudo_pasta({ slug } = {}) { const s = slug || E().ativo; const d = s ? pasta(s) : raiz(); fs.mkdirSync(d, { recursive: true }); return tools.runTool('abrir', { caminho: d }); }

/* ---------- painel ---------- */
function painel(slug, extra = {}) {
  const e = E(), s = slug || e.ativo, p = s && ler(s);
  const base = { tipo: 'estudo', hora: e.hora, lembrete: e.lembrete, estudos: e.lista.map(x => ({ slug: x.slug, tema: x.tema })), ...extra };
  if (!p) return { ...base, vazio: true };
  if (p.status !== 'ativo') return { ...base, slug: p.slug, tema: p.tema, status: p.status, etapa: (jobs[p.slug] || {}).etapa || '', erro: p.erro || '' };
  const h = deHoje(p);
  return { ...base, slug: p.slug, tema: p.tema, status: 'ativo', objetivo: p.objetivo, cartoesHoje: cartoesHoje(p).length, documento: p.documento ? p.documento.nome : '', fim: diaBR(p.fim), progresso: progresso(p),
    hoje: h.hoje.map(i => ({ ...i, rotulo: rotulo(p, i) })), atrasados: h.atrasados.map(i => ({ ...i, rotulo: rotulo(p, i) })), proximo: h.proximo ? { data: diaBR(h.proximo.data), itens: h.proximo.itens.map(i => rotulo(p, i)) } : null,
    niveis: NIVEIS.filter(n => p.modulos.some(m => m.nivel === n)).map(n => ({ nivel: NIVEL_TXT[n], prova: p.provasNivel[n] && p.provasNivel[n].feita ? p.provasNivel[n].nota : null,
      modulos: p.modulos.filter(m => m.nivel === n).map(m => ({ id: m.id, titulo: m.titulo, prova: m.prova.feita ? m.prova.nota : null, aulas: m.aulas.map(a => ({ id: a.id, titulo: a.titulo, feita: a.feita, data: (p.cronograma.find(c => c.itens.some(i => i.ref === a.id)) || {}).data })) })) })) };
}
function mostrar(slug, extra) { try { hooks.hud && hooks.hud({ ...painel(slug, extra), id: 'estudo', destino: 'nova' }); } catch (_) {} }   // o estudo é só na NOVA completa
async function estudo_painel({ slug, form } = {}) { mostrar(slug, form ? { form: { tema: '', ...form } } : {}); return { ok: true }; }

/* ---------- lembrete à noite ---------- */
let timer = null;
function start() {
  stop();
  timer = setInterval(checarLembrete, 60000);
}
function checarLembrete() {
    const e = E(); if (!e.lembrete || !e.ativo || e.lembrado === dia()) return;
    try { if (require('./robo-extras').emFoco()) return; } catch (_) {}   // no foco, o lembrete espera
    const d = new Date(), [h, m] = e.hora.split(':').map(Number); if (d.getHours() * 60 + d.getMinutes() < h * 60 + m) return;
    e.lembrado = dia(); save();
    const p = ler(e.ativo); if (!p || p.status !== 'ativo') return;
    const hj = deHoje(p), itens = [...hj.atrasados, ...hj.hoje], nc = cartoesHoje(p).length;
    if (!itens.length && !nc) return;
    const t = itens.length ? `Hora de estudar ${p.tema}: ${itens.slice(0, 2).map(i => rotulo(p, i)).join(' + ')}${itens.length > 2 ? ` (+${itens.length - 2})` : ''}${nc ? ` · 🃏 ${nc} cartões para revisar` : ''}.` : `🃏 ${nc} cartões de ${p.tema} para revisar hoje (5 minutinhos).`;
    try { hooks.hud && hooks.hud({ id: 'estudo-' + dia(), tipo: 'lembrete', quando: '📚 ESTUDO', texto: t, semAdiar: true, acoes: [{ rotulo: 'Abrir o estudo', cmd: 'estudo_abrir' }] }); } catch (_) {}
    avisar(t);
}
function stop() { if (timer) clearInterval(timer); timer = null; }

const TOOLS = { estudo_cartoes_hoje, estudo_cartao_responder, estudo_cartao_repor, estudo_reabrir_aula, estudo_criar, estudo_hoje, estudo_status, estudo_abrir_aula, estudo_concluir_aula, estudo_prova, estudo_corrigir, estudo_revisao_feita, estudo_replanejar, estudo_prazo, estudo_listar, estudo_escolher, estudo_config, estudo_pasta, estudo_painel };
module.exports = { TOOLS, start, stop, setHooks, _t: { gerarCartoes, trechoDoMaterial, material, checarLembrete, montarCronograma, sequencia, diasDeEstudo, progresso, deHoje, painel, ler, gravar, somaDias, dia } };
