// NOVA — VISÃO DA TELA de verdade.
// 1) Lê os elementos da janela pela Automação de Interface do Windows (botões, campos, menus, abas, itens…) e devolve
//    uma lista NUMERADA, como o modo navegador faz com sites: "clica no 7" acerta sempre, sem chutar coordenadas.
// 2) Quando o programa não informa os elementos, tira uma FOTO MARCADA (números desenhados em cima) para o Gemini escolher.
// Segurança (3 níveis): olhar = livre; mexer = livre e registrado; ações que não se desfazem (enviar, apagar, pagar,
// instalar, fechar…) = SEMPRE pedem o seu "sim" no robô. Bancos e gerenciadores de senha: só olhar. Senha: nunca digita.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const confirmar = require('./confirmar');
let electron = null; try { electron = require('electron'); if (!electron || !electron.app) electron = null; } catch (_) {}

/* ---------- trabalhador do Windows (fica aberto: cada ação leva frações de segundo) ---------- */
let worker = null, fila = new Map(), seq = 0, buf = '';
let chamarImpl = null;   // nos testes, um simulador entra aqui
function setChamar(f) { chamarImpl = f; }
function iniciarWorker() {
  const script = require('./visao-worker.ps1.js').replace('__PIDS__', String(process.pid));
  const arq = path.join(os.tmpdir(), 'nova-visao-v1.ps1');
  fs.writeFileSync(arq, '﻿' + script, 'utf8');
  worker = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', arq], { windowsHide: true });
  worker.stdout.setEncoding('utf8');
  worker.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('{')) continue;
      let m; try { m = JSON.parse(l); } catch (_) { continue; }
      const p = fila.get(m.id); if (!p) continue; fila.delete(m.id); clearTimeout(p.t);
      m.ok ? p.ok(m.r) : p.falha(Object.assign(new Error(String(m.erro || 'falhou').replace(/ \(esperado .*$/, '')), { detalhe: m.erro }));
    }
  });
  worker.on('exit', () => { worker = null; for (const p of fila.values()) { clearTimeout(p.t); p.falha(new Error('O leitor de tela fechou; tente de novo.')); } fila.clear(); });
}
function chamar(cmd, args = {}, ms = 15000) {
  if (chamarImpl) return chamarImpl(cmd, args);
  if (process.platform !== 'win32') return Promise.reject(new Error('A visão da tela só funciona no Windows.'));
  if (!worker) iniciarWorker();
  return new Promise((ok, falha) => {
    const id = ++seq;
    const t = setTimeout(() => { fila.delete(id); falha(new Error('A janela demorou demais para responder.')); try { worker && worker.kill(); } catch (_) {} }, ms);
    fila.set(id, { ok, falha, t });
    worker.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n');
  });
}
function parar() { try { worker && worker.kill(); } catch (_) {} worker = null; }

/* ---------- regras de segurança ---------- */
const PROIBIDO = /(?<![\p{L}\d])(internet ?banking|nubank|ita[uú](?:card)?|bradesco|santander|banco do brasil|caixa econ[oô]mica|banco inter|sicoob|sicredi|c6 ?bank|paypal|mercado ?pago|picpay|binance|coinbase|keepass|bitwarden|1password|lastpass|gerenciador de senhas)(?![\p{L}\d])/iu;   // \b não serve: "Itaú" termina em letra com acento
const IRREVERSIVEL = /\b(enviar|envie|send|postar|publicar|publish|excluir|delete|apagar|remover|remove|lixeira|desinstalar|uninstall|instalar|install|formatar (o )?disco|format disk|comprar|buy|pagar|pay|finalizar|checkout|confirmar|confirm|transferir|assinar|sign ?out|sair sem salvar|n[aã]o salvar|don'?t save|descartar|discard|redefinir|reset|esvaziar|encerrar|desligar|reiniciar|shut ?down|restart)\b/i;
const MENSAGEIROS = /whatsapp|telegram|discord|slack|teams|outlook|thunderbird|signal|messenger|mail|gmail/i;
const TECLAS_IRREV = /(^|\s)(alt\+f4|shift\+(delete|del)|ctrl\+shift\+(delete|del))(\s|$)/i;
function proibida(j) { return PROIBIDO.test(`${j.titulo} ${j.programa}`); }
// CONTEXTO: além do nome do botão, olha o que a janela/aviso está dizendo. Um "OK", "Sim", "Continuar" (ou botão sem
// nome) numa janela que fala em excluir, pagar, enviar, instalar, substituir… também pede o "sim" dele.
const CONTEXTO_PERIGO = /(exclu[ií]|apag(ar|ue|a )|delet|remov(er|e |ido)|permanente|definitiv|n[aã]o (poder[aá]|pode) ser desfeit|cannot be undone|can't be undone|lixeira|pagamento|pagar|payment|compra|purchase|checkout|cart[aã]o de cr[eé]dito|credit card|\bpix\b|transfer[eê]ncia|transferir|enviar|send|publicar|publish|instal|uninstall|desinstal|formatar|format |substitu[ií]|sobrescrev|replace|overwrite|redefinir|restaurar padr|factory reset|esvaziar|assinatura|subscription|encerrar (a )?conta|cancelar (a )?(conta|assinatura)|sair sem salvar|n[aã]o salvar|descartar|discard)/i;
const GENERICO = /^(ok|okay|sim|yes|continuar|continue|prosseguir|proceed|aceitar|accept|concordo|agree|avan[cç]ar|next|seguinte|pr[oó]ximo|concluir|finish|done|aplicar|apply|salvar|save|entendi|got it|executar|run|abrir|open|permitir|allow)$/i;
const SEGURO = /^(cancelar|cancel|n[aã]o|no|fechar|close|voltar|back|ajuda|help|minimizar|minimize|maximizar|maximize|restaurar)$/i;
const BOTAO = /^(Button|SplitButton|Hyperlink|MenuItem)$/;
const limpaNome = t => String(t || '').replace(/[&_.…:!]/g, '').replace(/\s+/g, ' ').trim();
function contextoPerigo(j) {
  const l = ultimo && ultimo.janela && ultimo.janela.hwnd === j.hwnd ? ultimo : null;
  const txt = [j.titulo, ...(l ? l.textos : []), ...(l ? l.itens.filter(x => !BOTAO.test(x.tipo)).map(x => x.nome) : [])].join(' \n ');
  const m = CONTEXTO_PERIGO.exec(txt); if (!m) return '';
  // devolve o trecho da frase em volta (ex.: "excluir permanentemente este arquivo"), não só o pedaço da palavra
  const linha = txt.lastIndexOf('\n', m.index) + 1; let ini = Math.max(linha, m.index - 25); if (ini > linha) { const sp = txt.indexOf(' ', ini); if (sp >= 0 && sp < m.index) ini = sp + 1; }
  const fim = txt.indexOf('\n', m.index);
  return txt.slice(ini, Math.min(fim < 0 ? txt.length : fim, m.index + 45)).replace(/\s+/g, ' ').trim();
}
function riscoClique(j, it) {
  if (IRREVERSIVEL.test(it.nome || '') || IRREVERSIVEL.test(it.aid || '')) return `clicar em "${it.nome || it.aid}" em ${j.programa || j.titulo}`;
  const nome = limpaNome(it.nome);
  if (BOTAO.test(it.tipo) && !SEGURO.test(nome) && (!nome || GENERICO.test(nome))) {
    const c = contextoPerigo(j);
    if (c) return `clicar em "${nome || 'botão sem nome'}" numa janela que fala em "${c}" (${j.programa || j.titulo})`;
  }
  return '';
}
function riscoDigitar(j, it, texto, enter) {
  if (enter && MENSAGEIROS.test(`${j.titulo} ${j.programa}`)) return `enviar a mensagem "${String(texto).slice(0, 80)}" no ${j.programa || j.titulo}`;
  if (enter) { const c = contextoPerigo(j); if (c) return `escrever e apertar Enter numa janela que fala em "${c}" (${j.programa || j.titulo})`; }
  return '';
}
function riscoTeclas(j, teclas) {
  if (TECLAS_IRREV.test(teclas)) return `apertar ${teclas} em ${j.programa || j.titulo}`;
  if (/(^|\s)(enter|space|espa[cç]o|alt\+[a-z])(\s|$)/i.test(teclas)) { const c = contextoPerigo(j); if (c) return `apertar ${teclas} numa janela que fala em "${c}" (pode confirmar) em ${j.programa || j.titulo}`; }
  if (/(^|\s)(delete|del)(\s|$)/i.test(teclas) && /^explorer$/i.test(j.programa || '')) return `apertar ${teclas} no Explorador de Arquivos (apaga o que estiver selecionado)`;
  if (/(^|\s)(enter|ctrl\+enter)(\s|$)/i.test(teclas) && MENSAGEIROS.test(`${j.titulo} ${j.programa}`)) return `apertar ${teclas} (pode enviar a mensagem) no ${j.programa || j.titulo}`;
  return '';
}
async function permitir(acao) {
  if (!acao) return true;
  return confirmar.pedir(`Posso ${acao}?`);
}

/* ---------- ler a tela ---------- */
const TIPO_PT = { Button: 'botão', SplitButton: 'botão', Edit: 'campo', ComboBox: 'lista', CheckBox: 'caixa', RadioButton: 'opção', MenuItem: 'menu', TabItem: 'aba', ListItem: 'item', Hyperlink: 'link', TreeItem: 'item', DataItem: 'célula', Slider: 'controle', Spinner: 'número', Document: 'documento' };
let ultimo = null;   // { janela, itens, t }
const arr = v => Array.isArray(v) ? v : v == null ? [] : [v];   // o PowerShell devolve 1 item como objeto, não lista
async function ler({ max = 140 } = {}) {
  const j = await chamar('alvo');
  const e = await chamar('elementos', { hwnd: j.hwnd, max: Math.max(10, Math.min(250, +max || 140)) }, 20000);
  const itens = arr(e.itens).map((x, i) => ({ n: i + 1, tipo: x.tipo, nome: String(x.nome || ''), aid: String(x.aid || ''), ativo: x.ativo !== false, senha: !!x.senha, foco: !!x.foco, valor: x.senha ? '' : String(x.valor || ''), ret: x.ret }));
  // de cima para baixo, da esquerda para a direita (a numeração fica previsível)
  itens.sort((a, b) => (Math.round(a.ret.y / 12) - Math.round(b.ret.y / 12)) || (a.ret.x - b.ret.x)).forEach((x, i) => { x.n = i + 1; });
  ultimo = { janela: { ...j, ret: e.janela }, itens, textos: arr(e.textos), t: Date.now() };
  return ultimo;
}
async function lerDestaque(textos) {
  const j = await chamar('alvo_frente');
  if (proibida(j)) throw Error('Destaques indisponíveis para esta janela.');
  const e = await chamar('elementos_destaque', { hwnd: j.hwnd, max: textos ? 600 : 200, ...(textos ? { textos, web: true } : {}) }, 20000);
  if (!e.janela || String((await chamar('alvo_frente')).hwnd) !== String(j.hwnd))
    throw Error('A janela da frente mudou. Tente de novo.');
  return { janela: { ...j, ret:e.janela }, itens:arr(e.itens), rotulos:arr(e.rotulos), paginas:e.paginas||0 };
}
function resumo(l) {
  return {
    janela: `${l.janela.titulo} (${l.janela.programa})`,
    so_olhar: proibida(l.janela) ? 'Programa de banco/senhas: posso só olhar, não mexo em nada.' : undefined,
    itens: l.itens.map(x => `${x.n} ${TIPO_PT[x.tipo] || x.tipo}: ${x.nome || '(sem nome)'}${x.senha ? ' [senha — só ele digita]' : x.valor ? ` [=${x.valor.slice(0, 60)}]` : ''}${x.ativo ? '' : ' (desativado)'}${x.foco ? ' (com foco)' : ''}`),
    textos: l.textos.slice(0, 50),
    total: l.itens.length,
    dica: l.itens.length < 3 ? 'Este programa quase não informa os elementos: use tela_foto_marcada para ver.' : undefined,
  };
}
function item(n) {
  if (!ultimo || Date.now() - ultimo.t > 120000) throw new Error('Leia a tela de novo (tela_ler) antes de agir: a lista está velha.');
  const it = ultimo.itens.find(x => x.n === +n); if (!it) throw new Error(`Não existe o item ${n} na última leitura.`);
  return it;
}
async function conferirJanela() {
  const j = await chamar('alvo');
  if (!ultimo || j.hwnd !== ultimo.janela.hwnd || j.titulo !== ultimo.janela.titulo) throw new Error(`A janela da frente mudou (agora é "${j.titulo}"). Leia a tela de novo.`);
  if (proibida(j)) throw new Error('Por segurança, em banco e gerenciador de senhas eu só olho. Essa ação é com você.');
  return j;
}

/* ---------- agir ---------- */
async function tela_ler({ max } = {}) { return resumo(await ler({ max })); }
async function tela_clicar_item({ n, modo = 'simples' } = {}, guarda) {
  const it = item(n), j = await conferirJanela();
  if (!it.ativo) throw new Error(`O item ${n} está desativado.`);
  const risco=riscoClique(j, it);
  if (!(await permitir(risco))) return { feito: false, motivo: 'Ele não autorizou (ou não respondeu). Não tente de novo sem ele pedir.' };
  if(guarda)await guarda(!!risco);
  if(guarda && risco)await conferirJanela();
  const r = await chamar('clicar', { hwnd: j.hwnd, d: { exigir:true, tipo: it.tipo, nome: it.nome, aid: it.aid, ret: it.ret }, modo: ['duplo', 'direito'].includes(modo) ? modo : 'simples' });
  ultimo.t = 0;   // depois de agir, a tela mudou: leia de novo
  return { feito: true, clicou: `${TIPO_PT[it.tipo] || it.tipo} "${it.nome}"`, em: [r.x, r.y], dica: 'Leia a tela de novo para conferir o resultado.' };
}
async function tela_digitar_item({ n, texto, enter = false, inserir = false } = {}, guarda) {
  const it = item(n), j = await conferirJanela();
  if (it.senha) throw new Error('Campo de senha: quem digita é você.');
  texto = String(texto == null ? '' : texto); if (texto.length > 5000) throw new Error('Texto grande demais.');
  const risco=riscoDigitar(j, it, texto, enter);
  if (!(await permitir(risco))) return { feito: false, motivo: 'Ele não autorizou (ou não respondeu).' };
  if(guarda)await guarda(!!risco);
  if(guarda && risco)await conferirJanela();
  const r = await chamar('digitar', { hwnd: j.hwnd, d: { tipo: it.tipo, nome: it.nome, aid: it.aid, ret: it.ret }, b64: Buffer.from(texto, 'utf8').toString('base64'), enter: !!enter, ...(inserir ? { inserir: true } : {}) });
  ultimo.t = 0;
  return { feito: true, campo: it.nome || `item ${n}`, via: r.via };
}
async function tela_teclas({ teclas } = {}, janelaEsperada, guarda) {
  teclas = String(teclas || '').trim().toLowerCase(); if (!teclas || teclas.length > 80) throw new Error('Diga as teclas, ex.: ctrl+s ou tab tab enter.');
  if (/\bwin\+l\b|ctrl\+alt\+(del|delete)/.test(teclas)) throw new Error('Essa combinação eu não aperto.');
  const j = await chamar('alvo');
  if (proibida(j)) throw new Error('Por segurança, em banco e gerenciador de senhas eu só olho.');
  if (janelaEsperada && (j.hwnd!==janelaEsperada.hwnd||j.titulo!==janelaEsperada.titulo)) throw Error('A janela mudou. Leia novamente.');
  const risco=riscoTeclas(j, teclas);
  if (!(await permitir(risco))) return { feito: false, motivo: 'Ele não autorizou (ou não respondeu).' };
  if(guarda)await guarda(!!risco);
  if(guarda && risco)await conferirJanela();
  await chamar('teclas', { hwnd: j.hwnd, teclas });
  if (ultimo) ultimo.t = 0;
  return { feito: true, teclas, janela: j.titulo };
}
async function janelas(){
  const r=await chamar('janelas');
  return arr(r.lista).filter(j=>j?.hwnd && !proibida(j) && !terminal(j)).slice(0,30);
}
function terminal(j){return /^(?:cmd|powershell(?:_ise)?|pwsh|WindowsTerminal|regedit|mmc|conhost|wscript|cscript|mintty)$/i.test(j.programa) || /^(?:Executar|Run)$/i.test(j.titulo)}
async function focar(j){
  if(!j || proibida(j) || terminal(j))throw Error('Janela indisponível para o operador.');
  const result=await chamar('focar',{hwnd:j.hwnd,programa:j.programa,titulo:j.titulo});
  ultimo=null;
  return result;
}
async function cursor() { return chamar('cursor'); }

/* ---------- foto marcada (para programas que não informam os elementos, e para "entender" a tela) ---------- */
const FONTE = { 0: '111101101101111', 1: '010110010010111', 2: '111001111100111', 3: '111001111001111', 4: '101101111001001', 5: '111100111001111', 6: '111100111101111', 7: '111001001001001', 8: '111101111101111', 9: '111101111001111' };
// desenha caixas e números num bitmap BGRA (puro, sem dependências: dá para testar fora do Windows)
function marcar(px, w, h, caixas) {
  const pinta = (x, y, b, g, r) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; px[i] = b; px[i + 1] = g; px[i + 2] = r; px[i + 3] = 255; };
  for (const c of caixas) {
    const x0 = Math.round(c.x), y0 = Math.round(c.y), x1 = Math.round(c.x + c.w), y1 = Math.round(c.y + c.h);
    for (let x = x0; x <= x1; x++) for (const y of [y0, y0 + 1, y1, y1 - 1]) pinta(x, y, 0, 180, 255);
    for (let y = y0; y <= y1; y++) for (const x of [x0, x0 + 1, x1, x1 - 1]) pinta(x, y, 0, 180, 255);
    const s = String(c.n), esc = 3, lw = s.length * 4 * esc + esc, lh = 7 * esc;
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) pinta(x0 + x, y0 - lh + y < 0 ? y0 + y : y0 - lh + y, 0, 0, 0);
    [...s].forEach((d, k) => { const f = FONTE[d]; for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (f[r * 3 + q] === '1')
      for (let a = 0; a < esc; a++) for (let b = 0; b < esc; b++) pinta(x0 + esc + k * 4 * esc + q * esc + a, (y0 - lh < 0 ? y0 : y0 - lh) + esc + r * esc + b, 60, 220, 255); });
  }
  return px;
}
async function fotoMarcada(leitura) {
  if (!electron || !electron.desktopCapturer) throw new Error('A foto da tela só funciona no app NOVA.');
  if(leitura && (leitura!==ultimo || leitura.itens.some(i=>i.senha)))throw Error('Janela protegida ou alterada.');
  const l = leitura || (ultimo && Date.now() - ultimo.t < 5000 ? ultimo : await ler({}));
  if(leitura && (await chamar('alvo_frente')).hwnd!==l.janela.hwnd)throw Error('Traga a janela para a frente antes da foto.');
  const { desktopCapturer, screen, nativeImage } = electron;
  const jr = l.janela.ret; if (!jr) throw new Error('Não consegui o tamanho da janela.');
  // a tela onde a janela está (coordenadas reais de pixel)
  const ds = screen.getAllDisplays().map(d => ({ d, x: Math.round(d.bounds.x * d.scaleFactor), y: Math.round(d.bounds.y * d.scaleFactor), w: Math.round(d.size.width * d.scaleFactor), h: Math.round(d.size.height * d.scaleFactor) }));
  const cx = jr.x + jr.w / 2, cy = jr.y + jr.h / 2;
  const alvo = ds.find(q => cx >= q.x && cx < q.x + q.w && cy >= q.y && cy < q.y + q.h) || ds[0];
  const fontes = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: alvo.w, height: alvo.h } });
  const src = fontes.find(s => String(s.display_id) === String(alvo.d.id)) || fontes[0];
  let img = src.thumbnail; const sz = img.getSize(); const k0 = sz.width / alvo.w;
  const corte = { x: Math.max(0, Math.round((jr.x - alvo.x) * k0)), y: Math.max(0, Math.round((jr.y - alvo.y) * k0)) };
  corte.width = Math.max(10, Math.min(sz.width - corte.x, Math.round(jr.w * k0))); corte.height = Math.max(10, Math.min(sz.height - corte.y, Math.round(jr.h * k0)));
  img = img.crop(corte);
  const esc = Math.min(1, 1280 / corte.width); if (esc < 1) img = img.resize({ width: Math.round(corte.width * esc), quality: 'good' });
  const { width: w, height: h } = img.getSize(), k = k0 * esc;
  const caixas = l.itens.map(x => ({ n: x.n, x: (x.ret.x - jr.x) * k, y: (x.ret.y - jr.y) * k, w: x.ret.w * k, h: x.ret.h * k })).filter(c => c.w > 3 && c.h > 3);
  const px = marcar(Buffer.from(img.toBitmap()), w, h, caixas);
  const out = nativeImage.createFromBitmap(px, { width: w, height: h });
  return { mime: 'image/jpeg', data: out.toJPEG(72).toString('base64'), largura: w, altura: h, itens: l.itens.length, janela: l.janela.titulo };
}
async function tela_foto_marcada() {
  const f = await fotoMarcada();
  return { __imagem: { mime: f.mime, data: f.data }, janela: f.janela, legenda: `Foto da janela "${f.janela}" com ${f.itens} áreas numeradas: use os números com tela_clicar_item / tela_digitar_item.` };
}
// "o que está acontecendo na tela?", "tem erro?", "o download terminou?"
async function tela_entender({ pergunta = 'O que está acontecendo nesta janela? Há algum erro ou aviso?' } = {}) {
  const l = await ler({}); if (proibida(l.janela)) return { resposta: 'Essa janela é de banco ou de senha: eu não olho.', janela: '' };
  const r = resumo(l);
  let k = ''; try { k = require('./cofre').chave('gemini') || ''; } catch (_) {}
  const texto = `Pergunta do usuário sobre a tela: ${pergunta}\nJanela: ${r.janela}\nElementos (numerados): ${r.itens.slice(0, 120).join(' | ')}\nTextos visíveis: ${r.textos.join(' | ')}\nResponda em português, curto (até 4 frases), só com o que dá para ver.`;
  if (k) {
    let foto = null; try { foto = await fotoMarcada(); } catch (_) {}
    const parts = [{ text: texto }]; if (foto) parts.push({ inline_data: { mime_type: foto.mime, data: foto.data } });
    for (const m of ['gemini-3.8-flash', 'gemini-flash-latest']) {
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST', headers: { 'x-goog-api-key': k, 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: .2, maxOutputTokens: 500 } }), signal: AbortSignal.timeout(45000) });
        if (!res.ok) continue; const j = await res.json(); const t = j.candidates[0].content.parts.map(p => p.text || '').join('').trim(); if (t) return { resposta: t, janela: r.janela, viu_foto: !!foto };
      } catch (_) {}
    }
  }
  return { resposta: null, janela: r.janela, itens: r.itens.slice(0, 60), textos: r.textos, instrucao: 'Responda a pergunta com base nesses elementos e textos (sem foto).' };
}

const TOOLS = { tela_ler, tela_clicar_item, tela_digitar_item, tela_teclas, tela_foto_marcada, tela_entender };
// Ponte interna do modo Visual. Nenhum comando genérico de mouse é exposto à IA.
const spotifyUI={
  windows:janelas,focus:focar,cursor,
  read:async hwnd=>{
    const p=await chamar('sp_read',{hwnd});
    return {...p,items:arr(p.items)};
  },
  wheel:(hwnd,at,delta)=>chamar('sp_wheel',{hwnd,at,delta}),
  hover:(hwnd,at)=>chamar('sp_hover',{hwnd,at}),
  move:(hwnd,{n,version},at)=>chamar('sp_move',{hwnd,n,version,at}),
  click:(hwnd,{n,version},at)=>chamar('sp_click',{hwnd,n,version,at}),
  type:(hwnd,{n,version},at,text)=>chamar('sp_type',{hwnd,n,version,at,text})
};
// Ponte para repetir uma tarefa ensinada: as mesmas travas do resto (banco e senha só olha; o que não se desfaz pede o "sim").
// WhatsApp (src/whatsapp-escrever.js): só esta janela, sem Enter e sem botão de enviar
const ehWhats = j => /whats ?app/i.test(j.programa) || /^(?:\(\d+\) )?whatsapp(?: web| business)?(?: [-–—|] .*)?$/i.test(j.titulo);
const whatsUI = {
  ehWhats,
  janelas, focar,
  async ler() { const l = await lerDestaque(500); return { ...l, itens: l.itens.map(x => ({ ...x, nome: String(x.nome || ''), valor: x.senha ? '' : String(x.valor || '') })) }; },
  async firme(l) { const j = await chamar('alvo_frente'); if (String(j.hwnd) !== String(l.janela.hwnd) || !ehWhats(j)) throw Error('O WhatsApp saiu da frente. Parei sem escrever.'); },
  async clicar(l, e) { await this.firme(l); if (/enviar|send|ligar|chamada|call/i.test(e.nome) && e.tipo === 'Button') throw Error('Esse botão é com você.'); await chamar('clicar', { hwnd: l.janela.hwnd, d: { tipo: e.tipo, nome: e.nome, aid: e.aid || '', ret: e.ret }, modo: 'simples' }); ultimo = null; },
  async escrever(l, e, texto, { limpar } = {}) { await this.firme(l); await chamar('digitar', { hwnd: l.janela.hwnd, d: { tipo: e.tipo, nome: e.nome, aid: e.aid || '', ret: e.ret }, b64: Buffer.from(String(texto), 'utf8').toString('base64'), enter: false, ...(limpar ? { colar: true } : { inserir: true }) }); ultimo = null; },
};
const aprenderUI={
  janelas,focar,cursor,
  ler:()=>ler({max:250}),
  // não estava na lista visível: procura pelo nome e rola até aparecer
  async procurar(alvo){
    const l=ultimo,r=l.janela.ret||{x:0,y:0,w:0,h:0},x=r.x+(alvo.px??.5)*r.w,y=r.y+(alvo.py??.5)*r.h;
    const p=await chamar('procurar',{hwnd:l.janela.hwnd,d:{tipo:alvo.tipo,nome:alvo.nome,aid:alvo.aid,ret:{x:Math.round(x),y:Math.round(y),w:0,h:0}}});
    if(!p?.achou||p.item.ativo===false)return null;
    const i={...p.item,n:Math.max(0,...l.itens.map(i=>i.n))+1,nome:String(p.item.nome||''),aid:String(p.item.aid||''),senha:!!p.item.senha,valor:p.item.senha?'':String(p.item.valor||'')};
    l.itens.push(i);l.t=Date.now();return i;
  },
  clicar:(n,modo)=>tela_clicar_item({n,modo}),
  digitar:(n,texto,enter,inserir)=>tela_digitar_item({n,texto,enter,inserir}),
  teclas:teclas=>tela_teclas({teclas}),
  // programa que não informa os botões: o mesmo ponto da janela, e com pergunta se a janela falar em apagar, pagar, enviar…
  async ponto(janela,{px,py},modo='simples'){
    const j=await conferirJanela(),r=janela.ret;
    if(!r||j.hwnd!==janela.hwnd)throw Error('A janela mudou. Leia a tela de novo.');
    if(!(await permitir(riscoClique(j,{tipo:'Button',nome:'',aid:''}))))return {feito:false};
    await chamar('clicar',{hwnd:j.hwnd,modo:['duplo','direito'].includes(modo)?modo:'simples',d:{tipo:'',nome:'',aid:'',ret:{x:Math.round(r.x+px*r.w),y:Math.round(r.y+py*r.h),w:0,h:0}}});
    ultimo.t=0;return {feito:true};
  },
  async abrir(j){
    if(proibida(j)||terminal(j))throw Error('Esse programa eu não abro sozinha.');
    if(/\.exe$/i.test(j.caminho||'')&&!/WindowsApps/i.test(j.caminho)&&fs.existsSync(j.caminho)&&electron&&!(await electron.shell.openPath(j.caminho)))return;
    await require('./tools').TOOLS.abrir_programa({nome:j.descricao||j.programa});
  }
};
// abas do navegador: só os nomes, e ir para uma delas (a página em si não é lida)
const abas = async hwnd => arr((await chamar('abas', { hwnd }, 8000)).abas).map(String), irAba = async (hwnd, nome) => !!(await chamar('aba_ir', { hwnd, nome }, 8000)).feito;
module.exports = { abas, irAba, whatsUI, spotifyUI,aprenderUI,janelas,focar,terminal,proibida, _risco: { riscoClique, riscoDigitar, riscoTeclas, contextoPerigo, setUltimo: u => { ultimo = u; } }, TOOLS, ler, lerDestaque, resumo, item, cursor, fotoMarcada, parar, setChamar, marcar, _t: { riscoClique, riscoDigitar, riscoTeclas, proibida, get ultimo() { return ultimo; } } };
