/* NOVA — controle de garantias (ver src/garantias.js). O prazo guardado é o informado por você ou pelo vendedor;
   direitos previstos em lei não são calculados aqui. */
(function () {
  const P = window.novaPessoal; if (!P) return;
  const { O, S, N, I, B, push, br, brl } = P;
  const COR = { ativa: '✓', vencendo: '!', expirada: '✗', sem_prazo: '?' };
  LOCAL_TOOLS.garantias_painel = async a => {
    const r = await sysCall('garantias_painel', a || {});
    const linha = p => ({ n: COR[p.situacao] || '·', titulo: p.nome + (p.em_manutencao ? ' · 🔧 na assistência' : ''), sub: p.garantia_fim ? `até ${br(p.garantia_fim)}${p.dias_restantes >= 0 ? ` (faltam ${p.dias_restantes} d)` : ' (expirada)'}` : 'sem prazo informado' });
    const itens = [...r.vencendo.map(linha), ...r.expiradas.map(linha), ...r.em_manutencao.filter(p => !r.vencendo.some(v => v.id === p.id) && !r.expiradas.some(v => v.id === p.id)).map(linha)];
    push({ tipo: 'lista', id: 'garantias', icone: '🛡', rotulo: '◈ GARANTIAS', titulo: r.total_produtos ? `${r.ativas} ativa(s) · ${r.expiradas.length} expirada(s)` : 'Nenhum produto cadastrado',
      sub: `${r.total_produtos} produto(s) · ${brl(r.valor_total)} em valor${r.vencendo.length ? ` · ${r.vencendo.length} vencendo em ${r.janela_dias} d` : ''}`, itens: itens.slice(0, 14) });
    return { ...r, instrucao: 'O painel está na tela. Diga em 1-2 frases o que vence primeiro e se há produto na assistência. Os prazos são os informados por você ou pelo vendedor; direitos legais precisam de verificação fora da NOVA.' };
  };
  LOCAL_TOOLS.garantia_cadastrar = async a => {
    const r = await sysCall('garantia_cadastrar', a || {});
    return r.salvo === false ? { ...r, instrucao: r.duplicado ? 'Avise que já existe.' : 'Pergunte ao usuário o que falta (não invente datas nem prazos).' } : { ...r, instrucao: 'Confirme em 1-2 frases: produto, data final da garantia e quantos lembretes foram criados. Diga de quem é o prazo (você ou vendedor).' };
  };
  const obrig = ['garantia_atualizar', 'garantia_apagar', 'garantia_config', 'garantia_ver', 'garantia_buscar', 'garantia_documento_associar', 'garantia_nota_buscar', 'garantia_manutencao_registrar', 'garantia_manutencao_atualizar', 'garantia_manutencao_ver'];
  const prod = S('nome do produto ou id');
  P.registrar([
    { name: 'garantia_cadastrar', description: 'GARANTIAS: cadastra um produto comprado e a garantia ("cadastre meu notebook"). Precisa de data da compra e do prazo (meses ou data final); se faltar, pergunte — não invente. fonte_prazo: quem informou o prazo (vendedor ou usuario). Cria lembretes 30/15/7/1 dias antes.',
      parameters: O({ nome: S(), categoria: S(), marca: S(), modelo: S(), serie: S('número de série'), data_compra: S('AAAA-MM-DD'), valor: N('valor pago'), loja: S(), garantia_meses: I(), garantia_fim: S('AAAA-MM-DD, se souber a data final'), fonte_prazo: S('vendedor ou usuario'), endereco_suporte: S(), observacoes: S(), lembrete_dias: { type: 'ARRAY', items: { type: 'INTEGER' }, description: 'dias antes do fim para avisar; padrão 30,15,7,1' }, salvar_incompleto: B('só se o usuário pedir para guardar sem data/prazo'), origem: S('use "compras" quando vier de uma compra') }, ['nome']) },
    { name: 'garantia_atualizar', description: 'GARANTIAS: muda dados de um produto cadastrado (prazo, valor, loja, lembretes). Refaz os lembretes se o prazo mudar.', parameters: O({ produto: prod, nome: S(), categoria: S(), marca: S(), modelo: S(), serie: S(), data_compra: S(), valor: N(), loja: S(), garantia_meses: I(), garantia_fim: S(), fonte_prazo: S(), endereco_suporte: S(), observacoes: S(), lembrete_dias: { type: 'ARRAY', items: { type: 'INTEGER' } } }, ['produto']) },
    { name: 'garantia_apagar', description: 'GARANTIAS: apaga o cadastro de um produto. Sem confirmado=true ela só pede confirmação; os arquivos guardados em Papéis continuam.', parameters: O({ produto: prod, confirmado: B('true só depois do usuário confirmar') }, ['produto']) },
    { name: 'garantia_config', description: 'GARANTIAS: define quantos dias antes avisar nos próximos cadastros (padrão 30, 15, 7 e 1).', parameters: O({ lembrete_dias: { type: 'ARRAY', items: { type: 'INTEGER' } } }) },
    { name: 'garantia_ver', description: 'GARANTIAS: detalhes e situação de um produto ("quando termina a garantia da minha televisão?").', parameters: O({ produto: prod }, ['produto']) },
    { name: 'garantia_buscar', description: 'GARANTIAS: procura produtos cadastrados por nome, marca, modelo, série, loja ou categoria.', parameters: O({ texto: S() }) },
    { name: 'garantias_painel', description: 'GARANTIAS: painel — produtos, garantias ativas, vencendo, expiradas, na assistência e valor total ("quais garantias estão vencendo?").', parameters: O({ dias: I('janela para "vencendo"; padrão 30') }) },
    { name: 'garantia_documento_associar', description: 'GARANTIAS: guarda uma CÓPIA da nota fiscal ou comprovante nos Papéis e liga ao produto (não sobrescreve nem move o original).', parameters: O({ produto: prod, caminho: S('caminho do arquivo'), tipo: S('Nota fiscal, Comprovante, Termo de garantia…') }, ['produto', 'caminho']) },
    { name: 'garantia_nota_buscar', description: 'GARANTIAS: acha a nota fiscal e os comprovantes de um produto ("procure a nota fiscal do meu celular").', parameters: O({ produto: prod }, ['produto']) },
    { name: 'garantia_manutencao_registrar', description: 'GARANTIAS: registra defeito/manutenção de um produto ("meu notebook apresentou defeito"): descrição, data do problema, assistência, envio e situação (aberto, enviado, em_reparo, concluido, negado).', parameters: O({ produto: prod, descricao: S(), data_problema: S('AAAA-MM-DD'), assistencia: S(), data_envio: S(), situacao: S(), arquivos: { type: 'ARRAY', items: { type: 'STRING' }, description: 'caminhos de comprovantes' } }, ['produto', 'descricao']) },
    { name: 'garantia_manutencao_atualizar', description: 'GARANTIAS: atualiza a situação de um reparo (enviado, em_reparo, concluido…).', parameters: O({ produto: prod, manutencao_id: S('vazio = o último'), situacao: S(), data_envio: S(), assistencia: S(), descricao: S(), arquivos: { type: 'ARRAY', items: { type: 'STRING' } } }, ['produto']) },
    { name: 'garantia_manutencao_ver', description: 'GARANTIAS: histórico de manutenção de um produto ("mostre o histórico do computador").', parameters: O({ produto: prod }, ['produto']) },
  ], { garantia_cadastrar: 'Cadastrando garantia', garantia_atualizar: 'Atualizando garantia', garantia_apagar: 'Apagando garantia', garantia_config: 'Ajustando avisos', garantia_ver: 'Vendo garantia', garantia_buscar: 'Procurando produto', garantias_painel: 'Montando painel de garantias',
    garantia_documento_associar: 'Guardando nota fiscal', garantia_nota_buscar: 'Procurando nota fiscal', garantia_manutencao_registrar: 'Registrando defeito', garantia_manutencao_atualizar: 'Atualizando reparo', garantia_manutencao_ver: 'Vendo manutenção' }, obrig);
})();
