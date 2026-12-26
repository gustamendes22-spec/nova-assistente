(() => {
  if(!window.NOVA_TOKEN || typeof processInput!=='function')return;
  const original=processInput;
  processInput=async function(text,...rest){
    if(window.NovaLocked||pendingConfirm||window.__agenteAtivo||!intencaoOperador(text))
      return original.call(this,text,...rest);
    addMsg(text,'user');
    try {return reply((await sysCall('operador_iniciar',{pedido:text})).resposta)}
    catch(e){return reply(e.message)}
  };
})();
