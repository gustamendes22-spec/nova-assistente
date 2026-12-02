/* NOVA — ESCOLHER O AGENTE DO CLAUDE CODE.
   Os agentes ficam em .claude/agents (do projeto) e em C:\Users\<você>\.claude\agents (gerais). O construtor é a
   sessão normal, que edita (pelo fluxo do modo trabalho: rascunho → confirmação → revisão). Revisor, segurança,
   testador, ideias e outros que só leem rodam juntos, sem ponto de recuperação, e cada um devolve um relatório.
   "agentes" / "chama o revisor" / "chama os revisores" / botão 🤖 Agentes no painel do projeto. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof DESK === 'undefined' || !DESK) return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const dur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'min ' + (s % 60) + 's'; };
  const pastaAtual = () => (cfg.projetoAtual && cfg.projetoAtual.pasta) || '';
  const nomeAtual = () => (cfg.projetoAtual && cfg.projetoAtual.nome) || '';

  const ICONE = { revisor: '🔍', seguranca: '🛡️', testador: '🧪', ideias: '💡', construtor: '🛠️' };
  const ROTULO = { revisor: 'Revisor', seguranca: 'Segurança', testador: 'Testador', ideias: 'Ideias', construtor: 'Construtor' };
  const icone = n => ICONE[N(n)] || '🤖';
  const rotulo = n => ROTULO[N(n)] || n;
  const REVISORES = ['revisor', 'seguranca', 'testador'];
  // o que cada um faz quando é chamado sem um pedido específico
  const PADRAO = {
    revisor: 'Revise as alterações atuais deste projeto (git diff e git diff --cached; se não houver nenhuma, o último commit) e aponte os problemas.',
    seguranca: 'Analise a segurança das alterações atuais deste projeto (git diff e git diff --cached; se não houver nenhuma, o último commit).',
    testador: 'Teste as alterações atuais deste projeto (git diff e git diff --cached; se não houver nenhuma, o último commit) e diga exatamente o que foi validado.',
    ideias: 'Sugira ideias que agreguem a este projeto.',
  };
  const tarefaPadrao = n => PADRAO[N(n)] || 'Faça o seu trabalho neste projeto, olhando as alterações atuais (git diff) e o último commit.';
  const mesma = (x, y) => String(x || '').replace(/[\\/]+$/, '').toLowerCase().replace(/\\/g, '/') === String(y || '').replace(/[\\/]+$/, '').toLowerCase().replace(/\\/g, '/');
  // o construtor edita: no projeto aberto vai pelo modo trabalho (que já pede confirmação e faz a revisão); fora dele, pergunta antes
  async function construtor(pasta, tarefa) {
    if (pastaAtual() && mesma(pasta, pastaAtual())) return LOCAL_TOOLS.claude_programar({ pasta, tarefa });
    const ok = await askConfirm(`Mandar para o Claude Code (construtor) editar o projeto ${String(pasta).split(/[\\/]/).pop()}?\n\n${String(tarefa).slice(0, 1200)}${String(tarefa).length > 1200 ? '\n…' : ''}\n\n(antes eu crio um ponto de recuperação no Git)`, 'Posso mandar para o Claude editar?');
    if (!ok) return { cancelado: true };
    return sysCall('claude_programar', { pasta, tarefa });
  }

  /* ---------- rodar e acompanhar ---------- */
  let rodada = null;   // { pasta, projeto, inicio, jobs: [{ id, agente, status, resumo, resposta, erro, agora }] }
  async function rodar(nomes, tarefa, pasta) {
    pasta = pasta || pastaAtual();
    if (!pasta) throw new Error('Em qual projeto? Abra um projeto ("vamos trabalhar no …") ou diga o nome dele.');
    nomes = [...new Set((Array.isArray(nomes) ? nomes : [nomes]).map(x => String(x || '').trim()).filter(Boolean))];
    if (!nomes.length) throw new Error('Qual agente?');
    // o construtor edita: vai pelo caminho normal do modo trabalho (rascunho → confirmação → revisão)
    if (nomes.some(n => /^(construtor|principal)$/i.test(N(n)))) {
      if (!tarefa) throw new Error('Diga o que o construtor deve fazer.');
      return construtor(pasta, tarefa);
    }
    const disp = await sysCall('claude_agentes', { pasta });
    const lista = disp.agentes || [];
    const achar = n => lista.find(a => N(a.nome) === N(n)) || lista.find(a => N(a.nome).startsWith(N(n).slice(0, 5)));
    const faltam = nomes.filter(n => !achar(n));
    if (faltam.length) throw new Error(`Não achei ${faltam.join(', ')}. Disponíveis: ${lista.map(a => a.nome).join(', ') || 'nenhum (veja a pasta .claude\\agents)'}.`);
    const escolhidos = nomes.map(achar);
    if (escolhidos.length > 1 && escolhidos.some(a => !a.so_le)) throw new Error('Só dá para rodar juntos agentes que apenas leem. Chame o que edita sozinho.');
    if (rodada && rodada.jobs.some(j => j.status === 'rodando')) throw new Error('Ainda tem agente trabalhando. Espere terminar ou cancele.');
    rodada = { pasta: disp.pasta || pasta, projeto: nomeAtual() || String(disp.pasta || pasta).split(/[\\/]/).pop(), inicio: Date.now(), jobs: [] };
    for (const a of escolhidos) {
      try {
        const r = await sysCall('claude_programar', { pasta: rodada.pasta, tarefa: tarefa || tarefaPadrao(a.nome), agente: a.nome });
        rodada.jobs.push({ id: r.id, agente: a.nome, status: 'rodando', agora: 'começando' });
      } catch (e) { rodada.jobs.push({ id: null, agente: a.nome, status: 'erro', erro: e.message }); }
    }
    acompanhar();
    return { iniciados: rodada.jobs.filter(j => j.id).map(j => j.agente), erros: rodada.jobs.filter(j => !j.id).map(j => `${j.agente}: ${j.erro}`), projeto: rodada.projeto };
  }
  let poll = null;
  function acompanhar() {
    clearInterval(poll);
    let ocupado = false;
    const tick = async () => {
      const r = rodada; if (!r || ocupado) return; ocupado = true;
      try {
        for (const j of r.jobs.filter(x => x.id && x.status === 'rodando')) {
          try { const s = await sysCall('claude_status', { id: j.id }); j.status = s.status; j.agora = s.agora; j.resumo = s.resumo; j.erro = s.erro; j.resposta = s.resposta_completa; } catch (_) {}
        }
      } finally { ocupado = false; }
      const rodando = r.jobs.filter(j => j.status === 'rodando');
      if (rodando.length) {
        return push({ tipo: 'lista', id: 'agentes', icone: '🤖', rotulo: '◈ AGENTES TRABALHANDO', titulo: r.projeto, sub: `${r.jobs.length - rodando.length} de ${r.jobs.length} prontos · ${dur(Date.now() - r.inicio)}`,
          itens: r.jobs.map(j => ({ n: icone(j.agente), titulo: rotulo(j.agente), sub: j.status === 'rodando' ? (j.agora || 'lendo o projeto') : j.status === 'concluido' ? '✓ pronto' : '✗ ' + (j.erro || j.status) })),
          botoes: [{ rotulo: 'Cancelar', cmd: 'agentes_cancelar' }], duracao: 2 * 60000 });
      }
      clearInterval(poll);
      mostrarRelatorio(r);
    };
    tick(); poll = setInterval(tick, 4000);
  }
  // primeiras linhas de cada relatório (o completo fica na "Conversa")
  const trecho = t => String(t || '').split('\n').map(l => l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim()).filter(l => l && !/^RESUMO:/i.test(l)).slice(0, 6);
  function mostrarRelatorio(r) {
    const itens = [];
    for (const j of r.jobs) {
      if (j.status !== 'concluido') { itens.push({ n: icone(j.agente), titulo: `${rotulo(j.agente)}: não terminou`, sub: j.erro || j.status }); continue; }
      const linhas = trecho(j.resposta || j.resumo);
      itens.push({ n: icone(j.agente), titulo: `${rotulo(j.agente)}${linhas.length ? ': ' + linhas[0].slice(0, 120) : ''}`, sub: linhas.slice(1, 4).join(' · ').slice(0, 220) || 'ver relatório completo', cmd: 'claude_ver_conversa', dados: { id: j.id } });
    }
    push({ tipo: 'lista', id: 'agentes', icone: '🤖', rotulo: '◈ RELATÓRIO DOS AGENTES', titulo: r.projeto, sub: `${dur(Date.now() - r.inicio)} · clique num agente para ver o relatório completo`, itens, duracao: 20 * 60000,
      botoes: [{ rotulo: '🛠️ Corrigir o que apontaram', cmd: 'agentes_corrigir' }, { rotulo: '🤖 Agentes', cmd: 'agentes_menu' }] });
    const ok = r.jobs.filter(j => j.status === 'concluido');
    const txt = ok.map(j => `${rotulo(j.agente)}: ${(trecho(j.resposta || j.resumo)[0] || 'pronto').slice(0, 140)}`).join('. ');
    if (window.Live && Live.on && window.liveAnnounce) window.liveAnnounce(`Os agentes terminaram no projeto ${r.projeto}. ${txt}. Conte em 1-2 frases o mais importante e pergunte se ele quer que o construtor corrija.`);
    else fala(`Os agentes terminaram. ${txt}.`);
  }
  // manda o construtor corrigir com base nos relatórios (passa pelo fluxo normal, com confirmação)
  async function corrigir() {
    const r = rodada; if (!r) throw new Error('Não há relatório de agentes.');
    const rel = r.jobs.filter(j => j.status === 'concluido' && j.agente !== 'ideias').map(j => `### ${rotulo(j.agente)}\n${String(j.resposta || j.resumo || '').slice(0, 3000)}`).join('\n\n');
    if (!rel) throw new Error('Os agentes não apontaram nada para corrigir.');
    return construtor(r.pasta, `Corrija os problemas apontados pelos agentes abaixo (confirme cada um no código antes; se discordar de algum, explique por quê). Depois rode os testes.\n\n${rel}`);
  }

  /* ---------- escolher ---------- */
  async function menu(pasta) {
    pasta = pasta || pastaAtual();
    const d = await sysCall('claude_agentes', { pasta: pasta || undefined });
    const lista = d.agentes || [];
    const proj = nomeAtual() || (d.pasta ? String(d.pasta).split(/[\\/]/).pop() : '');
    const tem = n => lista.some(a => N(a.nome) === n);
    const itens = [
      ...(REVISORES.every(tem) ? [{ n: '👥', titulo: 'Revisores juntos', sub: 'revisor + segurança + testador, ao mesmo tempo (só leem)', cmd: 'agente_rodar', dados: { nomes: REVISORES, pasta: d.pasta } }] : []),
      ...lista.map(a => ({ n: icone(a.nome), titulo: rotulo(a.nome) + (a.origem === 'projeto' ? '' : ' · geral'), sub: (a.so_le ? 'só lê · ' : 'edita · ') + a.descricao.slice(0, 120), cmd: 'agente_rodar', dados: { nomes: [a.nome], pasta: d.pasta } })),
      { n: ICONE.construtor, titulo: 'Construtor', sub: 'edita o código; diga o que fazer ("manda pro Claude …")' },
    ];
    await push({ tipo: 'lista', id: 'agentes-menu', icone: '🤖', rotulo: '◈ AGENTES DO CLAUDE CODE', titulo: proj || 'Escolha um projeto', sub: pasta ? 'clique no agente que vai trabalhar' : 'abra um projeto no modo trabalho para escolher', itens, duracao: 3 * 60000,
      vazio: lista.length ? '' : 'Nenhum agente encontrado (.claude\\agents no projeto ou na sua pasta de usuário).' });
    return { projeto: proj, agentes: lista.map(a => ({ nome: a.nome, so_le: a.so_le, origem: a.origem })) };
  }
  H.agentes_menu = () => menu().catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.agente_rodar = d => rodar(d.nomes, '', d.pasta).then(r => fala(`Chamei ${r.iniciados.map(rotulo).join(', ')}${r.erros.length ? '. Não deu: ' + r.erros.join('; ') : ''}. O andamento está na tela.`)).catch(e => fala('Não consegui: ' + e.message));
  H.agentes_cancelar = async () => { const r = rodada; if (!r) return; for (const j of r.jobs.filter(x => x.id && x.status === 'rodando')) { try { await sysCall('claude_cancelar', { id: j.id }); } catch (_) {} j.status = 'cancelado'; } };
  H.agentes_corrigir = () => corrigir().catch(e => fala('Não consegui: ' + e.message));

  /* ---------- para a IA ---------- */
  LOCAL_TOOLS.claude_agente = async a => {
    const nomes = a.agentes && a.agentes.length ? a.agentes : a.agente ? [a.agente] : [];
    if (!nomes.length) { const m = await menu(a.pasta); return { ...m, instrucao: 'Mostrei os agentes na tela; pergunte qual ele quer.' }; }
    const r = await rodar(nomes, a.tarefa || '', a.pasta);
    return { ...r, instrucao: 'Diga em UMA frase quais agentes começaram; o andamento e o relatório aparecem na tela.' };
  };
  TOOL_DECLS.push({ name: 'claude_agente', description: 'A EQUIPE DE AGENTES dele no Claude Code ("meus agentes", "agentes do Claude"): sem agente, mostra a lista para escolher. Chama agentes num projeto: revisor (bugs), seguranca, testador, ideias (ou outro da pasta .claude/agents). Vários juntos se só leem (ex.: os três revisores). "construtor" é quem edita (com tarefa). Sem agente: mostra a lista para ele escolher.',
    parameters: { type: 'OBJECT', properties: { agente: { type: 'STRING' }, agentes: { type: 'ARRAY', items: { type: 'STRING' } }, tarefa: { type: 'STRING', description: 'o que pedir (opcional para quem só lê)' }, pasta: { type: 'STRING', description: 'pasta ou nome do projeto (padrão: o aberto)' } } } });
  ACTION_LABEL.claude_agente = 'Chamando agentes do Claude';
  CONFIRM.claude_agente = a => { const l = a.agentes && a.agentes.length ? a.agentes : a.agente ? [a.agente] : []; if (!l.length || l.some(n => /construtor/i.test(n))) return null;
    return [`Chamar ${l.map(rotulo).join(', ')} no projeto ${a.pasta || nomeAtual() || '?'}?\n\nEles só leem o código (o testador roda os testes) e usam a sua assinatura do Claude.`, `Posso chamar ${l.map(rotulo).join(', ')}?`]; };

  // atalhos de voz/texto
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      // "quais são os meus agentes?", "quais agentes eu tenho no claude?", "mostra os agentes", "agentes"…
      if (/\bagentes?\b/.test(n) && /^(nova,? )?(quais|qual|que|ver|veja|mostra|mostrar|lista|listar|escolher|escolhe|meus|minha|os|agentes?\b)/.test(n) && !/\b(chama|chamar|roda|rodar|manda|pede)\b/.test(n) && !/\b(instalad|programas? de programacao|cli)\w*/.test(n)) {
        addMsg(t, 'user');
        return menu().then(r => { const l = (r.agentes || []).map(a => rotulo(a.nome)); fala(l.length ? `Sua equipe${r.projeto ? ' no projeto ' + r.projeto : ''}: ${l.join(', ')}, e o Construtor, que é quem edita. A lista está na tela: é só clicar em quem vai trabalhar.` : 'Não achei agentes. Eles ficam na pasta .claude, agents.'); }).catch(e => fala(e.message));
      }
      if (/^(nova,? )?(chama|chamar|roda|rodar|manda)( os)? (revisores|tres revisores|agentes revisores)$/.test(n)) { addMsg(t, 'user'); return H.agente_rodar({ nomes: REVISORES }); }
      const m = n.match(/^(nova,? )?(chama|chamar|roda|rodar|manda|pede pro|pede para o)( o| a)? (revisor|seguranca|testador|ideias|agente de ideias)$/);
      if (m) { addMsg(t, 'user'); return H.agente_rodar({ nomes: [m[4].replace('agente de ', '')] }); }
    }
    return _pi.call(this, raw, ...rest);
  };
  window.novaAgentes = { menu, rodar, corrigir };
})();
