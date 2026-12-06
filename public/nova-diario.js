/* NOVA — diário inteligente (ver src/diario.js). As anotações ficam só no PC; o que a IA lê para responder passa pelo provedor dela,
   então a NOVA só consulta o diário quando você pede, e avisa disso na primeira consulta de cada conversa. */
(function () {
  const P = window.novaPessoal; if (!P) return;
  const { O, S, B, I, push, br } = P;
  let avisou = false;
  const avisoIA = () => { if (avisou) return ''; avisou = true; return ' Avise em uma frase, só desta vez, que as anotações lidas passam pela IA para responder.'; };
  LOCAL_TOOLS.diario_buscar = async a => { const r = await sysCall('diario_buscar', a || {}); return { ...r, instrucao: 'Responda só com o que está nas anotações; se não achou, diga que não achou. Não interprete sentimentos nem faça diagnóstico.' + avisoIA() }; };
  LOCAL_TOOLS.diario_linha_do_tempo = async a => {
    const r = await sysCall('diario_linha_do_tempo', a || {});
    const itens = r.dias.flatMap(d => d.itens.map(i => ({ n: br(d.data).slice(0, 5), titulo: (i.favorito ? '★ ' : '') + i.titulo, sub: `${i.hora} · ${i.categoria}` })));
    push({ tipo: 'lista', id: 'diario-tempo', icone: '📓', rotulo: '◈ DIÁRIO', titulo: r.total ? `${r.total} anotação(ões)` : 'Nenhuma anotação nesse período', sub: 'linha do tempo', itens: itens.slice(-16), duracao: 2 * 60000 });
    return { ...r, instrucao: 'A linha do tempo está na tela. Diga em 1 frase quantas anotações há.' };
  };
  LOCAL_TOOLS.diario_resumo = async a => {
    const r = await sysCall('diario_resumo', a || {});
    const L = (t, l) => l.length ? `\n\n## ${t}\n` + l.map(x => '- ' + x).join('\n') : '';
    const md = `**${r.total}** anotação(ões) de ${br(r.de)} a ${br(r.ate)}` + L('Categorias', Object.entries(r.por_categoria).map(([k, v]) => `${k}: ${v}`)) + L('Ideias', r.ideias.map(x => x.titulo)) + L('Objetivos', r.objetivos.map(x => x.titulo)) +
      L('Projetos', r.projetos) + L('Decisões', r.decisoes.map(x => `${br(x.data).slice(0, 5)} — ${x.trecho}`)) + L('Pendências citadas', r.pendencias.map(x => `${br(x.data).slice(0, 5)} — ${x.trecho}`)) + `\n\n_${r.origem}_`;
    push({ tipo: 'relatorio', id: 'diario-resumo', icone: '📓', rotulo: '◈ DIÁRIO', titulo: 'Resumo ' + ({ dia: 'do dia', semana: 'da semana', mes: 'do mês' }[r.periodo] || ''), sub: `${br(r.de)} a ${br(r.ate)}`, texto: md });
    return { ...r, instrucao: r.textos ? 'O usuário pediu resumo por IA: resuma só o que está nos textos, sem diagnóstico nem inferência sobre emoções ou saúde, e diga que usou a IA.' : 'O resumo (feito por regras locais) está na tela. Diga em 1-2 frases o principal. Se o usuário quiser um resumo mais elaborado por IA, pergunte antes (isso envia os textos ao provedor da IA).' };
  };
  const simples = ['diario_anotar', 'diario_editar', 'diario_excluir', 'diario_favoritar', 'diario_categoria_criar', 'diario_categorias', 'diario_exportar', 'diario_para_memoria'];
  const per = S('hoje, ontem, semana, semana_passada, mes, mes_passado ou AAAA-MM-DD');
  P.registrar([
    { name: 'diario_anotar', description: 'DIÁRIO: grava uma anotação ("anote no meu diário…", "registre uma ideia…"). Categorias: Pessoal, Trabalho, Ideias, Projetos, Estudos, Conquistas, Objetivos, Observações (ou criadas). Ideia → categoria Ideias. Não vira memória da NOVA sozinha.',
      parameters: O({ texto: S('o que anotar, nas palavras do usuário'), titulo: S(), categoria: S(), etiquetas: { type: 'ARRAY', items: { type: 'STRING' } }, data: S('AAAA-MM-DD, se for de outro dia'), anexos: { type: 'ARRAY', items: { type: 'STRING' }, description: 'caminhos de imagens/documentos' }, favorito: B() }, ['texto']) },
    { name: 'diario_buscar', description: 'DIÁRIO: procura anotações ("o que anotei ontem?", "minhas anotações sobre o GSM", "quais objetivos registrei neste mês?"). Use só quando o usuário pedir. Devolve prévias; completo=true só se precisar do texto inteiro.',
      parameters: O({ texto: S(), periodo: per, de: S(), ate: S(), categoria: S(), etiqueta: S(), favorito: B(), limite: I(), completo: B() }) },
    { name: 'diario_linha_do_tempo', description: 'DIÁRIO: linha do tempo de um período, só com títulos ("mostre meu diário de ontem", "o que escrevi esta semana?").', parameters: O({ periodo: per, de: S(), ate: S(), categoria: S() }) },
    { name: 'diario_resumo', description: 'DIÁRIO: resumo do dia, da semana ou do mês por regras locais (ideias, objetivos, projetos, decisões, pendências). enviar_para_ia=true SÓ se o usuário pedir um resumo feito por IA (envia os textos ao provedor).', parameters: O({ periodo: S('dia, semana ou mes'), data: S('AAAA-MM-DD de referência'), enviar_para_ia: B() }) },
    { name: 'diario_editar', description: 'DIÁRIO: altera uma anotação (id).', parameters: O({ id: S(), texto: S(), titulo: S(), categoria: S(), etiquetas: { type: 'ARRAY', items: { type: 'STRING' } }, favorito: B() }, ['id']) },
    { name: 'diario_excluir', description: 'DIÁRIO: apaga anotações de vez. Sem confirmado=true ela só pede confirmação.', parameters: O({ ids: { type: 'ARRAY', items: { type: 'STRING' } }, confirmado: B('true só depois do usuário confirmar') }, ['ids']) },
    { name: 'diario_favoritar', description: 'DIÁRIO: marca ou desmarca uma anotação como favorita.', parameters: O({ id: S(), favorito: B() }, ['id']) },
    { name: 'diario_categoria_criar', description: 'DIÁRIO: cria uma categoria personalizada.', parameters: O({ nome: S() }, ['nome']) },
    { name: 'diario_categorias', description: 'DIÁRIO: lista as categorias e quantas anotações cada uma tem.', parameters: O() },
    { name: 'diario_exportar', description: 'DIÁRIO: exporta anotações (md ou json) para Documentos\\NOVA Diário, sem sobrescrever.', parameters: O({ formato: S('md ou json'), periodo: per, de: S(), ate: S(), categoria: S() }) },
    { name: 'diario_para_memoria', description: 'DIÁRIO: copia UMA anotação para a memória da NOVA, só se o usuário pedir ("guarde isso na memória").', parameters: O({ id: S(), categoria: S() }, ['id']) },
  ], { diario_anotar: 'Anotando no diário', diario_buscar: 'Procurando no diário', diario_linha_do_tempo: 'Montando linha do tempo', diario_resumo: 'Resumindo o diário', diario_editar: 'Editando anotação', diario_excluir: 'Apagando anotações',
    diario_favoritar: 'Favoritando', diario_categoria_criar: 'Criando categoria', diario_categorias: 'Vendo categorias', diario_exportar: 'Exportando o diário', diario_para_memoria: 'Passando para a memória' }, simples);
})();
