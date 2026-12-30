/* NOVA — Laudo do Técnico: a folha para o cliente. À esquerda o que ele confere e completa; à direita, a folha como vai sair. */
(function () {
  const $ = q => document.querySelector(q), { api, avisar } = window.__estudo, esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const C = [['cliente', 'Cliente', 0, 'Nome de quem trouxe'], ['aparelho', 'Aparelho', 0, 'Marca e modelo'], ['situacao', 'Situação'], ['pedido', 'Problema relatado', 2], ['causa', 'O que foi encontrado', 4], ['feito', 'O que foi feito, um por linha', 4], ['antes', 'Teste antes', 2], ['depois', 'Teste depois', 2], ['resultado', 'Resultado', 3], ['recomenda', 'Recomendação', 2, 'Opcional. Ex.: trocar a bateria nos próximos meses'], ['garantia', 'Garantia do serviço', 0, 'Ex.: 90 dias'], ['valor', 'Valor', 0, 'Opcional'], ['contato', 'Seu contato na folha', 0, 'Telefone ou WhatsApp']];
  const T = document.createElement('section'); T.id = 'laudo'; T.hidden = true; $('#tela').after(T); let reg = '', t = 0, vez = 0, msg = '', volta = null;
  const lido = () => Object.fromEntries([...T.querySelectorAll('[data-l]')].map(x => [x.dataset.l, x.value]));
  const cabe = () => { const f = T.querySelector('iframe'), c = T.querySelector('.fl'); if (!f || !c.clientWidth) return; const k = c.clientWidth / 794; f.style.transform = `scale(${k})`; c.style.height = f.offsetHeight * k + 'px'; };
  function mostra(r) { msg = r.mensagem; const f = T.querySelector('iframe'); f.onload = () => { try { f.style.height = Math.max(1123, f.contentDocument.documentElement.scrollHeight) + 'px'; } catch (_) {} cabe(); }; f.srcdoc = r.html; }
  async function desenha() { const v = ++vez; try { const r = await api('tecnico_laudo', { registro: reg, dados: lido() }); if (v === vez && !T.hidden) mostra(r); } catch (e) { avisar(e.message); } }
  async function abrir(registro = '') {
    let r; try { r = await api('tecnico_laudo', { registro }); } catch (e) { return avisar(e.message, 9000); } reg = registro; const d = { ...r.dados, contato: r.loja.contato }; volta = document.activeElement;
    T.innerHTML = `<div class="lf"><h1>Laudo para o cliente</h1><p>${registro ? 'Preenchi com o que o Técnico guardou. Confira e complete.' : 'Para um serviço feito na bancada.'}</p><form autocomplete="off">${C.map(([k, n, l, p]) => `<label class="${l || k === 'situacao' ? 'inteiro' : ''}"><span>${n}</span>${k === 'situacao' ? `<select data-l="situacao">${r.situacoes.map(s => `<option ${s === d.situacao ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>` : l ? `<textarea data-l="${k}" rows="${l}" placeholder="${esc(p || '')}">${esc(d[k])}</textarea>` : `<input data-l="${k}" value="${esc(d[k])}" placeholder="${esc(p || '')}">`}</label>`).join('')}</form></div>
      <div class="lv"><div class="linha lb"><button class="btn vez" data-x="pdf">Gerar o PDF</button><button class="btn" data-x="tel">Mandar para o meu Telegram</button><button class="btn" data-x="msg">Copiar como mensagem</button><button class="btn" data-x="fecha">Fechar</button><p class="dn" id="lond" aria-live="polite"></p></div><div class="fl"><iframe title="Prévia do laudo" sandbox="allow-same-origin" tabindex="-1"></iframe></div></div>`;
    $('#tela').hidden = true; T.hidden = false; T.scrollTop = 0; mostra(r); T.querySelector('[data-l="cliente"]').focus();
  }
  function fechar() { T.hidden = true; T.innerHTML = ''; vez++; $('#tela').hidden = false; if (volta && volta.isConnected) volta.focus(); }
  T.addEventListener('input', () => { clearTimeout(t); t = setTimeout(desenha, 350); });
  T.addEventListener('submit', e => e.preventDefault());
  T.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'); if (!b) return; const x = b.dataset.x; if (x === 'fecha') return fechar();
    if (x === 'msg') { clearTimeout(t); await desenha(); try { await navigator.clipboard.writeText(msg); avisar('Mensagem copiada. É só colar no WhatsApp.'); } catch (_) { avisar('Não consegui copiar.'); } return; }
    const { contato, ...dados } = lido(); T.querySelectorAll('[data-x]').forEach(q => { q.disabled = true; });
    try { const r = await api('tecnico_laudo_pdf', { registro: reg, dados, contato, telegram: x === 'tel' }); reg = r.registro; $('#lond').textContent = r.enviado ? `Laudo ${r.numero} mandado para o seu Telegram.` : `Laudo ${r.numero} pronto, na pasta NOVA Laudos dos seus Documentos.`; desenha(); }
    catch (err) { $('#lond').textContent = err.message; } finally { T.querySelectorAll('[data-x]').forEach(q => { q.disabled = false; }); }
  });
  addEventListener('resize', cabe); window.__laudo = { abrir, fechar, aberto: () => !T.hidden };
})();
