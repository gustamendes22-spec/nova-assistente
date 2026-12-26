(() => {
  if(!window.NOVA_TOKEN || typeof processInput!=='function')return;
  // as tarefas que ele ensinou ("cadastra cliente") mudam na janela do Operador: confere de novo quando ele volta para cá
  let ensinadas=[];intencaoOperador.nomes=()=>ensinadas;
  const conferir=()=>sysCall('operador_aprendidas',{}).then(r=>{ensinadas=r?.nomes||[]}).catch(()=>{});
  conferir();addEventListener('focus',conferir);
  const original=processInput;
  processInput=async function(text,...rest){
    if(window.NovaLocked||pendingConfirm||window.__agenteAtivo||!intencaoOperador(text))
      return original.call(this,text,...rest);
    addMsg(text,'user');
    try {return reply((await sysCall('operador_iniciar',{pedido:text})).resposta)}
    catch(e){return reply(e.message)}
  };
})();
