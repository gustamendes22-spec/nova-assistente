/* NOVA (celular) — peças comuns: símbolos, barra de baixo, a GOTA (onde a conversa e o "Tudo" sobem), a tela do núcleo, os grupos dos Ajustes e o microfone "Traço único" (o mesmo do PC, nova-mic.js). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICO = window.ICO = { ok: sv('<path d="m5 12.500 4.500 4.500L19 7"/>'), lixo: sv('<path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5"/>'), sinc: sv('<path d="M19 8a7.500 7.500 0 0 0-13.500 1M5 4.500V9h4.500M5 16a7.500 7.500 0 0 0 13.500-1M19 19.500V15h-4.500"/>'), fecha: sv('<path d="m6 6 12 12M18 6 6 18"/>'), mais: sv('<path d="M12 5v14M5 12h14"/>'),
    ideias: sv('<path d="M9.500 17.500h5M10 20.500h4M8.500 14.500a6 6 0 1 1 7 0c-.7.6-1 1.500-1 3h-5c0-1.500-.3-2.400-1-3z"/>'), conversa: sv('<path d="M4 5.500h16v11H10l-4.500 3.500v-3.500H4z"/>'), agenda: sv('<path d="M4.500 6.500h15v13h-15zM4.500 10.500h15M8.500 4v4M15.500 4v4"/>'), estudo: sv('<path d="M12 7c-2-1.500-5-2-8-2v13c3 0 6 .5 8 2 2-1.500 5-2 8-2V5c-3 0-6 .5-8 2zM12 7v13"/>'), compras: sv('<path d="M4 5h2.500l2 10h9.500l2-7H7.500M10 19.500h.01M17 19.500h.01"/>'), menu: sv('<path d="M4 7h16M4 12h16M4 17h10"/>'), inicio: sv('<path d="M4 11l8-7 8 7v9h-5.500v-6h-5v6H4z"/>'), nucleo: sv('<circle cx="9" cy="12" r="6.500"/><path d="M14.500 5.800a6.500 6.500 0 0 1 0 12.400"/>'), envia: sv('<path d="M12 19V5M6 11l6-6 6 6"/>'), volta: sv('<path d="M15 5l-7 7 7 7"/>') };
  document.querySelectorAll('[data-ico]').forEach(e => { e.insertAdjacentHTML('afterbegin', ICO[e.dataset.ico]); });

  // uma tela por vez; cada uma se registra com { abrir, fechar }
  const B = document.body, reg = {}, marca = () => document.querySelectorAll('#abas button').forEach(b => { const v = b.dataset.ir, c = $('cfg').classList.contains('on'); b.setAttribute('aria-current', v ? !c && Telas.atual === v : c || !['conversa', 'agenda', 'compras'].includes(Telas.atual)); });
  const Telas = window.Telas = { atual: 'conversa', registrar(n, t) { reg[n] = t; },
    ir(n, op) { if ($('cfg').classList.contains('on')) $('cfgOk').click(); if (n !== Telas.atual && reg[Telas.atual]) reg[Telas.atual].fechar(); Telas.atual = n; B.dataset.tela = n; marca(); if (reg[n]) reg[n].abrir(op); else if (n === 'conversa') window.Inicio && window.Inicio.pintar(); } };
  $('abas').addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (!b) return; Gota.fechar(); Telas.ir(b.dataset.ir); });
  B.dataset.tela = 'conversa';

  /* ---------- a gota ---------- */
  const on = (id, v) => { $(id).hidden = !v; }, NV = () => window.NOVA || {}, vivo = () => !!(window.Live && window.Live.on); let est = 'idle', fecha = 0;
  const mede = () => { if (!B.classList.contains('gota')) return; const g = $('gIn'), h = Math.min(g.scrollHeight, Math.round(innerHeight * .84)); $('gota').style.setProperty('--gh', h + 'px'); };
  function botoes() { const p = NV().pergunta && est !== 'thinking' && !vivo(), i = est === 'idle' && !vivo(), t = $('gota').classList.contains('toda'); on('gSim', p); on('gNao', p); on('gFala', i && !p); on('gPara', vivo() || (!p && (est === 'listening' || est === 'speaking'))); $('gPara').textContent = vivo() ? 'Encerrar' : est === 'listening' ? 'Cancelar' : 'Parar'; on('gEscreve', est === 'listening' && !vivo() && !p); on('gFecha', (i && !p) || est === 'thinking'); on('barra', vivo() || est === 'idle'); if (t) $('chat').scrollTop = 1e9; mede(); }
  const Gota = window.Gota = {
    quieta: false,   // ela fala sem subir a gota (aviso da zona azul: os botões da tela ficam à vista)
    aberta: () => B.classList.contains('gota'),
    abrir(qual = 'conv', toda) { clearTimeout(fecha); if (qual === 'tudo' || toda || est === 'listening') Gota.quieta = false; if (Gota.quieta || B.classList.contains('carro')) return; const tudo = qual === 'tudo', g = $('gota'); g.classList.toggle('toda', !!toda); $('gIn').classList.toggle('x', tudo); $('menu').classList.toggle('on', tudo); B.dataset.gota = qual; B.classList.add('gota'); if (tudo) valores(); botoes(); },
    fechar(ms) { clearTimeout(fecha); if (ms) { fecha = setTimeout(() => { if (est === 'idle' && !NV().pergunta) Gota.fechar(); }, ms); return; } if (!Gota.aberta()) return; if (document.activeElement && $('gota').contains(document.activeElement)) document.activeElement.blur(); B.classList.remove('gota'); $('menu').classList.remove('on'); $('gota').scrollTop = 0; if (NV().pararTudo && (vivo() || est === 'listening' || est === 'speaking') && !NV().ditando) NV().pararTudo(); },
    // começou outro assunto: o que veio antes sai da frente (no ao vivo fica tudo, é uma conversa só)
    antes(quem) { if (vivo() || (quem !== 'eu' && Gota.aberta())) return; $('gota').classList.remove('toda'); document.querySelectorAll('#chat .msg').forEach(m => m.classList.add('velha')); },
    fase(s, t) { const antes = est; est = s; $('gTxt').textContent = t || ''; $('gFase').classList.toggle('tem', !!t); $('gFase').classList.toggle('ouve', s === 'listening'); if (s === 'listening' && antes !== s && !NV().pergunta) Gota.antes('eu'); if (s !== 'idle' || (t && window.__iniciou)) { if (!Gota.aberta() || B.dataset.gota === 'tudo') Gota.abrir(); } if (s !== 'listening') $('ouvido').textContent = ''; botoes(); } };
  // o núcleo ocupa o espaço que sobra acima do que espera por ele (medido aqui: o motor antigo não sabe fazer quadrado sozinho)
  const orbe = () => { const c = $('orbCol'), x = Math.round(B.classList.contains('carro') ? innerHeight * .8 : Math.min(c.clientHeight - (innerWidth > innerHeight ? 0 : 26), 420)); if (B.classList.contains('carro') || c.clientHeight) $('orbBox').style.setProperty('--orb', Math.max(120, Math.min(x, B.classList.contains('carro') ? innerWidth * .5 : innerWidth * 1.05)) + 'px'); $('gIn').style.setProperty('--gw', Math.min(innerWidth, 600) + 'px'); };
  orbe(); addEventListener('resize', orbe); if (window.ResizeObserver) new ResizeObserver(orbe).observe($('orbCol')); new MutationObserver(orbe).observe(B, { attributes: true, attributeFilter: ['class', 'data-tela'] });
  if (window.ResizeObserver) { const r = new ResizeObserver(mede); [...$('gIn').children].forEach(x => r.observe(x)); } addEventListener('resize', mede);
  $('veu').addEventListener('click', () => { if (!vivo()) Gota.fechar(); });   // no ao vivo, um toque fora não derruba a conversa
  $('gFecha').addEventListener('click', () => Gota.fechar()); $('gPara').addEventListener('click', () => { const ouvia = est === 'listening' && !vivo(); NV().pararTudo(); if (ouvia) Gota.fechar(); else botoes(); });
  $('gFala').addEventListener('click', () => NV().falarAgora()); $('gEscreve').addEventListener('click', () => { NV().pararTudo(); $('txt').focus(); });
  $('gSim').addEventListener('click', () => NV().decidir('sim')); $('gNao').addEventListener('click', () => NV().decidir('não'));

  /* ---------- Tudo ---------- */
  const ha = s => { const m = Math.round((Date.now() - new Date(s)) / 6e4); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : 'em ' + new Date(s).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };
  const pc = () => { const S = window.Sinc; if (!S || !S.pareado()) return 'Não está ligado ao PC'; const u = NV().ls.get('pcUltimo', ''); return u ? 'Igual ao PC ' + ha(u) : 'Ainda não sincronizou'; }, semIA = () => NV().temChave && !NV().temChave('groq') && !NV().temChave('gemini');
  const nucleoNome = () => { const n = window.novaNucleo; return n ? (n.lista().find(x => x.id === n.atual) || {}).nome || 'Clássico' : ''; };
  function valores() {
    const D = (window.Sinc || {}).dados || {}, e = D.estudo, i = D.ideias; let z = ''; try { const E = JSON.parse(window.NovaNative.zona() || '{}'); z = (E.avisos || []).some(a => !a.fim) ? 'Aviso no carro' : E.v ? 'Vigiando até ' + new Date(E.v.ate).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''; } catch (_) {}
    $('vEstudo').textContent = e ? `${e.progresso.feitas} de ${e.progresso.total} aulas` : ''; $('vIdeias').textContent = i && i.length ? i.length + (i.length === 1 ? ' guardada' : ' guardadas') : ''; $('vZona').textContent = z; $('vZona').className = z === 'Aviso no carro' ? 'nao' : ''; $('vNucleo').textContent = nucleoNome(); $('vCfg').textContent = semIA() ? 'Falta a chave' : ''; $('vConversa').textContent = ''; $('vSinc').textContent = pc(); $('mSinc').textContent = window.Sinc && Sinc.pareado() ? 'Sincronizar' : 'Ligar com o PC';
  }
  $('bMenu').addEventListener('click', () => Gota.aberta() ? Gota.fechar() : Gota.abrir('tudo'));
  $('menu').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !/^(mSinc|mConversa)$/.test(b.id)) Gota.fechar(); }, true);   // some antes da tela nova aparecer
  for (const [b, n] of [['mEstudo', 'estudo'], ['mIdeias', 'ideias'], ['mNucleo', 'nucleo'], ['bNuc', 'nucleo']]) $(b).addEventListener('click', () => Telas.ir(n));
  $('mConversa').addEventListener('click', () => { Gota.abrir('conv', true); const n = $('chat').childElementCount; $('gTxt').textContent = n ? 'Conversa' : 'Nenhuma conversa ainda'; $('gFase').classList.add('tem'); botoes(); });
  $('mSinc').addEventListener('click', async () => { if (!window.Sinc) return; if (!Sinc.pareado()) return Ajustes.abrir('pc'); $('vSinc').textContent = 'Sincronizando…'; const r = await Sinc.agora(); if (Gota.aberta()) valores(); aviso(r.ok ? 'Tudo igual ao PC.' : 'Não consegui: ' + r.erro + '.'); });

  /* ---------- núcleo: Nuvem, Véu e Eclipse, os mesmos do PC ---------- */
  const nuc = window.novaNucleo, temNuc = !!nuc && !!window.__nucleoNuvem, DO = { nuvem: 'a', veu: 'o', eclipse: 'o' }; for (const b of ['mNucleo', 'bNuc', 'cNucleo']) $(b).hidden = !temNuc;
  function pintaNuc() { const L = nuc.lista(), a = L.find(x => x.id === nuc.atual) || L[0], d = a.diz || ''; $('nucleo').innerHTML = `<h1>${a.nome}</h1><p>${d.charAt(0).toUpperCase() + d.slice(1)}</p><div>${L.map(x => `<button data-nuc="${x.id}" aria-pressed="${x.id === a.id}"><img src="nucleo-${x.id}.jpg" alt=""><span>${x.nome}</span></button>`).join('')}</div><button class="bt vez" data-nuc="">Usar ${DO[a.id] || 'o'} ${a.nome}</button>`; }
  if (temNuc) Telas.registrar('nucleo', { abrir() { pintaNuc(); $('nucleo').classList.add('on'); }, fechar() { $('nucleo').classList.remove('on'); } });
  $('nucleo').addEventListener('click', e => { const b = e.target.closest('[data-nuc]'); if (!b) return; if (!b.dataset.nuc) return Telas.ir('conversa'); try { nuc.trocar(b.dataset.nuc); pintaNuc(); } catch (x) { aviso(x.message); } });
  addEventListener('nova-nucleo', () => { if (Telas.atual === 'nucleo') pintaNuc(); });

  /* ---------- Ajustes: um grupo aberto por vez, com o resumo à vista ---------- */
  const grupos = [...document.querySelectorAll('#cfg details')];
  function resumos() {
    const c = NV().cfg || {}, N = window.NovaNative, S = window.Sinc, v = id => ($(id).value || '').trim(), falta = (() => { try { const s = JSON.parse(N.alertasStatus()); return ['notificacoes', 'telaCheia', 'alarmesExatos', 'bateria'].filter(k => s[k] === false).length; } catch (_) { return 0; } })(), nm = $('listaMem').querySelectorAll('.item').length, sel = id => { const o = $(id).selectedOptions[0]; return o ? o.textContent : ''; };
    const T = { voce: [v('cNome'), v('cCidade')].filter(Boolean).join(', '), pc: S && S.pareado() ? pc() : 'Não está ligado', ia: [NV().temChave('groq') && 'Groq', NV().temChave('gemini') && 'Gemini'].filter(Boolean).join(' e ') || 'Falta a chave', voz: sel('cVoz'), nuc: nucleoNome(), carro: sel('cGps') + ', ' + sel('cMusica'), avisos: falta ? `Falta liberar ${falta} ${falta === 1 ? 'permissão' : 'permissões'}` : 'Tudo liberado', mem: nm ? `${nm} ${nm === 1 ? 'coisa guardada' : 'coisas guardadas'} sobre você` : 'Nada guardado ainda' };
    for (const k in T) { const e = $('v-' + k); e.textContent = T[k]; e.className = /^Falta/.test(T[k]) ? 'nao' : ''; }
  }
  const Ajustes = window.Ajustes = { abrir(g) { Gota.fechar(); $('bCfg').click(); if (g && $('g-' + g)) { $('g-' + g).open = true; } } };
  grupos.forEach(d => d.addEventListener('toggle', () => { resumos(); if (!d.open) return; grupos.forEach(x => { if (x !== d) x.open = false; }); setTimeout(() => { const t = d.getBoundingClientRect().top; if (t < 0 || t > innerHeight * .4) $('cfg').scrollTop += t - 12; }, 30); }));
  $('bCfg').addEventListener('click', () => { grupos.forEach(d => { d.open = false; }); setTimeout(() => { resumos(); marca(); $('cfg').scrollTop = 0; }, 0); }); $('cfgOk').addEventListener('click', () => setTimeout(() => { marca(); window.Inicio && window.Inicio.pintar(); }, 0)); $('cNucleo').addEventListener('click', () => Telas.ir('nucleo'));

  let tA = 0; const aviso = window.aviso = t => { $('aviso').textContent = t; $('aviso').classList.add('on'); clearTimeout(tA); tA = setTimeout(() => $('aviso').classList.remove('on'), 4200); };
  // quem volta com o botão do Android: gota → aula → tela → sai
  window.Pecas = { voltar() { if (Gota.aberta()) { Gota.fechar(); return true; } if (window.Leitor && window.Leitor.aberto()) { window.Leitor.fechar(); return true; } if (Telas.atual !== 'conversa') { Telas.ir('conversa'); return true; } return false; } };

  /* ---------- escrever e falar ---------- */
  const txt = $('txt'), tem = () => document.body.classList.toggle('temtexto', !!txt.value.trim());
  txt.addEventListener('input', tem); $('enviar').addEventListener('click', () => setTimeout(tem, 0)); txt.addEventListener('keydown', () => setTimeout(tem, 0));
  document.addEventListener('focusin', e => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !/^(checkbox|range|date|time)$/.test(e.target.type)) document.body.classList.add('digitando'); }); document.addEventListener('focusout', () => setTimeout(() => { if (!/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) document.body.classList.remove('digitando'); }, 80));
  const traco = window.NovaMic ? window.NovaMic.simbolo($('micG')) : null, antes = window.nucleoEstado; let ouvindo = 0; if (window.NovaMic) window.NovaMic.simbolo($('micT'));
  window.nucleoEstado = s => { if (antes) antes(s); B.dataset.estado = s; if (traco) traco.set({ listening: 'ouvindo', thinking: 'entendendo' }[s] || 'parado'); clearInterval(ouvindo); if (s === 'listening' && traco) ouvindo = setInterval(() => traco.voz(window.__vozNivel || 0), 60); };
})();
