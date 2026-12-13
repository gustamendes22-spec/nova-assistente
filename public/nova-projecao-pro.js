/* NOVA — Laboratório: PROJEÇÕES PROFISSIONAIS (back-end: src/projecao-pro.js).
   Ligado ao gerador 3D de nova-ferramentas-visuais.js: escolhe "Profissional", acompanha a pesquisa e cada componente,
   lista as projeções salvas e mostra a ficha (componentes, medidas, fontes, modelos de referência, incertezas). */
(function () {
  if (typeof sysCall !== 'function') return;
  const D = document;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = r && r.result !== undefined ? r.result : r; if (x && x.error) throw new Error(x.error); return x || {}; };
  const el = (tag, cls, txt) => { const e = D.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const css = el('style');
  css.textContent = `
  .npro{display:flex;flex-direction:column;gap:8px;margin-top:10px}
  .npro h3,.npro h4{margin:6px 0 2px}.npro h4{font-size:12.5px;opacity:.85}
  .npro .npro-barra{height:6px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden}
  .npro .npro-barra i{display:block;height:100%;width:0;background:var(--id-destaque,#7fd4ff);transition:width .6s}
  .npro .npro-comp{display:flex;gap:6px;align-items:flex-start;font-size:12.5px;padding:5px 0;border-top:1px solid rgba(255,255,255,.06)}
  .npro .npro-comp b{font-weight:600}.npro .npro-comp small{display:block;opacity:.7}
  .npro .npro-comp button{margin-left:auto;font-size:11.5px;padding:2px 7px}
  .npro .npro-st{flex:none;width:9px;height:9px;border-radius:50%;margin-top:4px;background:#555}
  .npro .npro-st.pronto{background:#4fd18b}.npro .npro-st.modelando{background:var(--id-destaque,#7fd4ff);animation:nproP 1s infinite alternate}.npro .npro-st.erro{background:#ff8a7a}
  @keyframes nproP{to{opacity:.3}}
  .npro a{color:var(--id-destaque,#7fd4ff);cursor:pointer;text-decoration:underline;font-size:12.5px;word-break:break-word}
  .npro ul{margin:2px 0;padding-left:16px;font-size:12.5px}.npro li{margin:2px 0}
  .npro .npro-acoes{display:flex;gap:6px;flex-wrap:wrap}`;
  D.head.append(css);
  const abrirLink = u => { try { sysCall('abrir_site', { url: u }); } catch (_) {} };
  let poll = 0, ativo = null;   // ativo = { id, caixa, carregar, aoFim }

  function lista(ul, itens, render) { ul.replaceChildren(...itens.map(x => { const li = el('li'); render(li, x); return li; })); }
  // ficha da projeção aberta: componentes (com "Refazer"), medidas, fontes, modelos de referência e prontos, incertezas
  function ficha(caixa, a, carregar) {
    const f = a.ficha || {}; caixa.replaceChildren();
    caixa.append(el('h3', '', 'Ficha · ' + a.titulo));
    if (f.resumo) caixa.append(el('p', '', f.resumo));
    caixa.append(el('small', '', `Medidas: ${f.dimensoes_mm.map(n => Math.round(n * 10) / 10).join(' × ')} mm (largura × altura × profundidade)${f.orientacao ? ' · ' + f.orientacao : ''}`));
    caixa.append(el('h4', '', `Componentes (${f.componentes.length})`));
    for (const c of f.componentes) {
      const linha = el('div', 'npro-comp'), st = el('span', 'npro-st ' + (c.estado === 'pronto' ? 'pronto' : c.estado === 'erro' ? 'erro' : c.estado)), info = el('div');
      info.append(el('b', '', c.nome), el('small', '', [c.funcao, c.material, c.medidas_mm && c.medidas_mm.map(n => Math.round(n)).join('×') + ' mm', c.pecas ? c.pecas + ' peças' : '', c.erro].filter(Boolean).join(' · ')));
      const b = el('button', '', 'Refazer'); b.type = 'button'; b.title = 'Modelar este componente de novo (pode dizer o que mudar)';
      b.onclick = async () => { const p = prompt(`O que mudar em "${c.nome}"? (pode deixar vazio)`, ''); if (p === null) return;
        try { await sys('projecao_pro_refazer', { id: a.id, componente: c.id, pedido: p }); acompanhar(a.id, caixa, carregar); } catch (e) { alert(e.message); } };
      linha.append(st, info, b); caixa.append(linha);
    }
    if ((f.modelos_prontos || []).length) {
      caixa.append(el('h4', '', 'Modelos prontos com licença livre (dá para projetar)'));
      const ul = el('ul'); lista(ul, f.modelos_prontos, (li, m) => { const x = el('a', '', `${m.nome} · ${m.fonte}`); x.onclick = () => carregar(() => m.formato === 'polyhaven' ? { fonte: 'polyhaven', id: m.id, titulo: m.nome, sub: 'Poly Haven · CC0' } : { fonte: 'url', url: m.url, titulo: m.nome, sub: m.fonte }); li.append(x); }); caixa.append(ul);
    }
    if ((f.modelos_referencia || []).length) {
      caixa.append(el('h4', '', 'Modelos 3D de referência encontrados'));
      const ul = el('ul'); lista(ul, f.modelos_referencia, (li, m) => { const x = el('a', '', m.titulo); x.onclick = () => abrirLink(m.url); li.append(x, el('span', '', ` · ${[m.formato, m.licenca].filter(Boolean).join(' · ')}`)); }); caixa.append(ul);
      caixa.append(el('small', '', 'Para projetar um deles: baixe no site (respeitando a licença) e use "Abrir modelo local".'));
    }
    if ((f.fontes || []).length) {
      caixa.append(el('h4', '', 'Fontes pesquisadas'));
      const ul = el('ul'); lista(ul, f.fontes, (li, x) => { const a2 = el('a', '', x.titulo); a2.onclick = () => abrirLink(x.url); li.append(a2); }); caixa.append(ul);
    }
    if ((f.incertezas || []).length) { caixa.append(el('h4', '', 'O que foi estimado')); const ul = el('ul'); lista(ul, f.incertezas, (li, x) => { li.textContent = x; }); caixa.append(ul); }
  }
  async function abrirProjecao(id, caixa, carregar) {
    const a = await sys('projecao_pro_abrir', { id });
    await carregar(() => ({ fonte: 'gerado', plano: a.plano, titulo: a.titulo, sub: a.sub }));
    ficha(caixa, a, carregar);
    return a;
  }
  // acompanha uma projeção (pesquisa → componentes) até terminar ou pausar
  function acompanhar(id, caixa, carregar) {
    clearTimeout(poll); ativo = { id, caixa, carregar };
    const passo = async () => {
      if (!ativo || ativo.id !== id) return;
      let e; try { e = await sys('projecao_pro_estado', { id }); } catch (err) { caixa.replaceChildren(el('p', '', err.message)); return; }
      const prontos = e.componentes.filter(c => c.estado === 'pronto').length, total = e.componentes.length;
      caixa.replaceChildren();
      caixa.append(el('h3', '', e.nome), el('p', '', e.etapa || ''));
      const barra = el('div', 'npro-barra'), i = el('i'); barra.append(i); caixa.append(barra);
      i.style.width = (e.estado === 'pesquisando' ? 6 : 10 + 90 * prontos / Math.max(1, total)) + '%';
      caixa.append(el('small', '', `${e.nome_agente}${e.modelo ? ' · ' + e.modelo : ''} · ${total ? prontos + ' de ' + total + ' componentes' : 'pesquisando'}`));
      for (const c of e.componentes) { const l = el('div', 'npro-comp'); l.append(el('span', 'npro-st ' + c.estado), el('div', '', `${c.nome}${c.pecas ? ' · ' + c.pecas + ' peças' : ''}${c.erro ? ' · ' + c.erro : ''}`)); caixa.append(l); }
      const ac = el('div', 'npro-acoes'); caixa.append(ac);
      if (e.rodando) { const b = el('button', '', 'Pausar'); b.type = 'button'; b.onclick = async () => { b.disabled = true; await sys('projecao_pro_cancelar', { id }); }; ac.append(b); }
      else if (e.estado === 'pausada' || e.estado === 'incompleta' || e.estado === 'erro') { const b = el('button', '', 'Continuar'); b.type = 'button'; b.onclick = async () => { try { await sys('projecao_pro_continuar', { id }); acompanhar(id, caixa, carregar); } catch (err) { alert(err.message); } }; ac.append(b); }
      if (prontos) { const b = el('button', '', e.rodando ? 'Ver o que já saiu' : 'Projetar'); b.type = 'button'; b.onclick = () => abrirProjecao(id, caixa, carregar).catch(err => alert(err.message)); ac.append(b); }
      if (e.rodando) poll = setTimeout(passo, 4000);
      else if (e.estado === 'pronta' || (e.estado === 'incompleta' && prontos)) { ativo = null; abrirProjecao(id, caixa, carregar).catch(() => {}); atualizarLista(); }
    };
    passo();
  }
  let atualizarLista = () => {};
  // montado pelo gerador 3D: "Minhas projeções" + área da ficha/andamento
  function painel(menu, carregar) {
    const bloco = el('div', 'npro'); menu.append(bloco);
    const sel = el('select'); sel.setAttribute('aria-label', 'Minhas projeções profissionais');
    const ac = el('div', 'npro-acoes'), abrir = el('button', '', 'Abrir'), apagar = el('button', '', 'Tirar da lista');
    abrir.type = apagar.type = 'button'; ac.append(abrir, apagar);
    const caixa = el('div', 'npro');
    bloco.append(el('h3', '', 'Minhas projeções profissionais'), sel, ac, caixa);
    atualizarLista = async () => {
      let l; try { l = await sys('projecao_pro_listar', {}); } catch (_) { return; }
      sel.replaceChildren(...(l.itens.length ? l.itens.map(x => new Option(`${x.nome} · ${x.estado}${x.rodando ? ' (rodando)' : ''} · ${x.prontos}/${x.componentes} comp.`, x.id)) : [new Option('Nenhuma ainda', '')]));
      abrir.disabled = apagar.disabled = !l.itens.length; bloco.hidden = false;
      const rodando = l.itens.find(x => x.rodando); if (rodando && (!ativo || ativo.id !== rodando.id)) acompanhar(rodando.id, caixa, carregar);
    };
    abrir.onclick = async () => { if (!sel.value) return; const it = sel.value;
      try { const e = await sys('projecao_pro_estado', { id: it }); if (e.rodando || !e.componentes.some(c => c.estado === 'pronto')) acompanhar(it, caixa, carregar); else { await abrirProjecao(it, caixa, carregar); if (e.estado !== 'pronta') acompanhar(it, caixa, carregar); } } catch (err) { alert(err.message); } };
    apagar.onclick = async () => { if (!sel.value || !confirm('Tirar esta projeção da lista? O arquivo continua guardado na pasta da NOVA.')) return; try { await sys('projecao_pro_apagar', { id: sel.value }); atualizarLista(); } catch (err) { alert(err.message); } };
    atualizarLista();
    return { caixa, fechar: () => { clearTimeout(poll); ativo = null; } };
  }
  async function iniciar({ nome, detalhes, agente, componentes, caixa, carregar }) {
    const r = await sys('projecao_pro_criar', { nome, detalhes, agente, componentes });
    acompanhar(r.id, caixa, carregar); atualizarLista();
    return r;
  }
  window.__novaProjecaoPro = { painel, iniciar, acompanhar };
})();
