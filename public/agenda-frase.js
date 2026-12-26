// NOVA — AGENDA: entende "dentista terça às 9h", "reunião dia 15 das 10h às 11h30" e "entregar o site até sexta" sem IA.
// Devolve { titulo, data, hora, hora_fim, prazo, categoria }. O que não achar fica vazio (a tela pergunta). Usado pela tela e pelos testes.
function agendaFrase(texto, hoje) {
  const D = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'], pad = n => String(n).padStart(2, '0');
  const t = String(texto || '').replace(/\s+/g, ' ').trim(), plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const doIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d, 12); }, iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const base = doIso(hoje), mais = n => { const d = new Date(base); d.setDate(d.getDate() + n); return iso(d); };
  let resto = t, data = '', hora = '', hora_fim = '', prazo = false, m;
  // corta do título o trecho achado no texto sem acento (mesmo tamanho: os dois andam juntos)
  const simples = s => s.replace(/[\u00c0-\u00ff]/g, c => plano(c)[0]).toLowerCase();
  const tira = re => { const x = simples(resto).match(re); if (!x) return null; resto = (resto.slice(0, x.index) + ' ' + resto.slice(x.index + x[0].length)).replace(/\s+/g, ' ').trim(); return x; };
  const H = '(\\d{1,2})\\s*(?:h|:|horas?\\b)\\s*(\\d{2})?', hm = (h, mi) => (+h < 24 && +(mi || 0) < 60 ? `${pad(+h)}:${mi || '00'}` : '');
  // horas primeiro ("das 10h às 11h30", "das 19 às 21", "9h-12h", "às 9h", "às 15", "meio-dia")
  const S = '(?:\\s*(?:h|:|horas?\\b)\\s*(\\d{2})?)?';
  if ((m = tira(new RegExp(`[, ]*\\b(?:a partir )?das?\\s+(\\d{1,2})(?!\\d)${S}\\s*(?:as|ate as|ate|a)\\s+(\\d{1,2})(?!\\d)${S}`))) || (m = tira(new RegExp(`[, ]*\\b(?:as\\s+)?${H}\\s*(?:as|ate as|ate|a|-)\\s*${H}`)))) { hora = hm(m[1], m[2]); hora_fim = hm(m[3], m[4]); }
  if (!hora && ((m = tira(new RegExp(`[, ]*\\b(?:(?:ate\\s+)?(?:as|a partir das?|das?)\\s+)?${H}`))) || (m = tira(/[, ]*\b(?:as)\s+(\d{1,2})\b(?!\s*(?:\/|de\b))/)))) hora = hm(m[1], m[2]);
  if (!hora && tira(/[, ]*\b(?:ao |as )?meio[- ]dia\b/)) hora = '12:00';
  if (hora && (m = tira(/\s*\bda (tarde|noite|manha)\b/)) && m[1] !== 'manha' && +hora.slice(0, 2) < 12) hora = pad(+hora.slice(0, 2) + 12) + hora.slice(2);
  // o dia; "até sexta" é prazo
  const ATE = '[, ]*\\b(ate\\s+(?:o\\s+|a\\s+)?)?(?:n[oa]s?\\s+|para\\s+|pra\\s+)?';
  if ((m = tira(new RegExp(ATE + '(depois de amanha|amanha|hoje)\\b')))) data = mais(m[2] === 'hoje' ? 0 : m[2] === 'amanha' ? 1 : 2);
  else if ((m = tira(new RegExp(ATE + '(?:proxim[ao]\\s+)?(' + D.join('|') + ')(?:[- ]feira)?(?:\\s+que vem)?\\b')))) data = mais((D.indexOf(m[2]) - base.getDay() + 7) % 7 || 7);
  else if ((m = tira(new RegExp(ATE + '(?:dia\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?\\b')))) { const a = m[4] ? (+m[4] < 100 ? 2000 + +m[4] : +m[4]) : base.getFullYear(), d = new Date(a, m[3] - 1, +m[2], 12); if (d.getDate() === +m[2] && d.getMonth() === m[3] - 1) { if (!m[4] && iso(d) < hoje) d.setFullYear(a + 1); data = iso(d); } }
  else if ((m = tira(new RegExp(ATE + 'dia\\s+(\\d{1,2})\\b')))) for (let k = 0; k < 13 && !data; k++) { const d = new Date(base.getFullYear(), base.getMonth() + k, +m[2], 12); if (d.getDate() === +m[2] && iso(d) >= hoje) data = iso(d); }
  prazo = !!(m && m[1] && data);
  let titulo = resto.replace(/^(?:nova,?\s+)?(?:marca(?:r|e)?|agenda(?:r)?|agende|anota(?:r)?|anote|coloca(?:r)?|coloque|p[õo]e|lembra(?:r)? de)\s+(?:na (?:minha )?agenda\s*:?\s*)?/i, '').replace(/^[\s,:-]+|[\s,:-]+$/g, '').replace(/\s+(?:e|[àa]s|at[ée]|no|na|para|pra|em)$/i, '').trim();
  if (titulo) titulo = titulo[0].toUpperCase() + titulo.slice(1);
  return { titulo, data, hora, hora_fim: hora_fim > hora ? hora_fim : '', prazo, categoria: agendaCategoria(titulo) };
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
