/* NOVA — finanças por conversa, hábitos com lembrete e agenda do Google (iCal secreto, só leitura). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const H = (window.__novaCmdHandlers ||= {});
  const brl = v => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const MES = m => { const [a, b] = m.split('-'); return new Date(+a, +b - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };

  /* ---------------- finanças ---------------- */
  LOCAL_TOOLS.financa_lancar = async a => {
    const r = await sysCall('financa_lancar', a || {});
    const l = r.lancado;
    push({ tipo: 'lembrete', id: 'fin-' + l.id, quando: 'FINANÇAS · ' + l.categoria.toUpperCase(), texto: `${l.tipo === 'entrada' ? '＋' : '－'} ${l.valor_txt} · ${l.descricao || l.categoria}${l.tipo === 'gasto' ? ` (no mês: ${r.na_categoria_no_mes} em ${l.categoria}; ${r.total_gasto_no_mes} no total)` : ''}`,
      semAdiar: true, acoes: [{ rotulo: '↶ Desfazer', cmd: 'financa_desfazer', dados: { id: l.id } }] });
    return { ...r, instrucao: 'Confirme em 1 frase curta (valor, categoria, total do mês na categoria). O cartão na tela tem "Desfazer".' };
  };
  async function mostrarResumo(a) {
    const r = await sysCall('financa_resumo', a || {});
    const max = Math.max(1, ...r.por_categoria.map(c => c.valor));
    const barra = v => '█'.repeat(Math.max(1, Math.round(14 * v / max)));
    const dif = r.mes_anterior_gastos ? Math.round(100 * (r.total_gastos - r.mes_anterior_gastos) / r.mes_anterior_gastos) : null;
    const md = `**Gastos:** ${brl(r.total_gastos)}${r.total_entradas ? ` · **Entradas:** ${brl(r.total_entradas)} · **Saldo:** ${brl(r.saldo)}` : ''}` +
      (dif != null ? `\n\n${dif > 0 ? '▲' : '▼'} ${Math.abs(dif)}% em relação ao mês anterior (${brl(r.mes_anterior_gastos)})` : '') +
      (r.por_categoria.length ? '\n\n## Por categoria\n' + r.por_categoria.map(c => `- **${c.categoria}** — ${brl(c.valor)} (${c.pct}%)  \`${barra(c.valor)}\``).join('\n') : '\n\nNenhum gasto anotado nesse mês.') +
      (r.maiores.length ? '\n\n## Maiores gastos\n' + r.maiores.map(x => `- ${x.data.slice(8, 10)}/${x.data.slice(5, 7)} · ${x.descricao || x.categoria} — ${brl(x.valor)}`).join('\n') : '');
    push({ tipo: 'relatorio', id: 'financas', icone: '💰', rotulo: '◈ FINANÇAS', titulo: 'Resumo de ' + MES(r.mes), sub: `${r.lancamentos} lançamento(s)${a && a.categoria ? ' · ' + a.categoria : ''}`, texto: md });
    return r;
  }
  LOCAL_TOOLS.financa_resumo = async a => ({ ...(await mostrarResumo(a)), instrucao: 'O resumo está na tela. Diga em 1-2 frases o principal (total e a maior categoria).' });
  LOCAL_TOOLS.financa_apagar = a => sysCall('financa_apagar', a || {});
  LOCAL_TOOLS.financa_listar = a => sysCall('financa_listar', a || {});
  H.financa_desfazer = d => sysCall('financa_apagar', { id: d && d.id }).then(r => addMsg(`↶ Desfeito: ${r.apagado.descricao || ''} ${r.apagado.valor}`, 'sys')).catch(e => addMsg('⚠ ' + e.message, 'sys'));

  /* ---------------- hábitos ---------------- */
  for (const n of ['habito_criar', 'habito_marcar', 'habito_apagar']) LOCAL_TOOLS[n] = a => sysCall(n, a || {});
  LOCAL_TOOLS.habitos_ver = async () => {
    const r = await sysCall('habitos_ver', {});
    push({ tipo: 'lista', id: 'habitos', icone: '🔁', rotulo: '◈ HÁBITOS', titulo: r.habitos.length ? `${r.habitos.length} hábito(s)` : 'Nenhum hábito ainda', sub: 'clique para marcar o de hoje',
      itens: r.habitos.map(h => ({ n: h.feito_hoje ? '✓' : '○', titulo: h.nome, sub: `${h.frequencia === 'semanal' ? `${h.na_semana}/${h.vezes_por_semana} na semana` : `${h.na_semana}/${h.meta_semana} na semana`}${h.sequencia ? ' · sequência ' + h.sequencia : ''}${h.horarios && h.horarios.length ? ' · ' + h.horarios.join(', ') : ''}`, cmd: 'habito_feito', dados: { id: h.id } })), duracao: 2 * 60000 });
    return { ...r, instrucao: 'A lista está na tela. Diga em 1 frase como está a semana.' };
  };
  H.habito_feito = d => sysCall('habito_marcar', { id: d && d.id }).then(h => { addMsg(`🔁 ${h.nome}: feito${h.sequencia > 1 ? ` · sequência de ${h.sequencia}` : ''}.`, 'sys'); push({ tipo: 'lista_fechar', id: 'habitos' }); }).catch(e => addMsg('⚠ ' + e.message, 'sys'));

  /* ---------------- agenda ---------------- */
  LOCAL_TOOLS.agenda_eventos = async a => {
    const r = await sysCall('agenda_eventos', a || {});
    if (r.eventos.length) push({ tipo: 'lista', id: 'agenda', icone: '📅', rotulo: '◈ AGENDA', titulo: (a && a.dia) || 'hoje', sub: `${r.eventos.length} compromisso(s)`, itens: r.eventos.map(e => ({ n: '📅', titulo: e.titulo, sub: e.quando + (e.local ? ' · ' + e.local : '') })), duracao: 90000 });
    return r;
  };
  // o endereço secreto da agenda NÃO vai para a IA: colado no chat, é tratado aqui mesmo
  const ICAL = /(https:\/\/calendar\.google\.com\/calendar\/ical\/\S+|webcal:\/\/\S+|https:\/\/\S+\.ics\b\S*)/i;
  if (typeof processInput === 'function') {
    const _p = processInput;
    processInput = async function (raw, ...rest) {
      const m = String(raw || '').match(ICAL);
      if (m) {
        addMsg('🔒 (endereço secreto da agenda — não foi enviado para a IA)', 'user');
        try { const r = await sysCall('agenda_configurar', { url: m[1] }); return reply(`Pronto, liguei sua agenda. Achei ${r.proximos_7_dias} compromisso${r.proximos_7_dias === 1 ? '' : 's'} nos próximos 7 dias. Vou avisar 15 minutos antes e incluir a agenda no bom dia.`); }
        catch (e) { return reply('Não consegui ligar a agenda: ' + e.message); }
      }
      return _p.call(this, raw, ...rest);
    };
  }
  LOCAL_TOOLS.agenda_ligar = async () => ({ instrucao: 'Explique em poucas frases: no computador, abra a Agenda do Google → ⚙ Configurações → clique na sua agenda (à esquerda, em "Configurações das minhas agendas") → "Integrar agenda" → copie o "Endereço secreto no formato iCal" e cole aqui no chat da NOVA (o endereço fica só no PC; não passa pela IA). Avise que esse endereço dá leitura da agenda, então não deve ser compartilhado.' });

  /* ---------------- saúde do notebook ---------------- */
  LOCAL_TOOLS.notebook_saude = async a => {
    const r = await sysCall('notebook_saude', { forcar: true });
    const COR = { ok: '✓', atencao: '!', ruim: '⚠' };
    push({ tipo: 'lista', id: 'saude-pc', icone: '🩺', rotulo: '◈ SAÚDE DO NOTEBOOK', titulo: { ok: 'Tudo certo', atencao: 'Alguns pontos de atenção', ruim: 'Precisa de cuidado' }[r.geral], sub: r.resumo,
      itens: r.itens.map(i => ({ n: COR[i.nivel], titulo: `${i.area}: ${i.texto}`, sub: i.dica || '' })), botoes: [{ rotulo: '🛡 Varredura de vírus', cmd: 'notebook_varrer' }], duracao: 3 * 60000 });
    return { ...r, instrucao: 'O relatório está na tela. Diga em 1-2 frases o mais importante (problemas primeiro) e a dica.' };
  };
  async function varrer() {
    addMsg('🛡 Varredura rápida do Windows Defender começou (leva alguns minutos).', 'sys');
    const r = await sysCall('notebook_varredura', {});
    const t = r.abriu_seguranca_do_windows ? 'O Windows pediu permissão de administrador, então abri a Segurança do Windows: clique em "Verificação rápida".' : r.ja_rodando ? 'A varredura já está rodando.' : r.encontrou_ameacas ? 'A varredura encontrou ameaça. O Windows Defender já age sozinho; veja a Segurança do Windows, em Histórico de proteção.' : 'Varredura concluída: nada encontrado.';
    window.announce(t); return { ...r, mensagem: t };
  }
  LOCAL_TOOLS.notebook_varredura = async () => ({ ...(await varrer()), instrucao: 'Já foi falado ao usuário; não repita.' });
  H.notebook_varrer = () => varrer().catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.aviso_saude = d => { if (d && d.texto) { addMsg('🩺 ' + d.texto, 'sys'); window.announce(d.texto); } };

  TOOL_DECLS.push(
    { name: 'financa_lancar', description: 'FINANÇAS: anota um gasto ou entrada falado ("gastei 45 no mercado", "recebi 300 do conserto"). Categoria automática se não disser.', parameters: { type: 'OBJECT', properties: { valor: { type: 'NUMBER' }, descricao: { type: 'STRING' }, categoria: { type: 'STRING' }, tipo: { type: 'STRING', enum: ['gasto', 'entrada'] }, data: { type: 'STRING', description: 'AAAA-MM-DD se não for hoje' } }, required: ['valor'] } },
    { name: 'financa_resumo', description: 'FINANÇAS: resumo do mês com gráfico por categoria ("quanto gastei esse mês?", "quanto gastei com gasolina?", "mês passado").', parameters: { type: 'OBJECT', properties: { mes: { type: 'STRING', description: 'AAAA-MM, "passado" ou vazio (atual)' }, categoria: { type: 'STRING' } } } },
    { name: 'financa_listar', description: 'FINANÇAS: lista os lançamentos do mês.', parameters: { type: 'OBJECT', properties: { mes: { type: 'STRING' }, categoria: { type: 'STRING' } } } },
    { name: 'financa_apagar', description: 'FINANÇAS: apaga um lançamento (sem id: o último).', parameters: { type: 'OBJECT', properties: { id: { type: 'STRING' } } } },
    { name: 'habito_criar', description: 'HÁBITOS: cria um hábito com lembrete ("academia 3 vezes por semana às 19h", "ler 20 min todo dia às 22h"). Para água use beber_agua (já existe).', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, frequencia: { type: 'STRING', enum: ['diario', 'semanal'] }, vezes_por_semana: { type: 'INTEGER' }, horarios: { type: 'ARRAY', items: { type: 'STRING' }, description: 'HH:MM' }, dias: { type: 'ARRAY', items: { type: 'STRING' }, description: 'seg, ter… (opcional)' } }, required: ['nome'] } },
    { name: 'habito_marcar', description: 'HÁBITOS: marca que fez hoje ("fui na academia"). desfazer=true desmarca.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' }, desfazer: { type: 'BOOLEAN' } }, required: ['nome'] } },
    { name: 'habitos_ver', description: 'HÁBITOS: mostra os hábitos, a semana e as sequências.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'habito_apagar', description: 'HÁBITOS: apaga um hábito.', parameters: { type: 'OBJECT', properties: { nome: { type: 'STRING' } }, required: ['nome'] } },
    { name: 'agenda_eventos', description: 'AGENDA do Google: compromissos de um dia ("o que eu tenho amanhã?", "agenda de sexta", "próximos 7 dias": dias=7).', parameters: { type: 'OBJECT', properties: { dia: { type: 'STRING', description: 'hoje, amanhã, sexta, 05/12' }, dias: { type: 'INTEGER' } } } },
    { name: 'notebook_saude', description: 'SAÚDE DO NOTEBOOK: bateria (desgaste), discos (espaço e saúde), memória, dias sem reiniciar, atualização pendente, temperatura, antivírus. "como está meu notebook?", "verifica o PC".', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'notebook_varredura', description: 'SAÚDE DO NOTEBOOK: varredura rápida de vírus com o Windows Defender ("faz uma varredura", "passa o antivírus").', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'agenda_ligar', description: 'AGENDA do Google: explica como ligar a agenda (endereço secreto iCal).', parameters: { type: 'OBJECT', properties: {} } });
  Object.assign(ACTION_LABEL, { financa_lancar: 'Anotando', financa_resumo: 'Somando os gastos', financa_listar: 'Listando gastos', financa_apagar: 'Apagando lançamento', habito_criar: 'Criando hábito', habito_marcar: 'Marcando hábito', habitos_ver: 'Vendo hábitos', habito_apagar: 'Apagando hábito', agenda_eventos: 'Vendo a agenda', agenda_ligar: 'Agenda', notebook_saude: 'Verificando o notebook', notebook_varredura: 'Varredura de vírus' });
})();
