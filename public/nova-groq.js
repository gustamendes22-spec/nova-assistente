/* NOVA — Groq como segunda IA (grátis, muito rápida, com ferramentas).
   Ordem: IA principal (Gemini, ou Groq se escolhido) → a outra.
   A chave do Groq fica só neste navegador (localStorage), igual à do Gemini. */
(function () {
  if (typeof geminiWithFallback !== 'function') return;
  const PREF = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];   // llama-3.3-70b desligado no plano grátis (16/08/2026)
  const BAD = /guard|whisper|orpheus|tts|safeguard|embed|vision-preview|compound/i;
  window.novaDiagIA = (...a) => { try { window.novaDiag && window.novaDiag('ia', a.join(' ').slice(0, 160)); } catch (_) {} };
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
    const cands = [...PREF.filter(m => ms.includes(m)), ...ms.filter(m => /gpt-oss|qwen3|llama-4|kimi/i.test(m) && !BAD.test(m) && !PREF.includes(m))];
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
      // o Groq recusa a chamada inteira se o valor sair da lista (ex.: formato "pdf"): a lista vira dica na descrição
      else if (k === 'enum' && Array.isArray(v) && String(x.type || '').toUpperCase() === 'STRING') continue;
      else o[k] = sc(v);
    }
    if (Array.isArray(x.enum) && String(x.type || '').toUpperCase() === 'STRING') o.description = (x.description ? x.description + ' ' : '') + '(um de: ' + x.enum.join(', ') + ')';
    if (o.type === 'object' && !o.properties) o.properties = {};
    return o;
  }
  // o plano grátis do Groq aceita poucos tokens por minuto: manda só as ferramentas que combinam com o pedido
  // sempre disponíveis (curto: o plano grátis do Groq aceita ~8 mil tokens por minuto no total do pedido)
  const CORE = ['planejar_tarefa', 'abrir_programa', 'abrir_site', 'pesquisar_web', 'controlar_midia'];
  // tira descrições longas dos parâmetros (cada caractere conta no limite por minuto do Groq)
  function enxuga(x) {
    if (Array.isArray(x)) return x.map(enxuga);
    if (!x || typeof x !== 'object') return x;
    const o = {}; for (const [k, v] of Object.entries(x)) o[k] = k === 'description' && typeof v === 'string' ? (v.includes('(um de: ') ? (v.split('(um de: ')[0].slice(0, 40) + ' (um de: ' + v.split('(um de: ')[1]).trim() : v.slice(0, 60)) : enxuga(v);
    return o;
  }
  // instruções enxutas para o Groq: das regras de ferramentas, só as que falam das ferramentas escolhidas para este pedido
  function sysCompacto(sys, nomes, limite) {
    const linhas = String(sys).split('\n'); const out = [];
    for (const l of linhas) {
      if (l.length < 400) { out.push(l); continue; }
      const frases = l.split(/(?<=[.;])\s+(?=[A-ZÁÉÍÓÚ"“(])/);
      const keep = frases.filter(f => { if (/^Pastas do usu/.test(f)) return true;   // os caminhos reais (sem isso a IA inventa C:\\Users\\<nome>)
        const ts = f.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g); return ts ? ts.some(t => nomes.has(t)) : f.length < 160; });
      if (keep.length) out.push(keep.join(' '));
    }
    let r = out.join('\n');
    if (r.length > limite) { const mem = r.indexOf('MEMÓRIAS'); r = mem > 0 ? r.slice(0, Math.max(limite - 1200, mem)).slice(0, limite - 1200) + '\n' + r.slice(mem, mem + 1200) : r.slice(0, limite); }
    return r;
  }
  let compacto = false;
  function pickTools(contents) {
    const lastUser = [...contents].reverse().find(c => c.role === 'user' && (c.parts || []).some(p => p.text));
    const t = norm(((lastUser && lastUser.parts) || []).map(p => p.text || '').join(' ') + ' ' + (window.__agentPlan ? window.__agentPlan.etapas.map(e => e.texto).join(' ') : ''));
    const words = t.split(/[^a-z0-9]+/).filter(w => w.length > 3);
    const used = new Set(); contents.forEach(c => (c.parts || []).forEach(p => p.functionCall && used.add(p.functionCall.name)));
    const scored = TOOL_DECLS.map(d => {
      const nm = norm(d.name.replace(/_/g, ' ')), hay = nm + ' ' + norm(d.description || '');
      let s = 0; for (const w of words) { const st6 = w.slice(0, 6); if (nm.includes(w.slice(0, 5))) s += 3; else if (hay.includes(st6)) s += 1; }
      return { n: d.name, s };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, compacto ? 5 : (window.__agentPlan ? 10 : 8)).map(x => x.n);
    const names = new Set([...(compacto ? CORE.slice(0, 2) : CORE), ...scored, ...used, ...(window.__agentPlan ? ['etapa_concluida'] : []), ...(cfg.ideiaAtual ? ['ideia_anotar', 'ideia_concluir', 'ideia_fechar'] : []), ...(/\b(entra|entrar|acessa|acessar|vai|ir|abre|abrir|olha|confere|pesquisa|ve|veja|ver|verifica|consulta|procura)\b.*\b(site|portal|pagina)\b|\b(site|portal|pagina)\b.*\b(ve|veja|ver|pesquisa|procura|confere|consulta|horario|horarios|telefone|endereco|preco|atendimento)\b|\bnavegador\b/.test(t) || [...used].some(n => /^navegador_/.test(n)) ? ['navegador_abrir', 'navegador_ler', 'navegador_procurar', 'navegador_clicar', 'navegador_digitar', 'navegador_rolar', 'navegador_escolher'] : []), ...(/\b(estud|estudar|aula|prova|cronograma|aprender|ensina|nivelamento|modulo)/.test(t) || [...used].some(n => /^estudo_/.test(n)) ? ['modo_estudo', 'estudo_criar', 'estudo_hoje', 'estudo_status', 'estudo_abrir_aula', 'estudo_concluir_aula', 'estudo_prova', 'estudo_corrigir', 'estudo_replanejar', 'estudo_prazo', 'estudo_cartoes_hoje', 'estudo_cartao_responder'] : []), ...(/\bclaude\b/.test(t) && !/claude code/.test(t) ? ['claude_janela'] : []), ...(/\b(chat ?gpt|gpt|trabalhar|trabalho)\b/.test(t) ? ['gpt_janela', 'trabalhar_com', 'modo_trabalho'] : []), ...(/\b(objetivo|objetivos|meta|metas|marco|marcos)\b/.test(t) ? ['objetivo_criar', 'objetivo_ver', 'objetivo_marco', 'objetivos_listar', 'objetivo_editar'] : []), ...(/\b(retoma|retomar|pausada)\b/.test(t) ? ['tarefa_retomar_agora'] : []), ...(window.__agentPlan ? ['replanejar_tarefa'] : []), ...(/\b(memoria|memorias|cerebro|lembra(s|nca)?|lembro|decidimos|decisao|aquela|aquele|resolvemos|fonte|tirou)\b/.test(t) ? ['memoria_cerebro', 'memoria_lembrar', 'memoria_fontes', 'memoria_buscar'] : []), ...(/\b(desfaz|desfazer|volta atras|voltar atras|desfeito)\b/.test(t) ? ['desfazer_ultima', 'desfazer_listar'] : []), ...(/\b(documento|pdf|arquivo|apostila|edital|contrato|resum|pagina)\b/.test(t) || [...used].some(n => /^documento_/.test(n)) ? ['documento_carregar', 'documento_resumir', 'documento_perguntar', 'documento_para_estudo', 'documento_status'] : []), ...(/\b(foco|pomodoro|concentr|pausa)\b/.test(t) ? ['modo_foco', 'parar_foco', 'foco_status', 'foco_pausar', 'pausa_config'] : []), ...(/\b(flashcard|cartoes|cartao|revisar)\b/.test(t) ? ['estudo_cartoes_hoje', 'estudo_cartao_responder'] : []), ...(/\b(tela|janela|clica|clicar|aperta|apertar|botao|campo|digita|escreve|programa|tarefa|excel|word|planilha|bloco de notas|explorador)\b/.test(t) || [...used].some(n => /^(tela_|tarefa_)/.test(n)) ? ['tela_ler', 'tela_clicar_item', 'tela_digitar_item', 'tela_teclas', 'tela_foto_marcada', 'tela_entender', 'tarefa_autonoma', 'tarefa_status', 'tarefa_continuar'] : []), ...(cfg.projetoAtual ? ['rascunho_atualizar', 'enviar_para_claude', 'codigo_buscar', 'aprovar_trabalho_claude', 'git_configurar_identidade'] : [])]);
    if (/\bestud|plano de estudo|aprender\b/.test(t)) names.delete('planejar_tarefa');
    if (/\b(e-?mails?|mensage(m|ns)|whats\w*|zap|caixa de entrada|comunicac\w*|orcamentos?|compromissos? (nas|mencionad)|suspeit\w*|aguardando (retorno|resposta)|interessad\w*)\b/.test(t)) for (const n of ['comunicacoes_consultar', 'comunicacoes_filtrar', 'abrir_central_comunicacoes']) names.add(n);
    if (/\b(agenda|agendar|agendei|compromissos?|prazos?|entreg(ar|a|ue)|reuni(ao|oes)|consulta|marcar|marca|horario livre|desmarc\w*|remarc\w*)\b/.test(t)) for (const n of ['abrir_agenda', 'agenda_criar', 'agenda_ver', 'agenda_proximos', 'agenda_atualizar', 'agenda_apagar', 'agenda_concluir', 'agenda_livre', 'prazo_criar', 'prazo_listar', 'prazo_concluir', 'prazo_etapas', 'prazo_atualizar', 'prazo_apagar']) names.add(n);   // Agenda e prazos da NOVA
    // palavras do dia a dia que não aparecem no nome da ferramenta (poucas de cada vez: cada uma pesa no limite do Groq)
    const mais = (re, ...l) => { if (re.test(t)) for (const n of l) names.add(n); };
    mais(/\b(gastei|gastamos|paguei|pagamos|recebi|recebemos|gastos?|despesas?|comprei|(me )?pagou|pagaram)\b.*\d|\b\d.*\b(gastei|paguei|recebi|pagou)\b/, 'financa_lancar', 'financa_resumo');
    if (/\b(gastos?|lancamentos?|despesas?)\b/.test(t)) mais(/\b(apag\w*|exclu\w*|corrig\w*|errei|errad\w*)\b/, 'financa_apagar', 'financa_listar');
    mais(/\b(dolar|euro|libra|peso argentino|bitcoin|cambio|cotacao d[oa])\b/, 'cotacao');
    mais(/\b(cancel\w*|adi(a|ar|e)|remarc\w*|transfer\w*|passa|muda)\b.*\b(dentista|medic[oa]|consulta|exame|reuniao|visita|aula|academia|almoco|jantar|segunda|terca|quarta|quinta|sexta|sabado|domingo|amanha|dia \d{1,2})\b/, 'agenda_apagar', 'agenda_atualizar', 'agenda_ver', 'agenda_proximos');
    mais(/\bquando eu\b|\bregras?\b|\bsempre que\b|\bespacos? de trabalho\b|\b(diminu\w*|junt\w*|renome\w*|compact\w*|convert\w*)\b.*\b(fotos?|imagens|pdfs?|arquivos?)\b/, 'automacao_abrir');
    mais(/\bvenc(e|em|er|imento|eu)\b.*\b(dia|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/, 'prazo_criar', 'prazo_listar');
    mais(/\b(apag\w*|exclu\w*|delet\w*|joga|jogue|remov\w*)\b.*(\b(arquivos?|pastas?|fotos?|imagens?|documentos?|pdfs?|planilhas?|videos?|lixeira|prints?)\b|\.[a-z0-9]{2,5}\b)/, 'enviar_para_lixeira', 'buscar_arquivos', 'listar_pasta');
    mais(/\b(processador|cpu|gpu|placa de video|cooler|bateria|esquent\w*|quente|lento|travando)\b/, 'status_pc', 'notebook_saude');
    if (/\b(investig\w*|analise completa|analise aprofundada|pesquisa (profunda|aprofundada|exaustiva|completa)|relatorios?)\b/.test(t)) for (const n of ['investigacao_iniciar', 'investigacao_retomar', 'investigacao_listar']) names.add(n);
    if (/\b(especialistas?|agentes?)\b/.test(t)) for (const n of ['especialista_apagar', 'especialista_criar', 'especialista_ajustar', 'abrir_central_especialistas', 'especialista_executar', 'especialista_pausar']) names.add(n);
    if (/\b(me liga\w*|ligac\w*|liga(r)? (no|pro|para o) (meu )?celular|callmebot)\b/.test(t)) for (const n of ['ligacao_configurar', 'ligacao_testar', 'ligacao_status']) names.add(n);
    if (/\b(central de controle|apelid\w*|chamar o (groq|gemini|claude|chatgpt|openrouter) de)\b/.test(t)) for (const n of ['abrir_central_controle', 'central_apelido']) names.add(n);   // Central de Controle / apelidos dos agentes
    if (/\blistas?\b|\blistinha\b/.test(t)) {   // listas feitas navegando (só o necessário: cada ferramenta pesa no limite do Groq)
      for (const n of ['fazer_lista', 'lista_criar', 'lista_adicionar', 'lista_concluir', 'lista_atualizar_iniciar', 'lista_adicionar_da_pagina', 'navegador_extrair_itens', 'navegador_abrir', 'navegador_ler', 'navegador_procurar', 'navegador_rolar', 'navegador_clicar']) names.add(n);
      if (/\b(excel|planilha|export\w*)\b/.test(t)) names.add('lista_exportar');
      if (/\b(todo dia|todos os dias|toda (segunda|terca|quarta|quinta|sexta)|dias uteis|a cada|agend\w*|telegram|avis\w*)\b/.test(t)) names.add('lista_configurar');
      if (/\b(minhas listas|quais listas|mostra a lista|ver a lista)\b/.test(t)) { names.add('lista_listar'); names.add('lista_ver'); names.add('abrir_minhas_listas'); }
    }   // listas feitas navegando
    if (/\bcodex\b/.test(t)) for (const n of ['codex_status', 'codex_analisar', 'codex_auditoria_status', 'codex_cancelar']) names.add(n);   // Codex
    if (/\b(modo trabalho|vamos trabalhar|vamo trabalhar|bora trabalhar|(criar|fazer|desenvolver) (um |o )?(novo )?sistema|sistema novo|mudar (algo )?(o|no) (meu )?(site|sistema|erp))\b/.test(t)) names.add('modo_trabalho');
    if (/\b(viag(em|ens|ar)|roteiro de viagem|checklist de viagem|mala)\b/.test(t)) for (const n of ['viagem_criar', 'viagem_ver', 'viagem_roteiro_adicionar', 'viagem_checklist', 'viagem_orcamento', 'viagem_gasto_registrar']) names.add(n);   // Viagens
    if (window.__agenteAtivo && (window.__agenteAtivo.ferramentas || []).length) for (const f of window.__agenteAtivo.ferramentas) names.add(f);   // especialista: as ferramentas dele sempre vão   // estudo é estudo_criar, não o plano genérico
    return TOOL_DECLS.filter(d => names.has(d.name)).map(d => ({ type: 'function', function: {
      name: d.name, description: String(d.description || '').slice(0, compacto ? 90 : 130), parameters: enxuga(sc(d.parameters || { type: 'OBJECT', properties: {} })) } }));
  }

  // histórico do Gemini → mensagens OpenAI
  function toMessages(sys, contents, maxHist = 14) {
    const isUT = c => c.role === 'user' && (c.parts || []).some(p => p.text);
    let recent = contents.slice(-maxHist);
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
            msgs.push({ role: 'tool', tool_call_id: pc.id, content: JSON.stringify(fr.response || {}).slice(0, maxHist < 10 ? 1200 : 2200) });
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

  // quanto o Groq mandou esperar: "Please try again in 1m2.5s" / "4.775s" / "530ms" ou [retry-after=12s] (null se não disse)
  function esperaGroq(msg) {
    const m = String(msg || '');
    const ra = m.match(/\[retry-after=([\d.]+)s\]/); if (ra) return Math.ceil(+ra[1] * 1000);
    const t = m.match(/try again in\s*(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)(ms|s))?/i);
    if (!t || !(t[1] || t[2] || t[3])) return null;
    return Math.ceil(((+t[1] || 0) * 3600 + (+t[2] || 0) * 60) * 1000 + (t[3] ? (t[4] === 'ms' ? +t[3] : +t[3] * 1000) : 0));
  }
  window.novaEsperaGroq = esperaGroq;
  const ESPERA_MAX = 3 * 60e3;   // até 3 min ela espera sozinha; mais que isso (limite do dia) avisa como antes
  // espera o limite do Groq passar e tenta de novo, sem ele precisar pedir
  async function aguardarGroq(ms) {
    ms = Math.min(ESPERA_MAX, Math.max(1000, ms + 600));
    const s = Math.ceil(ms / 1000);
    try { addMsg(`⏳ O Groq pediu um tempinho (limite grátis por minuto). Tento de novo sozinha em ${s >= 60 ? Math.floor(s / 60) + ' min ' + (s % 60 ? s % 60 + ' s' : '') : s + ' s'}…`, 'sys'); } catch (_) {}
    window.__iaAtual = 'Groq · aguardando ' + s + ' s';
    await new Promise(r => setTimeout(r, ms));
  }
  // menor tempo até algum modelo do Groq liberar (para quando todos estão no limite)
  const proximoLivre = () => { const ts = Object.values(st.modelOff).filter(t => t > Date.now()); return ts.length ? Math.min(...ts) - Date.now() : 0; };

  async function groqGenerate(sys, contents, withTools, tries = 0, esperas = 0, max = 0) {   // max: tamanho da resposta das tarefas internas que devolvem listas
    if (tries === 0) { st.grande = false; st.jsonRuim = 0; }
    let model = await pickModel();
    if (!model && !cfg.groqModelo) {
      // todos no limite: se libera em poucos minutos, espera e tenta de novo sozinha (no máximo 3 esperas seguidas)
      const falta = proximoLivre();
      if (falta > 0 && falta <= ESPERA_MAX && esperas < 3 && st.limiteCurto && (!cfg.key || Date.now() < st.geminiOffUntil)) {   // com o Gemini disponível, tenta ele antes de esperar
        await aguardarGroq(falta); return groqGenerate(sys, contents, withTools, 0, esperas + 1, max); }
      const min = Math.ceil(falta / 60e3), quando = falta > 0 ? ` (libera em ~${min >= 60 ? Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '') : min + ' min'})` : '';
      const e = new Error('Groq HTTP 429: todos os modelos do Groq atingiram o limite grátis por agora' + quando + '.'); e.esperaMs = falta; throw e;
    }
    st.lastModel = model; window.__iaAtual = 'Groq · ' + model.replace(/^.*\//, '');
    compacto = tries > 0 && st.grande;
    const tools = withTools && typeof TOOL_DECLS !== 'undefined' ? pickTools(contents) : null;
    const nomes = new Set((tools || []).map(t => t.function.name));
    const corpo = { model, messages: toMessages(!withTools && String(sys).length <= 9000 ? String(sys) : sysCompacto(sys, nomes, compacto ? 3500 : 6000), contents, compacto ? 6 : 14), temperature: withTools ? (st.jsonRuim ? 0 : 0.4) : 0.8, max_tokens: max ? (compacto ? Math.min(max, 1300) : max) : compacto ? 700 : 1024 };
    if (tools) { corpo.tools = tools; corpo.tool_choice = 'auto'; }
    // fato que muda com o tempo (jogo, notícia, evento, "quem ganhou"): pesquisa ANTES de responder, em vez de chutar de memória
    if (tools && nomes.has('pesquisar_web') && precisaPesquisar(contents)) corpo.tool_choice = { type: 'function', function: { name: 'pesquisar_web' } };
    // sysCompacto só vale para a conversa com ferramentas: nas tarefas internas ele cortava as frases longas, que são justamente o formato da resposta
    window.novaDiagIA && window.novaDiagIA('groq', model, JSON.stringify(corpo).length);
    if (/gpt-oss/.test(model)) corpo.reasoning_effort = 'low';
    let j;
    try { j = await call({ corpo }); }
    catch (e) {
      // o limite do Groq é por modelo: se um estourou, tenta o próximo
      window.novaDiagIA && window.novaDiagIA('groq-erro', model, e.message);
      // pedido grande demais para o limite por minuto: tenta de novo mais enxuto (mesmo modelo), depois troca de modelo
      if (/HTTP 413|too large|tokens per minute|TPM/i.test(e.message) && !/per day|TPD/i.test(e.message) && !st.grande && tries < 3) { st.grande = true; return groqGenerate(sys, contents, withTools, tries + 1, esperas, max); }
      // o modelo escreveu a chamada de ferramenta com JSON quebrado: tenta de novo com temperatura 0; se repetir, usa outro modelo
      if (/HTTP 400/.test(e.message) && /parse tool call|tool_use_failed|failed_generation|tool call validation/i.test(e.message) && st.jsonRuim < 2) {
        st.jsonRuim++;
        if (st.jsonRuim === 2 && !cfg.groqModelo) st.modelOff[model] = Date.now() + 60e3;
        return groqGenerate(sys, contents, withTools, tries + 1, esperas, max);
      }
      const espera = esperaGroq(e.message);
      if (/HTTP 429|HTTP 413|rate limit|too large/i.test(e.message) && !cfg.groqModelo && tries < 6) {
        // fica fora só o tempo que o Groq pediu (antes: 1 min fixo, ou 1 h no limite do dia)
        st.modelOff[model] = Date.now() + (espera != null ? espera + 500 : (/per day|TPD|RPD|daily/i.test(e.message) ? 3600e3 : 60e3));
        st.limiteCurto = espera != null ? espera <= ESPERA_MAX : !/per day|TPD|RPD|daily/i.test(e.message);
        return groqGenerate(sys, contents, withTools, tries + 1, esperas, max);
      }
      // modelo escolhido à mão em Configurar: espera ele mesmo (se for coisa de segundos/minutos)
      if (/HTTP 429|rate limit/i.test(e.message) && cfg.groqModelo && espera != null && espera <= ESPERA_MAX && esperas < 3) { await aguardarGroq(espera); return groqGenerate(sys, contents, withTools, 0, esperas + 1, max); }
      if (espera != null) e.esperaMs = espera;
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
    if (/HTTP 429|rate limit/i.test(m)) st.offUntil = Date.now() + (e.esperaMs != null ? Math.min(e.esperaMs + 500, 3600e3) : 60e3);
    else if (/HTTP 401|inválida|invalid api key/i.test(m)) { st.offUntil = Date.now() + 10 * 60e3; addMsg('⚠ A chave do Groq não foi aceita. Confira em Configurar.', 'sys'); }
    else if (/HTTP 413|too large|tokens/i.test(m)) st.offUntil = Date.now() + 20e3;
  }
  // tarefas internas (memória automática, organizar pesquisas): usam o Groq primeiro para poupar a cota do Gemini
  window.novaPreferGroq = () => has() && cfg.internoGroq !== false && Date.now() > st.offUntil;
  window.novaInternal = async (sys, contents, op) => {
    if (window.novaPreferGroq() && !hasImage(contents)) { try { return await groqGenerate(sys, contents, false, 0, 3, (op && +op.max) || 0); } catch (e) { noteErr(e); } }   // tarefas de fundo não ficam esperando
    return geminiWithFallback(sys, contents, false);
  };
  // a última mensagem é a pergunta do usuário (ainda sem resultado de ferramenta nesta rodada) e é sobre algo atual
  const ATUAL = /\b(jogo|jogos|joga|jogar|partida|placar|campeonato|brasileirao|libertadores|sul-?americana|copa do (brasil|mundo)|paulistao|champions|rodada|escalacao|classificacao|tabela do|gol|gols|f1|formula 1|grande premio|luta do|ufc)\b|\bquem (ganhou|venceu|perdeu|e o atual|e a atual|e o presidente|e o tecnico|e o tecnico)\b|\b(quando|que horas|que dia)\b.*\b(show|estreia|lancamento|eleicao|evento|sorteio|mega-?sena|feriado)\b|\bresultado d[ao]s?\b.*\b(jogo|sorteio|eleicao|mega-?sena|loteria)\b/;
  function precisaPesquisar(contents) {
    const u = (contents || [])[(contents || []).length - 1];
    if (!u || u.role !== 'user' || (u.parts || []).some(p => p.functionResponse || p.inlineData)) return false;
    const t = norm((u.parts || []).map(p => p.text || '').join(' '));
    return t.length < 400 && ATUAL.test(t);
  }
  window.novaGroq = { generate: groqGenerate, pickModel, state: st, _t: { toMessages, pickTools, sc, precisaPesquisar } };

  const hasImage = contents => (contents || []).some(c => (c.parts || []).some(p => p.inlineData));
  const quotaErr = e => e && (e.status === 429 || /quota|exceeded|resource.?exhausted/i.test(e.message || ''));
  st.geminiOffUntil = 0;
  // a partir da 2.15: o Groq é a IA principal do chat (o Live continua no Gemini); muda uma vez, depois vale o que ele escolher
  // v2.19: o usuário pediu microfone só ao apertar Espaço (modo ao vivo sob demanda) — muda uma vez; dá para voltar em Configurar
  if (!cfg.apertarFalarV219) { cfg.apertarFalarV219 = true; cfg.ouvirSempre = false; try { saveCfg(); } catch (_) {} }
  if (!cfg.groqPrincipalV215) { cfg.groqPrincipalV215 = true; cfg.iaPrincipal = 'groq'; try { saveCfg(); } catch (_) {} }
  const _g = geminiWithFallback;
  geminiWithFallback = async function (sys, contents, withTools) {
    const groqOk = has() && Date.now() > st.offUntil && !hasImage(contents);   // o Groq não enxerga imagens (ver a tela fica com o Gemini)
    // sem cota no Gemini há pouco: nem tenta de novo, vai direto no Groq
    const geminiOff = Date.now() < st.geminiOffUntil;
    if (groqOk && (((cfg.iaPrincipal || 'groq') === 'groq' && !window.__preferirGemini) || !cfg.key || geminiOff)) {   // __preferirGemini: trabalho de lista/navegação poupa o Groq
      let eg;
      try { return await groqGenerate(sys, contents, withTools); }
      catch (e) { eg = e; noteErr(e); if (!cfg.key) throw e; }
      try { return await _g(sys, contents, withTools); }
      catch (e2) {
        if (quotaErr(e2)) st.geminiOffUntil = Date.now() + 15 * 60e3;
        if (eg.esperaMs > 0 && eg.esperaMs <= ESPERA_MAX) { await aguardarGroq(eg.esperaMs); st.offUntil = 0; return groqGenerate(sys, contents, withTools, 0, 1); }
        const ex = new Error(`Groq: ${String(eg.message).replace(/^Groq:?\s*/, '').slice(0, 140)} · Gemini: ${quotaErr(e2) ? 'sem cota' : String(e2.message).slice(0, 100)}`); if (eg.esperaMs > 0 && quotaErr(e2)) ex.esperaMs = Math.max(eg.esperaMs, 0); throw ex; }
    }
    try { return await _g(sys, contents, withTools); }
    catch (e) {
      if (quotaErr(e) || /nenhum modelo/i.test(e.message || '')) st.geminiOffUntil = Date.now() + 15 * 60e3;
      if (!groqOk) throw e;
      try {
        const r = await groqGenerate(sys, contents, withTools);
        if (Date.now() - st.warned > 10 * 60e3) { st.warned = Date.now(); addMsg(`⚡ O Gemini está ${/quota|cota|exceeded/i.test(e.message) ? 'sem cota' : 'ocupado ou sem cota'}; usando o Groq (${st.lastModel}).`, 'sys'); }
        return r;
      } catch (e2) {
        noteErr(e2);
        if (e2.esperaMs > 0 && e2.esperaMs <= ESPERA_MAX) { await aguardarGroq(e2.esperaMs); st.offUntil = 0; return groqGenerate(sys, contents, withTools, 0, 1); }
        const ex = new Error(`Gemini: ${quotaErr(e) ? 'sem cota' : String(e.message).slice(0, 100)} · Groq: ${String(e2.message).replace(/^Groq:?\s*/, '').slice(0, 140)}`); if (e2.esperaMs > 0) ex.esperaMs = e2.esperaMs; throw ex; }
    }
  };

  /* ---------- configurações ---------- */
  const box = document.createElement('div');
  box.innerHTML = `
    <div style="margin-top:16px;padding:12px;border:1px solid var(--line);border-radius:12px">
      <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-family:Orbitron;font-size:12px;letter-spacing:.15em;color:#f55036">GROQ · IA PRINCIPAL</b><span id="groqStatus" style="font-size:12px;color:var(--muted)"></span></div>
      <p class="sub" style="margin:8px 0 0;font-size:12px">Grátis e muito rápida: responde no chat normal; o Gemini fica de reserva e com o modo ao vivo e o “ver a tela”. Crie a chave em <b>console.groq.com/keys</b> (login com Google) e cole aqui.</p>
      <label>Chave do Groq</label><input id="cfgGroqKey" type="password" placeholder="gsk_…" autocomplete="off">
      <label>IA principal</label>
      <select id="cfgIaPrincipal"><option value="groq">Groq (Gemini de reserva) — recomendado</option><option value="gemini">Gemini (Groq de reserva)</option></select>
      <div class="check"><input type="checkbox" id="cfgInternoGroq"><span>Usar o Groq nas tarefas internas (pesquisas, memória) para poupar a cota do Gemini</span></div>
      <div class="row" style="margin-top:10px"><button type="button" id="groqTest">Testar Groq</button></div>
    </div>`;
  const anchor = $('claudeBox') || $('cfgMusicApp');
  if (anchor) anchor.parentNode.insertBefore(box, anchor);
  $('btnSettings').addEventListener('click', () => {
    $('cfgGroqKey').value = cfg.groqKey || ''; $('cfgIaPrincipal').value = cfg.iaPrincipal || 'groq'; $('cfgInternoGroq').checked = cfg.internoGroq !== false;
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
