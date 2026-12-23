(() => {
  let dialog;
  window.abrirVitrineGsm = () => {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.style.cssText = 'padding:0;border:0;background:#100f0e;width:100vw;height:100vh;max-width:none;max-height:none;margin:0';
      const frame = document.createElement('iframe');
      frame.title = 'Vitrine GSM';
      frame.style.cssText = 'display:block;width:100%;height:100%;border:0';
      frame.src = 'vitrine.html';
      dialog.append(frame);
      document.body.append(dialog);
      window.addEventListener('message', e=>{
        if (e.source===frame.contentWindow && e.origin===location.origin && e.data==='fechar-vitrine') dialog.close();
      });
    }
    dialog.showModal();
  };
  document.getElementById('btnVitrineGsm').onclick=window.abrirVitrineGsm;
  // Anúncio preenchido no site: "publica", "salva como rascunho" ou "cancela", falado ou escrito.
  if (typeof processInput==='function' && typeof sysCall==='function') {
    const antes=processInput;
    processInput=async function(raw,...resto){
      if(!window.NovaLocked && !(typeof pendingConfirm!=='undefined'&&pendingConfirm) && /public|posta|poste|rascunho|cancel|anuncio|anúncio/i.test(raw) && String(raw).length<60){
        const r=await sysCall('vitrine_site_falar',{texto:String(raw)}).catch(()=>null);
        if(r?.resposta){addMsg(raw,'user');addMsg(r.resposta,'bot');if(typeof speak==='function')speak(r.resposta);return;}
      }
      return antes.call(this,raw,...resto);
    };
  }
})();
