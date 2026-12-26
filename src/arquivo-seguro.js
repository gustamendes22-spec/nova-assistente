// NOVA — gravar e ler arquivos de dados sem risco de perder tudo.
// Gravar: escreve num arquivo ao lado, confere que foi para o disco e só então troca (queda de luz no meio não estraga); a versão anterior fica em .bak.
// Ler: arquivo preso por outro programa (antivírus) NÃO é arquivo vazio: espera e tenta de novo. Arquivo estragado vai para o lado
// (.corrompido-…) e a leitura continua pela cópia. Nunca devolve "vazio" quando existia alguma coisa que não deu para ler.
const fs = require('fs');
const path = require('path');

const PRESO = new Set(['EBUSY', 'EPERM', 'EACCES', 'EMFILE', 'ENFILE', 'EAGAIN', 'UNKNOWN', 'EIO']);
function espera(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (_) { const f = Date.now() + ms; while (Date.now() < f); } }
function insiste(fn, vezes, ms) { for (let i = 1; ; i++) { try { return fn(); } catch (e) { if (!PRESO.has(e.code) || i >= vezes) throw e; espera(ms); } } }

// { dados, estado }: ok | novo (nunca existiu) | copia (voltou pela .bak) | perdido (estragado e sem cópia) | preso (existe, mas outro programa não solta)
function ler(f, { vezes = 12, ms = 60, valida = j => !!j && typeof j === 'object' } = {}) {
  const abre = x => { const t = insiste(() => fs.readFileSync(x, 'utf8'), vezes, ms); try { const j = JSON.parse(t.replace(/^\uFEFF/, '')); return valida(j) ? j : null; } catch (_) { return null; } };
  let estragado = false;
  try { const dados = abre(f); if (dados) return { dados, estado: 'ok' }; estragado = true; }
  catch (e) { if (e.code !== 'ENOENT') return { dados: null, estado: 'preso', erro: e }; }
  if (estragado) { try { insiste(() => fs.renameSync(f, f + '.corrompido-' + Date.now()), 5, 40); } catch (e) { return { dados: null, estado: 'preso', erro: e }; } }
  try { const dados = abre(f + '.bak'); if (dados) return { dados, estado: 'copia' }; } catch (e) { if (e.code !== 'ENOENT') return { dados: null, estado: 'preso', erro: e }; }
  return { dados: null, estado: estragado ? 'perdido' : 'novo' };
}
// para os módulos: os dados ou o padrão. Arquivo preso vira erro (quem chamou tenta depois), porque devolver o padrão faria a próxima gravação apagar tudo
function lerOu(f, padrao, op) {
  const r = ler(f, op); if (r.dados) return r.dados;
  if (r.estado === 'preso') throw new Error('Outro programa está usando um arquivo da NOVA (' + path.basename(f) + '). Tente de novo em alguns segundos.');
  return typeof padrao === 'function' ? padrao() : padrao;
}
function gravar(f, texto) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp', fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, texto); try { fs.fsyncSync(fd); } catch (_) {} } finally { fs.closeSync(fd); }
  try { if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak'); } catch (_) {}
  insiste(() => fs.renameSync(tmp, f), 8, 50);
}
module.exports = { ler, lerOu, gravar };
