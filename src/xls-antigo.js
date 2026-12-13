/* NOVA — leitor do Excel ANTIGO (.xls, formato BIFF8 do Excel 97-2003), só para tirar o texto e os números.
   O "envelope" do arquivo (Compound File) é aberto pelo pacote cfb; as células são lidas aqui, registro por registro.
   Não roda fórmulas nem macros: usa o último valor que o Excel guardou em cada célula. Datas aparecem como número
   de série do Excel (ex.: 45291 = 31/12/2023), como estão gravadas no arquivo.
   Por que não o pacote "xlsx": a versão do npm (0.18.5) tem falhas de segurança conhecidas na leitura de arquivos. */
const fs = require('fs');

const MAX_LINHAS = 1000, MAX_TEXTO = 600000;

function rkValor(rk) {
  let v;
  if (rk & 2) v = rk >> 2;                       // inteiro de 30 bits com sinal
  else { const b = Buffer.alloc(8); b.writeUInt32LE(0, 0); b.writeUInt32LE((rk & 0xFFFFFFFC) >>> 0, 4); v = b.readDoubleLE(0); }
  return rk & 1 ? v / 100 : v;
}
const fmtNum = n => Number.isInteger(n) ? String(n) : String(+n.toPrecision(12));

// lê os registros do fluxo "Workbook": [{ tipo, dados, pos }]
function registros(buf) {
  const out = [];
  for (let p = 0; p + 4 <= buf.length;) {
    const tipo = buf.readUInt16LE(p), len = buf.readUInt16LE(p + 2);
    if (p + 4 + len > buf.length) break;
    out.push({ tipo, dados: buf.subarray(p + 4, p + 4 + len), pos: p });
    p += 4 + len;
  }
  return out;
}
// texto Unicode do BIFF8 dentro de um registro só (LABEL, STRING, nome da aba)
function textoSimples(d, o, cchBytes) {
  const cch = cchBytes === 1 ? d[o] : d.readUInt16LE(o); o += cchBytes;
  const alto = d[o] & 1; o += 1;
  return alto ? d.subarray(o, o + cch * 2).toString('utf16le') : d.subarray(o, o + cch).toString('latin1');
}
/* SST (tabela de textos compartilhados). Pode continuar em registros CONTINUE; quando um texto é cortado no meio,
   o pedaço seguinte começa com um byte que diz se os caracteres são de 1 ou 2 bytes. */
function lerSST(partes) {
  let i = 0, o = 8;
  const total = partes[0].readUInt32LE(4), textos = [];
  const pular = n => { while (n > 0) { const resta = partes[i].length - o; if (n < resta) { o += n; return; } n -= resta; i++; o = 0; if (i >= partes.length) return; } };
  const garantir = () => { while (i < partes.length && o >= partes[i].length) { i++; o = 0; } return i < partes.length; };
  const u8 = () => { garantir(); return partes[i][o++]; };
  const u16 = () => { const a = u8(), b = u8(); return a | (b << 8); };
  const u32 = () => (u16() | (u16() << 16)) >>> 0;
  for (let k = 0; k < total && garantir(); k++) {
    const cch = u16(), flags = u8(); let alto = flags & 1;
    const runs = flags & 8 ? u16() : 0, ext = flags & 4 ? u32() : 0;
    let s = '', falta = cch;
    while (falta > 0) {
      if (!garantir()) break;
      if (o === 0 && s.length) alto = partes[i][o++] & 1;   // continuação no meio do texto
      const tam = alto ? 2 : 1, cabe = Math.min(falta, Math.floor((partes[i].length - o) / tam));
      if (cabe <= 0) { i++; o = 0; continue; }
      s += alto ? partes[i].subarray(o, o + cabe * 2).toString('utf16le') : partes[i].subarray(o, o + cabe).toString('latin1');
      o += cabe * tam; falta -= cabe;
      if (falta > 0 && o >= partes[i].length) { i++; o = 0; }
    }
    textos.push(s);
    pular(runs * 4 + ext);
  }
  return textos;
}

function ler(caminho, { maxLinhas = MAX_LINHAS } = {}) {
  const CFB = require('cfb');
  let cf; try { cf = CFB.read(fs.readFileSync(caminho), { type: 'buffer' }); } catch (_) { throw new Error('Esse arquivo não parece um .xls válido.'); }
  const ent = CFB.find(cf, 'Workbook') || CFB.find(cf, 'Book');
  if (!ent || !ent.content) throw new Error('Esse arquivo não parece um .xls válido.');
  if (ent.name === 'Book') throw new Error('Esse .xls é de uma versão muito antiga do Excel (95 ou anterior). Abra no Excel e salve como .xlsx.');
  const buf = Buffer.from(ent.content), regs = registros(buf);
  if (regs.some(r => r.tipo === 0x2F)) throw new Error('Essa planilha está protegida por senha. Abra no Excel, tire a senha e salve como .xlsx.');
  // abas (BOUNDSHEET) e textos compartilhados (SST + CONTINUE)
  const abas = [];
  let sst = [];
  for (let k = 0; k < regs.length; k++) {
    const r = regs[k];
    if (r.tipo === 0x85) { const d = r.dados; if (d[5] === 0) abas.push({ nome: textoSimples(d, 6, 1), inicio: d.readUInt32LE(0), oculta: d[4] !== 0 }); }   // só planilhas (não gráficos)
    else if (r.tipo === 0xFC) { const partes = [r.dados]; while (regs[k + 1] && regs[k + 1].tipo === 0x3C) partes.push(regs[++k].dados); sst = lerSST(partes); }
  }
  const porPos = new Map(regs.map((r, k) => [r.pos, k]));
  const planilhas = [];
  for (const aba of abas) {
    let k = porPos.get(aba.inicio); if (k === undefined) continue;
    const celulas = new Map(); let formulaTexto = null;
    const pos = (l, c, v) => { if (l < maxLinhas && v !== '' && v != null) { if (!celulas.has(l)) celulas.set(l, new Map()); celulas.get(l).set(c, String(v)); } };
    for (k++; k < regs.length && regs[k].tipo !== 0x0A; k++) {
      const { tipo, dados: d } = regs[k];
      if (tipo === 0x809) { let n = 1; for (k++; k < regs.length && n; k++) { if (regs[k].tipo === 0x809) n++; else if (regs[k].tipo === 0x0A) n--; } k--; continue; }   // gráfico embutido: pula
      if (d.length < 6 && tipo !== 0x207) continue;
      const l = d.length >= 4 ? d.readUInt16LE(0) : 0, c = d.length >= 4 ? d.readUInt16LE(2) : 0;
      if (tipo === 0xFD) pos(l, c, sst[d.readUInt32LE(6)]);                         // LABELSST
      else if (tipo === 0x203) pos(l, c, fmtNum(d.readDoubleLE(6)));                // NUMBER
      else if (tipo === 0x27E) pos(l, c, fmtNum(rkValor(d.readUInt32LE(6))));      // RK
      else if (tipo === 0xBD) { const ult = d.readUInt16LE(d.length - 2); for (let cc = c, o = 4; cc <= ult; cc++, o += 6) pos(l, cc, fmtNum(rkValor(d.readUInt32LE(o + 2)))); }   // MULRK
      else if (tipo === 0x204) pos(l, c, textoSimples(d, 6, 2));                    // LABEL
      else if (tipo === 0x205) { if (!d[7]) pos(l, c, d[6] ? 'VERDADEIRO' : 'FALSO'); }   // BOOLERR (erros ficam vazios)
      else if (tipo === 0x06) {                                                     // FORMULA: último valor guardado
        if (d.readUInt16LE(12) === 0xFFFF) { if (d[6] === 0) formulaTexto = { l, c }; else if (d[6] === 1) pos(l, c, d[8] ? 'VERDADEIRO' : 'FALSO'); }
        else pos(l, c, fmtNum(d.readDoubleLE(6)));
      } else if (tipo === 0x207 && formulaTexto) { pos(formulaTexto.l, formulaTexto.c, textoSimples(d, 0, 2)); formulaTexto = null; }   // STRING (resultado de fórmula)
    }
    const linhas = [...celulas.keys()].sort((a, b) => a - b);
    const conteudo = linhas.map(l => { const m = celulas.get(l), ult = Math.max(...m.keys()); return Array.from({ length: ult + 1 }, (_, c) => (m.get(c) || '').replace(/[\t\r\n]+/g, ' ')).join('\t'); }).join('\n');
    planilhas.push({ aba: aba.nome, oculta: aba.oculta, linhas_total: linhas.length, conteudo });
  }
  let texto = planilhas.map(p => `--- aba ${p.aba}${p.oculta ? ' (oculta)' : ''} ---\n${p.conteudo}`).join('\n\n');
  const cortado = texto.length > MAX_TEXTO; if (cortado) texto = texto.slice(0, MAX_TEXTO);
  return { tipo: 'planilha', formato: 'xls', abas: planilhas.map(p => p.aba), planilhas, texto, cortado: cortado || undefined };
}

module.exports = { ler, _t: { rkValor, lerSST, registros } };
