// NOVA — "APRENDE ISSO": ele faz a tarefa uma vez no PC, a NOVA guarda os passos com um nome e depois repete com o mouse.
//   • gravar: src/gravador.ps1.js conta qual botão ou campo foi usado e o texto FINAL de cada campo. Nunca lê letras soltas nem
//     campo de senha; em banco, gerenciador de senhas e terminal não grava nada. Número de cartão e código de segurança também não.
//   • guardar: só neste PC (pessoal/aprendidas.json). Os passos não vão para IA nenhuma nem para a auditoria.
//   • repetir: acha cada botão pelo NOME (não pela posição), confere a janela certa antes e pergunta antes de enviar, apagar ou
//     pagar (as mesmas regras do visao.js). Senha: para e espera ele digitar.
const B = require('./pessoal-base');
const ARQ = 'aprendidas';
const MAX = 60, MAX_PASSOS = 120;
const nrm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const dados = () => { const d = B.ler(ARQ, { tarefas: [] }); if (!Array.isArray(d.tarefas)) d.tarefas = []; return d; };
const salvar = d => B.gravar(ARQ, d);

/* ---------- nomes: "aprende a cadastrar cliente" … "cadastra cliente" ---------- */
const { mesmoNome } = require('../public/operador-intencao');
const achar = texto => dados().tarefas.find(t => mesmoNome(texto, t.nome)) || null;
const nomes = () => { try { return dados().tarefas.map(t => t.nome); } catch (_) { return []; } };
// "aprende a cadastrar cliente" já diz o nome; "aprende isso" não diz
function nomeDoPedido(s) {
  const m = String(s || '').match(/(?:aprend[ae]\s+(?:a|como)|ensinar\s+(?:a|como))\s+(?:eu\s+)?(?:fazer?\s+|fa[çc]o\s+)?(?:para\s+|pra\s+)?(.+)$/i);
  const n = m ? m[1].replace(/[.!?]+$/, '').trim() : ''; return /^(?:isso|isto|tarefa|uma (?:tarefa|coisa)|o que)\b/i.test(n) ? '' : B.txt(n, 60);
}

/* ---------- dos eventos aos passos ---------- */
const SIGILO = /\b(?:senha|password|passcode|pin|token|cvv|cvc|cod(?:igo)? de seguranca|numero do cartao|card number|chave de acesso|frase secreta)\b/;
const luhn = s => { const n = s.replace(/[ .-]/g, ''); if (!/^\d{13,19}$/.test(n)) return false; let t = 0; [...n].reverse().forEach((c, i) => { let v = +c; if (i % 2) { v *= 2; if (v > 9) v -= 9; } t += v; }); return t % 10 === 0; };
const sigiloso = (alvo, texto) => SIGILO.test(nrm(alvo?.nome + ' ' + (alvo?.aid || ''))) || luhn(String(texto || ''));
const alvoDe = (a, m) => ({ tipo: a.tipo, nome: B.txt(a.nome, 160), aid: B.txt(a.aid, 80), ...(m && m.w > 0 ? { px: +(((a.ret.x + a.ret.w / 2) - m.x) / m.w).toFixed(3), py: +(((a.ret.y + a.ret.h / 2) - m.y) / m.h).toFixed(3) } : {}) });
const mesmoAlvo = (a, b) => !!a && !!b && a.tipo === b.tipo && a.nome === b.nome && a.aid === b.aid && (!!(a.nome || a.aid) || (a.px != null && b.px != null && Math.abs(a.px - b.px) + Math.abs(a.py - b.py) < .03));
const quem = j => ({ programa: j.programa, caminho: B.txt(j.caminho, 260), titulo: B.txt(j.titulo, 160), descricao: B.txt(j.descricao || j.programa, 80) });
const acrescimo = (a, b) => { a = String(a || ''); b = String(b || ''); let i = 0, k = 0; while (i < a.length && a[i] === b[i]) i++; while (k < a.length - i && a[a.length - 1 - k] === b[b.length - 1 - k]) k++; return b.slice(i, b.length - k).replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, ''); };
// devolve true se a lista mudou
function acrescentar(passos, ev, ctx, fora) {
  const j = ev.janela, u = passos.at(-1);
  if (ev.ev === 'janela' || j) { const b = fora(j); if (b !== ctx.fora) { ctx.fora = b; ctx.aviso = b ? 'Janela protegida: aqui eu não gravo.' : ''; if (ev.ev === 'janela' && b) return true; } if (b) return false; }
  if (passos.length >= MAX_PASSOS) { ctx.aviso = 'Cheguei no limite de ' + MAX_PASSOS + ' passos.'; return false; }
  const naJanela = () => { const a = passos.findLast(p => p.tipo === 'janela'); if (!a || a.janela.programa !== j.programa) passos.push({ tipo: 'janela', janela: quem(j) }); };
  if (ev.ev === 'janela') {
    const a = passos.findLast(p => p.tipo === 'janela'); if (a && a.janela.programa === j.programa) { if (u === a) a.janela.titulo = B.txt(j.titulo, 160); return false; }
    if (u?.tipo === 'janela') passos.pop();   // só passou por ela
    naJanela(); return true;
  }
  if (ev.ev === 'clique') {
    naJanela(); const p = { tipo: 'clicar', modo: ev.botao === 'direito' ? 'direito' : 'simples', t: ev.t };
    if (ev.alvo && (ev.alvo.nome || ev.alvo.aid || ev.alvo.tipo === 'Edit')) p.alvo = alvoDe(ev.alvo, ev.moldura);
    else if (ev.moldura && ev.moldura.w > 0) p.ponto = { px: +((ev.x - ev.moldura.x) / ev.moldura.w).toFixed(3), py: +((ev.y - ev.moldura.y) / ev.moldura.h).toFixed(3) }, p.xy = [ev.x, ev.y]; else return false;
    const a = passos.at(-1);
    if (a?.tipo === 'clicar' && a.modo === 'simples' && p.modo === 'simples' && ev.t - a.t < 450 && (mesmoAlvo(a.alvo, p.alvo) || (a.ponto && p.ponto && Math.abs(a.ponto.px - p.ponto.px) + Math.abs(a.ponto.py - p.ponto.py) < .02))) { a.modo = 'duplo'; return true; }
    passos.push(p); return true;
  }
  if (ev.ev === 'texto' || ev.ev === 'senha') {
    const alvo = alvoDe(ev.alvo, ev.moldura), so = () => passos.at(-1), doc = ev.alvo.tipo === 'Document';
    // depois do Enter o programa costuma limpar ou completar o campo: não foi ele quem escreveu
    if (ev.ev === 'texto' && u?.tipo === 'digitar' && u.enter && mesmoAlvo(u.alvo, alvo) && (!ev.texto || nrm(ev.texto).includes(nrm(u.texto)))) return false;
    if (ev.ev === 'texto' && !ev.texto && !ev.antes) return false;
    naJanela();
    if (so()?.tipo === 'clicar' && so().modo === 'simples' && mesmoAlvo(so().alvo, alvo)) passos.pop();   // o clique era só para entrar no campo
    const r = ev.alvo.ret, xy = so()?.xy;   // clicou no campo, mas o Windows não disse a tempo o que havia ali
    if (xy && so().modo === 'simples' && r && xy[0] >= r.x && xy[0] <= r.x + r.w && xy[1] >= r.y && xy[1] <= r.y + r.h) passos.pop();
    if (so()?.tipo === 'teclas' && so().teclas === 'ctrl+a') { passos.pop(); if (so()?.tipo === 'clicar' && mesmoAlvo(so().alvo, alvo)) passos.pop(); }
    const v = so(), segredo = ev.ev === 'senha' || sigiloso(ev.alvo, ev.texto);
    if (!segredo && v?.tipo === 'teclas' && v.teclas === 'ctrl+v' && ctx.copiou) return true;   // colou o que copiou de outro lugar: vale o colar
    if (v && ['digitar', 'voce'].includes(v.tipo) && mesmoAlvo(v.alvo, alvo)) passos.pop();
    // documento (Bloco de Notas, Word): só o que ele acrescentou; nunca trocar o texto inteiro do arquivo
    const texto = (doc ? acrescimo(ev.antes, ev.texto) : String(ev.texto)).slice(0, 2000);
    if (doc && !texto) return true;
    passos.push(segredo ? { tipo: 'voce', alvo } : { tipo: 'digitar', alvo, texto, ...(doc ? { inserir: true } : {}) }); return true;
  }
  if (ev.ev === 'tecla') {
    const t = ev.teclas; if (/^ctrl\+alt\+/.test(t)) return false;
    if (/^ctrl\+[cx]$/.test(t)) ctx.copiou = true; else if (/^ctrl\+v$/.test(t) ? !ctx.copiou : ev.emCampo && /^(?:ctrl\+z|delete)$/.test(t)) return false;
    naJanela(); const a = passos.at(-1);
    if (t === 'enter' && a?.tipo === 'digitar' && !a.enter && a.alvo.tipo !== 'Document') { a.enter = true; return true; }
    passos.push({ tipo: 'teclas', teclas: t }); return true;
  }
  return false;
}
const NOME_TECLA = { enter: 'Enter', esc: 'Esc', delete: 'Delete', pageup: 'Page Up', pagedown: 'Page Down' };
const tecla = t => t.split('+').map(x => NOME_TECLA[x] || x[0].toUpperCase() + x.slice(1)).join(' + ');
const curto = (s, n = 60) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const nomeAlvo = a => (a.nome ? '“' + curto(a.nome) + '”' : a.tipo === 'Edit' ? 'um campo sem nome' : 'um botão sem nome');
function rotulo(p) {
  switch (p.tipo) {
    case 'janela': return 'Ir para ' + curto(p.janela.descricao || p.janela.programa, 50);
    case 'clicar': return (p.modo === 'duplo' ? 'Clicar duas vezes em ' : p.modo === 'direito' ? 'Clicar com o botão direito em ' : 'Clicar em ') + (p.alvo ? nomeAlvo(p.alvo) : 'um ponto da janela');
    case 'digitar': return (p.perguntar ? 'Escrever em ' + nomeAlvo(p.alvo) + ' o que você informar na hora' : 'Escrever “' + curto(p.texto, 40) + '” em ' + nomeAlvo(p.alvo)) + (p.enter ? ' e apertar Enter' : '');
    case 'voce': return 'Esperar você preencher ' + nomeAlvo(p.alvo);
    case 'teclas': return 'Apertar ' + tecla(p.teclas);
  }
  return '';
}

/* ---------- o gravador ---------- */
let abrirGravador = () => {
  if (process.platform !== 'win32') throw Error('Aprender uma tarefa só funciona no Windows.');
  const fs = require('fs'), path = require('path'), os = require('os'), arq = path.join(os.tmpdir(), 'nova-gravador-v1.ps1');
  fs.writeFileSync(arq, '\ufeff' + require('./gravador.ps1.js').replace('__PIDS__', String(process.pid)), 'utf8');
  return require('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', arq], { windowsHide: true });
};
// { passos, ctx, parar() }. parar espera o último campo ser lido.
function gravar({ fora, mudou = () => {} }) {
  const passos = [], ctx = { fora: false, aviso: '' }, p = abrirGravador(); let buf = '', erro = '', fechar, pronto, falhou, acabou = false, parou = false;
  const fim = new Promise(r => { fechar = r; }), comecou = new Promise((ok, no) => { pronto = ok; falhou = no; }); comecou.catch(() => {});
  p.stdout.setEncoding('utf8'); p.stderr?.on('data', d => { erro = (erro + d).slice(-600); });
  p.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); let ev; try { ev = JSON.parse(l); } catch (_) { continue; }
      if (ev.ev === 'pronto') { pronto(); continue; } if (ev.ev === 'fim') { fechar(); continue; }
      const antes = ctx.aviso; if (acrescentar(passos, ev, ctx, fora) || antes !== ctx.aviso) mudou();
    }
  });
  p.on('exit', () => { acabou = true; if (!parou) { ctx.aviso = 'O gravador fechou sozinho. Clique em Pronto para conferir o que já foi gravado.'; mudou(); } falhou(Error('O gravador não abriu. ' + erro.trim().split('\n')[0])); fechar(); });
  return { passos, ctx, comecou, parar: async () => { parou = true; try { p.stdin.write('fim\n'); } catch (_) {} await Promise.race([fim, new Promise(r => setTimeout(r, 4000))]); if (!acabou) try { p.kill(); } catch (_) {} return limpar(passos); } };
}
// tira o que não faz falta: janelas por onde só passou e o tempo dos cliques
const limpar = l => l.filter((p, i) => p.tipo !== 'janela' || (l[i + 1] && l[i + 1].tipo !== 'janela')).map(({ t, xy, ...p }) => p);

/* ---------- guardar ---------- */
function guardar({ id, nome, passos }) {
  nome = B.txt(nome, 60); if (!mesmoNome(nome, nome)) throw Error('Dê um nome para a tarefa, por exemplo “cadastrar cliente”.');
  if (!passos?.some(p => p.tipo !== 'janela')) throw Error('Não gravei nenhum passo.');
  const d = dados(), igual = d.tarefas.find(t => t.id !== id && mesmoNome(nome, t.nome)); if (igual) throw Error('Já existe uma tarefa com esse nome: “' + igual.nome + '”. Escolha outro.');
  let t = d.tarefas.find(x => x.id === id); if (!t) { if (d.tarefas.length >= MAX) throw Error('Você já tem ' + MAX + ' tarefas. Esqueça alguma antes.'); t = { id: B.novoId(), criada: new Date().toISOString(), usos: 0 }; d.tarefas.push(t); }
  Object.assign(t, { nome, passos: passos.map(p => (p.tipo === 'digitar' && sigiloso(p.alvo, p.texto) ? { tipo: 'voce', alvo: p.alvo } : p)) }); salvar(d); return t;
}
function esquecer(id) { const d = dados(), t = d.tarefas.find(x => x.id === id); if (!t) throw Error('Essa tarefa não existe mais.'); d.tarefas = d.tarefas.filter(x => x !== t); salvar(d); return t.nome; }
function usou(id) { const d = dados(), t = d.tarefas.find(x => x.id === id); if (t) { t.usos = (t.usos || 0) + 1; t.ultima = new Date().toISOString(); salvar(d); } }
const listar = () => dados().tarefas.map(t => ({ id: t.id, nome: t.nome, passos: t.passos.length, usos: t.usos || 0, ultima: t.ultima || '' })).sort((a, b) => (b.ultima || '').localeCompare(a.ultima || '') || a.nome.localeCompare(b.nome));

/* ---------- repetir ---------- */
const falta = m => Object.assign(Error(m), { falta: true });
function escolher(itens, alvo, janela) {
  const igual = (a, b) => nrm(a) === nrm(b) && (!!nrm(a) || String(a).trim() === String(b).trim());
  const d = i => Math.abs((i.ret.x + i.ret.w / 2 - janela.x) / janela.w - alvo.px) + Math.abs((i.ret.y + i.ret.h / 2 - janela.y) / janela.h - alvo.py);
  if (!alvo.nome && !alvo.aid) return alvo.px == null || !janela?.w ? null : itens.filter(i => i.tipo === alvo.tipo && d(i) < .12).sort((a, b) => d(a) - d(b))[0] || null;   // sem nome: só vale perto de onde estava
  let l = itens.filter(i => i.ativo !== false && i.tipo === alvo.tipo && (alvo.nome ? igual(i.nome, alvo.nome) : i.aid === alvo.aid));
  if (!l.length && alvo.aid) l = itens.filter(i => i.tipo === alvo.tipo && i.aid === alvo.aid);          // o botão mudou de nome (um contador, por exemplo)
  if (!l.length && alvo.nome) l = itens.filter(i => i.ativo !== false && igual(i.nome, alvo.nome) && (i.tipo !== 'Edit') === (alvo.tipo !== 'Edit'));
  if (l.length < 2 || alvo.px == null || !janela?.w) return l[0] || null;
  return l.sort((a, b) => d(a) - d(b))[0];
}
async function repetir(passos, { ui, sleep, check, feito = () => {}, diga = () => {}, ajuda }) {
  let programa = '', cursor = null;
  const mexeu = async () => { const c = await ui.cursor(); if (cursor && Math.abs(c.x - cursor.x) + Math.abs(c.y - cursor.y) > 40) throw Object.assign(Error('Você mexeu no mouse. Continue quando quiser.'), { pausa: true }); };
  const irPara = async j => {
    const l = (await ui.janelas()).filter(w => w.programa === j.programa), t = nrm(j.titulo);
    let w = l.find(x => nrm(x.titulo) === t) || l.find(x => t && (nrm(x.titulo).includes(t) || t.includes(nrm(x.titulo)))) || l[0];
    if (!w) {
      diga('Abrindo ' + (j.descricao || j.programa)); await ui.abrir(j);
      for (let i = 0; i < 40 && !w; i++) { await sleep(500); await check(); w = (await ui.janelas()).find(x => x.programa === j.programa); }
      if (!w) throw falta('Não consegui abrir ' + (j.descricao || j.programa) + '. Abra você e clique em Continuar.'); await sleep(900);
    }
    await ui.focar(w); programa = j.programa; await sleep(250);
  };
  const naFrente = async () => { const l = await ui.ler(); if (!programa || l.janela.programa === programa) return l; const w = (await ui.janelas()).find(x => x.programa === programa); if (!w) throw falta('A janela em que eu estava fechou. Abra de novo e clique em Continuar.'); await ui.focar(w); await sleep(250); return ui.ler(); };
  const localizar = async alvo => { for (let k = 0; k < 14; k++) { await check(); const l = await naFrente(), i = escolher(l.itens, alvo, l.janela.ret) || (k > 1 && (alvo.nome || alvo.aid) && await ui.procurar?.(alvo)); if (i) return i; await sleep(k < 5 ? 350 : 700); } throw falta('Não achei ' + nomeAlvo(alvo) + '. Deixe ele visível e clique em Continuar, ou pule este passo.'); };
  const negado = r => { if (r && r.feito === false) throw falta('Você não autorizou este passo. Pule ou pare a tarefa.'); };
  async function um(p) {
    if (p.tipo === 'janela') return irPara(p.janela);
    if (p.tipo === 'teclas') { await naFrente(); return negado(await ui.teclas(p.teclas)); }
    if (p.tipo === 'voce') { await localizar(p.alvo); throw Object.assign(falta('Preencha ' + nomeAlvo(p.alvo) + ' você mesmo e clique em Continuar.'), { seguir: true }); }
    if (p.ponto) { const l = await naFrente(); return negado(await ui.ponto(l.janela, p.ponto, p.modo)); }
    const i = await localizar(p.alvo);
    if (p.tipo === 'clicar') return negado(await ui.clicar(i.n, p.modo));
    negado(await ui.digitar(i.n, p.texto, false, p.inserir));
    // confere se o campo recebeu mesmo o texto antes de confirmar com Enter
    if (!p.inserir && p.texto.length <= 95) { await sleep(160); const l = await ui.ler(), c = escolher(l.itens, p.alvo, l.janela.ret); if (c && c.valor && nrm(c.valor) !== nrm(p.texto) && !nrm(c.valor).includes(nrm(p.texto))) { const r = escolher((await ui.ler()).itens, p.alvo, l.janela.ret); if (r) negado(await ui.digitar(r.n, p.texto, false)); } }
    if (p.enter) { await naFrente(); negado(await ui.teclas('enter')); }
  }
  for (let i = 0; i < passos.length;) {
    await check(); diga(rotulo(passos[i]));
    try { await mexeu(); await um(passos[i]); await sleep(380); cursor = await ui.cursor(); feito(++i); }
    catch (e) {
      if (!e.falta && !e.pausa && !/mouse|janela|leia a tela|mudou|elemento|campo|item/i.test(e.message)) throw e;
      const r = await ajuda(e.message, i); cursor = null;             // espera ele: 'pular' ou continuar
      if (r === 'pular' || e.seguir) feito(++i);
    }
  }
}
module.exports = { gravar, guardar, esquecer, usou, listar, achar, nomes, mesmoNome, nomeDoPedido, repetir, rotulo, _t: { acrescentar, limpar, escolher, sigiloso, luhn, dados, setGravador: f => { abrirGravador = f; } } };
