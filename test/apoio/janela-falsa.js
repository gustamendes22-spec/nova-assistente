// Abre a imitação do Spotify numa janela de verdade (só no teste do Windows).
const {app,BrowserWindow}=require('electron');
app.whenReady().then(()=>{const w=new BrowserWindow({width:1000,height:680,x:10,y:10,autoHideMenuBar:true,title:'Spotify Premium'});w.loadFile(require('path').join(__dirname,'spotify-falso.html'),{search:process.env.NOVA_FALSO});w.show();w.focus()});
app.on('window-all-closed',()=>app.quit());
