/* NOVA — MODO NAVEGADOR e IMAGEM PELO CHATGPT (assistido).
   • Modo navegador: a NOVA usa uma janela de navegador própria (você vê e pode assumir) para fazer tarefas em sites:
     lê a página como uma lista numerada (links, botões, campos), clica, digita e escolhe opções. Enviar/comprar/
     confirmar/excluir e Enter em formulário pedem o seu "sim"; senha/cartão ela nunca digita; não usa chats de IA nem bancos.
   • Imagem pelo ChatGPT: a NOVA escreve o pedido, abre o ChatGPT no SEU navegador e cola o texto (sem enviar). Você aperta
     Enter e baixa a imagem; ela percebe o arquivo novo em Downloads e te mostra (e manda no Telegram, se você quiser).
     Quem usa o ChatGPT é você: a NOVA não envia nem pega a resposta de lá (os termos deles proíbem automação). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const espera = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- modo navegador ---------- */
  // a página volta como texto curto + itens numerados (economiza a IA e evita ela inventar seletores)
  // o que foi realmente lido nas páginas (texto inteiro), para conferir a resposta no fim — não vai para a IA
  window.__navEvid = window.__navEvid || [];
  const guardaEvid = r => { if (r && r.texto_inteiro) { window.__navEvid.push({ t: Date.now(), url: r.url, titulo: r.titulo, texto: r.texto_inteiro }); if (window.__navEvid.length > 12) window.__navEvid.shift(); delete r.texto_inteiro; } return r; };
  function resumo(r, extra = {}) {
    guardaEvid(r);
    if (!r || !r.elementos) return r;
    const linhas = r.elementos.filter(e => !e.fora_da_tela).slice(0, 45).map(e => `${e.n} ${e.tipo}: ${e.rotulo || '(sem nome)'}${e.valor ? ` [=${e.valor}]` : ''}${e.marcado != null ? (e.marcado ? ' [marcado]' : ' [desmarcado]') : ''}${e.opcoes ? ' {' + e.opcoes.join(' | ') + '}' : ''}`);
    const fora = r.elementos.filter(e => e.fora_da_tela).length;
    return { ...extra, url: r.url, titulo: r.titulo, texto_da_pagina: (r.texto || '').slice(0, 2000), itens_na_tela: linhas.join('\n'), mais_itens_rolando: fora || undefined,
      instrucao: 'Use os números dos itens (navegador_clicar n / navegador_digitar n). Para achar algo, navegador_procurar com palavras do pedido; para ver mais, navegador_rolar. Conte ao usuário em 1 frase o que está fazendo.' };
  }
  async function comConfirmacao(nome, a) {
    let r = await sysCall(nome, a || {});
    if (r && r.precisa_confirmar) {
      const ok = await askConfirm(`Posso ${r.acao}?`, `Posso ${r.acao}?`);
      if (!ok) return { feito: false, instrucao: 'Ele NÃO autorizou. Não tente de novo; pergunte o que ele prefere.' };
      r = await sysCall(nome, { ...(a || {}), confirmado: true });
    }
    return resumo(r);
  }
  LOCAL_TOOLS.navegador_abrir = async a => resumo(await sysCall('navegador_abrir', a || {}), { aberto: true });
  LOCAL_TOOLS.navegador_ler = async () => resumo(await sysCall('navegador_ler', {}));
  LOCAL_TOOLS.navegador_procurar = async a => { const r = guardaEvid(await sysCall('navegador_procurar', a || {})); return { ...r, instrucao: r.achou ? 'Responda SÓ com o que está escrito em trechos_com_as_palavras (não complete com o que você lembra) e diga a página (titulo).' : 'NÃO achou nesta página (so_parecidos NÃO responde a pergunta: não use). Não responda ainda, não invente, não use respostas anteriores e não proponha lembrete: clique no item de links_que_prometem ou itens_que_combinam que mais promete (navegador_clicar n) e procure de novo; só depois de 3 páginas sem achar diga que não encontrou no site.' }; };
  LOCAL_TOOLS.navegador_clicar = a => comConfirmacao('navegador_clicar', { n: a && a.n });
  LOCAL_TOOLS.navegador_digitar = a => comConfirmacao('navegador_digitar', { n: a && a.n, texto: a && a.texto, enter: !!(a && a.enter) });
  LOCAL_TOOLS.navegador_escolher = async a => resumo(await sysCall('navegador_escolher', a || {}));
  LOCAL_TOOLS.navegador_rolar = async a => resumo(await sysCall('navegador_rolar', a || {}));
  LOCAL_TOOLS.navegador_voltar = async () => resumo(await sysCall('navegador_voltar', {}));
  LOCAL_TOOLS.navegador_fechar = () => sysCall('navegador_fechar', {});

  // cada página lida pesa no limite grátis da IA: só a última fica inteira; as anteriores viram uma linha
  window.novaPodarContexto = contents => {
    let ultima = -1;
    contents.forEach((c, i) => { if (c.role === 'user' && (c.parts || []).some(p => p.functionResponse && /^navegador_/.test(p.functionResponse.name))) ultima = i; });
    contents.forEach((c, i) => {
      if (i === ultima || c.role !== 'user') return;
      c.parts = (c.parts || []).map(p => {
        if (!p.functionResponse || !/^navegador_/.test(p.functionResponse.name)) return p;
        const r = p.functionResponse.response || {};
        if (r.__podado) return p;
        return { functionResponse: { ...p.functionResponse, response: { __podado: true, resumo: `(página já vista: ${r.titulo || ''} ${r.url || ''}${r.trechos_com_as_palavras && r.trechos_com_as_palavras.length ? ' · achou: ' + r.trechos_com_as_palavras.slice(0, 2).join(' | ').slice(0, 300) : ''})` } } };
      });
    });
    return contents;
  };

  // confere a resposta final de uma tarefa no navegador contra o que foi lido de verdade nas páginas:
  // os números da resposta (horários, telefones, valores) aparecem num trecho lido? → cita a página; se não → avisa
  window.novaAnotarFonte = (contents, text) => {
    try {
      let ini = -1;
      contents.forEach((c, i) => { if (c.role === 'user' && (c.parts || []).some(p => p.text)) ini = i; });
      const ev = [], web = []; let usou = false;
      contents.slice(ini + 1).forEach(c => (c.parts || []).forEach(p => {
        const f = p.functionResponse; if (!f) return;
        const r = f.response || {};
        if (f.name === 'pesquisar_web') { const fs = (r.fontes || []).map(x => x && (x.uri || x.url || x)).filter(x => typeof x === 'string'); web.push({ url: fs[0] || '', titulo: 'pesquisa na internet', t: String(r.resposta || '') }); return; }
        if (!/^navegador_/.test(f.name)) return;
        usou = true; const t = [r.texto_da_pagina, r.resumo, ...(r.trechos_com_as_palavras || [])].filter(Boolean).join(' ');
        if (t) ev.push({ url: r.url, titulo: r.titulo, t });
      }));
      // páginas lidas nesta tarefa (texto inteiro, mesmo as que já saíram do contexto da IA)
      (window.__navEvid || []).filter(e => Date.now() - e.t < 15 * 60e3).forEach(e => ev.push({ url: e.url, titulo: e.titulo, t: e.texto }));
      window.__navEvid = [];
      if (!usou || !text) return text;
      // só conferimos o que importa: horários, telefones e valores (anos e números de edital não contam)
      const nums = t => { const s = String(t); const o = [];
        (s.match(/\b\d{1,2}\s*(?:h|hs|:)\s*\d{0,2}\b/gi) || []).forEach(x => { const m = x.match(/\d+/g); o.push('H' + (+m[0]) + ':' + (+(m[1] || 0))); });
        (s.match(/\(?\d{2}\)?[\s.-]?\d{4,5}[\s.-]?\d{4}\b|\b\d{4,5}-\d{4}\b/g) || []).forEach(x => o.push('T' + x.replace(/\D/g, '').slice(-8)));
        (s.match(/R\$\s*[\d.]+(?:,\d{2})?/g) || []).forEach(x => o.push('R' + x.replace(/\D/g, '')));
        return o; };
      const resp = [...new Set(nums(text))];
      let pergunta = ''; try { pergunta = (contents[ini].parts || []).map(p => p.text || '').join(' '); } catch (_) {}
      if (resp.length < 1) return /hor[aá]rio|expediente|funciona|telefone|contato|pre[cç]o|valor|quanto custa/i.test(pergunta) ? text + ' (Atenção: não encontrei essa informação nas páginas que abri.)' : text;
      let melhor = null, nota = 0;
      for (const e of ev) { const tem = new Set(nums(e.t)); const k = resp.filter(n => tem.has(n)).length; if (k > nota) { nota = k; melhor = e; } }
      if (melhor && nota >= Math.min(2, resp.length)) return /https?:\/\//.test(text) ? text : `${text} (Fonte: ${melhor.titulo || 'página'} — ${melhor.url})`;
      for (const e of web) { const tem = new Set(nums(e.t)); if (resp.filter(n => tem.has(n)).length >= Math.min(2, resp.length)) return `${text} (Atenção: isso veio de uma pesquisa na internet, não do site${e.url ? ' — ' + e.url : ''}; confira antes de usar.)`; }
      return text + ' (Atenção: não encontrei esses números nas páginas que abri agora; confira antes de usar.)';
    } catch (_) { return text; }
  };

  /* ---------- imagem pelo ChatGPT, com você enviando ---------- */
  LOCAL_TOOLS.imagem_chatgpt = async a => {
    const prompt = String((a && a.prompt) || '').trim();
    if (!prompt) throw new Error('Faltou o pedido da imagem.');
    await sysCall('copiar_para_area_de_transferencia', { texto: prompt });
    await sysCall('baixados_vigiar', { minutos: 30, tipo: 'imagem' });
    await sysCall('abrir_site', { url: 'https://chatgpt.com/' });
    // espera o ChatGPT abrir no navegador e cola na caixa de texto (sem Enter); se não der, o texto já está copiado
    let colado = false;
    for (let i = 0; i < 6 && !colado; i++) {
      await espera(1500);
      try { const alvo = await sysCall('escrever_no_programa', { so_ver: true }); if (/chatgpt/i.test(alvo.janela || '')) { await espera(1200); await sysCall('escrever_no_programa', { texto: prompt }); colado = true; } } catch (_) {}
    }
    push({ tipo: 'lembrete', id: 'gpt-img', texto: colado ? 'Colei o pedido no ChatGPT. Confira, aperte Enter e, quando a imagem sair, baixe: eu mostro aqui assim que chegar em Downloads.' : 'O pedido está copiado: no ChatGPT, clique na caixa, Ctrl+V e Enter. Quando a imagem sair, baixe: eu mostro aqui assim que chegar em Downloads.', quando: 'IMAGEM · CHATGPT', semAdiar: true });
    return { colado, copiado: true, vigiando_downloads_min: 30, instrucao: colado ? 'Diga em 1 frase: colei o pedido no ChatGPT; é só ele apertar Enter e baixar a imagem, que eu mostro quando chegar.' : 'Diga em 1 frase: abri o ChatGPT e copiei o pedido; é só colar (Ctrl+V), enviar e baixar a imagem, que eu mostro quando chegar.' };
  };

  // quando um arquivo chega em Downloads (vigia ligada pelo pedido acima)
  window.__novaArquivoBaixado = e => {
    window.__ultimoBaixado = { caminho: e.caminho, nome: e.nome, t: Date.now() };
    if (e.previa) push({ id: 'baixado-' + Date.now(), tipo: 'imagens', consulta: e.nome, fonte: 'sua pasta Downloads', imagens: [{ url: e.previa, titulo: e.nome, numero: 1 }] });
    addMsg('📥 ' + e.texto, 'sys');
    window.announce('Chegou a imagem. Quer que eu mande no Telegram?');
  };

  TOOL_DECLS.push(
    { name: 'imagem_chatgpt', description: 'Imagem pelo ChatGPT (plano grátis, com o usuário enviando): escreve um pedido de imagem bem detalhado, abre o ChatGPT no navegador dele, cola o texto (sem enviar) e mostra a imagem quando ele baixar. Use quando ele pedir imagem "pelo ChatGPT"/"no GPT". Para imagem rápida sem ChatGPT use criar_imagem.',
      parameters: { type: 'OBJECT', properties: { prompt: { type: 'STRING', description: 'Pedido completo em português: assunto, estilo, cores, enquadramento, proporção, texto na imagem se houver' } }, required: ['prompt'] } },
    { name: 'navegador_abrir', description: 'MODO NAVEGADOR: abre um site na janela de navegador da NOVA para FAZER uma tarefa nele (preencher, clicar, conferir, baixar). Devolve a página e os itens numerados. Para só abrir um site para o usuário ver, use abrir_site.', parameters: { type: 'OBJECT', properties: { url: { type: 'STRING' } }, required: ['url'] } },
    { name: 'navegador_ler', description: 'MODO NAVEGADOR: lê de novo a página atual (texto e itens numerados).', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'navegador_procurar', description: 'MODO NAVEGADOR: procura palavras na página INTEIRA (texto e todos os links, até os fora da tela). Use primeiro para achar algo: ex. "horário atendimento expediente", "contato telefone".', parameters: { type: 'OBJECT', properties: { termos: { type: 'STRING' } }, required: ['termos'] } },
    { name: 'navegador_clicar', description: 'MODO NAVEGADOR: clica no item de número n. Enviar/comprar/confirmar/excluir pedem confirmação do usuário (automático).', parameters: { type: 'OBJECT', properties: { n: { type: 'INTEGER' } }, required: ['n'] } },
    { name: 'navegador_digitar', description: 'MODO NAVEGADOR: escreve no campo n (substitui o que tinha). enter=true envia (pede confirmação em formulário). NUNCA senha/cartão: esses o usuário digita.', parameters: { type: 'OBJECT', properties: { n: { type: 'INTEGER' }, texto: { type: 'STRING' }, enter: { type: 'BOOLEAN' } }, required: ['n', 'texto'] } },
    { name: 'navegador_escolher', description: 'MODO NAVEGADOR: escolhe uma opção numa lista (select) n.', parameters: { type: 'OBJECT', properties: { n: { type: 'INTEGER' }, opcao: { type: 'STRING' } }, required: ['n', 'opcao'] } },
    { name: 'navegador_rolar', description: 'MODO NAVEGADOR: rola a página (baixo/cima) para ver mais itens.', parameters: { type: 'OBJECT', properties: { direcao: { type: 'STRING', enum: ['baixo', 'cima'] } } } },
    { name: 'navegador_voltar', description: 'MODO NAVEGADOR: volta para a página anterior.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'navegador_fechar', description: 'MODO NAVEGADOR: fecha a janela do navegador da NOVA.', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { imagem_chatgpt: 'Preparando o pedido no ChatGPT', navegador_abrir: 'Abrindo no navegador', navegador_ler: 'Lendo a página', navegador_procurar: 'Procurando na página', navegador_clicar: 'Clicando', navegador_digitar: 'Digitando', navegador_escolher: 'Escolhendo', navegador_rolar: 'Rolando a página', navegador_voltar: 'Voltando', navegador_fechar: 'Fechando o navegador' });

  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function (...a) {
      let s = _b.apply(this, a);
      s += '\nMODO NAVEGADOR: "entra no site X e vê/confere/pesquisa/preenche…" → navegador_abrir (NÃO use abrir_site + ver_tela para isso: abrir_site só abre para o usuário olhar). Seja persistente como uma pessoa navegando: 1) navegador_procurar com palavras do pedido (e sinônimos: horário/expediente/funcionamento; contato/telefone/fale conosco); 2) clique no link que mais promete (Contato, Fale Conosco, Atendimento, Serviços, Ouvidoria, Secretarias, Endereços) e procure de novo; 3) use a busca do próprio site se houver. Tente pelo menos 3 páginas do site antes de desistir (não pare para sugerir lembrete ou "próximo passo"; trechos que só têm uma das palavras, como \'atendimento\' num edital, não são a resposta), e só use pesquisar_web se o site não tiver mesmo. Na resposta, diga de qual página tirou a informação. Para FAZER algo num site (preencher, clicar, conferir um pedido, baixar um boleto do seu sistema) use navegador_abrir e siga pelos números dos itens, um passo por vez, relendo a página quando precisar. Fale em 1 frase o que está fazendo. Senhas, cartão e códigos o usuário digita (peça para ele digitar na janela). Não use em chats de IA nem bancos.' +
        ' IMAGEM PELO CHATGPT: quando ele pedir imagem "pelo ChatGPT/GPT", use imagem_chatgpt com um pedido bem detalhado (ele envia; você mostra quando ele baixar).';
      const b = window.__ultimoBaixado;
      if (b && Date.now() - b.t < 30 * 60000) s += ` Último arquivo que chegou em Downloads: ${b.caminho} (para mandar no celular use telegram_enviar_arquivo com esse caminho).`;
      return s;
    };
  }
})();
