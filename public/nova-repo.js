/* NOVA — analisar um repositório SÓ LENDO e explicar em detalhes.
   "analisa o repositório github.com/fulano/projeto", "me explica o que é a pasta X".
   Lê pelo servidor (repositorio_ler: GitHub pela API pública, ou pasta do PC), a IA escreve um relatório completo,
   que aparece num painel grande na tela; a NOVA fala só um resumo. Nada é baixado, alterado ou executado. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);

  const SYS = `Você é um engenheiro de software sênior explicando um repositório para o dono do computador, em português do Brasil, de forma clara para alguém que não é especialista, mas sem esconder detalhes técnicos importantes.
Use SOMENTE os dados fornecidos (descrição, arquivos lidos, estrutura, commits). Quando algo não estiver nos dados, diga que não deu para confirmar; não invente.
Responda EXATAMENTE neste formato:
RESUMO: <2 a 3 frases curtas, para serem FALADAS em voz alta, sem markdown: o que é e para que serve>
---
## O que é
## Para que serve e quem usaria
## Como funciona (arquitetura)
## Tecnologias usadas
## Estrutura de pastas
## Arquivos principais
(o papel de cada um, em lista)
## Como rodar / instalar
## Estado do projeto
(atividade recente pelos commits, maturidade, testes, documentação)
## Pontos de atenção
(segurança, segredos expostos, dependências, bugs prováveis, dívidas técnicas — só o que dá para ver nos dados)
## Sugestões de melhoria
Use listas curtas e negrito com moderação. Seja detalhado, mas objetivo.`;

  function compacto(d, max) {
    const c = JSON.parse(JSON.stringify(d));
    let n = 0;
    c.arquivos_lidos = (c.arquivos_lidos || []).map(a => { const lim = Math.max(600, Math.floor(max / Math.max(1, (d.arquivos_lidos || []).length))); const t = String(a.conteudo || '').slice(0, lim); n += t.length; return { caminho: a.caminho, conteudo: t }; });
    if (c.estrutura) c.estrutura.amostra = (c.estrutura.amostra || []).slice(0, 60);
    return c;
  }
  async function escrever(dossie) {
    const pedido = d => [{ role: 'user', parts: [{ text: 'Explique este repositório. Dados coletados (somente leitura):\n' + JSON.stringify(d) }] }];
    const texto = parts => ((parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('') || '').trim();
    // 1) Gemini (aguenta o dossiê inteiro); 2) qualquer IA disponível com o dossiê reduzido (o Groq tem limite menor)
    try { if (typeof geminiWithFallback === 'function' && cfg.key) { const t = texto(await geminiWithFallback(SYS, pedido(dossie), false)); if (t.length > 200) return t; } } catch (_) {}
    if (window.novaInternal) { const t = texto(await window.novaInternal(SYS, pedido(compacto(dossie, 14000)))); if (t.length > 200) return t; }
    throw new Error('Nenhuma IA respondeu agora (sem chave ou sem cota).');
  }

  LOCAL_TOOLS.analisar_repositorio = async a => {
    const alvo = a.url || a.pasta;
    if (!alvo) throw new Error('Qual repositório? Me passe o link do GitHub (ou usuario/projeto) ou a pasta.');
    const id = 'rel' + Date.now();
    const nomeCurto = String(alvo).replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/, '').replace(/\/$/, '');
    push({ tipo: 'relatorio', id, titulo: nomeCurto, carregando: true, sub: 'lendo o repositório (somente leitura)…' });
    let dossie;
    try { dossie = await sysCall('repositorio_ler', a.url ? { url: a.url } : { pasta: a.pasta }); }
    catch (e) { push({ tipo: 'relatorio', id, estado: 'fechar' }); throw e; }
    push({ tipo: 'relatorio', id, titulo: dossie.repositorio || nomeCurto, carregando: true, sub: `${dossie.estrutura ? dossie.estrutura.total_arquivos + ' arquivos · ' : ''}${(dossie.arquivos_lidos || []).length} lidos · escrevendo a análise…` });
    let txt;
    try { txt = await escrever(dossie); }
    catch (e) {
      push({ tipo: 'relatorio', id, estado: 'fechar' });
      // sem IA para escrever: devolve os dados para a própria conversa explicar
      return { aviso: e.message, dados: compacto(dossie, 8000), instrucao: 'Explique o repositório com base nesses dados, sem inventar.' };
    }
    const m = txt.match(/^\s*RESUMO:\s*([\s\S]*?)\n\s*-{3,}\s*\n([\s\S]*)$/i);
    const resumo = (m ? m[1] : txt.split('\n').find(l => l.trim() && !l.startsWith('#')) || '').replace(/[*_#`]/g, '').trim();
    const relatorio = (m ? m[2] : txt).trim();
    const sub = [dossie.origem === 'github' ? 'GitHub' : 'Pasta do PC', (dossie.linguagens || []).slice(0, 3).join(' · '), dossie.estrelas != null ? `★ ${dossie.estrelas}` : '', dossie.atualizado ? 'último envio ' + new Date(dossie.atualizado).toLocaleDateString('pt-BR') : ''].filter(Boolean).join('  ·  ');
    push({ tipo: 'relatorio', id, titulo: dossie.repositorio || nomeCurto, sub, texto: relatorio, link: dossie.link || '' });
    window.__ultimoRelatorio = { repositorio: dossie.repositorio || dossie.pasta, texto: relatorio, ts: Date.now() };
    return {
      repositorio: dossie.repositorio || dossie.pasta, resumo, relatorio_na_tela: true, aviso: dossie.aviso,
      relatorio: relatorio.slice(0, 6000),
      instrucao: 'O relatório completo já está aberto na tela. Fale só o resumo (2 a 3 frases) e diga que os detalhes estão na tela; ofereça salvar o relatório num arquivo (escrever_arquivo_texto, pede autorização) ou aprofundar algum ponto. Não leia o relatório inteiro em voz alta.'
    };
  };
  TOOL_DECLS.push({ name: 'analisar_repositorio', description: 'Analisa um repositório de código SOMENTE LENDO (não baixa, não altera, não executa nada) e mostra na tela um relatório detalhado: o que é, para que serve, arquitetura, tecnologias, arquivos principais, como rodar, estado e pontos de atenção. Use quando o usuário pedir para analisar, explicar ou dizer o que é um repositório/projeto (link do GitHub, "usuario/projeto" ou pasta do PC).', parameters: { type: 'OBJECT', properties: { url: { type: 'STRING', description: 'Link do GitHub ou "usuario/projeto"' }, pasta: { type: 'STRING', description: 'Pasta do projeto no computador (se não for link)' } } } });
  ACTION_LABEL.analisar_repositorio = 'Analisando repositório';

  // fechar o painel por voz ("fecha o relatório")
  LOCAL_TOOLS.fechar_relatorio = async () => { await push({ tipo: 'relatorio_fechar' }); return { ok: true }; };
  TOOL_DECLS.push({ name: 'fechar_relatorio', description: 'Fecha o painel de relatório/análise que está na tela.', parameters: { type: 'OBJECT', properties: {} } });
  ACTION_LABEL.fechar_relatorio = 'Fechando relatório';

  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function () {
      return _b.apply(this, arguments) + '\nREPOSITÓRIOS: para analisar/explicar um repositório ou projeto (link do GitHub, "usuario/projeto" ou pasta), chame analisar_repositorio — ele só lê, não precisa baixar nem pedir autorização. Não use git_clonar para só analisar.';
    };
  }
})();
