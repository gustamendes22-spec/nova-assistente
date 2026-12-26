/* A janela nativa mostra o cursor. O robô só recebe progresso e linhas confirmadas no disco. */
(function () {
  'use strict';
  let atual, oculto, rosto, timer, fimTimer, pendente = false, refazer = false, ultimaLista = '';
  const chave = tb => tb?.pesquisa || tb?.inicio;
  const bloqueada = () => S.bloqueada || window.ROBO?.bloqueada;
  const fontes = j => j?.tipo === 'pesquisa';   // pesquisa em várias fontes (src/robo-pesquisa.js); o resto é lista
  function sair(semTam) {
    clearTimeout(fimTimer);
    if (!navModo) return;
    navModo = false;
    document.body.classList.remove('nav', 'navFim', 'navFontes');
    if (semTam === true) return;
    if (navegador && !oculto) recolher(true); else tam('small');
  }
  async function entrar(tb) {
    clearTimeout(fimTimer); clearTimeout(enterT); clearTimeout(leaveT); clearTimeout(fechandoT);
    window.__pedRobo?.sair(true);   // a lista usa a tela inteira do robô
    navModo = true; big = recolhido = false; oculto = null; ultimaLista = '';
    document.body.classList.remove('mini','compacto','big','saindo','abrindo','navFim','navEscondido');
    $('nvResposta').dataset.texto = '';
    $('pill').title = ''; txt('nvResposta', ''); $('nvTexto').value = '';
    await tam('nav');
    if (!navModo) return;
    document.body.classList.add('nav');
    rosto ||= Mascot.create($('nvFace'), { intervalo: ritmo });
    rosto.cor(getComputedStyle(document.documentElement).getPropertyValue('--c').trim() || '#ffb43c');
    rosto.set('pensando');
    txt('nvTarefa', tb.titulo || 'Montando a lista');
  }
  // os sites, na ordem em que ela abriu: lendo, lido ou por que pulou
  function sites(j) {
    const l = j.partes || [];
    txt('nvLista', 'Fontes lidas'); txt('nvConta', j.total + ' / ' + j.meta); $('nvBarra').max = j.meta; $('nvBarra').value = j.total;
    const hash = JSON.stringify(l); if (hash === ultimaLista) return; ultimaLista = hash;
    const box = $('nvLinhas'); let n = 0;
    box.replaceChildren(...l.map(f => {
      const li = document.createElement('li'), s = document.createElement('span'), d = document.createElement('div'), b = document.createElement('b'), p = document.createElement('small'), lida = f.estado === 'lida';
      li.className = f.pulada ? 'pulada' : lida ? 'lida' : 'lendo'; s.textContent = f.pulada ? '–' : lida ? String(++n).padStart(2, '0') : '…';
      b.textContent = f.nome; p.textContent = lida ? f.titulo : f.pulada ? f.estado.replace(/^pulei: /, 'Pulei: ') : 'Abrindo e lendo'; d.title = f.nome + ' · ' + p.textContent; d.append(b, p); li.append(s, d); return li;
    }));
    box.scrollTop = box.scrollHeight;
  }
  function linhas(j) {
    if (fontes(j)) return sites(j);
    const salvos = j.amostra || [], partes = j.partes || [];
    const mostrarPartes = partes.length > 1 && (!salvos.length || j.montagens && !j.fim);
    const linhas = mostrarPartes ? partes.map(p => [p.nome, p.estado]) : salvos.map(p => [p.nome, p.detalhe]);
    if (!linhas.length && partes.length) linhas.push([partes[0].nome, 'Conferindo os resultados da página']);
    txt('nvLista', mostrarPartes ? 'Buscas' : salvos.length ? 'Últimos itens salvos' : 'Itens salvos');
    const total = mostrarPartes ? partes.filter(p => !['fila','lendo'].includes(p.estado)).length : j.total || 0;
    const meta = mostrarPartes ? partes.length : j.montagens ? null : j.meta;
    txt('nvConta', meta ? total + ' / ' + meta : String(total));
    $('nvBarra').max = meta || Math.max(total, 1); $('nvBarra').value = total;
    const hash = JSON.stringify([linhas, total]);
    if (hash === ultimaLista) return;
    ultimaLista = hash;
    const box = $('nvLinhas'); box.replaceChildren();
    linhas.forEach(([nome, detalhe], k) => {
      const li = document.createElement('li'), n = document.createElement('span'), d = document.createElement('div');
      const b = document.createElement('b'), s = document.createElement('small');
      n.textContent = String(Math.max(0, total - linhas.length) + k + 1).padStart(2,'0');
      b.textContent = nome; s.textContent = detalhe || ''; d.title = [nome,detalhe].filter(Boolean).join(' · ');
      d.append(b,s); li.append(n,d); box.append(li);
    });
    if (salvos.length) box.scrollTop = box.scrollHeight;
  }
  function desenhar(r, tb) {
    const j = r.pesquisa || {}, parada = r.pausado || r.controle;
    const segundos = Math.max(0, Math.floor(((tb.fim || Date.now()) - tb.inicio) / 1000));
    txt('nvTempo', [Math.floor(segundos / 60), segundos % 60].map(t => String(t).padStart(2,'0')).join(':'));
    const modelo = j.modelo || (j.motor === 'luna' ? 'gpt-6-luna' : j.motor ? 'Gemini' : 'Live');
    document.body.classList.toggle('navFontes', fontes(j));
    txt('nvModelo', fontes(j) ? (/Luna|Terra/.test(j.modelo) ? 'Codex · ' + j.modelo : j.modelo || 'Pesquisa') : ({ 'gpt-6-luna':'Codex · Luna', 'gpt-6.1-terra':'Codex · Terra', 'código':'Montagem de PC' })[modelo] || modelo);
    txt('nvTarefa', j.nome || tb.titulo); $('nvTarefa').title = tb.titulo;
    txt('nvRitmo', tb.rapido ? 'Rápido' : 'Acompanhar');
    txt('nvEstado', j.cancelada ? 'Cancelando' : r.controle ? 'Você está no controle' : parada ? 'Pausada' : 'Pesquisando');
    const passo = (r.passos || []).filter(p => p.t >= tb.inicio).at(-1)?.texto;
    txt('nvPassos', parada ? 'A pesquisa vai continuar quando você liberar.' : passo || j.etapa || 'Preparando a busca…');
    let site = '';
    try { if (r.aberto) site = new URL(r.url).hostname.replace(/^www\./,''); } catch (_) {}
    txt('nvSite', site ? (r.carregando ? 'Carregando · ' : 'Navegador · ') + site : '');
    linhas(j);
    $('nvAssumir').hidden = !r.aberto || !!r.controle || !!tb.fim;
    $('nvCancelar').hidden = !j.id || !!tb.fim;
    $('nvPausar').hidden = !!tb.fim;
    txt('nvPausar', parada ? 'Continuar' : 'Pausar');
    txt('nvEsconder', tb.fim ? '×' : '−');
    $('nvVoz').classList.toggle('ouvindo', !!RoboLive.on);
    txt('nvVoz', RoboLive.on ? (RoboLive.estado === 'espera' ? 'Ouvir' : 'Desligar') : 'Falar');
    if (RoboLive.on && RoboLive.legenda && !$('nvResposta').dataset.texto) txt('nvResposta', RoboLive.legenda);
    if (!tb.fim) return;
    const estado = j.cancelada ? 'Cancelada' : tb.parcial ? 'Resultado parcial' : tb.ok ? (fontes(j) ? 'Pesquisa pronta' : 'Lista pronta') : 'Pesquisa interrompida';
    txt('nvEstado', estado);
    const msg = tb.motivo || (fontes(j) ? 'Abrindo o resumo…' : tb.ok && j.montador ? 'Abrindo as opções lado a lado.' : tb.ok ? (j.total ? j.total + ' itens em Minhas listas.' : 'Salva em Minhas listas.') : 'Nenhum item confirmado.');
    txt('nvPassos', msg);
    if (document.body.classList.contains('navFim')) return;
    document.body.classList.add('navFim'); rosto.set(tb.ok ? 'conseguiu' : 'repouso');
    window.__roboResposta = estado + ' · ' + msg;
    fimTimer = setTimeout(() => { if (chave(atual?.trabalho) === chave(tb) && !$('nvTexto').value) sair(); }, tb.ok && !tb.parcial ? 2400 : 8000);
  }
  async function atualizar() {
    clearTimeout(timer);
    if (pendente) { refazer = true; return; }
    pendente = true;
    try {
      if (bloqueada()) { sair(); return; }
      const r = await sys('navegador_ao_vivo', { imagem:false, painel:true });
      const tb = r.trabalho, nova = chave(tb) !== chave(atual?.trabalho);
      atual = r;
      if (nova) oculto = null;
      const ativo = tb && !tb.fim;
      document.body.classList.toggle('navEscondido', !!ativo && oculto === chave(tb));
      if (bloqueada() || document.body.classList.contains('pergunta')) { sair(); return; }
      if (ativo && (!navModo || nova) && oculto !== chave(tb)) await entrar(tb);
      if (!tb || nova && !ativo) { sair(); return; }
      const pronta = tb.fim && tb.ok && fontes(r.pesquisa) && r.pesquisa.cartao;
      if (pronta && (navModo || oculto)) { oculto = null; $('pill').title = ''; sair(true); window.__pedRobo?.ver(pronta, true); }   // o cartão com o resumo entra no lugar do painel
      else if (navModo) desenhar(r, tb);
      else if (tb.fim && oculto) { window.__roboResposta = tb.motivo || 'Lista salva em Minhas listas.'; oculto = null; $('pill').title = ''; }
    } catch (e) { if (navModo) txt('nvPassos', 'Reconectando à NOVA…'); }
    finally {
      pendente = false;
      timer = setTimeout(atualizar, refazer ? 0 : navModo ? 500 : 4000);
      refazer = false;
    }
  }
  async function controlar(acao) {
    const id = atual?.pesquisa?.id;
    try {
      if (acao === 'cancelar') { if (fontes(atual.pesquisa)) await sys('pedido_cancelar'); else if (id) await sys('pesquisa_lista_cancelar', { id }); }
      else if (acao === 'assumir') await sys('navegador_controle', { ativo:true, id });
      else {
        const voltar = atual.controle || atual.pausado;
        if (atual.controle) await sys('navegador_controle', { ativo:false, id });
        await sys('navegador_pausar', { pausado:!voltar, id });
      }
    } catch (e) { txt('nvResposta', e.message); }
    atualizar();
  }
  $('nvPausar').onclick = () => controlar('pausa');
  $('nvAssumir').onclick = () => controlar('assumir');
  $('nvCancelar').onclick = () => controlar('cancelar');
  $('nvVoz').onclick = async () => {
    $('nvResposta').dataset.texto = ''; txt('nvResposta','');
    await $('bTalk').onclick();
    if (!RoboLive.on && RoboLive.legenda) txt('nvResposta', RoboLive.legenda);
    atualizar();
  };
  $('nvTexto').onkeydown = async e => {
    const texto = e.target.value.trim();
    if (e.key !== 'Enter' || e.isComposing || !texto) return;
    $('nvResposta').dataset.texto = '1'; e.target.value = ''; txt('nvResposta', 'Entendendo seu pedido…');
    try { const r = await sys('robo_perguntar', { texto }); txt('nvResposta', r.resposta); }
    catch (err) { txt('nvResposta', err.message); }
    atualizar();
  };
  $('nvEsconder').onclick = () => {
    if (!atual?.trabalho?.fim) { oculto = chave(atual?.trabalho); document.body.classList.add('navEscondido'); $('pill').title = 'Acompanhar pesquisa'; }
    sair();
  };
  $('pill').addEventListener('click', e => {
    if (e.target.closest('#navView')) return;
    if (!navModo && oculto && !arrastou) { oculto = null; atualizar(); }
  });
  window.__navRobo = { entrar, sair, atualizar, estado: () => ({ navModo, escondido: oculto }) };
  timer = setTimeout(atualizar, 1200);
})();
