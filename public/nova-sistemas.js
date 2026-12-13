/* NOVA — SISTEMAS (modo trabalho): planejar com o Claude Code ou o Codex, aprovar o plano de etapas e construir
   etapa por etapa — um constrói, o outro revisa —, vendo o andamento e testando cada função à mão.
   Back-end: src/sistema-novo.js (plano) + src/sistema-etapas.js (condução). Abre por "sistema novo", "meus sistemas"
   ou pela opção "Sistemas" do modo trabalho. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const D = document;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NOME = { claude: 'Claude Code', codex: 'Codex' };
  const TIPO = { fundacao: 'Fundação', funcionalidade: 'Funcionalidade', interface: 'Interface', auditoria: 'Auditoria', entrega: 'Entrega', lancamento: 'Lançamento' };
  const COR = { aguardando: 'var(--muted)', construindo: 'var(--id-destaque,#7fd4ff)', testando: 'var(--id-destaque,#7fd4ff)', revisando: 'var(--id-destaque,#7fd4ff)', corrigindo: 'var(--sem-aviso,#fc6)',
    teste_manual: 'var(--sem-aviso,#fc6)', aprovada: 'var(--sem-ok,#7ee08a)', travada: 'var(--sem-erro,#f77)', interrompida: 'var(--sem-aviso,#fc6)', cancelada: 'var(--muted)' };

  const css = D.createElement('style');
  css.textContent = `
  #sistemas{margin:auto;width:min(1180px,96vw);height:min(820px,93vh);box-sizing:border-box;padding:18px 20px;background:rgba(6,8,11,.97);color:var(--text,#e3e5e7);border:1px solid var(--line,#2a2f37);border-radius:18px;overflow:hidden;font:14px/1.45 Inter,system-ui,sans-serif}
  #sistemas::backdrop{background:rgba(0,0,0,.7)}
  #sistemas[open]{display:flex;flex-direction:column;gap:12px}
  #sistemas header{display:flex;align-items:center;gap:10px}
  #sistemas header strong{flex:1;letter-spacing:.2em;font-size:13px;color:var(--id-destaque,#e9edf2)}
  #sistemas button{font:inherit;color:inherit;background:#12151a;border:1px solid var(--line,#2a2f37);border-radius:9px;padding:7px 12px;cursor:pointer}
  #sistemas button:hover{border-color:var(--id-destaque,#9ee6ff)}
  #sistemas button.prim{background:var(--id-destaque,#e9edf2);color:#0b0c0e;border-color:transparent;font-weight:600}
  #sistemas button:disabled{opacity:.45;cursor:default}
  #sistemas input,#sistemas textarea,#sistemas select{font:inherit;color:inherit;background:#0d1014;border:1px solid var(--line,#2a2f37);border-radius:8px;padding:7px 9px;box-sizing:border-box}
  #sistemas textarea{width:100%;resize:vertical}
  #sistemas .corpo{flex:1;min-height:0;display:flex;gap:14px}
  #sistemas .col{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;overflow:auto}
  #sistemas .caixa{background:#0b0e12;border:1px solid #1e232a;border-radius:12px;padding:12px}
  #sistemas .muted{color:var(--muted,#8a929c);font-size:12.5px}
  #sistemas .msg{padding:8px 11px;border-radius:10px;max-width:88%;white-space:pre-wrap}
  #sistemas .msg.voce{align-self:flex-end;background:#1a1e24}
  #sistemas .msg.ag{align-self:flex-start;background:#0f1419;border:1px solid #1e2a33}
  #sistemas .chat{display:flex;flex-direction:column;gap:8px;overflow:auto;flex:1;min-height:0}
  #sistemas table{width:100%;border-collapse:collapse;font-size:12.5px}
  #sistemas td,#sistemas th{border-bottom:1px solid #1a1f25;padding:5px 4px;text-align:left;vertical-align:top}
  #sistemas th{color:var(--muted,#8a929c);font-weight:500}
  #sistemas td input{width:100%}
  #sistemas td.tit{min-width:190px} #sistemas td.mov{white-space:nowrap} #sistemas td.mov button{padding:3px 7px}
  #sistemas .etapa{display:flex;gap:10px;align-items:center;padding:9px 10px;border-radius:10px;border:1px solid #1b2027;cursor:pointer}
  #sistemas .etapa.sel{border-color:var(--id-destaque,#9ee6ff);background:#0e141a}
  #sistemas .num{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:12px;border:2px solid}
  #sistemas .chip{font-size:11.5px;padding:2px 8px;border-radius:12px;border:1px solid #2a2f37}
  #sistemas .rot{display:grid;grid-template-columns:1fr auto;gap:6px 10px;padding:9px 0;border-bottom:1px solid #1a1f25}
  #sistemas .rot .ok{color:var(--sem-ok,#7ee08a)} #sistemas .rot .pb{color:var(--sem-erro,#f77)}
  #sistemas .barra{height:6px;border-radius:4px;background:#1a1f25;overflow:hidden} #sistemas .barra i{display:block;height:100%;background:var(--id-destaque,#9ee6ff)}
  #sistemas .log{font:12px/1.4 ui-monospace,Consolas,monospace;color:#aeb6c2;white-space:pre-wrap;max-height:170px;overflow:auto}
  #sistemas .cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}`;
  D.head.append(css);

  const dlg = D.createElement('dialog'); dlg.id = 'sistemas'; D.body.append(dlg);
  let estado = { vista: 'lista', id: null, sel: null, painel: null };
  let poll = 0;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return r && r.result !== undefined ? r.result : r; };
  let ultimoAviso = null;
  const aviso = (t, erro) => { ultimoAviso = { t, erro, ate: Date.now() + 12000 }; pintarAviso(); };
  function pintarAviso() { const f = dlg.querySelector('footer'); if (!f || !ultimoAviso || Date.now() > ultimoAviso.ate) return; f.textContent = ultimoAviso.t; f.style.color = ultimoAviso.erro ? 'var(--sem-erro,#f77)' : 'var(--muted,#8a929c)'; }
  const tentar = fn => async (...a) => { try { await fn(...a); } catch (e) { aviso(e.message || String(e), true); } };
  let tituloAntes = '';
  function moldura(titulo, corpo, botoes = '') {
    // mesma tela redesenhada (clique, atualização automática): guarda e devolve a rolagem de cada coluna
    const rol = titulo === tituloAntes ? [...dlg.querySelectorAll('.col, .chat')].map(x => x.scrollTop) : null;
    tituloAntes = titulo;
    dlg.innerHTML = `<header><strong>${esc(titulo)}</strong>${botoes}<button data-a="aoVivo">◉ Ao vivo</button><button data-a="config">⚙</button><button data-a="fechar">Fechar</button></header><div class="corpo">${corpo}</div><footer class="muted"></footer>`;
    pintarAviso();
    if (rol) [...dlg.querySelectorAll('.col, .chat')].forEach((x, i) => { if (rol[i] != null) x.scrollTop = rol[i]; });
  }

  /* ---------- lista ---------- */
  async function vistaLista() {
    estado = { vista: 'lista', id: null, sel: null, painel: null }; pararPoll();
    const l = (await sys('sistema_listar')).sistemas || [];
    const cards = l.map(s => { const tot = s.etapas, feitas = 0; return `<div class="caixa" data-abrir="${esc(s.id)}" style="cursor:pointer"><b>${esc(s.nome || 'Sem nome')}</b><div class="muted">${esc(s.ideia)}</div>
      <div class="muted" style="margin-top:6px">${s.pasta ? 'Em construção' : s.pronto ? 'Plano pronto para aprovar' : 'Planejando'} · ${tot} etapa(s)</div></div>`; }).join('');
    moldura('SISTEMAS', `<div class="col"><div class="cards">${cards || '<div class="muted">Nenhum sistema ainda.</div>'}</div></div>`, '<button class="prim" data-a="novo">+ Sistema novo</button>');
  }
  /* ---------- novo ---------- */
  function vistaNovo() {
    moldura('SISTEMA NOVO', `<div class="col" style="max-width:720px;margin:0 auto">
      <div class="caixa"><label>Nome (opcional)<br><input id="snNome" style="width:100%" placeholder="ex.: Agenda do Salão"></label></div>
      <div class="caixa"><label>Conte o sistema com as suas palavras<br><textarea id="snIdeia" rows="6" placeholder="Para quem é, o que precisa fazer, onde vai rodar…"></textarea></label></div>
      <div class="caixa"><div>Com quem planejar?</div><label><input type="radio" name="snCom" value="claude" checked> Claude Code (Opus)</label> &nbsp; <label><input type="radio" name="snCom" value="codex"> Codex (GPT-6.3 Astra)</label>
      <div class="muted">A conversa usa a sua assinatura. Depois do plano aprovado, os dois se alternam: um constrói, o outro revisa.</div></div>
      <div><button class="prim" data-a="comecar">Começar a conversa</button> <button data-a="lista">Voltar</button></div></div>`);
  }
  /* ---------- planejamento ---------- */
  function linhasPlano(etapas) {
    return etapas.map((e, i) => `<tr data-i="${i}"><td>${i + 1}</td><td class="tit"><input data-k="titulo" value="${esc(e.titulo)}"></td>
      <td><select data-k="tipo">${Object.entries(TIPO).map(([k, v]) => `<option value="${k}"${k === e.tipo ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><select data-k="constroi"><option value="claude"${e.constroi === 'claude' ? ' selected' : ''}>Claude</option><option value="codex"${e.constroi === 'codex' ? ' selected' : ''}>Codex</option></select><input data-k="modelo" value="${esc(e.modelo)}" title="modelo de quem constrói"></td>
      <td class="muted">${NOME[e.revisa] || ''}<br>${esc(e.modelo_revisao || '')}</td>
      <td><input type="checkbox" data-k="portao"${e.portao ? ' checked' : ''} title="você aprova esta etapa"></td>
      <td class="mov"><button data-mover="-1">↑</button><button data-mover="1">↓</button><button data-tirar>✕</button></td></tr>`).join('');
  }
  function vistaPlanejar(p) {
    estado.vista = 'planejar';
    const conv = (p.conversa || []).map(m => `<div class="msg ${m.de === 'voce' ? 'voce' : 'ag'}">${m.de === 'voce' ? '' : '<b>' + esc(NOME[m.de] || 'Agente') + ':</b> '}${esc(m.texto)}</div>`).join('');
    const pl = p.plano || {};
    const etapas = pl.etapas || [];
    moldura('PLANEJANDO · ' + (p.nome || 'sistema novo'), `
      <div class="col" style="flex:.9"><div class="chat caixa" id="snChat">${conv || '<div class="muted">Comece descrevendo o sistema.</div>'}</div>
        <div style="display:flex;gap:8px"><textarea id="snMsg" rows="2" placeholder="Responda ou peça mudanças no plano…"></textarea><button class="prim" data-a="enviar">Enviar</button></div>
        <div class="muted">Conversando com o ${esc(NOME[p.com] || 'Claude Code')}. <button data-a="trocar">Trocar para ${p.com === 'codex' ? 'o Claude Code' : 'o Codex'}</button></div></div>
      <div class="col" style="flex:1.1"><div class="caixa"><b>${esc(pl.nome || p.nome || '')}</b><div class="muted">${esc(pl.resumo || '')}</div>
        ${(pl.funcionalidades_v1 || []).length ? '<div style="margin-top:6px">' + pl.funcionalidades_v1.map(f => '• ' + esc(f)).join('<br>') + '</div>' : ''}</div>
        <div class="caixa"><b>Etapas</b> <span class="muted">(${etapas.length}${etapas.some(e => ['auditoria', 'entrega', 'lancamento'].includes(e.tipo)) ? ' · as 3 últimas (auditoria, entrega e lançamento) são da NOVA e só rodam se você começar' : ' · a NOVA acrescenta auditoria, entrega e lançamento no fim'})</span>
        <table><tr><th>#</th><th>Etapa</th><th>Tipo</th><th>Constrói / modelo</th><th>Revisa</th><th>Portão</th><th></th></tr><tbody id="snEt">${linhasPlano(etapas)}</tbody></table>
        <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button data-a="addEtapa">+ Etapa</button><button data-a="salvarPlano">Salvar alterações</button><button data-a="prototipo" title="Uma página clicável de como o sistema vai ficar, antes de construir">🖼 ${p.prototipo ? `Protótipo (v${p.prototipo.n} aprovada)` : 'Ver um protótipo antes'}</button><button class="prim" data-a="aprovarPlano"${etapas.length ? '' : ' disabled'}>Aprovar plano e criar o projeto</button></div></div></div>`,
      '<button data-a="lista">← Sistemas</button>');
    const ch = dlg.querySelector('#snChat'); ch.scrollTop = ch.scrollHeight;
  }
  function lerTabela() {
    return [...dlg.querySelectorAll('#snEt tr')].map(tr => { const o = {}; tr.querySelectorAll('[data-k]').forEach(i => { o[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.value.trim(); }); return o; }).filter(e => e.titulo);
  }
  /* ---------- construção ---------- */
  function vistaObra(p) {
    estado.vista = 'obra';
    const sel = estado.sel || p.atual || 1; estado.sel = sel;
    const lista = p.etapas.map(e => `<div class="etapa${e.n === sel ? ' sel' : ''}" data-sel="${e.n}"><span class="num" style="border-color:${COR[e.status]};color:${COR[e.status]}">${e.status === 'aprovada' ? '✓' : e.n}</span>
      <div style="flex:1;min-width:0"><div>${esc(e.titulo)}</div><div class="muted">${TIPO[e.tipo] || ''} · ${NOME[e.constroi]} constrói · ${NOME[e.revisa]} revisa${e.portao ? ' · portão' : ''}</div></div><span class="chip" style="color:${COR[e.status]}">${esc(e.status_texto)}</span></div>`).join('');
    const e = p.etapas[sel - 1] || p.etapas[0];
    const pct = Math.round(100 * p.aprovadas / Math.max(1, p.total));
    const topo = `${p.abrir ? `<button class="prim" data-a="previa" title="Abre o sistema como ele está agora (${esc(p.abrir.de)})">▶ Ver o sistema</button>` : `<button data-a="previa" title="Ainda não achei como abrir">▶ Ver o sistema</button>`}${p.previa_rodando ? '<button data-a="pararPrevia">■ Fechar o sistema</button>' : ''}<button data-a="pasta">📁 Pasta</button><button data-a="prototipo">🖼 Protótipo</button>`;
    moldura(p.nome.toUpperCase(), `
      <div class="col" style="flex:.85"><div class="caixa"><div class="muted">${p.aprovadas} de ${p.total} etapas aprovadas</div><div class="barra"><i style="width:${pct}%"></i></div><div class="muted" style="margin-top:6px">${esc(p.pasta || '')}</div></div>${lista}</div>
      <div class="col" style="flex:1.15">${detalheEtapa(p, e)}</div>`,
      topo + '<button data-a="lista">← Sistemas</button>');
  }
  function detalheEtapa(p, e) {
    if (!e) return '';
    const roda = p.rodando && p.rodando.n === e.n;
    const bt = [];
    if (['aguardando', 'interrompida', 'cancelada'].includes(e.status) && e.n === p.atual) bt.push(`<button class="prim" data-a="iniciar" data-n="${e.n}">${e.status === 'aguardando' ? 'Começar a etapa' : 'Retomar a etapa'}</button>`);
    if (roda) bt.push(`<button data-a="cancelar">Cancelar</button>`);
    if (e.status === 'travada' && e.discordancia) bt.push(`<button class="prim" data-a="aprovarAssim" data-n="${e.n}">Aprovar mesmo assim</button>`);
    if (e.status === 'travada' && !roda) {
      bt.push(`<button class="${e.falta_programa ? 'prim' : ''}" data-a="testarDeNovo" data-n="${e.n}" title="Roda os testes de novo sem refazer o código (use depois de instalar o que faltava)">↻ Testar de novo</button>`);
      bt.push(`<button data-a="iniciar" data-n="${e.n}" title="O agente constrói a etapa de novo">Começar a etapa de novo</button>`);
      if (!e.falta_programa && e.ramo) bt.push(`<button data-a="pularRevisao" data-n="${e.n}" title="Vai direto para o seu teste com o código que já está salvo, sem outra revisão">⏭ Pular a revisão e testar eu mesmo</button>`);
    }
    if (e.status === 'interrompida' && !roda && e.ramo) bt.push(`<button data-a="pularRevisao" data-n="${e.n}">⏭ Pular a revisão e testar eu mesmo</button>`);
    if (e.status === 'teste_manual') { const falta = (e.roteiro || []).filter(r => r.resultado !== 'ok').length; bt.push(`<button class="prim" data-a="aprovar" data-n="${e.n}"${falta ? ' disabled title="teste e marque todas as funções"' : ''}>Aprovar a etapa${e.portao ? ' (portão)' : ''}</button>`);
      if (falta) bt.push(`<button data-a="aprovarSemTeste" data-n="${e.n}" title="Os testes automáticos e a revisão já passaram; aprova sem você testar à mão">⏩ Aprovar sem testar (${falta} função(ões) sem marcar)</button>`); }
    const roteiro = e.status === 'teste_manual' || e.status === 'aprovada' ? `<div class="caixa"><b>Roteiro de teste</b> <span class="muted">— teste cada função à mão no sistema aberto</span>
      ${(e.roteiro || []).map((r, i) => `<div class="rot"><div><b>${esc(r.funcao)}</b><div class="muted">Como: ${esc(r.como)}</div><div class="muted">Deve acontecer: ${esc(r.esperado)}</div>
        ${e.status === 'teste_manual' ? `<input data-nota="${i}" placeholder="o que aconteceu (se deu problema)" value="${esc(r.nota || '')}" style="width:100%;margin-top:4px">` : r.nota ? `<div class="muted">Nota: ${esc(r.nota)}</div>` : ''}</div>
        <div>${e.status === 'teste_manual' ? `<button data-marca="${i}" data-r="ok" class="${r.resultado === 'ok' ? 'prim' : ''}">✓ Funcionou</button><br><button data-marca="${i}" data-r="problema" style="margin-top:4px${r.resultado === 'problema' ? ';border-color:var(--sem-erro,#f77)' : ''}">✗ Deu problema</button>` : r.resultado === 'ok' ? '<span class="ok">✓</span>' : '<span class="pb">—</span>'}</div></div>`).join('')}
      ${e.status === 'teste_manual' ? `<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">${e.previa || p.abrir ? `<button data-a="previa" data-n="${e.n}">▶ Abrir o sistema</button><button data-a="pararPrevia">■ Parar</button>${e.previa && e.previa.zerar ? `<button data-a="zerar" data-n="${e.n}">Zerar dados de teste</button>` : ''}` : '<span class="muted">Ainda não achei como abrir este sistema (sem iniciar.bat, npm start ou index.html).</span>'}</div>
        <textarea id="snCorr" rows="2" placeholder="Outro ajuste que você quer (opcional)" style="margin-top:8px"></textarea><button data-a="corrigir" data-n="${e.n}">Pedir correção</button>` : ''}</div>` : '';
    const corrTravada = e.status === 'travada' && !roda ? `<div class="caixa"><b>Pedir uma correção ao ${NOME[e.constroi]}</b><textarea id="snCorr" rows="2" placeholder="O que ele deve ajustar" style="margin-top:6px"></textarea><button data-a="corrigir" data-n="${e.n}" style="margin-top:6px">Pedir correção</button></div>` : '';
    const rev = e.revisao ? `<div class="caixa"><b>Revisão do ${NOME[e.revisao.por]}</b>: ${e.revisao.aprovado ? 'aprovado' : 'pediu correções'}${(e.revisao.itens || []).map(i => `<div class="muted">[${esc(i.gravidade)}] ${esc(i.texto)}</div>`).join('')}</div>` : '';
    return `<div class="caixa"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>Etapa ${e.n} — ${esc(e.titulo)}</b><span class="chip" style="color:${COR[e.status]}">${esc(e.status_texto)}</span></div>
      <div class="muted">${esc(e.descricao)}</div>${e.pronto_quando ? `<div class="muted">Pronto quando: ${esc(e.pronto_quando)}</div>` : ''}
      <div class="muted" style="margin-top:6px">Constrói: ${NOME[e.constroi]} (${esc(e.modelo)}, esforço ${esc(e.esforco)}) · Revisa: ${NOME[e.revisa]} (${esc(e.modelo_revisao)})${e.ramo ? ' · ramo ' + esc(e.ramo) : ''}${e.trocou ? ` · trocou para o ${NOME[e.trocou.para]} (limite)` : ''}</div>
      ${e.testes ? `<div class="muted">Testes automáticos: ${esc(e.testes.resumo || '')}</div>` : ''}
      ${e.motivo ? `<div style="color:var(--sem-erro,#f77);margin-top:6px">${esc(e.motivo)}</div>` : ''}
      ${roda && p.rodando.agora ? `<div class="muted">Agora: ${esc(p.rodando.agora)}</div>` : ''}
      <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">${bt.join('')}</div></div>
      ${roteiro}${corrTravada}${rev}${(e.log || []).length ? `<div class="caixa"><b>Andamento</b><div class="log">${e.log.map(l => new Date(l.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '  ' + esc(l.texto)).join('\n')}</div></div>` : ''}`;
  }

  /* ---------- abrir e atualizar ---------- */
  async function abrirSistema(id) {
    estado.id = id;
    const p = await sys('sistema_painel', { id });
    estado.painel = p;
    if (p.pasta) vistaObra(p); else vistaPlanejar(p);
    if (p.rodando) iniciarPoll(); else pararPoll();
  }
  function iniciarPoll() { if (poll) return; poll = setInterval(async () => { if (!dlg.open || !estado.id) return pararPoll(); try { const p = await sys('sistema_painel', { id: estado.id }); estado.painel = p; if (estado.vista === 'obra') { const foco = D.activeElement && D.activeElement.closest && D.activeElement.closest('#sistemas input,#sistemas textarea'); if (!foco) vistaObra(p); } if (!p.rodando) pararPoll(); } catch (_) {} }, 3000); }
  function pararPoll() { clearInterval(poll); poll = 0; }
  async function abrir() { if (!dlg.open) dlg.showModal(); if (estado.id) await abrirSistema(estado.id); else await vistaLista(); }

  async function planejar(args, txt) {
    aviso(txt || 'Pensando… (a resposta leva alguns segundos)');
    dlg.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try { const r = await sys('sistema_planejar', args); estado.id = r.id; await abrirSistema(r.id); aviso(r.pronto ? 'O plano está pronto. Ajuste as etapas se quiser e aprove.' : ''); }
    finally { dlg.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  }

  dlg.addEventListener('click', tentar(async ev => {
    const b = ev.target.closest('button,[data-abrir],[data-sel]'); if (!b) return;
    const a = b.dataset.a, n = +b.dataset.n || undefined, id = estado.id;
    if (b.dataset.abrir) return abrirSistema(b.dataset.abrir);
    if (b.dataset.sel) { estado.sel = +b.dataset.sel; return vistaObra(estado.painel); }
    if (b.dataset.marca != null) {
      const i = +b.dataset.marca, nota = (dlg.querySelector(`[data-nota="${i}"]`) || {}).value || '';
      if (b.dataset.r === 'problema' && !nota.trim()) { aviso('Escreva no campo o que aconteceu, para o agente saber o que corrigir.', true); return; }
      await sys('sistema_roteiro_marcar', { id, n: estado.sel, i, resultado: b.dataset.r, nota }); return abrirSistema(id);
    }
    if (b.dataset.mover || b.dataset.tirar !== undefined) {
      const rows = lerTabela(), tr = b.closest('tr'), i = +tr.dataset.i;
      if (b.dataset.tirar !== undefined) rows.splice(i, 1); else { const j = i + +b.dataset.mover; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; }
      dlg.querySelector('#snEt').innerHTML = linhasPlano(rows.map(r => ({ ...r, revisa: r.constroi === 'claude' ? 'codex' : 'claude' }))); return;
    }
    switch (a) {
      case 'fechar': pararPoll(); dlg.close(); return;
      case 'prototipo': if (estado.vista === 'planejar') try { await sys('sistema_plano_editar', { id, etapas: lerTabela() }); } catch (_) {}
        return window.__novaPrototipo && window.__novaPrototipo.abrir({ chave: 'sis:' + id, sistema_id: id, titulo: (estado.painel && estado.painel.nome) || 'Sistema', aoAprovar: () => { if (estado.vista === 'planejar') abrirSistema(id); } });
      case 'lista': estado.id = null; return vistaLista();
      case 'novo': return vistaNovo();
      case 'config': return vistaConfig();
      case 'aoVivo': if (window.__novaAoVivo) { pararPoll(); dlg.close(); await window.__novaAoVivo.abrir('nucleo'); } return;
      case 'comecar': { const ideia = dlg.querySelector('#snIdeia').value.trim(); if (!ideia) return aviso('Conte o sistema primeiro.', true);
        return planejar({ ideia, nome: dlg.querySelector('#snNome').value.trim(), com: (dlg.querySelector('[name=snCom]:checked') || {}).value || 'claude' }); }
      case 'enviar': { const m = dlg.querySelector('#snMsg').value.trim(); if (!m) return; return planejar({ id, mensagem: m }); }
      case 'trocar': { const com = estado.painel.com === 'codex' ? 'claude' : 'codex'; return planejar({ id, com, mensagem: `(A partir daqui, ${NOME[com]} continua o planejamento.)` }); }
      case 'addEtapa': { const rows = lerTabela(); rows.push({ titulo: 'Nova etapa', tipo: 'funcionalidade', constroi: '', modelo: '', portao: false }); dlg.querySelector('#snEt').innerHTML = linhasPlano(rows); return; }
      case 'salvarPlano': await sys('sistema_plano_editar', { id, etapas: lerTabela() }); aviso('Plano salvo.'); return abrirSistema(id);
      case 'aprovarPlano': await sys('sistema_plano_editar', { id, etapas: lerTabela() }); aviso('Criando o projeto…'); { const r = await sys('sistema_criar', { id }); aviso('Projeto criado em ' + r.pasta + '. Agora é começar a etapa 1.'); } return abrirSistema(id);
      case 'iniciar': { const r = await sys('sistema_etapa_iniciar', { id, n }); aviso(`${r.constroi} começou a etapa ${r.iniciada} (${r.modelo}); depois o ${r.revisa} revisa.`); await abrirSistema(id); return iniciarPoll(); }
      case 'cancelar': await sys('sistema_etapa_cancelar', { id }); aviso('Cancelando…'); return;
      case 'pularRevisao': {
        const pend = (estado.painel && estado.painel.etapas[n - 1] && estado.painel.etapas[n - 1].revisao && estado.painel.etapas[n - 1].revisao.itens || []).filter(i => /ALTO/i.test(i.gravidade)).length;
        if (pend && !confirm(`A última revisão apontou ${pend} problema(s) ALTO. Se a correção seguinte já cuidou disso, pode pular.\n\nPular a revisão e ir direto para o seu teste?`)) return;
        const r = await sys('sistema_etapa_pular_revisao', { id, n }); aviso(r.aviso); return abrirSistema(id); }
      case 'testarDeNovo': { const r = await sys('sistema_etapa_iniciar', { id, n, so_testar: true }); aviso(r.aviso); await abrirSistema(id); return iniciarPoll(); }
      case 'corrigir': { const r = await sys('sistema_etapa_corrigir', { id, n, nota: (dlg.querySelector('#snCorr') || {}).value || '' }); aviso(r.aviso); await abrirSistema(id); return iniciarPoll(); }
      case 'aprovar': case 'aprovarAssim': case 'aprovarSemTeste': {
        if (a === 'aprovarAssim' && !confirm('Construtor e revisor não chegaram a acordo. Aprovar e juntar esta etapa assim mesmo?')) return;
        if (a === 'aprovarSemTeste' && !confirm('Aprovar esta etapa sem você testar à mão? (os testes automáticos e a revisão já passaram; fica anotado no caderno do projeto)')) return;
        const r = await sys('sistema_etapa_aprovar', { id, n, mesmo_assim: a !== 'aprovar' }); aviso(r.concluido ? 'Todas as etapas aprovadas!' : `Etapa ${r.aprovada} aprovada e juntada ao projeto. Próxima: ${r.proxima.titulo}.`); estado.sel = r.proxima ? r.proxima.n : n; return abrirSistema(id); }
      case 'previa': { const r = await sys('sistema_previa_abrir', { id, n });
        if (r.aberto) { aviso('Abri ' + (r.arquivo || 'o sistema') + ' no navegador.'); return; }
        if (r.precisa_confirmar && !confirm(`Para abrir o sistema, a NOVA vai rodar na pasta do projeto:\n\n${r.comando}${r.de ? '   (de ' + r.de + ')' : ''}\n\n${r.url ? 'e abrir ' + r.url + ' no navegador.\n\n' : r.abre_sozinho ? 'Ele mesmo abre o navegador.\n\n' : ''}Esse comando foi escrito pelo agente. Rodar?`)) return;
        const r2 = await sys('sistema_previa_abrir', { id, n, confirmado: true }); aviso('Sistema aberto' + (r2.url ? ' em ' + r2.url : '') + '. Teste cada função do roteiro.'); return abrirSistema(id); }
      case 'pararPrevia': await sys('sistema_previa_parar', { id }); aviso('Sistema fechado.'); return abrirSistema(id);
      case 'pasta': await sys('sistema_pasta_abrir', { id }); aviso('Abri a pasta do projeto.'); return;
      case 'zerar': { const r = await sys('sistema_dados_zerar', { id, n }); if (r.precisa_confirmar && !confirm('Recriar os dados de teste com:\n\n' + r.comando + '\n\nRodar?')) return;
        const r2 = await sys('sistema_dados_zerar', { id, n, confirmado: true }); aviso(r2.ok ? 'Dados de teste recriados.' : 'Não deu certo: ' + r2.saida, !r2.ok); return; }
      case 'limparRec': await sys('codex_pesquisa_config', { limpar_recusados: true }); aviso('Pronto: a NOVA vai tentar esses modelos de novo.'); return vistaConfig();
      case 'salvarConfig': { const v = k => dlg.querySelector('#cfg_' + k).value.trim();
        await sys('sistema_config', { seguir_sozinho: dlg.querySelector('#cfgSeguir').checked, avisar_celular: dlg.querySelector('#cfgCel').checked, trocar_por_limite: dlg.querySelector('#cfgLim').checked,
          modelos: { claude: { forte: v('cf'), medio: v('cm'), leve: v('cl') }, codex: { topo: v('xt'), forte: v('xf'), rapido: v('xr'), leve: v('xl') } } }); aviso('Configurações salvas.'); return; }
    }
  }));
  dlg.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && ev.target.id === 'snMsg') { ev.preventDefault(); dlg.querySelector('[data-a=enviar]').click(); } });
  async function vistaConfig() {
    const c = await sys('sistema_config', {}), m = c.modelos;
    let rec = []; try { rec = (await sys('codex_pesquisa_config', {})).modelos_recusados || []; } catch (_) {}
    const campo = (id, rot, v) => `<label class="muted">${rot}<br><input id="cfg_${id}" value="${esc(v)}"></label>`;
    moldura('SISTEMAS · CONFIGURAÇÕES', `<div class="col" style="max-width:760px;margin:0 auto"><div class="caixa"><b>Modelos usados nas etapas</b><div class="muted">Os nomes mudam com o tempo: atualize aqui quando sair um modelo novo.</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px">${campo('cf', 'Claude forte', m.claude.forte)}${campo('cm', 'Claude médio', m.claude.medio)}${campo('cl', 'Claude leve', m.claude.leve)}<span></span>
      ${campo('xt', 'Codex topo', m.codex.topo)}${campo('xf', 'Codex forte', m.codex.forte)}${campo('xr', 'Codex rápido', m.codex.rapido)}${campo('xl', 'Codex leve', m.codex.leve)}</div></div>
      ${rec.length ? `<div class="caixa"><b>Modelos que a sua conta do Codex recusou</b><div class="muted">${rec.map(esc).join(', ')} — nesses casos a NOVA usa o modelo padrão da sua conta. Troque os nomes acima pelo que aparece no comando /model do Codex.</div><button data-a="limparRec" style="margin-top:6px">Tentar esses modelos de novo</button></div>` : ''}
      <div class="caixa"><label><input type="checkbox" id="cfgSeguir"${c.seguir_sozinho ? ' checked' : ''}> <b>Seguir sozinho</b>: quando os testes automáticos e a revisão passarem, aprovar a etapa sem o meu teste e começar a próxima</label>
      <div class="muted">Para antes da auditoria, da entrega e do lançamento. Se algo travar, a NOVA avisa e espera você. Gasta a cota dos agentes sem pausa entre as etapas.</div></div>
      <div class="caixa"><label><input type="checkbox" id="cfgLim"${c.trocar_por_limite ? ' checked' : ''}> Se um agente bater no limite de uso, o outro continua a etapa</label><br>
      <label><input type="checkbox" id="cfgCel"${c.avisar_celular ? ' checked' : ''}> Avisar no celular (toca como chamada) quando uma etapa precisar de mim</label></div>
      <div><button class="prim" data-a="salvarConfig">Salvar</button> <button data-a="lista">Voltar</button></div></div>`);
  }

  window.__novaSistemas = { abrir, abrirSistema };
  TOOL_DECLS.push({ name: 'abrir_sistemas', description: 'Abre a tela SISTEMAS do modo trabalho: criar um sistema novo (conversa de planejamento com o Claude Code ou o Codex), aprovar o plano de etapas e acompanhar a construção (um agente constrói, o outro revisa, o usuário testa cada função). Use para "sistema novo", "quero criar um sistema", "meus sistemas", "como está o meu sistema".', parameters: { type: 'OBJECT', properties: {} } });
  LOCAL_TOOLS.abrir_sistemas = async () => { await abrir(); return { na_tela: true, instrucao: 'Diga em uma frase que a tela de sistemas está aberta.' }; };
  if (typeof ACTION_LABEL !== 'undefined') ACTION_LABEL.abrir_sistemas = '🧩 Sistemas';
  const RE = /^(nova,? )?((quero )?(criar|fazer|comecar) (um )?sistema( novo)?|sistema novo|novo sistema|(abrir |abre )?(meus|os) sistemas|como (esta|ta) (o )?meu sistema)$/;
  window.__novaSistemasRE = RE;
  if (typeof processInput === 'function') {
    const orig = processInput;
    processInput = async function (txt, ...r) {
      const t = String(txt || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[!?.]+$/, '').trim();
      if (!window.NovaLocked && RE.test(t)) { addMsg(String(txt).trim(), 'user'); await abrir(); try { (window.announce || reply)('Abri a tela de sistemas.'); } catch (_) {} return; }
      return orig.call(this, txt, ...r);
    };
  }
})();
