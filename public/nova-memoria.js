/* NOVA — memória, parte 2:
   1) PRIVACIDADE: window.novaSensivel — dado sensível não vira vetor no Gemini (nem a pergunta, nem a memória).
   2) RETRATO: resumo curto e fixo de quem ele é, sempre no começo da conversa; editável no painel 🧠 da memória.
   3) VALIDADE: uma vez por dia pergunta "isso ainda vale?" das memórias temporárias vencidas (ainda vale / mudou / esquece).
   4) CLAUDE.md: "manda a memória do projeto pro CLAUDE.md" (prévia + confirmação; ↶ desfaz).
   5) "o que você sabe sobre mim?": retrato + principais memórias, cada uma com "mudou" e "esquece". */
(function () {
  if (typeof sysCall !== 'function' || typeof DESK === 'undefined' || !DESK) return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); return (r && r.result) || r || {}; };
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const curto = (t, n = 90) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const store = { get: k => { try { return localStorage.getItem('nova.' + k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem('nova.' + k, v); } catch (_) {} } };
  const hoje = () => new Date().toISOString().slice(0, 10);

  /* ---------- 1) privacidade (mesmo critério do servidor: src/memory.js / src/planejador.js) ---------- */
  const SENSIVEL = /\b(senhas?|password|pin|token|chave (de api|pix)|cart[aã]o|cvv|banco(?! de dados)|bancari\w*|extrato|saldo|pix|cpf|cnpj|rg\b|sa[uú]de|m[eé]dic\w*|exame|doen[cç]a|rem[eé]dio|diagn[oó]stic\w*|sal[aá]rio|d[ií]vida|endere[cç]o|telefone|celular)\b|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b(?:\d[ -]?){13,19}\b|@\w+\.\w+/i;
  window.novaSensivel = t => SENSIVEL.test(String(t || ''));

  /* ---------- 2) retrato ---------- */
  window.NOVA_RETRATO = '';
  async function carregarRetrato() {
    try { const r = await sys('memoria_retrato'); window.NOVA_RETRATO = (r.linhas || []).map(l => '- ' + l).join('\n'); return r; } catch (_) { return null; }
  }
  let gerando = false;
  async function gerarRetrato(forcar) {
    if (gerando || typeof window.novaInternal !== 'function') return null; gerando = true;
    try {
      const mat = await sys('memoria_retrato_material');
      if (!mat.memorias || mat.memorias.length < 3) return null;
      const instr = 'Você escreve o RETRATO do usuário da assistente NOVA: um resumo fixo que vai no começo de toda conversa. Português do Brasil. Só com base nas memórias; não invente nada.';
      const pedido = `Escreva até 8 linhas curtas (no máximo 120 caracteres cada), uma por linha, sem numeração e sem título: quem ele é, como gosta que a assistente responda e trabalhe, regras importantes que ele deu, projetos ativos e tecnologias principais. Use o nome dele se aparecer. Memórias:\n${mat.memorias.join('\n')}`;
      const parts = await window.novaInternal(instr, [{ role: 'user', parts: [{ text: pedido }] }]);
      const texto = (parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
      if (texto.length < 20) return null;
      const r = await sys('memoria_retrato_salvar', { texto, fonte: 'auto', forcar: !!forcar });
      await carregarRetrato(); preencherEditor();
      return r;
    } catch (e) { console.warn('retrato:', e.message); return null; } finally { gerando = false; }
  }
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () {
    const base = _b.apply(this, arguments);
    return window.NOVA_RETRATO ? base + `\nRETRATO DO USUÁRIO (vale sempre; use naturalmente, não leia em voz alta):\n${window.NOVA_RETRATO}\n` : base;
  };
  // editor no painel 🧠
  const card = document.querySelector('#memModal .card');
  let ta = null;
  if (card) {
    const box = document.createElement('div'); box.style.cssText = 'margin:0 0 12px;display:grid;gap:6px';
    box.innerHTML = `<label style="font-size:12px;opacity:.8">👤 Retrato (vai sempre no começo das conversas; uma informação por linha)</label>
      <textarea id="memRetrato" rows="5" style="width:100%;resize:vertical;font:inherit;font-size:13px"></textarea>
      <div class="row" style="justify-content:flex-start;gap:8px;margin:0"><button id="memRetratoSalvar">Salvar retrato</button><button id="memRetratoGerar">Montar de novo pelas memórias</button><span id="memRetratoInfo" style="font-size:11.5px;opacity:.65;align-self:center"></span></div>`;
    const busca = card.querySelector('#memSearch'); card.insertBefore(box, busca);
    ta = box.querySelector('#memRetrato');
    box.querySelector('#memRetratoSalvar').onclick = async () => { try { await sys('memoria_retrato_salvar', { texto: ta.value, fonte: 'voce' }); await carregarRetrato(); preencherEditor(); addMsg('👤 Retrato salvo. A NOVA não muda ele sozinha.', 'sys'); } catch (e) { addMsg('⚠ ' + e.message, 'sys'); } };
    box.querySelector('#memRetratoGerar').onclick = async () => {
      const r = await sys('memoria_retrato').catch(() => ({}));
      if (r.fonte === 'voce' && !(await askConfirm('Montar o retrato de novo pelas memórias? O texto que você editou vai ser substituído (dá para editar de novo depois).', 'Posso montar o retrato de novo?'))) return;
      box.querySelector('#memRetratoInfo').textContent = 'montando…';
      const g = await gerarRetrato(true);
      box.querySelector('#memRetratoInfo').textContent = g && g.salvo ? 'pronto' : 'não deu agora (sem IA disponível ou poucas memórias)';
    };
    // preenche sempre que o painel da lista abre (ele abre pelo cérebro 3D ou pelo "Editar retrato")
    const modal = document.getElementById('memModal');
    if (modal) new MutationObserver(() => { if (modal.classList.contains('open')) preencherEditor(); }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  }
  async function preencherEditor() {
    if (!ta) return; const r = await sys('memoria_retrato').catch(() => null); if (!r) return;
    ta.value = (r.linhas || []).join('\n');
    const i = document.getElementById('memRetratoInfo'); if (i) i.textContent = r.atualizado ? `${r.fonte === 'voce' ? 'editado por você' : 'montado pela NOVA'} em ${new Date(r.atualizado).toLocaleDateString('pt-BR')}` : 'ainda não montado';
  }

  /* ---------- 3) validade: "isso ainda vale?" ---------- */
  async function revisar(mostrarSempre) {
    try {
      const r = await sys('memoria_para_revisar', { max: 3 });
      if (!r.memorias || !r.memorias.length) { if (mostrarSempre) fala('Nenhuma memória para revisar agora.'); return; }
      push({ tipo: 'lista', id: 'mem-validade', icone: '🧠', rotulo: '◈ ISSO AINDA VALE?', titulo: 'Memórias que podem ter mudado', sub: r.vencidas > r.memorias.length ? `${r.vencidas} para revisar; mostrando ${r.memorias.length}` : 'coisas que eram temporárias',
        itens: r.memorias.map(m => ({ n: '•', titulo: m.texto, sub: [m.projeto, m.data].filter(Boolean).join(' · '), botoes: [{ rotulo: '✓ Ainda vale', cmd: 'mem_vale', dados: { id: m.id } }, { rotulo: '✎ Mudou', cmd: 'mem_mudou', dados: { id: m.id } }, { rotulo: '🗑 Esquece', cmd: 'mem_esquece', dados: { id: m.id } }] })),
        rodape: 'esquecer dá para desfazer', duracao: 10 * 60000 });
    } catch (_) {}
  }
  setTimeout(() => { if (store.get('memRevisao') !== hoje()) { store.set('memRevisao', hoje()); revisar(false); } }, 90000);
  // retrato: carrega já; monta/atualiza sozinho quando faz tempo (só se não foi editado por ele)
  setTimeout(async () => { const r = await carregarRetrato(); if (r && r.precisa_gerar) setTimeout(() => gerarRetrato(false), 30000); }, 4000);

  let mudando = null;   // { id, categoria, projeto, ate }
  H.mem_vale = d => sys('memoria_confirmar_validade', { id: d.id }).then(() => fala('Certo, continua valendo.')).catch(e => fala(e.message));
  H.mem_esquece = d => sys('memoria_apagar', { id: d.id }).then(() => { fala('Esqueci. Se foi sem querer, diga "desfaz".'); window.refreshMemory && window.refreshMemory(); }).catch(e => fala(e.message));
  H.mem_mudou = async d => {
    try {
      const l = await sys('memoria_listar', { limite: 500 }), m = (l.memorias || []).find(x => x.id === d.id);
      await sys('memoria_editar', { id: d.id, status: 'desatualizado' });
      mudando = { id: d.id, categoria: m ? m.categoria : 'outro', projeto: m ? m.projeto || '' : '', ate: Date.now() + 3 * 60000 };
      fala('Marquei como desatualizada. O que mudou? Me diga como está agora.');
    } catch (e) { fala(e.message); }
  };
  H.mem_saber = () => oQueSei();
  H.mem_editar_retrato = () => { const m = document.getElementById('memModal'); if (m) { m.classList.add('open'); window.refreshMemory && window.refreshMemory(); } setTimeout(() => ta && ta.focus(), 400); };

  /* ---------- 5) o que você sabe sobre mim ---------- */
  const ORDEM = ['preferencia', 'pessoal', 'objetivo', 'rotina', 'relacionamento', 'projeto', 'tecnologia', 'decisao_tecnica', 'problema_resolvido', 'conhecimento', 'aprendizado', 'ideia', 'outro'];
  const ICONE = { preferencia: '⭐', pessoal: '👤', projeto: '📁', tecnologia: '🧰', decisao_tecnica: '🧭', problema_resolvido: '🔧', outro: '•', objetivo: '🎯', rotina: '🔁', relacionamento: '🤝', conhecimento: '📚', aprendizado: '🎓', ideia: '💡' };
  async function oQueSei() {
    const [r, l] = await Promise.all([carregarRetrato(), sys('memoria_listar', { limite: 500 })]);
    const ms = (l.memorias || []).filter(m => m.categoria !== 'diario' && m.status !== 'desatualizado' && m.status !== 'arquivado');
    const sel = ms.slice().sort((a, b) => ORDEM.indexOf(a.categoria) - ORDEM.indexOf(b.categoria)).slice(0, 24);
    const itens = [...((r && r.linhas) || []).map(x => ({ n: '👤', titulo: x, sub: 'retrato' })),
      ...sel.map(m => ({ n: (m.privada ? '🔒' : '') + (ICONE[m.categoria] || '•'), titulo: m.texto, sub: [m.projeto, m.data, m.revisar_em ? 'revisar em ' + m.revisar_em.split('-').reverse().join('/') : ''].filter(Boolean).join(' · '),
        botoes: [{ rotulo: '✎ Mudou', cmd: 'mem_mudou', dados: { id: m.id } }, { rotulo: '🗑 Esquece', cmd: 'mem_esquece', dados: { id: m.id } }] }))];
    push({ tipo: 'lista', id: 'mem-sobre-mim', icone: '🧠', rotulo: '◈ O QUE EU SEI SOBRE VOCÊ', titulo: `${ms.length} memórias`, sub: '🔒 = fica só no PC (sem vetor no Gemini)', itens,
      rodape: ms.length > sel.length ? `mostrando ${sel.length}; o resto está no painel 🧠` : 'esquecer dá para desfazer', botoes: [{ rotulo: '👤 Editar retrato', cmd: 'mem_editar_retrato' }], duracao: 10 * 60000 });
    const n = ms.length;
    return fala(n ? `Sei ${n} coisas sobre você${r && r.linhas && r.linhas.length ? ', e tenho um retrato seu com ' + r.linhas.length + ' pontos' : ''}. Está tudo na tela: em cada item dá para dizer que mudou ou para eu esquecer.` : 'Ainda não sei quase nada sobre você. Pode me contar, que eu guardo.');
  }

  /* ---------- 4) memória do projeto → CLAUDE.md ---------- */
  async function paraClaudeMd(projeto) {
    projeto = projeto || (cfg.projetoAtual && cfg.projetoAtual.nome);
    if (!projeto) return fala('De qual projeto? Abra o projeto no modo trabalho ou diga o nome.');
    try {
      const p = await sys('memoria_claude_md', { projeto });
      if (p.igual) return fala(`O CLAUDE.md do ${projeto} já está com a memória em dia (${p.itens} itens).`);
      const ok = await askConfirm(`${p.existe ? (p.ja_tinha_secao ? 'Atualizar' : 'Acrescentar') : 'Criar'} a seção da memória no CLAUDE.md do projeto ${projeto}?\n${p.arquivo}\n\n${curto(p.secao, 1600)}\n\nSó essa seção (entre os marcadores da NOVA) muda; o resto do arquivo fica como está. Dá para desfazer.`, 'Posso gravar a memória do projeto no CLAUDE.md?');
      if (!ok) return fala('Certo, não gravei.');
      const g = await sys('memoria_claude_md', { projeto, autorizacao: p.autorizacao });
      return fala(`Pronto: ${g.itens} itens da memória no CLAUDE.md do ${projeto}. Fica sem commit até você aprovar.`);
    } catch (e) { return fala(e.message); }
  }
  H.mem_claude_md = () => paraClaudeMd();
  LOCAL_TOOLS.memoria_para_claude_md = async a => { await paraClaudeMd(a && a.projeto); return { feito: true, instrucao: 'Já avisei o resultado; não repita.' }; };
  TOOL_DECLS.push({ name: 'memoria_para_claude_md', description: 'Grava as decisões técnicas, tecnologias e problemas resolvidos de um projeto (da memória da NOVA) numa seção do CLAUDE.md do projeto, para o Claude Code saber delas. Mostra prévia e pede confirmação.', parameters: { type: 'OBJECT', properties: { projeto: { type: 'STRING' } } } });
  ACTION_LABEL.memoria_para_claude_md = 'Memória no CLAUDE.md';
  LOCAL_TOOLS.o_que_sabe_sobre_mim = async () => { await oQueSei(); return { mostrado: true, instrucao: 'Já mostrei e falei; não repita.' }; };
  TOOL_DECLS.push({ name: 'o_que_sabe_sobre_mim', description: 'Mostra o retrato e as principais memórias sobre o usuário, cada uma com "mudou" e "esquece".', parameters: { type: 'OBJECT', properties: {} } });

  /* ---------- atalhos de voz ---------- */
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      // resposta ao "o que mudou?"
      if (mudando && Date.now() < mudando.ate && n.length > 6 && !/^(nada|deixa|esquece|cancela)/.test(n)) {
        const m = mudando; mudando = null; addMsg(t, 'user');
        try { await sys('memoria_salvar', { texto: t.replace(/^(agora|hoje em dia),?\s*/i, ''), categoria: m.categoria, projeto: m.projeto }); window.refreshMemory && window.refreshMemory(); return fala('Anotado. Guardei como está agora.'); }
        catch (e) { return fala(e.message); }
      }
      if (/^(nova,? )?(o que|oque|que) (voce|vc|tu) (sabe|lembra|conhece|guardou) (sobre|de) mim$|^(nova,? )?(o que|que) (voce|vc) sabe de mim$/.test(n)) { addMsg(t, 'user'); return oQueSei(); }
      if (/\b(memoria|memorias)\b/.test(n) && /claude ?\.? ?md|claude md/.test(n)) { addMsg(t, 'user'); return paraClaudeMd(); }
      if (/^(nova,? )?(revisa|revisar|confere|conferir) (as )?(minhas )?memorias$/.test(n)) { addMsg(t, 'user'); return revisar(true); }
      if (/^(nova,? )?(atualiza|refaz|monta) (o )?(meu )?retrato$/.test(n)) {
        addMsg(t, 'user'); const r = await sys('memoria_retrato').catch(() => ({}));
        if (r.fonte === 'voce' && !(await askConfirm('Montar o retrato de novo pelas memórias? O texto que você editou vai ser substituído.', 'Posso montar o retrato de novo?'))) return fala('Certo, deixei como está.');
        const g = await gerarRetrato(true); return fala(g && g.salvo ? 'Retrato atualizado. Ele está no painel da memória, se quiser ajustar.' : 'Não consegui montar agora.');
      }
    }
    return _pi.call(this, raw, ...rest);
  };

  window.novaMemoria = { oQueSei, revisar, gerarRetrato, carregarRetrato, paraClaudeMd, estado: () => ({ mudando, retrato: window.NOVA_RETRATO }) };
})();
