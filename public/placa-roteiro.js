/* NOVA — REPARO DE PLACA: o roteiro para qualquer placa, só com o boardview. Não sabe que placa é: descobre pelos nomes e pelas ligações.
   Aqui só há conta e regra (sem IA): quais são as linhas de energia, em que capacitor medir, quem faz cada uma e qual é o próximo passo. */
(function (g, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else g.PlacaRoteiro = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CAP = /^(P|E|H|G|V|A|R|S|M|L|U|T|B)?C[A-Z]?\d/i, BOB = /^(P|G|V)?L[A-Z]?\d/i, CHIP = /^(P|G|V|E)?(U|IC)[A-Z]?\d/i, CHAVE = /^(P|V|G)?Q[A-Z]?\d/i, DIO = /^(P|E|V|G)?D[A-Z]?\d/i, RES = /^(P|E|H|V|G)?R[A-Z]?\d/i, JACK = /^(P?DC_?(IN|J)?\d|PJP?\d|JDC|DCJ|PJDC|J_?DC|CN_?DC|JACK|PWR_?J|PCN\d)/i, NADA = /^(NC|N\/?C|NO_?CONNECT|UNCONNECTED.*|\(null\)|-*)$/i;
  // tensao que o proprio nome da linha conta: 3V3, 1.8V, +5VALW, 1V05...
  function volts(n) { let m = n.match(/(\d{1,2})D(\d{1,2})V/i) || n.match(/(?:^|[^0-9.])(\d{1,2})V(\d{1,2})(?![0-9])/i); if (m) return +(m[1] + '.' + m[2]); m = n.match(/(\d{1,2})[.P](\d{1,3})\s*V?/i); if (m && +m[1] < 20) return +(m[1] + '.' + m[2]); m = n.match(/(?:^|[^0-9.])(\d{1,2})V/i); if (m) return +m[1] === 3 ? 3.3 : +m[1]; return null; }
  function classe(n, v) {
    if (/(CORE|VCCIN|VCCGT|VCCSA|VDDCR|CPU|GFX|GPU|NVVDD|VGA_?C|SOC|VCCIO)/i.test(n) && !/CPU_?(RST|PWR|FAN)/i.test(n)) return 'cpu'; if (/(DDR|VDDQ|DIMM|_MEM|VPP|VTT)/i.test(n)) return 'mem';
    if (/^\+?(DC_?IN|DCIN|VIN|ADP|ACIN|AC_IN|VADP|PWR_SRC_AC|19V_?(IN|ADP)?$|20V_?(IN|ADP)?$|VBUS)|ADP_?IN|ADAPTER|_ADP\b|VADPTR|DC_?JACK/i.test(n)) return 'entrada'; if (/^(\+?B\+|\+?VB$|\+?\d*V?B\+|\+?19VB|\+?20VB|VSYS|\+?VBATA|PWR_SRC|\+?PPBUS|IPS$|MAIN|\+?VIN_)/i.test(n)) return 'principal'; if (/BAT/i.test(n)) return 'bateria'; if (/(ALW|AUX|_S5|SUS|STB|VL$|_DS3|EC_)/i.test(n)) return 'sempre'; if (v !== null && v <= 1.15) return 'cpu'; return 'outra';
  }
  const NOME = { entrada: 'entrada do carregador', principal: 'linha principal', bateria: 'bateria', sempre: 'sempre ligada', mem: 'memória', cpu: 'processador', outra: 'linha de energia' }, ORDEM = { entrada: 0, principal: 1, sempre: 2, outra: 3, mem: 4, cpu: 5, bateria: 6 };
  function analisa(o) {
    const pp = o.pecas.map((p, i) => ({ ...p, i, pinos: [] })), L = {}; o.pinos.forEach((q, k) => { const p = pp[q.p]; if (!p) return; p.pinos.push(k); if (!q.n || NADA.test(q.n)) return; (L[q.n] = L[q.n] || { n: q.n, pinos: [], pecas: new Set() }).pinos.push(k); L[q.n].pecas.add(q.p); });
    const nomes = Object.keys(L); if (!nomes.length) return { erro: 'Este arquivo não traz o nome das linhas. Sem isso eu não sei o que liga em quê.' };
    const gnds = nomes.filter(n => /^(GND|DGND|PGND|VSS|GROUND|0V)$/i.test(n)).sort((a, b) => L[b].pinos.length - L[a].pinos.length), gnd = gnds[0] || nomes.sort((a, b) => L[b].pinos.length - L[a].pinos.length)[0], terra = n => n === gnd || /^(A|D|P|S|C|E)?GND([_-].*|\d*)$/i.test(n);
    const linhas = []; for (const n of nomes) { if (terra(n)) continue; const caps = [...L[n].pecas].map(i => pp[i]).filter(p => CAP.test(p.r) && p.pinos.length === 2 && p.pinos.some(k => terra(o.pinos[k].n))); const v = volts(n), nome = /^[+]|VCC|VDD|VBAT|B\+|ALW|VIN|DCIN|VSYS|PPBUS|IPS/i.test(n) || v !== null; if (caps.length < (nome || [...L[n].pecas].some(i => JACK.test(pp[i].r)) ? 2 : 5)) continue;
      let c = classe(n, v); if (!nome && [...L[n].pecas].some(i => JACK.test(pp[i].r))) c = 'entrada'; linhas.push({ n, caps, v, c, nome: NOME[c], sabe: !!nome, peso: caps.length + (nome ? 3 : 0), pecas: [...L[n].pecas].map(i => pp[i]) }); }
    if (!linhas.length) return { erro: 'Não achei linhas de energia neste arquivo. Pode ser uma placa pequena ou um formato que eu leio pela metade.' };
    // sem nome que ajude: a linha com mais capacitores e mais peças vira candidata a principal
    for (const l of linhas) { const tam = p => { const a = o.pinos[p.pinos[0]], b = o.pinos[p.pinos[1]]; return Math.hypot(a.x - b.x, a.y - b.y); }, m = l.caps.slice().sort((a, b) => a.b - b.b || tam(b) - tam(a) || (a.r < b.r ? -1 : 1))[0], k = m.pinos.find(k => o.pinos[k].n === l.n), g = m.pinos.find(k => k !== k2(k)); function k2() { return k; } l.p = { r: m.r, i: m.i, b: m.b, v: [o.pinos[k].x, o.pinos[k].y], t: [o.pinos[m.pinos.find(z => z !== k)].x, o.pinos[m.pinos.find(z => z !== k)].y] }; l.curto = l.c === 'cpu' ? 1 : l.c === 'mem' ? 3 : 10; } for (const l of linhas) l.faz = quemfaz(l);
    function quemfaz(l) { const r = []; for (const b of l.pecas) { if (!(BOB.test(b.r) || DIO.test(b.r)) || b.pinos.length < 2 || b.pinos.length > 6) continue; const ou = [...new Set(b.pinos.map(k => o.pinos[k].n))].filter(n => n && n !== l.n && !terra(n) && !NADA.test(n)); for (const n of ou) { if (L[n] && linhas.some(x => x.n === n && x !== l) && BOB.test(b.r)) { r.push({ bob: b.r, de: n, filtro: 1 }); continue; } const ch = [...(L[n] ? L[n].pecas : [])].map(i => pp[i]).filter(p => CHIP.test(p.r) || CHAVE.test(p.r)).sort((a, c) => CHIP.test(c.r) - CHIP.test(a.r) || c.pinos.length - a.pinos.length); const no = [...(L[n] ? L[n].pecas : [])].map(i => pp[i]), filtro = no.some(p => CAP.test(p.r) && p.pinos.length === 2 && p.pinos.some(k => terra(o.pinos[k].n))), sobe = BOB.test(b.r) && no.some(p => DIO.test(p.r) && p.pinos.some(k => linhas.some(x => x.n === o.pinos[k].n && x !== l))); if (filtro || sobe) continue;
        if (ch.length && L[n].pecas.size < 14) r.push({ bob: b.r, chip: ch[0].r, sw: n }); } } if (!r.some(x => !x.filtro)) for (const c of l.pecas) { if (!(CHAVE.test(c.r) || CHIP.test(c.r) && c.pinos.length <= 16)) continue; const ou = [...new Set(c.pinos.map(k => o.pinos[k].n))].filter(n => n && n !== l.n && !terra(n) && !NADA.test(n)); const mae = ou.find(n => linhas.some(x => x.n === n && x.pecas.length > 2 && (x.v === l.v || l.v === null || x.v === null) && ORDEM[x.c] <= ORDEM[l.c])); if (mae) { r.push({ bob: c.r, de: mae, chave: 1 }); continue; }
        if (l.c === 'principal' && CHAVE.test(c.r)) { const meio = ou.find(n => L[n] && ![...L[n].pecas].some(i => BOB.test(pp[i].r)) && [...L[n].pecas].some(i => CHAVE.test(pp[i].r) && pp[i] !== c && pp[i].pinos.some(k => linhas.some(x => x.c === 'entrada' && x.n === o.pinos[k].n)))); if (meio) r.push({ bob: c.r, de: linhas.find(x => x.c === 'entrada').n, chave: 1 }); } }
      return r.sort((a, b) => !!a.filtro - !!b.filtro); }
    linhas.sort((a, b) => ORDEM[a.c] - ORDEM[b.c] || b.peso - a.peso); const ronda = []; for (const c of ['entrada', 'principal', 'sempre', 'outra', 'mem', 'cpu', 'bateria']) ronda.push(...linhas.filter(l => l.c === c).sort((a, b) => b.peso - a.peso).slice(0, c === 'outra' ? 6 : c === 'cpu' || c === 'sempre' ? 3 : 2)); if (!ronda.some(l => l.c === 'principal')) { const m = linhas.slice().sort((a, b) => b.faz.length * 0 + b.pecas.length - a.pecas.length)[0]; if (m && !ronda.includes(m)) ronda.unshift(m); }
    return { gnd, terra, pecas: pp, pinos: o.pinos, redes: L, linhas, ronda: ronda.slice(0, 12), semnome: linhas.filter(l => !l.sabe).length };
  }
  const acha = (A, n) => A.linhas.find(l => l.n === n);
  // abaixo disto é curto: a regra geral, ou 20% do que uma placa boa igual deu nessa linha
  const limite = (l, boa) => Math.max(l.curto, boa && boa[l.n] > 0 && isFinite(boa[l.n]) ? boa[l.n] * .2 : 0);
  /* Passo atual a partir das respostas R: { ronda: {linha:{v,t}}, tira: [{p,r}|{nada}], tensao: {…}, mais: [linhas que ele pediu para medir] } */
  function passo(A, R, boa) {
    R = R || {}; const it = A.ronda.concat((R.mais || []).map(n => acha(A, n)).filter(l => l && !A.ronda.includes(l))); if (!R.ronda) return { k: 'ronda', t: 'Ronda do curto', u: 'Ω', itens: it };
    const tira = R.tira || [], c = it.find(l => R.ronda[l.n] && R.ronda[l.n].v < limite(l, boa)); if (c) { const lim = limite(c, boa), ult = tira[tira.length - 1], parcial = lim > c.curto && R.ronda[c.n].v >= c.curto;
      if (!ult || ult.r && ult.r.v < lim) return { k: 'calor', l: c, parcial, t: tira.length ? 'Ainda há outra em curto' : 'Ache quem esquenta', fora: tira.map(x => x.p) }; if (ult.nada) return { k: 'fim', aberto: 1, l: c, t: 'Nada esquentou ainda', fora: tira.map(x => x.p).filter(Boolean) };
      if (!ult.r) return { k: 'retira', l: c, p: ult.p, u: 'Ω', t: 'Retire o ' + ult.p + ' e meça de novo' }; return { k: 'fim', l: c, t: tira.map(x => x.p).join(' e ') + ' em curto', pecas: tira.map(x => x.p) }; }
    const vi = it.filter(l => l.v !== null && l.c !== 'bateria' || l.c === 'entrada' || l.c === 'principal'); if (!R.tensao) return { k: 'tensao', t: 'Agora, as tensões', u: 'V', itens: vi.length ? vi : it };
    const f = (vi.length ? vi : it).filter(l => R.tensao[l.n] && R.tensao[l.n].v < (l.v ? l.v * .88 : l.c === 'entrada' || l.c === 'principal' ? 3 : .4)); if (!f.length) return { k: 'fim', aberto: 1, t: 'As tensões medidas estão boas' };
    const alta = f.find(l => l.c === 'entrada') || f.find(l => l.c === 'principal') || f.find(l => l.c === 'sempre') || f[0]; return { k: 'fim', aberto: 1, falta: f, l: alta, t: 'Falta a linha ' + alta.n, pecas: [...new Set(alta.faz.flatMap(x => [x.bob, x.chip]).filter(Boolean))].slice(0, 4) };
  }
  // o que ele leu no multímetro: "0,6", "1,2k", "OL", "350 mA"
  function le(tx, u) {
    let s = String(tx ?? '').trim().replace(/\s+/g, ' ').replace(/−/g, '-'); if (!s) return { erro: 'Escreva o valor que apareceu no multímetro.' };
    if (/^[-+]?\s*(o\.?l\.?|0\.?l\.?|over|aberto|infinito|inf|∞|1\s*\.?\s*-+)\s*[kmMΩ]*(ohms?)?$/i.test(s)) return u === 'Ω' ? { v: Infinity, t: 'OL, aberto' } : { erro: 'OL aqui quer dizer que o valor passou da escala. Suba a escala e meça de novo.' };
    const m = s.match(/^([-+]?)\s*(\d+(?:[.,]\d+)*|[.,]\d+)\s*(.*)$/); if (!m) return { erro: 'Não entendi esse valor. Escreva como no visor, por exemplo ' + (u === 'Ω' ? '0,6 ou 1,2k ou OL.' : '5,05.') };
    let n = m[2], r = m[3].trim(); if ((n.match(/[.,]/g) || []).length > 1) return { erro: 'Há vírgula ou ponto demais nesse número.' };
    const ab = r.match(/^([kKM])(\d+)\s*(Ω|ohms?|r)?$/); if (ab && !/[.,]/.test(n)) { n += '.' + ab[2]; r = ab[1]; }
    let v = parseFloat(n.replace(',', '.')); if (m[1] === '-') v = -v;
    const q = r.replace(/\s/g, '').match(/^(k|K|M|m|mega|mili|quilo|kilo|u|µ|μ)?(Ω|Ω|ohms?|r|R|V|v|volts?|A|a|amp(?:er|ère|ere)?s?)?(dc)?$/i); if (!q) return { erro: 'Não conheço "' + r + '" como unidade. Use só o número, ou com k, M, m.' };
    const un = q[2] ? /^(v|volts?)$/i.test(q[2]) ? 'V' : /^a/i.test(q[2]) ? 'A' : 'Ω' : u; if (un !== u) return { erro: 'Aqui eu preciso de ' + { V: 'tensão, em volts', A: 'corrente, em ampères', 'Ω': 'resistência, em ohms' }[u] + '. Confira a chave do multímetro.' };
    const p = q[1] || '', f = /^(k|quilo|kilo)$/i.test(p) ? 1e3 : p === 'M' || /^mega$/i.test(p) ? 1e6 : p === 'm' || /^mili$/i.test(p) ? 1e-3 : p ? 1e-6 : 1; v *= f; return { v, t: txt(v, u) };
  }
  function txt(v, u) { if (v === Infinity) return 'OL, aberto'; const a = Math.abs(v), g = x => x.toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(x) < 10 ? 2 : 1 }); return u === 'Ω' ? a >= 1e6 ? g(v / 1e6) + ' MΩ' : a >= 1e3 ? g(v / 1e3) + ' kΩ' : g(v) + ' Ω' : a > 0 && a < .1 ? g(v * 1e3) + ' m' + u : v.toLocaleString('pt-BR', { minimumFractionDigits: u === 'V' ? 1 : 2, maximumFractionDigits: 2 }) + ' ' + u; }

  function confere(r, u, max) {
    if (r.erro) return r.erro; if (u === 'Ω' && r.v < 0) return 'Resistência negativa quer dizer que ainda há energia na placa. Desligue tudo, espere um minuto e meça de novo.';
    if (u === 'V' && r.v < -.3) return 'Deu negativo. Confira se as pontas não estão trocadas. Se a preta está no terra, a polaridade está invertida: desligue já.'; if (max && r.v > max) return 'Alto demais para este ponto. Desligue agora e confira o carregador e a escala do multímetro.'; return '';
  }
  // o que a corrente da fonte de bancada conta. Faixas são regra geral de notebook, não o consumo desta placa
  function consumo(c) {
    const a = x => x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }) + ' A', cheio = x => x >= c.lim * .9; if (!(c.v > 0 && c.lim > 0) || c.antes < 0 || c.depois < 0) return { erro: 'Confira os números: tensão e limite têm de ser maiores que zero.' }; if (c.v < 1) return { erro: 'Com menos de 1 V a placa não liga. Este teste é com a tensão do carregador dela.' };
    if ((cheio(c.antes) || cheio(c.depois)) !== (c.forma === 'limite') && c.forma === 'limite') return { erro: 'O desenho escolhido não combina com os números. Veja qual dos dois está certo.' };
    if (cheio(c.antes)) return { t: 'Curto antes mesmo do botão', p: `Ela já puxa ${a(c.antes)}, o limite da fonte, sem ninguém mandar ligar.`, x: 'Fazer a ronda do curto, com tudo desligado. Olhe primeiro a entrada e a linha principal.' };
    if (c.forma === 'limite' || cheio(c.depois)) return { t: 'O curto aparece depois do botão', p: `Em repouso ela puxa só ${a(c.antes)}. O curto está numa das tensões que só ligam depois do botão.`, x: 'Fazer a ronda do curto, olhando memória, processador e as linhas que não são "sempre ligadas".' };
    if (c.forma === 'pulsa') return { t: 'Ela tenta ligar e desiste', p: 'A corrente sobe e cai porque algum chip percebe algo errado e desliga para se proteger.', x: 'Fazer a ronda do curto. Se todas estiverem livres, medir as tensões uma a uma logo depois do botão.' };
    if (c.antes < .003 && c.depois < .003) return { t: 'Nada puxa energia', p: 'Zero antes e depois do botão. Ou a energia não entra, ou quem gera as tensões sempre ligadas não trabalha.', x: 'Medir a entrada do carregador e a linha principal, com a placa ligada.' };
    if (c.depois - c.antes < .01) return { t: 'Está em repouso e não reage ao botão', p: `Os ${a(c.antes)} mostram que algo está alimentado, mas o botão não mudou nada.`, x: 'Medir as linhas sempre ligadas. Se estiverem boas, o caminho é o botão e o chip que recebe a ordem dele. O esquema mostra qual é.' };
    if (c.depois * c.v < 4) return { t: 'Algumas tensões sobem, mas o processador não começa', p: `Passou de ${a(c.antes)} para ${a(c.depois)} e parou. É pouco para um processador trabalhando.`, x: 'Medir as tensões. A que faltar mostra onde a sequência parou.' };
    return { t: 'O processador parece estar trabalhando', p: `${a(c.depois)} em ${String(c.v).replace('.', ',')} V é sinal de sistema começando.`, x: 'Se não aparece imagem, o caminho é tela, cabo e memória.' };
  }
  // o que dizer de uma peça pelo nome dela
  const TIPOS = [[CAP, 'Capacitor'], [BOB, 'Bobina'], [CHIP, 'Chip'], [CHAVE, 'Transistor'], [DIO, 'Diodo'], [RES, 'Resistor'], [/^(P|E)?F[A-Z]?\d/i, 'Fusível'], [/^(FB|PFB)\d/i, 'Filtro'], [/^(J|CN|JP|CON|P?J)[A-Z]*\d/i, 'Conector'], [/^(Y|X)\d/i, 'Cristal'], [/^(TP|T)\d/i, 'Ponto de teste']], tipoDe = r => (TIPOS.find(x => x[0].test(r)) || [0, 'Peça'])[1];
  return { analisa, passo, acha, limite, le, txt, confere, consumo, tipoDe, volts, classe, NOME };
});
