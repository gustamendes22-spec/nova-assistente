// Imitação do site da zona azul, só para teste (navegador daqui e emulador do GitHub): sessão por cookie, página geral sem
// cidade, tela de regularização com pesquisa por placa que recarrega a página. Uso: node portal-falso.js [porta]
const http = require('http'); let sessao = 'a', auto = true, avisos = {}, lidas = 0, demora = 300;
const pg = (t, c) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${t}</title></head><body><a href="/efacil/?actusuario/regularizaV2">Regularizar</a>${c}</body></html>`, dois = n => String(n).padStart(2, '0');
const agora = d => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}<br>${dois(d.getHours())}:${dois(d.getMinutes())}`;
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), ok = new RegExp('PHPSESSID=' + sessao + '(;|$)').test(q.headers.cookie || ''), html = (h, m = {}) => setTimeout(() => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...m }); r.end(h); }, demora);
  if (u.pathname === '/controle') { const p = u.searchParams; if (p.has('avisar')) { const a = p.get('avisar'), d = new Date(Date.now() - (+p.get('min') || 0) * 6e4); (avisos[a] ||= []).unshift({ id: 'AV' + String(1e5 + Math.floor(Math.random() * 8e5)), d, s: 'Aguardando' }); } if (p.has('resolver')) for (const a of avisos[p.get('resolver')] || []) a.s = 'Regularizado'; if (p.has('derrubar')) sessao += 'x'; if (p.has('auto')) auto = p.get('auto') === '1'; r.end(JSON.stringify({ lidas, sessao, avisos })); return; }
  if (u.pathname === '/entrar') { r.writeHead(302, { 'Set-Cookie': `PHPSESSID=${sessao}; path=/`, Location: '/efacil/?actusuario/regularizaV2' }); return r.end(); }
  if (u.pathname === '/login') return html(pg('Login', `<form action="/entrar"><input type="password" name="s"><button id="entra">Entrar</button></form>${auto ? '<script>setTimeout(()=>document.getElementById("entra").click(),1500)</script>' : ''}`));
  if (!ok) return html(pg('eFácil', `<p>Selecione: Praças de Estacionamento</p><a id="sr" href="/login">São Roque</a>${auto ? '<script>setTimeout(()=>document.getElementById("sr").click(),2500)</script>' : ''}`));
  let b = ''; q.on('data', x => { b += x; }).on('end', () => { const m = b.match(/placa=([^&]*)/), so = x => String(x).toUpperCase().replace(/[^A-Z0-9]/g, ''); let t = '';
    if (m) { lidas++; const p = so(decodeURIComponent(m[1])), k = Object.keys(avisos).find(x => so(x) === p), l = (k && avisos[k]) || []; console.log(new Date().toISOString(), 'pesquisa', p, l.length); t = l.length ? `<table><tr><th>Aviso</th><th>Data</th><th>Placa</th><th>Marca</th><th>Local</th><th>Motivo</th><th>Situação</th></tr>${l.map(a => `<tr><td>${a.id}</td><td>${agora(a.d)}</td><td>${p}</td><td>GM</td><td>Praça da Matriz</td><td>Sem e-tíquete</td><td>${a.s}</td></tr>`).join('')}</table>` : '<p>Nenhum registro encontrado</p>'; }
    html(pg('Regularizar', `<form method="post" action="/efacil/?actusuario/regularizaV2"><label>Placa <input name="placa"></label><button>Pesquisar</button></form>${t}`)); });
});
if (require.main === module) srv.listen(+process.argv[2] || 8099, () => console.log('portal falso no ar')); module.exports = srv;
