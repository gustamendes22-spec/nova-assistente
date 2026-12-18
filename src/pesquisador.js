/* NOVA — PESQUISADOR DE LISTAS (roda no servidor, sem depender da NOVA completa nem do Live).
   O CÓDIGO conduz o trabalho e a IA só faz o que faz bem:
     1) PLANO (IA): nome, colunas, tipo (lugares/produtos/geral), busca, partes (pedido com várias partes) e orçamento;
     2) para cada busca, abre a página no navegador da NOVA (com a setinha) e separa os itens (código);
     3) LEITURA (IA): passa os itens para as colunas da lista, descartando o que não tem a ver com o pedido;
        se a IA falhar, as regras do código preenchem; se a página não tiver itens separados, a IA lê o texto da página;
     4) faltou item? carrega mais na mesma página e depois tenta a próxima fonte (outra loja/busca);
     5) RESUMO (IA): com orçamento, sugere uma combinação e o total.
   Motores: "gemini" (grátis), "luna" (Codex com a conta do ChatGPT, busca na web, gasta o plano: limite por dia) e
   "auto" (Gemini; se travar, sem chave ou no limite, a Luna). Nada de API paga. */
const tools = require('./tools');

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const espera = ms => new Promise(ok => setTimeout(ok, ms));
const cfg = () => { try { return tools.getConfig() || {}; } catch (_) { return {}; } };
const salvar = () => { try { tools.saveConfig(); } catch (_) {} };

/* ---------- Gemini com resposta em JSON (esquema) ---------- */
function chaveGemini() { try { return require('./cofre').chave('gemini') || ''; } catch (_) { return ''; } }
async function geminiJSON(prompt, schema, { sistema = '', imagem = null, tempo = 60000 } = {}) {
  const k = chaveGemini(); if (!k) { const e = new Error('sem chave do Gemini'); e.semChave = true; throw e; }
  const modelos = Array.isArray(cfg().pesquisadorModelos) && cfg().pesquisadorModelos.length ? cfg().pesquisadorModelos : ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'];
  const parts = [{ text: prompt }]; if (imagem) parts.push({ inlineData: { mimeType: 'image/jpeg', data: String(imagem).replace(/^data:[^,]+,/, '') } });
  let ultimo = null;
  // o grátis aceita poucos pedidos por minuto: no limite, espera e tenta de novo (até 2 vezes) antes de desistir
  for (let tentativa = 0; tentativa < 3; tentativa++) {
  if (tentativa) { const ms = tentativa * 12000; try { dep.passo(`Gemini no limite por minuto: esperando ${ms / 1000} s`); } catch (_) {} await dep.espera(ms); }
  ultimo = null;
  for (const m of modelos) {
    let r, j = {};
    try {
      // chave no endereço, como a NOVA completa faz (as chaves novas "AQ." funcionam assim no endpoint nativo)
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(k)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}), contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens: 8192 } }), signal: AbortSignal.timeout(tempo) });
      j = await r.json().catch(() => ({}));
    } catch (e) { ultimo = new Error('sem conexão com o Gemini'); continue; }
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
let dep = {
  gemini: geminiJSON,
  codex: o => require('./codex').TOOLS.codex_pesquisar(o),
  nav: () => require('./navegador').TOOLS,
  passo: (t) => { try { require('./navegador')._t.passo(t); } catch (_) {} },
  listas: () => require('./listas').TOOLS,
  atividade: () => { try { return require('./ai-activity'); } catch (_) { return null; } },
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
- orcamento: valor em reais se ele disse um limite, senão null.`;
}
async function planejar(pedido, lista) {
  const { dados: p, modelo } = await dep.gemini(promptPlano(pedido, lista), PLANO, { sistema: 'Você planeja pesquisas da NOVA. Responda só no formato pedido.' });
  return { ...arrumarPlano(p, pedido, lista), modelo };
}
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
async function lerComIA(plano, alvo, pagina, itens, maximo) {
  const cols = plano.colunas.filter(c => c !== plano.colParte);
  const mapa = cols.map((c, k) => `c${k} = ${c}`).join('; ');
  const corpo = itens.length ? itens.slice(0, 30).map((x, n) => `[${n}] ${(x.nome ? x.nome + ' · ' : '') + String(x.texto || '').slice(0, 420)}`).join('\n')
    : String(pagina.texto || '').slice(0, 14000);
  const p = `Você está montando a lista "${plano.nome}" (pedido: "${alvo}"). Abaixo, ${itens.length ? 'os itens copiados' : 'o texto'} da página "${pagina.titulo || ''}" (${pagina.url || ''}).
Devolva até ${maximo} itens que REALMENTE atendem ao pedido (descarte anúncios de outra coisa, acessórios quando ele quer o produto, repetidos)` + (plano.orcamento ? `, preferindo os que caibam no orçamento de R$ ${plano.orcamento}` : '') + `.
Campos: ${mapa}. Use SÓ o que está escrito; deixe vazio o que não aparecer. Preço como "R$ 1.234,56" (o à vista/PIX, se houver). Nota como "4,8 (382)". i = número do item ([n])${itens.length ? '' : '; use -1'}.

${corpo}`;
  const { dados } = await dep.gemini(p, esquemaItens(cols), { sistema: 'Você extrai dados de páginas para a NOVA. Nunca invente.' });
  return (dados && Array.isArray(dados.itens) ? dados.itens : []).slice(0, maximo).map(d => {
    const o = {}; cols.forEach((c, k) => { const v = String(d['c' + k] || '').trim(); if (v) o[c] = v.slice(0, 300); });
    const x = itens[+d.i]; o.fonte = (x && x.link) || pagina.url || '';
    return o;
  }).filter(o => o[cols[0]]);
}

/* ---------- estado do trabalho ---------- */
let job = null; const historico = [];
const ativo = () => !!(job && !job.fim);
function etapa(t) { if (!job) return; job.etapa = String(t).slice(0, 200); dep.passo(t); try { dep.atividade()?.evento('lista:' + job.id, 'task_progress', { descricao: job.etapa }); } catch (_) {} }
function cancelado() { if (job && job.cancelar) throw Object.assign(new Error('Pesquisa cancelada.'), { cancelada: true }); }
function lunaHoje() { const c = cfg(), d = new Date().toISOString().slice(0, 10); return c.listaLunaDia && c.listaLunaDia.d === d ? c.listaLunaDia.n : 0; }
function contarLuna() { const c = cfg(), d = new Date().toISOString().slice(0, 10); c.listaLunaDia = { d, n: lunaHoje() + 1 }; salvar(); }
const limiteLuna = () => Math.max(0, +cfg().listaLunaPorDia >= 0 ? +cfg().listaLunaPorDia : 15);

/* ---------- MOTOR GEMINI: o código conduz, a IA planeja e lê ---------- */
async function motorGemini(j, listaExistente) {
  const nav = dep.nav(), L = dep.listas();
  etapa('Planejando a pesquisa');
  const plano = await planejar(j.pedido, listaExistente); j.modelo = plano.modelo; j.plano = plano; cancelado();
  const lista = listaExistente ? await L.lista_atualizar_iniciar({ lista: listaExistente.id }) && listaExistente
    : await L.lista_criar({ nome: plano.nome, colunas: plano.colunas, tarefa: j.pedido });
  j.lista = lista.id; j.nomeLista = lista.nome || plano.nome;
  const alvos = plano.partes.length ? plano.partes : [{ parte: '', busca: plano.busca }];
  let total = 0, falhasIA = 0;
  for (const a of alvos) {
    cancelado();
    const quer = plano.quantidade; let achou = 0;
    for (const url of fontes(plano.tipo, a.busca)) {
      if (achou >= quer) break; cancelado();
      etapa((a.parte ? a.parte + ': ' : '') + 'pesquisando ' + a.busca);
      let pagina; try { pagina = await nav.navegador_abrir({ url }); } catch (e) { etapa('Não abriu ' + url.split('/')[2] + ': ' + e.message.slice(0, 80)); continue; }
      for (let rodada = 0; rodada < 3 && achou < quer; rodada++) {
        cancelado();
        let r = { itens: [] }; try { r = await nav.navegador_extrair_itens({ mais: rodada > 0, maximo: 30 }); } catch (_) {}
        const itens = r.itens || [];
        if (rodada > 0 && r.novos === 0) break;   // rolou e não veio nada novo: não gasta a IA relendo
        let linhas = [];
        if (itens.length || rodada === 0) {
          try { linhas = await lerComIA(plano, a.busca + (plano.orcamento ? ` (orçamento total R$ ${plano.orcamento})` : ''), itens.length ? r : { ...pagina, texto: pagina.texto_inteiro || pagina.texto }, itens, quer - achou); }
          catch (e) { falhasIA++; if (e.limite || e.semChave) throw e;
            // a IA não leu: as regras do código preenchem
            linhas = itens.slice(0, quer - achou).map(x => ({ nome: x.nome, texto: x.texto, link: x.link })); }
        }
        if (!linhas.length) break;
        if (a.parte && plano.colParte) linhas = linhas.map(o => ({ ...o, [plano.colParte]: a.parte }));
        const ad = await L.lista_adicionar({ lista: j.lista, itens: linhas });
        // contam os itens novos (numa atualização, também os que já estavam e foram vistos de novo, só na 1ª leitura da página)
        achou += ad.adicionados + (listaExistente && rodada === 0 ? (ad.atualizados || 0) : 0); total = ad.total;
        etapa(`${a.parte ? a.parte + ': ' : ''}${ad.adicionados} novos na lista (${ad.total} no total)`);
        if (r.fim || !itens.length || (rodada > 0 && !ad.adicionados)) break;   // "mais" sem nada novo: próxima fonte
      }
    }
    if (!achou) etapa((a.parte ? a.parte + ': ' : '') + 'não achei nas lojas/buscas');
  }
  j.falhasIA = falhasIA;
  return { lista: j.lista, total, plano };
}

/* ---------- MOTOR LUNA: o Codex pesquisa na web e devolve a lista em JSON ---------- */
function jsonDe(texto) {
  const t = String(texto || ''); const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null; try { return JSON.parse(t.slice(a, b + 1)); } catch (_) { return null; }
}
async function motorLuna(j, listaExistente) {
  if (lunaHoje() >= limiteLuna()) throw Object.assign(new Error(`a Luna já fez ${lunaHoje()} listas hoje (limite ${limiteLuna()}; muda em Minhas listas)`), { limite: true });
  const nav = dep.nav(), L = dep.listas();
  etapa('Luna (Codex) pesquisando na web');
  const colunas = listaExistente ? listaExistente.colunas : null;
  const prompt = `Monte uma LISTA pesquisando na internet (resultados atuais, Brasil). Pedido: "${j.pedido}". Mora em ${cfg().city || 'São Roque-SP'}.` +
    (colunas ? ` Use exatamente as colunas ${JSON.stringify(colunas)}.` : ' Escolha 3 a 6 colunas úteis (a 1ª identifica o item; lugares: Nome, Nota, Endereço, Telefone; produtos: Produto, Preço, Loja; se o pedido tiver várias partes, inclua a coluna Peça).') +
    ' Com orçamento, respeite-o e sugira uma combinação. Só dados que você viu em páginas reais, com a URL de cada item em "fonte". ' +
    'Responda SÓ com um JSON: {"nome": "...", "colunas": ["..."], "itens": [{"<coluna>": "...", "fonte": "https://..."}], "resumo": "1 ou 2 frases"}';
  const r = await dep.codex({ pergunta: j.pedido, prompt });
  if (!r || !r.ok) throw Object.assign(new Error('a Luna não está disponível agora' + (r && r.aviso ? ': ' + r.aviso : '')), { limite: r && r.motivo === 'limite' });
  contarLuna(); j.modelo = r.modelo || 'Luna';
  const d = jsonDe(r.texto); if (!d || !Array.isArray(d.itens)) throw new Error('a Luna respondeu fora do formato');
  const cols = colunas || (Array.isArray(d.colunas) && d.colunas.length ? d.colunas.map(String).filter(c => !/^(fonte|link|url)$/i.test(c)).slice(0, 7) : ['Nome', 'Descrição']);
  const lista = listaExistente ? (await L.lista_atualizar_iniciar({ lista: listaExistente.id }), listaExistente) : await L.lista_criar({ nome: String(d.nome || j.pedido).slice(0, 80), colunas: cols, tarefa: j.pedido });
  j.lista = lista.id; j.nomeLista = lista.nome || d.nome;
  const ad = d.itens.length ? await L.lista_adicionar({ lista: j.lista, itens: d.itens.slice(0, 60) }) : { adicionados: 0, total: 0 };
  etapa(`Luna achou ${ad.total} itens`);
  // mostra no navegador da NOVA algumas das páginas de onde vieram (com a setinha)
  for (const f of [...new Set(d.itens.map(x => x && x.fonte).filter(u => /^https?:\/\//.test(u || '')))].slice(0, 2)) { try { cancelado(); await nav.navegador_abrir({ url: f }); } catch (_) {} }
  return { lista: j.lista, total: ad.total, resumo: String(d.resumo || '').slice(0, 600) };
}

/* ---------- 5) RESUMO (com orçamento: combinação sugerida) ---------- */
async function resumir(j, res) {
  const L = dep.listas();
  const v = await L.lista_ver({ lista: res.lista });
  const linhas = (v.linhas || []).filter(x => !x.sumiu);
  const p = res.plano;
  if (p && p.orcamento && p.partes && p.partes.length && linhas.length) {
    try {
      const { dados } = await dep.gemini(`Com as opções abaixo, monte a melhor combinação (uma opção por parte) que caiba em R$ ${p.orcamento}. Partes: ${p.partes.map(x => x.parte).join(', ')}.
${linhas.map(x => JSON.stringify(x.valores)).join('\n')}`, { type: 'OBJECT', properties: { combinacao: { type: 'ARRAY', items: { type: 'OBJECT', properties: { parte: S('parte'), produto: S('produto'), preco: { type: 'NUMBER' } } } }, total: { type: 'NUMBER' }, resumo: S('1 ou 2 frases em português') } });
      const tot = (dados.combinacao || []).reduce((s, x) => s + (+x.preco || 0), 0);
      return `${dados.resumo || ''} Combinação sugerida: ${(dados.combinacao || []).map(x => `${x.parte}: ${x.produto}`).join('; ')} — total R$ ${tot.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${tot > p.orcamento ? ' (passou do orçamento)' : ''}.`.trim();
    } catch (_) {}
  }
  return res.resumo || `A lista ${v.nome} ficou com ${linhas.length} ${linhas.length === 1 ? 'item' : 'itens'}.`;
}

/* ---------- o trabalho inteiro ---------- */
async function rodar(j) {
  const nav = dep.nav(), L = dep.listas(), A = dep.atividade();
  const motor = j.motor;
  try { A && A.iniciar({ id: 'lista:' + j.id, titulo: 'Lista: ' + j.pedido.slice(0, 80), origem: 'pesquisa', provedor: motor === 'luna' ? 'codex' : 'gemini', modelo: motor === 'luna' ? 'Luna (Codex)' : 'Gemini grátis', descricao: 'Montando uma lista navegando' }); } catch (_) {}
  try { await nav.navegador_tarefa({ texto: j.pedido }); await nav.navegador_trabalho({ estado: 'inicio', titulo: j.pedido }); } catch (_) {}
  let listaExistente = null;
  if (j.atualizar) { const ls = (await L.lista_listar()).listas; listaExistente = j.atualizar === true ? ls[0] : ls.find(l => l.id === j.atualizar || norm(l.nome).includes(norm(j.atualizar)) || norm(j.atualizar).includes(norm(l.nome))) || null;
    if (!listaExistente) throw new Error('não achei essa lista para atualizar'); }
  let res = null, erroGemini = null;
  try {
    if (motor === 'luna') res = await motorLuna(j, listaExistente);
    else {
      try { res = await motorGemini(j, listaExistente); }
      catch (e) { if (e.cancelada) throw e; erroGemini = e; }
      // automático: o Gemini travou ou não achou nada → a Luna
      if (motor === 'auto' && (erroGemini || !res || !res.total)) {
        etapa('O Gemini não deu conta' + (erroGemini ? ' (' + erroGemini.message.slice(0, 80) + ')' : '') + '; passando para a Luna');
        const velha = j.lista; j.lista = null;   // a lista vazia que o Gemini começou vai para a lixeira da NOVA (dá para restaurar)
        try { if (velha && !listaExistente) { await L.lista_concluir({ lista: velha, completa: false, forcar: true }); await L.lista_apagar({ lista: velha }); } } catch (_) {}
        j.motor = 'luna'; res = await motorLuna(j, listaExistente);
      } else if (erroGemini) throw erroGemini;
    }
    cancelado();
    j.resumo = await resumir(j, res);
    try { await L.lista_concluir({ lista: res.lista, completa: true, forcar: true }); } catch (_) {}
    j.ok = res.total > 0; j.total = res.total;
  } catch (e) {
    j.ok = false; j.erro = e.message;
    try { if (j.lista) await L.lista_concluir({ lista: j.lista, completa: false, forcar: true }); } catch (_) {}
  }
  j.fim = Date.now();
  const motivo = j.ok ? '' : (j.cancelar ? 'Pesquisa cancelada.' : 'Não consegui montar a lista' + (j.erro ? ': ' + j.erro : '.'));
  etapa(j.ok ? `Pronta: ${j.total} itens` : motivo);
  try { await nav.navegador_trabalho({ estado: 'fim', ok: j.ok, lista: j.ok ? j.lista : '', motivo }); } catch (_) {}
  try { A && A.concluir('lista:' + j.id, { ok: j.ok, cancelado: !!j.cancelar, resultado: j.resumo, erro: j.erro }); } catch (_) {}
  historico.unshift(publico(j)); historico.length = Math.min(historico.length, 10);
}
function publico(j) { return j && { id: j.id, pedido: j.pedido, motor: j.motor, modelo: j.modelo, etapa: j.etapa, inicio: j.inicio, fim: j.fim || null, ok: j.fim ? !!j.ok : null, lista: j.lista || null, nome: j.nomeLista || null, total: j.total || 0, resumo: j.resumo || '', erro: j.erro || '' }; }

/* ---------- ferramentas ---------- */
const MOTORES = ['auto', 'gemini', 'luna'], ESCOLHAS = [...MOTORES, 'antigo'];   // antigo = o trabalho pelo Live na NOVA completa
async function pesquisa_lista({ pedido = '', motor, atualizar } = {}) {
  pedido = String(pedido || '').trim(); if (pedido.length < 3) throw new Error('O que a lista deve ter?');
  try { if (require('./security').isLocked()) throw new Error('A NOVA está bloqueada.'); } catch (e) { if (/bloqueada/.test(e.message)) throw e; }
  if (ativo()) return { ocupado: true, ...publico(job), aviso: `Ainda estou montando a lista "${job.pedido.slice(0, 60)}".` };
  const m = MOTORES.includes(motor) ? motor : MOTORES.includes(cfg().listaMotor) ? cfg().listaMotor : 'auto';
  if (atualizar == null && /^\s*(atualiza|atualize|atualizar|refaz|refa[cç]a)\b/i.test(pedido)) atualizar = pedido.replace(/^\s*\S+\s+(a\s+|essa\s+|aquela\s+)?lista\s*(d[aeo]s?\s+)?/i, '').trim() || true;
  job = { id: Date.now().toString(36), pedido: pedido.slice(0, 600), motor: m, atualizar: atualizar || null, inicio: Date.now(), etapa: 'começando' };
  const j = job; rodar(j).catch(e => { j.ok = false; j.erro = e.message; j.fim = j.fim || Date.now(); });
  return { comecou: true, ...publico(j) };
}
async function pesquisa_lista_status() { return { atual: publico(job), rodando: ativo(), historico: historico.slice(0, 5) }; }
async function pesquisa_lista_cancelar() { if (!ativo()) return { cancelado: false }; job.cancelar = true; return { cancelado: true }; }
async function pesquisa_lista_config({ motor, luna_por_dia } = {}) {
  const c = cfg();
  if (motor != null) { if (!ESCOLHAS.includes(motor)) throw new Error('Use auto, gemini, luna ou antigo.'); c.listaMotor = motor; }
  if (luna_por_dia != null) c.listaLunaPorDia = Math.max(0, Math.min(200, parseInt(luna_por_dia, 10) || 0));
  if (motor != null || luna_por_dia != null) salvar();
  return { motor: ESCOLHAS.includes(c.listaMotor) ? c.listaMotor : 'auto', luna_por_dia: limiteLuna(), luna_hoje: lunaHoje(), tem_gemini: !!chaveGemini() };
}

module.exports = {
  TOOLS: { pesquisa_lista, pesquisa_lista_status, pesquisa_lista_cancelar, pesquisa_lista_config },
  _t: { geminiJSON, setDep: o => { dep = { ...dep, ...o }; }, arrumarPlano, fontes, jsonDe, esquemaItens, lerComIA, aguardar: async (ms = 60000) => { const t0 = Date.now(); while (ativo() && Date.now() - t0 < ms) await espera(20); return publico(job); }, zerar: () => { job = null; historico.length = 0; } },
};
