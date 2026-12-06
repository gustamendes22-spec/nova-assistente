/* NOVA — acompanhamento de preços (ver src/precos.js). Só lê páginas públicas; nunca compra. Todo preço tem fonte e hora. */
(function () {
  const P = window.novaPessoal; if (!P) return;
  const { O, S, N, B, I, push, brl } = P;
  const hora = q => { try { return new Date(q).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  LOCAL_TOOLS.precos_listar = async a => {
    const r = await sysCall('precos_listar', a || {});
    push({ tipo: 'lista', id: 'precos', icone: '◈', rotulo: '◈ PREÇOS', titulo: r.total ? `${r.total} produto(s) acompanhado(s)` : 'Nenhum produto acompanhado', sub: r.automatico ? `confere a cada ${r.intervalo_horas} h` : 'conferência automática desligada',
      itens: r.produtos.slice(0, 14).map(p => ({ n: p.disponivel === false ? '✗' : (p.preco_desejado && p.preco_atual && p.preco_atual <= p.preco_desejado ? '▼' : '·'), titulo: p.nome + ' — ' + (p.preco_atual ? brl(p.preco_atual) : 'sem preço'), sub: (p.precisa_manual ? 'informe o preço na mão · ' : '') + (p.consultado_em ? 'consultado ' + hora(p.consultado_em) : 'nunca consultado') + (p.preco_desejado ? ' · meta ' + brl(p.preco_desejado) : '') })) });
    return { ...r, instrucao: 'A lista está na tela. Resuma em 1-2 frases. Nunca invente preço: use só os valores acima e cite a hora da consulta.' };
  };
  const prod = S('nome do produto ou id');
  P.registrar([
    { name: 'preco_acompanhar', description: 'PREÇOS: passa a acompanhar o preço de um produto ("avise quando esse fone baixar de 300"). Com link, a NOVA consulta a página pública (ou a API do Mercado Livre); sem link ou se a loja bloquear, você informa o preço na mão. Nunca compra.', parameters: O({ nome: S(), url: S('link da loja'), preco_desejado: N('avisar quando chegar nesse valor'), preco_atual: N('se o usuário já disse o preço de hoje'), loja: S() }) },
    { name: 'preco_conferir', description: 'PREÇOS: consulta agora o preço de um produto acompanhado (ou de todos). Mostra queda, alta, menor preço e volta ao estoque.', parameters: O({ produto: prod }) },
    { name: 'preco_atualizar_manual', description: 'PREÇOS: registra um preço que o usuário viu na loja ("o preço do fone agora é 289"). Fica marcado como informado por ele.', parameters: O({ produto: prod, preco: N(), disponivel: B('em estoque?'), fonte: S('onde viu') }, ['produto', 'preco']) },
    { name: 'precos_listar', description: 'PREÇOS: lista os produtos acompanhados com preço atual, fonte e hora da consulta.', parameters: O({ texto: S() }) },
    { name: 'preco_historico', description: 'PREÇOS: histórico de preços de um produto (menor, maior, média e cada leitura com fonte e data).', parameters: O({ produto: prod, quantidade: I() }, ['produto']) },
    { name: 'preco_configurar', description: 'PREÇOS: muda a meta de preço, pausa/retoma um produto, troca o link, ou ajusta a conferência automática (automatico, intervalo_horas, queda_percentual).', parameters: O({ produto: prod, preco_desejado: N(), ativo: B('false = pausar'), url: S(), novo_nome: S(), automatico: B(), intervalo_horas: N(), queda_percentual: N(), alta_percentual: N() }) },
    { name: 'preco_apagar', description: 'PREÇOS: para de acompanhar e apaga o histórico de um produto. Sem confirmado=true só pede confirmação.', parameters: O({ produto: prod, confirmado: B('true só depois do usuário confirmar') }, ['produto']) },
  ], { preco_acompanhar: 'Acompanhando preço', preco_conferir: 'Conferindo preço', preco_atualizar_manual: 'Registrando preço', precos_listar: 'Vendo preços', preco_historico: 'Vendo histórico de preço', preco_configurar: 'Ajustando preços', preco_apagar: 'Apagando acompanhamento' },
  ['preco_acompanhar', 'preco_conferir', 'preco_atualizar_manual', 'preco_historico', 'preco_configurar', 'preco_apagar']);
})();
