/* NOVA — UTILIDADES PESSOAIS (base comum): pequenos ajudantes usados por garantias, diário, preços, compras,
   área de transferência e viagens (cada um tem o seu arquivo nova-*.js). A tela "Utilidades pessoais" fica no fim deste arquivo. */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof TOOL_DECLS === 'undefined') return;
  const P = window.novaPessoal = {
    O: (props, req) => ({ type: 'OBJECT', properties: props || {}, ...(req ? { required: req } : {}) }),
    S: d => ({ type: 'STRING', ...(d ? { description: d } : {}) }), N: d => ({ type: 'NUMBER', ...(d ? { description: d } : {}) }),
    I: d => ({ type: 'INTEGER', ...(d ? { description: d } : {}) }), B: d => ({ type: 'BOOLEAN', ...(d ? { description: d } : {}) }),
    push: p => sysCall('hud_popup', p).catch(() => null),
    br: s => String(s || '').split('-').reverse().join('/'),
    brl: v => 'R$ ' + (+v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'),
    // registra: ferramentas que só repassam ao servidor + declarações para a IA + rótulos de "o que a NOVA está fazendo"
    registrar(decls, rotulos, simples) {
      for (const d of decls) TOOL_DECLS.push(d);
      for (const n of simples || []) LOCAL_TOOLS[n] = a => sysCall(n, a || {});
      if (typeof ACTION_LABEL !== 'undefined' && rotulos) Object.assign(ACTION_LABEL, rotulos);
    },
  };
})();

/* ---------- UTILIDADES PESSOAIS: painel único dos seis módulos ---------- */
(function () {
  const P = window.novaPessoal; if (!P) return;
  const { O, S, push, brl } = P; const H = (window.__novaCmdHandlers ||= {});
  const ok = (n, a) => sysCall(n, a || {}).catch(() => null);
  async function painel() {
    const [g, d, p, c, k, v] = await Promise.all([ok('garantias_painel'), ok('diario_categorias'), ok('precos_listar'), ok('compras_ver'), ok('clip_status'), ok('viagem_listar')]);
    const nDiario = d ? d.categorias.reduce((s, x) => s + x.total, 0) : 0;
    const listas = c && c.listas ? c.listas : [], pend = listas.reduce((s, l) => s + l.pendentes, 0) + (c && c.pendentes ? c.pendentes.length : 0);
    const prox = v && v.viagens.find(x => x.faltam_dias >= 0);
    const itens = [
      { n: '🛡', titulo: 'Garantias', sub: g ? `${g.total_produtos} produto(s)${g.vencendo.length ? ` · ${g.vencendo.length} vencendo` : ''}${g.em_manutencao.length ? ` · ${g.em_manutencao.length} na assistência` : ''}` : 'indisponível', botoes: [{ rotulo: 'Abrir', cmd: 'pessoal_abrir', dados: { mod: 'garantias' } }] },
      { n: '✎', titulo: 'Diário', sub: d ? `${nDiario} anotação(ões) · só neste PC` : 'indisponível', botoes: [{ rotulo: 'Esta semana', cmd: 'pessoal_abrir', dados: { mod: 'diario' } }] },
      { n: '▼', titulo: 'Preços', sub: p ? `${p.total} produto(s) acompanhado(s)` : 'indisponível', botoes: [{ rotulo: 'Abrir', cmd: 'pessoal_abrir', dados: { mod: 'precos' } }] },
      { n: '☰', titulo: 'Compras', sub: c ? `${listas.length || (c.lista ? 1 : 0)} lista(s) · ${pend} item(ns) pendente(s)` : 'indisponível', botoes: [{ rotulo: 'Abrir', cmd: 'pessoal_abrir', dados: { mod: 'compras' } }] },
      { n: '⧉', titulo: 'Área de transferência', sub: k ? (k.monitorando ? `ligado · ${k.itens} item(ns)` : k.ativo ? 'em pausa' : 'desligado (você escolhe ligar)') : 'indisponível', botoes: [{ rotulo: 'Abrir', cmd: 'pessoal_abrir', dados: { mod: 'clip' } }] },
      { n: '✈', titulo: 'Viagens', sub: v ? (prox ? `${prox.destino}: faltam ${prox.faltam_dias} dia(s)` : `${v.total} viagem(ns)`) : 'indisponível', botoes: v && prox ? [{ rotulo: 'Abrir', cmd: 'pessoal_abrir', dados: { mod: 'viagens' } }] : [] },
    ];
    push({ tipo: 'lista', id: 'pessoal', icone: '◈', rotulo: '◈ UTILIDADES PESSOAIS', titulo: 'Seus dados, só neste PC', sub: 'garantias · diário · preços · compras · área de transferência · viagens', itens, duracao: 3 * 60000 });
    return { garantias: g && { produtos: g.total_produtos, vencendo: g.vencendo.length }, diario: d && { anotacoes: nDiario }, precos: p && { produtos: p.total }, compras: { listas: listas.length, pendentes: pend }, area_de_transferencia: k && { ativo: k.ativo, monitorando: k.monitorando }, viagens: v && { total: v.total }, instrucao: 'O painel está na tela. Diga em uma frase o que merece atenção (garantia vencendo, viagem próxima). Não leia conteúdo do diário nem da área de transferência.' };
  }
  LOCAL_TOOLS.utilidades_pessoais = painel;
  const MAP = { garantias: ['garantias_painel', {}], diario: ['diario_linha_do_tempo', { periodo: 'semana' }], precos: ['precos_listar', {}], compras: ['compras_ver', {}], clip: ['clip_historico', {}], viagens: ['viagem_ver', {}] };
  H.pessoal_abrir = d => { const m = MAP[d && d.mod]; if (m && LOCAL_TOOLS[m[0]]) return LOCAL_TOOLS[m[0]](m[1]).catch(e => addMsg('⚠ ' + e.message, 'sys')); };
  H.utilidades_pessoais = () => painel();
  P.registrar([{ name: 'utilidades_pessoais', description: 'UTILIDADES PESSOAIS: abre o painel com garantias, diário, preços, compras, área de transferência e viagens ("abrir utilidades pessoais", "meu painel pessoal").', parameters: O({}) }], { utilidades_pessoais: 'Abrindo utilidades pessoais' });
})();
