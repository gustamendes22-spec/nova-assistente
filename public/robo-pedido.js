/* NOVA — a tela dos PEDIDOS GRANDES no robô: passos sendo marcados e o cartão de explicação (ou de pesquisa em várias fontes), que ela lê em voz alta.
   Só mostra o que src/robo-tarefas.js está fazendo; quem executa é o servidor. */
(function () {
  'use strict';
  let aberto = '', barraT = 0, vivoFechado = '', P = null, idAtual = '', fechado = '', tamanho = '', timer = 0, fimT = 0, rosto, lidoDe = '', frases = [], lendo = false, vez = 0, pendente = false;
  const bloqueada = () => S.bloqueada || window.ROBO?.bloqueada;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

  /* ---------- voz do Windows, frase por frase (vozes online cortam textos longos) ---------- */
  function parar() { vez++; lendo = false; window.__roboLendo = false; try { speechSynthesis.cancel(); } catch (_) {} marca(-1); botaoLer(); }
  function marca(n) { document.querySelectorAll('#pdCartao .fala span').forEach((s, i) => s.classList.toggle('agora', i === n)); }
  function botaoLer() { const b = $('pdLer'); b.hidden = !frases.length || !('speechSynthesis' in window); b.classList.toggle('lendo', lendo); b.textContent = lendo ? 'Parar de ler' : 'Ler em voz alta'; }
  function ler() {
    if (!frases.length || !('speechSynthesis' in window)) return;
    parar(); const minha = vez; lendo = window.__roboLendo = true; botaoLer(); rosto?.set('falando');
    const diz = i => {
      if (minha !== vez) return;
      if (i >= frases.length) { parar(); rosto?.set('repouso'); return; }
      marca(i);
      const u = new SpeechSynthesisUtterance(frases[i]); u.lang = 'pt-BR'; u.rate = 1.03;
      const v = window.__novaMelhorVoz?.(speechSynthesis.getVoices()); if (v) u.voice = v;
      u.onend = u.onerror = () => { if (minha === vez) diz(i + 1); };
      speechSynthesis.speak(u);
    };
    diz(0);
  }

  /* ---------- entrar e sair ---------- */
  async function entrar(estado) {
    if (tamanho === estado && pedModo) return;
    const novo = !pedModo; tamanho = estado; pedModo = true; clearTimeout(barraT); window.__pedTxt = ''; tamanhoB = ''; document.body.classList.remove('faixa');
    clearTimeout(enterT); clearTimeout(leaveT); clearTimeout(fechandoT); big = false; recolhido = false;
    await tam(estado); if (!pedModo || tamanho !== estado) return;
    document.body.classList.remove('mini', 'compacto', 'big', 'saindo', 'abrindo', 'pedSai');
    document.body.classList.add('pedido'); document.body.classList.toggle('cartao', estado === 'cartao');
    if (novo) {
      botaoLer();
      rosto ||= Mascot.create($('pdFace'), { intervalo: ritmo });
      rosto.cor(getComputedStyle(document.documentElement).getPropertyValue('--c').trim() || '#ffb43c');
      sys('pedido_config', {}).then(c => { $('pdQual').value = c.motor; }).catch(() => {});
    }
  }
  function sair(semTam) {
    clearTimeout(fimT); if (!pedModo) return;
    parar(); pedModo = false; tamanho = ''; aberto = ''; if (P?.aoVivo) vivoFechado = P.aoVivo; else fechado = idAtual;
    if (document.activeElement?.closest?.('#pedView')) document.activeElement.blur();
    const some = () => document.body.classList.remove('pedido', 'cartao', 'pedSai'), volta = () => { if (navegador) recolher(true); else tam('small'); };
    if (semTam || !window.NovaCavalo?.ligado) { some(); if (!semTam) volta(); return; }
    document.body.classList.add('pedSai');   // encolhe até a barrinha (robo-gota.css) e só então a janela diminui
    setTimeout(() => { if (pedModo) return; some(); if (!navModo && !big && !window.__pedTxt) volta(); }, 210);
  }

  /* ---------- a barrinha: durante os passos o robô continua do tamanho dele e só conta o que está fazendo; clicar nela mostra os detalhes ---------- */
  function barra(t, ms) {
    clearTimeout(barraT); window.__pedTxt = t; const larga = t.length > 22 && !pedModo && !navModo;
    if (t && recolhido) { recolhido = false; document.body.classList.remove('mini'); }
    if (!navModo && !pedModo && !big && document.body.classList.contains('faixa') !== larga || t && !big && !pedModo && !navModo && tamanhoB !== (larga ? 'faixa' : 'small')) tam(tamanhoB = larga ? 'faixa' : 'small');
    document.body.classList.toggle('faixa', larga); if (!window.__micRobo?.texto) txt('pillSt', t || 'Pronta para ouvir'); $('pill').title = t ? t + ' (clique para ver os passos)' : '';
    if (!t) { tamanhoB = ''; if (navegador && !pedModo && !navModo && !big) recolher(true); } if (ms) barraT = setTimeout(() => barra(''), ms);
  }
  let tamanhoB = '';
  function encolher() { if (!big) return; clearTimeout(enterT); clearTimeout(leaveT); clearTimeout(fechandoT); big = false; document.activeElement?.blur?.(); document.body.classList.remove('big', 'saindo', 'abrindo', 'compacto'); tam(tamanhoB = 'small'); }
  function contar(r, agoraAcabou) {
    const L = r.passos, i = L.findIndex(p => p.estado === 'fazendo'), p = L[i], ruim = L.find(x => x.estado === 'falhou'), ult = L[L.length - 1];
    if (!r.fim) return barra(p ? (L.length > 1 ? `${i + 1} de ${L.length} · ` : '') + (p.detalhe || p.texto) : 'Entendendo o pedido');
    if (!agoraAcabou) return;
    const fala = r.pergunta ? ult.detalhe : r.cancelado ? 'Parei' : ruim ? ruim.detalhe || 'Não deu certo: ' + ruim.texto : ult?.acao === 'mensagem' ? ult.detalhe : L.find(x => x.aviso)?.aviso || 'Feito';
    window.__roboResposta = fala; barra(fala, r.pergunta ? 120000 : ruim ? 15000 : fala.length > 20 ? 8000 : 3000);
  }
  $('pill').addEventListener('click', e => { if (arrastou || big || pedModo || navModo || !window.__pedTxt || !idAtual || e.target.closest('button')) return; aberto = idAtual; fechado = ''; atualizar(); });

  /* ---------- desenhar ---------- */
  const SINAL = { feito: '✓', falhou: '!' };
  function passos() {
    const so = !P.passos.length && !P.planejando || P.passos.length === 1 && ['explicar', 'investigar', 'ideia'].includes(P.passos[0].acao) && P.passos[0].estado !== 'falhou', ol = $('pdPassos'); ol.hidden = so;
    const l = P.passos.map(p => [p.estado, p.texto, p.detalhe]); if (P.planejando) l.push(['fazendo', 'Pensando nos próximos passos', '']);
    const k = JSON.stringify(l); if (ol.dataset.k === k) return; ol.dataset.k = k;
    ol.replaceChildren(...l.map(([e, t, d]) => { const li = el('li', e); li.append(el('i', '', SINAL[e] || ''), el('span', '', t)); if (d) li.append(el('small', '', d)); return li; }));
    ol.querySelector('.fazendo')?.scrollIntoView({ block: 'nearest' });
  }
  // pesquisa em várias fontes: o que elas dizem (e quantas), onde discordam, de onde saiu e o que ela não abriu
  const n = (q, um, varios) => q + ' ' + (q === 1 ? um : varios);
  function pesquisa(c, box) {
    const abre = i => { const f = c.fontes[i], b = el('button', 'fonte', f.site); b.title = f.titulo; b.onclick = () => { parar(); sys('abrir_site', { url: f.url }).catch(e => txt('pdMotor', e.message)); }; return b; };
    const onde = (x, li) => { const s = el('small'); if (!c.semCruzar) s.append(el('i', x.n > 1 ? 'forte' : '', x.n > 1 ? x.n + ' fontes' : 'só 1 fonte')); x.fontes.forEach((i, k) => { const b = abre(i); if (x.trechos[k]) b.title = '“' + x.trechos[k] + '”'; s.append(b); }); li.append(s); return li; };
    if (c.divergencias.length) { box.append(el('h3', '', 'Onde elas discordam')); for (const d of c.divergencias) { const q = el('div', 'discorda'); q.append(el('b', '', d.assunto)); for (const l of d.lados) q.append(onde(l, el('div', '', l.diz))); box.append(q); } }
    box.append(el('h3', '', c.semCruzar ? 'O que cada uma diz' : 'O que as fontes dizem')); const ul = el('ul', 'pontos'); for (const p of c.pontos) ul.append(onde(p, el('li', '', p.texto))); box.append(ul);
    if (c.faltou) box.append(el('h3', '', 'O que faltou'), el('p', '', c.faltou));
    box.append(el('h3', '', 'Fontes')); const ol = el('ol', 'fontes');
    c.fontes.forEach((f, i) => { const li = el('li'), b = abre(i); b.textContent = f.titulo; li.append(b, el('small', '', f.site + (f.data ? ' · ' + f.data.split('-').reverse().join('/') : ''))); ol.append(li); }); box.append(ol);
    if (c.puladas.length) box.append(el('p', 'puladas', 'Pulei: ' + c.puladas.map(p => p.site + ' (' + p.motivo + ')').join(', ') + '.'));
  }
  let ideiaT = 0;
  function cartao() {
    const c = P.cartao, box = $('pdCartao'), k = c ? P.id + c.estado + (c.t || 0) : ''; if (box.dataset.k === k) return; box.dataset.k = k;
    box.replaceChildren(); frases = []; botaoLer();
    if (!c) return;
    if (c.estado !== 'pronto') { const e = el('div', 'espera'); for (const w of [92, 98, 71, 84, 45]) { const s = el('span'); s.style.width = w + '%'; e.append(s); } box.append(e); return; }
    frases = (c.fala.match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$)|[.!?…]+/g) || [c.fala]).map(x => x.trim()).filter(Boolean);
    const f = el('p', 'fala'); frases.forEach((x, i) => f.append(el('span', '', x), i < frases.length - 1 ? ' ' : '')); box.append(f);
    if (c.comparacao) {
      const t = el('table'), h = el('thead'), b = el('tbody'), r = el('tr'); r.append(el('th'), el('th', '', c.comparacao.a), el('th', '', c.comparacao.b)); h.append(r);
      for (const x of c.comparacao.linhas) { const l = el('tr'); l.append(el('th', '', x.item), el('td', '', x.a), el('td', '', x.b)); b.append(l); }
      t.append(h, b); box.append(t);
    }
    if (c.tipo === 'pesquisa') pesquisa(c, box);
    if (c.ideia) { const l = el('div', 'bIdeia'), a = el('button', 'cheio', 'Abrir'), d = el('button', '', 'Desfazer'); a.type = d.type = 'button'; l.append(a, d); box.append(l);
      a.onclick = () => { sys('ui_comando', { cmd: 'ideias', dados: { id: c.ideia } }).catch(() => {}); sair(); }; d.onclick = async () => { d.disabled = true; try { await sys('ideia_remover', { id: c.ideia }); txt('pdMotor', 'Desfeito'); l.remove(); setTimeout(() => sair(), 1400); } catch (e) { txt('pdMotor', e.message); } }; lidoDe = k; clearTimeout(ideiaT); ideiaT = setTimeout(function some() { if (P?.cartao !== c) return; if (document.body.matches(':hover') || $('pdTexto').value) { ideiaT = setTimeout(some, 5000); return; } sair(); }, 14000); }
    for (const s of c.secoes || []) { if (s.titulo) box.append(el('h3', '', s.titulo)); box.append(el('p', '', s.texto)); }
    $('pdCorpo').scrollTop = 0; botaoLer();
    if (lidoDe !== k) { lidoDe = k; ler(); }
  }
  function desenhar() {
    const c = P.cartao, ruins = P.passos.filter(p => p.estado === 'falhou').length;
    txt('pdTitulo', c ? (c.titulo || c.pergunta) : P.passos.length ? P.pedido : 'Entendendo o pedido');
    if (P.aoVivo) { txt('pdMotor', 'Ao vivo'); $('pdCancelar').hidden = true; $('pdCopiar').hidden = false; passos(); cartao(); return; }
    const m = P.motor ? (/Luna|Terra/.test(P.motor) ? 'Codex · ' + P.motor : P.motor) : '';
    txt('pdMotor', P.pergunta ? 'Falta uma informação' : (P.fim ? (P.cancelado ? 'Parado' : ruins ? (ruins === 1 ? 'Um passo não deu certo' : ruins + ' passos não deram certo') : c?.tipo === 'ideia' ? 'Guardei esta ideia' : c?.tipo === 'pesquisa' && c.fontes ? n(c.fontes.length, 'fonte lida', 'fontes lidas') + (c.semCruzar ? '' : ' · cruzado por ' + c.modelo) : c?.modelo ? 'Explicado por ' + c.modelo : 'Pronto') : c?.estado === 'pesquisando' ? c.etapa : c?.estado === 'pensando' ? 'Preparando a explicação' + (m ? ' · ' + m : '') : P.planejando && m ? 'Planejando · ' + m : 'Fazendo'));
    $('pdCancelar').hidden = !!P.fim; $('pdCopiar').hidden = c?.estado !== 'pronto'; passos(); cartao();
    if (!lendo) rosto?.set(!P.fim ? 'pensando' : ruins ? 'repouso' : 'conseguiu');
  }
  function agendarSaida() {   // só passos: some sozinha; cartão e pergunta ficam até ele fechar
    clearTimeout(fimT); if (!P?.fim || P.cartao || P.pergunta) return;
    const ruins = P.passos.some(p => p.estado === 'falhou');
    fimT = setTimeout(() => { if (document.body.matches(':hover') || $('pdTexto').value) return agendarSaida(); sair(); }, ruins ? 12000 : 3500);
  }
  async function atualizar() {
    clearTimeout(timer); if (pendente) return; pendente = true; let logo = false;
    try {
      if (bloqueada() || document.body.classList.contains('pergunta') || navModo) { const aberta = pedModo; sair(navModo); if (aberta && !navModo) fechado = ''; logo = !navModo && !bloqueada() && !!P && !P.fim; return; }   // a confirmação e a lista têm a vez; depois da confirmação ela volta
      const r = (await sys('pedido_estado')).pedido; if (!r || r.id !== idAtual && r.id === fechado) return;
      const acabou = P && !P.fim && r.fim, trocou = !P || P.id !== r.id; P = r; idAtual = r.id; logo = !r.fim;
      if (fechado === r.id) { if (acabou) window.__roboResposta = r.passos.some(p => p.estado === 'falhou') ? 'Terminei, mas um passo não deu certo.' : 'Pronto.'; return; }
      if (trocou) { parar(); clearTimeout(fimT); $('pdPassos').dataset.k = $('pdCartao').dataset.k = ''; }
      if (!pedModo && r.cartao?.estado === 'pesquisando') return;   // quem mostra é o painel ao lado do navegador; o cartão abre no fim
      if (aberto !== r.id && !(r.cartao && r.cartao.estado !== 'pesquisando')) {   // só passos: fica na barrinha
        if (pedModo) { sair(); fechado = ''; } encolher(); contar(r, acabou || trocou); return;
      }
      await entrar(P.cartao && P.cartao.estado !== 'pesquisando' && P.cartao.tipo !== 'ideia' ? 'cartao' : 'passos'); desenhar();
      if (r.fim && (acabou || trocou)) agendarSaida();
    } catch (_) { logo = pedModo; }
    finally { pendente = false; if (logo) timer = setTimeout(atualizar, 350); }
  }
  // o ao vivo precisa RESPONDER: o texto abre aqui enquanto a voz dela fala (a leitura é a voz do ao vivo, não a do Windows)
  async function falar(id, pergunta, texto) {
    if (!texto || id === vivoFechado || bloqueada() || navModo || document.body.classList.contains('pergunta')) return;
    if (P?.aoVivo !== id) { parar(); clearTimeout(fimT); $('pdCartao').dataset.k = $('pdPassos').dataset.k = ''; }
    const antes = P && !P.aoVivo && !P.fim;   // passos ainda rodando continuam no servidor; a resposta tem a vez
    P = { id: 'aovivo' + id, aoVivo: id, pedido: pergunta, fim: Date.now(), passos: [], motor: '', cartao: { pergunta, titulo: pergunta, fala: texto, secoes: [], comparacao: null, estado: 'pronto', t: texto.length, modelo: '' } };
    lidoDe = P.id + 'pronto' + texto.length;
    if (antes) clearTimeout(timer);
    await entrar(texto.length > 260 ? 'cartao' : tamanho === 'cartao' ? 'cartao' : 'passos'); if (P?.aoVivo !== id) return; desenhar(); clearTimeout(fimT);
    const some = () => { if (P?.aoVivo !== id) return; if (document.body.matches(':hover') || $('pdTexto').value || lendo) fimT = setTimeout(some, 5000); else sair(); };
    fimT = setTimeout(some, 12000 + texto.length * 75);   // dá tempo de ler
  }
  // com o ao vivo ligado, o rodapé mostra o que ela está ouvindo
  setInterval(() => { if (!pedModo) return; const v = window.RoboLive?.on; $('pdTexto').placeholder = v ? (RoboLive.ouvido || (RoboLive.estado === 'espera' ? 'Ao vivo em espera' : 'Ouvindo…')) : P?.pergunta ? ({ mensagem: 'Escreva ou fale a mensagem', nome: 'O nome que aparece no WhatsApp' }[P.pergunta] || 'www.seusite.com.br') : 'Outro pedido…'; document.body.classList.toggle('ouvindo', !!v); }, 300);
  // chamado pelo painel: um pedido começou (daqui, pelo ao vivo ou pela IA do robô)
  function ver(id, agora, fim) {
    if (agora) fechado = '';
    if (id === idAtual && P?.fim && !agora) return;
    if (id !== idAtual && fim && !agora) { idAtual = id; fechado = id; P = null; return; }   // pedido antigo, de antes de abrir a tela
    if (id !== idAtual) fechado = ''; idAtual = id; if (!timer || agora || P?.fim || P?.id !== id) atualizar();
  }

  /* ---------- botões ---------- */
  $('pdLer').onclick = () => { if (lendo) { parar(); rosto?.set('repouso'); } else ler(); };
  $('pdFechar').onclick = () => sair();
  $('pdCancelar').onclick = () => { parar(); sys('pedido_cancelar').finally(atualizar); };
  const textoPesquisa = c => [c.pontos.map(p => '- ' + p.texto + ' [' + p.fontes.map(i => i + 1).join(', ') + ']').join('\n'), ...c.divergencias.map(d => 'Discordam sobre ' + d.assunto + ':\n' + d.lados.map(l => '- ' + l.diz + ' [' + l.fontes.map(i => i + 1).join(', ') + ']').join('\n')), c.faltou && 'Faltou: ' + c.faltou, 'Fontes:\n' + c.fontes.map((f, i) => `[${i + 1}] ${f.titulo} — ${f.url}`).join('\n')];
  $('pdCopiar').onclick = async () => {
    const c = P?.cartao; if (!c) return;
    const t = [c.titulo, c.fala, ...(c.comparacao ? c.comparacao.linhas.map(l => `${l.item}: ${c.comparacao.a} = ${l.a}; ${c.comparacao.b} = ${l.b}`) : []), ...(c.tipo === 'pesquisa' ? textoPesquisa(c) : []), ...(c.secoes || []).map(s => (s.titulo ? s.titulo + '\n' : '') + s.texto)].filter(Boolean).join('\n\n');
    try { await sys('copiar_para_area_de_transferencia', { texto: t }); $('pdCopiar').textContent = 'Copiado'; } catch (_) { $('pdCopiar').textContent = 'Não copiou'; }
    setTimeout(() => { $('pdCopiar').textContent = 'Copiar'; }, 1600);
  };
  $('pdQual').onchange = e => sys('pedido_config', { motor: e.target.value }).catch(err => txt('pdMotor', err.message));
  $('pdTexto').addEventListener('keydown', async e => {
    if (e.key !== 'Enter' || e.isComposing) return; const t = e.target.value.trim(); if (!t) return;
    e.target.value = ''; parar(); txt('pdMotor', 'Entendendo…'); clearTimeout(fimT);
    try { const r = await sys('robo_perguntar', { texto: t }); if (r.pedido) return ver(r.pedido, true); window.__roboResposta = r.resposta; if (r.lista) window.__navRobo?.atualizar(); else txt('pdMotor', r.resposta); }
    catch (err) { txt('pdMotor', err.message); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && pedModo) { e.preventDefault(); if (lendo) parar(); else sair(); } });
  window.__pedRobo = { get pergunta() { return !!(P && P.pergunta); }, falar, ver, sair, ler, parar, estado: () => ({ pedModo, tamanho, lendo, id: idAtual, fechado }) };
})();
