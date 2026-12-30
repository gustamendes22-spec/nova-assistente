// Técnico: lê os arquivos que a tela azul deixa (minidump). Eles vêm do outro computador, são analisados AQUI pelo depurador gratuito da Microsoft
// (WinDbg, que ele instala uma vez) e apagados. Para a IA vai só o resumo: código, módulo apontado e a conta de todas as quedas juntas.
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), { spawn } = require('child_process');
const dep = { rodar: null, cdb: null, semKit: false, viu: null, pasta: () => path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'NOVA-Simbolos') };

/* ---------- o depurador ---------- */
function acharCdb() {
  if (dep.cdb) return dep.cdb(); if (process.platform !== 'win32') return ''; const L = process.env.LOCALAPPDATA || '', P = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  for (const f of [path.join(L, 'Microsoft\\WindowsApps\\cdbX64.exe'), dep.semKit ? '' : path.join(P, 'Windows Kits\\10\\Debuggers\\x64\\cdb.exe')].filter(Boolean)) { try { fs.lstatSync(f); return f; } catch (_) {} } return '';
}
let inst = { estado: '', erro: '' };
const estado = () => ({ pronto: !!acharCdb(), instalando: inst.estado === 'instalando', erro: inst.erro || undefined });
function instalar() {                                                 // só com o clique dele: instala o WinDbg da Microsoft neste computador
  if (acharCdb() || inst.estado === 'instalando') return Promise.resolve(estado()); inst = { estado: 'instalando', erro: '' };
  return new Promise(ok => { let sai = ''; const fim = e => { inst = { estado: '', erro: acharCdb() ? '' : e || 'O WinDbg não apareceu depois da instalação.' }; ok(estado()); };
    try { const p = spawn('winget', ['install', '--id', 'Microsoft.WinDbg', '-e', '--source', 'winget', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }), t = setTimeout(() => { try { p.kill(); } catch (_) {} }, 15 * 60e3); for (const x of [p.stdout, p.stderr]) x.on('data', d => { sai = (sai + d).slice(-2000); }); p.on('error', () => { clearTimeout(t); fim('Este Windows não tem o winget. Instale o WinDbg pela Microsoft Store.'); }); p.on('exit', c => { clearTimeout(t); fim(c ? 'A instalação do WinDbg falhou (código ' + c + ').' : ''); }); } catch (e) { fim(e.message); } });
}
function rodarCdb(arq, seg = 300) {
  if (dep.rodar) return dep.rodar(arq); const cdb = acharCdb(); if (!cdb) return Promise.reject(new Error('sem WinDbg')); const sim = dep.pasta(); fs.mkdirSync(sim, { recursive: true });
  return new Promise((ok, nao) => { let s = ''; const p = spawn(cdb, ['-z', arq, '-y', `srv*${sim}*https://msdl.microsoft.com/download/symbols`, '-c', '!analyze -v; .echo NOVA_FIM; q'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }), t = setTimeout(() => { try { p.kill(); } catch (_) {} }, seg * 1000); for (const x of [p.stdout, p.stderr]) x.on('data', d => { if (s.length < 4e6) s += d; }); p.on('error', e => { clearTimeout(t); nao(e); }); p.on('close', () => { clearTimeout(t); if (dep.viu) dep.viu(s); /BUGCHECK_CODE|Bugcheck Analysis/i.test(s) ? ok(s) : nao(new Error('O WinDbg não conseguiu ler este arquivo.')); }); });
}

/* ---------- ler um arquivo ---------- */
// peças do próprio Windows: aparecer aqui não prova nada, o culpado costuma ser quem entregou dado errado para elas
const DO_WINDOWS = /^(nt|ntkrnlmp|ntoskrnl|ntkrnlpa|ntkrla57|hal|win32k\w*|dxgkrnl|dxgmms\d?|ndis|tcpip|netio|fwpkclnt|afd|storport|stornvme|storahci|classpnp|partmgr|volmgr\w*|volsnap|disk|ntfs|fltmgr|fileinfo|wdf01000|wdfldr|acpi|pci|usb(xhci|hub3|port|ccgp|d)|ucx01000|hidclass|hidusb|kbdclass|mouclass|intelppm|amdppm|processr|ci|clfs|cng|ksecdd|msrpc|watchdog|basicdisplay|basicrender|portcls|ks|hdaudbus|hdaudio|nwifi|vwififlt|wfplwfs|mup|rdbss|mrxsmb\w*|srv2|srvnet|http|npfs|msfs|tm|pshed|bootvid|kdcom|mcupdate\w*|werkernel|wof|luafv|bindflt|cldflt|storqosflt|wcifs|spaceport|crashdmp|dump_\w+|unknown_\w+|dbgeng|verifier|vmbus\w*|vid|winhvr\w*|hv\w*)$/i;
const NOME = { 0xa: 'driver mexeu na memória errada', 0xd1: 'driver mexeu na memória errada', 0x1e: 'erro que ninguém tratou', 0x7e: 'erro num driver', 0x3b: 'erro numa chamada do sistema', 0x50: 'memória pedida não existe', 0x1a: 'gerência de memória', 0x139: 'estrutura interna estragada', 0x133: 'driver demorou demais', 0x116: 'placa de vídeo não respondeu', 0x119: 'agenda do vídeo falhou', 0x124: 'erro grave de hardware', 0xef: 'processo vital morreu', 0xf4: 'processo vital morreu', 0x9f: 'driver travou ao dormir ou acordar', 0xc2: 'uso errado de memória', 0xc4: 'o verificador pegou um driver', 0xc5: 'driver estragou a memória', 0x7a: 'não leu a memória do disco', 0x24: 'sistema de arquivos', 0x154: 'arquivo de memória compactada', 0x101: 'um núcleo do processador parou' };
const hex = n => '0x' + (n >>> 0).toString(16).toUpperCase().padStart(2, '0'), curto = m => String(m || '').trim().replace(/\.(sys|exe|dll)$/i, '');
function cabecalho(b) { if (b.length < 0x60 || b.toString('latin1', 0, 8) !== 'PAGEDU64') return null; return { codigo: b.readUInt32LE(0x38), p1: b.readBigUInt64LE(0x40) }; }
function ler(t) {                                                     // o texto do !analyze -v
  const g = r => { const m = String(t).match(r); return m ? m[1].trim() : ''; }, c = g(/^BUGCHECK_CODE:\s+([0-9a-f]+)/im) || g(/^[A-Z0-9_]{6,} \(([0-9a-f]{1,8})\)\s*$/m), img = g(/^\s*IMAGE_NAME:\s+(\S+)/im), mod = g(/^\s*MODULE_NAME:\s+(\S+)/im), balde = g(/^FAILURE_BUCKET_ID:\s+(\S+)/im);
  const pi = String(t).search(/^STACK_TEXT:/im), pilha = pi < 0 ? '' : String(t).slice(pi).split(/\n\s*\n/)[0], doStack = [...new Set([...pilha.matchAll(/(?:^|[\s:])([A-Za-z_][\w.-]{1,40})(?:!|\+0x)/gm)].map(m => curto(m[1])))].filter(x => !DO_WINDOWS.test(x) && !/^0x|^[0-9a-f`]{8,}$/i.test(x));
  if (/WRONG_SYMBOLS|Kernel symbols are WRONG/i.test(t)) throw new Error('faltaram os dados da Microsoft para ler este arquivo (confira a internet deste computador)');
  const hw = /^(genuineintel|authenticamd|hardware)\b/i.test(img) || /^0x124_|_IMAGE_(genuineintel|authenticamd)|hardware/i.test(balde), mem = /memory_corruption/i.test(img + mod + balde), nome = curto(img || mod), terceiro = !hw && !mem && nome && !DO_WINDOWS.test(nome) ? nome : '';
  return { codigo: c ? parseInt(c, 16) : 0, driver: terceiro || (hw ? '' : doStack[0] || ''), direto: !!terceiro, windows: !terceiro && !hw && !mem ? nome : '', hw, mem, versao: g(/^\s*IMAGE_VERSION:\s+(\S+)/im) };
}
async function analisar(buf, nome, quando) {
  const cab = cabecalho(buf), r = { nome, quando, codigo: cab ? cab.codigo : 0, driver: '', direto: false, windows: '', hw: !!cab && cab.codigo === 0x124, mem: false, lido: false };
  if (!estado().pronto && !dep.rodar) return r; const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-queda-')), f = path.join(d, 'q.dmp');
  try { fs.writeFileSync(f, buf); const x = ler(await rodarCdb(f)); Object.assign(r, x, { codigo: x.codigo || r.codigo, hw: x.hw || r.hw, lido: true }); } catch (e) { r.erro = e.message; } finally { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} } return r;
}

/* ---------- juntar todas: a conta é do código, não da IA ---------- */
function juntar(l) {
  const n = l.length, votos = {}; for (const q of l) if (q.driver) { const k = q.driver.toLowerCase(), v = votos[k] ||= { nome: q.driver, n: 0, direto: 0 }; v.n++; if (q.direto) v.direto++; }
  const top = Object.values(votos).sort((a, b) => b.n - a.n || b.direto - a.direto), a = top[0], cods = new Set(l.map(q => q.codigo).filter(Boolean)), hw = l.filter(q => q.hw).length, mem = l.filter(q => q.mem).length, lidas = l.filter(q => q.lido).length; let tipo, frase;
  const driverForte = a && a.n >= 3 && a.n / n >= .6 && a.direto >= 2 && !(top[1] && top[1].n >= a.n), espalhado = n >= 3 && cods.size >= 3 && !(a && a.n / n >= .6);
  if (!n) { tipo = 'nada'; frase = 'Não há arquivos de tela azul para ler.'; }
  else if (hw && hw >= n / 2) { tipo = 'hardware'; frase = `${hw} de ${n} quedas são erro grave de hardware. É para investigar peça e temperatura antes de driver.`; }
  else if (driverForte) { tipo = 'driver'; frase = `${a.n} de ${n} quedas apontam ${a.nome}.sys.`; }
  else if (mem >= 2 || espalhado) { tipo = 'memoria'; frase = `As ${n} quedas têm ${cods.size > 1 ? cods.size + ' códigos diferentes' : 'sinais de memória estragada'} e nenhum culpado que se repita. Suspeita de memória: vale o teste de memória.`; }
  else if (a) { tipo = 'fraca'; frase = `${a.n} de ${n} ${n === 1 ? 'queda aponta' : 'quedas apontam'} ${a.nome}.sys. É pista, não prova.`; }
  else { tipo = 'fraca'; frase = lidas ? `Li ${lidas === 1 ? 'uma queda' : lidas + ' quedas'} e nenhum driver ficou marcado.` : 'Sem o WinDbg, só dá para ver o código de cada queda.'; }
  return { tipo, frase, total: n, suspeito: a ? a.nome : '', prova: tipo === 'driver', linhas: l.map(q => ({ quando: q.quando, codigo: hex(q.codigo), significa: NOME[q.codigo] || '', culpado: q.hw ? 'hardware' : q.mem ? 'memória estragada' : q.driver ? q.driver + '.sys' + (q.direto ? '' : ' (aparece no caminho)') : q.windows ? 'o próprio Windows (não diz quem causou)' : q.lido ? 'não diz' : 'não analisado' })) };
}
module.exports = { acharCdb, estado, instalar, analisar, juntar, ler, cabecalho, desfaz: b => zlib.gunzipSync(b, { maxOutputLength: 80e6 }), _t: { dep, DO_WINDOWS } };
