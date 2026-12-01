// ponte mínima da camada do Claude (só a barra/bordas desenhadas pela NOVA; o site do Claude não tem acesso a isto)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('janela', {
  acao: (a, dados) => ipcRenderer.send('claude-janela', String(a), dados && typeof dados === 'object' ? { x: +dados.x || 0, y: +dados.y || 0, width: +dados.width || 0, height: +dados.height || 0 } : !!dados),
  estado: fn => ipcRenderer.on('estado', (_e, s) => fn(s)),
});
