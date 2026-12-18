/* NOVA — CONEXÃO DE TRABALHO DO GEMINI LIVE (invisível).
   Para trabalhos com muitos passos (montar/atualizar listas navegando), abre uma SEGUNDA conexão do Live, separada da
   conversa por voz, com SÓ as ferramentas pedidas (sem a busca do Google). O áudio que ela gera é descartado; a NOVA usa
   o texto (transcrição). O limite do Live é de sessões ao mesmo tempo e tokens por minuto — não gasta a cota diária do Groq.
   Travas: ferramentas fora da lista são recusadas; nada que precise do "sim" do usuário é feito aqui (compras, envios,
   cliques sensíveis): a ação volta como bloqueada. Se o Google recusar a conexão, quem chamou cai para o Gemini normal. */
(function () {
  if (typeof TOOL_DECLS === 'undefined' || typeof executeTool !== 'function') return;
  const nomes = new Set();
  // window.novaTrabalhoLive({ prompt, ferramentas, sistema, minutos, fim: nomeDaFerramentaQueEncerra }) → { texto, chamadas }
  window.novaTrabalhoLive = async function ({ prompt, ferramentas = [], sistema = '', minutos = 12, fim = null, rotulo = 'trabalho' } = {}) {
    if (!window.novaLiveConexao) throw new Error('Live indisponível.');
    if (!cfg.key && !window.novaLiveUrl) throw new Error('Sem a chave do Gemini.');
    const { url, modelo } = await window.novaLiveConexao();
    const permitidas = new Set(ferramentas);
    const decls = TOOL_DECLS.filter(d => permitidas.has(d.name));
    nomes.add(rotulo);
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      let pronto = false, acabou = false, texto = '', textoTurno = '', chamadas = 0, ferramentaNoTurno = false, empurroes = 0, concluiu = false, pendentes = 0;
      const terminar = (erro) => { if (acabou) return; acabou = true; clearTimeout(limite); clearTimeout(semResposta); try { ws.close(); } catch (_) {} nomes.delete(rotulo); erro ? reject(erro) : resolve({ texto: (texto || textoTurno).trim(), chamadas }); };
      const limite = setTimeout(() => terminar(chamadas ? null : new Error(`O Live passou de ${minutos} minutos.`)), minutos * 60e3);
      let semResposta = setTimeout(() => terminar(new Error('O Live não respondeu.')), 25000);
      // a IA ficou calada (sem ferramenta em andamento): cutuca até 3 vezes antes de desistir
      let cutucoes = 0;
      const vivo = () => { clearTimeout(semResposta); semResposta = setTimeout(function calado() {
        if (pendentes) { semResposta = setTimeout(calado, 45000); return; }
        if (cutucoes < 3 && ws.readyState === 1) { cutucoes++; send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `Continue a tarefa com as ferramentas${fim ? ' até chamar ' + fim : ''}. Se algo foi bloqueado, siga por outro caminho (outra busca ou outro site).` }] }], turnComplete: true } }); semResposta = setTimeout(calado, 45000); return; }
        terminar(chamadas ? null : new Error('O Live parou de responder.')); }, 45000); };
      const send = o => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
      ws.onopen = () => send({ setup: {
        model: 'models/' + modelo,
        generationConfig: { responseModalities: ['AUDIO'] },
        systemInstruction: { parts: [{ text: (sistema || 'Você é a NOVA trabalhando em segundo plano. Siga a tarefa usando as ferramentas; não converse.') + '\nFale o mínimo possível: só um resumo curto no fim. Use SOMENTE as ferramentas disponíveis.' }] },
        tools: [{ functionDeclarations: decls }],
        outputAudioTranscription: {},
        contextWindowCompression: { slidingWindow: {} },
      } });
      ws.onmessage = async ev => {
        let m; try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : await ev.data.text()); } catch (_) { return; }
        vivo();
        if (m.setupComplete) { pronto = true; send({ clientContent: { turns: [{ role: 'user', parts: [{ text: prompt }] }], turnComplete: true } }); return; }
        if (m.goAway) { terminar(chamadas ? null : new Error('O Live encerrou a conexão.')); return; }
        if (m.toolCall && m.toolCall.functionCalls) {
          ferramentaNoTurno = true; pendentes++;
          const respostas = [];
          for (const fc of m.toolCall.functionCalls) {
            const { id, name } = fc; let args = { ...(fc.args || {}) }, response;
            if (!permitidas.has(name)) response = { erro: `A ferramenta ${name} não está liberada neste trabalho. Use: ${[...permitidas].join(', ')}.` };
            else {
              delete args.confirmado;   // aqui ninguém confirma: o que pede o "sim" do usuário fica bloqueado
              try { chamadas++; const r = await executeTool(name, args); response = r && typeof r === 'object' && !Array.isArray(r) ? r : { resultado: r };
                if (response.precisa_confirmar) response = { bloqueado: 'Essa ação precisa da confirmação do usuário e não é feita em segundo plano. Pule e continue.' };
                if (fim && name === fim && !response.erro) concluiu = true; }   // recusado (ex.: lista ainda vazia) não encerra
              catch (e) { response = { erro: e.message }; }
            }
            respostas.push({ id, name, response });
          }
          pendentes--;
          send({ toolResponse: { functionResponses: respostas } });
          return;
        }
        const sc = m.serverContent;
        if (sc) {
          if (sc.outputTranscription && sc.outputTranscription.text) textoTurno += sc.outputTranscription.text;
          if (sc.turnComplete) {
            if (textoTurno.trim()) texto = textoTurno;
            textoTurno = '';
            if (pendentes) return;
            if (concluiu || !fim) return terminar();
            // parou sem terminar a tarefa: lembra (no máximo 3 vezes) e depois entrega o que tiver
            if (empurroes >= 3) return terminar(chamadas ? null : new Error('O Live não usou as ferramentas.'));
            empurroes++; ferramentaNoTurno = false;
            send({ clientContent: { turns: [{ role: 'user', parts: [{ text: `Continue a tarefa com as ferramentas até chamar ${fim}. Não pare para conversar.` }] }], turnComplete: true } });
          }
        }
      };
      ws.onerror = () => {};
      ws.onclose = ev => { if (!acabou) terminar(pronto && chamadas ? null : new Error('O Live recusou a conexão de trabalho' + (ev.reason ? ': ' + ev.reason : '.'))); };
    });
  };
  window.novaTrabalhoLive.ativos = () => [...nomes];
})();
