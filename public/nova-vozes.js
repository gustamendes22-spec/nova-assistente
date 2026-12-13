/* NOVA — ▶ Ouvir as vozes em Configurar, antes de escolher.
   Voz normal: as do Edge/Windows (toca na hora, sem custo). Voz do modo ao vivo: Gemini (window.novaOuvirVozLive em nova-extra.js). */
(function () {
  const $ = id => document.getElementById(id);
  const st = document.createElement('style');
  st.textContent = `.vozLinha{display:flex;gap:8px;align-items:center}.vozLinha select{flex:1;min-width:0}
  .vozOuvir{flex:none;white-space:nowrap;cursor:pointer;font:inherit;font-size:12.5px;color:var(--text);background:transparent;border:1px solid var(--line);border-radius:8px;padding:7px 10px}
  .vozOuvir:hover{border-color:var(--id-destaque,currentColor)}.vozOuvir[disabled]{opacity:.55;cursor:default}
  .vozDica{font-size:12px;color:var(--muted,#8a94a0);min-height:1em;margin-top:4px}`;
  document.head.append(st);
  const frase = () => { const c = (typeof cfg !== 'undefined' && cfg) || {}; return `Oi${c.user ? ', ' + c.user : ''}! Eu sou a ${c.name || 'Nova'}. É assim que a minha voz soa. Gostou?`; };
  function ligar() {
    const bN = $('ouvirVoz'), bL = $('ouvirVozLive'), dica = $('vozLiveDica');
    if (!bN || bN.__ligado) return; bN.__ligado = true;
    bN.onclick = () => {
      if (!('speechSynthesis' in window)) return;
      if (speechSynthesis.speaking) { speechSynthesis.cancel(); bN.textContent = '▶ Ouvir'; return; }
      const nome = $('cfgVoice').value, lista = speechSynthesis.getVoices();
      const u = new SpeechSynthesisUtterance(frase()); u.lang = 'pt-BR'; u.rate = +($('cfgRate') && $('cfgRate').value) || 1;
      const v = lista.find(x => x.name === nome); if (v) u.voice = v;
      u.onend = u.onerror = () => { bN.textContent = '▶ Ouvir'; };
      bN.textContent = '■ Parar'; speechSynthesis.speak(u);
    };
    bL.onclick = async () => {
      if (window.novaOuvirVozLive && window.novaOuvirVozLive.parar) { window.novaOuvirVozLive.parar(); bL.textContent = '▶ Ouvir'; return; }
      if (!window.novaOuvirVozLive) return;
      const voz = $('cfgLiveVoice').value;
      bL.disabled = true; bL.textContent = '…'; dica.textContent = `Pedindo para a ${voz} falar…`;
      try {
        const tocando = window.novaOuvirVozLive(voz, frase());
        await new Promise(r => setTimeout(r, 0));
        bL.disabled = false;
        const fim = tocando.then(() => {}, e => { throw e; });
        // quando o áudio chega, o botão vira "Parar"
        const espera = setInterval(() => { if (window.novaOuvirVozLive.parar) { bL.textContent = '■ Parar'; dica.textContent = `Ouvindo a ${voz}.`; clearInterval(espera); } }, 100);
        await fim; clearInterval(espera);
        dica.textContent = `Essa foi a ${voz}. Para usar, deixe ela escolhida e salve.`;
      } catch (e) { dica.textContent = e.message; }
      bL.disabled = false; bL.textContent = '▶ Ouvir';
    };
    // trocou a voz enquanto tocava: para
    $('cfgVoice').addEventListener('change', () => { if (speechSynthesis.speaking) { speechSynthesis.cancel(); bN.textContent = '▶ Ouvir'; } });
    $('cfgLiveVoice').addEventListener('change', () => { if (window.novaOuvirVozLive && window.novaOuvirVozLive.parar) window.novaOuvirVozLive.parar(); bL.textContent = '▶ Ouvir'; dica.textContent = ''; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ligar); else ligar();
})();
