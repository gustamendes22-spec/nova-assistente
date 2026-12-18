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
async function geminiJSON(prompt, schema, { sistema = '', imagem = null, tempo = 45000, pensar = 'low', lento = null } = {}) {
  const k = chaveGemini(); if (!k) { const e = new Error('sem chave do Gemini'); e.semChave = true; throw e; }
  const modelos = [...(Array.isArray(cfg().pesquisadorModelos) && cfg().pesquisadorModelos.length ? cfg().pesquisadorModelos : ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'])];   // cópia: a lista pode ganhar uma repetição sem "pensar"
  const parts = [{ text: prompt }]; if (imagem) parts.push({ inlineData: { mimeType: 'image/jpeg', data: String(imagem).replace(/^data:[^,]+,/, '') } });
  let ultimo = null;
  // o grátis aceita poucos pedidos por minuto: no limite, espera e tenta de novo (até 2 vezes) antes de desistir
  for (let tentativa = 0; tentativa < 3; tentativa++) {
  if (tentativa) { const ms = tentativa * 12000; try { avisarEtapa(`Gemini no limite por minuto: esperando ${ms / 1000} s`); } catch (_) {} await dep.espera(ms); }
  ultimo = null;
  for (const m of modelos) {
    let r, j = {};
    try {
      // chave no endereço, como a NOVA completa faz (as chaves novas "AQ." funcionam assim no endpoint nativo)
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${encodeURIComponent(k)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(sistema ? { systemInstruction: { parts: [{ text: sistema }] } } : {}), contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens: 8192, ...(pensar && !semPensar.has(m) ? { thinkingConfig: { thinkingLevel: pensar } } : {}) } }), signal: AbortSignal.timeout(tempo) });
      j = await r.json().catch(() => ({}));
    } catch (e) { ultimo = new Error(e && e.name === 'TimeoutError' ? `o Gemini demorou mais de ${tempo / 1000} s` : 'sem conexão com o Gemini');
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
  const corpo = itens.length ? itens.slice(0, 20).map((x, n) => `[${n}] ${(x.nome ? x.nome + ' · ' : '') + String(x.texto || '').slice(0, 300)}`).join('\n')
    : String(pagina.texto || '').slice(0, 14000);
  const p = `Você está montando a lista "${plano.nome}" (pedido: "${alvo}"). Abaixo, ${itens.length ? 'os itens copiados' : 'o texto'} da página "${pagina.titulo || ''}" (${pagina.url || ''}).
Devolva até ${maximo} itens que REALMENTE atendem ao pedido (descarte anúncios de outra coisa, acessórios quando ele quer o produto, PCs prontos quando ele quer a peça, repetidos)` + (plano.montagens ? ', com preços variados (do mais barato ao mais caro que ainda faça sentido) e sempre com preço' : plano.orcamento ? `, preferindo os que caibam no orçamento de R$ ${plano.orcamento}` : '') + `.
Campos: ${mapa}. Use SÓ o que está escrito; deixe vazio o que não aparecer. Preço como "R$ 1.234,56" (o à vista/PIX, se houver). Nota como "4,8 (382)". i = número do item ([n])${itens.length ? '' : '; use -1'}.

${corpo}`;
  const { dados } = await ia(p, esquemaItens(cols), { sistema: 'Você extrai dados de páginas para a NOVA. Nunca invente.', pensar: 'minimal', tempo: 40000 });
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
async function lunaJSON(j, prompt, schema) {
  const r = await dep.codex({ pergunta: j.pedido, prompt: prompt + '\n\nResponda SÓ com um JSON neste formato (sem texto antes ou depois): ' + exemploDe(schema) });
  if (!r || !r.ok) throw Object.assign(new Error('a Luna não está disponível agora' + (r && r.aviso ? ': ' + r.aviso : '')), { limite: r && r.motivo === 'limite', semLuna: true });
  if (!j.lunaContada) { j.lunaContada = true; contarLuna(); }
  j.modelo = r.modelo || 'Luna';
  const d = jsonDe(r.texto); if (!d) throw new Error('a Luna respondeu fora do formato');
  return { dados: d, modelo: j.modelo };
}
// automático: o Gemini demorou 2 vezes (ou chegou no limite) nesta pesquisa → o resto dela vai para a Luna
const lunaPode = j => j.motor === 'auto' && lunaHoje() < limiteLuna();
const iaDe = j => j.ia === 'luna' ? (prompt, schema) => lunaJSON(j, prompt, schema)
  : (prompt, schema, o) => dep.gemini(prompt, schema, { ...(o || {}), lento: () => { j.lentos = (j.lentos || 0) + 1; return j.lentos >= 2 && lunaPode(j); } })
    .catch(e => { if ((e.lento || e.limite) && lunaPode(j)) { etapa('O Gemini está lento agora; passando o resto para a Luna'); j.ia = 'luna'; return lunaJSON(j, prompt, schema); } throw e; });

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
  const qtd = q ? (+q[1] || NUMS[q[1]] || 1) : 1;
  const o = n.match(/(?:ate|por|de|com|orcamento(?: de)?|maximo)\s*(?:r\$\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d+)(?:,\d+)?\s*(mil|k)?\b/);
  const orc = o ? +o[1].replace(/[.\s]/g, '') * (o[2] ? 1000 : 1) : 0;
  return { qtd: Math.min(5, Math.max(1, qtd)), orcamento: orc >= 500 ? orc : null };
}
function planoDeMontagem(pedido, m) {
  const o = m.orcamento || 5000, alto = o > 6500, baixo = o <= 3200;
  const partes = [['Processador', alto ? 'processador ryzen 7' : 'processador ryzen 5'], ['Placa-mãe', alto ? 'placa mãe am5' : 'placa mãe am4'], ['Memória RAM', alto ? 'memória ddr5 32gb' : 'memória ddr4 16gb'],
    ['SSD', baixo ? 'ssd nvme 500gb' : 'ssd nvme 1tb'], ['Placa de vídeo', alto ? 'placa de vídeo 12gb' : 'placa de vídeo 8gb'], ['Fonte', alto ? 'fonte 750w 80 plus' : 'fonte 600w 80 plus'], ['Gabinete', 'gabinete gamer']].map(([parte, busca]) => ({ parte, busca }));
  return { nome: `${m.qtd} ${m.qtd === 1 ? 'montagem' : 'montagens'} de PC` + (m.orcamento ? ' até ' + reais(m.orcamento).replace(',00', '') : ''), tipo: 'produtos', colunas: ['Item', 'Produto', 'Preço', 'Loja'], chave: 'Item', colParte: '',
    busca: pedido, quantidade: 5, orcamento: m.orcamento, partes, montagens: m.qtd, modelo: 'código' };
}
const wattsDe = t => { const m = norm(t).match(/(\d{3,4})\s?w\b/); return m ? +m[1] : 0; };
const fontePara = t => { t = norm(t); return /4090|4080|7900|5080|5090/.test(t) ? 850 : /4070|7800|7700 ?xt|3080|5070/.test(t) ? 650 : 450; };
function montarPeloCodigo(plano, opcoes) {
  const pega = re => { const k = Object.keys(opcoes).find(p => re.test(norm(p))); return k ? { k, ops: opcoes[k].slice().sort((a, b) => a.preco - b.preco) } : null; };
  const cpu = pega(/process|cpu/), mb = pega(/mae\b|mobo|placa\s*-?\s*mae/), ram = pega(/memoria|\bram\b/), ssd = pega(/ssd|armazen|nvme/), gpu = pega(/video|gpu|grafica/), psu = pega(/fonte|psu/), gab = pega(/gabinete/);
  if (!cpu || !mb || !ram) return [];
  const cands = [];
  for (const c of cpu.ops) {
    const sc = soqueteCPU(c.produto);
    for (const m of mb.ops.filter(m => !sc || !soquetePlaca(m.produto) || soquetePlaca(m.produto) === sc).slice(0, 2)) {
      const sp = soquetePlaca(m.produto) || sc, dm = ddr(m.produto) || (/AM5|LGA1851/.test(sp) ? 'DDR5' : '');
      const r = ram.ops.find(x => !dm || !ddr(x.produto) || ddr(x.produto) === dm); if (!r) continue;
      for (const g of gpu ? gpu.ops : [null]) {
        const p = psu ? (psu.ops.find(x => !wattsDe(x.produto) || wattsDe(x.produto) >= (g ? fontePara(g.produto) : 400)) || null) : null;
        if (psu && !p) continue;
        const esc = [{ parte: cpu.k, ...c }, { parte: mb.k, ...m }, { parte: ram.k, ...r }, ...(ssd ? [{ parte: ssd.k, ...ssd.ops[0] }] : []), ...(g ? [{ parte: gpu.k, ...g }] : []), ...(p ? [{ parte: psu.k, ...p }] : []), ...(gab ? [{ parte: gab.k, ...gab.ops[0] }] : [])];
        const av = problemasDaMontagem(esc, plano.orcamento); if (av.problemas.length) continue;
        cands.push({ esc, total: av.total, compat: av.compat, desempenho: c.preco + 1.6 * (g ? g.preco : 0), chave: c.produto + '|' + (g ? g.produto : '') });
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
  const ops = [];
  for (const x of itens || []) {
    const v = L.itemDaPagina(['Produto', 'Preço', 'Loja'], 'Produto', { nome: x.nome, texto: x.texto, link: x.link });
    const n = norm(v.Produto), pr = preco(v['Preço']);
    if (!v.Produto || !(pr > 0) || pr > fatia || !r[1].test(n) || r[2].test(n) || ops.some(o => norm(o.produto) === n)) continue;
    const lj = v.Loja === 'não achou' || !v.Loja ? require('./listas')._t.lojaDoLink(x.link) : /^kabum!?$/i.test(v.Loja) ? 'KaBuM!' : v.Loja;
    ops.push({ produto: String(v.Produto).slice(0, 160), preco: pr, loja: lj, fonte: x.link || '' });
  }
  ops.sort((a, b) => a.preco - b.preco);
  if (ops.length <= 6) return ops;
  return [0, 1, 2, 3, 4, 5].map(k => ops[Math.round(k * (ops.length - 1) / 5)]);   // do mais barato ao mais caro
}
const fmtFaixa = v => reais(v[0].preco) + ' a ' + reais(v[v.length - 1].preco);

/* ---------- O TRABALHO: navegar (código, à vista) → ler (IA) → montar (IA + conferência do código) ---------- */
async function coletar(j, plano, a, alvoRaw, quais) {   // abre as fontes da busca até juntar itens suficientes (sem gastar IA)
  const nav = dep.nav(), itens = [], vistos = new Set(); let primeira = null;
  for (const url of quais || fontes(plano.tipo, a.busca)) {
    if (itens.length >= alvoRaw) break; cancelado();
    etapa((a.parte ? a.parte + ': ' : '') + 'pesquisando ' + a.busca);
    let pagina; try { pagina = await nav.navegador_abrir({ url }); } catch (e) { etapa('Não abriu ' + url.split('/')[2] + ': ' + e.message.slice(0, 80)); continue; }
    if (!primeira) primeira = pagina;
    for (let rodada = 0; rodada < 3 && itens.length < alvoRaw; rodada++) {
      cancelado();
      let r = { itens: [] }; try { r = await nav.navegador_extrair_itens({ mais: rodada > 0, maximo: 30 }); } catch (_) {}
      let novos = 0;
      for (const x of r.itens || []) { const k = x.link || norm(x.texto).slice(0, 80); if (!k || vistos.has(k)) continue; vistos.add(k); itens.push({ ...x, link: x.link || r.url || url }); novos++; }
      if (!novos || r.fim || !(r.itens || []).length) break;
    }
  }
  return { itens: itens.slice(0, 30), pagina: primeira || {} };
}
async function lerGrupo(j, plano, a, grupo, maximo) {   // a IA passa os itens para as colunas; se falhar, as regras do código
  const alvo = a.busca + (plano.orcamento ? ` (orçamento total R$ ${plano.orcamento})` : '');
  try {
    const cols = plano.montagens ? ['Produto', 'Preço', 'Loja'] : plano.colunas.filter(c => c !== plano.colParte);
    // nunca fica parada: passou de 70 s, as regras do código preenchem
    return await comLimite(lerComIA({ ...plano, colunas: cols, montagens: plano.montagens }, alvo, grupo.itens.length ? { url: grupo.pagina.url, titulo: grupo.pagina.titulo } : { ...grupo.pagina, texto: grupo.pagina.texto_inteiro || grupo.pagina.texto }, grupo.itens, maximo, iaDe(j)),
      j.ia === 'luna' ? 180000 : 70000, 'a leitura demorou demais');
  } catch (e) {
    if (e.limite || e.semChave || e.semLuna) throw e;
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
const nav0 = () => dep.nav();
async function motor(j, listaExistente) {
  const L = dep.listas(), ia = iaDe(j);
  const pm = !listaExistente && pedidoDeMontagem(j.pedido);
  let plano;
  if (pm) { plano = planoDeMontagem(j.pedido, pm); etapa(`Montagem: ${pm.qtd} ${pm.qtd === 1 ? 'configuração' : 'configurações'}` + (pm.orcamento ? ` até ${reais(pm.orcamento)}` : '') + ' — uma busca por peça'); }
  else {
    etapa(j.ia === 'luna' ? 'Luna (Codex) planejando a pesquisa' : 'Planejando a pesquisa');
    const { dados: pl, modelo } = await ia(promptPlano(j.pedido, listaExistente), PLANO, { sistema: 'Você planeja pesquisas da NOVA. Responda só no formato pedido.', pensar: 'low' });
    plano = { ...arrumarPlano(pl, j.pedido, listaExistente), modelo };
  }
  j.modelo = j.modelo || plano.modelo; j.plano = plano; cancelado();
  const lista = listaExistente ? (await L.lista_atualizar_iniciar({ lista: listaExistente.id }), listaExistente)
    : await L.lista_criar({ nome: plano.nome, colunas: plano.colunas, tarefa: j.pedido, ...(plano.chave ? { chave: plano.chave } : {}) });
  j.lista = lista.id; j.nomeLista = lista.nome || plano.nome;
  const alvos = plano.partes.length ? plano.partes : [{ parte: '', busca: plano.busca }];
  const porParte = plano.montagens ? 5 : plano.quantidade;
  let total = 0; const opcoes = {};
  const alvoRaw = plano.montagens ? 14 : Math.max(6, porParte * 2);
  // RÁPIDO: a 1ª busca de todas as partes ao mesmo tempo (abas invisíveis); a janela à vista mostra a primeira, com a setinha
  const prontos = new Map();
  if (j.rapido && alvos.length > 1 && nav0().navegador_coletar_varios) {
    const urls = alvos.map(a => fontes(plano.tipo, a.busca)[0]);
    const vista = nav0().navegador_abrir({ url: urls[0] }).then(() => nav0().navegador_extrair_itens({ maximo: 6 })).catch(() => {});
    let res = []; try { res = (await nav0().navegador_coletar_varios({ urls, maximo: 30, paralelo: 4 })).resultados || []; } catch (e) { etapa('Busca em paralelo falhou (' + e.message.slice(0, 60) + '); seguindo uma por vez'); }
    await vista;
    alvos.forEach((a, k) => { const r = res[k]; if (r && r.itens && r.itens.length) prontos.set(a, { itens: r.itens.map(x => ({ ...x, link: x.link || r.url })), pagina: { url: r.url, titulo: r.titulo } }); });
    etapa(`Buscas prontas: ${prontos.size} de ${alvos.length}`);
  }
  for (const a of alvos) {
    cancelado();
    // a que não veio na busca em paralelo: tenta as outras lojas, uma por vez (à vista)
    const grupo = prontos.get(a) || await coletar(j, plano, a, alvoRaw, prontos.size ? fontes(plano.tipo, a.busca).slice(1) : undefined);
    if (!grupo.itens.length && !grupo.pagina.texto) { etapa((a.parte ? a.parte + ': ' : '') + 'não achei nas lojas/buscas'); continue; }
    etapa((a.parte ? a.parte + ': ' : '') + 'lendo ' + (grupo.itens.length ? grupo.itens.length + ' resultados' : 'a página'));
    if (plano.montagens) {   // peças: o código separa sozinho (rápido); a IA só se ele não achar o bastante
      const v0 = opcoesPeloCodigo(a.parte, grupo.itens, plano.orcamento);
      if (v0.length >= 2) { opcoes[a.parte] = v0; etapa(`${a.parte}: ${v0.length} opções (de ${fmtFaixa(v0)})`); continue; }
    }
    let linhas = await lerGrupo(j, plano, a, grupo, porParte);
    if (plano.montagens) {   // guarda as opções desta peça para montar no fim
      const v = linhas.map(o => { if (o.texto) { const L2 = require('./listas')._t.itemDaPagina(['Produto', 'Preço', 'Loja'], 'Produto', o); return { produto: L2.Produto, preco: preco(L2['Preço']), loja: L2.Loja === 'não achou' ? '' : L2.Loja, fonte: o.link || '' }; }
        return { produto: o.Produto || '', preco: preco(o['Preço']), loja: o.Loja || '', fonte: o.fonte || '' }; }).filter(o => o.produto);
      if (v.length) opcoes[a.parte] = v;
      etapa(`${a.parte}: ${v.length} opções`);
      continue;
    }
    if (!linhas.length) continue;
    if (a.parte && plano.colParte) linhas = linhas.map(o => ({ ...o, [plano.colParte]: a.parte }));
    const ad = await L.lista_adicionar({ lista: j.lista, itens: linhas });
    total = ad.total; etapa(`${a.parte ? a.parte + ': ' : ''}${ad.adicionados} novos na lista (${ad.total} no total)`);
  }
  if (plano.montagens) {
    if (Object.keys(opcoes).length < 3) throw new Error('não achei peças suficientes para montar');
    etapa('Montando as configurações');
    let ms = montarPeloCodigo(plano, opcoes);   // o código combina (instantâneo, sempre dentro das regras); a IA só se ele não achar
    if (!ms.length) ms = await montar(j, plano, opcoes);
    const boas = ms.filter(m => !m.problemas.length);
    if (!boas.length) throw new Error('nenhuma montagem ficou dentro das regras: ' + (ms[0] ? ms[0].problemas.join('; ') : 'sem resposta'));
    const itens = [];
    boas.forEach((m, k) => {
      for (const x of m.esc) itens.push({ Item: `${k + 1} · ${x.parte}`, Produto: x.produto, 'Preço': x.preco > 0 ? reais(x.preco) : '', Loja: x.loja || '', fonte: x.fonte || '' });
      itens.push({ Item: `${k + 1} · TOTAL`, Produto: m.nome + (m.compat ? ' — ' + m.compat : ''), 'Preço': reais(m.total), Loja: '', fonte: '' });
    });
    const ad = await L.lista_adicionar({ lista: j.lista, itens });
    total = ad.total; j.montagens = boas;
    if (boas.length < plano.montagens) etapa(`Fiz ${boas.length} de ${plano.montagens} montagens (as outras não ficaram dentro das regras)`);
  }
  return { lista: j.lista, total, plano };
}

/* ---------- 5) RESUMO (com orçamento: combinação sugerida) ---------- */
async function resumir(j, res) {
  const L = dep.listas();
  const v = await L.lista_ver({ lista: res.lista });
  const linhas = (v.linhas || []).filter(x => !x.sumiu);
  const p = res.plano;
  if (j.montagens && j.montagens.length) return j.montagens.map((m, k) => `Montagem ${k + 1}${/^montagem/i.test(m.nome) ? '' : ' — ' + m.nome} (${reais(m.total)}${m.compat ? ', ' + m.compat : ''}): ${m.esc.map(x => x.produto.split(/\s+/).slice(0, 5).join(' ')).join(' + ')}.`).join(' ') + (p && p.orcamento ? ` Todas até ${reais(p.orcamento)}.` : '');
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
  const escolha = j.motor;
  j.ia = escolha === 'luna' ? 'luna' : 'gemini';
  try { A && A.iniciar({ id: 'lista:' + j.id, titulo: 'Lista: ' + j.pedido.slice(0, 80), origem: 'pesquisa', provedor: j.ia === 'luna' ? 'codex' : 'gemini', modelo: j.ia === 'luna' ? 'Luna (Codex)' : 'Gemini grátis', descricao: 'Montando uma lista navegando' }); } catch (_) {}
  j.rapido = (cfg().listaModo || 'rapido') !== 'acompanhar';
  try { await nav.navegador_tarefa({ texto: j.pedido }); await nav.navegador_trabalho({ estado: 'inicio', titulo: j.pedido, rapido: j.rapido }); } catch (_) {}
  let listaExistente = null;
  if (j.atualizar) { const ls = (await L.lista_listar()).listas; listaExistente = j.atualizar === true ? ls[0] : ls.find(l => l.id === j.atualizar || norm(l.nome).includes(norm(j.atualizar)) || norm(j.atualizar).includes(norm(l.nome))) || null;
    if (!listaExistente) throw new Error('não achei essa lista para atualizar'); }
  let res = null, erroGemini = null;
  try {
    if (j.ia === 'luna') { if (lunaHoje() >= limiteLuna()) throw Object.assign(new Error(`a Luna já fez ${lunaHoje()} listas hoje (limite ${limiteLuna()}; muda em Minhas listas)`), { limite: true }); res = await motor(j, listaExistente); }
    else {
      try { res = await motor(j, listaExistente); }
      catch (e) { if (e.cancelada) throw e; erroGemini = e; }
      // automático: o Gemini travou ou não achou nada → a Luna (com a mesma navegação à vista)
      if (escolha === 'auto' && (erroGemini || !res || !res.total)) {
        if (lunaHoje() >= limiteLuna()) throw erroGemini || new Error('não achei nada e a Luna já está no limite de hoje');
        etapa('O Gemini não deu conta' + (erroGemini ? ' (' + erroGemini.message.slice(0, 80) + ')' : '') + '; passando para a Luna');
        const velha = j.lista; j.lista = null;   // a lista vazia que o Gemini começou vai para a lixeira da NOVA (dá para restaurar)
        try { if (velha && !listaExistente) { await L.lista_concluir({ lista: velha, completa: false, forcar: true }); await L.lista_apagar({ lista: velha }); } } catch (_) {}
        j.motor = 'luna'; j.ia = 'luna'; j.modelo = null; j.montagens = null; res = await motor(j, listaExistente);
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
async function pesquisa_lista_config({ motor, luna_por_dia, modo } = {}) {
  const c = cfg();
  if (modo != null) { if (!['rapido', 'acompanhar'].includes(modo)) throw new Error('Use rapido ou acompanhar.'); c.listaModo = modo; }
  if (motor != null) { if (!ESCOLHAS.includes(motor)) throw new Error('Use auto, gemini, luna ou antigo.'); c.listaMotor = motor; }
  if (luna_por_dia != null) c.listaLunaPorDia = Math.max(0, Math.min(200, parseInt(luna_por_dia, 10) || 0));
  if (motor != null || luna_por_dia != null || modo != null) salvar();
  return { modo: c.listaModo === 'acompanhar' ? 'acompanhar' : 'rapido', motor: ESCOLHAS.includes(c.listaMotor) ? c.listaMotor : 'auto', luna_por_dia: limiteLuna(), luna_hoje: lunaHoje(), tem_gemini: !!chaveGemini() };
}

module.exports = {
  TOOLS: { pesquisa_lista, pesquisa_lista_status, pesquisa_lista_cancelar, pesquisa_lista_config },
  _t: { pedidoDeMontagem, planoDeMontagem, montarPeloCodigo, comLimite, geminiJSON, opcoesPeloCodigo, preco, problemasDaMontagem, soqueteCPU, soquetePlaca, exemploDe, setDep: o => { dep = { ...dep, ...o }; }, arrumarPlano, fontes, jsonDe, esquemaItens, lerComIA, aguardar: async (ms = 60000) => { const t0 = Date.now(); while (ativo() && Date.now() - t0 < ms) await espera(20); return publico(job); }, zerar: () => { job = null; historico.length = 0; } },
};
