/* NOVA — CELULAR: parear o app NOVA do celular para sincronizar agenda e prazos, lembretes, memória, notas e tarefas
   pela rede de casa (src/sincronia.js). Fica em Configurar → 📱 Celular; também por voz ("parear o celular"). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined' || typeof TOOL_DECLS === 'undefined') return;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const quando = iso => { if (!iso) return 'nunca'; const d = new Date(iso), min = Math.round((Date.now() - d) / 60000);
    return min < 1 ? 'agora há pouco' : min < 60 ? `há ${min} min` : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };

  const modal = document.createElement('div');
  modal.className = 'modal'; modal.id = 'celularModal';
  modal.innerHTML = `<div class="card" style="max-width:520px">
    <h3>📱 CELULAR</h3>
    <p class="sub">Sincroniza com o app NOVA do celular: agenda e prazos, lembretes, memória (sem o diário e sem as privadas), notas e tarefas.
      Funciona com os dois no mesmo Wi-Fi e o PC ligado. Tudo vai cifrado com o código de pareamento.</p>
    <div id="celCorpo" style="font-size:14px;line-height:1.6">carregando…</div>
    <div id="celFb" style="font-size:14px;line-height:1.6;margin-top:14px;padding-top:12px;border-top:1px solid var(--line)"></div>
    <div class="row">
      <button type="button" id="celDesligar">Desparear</button>
      <button type="button" id="celParear" class="primary">Gerar código</button>
      <button type="button" id="celFechar">Fechar</button>
    </div></div>`;
  document.body.appendChild(modal);
  const corpo = $('celCorpo');

  function desenha(st, par) {
    const ips = (st.ips || []).map(x => `<b style="font-family:monospace;font-size:16px">${esc(x.ip)}</b> <span style="color:var(--muted)">(${esc(x.rede)})</span>`).join('<br>') || '<span style="color:var(--sem-erro,#f66)">nenhuma rede encontrada — o PC está no Wi-Fi?</span>';
    let h = '';
    if (par) h += `<div style="margin:6px 0 14px;padding:14px;border:1px solid var(--line);border-radius:12px;text-align:center">
        <div style="color:var(--muted);font-size:12px;letter-spacing:.08em">CÓDIGO DE PAREAMENTO</div>
        <div id="celCodigo" style="font-family:monospace;font-size:30px;letter-spacing:.12em;margin:6px 0;color:var(--id-destaque,var(--cyan2))">${esc(par.codigo)}</div>
        <div style="color:var(--muted);font-size:12px">Ele só aparece agora. No celular: ⚙ → Sincronizar com o PC → endereço e código.</div></div>`;
    h += `<div><b>Situação:</b> ${st.pareado ? (st.ligada ? '✅ pareado e esperando o celular' : '⚠ pareado, mas o servidor não ligou' + (st.erro ? ` (${esc(st.erro)})` : '')) : 'não pareado'}</div>`;
    h += `<div style="margin-top:8px"><b>Endereço do PC</b> (porta ${st.porta}):<br>${ips}</div>`;
    if (st.ultimo) h += `<div style="margin-top:8px"><b>Última sincronia:</b> ${quando(st.ultimo.quando)} · ${esc(st.ultimo.aparelho)}${st.ultimo.mudancas ? ` · ${st.ultimo.mudancas} mudança(s) do celular` : ''}</div>`;
    if (par) h += `<div style="margin-top:10px;color:var(--muted);font-size:12px">Na primeira vez o Windows pode perguntar se a NOVA pode usar a rede: marque <b>Redes privadas</b> e permita.</div>`;
    corpo.innerHTML = h;
    $('celParear').textContent = st.pareado ? 'Novo código' : 'Gerar código';
    $('celDesligar').style.display = st.pareado ? '' : 'none';
  }
  async function abrir(par) {
    if ($('settings')) $('settings').classList.remove('open');
    modal.classList.add('open');
    try { desenha(await sysCall('sincronia_status'), par); } catch (e) { corpo.textContent = e.message; }
    desenhaFb();
  }

  /* ---------- avisos pelo Firebase (ligam no celular mesmo com o app fechado) ---------- */
  const fb = $('celFb');
  async function desenhaFb(msg) {
    let st; try { st = await sysCall('celular_firebase_status'); } catch (e) { fb.textContent = e.message; return; }
    let h = `<b>🔔 Avisos que ligam (Firebase)</b><div style="color:var(--muted);font-size:12.5px">A zona azul, a agenda e os prazos tocam como chamada no celular na hora, mesmo com o app fechado e fora de casa. Grátis; o aviso vai cifrado.</div>`;
    if (st.configurado) {
      h += `<div style="margin-top:6px">✅ Firebase configurado (projeto ${esc(st.projeto)})</div>`;
      h += `<div>${st.celular_registrado ? '✅ Celular registrado ' + quando(st.registrado_em) : '⏳ Celular ainda não registrado: abra o app NOVA no celular (precisa estar pareado).'}</div>`;
      if (st.ultimo) h += `<div style="color:var(--muted);font-size:12.5px">Último aviso: ${quando(st.ultimo.quando)} ${st.ultimo.ok ? '✓' : '✗ ' + esc(st.ultimo.erro || '')}</div>`;
      h += `<div class="row" style="justify-content:flex-start;margin-top:8px"><button type="button" id="fbTeste" class="primary">Testar aviso</button><button type="button" id="fbRemover">Remover</button></div>`;
    } else {
      h += `<ol style="margin:8px 0 6px 18px;padding:0;font-size:13px;color:var(--muted)">
        <li>Em <b>console.firebase.google.com</b>, crie um projeto (pode desligar o Analytics).</li>
        <li>Adicione um app <b>Android</b> com o pacote <b>com.nova.carro</b> e baixe o <b>google-services.json</b>.</li>
        <li>Em ⚙ Configurações do projeto → <b>Contas de serviço</b> → <b>Gerar nova chave privada</b> (baixa um .json).</li>
        <li>Escolha os dois arquivos aqui. A chave fica no cofre do PC; não mande esse arquivo para ninguém.</li></ol>
        <div style="display:grid;grid-template-columns:auto 1fr;gap:6px 8px;align-items:center;font-size:13px">
          <span>google-services.json</span><input type="file" id="fbGs" accept=".json,application/json">
          <span>Chave da conta de serviço</span><input type="file" id="fbSa" accept=".json,application/json"></div>
        <div class="row" style="justify-content:flex-start;margin-top:8px"><button type="button" id="fbSalvar" class="primary">Configurar</button></div>`;
    }
    if (msg) h += `<div style="margin-top:6px">${msg}</div>`;
    fb.innerHTML = h;
    const ler = inp => new Promise((ok, no) => { const f = inp.files && inp.files[0]; if (!f) return no(new Error('Escolha os dois arquivos.')); if (f.size > 200000) return no(new Error('Arquivo grande demais.')); const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('Não consegui ler o arquivo.')); r.readAsText(f); });
    if ($('fbSalvar')) $('fbSalvar').onclick = async () => {
      try { const gs = await ler($('fbGs')), sa = await ler($('fbSa'));
        const r = await sysCall('celular_firebase_configurar', { google_services: gs, chave_servico: sa });
        desenhaFb(r.aviso ? `<span style="color:var(--sem-aviso,#fc6)">⚠ ${esc(r.aviso)}</span>` : `✅ Pronto. ${esc(r.proximo)}`);
      } catch (e) { desenhaFb(`<span style="color:var(--sem-erro,#f66)">✗ ${esc(e.message)}</span>`); }
    };
    if ($('fbTeste')) $('fbTeste').onclick = async () => {
      try { const r = await sysCall('celular_aviso_teste'); desenhaFb(`✅ Enviado às ${esc(r.hora)}. ${esc(r.dica)}`); } catch (e) { desenhaFb(`<span style="color:var(--sem-erro,#f66)">✗ ${esc(e.message)}</span>`); }
    };
    if ($('fbRemover')) $('fbRemover').onclick = async () => {
      if (!confirm('Remover o Firebase? Os avisos voltam a depender do Telegram.')) return;
      await sysCall('celular_firebase_remover'); desenhaFb();
    };
  }
  $('celFechar').onclick = () => modal.classList.remove('open');
  modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
  $('celParear').onclick = async () => {
    try { const st = await sysCall('sincronia_status');
      if (st.pareado && !confirm('Gerar um código novo? O celular pareado vai precisar digitar o novo código.')) return;
      const par = await sysCall('sincronia_parear'); await new Promise(r => setTimeout(r, 300)); abrir(par);
    } catch (e) { corpo.textContent = e.message; }
  };
  $('celDesligar').onclick = async () => {
    if (!confirm('Desparear o celular? Ele para de sincronizar até você gerar um código novo.')) return;
    try { await sysCall('sincronia_desligar'); abrir(); } catch (e) { corpo.textContent = e.message; }
  };

  // botão no Configurar, ao lado de "Segurança e perfil"
  const sec = $('cfgSecurity');
  if (sec) { const b = document.createElement('button'); b.type = 'button'; b.id = 'cfgCelular'; b.textContent = '📱 Celular'; b.onclick = () => abrir(); sec.after(b); }

  // a IA também pode abrir (sem falar o código em voz alta: ele só aparece na tela)
  TOOL_DECLS.push(
    { name: 'celular_sincronia', description: 'Abre a tela de sincronia com o app NOVA do celular (situação, endereço do PC, última sincronia). Com parear=true gera um código de pareamento novo, que aparece só na tela.',
      parameters: { type: 'OBJECT', properties: { parear: { type: 'BOOLEAN' } } } });
  LOCAL_TOOLS.celular_sincronia = async a => {
    if (a && a.parear) { const par = await sysCall('sincronia_parear'); abrir(par); return { codigo_na_tela: true, enderecos: par.ips.map(x => x.ip), porta: par.porta, dica: par.como }; }
    const st = await sysCall('sincronia_status'); abrir(); return { pareado: st.pareado, ligada: st.ligada, ultima: st.ultimo, enderecos: st.ips.map(x => x.ip) };
  };
  if (typeof ACTION_LABEL !== 'undefined') ACTION_LABEL.celular_sincronia = '📱 Sincronia com o celular';

  // atalho local
  const RE_CEL = /^(nova,? )?(parear|conectar|sincronizar|sincroniza|ligar) (o |com o |meu |a nova do )?(celular|telefone)$|^(abrir |abre )?(a )?(tela|sincronia) do celular$/;
  window.__novaCelularRE = RE_CEL;
  const H = (window.__novaCmdHandlers ||= {});
  H.celular_abrir = () => abrir();
  window.__novaCelular = { abrir };
  if (typeof processInput === 'function') {
    const orig = processInput;
    processInput = async function (txt, ...r) {
      const n = String(txt || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[!?.]+$/, '').trim();
      if (!window.NovaLocked && RE_CEL.test(n)) {
        addMsg(String(txt).trim(), 'user'); abrir();
        try { (window.announce || reply)('Abri a tela do celular: lá estão o endereço do PC e o código de pareamento.'); } catch (_) {}
        return;
      }
      return orig.call(this, txt, ...r);
    };
  }
})();
