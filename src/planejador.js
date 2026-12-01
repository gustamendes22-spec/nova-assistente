// NOVA — PLANEJAMENTO COM O NEMOTRON 3 ULTRA (OpenRouter, modelo gratuito).
// O Nemotron só MONTA o plano: recebe o pedido, a lista de ferramentas da NOVA e (se houver) um rascunho, e devolve
// as etapas. Quem executa continua sendo a NOVA com o Groq/Gemini. Como o endpoint gratuito da NVIDIA pode guardar
// e usar o que recebe, nada da tela, e-mails, documentos ou memórias vai para ele, e pedidos com cara de dado
// pessoal (senha, banco, cartão, saúde, CPF…) nem são enviados: a NOVA planeja com o Groq e avisa.
// Quando ele falha (sem chave, limite de 50/dia, fora do ar, configuração de privacidade), a resposta diz o motivo
// em português para a tela avisar.
const fs = require('fs');
const os = require('os');
const path = require('path');
const tools = require('./tools');

const MODELO = 'nvidia/nemotron-3-ultra-550b-a55b:free';
const chave = () => { try { return require('./cofre').chave('openrouter') || ''; } catch (_) { return ''; } };
let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'planos.json');
const ler = () => { try { const j = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); return { planos: Array.isArray(j.planos) ? j.planos : [], estado: j.estado || {} }; } catch (_) { return { planos: [], estado: {} }; } };
const gravar = d => { try { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); fs.writeFileSync(arquivo(), JSON.stringify(d)); } catch (_) {} };

// o que não sai do PC para um serviço que pode guardar os dados
const SENSIVEL = /\b(senhas?|password|pin|token|chave (de api|pix)|cart[aã]o|cvv|banco(?! de dados)|bancari\w*|extrato|saldo|pix|cpf|cnpj|rg\b|sa[uú]de|m[eé]dic\w*|exame|doen[cç]a|rem[eé]dio|diagn[oó]stic\w*)\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b(?:\d[ -]?){13,19}\b|@\w+\.\w+/i;
function sensivel(t) { const m = String(t || '').match(SENSIVEL); return m ? m[0] : null; }

let chamar = async (corpo, k, ms) => {
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json', 'X-Title': 'NOVA' },
    body: JSON.stringify(corpo), signal: AbortSignal.timeout(ms),
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j, retry: r.headers.get('retry-after') };
};
// motivo da falha em português (e o que fazer)
function motivo(status, j, e) {
  const msg = String((j && j.error && (j.error.message || (j.error.metadata && j.error.metadata.raw))) || (e && e.message) || '').replace(/sk-or-[\w-]+/g, 'sk-or-…');
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return 'o Nemotron demorou demais para responder (passou de 2 minutos)';
  if (e) return 'sem conexão com o OpenRouter (' + msg.slice(0, 80) + ')';
  if (status === 401) return 'a chave do OpenRouter não foi aceita (confira ou crie outra em openrouter.ai/keys)';
  if (status === 402) return 'o OpenRouter pediu créditos — a NOVA só usa o modelo gratuito, então nada foi cobrado';
  if (status === 429) return /per-day|per day|daily|free-models-per-day/i.test(msg) ? 'acabou a cota grátis do dia no OpenRouter (50 pedidos; volta às 21h de Brasília)' : 'o Nemotron está no limite agora (muita gente usando ou mais de 20 pedidos por minuto)';
  if (/data policy|privacy|No endpoints found matching/i.test(msg)) return 'a configuração de privacidade do OpenRouter está bloqueando o modelo gratuito da NVIDIA (Settings → Privacy: permitir provedores gratuitos que podem usar os dados)';
  if (status === 404) return 'o modelo Nemotron 3 Ultra gratuito não está disponível agora no OpenRouter';
  if (status >= 500) return 'o OpenRouter/NVIDIA está fora do ar agora (erro ' + status + ')';
  return 'o Nemotron não respondeu direito (' + (msg.slice(0, 100) || 'erro ' + status) + ')';
}

const INSTR = `Você é o PLANEJADOR da NOVA, uma assistente pessoal que controla um PC Windows do usuário (Gustavo, São Roque-SP).
Sua tarefa é só planejar: transforme o pedido num plano de etapas que a NOVA vai executar com as ferramentas dela.
Regras:
- Etapas curtas, concretas e na ordem certa (3 a 10). Cada etapa diz o que fazer e, se fizer sentido, qual ferramenta usar.
- Use só ferramentas da lista recebida. Se faltar uma, diga numa etapa o que ele mesmo precisa fazer.
- Prefira o que dá para desfazer; antes de apagar, mover muitos arquivos, enviar ou publicar, inclua uma etapa de confirmação com ele.
- Nada de serviço pago. Se o pedido for ambíguo de um jeito que muda o resultado, coloque até 2 perguntas em "duvidas".
- Diga como saber que deu certo ("pronto_quando") e os riscos.
Responda SÓ com JSON, em português do Brasil:
{"objetivo":"1 frase","etapas":[{"texto":"…","ferramenta":"nome ou vazio"}],"duvidas":["…"],"riscos":["…"],"pronto_quando":"…"}`;

function jsonDe(t) { const m = String(t || '').match(/\{[\s\S]*\}/); if (!m) throw new Error('sem JSON'); return JSON.parse(m[0]); }
function limpaPlano(p, ferramentas) {
  const nomes = new Set((ferramentas || []).map(String));
  const etapas = (Array.isArray(p.etapas) ? p.etapas : []).map(e => typeof e === 'string' ? { texto: e } : e).filter(e => e && e.texto)
    .slice(0, 12).map(e => ({ texto: String(e.texto).slice(0, 300), ferramenta: nomes.has(String(e.ferramenta || '')) ? String(e.ferramenta) : '' }));
  if (!etapas.length) throw new Error('plano sem etapas');
  return {
    objetivo: String(p.objetivo || '').slice(0, 300), etapas,
    duvidas: (Array.isArray(p.duvidas) ? p.duvidas : []).map(String).filter(Boolean).slice(0, 2),
    riscos: (Array.isArray(p.riscos) ? p.riscos : []).map(String).filter(Boolean).slice(0, 5),
    pronto_quando: String(p.pronto_quando || '').slice(0, 300),
  };
}
function registrar(estado) { const d = ler(); d.estado = { ...d.estado, ...estado }; gravar(d); }

async function planejar_nemotron({ pedido, ferramentas = [], rascunho = [], respostas = '', ignorar_sensivel = false } = {}) {
  pedido = String(pedido || '').trim();
  if (!pedido) throw new Error('Diga o que planejar.');
  const k = chave();
  if (!k) return { ok: false, motivo: 'a chave do OpenRouter não está na NOVA (cole na aba Planejamento)', sem_chave: true };
  const sens = !ignorar_sensivel && sensivel(pedido + ' ' + respostas);
  if (sens) return { ok: false, sensivel: true, motivo: `o pedido tem algo pessoal ("${sens}") e o Nemotron gratuito pode guardar o que recebe; planejei sem ele` };
  const lista = (Array.isArray(ferramentas) ? ferramentas : []).map(String).filter(n => /^[a-z][\w]{1,60}$/.test(n)).slice(0, 120);
  const msg = `PEDIDO: ${pedido.slice(0, 2000)}` + (respostas ? `\nRESPOSTAS DELE ÀS DÚVIDAS: ${String(respostas).slice(0, 800)}` : '') +
    (rascunho && rascunho.length ? `\nRASCUNHO DE OUTRA IA (melhore se precisar): ${rascunho.map(String).slice(0, 12).join(' | ').slice(0, 1500)}` : '') +
    `\nFERRAMENTAS DA NOVA: ${lista.join(', ') || '(não informadas)'}\nData: ${new Date().toLocaleDateString('pt-BR')}.`;
  const t0 = Date.now();
  let r;
  try { r = await chamar({ model: MODELO, messages: [{ role: 'system', content: INSTR }, { role: 'user', content: msg }], temperature: 0.3, max_tokens: 4000, reasoning: { effort: 'medium' } }, k, 120000); }
  catch (e) { const m = motivo(0, null, e); registrar({ ultimo_erro: m, erro_em: new Date().toISOString() }); return { ok: false, motivo: m }; }
  if (r.status !== 200 || !(r.j.choices && r.j.choices[0])) { const m = motivo(r.status, r.j); registrar({ ultimo_erro: m, erro_em: new Date().toISOString() }); return { ok: false, motivo: m, status: r.status }; }
  let plano;
  try { plano = limpaPlano(jsonDe(r.j.choices[0].message && r.j.choices[0].message.content), lista); }
  catch (e) { const m = 'o Nemotron respondeu, mas sem um plano que a NOVA consiga usar'; registrar({ ultimo_erro: m, erro_em: new Date().toISOString() }); return { ok: false, motivo: m }; }
  const seg = Math.round((Date.now() - t0) / 1000);
  const d = ler();
  const hoje = new Date().toISOString().slice(0, 10);
  d.estado = { ...d.estado, ultimo_ok: new Date().toISOString(), ultimo_erro: null, usos_dia: d.estado.dia === hoje ? (d.estado.usos_dia || 0) + 1 : 1, dia: hoje };
  const item = { id: 'P' + Date.now().toString(36), quando: new Date().toISOString(), pedido: pedido.slice(0, 500), via: 'Nemotron 3 Ultra', segundos: seg, ...plano };
  d.planos.unshift(item); d.planos = d.planos.slice(0, 30); gravar(d);
  return { ok: true, via: 'Nemotron 3 Ultra', segundos: seg, id: item.id, ...plano };
}
// planos que vieram do Groq (quando o Nemotron falhou) também ficam no histórico da aba
async function planejamento_guardar({ pedido, objetivo, etapas = [], via = 'Groq', motivo_nemotron } = {}) {
  const d = ler();
  const item = { id: 'P' + Date.now().toString(36), quando: new Date().toISOString(), pedido: String(pedido || '').slice(0, 500), via, objetivo: String(objetivo || '').slice(0, 300),
    etapas: (Array.isArray(etapas) ? etapas : []).slice(0, 12).map(e => ({ texto: String(typeof e === 'string' ? e : e.texto || '').slice(0, 300), ferramenta: '' })), duvidas: [], riscos: [], pronto_quando: '', motivo_nemotron };
  d.planos.unshift(item); d.planos = d.planos.slice(0, 30); gravar(d);
  return { ok: true, id: item.id };
}
async function planejamento_status() {
  const d = ler(), hoje = new Date().toISOString().slice(0, 10);
  return { chave: !!chave(), modelo: MODELO, usos_hoje: d.estado.dia === hoje ? d.estado.usos_dia || 0 : 0, limite_dia: 50, ultimo_ok: d.estado.ultimo_ok || null, ultimo_erro: d.estado.ultimo_erro || null, erro_em: d.estado.erro_em || null,
    usar_no_agente: tools.getConfig().planejarComNemotron !== false, planos: d.planos.slice(0, 15) };
}
async function planejamento_config({ usar_no_agente } = {}) {
  if (usar_no_agente != null) { tools.getConfig().planejarComNemotron = !!usar_no_agente; tools.saveConfig(); }
  return { usar_no_agente: tools.getConfig().planejarComNemotron !== false };
}
async function planejamento_apagar({ id } = {}) { const d = ler(); const n = d.planos.length; d.planos = d.planos.filter(p => p.id !== id); gravar(d); return { apagado: n !== d.planos.length }; }

module.exports = { TOOLS: { planejar_nemotron, planejamento_guardar, planejamento_status, planejamento_config, planejamento_apagar }, _t: { setChamar: f => { chamar = f; }, setArquivo: f => { ARQ = f; }, sensivel, motivo } };
