const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('operador',{send:(action,args)=>ipcRenderer.invoke('operador',action,args)});
