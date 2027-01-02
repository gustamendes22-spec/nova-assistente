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
Object.assign(tools.TOOLS, spotify.TOOLS, require('./memory').TOOLS, require('./claude').TOOLS, require('./screen').TOOLS, require('./extras').TOOLS, require('./activity').TOOLS, require('./telegram').TOOLS, require('./health').TOOLS, require('./audit').TOOLS, require('./dev').TOOLS, require('./agenttasks').TOOLS, require('./media3d').TOOLS, require('./email').TOOLS, require('./whatsapp').TOOLS, require('./vigias').TOOLS, require('./montador').TOOLS, require('./zonaazul').TOOLS, require('./zona-perguntar').TOOLS, require('./ideias').TOOLS, require('./navegador').TOOLS, require('./vida').TOOLS, require('./notebook').TOOLS, require('./cofre').TOOLS, require('./backup').TOOLS, require('./habilidades').TOOLS, require('./documentos').TOOLS, require('./robo').TOOLS, require('./melhorias').TOOLS, require('./visao').TOOLS, require('./confirmar').TOOLS, require('./autonomia').TOOLS, require('./estudo').TOOLS, require('./desfazer').TOOLS, require('./robo-extras').TOOLS, require('./doc-leitor').TOOLS, require('./memoria-mapa').TOOLS, require('./contexto').TOOLS, require('./claudejanela').TOOLS, require('./ligacao').TOOLS, require('./investigacao').TOOLS, require('./comunicacoes').TOOLS, require('./mensagens').TOOLS, require('./pesquisador').TOOLS, require('./robo-tarefas').TOOLS);
// contador de uso da IA (só observa as respostas do Groq/Gemini), transcrição de áudio e limpeza segura
const iaUso = require('./ia-uso'); iaUso.instalar();
Object.assign(tools.TOOLS, iaUso.TOOLS, require('./transcricao').TOOLS, require('./voz').TOOLS, require('./limpeza').TOOLS, require('./planejador').TOOLS, require('./sistema-novo').TOOLS, require('./olho').TOOLS, require('./olho-camadas').TOOLS, require('./memoria-extra').TOOLS, require('./trabalho-fluxo').TOOLS, require('./cerebro').TOOLS, require('./pesquisa').TOOLS, require('./autopilot').TOOLS, require('./especialistas').TOOLS, require('./ai-activity').TOOLS, require('./codex').TOOLS, require('./dia-a-dia').TOOLS, require('./garantias').TOOLS, require('./diario').TOOLS, require('./precos').TOOLS, require('./compras').TOOLS, require('./clipboard').TOOLS, require('./viagens').TOOLS, require('./agenda').TOOLS, require('./sincronia').TOOLS, require('./celular-push').TOOLS, require('./sistema-etapas').TOOLS, require('./agentes-vivo').TOOLS, require('./chat-agentes').TOOLS, require('./chat-publicar').TOOLS, require('./prototipo').TOOLS, require('./projecao-pro').TOOLS, require('./listas').TOOLS, require('./oficina').TOOLS, require('./oficina-chat').TOOLS);
tools.TOOLS.missao_aviso = () => require('./celular-push').avisar('A NOVA concluiu uma missão. Veja os detalhes no PC.');
Object.assign(tools.TOOLS, require('./operador').TOOLS);
tools.TOOLS.vitrine_gsm_gerar = require('./vitrine-gsm').gerar;
tools.TOOLS.vitrine_config_ler = a => require('./vitrine-config').vitrine_config_ler(a);
Object.assign(tools.TOOLS, require('./vitrine-postar').TOOLS);
Object.assign(tools.TOOLS, require('./tecnico-laudo').TOOLS);
Object.assign(tools.TOOLS, require('./placa').TOOLS);
Object.assign(tools.TOOLS, require('./robo-conferir').TOOLS);
Object.assign(tools.TOOLS, require('./esperando').TOOLS);
Object.assign(tools.TOOLS, require('./tecnico').TOOLS);
Object.assign(tools.TOOLS, require('./aviso-robo').TOOLS, require('./barra-rapida').TOOLS, require('./espacos').TOOLS, require('./comandos').TOOLS, require('./regras').TOOLS, require('./automacao').TOOLS, require('./situacao').TOOLS);
tools.TOOLS.gsm_consultar = require('./gsm-direto').gsm_consultar;
Object.assign(tools.TOOLS, require('./modelagem3d').TOOLS, require('./cotacao-itens').TOOLS);
const atividadeIA = require('./ai-activity');
const audit = require('./audit');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
// o caminho pedido fica MESMO dentro de public/? (path.relative em vez de startsWith: "public2/..." ou "public-x/..." não passam;
// e o caminho real — sem atalhos/links — também precisa estar dentro)
function dentroDoPublic(rel) {
  if (/\0/.test(rel)) return null;
  const file = path.resolve(PUBLIC_DIR, '.' + path.sep + rel);
  const r = path.relative(PUBLIC_DIR, file);
  if (!r || r.startsWith('..') || path.isAbsolute(r)) return null;
  try { const real = fs.realpathSync(file), base = fs.realpathSync(PUBLIC_DIR), r2 = path.relative(base, real); if (!r2 || r2.startsWith('..') || path.isAbsolute(r2)) return null; } catch (_) { /* não existe (404 adiante) ou está dentro do pacote */ }
  return file;
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2', '.png': 'image/png', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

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
          // Somente as duas leituras já permitidas com a NOVA bloqueada podem aguardar.
          if ((name === 'ui_hud' || name === 'ui_comandos') && j.args?.aguardar === true) {
            await require('./extras').esperarUI(name, j.args, res);
            if (res.destroyed) return;
          }
          let result;
          if (security.isSecurityAction(j.name)) result = await security.actions[j.name](j.args || {});
          else if (security.isLocked() && !/^(ui_estado|ui_publicar|ui_comando|ui_comandos|ui_hud|ui_hud_mouse|diag_voz_salvar|palmas_estado|entalhe_\w+|robo_estado)$/.test(j.name)) { res.writeHead(423, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'A NOVA está bloqueada. Desbloqueie com o rosto ou a senha mestre.' })); }
          else {
            // Central de Controle: a tela diz de qual conversa/especialista veio o pedido (__exec); só serve para atribuir as chamadas às IAs
            const a = j.args && typeof j.args === 'object' ? j.args : {}; const ex = a.__exec; if ('__exec' in a) delete a.__exec;
            result = await atividadeIA.contexto({ exec: atividadeIA.execValida(ex), tool: j.name }, () => tools.runTool(j.name, j.args)); try { require('./activity').noteTool(j.name, j.args); } catch (_) {} audit.registrar(j.name, j.args, true); }
          if (!/^(barra_buscar|automacao_nomes|comando_andamento|regras_ver|espacos_ver|comandos_ver|navegador_ao_vivo|pesquisa_lista_status|pedido_estado|pedido_falando|vitrine_site_estado|tecnico_(inicio|estado|tela|laudo$)|placa_(inicio|ver|arquivo|salvar)|estudo_(inicio|ver|prova_ver)|oficina_(inicio|github_repos|memoria_ver|sessao_novidades|ver|previa_estado|entrega|prototipo|chat_ver|chat_imagem)|eventos|seg_status|ui_\w+|entalhe_\w+|musica_atual|robo_estado|robo_monitor|melhorias_ver|palmas_estado|palmas_sensor|cotacao_resultado)$/.test(name)) onLog(`ok ${name}`);
          res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ result }));
        } catch (e) {
          onLog(`erro ${name}: ${e.message}`);
          if (!security.isSecurityAction(name)) { let jj = {}; try { jj = JSON.parse(body || '{}'); } catch (_) {} audit.registrar(name, jj.args || {}, false, e.message, jj.ctx); }
          res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }

    // o painel do site da GSM, aberto no Chrome do usuário, busca aqui o anúncio que a NOVA preparou (só esse site, com código de uso único)
    if (url.pathname === '/gsm-ponte') return require('./vitrine-postar').ponte(req, res);
    // retorno do login do Spotify (aberto no navegador padrão)
    if (url.pathname === '/spotify/callback' && req.method === 'GET') return spotify.handleCallback(url, res);
    // Olho de Deus: repasse do vídeo das câmeras públicas da base (só esses servidores; exige o token da página)
    if (url.pathname === '/olho/proxy' && req.method === 'GET') return require('./olho').proxy(req, res, url, token);

    if (req.method === 'GET' && url.pathname === '/vitrine-zip.js') {
      return fs.readFile(path.join(__dirname, '../node_modules/jszip/dist/jszip.min.js'), (err, data) => {
        res.writeHead(err ? 404 : 200, { 'Content-Type': 'text/javascript' });
        res.end(err ? '' : data);
      });
    }
    // leitor de PDF já instalado (unpdf): a tela do modo trabalho desenha as páginas de um PDF anexado
    if (req.method === 'GET' && /^\/oficina-pdf\/pdfjs[\w-]*\.mjs$/.test(url.pathname)) {
      return fs.readFile(path.join(__dirname, '../node_modules/unpdf/dist', path.basename(url.pathname)), (err, data) => {
        res.writeHead(err ? 404 : 200, { 'Content-Type': 'text/javascript; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
        res.end(err ? '' : data);
      });
    }
    // Biblioteca já instalada. Carregada apenas no worker ao importar o Excel.
    if (req.method === "GET" && url.pathname === "/gsm-excel.js") {
      return fs.readFile(path.join(__dirname, "../node_modules/exceljs/dist/exceljs.min.js"), (err, data) => {
        res.writeHead(err ? 404 : 200, { "Content-Type": "text/javascript" });
        res.end(err ? "" : data);
      });
    }
    // arquivos estáticos (lidos do disco a cada pedido: editar + Ctrl+R já atualiza)
    let rel; try { rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname); } catch (_) { res.writeHead(400); return res.end(); }
    const file = dentroDoPublic(rel);
    if (!file) { res.writeHead(403); return res.end(); }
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
    server.listen(port, '127.0.0.1', () => { try { require('./cerebro').iniciar(); } catch (_) {} resolve({ server, token, url: `http://127.0.0.1:${port}/` }); });
  });
}

module.exports = { _dentroDoPublic: dentroDoPublic, startServer };
