// NOVA — NOVO SISTEMA (modo trabalho): planejar, criar o projeto e construir etapa por etapa.
// 1) Planejamento com o ChatGPT (site, conta do usuário): a NOVA prepara o texto para colar (sistema_prompt_chatgpt) e
//    importa o plano que ele devolver (sistema_importar_plano). Sem API, sem automação. (sistema_planejar, que conversa
//    com o Claude Code, continua existindo, mas a tela não usa mais: gastava o limite do Claude.)
// 2) "Criar o projeto": pasta em Documentos\Projetos com Git (projeto_criar), PLANO.md e CLAUDE.md do projeto, commit local.
// 3) Cada etapa tem tipo, quem constrói, quem revisa, modelo, esforço e portão (montarEtapas). O Claude Code e o Codex
//    alternam: um constrói, o outro revisa. A condução das etapas fica em src/sistema-etapas.js. Nada é publicado.
// O planejamento conversa com o Claude Code OU com o Codex (com = 'claude' | 'codex'), pela assinatura do usuário.
const fs = require('fs');
const os = require('os');
const path = require('path');
const tools = require('./tools');

let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'sistemas-novos.json');
// nomes de modelo que deixaram de valer (o gpt-6.3-astra não existe para a conta do ChatGPT no Codex): planos antigos
// passam a usar o modelo atual daquele nível, sem precisar refazer o plano
const MODELOS_ANTIGOS = { 'gpt-6.3-astra': ['codex', 'topo'] };
function atualizarModelos(j) {
  let m = null;
  for (const s of j.sistemas) for (const e of (s.plano && s.plano.etapas) || []) for (const k of ['modelo', 'modelo_revisao']) {
    const v = MODELOS_ANTIGOS[e[k]]; if (!v) continue; m = m || modelos(); e[k] = m[v[0]][v[1]];
  }
  return j;
}
const ler = () => { try { const j = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); return Array.isArray(j.sistemas) ? atualizarModelos(j) : { sistemas: [] }; } catch (_) { return { sistemas: [] }; } };
const gravar = d => { try { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); fs.writeFileSync(arquivo(), JSON.stringify(d)); } catch (_) {} };
const achar = (d, id) => { const s = d.sistemas.find(x => x.id === id); if (!s) throw new Error('Esse planejamento não existe mais.'); return s; };
let perguntarClaude = a => require('./claude').TOOLS.claude_perguntar(a);
let perguntarCodex = a => require('./codex').TOOLS.codex_perguntar(a);
let dev = () => require('./dev').TOOLS;

const INSTR = `Você é o arquiteto de software que planeja um SISTEMA NOVO junto com o Gustavo (São Roque-SP), que vai construí-lo com a NOVA (assistente dele no Windows) e o Claude Code.
Como conversar:
- Português do Brasil, curto e direto. No máximo 3 perguntas por vez, só as que mudam o plano (para quem é, o problema, o que a 1ª versão precisa ter, onde vai rodar, dados que guarda).
- Se ele não souber responder algo técnico, decida pela opção mais simples e explique em 1 frase.
- Primeira versão PEQUENA. O resto vai para "fora_da_v1".
- Prefira o que é grátis e roda no PC dele (sem serviços pagos, sem chaves no código). Segurança e backup dos dados desde o começo.
- Etapas de construção pequenas, na ordem certa, cada uma testável ("pronto_quando") e com algo que ele consegue testar na tela.
- Quantas etapas o sistema precisar (poucas para um sistema pequeno, muitas para um grande). Tipos: "fundacao" (sempre a 1ª: arquitetura, dados, login, permissões e, se tiver, separação por empresa), "funcionalidade" (uma tela ou fluxo completo), "interface" (acabamento visual, celular). A NOVA acrescenta sozinha no fim a auditoria, a entrega e o lançamento (anúncio).
- "portao": true nas etapas que mexem com segurança, dinheiro, dados de clientes ou visual.
Responda SÓ com JSON:
{"resposta":"o que você diz a ele agora (comentário curto + perguntas, se houver)","pronto":true|false,
 "plano":{"nome":"…","resumo":"2 frases","publico":"…","problema":"…","funcionalidades_v1":["…"],"fora_da_v1":["…"],
 "tecnologias":[{"nome":"…","motivo":"…"}],"arquitetura":"como as partes se ligam, 2-4 frases","telas":["…"],"dados":["o que guarda"],
 "etapas":[{"titulo":"…","descricao":"…","pronto_quando":"…","tipo":"fundacao|funcionalidade|interface","portao":false}],"riscos":["…"],"perguntas":["as que você fez agora"]}}
"pronto" = true só quando o plano já dá para começar a construir sem dúvida importante.`;

function jsonDe(t) { const m = String(t || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('sem JSON'); return JSON.parse(m[0]); }
const arr = (v, n, f = String) => (Array.isArray(v) ? v : []).filter(Boolean).slice(0, n).map(f);
function limparPlano(p, nomeAtual) {
  p = p && typeof p === 'object' ? p : {};
  const t = (v, n) => String(v || '').slice(0, n);
  const etapas = montarEtapas(arr(p.etapas, 40, e => typeof e === 'string' ? { titulo: t(e, 120), descricao: '', pronto_quando: '' } : { ...e, titulo: t(e.titulo, 120), descricao: t(e.descricao, 1200), pronto_quando: t(e.pronto_quando, 400) }).filter(e => e.titulo));
  return {
    nome: t(p.nome || nomeAtual, 60), resumo: t(p.resumo, 500), publico: t(p.publico, 300), problema: t(p.problema, 400),
    funcionalidades_v1: arr(p.funcionalidades_v1, 15, x => t(x, 200)), fora_da_v1: arr(p.fora_da_v1, 15, x => t(x, 200)),
    tecnologias: arr(p.tecnologias, 10, x => typeof x === 'string' ? { nome: t(x, 80), motivo: '' } : { nome: t(x.nome, 80), motivo: t(x.motivo, 200) }).filter(x => x.nome),
    arquitetura: t(p.arquitetura, 800), telas: arr(p.telas, 15, x => t(x, 200)), dados: arr(p.dados, 15, x => t(x, 200)),
    etapas, riscos: arr(p.riscos, 8, x => t(x, 300)), perguntas: arr(p.perguntas, 3, x => t(x, 300)),
  };
}
/* ---------- regras de montagem das etapas (valem para qualquer sistema) ----------
   1ª = fundação · no fim, auditoria → entrega → lançamento · quem constrói alterna · quem constrói nunca revisa a própria etapa
   · modelo e esforço por tipo (editáveis no plano e em Configurações) · portão onde mexe com segurança, dinheiro, visual, publicação */
const TIPOS = ['fundacao', 'funcionalidade', 'interface', 'auditoria', 'entrega', 'lancamento'];
const AGENTES = ['claude', 'codex'];
const outro = a => a === 'claude' ? 'codex' : 'claude';
const MODELOS_PADRAO = { claude: { forte: 'opus', medio: 'sonnet', leve: 'haiku' }, codex: { topo: 'gpt-6.2-astra', forte: 'gpt-6.2-sol', rapido: 'gpt-6.1-terra', leve: 'gpt-6-luna' } };
function modelos() {
  const c = (tools.getConfig().sistemaModelos || {});
  const m = { claude: { ...MODELOS_PADRAO.claude, ...(c.claude || {}) }, codex: { ...MODELOS_PADRAO.codex, ...(c.codex || {}) } };
  for (const ag of ['claude', 'codex']) for (const [k, v] of Object.entries(m[ag])) { const ant = MODELOS_ANTIGOS[v]; if (ant) m[ag][k] = MODELOS_PADRAO[ant[0]][ant[1]]; }
  return m;
}
// [quem constrói, nível do construtor, esforço, nível do revisor, esforço da revisão, portão]
const REGRA = {
  fundacao: ['claude', 'forte', 'high', 'topo', 'high', true], interface: ['codex', 'rapido', 'medium', 'forte', 'medium', true],
  auditoria: ['claude', 'forte', 'high', 'topo', 'high', true], entrega: ['codex', 'forte', 'medium', 'forte', 'medium', true],
  lancamento: ['codex', 'rapido', 'medium', 'forte', 'medium', true], funcionalidade: [null, 'forte', 'medium', 'forte', 'medium', false],
};
const nivel = (agente, n) => { const m = modelos()[agente]; return m[n] || (agente === 'claude' ? m.forte : m.forte); };
const FIXAS = [
  { tipo: 'auditoria', titulo: 'Auditoria geral de segurança e desempenho', descricao: 'Revisar o sistema inteiro: segurança (permissões, dados de cada empresa, entradas do usuário, segredos), desempenho e erros. Corrigir o que for encontrado.', pronto_quando: 'Sem problemas altos ou médios abertos e todos os testes passando.' },
  { tipo: 'entrega', titulo: 'Entrega: testes de ponta a ponta, instalador e notas de versão', descricao: 'Testes que percorrem os fluxos principais do começo ao fim, o jeito de instalar/rodar no PC do usuário e as notas da versão.', pronto_quando: 'O sistema instala/roda do zero seguindo as instruções e os testes de ponta a ponta passam.' },
  { tipo: 'lancamento', titulo: 'Lançamento: anúncio com o sistema funcionando', descricao: 'Roteiro da demonstração (as 3 a 5 funções que mais vendem, passo a passo, com dados inventados) e os textos do anúncio. Só pode mostrar e prometer funções que passaram no teste do usuário.', pronto_quando: 'Roteiro de demonstração e textos prontos, revisados e sem nenhuma promessa que o sistema não cumpra.' },
];
function montarEtapas(lista) {
  const L = (Array.isArray(lista) ? lista : []).filter(e => e && e.titulo).map(e => ({ ...e, tipo: TIPOS.includes(e.tipo) ? e.tipo : 'funcionalidade' }));
  // as três finais são da NOVA: tira as que vieram no meio e põe no fim, na ordem
  let meio = L.filter(e => !['auditoria', 'entrega', 'lancamento'].includes(e.tipo));
  if (!meio.length) return [];   // ainda sem etapas propostas: as finais só entram junto com as do sistema
  if (meio.length && meio[0].tipo !== 'fundacao') { const i = meio.findIndex(e => e.tipo === 'fundacao'); if (i > 0) meio.unshift(meio.splice(i, 1)[0]); else meio[0] = { ...meio[0], tipo: 'fundacao' }; }
  const finais = FIXAS.map(f => L.find(e => e.tipo === f.tipo) || f);
  const todas = [...meio, ...finais];
  let ultimo = null;
  return todas.map((e, i) => {
    const r = REGRA[e.tipo];
    let constroi = AGENTES.includes(e.constroi) ? e.constroi : r[0] || (ultimo ? outro(ultimo) : 'claude');
    if (!AGENTES.includes(e.constroi) && e.tipo === 'funcionalidade' && ultimo === constroi) constroi = outro(constroi);
    ultimo = constroi;
    const revisa = outro(constroi);
    const t = (v, n) => String(v || '').slice(0, n);
    return { n: i + 1, tipo: e.tipo, titulo: t(e.titulo, 120), descricao: t(e.descricao, 1200), pronto_quando: t(e.pronto_quando, 400),
      constroi, modelo: t(e.modelo, 40) || nivel(constroi, r[1]), esforco: ['low', 'medium', 'high', 'xhigh', 'max'].includes(e.esforco) ? e.esforco : r[2],
      revisa, modelo_revisao: t(e.modelo_revisao, 40) || nivel(revisa, revisa === 'codex' ? r[3] : 'forte'), esforco_revisao: ['low', 'medium', 'high', 'xhigh', 'max'].includes(e.esforco_revisao) ? e.esforco_revisao : r[4],
      portao: typeof e.portao === 'boolean' && !['fundacao', 'auditoria', 'entrega', 'lancamento'].includes(e.tipo) ? e.portao : r[5] };
  });
}
// o usuário edita o plano (junta, divide, reordena, troca modelos) antes de começar
async function sistema_plano_editar({ id, etapas } = {}) {
  const d = ler(), s = achar(d, id);
  if (!s.plano) throw new Error('Ainda não há plano para editar.');
  if (!Array.isArray(etapas) || !etapas.length) throw new Error('O plano precisa de etapas.');
  const comecadas = Object.keys((s.obra && s.obra.etapas) || {}).map(Number).filter(n => s.obra.etapas[n].status !== 'aguardando');
  const novas = montarEtapas(etapas);
  for (const n of comecadas) { const a = s.plano.etapas[n - 1], b = novas[n - 1]; if (!b || a.titulo !== b.titulo) throw new Error(`A etapa ${n} já começou: ela não pode sair do lugar. Mude só as etapas que ainda não começaram.`); }
  s.plano.etapas = novas; s.atualizado = new Date().toISOString(); gravar(d);
  return { etapas: novas };
}
function textoConversa(s) { return s.conversa.slice(-16).map(m => `${m.de === 'voce' ? 'GUSTAVO' : 'VOCÊ (arquiteto)'}: ${m.texto}`).join('\n'); }

async function sistema_planejar({ id, nome, ideia, mensagem, com } = {}) {
  const d = ler();
  let s;
  if (id) s = achar(d, id);
  else {
    const i = String(ideia || '').trim(); if (!i) throw new Error('Conte a ideia do sistema.');
    s = { id: 'S' + Date.now().toString(36), criado: new Date().toISOString(), nome: String(nome || '').trim().slice(0, 60), ideia: i.slice(0, 3000), conversa: [], plano: null, pronto: false, etapas_feitas: [], pasta: null };
    d.sistemas.unshift(s); d.sistemas = d.sistemas.slice(0, 20);
  }
  if (s.pasta) throw new Error('Esse sistema já foi criado; o plano está no PLANO.md do projeto.');
  if (AGENTES.includes(com)) s.com = com;
  const comQuem = s.com || 'claude';
  if (mensagem) s.conversa.push({ de: 'voce', texto: String(mensagem).slice(0, 3000), t: Date.now() });
  const pergunta = `${INSTR}\n\nIDEIA INICIAL${s.nome ? ` (nome: ${s.nome})` : ''}: ${s.ideia}\n` +
    (s.plano ? `\nPLANO ATUAL (atualize com o que ele disse):\n${JSON.stringify(s.plano).slice(0, 12000)}\n` : '') +
    (s.conversa.length ? `\nCONVERSA ATÉ AGORA:\n${textoConversa(s)}\n` : '\nComece: dê sua primeira versão do plano e faça as perguntas que mais mudam o resultado.\n');
  const quem = comQuem === 'codex' ? 'O Codex' : 'O Claude';
  let r;
  try { r = comQuem === 'codex' ? await perguntarCodex({ pergunta, modelo: modelos().codex.topo, esforco: 'medium' }) : await perguntarClaude({ pergunta, modelo: modelos().claude.forte }); }
  catch (e) { gravar(d); throw new Error(quem + ' não respondeu: ' + String(e.message || e).slice(0, 200)); }
  let j;
  try { j = jsonDe(r.resposta); } catch (_) { gravar(d); throw new Error(quem + ' respondeu fora do formato; tente de novo.'); }
  s.plano = limparPlano(j.plano || s.plano, s.nome);
  if (!s.nome && s.plano.nome) s.nome = s.plano.nome;
  s.pronto = !!j.pronto;
  const fala = String(j.resposta || '').trim().slice(0, 3000) || 'Atualizei o plano.';
  s.conversa.push({ de: comQuem, texto: fala, t: Date.now() });
  s.atualizado = new Date().toISOString();
  gravar(d);
  return { id: s.id, nome: s.nome, com: comQuem, resposta: fala, pronto: s.pronto, plano: s.plano, conversa: s.conversa, segundos: r.segundos };
}

// ---- planejamento pelo ChatGPT (copiar e colar) ----
const FORMATO_PLANO = `{"nome":"…","resumo":"2 frases","publico":"…","problema":"…","funcionalidades_v1":["…"],"fora_da_v1":["…"],
 "tecnologias":[{"nome":"…","motivo":"…"}],"arquitetura":"como as partes se ligam, 2-4 frases","telas":["…"],"dados":["o que guarda"],
 "etapas":[{"titulo":"…","descricao":"…","pronto_quando":"…"}],"riscos":["…"]}`;
async function sistema_prompt_chatgpt({ id, nome, ideia } = {}) {
  const d = ler();
  let s;
  if (id) s = achar(d, id);
  else {
    const i = String(ideia || '').trim(); if (!i) throw new Error('Conte a ideia do sistema.');
    s = { id: 'S' + Date.now().toString(36), criado: new Date().toISOString(), nome: String(nome || '').trim().slice(0, 60), ideia: i.slice(0, 3000), conversa: [], plano: null, pronto: false, etapas_feitas: [], pasta: null, via: 'chatgpt' };
    d.sistemas.unshift(s); d.sistemas = d.sistemas.slice(0, 20);
  }
  if (s.pasta) throw new Error('Esse sistema já foi criado; o plano está no PLANO.md do projeto.');
  s.atualizado = new Date().toISOString(); gravar(d);
  const texto = `Você é o arquiteto de software que vai planejar comigo um SISTEMA NOVO. Quem vai programar é o Claude Code, no meu PC, etapa por etapa. Não sou programador.
Como conversar:
- Português do Brasil, curto e direto. No máximo 3 perguntas por vez, só as que mudam o plano (para quem é, o problema, o que a 1ª versão precisa ter, onde vai rodar, dados que guarda).
- Se eu não souber algo técnico, decida pela opção mais simples e explique em 1 frase.
- Primeira versão PEQUENA; o resto vai para "fora_da_v1".
- Prefira o que é grátis e roda no PC (sem serviços pagos, sem chaves no código). Segurança e backup dos dados desde o começo.
- Etapas pequenas, na ordem certa, cada uma testável ("pronto_quando"). A etapa 1 é o esqueleto que já roda.

IDEIA${s.nome ? ` (nome: ${s.nome})` : ''}: ${s.ideia}
${s.plano ? `\nPLANO ATUAL (vamos ajustar este):\n${JSON.stringify(s.plano)}\n` : ''}
Comece com a sua primeira versão do plano em texto e as perguntas que mais mudam o resultado. Quando eu disser "pode gerar o plano", responda EXATAMENTE assim:
=== PLANO ===
${FORMATO_PLANO}
=== FIM DO PLANO ===`;
  const san = require('./trabalho-fluxo')._t.sanitizar(texto);
  return { id: s.id, texto: san.texto, removidos: Object.keys(san.achados).length ? san.achados : undefined };
}
async function sistema_importar_plano({ id, texto } = {}) {
  const d = ler(), s = achar(d, id);
  if (s.pasta) throw new Error('Esse sistema já foi criado; o plano está no PLANO.md do projeto.');
  const t = String(texto || '');
  const bloco = (t.match(/=+\s*PLANO\s*=+([\s\S]*?)=+\s*FIM DO PLANO\s*=+/i) || [])[1] || t;
  let j; try { j = jsonDe(bloco.replace(/```(?:json)?/gi, '')); } catch (_) { throw new Error('Não achei o plano no formato certo. Peça ao ChatGPT: "pode gerar o plano" (ele responde entre === PLANO === e === FIM DO PLANO ===).'); }
  const p = limparPlano(j.plano && typeof j.plano === 'object' ? j.plano : j, s.nome);
  if (!p.etapas.length) throw new Error('O plano veio sem etapas de construção. Peça ao ChatGPT para incluir as etapas.');
  s.plano = p; s.pronto = true; if (!s.nome && p.nome) s.nome = p.nome;
  s.conversa.push({ de: 'claude', texto: `Plano importado do ChatGPT: ${p.etapas.length} etapas.`, t: Date.now() });
  s.atualizado = new Date().toISOString(); gravar(d);
  return { id: s.id, nome: s.nome, plano: p, etapas: p.etapas.length };
}

function planoMd(s) {
  const p = s.plano, L = [];
  L.push(`# ${p.nome || s.nome} — Plano`, '', p.resumo || '', '');
  if (p.publico) L.push(`**Para quem:** ${p.publico}`, '');
  if (p.problema) L.push(`**Problema que resolve:** ${p.problema}`, '');
  const sec = (t, l, f = x => `- ${x}`) => { if (l && l.length) L.push(`## ${t}`, '', ...l.map(f), ''); };
  sec('Primeira versão', p.funcionalidades_v1);
  sec('Fica para depois', p.fora_da_v1);
  sec('Tecnologias', p.tecnologias, x => `- **${x.nome}**${x.motivo ? ' — ' + x.motivo : ''}`);
  if (p.arquitetura) L.push('## Arquitetura', '', p.arquitetura, '');
  sec('Telas', p.telas); sec('Dados guardados', p.dados);
  const nomeA = a => a === 'codex' ? 'Codex' : 'Claude Code';
  if (p.etapas.length) { L.push('## Etapas de construção', ''); p.etapas.forEach((e, i) => L.push(`### Etapa ${i + 1} — ${e.titulo}`, '', e.descricao || '', ...(e.pronto_quando ? ['', `**Pronto quando:** ${e.pronto_quando}`] : []), ...(e.constroi ? ['', `_Constrói: ${nomeA(e.constroi)} (${e.modelo}) · revisa: ${nomeA(e.revisa)} (${e.modelo_revisao})${e.portao ? ' · portão: o usuário aprova' : ''}_`] : []), '')); }
  sec('Riscos', p.riscos);
  if (s.prototipo) L.push('## Protótipo aprovado', '', `O visual aprovado está em \`prototipo/index.html\` (versão ${s.prototipo.n}). As telas devem seguir ele.`, '');
  L.push('---', `Planejado pela NOVA em ${new Date().toLocaleDateString('pt-BR')}.`, '');
  return L.join('\n');
}
// as MESMAS regras para os dois agentes: CLAUDE.md (Claude Code) e AGENTS.md (Codex) saem desta função
function regrasMd(s, para) {
  const p = s.plano;
  return [`# ${p.nome || s.nome} — instruções para o ${para}`, '', `${p.resumo || s.ideia}`, '', 'O plano completo está no **PLANO.md** e o histórico das etapas no **PROJETO.md** (caderno do projeto). Leia os dois antes de começar. Construa **uma etapa por vez**, só a etapa pedida.', '',
    '## Regras', '', '- Responda em português do Brasil.', '- Tecnologias do plano: ' + (p.tecnologias.map(t => t.nome).join(', ') || 'as do PLANO.md') + '. Não troque sem perguntar.',
    '- Nada de serviços pagos nem chaves/senhas no código (use .env, que já está no .gitignore).', '- Cada etapa termina com testes automáticos rodando e passando; diga exatamente o que foi validado.',
    '- Não publique (push/deploy) e não apague dados sem autorização. Trabalhe só no ramo da etapa.', '- Não reescreva o que já funciona; mudanças pequenas.',
    '- Dados de teste são sempre inventados; nunca dados reais de clientes.',
    ...(s.prototipo ? ['- O visual aprovado pelo usuário está em **prototipo/index.html** (abra no navegador): siga as telas, a navegação, os textos e o estilo dele. Se precisar mudar algo, diga o motivo.'] : []), '',
    '## Ao terminar uma etapa', '', '- Atualize o **PROJETO.md** (seção da etapa): o que foi feito, decisões, o que ficou pendente.',
    '- Escreva o roteiro de teste manual em `.nova/roteiros/etapa-NN.json` (NN com 2 dígitos): `[{"funcao":"…","como":"passo a passo na tela","esperado":"o que deve acontecer"}]`.',
    '- Mantenha `.nova/previa.json` com o jeito de abrir o sistema para testar: `{"comando":"…","url":"http://localhost:…","zerar":"comando que recria os dados de teste (opcional)"}`.', '',
    '## Como trabalhar', '', 'Uma sessão só, sem subagentes. Ao fim de cada etapa, o outro agente (Claude Code ou Codex) revisa o que você fez, e o usuário testa à mão antes de aprovar.', ''].join('\n');
}
const claudeMd = s => regrasMd(s, 'Claude Code');
function cadernoMd(s) {
  const p = s.plano;
  return [`# ${p.nome || s.nome} — caderno do projeto`, '', 'Memória do projeto entre as etapas: cada agente lê antes de começar e atualiza ao terminar. A NOVA marca cada etapa aprovada.', '',
    '## Decisões', '', '- (as decisões de arquitetura entram aqui)', '', '## Etapas', '', ...p.etapas.map(e => `### Etapa ${e.n || ''} — ${e.titulo}\n\n_ainda não começou_\n`), ''].join('\n');
}
async function sistema_criar({ id, pasta_base } = {}) {
  const d = ler(), s = achar(d, id);
  if (s.pasta) return { pasta: s.pasta, nome: s.nome, ja_existia: true };
  if (!s.plano || !s.plano.etapas.length) throw new Error('Planeje primeiro: o plano ainda não tem etapas.');
  const r = await dev().projeto_criar({ nome: s.nome || s.plano.nome, descricao: s.plano.resumo || s.ideia, ...(pasta_base ? { pasta_base } : {}) });
  const escrever = (nomeArq, txt) => { const f = path.join(r.pasta, nomeArq); if (!fs.existsSync(f)) fs.writeFileSync(f, txt, 'utf8'); };   // nunca sobrescreve
  escrever('PLANO.md', planoMd(s));
  escrever('CLAUDE.md', claudeMd(s));
  escrever('AGENTS.md', regrasMd(s, 'Codex'));
  escrever('PROJETO.md', cadernoMd(s));
  try { fs.mkdirSync(path.join(r.pasta, '.nova', 'roteiros'), { recursive: true }); } catch (_) {}
  if (s.prototipo && fs.existsSync(s.prototipo.arquivo)) try { require('./prototipo').copiarParaProjeto(r.pasta, s.prototipo.arquivo); } catch (_) {}
  try { await dev().git_commit_local({ pasta: r.pasta, mensagem: 'Plano do sistema (feito pela NOVA)' }); } catch (_) {}
  s.pasta = r.pasta; s.nome = r.nome; s.criado_projeto = new Date().toISOString();
  gravar(d);
  return { criado: true, pasta: r.pasta, nome: r.nome, etapas: s.plano.etapas.length };
}
// o que mandar ao construtor para a etapa N
async function sistema_etapa({ id, n } = {}) {
  const d = ler(), s = achar(d, id);
  if (!s.pasta) throw new Error('Crie o projeto primeiro.');
  const i = Math.max(1, Math.min(s.plano.etapas.length, +n || 1)), e = s.plano.etapas[i - 1];
  return { pasta: s.pasta, n: i, titulo: e.titulo,
    tarefa: `Siga o PLANO.md e o CLAUDE.md deste projeto. Construa SÓ a etapa ${i} de ${s.plano.etapas.length}: "${e.titulo}".\n${e.descricao}\n${e.pronto_quando ? 'Pronto quando: ' + e.pronto_quando + '\n' : ''}Escreva os testes desta etapa e rode-os. Não publique nada.`,
    revisao: `Revise a etapa ${i} ("${e.titulo}") deste projeto, conforme o PLANO.md: as alterações atuais (git diff) ou, se já salvas, o último commit.` };
}
async function sistema_etapa_feita({ id, n } = {}) { const d = ler(), s = achar(d, id); if (!s.etapas_feitas.includes(+n)) s.etapas_feitas.push(+n); gravar(d); return { etapas_feitas: s.etapas_feitas }; }
// como o projeto está em relação ao GitHub: ligado ou não, e o que falta enviar
async function sistema_github({ id } = {}) {
  const s = achar(ler(), id);
  if (!s.pasta) throw new Error('Crie o projeto primeiro.');
  return estadoGit(s.pasta);
}
// o mesmo para qualquer projeto (painel do projeto no modo trabalho): só pastas permitidas
async function github_estado({ pasta } = {}) { return estadoGit(require('./tools').checkAllowed(pasta)); }
async function estadoGit(dir) {
  const g = require('./dev').git;
  const s = { pasta: dir };
  const [rem, st, ab] = await Promise.all([g(s.pasta, ['remote', 'get-url', 'origin']), g(s.pasta, ['status', '--porcelain']), g(s.pasta, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])]);
  const remoto = rem.code === 0 ? rem.out.trim() : '';
  const alterados = st.out.split('\n').filter(Boolean).length;
  let a_enviar = null;
  if (ab.code === 0) a_enviar = +ab.out.trim().split(/\s+/)[1] || 0;
  else if (remoto) { const c = await g(s.pasta, ['rev-list', '--count', 'HEAD']); a_enviar = +c.out.trim() || 0; }   // nunca enviado: tudo
  const web = (remoto.match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?$/) || [])[1];
  return { ligado: !!remoto, remoto, link: web ? 'https://github.com/' + web : '', alterados, a_enviar, enviado_alguma_vez: ab.code === 0 };
}
async function sistema_listar() { return { sistemas: ler().sistemas.map(s => ({ id: s.id, nome: s.nome, ideia: s.ideia.slice(0, 160), pronto: s.pronto, pasta: s.pasta, etapas: s.plano ? s.plano.etapas.length : 0, etapas_feitas: s.etapas_feitas || [], atualizado: s.atualizado || s.criado })) }; }
async function sistema_ver({ id } = {}) { const s = achar(ler(), id); return s; }
async function sistema_apagar({ id } = {}) { const d = ler(); const s = achar(d, id); if (s.pasta) throw new Error('Esse já virou projeto: o planejamento fica guardado com ele.'); d.sistemas = d.sistemas.filter(x => x.id !== id); gravar(d); return { apagado: true }; }

module.exports = { ler, gravar, achar, modelos, MODELOS_PADRAO, TOOLS: { sistema_planejar, sistema_plano_editar, sistema_prompt_chatgpt, sistema_importar_plano, sistema_criar, sistema_etapa, sistema_etapa_feita, sistema_github, github_estado, sistema_listar, sistema_ver, sistema_apagar },
  _t: { montarEtapas, regrasMd, cadernoMd, setArquivo: f => { ARQ = f; }, setPerguntarClaude: f => { perguntarClaude = f; }, setPerguntarCodex: f => { perguntarCodex = f; }, setDev: f => { dev = f; }, planoMd, limparPlano } };
