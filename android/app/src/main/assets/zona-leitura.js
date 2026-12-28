(function () { try { var r = (function (placa, pesquisar) {
    const vis = el => !!el && el.offsetParent !== null;
    const n = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    const pw = [...document.querySelectorAll('input[type=password]')].some(vis);
    const linhas = [];
    for (const t of document.querySelectorAll('table')) {
      let head = null;
      for (const r of t.rows) {
        const cells = [...r.cells].map(c => (c.innerText || '').trim());
        if (!head && cells.some(c => n(c) === 'aviso')) { head = cells.map(n); continue; }
        const av = cells.find(c => /\bAV\d{5,}/i.test(c)); if (!av) continue;
        const get = (re, i) => { if (head) { const k = head.findIndex(h => re.test(h)); if (k >= 0) return cells[k] || ''; } return cells[i] || ''; };
        linhas.push({ aviso: av.match(/AV\d+/i)[0].toUpperCase(), data: get(/^data/, 1), placa: get(/placa/, 2), marca: get(/marca/, 3), local: get(/local/, 4), motivo: get(/motivo/, 5), situacao: get(/situa/, 6) });
      }
    }
    const texto = n(document.body ? document.body.innerText : '').slice(0, 4000);
    const semResultado = /nenhum (registro|aviso|resultado)|nao (foram )?encontrad|sem (registros|avisos)/.test(texto);
    // pagina geral do eFacil, sem cidade escolhida: a sessao caiu (cidade e login se perdem juntos)
    const semPraca = !linhas.length && /selecione\W+pracas de estacionamento/.test(texto);
    if (semPraca) return { pw, linhas, semResultado: false, semPraca: true };
    // a página ainda é a de ANTES do clique em Pesquisar (com a tabela do outro carro, ou o "nenhum registro" dele)?
    const mesma = !pesquisar && typeof window.__novaAntes === 'string' && window.__novaAntes === texto;
    if (!pesquisar || pw) return { pw, linhas, semResultado, mesma };
    const rot = i => (i.name || '') + ' ' + (i.id || '') + ' ' + (i.placeholder || '') + ' ' + ((i.labels && i.labels[0] && i.labels[0].innerText) || '');
    const inp = [...document.querySelectorAll('input')].find(i => vis(i) && /placa/i.test(rot(i)));
    const btn = [...document.querySelectorAll('button, input[type=submit], input[type=button], a')].find(b => vis(b) && /pesquisar/i.test(b.innerText || b.value || ''));
    if (!inp || !btn) return { pw, linhas, semResultado, clicou: false, achouCampo: !!inp, achouBotao: !!btn, menu: [...document.querySelectorAll('a')].filter(vis).filter(a => /regulariz/.test(n(a.innerText))).map(a => a.href).slice(0, 3) };
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(inp, placa); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    window.__novaAntes = texto;   // marca a página de antes: a leitura só vale quando ela mudar (navegou ou a tabela trocou)
    setTimeout(() => btn.click(), 60);
    return { pw, linhas: [], clicou: true };
  })(__PLACA__, __PESQUISAR__); var b = function (k, v) { return k + '=' + (v ? 1 : 0); }, t = function (s) { return String(s || '').replace(/[\u0001-\u0004]/g, ' '); };
return ['nz=1', b('pw', r.pw), b('semPraca', r.semPraca), b('semResultado', r.semResultado), b('mesma', r.mesma), b('clicou', r.clicou), b('campo', r.achouCampo), b('botao', r.achouBotao), 'menu=' + t((r.menu || [])[0])].join('\u0002') + (r.linhas || []).map(function (l) { return '\u0003' + [l.aviso, l.data, l.placa, l.local, l.motivo, l.situacao].map(t).join('\u0004'); }).join(''); } catch (e) { return ''; } })()
