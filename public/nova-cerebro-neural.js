/* NOVA — CÉREBRO NEURAL (v2.46): o que o cérebro da memória ganhou por cima do 3D (public/nova-cerebro.js).
   • Painel do neurônio: tudo da memória (origem, acessos, importância, confiança, conexões com tipo e motivo, histórico)
     e as ações (consultar, editar, fixar, arquivar, conectar, confirmar/rejeitar conexão, excluir — tudo com ↶).
   • Quatro visões com os mesmos filtros: 🧠 3D · 🗂 Regiões · 🕸 Conexões · 📈 Linha do tempo.
   • 🧹 Consolidação, 💤 Neural Dreaming, 🩺 Saúde, ➕ memória nova, ⚙ (rotina automática, o que entra sozinho, cópias).
   Servidor: src/cerebro.js. Nada muda sem aprovação; hipóteses aparecem como hipóteses. */
(function () {
  if (typeof sysCall !== 'function' || !window.__cerebro) return;
  const C = window.__cerebro, $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const res = r => (r && r.result !== undefined ? r.result : r) || {};
  const sys = async (n, a) => { const r = res(await sysCall(n, a || {})); if (r && r.error) throw new Error(r.error); return r; };
  const dataBR = iso => { if (!iso) return '—'; const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + 'T12:00:00' : iso); return isNaN(d) ? '—' : d.toLocaleDateString('pt-BR') + (String(iso).length > 10 ? ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''); };
  const pct = v => Math.round((+v || 0) * 100) + '%';
  const confirmar = (t, v) => (typeof askConfirm === 'function' ? askConfirm(t, v) : Promise.resolve(confirm(t)));
  let TIPOS = {}, CATS = {};
  sys('cerebro_status').then(r => { TIPOS = r.tipos || {}; CATS = r.categorias || {}; }).catch(() => {});

  const css = document.createElement('style');
  css.textContent = `
  #cerebro .topo{z-index:2} #cbLado{z-index:3} #cbMsg{z-index:4} #cbDica{z-index:4}
  #cbVista{position:absolute;left:0;right:0;top:64px;bottom:0;display:none;overflow:auto;padding:10px 18px 18px;z-index:1}
  #cbVista.on{display:block} #cerebro.vista2d > canvas{opacity:.07} #cerebro.vista2d #cbRots,#cerebro.vista2d .leg{display:none}
  #cbVista .grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
  .cbCard{border:1px solid rgba(var(--id-clara-rgb),.25);border-radius:14px;padding:12px;background:rgba(4,12,26,.7);cursor:pointer;display:grid;gap:5px;transition:border-color .2s,transform .2s}
  .cbCard:hover{border-color:var(--id-destaque);transform:translateY(-2px)} .cbCard b{font-size:14px} .cbCard small{opacity:.65;font-size:11.5px}
  .cbBarras{display:flex;gap:3px;align-items:flex-end;height:26px} .cbBarras i{flex:1;max-width:18px;background:var(--id-principal);border-radius:2px 2px 0 0;min-height:2px;opacity:.85}
  .cbChip{display:inline-block;font-size:10.5px;padding:1px 7px;border-radius:8px;border:1px solid currentColor;margin-right:4px;white-space:nowrap}
  .cbRow{display:flex;gap:8px;align-items:flex-start;padding:7px 9px;border-radius:9px;border:1px solid rgba(var(--id-clara-rgb),.15);margin-top:6px;cursor:pointer;font-size:12.5px} .cbRow:hover{border-color:var(--id-destaque)}
  #cbLado .sec{font-size:10.5px;letter-spacing:1.6px;color:var(--id-destaque);margin-top:8px} #cbLado .grid2{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;font-size:12px} #cbLado .grid2 span:nth-child(odd){opacity:.6}
  #cbLado .con{border:1px solid rgba(var(--id-clara-rgb),.18);border-radius:10px;padding:7px 9px;font-size:12px;display:grid;gap:3px} #cbLado .con .mot{opacity:.7;font-size:11.5px}
  #cbLado .con .bts button{padding:3px 8px;font-size:11px} #cbLado details summary{cursor:pointer;font-size:12px;opacity:.8}
  #cbLado label.ck{display:flex;gap:6px;align-items:flex-start;font-size:12px} .cbBadge{font-size:12px;padding:3px 10px;border-radius:10px;display:inline-block;border:1px solid}
  #cerebro #cbMapaCv{position:relative;inset:auto;width:100%;height:calc(100% - 46px);display:block;cursor:grab;border-radius:12px;background:rgba(2,6,14,.55)}
  #cbVista .barra{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;font-size:12px}
  #cbVista svg text{fill:#bfeaff;font-size:10px} .cbDia{font-size:12px;padding:4px 0;border-bottom:1px solid rgba(var(--id-clara-rgb),.1)}`;
  document.head.append(css);

  /* ---------- barra de cima ---------- */
  const topo = document.querySelector('#cerebro .topo'), org = $('cbOrg');
  const barra = document.createElement('span'); barra.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:center';
  barra.innerHTML = `<select id="cbModo" title="Forma de ver"><option value="3d">🧠 Cérebro 3D</option><option value="regioes">🗂 Regiões</option><option value="conexoes">🕸 Mapa de conexões</option><option value="tempo">📈 Linha do tempo</option></select>
    <button id="cbNova" title="Cadastrar uma memória">➕</button><button id="cbCons" title="Consolidação neural: organiza e sugere (nada muda sem você aprovar)">🧹 Consolidar</button>
    <button id="cbSonho" title="Neural Dreaming: procura relações e ideias que passaram despercebidas (hipóteses)">💤 Sonhar</button><button id="cbSaude" title="Autodiagnóstico da memória">🩺 Saúde</button><button id="cbCfg" title="Rotina automática, o que entra sozinho, cópias de segurança">⚙</button>`;
  topo.insertBefore(barra, org); org.style.display = 'none';
  const vista = document.createElement('div'); vista.id = 'cbVista'; $('cerebro').append(vista);
  const lado = (titulo, html) => { $('cbLado').classList.add('on'); $('cbLadoT').textContent = titulo; $('cbLadoC').innerHTML = html; return $('cbLadoC'); };
  const idx = id => C.mapa ? C.mapa.nos.findIndex(n => n.id === id) : -1;
  const irPara = id => { const i = idx(id); if (i < 0) return C.msg('Essa memória não está no mapa (pode estar filtrada).'); if (modo !== '3d') { painel(i); return; } C.selecionar(i); };
  const recarregar = async () => { await C.carregar(); try { window.refreshMemory && window.refreshMemory(); } catch (_) {} if (modo !== '3d') renderVista(); };

  /* ---------- painel do neurônio ---------- */
  async function painel(i) {
    const n = C.mapa && C.mapa.nos[i]; if (!n) return;
    const corpo = lado('◈ NEURÔNIO', '<div class="meta">carregando…</div>');
    let d; try { d = await sys('cerebro_neuronio', { id: n.id }); } catch (e) { corpo.innerHTML = `<div class="meta">⚠ ${esc(e.message)}</div>`; return; }
    const ST = { confirmado: 'confirmada', hipotese: 'hipótese', desatualizado: 'desatualizada', arquivado: 'arquivada' };
    const cor = C.CORES[d.categoria] || '#ccc';
    const ativas = d.conexoes.filter(c => c.status !== 'sugerida'), sug = d.conexoes.filter(c => c.status === 'sugerida');
    const conHtml = c => `<div class="con" data-id="${esc(c.id)}" data-o="${esc(c.outra)}"><div><span class="cbChip" style="color:${c.cor}">${esc(c.tipo_nome)}${c.sentido === 'saida' ? ' →' : c.sentido === 'entrada' ? ' ←' : ''}</span>
        <small style="opacity:.6">${c.status === 'calculada' ? 'calculada pelo significado' : c.status === 'sugerida' ? 'sugerida · espera você' : 'origem: ' + esc(c.origem)} · força ${pct(c.forca)} · confiança ${pct(c.confianca)}</small></div>
        <div class="ir" style="cursor:pointer">${esc(c.outra_texto)}${c.outra_projeto && c.outra_projeto !== d.projeto ? ` <small style="opacity:.6">(📁 ${esc(c.outra_projeto)})</small>` : ''}</div>
        <div class="mot">Por quê: ${esc(c.motivo)}${c.criado ? ' · ' + dataBR(c.criado) : ''}${c.confirmacoes ? ` · confirmada ${c.confirmacoes}×` : ''}</div>
        <div class="bts">${c.status === 'sugerida' ? '<button data-a="aceitar">✓ Aceitar</button>' : '<button data-a="confirmar" title="Confirma que a relação existe (fica mais forte)">✓ Confirmar</button>'}<button data-a="rejeitar" title="Não têm essa relação">✕ Não têm relação</button>${c.origem === 'manual' ? '<button data-a="remover">🗑 Remover</button>' : ''}</div></div>`;
    corpo.innerHTML = `<div class="meta"><span style="color:${cor}">● ${esc(d.categoria_nome)}</span> · <span class="cbst">${ST[d.status] || d.status}</span>${d.fixada ? ' · 📌 fixada' : ''}${d.derivada ? ' · <span title="A NOVA deduziu; você não disse isso diretamente">🔮 deduzida</span>' : ''}${d.privada ? ' · 🔒 privada' : ''}</div>
      <div class="tx"><b>${esc(d.titulo)}</b></div><div class="tx" style="font-size:13px">${esc(d.texto)}</div>
      <div class="grid2"><span>Região</span><span>${esc(d.regiao)}</span><span>Projeto</span><span>${esc(d.projeto || '—')}</span><span>Origem</span><span>${esc(d.origem.texto)}${d.origem.ref ? ' (' + esc(d.origem.ref) + ')' : ''}</span>
        <span>Criada</span><span>${dataBR(d.criado)}</span><span>Atualizada</span><span>${dataBR(d.atualizado)}</span><span>Último uso</span><span>${dataBR(d.ultimo_uso)}</span><span>Acessos</span><span>${d.acessos}</span>
        <span>Importância</span><span title="${esc(d.importancia.como)}">${d.importancia.nivel} (${d.importancia.valor}/100)</span><span>Confiança</span><span title="${esc(d.confianca.motivos.join('; '))}">${pct(d.confianca.valor)} · ${esc(d.confianca.motivos[0])}</span>
        <span>Conexões</span><span>${ativas.length}${sug.length ? ` (+${sug.length} sugerida${sug.length > 1 ? 's' : ''})` : ''}</span>${d.revisar_em ? `<span>Revisar em</span><span>${dataBR(d.revisar_em)}</span>` : ''}${d.tem_significado ? '' : '<span>Significado</span><span>ainda não calculado</span>'}</div>
      <div class="bts"><button id="nvCons">🔎 Consultar</button><button id="nvEd">✎ Editar</button><button id="nvFix">${d.fixada ? '📌 Desafixar' : '📌 Fixar como importante'}</button>
        ${d.status === 'arquivado' || d.status === 'desatualizado' ? '<button id="nvVale">✓ Ainda vale</button>' : '<button id="nvVelha" title="Continua guardada, mas a NOVA deixa de usar">⌛ Desatualizada</button><button id="nvArq">🗄 Arquivar</button>'}
        <button id="nvCon">🔗 Conectar</button><button class="perigo" id="nvDel">🗑 Excluir</button></div>
      <div id="nvExtra"></div>
      <div class="sec">CONEXÕES (${d.conexoes.length})</div>${d.conexoes.length ? d.conexoes.map(conHtml).join('') : '<div class="meta">Sem conexões ainda. Use 🔗 Conectar ou rode a Consolidação.</div>'}
      <details><summary>Histórico de alterações (${d.historico.length})</summary>${d.historico.map(h => `<div class="meta" style="margin-top:4px">${dataBR(h.quando)} · ${esc(h.acao)}${h.origem ? ' · ' + esc(h.origem) : ''}${h.campos ? ' · ' + Object.entries(h.campos).map(([k, v]) => `${esc(k)}: ${esc(String(v[0]).slice(0, 60))} → ${esc(String(v[1]).slice(0, 60))}`).join('; ') : ''}${h.nota ? ' · ' + esc(h.nota) : ''}</div>`).join('') || '<div class="meta">Sem registro (memória anterior ao cérebro neural).</div>'}</details>`;
    const mudar = async (tool, args, txt) => { try { await sys(tool, args); C.msg(txt + ' (↶ desfaz)'); await recarregar(); const j = idx(d.id); if (j >= 0) painel(j); else C.fecharLado(); } catch (e) { C.msg('⚠ ' + e.message); } };
    $('nvFix').onclick = () => mudar('memoria_editar', { id: d.id, fixada: !d.fixada }, d.fixada ? 'Desafixada' : 'Fixada como importante');
    const v = $('nvVelha'); if (v) v.onclick = () => mudar('memoria_editar', { id: d.id, status: 'desatualizado' }, 'Marcada como desatualizada');
    const a = $('nvArq'); if (a) a.onclick = () => mudar('memoria_editar', { id: d.id, status: 'arquivado' }, 'Arquivada');
    const ok = $('nvVale'); if (ok) ok.onclick = () => mudar('memoria_editar', { id: d.id, status: 'confirmado' }, 'Marcada como válida');
    $('nvDel').onclick = async () => { if (!(await confirmar(`Excluir esta memória?\n\n${d.texto.slice(0, 300)}\n\n(dá para desfazer com ↶ nas próximas 24 h)`, 'Posso excluir a memória?'))) return; C.selec = -1; C.fecharLado(); await mudar('memoria_apagar', { id: d.id }, 'Memória excluída'); };
    $('nvEd').onclick = () => {
      const ex = $('nvExtra');
      ex.innerHTML = `<div class="sec">EDITAR</div><textarea id="nvTx" rows="5" style="width:100%">${esc(d.texto)}</textarea>
        <div class="grid2" style="margin-top:6px"><span>Tipo</span><select id="nvCat">${Object.keys(C.NOMES).filter(c => c !== 'diario' || d.categoria === 'diario').map(c => `<option value="${c}" ${c === d.categoria ? 'selected' : ''}>${esc(C.NOMES[c])}</option>`).join('')}</select>
        <span>Projeto</span><input id="nvPj" value="${esc(d.projeto || '')}" placeholder="(nenhum)" list="nvPjs"><span>Região própria</span><input id="nvRg" value="${esc(d.regiao_propria || '')}" placeholder="(a do projeto ou do tipo)"></div>
        <datalist id="nvPjs">${[...new Set(C.mapa.nos.map(x => x.p).filter(Boolean))].map(p => `<option value="${esc(p)}">`).join('')}</datalist>
        <div class="bts" style="margin-top:6px"><button class="pri" id="nvOk">Salvar</button><button id="nvX">Cancelar</button></div>`;
      $('nvX').onclick = () => { ex.innerHTML = ''; };
      $('nvOk').onclick = () => mudar('memoria_editar', { id: d.id, texto: $('nvTx').value, categoria: $('nvCat').value, projeto: $('nvPj').value, regiao: $('nvRg').value }, 'Memória editada');
    };
    $('nvCons').onclick = async () => {
      const ex = $('nvExtra'); ex.innerHTML = '<div class="meta">🔎 procurando o que a NOVA lembraria a partir desta memória…</div>';
      try {
        const r = await sys('memoria_lembrar', { pergunta: d.texto, projeto: d.projeto || '' });
        const l = r.memorias.filter(m => m.id !== d.id);
        ex.innerHTML = `<div class="sec">O QUE ELA LEMBRA JUNTO (${l.length})</div>` + (l.map(m => `<div class="cbRow" data-id="${esc(m.id)}"><span style="color:${C.CORES[m.categoria] || '#ccc'}">●</span><span>${esc(m.texto.slice(0, 140))}<br><small style="opacity:.6">${esc(m.porque)}${m.outro_projeto ? ' · outro projeto: ' + esc(m.projeto) : ''}</small></span></div>`).join('') || '<div class="meta">Nada relacionado.</div>');
        ex.querySelectorAll('.cbRow').forEach(r => r.onclick = () => irPara(r.dataset.id));
        const is = [idx(d.id), ...l.map(m => idx(m.id))].filter(x => x >= 0); C.destaque = new Set(is); C.destaque.sugestao = true; C.pintar(); is.slice(1).forEach(j => C.pulsoEntre(is[0], j, '#ffd27a'));
      } catch (e) { ex.innerHTML = `<div class="meta">⚠ ${esc(e.message)}</div>`; }
    };
    $('nvCon').onclick = () => {
      const ex = $('nvExtra');
      ex.innerHTML = `<div class="sec">NOVA CONEXÃO</div><input id="nvBusca" placeholder="procurar a outra memória…" style="width:100%"><div id="nvAlvos" style="max-height:170px;overflow:auto"></div>
        <div class="grid2" style="margin-top:6px"><span>Tipo</span><select id="nvTipo">${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}">${esc(t.nome)} — ${esc(t.desc)}</option>`).join('')}</select><span>Por quê</span><input id="nvMot" placeholder="motivo da ligação (opcional)"></div>
        <div class="bts" style="margin-top:6px"><button class="pri" id="nvLigar" disabled>🔗 Conectar</button><button id="nvX2">Cancelar</button></div>`;
      let alvo = null;
      const lista = () => { const q = $('nvBusca').value.toLowerCase(); const l = C.mapa.nos.filter(x => x.id !== d.id && (!q || (x.t + ' ' + x.p).toLowerCase().includes(q))).slice(0, 30);
        $('nvAlvos').innerHTML = l.map(x => `<div class="cbRow" data-id="${esc(x.id)}" style="${alvo === x.id ? 'border-color:#7fd8ff' : ''}"><span style="color:${C.CORES[x.c] || '#ccc'}">●</span><span>${esc(x.t.slice(0, 110))}${x.p ? ` <small style="opacity:.6">📁 ${esc(x.p)}</small>` : ''}</span></div>`).join('');
        $('nvAlvos').querySelectorAll('.cbRow').forEach(r => r.onclick = () => { alvo = r.dataset.id; $('nvLigar').disabled = false; lista(); }); };
      $('nvBusca').oninput = lista; lista(); $('nvX2').onclick = () => { ex.innerHTML = ''; };
      $('nvLigar').onclick = () => alvo && mudar('cerebro_conectar', { a: d.id, b: alvo, tipo: $('nvTipo').value, motivo: $('nvMot').value }, 'Conexão criada');
    };
    corpo.querySelectorAll('.con').forEach(el => {
      el.querySelector('.ir').onclick = () => irPara(el.dataset.o);
      el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => mudar('cerebro_sinapse', { id: el.dataset.id, acao: b.dataset.a }, { confirmar: 'Conexão confirmada', aceitar: 'Conexão aceita', rejeitar: 'Marcada como sem relação', remover: 'Conexão removida' }[b.dataset.a]));
    });
  }

  /* ---------- visões ---------- */
  let modo = '3d';
  $('cbModo').onchange = () => { modo = $('cbModo').value; $('cerebro').classList.toggle('vista2d', modo !== '3d'); vista.classList.toggle('on', modo !== '3d'); renderVista(); };
  const visiveis = () => { const m = C.mapa; if (!m) return []; const v = C.vis, d = C.destaque; return m.nos.map((n, i) => i).filter(i => v[i] && (!d || d.sugestao || d.has(i))); };
  const ajustarTopo = () => { vista.style.top = (topo.offsetTop + topo.offsetHeight + 8) + 'px'; };
  addEventListener('resize', ajustarTopo);
  async function renderVista() {
    if (modo === '3d' || !C.mapa) return;
    ajustarTopo();
    if (modo === 'regioes') return vistaRegioes();
    if (modo === 'conexoes') return vistaConexoes();
    if (modo === 'tempo') return vistaTempo();
  }
  // os filtros (busca, projeto, data, legenda) valem para todas as visões
  let fT = null; const refiltrar = () => { clearTimeout(fT); fT = setTimeout(renderVista, 320); };
  ['cbBusca', 'cbProj', 'cbPer'].forEach(id => { const e = $(id); e.addEventListener('input', refiltrar); e.addEventListener('change', refiltrar); });
  $('cbLeg').addEventListener('click', refiltrar);

  // B. Regiões
  let regiaoAberta = null;
  async function vistaRegioes() {
    const m = C.mapa, vis = visiveis(), porReg = {};
    for (const i of vis) { const g = m.grupos[m.nos[i].g]; (porReg[g.nome] ||= []).push(i); }
    if (regiaoAberta && porReg[regiaoAberta]) {
      const is = porReg[regiaoAberta];
      vista.innerHTML = `<div class="barra"><button id="rgVolta">← Regiões</button><b style="font-size:15px">${esc(regiaoAberta)}</b><span style="opacity:.65">${is.length} memória(s)</span><button id="rg3d">🧠 ver no 3D</button></div>` +
        is.sort((a, b) => (m.nos[b].a || '').localeCompare(m.nos[a].a || '')).map(i => { const n = m.nos[i]; return `<div class="cbRow" data-i="${i}"><span style="color:${C.CORES[n.c] || '#ccc'}">●</span><span>${esc(n.t.slice(0, 200))}<br><small style="opacity:.6">${esc(C.NOMES[n.c] || n.c)}${n.p && n.p !== regiaoAberta ? ' · 📁 ' + esc(n.p) : ''} · ${esc(n.a || n.d)} · usada ${n.u}×${n.f ? ' · 📌' : ''}${n.s !== 'confirmado' ? ' · ' + esc(n.s) : ''}</small></span></div>`; }).join('');
      $('rgVolta').onclick = () => { regiaoAberta = null; vistaRegioes(); };
      $('rg3d').onclick = () => { $('cbModo').value = '3d'; $('cbModo').onchange(); C.voarPara(is); };
      vista.querySelectorAll('.cbRow').forEach(r => r.onclick = () => painel(+r.dataset.i));
      return;
    }
    regiaoAberta = null;
    vista.innerHTML = '<div class="meta">carregando regiões…</div>';
    let r; try { r = await sys('cerebro_regioes'); } catch (e) { vista.innerHTML = `⚠ ${esc(e.message)}`; return; }
    const info = Object.fromEntries(r.regioes.map(x => [x.nome, x]));
    const nomes = Object.keys(porReg).sort((a, b) => porReg[b].length - porReg[a].length);
    vista.innerHTML = `<div class="barra"><span style="opacity:.7">${nomes.length} regiões · clique para entrar. Projetos ficam separados; regiões próprias são criadas pela Consolidação.</span></div><div class="grade">` + nomes.map(nm => {
      const x = info[nm] || {}, cs = [...new Set(porReg[nm].map(i => m.nos[i].c))];
      const mx = Math.max(1, ...(x.crescimento || []).map(c => c.novas));
      return `<div class="cbCard" data-r="${esc(nm)}"><b>${esc(nm)}</b><small>${x.tipo === 'projeto' ? '📁 projeto' : x.tipo === 'propria' ? '✦ região própria' : '🏷 tipo de memória'}</small>
        <div>${porReg[nm].length}${x.memorias && x.memorias !== porReg[nm].length ? ' de ' + x.memorias : ''} memória(s) · ${x.sinapses || 0} conexão(ões) guardada(s)</div>
        <small>atividade (30 dias): ${esc(x.nivel_atividade || '—')} · atualizada ${dataBR(x.ultima_atualizacao)}</small>
        <div>${cs.map(c => `<span class="cbChip" style="color:${C.CORES[c] || '#ccc'}">${esc(C.NOMES[c] || c)}</span>`).join('')}</div>
        <div class="cbBarras" title="memórias novas por mês">${(x.crescimento || []).map(c => `<i style="height:${Math.round(100 * c.novas / mx)}%" title="${esc(c.mes)}: ${c.novas}"></i>`).join('')}</div></div>`;
    }).join('') + '</div>';
    vista.querySelectorAll('.cbCard').forEach(c => c.onclick = () => { regiaoAberta = c.dataset.r; vistaRegioes(); });
  }

  // C. Mapa de conexões (2D, força simples, com zoom/arraste)
  let mapaC = null;
  function vistaConexoes() {
    const m = C.mapa, vis = new Set(visiveis());
    const mostrarCalc = mapaC ? mapaC.calc : true, ocultosT = mapaC ? mapaC.ocultos : new Set();
    // arestas: as com tipo + (opcional) as por significado
    const arestas = [];
    for (const [a, b, tipo, f, sug, id] of m.tipadas || []) if (vis.has(a) && vis.has(b) && !ocultosT.has(tipo)) arestas.push({ a, b, tipo, f, sug, id });
    if (mostrarCalc && !ocultosT.has('relacionada')) for (const [a, b, w] of m.ligacoes) if (vis.has(a) && vis.has(b)) arestas.push({ a, b, tipo: 'relacionada', f: w, calc: true });
    // nós: os mais conectados (limite para não travar)
    const grau = new Map(); for (const e of arestas) { grau.set(e.a, (grau.get(e.a) || 0) + 1); grau.set(e.b, (grau.get(e.b) || 0) + 1); }
    const LIM = 350, nos = [...grau.keys()].sort((x, y) => grau.get(y) - grau.get(x)).slice(0, LIM), ns = new Set(nos);
    const es = arestas.filter(e => ns.has(e.a) && ns.has(e.b));
    const cont = {}; for (const e of es) cont[e.tipo] = (cont[e.tipo] || 0) + 1;
    vista.innerHTML = `<div class="barra"><span>${nos.length} memórias · ${es.length} conexões${grau.size > LIM ? ` (mostrando as ${LIM} mais conectadas)` : ''}</span>
      ${Object.entries(TIPOS).map(([k, t]) => `<span class="cbChip" data-t="${k}" style="color:${t.cor};cursor:pointer;opacity:${ocultosT.has(k) ? .3 : 1}" title="${esc(t.desc)}">${esc(t.nome)} · ${cont[k] || 0}</span>`).join('')}
      <label style="display:flex;gap:4px;align-items:center"><input type="checkbox" id="mcCalc" ${mostrarCalc ? 'checked' : ''}> relações por significado</label><span style="opacity:.55">— tracejada = sugerida · seta = direção · clique numa linha para ver o porquê</span></div><canvas id="cbMapaCv"></canvas>`;
    vista.querySelectorAll('[data-t]').forEach(c => c.onclick = () => { ocultosT.has(c.dataset.t) ? ocultosT.delete(c.dataset.t) : ocultosT.add(c.dataset.t); mapaC.ocultos = ocultosT; vistaConexoes(); });
    $('mcCalc').onchange = e => { mapaC.calc = e.target.checked; vistaConexoes(); };
    const cv = $('cbMapaCv'), ctx = cv.getContext('2d');
    const W = () => cv.clientWidth, Hh = () => cv.clientHeight;
    // posições: reaproveita as que já existiam; layout de força (poucas iterações por quadro, para não travar)
    const ant = mapaC && mapaC.pos ? mapaC.pos : new Map();
    const pos = new Map(nos.map(i => [i, ant.get(i) || { x: (Math.random() - .5) * 600, y: (Math.random() - .5) * 400, vx: 0, vy: 0 }]));
    mapaC = { pos, calc: mostrarCalc, ocultos: ocultosT, zoom: mapaC ? mapaC.zoom : 1, ox: mapaC ? mapaC.ox : 0, oy: mapaC ? mapaC.oy : 0, passos: 0, hover: null, mexeu: mapaC ? mapaC.mexeu : false };
    const P = [...pos.entries()];
    function fisica() {
      for (let k = 0; k < P.length; k++) { const [, p] = P[k]; for (let j = k + 1; j < P.length; j++) { const q = P[j][1]; let dx = p.x - q.x, dy = p.y - q.y; const d2 = dx * dx + dy * dy + .01; if (d2 > 90000) continue; const f = 900 / d2; dx *= f; dy *= f; p.vx += dx; p.vy += dy; q.vx -= dx; q.vy -= dy; } }
      for (const e of es) { const p = pos.get(e.a), q = pos.get(e.b); const dx = q.x - p.x, dy = q.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 1, f = (d - (e.calc ? 70 : 55)) * .012; p.vx += dx / d * f * d * .05; p.vy += dy / d * f * d * .05; q.vx -= dx / d * f * d * .05; q.vy -= dy / d * f * d * .05; }
      for (const [, p] of P) { p.vx -= p.x * .002; p.vy -= p.y * .002; p.x += Math.max(-8, Math.min(8, p.vx)); p.y += Math.max(-8, Math.min(8, p.vy)); p.vx *= .6; p.vy *= .6; }
    }
    // enquadra tudo na tela (até a pessoa mexer no zoom ou arrastar)
    const enquadrar = () => { if (!P.length) return; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [, p] of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      mapaC.zoom = Math.max(.2, Math.min(2.5, Math.min((W() - 60) / Math.max(1, x1 - x0), (Hh() - 60) / Math.max(1, y1 - y0)))); mapaC.ox = -(x0 + x1) / 2 * mapaC.zoom; mapaC.oy = -(y0 + y1) / 2 * mapaC.zoom; };
    const tela = p => [(p.x * mapaC.zoom) + W() / 2 + mapaC.ox, (p.y * mapaC.zoom) + Hh() / 2 + mapaC.oy];
    function desenhar() {
      const dpr = devicePixelRatio || 1; if (cv.width !== W() * dpr) { cv.width = W() * dpr; cv.height = Hh() * dpr; } ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W(), Hh());
      const sel = C.selec;
      for (const e of es) {
        const [x1, y1] = tela(pos.get(e.a)), [x2, y2] = tela(pos.get(e.b)), t = TIPOS[e.tipo] || { cor: '#7fd8ff' };
        const foco = sel >= 0 ? (e.a === sel || e.b === sel) : true;
        ctx.strokeStyle = t.cor; ctx.globalAlpha = (e.calc ? .18 : .75) * (foco ? 1 : .2) * (mapaC.hoverE === e ? 1.6 : 1); ctx.lineWidth = e.calc ? 1 : 1 + 2 * (e.f || .5);
        ctx.setLineDash(e.sug ? [5, 4] : []); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        if (t.dir && !e.calc) { const ang = Math.atan2(y2 - y1, x2 - x1), mx = x1 + (x2 - x1) * .6, my = y1 + (y2 - y1) * .6; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx - 8 * Math.cos(ang - .4), my - 8 * Math.sin(ang - .4)); ctx.lineTo(mx - 8 * Math.cos(ang + .4), my - 8 * Math.sin(ang + .4)); ctx.closePath(); ctx.fillStyle = t.cor; ctx.fill(); }
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      for (const [i, p] of P) { const n = C.mapa.nos[i], [x, y] = tela(p), r = 3.5 + Math.min(6, Math.sqrt(n.u + 1)) + (i === sel ? 3 : 0); ctx.fillStyle = C.CORES[n.c] || '#ccc'; ctx.globalAlpha = sel >= 0 && i !== sel && !es.some(e => (e.a === sel && e.b === i) || (e.b === sel && e.a === i)) ? .25 : (n.s === 'confirmado' ? 1 : .5);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); if (n.f) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); } }
      ctx.globalAlpha = 1;
      if (mapaC.hover != null) { const n = C.mapa.nos[mapaC.hover], [x, y] = tela(pos.get(mapaC.hover)); ctx.font = '12px system-ui'; const t = n.t.slice(0, 80) + (n.t.length > 80 ? '…' : ''); const w = ctx.measureText(t).width + 12; ctx.fillStyle = 'rgba(4,12,26,.92)'; ctx.fillRect(x + 10, y - 10, w, 22); ctx.fillStyle = '#dff6ff'; ctx.fillText(t, x + 16, y + 5); }
    }
    let raf = 0; const passo = () => { if (modo !== 'conexoes' || !document.body.contains(cv) || !C.aberto) return; if (mapaC.passos < 260) { fisica(); fisica(); mapaC.passos += 2; if (mapaC.passos % 40 === 0 && !mapaC.mexeu) enquadrar(); } desenhar(); raf = requestAnimationFrame(passo); }; passo();
    const noEm = (mx, my) => { let best = null, bd = 12; for (const [i, p] of P) { const [x, y] = tela(p), d = Math.hypot(x - mx, y - my); if (d < bd) { bd = d; best = i; } } return best; };
    const arestaEm = (mx, my) => { let best = null, bd = 6; for (const e of es) { if (e.calc && !mapaC.calc) continue; const [x1, y1] = tela(pos.get(e.a)), [x2, y2] = tela(pos.get(e.b)); const L = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1; let t = ((mx - x1) * (x2 - x1) + (my - y1) * (y2 - y1)) / L; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(mx - (x1 + t * (x2 - x1)), my - (y1 + t * (y2 - y1))); if (d < bd) { bd = d; best = e; } } return best; };
    let arr = null;
    cv.onpointerdown = e => { arr = { x: e.clientX, y: e.clientY, ox: mapaC.ox, oy: mapaC.oy, moveu: false }; };
    cv.onpointermove = e => { const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; if (arr) { const dx = e.clientX - arr.x, dy = e.clientY - arr.y; if (Math.abs(dx) + Math.abs(dy) > 4) { arr.moveu = true; mapaC.mexeu = true; } mapaC.ox = arr.ox + dx; mapaC.oy = arr.oy + dy; return; } mapaC.hover = noEm(mx, my); mapaC.hoverE = mapaC.hover == null ? arestaEm(mx, my) : null; cv.style.cursor = mapaC.hover != null || mapaC.hoverE ? 'pointer' : 'grab'; };
    cv.onpointerup = e => { const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; const moveu = arr && arr.moveu; arr = null; if (moveu) return; const i = noEm(mx, my); if (i != null) { C.selec = i; painel(i); return; } const a = arestaEm(mx, my); if (a) explicarAresta(a); };
    cv.onwheel = e => { e.preventDefault(); mapaC.mexeu = true; mapaC.zoom = Math.max(.2, Math.min(4, mapaC.zoom * (e.deltaY < 0 ? 1.12 : .89))); };
  }
  async function explicarAresta(e) {
    const m = C.mapa, a = m.nos[e.a], b = m.nos[e.b], t = TIPOS[e.tipo] || {};
    const corpo = lado('◈ CONEXÃO', '<div class="meta">carregando…</div>');
    let c = null; try { const d = await sys('cerebro_neuronio', { id: a.id }); c = d.conexoes.find(x => x.outra === b.id && x.tipo === e.tipo); } catch (_) {}
    corpo.innerHTML = `<div><span class="cbChip" style="color:${t.cor}">${esc(t.nome || e.tipo)}</span>${c ? `<small style="opacity:.65">${c.status === 'calculada' ? 'calculada pelo significado' : c.status === 'sugerida' ? 'sugerida' : 'origem: ' + esc(c.origem)} · força ${pct(c.forca)} · confiança ${pct(c.confianca)}${c.criado ? ' · ' + dataBR(c.criado) : ''}</small>` : ''}</div>
      <div class="meta">${esc(t.desc || '')}</div><div class="cbRow" data-id="${esc(a.id)}">${esc(a.t.slice(0, 220))}</div><div style="text-align:center;opacity:.6">${t.dir ? '↓' : '↕'}</div><div class="cbRow" data-id="${esc(b.id)}">${esc(b.t.slice(0, 220))}</div>
      <div class="sec">POR QUE ESTÃO LIGADAS</div><div>${esc(c ? c.motivo : 'Significado parecido.')}</div>
      ${c ? `<div class="bts" style="margin-top:8px">${c.status === 'sugerida' ? '<button data-a="aceitar" class="pri">✓ Aceitar</button>' : '<button data-a="confirmar">✓ Confirmar</button>'}<button data-a="rejeitar">✕ Não têm relação</button></div>` : ''}`;
    corpo.querySelectorAll('.cbRow').forEach(r => r.onclick = () => painel(idx(r.dataset.id)));
    corpo.querySelectorAll('[data-a]').forEach(btn => btn.onclick = async () => { try { await sys('cerebro_sinapse', { id: c.id, acao: btn.dataset.a }); C.msg('Feito (↶ desfaz)'); await recarregar(); } catch (er) { C.msg('⚠ ' + er.message); } });
  }

  // D. Linha do tempo
  let periodo = null;
  async function vistaTempo() {
    const hojeS = new Date().toISOString().slice(0, 10), noventa = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
    periodo ||= { de: noventa, ate: hojeS };
    vista.innerHTML = `<div class="barra">De <input type="date" id="tlDe" value="${periodo.de}"> até <input type="date" id="tlAte" value="${periodo.ate}"> <button id="tlOk">Comparar</button><span id="tlNota" style="opacity:.6"></span></div><div id="tlCorpo"><div class="meta">carregando…</div></div>`;
    $('tlOk').onclick = () => { periodo = { de: $('tlDe').value, ate: $('tlAte').value }; vistaTempo(); };
    let r; try { r = await sys('cerebro_evolucao', periodo); } catch (e) { $('tlCorpo').textContent = '⚠ ' + e.message; return; }
    $('tlNota').textContent = r.nota;
    const s = r.serie, W = Math.max(600, vista.clientWidth - 40), H = 190, n = s.length || 1;
    const maxT = Math.max(1, ...s.map(x => x.total)), maxA = Math.max(1, ...s.map(x => x.novas + x.usadas));
    const X = i => 30 + i * (W - 40) / Math.max(1, n - 1);
    const linha = s.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${(H - 20 - (x.total / maxT) * (H - 40)).toFixed(1)}`).join(' ');
    const bw = Math.max(1.5, (W - 40) / n * .7);
    const barras = s.map((x, i) => { const hN = (x.novas / maxA) * 60, hU = (x.usadas / maxA) * 60; return `<rect x="${X(i) - bw / 2}" y="${H - 20 - hN}" width="${bw}" height="${hN}" fill="#5ee0a0" opacity=".8"><title>${x.dia}: ${x.novas} nova(s)</title></rect><rect x="${X(i) - bw / 2}" y="${H - 20 - hN - hU}" width="${bw}" height="${hU}" fill="#7fd8ff" opacity=".45"><title>${x.dia}: ${x.usadas} uso(s)</title></rect>`; }).join('');
    const marcas = s.filter((x, i) => i % Math.ceil(n / 8) === 0).map(x => `<text x="${X(s.indexOf(x))}" y="${H - 4}" text-anchor="middle">${x.dia.slice(5).split('-').reverse().join('/')}</text>`).join('');
    const ind = r.indicadores, cmp = r.comparacao;
    const comEventos = s.filter(x => x.eventos.length || x.novas || x.editadas || x.arquivadas).slice(-30).reverse();
    $('tlCorpo').innerHTML = `<svg width="${W}" height="${H}" style="display:block"><path d="${linha}" stroke="#ffd166" stroke-width="2" fill="none"/>${barras}${marcas}<text x="32" y="14">total de memórias (amarelo) · novas (verde) · usadas (azul)</text></svg>
      <div class="grade" style="margin-top:10px">
        <div class="cbCard" style="cursor:default"><b>Comparação</b><small>${dataBR(r.de)} → ${dataBR(r.ate)}</small><div>Memórias: ${cmp.inicio.total} → ${cmp.fim.total} (${cmp.memorias >= 0 ? '+' : ''}${cmp.memorias})${cmp.inicio.reconstruido ? ' <small>(início reconstruído pelas datas)</small>' : ''}</div><div>Sinapses guardadas: ${cmp.sinapses == null ? 'sem registro no início' : (cmp.sinapses >= 0 ? '+' : '') + cmp.sinapses}</div>${ind.regioes_novas.length ? `<div>Regiões novas: ${ind.regioes_novas.map(esc).join(', ')}</div>` : ''}</div>
        <div class="cbCard" style="cursor:default"><b>No período</b><div>${ind.novas} novas · ${ind.usadas} usos · ${ind.editadas} edições</div><div>${ind.arquivadas} arquivadas · ${ind.apagadas} apagadas · ${ind.sinapses_novas} conexões novas · ${ind.consolidacoes} consolidações</div></div>
        <div class="cbCard" style="cursor:default"><b>Regiões mais ativas</b>${ind.regioes_mais_ativas.map(x => `<div>${esc(x.nome)} · ${x.atividade}</div>`).join('') || '<small>sem atividade registrada ainda</small>'}</div>
        <div class="cbCard" style="cursor:default"><b>Tipos que mais cresceram</b>${ind.categorias_que_mais_cresceram.map(x => `<div><span style="color:${C.CORES[x.categoria] || '#ccc'}">●</span> ${esc(x.nome)} · +${x.novas}</div>`).join('') || '<small>nada novo no período</small>'}</div>
        <div class="cbCard" style="cursor:default"><b>Mais usadas</b>${ind.mais_usadas.map(x => `<div class="cbRow" data-id="${esc(x.id)}" style="margin-top:2px">${esc(x.texto)} <small>· ${x.usos}×</small></div>`).join('') || '<small>—</small>'}</div>
      </div><div class="sec" style="margin-top:12px;font-size:11px;letter-spacing:1.5px;color:#7fd8ff">DIA A DIA</div>${comEventos.map(x => `<div class="cbDia"><b>${dataBR(x.dia)}</b> · ${x.novas} nova(s), ${x.editadas} edição(ões), ${x.usadas} uso(s)${x.arquivadas ? ', ' + x.arquivadas + ' arquivada(s)' : ''}${x.eventos.length ? '<br><small style="opacity:.7">' + x.eventos.map(esc).join(' · ') + '</small>' : ''}</div>`).join('') || '<div class="meta">Sem eventos no período.</div>'}`;
    $('tlCorpo').querySelectorAll('.cbRow').forEach(rw => rw.onclick = () => painel(idx(rw.dataset.id)));
  }

  /* ---------- consolidação ---------- */
  const NOME_SUG = { categoria: '🏷 CLASSIFICAÇÃO', juntar: '⧉ DUPLICADAS', conexao: '🔗 CONEXÃO', revisar: '⌛ DESATUALIZADA?', regiao: '✦ NOVA REGIÃO', projeto_nome: '📁 NOME DE PROJETO', ideia: '💡 IDEIA (hipótese)' };
  function cartaoSug(s) {
    const t = s.tipo_sinapse && TIPOS[s.tipo_sinapse];
    return `<div class="sug" data-s="${esc(s.sid)}"><label class="ck"><input type="checkbox" class="sgck" value="${esc(s.sid)}"><h6 style="margin:0">${NOME_SUG[s.tipo] || s.tipo}${t ? ` · <span style="color:${t.cor}">${esc(t.nome)}</span>` : ''}${s.fonte === 'ia' ? ' · IA' : s.fonte === 'sonho' ? ' · sonho' : ''}</h6></label>
      <ul>${s.textos.map(x => `<li>${esc(x)}</li>`).join('')}${s.total_ids > s.textos.length ? `<li>… e mais ${s.total_ids - s.textos.length}</li>` : ''}</ul>
      ${s.tipo === 'categoria' ? `<div class="novo">→ ${esc(C.NOMES[s.categoria] || s.categoria)}</div>` : s.tipo === 'regiao' ? `<div class="novo">→ região "${esc(s.regiao)}"</div>` : s.tipo === 'projeto_nome' ? `<div class="novo">"${esc(s.de)}" → "${esc(s.projeto)}"</div>` : ''}
      <div class="mot">${esc(s.motivo || '')}${s.confianca ? ` · confiança ${pct(s.confianca)}` : ''}</div>
      <div class="bts" style="margin-top:6px"><button class="pri" data-a="ok">Aplicar</button><button data-a="ver">👁 Ver</button><button data-a="x">Rejeitar</button></div></div>`;
  }
  function ligarSugs(corpo, aoMudar) {
    corpo.querySelectorAll('.sug').forEach(d => {
      const sid = d.dataset.s;
      d.querySelector('[data-a=ver]').onclick = async () => { const r = await sys('cerebro_sugestoes', {}); const s = r.sugestoes.find(x => x.sid === sid); if (!s) return; const is = (s.ids || []).map(idx).filter(i => i >= 0); C.destaque = new Set(is); C.destaque.sugestao = true; C.pintar(); if (modo === '3d') C.voarPara(is); };
      d.querySelector('[data-a=x]').onclick = async () => { try { await sys('cerebro_sugestao', { sid, acao: 'rejeitar' }); d.remove(); C.msg('Rejeitada: não sugiro de novo.'); } catch (e) { C.msg('⚠ ' + e.message); } };
      d.querySelector('[data-a=ok]').onclick = async () => { try { const r = await sys('cerebro_sugestao', { sid }); d.remove(); C.msg('✓ ' + r.resumo + ' (↶ desfaz)'); await recarregar(); aoMudar && aoMudar(); } catch (e) { C.msg('⚠ ' + e.message); } };
    });
  }
  async function consolidar(rodar = true) {
    C.selec = -1; C.pintar();
    const corpo = lado('🧹 CONSOLIDAÇÃO NEURAL', `<div class="meta">${rodar ? '⏳ analisando: sem classificação, duplicadas, conexões, contradições, desatualizadas, regiões…' : 'carregando…'}</div>`);
    let r; try { r = rodar ? await sys('cerebro_consolidar', { com_ia: true }) : { ...(await sys('cerebro_sugestoes', {})) }; } catch (e) { corpo.innerHTML = `<div class="meta">⚠ ${esc(e.message)}</div>`; return; }
    const rel = rodar ? r : r.relatorio, l = r.sugestoes || [];
    const IA = { usada: 'IA usada para tipar as relações (Groq/Gemini grátis).', nao_usada: 'Sem IA nesta rodada.', limite_do_dia: 'Limite diário da IA atingido: usei só regras.', sem_resposta: 'A IA não respondeu: usei só regras.', nada_para_analisar: '' };
    corpo.innerHTML = `${rel ? `<div class="meta">${esc(rel.resumo)}<br>${esc(IA[rel.ia] || '')} ${rel.reforcadas ? `· ${rel.reforcadas} conexão(ões) consistente(s) reforçada(s).` : ''}</div>` : ''}
      <div class="bts"><button id="csTodas">☑ Marcar todas</button><button class="pri" id="csLote">Aplicar marcadas</button><button id="csIA" title="A revisão de textos com IA (repetidas, desatualizadas, conflitos, tipo errado) — a de antes">🤖 Revisão de textos com IA</button></div>
      <div class="meta">Antes de aplicar em lote, a NOVA faz uma cópia de segurança. Junções nunca apagam: as repetidas ficam arquivadas.</div>
      ${l.length ? l.map(cartaoSug).join('') : '<div class="meta">✓ Nada pendente: a memória está organizada.</div>'}`;
    $('csTodas').onclick = () => corpo.querySelectorAll('.sgck').forEach(c => c.checked = true);
    $('csIA').onclick = () => C.organizar();
    $('csLote').onclick = async () => {
      const sids = [...corpo.querySelectorAll('.sgck:checked')].map(c => c.value); if (!sids.length) return C.msg('Marque as sugestões primeiro.');
      if (!(await confirmar(`Aplicar ${sids.length} sugestão(ões)? Faço uma cópia de segurança antes, e dá para desfazer com ↶.`, 'Posso aplicar as sugestões marcadas?'))) return;
      try { const x = await sys('cerebro_aplicar_lote', { sids }); C.msg(`✓ ${x.resumo}${x.erros ? ' · ' + x.erros.length + ' com erro' : ''} (↶ desfaz)`); await recarregar(); consolidar(false); } catch (e) { C.msg('⚠ ' + e.message); }
    };
    ligarSugs(corpo);
  }
  $('cbCons').onclick = () => consolidar(true);

  /* ---------- sonho ---------- */
  const TIPO_DESC = { relacao_projetos: 'Relação entre projetos', assunto_recorrente: 'Assunto recorrente', conhecimento_complementar: 'Conhecimentos que se completam', contradicao: 'Possível contradição', lacuna: 'Informação que falta', solucao_reutilizavel: 'Solução reutilizável', ideia: 'Ideia' };
  function mostrarSonho(r, corpo) {
    const pend = new Set();
    corpo.innerHTML = `<div class="meta">${esc(r.aviso || '')}<br>${dataBR(r.quando)} · ${r.memorias_analisadas} memórias · ${esc(r.via)}</div>` + (r.descobertas.length ? r.descobertas.map((d, k) => `<div class="sug"><h6>🔮 HIPÓTESE · ${esc(TIPO_DESC[d.tipo] || d.tipo)} · confiança ${pct(d.confianca)}</h6><b style="font-size:13px">${esc(d.titulo)}</b><div style="margin:4px 0">${esc(d.texto)}</div>
      <div class="mot">Baseado em: ${d.base.map(id => { const n = C.mapa && C.mapa.nos[idx(id)]; return `<a href="#" data-id="${esc(id)}" style="color:#7fd8ff">${esc(n ? n.t.slice(0, 50) : id)}</a>`; }).join(' · ')}</div>
      ${d.sugestao ? (pend.add(d.sugestao), `<div class="bts" style="margin-top:6px" data-s="${esc(d.sugestao)}"><button class="pri" data-a="ok">${d.sinapse ? '🔗 Criar a conexão' : '💡 Guardar como ideia'}</button><button data-a="x">Descartar</button></div>`) : ''}</div>`).join('') : '<div class="meta">Nenhuma descoberta desta vez.</div>');
    corpo.querySelectorAll('a[data-id]').forEach(a => a.onclick = e => { e.preventDefault(); irPara(a.dataset.id); });
    corpo.querySelectorAll('.bts[data-s]').forEach(b => {
      b.querySelector('[data-a=ok]').onclick = async () => { try { const x = await sys('cerebro_sugestao', { sid: b.dataset.s }); b.innerHTML = '<span class="meta">✓ ' + esc(x.resumo) + '</span>'; await recarregar(); } catch (e) { C.msg('⚠ ' + e.message); } };
      b.querySelector('[data-a=x]').onclick = async () => { try { await sys('cerebro_sugestao', { sid: b.dataset.s, acao: 'rejeitar' }); b.innerHTML = '<span class="meta">descartada</span>'; } catch (e) { C.msg('⚠ ' + e.message); } };
    });
  }
  async function sonhar(rodar = true) {
    const corpo = lado('💤 NEURAL DREAMING', '<div class="meta">⏳ reexaminando memórias antigas, procurando relações entre projetos, lacunas e soluções reutilizáveis…</div>');
    try {
      if (!rodar) { const r = await sys('cerebro_sonhos'); if (!r.sonhos.length) { corpo.innerHTML = '<div class="meta">Ainda não sonhou. <button id="snAgora">💤 Sonhar agora</button></div>'; $('snAgora').onclick = () => sonhar(true); return; } return mostrarSonho({ ...r.sonhos[0], aviso: 'Último sonho (são hipóteses, não fatos).' }, corpo); }
      mostrarSonho(await sys('cerebro_sonhar', {}), corpo);
    } catch (e) { corpo.innerHTML = `<div class="meta">⚠ ${esc(e.message)}</div><div class="bts"><button id="snUlt">Ver o último sonho</button></div>`; const b = $('snUlt'); if (b) b.onclick = () => sonhar(false); }
  }
  $('cbSonho').onclick = () => sonhar(true);

  /* ---------- saúde ---------- */
  const COR_CLS = { Excelente: '#5ee0a0', Bom: '#8ecae6', 'Necessita organização': '#ffd166', 'Necessita atualização': '#ff9f43', 'Problemas identificados': '#ff5a6e' };
  async function saude() {
    const corpo = lado('🩺 SAÚDE DA MEMÓRIA', '<div class="meta">⏳ examinando…</div>');
    let r; try { r = await sys('cerebro_saude'); } catch (e) { corpo.innerHTML = `⚠ ${esc(e.message)}`; return; }
    let cam = null; try { cam = await sys('cerebro_camadas'); } catch (_) {}
    corpo.innerHTML = `<div><span class="cbBadge" style="color:${COR_CLS[r.classificacao]};border-color:${COR_CLS[r.classificacao]}">${esc(r.classificacao)}</span></div>
      <div class="meta">${r.total} memórias (${r.ativas} em uso) · ${r.sinapses_ativas} conexões guardadas${r.sem_significado_ainda ? ` · ${r.sem_significado_ainda} ainda sem significado calculado` : ''}${r.nota ? '<br>' + esc(r.nota) : ''}</div>
      ${r.insights.length ? `<div class="sec">O QUE EU PERCEBI</div>${r.insights.map(x => `<div>• ${esc(x)}</div>`).join('')}` : ''}
      <div class="sec">PONTOS A MELHORAR</div>${r.problemas.length ? r.problemas.map(p => `<details class="con"><summary><b>${p.quantidade}</b> · ${esc(p.titulo)}</summary>${p.exemplos.map(x => `<div class="mot">– ${esc(x)}</div>`).join('')}<div style="margin-top:4px">→ ${esc(p.recomendacao)}</div></details>`).join('') : '<div class="meta">Nada a melhorar agora.</div>'}
      ${cam ? `<div class="sec">TRÊS CAMADAS</div><div class="grid2"><span>Curto prazo</span><span>${cam.curto_prazo.anotacoes.length} anotação(ões) temporária(s) · ${cam.curto_prazo.tarefas_em_andamento} tarefa(s) em andamento</span><span>Longo prazo</span><span>${cam.longo_prazo.ativas} em uso · ${cam.longo_prazo.arquivadas} arquivadas · ${cam.longo_prazo.fixadas} fixadas</span><span>Associativa</span><span>${cam.associativa.sinapses_guardadas} conexões guardadas · ${cam.associativa.relacoes_por_significado} por significado · ${cam.associativa.sugeridas} sugeridas</span></div>
        ${cam.curto_prazo.anotacoes.map(a => `<div class="cbRow" style="cursor:default"><span>⏳ ${esc(a.texto)}<br><small style="opacity:.6">expira ${dataBR(a.expira)}${a.projeto ? ' · 📁 ' + esc(a.projeto) : ''}</small></span><button data-p="${esc(a.id)}" style="margin-left:auto">↑ Guardar de vez</button></div>`).join('')}` : ''}
      <div class="bts" style="margin-top:8px"><button class="pri" id="shCons">🧹 Consolidar agora</button></div>`;
    $('shCons').onclick = () => consolidar(true);
    corpo.querySelectorAll('[data-p]').forEach(b => b.onclick = async () => { try { await sys('memoria_promover', { id: b.dataset.p }); C.msg('Guardada na memória de longo prazo.'); await recarregar(); saude(); } catch (e) { C.msg('⚠ ' + e.message); } });
  }
  $('cbSaude').onclick = saude;

  /* ---------- nova memória ---------- */
  $('cbNova').onclick = () => {
    const corpo = lado('➕ NOVA MEMÓRIA', `<textarea id="nmTx" rows="5" style="width:100%" placeholder="O que a NOVA deve lembrar? (senhas e chaves não entram)"></textarea>
      <div class="grid2" style="margin-top:6px"><span>Tipo</span><select id="nmCat">${Object.keys(C.NOMES).filter(c => c !== 'diario').map(c => `<option value="${c}" ${c === 'outro' ? 'selected' : ''}>${esc(C.NOMES[c])}</option>`).join('')}</select>
      <span>Projeto</span><input id="nmPj" list="nmPjs" placeholder="(nenhum)"><span>Região</span><input id="nmRg" placeholder="(a do projeto ou do tipo)"></div>
      <datalist id="nmPjs">${[...new Set((C.mapa ? C.mapa.nos : []).map(x => x.p).filter(Boolean))].map(p => `<option value="${esc(p)}">`).join('')}</datalist>
      <div class="bts" style="margin-top:6px"><button class="pri" id="nmOk">Guardar</button></div>`);
    $('nmOk').onclick = async () => { const t = $('nmTx').value.trim(); if (!t) return $('nmTx').focus(); try { const r = await sys('memoria_salvar', { texto: t, categoria: $('nmCat').value, projeto: $('nmPj').value, regiao: $('nmRg').value, origem: 'manual' }); C.msg(r.ja_existia ? 'Já existia uma igual.' : 'Guardada (↶ desfaz)'); await recarregar(); const i = idx(r.id); if (i >= 0) painel(i); } catch (e) { C.msg('⚠ ' + e.message); } };
    corpo.querySelector('#nmTx').focus();
  };

  /* ---------- configurações ---------- */
  $('cbCfg').onclick = async () => {
    const corpo = lado('⚙ CÉREBRO · CONFIGURAÇÕES', '<div class="meta">carregando…</div>');
    let c, bk; try { [c, bk] = await Promise.all([sys('cerebro_config'), sys('cerebro_backups')]); } catch (e) { corpo.innerHTML = '⚠ ' + esc(e.message); return; }
    corpo.innerHTML = `<div class="sec">ROTINA AUTOMÁTICA</div>
      <div class="grid2"><span>Consolidação</span><select id="cfCons"><option value="desligado">desligada</option><option value="diario">todo dia</option><option value="semanal">toda semana</option></select></div>
      <div class="meta">A automática usa só regras (sem gastar IA) e só SUGERE; você aprova depois.</div>
      <label class="ck"><input type="checkbox" id="cfSonho" ${c.sonhar_auto ? 'checked' : ''}> Neural Dreaming automático (no máximo 1 por semana)</label>
      <label class="ck"><input type="checkbox" id="cfOcioso" ${c.sonhar_ocioso ? 'checked' : ''}> …só quando o PC estiver ocioso (15 min sem uso)</label>
      <div class="meta">Limites: IA na consolidação ${c.limites.ia_na_consolidacao_por_dia}×/dia · sonhos manuais ${c.limites.sonhos_manuais_por_dia}×/dia · até ${c.limites.memorias_por_sonho} memórias por sonho. Última consolidação: ${dataBR(c.ultima_consolidacao)} · último sonho: ${dataBR(c.ultimo_sonho)}</div>
      <div class="sec">O QUE A NOVA PODE GUARDAR SOZINHA</div><div class="meta">Desmarcado = ela não guarda esse tipo por conta própria (o que você cadastrar sempre entra). Senhas e chaves nunca entram.</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px">${c.categorias.filter(x => x.id !== 'diario').map(x => `<label class="ck"><input type="checkbox" class="cfCat" value="${x.id}" ${c.auto_bloqueadas.includes(x.id) ? '' : 'checked'}> ${esc(x.nome)}</label>`).join('')}</div>
      <div class="bts" style="margin-top:6px"><button class="pri" id="cfOk">Salvar</button><button id="cfExp">⤓ Exportar o cérebro</button></div>
      <div class="sec">CÓPIAS DE SEGURANÇA (${bk.copias.length})</div><div class="meta">Feitas antes de operações em lote e ao ligar o cérebro neural. Ficam as 20 mais recentes.</div>
      ${bk.copias.map(x => `<div class="cbRow" style="cursor:default"><span>${dataBR(x.quando)} · ${esc(x.motivo || '')}<br><small style="opacity:.6">${x.memorias ?? '?'} memórias</small></span><button data-r="${esc(x.nome)}" style="margin-left:auto">↺ Restaurar</button></div>`).join('')}`;
    $('cfCons').value = c.consolidar_auto;
    $('cfOk').onclick = async () => { try { await sys('cerebro_config', { consolidar_auto: $('cfCons').value, sonhar_auto: $('cfSonho').checked, sonhar_ocioso: $('cfOcioso').checked, auto_bloqueadas: [...corpo.querySelectorAll('.cfCat')].filter(x => !x.checked).map(x => x.value) }); C.msg('Configurações salvas.'); } catch (e) { C.msg('⚠ ' + e.message); } };
    $('cfExp').onclick = async () => { try { const r = await sys('cerebro_exportar', {}); C.msg(`Exportado: ${r.memorias} memórias (as privadas ficaram de fora) em ${r.salvo}`); } catch (e) { C.msg('⚠ ' + e.message); } };
    corpo.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
      if (!(await confirmar(`Restaurar a memória como estava nesta cópia?\n\n${b.dataset.r}\n\nO estado atual também é guardado antes, então dá para voltar.`, 'Posso restaurar essa cópia da memória?'))) return;
      try { const r = await sys('cerebro_restaurar', { nome: b.dataset.r }); C.msg(`Restaurado (${r.memorias} memórias). O estado anterior ficou em ${r.copia_do_estado_anterior}.`); await recarregar(); } catch (e) { C.msg('⚠ ' + e.message); }
    });
  };

  /* ---------- a NOVA usando o cérebro (IA e atalhos) ---------- */
  TOOL_DECLS.push(
    { name: 'memoria_lembrar', description: 'MEMÓRIA ASSOCIATIVA: lembra pelo significado (não precisa das mesmas palavras), segue as conexões (decisão → motivo, problema → solução) e respeita o projeto. Use para "qual foi aquela decisão…", "já resolvemos algo parecido?", "o que eu tinha falado sobre…". Se não achar, diga que não lembra.', parameters: { type: 'OBJECT', properties: { pergunta: { type: 'STRING' }, projeto: { type: 'STRING', description: 'projeto de que ele está falando (opcional)' } }, required: ['pergunta'] } },
    { name: 'memoria_fontes', description: 'Mostra de quais memórias veio a última lembrança (para "de onde você tirou isso?").', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'memoria_temporaria', description: 'Anota algo TEMPORÁRIO (curto prazo, expira sozinho em ~3 dias): contexto de uma tarefa em andamento, algo só de hoje. Para o que deve durar, use memoria_salvar.', parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING' }, projeto: { type: 'STRING' }, horas: { type: 'NUMBER' } }, required: ['texto'] } },
    { name: 'cerebro_saude', description: 'Autodiagnóstico da memória (Neural Health): o que está desorganizado, duplicado, sem conexão, desatualizado. Abre o cérebro.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'cerebro_consolidar', description: 'Consolidação neural da memória: sugere classificações, conexões, junções e regiões (nada muda sem aprovação). Abre o cérebro.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'cerebro_sonhar', description: 'Neural Dreaming: reexamina as memórias atrás de relações entre projetos, lacunas e soluções reutilizáveis (hipóteses). Abre o cérebro.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'cerebro_visao', description: 'Abre o cérebro da memória numa visão: 3d, regioes, conexoes ou tempo (linha do tempo da evolução).', parameters: { type: 'OBJECT', properties: { modo: { type: 'STRING', enum: ['3d', 'regioes', 'conexoes', 'tempo'] } } } });
  Object.assign(ACTION_LABEL, { memoria_lembrar: 'Lembrando', memoria_fontes: 'Fontes da memória', memoria_temporaria: 'Anotando (curto prazo)', cerebro_saude: 'Examinando a memória', cerebro_consolidar: 'Consolidando a memória', cerebro_sonhar: 'Sonhando', cerebro_visao: 'Abrindo o cérebro' });
  const abrirCom = async f => { await C.abrir(); await f(); };
  LOCAL_TOOLS.cerebro_saude = async () => { await abrirCom(saude); const r = await sys('cerebro_saude'); return { classificacao: r.classificacao, problemas: r.problemas.map(p => `${p.quantidade} ${p.titulo}`), insights: r.insights, instrucao: 'O diagnóstico está na tela. Diga em 1-2 frases a classificação e o principal ponto.' }; };
  LOCAL_TOOLS.cerebro_consolidar = async () => { await C.abrir(); consolidar(true); return { aberto: true, instrucao: 'Diga que a consolidação está rodando na tela e que nada muda sem ele aprovar.' }; };
  LOCAL_TOOLS.cerebro_sonhar = async () => { await C.abrir(); sonhar(true); return { aberto: true, instrucao: 'Diga que o Neural Dreaming está rodando na tela e que o resultado são hipóteses, não fatos.' }; };
  LOCAL_TOOLS.cerebro_visao = async a => { await C.abrir(); $('cbModo').value = (a && a.modo) || '3d'; $('cbModo').onchange(); return { aberto: true }; };
  async function mostrarFontes() {
    const r = await sys('memoria_fontes');
    if (!r.fontes.length) return { fontes: 0, instrucao: 'Diga que a última resposta não usou nenhuma memória guardada.' };
    sysCall('hud_popup', { tipo: 'lista', id: 'fontes-memoria', icone: '🧠', rotulo: '◈ DE ONDE EU TIREI', titulo: r.pergunta || 'Última lembrança', sub: `${r.fontes.length} memória(s)`,
      itens: r.fontes.map((m, k) => ({ n: k + 1, titulo: m.texto.slice(0, 120), sub: `${C.NOMES[m.categoria] || m.categoria}${m.projeto ? ' · ' + m.projeto : ''} · ${m.data} · origem: ${m.origem}`, botoes: [{ rotulo: 'Ver no cérebro', cmd: 'cerebro_ver_memoria', dados: { id: m.id } }] })), duracao: 3 * 60000 }).catch(() => {});
    return { fontes: r.fontes.length, instrucao: 'As fontes estão na tela. Diga em 1 frase.' };
  }
  LOCAL_TOOLS.memoria_fontes = mostrarFontes;
  (window.__novaCmdHandlers ||= {}).cerebro_ver_memoria = async d => { await C.abrir(); const i = idx(d && d.id); if (i >= 0) C.selecionar(i); };
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const n = String(raw || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[?!.]+$/, '').trim();
    if (!window.NovaLocked && /^(nova,? )?(de onde (voce|vc) (tirou|lembrou|sabe) (isso|disso)|qual (a|foi a) fonte( disso)?|mostra as fontes)$/.test(n)) { try { addMsg(String(raw).trim(), 'user'); } catch (_) {} const r = await mostrarFontes(); if (!r.fontes) try { (window.announce || reply)('Essa resposta não veio de nenhuma memória guardada.'); } catch (_) {} return; }
    if (!window.NovaLocked && /^(nova,? )?(como esta|diagnostico|saude) (a )?(minha |sua )?memoria$/.test(n)) { try { addMsg(String(raw).trim(), 'user'); } catch (_) {} const r = await LOCAL_TOOLS.cerebro_saude(); try { (window.announce || reply)(`Diagnóstico da memória: ${r.classificacao.toLowerCase()}. Os detalhes estão na tela.`); } catch (_) {} return; }
    return _pi.call(this, raw, ...rest);
  };
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () { return _b.apply(this, arguments) + '\nMEMÓRIA: para lembrar algo antigo use memoria_lembrar (segue as conexões). Nunca invente lembrança: se não achar, diga que não lembra. Deduzida/hipótese = diga que é hipótese. De outro projeto = diga de qual e que precisa conferir.'; };

  window.__cerebroNeural = { painel, consolidar, sonhar, saude, renderVista, get modo() { return modo; } };
})();
