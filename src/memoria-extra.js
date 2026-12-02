// NOVA — memória: RETRATO fixo do usuário e a MEMÓRIA DO PROJETO no CLAUDE.md.
//  • Retrato: resumo curto (até 8 linhas) de quem ele é, como gosta das coisas e os projetos ativos. Vai sempre no
//    começo das conversas. A tela monta o texto com a IA a partir das memórias (sem as privadas); se ele editar, vira
//    "dele" e a NOVA não sobrescreve sozinha. Fica em userData/retrato.json.
//  • CLAUDE.md: as decisões técnicas, tecnologias e problemas resolvidos de um projeto viram uma seção entre marcadores
//    no CLAUDE.md da pasta do projeto, para o Claude Code saber delas mesmo fora da NOVA. Prévia primeiro; só grava com o
//    código da prévia (a tela pede a confirmação dele). Nunca mexe no resto do arquivo.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const M = require('./memory');

let electron = null; try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) {}
let ARQ = null;
const arquivo = () => ARQ ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'retrato.json');
const ler = () => { try { return JSON.parse(fs.readFileSync(arquivo(), 'utf8')); } catch (_) { return null; } };
const gravar = v => { fs.mkdirSync(path.dirname(arquivo()), { recursive: true }); fs.writeFileSync(arquivo(), JSON.stringify(v, null, 1)); };

// linhas curtas (o prompt compacto descarta frases longas)
function limparRetrato(t) {
  return String(t || '').split(/\r?\n/).map(l => l.replace(/^[\s\-•*·]+/, '').replace(/\s+/g, ' ').trim()).filter(l => l.length > 3)
    .map(l => l.length > 150 ? l.slice(0, 147).replace(/\s+\S*$/, '') + '…' : l).slice(0, 8);
}
async function memoria_retrato() {
  const r = ler();
  const total = M.todas().filter(m => m.categoria !== 'diario').length;
  if (!r) return { linhas: [], fonte: null, precisa_gerar: total >= 3, memorias: total };
  const dias = (Date.now() - Date.parse(r.atualizado || 0)) / 864e5;
  return { linhas: r.linhas, fonte: r.fonte, atualizado: r.atualizado, memorias: total,
    precisa_gerar: r.fonte !== 'voce' && total >= 3 && (dias > 7 || total - (r.memorias_na_geracao || 0) >= 10) };
}
// material para a IA montar o retrato: só memórias não privadas, confirmadas, sem diário
async function memoria_retrato_material() {
  const ms = M.todas().filter(m => m.categoria !== 'diario' && m.status !== 'desatualizado' && !M.privada(m))
    .sort((a, b) => ((b.usos || 0) - (a.usos || 0)) || (b.atualizado || b.criado).localeCompare(a.atualizado || a.criado)).slice(0, 80);
  return { memorias: ms.map(m => `[${m.categoria}${m.projeto ? ' · ' + m.projeto : ''}] ${m.texto}`), total: ms.length };
}
async function memoria_retrato_salvar({ texto, fonte = 'voce', forcar = false } = {}) {
  const linhas = limparRetrato(texto);
  if (!linhas.length) throw new Error('O retrato ficou vazio.');
  const atual = ler();
  if (fonte === 'auto' && atual && atual.fonte === 'voce' && !forcar) return { ignorado: true, motivo: 'O retrato foi editado por você; não sobrescrevo sem pedir.' };
  gravar({ linhas, fonte: fonte === 'auto' ? 'auto' : 'voce', atualizado: new Date().toISOString(), memorias_na_geracao: M.todas().filter(m => m.categoria !== 'diario').length });
  return { salvo: true, linhas };
}

/* ---------------- memória do projeto → CLAUDE.md ---------------- */
const INI = '<!-- NOVA:memoria-inicio -->', FIM = '<!-- NOVA:memoria-fim -->';
const ROT = { decisao_tecnica: 'decisão', tecnologia: 'tecnologia', problema_resolvido: 'problema resolvido', preferencia: 'preferência' };
const PREVIAS = new Map();
async function acharProjeto(projeto) {
  const n = M.norm(projeto);
  if (!n) throw new Error('De qual projeto?');
  let lista = []; try { lista = (await require('./dev').TOOLS.projeto_listar()).projetos || []; } catch (_) {}
  const p = lista.find(x => M.norm(x.nome) === n) || lista.find(x => M.norm(x.nome).includes(n) || n.includes(M.norm(x.nome)));
  if (!p || !p.pasta) throw new Error(`Não achei a pasta do projeto "${projeto}". Abra-o no modo trabalho primeiro.`);
  return p;
}
function secao(nome, ms) {
  const L = [INI, '## Memória do projeto (NOVA)', '', `Decisões e fatos que o Gustavo e a NOVA registraram sobre ${nome}. Gerado pela NOVA a partir da memória dela; para mudar, peça à NOVA (o resto deste arquivo não é tocado).`, ''];
  for (const m of ms) L.push(`- **${ROT[m.categoria] || m.categoria}** (${(m.atualizado || m.criado).slice(0, 10)}): ${m.texto.replace(/\s+/g, ' ')}`);
  L.push('', FIM);
  return L.join('\n');
}
function montar(atual, bloco) {
  if (!atual) return `# CLAUDE.md\n\n${bloco}\n`;
  const i = atual.indexOf(INI), f = atual.indexOf(FIM);
  if (i >= 0 && f > i) return atual.slice(0, i) + bloco + atual.slice(f + FIM.length);
  return atual.replace(/\s*$/, '') + '\n\n' + bloco + '\n';
}
async function memoria_claude_md({ projeto, autorizacao } = {}) {
  const p = await acharProjeto(projeto);
  const tools = require('./tools');
  const pasta = tools.checkAllowed(p.pasta), f = path.join(pasta, 'CLAUDE.md');
  const np = M.norm(p.nome);
  const ms = M.todas().filter(m => M.norm(m.projeto) === np && ROT[m.categoria] && m.status !== 'desatualizado' && !M.privada(m))
    .sort((a, b) => (a.criado || '').localeCompare(b.criado || ''));
  if (!ms.length) throw new Error(`Ainda não tenho decisões, tecnologias ou problemas resolvidos guardados do projeto ${p.nome}.`);
  const atual = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  const bloco = secao(p.nome, ms), novo = montar(atual, bloco);
  const chave = crypto.createHash('sha256').update([f, atual || '', novo].join('|')).digest('hex');
  if (!autorizacao) {
    if (atual === novo) return { igual: true, arquivo: f, itens: ms.length };
    const t = crypto.randomBytes(6).toString('hex'); PREVIAS.set(t, { chave, ate: Date.now() + 10 * 60e3 });
    return { previa: true, autorizacao: t, arquivo: f, existe: !!atual, ja_tinha_secao: !!(atual && atual.includes(INI)), itens: ms.length, secao: bloco };
  }
  const pv = PREVIAS.get(String(autorizacao)); PREVIAS.delete(String(autorizacao));
  if (!pv || pv.ate < Date.now() || pv.chave !== chave) throw new Error('A prévia expirou ou o arquivo mudou. Peça de novo.');
  // cópia do que havia antes, para o ↶ Desfazer (fica na pasta da NOVA, não no projeto)
  const id = crypto.randomBytes(6).toString('hex'), bk = path.join(path.dirname(arquivo()), 'claude-md-copias');
  fs.mkdirSync(bk, { recursive: true }); fs.writeFileSync(path.join(bk, id + '.json'), JSON.stringify({ arquivo: f, antes: atual, depois: novo }));
  fs.writeFileSync(f, novo, 'utf8');
  return { gravado: true, arquivo: f, itens: ms.length, desfazer_id: id, aviso: 'Gravado na pasta do projeto, sem commit. Ele entra no próximo commit/aprovação.' };
}

// desfazer: volta o CLAUDE.md como estava (se ninguém mexeu depois); se a NOVA tinha criado o arquivo, tira só a seção dela
function desfazerClaudeMd(id) {
  const c = JSON.parse(fs.readFileSync(path.join(path.dirname(arquivo()), 'claude-md-copias', String(id).replace(/[^a-f0-9]/g, '') + '.json'), 'utf8'));
  const agora = fs.existsSync(c.arquivo) ? fs.readFileSync(c.arquivo, 'utf8') : null;
  if (agora !== c.depois) throw new Error('O CLAUDE.md mudou depois disso; não volto para não perder o que foi feito.');
  if (c.antes != null) fs.writeFileSync(c.arquivo, c.antes, 'utf8');
  else { const i = agora.indexOf(INI), f = agora.indexOf(FIM); fs.writeFileSync(c.arquivo, (agora.slice(0, i) + agora.slice(f + FIM.length)).replace(/\n{3,}/g, '\n\n'), 'utf8'); }
  return { voltou: c.arquivo };
}

module.exports = { desfazerClaudeMd, TOOLS: { memoria_retrato, memoria_retrato_material, memoria_retrato_salvar, memoria_claude_md }, _t: { limparRetrato, montar, setArquivo: f => { ARQ = f; }, INI, FIM } };
