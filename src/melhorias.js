// NOVA — relatório diário de MELHORIAS (nível 1: ela só recomenda; quem muda o código é você, pelo Claude).
// Uma vez por dia (horário configurável) ela olha o próprio dia — erros e ações que falharam, pedidos que o robô não
// conseguiu atender, programas que você usou e o que se repete — e sugere até 3 correções/melhorias e até 2 automações.
// Cada sugestão já vem com o PROMPT pronto para colar no Claude. Ela não mexe em nenhum código.
// IA: Groq/Gemini grátis com as chaves do cofre. O que vai para a IA é um resumo (contagens, nomes de programas e
// erros), sem senhas nem chaves (o registro já guarda tudo limpo).
const fs = require('fs');
const { ajustar: ajustarGroq, limpar: limparGroq } = require('./groq-modelos');
const path = require('path');
const tools = require('./tools');

const cfg = () => tools.getConfig();
const save = () => tools.saveConfig();
const M = () => { const c = cfg(); const m = (c.melhorias && typeof c.melhorias === 'object') ? c.melhorias : (c.melhorias = {});
  if (m.ligado == null) m.ligado = true; if (!m.hora) m.hora = '21:30'; if (m.telegram == null) m.telegram = true;
  if (!Array.isArray(m.relatorios)) m.relatorios = []; if (!Array.isArray(m.recusadas)) m.recusadas = []; return m; };
const pad = n => String(n).padStart(2, '0');
const hoje = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const chave = p => { try { return require('./cofre').chave(p) || ''; } catch (_) { return ''; } };
let hooks = { notify: null, telegram: null };
function setHooks(h) { hooks = { ...hooks, ...h }; }

/* ---------- o dia, em números (sem segredos) ---------- */
function auditoriaDeHoje() {
  const out = { total: 0, porAcao: {}, erros: {} };
  try {
    const dir = require('./audit').dir();
    const d = new Date(), f = path.join(dir, `${d.getFullYear()}-${pad(d.getMonth() + 1)}.jsonl`);
    const dia = hoje();
    for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!l) continue; let r; try { r = JSON.parse(l); } catch (_) { continue; }
      if (hoje(new Date(r.t)) !== dia) continue;
      out.total++; const a = out.porAcao[r.acao] ||= { ok: 0, falhou: 0 }; r.ok ? a.ok++ : a.falhou++;
      if (!r.ok && r.erro) {
        // agrupa pelo tipo de erro (sem o trecho entre aspas, que muda a cada pedido) e guarda exemplos reais
        const tipo = String(r.erro).replace(/"[^"]*"|“[^”]*”/g, '"…"').replace(/Parecidos:.*$/, '').trim().slice(0, 140);
        const k = `${r.acao}: ${tipo}`;
        const e = out.erros[k] ||= { vezes: 0, origem: {}, exemplos: [] };
        e.vezes++; const via = r.via || 'nao_marcada'; e.origem[via] = (e.origem[via] || 0) + 1;
        if (e.exemplos.length < 4) {
          const ex = { args: JSON.stringify(r.args || {}).slice(0, 160), erro: String(r.erro).slice(0, 160) };
          if (r.pedido) ex.frase_dele = r.pedido;
          if (!e.exemplos.some(x => x.args === ex.args)) e.exemplos.push(ex);
        }
      }
    }
  } catch (_) {}
  return out;
}
async function coletar() {
  const t = async (nome, args) => { try { return await tools.runTool(nome, args || {}); } catch (_) { return null; } };
  const aud = auditoriaDeHoje();
  const at = await t('atividade_resumo', {});
  const rot = await t('rotinas_analisar', {});
  const tar = await t('listar_tarefas', { quando: 'hoje', incluir_feitas: true });
  let pedidosRobo = []; try { pedidosRobo = require('./robo').pedidosDoDia(); } catch (_) {}
  const m = M();
  const anteriores = m.relatorios.slice(-10).flatMap(r => r.itens.map(i => i.titulo));
  return {
    data: hoje(),
    acoes_da_nova: { total: aud.total, mais_usadas: Object.entries(aud.porAcao).sort((a, b) => (b[1].ok + b[1].falhou) - (a[1].ok + a[1].falhou)).slice(0, 15).map(([k, v]) => `${k} (${v.ok} ok, ${v.falhou} falhas)`),
      erros: Object.entries(aud.erros).sort((a, b) => b[1].vezes - a[1].vezes).slice(0, 12).map(([k, v]) => ({ erro: k, vezes: v.vezes, de_onde_veio: v.origem, exemplos: v.exemplos })) },
    como_ler_os_erros: MAPA,
    pedidos_pelo_robo_ou_telegram: pedidosRobo.slice(-25),
    uso_do_pc: at ? { inicio: at.inicio, fim: at.fim, minutos_ativos: at.minutos_ativos, programas: (at.programas || []).slice(0, 10), pedidos_a_nova: at.pedidos_a_nova } : null,
    padroes_que_se_repetem: rot && rot.sugestoes ? rot.sugestoes.slice(0, 6).map(s => s.texto || s.titulo || s.descricao || s.id) : [],
    tarefas_de_hoje: tar && tar.tarefas ? { total: tar.tarefas.length, feitas: tar.tarefas.filter(x => x.feita).length } : null,
    ja_sugerido_antes: anteriores, ele_nao_quis: m.recusadas.slice(-20),
  };
}

/* ---------- a IA escreve as sugestões (com o prompt pronto para o Claude) ---------- */
// o que ela precisa saber do próprio código para não errar o diagnóstico
const MAPA = {
  atalho: 'via "atalho" = atalho local de public/index.html (processInput): regex que reconhece frases como "abre …", "pesquisa …", "quanto é …" e chama a ferramenta DIRETO, sem passar pela IA. O texto que ele falou vai inteiro (ou quase) como argumento.',
  ia: 'via "ia" = a IA (Groq em public/nova-groq.js ou Gemini) escolheu a ferramenta e montou os argumentos.',
  nao_marcada: 'sem origem marcada = robô/Telegram (src/robo.js), rotinas automáticas (src/autonomia.js) ou versões antigas.',
  ferramentas: 'as ferramentas do PC ficam em src/tools.js e em src/*.js registradas em src/server.js.',
};

const INSTRUCAO = `Você é a NOVA, assistente do Gustavo no PC (app Electron para Windows; repositório gustamendes22-spec/nova-assistente).
Analise os DADOS DO DIA abaixo e proponha melhorias PARA VOCÊ MESMA. Responda SÓ com JSON neste formato:
{"resumo":"1 a 2 frases sobre o dia","melhorias":[{"tipo":"correcao|melhoria","titulo":"curto","motivo":"o que você viu nos dados que justifica","prompt":"..."}],"automacoes":[{"titulo":"curto","pergunta":"Quer que eu…? (1 frase)","motivo":"o padrão que você viu","prompt":"..."}]}
Regras:
- No máximo 3 melhorias e 2 automações. Pode ser menos (ou nenhuma) se os dados não mostrarem nada que valha.
- Baseie tudo nos dados. Nada genérico ("melhorar a interface"). Correção = algo que falhou (erros); melhoria = algo que ele pediu e você não fez bem; automação = algo repetitivo que ele faz e você poderia fazer sozinha (abrir os mesmos programas toda manhã, mesma pesquisa, etc.).
- Não repita o que está em "ja_sugerido_antes" nem "ele_nao_quis".
- DIAGNÓSTICO ANTES DA SOLUÇÃO (importante): para cada erro, olhe "exemplos" (args e frase_dele) e "de_onde_veio" e pergunte-se: o argumento é mesmo o tipo de coisa que a ferramenta espera (ex.: um NOME de programa para abrir_programa)? Se a frase dele era outro tipo de pedido (pesquisa, pergunta, várias ações juntas) e foi parar inteira numa ferramenta, o defeito está em QUEM CHAMOU (o atalho local ou a escolha da IA), não na ferramenta — e "deixar a ferramenta mais tolerante" pioraria (poderia abrir/fazer a coisa errada). Erros de configuração/internet/limite de cota não são defeito de código.
- No prompt, separe: FATOS (o que os dados mostram, com 1 a 3 exemplos exatos, incluindo a frase dele e a origem), CAUSA PROVÁVEL (como hipótese, citando o arquivo do "como_ler_os_erros" onde olhar) e o RESULTADO ESPERADO (o que deveria ter acontecido com aqueles exemplos). Peça para o Claude CONFIRMAR a causa no código antes de mudar e deixe a solução em aberto se não tiver certeza. Não invente nomes de funções nem de arquivos fora dos citados.
- "prompt" é o texto que o Gustavo vai colar no Claude (o assistente que programa a NOVA). Escreva em português, completo e autossuficiente (até ~1300 caracteres): comece com "No projeto NOVA (gustamendes22-spec/nova-assistente), …", descreva o que foi observado (com os erros/números exatos dos dados), o comportamento desejado e como testar. Termine SEMPRE com: "Não reconstrua nem duplique funções que já existem, não use APIs pagas, rode os testes e me pergunte antes de publicar."
- Em português do Brasil, sem markdown.`;
async function viaIA(dados) {
  const user = 'DADOS DO DIA:\n' + JSON.stringify(dados).slice(0, 12000);
  const kg = chave('groq');
  if (kg) for (const m of require('./groq-modelos').LISTA) {
    try {
      const corpo = { model: m, temperature: .3, max_tokens: 2500, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: INSTRUCAO }, { role: 'user', content: user }] };
      ajustarGroq(corpo, 'medium');
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + kg, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(60000) });
      if (!r.ok) continue;
      const j = await r.json(); return JSON.parse(limparGroq(j.choices[0].message.content));
    } catch (_) {}
  }
  const ke = chave('gemini');
  if (ke) for (const m of ['gemini-3.8-flash', 'gemini-flash-latest']) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': ke, 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: INSTRUCAO }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: .3, maxOutputTokens: 3000, responseMimeType: 'application/json' } }), signal: AbortSignal.timeout(60000) });
      if (!r.ok) continue;
      const j = await r.json(); return JSON.parse(j.candidates[0].content.parts.map(p => p.text || '').join(''));
    } catch (_) {}
  }
  throw new Error(kg || ke ? 'As IAs não responderam agora (limite ou sem internet).' : 'Sem chave do Groq nem do Gemini no cofre.');
}
const FIM = 'Não reconstrua nem duplique funções que já existem, não use APIs pagas, rode os testes e me pergunte antes de publicar.';
function arrumar(j) {
  const s = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const prompt = p => { let t = String(p || '').trim().slice(0, 1600); if (!/^No projeto NOVA/i.test(t)) t = 'No projeto NOVA (gustamendes22-spec/nova-assistente), ' + t; if (!/pergunte antes de publicar/i.test(t)) t += ' ' + FIM; return t; };
  const itens = [];
  for (const x of (Array.isArray(j.melhorias) ? j.melhorias : []).slice(0, 3)) if (x && x.titulo && x.prompt) itens.push({ tipo: x.tipo === 'correcao' ? 'correcao' : 'melhoria', titulo: s(x.titulo, 80), motivo: s(x.motivo, 260), prompt: prompt(x.prompt) });
  for (const x of (Array.isArray(j.automacoes) ? j.automacoes : []).slice(0, 2)) if (x && x.titulo && x.prompt) itens.push({ tipo: 'automacao', titulo: s(x.titulo, 80), pergunta: s(x.pergunta, 160), motivo: s(x.motivo, 260), prompt: prompt(x.prompt) });
  return { resumo: s(j.resumo, 300), itens };
}

/* ---------- gerar, guardar, avisar ---------- */
let gerando = false;
async function melhorias_gerar({ avisar = true } = {}) {
  if (gerando) return { ok: false, erro: 'Já estou analisando.' };
  gerando = true;
  try {
    const dados = await coletar();
    const r = arrumar(await viaIA(dados));
    const rel = { id: 'M' + Date.now().toString(36), data: hoje(), criado: new Date().toISOString(), resumo: r.resumo, visto: false,
      itens: r.itens.map((x, i) => ({ id: 'i' + i, estado: 'novo', ...x })) };
    const m = M(); m.relatorios.push(rel); m.relatorios = m.relatorios.slice(-14); m.ultimaData = hoje(); save();
    if (avisar) await avisarRelatorio(rel);
    return { ok: true, relatorio: rel };
  } finally { gerando = false; }
}
async function avisarRelatorio(rel) {
  const n = rel.itens.length;
  const t = n ? `💡 Fiz o relatório de melhorias de hoje: ${n} sugest${n > 1 ? 'ões' : 'ão'}. Passe o mouse no robô → aba MELHORIAS.` : '💡 Analisei o dia: nada novo para melhorar hoje.';
  try { hooks.notify && hooks.notify('NOVA · melhorias', t); } catch (_) {}
  if (M().telegram && hooks.telegram && n) {
    try {
      await hooks.telegram(`💡 Melhorias da NOVA (${rel.data})\n${rel.resumo || ''}\n\n` + rel.itens.map((x, i) => `${i + 1}. ${x.tipo === 'automacao' ? '🤖 ' + (x.pergunta || x.titulo) : (x.tipo === 'correcao' ? '🔧 ' : '✨ ') + x.titulo}\n   ${x.motivo}`).join('\n') +
        '\n\nOs prompts vêm a seguir (é só copiar e colar no Claude).');
      for (const [i, x] of rel.itens.entries()) await hooks.telegram(`Prompt ${i + 1} · ${x.titulo}\n\n${x.prompt}`);
    } catch (_) {}
  }
}
async function melhorias_ver() {
  const m = M(), rel = m.relatorios[m.relatorios.length - 1] || null;
  return { ligado: m.ligado, hora: m.hora, telegram: m.telegram, gerando, relatorio: rel, novas: rel && !rel.visto ? rel.itens.filter(i => i.estado === 'novo').length : 0 };
}
async function melhorias_marcar({ relatorio, item, estado } = {}) {
  const m = M(), rel = m.relatorios.find(r => r.id === relatorio) || m.relatorios[m.relatorios.length - 1];
  if (!rel) throw new Error('Nenhum relatório.');
  if (estado === 'visto') { rel.visto = true; save(); return { ok: true }; }
  const it = rel.itens.find(i => i.id === item); if (!it) throw new Error('Sugestão não encontrada.');
  if (!['copiado', 'recusado', 'novo'].includes(estado)) throw new Error('Estado inválido.');
  it.estado = estado;
  if (estado === 'recusado') m.recusadas = [...new Set([...m.recusadas, it.titulo])].slice(-60);   // não sugere de novo
  save(); return { ok: true, item: it };
}
async function melhorias_config({ ligado, hora, telegram } = {}) {
  const m = M();
  if (ligado != null) m.ligado = !!ligado;
  if (hora != null) { if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(hora))) throw new Error('Hora no formato HH:MM.'); const [h, mi] = String(hora).split(':'); m.hora = `${pad(+h)}:${mi}`; }
  if (telegram != null) m.telegram = !!telegram;
  save(); return { ligado: m.ligado, hora: m.hora, telegram: m.telegram };
}

/* ---------- agenda: uma vez por dia, no horário escolhido (se o PC estiver ligado; senão, assim que ligar) ---------- */
let timer = null;
function start() {
  stop();
  timer = setInterval(() => {
    const m = M(); if (!m.ligado || m.ultimaData === hoje() || gerando) return;
    const d = new Date(), [h, mi] = m.hora.split(':').map(Number);
    if (d.getHours() * 60 + d.getMinutes() < h * 60 + mi) return;
    try { if (require('./security').isLocked()) return; } catch (_) {}
    melhorias_gerar({}).catch(e => { M().ultimaData = hoje(); save(); try { hooks.notify && hooks.notify('NOVA · melhorias', 'Não consegui fazer o relatório de hoje: ' + e.message); } catch (_) {} });
  }, 60000);
}
function stop() { if (timer) clearInterval(timer); timer = null; }

const TOOLS = { melhorias_gerar, melhorias_ver, melhorias_marcar, melhorias_config };
module.exports = { TOOLS, start, stop, setHooks, _t: { coletar, arrumar, auditoriaDeHoje, INSTRUCAO } };
