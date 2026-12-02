/* NOVA — ABA DE PLANEJAMENTO (Nemotron 3 Ultra, gratuito pelo OpenRouter).
   • Aba "🧭 Planejar": você descreve o que quer, o Nemotron devolve o plano (etapas, dúvidas, riscos, como saber que
     ficou pronto) e você manda a NOVA executar, copia ou guarda. Mostra se ele está funcionando e quantos usos hoje.
   • Quando a NOVA monta um plano de tarefa (planejar_tarefa), quem planeja é o Nemotron; o Groq continua executando.
   • Se o Nemotron não funcionar (sem chave, limite do dia, fora do ar, privacidade, pedido com dado pessoal),
     a NOVA AVISA o motivo e planeja com o Groq, sem travar. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof DESK === 'undefined' || !DESK) return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return (r && r.result) || r || {}; };
  const el = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; };
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const nomesFerramentas = () => [...new Set(TOOL_DECLS.map(d => d.name))];

  // aviso de que o Nemotron não funcionou: na conversa, no HUD e em voz (uma vez por motivo a cada 10 min)
  let ultAviso = { m: '', t: 0 };
  function avisarFalha(motivo, onde, comQuem = 'o Groq', quemFalhou = 'O Nemotron') {
    const txt = `⚠ ${quemFalhou} não funcionou${onde ? ' (' + onde + ')' : ''}: ${motivo}.`;
    addMsg(txt + ` Planejei com ${comQuem}.`, 'sys');
    if (ultAviso.m === motivo && Date.now() - ultAviso.t < 10 * 60000) return;
    ultAviso = { m: motivo, t: Date.now() };
    sysCall('hud_popup', { id: 'nemotron-falhou', tipo: 'acao_fim', estado: 'erro', icone: '🧭', titulo: quemFalhou + ' não funcionou', detalhe: motivo + `. Planejei com ${comQuem}.` }).catch(() => {});
    try { speak(`${quemFalhou} não funcionou, então planejei com ${comQuem}.`); } catch (_) {}
    atualizarStatus();
  }

  /* ---------- 1) planos da NOVA (planejar_tarefa) passam pelo Nemotron ---------- */
  let perguntaPendente = null;   // { pedido, t } quando o plano voltou com dúvidas
  const _plan = LOCAL_TOOLS.planejar_tarefa;
  if (_plan) {
    LOCAL_TOOLS.planejar_tarefa = async a => {
      a = a || {};
      // plano que já veio pronto da aba (o usuário mandou executar): não planeja de novo
      if (window.__planoPronto) { const p = window.__planoPronto; window.__planoPronto = null; return _plan({ ...a, objetivo: p.objetivo || a.objetivo, etapas: p.etapas, duvidas: [] }); }
      const ped = String(window.__ultimoPedido || a.objetivo || '');
      const usar = (await sys('planejamento_status').catch(() => ({}))).usar_no_agente !== false;
      if (!usar || window.__agentPlan || /^Retome a tarefa/.test(ped) || window.__novaRemotoTarefa) return _plan(a);
      const resp = perguntaPendente && Date.now() - perguntaPendente.t < 15 * 60000 ? perguntaPendente : null;
      const status = addMsg('🧭 Montando o plano (Claude nas tarefas grandes, Nemotron nas outras)…', 'sys');
      let r;
      try { r = await sys('planejar_nemotron', { pedido: resp ? resp.pedido : ped, respostas: resp ? ped : '', ferramentas: nomesFerramentas(), rascunho: (a.etapas || []).map(String), quem: quemPlaneja() }); }
      catch (e) { r = { ok: false, motivo: e.message }; }
      status.remove();
      if (r.aviso_claude) avisarFalha(r.aviso_claude, 'plano da tarefa', r.ok ? (r.via === 'Nemotron 3 Ultra' ? 'o Nemotron' : 'o Gemini (raciocínio)') : 'o Groq', 'O Claude');
      if (!r.ok) {
        // sem chave: avisa uma vez por sessão (é configuração, não falha); o resto sempre avisa
        if (!r.sem_chave || !window.__avisouSemChave) { window.__avisouSemChave = window.__avisouSemChave || !!r.sem_chave; avisarFalha(r.motivo + (r.motivo_reserva ? '; e ' + r.motivo_reserva : ''), 'plano da tarefa'); }
        sys('planejamento_guardar', { pedido: ped, objetivo: a.objetivo, etapas: a.etapas, via: 'Groq', motivo_nemotron: r.motivo }).catch(() => {});
        perguntaPendente = null;
        return _plan(a);
      }
      if (r.aviso_nemotron) avisarFalha(r.aviso_nemotron, 'plano da tarefa', 'o Gemini (raciocínio)');
      addMsg(`🧭 Plano feito pelo ${r.via} (${r.segundos}s, ${r.etapas.length} etapas).`, 'sys');
      if (r.duvidas.length && !resp) perguntaPendente = { pedido: ped, t: Date.now() }; else perguntaPendente = null;
      const etapas = r.etapas.map(e => e.texto + (e.ferramenta ? ` [${e.ferramenta}]` : ''));
      const res = await _plan({ ...a, objetivo: r.objetivo || a.objetivo, etapas, duvidas: resp ? [] : r.duvidas, pronto_quando: r.pronto_quando || a.pronto_quando });
      return res && typeof res === 'object' ? { ...res, planejado_por: r.via, riscos: r.riscos } : res;
    };
  }

  /* ---------- 2) a aba ---------- */
  const css = document.createElement('style');
  css.textContent = `
  .side.plan{left:0;right:auto;width:min(520px,94vw);transform:translateX(-102%);border-left:none;border-right:1px solid var(--line)}
  .side.plan.open{transform:none}
  .plan .corpo{padding:14px 18px;overflow:auto;display:grid;gap:12px;align-content:start;flex:1}
  .plan textarea,.plan input[type=password]{width:100%;background:rgba(0,0,0,.28);border:1px solid var(--line);border-radius:10px;color:inherit;padding:10px;font:inherit;font-size:13px}
  .plan textarea{min-height:84px;resize:vertical}
  .plan .chip{font-size:11.5px;padding:6px 10px;border-radius:999px;border:1px solid var(--line);display:inline-block}
  .plan .chip.ok{border-color:rgba(90,220,150,.6);color:#a8f0c8} .plan .chip.erro{border-color:rgba(255,170,80,.7);color:#ffd2a0}
  .plan .res{border:1px solid var(--line);border-radius:12px;padding:12px;display:grid;gap:8px;font-size:13px;line-height:1.45}
  .plan .res ol{margin:0;padding-left:20px;display:grid;gap:4px} .plan .res h5{font-size:11px;letter-spacing:.12em;opacity:.7;margin:4px 0 0}
  .plan .res small{opacity:.6} .plan .linha{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  .plan .hist{display:grid;gap:6px} .plan .hist div{font-size:12px;padding:7px 9px;border-radius:8px;border:1px solid var(--line);cursor:pointer;opacity:.85}
  .plan .hist div:hover{opacity:1;border-color:var(--cyan2)} .plan .sub{font-size:11.5px;opacity:.65}`;
  document.head.append(css);
  const aba = el('aside'); aba.className = 'side plan'; aba.id = 'planDrawer';
  aba.innerHTML = `<header><h2>PLANEJAMENTO</h2><span><button class="iconbtn" id="planFechar">✕</button></span></header>
    <div class="corpo">
      <div class="linha"><span class="chip" id="planStatus">Nemotron 3 Ultra · verificando…</span></div>
      <div id="planChave" hidden><div class="sub" style="margin-bottom:6px">Cole a chave do OpenRouter (fica criptografada no PC; a NOVA só usa o modelo gratuito).</div>
        <div class="linha"><input type="password" id="planChaveIn" placeholder="sk-or-v1-…" style="flex:1"><button id="planChaveOk">Guardar</button></div></div>
      <textarea id="planTexto" placeholder="O que você quer planejar? (ex.: organizar a pasta Downloads por tipo e apagar os instaladores antigos; montar um site para a oficina…)"></textarea>
      <div class="linha"><span class="sub">Quem planeja:</span><select id="planQuem" style="background:rgba(0,0,0,.28);color:inherit;border:1px solid var(--line);border-radius:8px;padding:5px">
        <option value="auto">Automático: Claude nas tarefas grandes, Nemotron nas outras</option><option value="claude">Sempre o Claude (assinatura)</option><option value="gratis">Só os gratuitos (Nemotron → Gemini)</option></select></div>
      <div class="linha"><button class="primary" id="planIr">🧭 Planejar</button>
        <label class="sub" style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="planAgente"> usar o Nemotron nos planos de tarefas da NOVA</label></div>
      <div class="sub">O Claude usa a sua assinatura (o mesmo limite do Claude Code), nunca a API paga. Se o Nemotron cair, quem planeja é o Gemini 3.8 Flash pensando (raciocínio); se os dois falharem, o Groq. Não vai para eles nada da tela, de e-mails, documentos ou memórias. Pedido com dado pessoal (senha, banco, cartão, CPF, saúde) é planejado pelo Groq.</div>
      <div id="planRes"></div>
      <h5 style="font-size:11px;letter-spacing:.14em;opacity:.7;margin:6px 0 0">PLANOS ANTERIORES</h5>
      <div class="hist" id="planHist"></div>
    </div>`;
  document.body.append(aba);
  const $ = id => document.getElementById(id);
  $('planFechar').onclick = () => aba.classList.remove('open');
  const abrir = () => { aba.classList.add('open'); atualizarStatus(); setTimeout(() => $('planTexto').focus(), 250); };
  const dock = document.querySelector('.controls.dock');
  if (dock) { const b = el('button', '', '🧭 Planejar'); b.id = 'btnPlan'; b.title = 'Planejamento com o Nemotron 3 Ultra'; b.onclick = () => aba.classList.contains('open') ? aba.classList.remove('open') : abrir(); dock.insertBefore(b, document.getElementById('btnLog')); }

  const quando = iso => { try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  let planos = [];
  async function atualizarStatus() {
    let s; try { s = await sys('planejamento_status'); } catch (e) { return; }
    const chip = $('planStatus');
    $('planChave').hidden = s.chave;
    $('planAgente').checked = s.usar_no_agente;
    const erroRecente = s.ultimo_erro && (!s.ultimo_ok || s.erro_em > s.ultimo_ok);
    chip.className = 'chip ' + (!s.chave ? 'erro' : erroRecente ? 'erro' : 'ok');
    chip.textContent = !s.chave ? 'Nemotron 3 Ultra · falta a chave do OpenRouter'
      : erroRecente ? `Nemotron 3 Ultra · ⚠ não funcionou às ${quando(s.erro_em)}: ${s.ultimo_erro}`
      : `Nemotron 3 Ultra · ✓ ${s.ultimo_ok ? 'funcionando' : 'pronto'} · ${s.usos_hoje}/${s.limite_dia} usos hoje`;
    if (s.claude && s.claude.grandes) chip.textContent = (s.claude.ultimo_erro && (!s.claude.ultimo_ok || s.claude.erro_em > s.claude.ultimo_ok) ? 'Claude · ⚠ ' + s.claude.ultimo_erro + ' · ' : 'Claude nas grandes ✓ · ') + chip.textContent;
    chip.textContent += s.reserva && s.reserva.chave ? ' · reserva: Gemini 3.8 Flash (raciocínio)' : ' · sem reserva (falta a chave do Gemini)';
    chip.title = erroRecente && s.detalhe ? 'Detalhe: ' + s.detalhe : '';
    planos = s.planos || [];
    const h = $('planHist'); h.innerHTML = '';
    if (!planos.length) h.append(el('div', 'cursor:default', 'Nenhum plano ainda.'));
    for (const p of planos) { const d = el('div'); d.textContent = `${quando(p.quando)} · ${p.via}${p.motivo_nemotron ? ' (Nemotron falhou)' : ''} — ${p.objetivo || p.pedido}`; d.onclick = () => mostrar(p); h.append(d); }
  }
  $('planChaveOk').onclick = async () => {
    const v = $('planChaveIn').value.trim(); if (!v) return;
    try { await sys('cofre_guardar', { openrouter: v }); $('planChaveIn').value = ''; addMsg('🔐 Chave do OpenRouter guardada no cofre.', 'sys'); atualizarStatus(); }
    catch (e) { addMsg('⚠ ' + e.message, 'sys'); }
  };
  const quemPlaneja = () => { try { return localStorage.getItem('novaPlanQuem') || 'auto'; } catch (_) { return 'auto'; } };
  $('planQuem').value = quemPlaneja();
  $('planQuem').onchange = e => { try { localStorage.setItem('novaPlanQuem', e.target.value); } catch (_) {} sys('planejamento_config', { claude_grandes: e.target.value !== 'gratis' }).then(atualizarStatus); };
  $('planAgente').onchange = e => sys('planejamento_config', { usar_no_agente: e.target.checked }).then(atualizarStatus);

  function textoDoPlano(p) {
    return `${p.objetivo || p.pedido}\n\n${p.etapas.map((e, i) => `${i + 1}. ${e.texto}${e.ferramenta ? ' [' + e.ferramenta + ']' : ''}`).join('\n')}` +
      (p.riscos && p.riscos.length ? `\n\nRiscos:\n- ${p.riscos.join('\n- ')}` : '') + (p.pronto_quando ? `\n\nPronto quando: ${p.pronto_quando}` : '');
  }
  function mostrar(p) {
    const box = $('planRes'); box.innerHTML = '';
    const r = el('div'); r.className = 'res';
    r.append(el('div', 'font-weight:600', p.objetivo || p.pedido), el('small', '', `${p.via}${p.segundos ? ' · ' + p.segundos + 's' : ''} · ${quando(p.quando || new Date().toISOString())}`));
    if (p.motivo_nemotron) r.append(el('div', 'color:#ffd2a0;font-size:12px', '⚠ Nemotron não funcionou: ' + p.motivo_nemotron));
    const ol = el('ol'); for (const e of p.etapas) { const li = el('li', '', e.texto); if (e.ferramenta) li.append(el('small', '', '  · ' + e.ferramenta)); ol.append(li); } r.append(el('h5', '', 'ETAPAS'), ol);
    if (p.duvidas && p.duvidas.length) {
      r.append(el('h5', '', 'DÚVIDAS (responda e replaneje)')); p.duvidas.forEach(d => r.append(el('div', '', '• ' + d)));
      const resp = el('textarea'); resp.placeholder = 'Suas respostas…'; resp.style.minHeight = '54px';
      const rb = el('button', '', '↻ Replanejar com as respostas'); rb.onclick = () => planejar(p.pedido, resp.value);
      r.append(resp, rb);
    }
    if (p.riscos && p.riscos.length) { r.append(el('h5', '', 'RISCOS')); p.riscos.forEach(x => r.append(el('div', '', '• ' + x))); }
    if (p.pronto_quando) r.append(el('h5', '', 'PRONTO QUANDO'), el('div', '', p.pronto_quando));
    const bt = el('div'); bt.className = 'linha';
    const exec = el('button', '', '▶ Executar com a NOVA'); exec.className = 'primary';
    exec.onclick = () => {
      window.__planoPronto = { objetivo: p.objetivo || p.pedido, etapas: p.etapas.map(e => e.texto + (e.ferramenta ? ` [${e.ferramenta}]` : '')) };
      aba.classList.remove('open');
      processInput(`Execute este plano (já está pronto, chame planejar_tarefa com ele e siga as etapas): ${textoDoPlano(p)}`);
    };
    const cp = el('button', '', '📋 Copiar'); cp.onclick = () => navigator.clipboard.writeText(textoDoPlano(p)).then(() => { cp.textContent = '✓ Copiado'; }).catch(() => sys('copiar_para_area_de_transferencia', { texto: textoDoPlano(p) }).then(() => { cp.textContent = '✓ Copiado'; }));
    bt.append(exec, cp);
    if (p.id) { const del = el('button', '', '🗑'); del.title = 'Apagar do histórico'; del.onclick = () => sys('planejamento_apagar', { id: p.id }).then(() => { box.innerHTML = ''; atualizarStatus(); }); bt.append(del); }
    r.append(bt); box.append(r);
  }
  async function planejar(pedido, respostas) {
    pedido = String(pedido || '').trim(); if (!pedido) return;
    const ir = $('planIr'); ir.disabled = true; ir.textContent = '🧭 Pensando… (pode levar até 2 min)';
    $('planRes').innerHTML = '';
    try {
      const r = await sys('planejar_nemotron', { pedido, respostas: respostas || '', ferramentas: nomesFerramentas(), quem: quemPlaneja() });
      if (r.aviso_claude) avisarFalha(r.aviso_claude, 'aba Planejamento', r.ok ? (r.via === 'Nemotron 3 Ultra' ? 'o Nemotron' : 'o Gemini (raciocínio)') : 'o Groq', 'O Claude');
      if (r.ok) {
        mostrar({ ...r, pedido, quando: new Date().toISOString(), motivo_nemotron: r.aviso_nemotron });
        if (r.aviso_nemotron) avisarFalha(r.aviso_nemotron, 'aba Planejamento', 'o Gemini (raciocínio)');
        fala(`Plano pronto: ${r.etapas.length} etapas.${r.duvidas.length ? ' Ele tem ' + r.duvidas.length + ' dúvida' + (r.duvidas.length > 1 ? 's' : '') + '.' : ''}`);
      }
      else {
        // avisa e planeja com o Groq, para não ficar sem plano
        const aviso = el('div', 'color:#ffd2a0;font-size:12.5px;border:1px solid rgba(255,170,80,.6);border-radius:10px;padding:10px', `⚠ O Nemotron não funcionou: ${r.motivo}.${r.motivo_reserva ? ' A reserva também falhou: ' + r.motivo_reserva + '.' : ''}`);
        if (r.detalhe) { const d = el('details', 'margin-top:6px;font-size:11px;opacity:.8'); d.append(el('summary', 'cursor:pointer', 'detalhe técnico (mande um print para o Claude)'), el('div', 'word-break:break-all;margin-top:4px', r.detalhe)); aviso.append(d); }
        $('planRes').append(aviso);
        avisarFalha(r.motivo + (r.motivo_reserva ? '; e ' + r.motivo_reserva : ''), 'aba Planejamento');
        const g = await planoGroq(pedido, respostas).catch(e => ({ erro: e.message }));
        if (g && g.etapas) { const sv = await sys('planejamento_guardar', { pedido, objetivo: g.objetivo, etapas: g.etapas, via: 'Groq', motivo_nemotron: r.motivo }).catch(() => ({})); mostrar({ ...g, id: sv.id, via: 'Groq (reserva)', pedido, motivo_nemotron: r.motivo, quando: new Date().toISOString() }); if (r.detalhe) $('planRes').prepend(aviso); }
        else aviso.append(el('div', 'margin-top:6px', 'O Groq também não respondeu: ' + ((g && g.erro) || 'sem resposta') + '.'));
      }
    } catch (e) { $('planRes').append(el('div', 'color:#ffd2a0', '⚠ ' + e.message)); }
    finally { ir.disabled = false; ir.textContent = '🧭 Planejar'; atualizarStatus(); }
  }
  // reserva: o mesmo pedido de plano ao Groq (pelo cofre da NOVA)
  async function planoGroq(pedido, respostas) {
    const prompt = `Monte um plano de 3 a 10 etapas curtas e concretas para a NOVA (assistente que controla o PC Windows do usuário) executar. Ferramentas disponíveis: ${nomesFerramentas().slice(0, 80).join(', ')}. Responda SÓ JSON: {"objetivo":"…","etapas":["…"],"riscos":["…"],"pronto_quando":"…"}.\n\nPEDIDO: ${pedido}${respostas ? '\nRESPOSTAS: ' + respostas : ''}`;
    const r = await sys('groq_chat', { chave: 'gsk_cofre', corpo: { model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: prompt }], max_tokens: 2000, temperature: 0.3 } });
    const t = (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content) || '';
    const j = JSON.parse(String(t).match(/\{[\s\S]*\}/)[0]);
    return { objetivo: j.objetivo || pedido, etapas: (j.etapas || []).slice(0, 12).map(x => ({ texto: String(typeof x === 'string' ? x : x.texto || '') })), riscos: j.riscos || [], pronto_quando: j.pronto_quando || '', duvidas: [] };
  }
  $('planIr').onclick = () => planejar($('planTexto').value);
  $('planTexto').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) planejar($('planTexto').value); });

  // voz/texto: "abre o planejamento", "planeja com o nemotron: …"
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      if (/^(nova,? )?(abre|abrir|mostra|mostrar)( a| o)? (aba (de |do )?)?(planejamento|planejar|nemotron)$/.test(n)) { addMsg(t, 'user'); abrir(); return; }
      const m = t.match(/^(?:nova[,\s]+)?planej(?:a|e|ar) com o nemotron\s*[:,]?\s*(.+)$/i);
      if (m) { addMsg(t, 'user'); abrir(); $('planTexto').value = m[1]; return planejar(m[1]); }
    }
    return _pi.call(this, raw, ...rest);
  };
  window.novaPlanejamento = { abrir, planejar, atualizarStatus };
})();
