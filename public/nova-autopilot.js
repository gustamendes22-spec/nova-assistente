/* NOVA AUTOPILOT (modo ciano) — painel de operações, só com dados reais (src/autopilot.js).
   Mostra o estado operacional (monitorando, analisando, executando, verificando, aguardando autorização, concluído,
   interrompido), tarefas autônomas e da Central, rotinas e vigias, projetos (Git, só leitura), incidentes, objetivos,
   as autorizações que continuam valendo e o histórico. Não cria permissão nova: a cor ciano não autoriza nada. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const quando = iso => { if (!iso) return ''; try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  const confirmar = (t, v) => (typeof askConfirm === 'function' ? askConfirm(t, v) : Promise.resolve(confirm(t)));
  const ESTF = { EXECUTING: 'Claude executando', CORRECTING: 'Claude corrigindo', WAITING_AUDIT: 'esperando auditoria', AUDITING: 'em auditoria', RE_AUDITING: 'nova auditoria', CORRECTION_REQUIRED: 'precisa de correção', SECURITY_BLOCKED: 'bloqueada (crítico)', PROMPT_READY: 'prompt pronto', PLANNING: 'planejando', WAITING_CHATGPT: 'esperando o ChatGPT' };

  const css = el('style');
  css.textContent = `
  .side.auto{left:0;right:auto;width:min(760px,97vw);transform:translateX(-102%);border-left:none;border-right:1px solid var(--id-borda)}
  .side.auto.open{transform:none} .auto .corpo{padding:14px 18px;overflow:auto;display:grid;gap:12px;align-content:start;flex:1} .auto header h2{color:var(--id-destaque)}
  .auto .grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px} .auto .sub{font-size:11.5px;opacity:.68}
  .auto .caixa{border:1px solid var(--id-borda);border-radius:12px;padding:12px;display:grid;gap:6px;align-content:start;background:rgba(0,0,0,.22)} .auto .caixa h4{margin:0;font-size:11px;letter-spacing:.16em;color:var(--id-destaque)}
  .auto .est{display:flex;gap:6px;flex-wrap:wrap} .auto .est span{font-size:11px;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.12);opacity:.45;transition:all .4s}
  .auto .est span.on{opacity:1;border-color:var(--id-destaque);color:var(--id-destaque);background:var(--id-fundo-ativo);box-shadow:0 0 12px rgba(var(--id-rgb),.35)}
  .auto .est span.atual{animation:apPulso 2.4s ease-in-out infinite} @keyframes apPulso{50%{box-shadow:0 0 20px rgba(var(--id-rgb),.6)}}
  .auto .estado{font-size:16px;color:var(--id-destaque)} .auto .li{font-size:12.5px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,.06)}
  .auto .alta{color:var(--sem-perigo)} .auto .media{color:var(--sem-aviso)} .auto .baixa{color:var(--sem-neutro)} .auto .ok{color:var(--sem-sucesso)}
  .auto .linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center} .auto button.mini{padding:3px 9px;font-size:11px}`;
  document.head.append(css);
  const aba = el('aside', 'side plan auto'); aba.id = 'autoDrawer';
  aba.innerHTML = `<header><h2>🛰 NOVA AUTOPILOT</h2><span><button class="iconbtn" id="apAtualiza" title="Atualizar">↻</button> <button class="iconbtn" id="apFechar">✕</button></span></header><div class="corpo" id="apCorpo"></div>`;
  document.body.append(aba);
  const $ = id => document.getElementById(id);
  let timer = null;
  $('apFechar').onclick = () => { aba.classList.remove('open'); clearInterval(timer); };
  $('apAtualiza').onclick = () => render();

  async function abrir() {
    for (const o of document.querySelectorAll('.side.open')) if (o !== aba && o.id !== 'drawer') o.classList.remove('open');
    aba.classList.add('open'); await render(); clearInterval(timer); timer = setInterval(() => { if (aba.classList.contains('open') && !document.hidden) render(); }, 15000);
    return { aberto: true };
  }
  async function render() {
    const c = $('apCorpo'); if (!c.innerHTML) c.innerHTML = '<div class="sub">lendo o estado real da NOVA…</div>';
    let r; try { r = await sys('autopilot_painel'); } catch (e) { c.innerHTML = '⚠ ' + esc(e.message); return; }
    const ta = r.tarefas.autonoma;
    c.innerHTML = `<div class="caixa"><h4>ESTADO OPERACIONAL</h4><div class="estado">${esc(r.estado.rotulo)}</div><div class="sub">${esc(r.estado.motivo)}</div>
        <div class="est">${r.estado.todos.map(e => `<span class="${e.ativo ? 'on' : ''}${e.id === r.estado.atual ? ' atual' : ''}" title="${esc(e.motivo || 'nada agora')}">${esc(e.nome)}</span>`).join('')}</div>
        <div class="sub">Atualizado ${quando(r.atualizado)} · atualiza sozinho a cada 15 s enquanto aberto.</div></div>
      <div class="grade">
        <div class="caixa"><h4>TAREFAS AUTÔNOMAS</h4>${ta ? `<div class="li"><b>${esc(ta.objetivo)}</b><br><span class="sub">${esc(ta.status)}${ta.etapas ? ` · etapa ${Math.min(ta.etapa + 1, ta.etapas.length)} de ${ta.etapas.length}` : ''}${ta.ultima ? ' · ' + esc(ta.ultima) : ''}</span>${ta.pergunta && ta.status === 'aguardando' ? `<div class="media">❓ ${esc(ta.pergunta)}</div>` : ''}</div>
            <div class="linha">${ta.status === 'rodando' ? '<button class="mini" id="apPausa">⏸ Pausar</button>' : ''}${['pausada', 'aguardando'].includes(ta.status) ? '<button class="mini" id="apSegue">▶ Continuar</button>' : ''}${['rodando', 'pausada', 'aguardando'].includes(ta.status) ? '<button class="mini" id="apCancela">✕ Cancelar</button>' : ''}</div>` : '<div class="sub">Nenhuma tarefa autônoma. Peça: "faz isso sozinha: …".</div>'}
          ${r.tarefas.central.length ? `<div class="sub" style="margin-top:6px">PAINEL DE DESENVOLVIMENTO</div>${r.tarefas.central.map(t => `<div class="li">${esc(t.titulo)} <span class="sub">· ${esc(t.projeto)} · ${esc(ESTF[t.estado] || t.estado)}</span></div>`).join('')}` : ''}</div>
        <div class="caixa"><h4>ESPECIALISTAS (${(r.especialistas || []).length})</h4>${(r.especialistas || []).map(e => `<div class="li">${e.pausado ? '⏸' : '🧑‍🔧'} <b>${esc(e.nome)}</b> <span class="sub">${esc(e.agenda || 'quando você chamar')} · hoje ${e.hoje}/${e.limite_dia}${e.proxima && !e.pausado ? ' · próxima ' + quando(e.proxima) : ''}</span>${e.ultima ? `<br><span class="sub">${e.ultima.ok === false ? '⚠ ' : ''}${esc(String(e.ultima.resultado || '').slice(0, 120))}</span>` : ''}</div>`).join('') || '<div class="sub">Nenhum. Peça: "cria um especialista que…".</div>'}
          <div class="linha"><button class="mini" id="apEsp">Gerenciar especialistas</button></div></div>
        <div class="caixa"><h4>INCIDENTES (${r.incidentes.length})</h4>${r.incidentes.map(i => `<div class="li"><span class="${i.gravidade}">●</span> ${esc(i.texto)}<br><span class="sub">${esc(i.origem)}${i.quando ? ' · ' + quando(i.quando) : ''}</span></div>`).join('') || '<div class="ok">✓ Nenhum incidente registrado.</div>'}</div>
        <div class="caixa"><h4>ROTINAS AUTOMÁTICAS</h4>${r.rotinas.rotinas.map(x => `<div class="li">${x.ativa ? '●' : '○'} ${esc(x.nome)} <span class="sub">${esc(typeof x.quando === 'string' ? x.quando : JSON.stringify(x.quando || ''))}</span></div>`).join('')}
          ${r.rotinas.vigias.map(v => `<div class="li">👁 ${esc(v.nome)} <span class="sub">${v.ativa ? 'ativa' : 'pausada'}${v.a_cada_min ? ' · a cada ' + v.a_cada_min + ' min' : ''}${v.erro ? ' · ' : ''}</span>${v.erro ? `<span class="media">${esc(v.erro)}</span>` : ''}</div>`).join('')}
          ${r.rotinas.lembretes != null ? `<div class="li">⏰ ${r.rotinas.lembretes} lembrete(s)</div>` : ''}${r.rotinas.memoria ? `<div class="li">🧠 Memória: consolidação ${esc(r.rotinas.memoria.consolidacao)} · sonho ${esc(r.rotinas.memoria.sonho)}</div>` : ''}
          ${!r.rotinas.rotinas.length && !r.rotinas.vigias.length ? '<div class="sub">Nenhuma rotina ou vigia criada.</div>' : ''}</div>
        <div class="caixa"><h4>PROJETOS (${r.projetos.length})</h4>${r.projetos.map(p => `<div class="li"><b>${esc(p.nome)}</b> <span class="sub">${p.git ? (p.git.ligado ? 'ligado ao GitHub' : 'só no PC') + (p.git.alterados ? ` · ${p.git.alterados} sem salvar` : '') + (p.git.a_enviar ? ` · ${p.git.a_enviar} commit(s) para enviar` : '') : 'sem Git'}${p.tarefa ? ` · tarefa: ${esc(p.tarefa.titulo)} (${esc(ESTF[p.tarefa.estado] || p.tarefa.estado)})` : ''}</span></div>`).join('') || '<div class="sub">Nenhum projeto cadastrado.</div>'}
          <div class="sub">Só leitura: o Autopilot acompanha, não publica nem faz deploy.</div></div>
        <div class="caixa"><h4>OBJETIVOS</h4>${r.objetivos.map(o => `<div class="li">🎯 ${esc(o.nome)} <span class="sub">${o.feitos}/${o.total} · próximo: ${esc(o.proximo)}${o.prazo ? ' · até ' + esc(o.prazo) : ''}</span></div>`).join('') || '<div class="sub">Nenhum objetivo. Diga: "meu objetivo é…".</div>'}</div>
        <div class="caixa"><h4>PERMISSÕES DE AUTONOMIA</h4><div class="sub">A cor ciano não autoriza nada. Continuam pedindo o seu "sim":</div>${r.permissoes.sempre_pedem.map(p => `<div class="li">🔒 ${esc(p.acao)} <span class="sub">· ${esc(p.como)}</span></div>`).join('')}
          <div class="li">⏱ Tarefa autônoma: até ${r.permissoes.limites_tarefa_autonoma.acoes} ações e ${r.permissoes.limites_tarefa_autonoma.minutos} min por vez; para com ${esc(r.permissoes.limites_tarefa_autonoma.pausar)}.</div>
          <div class="li">✋ Confirmações ativas nesta tela: ${typeof CONFIRM !== 'undefined' ? Object.keys(CONFIRM).length : '?'} tipos de ação.</div></div>
        <div class="caixa"><h4>HISTÓRICO DE ATIVIDADES</h4>${r.historico.map(h => `<div class="li"><span class="${h.ok ? 'ok' : 'media'}">${h.ok ? '✓' : '✕'}</span> ${esc(h.acao)} <span class="sub">${quando(h.quando)}${h.erro ? ' · ' + esc(h.erro) : ''}</span></div>`).join('') || '<div class="sub">Sem ações registradas.</div>'}</div>
        <div class="caixa"><h4>AINDA NÃO CONFIGURADO</h4>${r.nao_configurado.map(x => `<div class="li">○ ${esc(x.recurso)} <span class="sub">· ${esc(x.como)}</span></div>`).join('')}</div>
      </div>`;
    const ae = $('apEsp'); if (ae) ae.onclick = () => (window.__novaCmdHandlers || {}).especialistas_ver && window.__novaCmdHandlers.especialistas_ver();
    const pa = $('apPausa'); if (pa) pa.onclick = async () => { await sys('tarefa_pausar'); render(); };
    const sg = $('apSegue'); if (sg) sg.onclick = async () => { if (!(await confirmar(`Continuar a tarefa autônoma "${ta.objetivo}"?${ta.pergunta ? '\n\nEla perguntou: ' + ta.pergunta : ''}`, 'Posso continuar a tarefa?'))) return; try { await sys('tarefa_continuar', ta.status === 'aguardando' ? { resposta: 'sim' } : {}); } catch (e) { fala(e.message); } render(); };
    const cc = $('apCancela'); if (cc) cc.onclick = async () => { if (!(await confirmar('Cancelar a tarefa autônoma?', 'Cancelo a tarefa?'))) return; await sys('tarefa_cancelar'); render(); };
  }
  window.novaAutopilot = { abrir, render };
  LOCAL_TOOLS.abrir_autopilot = async () => { if (window.novaModos) await window.novaModos.entrar('autopilot'); else await abrir(); const r = await sys('autopilot_painel').catch(() => null); return { aberto: true, estado: r && r.estado.rotulo, incidentes: r && r.incidentes.length, instrucao: 'Diga em 1-2 frases o estado operacional e se há incidentes.' }; };
  TOOL_DECLS.push({ name: 'abrir_autopilot', description: 'MODO AUTOPILOT: painel de operações (tarefas autônomas, rotinas, vigias, projetos, incidentes, objetivos, permissões e histórico), com dados reais.', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.abrir_autopilot = 'Abrindo o Autopilot';
})();
