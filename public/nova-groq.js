/* NOVA — Groq como segunda IA (grátis, muito rápida, com ferramentas).
   Ordem: IA principal (Gemini, ou Groq se escolhido) → a outra → IA local (Ollama, se houver).
   A chave do Groq fica só neste navegador (localStorage), igual à do Gemini. */
(function () {
  if (typeof geminiWithFallback !== 'function') return;
  const PREF = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b'];
  const BAD = /guard|whisper|orpheus|tts|safeguard|embed|vision-preview|compound/i;
  const st = { models: null, at: 0, offUntil: 0, warned: 0, lastModel: '', modelOff: {} };
  const has = () => !!(cfg.groqKey && /^gsk_/.test(cfg.groqKey));
  const call = (args) => sysCall('groq_chat', { chave: cfg.groqKey, ...args });

  async function pickModel() {
    if (cfg.groqModelo) return cfg.groqModelo;
    if (!st.models || Date.now() - st.at > 6 * 3600e3) {
      try { const r = await call({ listar: true }); st.models = (r.data || []).filter(m => m.active !== false).map(m => m.id); st.at = Date.now(); }
      catch (e) { st.models = []; st.at = Date.now() - 5.5 * 3600e3; }
    }
    const ms = st.models || [], ok = m => !(st.modelOff[m] > Date.now());
    const cands = [...PREF.filter(m => ms.includes(m)), ...ms.filter(m => /gpt-oss|qwen3|llama-3\.3-70b|llama-4|kimi/i.test(m) && !BAD.test(m) && !PREF.includes(m))];
    return cands.find(ok) || (ms.length ? null : PREF.find(ok)) || null;
  }

  // esquema das ferramentas: formato do Gemini (OBJECT/STRING) → formato OpenAI (object/string)
  function sc(x) {
    if (Array.isArray(x)) return x.map(sc);
    if (!x || typeof x !== 'object') return x;
    const o = {};
    for (const [k, v] of Object.entries(x)) {
      if (k === 'type' && typeof v === 'string') o.type = v.toLowerCase();
      else if (k === 'properties' && v && typeof v === 'object') o.properties = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, sc(b)]));
      else if (k === 'nullable' || k === 'format' && v === 'enum') continue;
      else o[k] = sc(v);
    }
    if (o.type === 'object' && !o.properties) o.properties = {};
    return o;
  }
  // o plano grátis do Groq aceita poucos tokens por minuto: manda só as ferramentas que combinam com o pedido
  const CORE = ['planejar_tarefa', 'etapa_concluida', 'abrir_programa', 'abrir_site', 'pesquisar_web', 'pesquisa_em_segundo_plano', 'spotify_tocar', 'controlar_midia', 'escrever_arquivo_texto', 'mostrar_imagens', 'imagens_navegar', 'analisar_repositorio', 'holograma', 'holograma_controle', 'criar_imagem', 'foto_em_3d', 'modo_trabalho', 'trabalhar_no_projeto', 'ler_emails', 'ler_email', 'ver_whatsapp'];
  function pickTools(contents) {
    const lastUser = [...contents].reverse().find(c => c.role === 'user' && (c.parts || []).some(p => p.text));
    const t = norm(((lastUser && lastUser.parts) || []).map(p => p.text || '').join(' ') + ' ' + (window.__agentPlan ? window.__agentPlan.etapas.map(e => e.texto).join(' ') : ''));
    const words = t.split(/[^a-z0-9]+/).filter(w => w.length > 3);
    const used = new Set(); contents.forEach(c => (c.parts || []).forEach(p => p.functionCall && used.add(p.functionCall.name)));
    const scored = TOOL_DECLS.map(d => {
      const nm = norm(d.name.replace(/_/g, ' ')), hay = nm + ' ' + norm(d.description || '');
      let s = 0; for (const w of words) { const st6 = w.slice(0, 6); if (nm.includes(w.slice(0, 5))) s += 3; else if (hay.includes(st6)) s += 1; }
      return { n: d.name, s };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, window.__agentPlan ? 11 : 7).map(x => x.n);
    const names = new Set([...CORE, ...scored, ...used]);
    return TOOL_DECLS.filter(d => names.has(d.name)).map(d => ({ type: 'function', function: {
      name: d.name, description: String(d.description || '').slice(0, 160), parameters: sc(d.parameters || { type: 'OBJECT', properties: {} }) } }));
  }

  // histórico do Gemini → mensagens OpenAI
  function toMessages(sys, contents) {
    const isUT = c => c.role === 'user' && (c.parts || []).some(p => p.text);
    let recent = contents.slice(-14);
    while (recent.length && !isUT(recent[0])) recent = recent.slice(1);
    // tarefa longa (modo agente): mantém o pedido original + as etapas mais recentes, começando numa chamada de ferramenta
    if (!recent.length || recent.length < 3 && contents.length > 14) {
      let iu = -1; for (let i = contents.length - 1; i >= 0; i--) if (isUT(contents[i])) { iu = i; break; }
      let tail = contents.slice(-12);
      while (tail.length && tail[0].role !== 'model') tail = tail.slice(1);
      recent = iu >= 0 && contents.indexOf(tail[0]) > iu ? [contents[iu], { role: 'model', parts: [{ text: '(etapas anteriores já executadas; seguem as mais recentes)' }] }, { role: 'user', parts: [{ text: 'continue' }] }, ...tail] : contents.slice(-12);
      while (recent.length && !isUT(recent[0])) recent = recent.slice(1);
    }
    const msgs = [{ role: 'system', content: sys + '\nResponda sempre em português do Brasil. Use as ferramentas quando o pedido exigir uma ação.' }];
    let pend = [], k = 0;
    for (const c of recent) {
      const parts = c.parts || [];
      if (c.role === 'model') {
        const text = parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
        const calls = parts.filter(p => p.functionCall).map(p => ({ name: p.functionCall.name, id: p.functionCall.id || ('call_' + (++k) + '_' + Date.now().toString(36)), args: p.functionCall.args || {} }));
        const m = { role: 'assistant', content: text };
        if (calls.length) { m.tool_calls = calls.map(x => ({ id: x.id, type: 'function', function: { name: x.name, arguments: JSON.stringify(x.args) } })); pend = calls.map(x => ({ ...x, used: false })); }
        msgs.push(m);
      } else {
        const texts = [];
        for (const p of parts) {
          if (p.functionResponse) {
            const fr = p.functionResponse;
            let pc = pend.find(x => !x.used && (fr.id ? x.id === fr.id : x.name === fr.name)) || pend.find(x => !x.used && x.name === fr.name);
            if (!pc) continue; pc.used = true;
            msgs.push({ role: 'tool', tool_call_id: pc.id, content: JSON.stringify(fr.response || {}).slice(0, 2500) });
          } else if (p.text) texts.push(p.text);
          else if (p.inlineData) texts.push('[A captura da tela não está disponível neste modelo; diga ao usuário que para ver a tela precisa do Gemini.]');
        }
        // chamadas sem resposta quebram o pedido: responde com "sem resultado"
        for (const x of pend.filter(x => !x.used)) { x.used = true; msgs.push({ role: 'tool', tool_call_id: x.id, content: '{"erro":"sem resultado"}' }); }
        if (texts.length) msgs.push({ role: 'user', content: texts.join('\n') });
      }
    }
    return msgs;
  }

  async function groqGenerate(sys, contents, withTools, tries = 0) {
    const model = await pickModel();
    if (!model) throw new Error('Groq HTTP 429: todos os modelos do Groq atingiram o limite grátis por agora.');
    st.lastModel = model; window.__iaAtual = 'Groq · ' + model.replace(/^.*\//, '');
    const corpo = { model, messages: toMessages(sys, contents), temperature: withTools ? 0.4 : 0.8, max_tokens: 1500 };
    if (withTools && typeof TOOL_DECLS !== 'undefined') { corpo.tools = pickTools(contents); corpo.tool_choice = 'auto'; }
    if (/gpt-oss/.test(model)) corpo.reasoning_effort = 'low';
    let j;
    try { j = await call({ corpo }); }
    catch (e) {
      // o limite do Groq é por modelo: se um estourou, tenta o próximo
      if (/HTTP 429|HTTP 413|rate limit|too large/i.test(e.message) && !cfg.groqModelo && tries < 3) {
        st.modelOff[model] = Date.now() + (/per day|TPD|RPD|daily/i.test(e.message) ? 3600e3 : 60e3);
        return groqGenerate(sys, contents, withTools, tries + 1);
      }
      throw e;
    }
    const m = (j.choices && j.choices[0] && j.choices[0].message) || {};
    const parts = [];
    const txt = String(m.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (txt) parts.push({ text: txt });
    for (const tc of m.tool_calls || []) {
      let args = {}; try { args = JSON.parse((tc.function && tc.function.arguments) || '{}') || {}; } catch (_) {}
      parts.push({ functionCall: { name: tc.function.name, args, id: tc.id } });
    }
    if (!parts.length) parts.push({ text: '' });
    return parts;
  }
  function noteErr(e) {
    const m = e.message || '';
    if (/HTTP 429|rate limit/i.test(m)) st.offUntil = Date.now() + 60e3;
    else if (/HTTP 401|inválida|invalid api key/i.test(m)) { st.offUntil = Date.now() + 10 * 60e3; addMsg('⚠ A chave do Groq não foi aceita. Confira em Configurar.', 'sys'); }
    else if (/HTTP 413|too large|tokens/i.test(m)) st.offUntil = Date.now() + 20e3;
  }
  // tarefas internas (memória automática, organizar pesquisas): usam o Groq primeiro para poupar a cota do Gemini
  window.novaPreferGroq = () => has() && cfg.internoGroq !== false && Date.now() > st.offUntil;
  window.novaInternal = async (sys, contents) => {
    if (window.novaPreferGroq() && !hasImage(contents)) { try { return await groqGenerate(sys, contents, false); } catch (e) { noteErr(e); } }
    return geminiWithFallback(sys, contents, false);
  };
  window.novaGroq = { generate: groqGenerate, pickModel, state: st, _t: { toMessages, pickTools, sc } };

  const hasImage = contents => (contents || []).some(c => (c.parts || []).some(p => p.inlineData));
  const quotaErr = e => e && (e.status === 429 || /quota|exceeded|resource.?exhausted/i.test(e.message || ''));
  st.geminiOffUntil = 0;
  const _g = geminiWithFallback;
  geminiWithFallback = async function (sys, contents, withTools) {
    const groqOk = has() && Date.now() > st.offUntil && !hasImage(contents);   // o Groq não enxerga imagens (ver a tela fica com o Gemini)
    // sem cota no Gemini há pouco: nem tenta de novo, vai direto no Groq
    const geminiOff = Date.now() < st.geminiOffUntil;
    if (groqOk && (cfg.iaPrincipal === 'groq' || !cfg.key || geminiOff)) {
      try { return await groqGenerate(sys, contents, withTools); }
      catch (e) { noteErr(e); if (!cfg.key) throw e; }
      return _g(sys, contents, withTools);
    }
    try { return await _g(sys, contents, withTools); }
    catch (e) {
      if (quotaErr(e) || /nenhum modelo/i.test(e.message || '')) st.geminiOffUntil = Date.now() + 15 * 60e3;
      if (!groqOk) throw e;
      try {
        const r = await groqGenerate(sys, contents, withTools);
        if (Date.now() - st.warned > 10 * 60e3) { st.warned = Date.now(); addMsg(`⚡ O Gemini está ${/quota|cota|exceeded/i.test(e.message) ? 'sem cota' : 'ocupado ou sem cota'}; usando o Groq (${st.lastModel}).`, 'sys'); }
        return r;
      } catch (e2) { noteErr(e2); throw e; }
    }
  };

  /* ---------- configurações ---------- */
  const box = document.createElement('div');
  box.innerHTML = `
    <div style="margin-top:16px;padding:12px;border:1px solid var(--line);border-radius:12px">
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-family:Orbitron;font-size:12px;letter-spacing:.15em;color:#f55036">GROQ · SEGUNDA IA</b><span id="groqStatus" style="font-size:12px;color:var(--muted)"></span></div>
      <p class="sub" style="margin:8px 0 0;font-size:12px">Grátis e muito rápida. Entra sozinha quando o Gemini estiver ocupado ou sem cota. Crie a chave em <b>console.groq.com/keys</b> (login com Google) e cole aqui.</p>
      <label>Chave do Groq</label><input id="cfgGroqKey" type="password" placeholder="gsk_…" autocomplete="off">
      <label>IA principal</label>
      <select id="cfgIaPrincipal"><option value="gemini">Gemini (Groq de reserva) — recomendado</option><option value="groq">Groq (Gemini de reserva) — respostas mais rápidas</option></select>
      <div class="check"><input type="checkbox" id="cfgInternoGroq"><span>Usar o Groq nas tarefas internas (pesquisas, memória) para poupar a cota do Gemini</span></div>
      <div class="row" style="margin-top:10px"><button type="button" id="groqTest">Testar Groq</button></div>
    </div>`;
  const anchor = $('claudeBox') || $('cfgMusicApp');
  if (anchor) anchor.parentNode.insertBefore(box, anchor);
  $('btnSettings').addEventListener('click', () => {
    $('cfgGroqKey').value = cfg.groqKey || ''; $('cfgIaPrincipal').value = cfg.iaPrincipal || 'gemini'; $('cfgInternoGroq').checked = cfg.internoGroq !== false;
    $('groqStatus').textContent = has() ? (st.lastModel ? 'ligado · ' + st.lastModel : 'chave salva') : 'não configurado';
  });
  $('groqTest').onclick = async () => {
    const k = $('cfgGroqKey').value.trim(); const old = cfg.groqKey; cfg.groqKey = k;
    $('groqStatus').textContent = 'testando…'; st.models = null; st.offUntil = 0;
    try {
      const r = await groqGenerate('Você é a NOVA, assistente em português.', [{ role: 'user', parts: [{ text: 'Diga "Groq funcionando" e nada mais.' }] }], false);
      $('groqStatus').textContent = '✅ ' + st.lastModel + ' · ' + String(r[0] && r[0].text || '').slice(0, 40);
    } catch (e) { $('groqStatus').textContent = '❌ ' + e.message.slice(0, 120); cfg.groqKey = old; }
  };
  $('cfgSave').addEventListener('click', () => {
    const k = $('cfgGroqKey').value.trim();
    cfg.groqKey = /^gsk_/.test(k) ? k : (k ? cfg.groqKey : '');
    cfg.iaPrincipal = $('cfgIaPrincipal').value; cfg.internoGroq = $('cfgInternoGroq').checked; st.offUntil = 0; st.geminiOffUntil = 0;
    saveCfg();
  });
})();
