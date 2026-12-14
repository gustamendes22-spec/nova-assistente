(() => {
  const bloco = document.getElementById('cfgPalmas');
  if (!bloco || !DESK) return;
  bloco.innerHTML = '<p class="sub">Duas palmas para acordar a NOVA</p><div class="check"><input type="checkbox" id="palmasAtivas"><label for="palmasAtivas">Ativar na bandeja</label></div><label for="palmasSens">Sensibilidade das palmas</label><select id="palmasSens"><option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option></select><div class="btns"><button type="button" id="palmasSalvar">Aplicar palmas</button><button type="button" id="palmasTestar">Testar duas palmas</button></div><p class="sub" role="status" id="palmasDica">O detector usa o microfone no PC. O som das palmas não é enviado ao Live.</p>';
  const habilitar = $('palmasAtivas'), sens = $('palmasSens'), dica = $('palmasDica');
  const config = document.getElementById('settings');
  function mostrar(r) { habilitar.checked = r.ativo; sens.value = r.sensibilidade; }
  new MutationObserver(() => {
    if (config.classList.contains('open')) sysCall('palmas_estado').then(mostrar).catch(() => {});
  }).observe(config, { attributes: true, attributeFilter: ['class'] });
  $('palmasSalvar').onclick = async () => {
    try {
      const r = await sysCall('palmas_configurar', { ativo: habilitar.checked, sensibilidade: sens.value });
      mostrar(r); dica.textContent = r.ativo ? 'Sensor ligado. Use Testar duas palmas para ajustar ao seu microfone.' : 'Sensor desligado.';
    } catch (e) { dica.textContent = e.message; }
  };
  $('palmasTestar').onclick = async () => {
    const botao = $('palmasTestar'); botao.disabled = true;
    try {
      const inicio = await sysCall('palmas_testar');
      dica.textContent = 'Bata duas palmas seguidas nos próximos 12 segundos.';
      for (let i = 0; i < 25; i++) {
        await new Promise(ok => setTimeout(ok, 500));
        const r = await sysCall('palmas_estado');
        if (r.ultima > inicio.ultima) { dica.textContent = 'Duas palmas reconhecidas.'; return; }
        if (r.sensor.status === 'erro') { dica.textContent = r.sensor.erro || 'Microfone indisponível.'; return; }
      }
      dica.textContent = 'Não reconheci o par. Teste mais perto ou aumente a sensibilidade.';
    } catch (e) { dica.textContent = e.message; }
    finally { botao.disabled = false; }
  };
})();
