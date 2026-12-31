// Imitação da ponte da Cloudflare (o Worker de verdade fica em outro repositório): mesmas rotas, mesma assinatura e mesmos recados, com o WebSocket feito à mão.
// O teste de verdade contra o Worker roda igual, com NOVA_PONTE=<endereço> e NOVA_PONTE_CHAVE=<chave>.
'use strict';
const http = require('http'), crypto = require('crypto');
module.exports = function ponte({ chave, teto = 1e9 }) {
  let nova = null, links = [], seq = 0, n = 0, fora = false; const pedidos = new Map(), st = { n: () => n, visto: [], corpos: [], cai() { nova && nova.destroy(); }, fora: v => { fora = v; if (v) { nova && nova.destroy(); srv.closeAllConnections(); } } };
  const quadro = s => { const d = Buffer.from(s), c = d.length < 126 ? Buffer.from([0x81, d.length]) : d.length < 65536 ? Buffer.from([0x81, 126, d.length >> 8, d.length & 255]) : (() => { const h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(d.length), 2); return h; })(); return Buffer.concat([c, d]); }, manda = o => nova && nova.write(quadro(typeof o === 'string' ? o : JSON.stringify(o)));
  const srv = http.createServer((q, r) => {
    const fim = (s, b, t = 'application/json') => { if (!r.destroyed) { r.writeHead(s, { 'Content-Type': t }); r.end(b); } }, p = []; if (fora) return r.destroy(); q.on('data', b => p.push(b)); q.on('end', () => {
      if (q.url === '/nova') return fim(403, '{"erro":"chave"}'); const m = q.url.match(/^\/([A-Z2-9]{4}-[A-Z2-9]{4})(\/ping|\/NOVA-Tecnico\.cmd|\/nova-tecnico)?$/); if (!m) return fim(404, '{}'); n++; if (n > teto) { manda({ t: 'teto' }); return fim(429, '{}'); } if (!nova) return fim(503, '{}'); if (!links.some(l => l[0] === m[1] && l[1] > Date.now())) return fim(410, '{}');
      if (m[2] === '/ping') return fim(200, '{}'); if (!m[2]) { manda({ t: 'abriu', link: m[1] }); return fim(200, 'pagina', 'text/html'); } const id = 'r' + ++seq, corpo = Buffer.concat(p).toString(); st.corpos.push(corpo); const t = setTimeout(() => pedidos.get(id)?.({ st: 504 }), 40000);
      pedidos.set(id, x => { clearTimeout(t); pedidos.delete(id); fim(x.st, String(x.corpo || '{}')); }); r.on('close', () => { if (pedidos.delete(id)) { clearTimeout(t); manda({ t: 'foi', id }); } }); manda({ t: 'req', id, link: m[1], q: m[2] === '/nova-tecnico' ? 'pacote' : 'programa', corpo });
    });
  });
  srv.on('upgrade', (q, s) => {
    const [, h, x, a] = (String(q.headers['sec-websocket-protocol']).split(', ').find(y => y.startsWith('v1.')) || '').split('.'), ok = !fora && a === crypto.createHmac('sha256', chave).update(`nova-ponte|${h}|${x}`).digest('hex'); if (!ok) return s.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n'); if (nova) nova.destroy(); nova = s; links = [];
    s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\nSec-WebSocket-Protocol: nova-ponte\r\n\r\n`); manda({ t: 'conta', n, teto });
    let b = Buffer.alloc(0), junta = []; const partes = {}; s.on('error', () => {}); s.on('close', () => { if (nova === s) { nova = null; for (const f of [...pedidos.values()]) f({ st: 504 }); } });
    s.on('data', d => { b = Buffer.concat([b, d]); for (;;) { if (b.length < 6) return; let t = b[1] & 127, i = 2; if (t === 126) { t = b.readUInt16BE(2); i = 4; } else if (t === 127) { if (b.length < 14) return; t = Number(b.readBigUInt64BE(2)); i = 10; } if (b.length < i + 4 + t) return; const k = b.subarray(i, i + 4), c = Buffer.from(b.subarray(i + 4, i + 4 + t)); for (let j = 0; j < c.length; j++) c[j] ^= k[j & 3]; const op = b[0] & 15, fim = b[0] & 128; b = b.subarray(i + 4 + t); if (op === 8) return s.destroy(); if (op > 2) continue; junta.push(c); if (!fim) continue; let x = Buffer.concat(junta).toString(); junta = []; if (x === 'oi') { manda('oi'); continue; }
      const m = x.match(/^P(\w+)\|(\d+)\|(\d+)\|/); if (m) { (partes[m[1]] ||= [])[+m[2]] = x.slice(m[0].length); if (Object.keys(partes[m[1]]).length < +m[3]) continue; x = partes[m[1]].join(''); } const o = JSON.parse(x); st.visto.push(o.t); if (o.t === 'links') links = o.l; if (o.t === 'resp') pedidos.get(o.id)?.(o); } });
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok({ ...st, url: 'http://127.0.0.1:' + srv.address().port, fecha: () => { nova && nova.destroy(); srv.closeAllConnections(); srv.close(); } })));
};
