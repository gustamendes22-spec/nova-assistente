/* NOVA — TELA INICIAL DO CAVALO (tema "cavalo"): a marca no canto, o clima e a hora, o núcleo no meio, um botão de menu
   no canto de baixo e a linha "3 coisas esperam você". Só aparência e caminhos: cada item do menu chama o mesmo botão ou
   a mesma função de antes, e o desenho de tudo está em cavalo.css. Com outro tema, este arquivo não faz nada.
   Dados da lista: src/esperando.js (só o que já está neste PC). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || !window.NovaCavalo) return;
  const $ = id => document.getElementById(id), B = document.body, esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const diz = m => { try { addMsg(m, 'bot'); } catch (_) {} };   // aparece embaixo do núcleo, sem falar
  const DICA = { viagens: 'Diga, por exemplo: “vou viajar para Ubatuba em março”.', cartoes: 'O caminho é Menu, Estudo, Modo estudo.' };
  B.id ||= 'cerebroNova';
  let montado = false;

  /* ---------- o menu: o que tem em cada área e o que cada item faz ---------- */
  const clica = id => () => { const b = $(id); if (!b) throw new Error('Não encontrei essa tela.'); b.click(); };
  const tool = (n, a) => () => { if (!LOCAL_TOOLS[n]) throw new Error('Não encontrei essa tela.'); return LOCAL_TOOLS[n](a || {}); };
  const manda = n => () => { const f = (window.__novaCmdHandlers || {})[n]; if (!f) throw new Error('Não encontrei essa tela.'); return f({}); };
  const estado = id => () => { const b = $(id); return !b ? '' : b.classList.contains('on') || /: *on\b/i.test(b.textContent) ? 'ligado' : 'desligado'; };
  // escolher um arquivo = o mesmo que arrastar o arquivo para a janela
  const arquivo = aceita => () => { const i = document.createElement('input'); i.type = 'file'; i.accept = aceita; i.onchange = () => { const f = i.files[0]; if (!f) return; const d = new DataTransfer(); d.items.add(f); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }; i.click(); };
  const AREAS = {
    loja: ['Loja', [['vitrine', 'Vitrine GSM', 'Os dois anúncios, para o site e o Status', clica('btnVitrineGsm')], ['tecnico', 'Técnico', 'Conserta ou instala algo em outro computador', () => window.novaTecnico.abrir()], ['placa', 'Reparo de placa', 'Boardview, esquema e o passo a passo do defeito', () => window.novaPlaca.abrir()], ['montador', 'Montar PC', 'Três opções lado a lado e o orçamento do cliente', () => sysCall('montador_abrir', {})], ['cotacao', 'Cotação', 'Compara preço nos fornecedores', clica('btnCotacao')]]],
    trabalho: ['Trabalho', [['operador','Operador','Playlists, planilhas, agenda e o que você me ensinou',()=>sysCall('operador_iniciar',{pedido:'Operador'})], ['trabalho', 'Modo trabalho', 'Sistema novo ou mudança num que já existe', clica('btnTrabalho')], ['especialistas', 'Especialistas', 'Quem está trabalhando e os relatórios', clica('btnEsp')], ['pesquisa', 'Pesquisa', 'Investiga com fontes e faz relatório', () => window.novaPesquisa.abrir()], ['automacao', 'Automação', 'Regras, espaços de trabalho e comandos do computador', () => window.novaAutomacao.abrir()], ['autopilot', 'Autopilot', 'Rotinas, vigias e tarefas sozinhas', () => window.novaAutopilot.abrir()], ['controle', 'Central de Controle', 'As IAs e as tarefas ao vivo', clica('btnCentral')], ['planejar', 'Planejar', 'Transforma uma ideia em passos', clica('btnPlan')], ['navegando', 'Navegando', 'O navegador dela e as listas que ela fez', tool('abrir_navegando')]]],
    dia: ['Dia a dia', [['agenda', 'Agenda', 'Compromissos, prazos e avisos', clica('btnAgenda')], ['comunicacoes', 'Mensagens', 'Quem espera resposta, no e-mail e no WhatsApp', clica('btnCom')], ['ideias', 'Ideias', 'Título e texto, para não esquecer', () => window.novaIdeias.abrir()], ['compras', 'Listas de compras', 'Por voz, uma para cada lugar', tool('compras_ver')], ['precos', 'Preços vigiados', 'Avisa quando baixar', tool('precos_listar')], ['viagens', 'Viagens', 'Roteiro, mala e documentos', tool('viagem_ver')], ['diario', 'Diário', 'Só neste PC', tool('diario_linha_do_tempo', { periodo: 'semana' })]]],
    estudo: ['Estudo', [['plano', 'Modo estudo', 'Aulas, planilha, dúvidas e provas', tool('modo_estudo')], ['cartoes', 'Revisar cartões', 'Treina o que você errou', () => novaEstudo.abrir({ ir: 'revisar' })], ['documentos', 'Documentos', 'Lê, resume e responde', arquivo('.pdf,.docx,.xlsx,.csv,.txt,.md,.html,.rtf')], ['transcricao', 'Transcrição', 'Áudio vira texto', arquivo('audio/*,video/mp4,.m4a,.ogg,.opus')]]],
    voz: ['Voz e visão', [['live', 'Conversa ao vivo', 'Fala e ouve sem pausa', clica('btnLive'), estado('btnLive')], ['continuo', 'Modo contínuo', 'Responde quando você chama pelo nome', clica('btnContinuous'), estado('btnContinuous')], ['tela', 'Ver a minha tela', 'Acompanha o que está aberto', clica('btnScreen'), estado('btnScreen')], ['camera', 'Câmera', 'Vê o que você mostrar', clica('btnCam'), estado('btnCam')], ['maos', 'Poderes com as mãos', 'Gestos pela câmera', clica('btnPowers'), estado('btnPowers')], ['parar', 'Parar a voz', 'Ela fica quieta agora', clica('btnStop')]]],
    ajustes: ['Ajustes', [['configurar', 'Configurar', 'Chaves, voz e aparência', clica('btnSettings')], ['nucleo', 'Núcleo e modos', 'Nuvem, Véu ou Eclipse', () => window.novaModos.abrirSeletor()], ['memoria', 'Memória', 'O que a NOVA sabe de você', clica('btnMem')], ['registro', 'Registro', 'Tudo o que foi dito e feito', clica('btnLog')], ['tarefas', 'Tarefas e projetos', 'O que a NOVA fez no PC', clica('btnPainel')], ['celular', 'Celular', 'Liga a NOVA do telefone', () => processInput('abre a tela do celular')], ['seguranca', 'Rosto e senha', 'Quem pode usar', clica('cfgSecurity')], ['cheia', 'Tela cheia', '', clica('btnFull')], ['robo', 'Só o robô', 'Esconde esta janela', clica('btnHide')]]],
  };
  const FALTA = { planejar: 'btnPlan', camera: 'btnCam', tarefas: 'btnPainel', cheia: 'btnFull', robo: 'btnHide', live: 'btnLive' };   // itens que só existem quando o botão existe
  const itensDe = k => AREAS[k][1].filter(([id]) => !FALTA[id] || $(FALTA[id]));
  const TODOS = () => Object.keys(AREAS).flatMap(k => itensDe(k).map(i => ({ id: i[0], nome: i[1], diz: i[2], faz: i[3], area: AREAS[k][0] })));
  async function abrir(id) { const i = TODOS().find(x => x.id === id); menu(false); lista(false); if (!i) return; try { await i.faz(); } catch (e) { diz(e.message + (DICA[id] ? ' ' + DICA[id] : '')); } }

  /* ---------- peças ---------- */
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  let M, M1, M2, BT, L, BU, OLA, ESC;
  function monta() {
    montado = true; const topo = document.querySelector('.core > .top'), cap = document.querySelector('.core .caption');
    const marca = el('button', 'cavMarca', '<img src="cavalo-luz.svg" alt=""><span></span>'); marca.title = 'Voltar ao início'; marca.type = 'button';
    marca.querySelector('span').textContent = cfg.name || 'NOVA'; if (/^nova$/i.test(cfg.name || 'nova')) marca.querySelector('span').textContent = 'NOVA';
    const clima = el('p', 'cavClima'); topo.append(marca, clima); $('clockDate').insertAdjacentElement('afterend', Object.assign(el('span'), { id: 'cavAgora' }));
    const tema = el('button', 'cavTema'); tema.type = 'button'; document.querySelector('.core .clock').after(tema);
    const pintaTema = () => { const c = NovaCavalo.claro; tema.textContent = c ? 'Ver em preto' : 'Ver em branco'; marca.querySelector('img').src = c ? 'cavalo-cheio.svg' : 'cavalo-luz.svg'; }; pintaTema(); tema.onclick = () => { NovaCavalo.branco(!NovaCavalo.claro); pintaTema(); };
    marca.onclick = () => { menu(false); lista(false); B.classList.remove('cav-texto'); };
    // menu
    const doca = el('div', 'cavDoca', `<nav id="cavMenu" aria-label="Menu"><div class="cavM1">${Object.entries(AREAS).map(([k, a]) => `<button type="button" data-area="${k}" aria-expanded="false">${a[0]}</button>`).join('')}<hr><button type="button" data-faz="falar">Falar<kbd>Espaço</kbd></button><button type="button" data-faz="busca">Buscar<kbd>Ctrl K</kbd></button></div><div class="cavM2"></div></nav><button type="button" id="cavMenuBt" aria-expanded="false" aria-controls="cavMenu"><svg viewBox="0 0 28 24" aria-hidden="true"><path class="c1" d="M0 5.8Q12 .4 28 2.6 14 5.2 0 5.8Z"/><path class="c2" d="M0 13.8Q12 8.4 28 10.6 14 13.2 0 13.8Z"/><path class="c3" d="M0 21.8Q12 16.4 28 18.6 14 21.2 0 21.8Z"/></svg><span>Menu</span></button>`);
    B.append(doca); M = $('cavMenu'); BT = $('cavMenuBt'); M1 = M.querySelector('.cavM1'); M2 = M.querySelector('.cavM2');
    // lista, busca, saudação e escrita
    L = el('aside', 'cavLista'); L.hidden = true; L.setAttribute('aria-label', 'Esperando você'); B.append(L);
    BU = el('div', 'cavBusca', '<div><input autocomplete="off" aria-label="O que você quer abrir" placeholder="O que você quer abrir?"><ul role="listbox"></ul></div>'); BU.hidden = true; BU.setAttribute('role', 'dialog'); BU.setAttribute('aria-label', 'Buscar'); B.append(BU);
    OLA = el('div', 'cavOla', '<span title="Clique para escrever"></span><button type="button" hidden></button>'); ESC = el('form', 'cavEscreve', '<input autocomplete="off" aria-label="Escreva para a NOVA" placeholder="Escreva o que precisa">'); cap.prepend(OLA, ESC);
    ligaMenu(); ligaFala(); ligaBusca(); ligaTopo(); sauda(); conta(); setInterval(() => { sauda(); if (!document.hidden && window.__novaVisivel !== false && !window.NovaLocked) conta(); }, 60000);
    addEventListener('nova-visivel', () => { sauda(); conta(); });
  }

  /* ---------- menu do canto ---------- */
  let espia = 0; const aberto = () => M && M.classList.contains('on');
  function menu(on, teclado) { if (!M || on === aberto()) return; clearTimeout(espia); if (on) { lista(false); escrever(false); area(''); } M.classList.toggle('on', on); B.classList.toggle('cav-menu', on); BT.setAttribute('aria-expanded', on); BT.querySelector('span').textContent = on ? 'Fechar' : 'Menu'; if (on) { if (teclado) M1.querySelector('button').focus(); } else espia = setTimeout(area, 340, ''); }
  function area(k) { clearTimeout(espia); M1.querySelectorAll('[data-area]').forEach(b => b.setAttribute('aria-expanded', b.dataset.area === k)); M2.classList.toggle('on', !!k); if (k) M2.innerHTML = '<ul>' + itensDe(k).map(([id, n, d, , est]) => { const e = est ? est() : ''; return `<li><button type="button" data-abre="${id}"><b>${n}</b>${d ? `<small>${d}</small>` : ''}${e === 'ligado' ? '<u>ligado</u>' : ''}</button></li>`; }).join('') + '</ul>'; }
  function ligaMenu() {
    BT.onclick = e => menu(!aberto(), !e.detail);
    M.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.area) { area(d.area); if (!e.detail) M2.querySelector('button').focus(); } else if (d.abre) abrir(d.abre); else if (d.faz === 'falar') { menu(false); falarAgora(); } else if (d.faz === 'busca') busca(true); });
    M.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; clearTimeout(espia); const b = e.target.closest('[data-area]'); if (b && b.getAttribute('aria-expanded') !== 'true') espia = setTimeout(area, 110, b.dataset.area); });
    M.parentNode.addEventListener('keydown', e => { if (!aberto() || !/^Arrow/.test(e.key)) return; e.preventDefault(); const f = document.activeElement, dir = f.closest('.cavM2'), col = [...(dir ? M2 : M1).querySelectorAll('button')], i = col.indexOf(f); if (e.key === 'ArrowDown') col[(i + 1) % col.length].focus(); else if (e.key === 'ArrowUp') col[(i < 1 ? col.length : i) - 1].focus(); else if (e.key === 'ArrowRight' && f.dataset.area) { area(f.dataset.area); M2.querySelector('button').focus(); } else if (e.key === 'ArrowLeft' && dir) M1.querySelector('[aria-expanded=true]').focus(); });
    // clicar fora só fecha (não aciona o núcleo que está embaixo)
    document.addEventListener('click', e => { const t = e.target; if (aberto() && !t.closest('.cavDoca')) { menu(false); if (t.closest('.orbbox')) { e.stopPropagation(); e.preventDefault(); } } else if (L && !L.hidden && !t.closest('.cavLista,.cavOla')) { lista(false); if (t.closest('.orbbox')) { e.stopPropagation(); e.preventDefault(); } } }, true);
  }

  /* ---------- o que espera por você ---------- */
  const ONDE = { agenda: 'agenda', comunicacoes: 'comunicacoes', precos: 'precos', trabalho: 'trabalho', tarefa: 'tarefas' }; let espera = [];
  async function conta() { if (window.NovaLocked) return; let r = null; try { r = await sysCall('esperando_voce', {}); } catch (_) {} espera = r && r.itens ? r.itens : []; const n = r ? r.total : 0, b = OLA.querySelector('button'); b.hidden = !n; b.textContent = n === 1 ? '1 coisa espera você' : `${n} coisas esperam você`; if (!n) lista(false); else if (!L.hidden) pintaLista(); }
  function pintaLista() { L.innerHTML = `<h2>Esperando você</h2><ul>${espera.map((i, k) => `<li><button type="button" data-k="${k}"><b>${esc(i.titulo)}</b>${i.detalhe ? `<small>${esc(i.detalhe)}</small>` : ''}</button></li>`).join('')}</ul>`; }
  function lista(on) { if (!L || on === !L.hidden) return; if (on) { menu(false); escrever(false); pintaLista(); } L.hidden = !on; B.classList.toggle('cav-aberta', on); }

  /* ---------- saudação, escrita e o que ela está fazendo ---------- */
  function sauda() { const h = new Date().getHours(), n = cfg.user || cfg.userName || ''; OLA.querySelector('span').textContent = (h < 5 || h > 17 ? 'Boa noite' : h < 12 ? 'Bom dia' : 'Boa tarde') + (n ? ', ' + n : '') + '.'; }
  function escrever(on, ini = '') { if (!ESC) return; B.classList.toggle('cav-texto', on); const i = ESC.querySelector('input'); if (on) { i.value = ini; i.focus(); } else { i.value = ''; i.blur(); } }
  // está na tela inicial, sem nada por cima?
  const livre = () => !window.NovaLocked && !document.querySelector('.modal.open,dialog[open],.side.open,#modoSel.on') && !(window.__nucleoTapado && window.__nucleoTapado()) && ($('novaBoot')?.style.display || 'none') === 'none';
  function ligaFala() {
    L.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) abrir(ONDE[espera[b.dataset.k].tipo]); });
    OLA.addEventListener('click', e => { if (e.target.closest('button')) lista(L.hidden); else escrever(true); });
    ESC.addEventListener('submit', e => { e.preventDefault(); const t = ESC.querySelector('input').value.trim(); escrever(false); if (t) processInput(t); });
    ESC.querySelector('input').addEventListener('blur', () => { if (!ESC.querySelector('input').value.trim()) B.classList.remove('cav-texto'); });
    const cap = $('caption'), st = $('status');
    const olha = () => { const ativa = typeof state !== 'undefined' && state !== 'idle', diz = !cap.classList.contains('fade') && !!cap.textContent.trim() && !/^Sistemas online\. Eu sou /.test(cap.textContent); B.classList.toggle('cav-ativa', ativa); B.classList.toggle('cav-diz', diz); cap.style.display = diz ? '' : 'none'; };
    new MutationObserver(olha).observe(cap, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] }); new MutationObserver(olha).observe(st, { childList: true, characterData: true, subtree: true }); olha();
    addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k' && !window.NovaLocked) { e.preventDefault(); e.stopPropagation(); return busca(BU.hidden); }
      if (!BU.hidden) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); busca(false); } return; }
      if (e.key === 'Escape') { if (B.classList.contains('cav-texto')) { e.stopPropagation(); return escrever(false); } if (aberto()) { e.stopPropagation(); menu(false); return BT.focus({ preventScroll: true }); } if (!L.hidden) { e.stopPropagation(); return lista(false); } return; }
      if (aberto() && /^(Arrow|Enter| |Tab)/.test(e.key)) return;
      // é só começar a digitar: o texto entra no lugar da saudação (antes abria a gaveta do registro)
      if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable && livre()) { e.preventDefault(); e.stopPropagation(); menu(false); lista(false); escrever(true, e.key); }
    }, true);
  }

  /* ---------- busca (Ctrl K): qualquer tela, ou um pedido para ela ---------- */
  let sel = 0, achou = []; const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function busca(on) { if (!BU || on === !BU.hidden) return; if (on) { menu(false); lista(false); escrever(false); } BU.hidden = !on; if (on) { const i = BU.querySelector('input'); i.value = ''; sel = 0; acha(); i.focus(); } }
  function acha() { const t = BU.querySelector('input').value.trim(), q = N(t); achou = TODOS().filter(x => !q || N(x.nome + ' ' + x.diz + ' ' + x.area).includes(q)); if (t) achou.push({ pedir: t, nome: `Pedir para a ${cfg.name || 'NOVA'}: ${t}`, area: '' }); sel = Math.min(sel, achou.length - 1); BU.querySelector('ul').innerHTML = achou.map((x, i) => `<li><button type="button" role="option" tabindex="-1" data-i="${i}" aria-selected="${i === sel}"><span>${esc(x.nome)}</span><small>${esc(x.area)}</small></button></li>`).join(''); BU.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }
  const vai = i => { const x = achou[i]; busca(false); if (x) x.pedir ? processInput(x.pedir) : abrir(x.id); };
  function ligaBusca() { const i = BU.querySelector('input'); i.oninput = () => { sel = 0; acha(); }; BU.onclick = e => { if (e.target === BU) return busca(false); const b = e.target.closest('[data-i]'); if (b) vai(+b.dataset.i); }; i.onkeydown = e => { if (/^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + achou.length) % Math.max(1, achou.length); acha(); } else if (e.key === 'Enter') { e.preventDefault(); vai(sel); } }; }

  /* ---------- alto da tela: clima em uma linha e o que está ligado ---------- */
  function ligaTopo() {
    const cl = document.querySelector('.cavClima'), bonito = s => String(s || '').toLowerCase().replace(/(^|\s)(?!(de|da|do|das|dos|e)\s)(\S)/g, (m, a, _, c) => a + c.toUpperCase());
    const clima = () => { const t = ($('wTemp').textContent.match(/-?\d+°/) || [])[0], d = $('wDesc').textContent.trim(), c = $('wCity').textContent.trim(); cl.innerHTML = t ? `<b>${t}</b> ${esc(d.toLowerCase())}${c && c !== '—' ? ' em ' + esc(bonito(c)) : ''}` : /sem conex/i.test(d) ? 'Sem internet' : ''; };
    for (const id of ['wTemp', 'wDesc', 'wCity']) new MutationObserver(clima).observe($(id), { childList: true, characterData: true, subtree: true }); clima();
    const ag = $('cavAgora'), data = $('clockDate');
    const topo = () => { const L = []; if (window.Live && Live.on) L.push('Conversa ao vivo'); if (typeof continuous !== 'undefined' && continuous) L.push('Modo contínuo'); for (const [id, n] of [['btnScreen', 'Vendo a tela'], ['btnCam', 'Câmera ligada'], ['btnPowers', 'Poderes ligados']]) if ($(id)?.classList.contains('on')) L.push(n); if (window.__agentPlan) { const e = window.__agentPlan.etapas; L.push(`Tarefa ${e.filter(x => x.estado === 'ok' || x.estado === 'erro').length} de ${e.length}`); } const t = L.join(', '); if (ag.textContent !== t) ag.textContent = t; if (/-feira/.test(data.textContent)) data.textContent = data.textContent.replace('-feira', ''); };
    topo(); setInterval(topo, 1000); new MutationObserver(() => { if (/-feira/.test(data.textContent)) data.textContent = data.textContent.replace('-feira', ''); }).observe(data, { childList: true, characterData: true, subtree: true });
  }

  /* ---------- abertura: a luz desenha o cavalo no escuro, ele vai para o canto e o núcleo se forma ---------- */
  function som() { try { const a = new AudioContext(), g0 = a.createGain(), t = a.currentTime + .05; g0.gain.value = .5; g0.connect(a.destination); if (a.state === 'suspended') { a.close(); return; }
    const nota = (f, em, dur, v, tipo = 'sine') => { const o = a.createOscillator(), g = a.createGain(); o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(0, t + em); g.gain.linearRampToValueAtTime(v, t + em + .02); g.gain.exponentialRampToValueAtTime(.0001, t + em + dur); o.connect(g); g.connect(g0); o.start(t + em); o.stop(t + em + dur + .05); };
    nota(73.4, .1, 2.6, .16, 'triangle'); nota(110, .1, 2.4, .08, 'triangle'); [[587.3, 2.35], [880, 2.52], [1318.5, 2.7]].forEach(([f, e]) => nota(f, e, 1.6, .07)); setTimeout(() => a.close().catch(() => {}), 5200); return a; } catch (_) {} }
  let tocando = null;
  function tocar(host, op = {}) {
    if (!montado) return Promise.reject(new Error('tela ainda não montada'));
    return new Promise(fim => {
      const w = Math.min(innerWidth * .72, innerHeight * .62), r = document.querySelector('.cavMarca img').getBoundingClientRect(), P = { w: w + 'px', cx: (innerWidth - w) / 2 + 'px', cy: innerHeight * .43 - w * .45 + 'px', fx: r.left + 'px', fy: r.top + 'px', fk: (r.width || 120) / w };
      host.innerHTML = `<i><img src="${NovaCavalo.claro ? 'cavalo-cheio' : 'cavalo-luz-grande'}.svg" alt=""></i>`+'<b></b><div class="pula">Clique ou Esc para pular</div>'; host.querySelector('b').textContent = document.querySelector('.cavMarca span').textContent; for (const k in P) host.style.setProperty('--' + k, P[k]);
      host.classList.add('cavAbre', 'vem'); B.classList.add('cav-abre', 'cav-voa', 'cav-noite'); menu(false); lista(false); const a = op.som !== false ? som() : null, T = [];
      let pronto = false; const acaba = ok => { if (pronto) return; pronto = true; tocando = null; T.forEach(clearTimeout); removeEventListener('nova-escondida', sai); host.classList.remove('cavAbre', 'vem', 'vai'); host.innerHTML = ''; host.style.cssText = host.style.cssText.replace(/--\w+:[^;]+;?/g, ''); B.classList.remove('cav-abre', 'cav-voa', 'cav-noite'); if (!ok && a) a.close().catch(() => {}); fim(ok); }; const sai = () => acaba(false); addEventListener('nova-escondida', sai);
      T.push(setTimeout(() => { host.classList.replace('vem', 'vai'); window.novaNucleo?.nascer?.(); }, 2300), setTimeout(() => B.classList.remove('cav-noite'), 2420), setTimeout(() => B.classList.remove('cav-abre'), 2700), setTimeout(() => acaba(true), 3180)); tocando = { pular: () => acaba(false) };
    });
  }
  (window.__novaCmdHandlers ||= {}).tela = d => { if (!window.NovaLocked && d && d.id) abrir(d.id); };   // pedida pela barra rápida
  window.novaCavaloTela = { abrir, menu, lista, busca, escrever, conta, itens: TODOS, abertura: { tocar, tocando: () => !!tocando, pular: () => tocando?.pular() }, get montado() { return montado; } };

  const liga = () => { if (!montado && window.NovaCavalo.ligado) monta(); };
  liga(); addEventListener('nova-tema', liga);
})();
