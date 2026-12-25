/* NOVA — INTERFACE PRETO E BRANCO ("cavalo"): passa as telas que já existem para preto e branco, sem mexer nelas.
   Cada módulo da NOVA cria o próprio <style>. Em vez de reescrever trinta telas (e arriscar o que já funciona), este
   arquivo lê essas regras e troca só a aparência: cor vira tom de cinza (o vermelho de erro fica), brilho e sombra
   somem, cantos ficam retos, letra técnica espaçada vira texto normal. Nada de posição, clique ou função é tocado.
   Vale quando o tema é "cavalo" (Configurar → Tema). Os outros temas (Preto e Azul de antes) continuam como eram.
   Usado por index.html (cérebro), notch.html (robô), hud-popups.html e aviso.html (avisos). A base está em cavalo.css. */
(function () {
  const H = document.documentElement;
  const VERMELHO = [255, 82, 82];
  // tons: o que era quase preto vira preto; o que era claro vira branco; o meio abre para continuar legível
  const CURVA = [[0, 0], [.11, 0], [.2, .06], [.32, .17], [.45, .42], [.58, .64], [.7, .82], [.8, .96], [1, 1]];
  const curva = l => { for (let i = 1; i < CURVA.length; i++) if (l <= CURVA[i][0]) { const [a, b] = CURVA[i - 1], [c, d] = CURVA[i]; return b + (d - b) * (l - a) / (c - a); } return 1; };
  function tom(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
    if (mx > 140 && sat > .52 && r === mx && g - b < (r - b) * .2 && b - g < (r - g) * .34) return VERMELHO;   // só o vermelho de verdade (erro, apagar)
    const v = Math.round(curva((.2126 * r + .7152 * g + .0722 * b) / 255) * 255); return [v, v, v];
  }
  const hsl = (h, s, l) => { h = ((h % 360) + 360) % 360 / 360; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = t => { t = (t + 1) % 1; return Math.round(255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p)); }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; };
  const TEM_COR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(\s*[\d.]/i;
  function cores(txt) {
    if (!TEM_COR.test(txt)) return txt;
    return txt.replace(/url\([^)]*\)|#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\brgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)|\bhsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,/]\s*([\d.]+%?)\s*)?\)/gi, (m, hx, r, g, b, a, h, s, l, a2) => {
      if (/^url/i.test(m)) return m;
      let c, al = a ?? a2;
      if (hx) { const x = hx.length < 5 ? [...hx].map(k => k + k).join('') : hx; c = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); if (x.length === 8) al = (parseInt(x.slice(6), 16) / 255).toFixed(3); }
      else c = h !== undefined ? hsl(+h, s / 100, l / 100) : [+r, +g, +b];
      const t = tom(...c); return al === undefined ? `rgb(${t.join(',')})` : `rgba(${t.join(',')},${al})`;
    });
  }
  const TITULO = 'var(--cav-tit)', TEXTO = 'var(--cav-txt)', MIN = window.__cavaloMinimo || 12;
  const familia = (v, grande) => /mono|consolas|courier|cascadia/i.test(v) && !/orbitron|michroma/i.test(v) ? null : /orbitron|michroma/i.test(v) ? (grande ? TITULO : TEXTO) : /inter|segoe|system-ui|sans-serif|arial|roboto/i.test(v) ? TEXTO : null;
  const maior = px => Math.max(MIN, px);
  // separa "a:b;c:d" sem quebrar em url(data:;) nem em aspas
  function decl(css) { const out = []; let n = 0, q = '', ini = 0; for (let i = 0; i <= css.length; i++) { const c = css[i]; if (q) { if (c === q) q = ''; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') n++; else if (c === ')') n--; else if (i === css.length || c === ';' && !n) { const d = css.slice(ini, i), k = d.indexOf(':'); if (k > 0) out.push([d.slice(0, k).trim(), d.slice(k + 1).trim()]); ini = i + 1; } } return out; }
  // variáveis que as regras usam (--c56-214-255, --id-destaque, --c…): para saber se um fundo é claro ou escuro
  const V = { '--id-gradiente': '#fff', '--id-principal': '#fff', '--id-destaque': '#fff', '--id-progresso': '#fff', '--id-brilho': '#fff', '--cyan': '#fff', '--cyan2': '#fff', '--violet': '#fff', '--hud': '#fff', '--ok': '#fff', '--warn': '#fff', '--text': '#fff', '--sem-sucesso': '#fff', '--sem-aviso': '#d6d6d6', '--sem-info': '#fff', '--bg': '#000', '--panel': '#000', '--glass': '#000', '--id-secundaria': '#a0a0a0', '--muted': '#a0a0a0' };
  const abre = (v, n = 0) => n > 4 || !/var\(/.test(v) ? v : abre(v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g, (m, k, f) => V[k] ?? f ?? 'INCERTA'), n + 1);
  // separa por vírgula, sem quebrar dentro de parênteses
  const partes = v => { const out = []; let n = 0, a = ''; for (const c of v) { if (c === '(') n++; else if (c === ')') n--; if (c === ',' && !n) { out.push(a.trim()); a = ''; } else a += c; } out.push(a.trim()); return out; };
  // color-mix(in srgb, A 10%, transparent): a mistura vira uma cor só (10% de branco não é branco)
  const umaCor = s => { s = s.trim(); if (/^transparent$/i.test(s)) return [0, 0, 0, 0]; if (/^white$/i.test(s)) s = '#fff'; if (/^black$/i.test(s)) s = '#000'; const m = cores(s).match(/^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+)(%?))?\)$/); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[5] ? m[4] / 100 : +m[4]] : null; };
  function mistura(v) {
    for (let i = 0; i < 6 && /color-mix\(/.test(v); i++) v = v.replace(/color-mix\(\s*in [\w-]+\s*,((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g, (m, dentro) => {
      if (/color-mix/.test(dentro)) return m;
      const [a, b] = partes(dentro).map(x => { const p = x.match(/\s([\d.]+)%\s*$/); return { c: umaCor(p ? x.slice(0, p.index) : x), p: p ? p[1] / 100 : null }; }); if (!a || !b || !a.c || !b.c) return 'INCERTA';
      const pa = a.p ?? (b.p === null ? .5 : 1 - b.p), pb = b.p ?? 1 - pa, al = a.c[3] * pa + b.c[3] * pb;
      return al ? `rgba(${[0, 1, 2].map(k => Math.round((a.c[k] * a.c[3] * pa + b.c[k] * b.c[3] * pb) / al)).join(',')},${al.toFixed(3)})` : 'rgba(0,0,0,0)'; });
    return v;
  }
  // [tom, opacidade] de cada cor de um valor
  const tons = v => { const L = [], r = mistura(abre(v)); L.incerta = /INCERTA|currentcolor|color-mix/i.test(r); cores(r.replace(/\bwhite\b/g, '#fff').replace(/\bblack\b/g, '#000')).replace(/rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+)(%?))?\)/g, (m, r, g, b, a, pc) => { L.push([(+r + +g + +b) / 3, a === undefined ? 1 : pc ? a / 100 : +a]); }); return L; };
  const LINHA = 'rgba(255,255,255,.19)';
  function limpa(css) {
    const L = decl(css); if (!L.length) return css;
    const px = L.map(([p, v]) => p === 'font-size' ? parseFloat(v) : p === 'font' ? parseFloat((v.match(/([\d.]+)px/) || [])[1]) : 0).find(x => x) || 0, grande = px >= 15 || L.some(([p, v]) => p === 'font-size' && /clamp|vw|vh/.test(v));
    const vidro = L.some(([p, v]) => /backdrop-filter$/.test(p) && /blur/.test(v)), eFundo = p => p === 'background' || p === 'background-color' || p === 'background-image', Ts = L.filter(([p]) => eFundo(p)).map(([, v]) => tons(v)), fundo = Ts.flat();
    const claro = fundo.length && !Ts.some(k => k.incerta) && fundo.every(([c, a]) => c >= 150 && a >= .6);   // fundo que ficou branco: a letra em cima vira preta
    let temCor = false;
    const S = L.map(([p, v]) => {
      const imp = /!important$/i.test(v) ? ' !important' : ''; let x = imp ? v.replace(/\s*!important$/i, '') : v;
      if (p === 'text-shadow' || p === 'backdrop-filter' || p === '-webkit-backdrop-filter') x = 'none';
      else if (p === 'box-shadow') x = partes(x).filter(s => /(^|\s)0(px)? 0(px)? 0(px)? [1-4]px/.test(s)).map(cores).join(',') || 'none';   // só o contorno; brilho e sombra saem
      else if (/radius$/.test(p)) x = /%/.test(x) ? x : '0';
      else if (p === 'clip-path') x = x.replace(/\s*round\s+[^)]*/g, '');
      else if (p === 'letter-spacing') x = parseFloat(x) > 0 ? 'normal' : x;
      else if (p === 'text-transform') x = x === 'uppercase' ? 'none' : x;
      else if (p === 'font-family') x = familia(x, grande) || x;
      else if (p === 'font-size') { const m = x.match(/^([\d.]+)px$/); if (m) x = maior(+m[1]) + 'px'; }
      else if (p === 'font') { const m = x.match(/^(.*?)([\d.]+)px(\/[\d.a-z%]+)?\s+(.+)$/); if (m) { const f = familia(m[4], grande); x = `${m[1]}${maior(+m[2])}px${m[3] || ''} ${f || m[4]}`; } }
      else if (p === 'filter' || p === '-webkit-filter') x = /drop-shadow/.test(x) ? x.replace(/drop-shadow\((?:[^()]|\([^()]*\))*\)/g, '').trim() || 'none' : x;
      else if (eFundo(p) && !/url\(/.test(x)) { const T = tons(x);
        if (T.incerta) x = cores(x);   // usa uma cor que só existe na página: não arrisca
        else if (T.length && T.every(([c]) => c <= 64) && (vidro || T.some(([, a]) => a >= .5))) x = vidro || /gradient\(/.test(x) || T.every(([, a]) => a >= .85) ? '#000' : `rgba(0,0,0,${Math.max(.88, ...T.map(k => k[1]))})`;   // painel escuro: preto liso
        else if (/gradient\(/.test(x) && T.length && T.every(([c, a]) => a <= .4 || c <= 64)) x = vidro ? '#000' : 'none';   // brilho decorativo
        else x = vidro && T.length && T.every(([, a]) => a < .6) ? '#000' : cores(x); }
      else if (/^(border|outline)/.test(p)) x = cores(x).replace(/rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)/g, (m, r, g, b, a) => +r <= 60 && r === g && (a === undefined || +a >= .4) ? LINHA : m);
      else if (p === 'color') { temCor = true; const T = tons(x)[0]; x = claro && T && T[0] >= 100 && T[0] !== (VERMELHO[0] + VERMELHO[1] + VERMELHO[2]) / 3 ? '#000' : T && !claro && T[0] >= 40 && T[0] < 130 && T[1] > .5 ? 'rgb(150,150,150)' : cores(x); }
      else x = cores(x);
      return `${p}:${x}${imp}`;
    });
    if (claro && !temCor) S.push('color:#000');
    return S.join(';');
  }
  // o vermelho sai como variável: na versão branca ele escurece, senão some no papel
  const verm = s => s.replace(/rgba?\(255,82,82(?:,([^)]+))?\)/g, (m, a) => `rgba(var(--cav-verm,255,82,82),${a || 1})`);
  // letra em cinza médio, sem fundo próprio: sobe para o cinza que se lê
  const letra = s => /background/.test(s) ? s : s.replace(/(^|;)(\s*color:\s*)rgb\((\d+),(\d+),(\d+)\)/g, (m, i, c, r, g, b) => r === g && g === b && +r >= 40 && +r < 160 ? `${i}${c}rgb(160,160,160)` : m);
  // letra clareada por transparência (opacity de .3 a .6) some no preto, ainda mais em cima do cinza: sobe para o que se lê
  const ENFEITE = /canvas|::|orb|#fx|water|jvCorner|jvHandle|\.rb2|spotlit/;
  function apagada(r) { const s = r.selectorText; if (!s || !r.style || ENFEITE.test(s)) return; const o = parseFloat(r.style.opacity); if (o >= .3 && o < .62) r.style.setProperty('opacity', /disabled/.test(s) ? '.55' : '.66', r.style.getPropertyPriority('opacity')); }
  function regra(r) {
    if (r.type === 5) return;   // @font-face
    if (r.style && r.style.length !== undefined && r.selectorText !== undefined || r.type === 8) { const de = r.style.cssText, para = verm(limpa(de)); if (para !== de) r.style.cssText = para; apagada(r); }
    if (r.cssRules) for (const f of r.cssRules) regra(f);
  }
  // "◈ CENTRAL DE CONTROLE" → "Central de Controle" (só nos títulos e rótulos da própria NOVA, nunca no que é seu)
  const SIGLAS = { NOVA: 'NOVA', GSM: 'GSM', ERP: 'ERP', IA: 'IA', IAS: 'IAs', PC: 'PC', CPU: 'CPU', GPU: 'GPU', RAM: 'RAM', PIX: 'Pix', PDF: 'PDF', CEP: 'CEP', API: 'API', SP: 'SP', USB: 'USB', SSD: 'SSD', WHATSAPP: 'WhatsApp', GMAIL: 'Gmail', GITHUB: 'GitHub', CLAUDE: 'Claude', CODE: 'Code', CODEX: 'Codex', CHATGPT: 'ChatGPT', TELEGRAM: 'Telegram', GEMINI: 'Gemini', GROQ: 'Groq', SPOTIFY: 'Spotify', FIREBASE: 'Firebase', DEUS: 'Deus', AUTOPILOT: 'Autopilot', CONTROLE: 'Controle', 'COMUNICAÇÕES': 'Comunicações', ESPECIALISTAS: 'Especialistas' };
  const FRASES = { 'NOVA INVESTIGAÇÃO': 'Nova investigação', 'NOVA CONEXÃO': 'Nova conexão', 'NOVA PESQUISA': 'Pesquisa', 'NOVA AUTOPILOT': 'Autopilot' };
  function frase(s) { const fx = Object.keys(FRASES).find(k => s.includes(k)); if (fx) return s.replace(/[🔭🛰]\uFE0F?\s*/gu, '').replace(fx, FRASES[fx]); if (/^\s*N\.O\.V\.A\s*$/.test(s)) return 'NOVA'; const L = s.replace(/[^A-Za-zÀ-ú]/g, ''); if (L.length < 4 || /[a-zà-ú]/.test(L)) return s; let v = false; return s.replace(/[◈◆]\s*/g, '').replace(/[A-ZÀ-Ú]+/g, w => { const p = !v; v = true; return SIGLAS[w] || (p ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase()); }); }
  const ROTULO = 'h1,h2,h3,h4,h5,h6,h3 *,h4 *,b.t,.sec,.rot,.lbl,.ctl-dica,.nzt,.s1,.locksub,.rotulo,.ph span,#jvToast small,#topo span,#ctl b,#escC b,#novaPainel>* b,#cerebro b,.nm,.marca,.q,[data-rotulo]';
  function rotulos(e) { for (const n of e.childNodes) if (n.nodeType === 3) { const f = frase(n.data); if (f !== n.data) n.data = f; } }
  const vistos = new WeakSet();
  function folha(s) {
    if (!s || vistos.has(s)) return; vistos.add(s);
    if (s.href && /cavalo\.css|tema(-modos)?\.css|fonts\.googleapis/.test(s.href)) return;
    if (s.ownerNode && s.ownerNode.dataset && s.ownerNode.dataset.cavalo !== undefined) return;   // já nasceu em preto e branco
    let rs; try { rs = s.cssRules; } catch (_) { return; }
    for (const r of rs) if (/^:root|^html$/.test(r.selectorText || '')) for (const [k, v] of decl(r.style.cssText)) if (k.startsWith('--') && !(k in V)) V[k] = cores(v);
    for (const r of rs) try { regra(r); } catch (_) {}
  }
  // cores escritas direto no elemento (style="…", fill="#…")
  const PINTADO = '[style*="#"],[style*="rgb"],[style*="hsl"],[fill^="#"],[stroke^="#"],[stop-color^="#"]';
  function elemento(e) {
    if (e.closest('[data-cor-real]')) return;
    const st = e.getAttribute('style'); if (st && TEM_COR.test(st)) { const n = verm(letra(cores(st))); if (n !== st) e.setAttribute('style', n); }
    for (const a of ['fill', 'stroke', 'stop-color']) { const v = e.getAttribute(a); if (v && v[0] === '#') e.setAttribute(a, cores(v)); }
  }
  // as cores do tema são variáveis ("--c56-214-255: r,g,b"): a versão preta delas passa pela mesma curva
  function variaveis() {
    const v = {}; for (const s of document.styleSheets) { if (!s.href || !/tema\.css/.test(s.href)) continue; let rs; try { rs = s.cssRules; } catch (_) { continue; }
      for (const r of rs) if (r.style) for (const p of r.style) if (/^--c\d/.test(p)) v[p] = r.style.getPropertyValue(p).trim(); }   // o último valor é o do tema preto
    return 'html.cavalo.cavalo{' + Object.entries(v).map(([k, x]) => { const c = x.split(',').map(Number); if (!(c.length === 3 && c.every(n => n >= 0))) return ''; V[k] = tom(...c).join(','); return `${k}:${V[k]}`; }).filter(Boolean).join(';') + '}';
  }
  let ligado = false;
  function ligar() {
    if (ligado) return; ligado = true; window.__novaCavalo = true; H.classList.add('ouro', 'cavalo');
    if (!document.querySelector('link[href="cavalo.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'cavalo.css'; document.head.append(l); }
    const pinta = () => { let e = document.getElementById('cavaloCanais'); if (e) return; const t = variaveis(); if (t.length < 40) return; e = document.createElement('style'); e.id = 'cavaloCanais'; e.dataset.cavalo = ''; e.textContent = t; document.head.append(e); };
    const tudo = () => { pinta(); for (const s of document.styleSheets) folha(s); };
    const todos = () => { document.querySelectorAll(PINTADO).forEach(elemento); document.querySelectorAll(ROTULO).forEach(rotulos); };
    tudo(); if (document.body) todos();
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) { if (n.nodeType === 3) { const e = n.parentElement; if (e && e.matches(ROTULO)) rotulos(e); continue; } if (n.nodeType !== 1) continue;
      if (n.tagName === 'STYLE') { folha(n.sheet); continue; } if (n.tagName === 'LINK') { n.addEventListener('load', () => { pinta(); folha(n.sheet); }, { once: true }); continue; }
      if (n.matches(PINTADO)) elemento(n); if (n.matches(ROTULO)) rotulos(n); if (n.firstElementChild) { n.querySelectorAll(ROTULO).forEach(rotulos); n.querySelectorAll(PINTADO).forEach(elemento); n.querySelectorAll('style').forEach(s => folha(s.sheet)); } } }).observe(H, { childList: true, subtree: true });
    addEventListener('DOMContentLoaded', () => { tudo(); todos(); }); addEventListener('load', tudo);
    dispatchEvent(new Event('nova-cavalo'));
  }
  // o robô e os avisos guardam o tema em outro lugar (janela do Electron): na primeira vez, o "ouro" guardado é o da versão
  // anterior, então já abrem no cavalo em vez de esperar a NOVA completa avisar
  const tema = () => { try { const t = localStorage.getItem('nova.tema'); if (!localStorage.getItem('nova.temaVisto')) { localStorage.setItem('nova.temaVisto', '1'); if (t === 'ouro') { localStorage.setItem('nova.tema', 'cavalo'); return 'cavalo'; } } return t || 'cavalo'; } catch (_) { return 'cavalo'; } };
  /* aplicar(t): usado quando o tema muda (ou chega do cérebro para o robô e os avisos). Sair do cavalo recarrega a página,
     porque as regras já foram trocadas. */
  function aplicar(t) {
    if (t === 'cavalo') return ligar();
    H.classList.toggle('ouro', t === 'ouro'); if (ligado) { try { localStorage.setItem('nova.tema', t); } catch (_) {} location.reload(); }
  }
  // o tema mudou em outra janela da NOVA (robô e avisos dividem o mesmo armazenamento)
  addEventListener('storage', e => { if (e.key === 'nova.tema' && e.newValue) aplicar(e.newValue); });
  // versão branca (só na janela da NOVA): a mesma interface com as cores invertidas; foto, vídeo e as telas da GSM não mudam
  const branco = on => { H.classList.toggle('claro', !!on); try { localStorage.setItem('nova.claro', on ? '1' : ''); } catch (_) {} };
  try { if (/\/(index\.html)?$/.test(location.pathname) && localStorage.getItem('nova.claro')) H.classList.add('claro'); } catch (_) {}
  // painel de avisos dentro da NOVA: ele já é invertido junto com a página; só as fotos dele voltam à cor certa
  if (window.parent !== window) { const v = () => { try { H.classList.toggle('claro-dentro', !!localStorage.getItem('nova.claro')); } catch (_) {} }; v(); addEventListener('storage', v); }
  window.NovaCavalo = { branco, get claro() { return H.classList.contains('claro'); }, ligar, aplicar, cores, limpa, tom, frase, get ligado() { return ligado; } };
  if (typeof module !== 'undefined') module.exports = window.NovaCavalo;
  if (tema() === 'cavalo') ligar(); else H.classList.toggle('ouro', tema() === 'ouro');
})();
