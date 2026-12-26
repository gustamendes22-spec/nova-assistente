// Abre os ícones do PC com o Electron de verdade (o Windows lê o .ico), de dentro de um pacote .asar como no programa instalado.
const {app,nativeImage,Tray}=require('electron'),path=require('path');
app.whenReady().then(()=>{
  const A=n=>path.join(process.env.NOVA_ICONES,n),r={};
  for(const n of ['icon.ico','icon.png','bandeja.ico','bandeja-clara.ico'])r[n]=nativeImage.createFromPath(A(n)).getSize().width;
  const t=new Tray(nativeImage.createFromPath(A('bandeja.ico')));t.setImage(nativeImage.createFromPath(A('bandeja-clara.ico')));r.bandeja=!t.isDestroyed();t.destroy();
  require('fs').writeFileSync(process.env.NOVA_SAIDA,JSON.stringify(r));app.exit(0);
}).catch(e=>{require('fs').writeFileSync(process.env.NOVA_SAIDA,JSON.stringify({erro:e.message}));app.exit(1)});
