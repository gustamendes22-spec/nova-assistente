// ponte mínima da barra da janela do Claude (só os botões da própria barra; o site do Claude não tem acesso a isto)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('janela', {
  acao: a => ipcRenderer.send('claude-janela', String(a)),
  estado: fn => ipcRenderer.on('estado', (_e, s) => fn(s)),
});
