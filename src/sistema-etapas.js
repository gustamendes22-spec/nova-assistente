// NOVA — CONSTRUÇÃO DE UM SISTEMA, ETAPA POR ETAPA (modo trabalho)
// O plano vem de src/sistema-novo.js (cada etapa já diz quem constrói, quem revisa, modelo, esforço e portão).
// Ciclo de uma etapa:
//   ramo próprio (etapa-NN-…) → o construtor trabalha → commit → testes automáticos → o OUTRO agente revisa (só leitura)
//   → até 2 rodadas de correção → roteiro de teste manual + pré-visualização → o usuário testa cada função
//   → "deu problema" volta para correção → o usuário aprova → a NOVA junta o ramo ao principal (só no PC) e anota no caderno.
// Nada é enviado ao GitHub nem publicado: isso continua sendo pedido à parte, com autorização.
// Os agentes usam a assinatura do usuário (Claude Code e Codex CLI), nunca chave de API.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const tools = require('./tools');
const SN = () => require('./sistema-novo');
const devM = () => require('./dev');

const MAX_RODADAS = 2;
const ESTADOS = { aguardando: 'aguardando', construindo: 'construindo', testando: 'rodando os testes', revisando: 'em revisão', corrigindo: 'corrigindo',
  teste_manual: 'esperando o seu teste', aprovada: 'aprovada', travada: 'precisa de você', interrompida: 'interrompida', cancelada: 'cancelada' };
const RODANDO = ['construindo', 'testando', 'revisando', 'corrigindo'];
const rodando = new Map();   // id do sistema → { n, cancelar }
const nomeAgente = a => a === 'codex' ? 'Codex' : 'Claude Code';
const pad = n => String(n).padStart(2, '0');
const slug = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'etapa';
const ramoDe = (e) => e.ramo || `etapa-${pad(e.n)}-${slug(e.titulo)}`;

/* ---------- executores (trocáveis nos testes) ---------- */
let exec = {
  // devolve { ok, texto, erro, limite }
  async construir(agente, { pasta, tarefa, modelo, esforco, ramo, imagens }) {
    if (agente === 'codex') return require('./codex').codex_construir({ pasta, tarefa, modelo, esforco, ramo, imagens });
    const C = require('./claude');
    const r = await C.TOOLS.claude_programar({ pasta, tarefa, modelo, esforco, origem: 'sistema' });
    for (;;) {   // o Claude Code roda em segundo plano: espera terminar
      await new Promise(ok => setTimeout(ok, 2000));
      const j = C.jobDe(r.id); if (!j) return { ok: false, erro: 'A tarefa do Claude sumiu.' };
      if (j.status === 'rodando') { const at = rodandoDe(pasta); if (at) at.agora = j.ultimaAcao; continue; }
      return { ok: j.status === 'concluido', texto: j.resposta_completa || j.resumo || '', erro: j.erro, limite: /limite de uso/i.test(j.erro || ''), job: r.id };
    }
  },
  async revisar(agente, { pasta, pedido, modelo, esforco }) {
    try {
      const r = agente === 'codex' ? await require('./codex').TOOLS.codex_revisar({ pasta, pedido, modelo, esforco }) : await require('./claude').TOOLS.claude_revisar({ pasta, pedido, modelo, esforco });
      return { ok: true, texto: r.texto, aviso_modelo: r.aviso_modelo };
    } catch (e) { return { ok: false, erro: e.message, limite: !!e.limite || /limite de uso/i.test(e.message) }; }
  },
  async testar(pasta) {
    try { const r = await devM().TOOLS.projeto_testar({ pasta }); return { ok: !!r.ok, resumo: r.resumo, saida: String((r.saida || '') + '\n' + (r.erros || '')).slice(-6000) }; }
    catch (e) { return { ok: false, semTestes: /Não identifiquei como rodar/i.test(e.message), resumo: e.message, saida: '' }; }
  },
  // cancela a tarefa DESTE projeto (outro agente pode estar trabalhando em outra pasta)
  async cancelar(agente, pasta) {
    try {
      const M = require(agente === 'codex' ? './codex' : './claude'), j = pasta && M._t.jobs.find(x => x.status === 'rodando' && !x.soLeitura && String(x.pasta).toLowerCase() === String(pasta).toLowerCase());
      if (pasta && !j) return;
      if (agente === 'codex') await M.TOOLS.codex_cancelar(j ? { id: j.id } : {}); else await M.TOOLS.claude_cancelar(j ? { id: j.id } : {});
    } catch (_) {}
  },
  avisar(texto, { celular } = {}) {
    try { tools.pushEvent('sistema', texto, {}); } catch (_) {}
    if (celular && tools.getConfig().sistemaAvisarCelular) { try { require('./celular-push').avisar('📅 ' + texto).catch(() => {}); } catch (_) {} }
  },
};
const aoPararLista = [];   // quem quer saber quando uma etapa para (a Oficina avisa no Telegram)
function rodandoDe(pasta) { for (const v of rodando.values()) if (v.pasta === pasta) return v; return null; }

/* ---------- Git (só local) ---------- */
const g = (dir, args, t) => devM().git(dir, args, t);
async function ramoAtual(dir) { const r = await g(dir, ['rev-parse', '--abbrev-ref', 'HEAD']); return r.code === 0 ? r.out.trim() : ''; }
async function limpo(dir) { const r = await g(dir, ['status', '--porcelain']); return r.code === 0 && !r.out.trim(); }
async function commitar(dir, msg) {
  await g(dir, ['add', '-A']);
  const r = await g(dir, ['commit', '-m', msg]);
  return r.code === 0;
}

/* ---------- estado guardado no plano do sistema ---------- */
function carregar(id) { const d = SN().ler(); const s = SN().achar(d, id); s.obra ||= { etapas: {} }; return { d, s }; }
function salvarEtapa(id, n, mudar) {
  const { d, s } = carregar(id);
  const e = (s.obra.etapas[n] ||= { status: 'aguardando', log: [] });
  mudar(e, s); e.atualizada = new Date().toISOString();
  SN().gravar(d);
  return e;
}
function log(id, n, texto) { salvarEtapa(id, n, e => { e.log.push({ t: Date.now(), texto: String(texto).slice(0, 600) }); if (e.log.length > 80) e.log.splice(0, e.log.length - 80); }); }
const estado = (id, n, status, extra = {}) => salvarEtapa(id, n, e => { e.status = status; Object.assign(e, extra); });

/* ---------- o que cada agente recebe ---------- */
const CONTRATO = n => `Ao terminar: (1) rode os testes automáticos e deixe-os passando; (2) atualize a seção da etapa ${n} no PROJETO.md (o que foi feito, decisões, pendências); ` +
  `(3) escreva o roteiro de teste manual em .nova/roteiros/etapa-${pad(n)}.json, no formato [{"funcao":"…","como":"passo a passo na tela","esperado":"o que deve acontecer"}], uma entrada por função que esta etapa entregou; ` +
  `(4) mantenha .nova/previa.json com {"comando":"como abrir o sistema para testar","url":"http://localhost:… (se for web)","zerar":"comando que recria os dados de teste (opcional)"}. ` +
  `Dados de teste sempre inventados. Não publique nada (sem push, sem deploy). No final, uma linha "RESUMO:" com o que foi feito.`;
/* Mudança num sistema que já existe (Oficina, src/oficina.js): não há PLANO.md nem caderno; o pedido, o plano e o visual
   aprovado vão no texto, e os arquivos de trabalho da NOVA ficam em .nova (fora do Git). */
const arqRoteiro = (s, e) => s.mudanca ? `.nova/roteiros/${String(s.id).replace(/[^\w-]/g, '')}-${pad(e.n)}.json` : `.nova/roteiros/etapa-${pad(e.n)}.json`;
function contextoMudanca(s, e) {
  const m = s.mudanca, L = s.plano.etapas;
  return `Este sistema JÁ EXISTE e está em uso. Leia antes as instruções do projeto (CLAUDE.md, AGENTS.md, README) e o código que vai mudar, e siga o jeito dele.
O QUE O USUÁRIO PEDIU: ${m.pedido}
${s.plano.resumo ? 'O QUE FOI COMBINADO: ' + s.plano.resumo + '\n' : ''}${L.length > 1 ? `ETAPAS: ${L.map(x => `${x.n}) ${x.titulo}`).join('; ')}.\n` : ''}${m.prototipo ? `VISUAL APROVADO: abra ${m.prototipo}. Nele, data-novo marca o que entra e data-antigo o que sai; o resto é a tela de hoje. O resultado precisa ficar igual.\n` : ''}ETAPA ${e.n} de ${L.length}: "${e.titulo}". ${e.descricao || ''}
${e.pronto_quando ? 'Pronto quando: ' + e.pronto_quando : ''}`;
}
const CONTRATO_MUDANCA = (s, e) => `Mude só o necessário para esta etapa; não reescreva o que funciona, não troque bibliotecas e não apague dados. Ao terminar: (1) crie ou ajuste os testes da parte nova, no padrão do projeto, e rode TODOS os testes; ` +
  `(2) escreva o roteiro de teste manual em ${arqRoteiro(s, e)}, no formato [{"funcao":"…","como":"passo a passo na tela","esperado":"o que deve acontecer"}]: a parte nova e, por último, uma entrada conferindo que o que já existia perto dela continua funcionando; ` +
  `(3) se .nova/previa.json não existir, crie com {"comando":"como abrir o sistema para testar neste PC","url":"http://localhost:…"}. A pasta .nova é da NOVA e fica fora do Git: não a coloque em commit. ` +
  `Dados de teste sempre inventados. Não publique nada (sem push, sem deploy). No final, uma linha "RESUMO:" dizendo em português simples o que mudou.`;
function tarefaConstruir(s, e) {
  const total = s.plano.etapas.length;
  if (s.mudanca) return `${contextoMudanca(s, e)}\nVocê está no ramo ${ramoDe(e)}; trabalhe só nele. ${CONTRATO_MUDANCA(s, e)}`;
  if (e.tipo === 'lancamento') {
    const funcs = funcoesAprovadas(s);
    return `Siga o PLANO.md, o PROJETO.md e as regras (CLAUDE.md/AGENTS.md). Esta é a etapa ${e.n} de ${total}: "${e.titulo}". NÃO mexa no código do sistema.
Crie a pasta lancamento/ com: (a) roteiro-demonstracao.md — as 3 a 5 funções que mais vendem, cada uma com a sequência exata de cliques para gravar a tela, usando os dados inventados; (b) textos.md — título, texto curto (até 300 caracteres), texto longo, 3 posts (Instagram/WhatsApp), descrição para Mercado Livre ou site e a lista de funcionalidades.
SÓ pode mostrar e prometer estas funções, que o usuário já testou e aprovou: ${funcs.length ? funcs.map(f => '"' + f + '"').join(', ') : '(nenhuma registrada: use só o que está nos roteiros aprovados em .nova/roteiros)'}.
Nada de depoimentos, avaliações ou números inventados. ${CONTRATO(e.n)}`;
  }
  return `Siga o PLANO.md, o PROJETO.md e as regras do projeto (CLAUDE.md/AGENTS.md). Construa SÓ a etapa ${e.n} de ${total}: "${e.titulo}" (tipo: ${e.tipo}).
${e.descricao || ''}
${e.pronto_quando ? 'Pronto quando: ' + e.pronto_quando : ''}
Você está no ramo ${ramoDe(e)}; trabalhe só nele. ${CONTRATO(e.n)}`;
}
function tarefaCorrigir(s, e, motivo) {
  return `Correção da etapa ${e.n} ("${e.titulo}") deste projeto, no ramo ${ramoDe(e)}. Corrija SÓ o que está abaixo, sem reescrever o que funciona:
${String(motivo).slice(0, 20000)}
Depois rode os testes e atualize o roteiro em ${arqRoteiro(s, e)} se alguma função mudou. Uma linha "RESUMO:" no final.`;
}
function pedidoRevisao(s, e, extra = '') {
  return `Você é o REVISOR da etapa ${e.n} ("${e.titulo}", tipo ${e.tipo}) deste projeto, construída por outro agente (${nomeAgente(e.constroi)}). Não altere nada.
${s.mudanca ? contextoMudanca(s, e) + '\nLeia as mudanças da etapa' : 'Leia o PLANO.md, o PROJETO.md e as mudanças da etapa'}: rode git diff ${(s.obra && s.obra.principal) || 'main'}...HEAD e git log ${(s.obra && s.obra.principal) || 'main'}..HEAD.
Confira: a etapa cumpre o que foi pedido${e.pronto_quando ? ' ("' + e.pronto_quando + '")' : ''}; segurança (permissões, separação dos dados por empresa se houver, entradas do usuário, segredos no código); testes cobrindo o que foi feito; o roteiro ${arqRoteiro(s, e)} existe e bate com o que foi feito${s.mudanca ? '; nada do que já funcionava foi quebrado e não há mudança fora do pedido' : ''}.
${s.combinado ? `Compare também com o que foi combinado, item por item (só o que cabe nesta etapa):\n${s.combinado}\n` : ''}${e.tipo === 'lancamento' ? 'No lançamento: confira que os textos e o roteiro de demonstração só mostram funções aprovadas, sem depoimentos, avaliações ou números inventados.\n' : ''}${extra}
Responda EXATAMENTE neste formato:
=== REVISÃO ===
CONCLUSÃO: APROVADO ou CORRIGIR
- [ALTO|MÉDIO|BAIXO] arquivo: problema → como corrigir
=== FIM ===`;
}
function lerRevisao(t) {
  const b = (String(t || '').match(/=+\s*REVIS[AÃ]O\s*=+([\s\S]*?)(=+\s*FIM\s*=+|$)/i) || [])[1];
  if (!b) return null;
  const itens = [...b.matchAll(/^\s*[-*]\s*\[(ALTO|M[EÉ]DIO|BAIXO)\]\s*(.+)$/gim)].map(m => ({ gravidade: m[1].toUpperCase().replace('É', 'E'), texto: m[2].trim().slice(0, 500) }));
  const corrigir = /CONCLUS[AÃ]O:\s*CORRIGIR/i.test(b) && itens.some(i => i.gravidade !== 'BAIXO');
  return { aprovado: !corrigir, itens, texto: b.trim().slice(0, 8000) };
}
function funcoesAprovadas(s) {
  const out = [];
  for (const [n, e] of Object.entries((s.obra && s.obra.etapas) || {})) if (e.status === 'aprovada') for (const r of e.roteiro || []) if (r.resultado === 'ok') out.push(r.funcao);
  return out.slice(0, 40);
}
function lerJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } }
function roteiroDe(s, e) {
  const j = lerJson(path.join(s.pasta, arqRoteiro(s, e)));
  const lista = (Array.isArray(j) ? j : []).filter(x => x && x.funcao).slice(0, 40).map(x => ({ funcao: String(x.funcao).slice(0, 160), como: String(x.como || '').slice(0, 800), esperado: String(x.esperado || '').slice(0, 400), resultado: null, nota: '' }));
  return lista.length ? lista : [{ funcao: e.titulo, como: 'Abra o sistema e confira o que esta etapa entregou.', esperado: e.pronto_quando || 'Funciona como o plano descreve.', resultado: null, nota: '' }];
}

/* ---------- conduzir uma etapa (em segundo plano) ---------- */
async function construirComTroca(id, e, s, tarefa, rotulo) {
  // anexos do pedido (Oficina): o que são vai no texto; as imagens também vão direto para o Codex
  if (s.combinado) tarefa += '\n\n' + s.combinado + '\nConstrua exatamente o que está combinado acima, só na parte desta etapa. O que está em FORA DESTA VERSÃO não é para fazer.';   // a planta decidida na Oficina
  if (s.anexos) tarefa += '\n\n' + s.anexos.texto;
  const imagens = s.anexos ? (s.anexos.imagens || []).map(n => path.join(s.pasta, n)).filter(f => fs.existsSync(f)) : undefined;
  let agente = e.constroi, modelo = e.modelo;
  let r = await exec.construir(agente, { pasta: s.pasta, tarefa, modelo, esforco: e.esforco, ramo: ramoDe(e), imagens });
  if (!r.ok && r.limite && tools.getConfig().sistemaTrocarPorLimite !== false) {
    const novo = agente === 'claude' ? 'codex' : 'claude';
    log(id, e.n, `${nomeAgente(agente)} bateu no limite de uso. A ${rotulo} passou para o ${nomeAgente(novo)}.`);
    exec.avisar(`${nomeAgente(agente)} bateu no limite; continuei a etapa ${e.n} com o ${nomeAgente(novo)}.`);
    agente = novo; modelo = SN().modelos()[novo].forte;
    salvarEtapa(id, e.n, x => { x.trocou = { de: e.constroi, para: novo }; });
    r = await exec.construir(agente, { pasta: s.pasta, tarefa, modelo, esforco: e.esforco, ramo: ramoDe(e), imagens });
  }
  return { ...r, agente };
}
// teste que nem rodou porque FALTA UM PROGRAMA no PC (npm, python…): não é defeito do código, não adianta o agente corrigir
const PROGRAMAS = [
  [/^(npm|npx|node|pnpm|yarn)$/i, 'Node.js', 'winget install OpenJS.NodeJS.LTS'],
  [/^(python3?|py|pip3?|pytest)$/i, 'Python', 'winget install Python.Python.3.12'],
  [/^dotnet$/i, '.NET SDK', 'winget install Microsoft.DotNet.SDK.8'],
  [/^git$/i, 'Git', 'winget install Git.Git'],
];
function faltaPrograma(texto) {
  const t = String(texto || '');
  // Windows em português (com ou sem os acentos quebrados), em inglês, e Linux/macOS
  const m = t.match(/['"‘’]?([\w.-]+)['"‘’]?\s+n\S{0,3}o\s+\S{0,3}\s*reconhecido como um comando/i) || t.match(/['"‘’]([\w.-]+)['"‘’]\s+is not recognized as/i)
    || t.match(/(?:^|\s)([\w.-]+): (?:command )?not found/i) || t.match(/spawn ([\w.-]+) ENOENT/i);
  if (!m) return null;
  const cmd = m[1].replace(/\.(exe|cmd|bat)$/i, '');
  const p = PROGRAMAS.find(([re]) => re.test(cmd));
  return { comando: cmd, programa: p ? p[1] : cmd, instalar: p ? p[2] : null };
}
const msgFalta = f => `Falta instalar o ${f.programa} neste PC: o comando "${f.comando}" não existe, então os testes nem rodaram (não é erro do código).${f.instalar ? ` Instale no PowerShell com: ${f.instalar}.` : ''} Depois feche e abra a NOVA e clique em "Testar de novo".`;
async function conduzir(id, n, { corrigir, soTestar } = {}) {
  let { s } = carregar(id);
  const e = s.plano.etapas[n - 1];
  const ctrl = { n, pasta: s.pasta, agora: '', cancelado: false };
  rodando.set(id, ctrl);
  const parar = (status, extra, aviso) => { estado(id, n, status, extra); if (aviso) exec.avisar(aviso, { celular: true }); };
  try {
    // correção pedida ou "Testar de novo": continua a contagem de rodadas (não recomeça do zero)
    const rodadaIni = corrigir || soTestar ? (s.obra.etapas[n].rodada || 0) : 0;
    // a correção falhou duas vezes (ou ele já pediu a segunda): quem planejou assume, se estiver ligado e houver um mais forte
    const comReforco = () => !!e.reforco && tools.getConfig().oficinaReforco !== false && (rodada >= MAX_RODADAS || (s.obra.etapas[n].pedidas || 0) >= (e.reforco_em || 2));
    let motivo = corrigir || null, rodada = rodadaIni, revisorAgente = e.revisa, pular = !!soTestar;
    for (;;) {
     if (pular) { pular = false; log(id, n, 'Testando de novo, sem refazer o código.'); } else {
      // 1) construir ou corrigir
      const forte = motivo && comReforco(), quem = forte ? { ...e, constroi: e.reforco.agente, modelo: e.reforco.modelo, esforco: e.reforco.esforco } : e;
      estado(id, n, motivo ? 'corrigindo' : 'construindo', { rodada, reforcou: forte ? e.reforco.motor : null });
      log(id, n, forte ? `Como a correção já falhou, um dos mais fortes assumiu (${quem.modelo}).` : motivo ? `${nomeAgente(e.constroi)} corrigindo (rodada ${rodada}).` : `${nomeAgente(e.constroi)} construindo com ${e.modelo}.`);
      const r = await construirComTroca(id, quem, s, motivo ? tarefaCorrigir(s, e, motivo) : tarefaConstruir(s, e), motivo ? 'correção' : 'construção');
      if (ctrl.cancelado) return parar('cancelada', {}, null);
      if (r.aviso_modelo) log(id, n, r.aviso_modelo);
      if (!r.ok) return parar('travada', { motivo: r.erro || 'O agente não terminou.' }, `A etapa ${n} do ${s.nome} parou: ${String(r.erro || '').slice(0, 140)}`);
      if (r.agente !== quem.constroi) revisorAgente = r.agente === 'claude' ? 'codex' : 'claude';
      await commitar(s.pasta, `Etapa ${n}: ${e.titulo}${motivo ? ` (correção ${rodada})` : ''} — feito pelo ${nomeAgente(r.agente)}`);
     }
      // 2) testes automáticos
      estado(id, n, 'testando');
      const t = await exec.testar(s.pasta);
      const falta = !t.ok && faltaPrograma(`${t.resumo}\n${t.saida}`);
      if (falta) { const msg = msgFalta(falta); log(id, n, msg); salvarEtapa(id, n, x => { x.testes = { ok: false, resumo: `Não rodaram: falta o ${falta.programa}` }; });
        return parar('travada', { motivo: msg, falta_programa: falta.programa }, `A etapa ${n} do ${s.nome} parou: falta instalar o ${falta.programa} no PC.`); }
      log(id, n, 'Testes: ' + (t.resumo || (t.ok ? 'passaram' : 'falharam')));
      salvarEtapa(id, n, x => { x.testes = { ok: t.ok, resumo: t.resumo, sem_testes: !!t.semTestes }; });
      if (ctrl.cancelado) return parar('cancelada', {}, null);
      if (!t.ok && !t.semTestes) {
        if (rodada >= MAX_RODADAS) return parar('travada', { motivo: 'Os testes continuam falhando depois de ' + MAX_RODADAS + ' correções: ' + t.resumo }, `A etapa ${n} do ${s.nome} precisa de você: os testes não passam.`);
        rodada++; motivo = `Os testes automáticos falharam: ${t.resumo}\n${t.saida}`; continue;
      }
      // 3) revisão cruzada (só leitura)
      estado(id, n, 'revisando');
      log(id, n, `${nomeAgente(revisorAgente)} revisando com ${revisorAgente === e.revisa ? e.modelo_revisao : SN().modelos()[revisorAgente].forte}.`);
      s = carregar(id).s;
      const rv = await exec.revisar(revisorAgente, { pasta: s.pasta, pedido: pedidoRevisao(s, e, t.semTestes ? 'ATENÇÃO: o projeto ainda não tem testes automáticos que a NOVA consiga rodar; aponte isso como [MÉDIO] se a etapa deveria ter testes.' : ''), modelo: revisorAgente === e.revisa ? e.modelo_revisao : SN().modelos()[revisorAgente].forte, esforco: e.esforco_revisao });
      if (ctrl.cancelado) return parar('cancelada', {}, null);
      if (rv.aviso_modelo) log(id, n, rv.aviso_modelo);
      if (!rv.ok) return parar('travada', { motivo: 'A revisão não aconteceu: ' + rv.erro }, `A revisão da etapa ${n} do ${s.nome} não aconteceu: ${String(rv.erro || '').slice(0, 120)}`);
      const lida = lerRevisao(rv.texto);
      if (!lida) return parar('travada', { motivo: 'O revisor respondeu fora do formato.', revisao: { texto: String(rv.texto).slice(0, 8000) } }, null);
      salvarEtapa(id, n, x => { x.revisao = { aprovado: lida.aprovado, itens: lida.itens, por: revisorAgente, t: Date.now() }; });
      log(id, n, lida.aprovado ? 'Revisão: aprovado' + (lida.itens.length ? ` (${lida.itens.length} observação(ões) leve(s))` : '') : `Revisão: ${lida.itens.length} ponto(s) para corrigir.`);
      salvarEtapa(id, n, x => { x.rodada = rodada; });
      if (!lida.aprovado) {
        if (rodada >= MAX_RODADAS) return parar('travada', { motivo: `O revisor ainda pede correções depois de ${MAX_RODADAS} rodadas. Você decide: aprovar mesmo assim, pedir outra correção ou cancelar.`, discordancia: true }, `A etapa ${n} do ${s.nome} precisa da sua decisão (construtor e revisor não chegaram a acordo).`);
        rodada++; motivo = 'O revisor pediu estas correções:\n' + lida.itens.filter(i => i.gravidade !== 'BAIXO').map(i => `- [${i.gravidade}] ${i.texto}`).join('\n'); continue;
      }
      break;
    }
    // 4) roteiro de teste manual + pré-visualização
    s = carregar(id).s;
    const novo = roteiroDe(s, e), antigo = (s.obra.etapas[n] && s.obra.etapas[n].roteiro) || [];
    // depois de uma correção pedida por você, só o que mudou volta para teste: o que já estava "ok" e não mudou continua ok
    const roteiro = novo.map(r => { const a = antigo.find(x => x.funcao === r.funcao); return a && a.resultado === 'ok' && corrigir && !(corrigir.includes(r.funcao)) ? { ...r, resultado: 'ok' } : r; });
    const previa = lerJson(path.join(s.pasta, '.nova', 'previa.json'));
    parar('teste_manual', { roteiro, previa: previa && previa.comando ? { comando: String(previa.comando).slice(0, 300), url: String(previa.url || '').slice(0, 200), zerar: String(previa.zerar || '').slice(0, 300) } : null, motivo: null, discordancia: false },
      tools.getConfig().sistemaSeguirSozinho && !s.oficina ? null : `A etapa ${n} do ${s.nome} está pronta para você testar (${roteiro.filter(r => r.resultado !== 'ok').length} função(ões) no roteiro).`);
  } catch (err) {
    parar('travada', { motivo: 'Erro na NOVA: ' + err.message }, null);
  } finally { rodando.delete(id); for (const f of aoPararLista) try { f(id, n, (carregar(id).s.obra.etapas[n] || {}).status); } catch (_) {} }
  // "Seguir sozinho": testes automáticos e revisão passaram → aprova sem o seu teste e começa a próxima etapa
  // (nunca nos pedidos do modo trabalho novo: ali cada etapa espera o seu teste)
  try { if (tools.getConfig().sistemaSeguirSozinho && !carregar(id).s.oficina && (carregar(id).s.obra.etapas[n] || {}).status === 'teste_manual') await seguirSozinho(id, n); } catch (_) {}
}
const FINAIS = ['auditoria', 'entrega', 'lancamento'];
async function seguirSozinho(id, n) {
  const { s } = carregar(id);
  try {
    await sistema_etapa_aprovar({ id, n, mesmo_assim: true });
    log(id, n, 'Aprovada sozinha: testes automáticos e revisão passaram (seguir sozinho ligado, sem o seu teste).');
  } catch (e) { log(id, n, 'Não consegui aprovar sozinha: ' + e.message); exec.avisar(`A etapa ${n} do ${s.nome} precisa de você: ${e.message}`.slice(0, 200), { celular: true }); return; }
  const d = carregar(id).s, prox = d.plano.etapas.find(e => (d.obra.etapas[e.n] || {}).status !== 'aprovada');
  if (!prox) { exec.avisar(`O ${s.nome} terminou: todas as etapas aprovadas.`, { celular: true }); return; }
  // para antes das etapas finais (auditoria, entrega e lançamento): essas você começa quando quiser
  if (FINAIS.includes(prox.tipo)) { exec.avisar(`O ${s.nome} construiu todas as funções (seguindo sozinho). As etapas finais (auditoria, entrega e lançamento) esperam você.`, { celular: true }); return; }
  try { await sistema_etapa_iniciar({ id, n: prox.n }); } catch (e) { log(id, prox.n, 'Não consegui começar sozinha: ' + e.message); exec.avisar(`Não consegui começar a etapa ${prox.n} do ${s.nome}: ${e.message}`.slice(0, 200), { celular: true }); }
}

/* ---------- ferramentas ---------- */
async function sistema_etapa_iniciar({ id, n, so_testar } = {}) {
  const { s } = carregar(id);
  if (!s.pasta) throw new Error('Crie o projeto primeiro (aprove o plano).');
  if (rodando.has(id)) throw new Error('Já tem uma etapa deste sistema em andamento.');
  const etapas = s.plano.etapas;
  n = +n || (etapas.find(e => (s.obra.etapas[e.n] || {}).status !== 'aprovada') || {}).n;
  const e = etapas[n - 1]; if (!e) throw new Error('Essa etapa não existe no plano.');
  const ant = etapas.slice(0, n - 1).find(x => (s.obra.etapas[x.n] || {}).status !== 'aprovada');
  if (ant) throw new Error(`Antes, a etapa ${ant.n} ("${ant.titulo}") precisa ser aprovada.`);
  const st = (s.obra.etapas[n] || {}).status;
  if (st === 'aprovada') throw new Error('Essa etapa já foi aprovada.');
  if (st === 'teste_manual') throw new Error('Essa etapa está esperando o seu teste. Marque o roteiro ou peça a correção.');
  // ramo da etapa, a partir do principal (sem mexer em nada que não esteja salvo)
  const dir = s.pasta, ramo = ramoDe(e);
  const atual = await ramoAtual(dir);
  if (atual !== ramo) {
    if (!(await limpo(dir))) throw new Error('O projeto tem alterações não salvas fora de uma etapa. Salve (commit) ou desfaça antes de começar.');
    const principal = s.obra.principal || atual || 'main';
    const existe = (await g(dir, ['rev-parse', '--verify', '--quiet', ramo])).code === 0;
    const r = existe ? await g(dir, ['checkout', ramo]) : await g(dir, ['checkout', '-b', ramo, principal]);
    if (r.code !== 0) throw new Error('Não consegui criar o ramo da etapa: ' + (r.err || r.out || '').slice(0, 200));
    const { d, s: s2 } = carregar(id); s2.obra.principal = principal; SN().gravar(d);
  }
  // "Testar de novo": a etapa travou porque faltava um programa (ou você corrigiu algo à mão) e o código já está salvo no ramo
  if (so_testar) {
    if (st !== 'travada') throw new Error('"Testar de novo" é só para uma etapa que travou.');
    estado(id, n, 'testando', { motivo: null, falta_programa: null, discordancia: false });
    conduzir(id, n, { soTestar: true });
    return { iniciada: n, titulo: e.titulo, ramo, so_testar: true, aviso: 'Rodando os testes de novo, sem refazer o código.' };
  }
  estado(id, n, 'construindo', { ramo, inicio: new Date().toISOString(), rodada: 0, roteiro: [], revisao: null, motivo: null, falta_programa: null, discordancia: false });
  conduzir(id, n);   // segue em segundo plano
  return { iniciada: n, titulo: e.titulo, ramo, constroi: nomeAgente(e.constroi), modelo: e.modelo, revisa: nomeAgente(e.revisa), aviso: 'A etapa está em andamento em segundo plano. Eu aviso quando estiver pronta para você testar.' };
}
async function sistema_roteiro_marcar({ id, n, i, resultado, nota } = {}) {
  if (!['ok', 'problema', null].includes(resultado ?? null)) throw new Error('Resultado inválido.');
  const e = salvarEtapa(id, +n, x => {
    if (x.status !== 'teste_manual') throw new Error('Essa etapa não está esperando teste.');
    const r = (x.roteiro || [])[+i]; if (!r) throw new Error('Item do roteiro não encontrado.');
    r.resultado = resultado ?? null; r.nota = String(nota || '').slice(0, 1000);
  });
  return { roteiro: e.roteiro };
}
async function sistema_etapa_corrigir({ id, n, nota } = {}) {
  const { s } = carregar(id); n = +n;
  const x = s.obra.etapas[n] || {};
  if (rodando.has(id)) throw new Error('Já tem uma etapa em andamento.');
  if (!['teste_manual', 'travada', 'interrompida'].includes(x.status)) throw new Error('Essa etapa não está esperando correção.');
  const probl = (x.roteiro || []).filter(r => r.resultado === 'problema');
  const motivo = [probl.length ? 'O usuário testou à mão e encontrou problema em:\n' + probl.map(r => `- ${r.funcao}: ${r.nota || 'não funcionou como esperado'} (esperado: ${r.esperado})`).join('\n') : '', nota ? 'Pedido do usuário: ' + String(nota).slice(0, 2000) : ''].filter(Boolean).join('\n\n');
  if (!motivo) throw new Error('Marque no roteiro o que deu problema (com uma nota) ou escreva o que corrigir.');
  const e = s.plano.etapas[n - 1];
  if (await ramoAtual(s.pasta) !== ramoDe(e)) await g(s.pasta, ['checkout', ramoDe(e)]);
  estado(id, n, 'corrigindo', { rodada: 1, motivo: null, pedidas: (x.pedidas || 0) + 1 });
  conduzir(id, n, { corrigir: motivo });
  return { corrigindo: n, itens: probl.length, aviso: 'Mandei para correção; depois o revisor confere e o roteiro volta só com o que mudou.' };
}
async function sistema_etapa_aprovar({ id, n, mesmo_assim = false } = {}) {
  const { s } = carregar(id); n = +n;
  const x = s.obra.etapas[n] || {}, e = s.plano.etapas[n - 1];
  if (rodando.has(id)) throw new Error('Espere a etapa terminar.');
  if (x.status === 'travada' && x.discordancia && !mesmo_assim) throw new Error('Construtor e revisor não chegaram a acordo. Para aprovar assim mesmo, confirme ("aprovar mesmo assim").');
  if (x.status !== 'teste_manual' && !(x.status === 'travada' && x.discordancia && mesmo_assim)) throw new Error('Essa etapa ainda não está pronta para aprovar.');
  const falta = (x.roteiro || []).filter(r => r.resultado !== 'ok');
  if (falta.length && !mesmo_assim) throw new Error(`Faltam ${falta.length} função(ões) do roteiro: teste e marque "funcionou" (ou aprove mesmo assim).`);
  const dir = s.pasta, ramo = ramoDe(e), principal = s.obra.principal || 'main';
  if (!(await limpo(dir))) await commitar(dir, `Etapa ${n}: ajustes finais`);
  // caderno: a NOVA marca a etapa como aprovada (no ramo, antes de juntar)
  try {
    const f = path.join(dir, 'PROJETO.md');
    const linha = `\n> Etapa ${n} aprovada pelo usuário em ${new Date().toLocaleString('pt-BR')}${falta.length ? ` (aprovada com ${falta.length} item(ns) do roteiro sem confirmar)` : ''}. Construída pelo ${nomeAgente((x.trocou && x.trocou.para) || e.constroi)}, ${x.revisao_pulada ? 'última revisão pulada pelo usuário' : 'revisada pelo ' + nomeAgente(x.revisao && x.revisao.por || e.revisa)}.\n`;
    if (!s.mudanca || fs.existsSync(f)) fs.appendFileSync(f, linha);   // projeto que já existia: não ganha um caderno novo
    await commitar(dir, `Caderno: etapa ${n} aprovada`);
  } catch (_) {}
  const c = await g(dir, ['checkout', principal]);
  if (c.code !== 0) throw new Error('Não consegui voltar ao ramo principal: ' + (c.err || c.out || '').slice(0, 200));
  const m = await g(dir, ['merge', '--no-ff', ramo, '-m', `Etapa ${n}: ${e.titulo} (aprovada)`]);
  if (m.code !== 0) { await g(dir, ['merge', '--abort']); await g(dir, ['checkout', ramo]); throw new Error('A junção ao ramo principal deu conflito; nada foi alterado. Detalhe: ' + (m.err || m.out || '').slice(0, 200)); }
  estado(id, n, 'aprovada', { aprovada_em: new Date().toISOString(), aprovada_com_pendencias: falta.length || undefined });
  const prox = s.plano.etapas[n];
  exec.avisar(prox ? `Etapa ${n} do ${s.nome} aprovada. Próxima: ${prox.titulo}.` : `${s.nome}: todas as etapas aprovadas!`);
  return { aprovada: n, proxima: prox ? { n: prox.n, titulo: prox.titulo } : null, concluido: !prox };
}
// "Já revisei / pular": vai direto para o SEU teste com o código que já está salvo no ramo (sem gastar outra revisão)
async function sistema_etapa_pular_revisao({ id, n } = {}) {
  if (rodando.has(id)) throw new Error('Essa etapa está rodando agora; cancele antes ou espere terminar.');
  const { s } = carregar(id);
  n = Math.floor(+n || 0);
  const e = s.plano && s.plano.etapas[n - 1]; if (!e) throw new Error('Essa etapa não existe.');
  const x = s.obra.etapas[n] || {};
  if (!['travada', 'interrompida'].includes(x.status)) throw new Error('Só dá para pular a revisão de uma etapa que parou (precisa de você ou interrompida).');
  if (x.falta_programa) throw new Error(`Antes, instale o ${x.falta_programa} e use "Testar de novo": os testes nem rodaram.`);
  if (!x.ramo) throw new Error('Essa etapa ainda não foi construída.');
  const roteiro = roteiroDe(s, e);
  const previa = lerJson(path.join(s.pasta, '.nova', 'previa.json'));
  log(id, n, 'Você pulou a revisão e foi direto para o seu teste.');
  estado(id, n, 'teste_manual', { roteiro, previa: previa && previa.comando ? { comando: String(previa.comando).slice(0, 300), url: String(previa.url || '').slice(0, 200), zerar: String(previa.zerar || '').slice(0, 300) } : null, motivo: null, discordancia: false, revisao_pulada: true });
  return { pronta_para_testar: n, titulo: e.titulo, funcoes: roteiro.length, aviso: roteiro.length ? `Pronto: ${roteiro.length} função(ões) no roteiro para você testar.` : 'Pronto, mas o agente não deixou roteiro de teste para esta etapa: teste o que achar importante e aprove.' };
}
async function sistema_etapa_cancelar({ id } = {}) {
  const ctrl = rodando.get(id); if (!ctrl) throw new Error('Nenhuma etapa deste sistema em andamento.');
  ctrl.cancelado = true;
  const { s } = carregar(id); const e = s.plano.etapas[ctrl.n - 1];
  for (const a of new Set([e.constroi, e.revisa])) await exec.cancelar(a, s.pasta);
  return { cancelando: ctrl.n };
}
// depois de reiniciar a NOVA, o que estava rodando fica "interrompida" (dá para retomar)
function aoIniciar() {
  try { const d = SN().ler(); let mudou = false; for (const s of d.sistemas) for (const x of Object.values((s.obra && s.obra.etapas) || {})) if (RODANDO.includes(x.status)) { x.status = 'interrompida'; mudou = true; } if (mudou) SN().gravar(d); } catch (_) {}
}
async function sistema_painel({ id } = {}) {
  const { s } = carregar(id);
  const ctrl = rodando.get(id);
  const etapas = (s.plano ? s.plano.etapas : []).map(e => { const x = s.obra.etapas[e.n] || {}; return { ...e, status: x.status || 'aguardando', status_texto: ESTADOS[x.status || 'aguardando'], ramo: x.ramo, rodada: x.rodada, testes: x.testes, revisao: x.revisao, roteiro: x.roteiro, previa: x.previa, motivo: x.motivo, discordancia: x.discordancia, falta_programa: x.falta_programa || null, trocou: x.trocou, log: (x.log || []).slice(-12) }; });
  const atual = etapas.find(e => e.status !== 'aprovada');
  const ab = s.pasta ? descobrirPrevia(s.pasta) : null;
  return { abrir: ab ? { de: ab.de, comando: ab.comando || null, arquivo: ab.arquivo || null } : null, previa_rodando: previas.has(id),
    id: s.id, nome: s.nome, pasta: s.pasta, com: s.com || 'claude', pronto: s.pronto, plano: s.plano, conversa: s.conversa, etapas, atual: atual ? atual.n : null,
    rodando: ctrl ? { n: ctrl.n, agora: ctrl.agora } : null, aprovadas: etapas.filter(e => e.status === 'aprovada').length, total: etapas.length, previa_aberta: previas.has(id), prototipo: s.prototipo ? { n: s.prototipo.n, agente: s.prototipo.agente } : null };
}

/* ---------- pré-visualização (abrir o sistema para testar) ---------- */
const previas = new Map();   // id → processo
/* Como abrir o sistema para VER como ele está. Ordem: o que a etapa informou (.nova/previa.json) → um iniciar.bat
   (ou start/abrir) → "npm start" do package.json → um index.html solto. Só lê arquivos da pasta do projeto. */
const URL_LOCAL = /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{2,5})?(?:\/[\w\-./]*)?/i;
function lerTexto(f, max = 200000) { try { const st = fs.statSync(f); if (!st.isFile() || st.size > max) return ''; return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } }
function urlNoProjeto(pasta, extras = []) {
  const cands = [...extras, 'package.json', 'README.md', 'PROJETO.md', 'server.js', 'app.js', 'index.js', 'src/servidor.js', 'src/server.js', 'src/app.js', 'src/index.js', 'src/config.js', '.env.example'];
  for (const c of cands) { const m = lerTexto(path.join(pasta, c)).match(URL_LOCAL); if (m) return m[0].replace(/[.)]+$/, ''); }
  return '';
}
function descobrirPrevia(pasta) {
  if (!pasta) return null;
  const pj = lerJson(path.join(pasta, '.nova', 'previa.json'));
  if (pj && pj.comando) return { comando: String(pj.comando).slice(0, 300), url: String(pj.url || '').slice(0, 200), zerar: String(pj.zerar || '').slice(0, 300), de: '.nova/previa.json' };
  for (const b of ['iniciar.bat', 'iniciar.cmd', 'start.bat', 'abrir.bat', 'iniciar.sh']) {
    const f = path.join(pasta, b); const txt = lerTexto(f); if (!txt) continue;
    const abreSozinho = /\bstart\s+(?:""\s+)?["']?https?:|explorer(?:\.exe)?\s+["']?https?:|\b(?:xdg-)?open\s+["']?https?:/i.test(txt);
    return { comando: process.platform === 'win32' || !b.endsWith('.sh') ? `"${b}"` : `sh ./${b}`, url: abreSozinho ? '' : (txt.match(URL_LOCAL) || [urlNoProjeto(pasta)])[0] || '', zerar: '', de: b, abre_sozinho: abreSozinho };
  }
  const pk = lerJson(path.join(pasta, 'package.json'));
  if (pk && pk.scripts && pk.scripts.start) return { comando: 'npm start', url: urlNoProjeto(pasta), zerar: '', de: 'package.json (npm start)' };
  for (const h of ['index.html', 'public/index.html', 'dist/index.html']) if (fs.existsSync(path.join(pasta, h))) return { arquivo: h, de: h };
  return null;
}
async function sistema_previa_abrir({ id, n, confirmado = false } = {}) {
  const { s } = carregar(id);
  const x = s.obra.etapas[+n] || {};
  const p = x.previa && x.previa.comando ? x.previa : descobrirPrevia(s.pasta);
  if (!p) throw new Error('Não achei como abrir este sistema (nem .nova/previa.json, nem iniciar.bat, nem "npm start", nem index.html). Peça ao agente: "deixe um iniciar.bat que abra o sistema".');
  if (p.arquivo) {   // página solta: só abre o arquivo (de dentro da pasta do projeto) no navegador
    const f = path.resolve(s.pasta, p.arquivo); if (!f.startsWith(path.resolve(s.pasta) + path.sep)) throw new Error('Arquivo fora da pasta do projeto.');
    try { await require('electron').shell.openPath(f); } catch (_) {}
    return { aberto: true, arquivo: p.arquivo };
  }
  // o comando foi escrito por um agente: só roda depois que você vê e confirma
  if (!confirmado) return { precisa_confirmar: true, comando: p.comando, url: p.url || null, pasta: s.pasta, de: p.de || null, abre_sozinho: !!p.abre_sozinho };
  sistema_previa_parar({ id });
  const filho = spawn(p.comando, { cwd: s.pasta, shell: true, windowsHide: false, env: { ...process.env, NOVA_PREVIA: '1' } });
  filho.on('error', () => previas.delete(id)); filho.on('exit', () => previas.delete(id));
  previas.set(id, filho);
  if (p.url && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(p.url)) {
    setTimeout(() => { try { require('electron').shell.openExternal(p.url); } catch (_) {} }, 4000);
  }
  return { aberto: true, comando: p.comando, url: p.url || null };
}
async function sistema_pasta_abrir({ id } = {}) {
  const { s } = carregar(id); if (!s.pasta) throw new Error('O projeto ainda não foi criado.');
  try { await require('electron').shell.openPath(s.pasta); } catch (_) {}
  return { aberta: s.pasta };
}
function sistema_previa_parar({ id } = {}) {
  const f = previas.get(id); if (!f) return { parado: false };
  try { if (process.platform === 'win32') execFile('taskkill', ['/pid', String(f.pid), '/T', '/F'], { windowsHide: true }, () => {}); else f.kill('SIGTERM'); } catch (_) {}
  previas.delete(id); return { parado: true };
}
async function sistema_dados_zerar({ id, n, confirmado = false } = {}) {
  const { s } = carregar(id); const p = (s.obra.etapas[+n] || {}).previa;
  if (!p || !p.zerar) throw new Error('Esta etapa não informou como recriar os dados de teste.');
  if (!confirmado) return { precisa_confirmar: true, comando: p.zerar };
  const r = await devM().TOOLS.terminal_executar({ pasta: s.pasta, comando: p.zerar, tempo_max: 300 });
  return { ok: !!r.ok, saida: String(r.saida || r.erros || '').slice(-1500) };
}
async function sistema_config({ avisar_celular, trocar_por_limite, modelos, seguir_sozinho } = {}) {
  const c = tools.getConfig();
  if (seguir_sozinho != null) c.sistemaSeguirSozinho = !!seguir_sozinho;
  if (avisar_celular != null) c.sistemaAvisarCelular = !!avisar_celular;
  if (trocar_por_limite != null) c.sistemaTrocarPorLimite = !!trocar_por_limite;
  if (modelos && typeof modelos === 'object') {
    const ok = v => /^[a-z0-9][a-z0-9._-]{1,40}$/i.test(String(v || ''));
    const m = (c.sistemaModelos ||= {});
    for (const a of ['claude', 'codex']) for (const [k, v] of Object.entries(modelos[a] || {})) if (ok(v)) (m[a] ||= {})[k] = String(v);
  }
  tools.saveConfig();
  return { avisar_celular: !!c.sistemaAvisarCelular, trocar_por_limite: c.sistemaTrocarPorLimite !== false, seguir_sozinho: !!c.sistemaSeguirSozinho, modelos: SN().modelos() };
}

const TOOLS = { sistema_pasta_abrir, sistema_etapa_pular_revisao, sistema_etapa_iniciar, sistema_roteiro_marcar, sistema_etapa_corrigir, sistema_etapa_aprovar, sistema_etapa_cancelar, sistema_painel, sistema_previa_abrir, sistema_previa_parar, sistema_dados_zerar, sistema_config };
module.exports = { TOOLS, aoIniciar, estaRodando: id => rodando.has(id), aoParar: f => aoPararLista.push(f), commitar, _t: { descobrirPrevia, faltaPrograma, setExec: o => { exec = { ...exec, ...o }; }, lerRevisao, arqRoteiro, tarefaConstruir, pedidoRevisao, ramoDe, rodando, esperar: id => new Promise(ok => { const t = setInterval(() => { if (!rodando.has(id)) { clearInterval(t); ok(); } }, 20); }) } };
