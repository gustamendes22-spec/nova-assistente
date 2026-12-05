/* NOVA DYNAMIC IDENTITY — o registro central dos modos e das suas cores.
   Uma inteligência, várias especialidades: cada modo tem cor própria; o fundo continua escuro e o núcleo continua branco-azulado
   (o modo só põe um halo da sua cor em volta). Para criar um modo novo basta registrar aqui e rodar
   `node scripts/gerar-tema-modos.js` (gera public/tema-modos.css a partir do tema preto de public/tema.css).
   As cores semânticas (sucesso, aviso, erro, perigo, informação, neutro) NÃO mudam com o modo.
   Funciona no navegador (window.NOVA_IDENTIDADE) e no Node (require) — o gerador e os testes usam o mesmo registro. */
(function (raiz) {
  const MODOS = {
    central: { nome: 'Central', icone: '◈', cor: '#B9C3D0', disponivel: true, ordem: 1,
      descricao: 'O núcleo da NOVA: conversa, voz, assistência pessoal, memória e acesso a tudo.' },
    estudo: { nome: 'Estudo', icone: '📚', cor: '#249D61', disponivel: true, ordem: 2,
      descricao: 'Planos de estudo, aulas, provas, revisões, flashcards e documentos.' },
    trabalho: { nome: 'Trabalho', icone: '🛠', cor: '#C94455', disponivel: true, ordem: 3,
      descricao: 'Escolha com quem trabalhar: Claude ou ChatGPT, abertos aqui na NOVA.' },
    autopilot: { nome: 'Autopilot', icone: '🛰', cor: '#168FA7', disponivel: true, ordem: 4,
      descricao: 'Operações: tarefas autônomas, rotinas, vigias, projetos, incidentes e permissões.' },
    pesquisa: { nome: 'Pesquisa', icone: '🔭', cor: '#8055C7', disponivel: true, ordem: 5,
      descricao: 'Investigações com fontes reais, comparações, conclusões e relatórios.' },
    criativo: { nome: 'Criativo', icone: '✺', cor: '#D47732', disponivel: false, ordem: 6,
      descricao: 'Ideias, conceitos, design e produtos (em preparação: ainda não há ferramentas próprias).' },
  };
  // cores semânticas: independentes do modo (o vermelho do Trabalho é identidade, não erro)
  const SEMANTICAS = { sucesso: '#4dffb0', aviso: '#ffb547', erro: '#ff4d6d', perigo: '#ff2e4d', info: '#6fc3ff', neutro: '#9aa7b8' };

  const hex = h => { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  function rgbHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
    if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
    return [h * 360, s, l];
  }
  function hslRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360; if (!s) { const v = Math.round(l * 255); return [v, v, v]; }
    const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(x => Math.round(x * 255));
  }
  // leva uma cor do tema preto para o matiz do modo, sem mudar o "papel" dela (fundo continua escuro, texto continua claro)
  function rematizar(rgb, corModo) {
    const [, s, l] = rgbHsl(rgb), [hm, sm, lm] = rgbHsl(hex(corModo));
    let s2, l2 = l;
    if (l < .16) s2 = Math.min(Math.max(s, .45), .55) * .8;   // fundos: só um leve tom do modo (o tema preto é neutro, então há um mínimo de cor)
    else if (l > .8) { s2 = Math.min(.55, s * .55); }       // textos claros: quase neutros, com um toque do modo
    else { s2 = Math.min(1, Math.max(.45, sm * 1.05)); l2 = Math.min(.72, Math.max(l * .92, lm + .12)); }   // destaques: a cor do modo, clara o bastante para ler no escuro
    return hslRgb(hm, s2, l2);
  }
  // as variáveis de identidade de cada modo (componentes novos usam estas; os antigos mudam pelos canais do tema)
  function identidade(id) {
    const m = MODOS[id]; const [h, s, l] = rgbHsl(hex(m.cor));
    const c = (dl, ds = 0) => hslRgb(h, Math.max(0, Math.min(1, s + ds)), Math.max(0, Math.min(1, l + dl)));
    const css = v => `rgb(${v.join(',')})`, ch = v => v.join(',');
    const principal = c(0), clara = c(.16, .05), escura = c(-.16), brilho = c(.24, .1);
    return {
      '--id-rgb': ch(principal), '--id-clara-rgb': ch(clara), '--id-principal': css(principal), '--id-secundaria': css(escura), '--id-destaque': css(clara),
      '--id-brilho': css(brilho), '--id-borda': `rgba(${ch(clara)},.38)`, '--id-fundo-ativo': `rgba(${ch(principal)},.16)`, '--id-progresso': css(clara),
      '--id-gradiente': `linear-gradient(135deg, rgb(${ch(clara)}), rgb(${ch(escura)}))`, '--id-halo': `rgba(${ch(brilho)},.42)`, '--id-halo-forca': id === 'central' ? '.12' : '.8',
    };
  }
  const API = { MODOS, SEMANTICAS, rematizar, identidade, hex, rgbHsl, hslRgb,
    lista: () => Object.entries(MODOS).map(([id, m]) => ({ id, ...m })).sort((a, b) => a.ordem - b.ordem),
    disponiveis: () => API.lista().filter(m => m.disponivel) };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (raiz) raiz.NOVA_IDENTIDADE = API;
})(typeof window !== 'undefined' ? window : null);
