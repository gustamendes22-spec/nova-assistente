// Servidor local da NOVA: entrega a interface e recebe os pedidos de ferramentas.
// Só escuta em 127.0.0.1 e exige um token secreto que muda a cada vez que o app abre,
// então nenhum site da internet consegue mandar comandos para o seu computador.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tools = require('./tools');
const security = require('./security');
const spotify = require('./spotify');
Object.assign(tools.TOOLS, spotify.TOOLS, require('./memory').TOOLS, require('./claude').TOOLS, require('./screen').TOOLS, require('./extras').TOOLS, require('./activity').TOOLS, require('./telegram').TOOLS, require('./health').TOOLS, require('./audit').TOOLS, require('./dev').TOOLS, require('./agenttasks').TOOLS, require('./media3d').TOOLS, require('./email').TOOLS, require('./whatsapp').TOOLS, require('./vigias').TOOLS, require('./zonaazul').TOOLS, require('./ideias').TOOLS, require('./navegador').TOOLS, require('./vida').TOOLS, require('./notebook').TOOLS, require('./cofre').TOOLS, require('./backup').TOOLS, require('./habilidades').TOOLS, require('./documentos').TOOLS, require('./robo').TOOLS, require('./melhorias').TOOLS, require('./visao').TOOLS, require('./confirmar').TOOLS, require('./autonomia').TOOLS, require('./estudo').TOOLS, require('./desfazer').TOOLS, require('./robo-extras').TOOLS, require('./doc-leitor').TOOLS, require('./memoria-mapa').TOOLS, require('./contexto').TOOLS, require('./claudejanela').TOOLS, require('./barra-tarefas').TOOLS);
const audit = require('./audit');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

function startServer({ port, onLog = () => {}, version = '' }) {
  const token = crypto.randomBytes(24).toString('hex');
  const okHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  const server = http.createServer(async (req, res) => {
    // bloqueia DNS rebinding e acessos de fora
    if (!okHosts.has(req.headers.host || '')) { res.writeHead(403); return res.end('forbidden'); }
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === '/api/tool' && req.method === 'POST') {
      const origin = req.headers.origin;
      if ((origin && !okHosts.has(origin.replace(/^https?:\/\//, ''))) || req.headers['x-nova-token'] !== token) {
        res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Acesso negado.' }));
      }
      let body = '';
      req.on('data', c => { body += c; if (body.length > 115e6) req.destroy(); /* até ~80 MB de documento arrastado (em base64) */ });
      req.on('end', async () => {
        let name = '?';
        try {
          const j = JSON.parse(body || '{}'); name = j.name;
          let result;
          if (security.isSecurityAction(j.name)) result = await security.actions[j.name](j.args || {});
          else if (security.isLocked() && !/^(ui_estado|ui_publicar|ui_comando|ui_comandos|ui_hud|ui_hud_mouse|diag_voz_salvar|entalhe_\w+|robo_estado)$/.test(j.name)) { res.writeHead(423, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'A NOVA está bloqueada. Desbloqueie com o rosto ou a senha mestre.' })); }
          else { result = await tools.runTool(j.name, j.args); try { require('./activity').noteTool(j.name, j.args); } catch (_) {} audit.registrar(j.name, j.args, true); }
          if (!/^(eventos|seg_status|ui_\w+|entalhe_\w+|musica_atual|robo_estado|robo_monitor|melhorias_ver)$/.test(name)) onLog(`ok ${name}`);
          res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ result }));
        } catch (e) {
          onLog(`erro ${name}: ${e.message}`);
          if (!security.isSecurityAction(name)) audit.registrar(name, (() => { try { return JSON.parse(body || '{}').args; } catch (_) { return {}; } })(), false, e.message);
          res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }

    // retorno do login do Spotify (aberto no navegador padrão)
    if (url.pathname === '/spotify/callback' && req.method === 'GET') return spotify.handleCallback(url, res);

    // arquivos estáticos (lidos do disco a cada pedido: editar + Ctrl+R já atualiza)
    let rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      const ext = path.extname(file).toLowerCase();
      if (ext === '.html') {
        const inject = `<script>window.NOVA_TOKEN=${JSON.stringify(token)};window.NOVA_DESKTOP=${JSON.stringify({ version, folders: tools.knownFolders(), platform: process.platform })};</script>`;
        data = Buffer.from(data.toString('utf8').replace('<head>', '<head>' + inject));
      }
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin' });
      res.end(data);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, token, url: `http://127.0.0.1:${port}/` }));
  });
}

module.exports = { startServer };
