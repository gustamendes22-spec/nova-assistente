/* NOVA — REPARO DE PLACA: lê o arquivo de boardview. Só lê, nada sai do computador. Formatos abertos, conforme o programa livre OpenBoardView (licença MIT).
   Sai sempre igual: { pecas: [{ r, b }], pinos: [{ x, y, p, n, k }], borda: [[x, y]] } — b = 1 no verso, p = índice da peça, n = nome da linha, k = número do contato. */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.LerPlaca = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const linhas = t => t.split(/[\r\n\0]+/).map(l => l.trim()).filter(Boolean), latin = b => new TextDecoder('latin1').decode(b), novo = () => ({ pecas: [], pinos: [], borda: [] }), num = v => { const n = parseFloat(v); return isFinite(n) ? n : NaN; };
  const TEM = (b, s) => { const t = latin(b.subarray(0, Math.min(b.length, 4e6))); return t.includes(s); };

  // .brd (Landrex), às vezes embaralhado
  function brd(u8) {
    let b = u8; if (b[0] === 0x23 && b[1] === 0xe2 && b[2] === 0x63 && b[3] === 0x28) { b = new Uint8Array(u8); for (let i = 0; i < b.length; i++) { const c = b[i]; if (c !== 13 && c !== 10 && c) b[i] = ~(((c >> 6) & 3) | (c << 2)) & 255; } }
    const t = latin(b); if (!/var_data:/.test(t)) return null; const o = novo(), nos = {}; let bl = 0;
    for (const l of linhas(t)) { const k = { 'str_length:': 1, 'var_data:': 2, 'format:': 3, 'parts:': 4, 'pins1:': 4, 'pins:': 5, 'pins2:': 5, 'nails:': 6 }[l.toLowerCase()]; if (k) { bl = k; continue; } const a = l.split(/\s+/);
      if (bl === 3) o.borda.push([+a[0], +a[1]]); else if (bl === 4) { const q = +a[1]; o.pecas.push({ r: a[0], b: q === 2 || q >= 8 ? 1 : 0 }); } else if (bl === 5) o.pinos.push({ x: +a[0], y: +a[1], s: a[2], p: a[3] - 1, n: a[4] || '' }); else if (bl === 6) nos[a[0]] = a[4] || ''; }
    for (const p of o.pinos) { if (!p.n) p.n = nos[p.s] || ''; delete p.s; } return o;
  }
  // .brd de texto com BRDOUT:, NETS:, PARTS:, PINS:
  function brd2(u8) {
    const t = latin(u8); if (!/BRDOUT:/.test(t) || !/NETS:/.test(t)) return null; const o = novo(), nos = {}, ini = []; let bl = '', my = 0;
    for (const l of linhas(t)) { const c = l.match(/^(BRDOUT|NETS|PARTS|PINS|NAILS):\s*(.*)$/); if (c) { bl = c[1]; if (bl === 'BRDOUT') my = +c[2].split(/\s+/)[2] || 0; continue; } const a = l.split(/\s+/);
      if (bl === 'BRDOUT') o.borda.push([+a[0], +a[1]]); else if (bl === 'NETS') nos[a[0]] = a[1] || ''; else if (bl === 'PARTS') { o.pecas.push({ r: a[0], b: +a[6] === 2 ? 1 : 0 }); ini.push(+a[5]); } else if (bl === 'PINS') o.pinos.push({ x: +a[0], y: +a[3] === 1 ? +a[1] : my - a[1], p: -1, n: nos[a[2]] || '' }); }
    ini.forEach((de, i) => { const ate = i + 1 < ini.length ? ini[i + 1] : o.pinos.length; for (let k = de; k < ate; k++) if (o.pinos[k]) o.pinos[k].p = i; }); return o;
  }
  // .bdv (Honhan): texto com uma conta que muda a cada linha
  function bdv(u8) {
    let t; if (TEM(u8, 'dd:1.3?,r?-=bb')) { const b = new Uint8Array(u8); let c = 0xa0; for (let i = 0; i < b.length; i++) { if (b[i] === 13 && b[i + 1] === 10) c++; const x = b[i]; if (x !== 13 && x !== 10 && x) b[i] = (c - x) & 255; if (c > 285) c = 159; } t = latin(b); } else t = latin(u8);
    if (!/<<format\.asc>>/i.test(t) || !/<<pins\.asc>>/i.test(t)) return null; const o = novo(); let bl = '';
    for (const l of linhas(t)) { const c = l.match(/^<<(\w+)\.asc>>/i); if (c) { bl = c[1].toLowerCase(); continue; } const a = l.split(/\s+/);
      if (bl === 'format') { if (/^-?[\d.]+$/.test(a[0]) && /^-?[\d.]+$/.test(a[1] || '')) o.borda.push([a[0] * 1000, a[1] * 1000]); }
      else if (bl === 'pins') { if (/^Part$/i.test(a[0]) && a[1]) o.pecas.push({ r: a[1], b: a[2] === '(T)' ? 0 : 1 }); else if (o.pecas.length && /^\d+$/.test(a[0]) && a.length >= 6 && !isNaN(num(a[2]))) o.pinos.push({ x: a[2] * 1000, y: a[3] * 1000, p: o.pecas.length - 1, n: a[5], k: a[1] }); } }
    return o;
  }
  // .bvr (BoardView R5), versão 1 e versão 3
  function bvr(u8) {
    const t = latin(u8); if (/BVRAW_FORMAT_1/.test(t)) { const o = novo(); let bl = '', ult = ''; for (const l of linhas(t)) { const c = l.match(/^<<(\w+)>>/); if (c) { bl = c[1]; continue; } if (bl === 'Layout') { const a = l.split(/[\s,]+/); if (!isNaN(num(a[0])) && !isNaN(num(a[1]))) o.borda.push([a[0] * 1000, a[1] * 1000]); } else if (bl === 'Pin') { const a = l.split(/\s+/); if (!/^\([TB]\)$/.test(a[1] || '') || isNaN(num(a[4]))) continue; if (a[0] !== ult) { o.pecas.push({ r: a[0], b: a[1] === '(T)' ? 0 : 1 }); ult = a[0]; } o.pinos.push({ x: a[4] * 1000, y: a[5] * 1000, p: o.pecas.length - 1, n: a[7] || '', k: a[3] }); } } return o; }
    if (!/BVRAW_FORMAT_3/.test(t)) return null; const o = novo(); let P = { r: '', b: 0, x: 0, y: 0 }, q = null, L = [];
    for (const l of linhas(t)) { const i = l.search(/\s/), c = i < 0 ? l : l.slice(0, i), v = i < 0 ? '' : l.slice(i + 1).trim(), xy = () => v.split(/\s+/).map(Number);
      if (c === 'PART_NAME') P.r = v.split(/\s/)[0]; else if (c === 'PART_SIDE') P.b = v === 'B' ? 1 : 0; else if (c === 'PART_ORIGIN') [P.x, P.y] = xy(); else if (c === 'PIN_ID') q = {}; else if (c === 'PIN_NUMBER') (q ||= {}).k = v; else if (c === 'PIN_ORIGIN') { const [x, y] = xy(); q ||= {}; q.x = x; q.y = y; } else if (c === 'PIN_NET') (q ||= {}).n = v.split(/\s/)[0]; else if (c === 'PIN_END') { if (q && isFinite(q.x)) L.push(q); q = null; }
      else if (c === 'PART_END') { const p = o.pecas.length; o.pecas.push({ r: P.r, b: P.b }); for (const z of L) o.pinos.push({ x: z.x + P.x, y: z.y + P.y, p, n: z.n || '', k: z.k }); P = { r: '', b: 0, x: 0, y: 0 }; L = []; } else if (c === 'OUTLINE_POINTS') { const a = xy(); for (let k = 0; k + 1 < a.length; k += 2) o.borda.push([a[k], a[k + 1]]); } else if (c === 'OUTLINE_SEGMENTED') { const a = xy(); o.tracos = []; for (let k = 0; k + 3 < a.length; k += 4) o.tracos.push([a[k], a[k + 1], a[k + 2], a[k + 3]]); } }
    return o;
  }
  // .cad de texto com COMP / C_PIN / NET
  function cad(u8) {
    const t = latin(u8); if (!/C_PIN/.test(t) || !/^\s*COMP/m.test(t)) return null; const o = novo(), id = {}, limpa = n => String(n || '').replace(/^\//, '');
    for (const l of linhas(t)) { const a = l.split(/\s+/); if (a[0] === 'COMP' && a[1]) { id[a[1]] = o.pecas.length; o.pecas.push({ r: a[1], b: a[7] === '1' ? 0 : 1 }); } else if (a[0] === 'C_PIN') { const m = String(a[1]).match(/^(.*?)-(.*)$/), p = id[m ? m[1] : a[1]]; if (p === undefined) continue; o.pinos.push({ x: a[2] * 1000, y: a[3] * 1000, p, n: limpa(a[8]), k: m ? m[2] : '' }); } }
    return o;
  }
  // GenCAD 1.4, também .cad: as peças apontam para um formato, com giro e espelho
  function gencad(u8) {
    const t = latin(u8); if (!/\$HEADER/.test(t) || !/GENCAD/i.test(t)) return null; const o = novo(), formas = {}, comp = [], no = {}; let bl = '', F = null, C = null, S = '', un = 1; const pal = l => (l.match(/"[^"]*"|\S+/g) || []).map(x => x.replace(/^"|"$/g, ''));
    o.tracos = [];
    for (const l of linhas(t)) { if (l[0] === '$') { bl = /^\$END/.test(l) ? '' : l.slice(1).toUpperCase(); continue; } const a = pal(l), c = (a[0] || '').toUpperCase();
      if (bl === 'HEADER' && c === 'UNITS') { const u = (a[1] || '').toUpperCase(), d = +a[2] || 1000; un = u === 'INCH' ? 1000 : u === 'MM' ? 1000 / 25.4 : u === 'MM100' ? 10 / 25.4 : u === 'USER' ? 1000 / d : u === 'USERCM' ? 1000 / (d * 2.54) : u === 'USERMM' ? 1000 / (d * 25.4) : 1; }
      else if (bl === 'BOARD' && c === 'LINE') o.tracos.push(a.slice(1, 5).map(x => x * un)); else if (bl === 'SHAPES') { if (c === 'SHAPE') F = formas[a[1]] = []; else if (c === 'PIN' && F) F.push({ k: a[1], x: a[3] * un, y: a[4] * un }); }
      else if (bl === 'COMPONENTS') { if (c === 'COMPONENT') comp.push(C = { r: a[1], x: 0, y: 0, a: 0, b: 0, f: '', e: '' }); else if (C && c === 'PLACE') { C.x = a[1] * un; C.y = a[2] * un; } else if (C && c === 'LAYER') C.b = /BOTTOM/i.test(a[1]) ? 1 : 0; else if (C && c === 'ROTATION') C.a = +a[1] || 0; else if (C && c === 'SHAPE') { C.f = a[1]; C.e = (a[2] || '').toUpperCase(); } }
      else if (bl === 'SIGNALS') { if (c === 'SIGNAL') S = l.replace(/^\S+\s+/, '').replace(/^"|"$/g, ''); else if (c === 'NODE') no[a[1] + '|' + a[2]] = S; } }
    for (const q of comp) { const p = o.pecas.length; o.pecas.push({ r: q.r, b: q.b }); const sx = q.e === 'MIRRORX' ? -1 : 1, sy = q.e === 'MIRRORY' ? -1 : 1; let g = q.a * Math.PI / 180; if (sx * sy < 0) g = Math.PI - g; const co = Math.cos(g), se = Math.sin(g); for (const z of formas[q.f] || []) o.pinos.push({ x: q.x + sx * (z.x * co - z.y * se), y: q.y + sy * (z.x * se + z.y * co), p, n: no[q.r + '|' + z.k] || '', k: z.k }); }
    return o;
  }
  // .fz da ASUS: só quando vem sem a proteção por chave
  async function infla(b) { const d = new DecompressionStream('deflate'), w = d.writable.getWriter(), r = d.readable.getReader(), L = []; w.write(b).catch(() => {}); w.close().catch(() => {}); try { for (;;) { const { done, value } = await r.read(); if (done) break; L.push(value); } } catch (_) {} let n = 0; for (const x of L) n += x.length; const o = new Uint8Array(n); n = 0; for (const x of L) { o.set(x, n); n += x.length; } return o; }
  async function fz(u8, nome) {
    const z = u8[4] === 0x78 && (u8[5] === 0x9c || u8[5] === 0xda || u8[5] === 1); if (!z) return /\.fz$/i.test(nome) ? { erro: 'Este .fz da ASUS é protegido por chave, e eu não abro arquivo protegido. Procure a mesma placa em .brd, .bdv, .bvr ou .cad.' } : null;
    const t = latin(await infla(u8.slice(4))); if (!/A!REFDES/.test(t)) return null; const o = novo(), id = {}; let bl = '', f = 1;
    for (const l of linhas(t)) { if (/^UNIT:millimeters/i.test(l)) { f = 1000 / 25.4; continue; } const a = l.split('!'); if (a[0] === 'A') { bl = a[1]; continue; } if (a[0] !== 'S') continue; if (bl === 'REFDES') { id[a[1]] = o.pecas.length; o.pecas.push({ r: a[1], b: a[4] === 'YES' ? 1 : 0 }); } else if (bl === 'NET_NAME' && id[a[2]] !== undefined) o.pinos.push({ x: num(a[5].replace(',', '.')) * f, y: num(a[6].replace(',', '.')) * f, p: id[a[2]], n: a[1], k: a[3] && a[3] !== '0' ? a[3] : a[4] }); }
    return o;
  }
  // tira o que não presta e junta peça repetida
  function arruma(o) {
    o.pinos = o.pinos.filter(p => isFinite(p.x) && isFinite(p.y)); for (const p of o.pinos) { if (!(p.p >= 0 && p.p < o.pecas.length)) p.p = -1; p.n = String(p.n || '').trim(); } o.borda = o.borda.filter(b => isFinite(b[0]) && isFinite(b[1])); if (o.tracos) o.tracos = o.tracos.filter(b => b.length === 4 && b.every(isFinite));
    const visto = {}; o.pecas.forEach(p => { p.r = String(p.r || '').trim() || '?'; if (visto[p.r]) p.r += '~' + (++visto[p.r]); else visto[p.r] = 1; }); o.linhas = new Set(o.pinos.map(p => p.n).filter(Boolean)).size; return o;
  }
  const PROGRAMA = /^(exe|msi|bat|cmd|scr|com|js|vbs|ps1|lnk|dll)$/;
  function tipo(nome, b) {
    const x = String.fromCharCode(...b.slice(0, 8)), e = (String(nome).split('.').pop() || '').toLowerCase(); if (x.startsWith('MZ') || PROGRAMA.test(e)) return 'programa'; if (x.startsWith('%PDF')) return 'pdf'; if (x.startsWith('PK')) return 'zip'; if (x.startsWith('Rar!') || x.startsWith('7z\xbc\xaf')) return 'pacote'; if (x.startsWith('\xff\xd8') || x.startsWith('\x89PNG') || /^(heic|webp|gif|bmp)$/.test(e)) return 'foto'; return 'placa';
  }
  async function ler(dados, nome = '') {
    const b = dados instanceof Uint8Array ? dados : new Uint8Array(dados), e = (String(nome).split('.').pop() || '').toLowerCase(); if (b.length < 20) return { erro: 'Este arquivo está vazio.' };
    for (const [f, n] of [[brd, 'BRD'], [brd2, 'BRD de texto'], [bdv, 'BDV'], [bvr, 'BVR'], [gencad, 'GenCAD'], [cad, 'CAD'], [fz, 'FZ']]) { let o; try { o = await f(b, nome); } catch (_) { continue; } if (!o) continue; if (o.erro) return o; arruma(o); if (o.pinos.length && o.pecas.length) return { o, formato: n }; return { erro: `Reconheci o formato ${n}, mas não achei contatos dentro dele. O arquivo pode ter vindo cortado: baixe de novo.` }; }
    const x = latin(b.subarray(0, 64)); if (/^XZZPCB|PCB BOARD FILE/i.test(x) && /XZZ/i.test(x)) return { erro: 'Este é o formato do programa XZZ, protegido. Procure a mesma placa em .brd, .bdv, .bvr ou .cad.' };
    if (e === 'tvw' || /Tebo/i.test(x)) return { erro: 'Este é do programa Tebo-ICT (.tvw). Ainda não leio esse formato. Procure a mesma placa em .brd, .bdv, .bvr ou .cad.' }; if (e === 'cst') return { erro: 'Ainda não leio .cst. Procure a mesma placa em .brd, .bdv, .bvr ou .cad.' };
    if (e === 'brd') return { erro: 'Este .brd é do programa de projeto (Cadence ou Eagle), não é um boardview. O nome é igual, mas por dentro é outro arquivo.' }; if (/^\s*\(kicad_pcb/.test(x)) return { erro: 'Este é um projeto do KiCad. Exporte como GenCAD (.cad) e coloque aqui.' };
    return { erro: `Não reconheci este arquivo${e ? ' .' + e : ''}. Eu leio .brd, .bdv, .bvr, .cad e .fz sem proteção.` };
  }
  return { ler, tipo };
});
