(function () {
  function calcular({ preco, custo, unidades, fixo, desconto, variacoes }) {
    if (![preco, custo, unidades, fixo, desconto].every(Number.isFinite) ||
        preco <= 0 || custo < 0 || !Number.isSafeInteger(unidades) || unidades < 0 ||
        fixo < 0 || desconto < 0 || desconto >= 100) throw new Error('Confira preço, custos, quantidade e desconto de 0 a 99,99%.');
    if (!Array.isArray(variacoes) || variacoes.length !== 3 ||
        variacoes.some(v => !Number.isFinite(v) || v < -100 || v > 10000) ||
        variacoes.some((v, i) => i > 0 && v < variacoes[i - 1])) {
      throw new Error('Informe três variações de volume em ordem crescente (mínimo −100%).');
    }
    const arredondar = n => Math.round((n + Number.EPSILON) * 100) / 100;
    const novoPreco = arredondar(preco * (1 - desconto / 100));
    const resumo = (valor, volume) => {
      const receita = arredondar(valor * volume);
      const contribuicao = arredondar(valor - custo);
      return {
        volume, receita, contribuicao,
        margem: valor > 0 ? contribuicao / valor * 100 : null,
        resultado: arredondar(receita - arredondar(custo * volume) - fixo),
        equilibrio: contribuicao > 0 ? Math.ceil(fixo / contribuicao - 1e-9) : contribuicao === 0 && fixo === 0 ? 0 : null
      };
    };
    const atual = resumo(preco, unidades);
    const mesmoVolume = resumo(novoPreco, unidades);
    const contribuicao = mesmoVolume.contribuicao;
    const meta = contribuicao > 0 ? Math.max(0, Math.ceil((atual.resultado + fixo) / contribuicao - 1e-9)) :
      -fixo >= atual.resultado ? 0 : null;
    return {
      novoPreco, atual, mesmoVolume, meta,
      unidadesExtras: meta === null ? null : Math.max(0, meta - unidades),
      faturamentoMeta: meta === null ? null : arredondar(meta * novoPreco),
      cenarios: variacoes.map(v => resumo(novoPreco, Math.round(unidades * (1 + v / 100))))
    };
  }
  if (typeof module === 'object') module.exports = calcular;
  else window.novaCalcularCenarios = calcular;
})();
