/* NOVA — MENSAGENS: a fila de quem espera a sua resposta. Servidor: src/mensagens.js (a fila) e src/comunicacoes.js (leitura e filtro).
   Quem espera há mais tempo vem primeiro; a mensagem aberta é a única folha clara, com o pedido riscado e a resposta pronta embaixo.
   A NOVA só lê: copiar deixa o texto pronto para ele colar e enviar. Toda decisão tem Desfazer. Vermelho só para golpe e erro.
   Aberta pelo botão, por voz ("abre minhas mensagens") e pelos avisos (novaComunicacoes.abrir). Estilo: mensagens.css. */
(function () {
  if (typeof sysCall !== 'function') return;
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const CX = [['espera', 'Esperam você'], ['pessoas', 'Outras pessoas'], ['promocoes', 'Promoções'], ['automaticas', 'Automáticas'], ['suspeitas', 'Suspeitas']], NOME = Object.fromEntries(CX);
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'mensagens.css'; css.dataset.cavalo = ''; document.head.append(css);
  const raiz = document.createElement('div'); raiz.id = 'msgC'; raiz.setAttribute('role', 'dialog'); raiz.setAttribute('aria-label', 'Mensagens');
  raiz.innerHTML = `<header><h1><i aria-hidden="true"></i>Mensagens</h1><nav id="msgCaixas" aria-label="Caixas"></nav><button type="button" id="msgX" aria-label="Fechar as mensagens">×</button></header>
    <p id="msgFrase" aria-live="polite"></p>
    <main><ul id="msgFila" aria-label="Mensagens"></ul><article id="msgFolha" tabindex="-1"></article></main>
    <footer><label for="msgBusca">Procurar</label><input id="msgBusca" autocomplete="off" maxlength="80" placeholder="nome, assunto ou palavra"><button type="button" id="msgLer">Ler agora</button><button type="button" id="msgAvisos">Avisos</button></footer>
    <div id="msgAviso" role="status" hidden></div>`;
  document.body.append(raiz);
  const F = $('msgFolha'), L = $('msgFila'), B = $('msgBusca');

  /* ---------- estado e dados ---------- */
  const S = { aberto: false, cx: 'espera', k: null, q: '', muda: false, lembra: false, avisos: false, tudo: false, apaga: false, erro: '', t: 0, assina: '' };
  let D = null, C = null, vez = 0, vezC = 0; const rasc = new Map();   // rasc: o que ele já mudou na resposta, por conversa
  const lista = () => (D ? (S.q ? D.conversas : D.conversas.filter(c => c.cx === S.cx)) : []), conta = k => (D ? D.conta[k] : 0) || 0;
  async function carregar(quieto) {
    const eu = ++vez; try { const d = await sys('mensagens_ver', S.q ? { busca: S.q } : {}); if (eu !== vez) return; D = d; S.erro = ''; } catch (e) { if (eu !== vez) return; S.erro = e.message; }
    const l = lista(); if (S.k && !l.some(c => c.k === S.k)) S.k = null; if (!S.k && l[0] && !S.avisos) S.k = l[0].k;
    const as = JSON.stringify([D, S.erro, S.cx, S.k, Math.floor(Date.now() / 60000)]); if (quieto && as === S.assina) return; S.assina = as;
    topo(); fila(); await abreFolha(quieto);
  }
  async function abreFolha(quieto) {
    const eu = ++vezC; if (S.avisos) return folha();
    if (!S.k) { C = null; return folha(); }
    let c; try { c = await sys('mensagens_abrir', { k: S.k }); } catch (e) { if (eu !== vezC) return; C = null; S.erroC = e.message; return folha(); }
    if (eu !== vezC) return; const mudou = !C || JSON.stringify({ ...C, novas: 0 }) !== JSON.stringify({ ...c, novas: 0 });
    // enquanto ele escreve, a folha não é redesenhada
    if (quieto && (!mudou || (F.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA' && C && C.k === c.k))) return;
    C = c; folha(); const x = lista().find(y => y.k === c.k); if (x && x.novas) { D.conta[x.cx] = /^(espera|suspeitas)$/.test(x.cx) ? D.conta[x.cx] : Math.max(0, conta(x.cx) - x.novas); x.novas = 0; topo(); fila(); }
  }

  /* ---------- desenho ---------- */
  const faz = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? [m, 'min'] : m < 48 * 60 ? [Math.round(m / 60), 'h'] : [Math.round(m / 1440), 'dias']; };
  const diaDe = t => { const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n === 0 ? 'hoje' : n === 1 ? 'ontem' : n === 2 ? 'anteontem' : new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: n > 300 ? 'long' : 'short' }).replace('.', ''); };
  const horaDe = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), hora = t => diaDe(t) + ' às ' + horaDe(t);
  const palavra = n => ['', 'Uma pessoa', 'Duas pessoas', 'Três pessoas', 'Quatro pessoas', 'Cinco pessoas'][n] || n + ' pessoas';
  function topo() {
    $('msgCaixas').innerHTML = CX.map(([k, n]) => { const q = conta(k); return `<button type="button" data-cx="${k}" aria-pressed="${S.cx === k && !S.q}" class="${k === 'suspeitas' && q ? 'msg-golpe' : ''}">${n}${q ? `<i>${q}</i>` : ''}</button>`; }).join('');
    $('msgAvisos').setAttribute('aria-pressed', S.avisos); $('msgFrase').innerHTML = frase();
  }
  function frase() {
    if (S.erro) return `<em>Não consegui abrir as mensagens: ${esc(S.erro)}</em>`; if (!D) return 'Abrindo…';
    const ruim = D.erro ? `<em>${/recusou|senha/i.test(D.erro) ? 'O Gmail recusou o acesso' : 'Não consegui ler o e-mail'}${D.lido ? ' (última leitura ' + hora(Date.parse(D.lido)).replace(' às ', ', às ') + ')' : ''}.</em> ` : '';
    if (S.q) { const k = lista().length; return `<b>${k ? k + (k === 1 ? ' conversa' : ' conversas') : 'Nada'}</b> com “${esc(S.q)}”, em todas as caixas.`; }
    const n = conta('espera'), v = lista()[0];
    return ruim + { espera: n ? `<b>${palavra(n)} ${n === 1 ? 'espera' : 'esperam'} resposta.</b> ${n > 1 && v ? `${esc(v.de)} espera desde ${hora(v.t).replace(' às ', ', às ')}.` : ''}` : D.alguma ? '<b>Tudo respondido.</b>' : 'Ainda não li nenhuma mensagem.', pessoas: 'Gente de verdade, mas que não pediu nada ou que você já respondeu.', promocoes: 'Separadas pelo filtro, sem gastar IA. Não apago nada do seu e-mail.', automaticas: 'Pedidos, comprovantes e avisos de sistema.', suspeitas: conta('suspeitas') ? '<b>Não clique em nada daqui.</b> Eu deixei os links desligados.' : 'Nenhuma mensagem suspeita.' }[S.cx];
  }
  function fila() {
    const l = lista(), rola = L.scrollTop, foco = L.contains(document.activeElement) ? document.activeElement.dataset.k : ''; L.className = S.cx === 'suspeitas' && !S.q ? 'msg-golpe' : '';
    L.innerHTML = l.map(c => { const e = c.cx === 'espera' && !S.q, [n, u] = faz(c.t); return `<li><button type="button" data-k="${c.k}" aria-current="${c.k === S.k && !S.avisos}" class="${c.novas || e ? '' : 'msg-lida'}"><span class="${e ? 'msg-num' : 'msg-data'}">${e ? `${n}<small>${u}</small>` : c.novas > 1 ? c.novas + ' novas' : diaDe(c.t)}</span><b>${esc(c.de)}</b><span>${c.urgente ? 'Urgente. ' : ''}${esc(c.resumo)}</span></button></li>`; }).join('')
      || (D ? `<li class="msg-nada">${S.q ? 'Tente outra palavra, ou só o nome da pessoa.' : S.cx === 'espera' ? 'A fila está vazia.' : 'Nada nesta caixa.'}</li>` : '');
    L.scrollTop = rola; if (foco) { const b = L.querySelector(`[data-k="${foco}"]`); if (b) b.focus({ preventScroll: true }); }
  }
  const curtaUrl = t => t.replace(/https?:\/\/[^\s<>]{50,}/g, u => { try { return new URL(u).origin + '/…'; } catch (_) { return u.slice(0, 40) + '…'; } });
  // risca no texto os trechos que o servidor conferiu
  function risca(t, tr) {
    const c = []; for (const x of tr || []) { const i = t.indexOf(x); if (i >= 0 && !c.some(([a, b]) => i < b && i + x.length > a)) c.push([i, i + x.length]); }
    let p = 0, r = ''; for (const [a, b] of c.sort((x, y) => x[0] - y[0])) { r += esc(t.slice(p, a)) + '<mark>' + esc(t.slice(a, b)) + '</mark>'; p = b; } return r + esc(t.slice(p));
  }
  const voltar = '<button type="button" id="msgVolta">Voltar para a lista</button>', onde = c => (c.canal === 'whatsapp' ? 'WhatsApp' : 'e-mail');
  function corpo(c) {
    const ms = c.mensagens, na = ms.filter(m => m.espera), mostra = S.tudo || c.cx === 'suspeitas' ? ms : na.length ? na.slice(-6) : ms.slice(-1), resto = c.total - mostra.length, varias = mostra.length > 1;
    const partes = mostra.map(m => { let t = curtaUrl(m.texto.trim()).replace(/\n\s*\n+/g, '\n'); const corta = !S.tudo && t.length > 900; if (corta) t = t.slice(0, 760).replace(/\s+\S*$/, '') + '…'; return `${varias ? `<p class="msg-hora">${hora(m.t)}${m.espera || !na.length ? '' : ', já resolvida'}</p>` : ''}<p class="msg-texto${t.length > 230 ? ' msg-longa' : ''}${varias ? ' msg-varias' : ''}">${risca(t, m.trechos) || '<span class="msg-hora">Sem texto.</span>'}</p>${corta ? '<button type="button" class="msg-lig" data-tudo>Ver inteira</button>' : ''}`; }).join('');
    const an = ms.flatMap(m => m.anexos);
    return (resto > 0 && !S.tudo && ms.length > mostra.length ? `<button type="button" class="msg-lig msg-antes" data-tudo>${resto === 1 ? 'Ver a mensagem de antes' : `Ver as ${resto} de antes`}</button>` : '') + partes + (an.length ? `<p class="msg-anexo">${an.length === 1 ? 'Anexo' : 'Anexos'}: ${an.slice(0, 6).map(a => esc(a.nome) + (a.perigo ? ' <em>(pode executar um programa)</em>' : '')).join(', ')}. Eu não ${an.length === 1 ? 'abri' : 'abri nenhum'}.</p>` : '');
  }
  function folha() {
    const rola = F.scrollTop, mesma = F.dataset.k === String(S.avisos ? 'avisos' : S.k); F.dataset.k = S.avisos ? 'avisos' : S.k; F.className = '';
    if (S.avisos) { ajustes(); return; }
    if (!C) { vazia(); return; }
    const c = C, cab = `${voltar}<div class="msg-quem"><h2>${esc(c.de)}</h2><p>${onde(c)}${c.canal === 'email' && c.email && c.email !== c.de ? ` de ${esc(c.email)}` : ''}, ${hora(c.mensagens[c.mensagens.length - 1].t)}</p></div>${c.assunto && /^(espera|pessoas|suspeitas)$/.test(c.cx) ? `<p class="msg-assunto">${esc(c.assunto)}</p>` : ''}`;
    if (c.cx === 'suspeitas') { F.className = 'msg-golpe'; F.innerHTML = `<div class="msg-dentro">${cab}<ul class="msg-motivos">${(c.minha || !c.motivos.length ? ['você marcou este remetente como suspeito'] : c.motivos).map(x => `<li>${esc(x[0].toUpperCase() + x.slice(1))}.</li>`).join('')}</ul>${corpo(c)}<div class="msg-acoes"><button type="button" class="msg-bt msg-sim" data-golpe>É golpe mesmo</button><button type="button" class="msg-bt" data-confio>Conheço, pode confiar</button></div></div>`; return; }
    const espera = c.cx === 'espera', guarda = rasc.get(c.k), txt = guarda !== undefined ? guarda : c.resposta, onde2 = onde(c) === 'WhatsApp' ? 'WhatsApp' : 'e-mail';
    F.innerHTML = `<div class="msg-dentro ${mesma ? 'msg-parada' : ''}">${cab}${c.cuidado ? `<p class="msg-cuidado">Cuidado: ${esc(c.cuidado)}.</p>` : ''}${/^(promocoes|automaticas)$/.test(c.cx) && c.assunto ? `<p class="msg-assunto">${esc(c.assunto)}</p>` : ''}${corpo(c)}
      ${c.quer || c.falta ? `<dl class="msg-quer">${c.quer ? `<dt>Quer</dt><dd>${esc(c.quer)}</dd>` : ''}${c.falta ? `<dt>Falta</dt><dd>${esc(c.falta)}</dd>` : ''}</dl>` : ''}
      ${espera ? `<div class="msg-resp"><label for="msgResp">${c.resposta ? 'Resposta pronta, mude o que quiser' : c.lendo ? 'Já trago uma resposta pronta. Se preferir, escreva a sua' : 'Sua resposta'}</label><textarea id="msgResp" rows="2" maxlength="4000" placeholder="Escreva aqui">${esc(txt)}</textarea><div class="msg-acoes">${S.lembra ? `<span>Lembrar</span>${c.lembrar.map(x => `<button type="button" class="msg-bt" data-lembra="${esc(x.quando)}">${esc(x.rotulo)}</button>`).join('')}<button type="button" class="msg-lig" data-delembra>Voltar</button>`
        : `<button type="button" class="msg-bt msg-sim" data-copia>${txt.trim() ? 'Copiar e abrir' : 'Abrir'} o ${onde2}</button>${c.pc ? `<button type="button" class="msg-bt" data-pc>Montar PC${c.pc.teto ? ' até R$ ' + c.pc.teto.toLocaleString('pt-BR') : ''}</button>` : ''}<button type="button" class="msg-lig" data-depois>Lembrar depois</button><button type="button" class="msg-lig" data-feito>Não precisa responder</button>`}</div></div>` : `<div class="msg-acoes"><button type="button" class="msg-bt" data-abre>Abrir ${c.canal === 'whatsapp' ? 'o WhatsApp' : 'no Gmail'}</button></div>`}
      <p class="msg-porque">${espera ? 'Quem envia é você, eu nunca mando nada sozinha. ' : ''}Está aqui porque ${esc(c.porque)}. ${S.muda ? 'Mudar para:' : '<button type="button" data-muda>Está no lugar errado</button>'}</p>${S.muda ? `<div class="msg-mudar">${CX.map(([k, n]) => `<button type="button" data-para="${k}" aria-pressed="${c.cx === k}">${n}</button>`).join('')}</div>` : ''}</div>`;
    F.scrollTop = mesma ? rola : 0; cresce();
  }
  function cresce() { const t = $('msgResp'); if (!t || CSS.supports('field-sizing', 'content')) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  function vazia() {
    F.className = 'msg-vazia'; const p = conta('promocoes'), a = conta('automaticas'), esp = S.cx === 'espera' && !S.q, lado = [p && `${p} ${p === 1 ? 'promoção' : 'promoções'}`, a && `${a} ${a === 1 ? 'automática' : 'automáticas'}`].filter(Boolean).join(' e ');
    const sem = D && !D.email_ligado; F.innerHTML = `<div class="msg-dentro msg-vazio">${voltar}<h2>${S.erroC && S.k ? esc(S.erroC) : !D ? 'Abrindo…' : esp ? 'Ninguém espera você.' : S.q ? 'Não achei.' : 'Nada por aqui.'}</h2>${esp && D ? `<p>${lado ? `${lado} ${p + a === 1 ? 'ficou' : 'ficaram'} de lado. ` : ''}Eu aviso quando alguém precisar de você.</p>` : ''}${sem ? '<p>O e-mail ainda não está ligado, então aqui só aparece o WhatsApp.</p><div class="msg-acoes"><button type="button" class="msg-bt msg-sim" data-ligar>Ligar o e-mail</button></div>' : ''}</div>`;
  }
  function ajustes() {
    const g = (D && D.config) || {}, av = g.avisar || [], s = g.silencio, nf = g.na_fila || {}, h = v => String(v || '').padStart(5, '0');
    F.innerHTML = `<div class="msg-dentro">${voltar}<div class="msg-quem"><h2>Avisos</h2></div><p class="msg-diz">Leio o e-mail a cada ${g.minutos || 10} minutos. Do WhatsApp, vejo só o que aparece nas notificações do Windows.</p>
      <form id="msgAj" class="msg-aj"><label><input type="checkbox" name="urgente" ${av.includes('urgente') ? 'checked' : ''}> Avisar quando for urgente</label><label><input type="checkbox" name="suspeito" ${av.includes('suspeito') ? 'checked' : ''}> Avisar quando parecer golpe</label><label><input type="checkbox" name="importante" ${av.includes('importante') ? 'checked' : ''}> Avisar também o que for só importante</label>
      <div><label><input type="checkbox" name="quieto" ${s ? 'checked' : ''}> Ficar em silêncio</label><span>das <input type="time" name="de" value="${h(s ? s.de : '22:00')}" aria-label="Começo do silêncio"> às <input type="time" name="ate" value="${h(s ? s.ate : '07:00')}" aria-label="Fim do silêncio"></span></div>
      <div class="msg-acoes"><button class="msg-bt msg-sim">Salvar</button></div></form>
      <p class="msg-porque">Se você responder pelo Gmail, a pessoa sai da fila sozinha. No WhatsApp eu não vejo a sua resposta: marque aqui, ou a mensagem sai depois de ${nf.whatsapp || 3} dias (no e-mail, ${nf.email || 7}). De grupo, só entra na fila o que fala o seu nome.</p>
      <p class="msg-porque">Fica tudo só neste PC, por ${g.dias || 30} dias. <button type="button" data-apaga>${S.apaga ? 'Confirmar: apagar o que está nesta tela' : 'Apagar o que eu guardei'}</button>${S.apaga ? ' Nada é apagado no Gmail nem no WhatsApp.' : ''}</p></div>`;
  }
  const pinta = () => { topo(); fila(); folha(); };

  /* ---------- ações ---------- */
  const larga = () => innerWidth > 860, limpa = () => { S.muda = S.lembra = S.avisos = S.tudo = S.apaga = false; };
  let T = 0; function avisa(t, desfaz, erro) { const a = $('msgAviso'); a.className = erro ? 'msg-erro' : ''; a.innerHTML = `<span>${esc(t)}</span>${desfaz ? '<button type="button">Desfazer</button>' : ''}`; a.hidden = false; clearTimeout(T); T = setTimeout(() => { a.hidden = true; }, desfaz ? 8000 : 5000); const b = a.querySelector('button'); if (b) b.onclick = () => { a.hidden = true; desfaz(); }; }
  async function vai(k, abre = true) { if (k !== S.k) { limpa(); C = null; } S.avisos = false; S.k = k; raiz.classList.toggle('msg-aberta', abre && !!k); topo(); fila(); await abreFolha(); if (abre && !larga()) F.focus({ preventScroll: true }); }
  // decide, passa para a próxima da fila e deixa voltar atrás
  let decidindo = false;
  async function decide(a, diz) {
    if (!C || decidindo) return null; decidindo = true; const c = C, l = lista(), i = l.findIndex(x => x.k === c.k), cx = S.cx;
    try {
      const r = await sys('mensagens_decidir', { ids: c.ids, ...a }), guarda = rasc.get(c.k); rasc.delete(c.k); limpa(); const p = l[i + 1] || l[i - 1]; S.k = p ? p.k : null; C = null; raiz.classList.toggle('msg-aberta', false); await carregar();
      avisa(typeof diz === 'function' ? diz(r) : diz, async () => { try { await sys('mensagens_decidir', { ids: c.ids, como: 'voltar' }); if (guarda !== undefined) rasc.set(c.k, guarda); S.cx = cx; S.q = B.value = ''; limpa(); S.k = c.k; await carregar(); } catch (e) { avisa(e.message, null, true); } }); return r;
    } catch (e) { avisa(e.message, null, true); return null; } finally { decidindo = false; }
  }
  const abreFora = async c => { if (c.canal === 'email') { window.open(c.abrir, '_blank'); return true; } try { await sys('abrir_programa', { nome: 'whatsapp' }); return true; } catch (_) { try { await sys('abrir_site', { url: 'https://web.whatsapp.com' }); return true; } catch (_) { return false; } } };
  const copiar = async t => { try { await navigator.clipboard.writeText(t); return true; } catch (_) { return false; } };
  async function copia() {
    const c = C, t = $('msgResp').value.trim(); if (!t) { if (!await abreFora(c)) avisa('Não consegui abrir o WhatsApp.', null, true); return; }
    if (/_{2,}/.test(t)) { avisa('Falta completar a resposta.'); const x = $('msgResp'), i = x.value.search(/_{2,}/); x.focus(); x.setSelectionRange(i, i + x.value.slice(i).match(/^_+/)[0].length); return; }
    const ja = await copiar(t), r = await decide({ como: 'respondida', texto: t }, x => (ja || x.copiado ? 'Copiado. É só colar e enviar.' : 'Não consegui copiar o texto. Desfaça e copie com o mouse.')); if (r) await abreFora(c);
  }
  async function ler(b) {
    b.disabled = true; b.textContent = 'Lendo…';
    try { const r = await sys('comunicacoes_sincronizar', {}); if (window.novaComunicacoes) window.novaComunicacoes.analisar(); const er = (r.erros || [])[0]; await carregar(); avisa(r.ocupado ? 'Já estou lendo.' : er ? er : r.novos ? `Li agora: ${r.novos} ${r.novos === 1 ? 'nova' : 'novas'}.` : 'Li agora: nada de novo.', null, !!er); } catch (e) { avisa(e.message, null, true); }
    b.disabled = false; b.textContent = 'Ler agora';
  }
  raiz.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !raiz.contains(b)) return; const d = b.dataset;
    if (b.id === 'msgX') return fechar(); if (b.id === 'msgLer') return ler(b);
    if (d.cx) { S.cx = d.cx; S.q = B.value = ''; limpa(); S.k = null; C = null; L.scrollTop = 0; raiz.classList.remove('msg-aberta'); return carregar(); }
    if (d.k) return vai(d.k); if (b.id === 'msgVolta') { S.avisos = false; raiz.classList.remove('msg-aberta'); return pinta(); }
    if (b.id === 'msgAvisos') { S.avisos = !S.avisos; S.apaga = false; raiz.classList.toggle('msg-aberta', S.avisos); return pinta(); }
    if (d.apaga != null) { if (!S.apaga) { S.apaga = true; return folha(); } try { await sys('comunicacoes_apagar_dados', {}); limpa(); S.k = null; C = null; raiz.classList.remove('msg-aberta'); await carregar(); avisa('Apaguei o que eu guardava aqui.'); } catch (x) { avisa(x.message, null, true); } return; }
    if (d.ligar != null) { const s = $('btnSettings'); fechar(); if (s) s.click(); return; }
    if (!C) return; const c = C;
    if (d.tudo != null) { S.tudo = true; return folha(); }
    if (d.copia != null) return copia(); if (d.abre != null) { if (!await abreFora(c)) avisa('Não consegui abrir o WhatsApp.', null, true); return; }
    if (d.pc != null) { try { await sys('montador_abrir', { novo: c.pc }); } catch (x) { avisa(x.message, null, true); } return; }
    if (d.depois != null || d.delembra != null) { S.lembra = d.depois != null; return folha(); }
    if (d.lembra) { const t = b.textContent; return decide({ como: 'lembrar', quando: d.lembra }, `Lembrete marcado: ${t[0].toLowerCase() + t.slice(1)}.`); }
    if (d.feito != null) return decide({ como: 'dispensada' }, c.de + ' saiu da fila.');
    if (d.muda != null) { S.muda = true; return folha(); }
    if (d.para) { if (d.para === c.cx) { S.muda = false; return folha(); } return decide({ como: 'mover', caixa: d.para }, r => `Certo: ${c.de} foi para “${NOME[d.para]}”${r.remetente ? ', e as próximas também' : ''}.`); }
    if (d.golpe != null) return decide({ como: 'golpe' }, r => (r.remetente ? 'Certo. As próximas dele já caem em Suspeitas.' : 'Certo, tirei daqui.'));
    if (d.confio != null) return decide({ como: 'confio' }, r => `Movi para “${NOME[r.cx] || 'Outras pessoas'}”.`);
  });
  F.addEventListener('input', e => { if (e.target.id !== 'msgResp' || !C) return; rasc.set(C.k, e.target.value); cresce(); const b = F.querySelector('[data-copia]'); if (b) b.textContent = `${e.target.value.trim() ? 'Copiar e abrir' : 'Abrir'} o ${onde(C)}`; });
  F.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target; try { await sys('comunicacoes_config', { silencio: f.quieto.checked && f.de.value && f.ate.value ? { de: f.de.value, ate: f.ate.value } : null, avisar: ['urgente', 'suspeito', 'importante'].filter(k => f[k].checked) }); limpa(); raiz.classList.remove('msg-aberta'); await carregar(); avisa('Avisos salvos.'); } catch (x) { avisa(x.message, null, true); }
  });
  let bT = 0; B.oninput = () => { clearTimeout(bT); bT = setTimeout(() => { S.q = B.value.trim(); limpa(); S.k = null; C = null; carregar(); }, 220); };

  /* ---------- abrir / fechar / teclado ---------- */
  function abrir(o) {
    o = o || {}; for (const el of document.querySelectorAll('.side.open')) if (el.id !== 'drawer') el.classList.remove('open');
    for (const n of ['novaCentral', 'novaAgentes', 'novaAgenda']) if (window[n] && window[n].aberta) try { window[n].fechar(); } catch (_) {}
    S.aberto = true; window.__centralAberta = true; raiz.classList.add('msg-on'); raiz.classList.remove('msg-aberta'); $('msgAviso').hidden = true;
    S.cx = NOME[o.caixa] ? o.caixa : 'espera'; S.q = B.value = o.busca || ''; limpa(); S.k = null; C = null; pinta(); carregar();
    clearInterval(S.t); S.t = setInterval(() => { if (S.aberto && !decidindo) carregar(true); }, 20000);
  }
  function fechar() { S.aberto = false; window.__centralAberta = false; raiz.classList.remove('msg-on', 'msg-aberta'); clearInterval(S.t); }
  const campo = () => /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
  addEventListener('keydown', e => {
    if (!S.aberto || window.NovaLocked) return;
    if (e.key === 'Escape') { if (campo() && document.activeElement !== B) return document.activeElement.blur(); if (S.q || B.value) { S.q = B.value = ''; S.k = null; C = null; B.blur(); return carregar(); } if (S.avisos || S.lembra || S.muda) { limpa(); raiz.classList.remove('msg-aberta'); return pinta(); } if (raiz.classList.contains('msg-aberta')) return raiz.classList.remove('msg-aberta'); return fechar(); }
    if (campo() && document.activeElement !== B) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.ctrlKey && !e.altKey && !e.metaKey) { const l = lista(), i = l.findIndex(c => c.k === S.k), p = l[Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (p && p.k !== S.k) { e.preventDefault(); vai(p.k, larga()); const b = L.querySelector('[aria-current=true]'); if (b) b.scrollIntoView({ block: 'nearest' }); } }
  });
  // é só começar a digitar: a letra entra na busca daqui (e não no campo da tela inicial, escondido atrás)
  addEventListener('keydown', e => { if (!S.aberto || window.NovaLocked || e.key.length !== 1 || e.key === ' ' || e.ctrlKey || e.metaKey || e.altKey || campo() || document.activeElement.isContentEditable || document.querySelector('.modal.open,dialog[open]')) return; B.focus(); }, true);
  // por voz ou texto, sem IA: "mensagens", "abre minhas mensagens", "quem está esperando resposta?", "mensagens suspeitas"
  function atalho(raw) {
    const n = String(raw || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[?.!,]+/g, ' ').replace(/\s+/g, ' ').trim(); if (!n || n.length > 60) return null;
    const m = n.match(/^(?:nova )?(?:(?:abre|abrir|abra|mostra|mostrar|mostre|ver|quero ver|me mostra|vai para)\s+)?(?:a |as |minhas |tela de |tela |central de )*(?:mensagens|comunicacoes)(?: (suspeitas|automaticas|de promocao|em espera))?$/);
    if (m) return m[1] ? { suspeitas: 'suspeitas', automaticas: 'automaticas', 'de promocao': 'promocoes' }[m[1]] || 'espera' : 'espera';
    return /^(?:nova )?(?:quem|tem alguem)(?: que)? (?:esta |ta |estao |tao )?(?:me )?(?:espera|esperam|esperando|aguardando)(?: (?:a |uma |por |por uma |minha |a minha )*resposta)?$/.test(n) ? 'espera' : null;
  }
  if (typeof processInput === 'function') {
    const _pi = processInput;
    processInput = async function (raw) {
      if (!window.NovaLocked) { const cx = atalho(raw); if (cx) { try { addMsg(raw, 'user'); } catch (_) {} abrir({ caixa: cx }); let t = 'Abri as suas mensagens.'; try { const n = (await sys('mensagens_ver', {})).conta.espera; if (cx === 'espera') t = n ? `${palavra(n)} ${n === 1 ? 'espera' : 'esperam'} resposta.` : 'Ninguém está esperando resposta.'; } catch (_) {} try { addMsg(t, 'bot'); } catch (_) {} return true; } }
      return _pi.apply(this, arguments);
    };
  }
  window.__novaMensagensAtalho = atalho;
  window.novaMensagens = { abrir, fechar, recarregar: () => S.aberto && !decidindo && carregar(true), get aberta() { return S.aberto; } };
})();
