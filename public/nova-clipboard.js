/* NOVA — histórico da área de transferência (ver src/clipboard.js). DESLIGADO por padrão; só texto; tudo neste PC.
   Enquanto estiver ligado e sem pausa, aparece um aviso fixo no canto da tela. */
(function () {
  const P = window.novaPessoal; if (!P) return;
  const { O, S, N, B, I, push } = P;
  const H = (window.__novaCmdHandlers ||= {});
  const CAT = { links: '🔗', emails: '✉', 'endereços': '📍', 'códigos': '#', comandos: '›_', 'código': '{ }', texto: '¶' };
  /* aviso de monitoramento */
  let chip = null;
  async function atualizarChip() {
    try {
      const s = await sysCall('clip_status', {});
      if (!chip) { chip = document.createElement('div'); chip.id = 'novaClipChip'; chip.style.cssText = 'position:fixed;left:10px;bottom:8px;z-index:50;font:11px/1.2 system-ui,sans-serif;padding:4px 9px;border-radius:10px;background:rgba(0,0,0,.55);color:var(--id-cor,#9fd8c8);border:1px solid rgba(255,255,255,.12);cursor:pointer;display:none'; chip.title = 'Clique para pausar/retomar'; chip.onclick = () => H.clip_btn_pausar && H.clip_btn_pausar(); document.body.appendChild(chip); }
      chip.style.display = s.ativo ? 'block' : 'none'; chip.textContent = s.monitorando ? '● histórico da área de transferência ligado' : '❚❚ histórico da área de transferência em pausa';
    } catch (_) {}
  }
  setTimeout(atualizarChip, 2500); setInterval(atualizarChip, 120000);
  const via = (nome, extra) => async a => { const r = await sysCall(nome, a || {}); atualizarChip(); return extra ? extra(r) : r; };

  async function painel(a) {
    const r = await sysCall('clip_historico', a || {});
    push({ tipo: 'lista', id: 'clip', icone: '◈', rotulo: '◈ ÁREA DE TRANSFERÊNCIA', titulo: r.total ? `${r.total} item(ns)` : (r.monitorando ? 'Nada guardado ainda' : 'Histórico desligado'), sub: r.monitorando ? 'ligado · só texto · neste PC' : 'desligado ou em pausa',
      itens: r.itens.slice(0, 12).map(i => ({ n: (i.favorito || i.fixo) ? '★' : (CAT[i.categoria] || '·'), titulo: i.previa, sub: i.categoria + ' · ' + new Date(i.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
        botoes: [{ rotulo: 'Copiar', cmd: 'clip_btn_copiar', dados: { id: i.id } }, { rotulo: i.favorito ? '☆' : '★', cmd: 'clip_btn_fav', dados: { id: i.id, favorito: !i.favorito } }, { rotulo: 'Excluir', cmd: 'clip_btn_excluir', dados: { id: i.id } }] })),
      duracao: 3 * 60000 });
    return { ...r, instrucao: 'A lista está na tela com prévias. Não leia o conteúdo em voz alta nem repita trechos; diga só quantos itens há. Conteúdo completo só se o usuário pedir um item específico.' };
  }
  LOCAL_TOOLS.clip_historico = painel;
  H.clip_btn_copiar = d => sysCall('clip_copiar', d).then(() => addMsg('Copiado. É só colar com Ctrl+V.', 'sys')).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.clip_btn_fav = d => sysCall('clip_favoritar', d).then(() => painel()).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.clip_btn_excluir = d => push({ tipo: 'lista', id: 'clip-conf', icone: '◈', rotulo: '◈ ÁREA DE TRANSFERÊNCIA', titulo: 'Excluir este item do histórico?', sub: 'não dá para desfazer', itens: [{ titulo: 'Confirma a exclusão?', botoes: [{ rotulo: 'Sim, excluir', cmd: 'clip_btn_excluir_ok', dados: d }] }], duracao: 30000 });
  H.clip_btn_excluir_ok = d => sysCall('clip_excluir', { ...d, confirmado: true }).then(() => painel()).catch(e => addMsg('⚠ ' + e.message, 'sys'));
  H.clip_btn_pausar = async () => { const s = await sysCall('clip_status', {}); await sysCall('clip_pausar', { retomar: s.pausado }); atualizarChip(); };
  const id = S('id do item (ou use n = posição na lista)');
  P.registrar([
    { name: 'clip_ativar', description: 'ÁREA DE TRANSFERÊNCIA: liga ou desliga o histórico de textos copiados (vem DESLIGADO) e ajusta retenção em dias e máximo de itens. Só ligue se o usuário pedir. Nunca guarda senhas, chaves, códigos de verificação nem cartões.', parameters: O({ ligado: B(), retencao_dias: I('padrão 7'), max_itens: I('padrão 100'), bloquear_documentos: B('não guardar CPF/CNPJ (padrão sim)') }) },
    { name: 'clip_status', description: 'ÁREA DE TRANSFERÊNCIA: mostra se o histórico está ligado, em pausa, quantos itens e por que motivos algo foi descartado.', parameters: O({}) },
    { name: 'clip_pausar', description: 'ÁREA DE TRANSFERÊNCIA: pausa o histórico (por alguns minutos ou até retomar) ou retoma (retomar=true).', parameters: O({ minutos: I(), retomar: B() }) },
    { name: 'clip_capturar_agora', description: 'ÁREA DE TRANSFERÊNCIA: guarda UMA vez o que está copiado agora, mesmo com o histórico desligado (se não for dado sensível).', parameters: O({}) },
    { name: 'clip_historico', description: 'ÁREA DE TRANSFERÊNCIA: mostra o histórico de textos copiados (prévias): por texto, categoria (links, emails, endereços, códigos, comandos, código, texto) ou só favoritos ("o que eu copiei hoje mais cedo?").', parameters: O({ texto: S(), categoria: S(), favoritos: B(), limite: I() }) },
    { name: 'clip_copiar', description: 'ÁREA DE TRANSFERÊNCIA: copia de novo um item do histórico para a área de transferência (id ou n = posição).', parameters: O({ id, n: I() }) },
    { name: 'clip_favoritar', description: 'ÁREA DE TRANSFERÊNCIA: favorita/fixa um item, dá um rótulo ou muda a categoria dele.', parameters: O({ id, n: I(), favorito: B(), fixo: B(), rotulo: S(), categoria: S() }) },
    { name: 'clip_excluir', description: 'ÁREA DE TRANSFERÊNCIA: apaga um item, uma categoria (categoria) ou tudo (todos=true). Sem confirmado=true só pede confirmação.', parameters: O({ id, n: I(), categoria: S(), todos: B(), manter_favoritos: B(), confirmado: B('true só depois do usuário confirmar') }) },
    { name: 'clip_para_diario', description: 'ÁREA DE TRANSFERÊNCIA: manda um item do histórico para o diário (só a pedido do usuário).', parameters: O({ id, n: I(), categoria_diario: S() }) },
    { name: 'clip_modelo_salvar', description: 'ÁREA DE TRANSFERÊNCIA: transforma um item do histórico num texto/modelo rápido reutilizável (depois copie com copiar_texto_rapido).', parameters: O({ id, n: I(), nome: S('nome do modelo') }, ['nome']) },
  ], { clip_ativar: 'Ajustando histórico da área de transferência', clip_status: 'Vendo histórico da área de transferência', clip_pausar: 'Pausando histórico', clip_capturar_agora: 'Guardando o que está copiado', clip_historico: 'Vendo o que foi copiado', clip_copiar: 'Copiando de novo', clip_favoritar: 'Marcando item', clip_excluir: 'Apagando do histórico', clip_para_diario: 'Enviando para o diário', clip_modelo_salvar: 'Salvando modelo' },
  ['clip_status', 'clip_capturar_agora', 'clip_copiar', 'clip_favoritar', 'clip_para_diario', 'clip_modelo_salvar']);
  for (const n of ['clip_ativar', 'clip_pausar', 'clip_excluir', 'clip_capturar_agora']) LOCAL_TOOLS[n] = via(n);
})();
