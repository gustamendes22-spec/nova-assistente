/* NOVA — painel do ROBÔ: funciona com a NOVA completa fechada.
   Pergunta rápida, atalhos, volume e microfone, zona azul, monitor do PC, timers/alarmes e notas.
   (Usa as funções do entalhe: sys, $, esc, txt, S, big, drawTimers, drawWater.) */
(function () {
  'use strict';
  window.ROBO = { modoRobo: true, lembretes: [], atalhos: [] };
  const R = window.ROBO;

  /* ---------- estado do robô (com ou sem a NOVA completa) ---------- */
  let alarmeVisto = 0, bip = null, blocoMexido = 0, estavaTravada = null;
  async function roboEstado() {
    try { Object.assign(R, await sys('robo_estado', {})); } catch (_) { return; }
    const travada = !!R.bloqueada && !S.cerebro_ativo;
    $('trava').style.display = travada ? 'flex' : 'none'; $('askBox').style.display = travada ? 'none' : 'flex';
    if (travada && big && document.activeElement !== $('senhaRobo') && !$('senhaRobo').dataset.foco) { $('senhaRobo').dataset.foco = 1; setTimeout(() => $('senhaRobo').focus(), 400); }
    if (!travada) $('senhaRobo').dataset.foco = '';
    if (R.bloqueada !== estavaTravada) { const antes = estavaTravada; estavaTravada = R.bloqueada; if (antes && !R.bloqueada && big) { window.__roboResposta = '🔓 Desbloqueada.'; refreshBig(); } }
    desenharConfirmacao(); desenharTarefa(); desenharExtras();
    if (R.pedido) window.__pedRobo?.ver(R.pedido.id, false, R.pedido.fim);
    if (big) { desenharAtalhos(); desenharZona(); drawTimers(); drawWater(); }
    const b = $('bloco'); if (b && document.activeElement !== b && Date.now() - blocoMexido > 3000 && b.value !== (R.bloco || '')) b.value = R.bloco || '';
    // alarme/timer tocou: o robô pisca e apita (até 30 s ou até clicar)
    if (R.alarme && R.alarme.quando !== alarmeVisto) { alarmeVisto = R.alarme.quando; tocarAlarme(); }
    if (!R.alarme && bip) pararAlarme();
  }
  window.roboEstado = roboEstado;
  (function ciclo() { roboEstado().finally(() => setTimeout(ciclo, bip || R.confirmacao || (R.tarefa && /executando|planejando/.test(R.tarefa.status)) ? 900 : big ? 2500 : 4000)); })();

  /* ---------- confirmação (ações que não se desfazem): quem responde é ele, aqui ---------- */
  let confVista = 0;
  function desenharConfirmacao() {
    const c = R.confirmacao;
    $('confirmaBar').classList.toggle('on', !!c); document.body.classList.toggle('pergunta', !!c);
    if (!c) return;
    if (big && document.body.classList.contains('compacto')) $('bPainel').click();
    $('cfTxt').textContent = `❓ ${c.texto}${c.clique ? ' (só clicando)' : ''}${c.segundos ? ` (${c.segundos} s)` : ''}`;
    if (c.id !== confVista) { confVista = c.id; try { const a = new AudioContext(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 740; g.gain.value = .15; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .18); setTimeout(() => a.close(), 400); } catch (_) {} }
  }
  const responder = sim => { const c = R.confirmacao; if (!c) return; R.confirmacao = null; desenharConfirmacao(); sys('robo_confirmar', { id: c.id, sim }).finally(roboEstado); };
  $('cfSim').onclick = () => responder(true); $('cfNao').onclick = () => responder(false);

  /* ---------- tarefa autônoma: etapas, Pausar / Continuar / Cancelar ---------- */
  const ICO = { feita: '✓', fazendo: '⏳', travou: '✗', esperando: '·' };
  const ST_TXT = { planejando: 'planejando…', executando: 'fazendo', pausada: 'pausada', aguardando: 'esperando você', concluida: 'concluída ✓', cancelada: 'cancelada', falhou: 'não deu' };
  function desenharTarefa() {
    const t = R.tarefa; $('tarefaBox').classList.toggle('on', !!t); document.body.classList.toggle('tarefa', !!t);
    if (!t) return;
    const k = JSON.stringify(t); if ($('tarefaBox').dataset.k === k) return; $('tarefaBox').dataset.k = k;
    $('tfObj').textContent = '🤖 ' + t.objetivo; $('tfSt').textContent = ST_TXT[t.status] || t.status;
    $('tfEtapas').innerHTML = t.etapas.map((e, i) => `<span class="${e.estado}" title="${esc(e.texto)}">${ICO[e.estado] || '·'} ${i + 1}. ${esc(e.texto)}</span>`).join('');
    $('tfUlt').textContent = t.status === 'aguardando' ? '❓ ' + t.pergunta : t.motivo ? t.motivo : t.ultima ? 'Último passo: ' + t.ultima : '';
    $('tarefaBox').classList.toggle('aguardando', t.status === 'aguardando');
    const ativa = /executando|planejando/.test(t.status), parada = /pausada|aguardando/.test(t.status);
    $('tfPausar').style.display = ativa ? '' : 'none'; $('tfCont').style.display = parada ? '' : 'none'; $('tfCanc').style.display = ativa || parada ? '' : 'none';
  }
  $('tfPausar').onclick = () => sys('tarefa_pausar', {}).finally(roboEstado);
  $('tfCont').onclick = () => sys('tarefa_continuar', { resposta: $('tfResp').value.trim() || undefined }).then(() => { $('tfResp').value = ''; }).catch(e => { window.__roboResposta = '⚠ ' + e.message; }).finally(roboEstado);
  $('tfCanc').onclick = () => sys('tarefa_cancelar', {}).finally(roboEstado);
  $('tfResp').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.value.trim()) $('tfCont').click(); });

  function tocarAlarme() {
    document.body.classList.add('alarme');
    let n = 0; clearInterval(bip);
    const um = () => { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = n % 2 ? 660 : 880; g.gain.setValueAtTime(.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(.25, c.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + .35); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + .4); setTimeout(() => c.close(), 600); } catch (_) {} };
    um(); bip = setInterval(() => { if (++n > 24) return pararAlarme(); um(); }, 1200);
  }
  function pararAlarme() { clearInterval(bip); bip = null; document.body.classList.remove('alarme'); }
  $('pill').addEventListener('click', () => { if (bip || R.alarme) { pararAlarme(); R.alarme = null; sys('robo_alarme_ok', {}).catch(() => {}); } }, true);

  /* ---------- desbloqueio (a NOVA começa bloqueada quando o PC liga) ---------- */
  $('senhaRobo').addEventListener('keydown', async e => {
    if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); return; }
    if (e.key !== 'Enter') return;
    const senha = e.target.value; if (!senha) return; e.target.value = '';
    try { await sys('seg_desbloquear_senha', { senha }); window.__roboResposta = '🔓 Desbloqueada.'; e.target.blur(); await roboEstado(); refreshBig(); }
    catch (err) { window.__roboResposta = '⚠ ' + err.message; e.target.placeholder = '🔒 ' + err.message + ' Tente de novo (Enter)'; }
  });
  $('bRosto').onclick = () => sys('ui_comando', { cmd: 'abrir_nova' }).catch(() => {});

  /* ---------- pergunta rápida ---------- */
  window.ritmoRobo = async () => {
    try { $('ritmoLista').value = (await sys('pesquisa_lista_config')).modo; } catch (_) {}
  };
  $('ritmoLista').onchange = async e => {
    try { await sys('pesquisa_lista_config', { modo: e.target.value }); }
    catch (err) { window.__roboResposta = err.message; window.ritmoRobo(); }
  };
  $('enviarPedido').onclick = () => $('pergunta').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  for (const b of document.querySelectorAll('[data-pedido]')) b.onclick = () => {
    $('pergunta').value = b.dataset.pedido; $('pergunta').focus(); $('pergunta').select();
  };
  $('pergunta').addEventListener('keydown', async e => {
    if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); return; }
    if (e.key !== 'Enter' || e.isComposing || window.__roboPensando) return;
    const t = e.target.value.trim(); if (!t) return;
    e.target.value = ''; pedirRobo(t);
  });
  // escrito ou falado (robo-mic.js), o caminho é este
  async function pedirRobo(t) {
    let r = null; window.__roboPensando = true; window.__roboResposta = '“' + t + '”';
    try { r = await sys('robo_perguntar', { texto: t }); window.__roboResposta = r.resposta; if (r.lista) window.__navRobo?.atualizar(); if (r.pedido) window.__pedRobo?.ver(r.pedido, true); }
    catch (err) { r = { erro: window.__roboResposta = 'Não consegui: ' + err.message }; }
    window.__roboPensando = false; roboEstado(); loadTasks && loadTasks(); return r;
  }
  window.__pedirRobo = pedirRobo;

  /* ---------- atalhos favoritos ---------- */
  function desenharAtalhos() {
    const l = R.atalhos || [], box = $('listaAt');
    const k = JSON.stringify(l); if (box.dataset.k === k) return; box.dataset.k = k;
    box.innerHTML = l.length ? l.map(a => `<span class="chipw"><button class="chip" data-at="${esc(a.nome)}" title="${esc(a.alvo)}">${esc(a.nome)}</button><button class="x" data-del="${esc(a.nome)}" title="Apagar">✕</button></span>`).join(' ') : '<span class="sub">nenhum ainda — clique em ＋</span>';
    box.querySelectorAll('[data-at]').forEach(b => b.onclick = e => { if (e.target.dataset.del) return; sys('robo_atalho_abrir', { nome: b.dataset.at }).catch(err => { window.__roboResposta = '⚠ ' + err.message; }); });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = e => { e.stopPropagation(); sys('robo_atalho_apagar', { nome: b.dataset.del }).then(r => { R.atalhos = r.atalhos; desenharAtalhos(); }); });
  }
  $('atMais').onclick = () => { $('formAt').classList.toggle('on'); if ($('formAt').classList.contains('on')) $('atNome').focus(); };
  $('atEdit').onclick = () => $('atalhos').classList.toggle('editar');
  const salvarAt = () => sys('robo_atalho_salvar', { nome: $('atNome').value, alvo: $('atAlvo').value })
    .then(r => { R.atalhos = r.atalhos; $('atNome').value = ''; $('atAlvo').value = ''; $('formAt').classList.remove('on'); desenharAtalhos(); })
    .catch(err => { $('atAlvo').placeholder = '⚠ ' + err.message; });
  $('atOk').onclick = salvarAt;
  $('atAlvo').addEventListener('keydown', e => { if (e.key === 'Enter') salvarAt(); });

  /* ---------- volume e microfone ---------- */
  let volT = null;
  function pintarVol(v) {
    if (!v) return;
    if (document.activeElement !== $('vol')) $('vol').value = v.volume;
    $('bMudo').textContent = v.mudo ? '🔇' : '🔊'; $('bMudo').classList.toggle('on', !!v.mudo);
    $('bMic').classList.toggle('on', v.mic_mudo === true); $('bMic').title = v.mic_mudo ? 'Microfone DESLIGADO (clique para ligar)' : 'Microfone ligado (clique para desligar)';
  }
  const vol = (acao, valor) => sys('robo_volume', { acao, valor }).then(pintarVol).catch(() => {});
  $('vol').addEventListener('input', () => { clearTimeout(volT); volT = setTimeout(() => vol('definir', +$('vol').value), 250); });
  $('bMudo').onclick = () => vol('mudo'); $('bMic').onclick = () => vol('mic_mudo');

  /* ---------- zona azul ---------- */
  let zAdd = false, zDel = '';
  // no título do cartão: "pergunto às 09:45". Um clique abre os ajustes no lugar da lista de carros (o cartão é pequeno)
  let zPerg = null, zPergAberto = false;
  const lerPerg = a => sys('zona_azul_perguntas', a || {}).then(r => { zPerg = r; pintarPergunta(); });
  const falhou = e => { window.__roboResposta = '⚠ ' + e.message; };
  function pintarPergunta() {
    const tem = (R.zonaCarros || []).length > 0, b = $('zPergAbre'), p = zPerg;
    if (tem && !p) { zPerg = {}; lerPerg().catch(() => { zPerg = null; }); }
    const pronto = tem && p && p.hora; b.hidden = !pronto; if (!pronto) zPergAberto = false;
    $('cZona').classList.toggle('ajustes', zPergAberto); if (!pronto) return;
    const lig = p.ligado && (p.robo || p.telegram);
    b.textContent = zPergAberto ? 'voltar' : lig ? 'pergunto às ' + p.hora : 'não pergunto'; b.setAttribute('aria-expanded', zPergAberto);
    b.title = zPergAberto ? '' : lig ? `Pergunto se você estacionou às ${p.hora} (${[p.robo && 'robô', p.telegram && 'Telegram'].filter(Boolean).join(' e ')}). Clique para mudar.` : 'Clique para eu perguntar se você estacionou.';
    if (!zPergAberto || $('zonaPerg').contains(document.activeElement) && document.activeElement.id === 'zPergHora') return;
    const cx = (k, on, t) => `<label><input type="checkbox" data-zp="${k}" ${on ? 'checked' : ''}> ${t}</label>`;
    $('zonaPerg').innerHTML = `<div class="zph"><span>Perguntar às</span><input id="zPergHora" class="campo" value="${esc(p.hora)}" maxlength="5" aria-label="Hora da pergunta"></div>` +
      cx('robo', p.ligado && p.robo, 'aqui no robô') + cx('telegram', p.ligado && p.telegram, 'no Telegram') + cx('renovar', p.renovar, 'e antes de a vigia acabar') +
      `<small>${p.hora_de === 'fixa' ? '<button type="button" id="zPergAuto">aprender a hora sozinha</button>' : p.hora_de === 'aprendida' ? 'Hora aprendida pelos seus últimos dias.' : 'Vou acertando a hora pelos seus dias.'}</small>`;
    $('zonaPerg').querySelectorAll('[data-zp]').forEach(i => i.onchange = () => {
      const k = i.dataset.zp, v = { [k]: i.checked };
      if (k !== 'renovar') { const outro = k === 'robo' ? 'telegram' : 'robo'; if (!p.ligado) v[outro] = false; v.ligado = i.checked || !!(p.ligado && p[outro]); }
      lerPerg(v).catch(falhou);
    });
    $('zPergHora').onchange = e => { const v = e.target.value.trim(); e.target.blur(); lerPerg({ hora: v }).catch(x => { falhou(x); pintarPergunta(); }); };
    if ($('zPergAuto')) $('zPergAuto').onclick = () => lerPerg({ hora: 'automática' }).catch(falhou);
  }
  $('zPergAbre').onclick = () => { zPergAberto = !zPergAberto; pintarPergunta(); };
  function desenharZona() { pintarZona(); pintarPergunta(); }
  function pintarZona() {
    const z = R.zona, placa = R.placa || (z && z.placa) || '', cs = R.zonaCarros || [];
    const k = JSON.stringify([z, placa, cs, zAdd, zDel]); if ($('cZona').dataset.k === k) return; $('cZona').dataset.k = k;
    const feito = r => { window.__roboResposta = r && (r.erro || r.mensagem || r.resposta) || (r && r.precisa_login ? 'Abri o portal do eFácil: faça o login lá e clique de novo.' : 'Zona azul atualizada.'); $('cZona').dataset.k = ''; roboEstado(); };
    const erro = e => { window.__roboResposta = '⚠ ' + e.message; };
    const tiqArgs = v => { const hm = v.match(/^(\d{1,2})[:h](\d{2})?$/), mn = v.match(/^(\d{1,3})\s*(min|m)?$/i); return hm ? { ate: `${hm[1].padStart(2, '0')}:${hm[2] || '00'}` } : mn ? { minutos: +mn[1] } : { ate: v }; };
    const formAdd = '<div class="linha"><input id="zNovaPl" class="campo" placeholder="Placa" maxlength="8" style="flex:.8"><input id="zNovoAp" class="campo" placeholder="Apelido (ex.: carro da esposa)" maxlength="30"><button id="zAddOk" style="flex:none">OK</button><button id="zAddX" style="flex:none">✕</button></div>';
    const ligarAdd = () => {
      if (!$('zAddOk')) return;
      $('zAddX').onclick = () => { zAdd = false; $('cZona').dataset.k = ''; desenharZona(); };
      const ok = () => { const pl = $('zNovaPl').value.trim(); if (!pl) return $('zNovaPl').focus(); sys('zona_azul_carros', { adicionar: pl, apelido: $('zNovoAp').value.trim() }).then(r => { zAdd = false; feito({ resposta: 'Carro cadastrado: ' + pl.toUpperCase() + '.' }); }).catch(erro); };
      $('zAddOk').onclick = ok; $('zNovoAp').addEventListener('keydown', e => { if (e.key === 'Enter') ok(); }); setTimeout(() => $('zNovaPl').focus(), 50);
    };
    // VÁRIOS CARROS: uma linha por carro, cada um com o seu "Estacionei"/"Saí" e o tíquete escolhendo o carro
    if (cs.length > 1) {
      const nome = c => c.apelido ? `<b>${esc(c.apelido)}</b> <span style="opacity:.55;font-size:11px">${esc(c.placa)}</span>` : `<b>${esc(c.placa)}</b>`;
      $('zonaSt').innerHTML = cs.map(c => `<div class="zcar"><span class="zn">${c.ativo ? '<span style="color:#5fe38a">●</span>' : '<span style="opacity:.35">●</span>'} ${nome(c)}<small>${c.ativo ? `vigiando${c.ate ? ' até ' + esc(c.ate) : ''}${c.ultima ? ' · ✓' + esc(c.ultima) : ''}` : 'desligada'}${c.tiquete ? ' · tíq. ' + esc(c.tiquete) : ''}${c.ativo && c.erro ? ' · ⚠ ' + esc(c.erro) : ''}</small></span>` +
        `<button data-p="${esc(c.placa)}" class="${c.ativo ? 'zsai' : 'zvig main'}">${c.ativo ? 'Saí' : 'Estacionei'}</button><button data-del="${esc(c.placa)}" class="zdel" title="Tirar este carro">${zDel === c.placa ? 'Tirar?' : '✕'}</button></div>`).join('');
      $('zonaAcoes').innerHTML = (zAdd ? formAdd : '') +
        `<div class="linha"><select id="zTiqCar" class="campo" style="flex:1.1" title="Tíquete de qual carro">${cs.map(c => `<option value="${esc(c.placa)}" ${c.ativo && !cs.some(x => x !== c && x.ativo) ? 'selected' : ''}>${esc(c.apelido || c.placa)}</option>`).join('')}</select><input id="zTiq" class="campo" placeholder="Tíquete 60 min / 15:30" title="Tíquete: 60 min ou 15:30" maxlength="12"><button id="zTiqOk" style="flex:none">OK</button></div>`;
      if (!zAdd && cs.length < 4) $('zonaSt').insertAdjacentHTML('beforeend', '<div style="text-align:right;margin-top:2px"><span id="zMais" style="cursor:pointer;font-size:11px;opacity:.6" title="Cadastrar outro carro">+ outro carro</span></div>');
      $('zonaSt').querySelectorAll('.zvig').forEach(b => b.onclick = () => sys('zona_azul_estacionei', { placa: b.dataset.p }).then(feito).catch(erro));
      $('zonaSt').querySelectorAll('.zsai').forEach(b => b.onclick = () => sys('zona_azul_sai', { placa: b.dataset.p }).then(feito).catch(erro));
      $('zonaSt').querySelectorAll('.zdel').forEach(b => b.onclick = () => { if (zDel !== b.dataset.del) { zDel = b.dataset.del; $('cZona').dataset.k = ''; return desenharZona(); } zDel = ''; sys('zona_azul_carros', { remover: b.dataset.del }).then(() => feito({ resposta: 'Carro removido da zona azul.' })).catch(erro); });
      if ($('zMais')) $('zMais').onclick = () => { zAdd = true; $('cZona').dataset.k = ''; desenharZona(); };
      ligarAdd();
      const tiq = () => { const v = $('zTiq').value.trim(); if (!v) return; sys('zona_azul_tiquete', { ...tiqArgs(v), placa: $('zTiqCar').value }).then(feito).catch(erro); };
      $('zTiqOk').onclick = tiq; $('zTiq').addEventListener('keydown', e => { if (e.key === 'Enter') tiq(); });
      return;
    }
    // UM CARRO: igual antes (+ botão para cadastrar o segundo)
    let st;
    if (z && !z.soTiquete) st = `<span style="color:#5fe38a">●</span> Vigiando <b>${esc(z.placa)}</b> a cada ${z.a_cada_min || 2} min${z.ate ? ' até ' + esc(z.ate) : ''}.${z.ultima ? '<br>Última conferência: ' + esc(z.ultima) : ''}${z.tiquete ? '<br>Tíquete vence às <b>' + esc(z.tiquete) + '</b>' : ''}${z.erro ? '<br>⚠ ' + esc(z.erro) : ''}`;
    else if (z && z.soTiquete) st = `Tíquete vence às <b>${esc(z.tiquete)}</b> (aviso 10 min antes). Vigia de avisos desligada.`;
    else st = placa ? `Vigia desligada. Placa: <b>${esc(placa)}</b>.` : 'Vigia desligada. Diga a placa para começar.';
    $('zonaSt').innerHTML = st;
    const ativo = z && !z.soTiquete;
    $('zonaAcoes').innerHTML = (placa ? '' : '<input id="zPlaca" class="campo" placeholder="Placa (ex.: ABC1D23)" maxlength="8">') + (zAdd ? formAdd : '') +
      `<div class="linha">${ativo ? '<button id="zSai">Saí da vaga</button>' : '<button class="main" id="zVigia">Estacionei · vigiar</button>'}${placa && !zAdd ? '<button id="zMais" style="flex:none" title="Cadastrar outro carro">+ Carro</button>' : ''}</div>` +
      `<div class="linha"><input id="zTiq" class="campo" placeholder="Tíquete: 60 min ou 15:30" maxlength="12"><button id="zTiqOk" style="flex:none">OK</button></div>`;
    if ($('zVigia')) $('zVigia').onclick = () => { const p = $('zPlaca') ? $('zPlaca').value.trim() : ''; if (!placa && !p) { $('zPlaca').focus(); return; } sys('zona_azul_estacionei', p ? { placa: p } : {}).then(feito).catch(erro); };
    if ($('zSai')) $('zSai').onclick = () => sys('zona_azul_sai', {}).then(feito).catch(erro);
    if ($('zMais')) $('zMais').onclick = () => { zAdd = true; $('cZona').dataset.k = ''; desenharZona(); };
    ligarAdd();
    const tiq = () => { const v = $('zTiq').value.trim(); if (!v) return; sys('zona_azul_tiquete', tiqArgs(v)).then(feito).catch(erro); };
    $('zTiqOk').onclick = tiq; $('zTiq').addEventListener('keydown', e => { if (e.key === 'Enter') tiq(); });
  }

  /* ---------- monitor do PC ao vivo ---------- */
  let monT = null;
  async function roboMonitor() {
    clearTimeout(monT);
    if (!big || $('monitor').style.display === 'none') return;
    try {
      const m = await sys('robo_monitor', {});
      const barra = (rot, val, pct) => `<div class="m"><span><b>${rot}</b>${val}</span><div class="barra"><i class="${pct > 85 ? 'alto' : ''}" style="width:${Math.max(0, Math.min(100, pct || 0))}%"></i></div></div>`;
      const kb = v => v >= 1024 ? (v / 1024).toFixed(1) + ' MB/s' : v + ' KB/s';
      $('monitor').innerHTML = barra('Processador', m.cpu == null ? '…' : m.cpu + '%', m.cpu) +
        barra('Memória', `${m.memoria.usadaGB} de ${m.memoria.totalGB} GB`, m.memoria.pct) +
        (m.disco ? barra('Disco C:', `${m.disco.livreGB} GB livres`, 100 * (1 - m.disco.livreGB / m.disco.totalGB)) : '') +
        `<div class="m"><span><b>Rede</b>${m.rede ? `↓ ${kb(m.rede.descendoKBs)} · ↑ ${kb(m.rede.subindoKBs)}` : '…'}</span></div>` +
        `<div class="sub">Ligado há ${m.ligadoHa} h</div>`;
    } catch (_) {}
    monT = setTimeout(roboMonitor, 2000);
  }
  window.roboMonitor = roboMonitor;

  /* ---------- timers e alarmes (lembretes do PC: tocam mesmo com a NOVA fechada) ---------- */
  function quando(texto) {
    const t = texto.trim();
    let m = t.match(/^(\d+(?:[.,]\d+)?)\s*(segundos?|seg|s|minutos?|min|m|horas?|h)\b\s*(?:de\s+|para\s+|pra\s+)?(.*)$/i);
    if (m) { const n = +m[1].replace(',', '.'), u = m[2].toLowerCase(); const min = /^s/.test(u) ? n / 60 : /^h/.test(u) ? n * 60 : n;
      return { em_minutos: Math.max(0.1, +min.toFixed(2)), texto: m[3] || `Timer de ${m[1]} ${u}` }; }
    m = t.match(/^(?:alarme\s*)?(?:(?:às|as|a)\s*)?(\d{1,2})(?:[:h](\d{2})?|\s*h)\s*(?:h\b)?\s*(.*)$/i);
    if (m && +m[1] < 24 && (!m[2] || +m[2] < 60)) {
      const d = new Date(); d.setSeconds(0, 0); d.setHours(+m[1], +(m[2] || 0));
      if (d <= new Date()) d.setDate(d.getDate() + 1);
      const p = n => String(n).padStart(2, '0');
      return { data_hora: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`, texto: m[3] || `Alarme das ${p(+m[1])}:${p(+(m[2] || 0))}` };
    }
    return null;
  }
  window.__roboQuando = quando;   // para os testes
  $('novoTimer').addEventListener('keydown', async e => {
    if (e.key === 'Escape') { e.target.value = ''; e.target.blur(); return; }
    if (e.key !== 'Enter') return;
    const v = e.target.value.trim(); if (!v) return; e.target.value = '';
    const q = quando(v);
    try {
      if (q) { await sys('criar_lembrete', q); }
      else { window.__roboPensando = true; const r = await sys('robo_perguntar', { texto: 'Crie um lembrete: ' + v }); window.__roboResposta = r.resposta; }
    } catch (err) { e.target.value = v; e.target.placeholder = '⚠ ' + err.message; }
    window.__roboPensando = false; roboEstado();
  });

  /* ---------- notas ---------- */
  let blocoT = null;
  $('bloco').addEventListener('input', () => { blocoMexido = Date.now(); clearTimeout(blocoT); blocoT = setTimeout(() => sys('robo_bloco', { texto: $('bloco').value }).catch(() => {}), 700); });

  /* ---------- melhorias (ela sugere; o prompt vai pronto para colar no Claude) ---------- */
  let melh = null;
  const ICONE = { correcao: '🔧', melhoria: '✨', automacao: '🤖' };
  async function roboMelhorias(abriu) {
    try { melh = await sys('melhorias_ver', {}); } catch (_) { return; }
    $('mBadge').textContent = melh.novas ? String(melh.novas) : '';
    const box = $('melhorias'); if (box.style.display === 'none') return;
    const r = melh.relatorio;
    if (abriu && r && !r.visto) { sys('melhorias_marcar', { relatorio: r.id, estado: 'visto' }).catch(() => {}); $('mBadge').textContent = ''; }
    box.innerHTML = `<div class="cab"><label><input type="checkbox" id="mLig" ${melh.ligado ? 'checked' : ''}> Todo dia às</label><input type="time" id="mHora" value="${esc(melh.hora)}">
      <label><input type="checkbox" id="mTg" ${melh.telegram ? 'checked' : ''}> Telegram</label><button id="mGerar">${melh.gerando ? 'Analisando…' : 'Analisar agora'}</button></div>` +
      (!r ? '<div class="sub">Ainda não há relatório. Ele sai no horário acima, ou clique em "Analisar agora".</div>' :
        `<div class="res">${esc(r.data.split('-').reverse().join('/'))} · ${esc(r.resumo || '')}</div>` +
        (r.itens.length ? r.itens.map(i => `<div class="it ${i.estado}"><b>${ICONE[i.tipo] || '•'} ${esc(i.titulo)}</b>
          <small>${i.tipo === 'automacao' && i.pergunta ? `<span class="q">${esc(i.pergunta)}</span><br>` : ''}${esc(i.motivo)}</small>
          ${i.estado === 'copiado' ? '<span class="ok">✓ Prompt copiado: cole no Claude.</span> <button data-cp="' + i.id + '">Copiar de novo</button>'
            : i.estado === 'recusado' ? '<span class="sub">Descartada (não sugiro de novo).</span>'
            : `<button data-cp="${i.id}">${i.tipo === 'automacao' ? 'Sim, copiar prompt' : 'Copiar prompt'}</button> <button data-no="${i.id}">${i.tipo === 'automacao' ? 'Não' : 'Não quero'}</button>`}</div>`).join('')
          : '<div class="sub">Nada novo para melhorar hoje.</div>'));
    const marcar = (item, estado) => sys('melhorias_marcar', { relatorio: r.id, item, estado }).then(() => roboMelhorias()).catch(() => {});
    box.querySelectorAll('[data-cp]').forEach(b => b.onclick = async () => { const it = r.itens.find(x => x.id === b.dataset.cp);
      try { await sys('copiar_para_area_de_transferencia', { texto: it.prompt }); marcar(it.id, 'copiado'); } catch (e) { b.textContent = '⚠ ' + e.message; } });
    box.querySelectorAll('[data-no]').forEach(b => b.onclick = () => marcar(b.dataset.no, 'recusado'));
    const cfgM = () => sys('melhorias_config', { ligado: $('mLig').checked, hora: $('mHora').value, telegram: $('mTg').checked }).catch(() => {});
    $('mLig').onchange = cfgM; $('mHora').onchange = cfgM; $('mTg').onchange = cfgM;
    $('mGerar').onclick = async () => { if (melh.gerando) return; $('mGerar').textContent = 'Analisando…';
      try { await sys('melhorias_gerar', {}); } catch (e) { window.__roboResposta = '⚠ ' + e.message; } roboMelhorias(true); };
  }
  window.roboMelhorias = roboMelhorias;
  setInterval(() => roboMelhorias(), 60000); setTimeout(roboMelhorias, 2000);

  /* ---------- modo foco, área de transferência, pausa e desfazer ---------- */
  let zonaVista = '', recadoVisto = 0, focoFim = 0, eventoVisto = 0, aviso = null;   // aviso local: { texto, botoes:[{r, f, pri}] } (desfazer / tradução)
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const apito = (f = 660, n = 2) => { for (let i = 0; i < n; i++) setTimeout(() => { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = f + i * 220; g.gain.setValueAtTime(.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(.22, c.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + .3); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + .35); setTimeout(() => c.close(), 500); } catch (_) {} }, i * 260); };
  function desenharExtras() {
    const X = R.extras || {};
    // foco
    const f = X.foco;
    if (f) focoFim = f.pausado ? 0 : Date.now() + f.restante_s * 1000;
    $('focoBar').classList.toggle('on', !!f); $('focoBar').classList.toggle('pausa', !!(f && f.fase === 'pausa'));
    $('bFoco').textContent = (window.NovaCavalo?.ligado ? '' : '🍅 ') + (f ? (f.fase === 'pausa' ? 'Pausa' : 'Focando') : 'Foco');
    if (f) { $('fcPausar').textContent = f.pausado ? '▶' : '⏸'; tickFoco(); } else window.__focoTxt = '';
    // eventos (troca de fase, pausa do corpo): apita uma vez
    if (X.evento && X.evento.t !== eventoVisto) { const novo = eventoVisto !== 0 || Date.now() - X.evento.t < 8000; eventoVisto = X.evento.t; if (novo) { apito(X.evento.tipo === 'foco_pausa' || X.evento.tipo === 'pausa_corpo' ? 520 : 700, X.evento.tipo === 'foco_fim' ? 3 : 2); window.__roboResposta = X.evento.texto; } }
    // barra de avisos: o aviso local (desfazer/tradução) tem prioridade; depois a pausa do corpo; depois a área de transferência
    let a = aviso;
    const zp = R.zonaPergunta, bz = zp && (k => () => sys('zona_azul_responder', { id: zp.id, resposta: k }).then(r => { window.__roboResposta = r.resposta; }));
    if (zp && zp.id !== zonaVista) { zonaVista = zp.id; apito(587, 2); if (big && document.body.classList.contains('compacto')) $('bPainel').click(); }
    if (!a && zp) a = { texto: '🚗 ' + zp.texto, botoes: [...zp.botoes.map(b => ({ r: b.r, pri: b.pri, f: bz(b.k) })), { r: '✕', f: bz('x') }] };
    const rc = R.recado, brc = k => () => sys('robo_recado_botao', { id: rc.id, k }).then(r => { if (r.resposta) window.__roboResposta = r.resposta; });
    if (rc && rc.id !== recadoVisto) { recadoVisto = rc.id; if (rc.pergunta) { apito(587, 2); if (big && document.body.classList.contains('compacto')) $('bPainel').click(); } }
    if (!a && rc) a = { texto: rc.texto, botoes: [...rc.botoes.map(b => ({ r: b.r, pri: b.pri, f: brc(b.k) })), { r: '✕', f: brc('x') }] };
    if (!a && X.pausa) a = { texto: X.pausa.texto, botoes: [{ r: '✓ Pausei', pri: 1, f: () => sys('pausa_ok', {}) }, { r: 'Depois (15 min)', f: () => sys('pausa_adiar', { minutos: 15 }) }] };
    if (!a && X.sugestao) a = { texto: X.sugestao.texto, botoes: [...X.sugestao.acoes.map(x => ({ r: x.rotulo, pri: 1, f: () => acaoPrancheta(x.id) })), { r: '✕', f: () => sys('prancheta_acao', { acao: 'fechar' }) }] };
    const k = a ? a.texto + '|' + a.botoes.map(b => b.r).join() : '';
    $('avisoBar').classList.toggle('on', !!a); document.body.classList.toggle('barras', !!(a || f));
    if ($('avisoBar').dataset.k === k) return; $('avisoBar').dataset.k = k;
    if (!a) return;
    $('avTxt').innerHTML = a.html || esc(a.texto); $('avTxt').title = a.texto.length > 80 ? a.texto : '';
    $('avBts').innerHTML = a.botoes.map((b, i) => `<button data-i="${i}" class="${b.pri ? 'main' : ''}">${esc(b.r)}</button>`).join('');
    $('avBts').querySelectorAll('button').forEach(b => b.onclick = () => { const x = a.botoes[+b.dataset.i]; if (a === aviso) aviso = null; Promise.resolve(x.f && x.f()).catch(e => { window.__roboResposta = '⚠ ' + e.message; }).finally(roboEstado); });
  }
  function tickFoco() {
    const f = (R.extras || {}).foco; if (!f) return;
    const s = f.pausado ? f.restante_s : Math.max(0, (focoFim - Date.now()) / 1000);
    const t = `${f.fase === 'pausa' ? '☕ Pausa' : '🍅 Foco'} ${f.ciclos > 1 ? f.ciclo + '/' + f.ciclos + ' ' : ''}`;
    $('fcTxt').innerHTML = `${t}<b>${mmss(s)}</b>${f.pausado ? ' <small>(pausado)</small>' : ''}${f.tarefa ? ' · ' + esc(f.tarefa) : ''} <small>· hoje ${Math.round((R.extras || {}).foco_hoje_min || 0)} min</small>`;
    window.__focoTxt = `${t}${mmss(s)}${f.pausado ? ' ⏸' : ''}`;
  }
  setInterval(tickFoco, 1000);
  async function acaoPrancheta(id) {
    if (id !== 'traduzir') return sys('prancheta_acao', { acao: id });
    aviso = { texto: '🌎 Traduzindo…', botoes: [] }; desenharExtras();
    try {
      const r = await sys('prancheta_acao', { acao: 'traduzir' });
      aviso = { texto: r.traducao, html: `<span class="trad">${esc(r.traducao)}</span>`, botoes: [{ r: '📋 Copiar', pri: 1, f: () => sys('prancheta_acao', { acao: 'copiar', texto: r.traducao }) }, { r: '✕', f: () => {} }] };
    } catch (e) { aviso = { texto: '⚠ ' + e.message, botoes: [{ r: 'Ok', f: () => {} }] }; }
    desenharExtras();
  }
  $('bClaude').onclick = () => sys('claude_janela', { acao: 'alternar' }).catch(e => { window.__roboResposta = '⚠ ' + e.message; });
  $('bFoco').onclick = () => { if ((R.extras || {}).foco) return; sys('foco_iniciar', { minutos: 25, pausa: 5, ciclos: 4 }).catch(e => { window.__roboResposta = '⚠ ' + e.message; }).finally(roboEstado); };
  $('fcPausar').onclick = () => sys('foco_pausar', {}).finally(roboEstado);
  $('fcPular').onclick = () => sys('foco_pular', {}).finally(roboEstado);
  $('fcParar').onclick = () => sys('foco_parar', {}).then(r => { window.__roboResposta = `Foco parado. Hoje: ${Math.round(r.foco_hoje_min || 0)} min de foco.`; }).finally(roboEstado);
  // ↶ mostra o que vai desfazer e pede um Sim
  $('bDesfazer').onclick = async () => {
    let itens = []; try { itens = (await sys('desfazer_listar', {})).itens || []; } catch (_) {}
    if (!itens.length) { aviso = { texto: 'Nada recente para desfazer (só as últimas 24 h).', botoes: [{ r: 'Ok', f: () => {} }] }; return desenharExtras(); }
    // mostra um por vez (o mais recente primeiro); "Anterior" passa para o próximo do histórico
    const mostra = i => {
      const it = itens[i];
      const bts = [{ r: 'Desfazer', pri: 1, f: async () => { const r = await sys('desfazer_ultima', { id: it.id }); window.__roboResposta = r.desfeito ? '↶ Desfeito: ' + r.o_que : '⚠ ' + (r.motivo || 'não deu para desfazer'); try { loadTasks(); } catch (_) {} } }];
      if (i + 1 < itens.length) bts.push({ r: 'Anterior ›', f: () => setTimeout(() => mostra(i + 1), 0) });
      bts.push({ r: 'Não', f: () => {} });
      aviso = { texto: `↶ ${itens.length > 1 ? `(${i + 1}/${itens.length}) ` : ''}Desfazer: ${it.o_que} (${it.quando})?`, botoes: bts };
      desenharExtras();
    };
    mostra(0);
  };

  window.roboRefreshBig = () => { roboEstado(); vol('ler'); if ($('monitor').style.display !== 'none') roboMonitor(); };
  RoboLive.mudou = () => { try { pollState(); } catch (_) {} };
  RoboLive.depoisFerramenta = () => { roboEstado(); try { loadTasks(); } catch (_) {} };
})();
