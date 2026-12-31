// NOVA — onde fica a janela do robô (entalhe). A janela é transparente e tem SEMPRE o mesmo tamanho; o que muda é a "forma"
// (win.setShape): fora dela o Windows não desenha nem recebe o mouse. Antes a janela mudava de tamanho em cada troca, e o
// Windows mostrava o desenho velho esticado no lugar novo por um instante: era o tranco no começo da transição.
// Só o painel de navegação (nav), que fica do lado, usa outro tamanho de janela.
const NOTCH = { mini: { w: 90, h: 12 }, small: { w: 312, h: 40 }, faixa: { w: 546, h: 40 }, comando: { w: 708, h: 192 }, passos: { w: 604, h: 334 }, cartao: { w: 804, h: 564 }, big: { w: 1056, h: 640 } };   // com espaço para as pontas curvas (robo-gota.css)
const estadoDe = e => e === true ? 'big' : e === false ? 'small' : e === 'nav' || NOTCH[e] ? e : 'small';
const fracao = x => Math.min(1, Math.max(0, x != null && +x >= 0 ? +x : 0.5));   // centro do entalhe, em fração da largura da tela
// tela = { x, y, width, height } do monitor principal; painel = o retângulo do modo nav
function lugar(estado, tela, x, painel) {
  estado = estadoDe(estado);
  if (estado === 'nav' && painel) return { estado, janela: { ...painel }, forma: { x: 0, y: 0, width: painel.width, height: painel.height } };
  const f = fracao(x), cx = tela.x + f * tela.width, s = NOTCH[estado] || NOTCH.small, L = Math.min(NOTCH.big.w, tela.width), w = Math.min(s.w, L);
  const preso = w => Math.round(Math.min(tela.x + tela.width - w, Math.max(tela.x, cx - w / 2)));
  const jx = preso(L);
  return { estado, janela: { x: jx, y: tela.y, width: L, height: NOTCH.big.h }, forma: { x: preso(w) - jx, y: 0, width: w, height: s.h } };
}
// arrastar: devolve a fração nova do centro, sem deixar a barrinha sair da tela
function arrastar(estado, tela, x, dx) {
  const l = lugar(estado, tela, x), w = l.forma.width, ini = l.janela.x + l.forma.x;
  const nx = Math.min(tela.x + tela.width - w, Math.max(tela.x, ini + dx));
  return (nx + w / 2 - tela.x) / tela.width;
}
const formas = new WeakMap();   // a forma atual de cada janela: repetir a mesma faria o Windows redesenhar à toa
function aplicar(win, l) {
  const b = win.getBounds(), j = l.janela;
  if (b.x !== j.x || b.y !== j.y || b.width !== j.width || b.height !== j.height) { if (b.width !== j.width || b.height !== j.height) { win.setShape([]); formas.delete(win); } win.setBounds(j); }
  const nova = l.estado === 'nav' ? [] : [l.forma], k = JSON.stringify(nova);
  if (formas.get(win) !== k) { formas.set(win, k); win.setShape(nova); }
  return l.forma;
}
module.exports = { NOTCH, lugar, arrastar, aplicar, estadoDe };
