// NOVA — LIMPEZA SEGURA DO PC.
// Ela procura o que costuma ocupar espaço à toa — arquivos temporários velhos, coisas esquecidas na pasta Downloads
// e arquivos duplicados — e MOSTRA antes. Nada é apagado de vez: o que você aprovar vai para a Lixeira (e o
// "desfaz isso" traz de volta). Nunca mexe em programas, no Windows nem em pastas de sistema.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const tools = require('./tools');

let shell = null; try { const e = require('electron'); if (e && typeof e !== 'string') shell = e.shell; } catch (_) {}
let lixeira = p => { if (!shell) throw new Error('Só funciona dentro do app.'); return shell.trashItem(p); };
const DIA = 864e5;
const CFG = { tempDias: 2, downloadsDias: 90, dupMinBytes: 200 * 1024, maxItens: 3000 };
const human = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(0) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
let pastaTemp = () => os.tmpdir();
let pastas = () => tools.knownFolders();
let ultima = null;   // a última análise (com as listas completas), para executar exatamente o que ele viu

// tamanho de um arquivo ou pasta (com limite para não demorar)
async function tamanho(p, conta = { n: 0 }) {
  let st; try { st = await fsp.lstat(p); } catch (_) { return 0; }
  if (st.isSymbolicLink()) return 0;
  if (!st.isDirectory()) return st.size;
  let s = 0, l = []; try { l = await fsp.readdir(p); } catch (_) { return 0; }
  for (const f of l) { if (++conta.n > 20000) break; s += await tamanho(path.join(p, f), conta); }
  return s;
}
// temporários: itens de primeiro nível da pasta Temp do usuário sem mexer há mais de 2 dias
async function temporarios() {
  const base = pastaTemp(), out = [];
  let l = []; try { l = await fsp.readdir(base); } catch (_) { return out; }
  for (const f of l) {
    const p = path.join(base, f);
    let st; try { st = await fsp.lstat(p); } catch (_) { continue; }
    if (st.isSymbolicLink() || Date.now() - st.mtimeMs < CFG.tempDias * DIA) continue;
    if (/^(nova-docs|nova-test|NOVA Transcrições)$/i.test(f)) continue;
    out.push({ caminho: p, bytes: await tamanho(p), dias: Math.floor((Date.now() - st.mtimeMs) / DIA) });
    if (out.length >= CFG.maxItens) break;
  }
  return out;
}
// Downloads: arquivos e pastas de primeiro nível sem mexer há mais de 90 dias
async function downloadsAntigos() {
  const base = pastas().downloads, out = [];
  let l = []; try { l = await fsp.readdir(base); } catch (_) { return out; }
  for (const f of l) {
    if (/^desktop\.ini$/i.test(f)) continue;
    const p = path.join(base, f);
    let st; try { st = await fsp.lstat(p); } catch (_) { continue; }
    const ult = st.mtimeMs;   // o navegador grava a data do download como modificação
    if (st.isSymbolicLink() || Date.now() - ult < CFG.downloadsDias * DIA) continue;
    out.push({ caminho: p, bytes: await tamanho(p), dias: Math.floor((Date.now() - ult) / DIA) });
    if (out.length >= CFG.maxItens) break;
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}
// duplicados: mesmo tamanho e mesmo conteúdo (SHA-1) em Downloads, Área de trabalho e Documentos (até 3 níveis).
// Fica a cópia mais antiga; as outras são sugeridas.
async function duplicados() {
  const kf = pastas(), porTam = new Map();
  let vistos = 0;
  async function andar(dir, nivel) {
    if (nivel > 3 || vistos > 30000) return;
    let l = []; try { l = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of l) {
      if (/^(\.|node_modules$|\.git$|AppData$)/.test(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { await andar(p, nivel + 1); continue; }
      if (!e.isFile()) continue;
      vistos++;
      let st; try { st = await fsp.stat(p); } catch (_) { continue; }
      if (st.size < CFG.dupMinBytes) continue;
      const g = porTam.get(st.size) || []; g.push({ caminho: p, mtime: st.mtimeMs, bytes: st.size }); porTam.set(st.size, g);
    }
  }
  for (const d of [kf.downloads, kf.desktop, kf.documentos]) if (d) await andar(d, 0);
  const hash = p => new Promise(res => { const h = crypto.createHash('sha1'); fs.createReadStream(p).on('error', () => res(null)).on('data', c => h.update(c)).on('end', () => res(h.digest('hex'))); });
  const out = [];
  for (const g of porTam.values()) {
    if (g.length < 2) continue;
    const porHash = new Map();
    for (const f of g) { const h = await hash(f.caminho); if (!h) continue; (porHash.get(h) || porHash.set(h, []).get(h)).push(f); }
    for (const iguais of porHash.values()) {
      if (iguais.length < 2) continue;
      iguais.sort((a, b) => a.mtime - b.mtime);
      for (const f of iguais.slice(1)) out.push({ caminho: f.caminho, bytes: f.bytes, igual_a: iguais[0].caminho });
    }
    if (out.length >= CFG.maxItens) break;
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

const TITULO = { temporarios: 'Arquivos temporários velhos', downloads: `Downloads sem mexer há mais de ${CFG.downloadsDias} dias`, duplicados: 'Arquivos duplicados (fica a cópia mais antiga)' };
async function limpeza_analisar({ duplicados: comDup = true } = {}) {
  const cats = { temporarios: await temporarios(), downloads: await downloadsAntigos(), duplicados: comDup ? await duplicados() : [] };
  ultima = { id: 'L' + Date.now().toString(36), t: Date.now(), cats };
  const categorias = Object.entries(cats).map(([chave, l]) => ({
    chave, titulo: TITULO[chave], itens: l.length, bytes: l.reduce((s, x) => s + x.bytes, 0), tamanho: human(l.reduce((s, x) => s + x.bytes, 0)),
    exemplos: l.slice(0, 6).map(x => ({ nome: path.basename(x.caminho), tamanho: human(x.bytes), ...(x.dias != null ? { dias: x.dias } : {}), ...(x.igual_a ? { igual_a: path.basename(x.igual_a) } : {}) })),
  }));
  const total = categorias.reduce((s, c) => s + c.bytes, 0);
  return { analise: ultima.id, categorias, total: human(total), total_bytes: total,
    instrucao: total ? 'Mostre as categorias com o tamanho e pergunte quais ele quer mandar para a Lixeira. Só chame limpeza_executar depois do "sim" dele, com as categorias escolhidas.' : 'Não há nada que valha limpar agora.' };
}
async function limpeza_executar({ analise, categorias = [] } = {}) {
  if (!ultima || (analise && analise !== ultima.id) || Date.now() - ultima.t > 60 * 60000) throw new Error('Faça a análise de novo (limpeza_analisar) antes de limpar.');
  const quer = (Array.isArray(categorias) ? categorias : [categorias]).filter(c => ultima.cats[c]);
  if (!quer.length) throw new Error('Quais categorias? temporarios, downloads ou duplicados.');
  const kf = pastas(), tmp = path.resolve(pastaTemp());
  const dentro = (p, base) => { const r = path.relative(base, p); return r && !r.startsWith('..') && !path.isAbsolute(r); };
  const movidos = [], erros = [];
  let bytes = 0;
  for (const c of quer) {
    for (const x of ultima.cats[c]) {
      const p = path.resolve(x.caminho);
      // trava de segurança: só dentro das pastas que a análise olhou
      const ok = c === 'temporarios' ? dentro(p, tmp) : c === 'downloads' ? dentro(p, kf.downloads) : [kf.downloads, kf.desktop, kf.documentos].some(b => b && dentro(p, b));
      if (!ok) { erros.push(path.basename(p) + ': fora das pastas permitidas'); continue; }
      if (c === 'duplicados' && !fs.existsSync(x.igual_a)) { erros.push(path.basename(p) + ': a outra cópia sumiu, mantive esta'); continue; }
      try { await lixeira(p); movidos.push(p); bytes += x.bytes; }
      catch (e) { erros.push(path.basename(p) + ': ' + (/busy|EBUSY|in use|being used/i.test(e.message) ? 'em uso' : e.message).slice(0, 80)); }
    }
    ultima.cats[c] = [];
  }
  return { enviados_para_lixeira: movidos.length, liberado: human(bytes), erros: erros.slice(0, 15), total_erros: erros.length, caminhos: movidos.slice(0, 500),
    aviso: 'Tudo foi para a Lixeira: dá para recuperar de lá (ou dizendo "desfaz isso"). O espaço só é liberado de verdade quando a Lixeira for esvaziada.' };
}
// para a saúde do PC: uma olhada rápida (sem duplicados), no máximo a cada 6 h
let rapido = null;
async function resumoRapido() {
  if (rapido && Date.now() - rapido.t < 6 * 3600e3) return rapido.r;
  const t = await temporarios(), d = await downloadsAntigos();
  const bytes = [...t, ...d].reduce((s, x) => s + x.bytes, 0);
  rapido = { t: Date.now(), r: { bytes, tamanho: human(bytes), temporarios: t.length, downloads: d.length } };
  return rapido.r;
}

module.exports = { TOOLS: { limpeza_analisar, limpeza_executar }, resumoRapido, _t: { set: o => { if (o.temp) pastaTemp = o.temp; if (o.pastas) pastas = o.pastas; if (o.lixeira) lixeira = o.lixeira; rapido = null; }, CFG } };
