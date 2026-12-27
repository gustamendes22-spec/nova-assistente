/* NOVA — MODO ESTUDO no cérebro: abre a tela (public/estudo.html) e liga a voz a ela. Quem monta, ensina e corrige é src/estudo.js. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const H = (window.__novaCmdHandlers ||= {});
  const S = d => ({ type: 'STRING', description: d }), N = d => ({ type: 'NUMBER', description: d });
  TOOL_DECLS.push(
    { name: 'modo_estudo', description: 'Abre o MODO ESTUDO (painel com o plano de estudo: hoje, módulos, progresso).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'estudo_criar', description: 'Cria um plano de estudo completo (pesquisa na internet, módulos básico/intermediário/avançado, aulas com fontes, provas e cronograma até o prazo). SÓ chame depois de perguntar o que ele já sabe, o objetivo, o tempo por semana e o prazo.', parameters: { type: 'OBJECT', properties: {
      tema: S('o que vai estudar'), objetivo: S('para quê: prova, concurso, trabalho, curiosidade…'), nivel_atual: S('o que ele já sabe (ou o resultado do nivelamento)'),
      horas_semana: N('horas por semana'), dias_semana: { type: 'ARRAY', items: { type: 'NUMBER' }, description: 'dias da semana de estudo: 0=dom … 6=sáb (padrão seg a sex)' }, prazo_semanas: N('prazo em semanas (1 mês = 4, 2 meses = 8…)') }, required: ['tema', 'prazo_semanas'] } },
    { name: 'estudo_hoje', description: 'O que ele tem para estudar hoje (e atrasados).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'estudo_status', description: 'Progresso do estudo atual (módulos, notas, prazo) ou se o plano ainda está sendo montado.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'estudo_abrir_aula', description: 'Abre a aula (de hoje, se não disser qual): explicação, exemplos, exercícios e fontes. Fica salva na pasta.', parameters: { type: 'OBJECT', properties: { id: S('id da aula (opcional)') } } },
    { name: 'estudo_concluir_aula', description: 'Marca a aula como feita (com as anotações dele, se houver).', parameters: { type: 'OBJECT', properties: { id: S('id (opcional)'), anotacoes: S('o que ele quer lembrar') } } },
    { name: 'estudo_prova', description: 'Gera uma prova: do módulo, final do nível, ou de NIVELAMENTO (antes de criar o plano, para descobrir o que ele já sabe).', parameters: { type: 'OBJECT', properties: { tipo: S('modulo | nivel | nivelamento'), ref: S('id do módulo ou nível (opcional)'), tema: S('tema, só para nivelamento') } } },
    { name: 'estudo_corrigir', description: 'Corrige a prova aberta com as respostas dele, na ordem (letras ou números).', parameters: { type: 'OBJECT', properties: { respostas: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['respostas'] } },
    { name: 'estudo_replanejar', description: 'Refaz o cronograma a partir de hoje até o prazo (quando ele atrasou).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'estudo_prazo', description: 'Muda o prazo do estudo (em semanas) e refaz o cronograma.', parameters: { type: 'OBJECT', properties: { semanas: N('novo prazo em semanas') }, required: ['semanas'] } },
    { name: 'estudo_listar', description: 'Lista os estudos dele.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'estudo_escolher', description: 'Troca o estudo ativo.', parameters: { type: 'OBJECT', properties: { tema: S('tema') }, required: ['tema'] } },
    { name: 'estudo_config', description: 'Horário do lembrete diário de estudo (à noite) e liga/desliga.', parameters: { type: 'OBJECT', properties: { hora: S('HH:MM'), lembrete: { type: 'BOOLEAN' } } } });
  Object.assign(ACTION_LABEL, { modo_estudo: 'Abrindo o modo estudo', estudo_criar: 'Montando o plano de estudo', estudo_hoje: 'Vendo o estudo de hoje', estudo_abrir_aula: 'Preparando a aula', estudo_concluir_aula: 'Marcando a aula', estudo_prova: 'Preparando a prova', estudo_corrigir: 'Corrigindo', estudo_replanejar: 'Refazendo o cronograma' });
  // a tela do estudo (public/estudo.html) abre por cima do cérebro, como o modo trabalho
  let dlg = null, frame = null, pronta = null;
  function montar() {
    dlg = document.createElement('dialog'); dlg.id = 'estudo'; dlg.setAttribute('aria-label', 'Modo estudo'); dlg.style.cssText = 'padding:0;border:0;background:#000;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0';
    frame = document.createElement('iframe'); frame.title = 'Modo estudo'; frame.style.cssText = 'display:block;width:100%;height:100%;border:0'; pronta = new Promise(ok => frame.addEventListener('load', ok, { once: true })); frame.src = 'estudo.html';
    dlg.append(frame); document.body.append(dlg); dlg.addEventListener('cancel', e => { e.preventDefault(); fechar(); });
    addEventListener('message', e => { if (e.source === frame.contentWindow && e.origin === location.origin && e.data === 'fechar-estudo') fechar(); });
  }
  function fechar() { if (dlg && dlg.open) dlg.close(); if (window.novaModos && novaModos.atual === 'estudo') novaModos.aplicar('central'); }
  async function abrir(op) { if (window.NovaLocked) return; if (!dlg) montar(); if (!dlg.open) dlg.showModal(); if (op) { await pronta; frame.contentWindow.postMessage({ estudo: 1, ...op }, location.origin); } setTimeout(() => { try { frame.focus(); } catch (_) {} }, 60); }
  window.novaEstudo = { abrir, fechar, get aberta() { return !!(dlg && dlg.open); } };
  LOCAL_TOOLS.modo_estudo = async () => { await abrir({ ir: 'hoje' }); const s = await sysCall('estudo_status', {}).catch(() => ({})); return { ...s, instrucao: s && s.tema ? 'A tela do estudo está aberta. Diga em 1 frase onde ele está e o que tem hoje.' : 'A tela do estudo está aberta, sem nenhum estudo. Pergunte a matéria.' }; };
  // pedido por voz: faz e mostra na tela
  const junto = (nome, op) => { LOCAL_TOOLS[nome] = async a => { const r = await sysCall(nome, a || {}); abrir(op(r, a || {})).catch(() => {}); return r; }; };
  junto('estudo_criar', r => ({ ir: 'hoje', slug: r.slug })); junto('estudo_hoje', () => ({ ir: 'hoje' })); junto('estudo_abrir_aula', r => ({ ir: 'aula', id: r.id })); junto('estudo_prova', (r, a) => ({ ir: 'prova', id: r.id, nivel: a.tipo === 'nivelamento' })); junto('estudo_cartoes_hoje', () => ({ ir: 'revisar' })); junto('estudo_escolher', r => ({ ir: 'hoje', slug: r.slug })); junto('estudo_replanejar', () => ({ ir: 'planilha' })); junto('estudo_prazo', () => ({ ir: 'planilha' })); junto('documento_para_estudo', r => ({ ir: 'hoje', slug: r.slug }));
  TOOL_DECLS.push({ name: 'estudo_planilha', description: 'Cria a planilha do Excel do estudo (programação com datas, matéria e resumo) e abre.', parameters: { type: 'OBJECT', properties: {} } });

  const antes = buildSystemPrompt;
  buildSystemPrompt = function (...a) {
    return antes.apply(this, a) + '\nMODO ESTUDO (tela própria: aula, dúvidas, provas e planilha): quando ele quiser estudar/aprender algo ("quero estudar X", "me ensina X do zero"), seja um professor: ANTES de estudo_criar pergunte, UMA coisa por vez e curto: (1) o que já sabe do assunto — ofereça um teste rápido de nivelamento (estudo_prova tipo=nivelamento); (2) o objetivo; (3) quanto tempo por semana e em quais dias; (4) em quanto tempo quer terminar (1 mês, 2 meses…). Depois chame estudo_criar com tudo e diga que vai avisar quando o plano ficar pronto (leva alguns minutos). "O que eu estudo hoje?" → estudo_hoje. Durante a aula, explique dúvidas com calma e exemplos. NUNCA use planejar_tarefa para estudo: plano de estudo é sempre estudo_criar (ou o formulário do modo estudo).';
  };

  // "quero estudar X" / "novo estudo" / "plano de estudo": abre o formulário do estudo direto (não depende da IA
  // escolher a ferramenta certa — antes ela confundia com o plano genérico de tarefas)
  const INTENCAO = /\b(quero|vou|preciso|gostaria de|bora|vamos|queria)\s+(come[cç]ar\s+(a\s+)?)?(estudar|aprender)\b|\bplanos? de estudos?\b|\bnovo estudo\b|\bcronograma de estudos?\b|\bme ensin[ae]\b|\bcome[cç]ar (a )?estudar\b|\bmodo estudo\b/i;
  function temaDe(t) {
    const m = String(t).match(/(?:estudar|aprender|ensin[ae](?:\s+(?:sobre|a))?|estudos?\s+(?:de|sobre))\s+(.+)$/i);
    let x = m ? m[1] : ''; x = x.replace(/\b(em|por|durante|at[eé])\s+\d+.*$/i, '').replace(/[?.!]+$/, '').replace(/^(sobre|o|a|os|as)\s+/i, '').trim();
    return x.length > 1 && x.length < 80 && !/^(algo|alguma coisa|um novo estudo)$/i.test(x) ? x : '';
  }
  if (typeof processInput === 'function') {
    const _pi = processInput;
    processInput = async function (raw, ...rest) {
      const t = String(raw || '');
      if (!window.NovaLocked && t.length < 200 && INTENCAO.test(t) && !/\b(hoje|agora|aula|prova)\b/i.test(t)) {
        const tema = temaDe(t); try { addMsg(t, 'user'); } catch (_) {}
        await abrir({ ir: 'novo', tema }); const r = tema ? `Escrevi ${tema} no modo estudo. Confira o prazo e os dias, e mande montar.` : 'Modo estudo aberto. Escreva a matéria.';
        try { (window.announce || reply)(r); } catch (_) { try { addMsg(r, 'bot'); } catch (__) {} }
        return;
      }
      return _pi.call(this, raw, ...rest);
    };
  }

  // lembrete da noite, menu e leitor de documentos
  H.estudo_abrir = () => abrir({ ir: 'hoje' });
})();
