/* NOVA — no chat dos agentes: escolher repositório/pasta, trazer issue e PUBLICAR quando você escreve "pode publicar".
   Back-end: src/chat-publicar.js. O agente nunca publica: a NOVA mostra a prévia, você confirma, ela publica e confere. */
(function () {
  if (typeof sysCall !== 'function') return;
  const D = document;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const sys = async (n, a) => { const r = await sysCall(n, a || {}); const x = r && r.result !== undefined ? r.result : r; if (x && x.error) throw new Error(x.error); return x || {}; };
  const css = D.createElement('style');
  css.textContent = `
  #chatPub{margin:auto;width:min(760px,94vw);max-height:88vh;border:1px solid #262c35;border-radius:14px;background:#0b0e12;color:#e3e7ec;padding:18px 20px;font:14px/1.5 Inter,system-ui,sans-serif;box-sizing:border-box}
  #chatPub::backdrop{background:rgba(0,0,0,.6)}
  #chatPub[open]{display:flex;flex-direction:column;gap:10px}
  #chatPub h3{margin:0;font-size:16px} #chatPub .muted{color:#8a94a0;font-size:12.5px}
  #chatPub button{font:inherit;color:inherit;background:#12161c;border:1px solid #262c35;border-radius:8px;padding:7px 12px;cursor:pointer}
  #chatPub button.prim{background:var(--id-destaque,#e9edf2);color:#0b0c0e;border-color:transparent;font-weight:600}
  #chatPub input,#chatPub select{font:inherit;color:inherit;background:#0c0f13;border:1px solid #262c35;border-radius:8px;padding:7px 9px;box-sizing:border-box}
  #chatPub .lst{overflow:auto;max-height:46vh;display:flex;flex-direction:column;gap:4px}
  #chatPub .it{padding:8px 10px;border-radius:8px;border:1px solid #1b2027;cursor:pointer} #chatPub .it:hover{border-color:var(--id-destaque,#7fd4ff)}
  #chatPub .box{border:1px solid #1d232b;border-radius:10px;padding:10px 12px;background:#080b0f}
  #chatPub .passo{font:12.5px ui-monospace,Consolas,monospace;color:#b8c6d2}`;
  D.head.append(css);
  const dlg = D.createElement('dialog'); dlg.id = 'chatPub'; D.body.append(dlg);
  const fechar = () => { try { dlg.close(); } catch (_) {} };

  /* ---------- escolher repositório ou pasta ---------- */
  function escolherRepo(sessao, lado) {
    return new Promise(resolve => {
      let feito = false; const fim = v => { if (feito) return; feito = true; fechar(); resolve(v); };
      dlg.innerHTML = `<h3>Onde o ${lado === 'codex' ? 'Codex' : 'Claude Code'} vai trabalhar?</h3>
        <div class="muted">Ele lê, edita e testa só dentro dessa pasta. Nada vai para o GitHub sem você escrever <b>pode publicar</b>.</div>
        <div class="box"><b>Uma pasta do PC</b><div style="display:flex;gap:8px;margin-top:6px"><input id="cpPasta" style="flex:1" placeholder="C:\\Users\\você\\Documents\\Projetos\\meu-projeto" value="${esc(sessao[lado].pasta || '')}"><button class="prim" id="cpUsar">Usar</button></div></div>
        <div class="box" style="display:flex;flex-direction:column;gap:6px"><b>Um repositório do seu GitHub</b><span class="muted">Se ainda não estiver no PC, a NOVA baixa para Documentos\\Projetos.</span>
          <input id="cpBusca" placeholder="Buscar repositório…"><div class="lst" id="cpLista"><div class="muted">Carregando…</div></div></div>
        <div style="display:flex;justify-content:flex-end"><button id="cpCancelar">Cancelar</button></div>`;
      dlg.showModal();
      dlg.querySelector('#cpCancelar').onclick = () => fim(null);
      dlg.querySelector('#cpUsar').onclick = () => { const v = dlg.querySelector('#cpPasta').value.trim(); if (v) fim(v); };
      dlg.oncancel = e => { e.preventDefault(); fim(null); };
      const lista = async () => {
        const box = dlg.querySelector('#cpLista'); if (!box) return;
        try { const r = await sys('repo_listar_github', { busca: dlg.querySelector('#cpBusca').value });
          box.innerHTML = r.repos.map(x => `<div class="it" data-repo="${esc(x.repo)}"><b>${esc(x.repo)}</b> ${x.privado ? '<span class="muted">· privado</span>' : ''}<div class="muted">${esc(x.descricao || '')}</div></div>`).join('') || '<div class="muted">Nenhum repositório.</div>';
          box.querySelectorAll('[data-repo]').forEach(el => el.onclick = async () => {
            el.innerHTML = `<b>${esc(el.dataset.repo)}</b> <span class="muted">· preparando a pasta…</span>`;
            try { const p = await sys('repo_preparar', { repo: el.dataset.repo }); fim(p.pasta); } catch (e) { el.innerHTML = `<b>${esc(el.dataset.repo)}</b><div style="color:#ffb3a8">${esc(e.message)}</div>`; }
          });
        } catch (e) { box.innerHTML = `<div style="color:#ffb3a8">${esc(e.message)}</div>`; }
      };
      let t = 0; dlg.querySelector('#cpBusca').oninput = () => { clearTimeout(t); t = setTimeout(lista, 300); };
      lista();
    });
  }

  /* ---------- issue do GitHub como contexto ---------- */
  async function issue(sessao, lado) {
    const pasta = sessao[lado].pasta; if (!pasta) throw new Error('Escolha a pasta do projeto primeiro.');
    const n = prompt('Número da issue no GitHub (ex.: 12):'); if (!n) return null;
    const r = await sys('repo_issue', { pasta, numero: n });
    return `Resolva esta issue do repositório ${r.repo}:\n\n${r.contexto}`;
  }

  /* ---------- "pode publicar" ---------- */
  async function pedir(sessao, lado) {
    const l = sessao[lado] || {};
    if (l.modo !== 'pasta' || !l.pasta) { alert('Publicar vale para conversas em que o agente trabalha numa pasta de projeto (modo 📁).'); return; }
    dlg.innerHTML = '<h3>Preparando a prévia…</h3>'; dlg.showModal(); dlg.oncancel = null;
    let rc, pv;
    try { rc = await sys('publicar_receita', { pasta: l.pasta }); } catch (e) { dlg.innerHTML = `<h3>Não dá para publicar</h3><div style="color:#ffb3a8">${esc(e.message)}</div><div style="text-align:right"><button id="cpOk">Fechar</button></div>`; dlg.querySelector('#cpOk').onclick = fechar; return; }
    const receitaHtml = r => `<div class="box"><b>Receita deste projeto</b> ${rc.salva ? '' : '<span class="muted">· sugerida, confira</span>'}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;align-items:center">
        <select id="cpTipo"><option value="enviar"${r.tipo === 'enviar' ? ' selected' : ''}>só enviar o código</option><option value="versao"${r.tipo === 'versao' ? ' selected' : ''}>nova versão (package.json)</option></select>
        <select id="cpAum"><option value="patch"${r.aumento === 'patch' ? ' selected' : ''}>correção (x.y.Z)</option><option value="minor"${r.aumento === 'minor' ? ' selected' : ''}>novidade (x.Y.0)</option><option value="major"${r.aumento === 'major' ? ' selected' : ''}>grande (X.0.0)</option></select>
        <select id="cpWf"><option value="">sem workflow</option>${rc.workflows.map(w => `<option${w === r.workflow ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select>
        <button id="cpSalvarR">Salvar receita</button></div>${r.motivo ? `<div class="muted">${esc(r.motivo)}</div>` : ''}</div>`;
    const mostrar = async () => {
      try { pv = await sys('publicar_previa', { pasta: l.pasta }); } catch (e) { dlg.innerHTML = `<h3>Não dá para publicar</h3><div style="color:#ffb3a8">${esc(e.message)}</div><div style="text-align:right"><button id="cpOk">Fechar</button></div>`; dlg.querySelector('#cpOk').onclick = fechar; return; }
      dlg.innerHTML = `<h3>Publicar ${esc(pv.repo)}</h3><div class="muted">Ramo ${esc(pv.ramo)} · quem publica é a NOVA, com o seu login do GitHub, sem forçar nada.</div>
        ${receitaHtml(pv.receita)}
        <div class="box">${pv.versao ? `<div>Versão: <b>${esc(pv.versao.atual)} → ${esc(pv.versao.nova)}</b></div>` : ''}
          <div>${pv.total_arquivos} arquivo(s) alterado(s)${pv.commits_a_frente ? ` · ${pv.commits_a_frente} commit(s) ainda não enviados` : ''}</div>
          ${pv.arquivos.length ? `<div class="passo" style="max-height:22vh;overflow:auto;margin-top:6px">${pv.arquivos.map(f => esc(f)).join('<br>')}</div>` : ''}
          ${pv.segredos_ficam_fora.length ? `<div style="color:#ffcf8a;margin-top:6px">Ficam fora (segredos): ${pv.segredos_ficam_fora.map(esc).join(', ')}</div>` : ''}
          ${pv.receita.workflow ? `<div class="muted" style="margin-top:6px">Depois de enviar: roda o ${esc(pv.receita.workflow)}, espera terminar e confere a versão publicada.</div>` : ''}
          <div class="muted">Antes de tudo, a NOVA roda os testes do projeto; se falharem, nada é publicado.</div></div>
        ${pv.aviso ? `<div style="color:#ffcf8a">${esc(pv.aviso)}</div>` : ''}
        <input id="cpMsg" placeholder="Mensagem do commit" value="${esc(pv.versao ? 'Versão ' + pv.versao.nova : 'Atualização')}">
        <div style="display:flex;gap:8px;justify-content:flex-end"><button id="cpCancelar">Cancelar</button><button class="prim" id="cpPublicar"${pv.token ? '' : ' disabled'}>Publicar</button></div>`;
      dlg.querySelector('#cpCancelar').onclick = fechar;
      dlg.querySelector('#cpSalvarR').onclick = async () => { try { await sys('publicar_receita_salvar', { pasta: l.pasta, tipo: dlg.querySelector('#cpTipo').value, aumento: dlg.querySelector('#cpAum').value, workflow: dlg.querySelector('#cpWf').value }); rc = await sys('publicar_receita', { pasta: l.pasta }); mostrar(); } catch (e) { alert(e.message); } };
      const bp = dlg.querySelector('#cpPublicar'); if (pv.token) bp.focus();
      bp.onclick = async () => {
        try { await sys('publicar_executar', { pasta: l.pasta, token: pv.token, mensagem: dlg.querySelector('#cpMsg').value }); } catch (e) { alert(e.message); return; }
        acompanhar(l.pasta, pv.repo);
      };
    };
    mostrar();
  }
  async function acompanhar(pasta, repo) {
    dlg.innerHTML = `<h3>Publicando ${esc(repo)}…</h3><div class="box" id="cpPassos"></div><div style="text-align:right"><button id="cpFechar">Fechar (continua em segundo plano)</button></div>`;
    dlg.querySelector('#cpFechar').onclick = fechar;
    for (;;) {
      let e; try { e = await sys('publicar_estado', { pasta }); } catch (_) { break; }
      const box = dlg.querySelector('#cpPassos'); if (box) box.innerHTML = e.passos.map(p => `<div class="passo">${new Date(p.t).toLocaleTimeString('pt-BR')}  ${esc(p.texto)}</div>`).join('');
      if (e.status !== 'rodando') {
        const h = dlg.querySelector('h3'); if (h) h.textContent = e.status === 'concluido' ? `Publicado${e.versao ? ' · v' + e.versao : ''}` : 'A publicação parou';
        try { (window.announce || reply)(e.status === 'concluido' ? `Publiquei${e.versao ? ' a versão ' + e.versao : ''} no GitHub.` : 'A publicação parou: ' + String(e.erro || '').slice(0, 140)); } catch (_) {}
        break;
      }
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  window.__novaChatPublicar = { pedir, escolherRepo, issue };
})();
