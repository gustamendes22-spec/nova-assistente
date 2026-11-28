/* NOVA — "disse que ia fazer e não fez": detecta quando a IA promete uma ação ("vou perguntar ao Claude",
   "já vou tocar", "um momento") sem chamar nenhuma ferramenta, e faz ela executar na hora.
   Vale para o modo Live (nova-extra.js usa novaPrometeuSemFazer) e para o modo normal (abaixo). */
(function (root) {
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const VERBO = '(perguntar|consultar|ver|verificar|checar|conferir|pesquisar|procurar|buscar|abrir|tocar|colocar|baixar|clonar|analisar|instalar|criar|fazer|mandar|enviar|executar|rodar|iniciar|comecar|preparar|montar|salvar|anotar|ligar|desligar|pedir|chamar)';
  const GER = '(pergunt|consult|verific|chec|confer|pesquis|procur|busc|abr|toc|coloc|baix|clon|analis|instal|cri|faz|mand|envi|execut|rod|inici|prepar|mont|salv|anot|lig|deslig|ped|cham)(ando|endo|indo)';
  const PROMESSA = new RegExp(`(^|[.!,] ?)(ok[,.!]? |certo[,.!]? |claro[,.!]? |beleza[,.!]? |ta bom[,.!]? |perfeito[,.!]? )*(eu )?(ja )?(vou|irei|vou ja|estou|to|ja estou) (agora )?(te )?(${VERBO}|${GER})|\\b(um momento|so um (momento|instante|segundinho)|deixa (eu|comigo)|aguarde|ja ja|um instante)\\b`);
  function prometeuSemFazer(texto) {
    const t = norm(texto);
    if (!t || t.length > 400) return false;
    if (/\?\s*$/.test(t)) return false;                                  // terminou perguntando: está esperando o usuário
    if (/\b(nao (vou|consigo|posso)|nao da|precisa(ria)? (que voce|voce)|voce precisa|quer que eu)\b/.test(t)) return false;
    return PROMESSA.test(t);
  }
  // disse que JÁ fez ("lembrete agendado", "criei", "anotei") — vale mesmo terminando com pergunta ("precisa de mais algo?")
  const FEITO = /\b(agendei|criei|recriei|anotei|salvei|marquei|adicionei|programei|configurei|registrei|cadastrei|enviei|mandei|baixei|instalei|apaguei|removi|desliguei)\b|\b(lembrete|alarme|timer|tarefa|nota|evento|rotina|arquivo|pasta)s? (foi |esta |ja esta |ficou )?(agendad|criad|salv|marcad|anotad|adicionad|programad|registrad|configurad)[oa]s?\b/;
  function disseQueFez(texto) {
    const t = norm(texto);
    if (!t || t.length > 500) return false;
    if (/\b(nao (consegui|foi possivel|deu)|ainda nao|antes de|se voce quiser|quer que eu)\b/.test(t.split(/[?]/)[0]) && !/\b(agendad|criad)/.test(t)) return false;
    return FEITO.test(t);
  }
  const semFazer = t => prometeuSemFazer(t) || disseQueFez(t);
  const api = { prometeuSemFazer, disseQueFez, semFazer };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.novaPrometeuSemFazer = semFazer;

  // modo normal: conta as ferramentas chamadas durante cada pedido
  let usadas = 0, cobrando = false;
  const _ex = root.executeTool;
  root.executeTool = function (...a) { usadas++; return _ex.apply(this, a); };
  const _ask = root.askAI;
  root.askAI = async function (text, ...rest) {
    const antes = usadas;
    const r = await _ask.call(this, text, ...rest);
    // askAI responde falando; o texto da resposta fica no histórico
    let resp = typeof r === 'string' ? r : '';
    try { const h = (typeof history !== 'undefined' && Array.isArray(history)) ? history : null; const last = h && h[h.length - 1]; if (!resp && last && last.role === 'model') resp = (last.parts || []).map(x => x.text || '').join(' '); } catch (_) {}
    if (!cobrando && usadas === antes && semFazer(resp)) {
      cobrando = true;
      try { return await _ask.call(this, '[Sistema: você disse que ia fazer (ou que já fez) isso, mas nenhuma ferramenta foi chamada — nada foi feito de verdade. Faça AGORA chamando a ferramenta certa, sem perguntar de novo. Se não der, diga que não fez.]', ...rest); }
      finally { cobrando = false; }
    }
    return r;
  };
})(typeof window !== 'undefined' ? window : globalThis);
