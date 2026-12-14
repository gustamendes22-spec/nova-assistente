(() => {
  if (!DESK) { $('btnCotacao').hidden = true; return; }
  const formatos = '.jpg,.jpeg,.png,.webp,.gif,.pdf,.docx,.xlsx,.xls,.xlsm,.pptx,.txt,.csv';
  const secao = document.createElement('div');
  secao.id = 'novaCotacao';
  secao.className = 'modal';
  secao.innerHTML = `
    <style>
      #novaCotacao{z-index:36}
      #novaCotacao .card{width:min(920px,95vw);max-width:none}
      #novaCotacao .cot-topo{display:flex;justify-content:space-between;align-items:center}
      #novaCotacao textarea{width:100%;min-height:95px;resize:vertical;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:10px}
      #novaCotacao select,#novaCotacao input{margin-top:4px}
      #novaCotacao .cot-campos{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
      #novaCotacao .cot-ofertas,.cot-itens{display:grid;gap:8px}
      #novaCotacao article{border:1px solid var(--line);border-radius:8px;padding:10px;overflow-wrap:anywhere}
      #novaCotacao .cot-ofertas{margin-top:7px;gap:5px}
      #novaCotacao a{color:var(--cyan2)}
      #novaCotacao pre{white-space:pre-wrap;overflow-wrap:anywhere}
      #novaCotacao [hidden]{display:none!important}
    </style>
    <div class="card" role="dialog" aria-modal="true" aria-labelledby="cotacaoTitulo">
      <div class="cot-topo"><h3 id="cotacaoTitulo">Cotação</h3><button id="cotFechar" type="button" aria-label="Fechar cotação">✕</button></div>
      <form id="cotForm">
        <label for="cotPedido">O que você quer cotar?</label>
        <textarea id="cotPedido" maxlength="3600" placeholder="Ex.: cote um PC para jogar em 1440p. Já tenho gabinete."></textarea>
        <div class="cot-campos">
          <div><label for="cotAgente">Pesquisa com</label><select id="cotAgente"><option value="codex">Codex</option><option value="claude">Claude Code</option></select></div>
          <div><label for="cotOrcamento">Orçamento em R$ (opcional)</label><input id="cotOrcamento" type="number" min="0.01" max="10000000" step="0.01"></div>
          <div><label for="cotCep">CEP do frete (opcional)</label><input id="cotCep" inputmode="numeric" maxlength="9" placeholder="00000-000"></div>
        </div>
        <label for="cotArquivos">Fotos ou arquivos (até 8 de 30 MB)</label>
        <input id="cotArquivos" type="file" multiple accept="${formatos}">
        <p class="sub">Os arquivos selecionados serão usados pelo agente escolhido na pesquisa. Por voz, diga “NOVA, cote as peças deste PC com o Codex”. Para iniciar, diga “NOVA, pesquisar preços”.</p>
        <div class="btns"><button id="cotEnviar" class="primary" type="submit">Pesquisar preços</button><button id="cotCancelar" type="button" hidden>Cancelar pesquisa</button><button id="cotCsv" type="button" hidden>Baixar CSV</button></div>
      </form>
      <p id="cotStatus" role="status" class="sub"></p>
      <div id="cotResultado" class="cot-itens"></div>
    </div>`;
  document.body.append(secao);
  const pedido = $('cotPedido'), agente = $('cotAgente'), estado = $('cotStatus'), saida = $('cotResultado');
  const inicio = $('cotEnviar'), cancelar = $('cotCancelar'), csv = $('cotCsv');
  let ref = null, timer = 0, tarefa = 0, relat = null, abridor = null;
  const brl = new Intl.NumberFormat('pt-BR', { style:'currency', currency:'BRL' });
  const dinheiro = c => brl.format(c/100);
  const estoques = { disponivel:'Em estoque', esgotado:'Esgotado', desconhecido:'Estoque a confirmar' };
  function adicionar(alvo, tag, texto) {
    const elem = document.createElement(tag); elem.textContent = texto; alvo.append(elem); return elem;
  }
  function link(alvo, nome, url) {
    try {
      const u = new URL(url); if (u.protocol !== 'https:') return;
      const a = adicionar(alvo, 'a', nome); a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    } catch (_) {}
  }
  function ocupada(valor) {
    inicio.disabled = valor; cancelar.hidden = !valor || !ref;
    for (const campo of $('cotForm').querySelectorAll('input,textarea,select')) campo.disabled = valor;
  }
  function mostrarResultado(r) {
    saida.replaceChildren();
    relat = r.relatorio || null; csv.hidden = !relat?.itens.length;
    if (r.texto) { adicionar(saida,'pre',r.texto); return; }
    if (!relat) return;
    const info = relat.encontrados
      ? `${dinheiro(relat.subtotal)} nas menores ofertas em estoque para ${relat.encontrados} de ${relat.itens.length} itens, sem frete.`
      : 'Ainda não há ofertas em estoque para itens confirmados.';
    adicionar(saida, 'p', info + (ref?.limite ? ` Teto ${dinheiro(ref.limite)}${relat.subtotal > ref.limite ? ' · acima do orçamento mesmo sem frete' : ''}.` : ''));
    for (const i of relat.itens) {
      const artigo = adicionar(saida,'article','');
      adicionar(artigo,'strong',`${i.quantidade} × ${i.item}${i.modelo && i.modelo !== i.item ? ' · ' + i.modelo : ''}`);
      if (i.situacao !== 'confirmado') adicionar(artigo,'p','Modelo a confirmar.');
      if (i.nota) adicionar(artigo,'p',i.nota);
      if (!i.ofertas.length) adicionar(artigo,'p','Nenhuma oferta verificada.');
      const lista = adicionar(artigo,'ul',''); lista.className = 'cot-ofertas';
      for (const o of i.ofertas) {
        const linha = adicionar(lista,'li','');
        link(linha, o.loja, o.url);
        linha.append(document.createTextNode(` · ${dinheiro(o.preco)}${o.modelo ? ' · ' + o.modelo : ''} · ${estoques[o.estoque]} · ${o.frete === null ? 'frete a confirmar' : 'frete ' + dinheiro(o.frete)}`));
      }
    }
    for (const [titulo, valores] of [['Verificações de compatibilidade',relat.compatibilidade],['O que falta confirmar',relat.perguntas],['Observações',relat.observacoes]]) {
      if (!valores.length) continue;
      adicionar(saida,'strong',titulo);
      const ul = adicionar(saida,'ul',''); valores.forEach(v => adicionar(ul,'li',v));
    }
    if (relat.fontes.length) {
      adicionar(saida,'strong','Fontes da pesquisa');
      const ul = adicionar(saida,'ul',''); relat.fontes.forEach(f => link(adicionar(ul,'li',''),f.nome,f.url));
    }
  }
  async function acompanhar(id, falhas = 0) {
    if (!ref || id !== tarefa) return;
    try {
      const r = await sysCall('cotacao_resultado', ref);
      if (id !== tarefa) return;
      if (r.estado === 'pesquisando') { timer = setTimeout(() => acompanhar(id), 2200); return; }
      ocupada(false);
      cancelar.hidden = true;
      if (r.estado === 'erro') { estado.textContent = r.erro; return; }
      estado.textContent = `${r.estado === 'parcial' ? 'Resposta do agente sem tabela' : 'Pesquisa concluída'} · ${r.agente}${r.modelo ? ' · ' + r.modelo : ''} · ${new Date(r.pesquisado).toLocaleString('pt-BR')}`;
      mostrarResultado(r);
      if (!secao.classList.contains('open')) addMsg('A cotação terminou. Abra Cotação para ver o resultado.', 'sys');
    } catch (e) {
      if (id !== tarefa) return;
      if (falhas < 3) { timer = setTimeout(() => acompanhar(id, falhas+1), 3000); return; }
      ocupada(false); estado.textContent = e.message;
    }
  }
  const lerArquivo = arquivo => new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Não consegui ler ' + arquivo.name));
    reader.readAsDataURL(arquivo);
  });
  $('cotForm').onsubmit = async ev => {
    ev.preventDefault();
    if (inicio.disabled || window.NovaLocked || window.novaPresenca?.privada) return;
    const arquivos = [...$('cotArquivos').files], texto = pedido.value.trim(), fornecedor = agente.value;
    const cep = $('cotCep').value.trim(), orcamento = $('cotOrcamento').valueAsNumber;
    if (!arquivos.length && !texto) { estado.textContent = 'Descreva o pedido ou anexe uma foto ou arquivo.'; return; }
    if (arquivos.length > 8 || arquivos.some(f => f.size > 30*1024*1024 || !f.size)) { estado.textContent = 'Selecione até oito arquivos não vazios, de até 30 MB cada.'; return; }
    const id = ++tarefa;
    clearTimeout(timer); ref = null; relat = null; csv.hidden = true; saida.replaceChildren();
    ocupada(true);
    estado.textContent = arquivos.length ? 'Preparando os anexos…' : 'Preparando a pesquisa…';
    try {
      const sessao = await sysCall('chat_criar',{ lados:[fornecedor], nome:'Cotação · ' + (texto.slice(0,55) || arquivos[0].name.slice(0,55)) });
      const anexos = [], avisos = [];
      for (const f of arquivos) {
        const anexo = await sysCall('chat_anexar',{ id:sessao.sessao.id, nome:f.name, base64:await lerArquivo(f) });
        anexos.push(anexo.anexo); if (anexo.aviso) avisos.push(anexo.anexo + ' · ' + anexo.aviso);
      }
      ref = await sysCall('cotacao_iniciar',{ id:sessao.sessao.id, agente:fornecedor, pedido:texto, cep, orcamento:Number.isFinite(orcamento)?orcamento:null, anexos });
      ocupada(true);
      estado.textContent = 'Pesquisando preços e disponibilidade…' + (avisos.length ? ' ' + avisos.join(' ') : '');
      acompanhar(id);
    } catch (e) { ocupada(false); estado.textContent = e.message; }
  };
  cancelar.onclick = async () => {
    if (!ref) return;
    try { await sysCall('chat_cancelar', ref); estado.textContent = 'Cancelamento solicitado…'; cancelar.hidden = true; }
    catch (e) { estado.textContent = e.message; }
  };
  csv.onclick = () => {
    if (!relat) return;
    const celula = v => {
      const s = String(v ?? '');
      return '"' + (/^[\s\uFEFF]*[=+@-]/u.test(s) ? "'" : '') + s.replace(/"/g,'""') + '"';
    };
    const linhas = [['Item','Modelo','Quantidade','Loja','Preço unitário','Frete informado','Estoque','Link']];
    for (const i of relat.itens) {
      if (!i.ofertas.length) linhas.push([i.item,i.modelo,i.quantidade]);
      for (const o of i.ofertas) linhas.push([i.item,o.modelo || i.modelo,i.quantidade,o.loja,dinheiro(o.preco),o.frete === null ? '' : dinheiro(o.frete),estoques[o.estoque],o.url]);
    }
    const url = URL.createObjectURL(new Blob(['\ufeff',linhas.map(l => l.map(celula).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a'); a.href = url; a.download = 'cotacao-nova.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  function abrir(texto = '', fornecedor) {
    if (window.NovaLocked || window.novaPresenca?.privada) return false;
    abridor = document.activeElement;
    if (!inicio.disabled) {
      if (texto) pedido.value = texto.slice(0,3600);
      if (fornecedor) agente.value = fornecedor;
    }
    secao.classList.add('open');
    (inicio.disabled ? $('cotFechar') : pedido).focus();
    return true;
  }
  function fechar() { secao.classList.remove('open'); abridor?.focus?.(); }
  $('btnCotacao').onclick = () => abrir();
  $('cotFechar').onclick = fechar;
  secao.addEventListener('click', e => { if (e.target === secao) fechar(); });
  secao.addEventListener('keydown', e => { if (e.key === 'Escape') fechar(); });
  window.novaAbrirCotacao = abrir;
  window.novaCapturarCotacao = raw => {
    const entrada = String(raw || '').trim();
    const t = window.NovaEscuta.chamado(entrada, cfg.name) ?? entrada;
    const n = norm(t).replace(/^\s*(?:por favor[, ]+)?/,'');
    if (secao.classList.contains('open') && /^(?:pesquisar precos|pesquise os precos|pode pesquisar|comece a cotacao)[.!?]?$/.test(n)) {
      if (!inicio.disabled) $('cotForm').requestSubmit();
      return true;
    }
    if (!/^(?:(?:abre|abra|abrir) (?:a )?(?:tela de )?cotacao\b|cot(?:a|e|ar)\b|(?:faz|faca|fazer|quero|prepare|preparar|gera|gere|gerar) (?:uma |a )?cotacao\b)/.test(n)) return false;
    const fornecedor = /claude(?: code)?\b/.test(n) ? 'claude' : /\bcodex\b/.test(n) ? 'codex' : undefined;
    return abrir(/^(abre|abra|abrir)\b/.test(n) ? '' : t, fornecedor);
  };
  LOCAL_TOOLS.abrir_cotacao_itens = async ({ pedido, agente } = {}) => {
    const abriu = abrir(pedido, agente === 'claude' || agente === 'codex' ? agente : undefined);
    return abriu ? { aberta:true, instrucao:'Diga que abriu a Cotação. O usuário pode conferir a lista, anexar arquivos e clicar em Pesquisar preços.' } : { aberta:false };
  };
  TOOL_DECLS.push({ name:'abrir_cotacao_itens',
    description:'Abre a Cotação se o usuário pedir cotação comercial de peças de PC, equipamentos ou outros produtos, com ou sem anexo. Não use para moeda ou bolsa. Prepare o pedido inteiro que o usuário disse. Requer que ele possa conferir o pedido e acionar a pesquisa na tela.',
    parameters:{ type:'OBJECT', properties:{ pedido:{ type:'STRING' }, agente:{ type:'STRING', enum:['codex','claude'] } } } });
})();
