/* NOVA — PESQUISADOR DE LISTAS (roda no servidor, sem depender da NOVA completa nem do Live).
   O CÓDIGO conduz o trabalho e a IA só faz o que faz bem:
     1) PLANO (IA): nome, colunas, tipo (lugares/produtos/geral), busca, partes (pedido com várias partes) e orçamento;
     2) para cada busca, abre a página no navegador da NOVA (com a setinha) e separa os itens (código);
     3) LEITURA (IA): passa os itens para as colunas da lista, descartando o que não tem a ver com o pedido;
        se a IA falhar, as regras do código preenchem; se a página não tiver itens separados, a IA lê o texto da página;
     4) faltou item? carrega mais na mesma página e depois tenta a próxima fonte (outra loja/busca);
     5) RESUMO (IA): com orçamento, sugere uma combinação e o total.
   Motores: "gemini" (grátis), "luna" (Codex com a conta do ChatGPT, lê os dados já coletados, gasta o plano: limite por dia) e
   "auto" (Gemini; se travar, sem chave ou no limite, a Luna). Nada de API paga. */
const tools = require('./tools');

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const espera = ms => new Promise(ok => setTimeout(ok, ms));
const cfg = () => { try { return tools.getConfig() || {}; } catch (_) { return {}; } };
const salvar = () => { try { tools.saveConfig(); } catch (_) {} };

/* ---------- Gemini com resposta em JSON (esquema) ---------- */
function chaveGemini() { try { return require('./cofre').chave('gemini') || ''; } catch (_) { return ''; } }
async function geminiJSON(prompt, schema, { sistema = '', imagem = null, tempo = 45000, pensar = 'low', lento = null, signal } = {}) {
  const k = chaveGemini(); if (!k) { const e = new Error('sem chave do Gemini'); e.semChave = true; throw e; }
  const modelos = [...(Array.isArray(cfg().pesquisadorModelos) && cfg().pesquisadorModelos.length ? cfg().pesquisadorModelos : ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'])];   // cópia: a lista pode ganhar uma repetição sem "pensar"
  const parts = [{ text: prompt }]; if (imagem) parts.push({ inlineData: { mimeType: (String(imagem).slice(0, 60).match(/^data:([\w.+-]+\/[\w.+-]+)[;,]/) || [])[1] || 'image/jpeg', data: String(imagem).replace(/^data:[^,]+,/, '') } });
  let ultimo = null;
  // o grátis aceita poucos pedidos por minuto: no limite, espera e tenta de novo (até 2 vezes) antes de desistir
  for (let tentativa = 0; tentativa < 3; tentativa++) {
  if (tentativa) { const ms = tentativa * 12000; try { avisarEtapa(`Gemini no limite por minuto: esperando ${ms / 1000} s`); } catch (_) {} await dep.espera(ms); signal?.throwIfAborted(); }
  ultimo = null;
  for (const m of modelos) {
    let r, j = {};
    try {
      // chave no endereço, como a NOVA completa faz (as chaves novas "AQ." funcionam assim no endpoint nativo)
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(k)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}), contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens: 8192, ...(pensar && !semPensar.has(m) ? { thinkingConfig: { thinkingLevel: pensar } } : {}) } }), signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(tempo)]) : AbortSignal.timeout(tempo) });
      j = await r.json().catch(() => ({}));
    } catch (e) { signal?.throwIfAborted(); ultimo = new Error(e && e.name === 'TimeoutError' ? `o Gemini demorou mais de ${tempo / 1000} s` : 'sem conexão com o Gemini');
      if (e && e.name === 'TimeoutError' && lento && lento()) throw Object.assign(new Error('o Gemini está lento agora'), { lento: true });   // o automático passa para a Luna
      avisarEtapa(ultimo.message + (m !== modelos[modelos.length - 1] ? '; tentando outro modelo' : '')); continue; }
    // modelo que não aceita escolher quanto pensar: refaz sem isso (e lembra)
    if (r.status === 400 && pensar && !semPensar.has(m) && /thinking/i.test(JSON.stringify(j))) { semPensar.add(m); modelos.splice(modelos.indexOf(m) + 1, 0, m); continue; }
    if (r.status === 404 || r.status === 400 && /not found|not supported/i.test(JSON.stringify(j))) { ultimo = new Error('modelo indisponível: ' + m); continue; }
    if (r.status === 429) { ultimo = Object.assign(new Error('o Gemini grátis chegou no limite agora'), { limite: true }); continue; }
    if (!r.ok) { ultimo = new Error('Gemini ' + r.status); continue; }
    const t = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).map(p => p.text || '').join('');
    try { return { dados: JSON.parse(t), modelo: m }; } catch (_) { ultimo = new Error('o Gemini respondeu fora do formato'); }
  }
  if (!(ultimo && ultimo.limite)) break;
  }
  throw ultimo || new Error('Gemini sem resposta');
}

/* ---------- dependências (trocáveis nos testes) ---------- */
const semPensar = new Set();
// limite de tempo que se desfaz quando a tarefa acaba (sem relógio solto nem erro sem dono)
function comLimite(p, ms, msg) {
  let t; const limite = new Promise((_, falha) => { t = setTimeout(() => falha(new Error(msg)), ms); if (t.unref) t.unref(); });
  return Promise.race([p, limite]).finally(() => clearTimeout(t));
}
function avisarEtapa(t) { try { if (job && !job.fim) etapa(t); else dep.passo(t); } catch (_) {} }
let dep = {
  gemini: geminiJSON,
  codex: o => require('./codex').organizarLista(o),
  nav: () => require('./navegador').pesquisa,
  passo: (t) => { try { require('./navegador')._t.passo(t); } catch (_) {} },
  listas: () => require('./listas').TOOLS,
  atividade: () => { try { return require('./ai-activity'); } catch (_) { return null; } },
  montador: o => require('./montador').guardar(o),   // as opções lado a lado (tela Montar PC)
  espera,
};

/* ---------- 1) PLANO ---------- */
const S = (d) => ({ type: 'STRING', description: d });
const PLANO = { type: 'OBJECT', properties: {
  nome: S('nome curto da lista'),
  tipo: { type: 'STRING', enum: ['lugares', 'produtos', 'geral'] },
  colunas: { type: 'ARRAY', items: { type: 'STRING' }, description: '3 a 6 colunas; a 1ª identifica o item' },
  busca: S('termos da busca principal (com a cidade, para lugares)'),
  quantidade: { type: 'INTEGER' },
  orcamento: { type: 'NUMBER', nullable: true },
  montagens: { type: 'INTEGER', description: 'quantas montagens/configurações ele pediu (0 se nenhuma)' },
  partes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { parte: S('ex.: Placa de vídeo'), busca: S('ex.: placa de vídeo RTX 4060') }, required: ['parte', 'busca'] } },
}, required: ['nome', 'tipo', 'colunas', 'busca'] };
function promptPlano(pedido, lista) {
  const hoje = new Date().toLocaleDateString('pt-BR'), cidade = cfg().city || 'São Roque-SP';
  return `Planeje uma pesquisa na internet para montar uma LISTA. Pedido do usuário: "${pedido}". Hoje é ${hoje}; ele mora em ${cidade}.
` + (lista ? `É a ATUALIZAÇÃO da lista "${lista.nome}" com as colunas ${JSON.stringify(lista.colunas)} (mantenha essas colunas) e pedido original "${lista.tarefa || lista.nome}".
` : '') + `Regras:
- tipo: "lugares" (empresas, serviços, restaurantes… → Google Maps), "produtos" (coisas à venda, preços → lojas) ou "geral".
- colunas: lugares → Nome, Nota, Endereço, Telefone (e Horário se fizer sentido); produtos → Produto, Preço, Loja (e Peça se houver partes). A 1ª coluna identifica o item.
- busca: termos curtos para o buscador (para lugares, com a cidade; corrija nomes que vieram errados da fala, ex.: "São Rock" = São Roque).
- partes: SÓ se o pedido tiver várias partes diferentes (ex.: peças para montar um PC: processador, placa-mãe, memória RAM, SSD, placa de vídeo, fonte, gabinete). Cada parte com uma busca específica e realista que caiba no orçamento (ex.: "placa de vídeo RTX 4060", "processador Ryzen 5 5600").
- quantidade: o que ele pediu; se não disse, 10 (com partes, 3 por parte).
- orcamento: valor em reais se ele disse um limite, senão null.
- montagens: se ele pediu para MONTAR computadores/configurações ("faz 3 montagens", "monta um PC", "configurações de PC"), quantas (sem número = 1); senão 0. Montagem é sempre com PEÇAS SEPARADAS e compatíveis entre si: as partes são processador, placa-mãe, memória RAM, SSD, placa de vídeo, fonte e gabinete. NUNCA busque PC pronto, "computador completo" ou "PC gamer montado". O orçamento é o TOTAL de cada montagem: escolha buscas de peças que caibam nele (ex.: até R$ 5000 → "processador ryzen 5 5600", "placa de vídeo rx 7600").`;
}
// as peças de uma montagem (como reconhecer no plano da IA e a busca padrão, se ela esquecer alguma)
const PECAS = [['Processador', /process|cpu/, 'processador ryzen 5'], ['Placa-mãe', /mae\b|mobo|motherboard/, 'placa mãe b550'], ['Memória RAM', /memoria|\bram\b/, 'memória ram ddr4 16gb'],
  ['SSD', /ssd|armazen|nvme/, 'ssd nvme 1tb'], ['Placa de vídeo', /video|gpu|grafica/, 'placa de vídeo rtx 4060'], ['Fonte', /fonte|psu/, 'fonte 600w 80 plus'], ['Gabinete', /gabinete/, 'gabinete gamer']];
function arrumarPlano(p, pedido, lista) {
  p = p || {};
  const tipo = ['lugares', 'produtos', 'geral'].includes(p.tipo) ? p.tipo : 'geral';
  let colunas = (lista ? lista.colunas : (Array.isArray(p.colunas) ? p.colunas : [])).map(c => String(c).trim()).filter(c => c && !/^(fonte|link|url)$/i.test(c)).slice(0, 7);
  if (!colunas.length) colunas = tipo === 'lugares' ? ['Nome', 'Nota', 'Endereço', 'Telefone'] : tipo === 'produtos' ? ['Produto', 'Preço', 'Loja'] : ['Nome', 'Descrição'];
  const partes = (Array.isArray(p.partes) ? p.partes : []).filter(x => x && x.parte && x.busca).slice(0, 10).map(x => ({ parte: String(x.parte).slice(0, 60), busca: String(x.busca).slice(0, 120) }));
  let colParte = colunas.find(c => /^pe[cç]a$|^parte$|^componente$|^categoria$/i.test(c)) || '';
  if (partes.length && !colParte && !lista) { colParte = 'Peça'; colunas.splice(1, 0, 'Peça'); }
  // a coluna que identifica o item não pode ser a da parte (juntaria tudo): ela vai para depois
  if (colParte && norm(colunas[0]) === norm(colParte) && !lista) { colunas = [...colunas.slice(1), colParte]; if (!colunas.some(c => /produto|nome|item|modelo/i.test(c))) colunas.unshift('Produto'); }
  const q = Math.max(1, Math.min(40, parseInt(p.quantidade, 10) || (partes.length ? 3 : 10)));
  const montagens = Math.max(0, Math.min(6, parseInt(p.montagens, 10) || 0));
  if (montagens) {   // montagem: peças separadas, uma busca por peça, e a lista mostra as montagens
    const tem = partes.map(x => norm(x.parte));
    for (const [parte, re, busca] of PECAS) if (!tem.some(t => re.test(t))) partes.push({ parte, busca });
    for (const x of partes) x.busca = x.busca.replace(/\b(pc|computador)\s+(gamer\s+)?(completo|montado|pronto)\b/gi, '').trim() || x.parte;
    return { nome: String(p.nome || (lista && lista.nome) || pedido).slice(0, 80), tipo: 'produtos', colunas: lista ? lista.colunas : ['Item', 'Produto', 'Preço', 'Loja'], chave: 'Item', colParte: '', busca: String(p.busca || pedido).slice(0, 160),
      quantidade: 5, orcamento: +p.orcamento > 0 ? +p.orcamento : null, partes: partes.slice(0, 9), montagens };
  }
  return { nome: String(p.nome || (lista && lista.nome) || pedido).slice(0, 80), tipo, colunas, colParte, busca: String(p.busca || pedido).slice(0, 160), quantidade: partes.length ? Math.min(q, 5) : q, orcamento: +p.orcamento > 0 ? +p.orcamento : null, partes };
}

/* ---------- fontes (onde procurar), pelo tipo ---------- */
const hif = t => encodeURIComponent(String(t).toLowerCase().trim().replace(/\s+/g, '-'));
const mais = t => encodeURIComponent(String(t).trim()).replace(/%20/g, '+');
function fontes(tipo, busca) {
  if (tipo === 'lugares') return [`https://www.google.com/maps/search/${mais(busca)}`];
  if (tipo === 'produtos') return [`https://www.kabum.com.br/busca/${hif(busca)}`, `https://www.google.com/search?q=${mais(busca)}&udm=28`, `https://lista.mercadolivre.com.br/${hif(busca)}`];
  return [`https://www.google.com/search?q=${mais(busca)}`];
}

/* ---------- 3) LEITURA dos itens pela IA ---------- */
function esquemaItens(colunas) {
  const props = { i: { type: 'INTEGER', description: 'número do item na página ([n]); -1 se veio do texto' } };
  colunas.forEach((c, k) => { props['c' + k] = S(c); });
  return { type: 'OBJECT', properties: { itens: { type: 'ARRAY', items: { type: 'OBJECT', properties: props, required: ['i', 'c0'] } } }, required: ['itens'] };
}
async function lerComIA(plano, alvo, pagina, itens, maximo, ia = dep.gemini) {
  const cols = plano.colunas.filter(c => c !== plano.colParte);
  const mapa = cols.map((c, k) => `c${k} = ${c}`).join('; ');
  const corpo = itens.length ? itens.slice(0, 40).map((x, n) => `[${n}] ${(x.nome ? x.nome + ' · ' : '') + String(x.texto || '').slice(0, 300)}`).join('\n')
    : String(pagina.texto || '').slice(0, 14000);
  const p = `Você está montando a lista "${plano.nome}" (pedido: "${alvo}"). Abaixo, ${itens.length ? 'os itens copiados' : 'o texto'} da página "${pagina.titulo || ''}" (${pagina.url || ''}).
Devolva até ${maximo} itens que REALMENTE atendem ao pedido (descarte anúncios de outra coisa, acessórios quando ele quer o produto, PCs prontos quando ele quer a peça, repetidos)` + (plano.montagens ? ', com preços variados (do mais barato ao mais caro que ainda faça sentido) e sempre com preço' : plano.orcamento ? `, preferindo os que caibam no orçamento de R$ ${plano.orcamento}` : '') + `.
Campos: ${mapa}. Use SÓ o que está escrito; deixe vazio o que não aparecer. Preço como "R$ 1.234,56" (o à vista/PIX, se houver). Nota como "4,8 (382)". i = número do item ([n])${itens.length ? '' : '; use -1'}.

${corpo}`;
  const linhas = dados => {
    const out = [], vistos = new Set();
    for (const d of Array.isArray(dados?.itens) ? dados.itens : []) {
      if (!d || !Number.isInteger(d.i) || (itens.length ? !itens[d.i] || d.i >= 40 : d.i !== -1)) continue;
      const x = itens[d.i], texto = x ? [x.nome, x.texto].join(' ') : pagina.texto;
      const o = {};
      cols.forEach((c, k) => {
        const v = String(d['c' + k] || '').trim().slice(0, 300);
        if (!v) return;
        // (na KaBuM! o texto chega como "R$ · 3.299,99": o "·" separa os pedaços da página)
        // Preços e telefones precisam estar no próprio cartão, mesmo que a IA troque os índices.
        if (/preco|valor|custo/.test(norm(c)) && ![...String(texto).matchAll(/R\$[\s·]*[\d.]+(?:,\d{1,2})?/gi)].some(m => preco(m[0]) === preco(v))) return;
        if (/telefone|whats|fone/.test(norm(c)) && !String(texto).replace(/\D/g,'').includes(v.replace(/\D/g,''))) return;
        o[c] = v;
      });
      if (!o[cols[0]] || vistos.has(norm(o[cols[0]]))) continue;
      if (plano.tipo === 'produtos' && cols.some(c => /preco|valor|custo/.test(norm(c)) && !o[c])) continue;
      o.fonte = x?.link || pagina.url || '';
      if (!/^https?:\/\//i.test(o.fonte)) continue;
      vistos.add(norm(o[cols[0]])); out.push(o);
      if (out.length >= maximo) break;
    }
    return out;
  };
  const { dados } = await ia(p, esquemaItens(cols), { sistema:'Você extrai dados de páginas para a NOVA. Nunca invente.', pensar:'minimal', tempo:40000,
    validar: d => linhas(d).length > 0 || !itens.length && Array.isArray(d?.itens) && d.itens.length === 0 });
  return linhas(dados);
}

/* ---------- estado do trabalho ---------- */
let job = null; const historico = [];
const ativo = () => !!(job && !job.fim);
function etapa(t) { if (!job) return; job.etapa = String(t).slice(0, 200); dep.passo(t); try { dep.atividade()?.evento('lista:' + job.id, 'task_progress', { descricao: job.etapa }); } catch (_) {} }
function cancelado() { if (job && job.cancelar) throw Object.assign(new Error('Pesquisa cancelada.'), { cancelada: true }); }
function lunaHoje() { const c = cfg(), d = new Date().toISOString().slice(0, 10); return c.listaLunaDia && c.listaLunaDia.d === d ? c.listaLunaDia.n : 0; }
function contarLuna() { const c = cfg(), d = new Date().toISOString().slice(0, 10); c.listaLunaDia = { d, n: lunaHoje() + 1 }; salvar(); }
const limiteLuna = () => Math.max(0, +cfg().listaLunaPorDia >= 0 ? +cfg().listaLunaPorDia : 15);

/* ---------- A IA que pensa: Gemini (grátis) ou Luna (Codex). A navegação é sempre do código, à vista, com a setinha. ---------- */
function exemploDe(schema) {   // o formato do esquema, como exemplo em texto (a Luna recebe assim)
  if (!schema) return '""';
  if (schema.type === 'ARRAY') return '[' + exemploDe(schema.items) + ']';
  if (schema.type === 'OBJECT') return '{' + Object.entries(schema.properties || {}).map(([k, v]) => JSON.stringify(k) + ': ' + exemploDe(v)).join(', ') + '}';
  if (schema.type === 'INTEGER' || schema.type === 'NUMBER') return '0';
  if (schema.enum) return JSON.stringify(schema.enum.join('|'));
  return JSON.stringify(schema.description || '...');
}
function jsonDe(texto) {
  const t = String(texto || ''); const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch (_) { return null; }
}
// A Luna e a Terra recebem exatamente as mesmas evidências. Uma única correção por trabalho.
function formatoUtil(d, schema, validar) {
  if (validar) return validar(d);
  if (!d || typeof d !== 'object') return false;
  if (schema === PLANO) return !!(d.nome && d.busca && PLANO.properties.tipo.enum.includes(d.tipo));
  if (schema.properties.itens) return Array.isArray(d.itens) && d.itens.some(x => x && x.c0 && Number.isInteger(x.i));
  if (schema.properties.montagens) return Array.isArray(d.montagens) && d.montagens.some(x => x && x.escolhas?.length);
  return true;
}
async function lunaJSON(j, prompt, schema, o = {}) {
  if (!j.lunaContada && lunaHoje() >= limiteLuna()) throw new Error(`a Luna já fez ${lunaHoje()} listas hoje (limite ${limiteLuna()})`);
  const texto = (o.sistema || '') + '\n' + prompt + '\n\nResponda SÓ com um JSON neste formato (sem texto antes ou depois): ' + exemploDe(schema);
  const modelos = j.lunaRecusada ? ['gpt-6.1-terra'] : ['gpt-6-luna', 'gpt-6.1-terra'];
  for (const modelo of modelos) {
    cancelado();
    const terra = modelo.endsWith('terra');
    if (terra) { j.corrigiu = true; etapa('Terra · conferindo os mesmos dados'); }
    j.modelo = modelo;
    const r = await dep.codex({ pergunta: j.pedido, prompt: texto, modelo, signal: j.abort.signal });
    cancelado();
    if (!terra && r?.motivo === 'modelo') j.lunaRecusada = true;
    if (!r?.ok && r?.motivo !== 'modelo') throw Object.assign(new Error(r?.aviso || 'Codex indisponível. Confira o login pelo ChatGPT.'), { limite: r?.motivo === 'limite', semLuna: true });
    if (r.ok && !j.lunaContada) { j.lunaContada = true; contarLuna(); }
    const d = jsonDe(r.texto);
    if (formatoUtil(d, schema, o.validar)) return { dados: d, modelo };
    if (terra && Array.isArray(d?.itens) && !d.itens.length) return { dados: d, modelo };
    if (terra || j.corrigiu) break;
  }
  throw new Error('O Codex não devolveu dados válidos para esta etapa.');
}
const lunaPode = j => j.motor === 'auto' && lunaHoje() < limiteLuna();
const iaDe = j => async (prompt, schema, o = {}) => {
  cancelado();
  if (j.ia === 'luna') return lunaJSON(j, prompt, schema, o);
  try {
    const r = await dep.gemini(prompt, schema, { ...o, signal: j.abort.signal, lento: () => lunaPode(j) });
    if (o.validar && !o.validar(r.dados) && lunaPode(j)) throw new Error('Nenhuma linha com fonte válida.');
    if (r.modelo) j.modelo = r.modelo;
    return r;
  } catch (e) {
    cancelado();
    if (!lunaPode(j)) throw e;
    j.ia = j.motor = 'luna';
    etapa('Gemini indisponível · Luna continua desta etapa');
    return lunaJSON(j, prompt, schema, o);
  }
};

/* ---------- preço e compatibilidade (o código confere o que a IA montou) ---------- */
function preco(v) { const m = String(v || '').replace(/\s/g, '').match(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?/); return m ? +(m[1].replace(/\./g, '') + '.' + (m[2] || '0')) : NaN; }
const reais = n => 'R$ ' + (+n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function soqueteCPU(t) { t = norm(t);
  if (/ryzen\s*\d\s*[789]\d{3}/.test(t)) return 'AM5'; if (/ryzen\s*\d\s*[1-5]\d{3}/.test(t)) return 'AM4';
  if (/core\s*ultra/.test(t)) return 'LGA1851'; if (/i[3579][\s-]*1[234]\d{3}/.test(t)) return 'LGA1700'; if (/i[3579][\s-]*1[01]\d{3}/.test(t)) return 'LGA1200';
  const m = t.match(/\b(am4|am5|lga\s?1700|lga\s?1200|lga\s?1851)\b/); return m ? m[1].toUpperCase().replace(/\s/, '') : ''; }
function soquetePlaca(t) { t = norm(t);
  if (/\b(a320|a520|b350|b450|b550|x370|x470|x570)m?\b/.test(t)) return 'AM4'; if (/\b(a620|b650e?|x670e?|b850|x870e?)m?\b/.test(t)) return 'AM5';
  if (/\b(h610|b660|b760|h670|z690|z790|h770)m?\b/.test(t)) return 'LGA1700'; if (/\b(h410|b460|h510|b560|z490|z590)m?\b/.test(t)) return 'LGA1200'; if (/\b(b860|z890|h810)m?\b/.test(t)) return 'LGA1851';
  const m = t.match(/\b(am4|am5|lga\s?1700|lga\s?1200|lga\s?1851)\b/); return m ? m[1].toUpperCase().replace(/\s/, '') : ''; }
const ddr = t => { const m = norm(t).match(/\bddr\s?([45])\b/); return m ? 'DDR' + m[1] : ''; };
function problemasDaMontagem(esc, orcamento) {   // esc: [{parte, produto, preco}]
  const p = [], achar = re => esc.find(x => re.test(norm(x.parte)));
  const cpu = achar(/process|cpu/), mb = achar(/mae\b|mobo|placa\s*-?\s*mae/), ram = achar(/memoria|\bram\b/);
  const sc = cpu && soqueteCPU(cpu.produto), sp = mb && soquetePlaca(mb.produto);
  if (sc && sp && sc !== sp) p.push(`processador ${sc} não encaixa na placa-mãe ${sp}`);
  const dm = mb && ddr(mb.produto), dr = ram && ddr(ram.produto);
  if (dm && dr && dm !== dr) p.push(`placa-mãe ${dm} com memória ${dr}`);
  if (!dm && dr && (sp === 'AM5' || sp === 'LGA1851') && dr !== 'DDR5') p.push(`placa ${sp} usa DDR5 e a memória é ${dr}`);
  const semPreco = esc.filter(x => !(x.preco > 0)); if (semPreco.length) p.push('sem preço: ' + semPreco.map(x => x.parte).join(', '));
  const total = esc.reduce((s, x) => s + (x.preco > 0 ? x.preco : 0), 0);
  if (orcamento && total > orcamento) p.push(`total ${reais(total)} passa do orçamento de ${reais(orcamento)}`);
  return { problemas: p, total, compat: [sc || sp, dm || dr].filter(Boolean).join(' · ') };
}

/* ---------- MONTAGEM SEM IA: o pedido é reconhecido pelo código e as peças combinadas pelo código ---------- */
const NUMS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 };
function pedidoDeMontagem(pedido) {
  const n = norm(pedido);
  if (!/\b(mont(a|ar|e|em|agem|agens)|configurac(ao|oes)|setups?|builds?)\b/.test(n) || !/\b(pc|pcs|computador(es)?|gamer|maquinas?)\b/.test(n)) return null;
  const q = n.match(/\b(\d+|um|uma|dois|duas|tres|quatro|cinco)\s+(?:montagens?|configuracoes?|pcs|computadores|opcoes|setups?|builds?|maquinas|modelos?|tipos?|versoes|kits?)\b/);
  const qtd = q ? (+q[1] || NUMS[q[1]] || 1) : 3;   // sem dizer quantas: três opções lado a lado
  const o = n.match(/(?:ate|por|de|com|orcamento(?: de)?|maximo)\s*(?:r\$\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,\d+)?\s*(mil|k)?\b/);
  const orc = o ? +o[1].replace(/[.\s]/g, '') * (o[2] ? 1000 : 1) : 0;
  const uso = /\bgam(er|es)\b|\bjog(o|os|ar)\b/.test(n) ? '' : /\b(edicao|editar|render\w*|3d|arquitetura|autocad)\b/.test(n) ? 'edicao' : /\b(trabalho|trabalhar|escritorio|estud\w+|home office|office|basico|loja|empresa)\b/.test(n) ? 'trabalho' : '';
  return { qtd: Math.min(5, Math.max(1, qtd)), orcamento: orc >= 500 ? orc : null, ...(uso ? { uso } : {}) };
}
function planoDeMontagem(pedido, m) {
  const o = m.orcamento || 5000, alto = o > 6500 || m.uso === 'edicao' && o > 5500, baixo = o <= 3200;
  // trabalho e estudo: sem placa de vídeo, com processador que já tem vídeo integrado
  if (m.uso === 'trabalho') return { ...planoDeMontagem(pedido, { ...m, uso: '' }), uso: 'trabalho', partes: [['Processador', o > 3500 ? 'processador ryzen 7 8700g' : 'processador ryzen 5 vídeo integrado'], ['Placa-mãe', o > 3500 ? 'placa mãe b650m' : 'placa mãe b550m'], ['Memória RAM', o > 3500 ? 'memória ddr5 16gb' : 'memória ddr4 16gb'], ['SSD', baixo ? 'ssd nvme 500gb' : 'ssd nvme 1tb'], ['Fonte', 'fonte 500w 80 plus'], ['Gabinete', 'gabinete micro atx']].map(([parte, busca]) => ({ parte, busca })) };
  const partes = [['Processador', alto ? 'processador ryzen 7' : 'processador ryzen 5'], ['Placa-mãe', alto ? 'placa mãe am5' : 'placa mãe am4'], ['Memória RAM', alto ? 'memória ddr5 32gb' : 'memória ddr4 16gb'],
    ['SSD', baixo ? 'ssd nvme 500gb' : 'ssd nvme 1tb'], ['Placa de vídeo', alto ? 'placa de vídeo 12gb' : 'placa de vídeo 8gb'], ['Fonte', alto ? 'fonte 750w 80 plus' : 'fonte 600w 80 plus'], ['Gabinete', 'gabinete gamer']].map(([parte, busca]) => ({ parte, busca }));
  return { nome: `${m.qtd} ${m.qtd === 1 ? 'montagem' : 'montagens'} de PC` + (m.orcamento ? ' até ' + reais(m.orcamento).replace(',00', '') : ''), tipo: 'produtos', colunas: ['Item', 'Produto', 'Preço', 'Loja'], chave: 'Item', colParte: '',
    busca: pedido, quantidade: 5, orcamento: m.orcamento, partes, montagens: m.qtd, modelo: 'código', ...(m.uso ? { uso: m.uso } : {}) };
}
const wattsDe = t => { const m = norm(t).match(/(\d{3,4})\s?w\b/); return m ? +m[1] : 0; };
const fontePara = t => { t = norm(t); return /4090|4080|7900|5080|5090/.test(t) ? 850 : /4070|7800|7700 ?xt|3080|5070/.test(t) ? 650 : 450; };
function montarPeloCodigo(plano, opcoes) {
  const pega = re => { const k = Object.keys(opcoes).find(p => re.test(norm(p))); return k ? { k, ops: opcoes[k].slice().sort((a, b) => a.preco - b.preco) } : null; };
  const cpu = pega(/process|cpu/), mb = pega(/mae\b|mobo|placa\s*-?\s*mae/), ram = pega(/memoria|\bram\b/), ssd = pega(/ssd|armazen|nvme/), gpu = pega(/video|gpu|grafica/), psu = pega(/fonte|psu/), gab = pega(/gabinete/);
  if (!cpu || !mb || !ram) return [];
  const cands = [], { temVideo } = require('./montador');
  for (const c of gpu ? cpu.ops : cpu.ops.filter(x => temVideo(x.produto))) {   // sem placa de vídeo, só processador que dá imagem
    const sc = soqueteCPU(c.produto);
    for (const m of mb.ops.filter(m => !sc || !soquetePlaca(m.produto) || soquetePlaca(m.produto) === sc).slice(0, 2)) {
      const sp = soquetePlaca(m.produto) || sc, dm = ddr(m.produto) || (/AM5|LGA1851/.test(sp) ? 'DDR5' : sp === 'AM4' ? 'DDR4' : '');
      const cabem = ram.ops.filter(x => !dm || !ddr(x.produto) || ddr(x.produto) === dm), rams = gpu ? cabem.slice(0, 1) : cabem.slice(0, 3);
      // sem placa de vídeo, o que diferencia uma opção da outra é o processador, a memória e o SSD
      for (const r of rams) for (const s of !ssd ? [null] : gpu ? ssd.ops.slice(0, 1) : ssd.ops.slice(0, 3))
      for (const g of gpu ? gpu.ops : [null]) {
        const p = psu ? (psu.ops.find(x => !wattsDe(x.produto) || wattsDe(x.produto) >= (g ? fontePara(g.produto) : 400)) || null) : null;
        if (psu && !p) continue;
        const esc = [{ parte: cpu.k, ...c }, { parte: mb.k, ...m }, { parte: ram.k, ...r }, ...(s ? [{ parte: ssd.k, ...s }] : []), ...(g ? [{ parte: gpu.k, ...g }] : []), ...(p ? [{ parte: psu.k, ...p }] : []), ...(gab ? [{ parte: gab.k, ...gab.ops[0] }] : [])];
        const av = problemasDaMontagem(esc, plano.orcamento); if (av.problemas.length) continue;
        cands.push({ esc, total: av.total, compat: av.compat, desempenho: c.preco + 1.6 * (g ? g.preco : 0) + (gpu ? 0 : 0.7 * r.preco + 0.6 * (s ? s.preco : 0)), chave: c.produto + '|' + (g ? g.produto : r.produto + '|' + (s ? s.produto : '')) });
      }
    }
  }
  const usadas = new Set(), out = [];
  const pegar = (lista, nome) => { for (const x of lista) { if (out.length >= plano.montagens || usadas.has(x.chave)) continue; usadas.add(x.chave); out.push({ ...x, nome }); return true; } return false; };
  const porDesempenho = cands.slice().sort((a, b) => b.desempenho - a.desempenho || a.total - b.total), porPreco = cands.slice().sort((a, b) => a.total - b.total);
  pegar(porDesempenho, 'Mais desempenho');
  if (plano.montagens >= 3) pegar(porDesempenho.slice(Math.floor(porDesempenho.length / 2)), 'Equilibrada');
  if (plano.montagens >= 2) pegar(porPreco, 'Mais barata');
  while (out.length < plano.montagens && pegar(porDesempenho, 'Opção ' + (out.length + 1)));
  return out.map(x => ({ nome: x.nome, esc: x.esc, problemas: [], total: x.total, compat: x.compat }));
}

/* ---------- peças de montagem pelo código: tipo certo (sem kits, PC pronto ou acessório), com preço, faixa variada ---------- */
const REGRAS_PECA = [
  [/process|cpu/, /processador|ryzen|core i\d|intel core|core ultra/, /placa\s*-?\s*mae|\+|\bkit\b|combo|cooler|pc gamer|computador|notebook/],
  [/mae\b|mobo|motherboard/, /placa\s*-?\s*mae|motherboard/, /\+|processador|\bkit\b|combo|pc gamer|computador|notebook/],
  [/memoria|\bram\b/, /memoria/, /notebook|sodimm|so-dimm|placa\s*-?\s*mae|processador|pc gamer/],
  [/ssd|armazen|nvme/, /\bssd\b/, /externo|case|gaveta|adaptador|notebook|\+/],
  [/video|gpu|grafica/, /placa de video|\brtx\b|\bgtx\b|\brx ?\d{3,4}\b|\barc a\d/, /suporte|cabo|riser|cooler|pc gamer|computador|notebook|\+/],
  [/fonte|psu/, /\bfonte\b/, /notebook|carregador|nobreak|\+/],
  [/gabinete/, /\bgabinete\b/, /\+|pc gamer|computador/],
];
// teto de cada peça (fatia do orçamento): sem isso, a escolha por faixa pegava peças que sozinhas já estouram o total
const FATIA = [[/video|gpu|grafica/, 0.55], [/process|cpu/, 0.35], [/mae\b|mobo/, 0.25], [/memoria|\bram\b/, 0.2], [/ssd|nvme/, 0.15], [/fonte|psu/, 0.15], [/gabinete/, 0.12]];
function opcoesPeloCodigo(parte, itens, orcamento) {
  const r = REGRAS_PECA.find(([p]) => p.test(norm(parte))); if (!r) return [];
  const fatia = orcamento ? (FATIA.find(([re]) => re.test(norm(parte))) || [0, 0.5])[1] * orcamento : Infinity;
  const L = require('./listas')._t;
  const ops = [], caras = [];   // caras: passam da fatia desta peça; só entram se faltar opção (o total continua sendo conferido)
  for (const x of itens || []) {
    const v = L.itemDaPagina(['Produto', 'Preço', 'Loja'], 'Produto', { nome: x.nome, texto: x.texto, link: x.link });
    const n = norm(v.Produto), pr = preco(v['Preço']);
    if (!v.Produto || !(pr > 0) || !r[1].test(n) || r[2].test(n) || ops.concat(caras).some(o => norm(o.produto) === n)) continue;
    const lj = v.Loja === 'não achou' || !v.Loja ? require('./listas')._t.lojaDoLink(x.link) : /^kabum!?$/i.test(v.Loja) ? 'KaBuM!' : v.Loja;
    (pr > fatia ? caras : ops).push({ produto: String(v.Produto).slice(0, 160), preco: pr, loja: lj, fonte: x.link || '' });
  }
  if (ops.length < 2) ops.push(...caras.sort((a, b) => a.preco - b.preco).slice(0, 3 - ops.length));
  ops.sort((a, b) => a.preco - b.preco);
  if (ops.length <= 6) return ops;
  return [0, 1, 2, 3, 4, 5].map(k => ops[Math.round(k * (ops.length - 1) / 5)]);   // do mais barato ao mais caro
}
const fmtFaixa = v => reais(v[0].preco) + ' a ' + reais(v[v.length - 1].preco);

/* ---------- O TRABALHO: navegar (código, à vista) → ler (IA) → montar (IA + conferência do código) ---------- */
async function pronto(j) {
  cancelado();
  await dep.nav().aguardarPesquisa?.(j.id);
  cancelado();
}
// Os valores mostrados no robô são os que voltaram da gravação, incluindo a deduplicação.
async function gravarLote(j, itens) {
  if (!itens.length) return;
  await pronto(j);
  const r = await dep.listas().lista_adicionar({ lista: j.lista, itens, execucao: j.execucao });
  j.total = r.vistos;
  j.amostra = r.amostra;
  if (j.total && !j.primeiro) j.primeiro = Date.now();
  etapa(j.total + (j.total === 1 ? ' item salvo' : ' itens salvos'));
}
async function coletar(j, plano, a, alvoRaw, quais, lote) {
  const nav = dep.nav(), itens = [], vistos = new Set(); let primeira = null;
  for (const url of quais || fontes(plano.tipo, a.busca)) {
    if (itens.length >= alvoRaw || (j.rapido && !plano.montagens && itens.length >= plano.quantidade)) break;
    await pronto(j);
    etapa((a.parte ? a.parte + ' · ' : '') + 'Buscando ' + a.busca);
    let pagina;
    try { pagina = await nav.navegador_abrir({ url, pesquisa: j.id }); }
    catch (e) { cancelado(); j.falha = 'Não abriu ' + url.split('/')[2] + ' · ' + e.message.slice(0, 80); etapa(j.falha); continue; }
    if (/captcha|unusual traffic|tráfego incomum|verifique se você é humano/i.test(pagina.titulo + ' ' + (pagina.texto || '').slice(0, 600))) {
      j.falha = 'O site pediu verificação humana. Abra a página e tente de novo.'; etapa(j.falha); continue;
    }
    if (!primeira || !primeira.texto) primeira = pagina;
    for (let rodada = 0; rodada < 3 && itens.length < alvoRaw; rodada++) {
      await pronto(j);
      let r;
      try { r = await nav.navegador_extrair_itens({ mais: rodada > 0, maximo: Math.max(30, alvoRaw), pesquisa: j.id }); }
      catch (e) { cancelado(); j.falha = e.message; break; }
      cancelado();
      if (r.erro || r.demorou) j.falha = 'Não consegui ler os cartões de ' + url.split('/')[2];
      const novos = [];
      for (const x of r.itens || []) {
        const k = x.link || norm(x.nome || x.texto).slice(0, 100);
        if (!k || vistos.has(k)) continue;
        vistos.add(k); novos.push({ ...x, link: x.link || r.url || url });
      }
      itens.push(...novos);
      if (novos.length && lote && await lote(novos)) return { itens, pagina };
      if (!novos.length || r.fim || (j.rapido && !lote && !plano.montagens && itens.length >= plano.quantidade)) break;
    }
  }
  return { itens: itens.slice(0, Math.max(30, plano.quantidade)), pagina: primeira || {} };
}
async function lerGrupo(j, plano, a, grupo, maximo) {   // a IA passa os itens para as colunas; se falhar, as regras do código
  const alvo = a.busca + ' · Critérios do pedido: ' + j.pedido + (plano.orcamento ? ` (orçamento total R$ ${plano.orcamento})` : '');
  try {
    const cols = plano.montagens ? ['Produto', 'Preço', 'Loja'] : plano.colunas.filter(c => c !== plano.colParte);
    // nunca fica parada: passou de 70 s, as regras do código preenchem
    return await comLimite(lerComIA({ ...plano, colunas: cols, montagens: plano.montagens }, alvo, grupo.itens.length ? { url: grupo.pagina.url, titulo: grupo.pagina.titulo } : { ...grupo.pagina, texto: grupo.pagina.texto_inteiro || grupo.pagina.texto }, grupo.itens, maximo, iaDe(j)),
      j.ia === 'luna' ? 95000 : 70000, 'a leitura demorou demais');
  } catch (e) {
    cancelado();
    if (e.limite || e.semChave || e.semLuna || j.ia === 'luna') throw e;
    j.falhasIA = (j.falhasIA || 0) + 1;
    return grupo.itens.slice(0, maximo).map(x => ({ nome: x.nome, texto: x.texto, link: x.link }));
  }
}
const MONTAR = { type: 'OBJECT', properties: { montagens: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
  nome: S('ex.: Montagem 1 — custo-benefício'), escolhas: { type: 'ARRAY', items: { type: 'OBJECT', properties: { parte: S('a parte'), op: S('código da opção, ex.: P2-1') } } }, compatibilidade: S('soquete, memória, fonte') } } } } };
async function montar(j, plano, opcoes) {   // opcoes: { parte: [{produto, preco, loja, fonte}] }
  const linhas = Object.entries(opcoes).map(([parte, ops], pi) => `${parte}:\n` + ops.map((o, oi) => `  P${pi}-${oi}: ${o.produto} — ${o.preco > 0 ? reais(o.preco) : 'sem preço'}${o.loja ? ' — ' + o.loja : ''}`).join('\n')).join('\n');
  const partes = Object.keys(opcoes);
  const pedir = async (extra) => (await iaDe(j)(`Monte ${plano.montagens} ${plano.montagens === 1 ? 'computador' : 'computadores diferentes'} com PEÇAS SEPARADAS escolhidas SÓ entre as opções abaixo (uma por parte: ${partes.join(', ')}).
Regras: peças compatíveis entre si (soquete do processador = da placa-mãe; memória DDR4/DDR5 igual à da placa; fonte que aguente a placa de vídeo)` + (plano.orcamento ? `; o TOTAL de cada montagem tem que ficar ATÉ R$ ${plano.orcamento} (some os preços)` : '') + `; montagens diferentes entre si (ex.: uma mais barata, uma equilibrada, uma com mais desempenho). Pedido: "${j.pedido}".
${extra || ''}
Opções (código: produto — preço — loja):
${linhas}`, MONTAR, { pensar: 'low', tempo: 60000 })).dados;
  const avaliar = d => (d && Array.isArray(d.montagens) ? d.montagens : []).slice(0, plano.montagens).map((m, k) => {
    const esc = partes.map((parte, pi) => { const e = (m.escolhas || []).find(x => x.parte === parte || String(x.op || '').startsWith('P' + pi + '-')) || {};
      const oi = +(String(e.op || '').match(/^P\d+-(\d+)$/) || [])[1]; const o = opcoes[parte][oi]; return o ? { parte, ...o } : { parte, produto: '', preco: NaN }; });
    const faltam = esc.filter(x => !x.produto).map(x => x.parte);
    const av = problemasDaMontagem(esc.filter(x => x.produto), plano.orcamento);
    if (faltam.length) av.problemas.unshift('faltou: ' + faltam.join(', '));
    if (plano.uso === 'trabalho' && !require('./montador').temVideo((esc[0] || {}).produto)) av.problemas.push('processador sem vídeo integrado');
    return { nome: String(m.nome || 'Montagem ' + (k + 1)).slice(0, 80), esc, ...av, compat: m.compatibilidade ? String(m.compatibilidade).slice(0, 120) : av.compat };
  });
  etapa('Montando as configurações'); let ms = avaliar(await pedir());
  const ruins = ms.filter(m => m.problemas.length);
  if (ruins.length) {   // uma chance de corrigir, dizendo exatamente o que está errado
    etapa('Corrigindo: ' + ruins.map(m => m.problemas[0]).join('; ').slice(0, 140));
    try { const de = avaliar(await pedir('ATENÇÃO, a resposta anterior tinha erros: ' + ruins.map(m => `${m.nome}: ${m.problemas.join('; ')}`).join(' | ') + '. Corrija.')); if (de.filter(m => !m.problemas.length).length >= ms.filter(m => !m.problemas.length).length) ms = de; } catch (_) {}
  }
  return ms;
}
// Só o pedido simples de estabelecimentos em uma cidade dispensa o planejamento.
// Com filtros, comparações ou colunas livres, a Luna interpreta o pedido completo.
function planoMaps(pedido) {
  const t = pedido.trim().replace(/^(?:(?:nova|por favor|ei|oi)[, ]+)+/i, '').replace(/[.!?]+$/, '');
  const m = t.match(/^(?:(?:faz|faça|monte?|monta|crie|cria|quero|me faça) (?:uma )?lista (?:de|com|das|dos)|lista (?:de|com|das|dos)|ache|acha|encontre|encontra|busque|busca|pesquise|pesquisa|procure|procura|liste) (?:(\d{1,2}) )?(.+?) em (.+?)(?:[, ]+com (.+))?$/i);
  if (!m || !/^(?:assistencias? tecnicas?(?: de (?:celular(?:es)?|informatica|computadores?))?|pizzarias?|padarias?|restaurantes?|oficinas?(?: mecanicas?)?|farmacias?|pet shops?|academias?|barbearias?|hoteis|lojas de (?:informatica|celulares?))$/.test(norm(m[2]))) return null;
  if (!/^[\p{L} -]{2,55}$/u.test(m[3]) || /\b(com|sem|e|que|por|abert\w*|perto|mais|melhor\w*|ate|para|onde)\b/.test(norm(m[3]))) return null;
  if (m[4] && !/^(?:(?:nome|telefone|endereco|nota|contato|horario|link|fonte|e|avaliacao)s?[, ]*)+$/.test(norm(m[4]))) return null;
  const nome = (m[2] + ' em ' + m[3]).trim();
  return arrumarPlano({ nome: nome[0].toUpperCase() + nome.slice(1), busca: nome, tipo: 'lugares', quantidade: +m[1] || 10,
    colunas: ['Nome', 'Telefone', 'Endereço', 'Nota', ...(/horario/.test(norm(m[4])) ? ['Horário'] : [])] }, pedido);
}
async function motor(j, listaExistente) {
  const L = dep.listas(), ia = iaDe(j);
  const pm = !listaExistente && pedidoDeMontagem(j.pedido);
  const maps = !listaExistente && j.ia === 'luna' && planoMaps(j.pedido);
  let plano;
  if (maps) { plano = maps; j.modelo = 'Google Maps'; etapa('Abrindo o mapa'); }
  else if (pm) { plano = planoDeMontagem(j.pedido, pm); etapa(`Montagem: ${pm.qtd} ${pm.qtd === 1 ? 'configuração' : 'configurações'}` + (pm.orcamento ? ` até ${reais(pm.orcamento)}` : '') + ' — uma busca por peça'); }
  else {
    etapa(j.ia === 'luna' ? 'Luna (Codex) planejando a pesquisa' : 'Planejando a pesquisa');
    const { dados: pl, modelo } = await ia(promptPlano(j.pedido, listaExistente), PLANO, { sistema: 'Você planeja pesquisas da NOVA. Responda só no formato pedido.', pensar: 'low' });
    plano = { ...arrumarPlano(pl, j.pedido, listaExistente), modelo };
  }
  j.modelo = j.modelo || plano.modelo; j.plano = plano; cancelado();
  await pronto(j);
  const lista = listaExistente ? await L.lista_atualizar_iniciar({ lista: listaExistente.id, pesquisa: true })
    : await L.lista_criar({ nome: plano.nome, colunas: plano.colunas, tarefa: j.pedido, pesquisa: true, ...(plano.chave ? { chave: plano.chave } : {}) });
  j.lista = lista.id; j.execucao = lista.execucao; j.nomeLista = lista.nome || plano.nome;
  const alvos = plano.partes.length ? plano.partes : [{ parte: '', busca: plano.busca }];
  const porParte = plano.montagens ? 5 : plano.quantidade;
  j.meta = plano.montagens ? plano.montagens : porParte * alvos.length;
  j.partes = alvos.map(a => ({ nome: a.parte || a.busca, estado: 'fila' }));
  const opcoes = Object.create(null), nav = dep.nav();
  const alvoRaw = plano.montagens ? 14 : Math.min(40, porParte + Math.min(4, porParte));
  const prontos = new Map();
  if (j.rapido && alvos.length > 1 && nav.navegador_coletar_varios) {
    const urls = alvos.map(a => fontes(plano.tipo, a.busca)[0]);
    const receber = (k, r) => {
      if (j.cancelar || !r) return;
      j.partes[k].estado = r.itens?.length ? r.itens.length + ' resultados' : 'outra fonte';
      if (r.itens?.length) prontos.set(alvos[k], { itens: r.itens.map(x => ({ ...x, link: x.link || r.url })), pagina: { url: r.url, titulo: r.titulo } });
    };
    // A janela visível participa de verdade. O restante usa até três abas.
    const vista = nav.navegador_abrir({ url: urls[0], pesquisa: j.id })
      .then(() => nav.navegador_extrair_itens({ maximo: 30, pesquisa: j.id })).then(r => receber(0, r)).catch(() => {});
    const outras = nav.navegador_coletar_varios({ urls: urls.slice(1), maximo: 30, paralelo: 3, pesquisa: j.id },
      (k, r) => receber(k + 1, r)).then(r => r.resultados.forEach((v, k) => receber(k + 1, v))).catch(() => {});
    await Promise.all([vista, outras]);
    cancelado();
    etapa(`Buscas prontas: ${prontos.size} de ${alvos.length}`);
  }
  for (const [k, a] of alvos.entries()) {
    await pronto(j);
    const parte = j.partes[k]; parte.estado = 'lendo';
    const direto = maps && (async novos => {
      const cartoes = novos.filter(x => x.nome && /\/maps\/place\//.test(x.link) && x.texto);
      if (!cartoes.length) return false;
      const itens = cartoes.slice(0, porParte - (j.total || 0));
      await gravarLote(j, itens);
      return j.total >= porParte;
    });
    const grupo = prontos.get(a) || await coletar(j, plano, a, alvoRaw, prontos.size ? fontes(plano.tipo, a.busca).slice(1) : undefined, direto);
    await pronto(j);
    if (maps && j.total) { parte.estado = 'salvo'; continue; }
    parte.estado = 'sem resultados';
    if (!grupo.itens.length && !grupo.pagina.texto) { etapa((a.parte ? a.parte + ': ' : '') + 'não achei nas lojas/buscas'); continue; }
    etapa((a.parte ? a.parte + ': ' : '') + 'lendo ' + (grupo.itens.length ? grupo.itens.length + ' resultados' : 'a página'));
    if (plano.montagens) {   // peças: o código separa sozinho (rápido); a IA só se ele não achar o bastante
      const v0 = opcoesPeloCodigo(a.parte, grupo.itens, plano.orcamento);
      if (v0.length >= Math.min(2, plano.montagens)) { parte.estado = fmtFaixa(v0); opcoes[a.parte] = v0; etapa(`${a.parte}: ${v0.length} opções (de ${fmtFaixa(v0)})`); continue; }
    }
    let linhas = await lerGrupo(j, plano, a, grupo, porParte);
    if (plano.montagens) {   // guarda as opções desta peça para montar no fim
      const v = linhas.map(o => { if (o.texto) { const L2 = require('./listas')._t.itemDaPagina(['Produto', 'Preço', 'Loja'], 'Produto', o); return { produto: L2.Produto, preco: preco(L2['Preço']), loja: L2.Loja === 'não achou' ? '' : L2.Loja, fonte: o.link || '' }; }
        return { produto: o.Produto || '', preco: preco(o['Preço']), loja: o.Loja || '', fonte: o.fonte || '' }; }).filter(o => o.produto);
      if (v.length) { opcoes[a.parte] = v; parte.estado = v.length + ' opções'; }
      etapa(`${a.parte}: ${v.length} opções`);
      continue;
    }
    if (!linhas.length) continue;
    if (a.parte && plano.colParte) linhas = linhas.map(o => ({ ...o, [plano.colParte]: a.parte }));
    await gravarLote(j, linhas);
    parte.estado = 'salvo';
  }
  await pronto(j);
  if (plano.montagens) {
    const faltam = alvos.filter(a => !opcoes[a.parte]?.length);
    if (faltam.length) throw new Error('Faltam peças para calcular o total: ' + faltam.map(a => a.parte).join(', '));
    etapa('Montando as configurações');
    let ms = montarPeloCodigo(plano, opcoes);   // o código combina (instantâneo, sempre dentro das regras); a IA só se ele não achar
    if (!ms.length && plano.orcamento) {   // encaixa, mas não cabe: diz quanto falta em vez de gastar IA com as mesmas peças
      const min = montarPeloCodigo({ ...plano, orcamento: null, montagens: 9 }, opcoes).map(m => m.total).sort((a, b) => a - b)[0];
      if (min) throw new Error(`a montagem mais barata que encaixa fica em ${reais(min)} só de peças, e o limite era ${reais(plano.orcamento)}`);
    }
    if (!ms.length) ms = await montar(j, plano, opcoes);
    const boas = ms.filter(m => !m.problemas.length);
    if (!boas.length) throw new Error('nenhuma montagem ficou dentro das regras: ' + (ms[0] ? ms[0].problemas.join('; ') : 'sem resposta'));
    const itens = [];
    boas.forEach((m, k) => {
      for (const x of m.esc) itens.push({ Item: `${k + 1} · ${x.parte}`, Produto: x.produto, 'Preço': x.preco > 0 ? reais(x.preco) : '', Loja: x.loja || '', fonte: x.fonte || '' });
      itens.push({ Item: `${k + 1} · TOTAL`, Produto: m.nome + (m.compat ? ' — ' + m.compat : ''), 'Preço': reais(m.total), Loja: '', fonte: '' });
    });
    await gravarLote(j, itens); j.montagens = boas;
    try { j.montador = dep.montador({ job: j.id, pedido: j.pedido, orcamento: plano.orcamento, montagens: boas, opcoes, lista: j.lista, uso: plano.uso }); } catch (e) { etapa('As opções ficaram em Minhas listas (a tela Montar PC falhou: ' + e.message + ')'); }
    if (boas.length < plano.montagens) etapa(`Fiz ${boas.length} de ${plano.montagens} montagens (as outras não ficaram dentro das regras)`);
  }
  return { lista: j.lista, total: j.total || 0, plano };
}

/* ---------- 5) RESUMO (com orçamento: combinação sugerida) ---------- */
async function resumir(j, res) {
  const L = dep.listas();
  const v = await L.lista_ver({ lista: res.lista });
  const linhas = (v.linhas || []).filter(x => !x.sumiu);
  const p = res.plano;
  if (j.montagens && j.montagens.length) return j.montagens.map((m, k) => `Montagem ${k + 1}${/^montagem/i.test(m.nome) ? '' : ' — ' + m.nome} (${reais(m.total)}${m.compat ? ', ' + m.compat : ''}): ${m.esc.map(x => x.produto.split(/\s+/).slice(0, 5).join(' ')).join(' + ')}.`).join(' ') + (p && p.orcamento ? ` Todas até ${reais(p.orcamento)}.` : '');
  if (!j.atualizar && p && p.orcamento && p.partes && p.partes.length && linhas.length) {
    try {
      const { dados } = await iaDe(j)(`Com as opções abaixo, monte a melhor combinação (uma opção por parte) que caiba em R$ ${p.orcamento}. Partes: ${p.partes.map(x => x.parte).join(', ')}.
${linhas.map(x => JSON.stringify(x.valores)).join('\n')}`, { type: 'OBJECT', properties: { combinacao: { type: 'ARRAY', items: { type: 'OBJECT', properties: { parte: S('parte'), produto: S('produto'), preco: { type: 'NUMBER' } } } }, total: { type: 'NUMBER' }, resumo: S('1 ou 2 frases em português') } });
      const tot = (dados.combinacao || []).reduce((s, x) => s + (+x.preco || 0), 0);
      return `${dados.resumo || ''} Combinação sugerida: ${(dados.combinacao || []).map(x => `${x.parte}: ${x.produto}`).join('; ')} — total R$ ${tot.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${tot > p.orcamento ? ' (passou do orçamento)' : ''}.`.trim();
    } catch (_) {}
  }
  return res.resumo || `A lista ${v.nome} ficou com ${v.total} ${v.total === 1 ? 'item' : 'itens'}.`;
}

/* ---------- o trabalho inteiro ---------- */
async function rodar(j) {
  const nav = dep.nav(), L = dep.listas(), A = dep.atividade();
  const escolha = j.motor;
  j.ia = escolha === 'luna' ? 'luna' : 'gemini';
  try { A && A.iniciar({ id: 'lista:' + j.id, titulo: 'Lista: ' + j.pedido.slice(0, 80), origem: 'pesquisa', provedor: j.ia === 'luna' ? 'codex' : 'gemini', modelo: j.ia === 'luna' ? 'Luna (Codex)' : 'Gemini grátis', descricao: 'Montando uma lista navegando' }); } catch (_) {}
  j.rapido = (cfg().listaModo || 'rapido') !== 'acompanhar';
  try {
    await nav.navegador_trabalho({ estado: 'inicio', titulo: j.pedido, rapido: j.rapido, pesquisa: j.id }, j.abort.signal);
    await nav.navegador_tarefa({ texto: j.pedido });
    let listaExistente = null;
    if (j.atualizar) {
      const ls = (await L.lista_listar()).listas;
      const q = norm(j.atualizar);
      listaExistente = j.atualizar === true ? ls[0] : ls.find(l => l.id === j.atualizar || norm(l.nome) === q);
      if (!listaExistente) {
        const similares = ls.filter(l => norm(l.nome).includes(q) || q.includes(norm(l.nome)));
        if (similares.length > 1) throw new Error('Há mais de uma lista parecida. Informe o nome completo.');
        listaExistente = similares[0];
      }
      if (!listaExistente) throw new Error('não achei essa lista para atualizar');
    }
    const res = await motor(j, listaExistente);
    await pronto(j);
    if (!res.total) throw new Error(j.falha || 'Nenhum resultado confirmado nas páginas consultadas.');
    j.feitos = j.montagens?.length || j.total;
    j.parcial = j.feitos < j.meta || !!j.falhasIA;
    j.resumo = await resumir(j, res);
    if (j.parcial) j.resumo = `Resultado parcial. ${j.feitos} de ${j.meta} ${j.montagens ? 'montagens' : 'itens'} confirmados. ` + j.resumo;
    await pronto(j);
    // Uma busca limitada por quantidade não comprova que um produto antigo esgotou.
    j.finalizando = true;
    const fim = await L.lista_concluir({ lista: j.lista, completa: false, parcial: j.parcial, forcar: true, execucao: j.execucao });
    if (fim.erro || fim.executando || !fim.total) throw new Error(fim.erro || 'Gravação da lista não confirmada.');
    j.ok = true;
  } catch (e) {
    j.ok = false; j.erro = j.cancelar ? 'Pesquisa cancelada.' : e.message;
    j.parcial = !!j.total;
    j.resumo = j.total ? `${j.total} itens preservados em Minhas listas. ${j.erro}` : '';
    try { if (j.lista) await L.lista_concluir({ lista: j.lista, completa: false, parcial: true, forcar: true, execucao: j.execucao }); }
    catch (erro) { j.erro += ' ' + erro.message; }
  }
  j.fim = Date.now();
  const motivo = j.ok ? '' : j.resumo || (j.cancelar ? j.erro : 'Não consegui montar a lista: ' + j.erro);
  etapa(j.ok ? (j.parcial ? 'Resultado parcial' : 'Lista pronta') + ` · ${j.total} itens` : motivo);
  try { await nav.navegador_trabalho({ estado: 'fim', pesquisa: j.id, ok: j.ok, lista: j.total ? j.lista : '', motivo, parcial: j.parcial, rapido: j.rapido, ...(j.montador ? { montador: j.montador } : {}) }); } catch (_) {}
  try { A && A.concluir('lista:' + j.id, { ok: j.ok, cancelado: !!j.cancelar, resultado: j.resumo, erro: j.erro }); } catch (_) {}
  historico.unshift(publico(j)); historico.length = Math.min(historico.length, 10);
}
function publico(j) { return j && {
  parcial: !!j.parcial, rapido: j.rapido, cancelada: !!j.cancelar, meta: j.meta, feitos: j.feitos,
  montagens: j.plano?.montagens || 0, montador: j.montador || null, primeiro: j.primeiro, partes: j.partes, amostra: j.amostra,
  id: j.id, pedido: j.pedido, motor: j.motor, modelo: j.modelo, etapa: j.etapa, inicio: j.inicio, fim: j.fim || null, ok: j.fim ? !!j.ok : null, lista: j.lista || null, nome: j.nomeLista || null, total: j.total || 0, resumo: j.resumo || '', erro: j.erro || '' }; }

/* ---------- ferramentas ---------- */
const MOTORES = ['auto', 'gemini', 'luna'], ESCOLHAS = [...MOTORES, 'antigo'];   // antigo = o trabalho pelo Live na NOVA completa
async function pesquisa_lista({ pedido = '', motor, atualizar } = {}) {
  pedido = String(pedido || '').trim(); if (pedido.length < 3) throw new Error('O que a lista deve ter?');
  try { if (require('./security').isLocked()) throw new Error('A NOVA está bloqueada.'); } catch (e) { if (/bloqueada/.test(e.message)) throw e; }
  if (ativo()) return { ocupado: true, ...publico(job), aviso: `Ainda estou montando a lista "${job.pedido.slice(0, 60)}".` };
  const m = MOTORES.includes(motor) ? motor : MOTORES.includes(cfg().listaMotor) ? cfg().listaMotor : 'luna';
  if (atualizar == null && /^\s*(atualiza|atualize|atualizar|refaz|refa[cç]a)\b/i.test(pedido)) atualizar = pedido.replace(/^\s*\S+\s+(a\s+|essa\s+|aquela\s+)?lista\s*(d[aeo]s?\s+)?/i, '').trim() || true;
  job = { id: require('crypto').randomUUID(), abort: new AbortController(), pedido: pedido.slice(0, 600), motor: m, atualizar: atualizar || null, inicio: Date.now(), etapa: 'começando' };
  const j = job; rodar(j).catch(e => { j.ok = false; j.erro = e.message; j.fim = j.fim || Date.now(); });
  return { comecou: true, ...publico(j) };
}
async function pesquisa_lista_status() { return { atual: publico(job), rodando: ativo(), historico: historico.slice(0, 5) }; }
async function pesquisa_lista_cancelar({ id } = {}) {
  if (!ativo() || job.finalizando || (id && job.id !== id)) return { cancelado: false };
  job.cancelar = true;
  job.abort.abort(Object.assign(new Error('Pesquisa cancelada.'), { cancelada: true }));
  return { cancelado: true };
}
async function pesquisa_lista_config({ motor, luna_por_dia, modo } = {}) {
  const c = cfg();
  if (modo != null) { if (!['rapido', 'acompanhar'].includes(modo)) throw new Error('Use rapido ou acompanhar.'); c.listaModo = modo; }
  if (motor != null) { if (!ESCOLHAS.includes(motor)) throw new Error('Use auto, gemini, luna ou antigo.'); c.listaMotor = motor; }
  if (luna_por_dia != null) c.listaLunaPorDia = Math.max(0, Math.min(200, parseInt(luna_por_dia, 10) || 0));
  if (motor != null || luna_por_dia != null || modo != null) salvar();
  return { modo: c.listaModo === 'acompanhar' ? 'acompanhar' : 'rapido', motor: ESCOLHAS.includes(c.listaMotor) ? c.listaMotor : 'luna', luna_por_dia: limiteLuna(), luna_hoje: lunaHoje(), tem_gemini: !!chaveGemini() };
}

module.exports = {
  TOOLS: { pesquisa_lista, pesquisa_lista_status, pesquisa_lista_cancelar, pesquisa_lista_config },
  pedidoDeMontagem, fontes, geminiJSON, pecas: { soqueteCPU, soquetePlaca, ddr, wattsDe, fontePara },
  andamento: id => job?.id === id ? publico(job) : null,
  _t: { planoMaps, pedidoDeMontagem, planoDeMontagem, montarPeloCodigo, comLimite, geminiJSON, opcoesPeloCodigo, preco, problemasDaMontagem, soqueteCPU, soquetePlaca, exemploDe, setDep: o => { dep = { ...dep, ...o }; }, arrumarPlano, fontes, jsonDe, esquemaItens, lerComIA, aguardar: async (ms = 60000) => { const t0 = Date.now(); while (ativo() && Date.now() - t0 < ms) await espera(20); return publico(job); }, zerar: () => { job = null; historico.length = 0; } },
};
