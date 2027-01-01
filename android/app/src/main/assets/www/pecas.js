/* NOVA (celular) — peças comuns: símbolos, abas de baixo, menu, tela de início e o microfone "Traço único" (o mesmo do PC, nova-mic.js). */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICO = window.ICO = { ok: sv('<path d="m5 12.500 4.500 4.500L19 7"/>'), lixo: sv('<path d="M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 11v5M13.500 11v5"/>'), sinc: sv('<path d="M19 8a7.500 7.500 0 0 0-13.500 1M5 4.500V9h4.500M5 16a7.500 7.500 0 0 0 13.500-1M19 19.500V15h-4.500"/>'), fecha: sv('<path d="m6 6 12 12M18 6 6 18"/>'), mais: sv('<path d="M12 5v14M5 12h14"/>'),
    ideias: sv('<path d="M9.500 17.500h5M10 20.500h4M8.500 14.500a6 6 0 1 1 7 0c-.7.6-1 1.500-1 3h-5c0-1.500-.3-2.400-1-3z"/>'), conversa: sv('<path d="M4 5.500h16v11H10l-4.500 3.500v-3.500H4z"/>'), agenda: sv('<path d="M4.500 6.500h15v13h-15zM4.500 10.500h15M8.500 4v4M15.500 4v4"/>'), estudo: sv('<path d="M12 7c-2-1.500-5-2-8-2v13c3 0 6 .5 8 2 2-1.500 5-2 8-2V5c-3 0-6 .5-8 2zM12 7v13"/>'), compras: sv('<path d="M4 5h2.500l2 10h9.500l2-7H7.500M10 19.500h.01M17 19.500h.01"/>'), menu: sv('<path d="M4 8h16M4 16h16"/>'), envia: sv('<path d="M12 19V5M6 11l6-6 6 6"/>'), volta: sv('<path d="M15 5l-7 7 7 7"/>') };
  document.querySelectorAll('[data-ico]').forEach(e => { e.insertAdjacentHTML('afterbegin', ICO[e.dataset.ico]); });

  // uma tela por vez; cada uma se registra com { abrir, fechar }
  const reg = {}; const Telas = window.Telas = { atual: 'conversa', registrar(n, t) { reg[n] = t; },
    ir(n, op) { if (n !== Telas.atual && reg[Telas.atual]) reg[Telas.atual].fechar(); Telas.atual = n; document.body.dataset.tela = n; document.querySelectorAll('#abas [data-ir]').forEach(b => b.setAttribute('aria-current', b.dataset.ir === n)); if (reg[n]) reg[n].abrir(op); else if (n === 'conversa') window.Inicio && window.Inicio.pintar(); } };
  $('abas').addEventListener('click', e => { const b = e.target.closest('[data-ir]'); if (!b) return; if (b.dataset.ir === 'conversa' && Telas.atual === 'conversa') return document.body.classList.toggle('conversa', false); Telas.ir(b.dataset.ir); });
  document.body.dataset.tela = 'conversa';

  const menu = on => $('menu').classList.toggle('on', on); $('bMenu').addEventListener('click', () => menu(true)); $('menu').addEventListener('click', () => menu(false));
  // desenho do núcleo (Nuvem, Véu, Eclipse): os mesmos do PC; abre ali no menu, um toque troca
  const nuc = window.novaNucleo, listaNuc = on => { $('mNucs').hidden = !on; $('mNucleo').setAttribute('aria-expanded', on); if (on) $('mNucs').innerHTML = nuc.lista().map(n => `<button data-nuc="${n.id}" aria-pressed="${n.id === nuc.atual}">${n.nome}</button>`).join(''); };
  $('mNucleo').hidden = !nuc || !window.__nucleoNuvem; $('bMenu').addEventListener('click', () => listaNuc(false));
  $('mNucleo').addEventListener('click', e => { e.stopPropagation(); listaNuc($('mNucs').hidden); });
  $('mNucs').addEventListener('click', e => { const b = e.target.closest('[data-nuc]'); if (!b) return; Telas.ir('conversa'); try { nuc.trocar(b.dataset.nuc); } catch (x) { aviso(x.message); } });
  $('mSinc').addEventListener('click', async () => { if (!window.Sinc) return; if (!Sinc.pareado()) return $('bCfg').click(); aviso('Sincronizando com o PC…'); const r = await Sinc.agora(); aviso(r.ok ? 'Tudo igual ao PC.' : 'Não consegui: ' + r.erro + '.'); });
  $('mConversa').addEventListener('click', () => { Telas.ir('conversa'); document.body.classList.add('conversa'); $('chat').scrollTop = 1e9; });
  let tA = 0; const aviso = window.aviso = t => { $('aviso').textContent = t; $('aviso').classList.add('on'); clearTimeout(tA); tA = setTimeout(() => $('aviso').classList.remove('on'), 4200); };
  // quem volta com o botão do Android: menu → conversa cheia → aba → sai
  window.Pecas = { voltar() { if ($('menu').classList.contains('on')) { menu(false); return true; } if (window.Leitor && window.Leitor.aberto()) { window.Leitor.fechar(); return true; } if (Telas.atual !== 'conversa') { Telas.ir('conversa'); return true; } if (document.body.classList.contains('conversa')) { document.body.classList.remove('conversa'); return true; } return false; } };

  /* ---------- escrever e falar ---------- */
  const txt = $('txt'), tem = () => document.body.classList.toggle('temtexto', !!txt.value.trim());
  txt.addEventListener('input', tem); $('enviar').addEventListener('click', () => setTimeout(tem, 0)); txt.addEventListener('keydown', () => setTimeout(tem, 0));
  document.addEventListener('focusin', e => { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !/^(checkbox|range|date|time)$/.test(e.target.type)) document.body.classList.add('digitando'); }); document.addEventListener('focusout', () => setTimeout(() => { if (!/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '')) document.body.classList.remove('digitando'); }, 80));
  const traco = window.NovaMic ? window.NovaMic.simbolo($('micT')) : null, antes = window.nucleoEstado; let ouvindo = 0;
  window.nucleoEstado = s => { if (antes) antes(s); document.body.dataset.estado = s; if (traco) traco.set({ listening: 'ouvindo', thinking: 'entendendo' }[s] || 'parado'); clearInterval(ouvindo); if (s === 'listening' && traco) ouvindo = setInterval(() => traco.voz(window.__vozNivel || 0), 60); };
})();
