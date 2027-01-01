/* NOVA (celular) — SINCRONIA COM O PC e TELA DA AGENDA.
   • O PC é o centro (src/sincronia.js). O celular guarda uma cópia dos dados do PC (agenda e prazos, lembretes, memória,
     notas e tarefas) e uma fila com o que você mudou aqui. Ao sincronizar, manda a fila, o PC aplica e devolve tudo atualizado.
   • Sem o PC por perto (fora de casa), tudo continua funcionando com a cópia; as mudanças esperam na fila.
   • O pedido sai cifrado pelo lado nativo (Sincronia.java) com a chave do código de pareamento, guardado no cofre do Android.
   Usa de nova.js: window.NOVA (ls, addMsg, responder…) e window.NOVA_DADOS (lembretes e memória locais). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const N = window.NovaNative || null, NV = window.NOVA, D = window.NOVA_DADOS;
  if (!NV || !D) return;
  const { ls } = NV;
  const pad = n => String(n).padStart(2, '0');
  const dia = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const maisDias = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return dia(d); };
  const sem = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const novoId = () => { const a = new Uint8Array(9); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.random() * 256; }); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); };
  const I = window.ICO;
  const VAZIO = { compromissos: [], prazos: [], lembretes: [], memoria: [], notas: [], tarefas: [] };

  let dados = Object.assign({}, VAZIO, ls.get('pc', {}));
  let fila = ls.get('pcFila', []);
  const salvar = () => { ls.set('pc', dados); ls.set('pcFila', fila); };
  const endereco = () => String(ls.get('pcEndereco', '') || '').trim();
  const pareado = () => { try { return !!(N && N.sincTem && N.sincTem()) && !!endereco(); } catch (_) { return false; } };

  /* ---------- fila de mudanças (aplica já na cópia, para a tela e a IA verem na hora) ---------- */
  function op(col, tipo, id, d) {
    const oid = novoId(), o = { oid, col, op: tipo, dados: d || {} };
    if (id != null) o.id = id;
    fila.push(o); while (fila.length > 500) fila.shift();
    otimista(o); salvar(); pintar(); logo();
    return o;
  }
  function otimista(o) {
    if (o.col === 'compras' && Array.isArray(dados.compras)) { const d = o.dados || {}, L = dados.compras; if (o.op === 'criar') { let l = L.find(x => x.id === d.lista || x.nome === d.lista); if (!l) L.push(l = { id: 'tmp:l' + o.oid, nome: d.lista, itens: [] }); l.itens.push({ id: 'tmp:' + o.oid, nome: d.nome, quantidade: d.quantidade || 1, comprado: false }); } else for (const l of L) { const i = l.itens.find(x => x.id === o.id); if (!i) continue; if (o.op === 'apagar') l.itens = l.itens.filter(x => x !== i); else i.comprado = !d.desfazer; } return; }
    if (o.col === 'estudo' && dados.estudo) { const e = dados.estudo, d = o.dados || {}; if (o.op === 'cartao') { e.cartoes = e.cartoes.filter(c => c.id !== o.id); return; } for (const m of e.modulos) for (const a of m.aulas) if (a.id === o.id && a.feita !== !d.desfazer) { a.feita = !d.desfazer; e.progresso.feitas += d.desfazer ? -1 : 1; } if (!d.desfazer) for (const k of ['hoje', 'atrasados']) e[k] = e[k].filter(i => i.ref !== o.id); return; }
    const l = dados[o.col]; if (!Array.isArray(l)) return;
    const d = o.dados || {}, it = o.id != null ? l.find(x => x.id === o.id) : null;
    if (o.op === 'criar') {
      const novo = { id: 'tmp:' + o.oid, pendente: true, ...d };
      if (o.col === 'compromissos') Object.assign(novo, { origem: 'local', hora: d.hora || '', dia_todo: !d.hora });
      if (o.col === 'prazos') Object.assign(novo, { situacao: d.data < dia() ? 'atrasado' : d.data === dia() ? 'hoje' : 'folga' });
      if (o.col === 'ideias') l.unshift(novo); else if (o.col === 'notas') { novo.quando = new Date().toISOString(); l.unshift(novo); } else l.push(novo);
    } else if (o.op === 'editar' && it) Object.assign(it, d, { pendente: true });
    else if (o.op === 'apagar') dados[o.col] = l.filter(x => x !== it);
    else if (o.op === 'concluir' && it) { if (o.col === 'tarefas') it.feita = !d.desfazer; else if (o.col === 'prazos') { it.concluido = !d.desfazer; it.situacao = d.desfazer ? it.situacao : 'concluido'; } else it.feito = !d.desfazer; it.pendente = true; }
  }

  /* ---------- sincronizar ---------- */
  let rodando = null, tLogo = 0, ultimoErro = '';
  function logo() { clearTimeout(tLogo); tLogo = setTimeout(() => agora().catch(() => {}), 1500); }
  function agora() {
    if (rodando) return rodando;
    if (!pareado()) return Promise.resolve({ ok: false, erro: 'não pareado' });
    rodando = (async () => {
      try {
        migrar();
        const enviados = fila.slice(0, 200), nonce = novoId();
        const pedido = { ts: Date.now(), nonce, aparelho: 'celular', ops: enviados };
        try { const tk = N.pushToken && N.pushToken(); if (tk) pedido.push_token = tk; } catch (_) {}
        const r = await NV.esperar(id => N.sincronizar(id, endereco(), JSON.stringify(pedido)), 30000);
        if (r.status !== 200) throw new Error(r.status === 401 ? 'o código de pareamento não confere (gere um novo no PC)' : r.status === 409 ? 'o PC não está pareado' : r.status === 400 ? (r.texto || 'pedido recusado') + '' : (r.texto || 'sem resposta do PC'));
        const res = JSON.parse(r.texto);
        if (res.nonce !== nonce) throw new Error('resposta trocada');
        const feitos = new Set(enviados.map(o => o.oid));
        fila = fila.filter(o => !feitos.has(o.oid));
        const porOid = {}; (res.resultados || []).forEach(x => { porOid[x.oid] = x; });
        dados = Object.assign({}, VAZIO, res.dados || {});
        // o que ainda está na fila (chegou depois do envio) continua aparecendo
        fila.forEach(otimista);
        reconciliarLembretes(porOid); reconciliarMemoria(); firebase(res.dados && res.dados.firebase);
        ls.set('pcUltimo', new Date().toISOString()); ls.set('pcPc', res.pc || 'PC'); ultimoErro = '';
        salvar(); pintar(); widget();
        const falhas = (res.resultados || []).filter(x => !x.ok);
        return { ok: true, enviados: enviados.length, falhas: falhas.map(x => x.erro), pc: res.pc };
      } catch (e) { ultimoErro = e.message; pintar(); return { ok: false, erro: e.message }; }
      finally { rodando = null; }
    })();
    return rodando;
  }

  // Firebase: o PC manda a configuração pública; o app inicia e gera o token, que volta ao PC na próxima sincronia
  function firebase(fb) {
    if (!fb || !N || !N.pushConfigurar) return;
    const k = JSON.stringify(fb), tinha = N.pushToken && N.pushToken();
    if (k === ls.get('pcFirebase', '') && tinha) return;
    try { N.pushConfigurar(fb.appId, fb.apiKey, fb.projectId, fb.senderId || ''); } catch (_) { return; }
    ls.set('pcFirebase', k);
    if (!tinha) setTimeout(() => { if (N.pushToken && N.pushToken()) agora().catch(() => {}); }, 8000);
  }
  const estadoPush = () => { try { return N && N.pushEstado ? N.pushEstado() : ''; } catch (_) { return ''; } };

  // na primeira sincronia, o que já estava só no celular (lembretes futuros e memória) vai para o PC
  function migrar() {
    if (ls.get('pcMigrado', false)) return;
    ls.set('pcMigrado', true);
    D.lembretes.forEach(l => { if (!l.pc && !l.oid && l.quando > Date.now() + 30e3) { const o = op('lembretes', 'criar', null, { texto: l.texto, quando: l.quando }); l.oid = o.oid; } });
    D.memoria.forEach(t => { if (!dados.memoria.some(m => sem(m.texto) === sem(t))) op('memoria', 'criar', null, { texto: t, categoria: 'outro' }); });
    D.salvarLembretes();
  }

  // lembretes: o PC manda a lista; aqui cada um precisa de um número para o alarme do Android
  function reconciliarLembretes(porOid) {
    const local = D.lembretes; let mudou = false;
    local.forEach(l => { if (l.oid && porOid[l.oid] && porOid[l.oid].ok && porOid[l.oid].id) { l.pc = porOid[l.oid].id; delete l.oid; } });
    const pendentes = new Set(fila.filter(o => o.col === 'lembretes' && o.op === 'criar').map(o => o.oid));
    const novo = [];
    for (const p of dados.lembretes) {
      if (String(p.id).startsWith('tmp:')) continue;   // ainda na fila: o alarme já está no item local
      let l = local.find(x => x.pc === p.id);
      if (!l) { l = { id: D.novoIdAlarme(), pc: p.id }; mudou = true; }
      if (l.quando !== p.quando || l.texto !== p.texto) { l.quando = p.quando; l.texto = p.texto; l.agendar = true; }
      novo.push(l);
    }
    for (const l of local) {
      if (novo.includes(l)) continue;
      if (!l.pc && l.oid && pendentes.has(l.oid)) { novo.push(l); continue; }   // criado aqui, ainda não chegou ao PC
      if (!l.pc && !l.oid && !ls.get('pcMigrado', false)) { novo.push(l); continue; }
      try { N && N.cancelarLembrete && N.cancelarLembrete(String(l.id)); } catch (_) {}
      mudou = true;
    }
    for (const l of novo) if (l.agendar) { delete l.agendar; mudou = true; try { N && N.agendar && N.agendar(String(l.id), String(l.quando), l.texto); } catch (_) {} }
    if (mudou || novo.length !== local.length) { D.lembretes = novo; D.salvarLembretes(); }
  }
  function reconciliarMemoria() {
    const pend = fila.filter(o => o.col === 'memoria' && o.op === 'criar').map(o => o.dados.texto);
    D.memoria = [...pend.reverse(), ...dados.memoria.filter(m => !String(m.id).startsWith('tmp:')).map(m => m.texto)];
    D.salvarMemoria();
  }

  /* ---------- o que a NOVA (IA) usa ---------- */
  const hojeTxt = () => dia();
  function doDia(d) { return dados.compromissos.filter(c => c.data === d && !c.cancelado).sort((a, b) => (a.hora || '00').localeCompare(b.hora || '00')); }
  function resumoAgenda(dias = 2) {
    const partes = [];
    for (let i = 0; i < dias; i++) {
      const d = maisDias(hojeTxt(), i), l = doDia(d);
      const rot = i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : d.split('-').reverse().join('/');
      partes.push(`${rot}: ${l.length ? l.map(c => `${c.dia_todo || !c.hora ? 'dia todo' : c.hora} ${c.titulo}${c.local ? ' (' + c.local + ')' : ''}${c.feito ? ' [feito]' : ''}`).join('; ') : 'nada marcado'}`);
    }
    const pz = dados.prazos.filter(p => !p.concluido && ['atrasado', 'hoje', 'urgente', 'semana'].includes(p.situacao)).slice(0, 6);
    if (pz.length) partes.push('Prazos próximos: ' + pz.map(p => `${p.titulo} até ${String(p.data).split('-').reverse().join('/')}${p.situacao === 'atrasado' ? ' (ATRASADO)' : ''}`).join('; '));
    const tf = dados.tarefas.filter(t => !t.feita).slice(0, 8);
    if (tf.length) partes.push('Tarefas abertas: ' + tf.map(t => t.texto).join('; '));
    return partes.join('. ');
  }
  function contexto() {
    const ult = ls.get('pcUltimo', '');
    const quando = ult ? `cópia da NOVA do PC, atualizada em ${new Date(ult).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'ainda sem sincronizar com o PC';
    const e = dados.estudo; return `AGENDA (${quando}): ${resumoAgenda(2)}. ` + (e ? `ESTUDO: ${e.tema}, ${e.progresso.feitas} de ${e.progresso.total} aulas. ` : '');
  }
  const TOOLS = [
    { name: 'ver_agenda', description: 'Mostra compromissos e prazos de um período (a agenda é a mesma da NOVA do PC). Use para "o que tenho sexta", "minha semana".', parameters: { type: 'OBJECT', properties: { de: { type: 'STRING', description: 'AAAA-MM-DD (padrão hoje)' }, dias: { type: 'INTEGER', description: 'quantos dias (padrão 1, máx 31)' } } } },
    { name: 'criar_compromisso', description: 'Marca um compromisso na agenda (vai para a agenda do PC também).', parameters: { type: 'OBJECT', properties: { titulo: { type: 'STRING' }, data: { type: 'STRING', description: 'AAAA-MM-DD' }, hora: { type: 'STRING', description: 'HH:MM (vazio = dia todo)' }, hora_fim: { type: 'STRING' }, local: { type: 'STRING' } }, required: ['titulo', 'data'] } },
    { name: 'criar_prazo', description: 'Anota um prazo (algo que precisa estar pronto até uma data).', parameters: { type: 'OBJECT', properties: { titulo: { type: 'STRING' }, data: { type: 'STRING', description: 'AAAA-MM-DD' } }, required: ['titulo', 'data'] } },
    { name: 'criar_tarefa', description: 'Cria uma tarefa (lista de afazeres, igual à do PC).', parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING' }, data: { type: 'STRING', description: 'AAAA-MM-DD, opcional' } }, required: ['texto'] } },
    { name: 'concluir_tarefa', description: 'Marca uma tarefa ou um prazo como feito.', parameters: { type: 'OBJECT', properties: { qual: { type: 'STRING' } }, required: ['qual'] } },
    { name: 'anotar', description: 'Guarda uma nota rápida (vai para as notas do PC).', parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING' } }, required: ['texto'] } },
    { name: 'ver_notas_tarefas', description: 'Lista as notas e as tarefas abertas.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'consultar_memoria', description: 'Procura na memória da NOVA (o que ela sabe sobre ele, a mesma do PC) por um assunto.', parameters: { type: 'OBJECT', properties: { busca: { type: 'STRING' } }, required: ['busca'] } },
  ];
  const lerData = s => { s = String(s || '').trim(); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
  const lerHora = s => { const m = String(s || '').trim().match(/^(\d{1,2})(?::|h)?(\d{2})?$/); if (!m || +m[1] > 23 || +(m[2] || 0) > 59) return null; return `${pad(+m[1])}:${pad(+(m[2] || 0))}`; };
  function executar(nome, a) {
    a = a || {};
    switch (nome) {
      case 'ver_agenda': {
        const de = lerData(a.de) || hojeTxt(), n = Math.max(1, Math.min(31, +a.dias || 1)), ate = maisDias(de, n - 1);
        const comp = dados.compromissos.filter(c => c.data >= de && c.data <= ate && !c.cancelado).sort((x, y) => (x.data + (x.hora || '')).localeCompare(y.data + (y.hora || '')))
          .map(c => ({ data: c.data, hora: c.hora || 'dia todo', titulo: c.titulo, local: c.local || undefined, feito: c.feito || undefined }));
        const pz = dados.prazos.filter(p => !p.concluido && p.data <= ate).map(p => ({ titulo: p.titulo, ate: p.data, situacao: p.situacao }));
        return { de, ate, compromissos: comp, prazos: pz, atualizado: ls.get('pcUltimo', '') || 'nunca sincronizado' };
      }
      case 'criar_compromisso': {
        const data = lerData(a.data); if (!data) return { ok: false, erro: 'data inválida (AAAA-MM-DD)' };
        const hora = a.hora ? lerHora(a.hora) : ''; if (a.hora && !hora) return { ok: false, erro: 'hora inválida (HH:MM)' };
        const d = { titulo: String(a.titulo || '').slice(0, 160), data }; if (!d.titulo) return { ok: false, erro: 'sem título' };
        if (hora) { d.hora = hora; const f = a.hora_fim ? lerHora(a.hora_fim) : ''; if (f) d.hora_fim = f; } else d.dia_todo = true;
        if (a.local) d.local = String(a.local).slice(0, 120);
        op('compromissos', 'criar', null, d); return { ok: true, marcado: d, sincroniza: pareado() ? 'vai para o PC agora' : 'vai para o PC quando parear/sincronizar' };
      }
      case 'criar_prazo': { const data = lerData(a.data); if (!data || !a.titulo) return { ok: false, erro: 'precisa de título e data AAAA-MM-DD' }; op('prazos', 'criar', null, { titulo: String(a.titulo).slice(0, 160), data }); return { ok: true }; }
      case 'criar_tarefa': { const t = String(a.texto || '').trim(); if (!t) return { ok: false }; const d = { texto: t.slice(0, 200) }; const dt = lerData(a.data); if (dt) d.data = dt; op('tarefas', 'criar', null, d); return { ok: true, tarefa: t }; }
      case 'concluir_tarefa': {
        const q = sem(a.qual); const t = dados.tarefas.find(x => !x.feita && (sem(x.texto).includes(q) || q.includes(sem(x.texto))));
        if (t) { op('tarefas', 'concluir', t.id); return { ok: true, concluida: t.texto }; }
        const p = dados.prazos.find(x => !x.concluido && (sem(x.titulo).includes(q) || q.includes(sem(x.titulo))));
        if (p) { op('prazos', 'concluir', p.id); return { ok: true, prazo_concluido: p.titulo }; }
        return { ok: false, erro: 'não achei essa tarefa' };
      }
      case 'anotar': { const t = String(a.texto || '').trim(); if (!t) return { ok: false }; op('notas', 'criar', null, { texto: t.slice(0, 2000) }); return { ok: true }; }
      case 'ver_notas_tarefas': return { notas: dados.notas.slice(0, 15).map(n => n.texto), tarefas: dados.tarefas.filter(t => !t.feita).map(t => t.texto + (t.data ? ` (${t.data})` : '')) };
      case 'consultar_memoria': { const ps = sem(a.busca).split(' ').filter(w => w.length > 2); const l = D.memoria.filter(m => ps.some(w => sem(m).includes(w))).slice(0, 12); return { encontrados: l }; }
    }
    return window.Sinc && window.Sinc.extras ? window.Sinc.extras(nome, a) : undefined;
  }

  // as ferramentas entram na lista da IA (Groq, Gemini e Live)
  NV.TOOLS.push(...TOOLS);
  if (NV.GROQ_TOOLS) NV.GROQ_TOOLS.push(...TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: NV.oai(t.parameters) } })));

  /* ---------- lembretes e memória criados pela IA/tela do celular ---------- */
  const ganchos = {
    lembreteCriado(l) { if (!ls.get('pcMigrado', false) && !pareado()) return; const o = op('lembretes', 'criar', null, { texto: l.texto, quando: l.quando }); l.oid = o.oid; D.salvarLembretes(); },
    lembreteApagado(l) { if (l.pc) op('lembretes', 'apagar', l.pc); else if (l.oid) { const i = fila.findIndex(o => o.oid === l.oid); if (i >= 0) { fila.splice(i, 1); salvar(); } } },
    memoriaCriada(t) { if (!ls.get('pcMigrado', false) && !pareado()) return; op('memoria', 'criar', null, { texto: t, categoria: 'outro' }); },
    memoriaApagada(t) { const m = dados.memoria.find(x => sem(x.texto) === sem(t)); if (m) op('memoria', 'apagar', m.id); else { const i = fila.findIndex(o => o.col === 'memoria' && o.op === 'criar' && sem(o.dados.texto) === sem(t)); if (i >= 0) { fila.splice(i, 1); salvar(); } } },
  };

  /* ---------- widget: a próxima coisa da agenda ---------- */
  function widget() {
    if (!N || !N.widgetTexto) return;
    const agora = new Date(), hhmm = `${pad(agora.getHours())}:${pad(agora.getMinutes())}`, h = hojeTxt(), am = maisDias(h, 1);
    const prox = dados.compromissos.filter(c => !c.cancelado && !c.feito && (c.data > h || (c.data === h && (!c.hora || c.hora >= hhmm)))).sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || '')))[0];
    const pz = dados.prazos.find(p => !p.concluido && (p.situacao === 'atrasado' || p.situacao === 'hoje'));
    let t = prox ? `${prox.data === h ? 'Hoje' : prox.data === am ? 'Amanhã' : prox.data.split('-').reverse().slice(0, 2).join('/')}${prox.hora ? ' ' + prox.hora : ''} · ${prox.titulo}` : 'Nada marcado nos próximos dias';
    if (pz) t += ` · prazo: ${pz.titulo}`;
    try { N.widgetTexto(t); } catch (_) {}
    // a notificação fixa escolhe o próximo sozinha, mesmo com o app fechado: recebe os dos próximos dias
    if (N.fixaAgenda) try { N.fixaAgenda(JSON.stringify(dados.compromissos.filter(c => !c.cancelado && !c.feito && c.data >= h && c.data <= maisDias(h, 60)).sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || ''))).slice(0, 40).map(c => ({ q: new Date(`${c.data}T${c.hora || '00:00'}:00`).getTime(), dia: !c.hora, t: String(c.titulo || '').slice(0, 80) })))); } catch (_) {}
  }

  /* ---------- tela da Agenda ---------- */
  const tela = document.createElement('div'); tela.id = 'agenda';
  tela.innerHTML = `<div class="agTopo"><h1 id="agTit">Agenda</h1><button id="agSync" class="so" aria-label="Sincronizar">${I.sinc}</button></div><span id="agStatus"></span>
    <div class="agAbas" id="agAbas"></div><div id="agCorpo"></div>`;
  document.body.appendChild(tela);
  const ABAS = [['agenda', 'Agenda'], ['prazos', 'Prazos'], ['tarefas', 'Tarefas'], ['notas', 'Notas'], ['lembretes', 'Lembretes'], ['memoria', 'Memória']];
  let aba = 'agenda', diaSel = '', mudaHora = '';   // dia escolhido na faixa (vazio = hoje); compromisso com a hora aberta para mudar
  $('agAbas').innerHTML = ABAS.map(([k, r]) => `<button data-aba="${k}">${r}</button>`).join('');
  $('agAbas').addEventListener('click', e => { const b = e.target.closest('[data-aba]'); if (b) { aba = b.dataset.aba; pintar(); } });
  $('agSync').addEventListener('click', async () => { $('agSync').classList.add('gira'); const r = await agora(); $('agSync').classList.remove('gira'); if (!r.ok) pintar(); });
  const aberta = () => tela.classList.contains('on');
  function abrir(qual) { window.Telas.ir('agenda', qual); }
  function fechar() { window.Telas.ir('conversa'); }
  window.Telas.registrar('agenda', { abrir(qual) { if (qual) aba = qual; diaSel = mudaHora = ''; tela.classList.add('on'); pintar(); if (pareado()) agora().catch(() => {}); }, fechar() { tela.classList.remove('on'); } });
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const rotDia = d => { const h = hojeTxt(); if (d === h) return 'Hoje'; if (d === maisDias(h, 1)) return 'Amanhã'; if (d === maisDias(h, -1)) return 'Ontem'; const x = new Date(d + 'T12:00'); return `${DIAS[x.getDay()]}, ${pad(x.getDate())}/${pad(x.getMonth() + 1)}`; };
  const diaInteiro = d => { const t = new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', ''); return t.charAt(0).toUpperCase() + t.slice(1); };
  const minu = h => +h.slice(0, 2) * 60 + +h.slice(3, 5), emQuanto = (h, agora) => { const n = minu(h) - minu(agora); return n <= 0 ? 'Agora' : n < 60 ? `Daqui a ${n} min` : `Daqui a ${Math.floor(n / 60)} h${n % 60 ? ' ' + n % 60 : ''}`; };
  function status() {
    const ult = ls.get('pcUltimo', ''), nf = fila.length;
    if (!pareado()) return `<span class="nao">não pareado com o PC</span>${nf ? ` · ${nf} mudança(s) esperando` : ''}`;
    let s = ult ? `PC: ${new Date(ult).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : 'nunca sincronizou';
    if (nf) s += ` · ${nf} esperando`;
    if (ultimoErro) s += ` · <span class="nao">${esc(ultimoErro)}</span>`;
    return s;
  }
  const linha = (txt, sub, botoes, cls) => `<div class="agItem ${cls || ''}"><div class="agTxt"><div>${txt}</div>${sub ? `<small>${sub}</small>` : ''}</div>${botoes || ''}</div>`;
  const bt = (ac, id, r) => `<button data-ac="${ac}" data-id="${esc(id)}">${r}</button>`;
  function pintar() {
    if (window.Sinc && window.Sinc.aoMudar) window.Sinc.aoMudar();
    if (!aberta()) return;
    $('agStatus').innerHTML = status();
    tela.querySelectorAll('[data-aba]').forEach(b => b.classList.toggle('on', b.dataset.aba === aba));
    let h = ''; $('agTit').textContent = aba === 'agenda' ? diaInteiro(diaSel || hojeTxt()) : ABAS.find(a => a[0] === aba)[1];
    if (aba === 'agenda') {
const hj = hojeTxt(), sel = diaSel && diaSel >= hj ? diaSel : hj, L = dados.compromissos.filter(c => c.data >= sel && !c.cancelado).sort((a, b) => (a.data + (a.hora || '')).localeCompare(b.data + (b.hora || ''))), doSel = L.filter(c => c.data === sel), depois = L.filter(c => c.data > sel), x = new Date(), hm = `${pad(x.getHours())}:${pad(x.getMinutes())}`;
      h += `<div class="sem">${[0, 1, 2, 3, 4, 5, 6].map(n => { const d = maisDias(hj, n), q = doDia(d).filter(c => !c.feito).length, y = new Date(d + 'T12:00'); return `<button data-pula="${d}" aria-pressed="${d === sel}" class="${d === sel ? 'on' : ''}"><small>${n ? DIAS[y.getDay()] : 'hoje'}</small><b>${y.getDate()}</b><i>${q ? '<u></u>'.repeat(Math.min(q, 4)) : ''}</i></button>`; }).join('')}</div>`;
      const meu = c => c.origem !== 'google' && !String(c.id).startsWith('tmp:'), sub = c => [c.local, c.origem === 'google' ? 'Google Agenda' : '', c.pendente ? 'esperando o PC' : ''].filter(Boolean).join(', ');
      const item = c => linha(`<span class="agHora">${c.hora ? esc(c.hora) : 'dia todo'}</span> ${esc(c.titulo)}`, esc(sub(c)), meu(c) ? bt(c.feito ? 'desfazerComp' : 'feitoComp', c.id + '|' + c.data, c.feito ? 'Desfazer' : I.ok) + bt('apagarComp', c.id, I.lixo) : '', c.feito ? 'feito' : '');
      // o próximo de hoje vai na folha branca, com o que dá para fazer com ele
      const vez = sel === hj ? doSel.find(c => c.hora && !c.feito && (c.hora_fim || c.hora) >= hm) : null;
      if (vez) h += `<section class="agAgora"><p>${emQuanto(vez.hora, hm)}</p><h2>${esc(vez.hora)} ${esc(vez.titulo)}</h2>${sub(vez) ? `<p>${esc(sub(vez))}</p>` : ''}${!meu(vez) ? '' : mudaHora === vez.id ? `<form data-novo="hora" data-id="${esc(vez.id)}"><input type="time" name="hora" value="${esc(vez.hora)}" required aria-label="Nova hora"><button class="bt vez">Salvar</button></form>` : `<div><button class="bt vez" data-ac="feitoComp" data-id="${esc(vez.id + '|' + vez.data)}">Já fiz</button>${vez.repetir && vez.repetir !== 'nenhum' ? '' : `<button class="bt" data-ac="mudaHora" data-id="${esc(vez.id)}">Mudar a hora</button>`}<button class="so" data-ac="apagarComp" data-id="${esc(vez.id)}" aria-label="Apagar">${I.lixo}</button></div>`}</section>`;
      h += doSel.filter(c => c !== vez).map(item).join(''); if (!doSel.length) h += `<div class="agVazio">${pareado() || L.length ? 'Nada marcado neste dia.' : 'Nada marcado. Ligue com a NOVA do PC, em Ajustes, para ver a agenda de lá.'}</div>`;
      h += `<label class="agMarca" for="agFrase">Marcar do seu jeito</label><form class="agNovo frase" data-novo="frase"><input id="agFrase" name="frase" placeholder="dentista terça às 9h" autocomplete="off" enterkeyhint="done"><button aria-label="Marcar">${I.mais}</button><p id="agEntendi"></p></form>`;
      let ult = ''; if (depois.length) h += '<h3>Depois</h3>'; for (const c of depois.slice(0, 120)) { if (c.data !== ult) { ult = c.data; h += `<div class="agDia">${rotDia(c.data)}</div>`; } h += item(c); }
    } else if (aba === 'prazos') {
      h += `<form class="agNovo" data-novo="prazo"><input name="titulo" placeholder="Novo prazo" required><input name="data" type="date" required><button aria-label="Incluir">${I.mais}</button></form>`;
      const ord = { atrasado: 0, hoje: 1, urgente: 2, semana: 3, folga: 4, concluido: 5 };
      const l = dados.prazos.slice().sort((a, b) => (ord[a.concluido ? 'concluido' : a.situacao] - ord[b.concluido ? 'concluido' : b.situacao]) || String(a.data).localeCompare(String(b.data)));
      for (const p of l) h += linha(esc(p.titulo), `até ${rotDia(p.data).toLowerCase()}${p.progresso != null && p.etapas && p.etapas.length ? ` · ${p.progresso}%` : ''}${p.pendente ? ' · esperando o PC' : ''}`, bt(p.concluido ? 'reabrirPrazo' : 'feitoPrazo', p.id, p.concluido ? 'Desfazer' : I.ok), 'sit-' + (p.concluido ? 'concluido' : p.situacao));
      if (!l.length) h += '<div class="agVazio">Nenhum prazo.</div>';
    } else if (aba === 'tarefas') {
      h += `<form class="agNovo" data-novo="tarefa"><input name="texto" placeholder="Nova tarefa" required><button aria-label="Incluir">${I.mais}</button></form>`;
      const l = dados.tarefas.slice().sort((a, b) => (a.feita - b.feita));
      for (const t of l) h += linha(esc(t.texto), [t.data && rotDia(t.data), t.hora, t.pendente && 'esperando o PC'].filter(Boolean).join(' · '), bt(t.feita ? 'desfazerTarefa' : 'feitaTarefa', t.id, t.feita ? 'Desfazer' : I.ok) + bt('apagarTarefa', t.id, I.lixo), t.feita ? 'feito' : '');
      if (!l.length) h += '<div class="agVazio">Nenhuma tarefa.</div>';
    } else if (aba === 'notas') {
      h += `<form class="agNovo" data-novo="nota"><input name="texto" placeholder="Nova nota" required><button aria-label="Incluir">${I.mais}</button></form>`;
      for (const n of dados.notas) h += linha(esc(n.texto), n.quando ? new Date(n.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '', bt('apagarNota', n.id, I.lixo));
      if (!dados.notas.length) h += '<div class="agVazio">Nenhuma nota.</div>';
    } else if (aba === 'lembretes') {
      const l = D.lembretes.filter(x => x.quando > Date.now() - 60e3).sort((a, b) => a.quando - b.quando);
      h += '<div class="agVazio" style="text-align:left">Para marcar, fale: "me lembra amanhã às 9 de…". Eles tocam como chamada neste celular.</div>';
      for (const x of l) h += linha(esc(x.texto), new Date(x.quando).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + (x.pc ? ' · também no PC' : ''), bt('apagarLemb', x.id, I.lixo));
    } else if (aba === 'memoria') {
      h += `<form class="agNovo" data-novo="memoria"><input name="texto" placeholder="Algo que a NOVA deve saber" required><button aria-label="Incluir">${I.mais}</button></form>`;
      const l = pareado() || ls.get('pcMigrado', false) ? dados.memoria.map(m => ({ t: m.texto, sub: m.categoria })) : D.memoria.map(t => ({ t, sub: 'só neste celular' }));
      for (const m of l) h += linha(esc(m.t), esc(m.sub || ''), bt('apagarMem', m.t, I.lixo));
      if (!l.length) h += '<div class="agVazio">Vazia.</div>';
    }
    if (mudaHora && document.activeElement && document.activeElement.name === 'hora' && $('agCorpo').contains(document.activeElement) && $('agCorpo').__aba === aba) return;   // não tira o relógio da mão dele no meio da sincronia
    $('agCorpo').__aba = aba; const fr = $('agFrase') && $('agFrase').value, foco = document.activeElement === $('agFrase'); $('agCorpo').innerHTML = h; if ($('agFrase') && (fr || foco)) { $('agFrase').value = fr || ''; if (foco) $('agFrase').focus({ preventScroll: true }); }
  }
  // "dentista terça às 9h": o mesmo leitor da agenda do PC, sem IA; mostra o que entendeu antes de marcar
  function entender(t) {
    if (!String(t).trim()) return null; const q = agendaFrase(t, hojeTxt()), ruim = q.sem_dia ? 'Esse dia não existe.' : ''; const data = q.data || hojeTxt(), REP = { diario: 'todo dia', semanal: 'toda semana', mensal: 'todo mês' };
    return { ...q, data, ruim, resumo: [q.prazo ? 'prazo até ' + rotDia(data).toLowerCase() : rotDia(data).toLowerCase(), q.hora ? `às ${q.hora}${q.hora_fim ? ' até ' + q.hora_fim : ''}` : q.prazo ? '' : 'dia todo', REP[q.repetir] || ''].filter(Boolean).join(', ') };
  }
  $('agCorpo').addEventListener('input', e => { if (e.target.id !== 'agFrase') return; const q = entender(e.target.value); $('agEntendi').textContent = q ? q.ruim || `${q.titulo || '…'}: ${q.resumo}` : ''; });
  $('agCorpo').addEventListener('click', e => { const p = e.target.closest('[data-pula]'); if (!p) return; diaSel = p.dataset.pula; mudaHora = ''; pintar(); });
  $('agCorpo').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target, v = n => (f.elements[n] ? f.elements[n].value.trim() : '');
    const tipo = f.dataset.novo; let r;
    if (tipo === 'frase') { const q = entender(v('frase')); if (!q) return; if (!q.titulo) return aviso('Diga também o que é.'); if (q.ruim) return aviso(q.ruim); f.reset();
      r = q.prazo ? executar('criar_prazo', { titulo: q.titulo, data: q.data }) : (op('compromissos', 'criar', null, { titulo: q.titulo.slice(0, 160), data: q.data, ...(q.hora ? { hora: q.hora } : { dia_todo: true }), ...(q.hora_fim ? { hora_fim: q.hora_fim } : {}), ...(q.repetir ? { repetir: q.repetir } : {}), ...(q.categoria ? { categoria: q.categoria } : {}) }), { ok: true }); if (r.ok !== false) aviso(`${q.titulo}: ${q.resumo}.`); }
    else if (tipo === 'hora') { const c = dados.compromissos.find(x => x.id === f.dataset.id), n = lerHora(v('hora')); mudaHora = ''; if (c && n && n !== c.hora) { const d = { hora: n }; if (c.hora_fim) { const m = Math.min(1439, minu(n) + Math.max(0, minu(c.hora_fim) - minu(c.hora))); d.hora_fim = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; } op('compromissos', 'editar', c.id, d); aviso(`${c.titulo}: mudei para as ${n}.`); } else pintar(); }
    else if (tipo === 'compromisso') r = executar('criar_compromisso', { titulo: v('titulo'), data: v('data'), hora: v('hora') });
    else if (tipo === 'prazo') r = executar('criar_prazo', { titulo: v('titulo'), data: v('data') });
    else if (tipo === 'tarefa') r = executar('criar_tarefa', { texto: v('texto') });
    else if (tipo === 'nota') r = executar('anotar', { texto: v('texto') });
    else if (tipo === 'memoria') r = NV.executar('memorizar', { fato: v('texto') }).then(() => pintar());
    if (r && r.ok === false) aviso(r.erro);
  });
  $('agCorpo').addEventListener('click', e => {
    const b = e.target.closest('[data-ac]'); if (!b) return; const id = b.dataset.id;
    const [cid, cdata] = id.split('|');
    switch (b.dataset.ac) {
      case 'feitoComp': op('compromissos', 'concluir', cid, { data: cdata }); break;
      case 'mudaHora': mudaHora = id; pintar(); { const i = $('agCorpo').querySelector('[name=hora]'); if (i) i.focus(); } break;
      case 'desfazerComp': op('compromissos', 'concluir', cid, { data: cdata, desfazer: true }); break;
      case 'apagarComp': { const c = dados.compromissos.find(x => x.id === id); if (confirm(`Apagar "${c ? c.titulo : 'compromisso'}"${c && c.repetir && c.repetir !== 'nenhum' ? ' (todas as repetições)' : ''}?`)) op('compromissos', 'apagar', id); break; }
      case 'feitoPrazo': op('prazos', 'concluir', id); break;
      case 'reabrirPrazo': op('prazos', 'concluir', id, { desfazer: true }); break;
      case 'feitaTarefa': op('tarefas', 'concluir', id); break;
      case 'desfazerTarefa': op('tarefas', 'concluir', id, { desfazer: true }); break;
      case 'apagarTarefa': op('tarefas', 'apagar', id); break;
      case 'apagarNota': if (confirm('Apagar esta nota?')) op('notas', 'apagar', id); break;
      case 'apagarLemb': { const l = D.lembretes.find(x => String(x.id) === id); if (l) NV.executar('cancelar_lembrete', { qual: l.texto }).then(pintar); break; }
      case 'apagarMem': NV.executar('esquecer', { fato: id, exato: true }).then(pintar); break;
    }
  });

  /* ---------- parear (Configurar) ---------- */
  function pintarPareamento() {
    const st = $('stSinc'); if (!st) return;
    $('cPcEnd').value = endereco();
    const ep = estadoPush();
    st.innerHTML = pareado() ? `<span class="ok">pareado com ${esc(ls.get('pcPc', 'o PC'))}</span> · ${status()}` +
      (ep === 'ok' ? '<br><span class="ok">avisos pelo Firebase ativos (ligam com o app fechado)</span>' : ep && ep !== 'não configurado' ? `<br>Firebase: ${esc(ep)}` : '<br>Avisos pelo Firebase: configure no PC (Configurar, Celular).') : '<span class="nao">não pareado</span>';
    $('sincDesparear').style.display = pareado() ? '' : 'none';
  }
  if ($('sincParear')) {
    $('sincParear').addEventListener('click', async () => {
      const e = $('cPcEnd').value.trim(), c = $('cPcCod').value.trim();
      if (!e) return ($('stSinc').innerHTML = '<span class="nao">Digite o endereço que aparece no PC (Configurar, Celular).</span>');
      if (c) { if (!N || !N.sincSalvarCodigo || !N.sincSalvarCodigo(c)) return ($('stSinc').innerHTML = '<span class="nao">Código inválido: são 12 letras/números, como ABCD-EFGH-JK23.</span>'); }
      else if (!(N && N.sincTem && N.sincTem())) return ($('stSinc').innerHTML = '<span class="nao">Digite o código que aparece no PC.</span>');
      $('cPcCod').value = ''; ls.set('pcEndereco', e);
      $('stSinc').textContent = 'Conectando ao PC…';
      const r = await agora();
      if (r.ok) $('stSinc').innerHTML = `<span class="ok">Pareado com ${esc(r.pc || 'o PC')}!</span> A agenda, os lembretes, a memória, as notas e as tarefas agora são os mesmos.`;
      else $('stSinc').innerHTML = `<span class="nao">${esc(r.erro)}.</span> Confira: os dois no mesmo Wi-Fi, a NOVA aberta no PC e o Windows deixando a NOVA usar a rede privada.`;
      $('sincDesparear').style.display = pareado() ? '' : 'none';
    });
    $('sincDesparear').addEventListener('click', () => { if (!confirm('Desparear? A cópia dos dados do PC fica aqui, mas não atualiza mais.')) return; try { N && N.sincApagar(); } catch (_) {} pintarPareamento(); });
    $('bCfg').addEventListener('click', pintarPareamento);
  }

  /* ---------- quando sincronizar ---------- */
  document.addEventListener('visibilitychange', () => { if (!document.hidden && pareado()) agora().catch(() => {}); });
  setInterval(() => { if (!document.hidden && pareado()) agora().catch(() => {}); }, 5 * 60e3);
  setTimeout(() => { widget(); if (pareado()) agora().catch(() => {}); }, 1200);

  window.Sinc = { agora, op, pareado, contexto, resumoAgenda, TOOLS, executar, ganchos, abrir, fechar, aberta, pintar, widget, get dados() { return dados; }, get fila() { return fila; } };
})();
