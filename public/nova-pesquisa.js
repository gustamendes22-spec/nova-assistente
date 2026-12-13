/* NOVA PESQUISA (modo roxo) — investigações com fontes reais.
   A busca é a que a NOVA já tem (window.novaGrounded: Google pelo Gemini; sem cota, a busca da própria NOVA e a IA só
   organiza). O servidor (src/pesquisa.js) guarda histórico, fontes, achados (CONFIRMADO só com fonte, HIPÓTESE,
   LACUNA, CONCLUSÃO da IA) e as suas conclusões; compara, gera relatório e guarda conclusão na memória. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const quando = iso => { try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  const confirmar = (t, v) => (typeof askConfirm === 'function' ? askConfirm(t, v) : Promise.resolve(confirm(t)));

  const css = el('style');
  css.textContent = `
  .side.pesq{left:0;right:auto;width:min(720px,97vw);transform:translateX(-102%);border-left:none;border-right:1px solid var(--id-borda)}
  .side.pesq.open{transform:none} .pesq .corpo{padding:14px 18px;overflow:auto;display:grid;gap:12px;align-content:start;flex:1}
  .pesq header h2{color:var(--id-destaque)} .pesq textarea,.pesq input[type=text]{width:100%;box-sizing:border-box;background:rgba(0,0,0,.3);border:1px solid var(--id-borda);border-radius:10px;color:inherit;padding:9px;font:inherit;font-size:13px}
  .pesq textarea{min-height:64px;resize:vertical} .pesq [hidden]{display:none!important} .pesq .linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center} .pesq .sub{font-size:11.5px;opacity:.68}
  .pesq .caixa{border:1px solid var(--id-borda);border-radius:12px;padding:12px;display:grid;gap:8px;background:var(--id-fundo-ativo)} .pesq .caixa h4{margin:0;font-size:11px;letter-spacing:.16em;color:var(--id-destaque)}
  .pesq button.pri{background:var(--id-principal);border-color:var(--id-principal);color:#fff}
  .pesq .it{font-size:12.5px;padding:8px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.08);cursor:pointer;display:flex;gap:8px;align-items:flex-start} .pesq .it:hover{border-color:var(--id-destaque)}
  .pesq .chip{font-size:10.5px;padding:2px 8px;border-radius:999px;border:1px solid var(--id-borda);cursor:pointer;opacity:.8} .pesq .chip.on{opacity:1;background:var(--id-fundo-ativo);color:var(--id-destaque)}
  .pesq .ach{font-size:12.5px;line-height:1.45;padding:3px 0} .pesq .ach sup a{color:var(--id-destaque);cursor:pointer;margin-left:2px}
  .pesq .tag{font-size:10px;letter-spacing:.12em;padding:2px 7px;border-radius:6px;margin-right:6px}
  .pesq .t-conf{color:var(--sem-sucesso);border:1px solid var(--sem-sucesso)} .pesq .t-hip{color:var(--sem-aviso);border:1px solid var(--sem-aviso)} .pesq .t-lac{color:var(--sem-neutro);border:1px solid var(--sem-neutro)} .pesq .t-conc{color:var(--id-destaque);border:1px solid var(--id-destaque)}
  .pesq .cmp{display:grid;grid-template-columns:1fr 1fr;gap:10px} .pesq .cmp > div{border:1px solid var(--id-borda);border-radius:10px;padding:10px;font-size:12px;display:grid;gap:4px;align-content:start}
  .pesq .girando{display:inline-block;animation:pqGiro 1.2s linear infinite} @keyframes pqGiro{to{transform:rotate(360deg)}}`;
  document.head.append(css);
  const aba = el('aside', 'side plan pesq'); aba.id = 'pesqDrawer';
  aba.innerHTML = `<header><h2>🔭 NOVA PESQUISA</h2><span><button class="iconbtn" id="pqFechar">✕</button></span></header><div class="corpo" id="pqCorpo"></div>`;
  document.body.append(aba);
  const $ = id => document.getElementById(id);
  $('pqFechar').onclick = () => aba.classList.remove('open');
  let filtro = { grupo: '', salvas: false, texto: '' }, marcadas = new Set(), rodando = new Set();

  async function abrir(consulta) {
    for (const o of document.querySelectorAll('.side.open')) if (o !== aba && o.id !== 'drawer') o.classList.remove('open');
    aba.classList.add('open'); await lista();
    if (consulta) { $('pqQ').value = consulta; return pesquisar(); }
    setTimeout(() => $('pqQ') && $('pqQ').focus(), 150);
    return { aberto: true };
  }
  async function lista() {
    const c = $('pqCorpo'); const pj = typeof cfg !== 'undefined' && cfg.projetoAtual ? cfg.projetoAtual.nome : '';
    let r = { pesquisas: [], grupos: {}, em_andamento: 0 };
    try { r = await sys('pesquisa_listar', { salvas: filtro.salvas || undefined, texto: filtro.texto || undefined, ...(filtro.grupo.startsWith('📁 ') ? { projeto: filtro.grupo.slice(2) } : filtro.grupo.startsWith('# ') ? { assunto: filtro.grupo.slice(2) } : {}) }); } catch (e) { c.innerHTML = '⚠ ' + esc(e.message); return; }
    const semBusca = !window.novaGrounded;
    let motor = { motor: 'nova', modelo: '' }; try { motor = await sys('codex_pesquisa_config', {}); } catch (_) {}
    c.innerHTML = `<div class="caixa"><h4>NOVA INVESTIGAÇÃO</h4><textarea id="pqQ" placeholder="O que você quer investigar? (ex.: qual banco de dados é melhor para um ERP pequeno, comparando custo e segurança)"></textarea>
      <div class="linha"><input type="text" id="pqAss" placeholder="assunto (opcional)" style="flex:1"><input type="text" id="pqProj" placeholder="projeto (opcional)" value="${esc(pj)}" style="flex:1"><button class="pri" id="pqIr">🔭 Pesquisar</button></div>
      <div class="sub">${semBusca ? '⚠ A pesquisa na internet não está disponível nesta tela.' : 'Fontes reais. Confirmado = tem fonte; o resto aparece como hipótese.'}</div>
      <div class="linha sub">Quem pesquisa: <span class="chip ${motor.motor === 'codex' ? 'on' : ''}" data-motor="codex">Codex · ${esc(motor.modelo)}</span><span class="chip ${motor.motor === 'nova' ? 'on' : ''}" data-motor="nova">IAs da NOVA (Gemini/Groq)</span>
        <span>${motor.motor === 'codex' ? 'usa a cota do ChatGPT; se o Codex estiver ocupado, vai pelas IAs da NOVA' : 'usa as cotas grátis'}</span></div></div>
      ${rodando.size ? `<div class="caixa"><h4>EM ANDAMENTO</h4>${[...rodando].map(q => `<div class="sub"><span class="girando">◌</span> ${esc(q)}</div>`).join('')}</div>` : ''}
      <div class="linha"><input type="text" id="pqBusca" placeholder="procurar no histórico" value="${esc(filtro.texto)}" style="flex:1"><span class="chip ${filtro.salvas ? 'on' : ''}" id="pqSalvas">★ salvas</span>
        <span class="chip ${!filtro.grupo ? 'on' : ''}" data-g="">todas</span>${Object.entries(r.grupos).map(([g, n]) => `<span class="chip ${filtro.grupo === g ? 'on' : ''}" data-g="${esc(g)}">${esc(g)} · ${n}</span>`).join('')}</div>
      <div class="caixa"><h4>HISTÓRICO (${r.pesquisas.length})${marcadas.size ? ` · <button id="pqCmp">⚖ Comparar ${marcadas.size}</button> <button id="pqRelM">📄 Relatório das marcadas</button>` : ''}</h4>
        ${r.pesquisas.map(p => `<div class="it" data-id="${p.id}"><input type="checkbox" class="pqMk" value="${p.id}" ${marcadas.has(p.id) ? 'checked' : ''} title="marcar para comparar"><span style="flex:1">${p.salva ? '★ ' : ''}${esc(p.pergunta)}<br><span class="sub">${quando(p.criado)} · ${p.estado === 'concluida' ? `${p.fontes} fonte(s) · ${p.confirmados} confirmado(s) · ${p.hipoteses} hipótese(s)` : p.estado === 'falhou' ? '⚠ falhou' : 'em andamento'}${p.projeto ? ' · 📁 ' + esc(p.projeto) : ''}${p.assunto ? ' · # ' + esc(p.assunto) : ''}</span></span></div>`).join('') || '<div class="sub">Nenhuma pesquisa ainda.</div>'}</div>`;
    $('pqIr').onclick = pesquisar;
    c.querySelectorAll('[data-motor]').forEach(x => x.onclick = async () => { try { await sys('codex_pesquisa_config', { motor: x.dataset.motor }); } catch (e) { fala(e.message); } lista(); });
    $('pqQ').onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) pesquisar(); };
    let bt = null; $('pqBusca').oninput = e => { clearTimeout(bt); bt = setTimeout(() => { filtro.texto = e.target.value.trim(); lista(); }, 350); };
    $('pqSalvas').onclick = () => { filtro.salvas = !filtro.salvas; lista(); };
    c.querySelectorAll('[data-g]').forEach(x => x.onclick = () => { filtro.grupo = x.dataset.g; lista(); });
    c.querySelectorAll('.pqMk').forEach(x => { x.onclick = e => e.stopPropagation(); x.onchange = () => { x.checked ? marcadas.add(x.value) : marcadas.delete(x.value); lista(); }; });
    c.querySelectorAll('.it[data-id]').forEach(x => x.onclick = () => ver(x.dataset.id));
    const cm = $('pqCmp'); if (cm) cm.onclick = comparar;
    const rm = $('pqRelM'); if (rm) rm.onclick = () => relatorio([...marcadas]);
  }

  async function pesquisar() {
    const q = $('pqQ').value.trim(); if (!q) return $('pqQ').focus();
    if (!window.novaGrounded) { fala('A pesquisa na internet não está disponível nesta tela.'); return { erro: 'sem pesquisa' }; }
    const p = await sys('pesquisa_criar', { pergunta: q, assunto: $('pqAss').value, projeto: $('pqProj').value });
    rodando.add(q); lista(); fala('Pesquisando. Te aviso quando terminar.');
    const prompt = `Data de hoje: ${new Date().toLocaleDateString('pt-BR')}. Investigue na internet, com informações atuais e reais:\n${q}\n\n` +
      'Regras: não invente dados nem fontes. Cada fato confirmado precisa dizer de onde veio: use o número do resultado entre colchetes, como [2], quando os resultados vierem numerados; senão, escreva o site entre parênteses, como (fonte: site.com.br). O que não tiver fonte vai em HIPÓTESES. Se algo não for encontrado, diga em LACUNAS.\n' +
      'Responda EXATAMENTE neste formato, em português do Brasil:\nRESUMO: (2 frases)\nCONFIRMADO:\n- (fato com fonte)\nHIPÓTESES:\n- (o que é provável mas não confirmado)\nLACUNAS:\n- (o que não encontrei)\nCONCLUSÃO: (a sua conclusão, curta)';
    (async () => {
      let res;
      try {
        // 1º o Codex (modelo leve, busca ao vivo: poupa as cotas grátis); ocupado, sem login ou no limite → o jeito de sempre
        let r = null, nota = '';
        try { const c = await sys('codex_pesquisar', { pergunta: q, prompt }); if (c.ok) r = { text: c.texto, links: c.links, via: 'Codex (' + c.modelo + ')' }; else if (c.aviso && c.motivo !== 'desligado') nota = c.aviso; } catch (e) { nota = e.message; }
        if (!r) r = await window.novaGrounded(prompt, 150000, q);
        res = await sys('pesquisa_resultado', { id: p.id, texto: r.text, fontes: r.links || [], via: r.via });
        if (nota) try { addMsg('ℹ Pesquisa: ' + nota.slice(0, 200), 'sys'); } catch (_) {}
        fala(`Pesquisa pronta: ${res.resumo || q}`.slice(0, 260));
      }
      catch (e) { res = await sys('pesquisa_resultado', { id: p.id, erro: e.message }).catch(() => null); fala('A pesquisa falhou: ' + e.message); }
      rodando.delete(q);
      if (aba.classList.contains('open')) { if (res && res.estado === 'concluida') ver(p.id); else lista(); }
    })();
    return { iniciada: true, id: p.id };
  }

  const TIPO = { confirmado: ['t-conf', 'CONFIRMADO', 'CONFIRMADO'], hipotese: ['t-hip', 'HIPÓTESES', 'HIPÓTESE'], lacuna: ['t-lac', 'NÃO ENCONTRADO', 'FALTA'], conclusao: ['t-conc', 'CONCLUSÃO DA IA', 'IA'] };
  const limpo = t => String(t || '').replace(/\s*\[\d{1,2}\]/g, '').replace(/\s*\(fonte:[^)]*\)/gi, '').trim();   // as fontes aparecem como links ao lado
  async function ver(id) {
    const c = $('pqCorpo'); let p; try { p = await sys('pesquisa_ver', { id }); } catch (e) { c.innerHTML = '⚠ ' + esc(e.message); return; }
    const link = n => { const f = p.fontes.find(x => x.n === n); return f ? `<a data-u="${esc(f.url)}" title="${esc(f.titulo)}">[${n}]</a>` : ''; };
    const grupo = t => p.achados.filter(a => a.tipo === t);
    c.innerHTML = `<div class="linha"><button id="pqVolta">← Pesquisas</button><span style="flex:1"></span><button id="pqSalva">${p.salva ? '★ Salva' : '☆ Salvar'}</button><button id="pqRel">📄 Relatório</button><button id="pqApaga">🗑</button></div>
      <div class="caixa"><h4>PERGUNTA</h4><div>${esc(p.pergunta)}</div><div class="sub">${quando(p.criado)}${p.via ? ' · ' + esc(p.via) : ''}${p.projeto ? ' · 📁 ' + esc(p.projeto) : ''}${p.assunto ? ' · # ' + esc(p.assunto) : ''}</div>
        ${p.estado === 'falhou' ? `<div style="color:var(--sem-erro)">⚠ ${esc(p.erro || 'falhou')}</div>` : ''}${p.aviso ? `<div style="color:var(--sem-aviso)">⚠ ${esc(p.aviso)}</div>` : ''}${p.sem_formato ? '<div class="sub">A resposta não veio no formato pedido: tudo foi tratado como não verificado.</div>' : ''}
        ${p.resumo ? `<div><b>Resumo:</b> ${esc(p.resumo)}</div>` : ''}</div>
      ${['confirmado', 'hipotese', 'lacuna', 'conclusao'].map(t => grupo(t).length ? `<div class="caixa"><h4>${TIPO[t][1]}${t === 'conclusao' ? ' (confira antes de usar)' : ''}</h4>${grupo(t).map(a => `<div class="ach"><span class="tag ${TIPO[t][0]}">${TIPO[t][2]}</span>${esc(limpo(a.texto))}<sup>${a.fontes.map(link).join('')}</sup>${a.nota ? ` <span class="sub">(${esc(a.nota)})</span>` : ''}</div>`).join('')}</div>` : '').join('')}
      ${!p.achados.length && p.texto ? `<div class="caixa"><h4>TEXTO (não verificado)</h4><div class="sub" style="white-space:pre-wrap">${esc(p.texto.slice(0, 4000))}</div></div>` : ''}
      <div class="caixa"><h4>SUAS CONCLUSÕES</h4>${(p.conclusoes || []).map(x => `<div class="ach">👤 ${esc(x.texto)} <span class="sub">${quando(x.quando)}</span></div>`).join('') || '<div class="sub">Nenhuma ainda.</div>'}
        <textarea id="pqConc" placeholder="Sua conclusão sobre esta pesquisa…"></textarea><div class="linha"><button id="pqConcOk">Anotar conclusão</button><button id="pqMem" title="Vira uma memória (região Conhecimento), com as fontes">🧠 Guardar na memória</button></div></div>
      <div class="caixa"><h4>REFERÊNCIAS (${p.fontes.length})</h4>${p.fontes.map(f => `<div class="ach">${f.n}. <a data-u="${esc(f.url)}" style="color:var(--id-destaque);cursor:pointer">${esc(f.titulo)}</a> <span class="sub">${esc(f.dominio)}</span></div>`).join('') || '<div class="sub">A busca não devolveu fontes com endereço.</div>'}</div>`;
    c.querySelectorAll('[data-u]').forEach(a => a.onclick = () => sysCall('abrir_site', { url: a.dataset.u }).catch(() => {}));
    $('pqVolta').onclick = lista;
    $('pqSalva').onclick = async () => { await sys('pesquisa_editar', { id, salva: !p.salva }); ver(id); };
    $('pqRel').onclick = () => relatorio([id]);
    $('pqApaga').onclick = async () => { if (!(await confirmar(`Apagar a pesquisa "${p.pergunta.slice(0, 80)}"? (↶ desfaz)`, 'Posso apagar a pesquisa?'))) return; await sys('pesquisa_apagar', { id }); marcadas.delete(id); lista(); };
    $('pqConcOk').onclick = async () => { const t = $('pqConc').value.trim(); if (!t) return; await sys('pesquisa_concluir', { id, texto: t }); ver(id); };
    $('pqMem').onclick = async () => {
      const sug = $('pqConc').value.trim() || ((p.conclusoes || []).slice(-1)[0] || {}).texto || (grupo('conclusao')[0] || {}).texto || '';
      const t = sug.trim(); if (!t) { fala('Escreva a conclusão no campo acima primeiro.'); return $('pqConc').focus(); }
      if (!(await confirmar(`Guardar na memória (com a data e os sites das fontes)?\n\n${t.slice(0, 500)}`, 'Posso guardar essa conclusão na memória?'))) return;
      try { await sys('pesquisa_para_memoria', { id, texto: t }); fala('Guardei na memória.'); } catch (e) { fala(e.message); }
    };
  }
  async function comparar() {
    const c = $('pqCorpo'); let r; try { r = await sys('pesquisa_comparar', { ids: [...marcadas] }); } catch (e) { fala(e.message); return; }
    c.innerHTML = `<div class="linha"><button id="pqVolta">← Pesquisas</button><span class="sub">Fontes em comum: ${r.fontes_em_comum.length ? r.fontes_em_comum.map(esc).join(', ') : 'nenhuma'}</span></div>
      <div class="cmp">${r.pesquisas.map(p => `<div><b>${esc(p.pergunta)}</b><span class="sub">${quando(p.quando)} · ${p.fontes} fonte(s)</span>${p.resumo ? `<div>${esc(p.resumo)}</div>` : ''}
        <div class="sub" style="margin-top:4px">CONFIRMADO</div>${p.confirmados.map(x => `<div>✓ ${esc(x)}</div>`).join('') || '<div class="sub">—</div>'}
        <div class="sub" style="margin-top:4px">HIPÓTESES</div>${p.hipoteses.map(x => `<div>? ${esc(x)}</div>`).join('') || '<div class="sub">—</div>'}
        <div class="sub" style="margin-top:4px">CONCLUSÕES</div>${p.conclusoes.map(x => `<div>→ ${esc(x)}</div>`).join('') || '<div class="sub">—</div>'}</div>`).join('')}</div>`;
    $('pqVolta').onclick = lista;
  }
  async function relatorio(ids) { try { const r = await sys('pesquisa_relatorio', { ids }); fala('Relatório salvo em Documentos.'); try { addMsg('📄 Relatório: ' + r.salvo, 'sys'); } catch (_) {} } catch (e) { fala('Não consegui salvar: ' + e.message); } }

  window.novaPesquisa = { abrir, pesquisar: q => abrir(q) };
  LOCAL_TOOLS.abrir_pesquisa = async a => { if (window.novaModos) await window.novaModos.entrar('pesquisa', { consulta: a && a.pergunta }); else await abrir(a && a.pergunta); return { aberto: true, instrucao: a && a.pergunta ? 'Diga em 1 frase que a pesquisa começou e aparece no modo Pesquisa.' : 'Diga que o modo Pesquisa está aberto.' }; };
  TOOL_DECLS.push({ name: 'abrir_pesquisa', description: 'MODO PESQUISA: abre o ambiente de investigação (histórico, fontes, comparações, relatórios) e, se vier "pergunta", começa a investigar. Use para "iniciar uma pesquisa sobre…", "investiga…" (pesquisa rápida de um fato continua sendo pesquisar_web).', parameters: { type: 'OBJECT', properties: { pergunta: { type: 'STRING' } } } });
  ACTION_LABEL.abrir_pesquisa = 'Abrindo a Pesquisa';
})();
