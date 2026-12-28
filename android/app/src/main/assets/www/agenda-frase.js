// NOVA — AGENDA: entende "dentista terça às 9h", "reunião dia 15 das 10h às 11h30" e "entregar o site até sexta" sem IA.
// Também: "10 de março", "8 e meia", "daqui a 2 semanas" e "toda segunda". Devolve { titulo, data, hora, hora_fim, prazo, repetir, sem_dia, categoria }. O que não achar fica vazio (a tela pergunta). Usado pela tela e pelos testes.
function agendaFrase(texto, hoje) {
  const D = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'], pad = n => String(n).padStart(2, '0');
  const t = String(texto || '').replace(/\s+/g, ' ').trim(), plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const doIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d, 12); }, iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const base = doIso(hoje), mais = n => { const d = new Date(base); d.setDate(d.getDate() + n); return iso(d); };
  let resto = t, data = '', hora = '', hora_fim = '', prazo = false, repetir = '', m;
  // corta do título o trecho achado no texto sem acento (mesmo tamanho: os dois andam juntos)
  const simples = s => s.replace(/[\u00c0-\u00ff]/g, c => plano(c)[0]).toLowerCase();
  const tira = re => { const x = simples(resto).match(re); if (!x) return null; resto = (resto.slice(0, x.index) + ' ' + resto.slice(x.index + x[0].length)).replace(/\s+/g, ' ').trim(); return x; };
  const H = '(\\d{1,2})\\s*(?:h|:|horas?\\b)\\s*(\\d{2})?', hm = (h, mi) => (+h < 24 && +(mi || 0) < 60 ? `${pad(+h)}:${mi || '00'}` : '');
  // "8 e meia", "às oito e quinze" viram 8:30 e 8:15 antes de tudo
  const NUM = ['zero', 'uma', 'duas', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze'];
  const troca = (re, por) => { const x = simples(resto).match(re); if (x) resto = resto.slice(0, x.index) + por(x) + resto.slice(x.index + x[0].length); };
  for (let k = 0; k < 2; k++) {   // duas vezes: "das 8 e meia às 9 e meia"
    troca(new RegExp(`\\b(as|das|ate as)\\s+(${NUM.join('|')})\\b`), x => (x[1] === 'as' ? 'às' : x[1]) + ' ' + NUM.indexOf(x[2]));
    troca(/\b(\d{1,2})\s*h(?:oras?|s)?\s+e\s+(meia|quinze|vinte|\d{2})\b|\b(as|das)\s+(\d{1,2})\s+e\s+(meia|quinze|vinte|\d{2})\b/, x => { const mi = x[2] || x[5]; return (x[3] ? (x[3] === 'as' ? 'às ' : 'das ') : '') + (x[1] || x[4]) + ':' + ({ meia: '30', quinze: '15', vinte: '20' }[mi] || mi); });
  }
  // horas primeiro ("das 10h às 11h30", "das 19 às 21", "9h-12h", "às 9h", "às 15", "meio-dia")
  const S = '(?:\\s*(?:h|:|horas?\\b)\\s*(\\d{2})?)?';
  if ((m = tira(new RegExp(`[, ]*\\b(?:a partir )?das?\\s+(\\d{1,2})(?!\\d)${S}\\s*(?:as|ate as|ate|a)\\s+(\\d{1,2})(?!\\d)${S}`))) || (m = tira(new RegExp(`[, ]*\\b(?:as\\s+)?${H}\\s*(?:as|ate as|ate|a|-)\\s*${H}`)))) { hora = hm(m[1], m[2]); hora_fim = hm(m[3], m[4]); }
  if (!hora && ((m = tira(new RegExp(`[, ]*\\b(?:(?:ate\\s+)?(?:as|a partir das?|das?)\\s+)?${H}`))) || (m = tira(/[, ]*\b(?:as)\s+(\d{1,2})\b(?!\s*(?:\/|de\b))/)))) hora = hm(m[1], m[2]);
  if (!hora && tira(/[, ]*\b(?:ao |as )?meio[- ]dia\b/)) hora = '12:00';
  if (hora && (m = tira(/\s*\bda (tarde|noite|manha)\b/)) && m[1] !== 'manha' && +hora.slice(0, 2) < 12) hora = pad(+hora.slice(0, 2) + 12) + hora.slice(2);
  // o dia; "até sexta" é prazo
  const ATE = '[, ]*\\b(ate\\s+(?:o\\s+|a\\s+)?)?(?:n[oa]s?\\s+|para\\s+|pra\\s+)?';
  const MES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const naData = (d, mes, a) => { const n = new Date(a || base.getFullYear(), mes, d, 12); if (n.getDate() !== d || n.getMonth() !== mes) return ''; if (!a && iso(n) < hoje) n.setFullYear(n.getFullYear() + 1); return iso(n); };
  const noDia = n => { for (let k = 0; k < 13; k++) { const d = new Date(base.getFullYear(), base.getMonth() + k, n, 12); if (d.getDate() === n && iso(d) >= hoje) return iso(d); } return ''; };
  const QTD = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
  let falou = false;   // disse um dia que não existe (30 de fevereiro): a tela avisa em vez de marcar para hoje
  if ((m = tira(new RegExp('[, ]*\\b(?:toda(?:s as)?|todo(?:s os)?)\\s+(' + D.join('|') + ')s?(?:[- ]feiras?)?\\b')))) { repetir = 'semanal'; data = mais((D.indexOf(m[1]) - base.getDay() + 7) % 7); m = null; }
  else if ((m = tira(/[, ]*\btodo dia (\d{1,2})\b(?!\s*(?:\/|de\b))/))) { data = noDia(+m[1]); if (data) { repetir = 'mensal'; m = null; } }
  else if (tira(/[, ]*\b(?:todo dia|todos os dias)\b(?!\s*\d)/)) { repetir = 'diario'; data = hoje; m = null; }
  else if ((m = tira(new RegExp(ATE + '(?:dia\\s+)?(\\d{1,2}|primeiro)(?:o|º|°)?\\s+de\\s+(' + MES.join('|') + ')(?:\\s+(?:de\\s+)?(\\d{4}))?\\b')))) data = naData(m[2] === 'primeiro' ? 1 : +m[2], MES.indexOf(m[3]), +m[4]);
  else if ((m = tira(/[, ]*\bdaqui\s+(?:a\s+|ha\s+)?(\d{1,3}|um|uma|dois|duas|tres|quatro|cinco|seis)\s+(dias?|semanas?|mes(?:es)?)\b/))) { const n = QTD[m[1]] || +m[1]; if (/^mes/.test(m[2])) { const d = new Date(base.getFullYear(), base.getMonth() + n, 1, 12), ult = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); d.setDate(Math.min(base.getDate(), ult)); data = iso(d); } else data = mais(n * (/^sem/.test(m[2]) ? 7 : 1)); m = null; }
  else if ((m = tira(new RegExp(ATE + '(depois de amanha|amanha|hoje)\\b')))) data = mais(m[2] === 'hoje' ? 0 : m[2] === 'amanha' ? 1 : 2);
  else if ((m = tira(new RegExp(ATE + '(?:proxim[ao]\\s+)?(' + D.join('|') + ')(?:[- ]feira)?(?:\\s+que vem)?\\b')))) data = mais((D.indexOf(m[2]) - base.getDay() + 7) % 7 || 7);
  else if ((m = tira(new RegExp(ATE + '(?:dia\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?\\b')))) { const a = m[4] ? (+m[4] < 100 ? 2000 + +m[4] : +m[4]) : base.getFullYear(), d = new Date(a, m[3] - 1, +m[2], 12); if (d.getDate() === +m[2] && d.getMonth() === m[3] - 1) { if (!m[4] && iso(d) < hoje) d.setFullYear(a + 1); data = iso(d); } }
  else if ((m = tira(new RegExp(ATE + 'dia\\s+(\\d{1,2})\\b')))) data = noDia(+m[2]);
  falou = !!m && !data;
  prazo = !!(m && m[1] && data);
  let titulo = resto.replace(/^(?:nova,?\s+)?(?:marca(?:r|e)?|agenda(?:r)?|agende|anota(?:r)?|anote|coloca(?:r)?|coloque|p[õo]e|lembra(?:r)? de)\s+(?:na (?:minha )?agenda\s*:?\s*)?/i, '').replace(/^[\s,:-]+|[\s,:-]+$/g, '').replace(/\s+(?:e|[àa]s|at[ée]|no|na|para|pra|em)$/i, '').trim();
  if (titulo) titulo = titulo[0].toUpperCase() + titulo.slice(1);
  return { titulo, data, hora, hora_fim: hora_fim > hora ? hora_fim : '', prazo, repetir, sem_dia: falou, categoria: agendaCategoria(titulo) };
}
function agendaCategoria(titulo) {
  const s = String(titulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\b(dentista|medic[oa]|consulta|exame|academia|terapia|vacina|fisioterapia|treino)\b/.test(s)) return 'saude';
  if (/\b(estud\w+|aula|prova|curso|escola de|faculdade)\b/.test(s)) return 'estudo';
  if (/\bDAS\b/.test(titulo) || /\b(pagar|pagamento|boleto|impostos?|contas?|contador|banco|fatura)\b/.test(s)) return 'financeiro';
  if (/\b(clientes?|loja|entreg\w+|peca|pecas|notebooks?|pcs?|computador\w*|visita|orcamento|reuniao|fornecedor\w*|consert\w+|tela|teclado|placa|format\w+|tecnico|site|sistema|servico|retirada|montar|limpeza)\b/.test(s)) return 'trabalho';
  if (/\b(familia|aniversario|almoco|jantar|churrasco|mae|pai|filh[oa]|casamento|viagem|igreja|culto|missa)\b/.test(s)) return 'pessoal';
  if (/\b(mercado|casa|faxina|jardim|encanador|eletricista)\b/.test(s)) return 'casa';
  return 'outro';
}
if (typeof module !== 'undefined') module.exports = { agendaFrase, agendaCategoria };
