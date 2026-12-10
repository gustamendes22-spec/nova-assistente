// NOVA — CÉREBRO DA MEMÓRIA.
// Monta o "mapa" das memórias para o cérebro 3D da NOVA completa: cada memória é um neurônio, posicionado numa
// região do cérebro (o projeto, ou o tipo quando não tem projeto), perto das que têm significado parecido
// (vetores do Gemini, já guardados), com sinapses entre as mais parecidas.
// E o ORGANIZADOR: aponta memórias repetidas, desatualizadas, com o tipo errado ou em conflito. Ele só SUGERE:
// nada muda sem ele aprovar cada item, e tudo que for aplicado volta com o ↶ Desfazer.
const tools = require('./tools');
const { ajustar: ajustarGroq, limpar: limparGroq } = require('./groq-modelos');
const M = require('./memory');

const chave = p => { try { return require('./cofre').chave(p) || ''; } catch (_) { return ''; } };
const CAT_TXT = { decisao_tecnica: 'Decisões técnicas', problema_resolvido: 'Problemas resolvidos', tecnologia: 'Tecnologias', preferencia: 'Preferências', projeto: 'Projetos', pessoal: 'Pessoal', diario: 'Diário', outro: 'Outros',
  conhecimento: 'Conhecimento', rotina: 'Rotinas', relacionamento: 'Relacionamentos', ideia: 'Ideias', objetivo: 'Objetivos', aprendizado: 'Aprendizado' };

/* ---------- números aleatórios que não mudam (a mesma memória fica sempre no mesmo lugar) ---------- */
function semente(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rnd(seed) { let a = seed || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// projeção fixa dos vetores de significado em 3 direções: significado parecido → posição parecida
const cosR = (a, b) => { let s = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return s / (Math.sqrt(na * nb) || 1); };   // cosseno de verdade (vale mesmo se o vetor não vier normalizado)
const projecoes = {};
function projecao(dim) {
  if (projecoes[dim]) return projecoes[dim];
  const r = rnd(1234 + dim), P = [0, 1, 2].map(() => Array.from({ length: dim }, () => r() * 2 - 1));
  for (const v of P) { const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)); for (let i = 0; i < dim; i++) v[i] /= n; }
  return projecoes[dim] = P;
}

/* ---------- forma do cérebro: dois hemisférios (elipsoides) ---------- */
const HEMI = { cx: .56, rx: .6, ry: .74, rz: 1.05 };
function dentroDoCerebro(x, y, z, folga = .9) {
  const lado = x >= 0 ? 1 : -1, cx = lado * HEMI.cx;
  let dx = (x - cx) / HEMI.rx, dy = y / HEMI.ry, dz = z / HEMI.rz; const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > folga) { const k = folga / d; dx *= k; dy *= k; dz *= k; }
  let nx = cx + dx * HEMI.rx; if (lado > 0 && nx < .08) nx = .08; if (lado < 0 && nx > -.08) nx = -.08;   // a fenda entre os hemisférios
  return [nx, dy * HEMI.ry, dz * HEMI.rz];
}

/* ---------- o mapa ---------- */
let cache = { k: '', v: null };
function chaveCache(l) { let k = l.length + ':'; for (const m of l) k += m.id[0] + (m.atualizado || m.criado).slice(-6) + (m.vec ? 'v' : '') + (m.status || '')[0] + (m.usos || 0) + m.categoria[0] + (m.projeto || '').length + (m.regiao || '').length + (m.fixada ? 'f' : ''); return semente(k) + ':' + l.length; }
function montarMapa() {
  const todas = M.todas();
  const k = chaveCache(todas); if (cache.k === k) return cache.v;
  // grupos (regiões): o projeto; sem projeto, o tipo
  // região própria (criada na consolidação) vem antes; o projeto continua guardado na memória (separação preservada)
  const gk = m => m.regiao ? 'r:' + M.norm(m.regiao) : m.projeto ? 'p:' + M.norm(m.projeto) : 'c:' + m.categoria;
  const porGrupo = new Map();
  for (const m of todas) { const g = gk(m); if (!porGrupo.has(g)) porGrupo.set(g, { k: g, nome: m.regiao || m.projeto || CAT_TXT[m.categoria] || m.categoria, tipo: m.regiao ? 'regiao' : m.projeto ? 'projeto' : 'categoria', ms: [] }); porGrupo.get(g).ms.push(m); }
  const grupos = [...porGrupo.values()].sort((a, b) => b.ms.length - a.ms.length);
  // centros das regiões espalhados pelo cérebro (espiral de Fibonacci), alternando os hemisférios
  const N = grupos.length, ouro = Math.PI * (3 - Math.sqrt(5));
  grupos.forEach((g, i) => {
    const y = N === 1 ? 0 : 1 - (i / (N - 1)) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), th = i * ouro;
    const lado = i % 2 ? -1 : 1;
    const raio = N <= 2 ? .25 : .55;
    const [x0, y0, z0] = [lado * HEMI.cx + Math.abs(Math.cos(th) * r) * lado * HEMI.rx * raio * .6, y * HEMI.ry * raio, Math.sin(th) * r * HEMI.rz * raio];
    [g.x, g.y, g.z] = dentroDoCerebro(x0, y0, z0, .62);
    g.raio = Math.min(.5, .12 + .05 * Math.sqrt(g.ms.length));
  });
  // neurônios: dentro da região, a posição vem do significado (projeção do vetor, centrada e espalhada por região)
  const nos = [], idx = new Map();
  grupos.forEach((g, gi) => {
    const brutos = g.ms.map(m => {
      if (!M.validVec(m.vec)) return null;
      const P = projecao(m.vec.length), nv = Math.sqrt(m.vec.reduce((s, x) => s + x * x, 0)) || 1;
      return P.map(p => { let s = 0; for (let i = 0; i < m.vec.length; i++) s += p[i] * m.vec[i]; return s / nv; });
    });
    const com = brutos.filter(Boolean), media = [0, 1, 2].map(k => com.reduce((s, v) => s + v[k], 0) / (com.length || 1));
    const desvio = [0, 1, 2].map(k => Math.sqrt(com.reduce((s, v) => s + (v[k] - media[k]) ** 2, 0) / (com.length || 1)) || 1);
    g.ms.forEach((m, k) => {
      let o;
      if (brutos[k] && com.length > 2) o = brutos[k].map((v, d) => Math.max(-1.5, Math.min(1.5, (v - media[d]) / desvio[d] * .55)));
      else { const r = rnd(semente(m.id)); o = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1].map(v => v * .8); }
      const r2 = rnd(semente(m.id + 'j')), j = () => (r2() - .5) * .04;
      const [x, y, z] = dentroDoCerebro(g.x + o[0] * g.raio * .8 + j(), g.y + o[1] * g.raio + j(), g.z + o[2] * g.raio * 1.3 + j());
      idx.set(m.id, nos.length);
      nos.push({ id: m.id, t: m.texto, c: m.categoria, p: m.projeto || '', d: (m.criado || '').slice(0, 10), a: (m.atualizado || m.criado || '').slice(0, 10), u: m.usos || 0, s: m.status || 'confirmado', v: M.validVec(m.vec) ? 1 : 0, f: m.fixada ? 1 : 0, r: m.regiao || '', dv: m.derivada ? 1 : 0, g: gi, x: +x.toFixed(4), y: +y.toFixed(4), z: +z.toFixed(4) });
    });
  });
  // sinapses: as 3 memórias de significado mais parecido (vetor); sem vetor, palavras em comum no mesmo grupo
  const lig = new Map(), add = (a, b, w) => { if (a === b) return; const kk = a < b ? a + ',' + b : b + ',' + a; if (!lig.has(kk) || lig.get(kk) < w) lig.set(kk, w); };
  const comVec = todas.filter(m => M.validVec(m.vec)).slice(-1500);
  for (const a of comVec) {
    const melhores = [];
    for (const b of comVec) { if (a === b || a.vec.length !== b.vec.length) continue; const c = cosR(a.vec, b.vec); if (c >= .7) melhores.push([c, b.id]); }
    melhores.sort((x, y) => y[0] - x[0]); for (const [c, id] of melhores.slice(0, 3)) add(idx.get(a.id), idx.get(id), +c.toFixed(3));
  }
  for (const g of grupos) {
    const sem = g.ms.filter(m => !M.validVec(m.vec)).slice(-300); if (!sem.length) continue;
    const tk = new Map(g.ms.map(m => [m.id, new Set(M.tokens(m.texto))]));
    for (const a of sem) {
      const ta = tk.get(a.id); const melhores = [];
      for (const b of g.ms) { if (a === b) continue; const tb = tk.get(b.id); let c = 0; for (const w of ta) if (tb.has(w)) c++; const j = c / Math.max(1, ta.size + tb.size - c); if (j >= .3) melhores.push([j, b.id]); }
      melhores.sort((x, y) => y[0] - x[0]); for (const [j, id] of melhores.slice(0, 2)) add(idx.get(a.id), idx.get(id), +(.6 + j * .3).toFixed(3));
    }
  }
  const v = {
    total: todas.length, sem_vetor: todas.filter(m => !M.validVec(m.vec)).length,
    grupos: grupos.map(g => ({ nome: g.nome, tipo: g.tipo, n: g.ms.length, x: +g.x.toFixed(3), y: +g.y.toFixed(3), z: +g.z.toFixed(3) })),
    nos, ligacoes: [...lig.entries()].map(([kk, w]) => { const [a, b] = kk.split(',').map(Number); return [a, b, w]; }),
  };
  cache = { k, v }; return v;
}
async function memoria_mapa() {
  const v = montarMapa();
  // sinapses com tipo (guardadas: manuais, aprovadas, sugeridas) — o 3D e o mapa de conexões desenham com a cor do tipo
  let tipadas = [], tipos = {};
  try { const C = require('./cerebro'); tipos = C.TIPOS; const ix = new Map(v.nos.map((n, i) => [n.id, i])); tipadas = C.sinapsesVisiveis().filter(s => ix.has(s.a) && ix.has(s.b)).map(s => [ix.get(s.a), ix.get(s.b), s.tipo, s.forca, s.status === 'sugerida' ? 1 : 0, s.id]); } catch (_) {}
  return { ...v, tipadas, tipos, atividade: M.atividadeDesde(1e12).ultimo };
}
async function memoria_atividade({ desde = 0 } = {}) { return M.atividadeDesde(+desde || 0); }
async function memoria_cerebro() { return { ok: true, instrucao: 'O cérebro da memória abre na tela da NOVA.' }; }   // quem abre é a interface

/* ---------- organizador ---------- */
let sugestoes = [], seqS = 0;
async function ia(prompt) {
  const g = chave('groq'), ge = chave('gemini');
  if (g) for (const m of require('./groq-modelos').LISTA.slice(0, 2)) {
    try { const corpo = { model: m, temperature: .2, max_tokens: 6000, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }; ajustarGroq(corpo, 'low');
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + g, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(90000) });
      if (r.ok) { const t = limparGroq((await r.json()).choices[0].message.content); if (t) return t; } } catch (_) {}
  }
  if (ge) for (const m of ['gemini-3.8-flash', 'gemini-flash-latest']) {
    try { const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': ge, 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: .2, maxOutputTokens: 6000, responseMimeType: 'application/json' } }), signal: AbortSignal.timeout(90000) });
      if (r.ok) { const j = await r.json(); const t = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || '').join(''); if (t) return t; } } catch (_) {}
  }
  return null;
}
const jsonDe = t => { const s = String(t).replace(/^```(json)?|```$/gm, ''); return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); };
function parecidas(l) {
  // pares candidatos: significado muito parecido (vetor) ou muitas palavras em comum
  const pares = [], tk = new Map(l.map(m => [m.id, new Set(M.tokens(m.texto))]));
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const a = l[i], b = l[j]; let s = null;
    if (M.validVec(a.vec) && M.validVec(b.vec) && a.vec.length === b.vec.length) s = cosR(a.vec, b.vec);
    const ta = tk.get(a.id), tb = tk.get(b.id); let c = 0; for (const w of ta) if (tb.has(w)) c++; const jac = c / Math.max(1, ta.size + tb.size - c);
    const sc = Math.max(s == null ? 0 : s, jac + .25);
    if (sc >= .8) pares.push({ a, b, sc, jac });
  }
  return pares.sort((x, y) => y.sc - x.sc).slice(0, 60);
}
async function memoria_organizar() {
  const l = M.todas().filter(m => m.categoria !== 'diario');
  if (l.length < 2) return { sugestoes: [], aviso: 'Ainda há poucas memórias para organizar.' };
  const pares = parecidas(l);
  const outros = l.filter(m => m.categoria === 'outro').slice(-40);
  const ids = new Set([...pares.flatMap(p => [p.a.id, p.b.id]), ...outros.map(m => m.id)]);
  const linha = m => `${m.id} | ${m.categoria} | ${m.projeto || '-'} | ${(m.atualizado || m.criado).slice(0, 10)} | ${m.status || 'confirmado'} | ${m.texto.slice(0, 300)}`;
  let novas = [];
  const txt = ids.size ? await ia(`Você organiza a memória de longo prazo de um assistente pessoal. Analise as memórias abaixo (id | tipo | projeto | data | status | texto) e os pares parecidos.
Sugira SÓ o que for claramente útil:
- "juntar": memórias que dizem a mesma coisa (repetidas) → um texto único que preserve TODOS os detalhes;
- "desatualizada": uma memória mais antiga contrariada por uma mais nova sobre o mesmo assunto (ex.: versão, preço, endereço, preferência que mudou) → marque a antiga, diga qual é a nova em "por";
- "conflito": duas memórias que se contradizem e não dá para saber qual vale → só aponte;
- "categoria": tipo errado (tipos: decisao_tecnica, problema_resolvido, tecnologia, preferencia, projeto, pessoal, outro).
Nunca invente fatos. Na dúvida, não sugira. Motivo em 1 frase, em português.
Responda SÓ JSON: {"sugestoes":[{"tipo":"juntar","ids":["a","b"],"texto":"","motivo":""},{"tipo":"desatualizada","id":"","por":"","motivo":""},{"tipo":"conflito","ids":["a","b"],"motivo":""},{"tipo":"categoria","id":"","categoria":"","motivo":""}]}
MEMÓRIAS:
${[...ids].map(id => linha(l.find(m => m.id === id))).join('\n')}
PARES PARECIDOS:
${pares.map(p => `${p.a.id} ~ ${p.b.id}`).join('\n') || '(nenhum)'}`) : null;
  const existe = id => l.some(m => m.id === id);
  if (txt) {
    try {
      for (const s of (jsonDe(txt).sugestoes || []).slice(0, 40)) {
        if (s.tipo === 'juntar' && Array.isArray(s.ids) && s.ids.length >= 2 && s.ids.every(existe) && new Set(s.ids).size === s.ids.length && String(s.texto || '').trim()) novas.push({ tipo: 'juntar', ids: s.ids.slice(0, 6), texto: String(s.texto).trim().slice(0, 1200), motivo: String(s.motivo || '').slice(0, 200) });
        else if (s.tipo === 'desatualizada' && existe(s.id) && (!s.por || existe(s.por)) && s.id !== s.por) novas.push({ tipo: 'desatualizada', id: s.id, por: s.por || '', motivo: String(s.motivo || '').slice(0, 200) });
        else if (s.tipo === 'conflito' && Array.isArray(s.ids) && s.ids.length === 2 && s.ids.every(existe)) novas.push({ tipo: 'conflito', ids: s.ids, motivo: String(s.motivo || '').slice(0, 200) });
        else if (s.tipo === 'categoria' && existe(s.id) && M.CATS.includes(s.categoria) && s.categoria !== 'diario' && l.find(m => m.id === s.id).categoria !== s.categoria) novas.push({ tipo: 'categoria', id: s.id, categoria: s.categoria, motivo: String(s.motivo || '').slice(0, 200) });
      }
    } catch (_) {}
  } else {
    // sem IA: só as repetidas de verdade (quase as mesmas palavras), mantendo o texto mais completo
    const nums = t => (String(t).match(/\d+([.,]\d+)?/g) || []).sort().join(' ');   // números diferentes (versão, valor, data) = memórias diferentes
    for (const p of pares.filter(p => p.jac >= .85 && nums(p.a.texto) === nums(p.b.texto))) novas.push({ tipo: 'juntar', ids: [p.a.id, p.b.id], texto: (p.a.texto.length >= p.b.texto.length ? p.a : p.b).texto, motivo: 'Dizem praticamente a mesma coisa.' });
  }
  // um item não aparece em duas sugestões que mexem nele
  const usados = new Set(); sugestoes = [];
  for (const s of novas) { const ids_ = s.ids || [s.id]; if (s.tipo !== 'conflito' && ids_.some(i => usados.has(i))) continue; if (s.tipo !== 'conflito') ids_.forEach(i => usados.add(i)); sugestoes.push({ sid: 'S' + (++seqS), ...s }); }
  return { sugestoes: sugestoes.map(vistaSugestao), sem_ia: !txt, analisadas: l.length,
    aviso: sugestoes.length ? 'Nada muda sem você aprovar. O que você aplicar pode ser desfeito com ↶.' : 'Está tudo organizado: não achei repetidas, desatualizadas nem com tipo errado.' };
}
function vistaSugestao(s) { const t = id => { const m = M.todas().find(x => x.id === id); return m ? m.texto : '(já não existe)'; }; return { ...s, textos: (s.ids || [s.id, s.por].filter(Boolean)).map(t) }; }
function idsDaSugestao(sid) { const s = sugestoes.find(x => x.sid === sid); return s ? (s.ids || [s.id]) : []; }
async function memoria_aplicar_sugestao({ sid } = {}) {
  const s = sugestoes.find(x => x.sid === sid); if (!s) throw new Error('Essa sugestão já não existe. Rode o Organizar de novo.');
  const l = M.todas(), pega = id => l.find(m => m.id === id);
  let r;
  if (s.tipo === 'juntar') {
    const ms = s.ids.map(pega).filter(Boolean); if (ms.length < 2) throw new Error('As memórias mudaram; rode o Organizar de novo.');
    const fica = ms.slice().sort((a, b) => (b.usos || 0) - (a.usos || 0) || a.criado.localeCompare(b.criado))[0];
    fica.texto = s.texto; delete fica.vec; fica.usos = ms.reduce((n, m) => n + (m.usos || 0), 0); fica.atualizado = new Date().toISOString();
    if (!fica.projeto) fica.projeto = (ms.find(m => m.projeto) || {}).projeto || '';
    M.repor([fica]); M.remover(ms.filter(m => m !== fica).map(m => m.id));
    r = { juntou: ms.length, ficou: fica.id };
  } else if (s.tipo === 'desatualizada') { const m = pega(s.id); if (!m) throw new Error('Essa memória já não existe.'); m.status = 'desatualizado'; m.atualizado = new Date().toISOString(); M.repor([m]); r = { marcada: m.id }; }
  else if (s.tipo === 'categoria') { const m = pega(s.id); if (!m) throw new Error('Essa memória já não existe.'); m.categoria = s.categoria; m.atualizado = new Date().toISOString(); M.repor([m]); r = { categoria: s.categoria }; }
  else throw new Error('Conflito: veja as duas e edite ou apague a que não vale mais.');
  sugestoes = sugestoes.filter(x => x !== s);
  return { aplicada: s.tipo, ...r, resumo: resumoSugestao(s) };
}
const resumoSugestao = s => s.tipo === 'juntar' ? `junção de ${s.ids.length} memórias` : s.tipo === 'desatualizada' ? 'memória marcada como desatualizada' : s.tipo === 'categoria' ? 'mudança de tipo de uma memória' : 'sugestão';
async function memoria_ignorar_sugestao({ sid } = {}) { sugestoes = sugestoes.filter(x => x.sid !== sid); return { ok: true }; }

const TOOLS = { memoria_mapa, memoria_atividade, memoria_cerebro, memoria_organizar, memoria_aplicar_sugestao, memoria_ignorar_sugestao };
module.exports = { TOOLS, idsDaSugestao, _t: { ia, montarMapa, dentroDoCerebro, parecidas, get sugestoes() { return sugestoes; } } };
