// Aberto pelo Electron no Windows do gerador: o robô de verdade (notch.html + servidor) por cima de um fundo verde.
// ROBO_MODO=antes repete o jeito velho (a janela mudando de tamanho) para comparar. Obedece a um arquivo de ordens.
const { app, BrowserWindow, screen } = require('electron'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..', '..'), P = process.env.ROBO_PASTA;
app.commandLine.appendSwitch('force-prefers-no-reduced-motion');   // o Windows do gerador vem com as animações desligadas
app.setPath('userData', path.join(P, 'dados'));
const diz = (n, o) => fs.writeFileSync(path.join(P, n), JSON.stringify(o ?? 1));
process.on('uncaughtException', e => diz('erro', String(e.stack)));
process.on('unhandledRejection', e => diz('erro', String(e && e.stack || e)));
app.whenReady().then(async () => {
  const tools = require(R + '/src/tools'), extras = require(R + '/src/extras'), J = require(R + '/src/robo-janela'), C = { robo: {}, modoRobo: true, tema: 'cavalo' };
  tools.loadConfig = () => C; tools.getConfig = () => C; tools.saveConfig = () => {}; require(R + '/src/pessoal-base').setBase(path.join(P, 'pessoal'));
  const d = screen.getPrimaryDisplay().bounds, fundo = new BrowserWindow({ ...d, frame: false, backgroundColor: '#00ff00', skipTaskbar: true, focusable: false, show: false }); fundo.setBounds({ ...d, height: 700 }); await fundo.loadURL('data:text/html,<body style="background:%2300ff00">'); fundo.showInactive(); fundo.moveTop();   // por cima do que outros testes deixaram abertos, sem ficar em tela cheia nem pegar o foco
  const { startServer } = require(R + '/src/server'), srv = await startServer({ port: 47993, version: 't', onLog: () => {} });
  const antes = process.env.ROBO_MODO === 'antes', l0 = J.lugar('small', d, C.entalheX);
  const velho = e => { const l = J.lugar(e, d, C.entalheX); return { x: l.janela.x + l.forma.x, y: l.janela.y, width: l.forma.width, height: l.forma.height }; };
  const w = new BrowserWindow({ ...(antes ? velho('small') : l0.janela), frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, focusable: true, show: false, backgroundColor: '#00000000', webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  const erros = []; w.webContents.on('console-message', e => { if (e.level === 'error' || /Uncaught/.test(e.message)) erros.push(e.message); });
  const tamanho = e => { if (antes) { w.setBounds(velho(e)); return; } return J.aplicar(w, J.lugar(e, d, C.entalheX)); };
  extras.setHooks({ notchSize: tamanho }); tamanho('small'); w.setAlwaysOnTop(true, 'floating');
  await w.loadURL((srv && srv.url || 'http://127.0.0.1:47993/') + 'notch.html'); w.showInactive(); w.moveTop(); await new Promise(r => setTimeout(r, 2500));
  await w.webContents.executeJavaScript("window.ROBO={...window.ROBO,modoRobo:true};clearTimeout(enterT);segura=true;document.body.addEventListener('mouseleave',e=>e.stopImmediatePropagation(),true);0");
  diz('pronto', { tela: d, escala: screen.getPrimaryDisplay().scaleFactor, gpu: app.getGPUFeatureStatus().gpu_compositing });
  setInterval(async () => { const o = path.join(P, 'ordem'); if (!fs.existsSync(o)) return; const t = fs.readFileSync(o, 'utf8'); fs.unlinkSync(o); if (t === 'sair') return app.exit(0); if (t === 'hwnd') return diz('feito', { janela: w.getBounds(), visivel: w.isVisible(), topo: w.isAlwaysOnTop(), pagina: await w.webContents.executeJavaScript("JSON.stringify([innerWidth,innerHeight,document.body.className,document.body.style.cssText,document.getElementById('pill').getBoundingClientRect()])"), foto: (await w.capturePage()).getSize(), hwnd: String(w.getNativeWindowHandle().readBigUInt64LE()) }); if (/^lado /.test(t)) { C.entalheX = +t.slice(5); return diz('feito', { r: await w.webContents.executeJavaScript("tam('comando').then(()=>1)") }); } try { diz('feito', { r: await w.webContents.executeJavaScript(t), t: Date.now(), erros }); } catch (e) { diz('feito', { erro: String(e) }); } }, 15);
});
