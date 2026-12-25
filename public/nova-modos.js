/* NOVA — MODOS (usa a NOVA DYNAMIC IDENTITY de public/nova-identidade.js + public/tema-modos.css).
   Um seletor só: o chip ao lado do nome (mostra o modo atual) abre os cartões dos modos. A troca muda a cor da
   interface toda (inclusive o robô e os avisos, pelo estado publicado), põe o halo do modo no núcleo dourado e abre o
   que é daquele modo. Abrir o estudo ou um projeto pelo jeito de sempre também muda o modo sozinho.
   Voz/texto: "entrar no modo trabalho", "abrir o autopilot", "iniciar uma pesquisa sobre…", "voltar para a central". */
(function () {
  const I = window.NOVA_IDENTIDADE;
  if (!I || typeof processInput !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const H = (window.__novaCmdHandlers ||= {});
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };
  const alto = s => window.NovaCavalo && NovaCavalo.ligado ? s : s.toUpperCase();   // na interface do cavalo, sem palavra toda em maiúscula
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const html = document.documentElement;
  let modo = 'central', trocaT = null;

  /* ---------- aplicar a identidade ---------- */
  function aplicar(id, anim = true) {
    if (!I.MODOS[id] || !I.MODOS[id].disponivel) id = 'central';
    if (anim && id !== modo) { html.classList.add('trocando-modo'); clearTimeout(trocaT); trocaT = setTimeout(() => html.classList.remove('trocando-modo'), 650); }
    for (const c of [...html.classList]) if (c.startsWith('modo-')) html.classList.remove(c);
    html.classList.add('modo-' + id);
    const antes = modo; modo = id; window.__novaModo = id;
    // o núcleo da Central também muda: branco-azulado na Central, a cor do modo nos outros (a troca é suave, no desenho do núcleo)
    window.__orbHueAlvo = id === 'central' ? 30 : Math.round(I.rgbHsl(I.hex(I.MODOS[id].cor))[0]);
    if (!anim) window.__orbHueAtual = window.__orbHueAlvo;
    try { localStorage.setItem('nova.modo', id); } catch (_) {}
    if (typeof cfg !== 'undefined' && cfg.modoAtual !== id) { cfg.modoAtual = id; try { saveCfg(); } catch (_) {} }
    pintarChip(); if (seletor.classList.contains('on')) montarSeletor();
    if (antes !== id) dispatchEvent(new CustomEvent('nova-modo', { detail: { modo: id, antes } }));
    return id;
  }

  /* ---------- o chip e o seletor ---------- */
  const css = document.createElement('style');
  css.textContent = `
  #modoChip{display:inline-flex;align-items:center;gap:8px;margin-left:16px;padding:6px 14px 6px 10px;border-radius:999px;border:1px solid var(--id-borda);background:var(--id-fundo-ativo);
    color:var(--id-destaque);font-size:12px;letter-spacing:.14em;cursor:pointer;vertical-align:middle;transition:border-color .45s,background .45s,color .45s,box-shadow .45s;box-shadow:0 0 14px rgba(var(--id-rgb),.18)}
  #modoChip:hover{box-shadow:0 0 22px rgba(var(--id-rgb),.38)} #modoChip i{font-style:normal;font-size:15px;letter-spacing:0}
  #modoChip b{font-weight:600} #modoChip .pt{width:7px;height:7px;border-radius:50%;background:var(--id-principal);box-shadow:0 0 8px var(--id-brilho)}
  #modoSel{position:fixed;inset:0;z-index:80;display:none;place-items:center;background:rgba(2,4,8,.72);backdrop-filter:blur(6px)}
  #modoSel.on{display:grid;animation:modoIn .22s ease} @keyframes modoIn{from{opacity:0}}
  #modoSel .caixa{width:min(920px,94vw);max-height:90vh;overflow:auto;display:grid;gap:14px;padding:6px}
  #modoSel h3{margin:0;font-size:12px;letter-spacing:.3em;color:var(--id-destaque);font-weight:600}
  #modoSel .grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
  .modoCard{--m:#fff;position:relative;text-align:left;display:grid;gap:6px;padding:16px;border-radius:16px;border:1px solid color-mix(in srgb,var(--m) 35%,transparent);
    background:linear-gradient(160deg,color-mix(in srgb,var(--m) 14%,transparent),rgba(8,10,14,.75));color:#eef3f8;cursor:pointer;transition:transform .18s,border-color .2s,box-shadow .2s}
  .modoCard:hover{transform:translateY(-3px);border-color:var(--m);box-shadow:0 0 26px color-mix(in srgb,var(--m) 35%,transparent)}
  .modoCard .ic{font-size:26px} .modoCard b{font-size:16px;letter-spacing:.06em;color:var(--m)} .modoCard small{opacity:.75;font-size:12.5px;line-height:1.4}
  .modoCard.ativo{border-color:var(--m);box-shadow:0 0 0 1px var(--m),0 0 30px color-mix(in srgb,var(--m) 40%,transparent)}
  .modoCard.ativo::after{content:'● ATIVO';position:absolute;top:12px;right:14px;font-size:10px;letter-spacing:.18em;color:var(--m)}
  #modoSel .rod{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;font-size:12px;opacity:.85}
  #modoSel .nuc{justify-content:flex-start;gap:8px;opacity:1} #modoSel .nuc b{margin-right:6px;font-weight:600;color:var(--id-destaque)} #modoSel .nuc button{padding:8px 16px;border-radius:999px;border:1px solid var(--id-borda);background:none;color:#eef3f8;font:inherit;cursor:pointer}
  #modoSel .nuc button:hover{border-color:var(--id-destaque)} #modoSel .nuc button[aria-pressed=true]{background:var(--id-fundo-ativo);border-color:var(--id-destaque);color:var(--id-destaque)}
  @media (max-width:700px){#modoChip{margin-left:8px;padding:5px 10px} #modoChip b{display:none}}`;
  document.head.append(css);
  const chip = document.createElement('button'); chip.id = 'modoChip'; chip.title = 'Modos da NOVA';
  const brand = document.getElementById('brandName');
  if (brand && brand.parentNode) brand.parentNode.insertBefore(chip, brand.nextSibling); else document.body.append(chip);
  const seletor = document.createElement('div'); seletor.id = 'modoSel'; document.body.append(seletor);
  function pintarChip() { const m = I.MODOS[modo]; chip.innerHTML = `<span class="pt"></span><i>${m.icone}</i><b>${alto(m.nome)}</b>`; chip.setAttribute('aria-label', 'Modo atual: ' + m.nome); }
  function montarSeletor() {
    const lembrar = typeof cfg === 'undefined' || cfg.lembrarModo !== false;
    seletor.innerHTML = `<div class="caixa"><h3>${window.NovaCavalo && NovaCavalo.ligado ? 'Modos da NOVA' : '◈ MODOS DA NOVA'}</h3><div class="grade">${I.disponiveis().map(m => `<button class="modoCard${m.id === modo ? ' ativo' : ''}" data-m="${m.id}" style="--m:${m.cor}"><span class="ic">${m.icone}</span><b>${alto(m.nome)}</b><small>${m.descricao}</small></button>`).join('')}</div>
      ${window.novaNucleo ? `<div class="rod nuc" role="group" aria-label="Desenho do núcleo"><b>Núcleo</b>${window.novaNucleo.lista().map(n => `<button data-nuc="${n.id}" title="${n.diz}" aria-pressed="${n.id === window.novaNucleo.atual}">${n.nome}</button>`).join('')}</div>` : ''}
      <div class="rod"><button id="novaFluxos">Atalhos e GSM · Alt+J</button><label style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="modoLembrar" ${lembrar ? 'checked' : ''}> Abrir a NOVA no último modo usado</label><span>Esc fecha · diga “entrar no modo …”</span></div></div>`;
    seletor.querySelectorAll('.modoCard').forEach(b => b.onclick = () => { fecharSeletor(); entrar(b.dataset.m).catch(e => fala(e.message)); });
    seletor.querySelectorAll('[data-nuc]').forEach(b => b.onclick = () => { fecharSeletor(); try { window.novaNucleo.trocar(b.dataset.nuc); } catch (e) { fala(e.message); } });
    seletor.querySelector("#novaFluxos").onclick = () => { fecharSeletor(); window.novaAtalhos.abrir(); };
    seletor.querySelector('#modoLembrar').onchange = e => { if (typeof cfg !== 'undefined') { cfg.lembrarModo = e.target.checked; try { saveCfg(); } catch (_) {} } };
  }
  const abrirSeletor = () => { montarSeletor(); seletor.classList.add('on'); };
  const fecharSeletor = () => seletor.classList.remove('on');
  chip.onclick = () => seletor.classList.contains('on') ? fecharSeletor() : abrirSeletor();
  seletor.addEventListener('click', e => { if (e.target === seletor) fecharSeletor(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && seletor.classList.contains('on')) { e.stopPropagation(); fecharSeletor(); } }, true);

  /* ---------- entrar num modo (abre o que é dele) ---------- */
  const fecharGavetas = () => { for (const o of document.querySelectorAll('.side.open')) if (o.id !== 'drawer') o.classList.remove('open'); };
  async function entrar(id, op = {}) {
    const m = I.MODOS[id];
    if (!m) throw new Error('Não conheço esse modo.');
    if (!m.disponivel) { fala(`O modo ${m.nome} ainda está em preparação: as ferramentas dele não existem ainda.`); return { indisponivel: true }; }
    if (id === 'central') {
      fecharGavetas();
      if (LOCAL_TOOLS.sair_modo_trabalho) await LOCAL_TOOLS.sair_modo_trabalho();
      aplicar('central'); if (!op.silencioso) fala('Central.'); return { modo: 'central' };
    }
    aplicar(id);
    if (id !== 'trabalho') for (const pid of ['painel-projeto', 'trabalho']) sysCall('hud_popup', { tipo: 'lista_fechar', id: pid }).catch(() => {});
    if (!op.silencioso && id !== 'pesquisa') fala(`Modo ${m.nome}.`);
    if (id === 'estudo') return LOCAL_TOOLS.modo_estudo ? LOCAL_TOOLS.modo_estudo() : {};
    if (id === 'trabalho') return LOCAL_TOOLS.modo_trabalho ? LOCAL_TOOLS.modo_trabalho() : {};
    if (id === 'pesquisa' && window.novaPesquisa) return window.novaPesquisa.abrir(op.consulta);
    if (id === 'autopilot' && window.novaAutopilot) return window.novaAutopilot.abrir();
    return { modo: id };
  }
  window.novaModos = { entrar, aplicar, get atual() { return modo; }, abrirSeletor, fecharSeletor };

  // o jeito de sempre também troca o modo
  const embrulha = (nome, id, quando) => { const f = LOCAL_TOOLS[nome]; if (!f) return; LOCAL_TOOLS[nome] = async (...a) => { const r = await f(...a); if (!quando || quando(r)) aplicar(id); return r; }; };
  embrulha('modo_estudo', 'estudo');
  embrulha('modo_trabalho', 'trabalho');
  embrulha('trabalhar_com', 'trabalho', r => r && r.aberto);
  const _sair = LOCAL_TOOLS.sair_modo_trabalho;
  if (_sair) LOCAL_TOOLS.sair_modo_trabalho = async (...a) => { const r = await _sair(...a); if (modo === 'trabalho') aplicar('central'); return r; };
  const _st = H.trabalhar; if (_st) H.trabalhar = d => { aplicar('trabalho'); return _st(d); };

  // o desenho do núcleo (Nuvem, Véu, Eclipse): "troca o núcleo para o véu" funciona sem IA; a ferramenta serve à conversa ao vivo
  if (window.NOVA_NUCLEOS) {
  LOCAL_TOOLS.trocar_nucleo = async a => { if (!window.novaNucleo) throw new Error('Indisponível.'); return { ...window.novaNucleo.trocar(a.desenho || 'proximo'), instrucao: 'Diga em uma frase curta que trocou o núcleo.' }; };
  TOOL_DECLS.push({ name: 'trocar_nucleo', description: 'Troca o DESENHO do núcleo da NOVA (o desenho no centro da tela dela): nuvem, veu (véu) ou eclipse. Sem desenho = o próximo.',
    parameters: { type: 'OBJECT', properties: { desenho: { type: 'STRING', enum: window.NOVA_NUCLEOS.DESENHOS.map(d => d.id) } } } });
  ACTION_LABEL.trocar_nucleo = 'Trocando o núcleo';
  }

  // para a IA
  LOCAL_TOOLS.trocar_modo = async a => { const r = await entrar(String(a.modo || '').toLowerCase(), { consulta: a.pesquisa, silencioso: true }); return { ...(r || {}), modo, instrucao: r && r.indisponivel ? 'Diga que esse modo ainda está em preparação.' : 'Diga em uma frase que entrou no modo.' }; };
  TOOL_DECLS.push({ name: 'trocar_modo', description: 'Troca o MODO da NOVA (muda a cor da interface e abre o painel do modo): central (preto e prata, padrão), estudo (verde), trabalho (vermelho, escolher Claude ou ChatGPT), autopilot (ciano, operações/tarefas autônomas/rotinas), pesquisa (roxo, investigações com fontes).',
    parameters: { type: 'OBJECT', properties: { modo: { type: 'STRING', enum: I.lista().map(m => m.id) }, pesquisa: { type: 'STRING', description: 'no modo pesquisa: o que pesquisar (opcional)' } }, required: ['modo'] } });
  ACTION_LABEL.trocar_modo = 'Trocando de modo';
  const _b = buildSystemPrompt;
  buildSystemPrompt = function () { return _b.apply(this, arguments) + `\nMODO ATUAL: ${I.MODOS[modo].nome}. Modos: ${I.disponiveis().map(m => m.nome).join(', ')} (trocar_modo).`; };

  // voz / texto
  const NOMES = { central: 'central', estudo: 'estudo', estudos: 'estudo', trabalho: 'trabalho', autopilot: 'autopilot', 'auto pilot': 'autopilot', autopiloto: 'autopilot', 'piloto automatico': 'autopilot', pesquisa: 'pesquisa', pesquisas: 'pesquisa', criativo: 'criativo', criacao: 'criativo' };
  const ALVO = '(central|estudos?|trabalho|auto ?pilot|autopiloto|piloto automatico|pesquisas?|criativo|criacao)';
  const RE_MODO = new RegExp(`^(nova|central)?,? ?(quero |vamos |pode )?(entrar|entra|entre|ir|vai|abrir|abre|abra|mudar|muda|mude|trocar|troca|troque|ativar|ativa|ative|ligar|liga|voltar|volta)?( para| pro| pra| no| na| em)?( o| a)? ?(modo |painel )?${ALVO}$`);
  const RE_PESQ = /^(nova|central)?,? ?(quero |vamos |pode )?(iniciar|inicia|inicie|comecar|comeca|comece|fazer|faz|faca|abrir|abre|nova) (uma )?(nova )?(pesquisa|investigacao)( (sobre|de|do|da) (.+))?$/;
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    if (!window.NovaLocked && !(window.Live && Live.on)) {
      const t = String(raw || '').trim(), n = N(t).replace(/[?!.]+$/, '');
      const nu = window.NOVA_NUCLEOS && window.novaNucleo && window.NOVA_NUCLEOS.pedido(t);
      if (nu) { try { addMsg(t, 'user'); } catch (_) {} try { fala(`Pronto, núcleo ${window.novaNucleo.trocar(nu).nucleo}.`); } catch (e) { fala(e.message); } return; }
      const p = n.match(RE_PESQ);
      if (p) { try { addMsg(t, 'user'); } catch (_) {} const tema = p[9] ? ((t.match(/\b(?:sobre|de|do|da)\s+(.+)$/i) || [])[1] || p[9]).trim() : ''; await entrar('pesquisa', { consulta: tema }); return; }
      const m = n.match(RE_MODO);
      if (m && (m[3] || m[6])) { const id = NOMES[m[7].replace(/\s+/g, ' ')] || NOMES[m[7].replace(/\s+/g, '')]; if (id) { try { addMsg(t, 'user'); } catch (_) {} await entrar(id); return; } }
    }
    return _pi.call(this, raw, ...rest);
  };

  // ao abrir: volta ao último modo (se for a preferência), sem abrir painéis e sem cair num modo incompleto
  pintarChip();
  setTimeout(() => {
    let m = 'central';
    try { if (typeof cfg !== 'undefined' && cfg.lembrarModo !== false && cfg.modoAtual) m = cfg.modoAtual; } catch (_) {}
    if (m === 'trabalho') m = 'central';   // o modo trabalho abre a escolha: não reabre sozinho
    if (!I.MODOS[m] || !I.MODOS[m].disponivel) m = 'central';
    aplicar(m, false);
  }, 400);
})();
