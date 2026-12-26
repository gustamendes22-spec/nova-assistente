/* NOVA — MONTAR PC: as opções lado a lado, trocar peça, margem e o orçamento do cliente. As contas e o encaixe vêm prontos do servidor
   (src/montador.js); aqui só mostra e pergunta. A busca das peças é a mesma das listas (src/pesquisador.js). */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function sys(name, args = {}) {
    const r = await fetch('/api/tool', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-nova-token': window.NOVA_TOKEN }, body: JSON.stringify({ name, args }) });
    let j = {}; try { j = await r.json(); } catch (_) {} if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j.result;
  }
  const brl = v => 'R$ ' + (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), redondo = v => 'R$ ' + Math.round(+v || 0).toLocaleString('pt-BR');
  const num = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 }), hm = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  let P = null, C = {}, L = [], lado = null, vez = 0, busca = 0;            // lado: null | {t:'troca', m, k} | {t:'orc'}

  let avT; const avisa = t => { const a = $('aviso'); a.textContent = t; a.hidden = false; clearTimeout(avT); avT = setTimeout(() => { a.hidden = true; }, 4200); };
  const tenta = async f => { try { return await f(); } catch (e) { avisa(e.message); return null; } };
  const quando = iso => { const d = new Date(iso), dias = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5); return dias <= 0 ? ['vistos hoje às ' + hm(d), 0] : [dias === 1 ? 'de ontem' : `de ${dias} dias atrás`, dias]; };

  /* ---------- topo e rodapé ---------- */
  function topo() {
    $('novo').hidden = !P; const s = $('antes'); s.hidden = L.length < 2 || !P;
    s.innerHTML = L.map(x => `<option value="${esc(x.id)}" ${P && x.id === P.id ? 'selected' : ''}>${esc([x.cliente || x.nome, x.teto ? 'até ' + redondo(x.teto) : '', new Date(x.criado).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })].filter(Boolean).join(', '))}</option>`).join('');
    const f = $('contas'); f.hidden = !P; if (!P) return;
    const cp = (k, r, v, a, d, cls = '') => `<label class="${cls}"><span>${r}</span><div>${a ? `<b>${a}</b>` : ''}<input data-conta="${k}" inputmode="decimal" value="${v}">${d ? `<b>${d}</b>` : ''}</div></label>`;
    if (!f.contains(document.activeElement)) f.innerHTML = cp('teto', 'Teto do cliente', P.teto ? num(P.teto) : '', 'R$') + cp('margem', 'Sua margem', num(P.margem), '', '%', 'pc') + cp('mao', 'Mão de obra', num(P.mao), 'R$') + '<p>A margem e a mão de obra ficam guardadas para o próximo.</p>';
  }
  function frase() {
    const f = $('frase'); if (!P) { f.textContent = ''; return; }
    const n = P.montagens.length, [q, dias] = quando(P.criado), custos = P.montagens.map(m => m.cliente), dif = Math.max(...custos) - Math.min(...custos), acima = P.montagens.filter(m => m.acima).length, ruins = P.montagens.filter(m => !m.encaixa).length;
    f.innerHTML = [`<b>${n === 1 ? 'Uma opção' : n + ' opções'}${P.teto ? ' até ' + redondo(P.teto) : ''}</b>${P.cliente ? ' para ' + esc(P.cliente) : ''}, com preços ${q}.`,
      ruins ? `<em>${ruins === 1 ? 'Uma delas tem' : ruins + ' delas têm'} peça que não encaixa.</em>` : acima ? `<em>${acima === n ? (n === 1 ? 'Ela passa' : 'Todas passam') : acima === 1 ? 'Uma passa' : acima + ' passam'} do teto com a sua margem.</em> <button type="button" data-refaz>Procurar peças que caibam</button>` : dias > 0 ? '<em>Confira os preços antes de mandar.</em>' : !P.margem && !P.mao ? 'Ponha a sua margem aqui embaixo: sem ela, o cliente paga só o preço das peças.' : n > 1 && dif >= 1 ? `Da mais barata para a mais cara são ${redondo(dif)}.` : ''].filter(Boolean).join(' ');
  }

  /* ---------- lado a lado ---------- */
  function tabela() {
    const ms = P.montagens, igual = k => ms.length > 1 && ms.every(m => m.esc.find(x => x.parte === k).produto === ms[0].esc.find(x => x.parte === k).produto), cl = i => (P.escolhida === i ? ' claro' : '');
    const t = [`<span class="rot topo"></span>` + ms.map((m, i) => `<div class="topo${cl(i)}"><h2>${esc(m.nome)}</h2><span class="num">${redondo(m.cliente)}</span><p>${m.acima ? `<span class="erro">Passa ${redondo(m.acima)} do teto.</span><br>` : ''}${m.sobra > 0 ? `Peças ${redondo(m.custo)}, sobra ${redondo(m.sobra)}` : m.sobra < 0 ? `<span class="erro">Abaixo do custo das peças, ${redondo(m.custo)}</span>` : 'Só as peças, sem margem'}${m.encaixa ? '' : '<br><span class="erro">Tem peça que não encaixa</span>'}</p><button type="button" class="bt${P.escolhida === i ? ' sim' : ''}" data-escolhe="${i}">${P.escolhida === i ? 'Escolhida' : 'Fazer orçamento'}</button></div>`).join('')];
    for (const k of P.partes) t.push(`<span class="rot">${esc(k)}</span>` + ms.map((m, i) => { const x = m.esc.find(y => y.parte === k), ab = lado && lado.t === 'troca' && lado.m === i && lado.k === k;
      return `<div class="peca${igual(k) ? ' igual' : ''}${ab ? ' aberta' : ''}${cl(i)}" data-p="${esc(k)}"><button type="button" data-troca="${i}" data-k="${esc(k)}" title="${esc(x.produto || k)}">${esc(x.curto || 'O cliente já tem')}</button><span>${x.produto ? `${brl(x.preco)}${x.fonte ? `, <a href="${esc(x.fonte)}" target="_blank" rel="noopener">${esc(x.loja || 'ver na loja')}</a>` : x.loja ? ', ' + esc(x.loja) : ''}` : ''}</span></div>`; }).join(''));
    t.push('<span class="rot">Encaixe</span>' + ms.map((m, i) => `<div class="enc${cl(i)}"><ul>${m.enc.map(e => `<li class="${e.ok === false ? 'nao' : e.ok ? '' : 'falta'}">${esc(e.t)}</li>`).join('')}</ul></div>`).join(''));
    $('centro').innerHTML = `<div class="tab" style="--n:${ms.length}">${t.join('')}</div>`;
  }

  /* ---------- lado: trocar peça ---------- */
  async function pintaTroca() {
    const eu = ++vez, { m, k } = lado, r = await tenta(() => sys('montador_trocas', { id: P.id, montagem: m, parte: k })); if (eu !== vez || !r) return;
    $('lado').innerHTML = `<div class="topo2"><span>${esc(r.opcao)}</span><button type="button" class="x" data-fecha aria-label="Fechar">×</button></div><h2>Trocar ${esc(k.toLowerCase().replace('ram', 'RAM').replace('ssd', 'SSD'))}</h2>
      <ul class="troca">${r.pecas.map(o => `<li><button type="button" data-op="${o.i}" class="${o.i === r.atual ? 'atual' : ''}${o.problema ? ' nao' : ''}"><b>${esc(o.produto)}</b><span class="d">${o.i === r.atual || !o.dif ? redondo(o.preco) : (o.dif > 0 ? '+ ' : '− ') + redondo(Math.abs(o.dif))}</span><small>${o.problema ? esc(o.problema) : `${brl(o.preco)}${o.loja ? ', ' + esc(o.loja) : ''}`}</small></button></li>`).join('')}
      <li><button type="button" data-op="-1" class="${r.atual === -1 ? 'atual' : ''}"><b>O cliente já tem</b><span class="d"></span><small>Sai da conta e do orçamento</small></button></li></ul>
      <details><summary>Usar outra peça</summary><form id="outra" autocomplete="off"><label class="cp"><span>Peça</span><input name="produto" maxlength="160" placeholder="Gabinete da loja, preto"></label><label class="cp"><span>Quanto custa para você</span><input name="preco" inputmode="decimal" placeholder="120"></label><button class="bt">Usar esta peça</button></form></details>`;
  }
  /* ---------- lado: orçamento ---------- */
  async function pintaOrc() {
    const eu = ++vez, m = P.montagens[P.escolhida], r = await tenta(() => sys('montador_orcamento', { id: P.id, montagem: P.escolhida })); if (eu !== vez || !r) return;
    const a = document.activeElement, foco = $('lado').contains(a) ? a.dataset.campo : null;
    $('lado').innerHTML = `<div class="topo2"><span>Orçamento</span><button type="button" class="x" data-fecha aria-label="Fechar">×</button></div>
      <label class="cp grande"><span>Preço para o cliente, em reais</span><input data-campo="preco" inputmode="decimal" value="${num(m.cliente)}"></label>
      <p class="nota">${m.sobra >= 0 ? `Sobram ${brl(m.sobra)} para você.` : `<span class="erro">Faltam ${brl(-m.sobra)} para pagar as peças.</span>`}${m.fixo ? ' Preço escrito por você: apague para voltar ao calculado.' : ''}</p>
      <label class="cp"><span>Cliente</span><input data-campo="cliente" maxlength="60" value="${esc(P.cliente)}" placeholder="Nome (opcional)"></label>
      <label class="cp"><span>O que está incluso</span><textarea data-campo="inclui" maxlength="300">${esc(P.inclui)}</textarea></label>
      <div class="dois"><label class="cp"><span>Vale por quantos dias</span><input data-campo="validade" inputmode="numeric" value="${P.validade}"></label><label class="cp"><span>Seu WhatsApp</span><input data-campo="contato" maxlength="80" value="${esc(P.contato)}" placeholder="(11) 90000-0000"></label></div>
      ${m.encaixa ? '' : `<p class="nota erro">${esc(m.enc.find(x => x.ok === false).t)}. Troque a peça antes de mandar.</p>`}
      <div class="acoes"><button type="button" class="bt sim" data-copia ${m.encaixa ? '' : 'disabled'}>Copiar para o WhatsApp</button><button type="button" class="bt" data-pdf ${m.encaixa ? '' : 'disabled'}>Salvar em PDF</button><button type="button" class="bt" data-tg ${m.encaixa ? '' : 'disabled'}>Mandar o PDF para o meu Telegram</button></div>
      <p class="nota">O cliente vê só isto, sem loja, custo ou margem:</p><pre id="texto">${esc(r.texto)}</pre>`;
    if (foco) $('lado').querySelector(`[data-campo=${foco}]`)?.focus();
  }
  function abreLado(l) { lado = l; $('lado').hidden = !l; document.querySelector('main').classList.toggle('com', !!l); if (P) tabela(); if (!l) { vez++; return; } $('lado').scrollTop = 0; return l.t === 'troca' ? pintaTroca() : pintaOrc(); }
  function pinta() { topo(); frase(); if (P) tabela(); if (lado) lado.t === 'troca' ? pintaTroca() : P.escolhida == null ? abreLado(null) : pintaOrc(); }
  async function muda(a) { const r = await tenta(() => sys('montador_mudar', { id: P.id, ...a })); if (r) { P = r.projeto; C.margem = P.margem; C.mao = P.mao; } pinta(); return r; }

  /* ---------- novo PC e a busca das peças ---------- */
  function formulario(v = {}) {
    P = null; abreLado(null); topo(); $('frase').textContent = 'Eu procuro as peças nas lojas, confiro se encaixam e monto três opções.';
    const u = v.uso || 'jogos', r = (k, t) => `<label><input type="radio" name="uso" value="${k}" ${u === k ? 'checked' : ''}><b>${t}</b></label>`;
    $('centro').innerHTML = `<form class="novo" id="form" autocomplete="off"><fieldset><legend>Para que é o PC</legend><div class="usos">${r('jogos', 'Jogos')}${r('trabalho', 'Trabalho e estudo')}${r('edicao', 'Edição e 3D')}</div></fieldset>
      <label class="cp teto"><span>Até quanto o cliente quer gastar, em reais</span><input name="teto" inputmode="decimal" value="${esc(v.teto || '')}" placeholder="5.000" required></label>
      <div class="linha"><label class="cp"><span>Sua margem, em %</span><input name="margem" inputmode="decimal" value="${esc(v.margem ?? num(C.margem))}"></label><label class="cp"><span>Mão de obra, em reais</span><input name="mao" inputmode="decimal" value="${esc(v.mao ?? num(C.mao))}"></label><label class="cp"><span>Cliente (opcional)</span><input name="cliente" maxlength="60" value="${esc(v.cliente || '')}"></label></div>
      <p id="conta"></p><p class="erro" id="erro" role="alert" hidden></p><div><button class="bt sim">Procurar peças</button>${L.length ? ' <button type="button" class="bt" data-volta>Voltar</button>' : ''}</div></form>`;
    const f = $('form'), n = x => { const t = String(x).trim().replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); return +t || 0; };
    const conta = () => { const t = n(f.teto.value), p = Math.floor((t - n(f.mao.value)) / (1 + n(f.margem.value) / 100)); $('conta').textContent = t > 0 && p > 0 ? (p < t ? `Sobram ${redondo(p)} para as peças, já tirando a sua parte.` : 'Sem margem nem mão de obra, o valor todo vai para as peças.') : ''; };
    f.oninput = conta; conta(); f.teto.focus();
    f.onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)), b = f.querySelector('.sim'); b.disabled = true; $('erro').hidden = true; try { const r = await sys('montador_novo', d); acompanha(r.pesquisa, d); } catch (x) { $('erro').textContent = x.message; $('erro').hidden = false; b.disabled = false; } };
  }
  async function acompanha(id, d) {
    const eu = ++busca; $('frase').textContent = 'Procurando as peças. Pode deixar esta janela aberta e fazer outra coisa.'; topo();
    for (;;) {
      let s = null; try { s = (await sys('pesquisa_lista_status')).atual; } catch (_) {} if (eu !== busca) return;
      if (s && s.id !== id) s = null;
      if (s && !s.fim) $('centro').innerHTML = `<div class="busca"><ul>${(s.partes || []).map(p => `<li class="${/^(fila|lendo)$/.test(p.estado) ? '' : 'ok'}"><b>${esc(p.nome)}</b><span>${p.estado === 'fila' ? 'na fila' : p.estado === 'lendo' ? 'lendo as ofertas' : esc(p.estado)}</span></li>`).join('') || `<li><b>Começando</b><span>${esc(s.etapa || '')}</span></li>`}</ul><button type="button" class="bt" data-cancela="${esc(id)}">Cancelar a busca</button></div>`;
      if (s && s.fim) { if (s.ok && s.montador) return carrega(s.montador); formulario(d); $('erro').textContent = s.cancelada ? 'Busca cancelada.' : 'Não deu: ' + String(s.erro || 'as lojas não responderam').replace(/\.+$/, '') + (/fica em R\$/.test(s.erro) ? '. Aumente o teto ou diminua a sua parte.' : '. Tente de novo daqui a pouco.'); $('erro').hidden = false; return; }
      await new Promise(r => setTimeout(r, 900));
    }
  }

  /* ---------- cliques e teclado ---------- */
  document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.troca != null) { const m = +d.troca, mesmo = lado && lado.t === 'troca' && lado.m === m && lado.k === d.k; return abreLado(mesmo ? null : { t: 'troca', m, k: d.k }); }
    if (d.op != null) { const l = lado, r = await muda({ montagem: l.m, parte: l.k, op: +d.op }); if (r) avisa(P.montagens[l.m].encaixa ? 'Peça trocada.' : 'Peça trocada, mas não encaixa no resto.'); return; }
    if (d.escolhe != null) { lado = { t: 'orc' }; const i = +d.escolhe; if (P.escolhida !== i) { const r = await tenta(() => sys('montador_mudar', { id: P.id, escolhida: i })); if (!r) return; P = r.projeto; } topo(); frase(); return abreLado({ t: 'orc' }); }
    if (d.fecha != null) return abreLado(null);
    if (d.volta != null) return carrega();
    if (d.refaz != null) return formulario({ uso: P.uso, teto: num(P.teto), margem: num(P.margem), mao: num(P.mao), cliente: P.cliente });
    if (d.cancela) { b.disabled = true; return tenta(() => sys('pesquisa_lista_cancelar', { id: d.cancela })); }
    if (d.copia != null) { const t = $('texto').textContent; try { await navigator.clipboard.writeText(t); } catch (_) { if (!await tenta(() => sys('copiar_para_area_de_transferencia', { texto: t }))) return; } return avisa('Copiado. É só colar na conversa.'); }
    if (d.pdf != null || d.tg != null) { b.disabled = true; const r = await tenta(() => sys('montador_orcamento', { id: P.id, montagem: P.escolhida, ...(d.tg != null ? { telegram: true } : { pdf: true }) })); b.disabled = false; if (r) avisa(r.enviado ? 'Mandei para o seu Telegram.' : 'Salvo em Documentos, na pasta NOVA Orçamentos.'); return; }
  });
  document.addEventListener('change', e => { const t = e.target, k = t.dataset.conta || t.dataset.campo; if (!k || !P) return; t.blur(); const a = { [k]: t.value.trim() }; if (k === 'preco') a.montagem = P.escolhida; muda(a); });
  document.addEventListener('submit', async e => { if (e.target.id !== 'outra') return; e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)), l = lado; const r = await tenta(() => sys('montador_mudar', { id: P.id, montagem: l.m, parte: l.k, peca: d })); if (r) { P = r.projeto; pinta(); avisa('Peça trocada.'); } });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-conta],input[data-campo]')) e.target.blur(); if (e.key === 'Escape') lado ? abreLado(null) : P ? window.close() : L.length ? carrega() : window.close(); });
  $('fechar').onclick = () => window.close(); $('novo').onclick = () => formulario(P ? { uso: P.uso, teto: P.teto ? num(P.teto) : '' } : {});
  $('antes').onchange = e => { lado = null; carrega(e.target.value); };

  async function carrega(id) {
    busca++; let r; try { r = await sys('montador_ver', id ? { id } : {}); } catch (e) { $('frase').innerHTML = `<em>${esc(e.message)}</em>`; return; }
    C = r.config || {}; L = r.lista || []; if (r.vazio) return formulario();
    P = r.projeto; $('centro').scrollTop = 0; abreLado(P.escolhida != null ? { t: 'orc' } : null); pinta();
  }
  (async () => { const q = new URLSearchParams(location.search); if (q.get('id')) return carrega(q.get('id'));
    if (q.get('novo')) { try { const r = await sys('montador_ver'); C = r.config || {}; L = r.lista || []; } catch (_) {} return formulario({ uso: /^(jogos|trabalho|edicao)$/.test(q.get('uso')) ? q.get('uso') : 'jogos', teto: +q.get('teto') > 0 ? num(q.get('teto')) : '', cliente: q.get('cliente') || '' }); }   // veio de uma mensagem do cliente
    let s = null; try { s = (await sys('pesquisa_lista_status')).atual; } catch (_) {} if (s && !s.fim && s.montagens) { try { const r = await sys('montador_ver'); C = r.config || {}; L = r.lista || []; } catch (_) {} return acompanha(s.id, {}); } carrega(); })();
})();
