const { isLocked } = require('./security');

const normalizar = texto => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function visivel(it) {
  const r = it.ret;
  return it.nome && !it.senha && it.ativo !== false && r &&
    [r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w > 4 && r.h > 4;
}

function procurar(itens, termo) {
  const alvo = normalizar(termo);
  const candidatos = itens.filter(visivel);
  if (!alvo) return [];
  const exatos = candidatos.filter(it => normalizar(it.nome) === alvo);
  return exatos.length ? exatos : candidatos.filter(it => normalizar(it.nome).includes(alvo));
}
function limitar(a, b) {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 4 && height > 4 ? { x, y, width, height } : null;
}

function criarDestaque({ BrowserWindow, screen, url, frente }) {
  let janela = null, timer, alvoAtual, geracao = 0;
  function limpar() {
    geracao++;
    clearTimeout(timer);
    alvoAtual = null;
    if (janela && !janela.isDestroyed()) janela.destroy();
    janela = null;
    return { ok: true };
  }
  function conferir(hwnd, retangulo) {
    if (!alvoAtual) return;
    if (isLocked() || String(hwnd) !== alvoAtual.hwnd || (alvoAtual.retangulo && retangulo !== alvoAtual.retangulo)) limpar();
  }
  async function destacar({ termo, modo = 'controle' } = {}) {
    limpar();
    const id = geracao;
    const visao = require('./visao');
    termo = String(termo || '').trim().slice(0, 150);
    if (!termo && modo !== 'erros') throw Error('Informe o nome ou trecho que devo destacar.');
    const leitura = await visao.lerDestaque();
    if (id !== geracao || isLocked()) throw Error('Destaque cancelado.');
    const expressao = /\b(erro|error|falha|failed|warning|aviso)\b/;
    const itens = [...leitura.itens, ...leitura.rotulos];
    const encontrados = modo === 'erros' ? itens.filter(it => visivel(it) && expressao.test(normalizar(it.nome))) : procurar(itens, termo);
    if (!encontrados.length) return { total: 0 };
    const hwnd = String(leitura.janela.hwnd);
    const estado = frente();
    if (hwnd !== estado.hwnd || estado.cheia) throw Error('Mantenha o programa em primeiro plano e fora do modo tela cheia.');
    const fisica = r => ({x:r.x,y:r.y,width:r.w,height:r.h});
    const monitores = screen();
    const areaJanela = monitores.screenToDipRect(null, fisica(leitura.janela.ret));
    const display = monitores.getDisplayMatching(areaJanela);
    const bounds = display.bounds;
    const caixas = [];
    for (const item of encontrados.slice(0, 15)) {
      const dip = monitores.screenToDipRect(null, fisica(item.ret));
      const dentro = limitar(dip, areaJanela);
      const caixa = dentro && limitar(dentro, bounds);
      if (!caixa) continue;
      const marca = {x:caixa.x-bounds.x,y:caixa.y-bounds.y,w:caixa.width,h:caixa.height,nome:item.nome.slice(0,120)};
      if (caixas.some(m => m.x===marca.x && m.y===marca.y && m.w===marca.w && m.h===marca.h)) continue;
      caixas.push(marca);
      if (caixas.length === 5) break;
    }
    if (!caixas.length) return { total: 0 };
    alvoAtual = { hwnd, retangulo: estado.retangulo };
    const nova = janela = new BrowserWindow({
      ...bounds, frame:false, transparent:true, focusable:false, show:false, skipTaskbar:true, hasShadow:false,
      maximizable:false, minimizable:false, resizable:false, movable:false, fullscreenable:false,
      backgroundColor:'#00000000',
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
    });
    nova.setIgnoreMouseEvents(true);
    nova.setAlwaysOnTop(true, 'floating');
    nova.setContentProtection(true);
    nova.webContents.setWindowOpenHandler(() => ({action:'deny'}));
    nova.webContents.on('will-navigate', evento => evento.preventDefault());
    try { await nova.loadURL(url() + 'destaque.html#' + encodeURIComponent(JSON.stringify(caixas))); } catch (erro) {
      if (id === geracao) limpar();
      throw erro;
    }
    if (id !== geracao || nova.isDestroyed() || isLocked()) {
      if (id === geracao) limpar();
      return { cancelado: true };
    }
    const ultimo = frente();
    if (ultimo.cheia || ultimo.hwnd !== hwnd || ultimo.retangulo !== estado.retangulo) {
      limpar();
      throw Error('A janela mudou durante a leitura. Tente novamente.');
    }
    nova.showInactive();
    timer = setTimeout(limpar, 9000);
    return { total: caixas.length, janela: leitura.janela.programa };
  }
  return { destacar, limpar, conferir };
}
module.exports = { criarDestaque, procurar, limitar };
