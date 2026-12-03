/* NOVA — CENTRAL DE CONTROLE. Sala de comando das IAs: o núcleo da NOVA no centro, os provedores em volta, as tarefas
   circulando de verdade. Servidor: src/ai-activity.js (camada única de eventos). Regras:
   - só mostra o que aconteceu: nada de progresso inventado, nada de "ativo" só porque está configurado;
   - especialistas são perfis que usam as mesmas IAs (o provedor real aparece na execução);
   - os botões só existem quando a execução tem o controle de verdade, e o servidor confere de novo;
   - fechada, não anima nada; aberta, pausa o núcleo da tela principal; dá para reduzir/desligar as animações.
   Também instrumenta a conversa (processInput/executeTool/askConfirm): só ENVIA eventos, não muda o que elas fazem. */
(function () {
  if (typeof sysCall !== 'function' || typeof processInput !== 'function') return;
  const _sys = sysCall;
  const sys = async (n, a) => { const r = await _sys(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = id => document.getElementById(id);
  const hm = q => { if (!q) return '—'; const d = new Date(q); return isNaN(d) ? '—' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
  const hms = q => { const d = new Date(q); return isNaN(d) ? '' : d.toLocaleTimeString('pt-BR'); };
  const dataHora = q => { if (!q) return '—'; const d = new Date(q); return isNaN(d) ? '—' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const dur = ms => { ms = Math.max(0, ms | 0); const s = Math.floor(ms / 1000); if (s < 60) return s + ' s'; const m = Math.floor(s / 60); if (m < 60) return m + ' min ' + (s % 60 ? (s % 60) + ' s' : ''); return Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const fala = t => { try { (window.announce || reply)(t); } catch (_) {} };

  /* =====================================================================
     1) TELEMETRIA DA CONVERSA — só envia eventos (não muda a conversa)
     ===================================================================== */
  const pilha = [];
  const atual = () => pilha[pilha.length - 1] || null;
  window.__novaExecAtual = atual;
  let fila = Promise.resolve();
  const enviar = (tipo, dados) => { fila = fila.then(() => _sys('central_evento', { tipo, ...dados, uid: tipo + ':' + (dados.id || '') + ':' + Math.random().toString(36).slice(2, 8) })).catch(() => {}); cutucar(); return fila; };
  // toda chamada feita durante uma conversa leva a identificação dela (o servidor só usa para atribuir as chamadas às IAs)
  sysCall = function (name, args, ...r) {
    const ex = atual();
    if (ex && !/^central_/.test(name) && (args == null || (typeof args === 'object' && !Array.isArray(args) && Object.getPrototypeOf(args) === Object.prototype))) args = { ...(args || {}), __exec: ex };
    return _sys.call(this, name, args, ...r);
  };
  const origemAtual = () => { const m = window.__novaModo || 'central'; return ['central', 'trabalho', 'estudo', 'pesquisa', 'autopilot', 'criativo'].includes(m) ? m : 'central'; };
  const projetoAtual = () => { try { const p = typeof cfg !== 'undefined' && cfg.projetoAtual; return p ? String(p.nome || p.name || p).split(/[\\/]/).pop().slice(0, 80) : undefined; } catch (_) { return undefined; } };
  const ultimaResposta = antes => { try { const l = history.slice(antes).filter(m => m.role === 'model'); const u = l[l.length - 1]; return u ? (u.parts || []).map(p => p.text || '').join(' ').trim().slice(0, 400) : ''; } catch (_) { return ''; } };
  const _pi = processInput;
  processInput = async function (raw, ...rest) {
    const txt = String(raw == null ? '' : raw).trim();
    if (!txt || window.NovaLocked) return _pi.call(this, raw, ...rest);
    if (/^(nova,? )?(abre|abrir|abra|mostra|mostrar|ver)( a)? central de controle[.!]?$/i.test(txt.normalize('NFD').replace(/[̀-ͯ]/g, ''))) { try { addMsg(txt, 'user'); } catch (_) {} abrir(); return; }
    const ag = window.__agenteAtivo;
    if (ag && ag.run) { pilha.push(ag.run); try { return await _pi.call(this, raw, ...rest); } finally { const i = pilha.lastIndexOf(ag.run); if (i >= 0) pilha.splice(i, 1); } }
    const id = 'C' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const pai = atual();
    const curto = txt.split('\n')[0];
    await enviar('task_started', { id, titulo: window.__mostrarComo ? String(window.__mostrarComo).replace(/^\W+/, '') + ': ' + curto : curto, objetivo: txt.slice(0, 400), origem: origemAtual(), projeto: projetoAtual(), descricao: curto, pai: pai || undefined });
    pilha.push(id);
    const antes = typeof history !== 'undefined' ? history.length : 0;
    try { const r = await _pi.call(this, raw, ...rest); enviar('task_completed', { id, resultado: ultimaResposta(antes) }); return r; }
    catch (e) { enviar('task_failed', { id, erro: e && e.message }); throw e; }
    finally { const i = pilha.lastIndexOf(id); if (i >= 0) pilha.splice(i, 1); }
  };
  const RUIDO = /^(ui_|hud_|entalhe_|central_|robo_estado|eventos$)/;
  if (typeof executeTool === 'function') {
    const _ex = executeTool;
    executeTool = async function (name, args) {
      const id = atual();
      if (!id || RUIDO.test(String(name))) return _ex.apply(this, arguments);
      const rot = (typeof ACTION_LABEL !== 'undefined' && ACTION_LABEL[name]) || name, t0 = performance.now();
      enviar('tool_started', { id, ferramenta: name, descricao: rot });
      let ok = true;
      try { const r = await _ex.apply(this, arguments); if (r && (r.erro || r.error)) ok = false; return r; }
      catch (e) { ok = false; throw e; }
      finally { enviar('tool_completed', { id, ferramenta: name, ms: Math.round(performance.now() - t0), ok, descricao: rot + (ok ? ' — feito' : ' — falhou') }); }
    };
  }
  if (typeof askConfirm === 'function') {
    const _ac = askConfirm;
    askConfirm = function (text) {
      const id = atual();
      if (id) enviar('waiting_approval', { id, descricao: 'Aguardando sua aprovação: ' + String(text || '').split('\n')[0].slice(0, 140) });
      const p = _ac.apply(this, arguments);
      if (id && p && p.then) p.then(ok => enviar('task_resumed', { id, descricao: ok ? 'Você aprovou' : 'Você recusou' }), () => {});
      return p;
    };
  }

  /* =====================================================================
     2) INTERFACE
     ===================================================================== */
  const CORES_EST = { executando: 'var(--id-destaque)', aguardando: 'var(--sem-aviso)', pausada: 'var(--sem-aviso)', concluida: 'var(--sem-sucesso)', erro: 'var(--sem-erro)', cancelada: 'var(--sem-neutro)', interrompida: 'var(--sem-neutro)' };
  const ROT_EST = { executando: 'EXECUTANDO', aguardando: 'AGUARDANDO', pausada: 'PAUSADA', concluida: 'CONCLUÍDA', erro: 'ERRO', cancelada: 'CANCELADA', interrompida: 'INTERROMPIDA' };
  const COR_PROV_EST = { disponivel: 'var(--sem-sucesso)', processando: 'var(--id-destaque)', aguardando: 'var(--sem-aviso)', concluido: 'var(--sem-sucesso)', erro: 'var(--sem-erro)', limite: 'var(--sem-aviso)', desativado: 'var(--sem-neutro)', nao_configurado: 'var(--sem-neutro)', desconhecido: 'var(--sem-info)', manual: 'var(--sem-info)' };
  const ICONE_EV = { task_started: '▶', task_progress: '•', provider_selected: '⇢', tool_started: '🔧', tool_completed: '✓', waiting_approval: '⏳', task_completed: '✔', task_failed: '✕', task_cancelled: '■', task_paused: '⏸', task_resumed: '▶' };
  const ETAPA_EST = { concluida: ['✔', 'var(--sem-sucesso)', 'concluída'], executando: ['◉', 'var(--id-destaque)', 'executando'], aguardando_voce: ['⏳', 'var(--sem-aviso)', 'aguardando você'], em_analise: ['◉', 'var(--id-destaque)', 'em análise'],
    necessaria: ['!', 'var(--sem-aviso)', 'necessária'], pendente: ['○', 'var(--sem-neutro)', 'pendente'], nao_feita: ['–', 'var(--sem-neutro)', 'não feita'], nao_necessaria: ['–', 'var(--sem-neutro)', 'não foi necessária'], erro: ['✕', 'var(--sem-erro)', 'erro'], cancelada: ['■', 'var(--sem-neutro)', 'cancelada'] };
  const RESP = { chatgpt: 'ChatGPT (manual, por você)', claude: 'Claude Code', codex: 'Codex (automático, sua conta)', nova: 'NOVA' };

  const css = document.createElement('style');
  css.textContent = `
  #ctl{position:fixed;inset:0;z-index:95;display:none;color:#e6eefb;font-family:Inter,system-ui,sans-serif;
    background:radial-gradient(ellipse 70% 60% at 42% 42%,rgba(var(--id-rgb),.10),transparent 60%),radial-gradient(ellipse at 50% 40%,#0a1424,#03060d 75%);
    grid-template-rows:auto minmax(0,1fr) minmax(170px,30vh);gap:10px;padding:12px 14px;overflow:hidden}
  #ctl.on{display:grid;animation:ctlEntra .5s ease}
  @keyframes ctlEntra{from{opacity:0;transform:scale(1.015)}to{opacity:1;transform:none}}
  #ctl ::-webkit-scrollbar{width:6px;height:6px} #ctl ::-webkit-scrollbar-thumb{background:rgba(var(--id-rgb),.3);border-radius:6px}
  .ctl-vidro{background:linear-gradient(160deg,rgba(255,255,255,.045),rgba(255,255,255,.012));border:1px solid rgba(var(--id-clara-rgb),.16);border-radius:14px;backdrop-filter:blur(10px);box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 10px 30px rgba(0,0,0,.35)}
  .ctl-top{display:flex;align-items:center;gap:14px;padding:9px 14px;flex-wrap:wrap}
  .ctl-marca{display:flex;align-items:center;gap:10px;min-width:220px}
  .ctl-logo{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-size:17px;color:var(--id-destaque);border:1px solid var(--id-borda);box-shadow:0 0 18px rgba(var(--id-rgb),.35),inset 0 0 12px rgba(var(--id-rgb),.25)}
  .ctl-marca b{font-family:Orbitron,Inter;letter-spacing:.24em;font-size:13px;color:var(--id-destaque);display:block}
  .ctl-marca small{font-size:10.5px;letter-spacing:.18em;opacity:.75;display:flex;align-items:center;gap:6px}
  .ctl-marca small i{width:7px;height:7px;border-radius:50%;background:var(--sem-neutro);display:inline-block}
  .ctl-marca small i.op{background:var(--id-destaque);box-shadow:0 0 8px var(--id-destaque);animation:ctlPisca 1.4s infinite} .ctl-marca small i.ag{background:var(--sem-aviso)}
  @keyframes ctlPisca{50%{opacity:.35}}
  .ctl-kpis{display:flex;gap:6px;flex:1;flex-wrap:wrap;min-width:0}
  .ctl-kpi{padding:5px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.07);background:rgba(0,0,0,.25);min-width:74px;cursor:default}
  .ctl-kpi b{display:block;font-family:Orbitron,Inter;font-size:17px;line-height:1.1;transition:color .4s}
  .ctl-kpi small{font-size:9.5px;letter-spacing:.12em;opacity:.6;text-transform:uppercase}
  .ctl-kpi.muda b{animation:ctlKpi .7s ease} @keyframes ctlKpi{40%{transform:scale(1.18);color:var(--id-brilho)}}
  .ctl-acoes{display:flex;align-items:center;gap:7px}
  .ctl-acoes select,.ctl-filtros select,.ctl-filtros input,.ctl-apelido input{background:rgba(0,0,0,.35);color:inherit;border:1px solid rgba(var(--id-clara-rgb),.22);border-radius:8px;padding:5px 8px;font-size:12px}
  #ctl button.cb{background:rgba(var(--id-rgb),.08);color:inherit;border:1px solid rgba(var(--id-clara-rgb),.25);border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer;transition:background .2s,border-color .2s}
  #ctl button.cb:hover{background:rgba(var(--id-rgb),.2);border-color:var(--id-destaque)} #ctl button.cb.perigo{border-color:rgba(255,77,109,.45)} #ctl button.cb.perigo:hover{background:rgba(255,77,109,.18)}
  #ctl button.cb:disabled{opacity:.4;cursor:not-allowed}
  .ctl-relogio{font-family:Orbitron,Inter;font-size:13px;letter-spacing:.12em;color:var(--id-destaque);min-width:74px;text-align:center}
  .ctl-meio{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,360px);gap:10px;min-height:0}
  .ctl-palco{position:relative;min-height:0;overflow:hidden}
  .ctl-palco canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
  #ctlRot{position:absolute;inset:0;pointer-events:none}
  .ctl-no{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:auto;cursor:pointer;text-align:center;width:150px;transition:opacity .6s,filter .3s}
  .ctl-no:hover{filter:brightness(1.25)}
  .ctl-orbe{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;position:relative;font-family:Orbitron,Inter;font-weight:700;font-size:15px;color:var(--c);
    background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.18),rgba(0,0,0,.55) 70%);border:1.5px solid var(--c);box-shadow:0 0 14px color-mix(in srgb,var(--c) 45%,transparent),inset 0 0 14px color-mix(in srgb,var(--c) 35%,transparent)}
  .ctl-no.off .ctl-orbe{filter:grayscale(.85);opacity:.5;box-shadow:none}
  .ctl-led{position:absolute;right:-1px;top:2px;width:11px;height:11px;border-radius:50%;border:2px solid #050a14;background:var(--e)}
  .ctl-no.proc .ctl-led{animation:ctlPisca .9s infinite}
  .ctl-no b{font-size:12.5px;letter-spacing:.06em;display:block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ctl-no small{font-size:10px;opacity:.65;display:block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ctl-no em{font-style:normal;font-size:9.5px;letter-spacing:.12em;color:var(--e);display:block;margin-top:1px}
  .ctl-chip-proj{position:absolute;transform:translate(-50%,0);font-size:10.5px;padding:3px 8px;border-radius:999px;border:1px solid rgba(217,119,87,.5);background:rgba(20,10,6,.7);white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
  .ctl-nucleo{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;cursor:pointer;border-radius:50%}
  .ctl-nucleo-rot{position:absolute;transform:translate(-50%,0);text-align:center;pointer-events:none;width:280px}
  .ctl-nucleo-rot b{font-family:Orbitron,Inter;letter-spacing:.42em;font-size:14px;color:var(--id-brilho);text-shadow:0 0 14px rgba(var(--id-rgb),.7)}
  .ctl-nucleo-rot small{display:block;font-size:10px;letter-spacing:.22em;opacity:.75;margin-top:3px}
  .ctl-esp-tag{position:absolute;transform:translate(-50%,-100%);font-size:10.5px;padding:3px 9px;border-radius:999px;border:1px dashed rgba(var(--id-clara-rgb),.5);background:rgba(0,0,0,.55);white-space:nowrap}
  .ctl-trilha{position:absolute;left:12px;right:12px;bottom:10px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px;pointer-events:auto}
  .ctl-trilha .t0{font-size:9.5px;letter-spacing:.2em;opacity:.6;margin-right:4px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ctl-trilha span.p{padding:3px 9px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(0,0,0,.45);white-space:nowrap}
  .ctl-trilha span.p.ag{border-color:var(--id-destaque);color:var(--id-destaque);box-shadow:0 0 10px rgba(var(--id-rgb),.4);animation:ctlPisca 1.6s infinite}
  .ctl-trilha span.p.fim-ok{border-color:var(--sem-sucesso);color:var(--sem-sucesso)} .ctl-trilha span.p.fim-er{border-color:var(--sem-erro);color:var(--sem-erro)}
  .ctl-trilha i{opacity:.45;font-style:normal}
  .ctl-dica{position:absolute;top:10px;left:14px;font-size:10px;letter-spacing:.16em;opacity:.45;pointer-events:none}
  .ctl-lado{display:flex;flex-direction:column;min-height:0;overflow:hidden}
  .ctl-abas{display:flex;gap:2px;padding:6px 6px 0;border-bottom:1px solid rgba(255,255,255,.06)}
  .ctl-abas button{background:none;border:none;color:inherit;opacity:.55;font-size:11.5px;letter-spacing:.1em;padding:7px 10px;border-bottom:2px solid transparent;cursor:pointer;text-transform:uppercase}
  .ctl-abas button.on{opacity:1;border-bottom-color:var(--id-destaque);color:var(--id-destaque)}
  .ctl-abas button sup{font-size:9px;margin-left:3px;color:var(--id-destaque)}
  .ctl-lista{overflow:auto;padding:8px;display:grid;grid-template-columns:minmax(0,1fr);gap:7px;align-content:start;flex:1}
  .ctl-card{border:1px solid rgba(255,255,255,.07);border-left:3px solid var(--k,rgba(255,255,255,.2));border-radius:10px;padding:8px 10px;background:rgba(0,0,0,.25);cursor:pointer;transition:background .2s,transform .2s;display:grid;gap:3px;animation:ctlCard .35s ease}
  .ctl-card:hover{background:rgba(var(--id-rgb),.08);transform:translateX(-2px)} @keyframes ctlCard{from{opacity:0;transform:translateY(4px)}}
  .ctl-card .l1{display:flex;justify-content:space-between;gap:8px;align-items:center}
  .ctl-card,.ctl-card>*{min-width:0} .ctl-card .tt{min-width:0;font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ctl-card .sub{font-size:10.5px;opacity:.65;line-height:1.45}
  .ctl-badge{font-size:9px;letter-spacing:.12em;padding:2px 7px;border-radius:999px;border:1px solid currentColor;white-space:nowrap;flex:none}
  .ctl-pchip{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--c) 16%,transparent);border:1px solid color-mix(in srgb,var(--c) 45%,transparent);white-space:nowrap}
  .ctl-barra{height:4px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden} .ctl-barra i{display:block;height:100%;background:var(--id-progresso);transition:width .6s}
  .ctl-secao{font-size:9.5px;letter-spacing:.2em;opacity:.5;margin:6px 2px 0;text-transform:uppercase}
  .ctl-vazio{font-size:12px;opacity:.55;padding:10px 4px;line-height:1.5}
  .ctl-baixo{display:flex;flex-direction:column;min-height:0;overflow:hidden}
  .ctl-baixo-corpo{overflow:auto;padding:8px 10px;flex:1;min-height:0}
  .ctl-feed{display:grid;gap:1px;font-size:12px}
  .ctl-ev{display:grid;grid-template-columns:62px 18px auto 1fr auto;gap:8px;align-items:center;padding:4px 6px;border-radius:6px;cursor:pointer}
  .ctl-ev:hover{background:rgba(255,255,255,.04)} .ctl-ev.novo{animation:ctlNovo 1.6s ease} @keyframes ctlNovo{from{background:rgba(var(--id-rgb),.22)}}
  .ctl-ev .h{font-family:Orbitron,Inter;font-size:10px;opacity:.5} .ctl-ev .d{overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .ctl-ev .o{font-size:9.5px;opacity:.5;letter-spacing:.1em;text-transform:uppercase}
  .ctl-ev.er .i,.ctl-ev.er .d{color:var(--sem-erro)} .ctl-ev.ok .i{color:var(--sem-sucesso)} .ctl-ev.ap .i,.ctl-ev.ap .d{color:var(--sem-aviso)}
  .ctl-filtros{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
  .ctl-tab{width:100%;border-collapse:collapse;font-size:12px} .ctl-tab th{text-align:left;font-size:9.5px;letter-spacing:.14em;opacity:.55;font-weight:500;padding:4px 6px;text-transform:uppercase}
  .ctl-tab td{padding:5px 6px;border-top:1px solid rgba(255,255,255,.05)} .ctl-tab tr.cl{cursor:pointer} .ctl-tab tr.cl:hover td{background:rgba(255,255,255,.03)}
  .ctl-graficos{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px}
  .ctl-graf{border:1px solid rgba(255,255,255,.06);border-radius:10px;padding:8px 10px;background:rgba(0,0,0,.2)}
  .ctl-graf h5{margin:0 0 6px;font-size:10px;letter-spacing:.18em;opacity:.7;font-weight:500}
  .ctl-graf svg rect.b{transition:opacity .2s} .ctl-graf svg g.col:hover rect.b{opacity:.75} .ctl-graf svg text{fill:#cfd8e6;font-size:10px}
  .ctl-det{position:absolute;top:12px;right:12px;bottom:12px;width:min(460px,94vw);transform:translateX(110%);transition:transform .35s cubic-bezier(.2,.8,.2,1);z-index:3;display:flex;flex-direction:column;overflow:hidden}
  .ctl-det.on{transform:none} .ctl-det-x{position:absolute;top:10px;right:10px;z-index:2}
  .ctl-det-c{overflow:auto;padding:16px 16px 20px;display:grid;gap:12px;align-content:start}
  .ctl-det h3{margin:0;font-size:15px;padding-right:36px;line-height:1.35} .ctl-det h4{margin:4px 0 0;font-size:10px;letter-spacing:.2em;opacity:.6;font-weight:500;text-transform:uppercase}
  .ctl-grade{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:12px} .ctl-grade span:nth-child(odd){opacity:.55}
  .ctl-tl{display:grid;gap:0;border-left:1px solid rgba(var(--id-clara-rgb),.25);margin-left:5px;padding-left:12px;font-size:12px}
  .ctl-tl div{position:relative;padding:3px 0} .ctl-tl div::before{content:'';position:absolute;left:-16px;top:9px;width:7px;height:7px;border-radius:50%;background:var(--k,var(--id-destaque))}
  .ctl-tl small{font-family:Orbitron,Inter;font-size:9.5px;opacity:.5;margin-right:6px}
  .ctl-nota{font-size:11.5px;opacity:.7;line-height:1.5;border-left:2px solid rgba(var(--id-clara-rgb),.3);padding-left:8px}
  .ctl-linha{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .ctl-pipe{display:grid;gap:8px}
  .ctl-etp{display:grid;grid-template-columns:28px 1fr;gap:8px;align-items:start}
  .ctl-etp .ic{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;border:1.5px solid var(--k);color:var(--k);font-size:12px}
  .ctl-etp.at .ic{box-shadow:0 0 12px var(--k);animation:ctlPisca 1.6s infinite}
  .ctl-mini-etps{display:flex;gap:3px;margin-top:3px} .ctl-mini-etps i{flex:1;height:4px;border-radius:3px;background:var(--k)}
  .ctl-conf{position:absolute;inset:0;background:rgba(0,0,0,.55);display:grid;place-items:center;z-index:5}
  .ctl-conf>div{max-width:420px;padding:18px;display:grid;gap:12px}
  .ctl-sug{padding:7px 10px;border-radius:8px;border-left:3px solid var(--k);background:rgba(0,0,0,.25);font-size:12px;line-height:1.5}
  .ctl-apelido{display:flex;gap:6px} .ctl-apelido input{flex:1}
  #ctl.exp{padding:0;gap:0;grid-template-rows:auto minmax(0,1fr) minmax(150px,26vh)} #ctl.exp .ctl-vidro{border-radius:0}
  @media (max-width:1000px){ #ctl{grid-template-rows:auto auto auto;align-content:start;overflow:auto} .ctl-kpis{order:3;flex-basis:100%} .ctl-kpi{flex:1;min-width:80px} .ctl-meio{grid-template-columns:1fr;min-height:auto} .ctl-palco{height:58vh;min-height:420px} .ctl-lado{max-height:50vh;min-height:260px} .ctl-baixo{min-height:320px} }
  #ctl.anim-desligadas *{animation:none!important;transition:none!important}`;
  document.head.append(css);

  const raiz = document.createElement('div'); raiz.id = 'ctl';
  raiz.innerHTML = `
    <div class="ctl-top ctl-vidro">
      <div class="ctl-marca"><span class="ctl-logo">◈</span><div><b>CENTRAL DE CONTROLE</b><small><i id="ctlLed"></i><span id="ctlGeral">conectando…</span></small></div></div>
      <div class="ctl-kpis" id="ctlKpis"></div>
      <div class="ctl-acoes">
        <select id="ctlPer" title="Período das estatísticas"><option value="hoje">Hoje</option><option value="24h">Últimas 24 h</option><option value="7d">Últimos 7 dias</option><option value="30d">Últimos 30 dias</option></select>
        <span class="ctl-relogio" id="ctlRel"></span>
        <button class="cb" id="ctlAnim" title="Animações: normal / reduzidas / desligadas">✦ normal</button>
        <button class="cb" id="ctlExp" title="Tela expandida (monitoramento)">⛶</button>
        <button class="cb" id="ctlX" title="Fechar (Esc)">✕</button>
      </div>
    </div>
    <div class="ctl-meio">
      <div class="ctl-palco ctl-vidro" id="ctlPalco"><canvas id="ctlCv"></canvas><div id="ctlRot"></div><div class="ctl-dica">CLIQUE NO NÚCLEO OU NUM AGENTE</div><div class="ctl-trilha" id="ctlTrilha"></div></div>
      <aside class="ctl-lado ctl-vidro"><nav class="ctl-abas" id="ctlAbasL"><button data-a="exec" class="on">Execuções<sup id="ctlNA"></sup></button><button data-a="esp">Especialistas</button><button data-a="mis">Missões<sup id="ctlNM"></sup></button></nav><div class="ctl-lista" id="ctlLado"></div></aside>
    </div>
    <div class="ctl-baixo ctl-vidro"><nav class="ctl-abas" id="ctlAbasB"><button data-a="feed" class="on">Feed ao vivo</button><button data-a="hist">Histórico</button><button data-a="stats">Estatísticas</button><button data-a="intel">Inteligência</button></nav><div class="ctl-baixo-corpo" id="ctlBaixo"></div></div>
    <div class="ctl-det ctl-vidro" id="ctlDet"><button class="cb ctl-det-x" id="ctlDetX">✕</button><div class="ctl-det-c" id="ctlDetC"></div></div>`;
  document.body.append(raiz);

  /* ---------------- estado da tela ---------------- */
  const S = { aberto: false, est: null, seq: 0, boot: null, feed: [], emVoo: {}, claude: [], abaL: 'exec', abaB: 'feed', periodo: 'hoje', sel: null, det: null, anim: 'normal', apelidos: {}, abertoEm: 0, novos: new Set() };
  const nomeP = id => { const p = (S.est && S.est.provedores || []).find(x => x.id === id); const real = p ? p.nome : ({ groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', claude: 'Claude Code', chatgpt: 'ChatGPT', codex: 'Codex' }[id] || id); const a = S.apelidos[id]; return a ? a : real; };
  const realP = id => ({ groq: 'Groq', gemini: 'Gemini', openrouter: 'OpenRouter', claude: 'Claude Code', chatgpt: 'ChatGPT', codex: 'Codex' }[id] || id);
  const corP = id => ({ groq: '#F55036', gemini: '#4C8DF6', openrouter: '#9B8CFF', claude: '#D97757', chatgpt: '#10A37F', codex: '#C9D1E0' }[id] || '#9aa7b8');
  const pchip = id => id ? `<span class="ctl-pchip" style="--c:${corP(id)}" title="${esc(realP(id))}">${esc(nomeP(id))}${S.apelidos[id] ? ` <small style="opacity:.6">${esc(realP(id))}</small>` : ''}</span>` : '<span class="ctl-pchip" style="--c:#9aa7b8">sem IA</span>';
  const nomeEsp = e => (e && S.apelidos['esp:' + e.arquivo]) || (e && e.nome) || '';

  /* ---------------- confirmação dentro da Central ---------------- */
  function confirmar(texto, botao = 'Confirmar', perigo = true) {
    return new Promise(res => {
      const c = document.createElement('div'); c.className = 'ctl-conf';
      c.innerHTML = `<div class="ctl-vidro"><div style="font-size:13.5px;line-height:1.5;white-space:pre-line">${esc(texto)}</div><div class="ctl-linha" style="justify-content:flex-end"><button class="cb" data-r="0">Voltar</button><button class="cb ${perigo ? 'perigo' : ''}" data-r="1">${esc(botao)}</button></div></div>`;
      c.onclick = e => { const b = e.target.closest('[data-r]'); if (!b && e.target !== c) return; c.remove(); res(b ? b.dataset.r === '1' : false); };
      raiz.append(c);
    });
  }
  function aviso(t, erro) { const c = document.createElement('div'); c.className = 'ctl-vidro'; c.style.cssText = `position:absolute;left:50%;top:70px;transform:translateX(-50%);padding:9px 14px;font-size:12.5px;z-index:6;border-color:${erro ? 'var(--sem-erro)' : 'var(--id-borda)'}`; c.textContent = t; raiz.append(c); setTimeout(() => c.remove(), 4200); }
  async function acao(id, a, extra = {}, rotulo) {
    try { const r = await sys('central_acao', { id, acao: a, ...extra }); aviso(rotulo || 'Feito.'); cutucar(); setTimeout(carregar, 600); return r; }
    catch (e) { aviso(e.message, true); }
  }

  /* ---------------- dados ---------------- */
  let pollT = null, cheioT = null, cutT = null, carregando = false;
  async function carregar() {
    if (carregando) return; carregando = true;
    try {
      const r = await sys('central_estado', { periodo: S.periodo, eventos: 80 });
      S.est = r; S.seq = r.seq; S.boot = r.boot; S.apelidos = r.apelidos || {};
      if (!S.feed.length || S.feed.bootAnt !== r.boot) { S.feed = r.eventos.slice(); S.feed.bootAnt = r.boot; }
      S.anim = r.animacoes || S.anim; aplicarAnim();
      render();
    } catch (e) { $('ctlGeral').textContent = '⚠ ' + e.message; }
    finally { carregando = false; }
  }
  async function incremental() {
    if (!S.aberto || document.hidden || !S.boot) return;
    let r; try { r = await sys('central_eventos', { desde: S.seq, boot: S.boot }); } catch (_) { return; }
    if (r.reiniciou) { S.feed = []; return carregar(); }
    S.seq = r.seq; S.emVoo = r.em_voo || {}; S.claude = r.claude || [];
    if (S.est) S.est.execucoes.ativas = r.ativas;
    let fechou = false;
    for (const e of r.eventos) {
      S.feed.push(e); S.novos.add(e.seq); efeito(e);
      if (/task_(started|completed|failed|cancelled)/.test(e.tipo)) fechou = true;
    }
    if (S.feed.length > 300) S.feed.splice(0, S.feed.length - 300);
    if (fechou) { clearTimeout(cheioT); cheioT = setTimeout(carregar, 700); }
    if (r.eventos.length || S.abaL === 'exec') renderVivo();
  }
  function cutucar() { if (!S.aberto) return; clearTimeout(cutT); cutT = setTimeout(incremental, 120); }

  /* ---------------- render geral ---------------- */
  function render() { if (!S.est) return; renderTopo(); renderNos(); renderLado(); renderBaixo(); renderTrilha(); if (S.det) abrirDet(S.det.tipo, S.det.id, true); }
  function renderVivo() { if (!S.est) return; renderTopo(); renderNos(); if (S.abaL === 'exec') renderLado(); if (S.abaB === 'feed') renderBaixo(); renderTrilha(); }
  let kpiAnt = {};
  function renderTopo() {
    const g = S.est.geral, at = S.est.execucoes.ativas, st = S.est.estatisticas, ex = st.execucoes;
    const ativ = at.filter(e => e.estado === 'executando').length, ag = at.filter(e => e.estado !== 'executando').length;
    const rot = ativ ? (ativ > 1 ? `COORDENANDO ${ativ} TAREFAS` : 'OPERANDO') : ag ? 'AGUARDANDO' : 'EM REPOUSO';
    $('ctlGeral').textContent = rot + (g.alertas.length ? ' · ⚠ ' + g.alertas[0] : '');
    $('ctlLed').className = ativ ? 'op' : ag ? 'ag' : '';
    const per = { hoje: 'hoje', '24h': '24 h', '7d': '7 dias', '30d': '30 dias' }[S.periodo];
    const k = [['Ativas', ativ, 'executando agora'], ['Aguardando', ag, 'esperando você ou pausadas'], ['Concluídas', ex.concluidas, per], ['Com erro', ex.erros, per, ex.erros ? 'var(--sem-erro)' : ''], ['Provedores', `${st.configurados}/${st.total_provedores}`, 'configurados (o ChatGPT é manual)'], [S.periodo === 'hoje' ? 'Execuções hoje' : 'Execuções', ex.total, per]];
    $('ctlKpis').innerHTML = k.map(([n, v, t, c]) => `<div class="ctl-kpi${kpiAnt[n] !== undefined && kpiAnt[n] !== v ? ' muda' : ''}" title="${esc(t)}"><b style="${c ? 'color:' + c : ''}">${esc(v)}</b><small>${esc(n)}</small></div>`).join('');
    kpiAnt = Object.fromEntries(k.map(x => [x[0], x[1]]));
    $('ctlNA').textContent = at.length || ''; $('ctlNM').textContent = S.est.missoes.filter(m => m.ativa).length || '';
  }

  /* ---------------- nós (HTML por cima do canvas) ---------------- */
  const L = { w: 0, h: 0, cx: 0, cy: 0, R: 50, nos: {} };
  const ORDEM = ['groq', 'gemini', 'openrouter', 'claude', 'codex', 'chatgpt'];
  function layout() {
    const p = $('ctlPalco'), w = p.clientWidth, h = p.clientHeight; if (!w || !h) return;
    L.w = w; L.h = h; L.cx = w / 2; L.cy = h * .47; L.R = Math.max(30, Math.min(w, h) * .1);
    const rx = Math.min(w * .38, Math.max(170, w / 2 - 95)), ry = Math.min(h * .36, Math.max(120, h / 2 - 85));
    ORDEM.forEach((id, i) => { const a = -Math.PI / 2 + Math.PI / ORDEM.length + i * (2 * Math.PI / ORDEM.length); L.nos[id] = { x: L.cx + Math.cos(a) * rx, y: L.cy + Math.sin(a) * ry, a }; });
    dimensionar();
  }
  function renderNos() {
    if (!L.w) layout();
    const pr = S.est.provedores, at = S.est.execucoes.ativas;
    let h = '';
    for (const p of pr) {
      const n = L.nos[p.id]; if (!n) continue;
      const proc = p.estado === 'processando' || (S.emVoo[p.id] || []).length;
      const off = p.estado === 'nao_configurado' || p.estado === 'desativado';
      const a = S.apelidos[p.id];
      h += `<div class="ctl-no ${proc ? 'proc' : ''} ${off ? 'off' : ''}" data-p="${p.id}" style="left:${n.x}px;top:${n.y}px;--c:${p.cor};--e:${COR_PROV_EST[p.estado]}">
        <div class="ctl-orbe">${esc((a || p.nome).slice(0, 2).toUpperCase())}<span class="ctl-led"></span></div>
        <div><b>${esc(a || p.nome)}</b><small>${a ? esc(p.nome) + ' · ' : ''}${esc(p.modelo || (p.tipo === 'api' ? 'modelo ainda não usado' : ''))}</small><em>${esc(p.rotulo)}${p.tarefas_hoje ? ' · ' + p.tarefas_hoje + ' hoje' : ''}</em></div></div>`;
      if (p.id === 'claude' && S.claude[0]) { const c = S.claude[0]; h += `<div class="ctl-chip-proj" style="left:${n.x}px;top:${n.y + 62}px" title="Projeto e ação reais do Claude Code">📁 ${esc(c.projeto)} · ${esc(c.acao || '')}</div>`; }
      else if (p.id === 'claude' && p.agora) h += `<div class="ctl-chip-proj" style="left:${n.x}px;top:${n.y + 62}px">📁 ${esc(p.agora.projeto)} · ${esc(p.agora.acao || '')}</div>`;
      if (p.id === 'chatgpt' && p.agora) h += `<div class="ctl-chip-proj" style="left:${n.x}px;top:${n.y + 62}px;border-color:rgba(16,163,127,.5)">⏳ ${esc(p.agora.acao)}</div>`;
    }
    const ativ = at.filter(e => e.estado === 'executando').length, ag = at.filter(e => e.estado !== 'executando').length;
    h += `<div class="ctl-nucleo" id="ctlNuc" title="Estado geral da NOVA" style="left:${L.cx}px;top:${L.cy}px;width:${L.R * 2.2}px;height:${L.R * 2.2}px"></div>
      <div class="ctl-nucleo-rot" style="left:${L.cx}px;top:${L.cy + L.R * 1.75}px"><b>NOVA</b><small>${ativ ? ativ + (ativ > 1 ? ' tarefas em execução' : ' tarefa em execução') : ag ? ag + ' aguardando' : 'em repouso'}</small></div>`;
    const esp = at.find(e => e.especialista && e.estado === 'executando');
    if (esp) h += `<div class="ctl-esp-tag" style="left:${L.cx}px;top:${L.cy - L.R * 1.75}px" title="Especialista é um perfil de execução: usa as IAs da NOVA">🧑‍🔧 ${esc(S.apelidos['esp:' + esp.especialista.arquivo] || esp.especialista.nome)}${esp.provedor ? ' via ' + esc(nomeP(esp.provedor)) : ''}</div>`;
    $('ctlRot').innerHTML = h;
  }
  $('ctlRot').addEventListener('click', e => {
    const n = e.target.closest('.ctl-no'); if (n) return abrirDet('prov', n.dataset.p);
    if (e.target.closest('#ctlNuc')) { pulsos.push({ t0: performance.now(), cor: 'id' }); return abrirDet('nucleo'); }
  });

  /* ---------------- trilha do fluxo (só etapas registradas) ---------------- */
  function execFoco() {
    const at = S.est.execucoes.ativas;
    if (S.sel) { const e = at.find(x => x.id === S.sel) || S.est.execucoes.recentes.find(x => x.id === S.sel); if (e) return e; }
    return at.find(e => e.estado === 'executando') || at[0] || S.est.execucoes.recentes[0] || null;
  }
  function renderTrilha() {
    const e = execFoco(); const el = $('ctlTrilha');
    if (!e) { el.innerHTML = '<span class="t0">FLUXO · nenhuma tarefa registrada ainda</span>'; return; }
    const t = e.trilha || [], vivo = !e.fim;
    el.innerHTML = `<span class="t0" title="${esc(e.titulo)}">FLUXO · ${esc(e.titulo)}</span>` + t.map((p, i) => {
      const nome = p.tipo === 'prov' ? nomeP(p.id) : p.tipo === 'ferr' ? '🔧 ' + p.nome : p.tipo === 'proj' ? '📁 ' + p.nome : p.tipo === 'esp' ? '🧑‍🔧 ' + p.nome : p.tipo === 'aprov' ? '⏳ ' + p.nome : p.nome;
      const cls = p.tipo === 'fim' ? (/CONCL/.test(p.nome) ? 'fim-ok' : 'fim-er') : vivo && i === t.length - 1 ? 'ag' : '';
      const cor = p.tipo === 'prov' ? `style="border-color:${corP(p.id)}66"` : '';
      return (i ? '<i>→</i>' : '') + `<span class="p ${cls}" ${cor}>${esc(nome)}${p.voltas ? ` <small style="opacity:.7" title="idas e voltas entre a IA e a ferramenta">↻ ×${p.voltas}</small>` : ''}</span>`;
    }).join('') + (vivo ? '' : '');
    el.onclick = () => abrirDet('exec', e.id);
  }

  /* ---------------- coluna lateral ---------------- */
  function cardExec(e) {
    const vivo = !e.fim, dec = (e.fim ? Date.parse(e.fim) : Date.now()) - Date.parse(e.inicio);
    return `<div class="ctl-card" data-x="${esc(e.id)}" style="--k:${CORES_EST[e.estado] || 'var(--sem-neutro)'}">
      <div class="l1"><span class="tt" title="${esc(e.titulo)}">${esc(e.titulo)}</span><span class="ctl-badge" style="color:${CORES_EST[e.estado]}">${ROT_EST[e.estado] || esc(e.estado)}</span></div>
      <div class="sub">${e.provedores && e.provedores.length ? e.provedores.map(pchip).join(' ') : e.sem_ia ? '<span class="ctl-pchip" style="--c:#9aa7b8">resolvido pela NOVA, sem IA</span>' : vivo ? '<span class="ctl-pchip" style="--c:#9aa7b8">nenhuma IA chamada ainda</span>' : pchip(null)}${e.modelo && e.provedor !== 'claude' ? ' <small>' + esc(e.modelo) + '</small>' : ''}</div>
      <div class="sub">${esc(e.origem_nome)}${e.especialista ? ' · 🧑‍🔧 ' + esc(e.especialista.nome) : ''}${e.projeto ? ' · 📁 ' + esc(e.projeto) : ''} · início ${hm(e.inicio)} · <span data-dec="${vivo ? esc(e.inicio) : ''}">${dur(dec)}</span></div>
      <div class="sub">▸ ${esc(e.etapa || '')}${e.ferramenta_atual ? ' · 🔧 ' + esc(e.ferramenta_atual) : ''}${e.ultima ? ' — ' + esc(e.ultima.descricao) : ''}</div>
      ${e.progresso != null ? `<div class="ctl-barra" title="${e.progresso}% (medido: etapas concluídas)"><i style="width:${e.progresso}%"></i></div>` : ''}</div>`;
  }
  function renderLado() {
    const c = $('ctlLado'), E = S.est;
    if (S.abaL === 'exec') {
      const at = E.execucoes.ativas, rec = E.execucoes.recentes.slice(0, 15);
      c.innerHTML = `<div class="ctl-secao">Em andamento (${at.length})</div>${at.map(cardExec).join('') || '<div class="ctl-vazio">Nenhuma execução agora. Quando você pedir algo, a NOVA chamar uma IA, o Claude Code trabalhar ou um especialista rodar, aparece aqui, ao vivo.</div>'}
        <div class="ctl-secao">Recentes</div>${rec.map(cardExec).join('') || '<div class="ctl-vazio">Sem execuções no período.</div>'}`;
    } else if (S.abaL === 'esp') {
      c.innerHTML = E.especialistas.map(e => `<div class="ctl-card" data-e="${esc(e.arquivo)}" style="--k:${e.estado === 'executando' ? 'var(--id-destaque)' : e.pausado ? 'var(--sem-neutro)' : 'var(--sem-info)'}">
          <div class="l1"><span class="tt">🧑‍🔧 ${esc(nomeEsp(e))}${S.apelidos['esp:' + e.arquivo] ? ' <small style="opacity:.55">' + esc(e.nome) + '</small>' : ''}</span><span class="ctl-badge">${{ executando: 'EXECUTANDO', pausado: 'PAUSADO', agendado: 'AGENDADO', parado: 'SOB DEMANDA' }[e.estado]}</span></div>
          <div class="sub">${esc(e.funcao || '')}</div>
          <div class="sub">roda via: ${e.provedores_usados.length ? e.provedores_usados.map(pchip).join(' ') : 'ainda sem chamada de IA registrada'}</div>
          <div class="sub">${e.agenda ? '🕒 ' + esc(e.agenda) : 'só quando você chamar'} · hoje ${e.hoje}/${e.limite_dia}${e.ultima ? ' · última ' + dataHora(e.ultima.quando) : ''}${e.proxima && !e.pausado ? ' · próxima ' + dataHora(e.proxima) : ''}</div></div>`).join('')
        + '<div class="ctl-nota">Especialistas são perfis de execução da NOVA: usam as mesmas IAs (Groq/Gemini). Não são IAs separadas.</div>'
        + (E.especialistas.length ? '' : '<div class="ctl-vazio">Nenhum especialista. Peça: "cria um especialista que todo dia às 8h…".</div>');
    } else {
      c.innerHTML = E.missoes.map(m => `<div class="ctl-card" data-m="${esc(m.id)}" style="--k:${m.ativa ? 'var(--id-destaque)' : m.estado === 'COMPLETED' ? 'var(--sem-sucesso)' : 'var(--sem-neutro)'}">
          <div class="l1"><span class="tt">◆ ${esc(m.titulo)}</span><span class="ctl-badge">${m.ativa ? 'EM ANDAMENTO' : m.estado === 'COMPLETED' ? 'CONCLUÍDA' : 'ENCERRADA'}</span></div>
          <div class="sub">📁 ${esc(m.projeto)} · atualizada ${dataHora(m.atualizado)}</div>
          <div class="ctl-mini-etps">${m.etapas.map(t => `<i title="${esc(t.nome)} · ${esc(RESP[t.responsavel])} · ${esc((ETAPA_EST[t.estado] || [])[2] || t.estado)}" style="--k:${(ETAPA_EST[t.estado] || [0, 'var(--sem-neutro)'])[1]}"></i>`).join('')}</div>
          <div class="sub">${m.etapas.filter(t => /executando|aguardando_voce|em_analise|necessaria/.test(t.estado)).map(t => `${esc(t.nome)}: ${esc(ETAPA_EST[t.estado][2])} (${esc(RESP[t.responsavel])})`).join(' · ') || ''}</div></div>`).join('')
        || '<div class="ctl-vazio">Nenhuma missão. Missões são as tarefas grandes do modo trabalho (planejamento no ChatGPT → Claude Code → auditoria → conclusão).</div>';
    }
  }
  $('ctlLado').addEventListener('click', e => {
    const x = e.target.closest('[data-x]'); if (x) { S.sel = x.dataset.x; renderTrilha(); return abrirDet('exec', x.dataset.x); }
    const s = e.target.closest('[data-e]'); if (s) return abrirDet('esp', s.dataset.e);
    const m = e.target.closest('[data-m]'); if (m) return abrirDet('mis', m.dataset.m);
  });
  for (const [nav, k, f] of [['ctlAbasL', 'abaL', renderLado], ['ctlAbasB', 'abaB', renderBaixo]]) $(nav).addEventListener('click', e => { const b = e.target.closest('button[data-a]'); if (!b) return; S[k] = b.dataset.a; for (const o of $(nav).children) o.classList.toggle('on', o === b); f(); });

  /* ---------------- área inferior ---------------- */
  function linhaEv(e) {
    const cls = /failed|cancelled/.test(e.tipo) || (e.meta && e.meta.ok === false) ? 'er' : e.tipo === 'waiting_approval' ? 'ap' : /completed/.test(e.tipo) || (e.meta && e.meta.ok) ? 'ok' : '';
    return `<div class="ctl-ev ${cls} ${S.novos.has(e.seq) ? 'novo' : ''}" ${e.exec ? `data-x="${esc(e.exec)}"` : e.meta && e.meta.missao ? `data-m="${esc(e.meta.missao)}"` : ''}><span class="h">${hms(e.quando)}</span><span class="i">${ICONE_EV[e.tipo] || '•'}</span>${e.provedor ? pchip(e.provedor) : '<span></span>'}<span class="d" title="${esc(e.descricao)}">${esc(e.descricao)}${e.titulo && e.tipo !== 'task_started' ? ` <small style="opacity:.45">· ${esc(e.titulo.slice(0, 60))}</small>` : ''}</span><span class="o">${esc((S.est.origens || {})[e.origem] || e.origem || '')}</span></div>`;
  }
  let histFiltro = { periodo: '7d', origem: '', provedor: '', estado: '', texto: '' };
  async function renderBaixo() {
    const c = $('ctlBaixo'), E = S.est; if (!E) return;
    if (S.abaB === 'feed') {
      const l = S.feed.slice(-120).reverse();
      c.innerHTML = `<div class="ctl-feed">${l.map(linhaEv).join('') || '<div class="ctl-vazio">Sem eventos ainda. O feed mostra só o que acontece de verdade: pedidos, IAs acionadas, ferramentas, aprovações e conclusões.</div>'}</div>`;
      S.novos.clear();
    } else if (S.abaB === 'hist') {
      const o = Object.entries(E.origens || {}).map(([k, v]) => `<option value="${k}" ${histFiltro.origem === k ? 'selected' : ''}>${esc(v)}</option>`).join('');
      const pv = E.provedores.map(p => `<option value="${p.id}" ${histFiltro.provedor === p.id ? 'selected' : ''}>${esc(nomeP(p.id))}</option>`).join('');
      const es = Object.entries(ROT_EST).map(([k, v]) => `<option value="${k}" ${histFiltro.estado === k ? 'selected' : ''}>${v.toLowerCase()}</option>`).join('');
      c.innerHTML = `<div class="ctl-filtros"><select data-f="periodo"><option value="hoje">Hoje</option><option value="24h">24 h</option><option value="7d" selected>7 dias</option><option value="30d">30 dias</option></select>
        <select data-f="origem"><option value="">todas as origens</option>${o}</select><select data-f="provedor"><option value="">todos os provedores</option>${pv}</select><select data-f="estado"><option value="">todos os estados</option>${es}</select>
        <input data-f="texto" placeholder="procurar…" value="${esc(histFiltro.texto)}"></div><div id="ctlHistT" class="ctl-vazio">carregando…</div>`;
      c.querySelector('[data-f=periodo]').value = histFiltro.periodo;
      c.querySelectorAll('[data-f]').forEach(i => i.addEventListener(i.tagName === 'INPUT' ? 'change' : 'change', () => { histFiltro[i.dataset.f] = i.value; carregaHist(); }));
      carregaHist();
    } else if (S.abaB === 'stats') renderStats(c);
    else renderIntel(c);
  }
  async function carregaHist() {
    const el = $('ctlHistT'); if (!el) return;
    try {
      const r = await sys('central_historico', { ...histFiltro, limite: 120 });
      el.className = ''; el.innerHTML = r.execucoes.length ? `<table class="ctl-tab"><tr><th>Início</th><th>Tarefa</th><th>Origem</th><th>IA</th><th>Duração</th><th>Estado</th></tr>${r.execucoes.map(e => `<tr class="cl" data-x="${esc(e.id)}"><td>${dataHora(e.inicio)}</td><td>${esc(e.titulo.slice(0, 80))}</td><td>${esc(e.origem_nome)}</td><td>${(e.provedores || []).map(pchip).join(' ') || '—'}</td><td>${e.fim ? dur(Date.parse(e.fim) - Date.parse(e.inicio)) : 'em andamento'}</td><td style="color:${CORES_EST[e.estado]}">${ROT_EST[e.estado] || e.estado}</td></tr>`).join('')}</table><div class="ctl-vazio">${r.total} execução(ões) no filtro.</div>` : '<div class="ctl-vazio">Nenhuma execução com esse filtro.</div>';
    } catch (e) { el.textContent = '⚠ ' + e.message; }
  }
  $('ctlBaixo').addEventListener('click', e => {
    const x = e.target.closest('[data-x]'); if (x) { S.sel = x.dataset.x; renderTrilha(); return abrirDet('exec', x.dataset.x); }
    const m = e.target.closest('[data-m]'); if (m) return abrirDet('mis', m.dataset.m);
    const p = e.target.closest('[data-pv]'); if (p) return abrirDet('prov', p.dataset.pv);
  });
  // gráficos simples em SVG, só com o que foi registrado
  function grafProv(st) {
    const l = Object.entries(st.provedores).filter(([id]) => id !== 'chatgpt' && id !== 'codex'), W = 360, H = 150, max = Math.max(1, ...l.map(([, q]) => q.pedidos)), bw = 44, gap = (W - 30 - l.length * bw) / (l.length + 1);
    return `<svg viewBox="0 0 ${W} ${H + 34}" style="width:100%;height:190px" role="img" aria-label="Pedidos por provedor">${l.map(([id, q], i) => {
      const x = 30 + gap + i * (bw + gap), hOk = q.ok / max * H, hEr = q.erros / max * H, hLi = q.limite / max * H, y0 = H + 4;
      return `<g class="col" data-pv="${id}" style="cursor:pointer"><title>${nomeP(id)} (${realP(id)}): ${q.pedidos} pedidos — ${q.ok} ok, ${q.erros} erros, ${q.limite} no limite (429)${q.ms_medio ? ', ' + (q.ms_medio / 1000).toFixed(1) + ' s em média' : ''}</title>
        <rect class="b" x="${x}" y="${y0 - hOk}" width="${bw}" height="${hOk}" rx="3" fill="${corP(id)}" opacity=".85"/><rect class="b" x="${x}" y="${y0 - hOk - hEr}" width="${bw}" height="${hEr}" fill="var(--sem-erro)"/><rect class="b" x="${x}" y="${y0 - hOk - hEr - hLi}" width="${bw}" height="${hLi}" fill="var(--sem-aviso)"/>
        <text x="${x + bw / 2}" y="${y0 - hOk - hEr - hLi - 4}" text-anchor="middle">${q.pedidos || ''}</text><text x="${x + bw / 2}" y="${H + 20}" text-anchor="middle">${esc(nomeP(id).slice(0, 10))}</text></g>`;
    }).join('')}<line x1="30" x2="${W}" y1="${H + 4}" y2="${H + 4}" stroke="rgba(255,255,255,.15)"/></svg>
    <div class="ctl-linha" style="font-size:10.5px;opacity:.7"><span>■ ok</span><span style="color:var(--sem-erro)">■ erro</span><span style="color:var(--sem-aviso)">■ limite (429)</span></div>`;
  }
  function grafTempo(st) {
    const s = st.serie, W = 520, H = 130, n = Math.max(1, s.length), max = Math.max(1, ...s.map(x => Math.max(x.pedidos, x.execucoes))), bw = Math.max(3, (W - 30) / n - 3);
    const pts = s.map((x, i) => `${30 + i * ((W - 30) / n) + bw / 2},${H + 4 - x.execucoes / max * H}`).join(' ');
    return `<svg viewBox="0 0 ${W} ${H + 30}" style="width:100%;height:190px" role="img" aria-label="Atividade no tempo">${s.map((x, i) => { const X = 30 + i * ((W - 30) / n), h = x.pedidos / max * H, he = x.erros / max * H;
      return `<g class="col"><title>${x.rotulo}: ${x.pedidos} chamadas às IAs (${x.erros} com erro/limite), ${x.execucoes} execuções</title><rect class="b" x="${X}" y="${H + 4 - h}" width="${bw}" height="${h}" rx="2" fill="rgba(var(--id-rgb),.55)"/><rect class="b" x="${X}" y="${H + 4 - he}" width="${bw}" height="${he}" fill="var(--sem-erro)" opacity=".8"/><rect x="${X}" y="0" width="${bw}" height="${H + 4}" fill="transparent"/>${n <= 31 && (i % Math.ceil(n / 12) === 0) ? `<text x="${X + bw / 2}" y="${H + 20}" text-anchor="middle">${esc(x.rotulo)}</text>` : ''}</g>`; }).join('')}
      <polyline points="${pts}" fill="none" stroke="var(--sem-info)" stroke-width="1.6"/><line x1="30" x2="${W}" y1="${H + 4}" y2="${H + 4}" stroke="rgba(255,255,255,.15)"/><text x="2" y="12">${max}</text></svg>
      <div class="ctl-linha" style="font-size:10.5px;opacity:.7"><span style="color:var(--id-destaque)">■ chamadas às IAs</span><span style="color:var(--sem-info)">— execuções</span><span style="color:var(--sem-erro)">■ erros</span></div>`;
  }
  function renderStats(c) {
    const st = S.est.estatisticas, pv = S.est.provedores;
    c.innerHTML = `<div class="ctl-graficos"><div class="ctl-graf"><h5>USO DOS PROVEDORES · ${esc({ hoje: 'HOJE', '24h': 'ÚLTIMAS 24 H', '7d': '7 DIAS', '30d': '30 DIAS' }[S.periodo])}</h5>${grafProv(st)}</div>
      <div class="ctl-graf"><h5>ATIVIDADE NO TEMPO (${S.periodo === 'hoje' || S.periodo === '24h' ? 'por hora' : 'por dia'})</h5>${grafTempo(st)}</div></div>
      <table class="ctl-tab" style="margin-top:10px"><tr><th>Provedor</th><th>Configuração</th><th>Última utilização</th><th>Último sucesso</th><th>Último erro</th><th>Pedidos</th><th>429</th><th>Tokens (entrada / saída)</th><th>Média</th></tr>
      ${pv.map(p => { const q = st.provedores[p.id] || {}; return `<tr class="cl" data-pv="${p.id}"><td>${pchip(p.id)}</td><td style="color:${COR_PROV_EST[p.estado]}">${esc(p.manual ? 'manual' : p.configurado ? 'configurado' : 'não configurado')}</td><td>${dataHora(p.ultima_atividade)}</td><td>${dataHora(p.ultimo_ok)}</td><td>${p.ultimo_erro ? `<span style="color:var(--sem-erro)" title="${esc(p.ultimo_erro.msg)}">${dataHora(p.ultimo_erro.quando)} · ${esc(p.ultimo_erro.status || '')}</span>` : '—'}</td><td>${p.tipo === 'api' ? q.pedidos : p.id === 'claude' ? q.execucoes + ' execuções' : p.tarefas_hoje + ' hoje'}</td><td>${p.tipo === 'api' ? q.limite : '—'}</td><td>${p.tipo === 'api' ? `${(q.entrada || 0).toLocaleString('pt-BR')} / ${(q.saida || 0).toLocaleString('pt-BR')}` : '—'}</td><td>${q.ms_medio ? (q.ms_medio / 1000).toFixed(1) + ' s' : '—'}</td></tr>`; }).join('')}</table>
      <div class="ctl-nota" style="margin-top:8px">Registro da Central desde ${dataHora(st.desde_registro)}. Tokens só aparecem quando o provedor informa. O custo real hoje é R$ 0 (cotas grátis); a estimativa "se fosse pago" continua em Uso da IA. O modo Live (voz direto com o Google) não passa por aqui.</div>`;
  }
  async function renderIntel(c) {
    c.innerHTML = '<div class="ctl-vazio">analisando o que foi registrado…</div>';
    let r; try { r = await sys('central_inteligencia', { periodo: S.periodo }); } catch (e) { c.textContent = '⚠ ' + e.message; return; }
    const cor = { alta: 'var(--sem-erro)', media: 'var(--sem-aviso)', baixa: 'var(--sem-info)' };
    c.innerHTML = `<div class="ctl-graficos">
      <div class="ctl-graf"><h5>TEMPO DE RESPOSTA</h5>${r.latencia.map(l => `<div class="ctl-linha" style="font-size:12px;margin:4px 0">${pchip(l.provedor)} <b>${(l.ms_medio / 1000).toFixed(1)} s</b> <span style="opacity:.6">em média · ${l.pedidos} pedidos · ${l.taxa_erro}% com erro/limite</span></div>`).join('') || '<div class="ctl-vazio">Sem respostas registradas no período.</div>'}</div>
      <div class="ctl-graf"><h5>FERRAMENTAS MAIS DEMORADAS</h5>${r.ferramentas_lentas.map(f => `<div style="font-size:12px;margin:4px 0">🔧 ${esc(f.ferramenta)} <b>${dur(f.ms_medio)}</b> <span style="opacity:.6">· ${f.vezes}×</span></div>`).join('') || '<div class="ctl-vazio">Sem medições no período.</div>'}
        ${r.mais_longas.length ? '<h5 style="margin-top:8px">EXECUÇÕES MAIS LONGAS</h5>' + r.mais_longas.map(x => `<div class="cl" data-x="${esc(x.id)}" style="font-size:12px;margin:3px 0;cursor:pointer">⏱ ${dur(x.ms)} — ${esc(x.titulo.slice(0, 60))}</div>`).join('') : ''}
        ${r.espera_aprovacao_media_ms ? `<div style="font-size:12px;margin-top:6px">⏳ Espera média pela sua aprovação: <b>${dur(r.espera_aprovacao_media_ms)}</b></div>` : ''}</div>
      <div class="ctl-graf"><h5>GARGALOS</h5>${r.gargalos.map(g => `<div class="ctl-sug" style="--k:${cor[g.nivel]}">${esc(g.texto)}</div>`).join('') || '<div class="ctl-vazio">✓ Nenhum gargalo identificado no período.</div>'}</div>
      <div class="ctl-graf"><h5>SUGESTÕES DE DISTRIBUIÇÃO</h5><div style="display:grid;gap:6px">${r.sugestoes.map(g => `<div class="ctl-sug" style="--k:${cor[g.nivel]}">${esc(g.texto)}</div>`).join('') || '<div class="ctl-vazio">Nada a sugerir agora.</div>'}</div><div class="ctl-nota" style="margin-top:8px">${esc(r.aviso)}</div></div></div>`;
  }

  /* ---------------- detalhes ---------------- */
  const detC = () => $('ctlDetC');
  function botoesExec(x) {
    const b = [], c = x.controles || [], vivo = !x.fim;
    if (vivo && c.includes('cancelar')) b.push(`<button class="cb perigo" data-ac="cancelar">✕ Cancelar</button>`);
    if (vivo && c.includes('pausar') && x.estado === 'executando') b.push(`<button class="cb" data-ac="pausar">⏸ Pausar</button>`);
    if (vivo && c.includes('retomar') && x.estado === 'pausada') b.push(`<button class="cb" data-ac="retomar">▶ Retomar</button>`);
    if (c.includes('abrir_projeto')) b.push(`<button class="cb" data-ac="abrir_projeto">📁 Abrir projeto</button>`);
    if (x.tipo === 'claude') b.push(`<button class="cb" data-ui="claude">💬 Ver conversa NOVA ↔ Claude</button>`);
    if (x.especialista) b.push(`<button class="cb" data-ui="esp" data-arq="${esc(x.especialista.arquivo)}">🧑‍🔧 Ver especialista</button>`);
    return b.join('') + (x.controles_motivo && vivo ? `<div class="ctl-nota" style="width:100%">Sem cancelar/pausar: ${esc(x.controles_motivo)}</div>` : '');
  }
  async function abrirDet(tipo, id, silencioso) {
    S.det = { tipo, id }; const d = $('ctlDet'), c = detC();
    if (!silencioso) { c.innerHTML = '<div class="ctl-vazio">carregando…</div>'; d.classList.add('on'); }
    try {
      if (tipo === 'exec') {
        const { execucao: x } = await sys('central_execucao', { id });
        const decor = (x.fim ? Date.parse(x.fim) : Date.now()) - Date.parse(x.inicio);
        c.innerHTML = `<h4>EXECUÇÃO · ${esc(x.origem_nome)}</h4><h3>${esc(x.titulo)}</h3>
          <div class="ctl-linha"><span class="ctl-badge" style="color:${CORES_EST[x.estado]}">${ROT_EST[x.estado] || x.estado}</span>${(x.provedores || []).map(pchip).join(' ')}</div>
          <div class="ctl-grade"><span>Identificação</span><span>${esc(x.id)}</span><span>Provedor / modelo</span><span>${x.provedor ? esc(nomeP(x.provedor)) + (S.apelidos[x.provedor] ? ' (' + esc(realP(x.provedor)) + ')' : '') + (x.modelo ? ' · ' + esc(x.modelo) : '') : x.sem_ia ? 'nenhum — a NOVA resolveu sem IA' : 'nenhuma IA chamada'}</span>
            <span>Origem</span><span>${esc(x.origem_nome)}</span>${x.projeto ? `<span>Projeto</span><span>${esc(x.projeto)}</span>` : ''}${x.especialista ? `<span>Especialista</span><span>${esc(x.especialista.nome)} <small style="opacity:.6">(perfil que usa as IAs da NOVA)</small></span>` : ''}
            <span>Início</span><span>${dataHora(x.inicio)}</span><span>${x.fim ? 'Conclusão' : 'Decorrido'}</span><span>${x.fim ? dataHora(x.fim) + ' · ' + dur(decor) : dur(decor)}</span>
            <span>Etapa</span><span>${esc(x.etapa || '—')}</span>${x.progresso != null ? `<span>Progresso</span><span>${x.progresso}% <small style="opacity:.6">(etapas concluídas)</small></span>` : ''}
            ${x.provedor === 'claude' && !x.ia.ok && !x.ia.erro ? '' : `<span>Chamadas às IAs</span><span>${x.ia.ok} ok · ${x.ia.erro} com erro${x.ia.limite ? ` (${x.ia.limite} no limite)` : ''}${x.ia.tokens ? ' · ' + x.ia.tokens.toLocaleString('pt-BR') + ' tokens' : ''}</span>`}${x.espera_ms ? `<span>Esperando você</span><span>${dur(x.espera_ms)}</span>` : ''}</div>
          ${x.objetivo ? `<h4>Objetivo (dados sensíveis removidos)</h4><div class="ctl-nota">${esc(x.objetivo)}</div>` : ''}
          ${Object.keys(x.ferramentas || {}).length ? `<h4>Ferramentas utilizadas</h4><div class="ctl-linha">${Object.entries(x.ferramentas).map(([f, n]) => `<span class="ctl-pchip" style="--c:#8aa">🔧 ${esc(f)}${n > 1 ? ' ×' + n : ''}</span>`).join('')}</div>` : ''}
          ${(x.arquivos || []).length ? `<h4>Arquivos envolvidos (${x.arquivos.length})</h4><div style="font-size:11.5px;font-family:Consolas,monospace;opacity:.85;display:grid;gap:2px">${x.arquivos.map(a => '<span>✎ ' + esc(a) + '</span>').join('')}</div>` : ''}
          ${x.claude ? `<h4>Claude Code</h4><div class="ctl-grade">${x.claude.agora ? `<span>Agora</span><span>${esc(x.claude.agora)}</span>` : ''}${x.claude.alteracoes ? `<span>Alterações</span><span>${esc(x.claude.alteracoes)}</span>` : ''}${x.claude.ponto_recuperacao ? `<span>Recuperação</span><span>ponto ${esc(String(x.claude.ponto_recuperacao).slice(0, 12))}</span>` : ''}</div>` : ''}
          <h4>Linha do tempo (eventos registrados)</h4><div class="ctl-tl">${(x.eventos || []).map(ev => `<div style="--k:${/failed|cancelled/.test(ev.tipo) || (ev.meta && ev.meta.ok === false) ? 'var(--sem-erro)' : ev.tipo === 'waiting_approval' ? 'var(--sem-aviso)' : /completed/.test(ev.tipo) ? 'var(--sem-sucesso)' : ev.provedor ? corP(ev.provedor) : 'var(--id-destaque)'}"><small>${hms(ev.t)}</small>${esc(ev.descricao || ev.tipo)}</div>`).join('') || '<div>sem eventos</div>'}</div>
          ${x.resultado ? `<h4>Resultado</h4><div class="ctl-nota">${esc(x.resultado)}</div>` : ''}${x.erro ? `<h4>Erro</h4><div class="ctl-nota" style="border-color:var(--sem-erro);color:var(--sem-erro)">${esc(x.erro)}</div>` : ''}
          <div class="ctl-linha">${botoesExec(x)}</div>`;
        c.querySelectorAll('[data-ac]').forEach(b => b.onclick = async () => {
          const a = b.dataset.ac;
          if (a !== 'abrir_projeto' && !(await confirmar({ cancelar: `Cancelar "${x.titulo}"?${x.tipo === 'claude' ? '\n\nO processo do Claude Code será encerrado. O ponto de recuperação continua disponível.' : ''}`, pausar: `Pausar "${x.titulo}"?`, retomar: `Retomar "${x.titulo}"?` }[a], { cancelar: 'Sim, cancelar', pausar: 'Pausar', retomar: 'Retomar' }[a], a === 'cancelar'))) return;
          await acao(x.id, a, {}, { cancelar: 'Cancelamento enviado.', pausar: 'Pausa pedida: ela para no próximo passo.', retomar: 'Retomando.', abrir_projeto: 'Abrindo a pasta.' }[a]);
          setTimeout(() => abrirDet('exec', x.id, true), 900);
        });
        c.querySelectorAll('[data-ui]').forEach(b => b.onclick = () => { if (b.dataset.ui === 'claude') { fechar(); (window.__novaCmdHandlers || {}).claude_conversa ? window.__novaCmdHandlers.claude_conversa({}) : processInput('mostra a conversa com o Claude'); } else abrirDet('esp', b.dataset.arq); });
      } else if (tipo === 'prov') {
        const p = S.est.provedores.find(x => x.id === id); if (!p) return;
        const q = S.est.estatisticas.provedores[id] || {};
        const atv = S.est.execucoes.ativas.filter(e => (e.provedores || []).includes(id));
        c.innerHTML = `<h4>AGENTE · ${esc(p.tipo === 'api' ? 'IA por API (cota grátis)' : p.id === 'codex' ? 'auditor no seu PC (conta do ChatGPT)' : p.tipo === 'processo' ? 'programa no seu PC' : 'uso manual no site')}</h4>
          <h3 style="color:${p.cor}">${esc(S.apelidos[id] || p.nome)}${S.apelidos[id] ? ` <small style="opacity:.6;color:#cfd8e6">${esc(p.nome)}</small>` : ''}</h3>
          <div class="ctl-linha"><span class="ctl-badge" style="color:${COR_PROV_EST[p.estado]}">${esc(p.rotulo)}</span></div>
          ${p.nota ? `<div class="ctl-nota">${esc(p.nota)}</div>` : ''}
          <div class="ctl-grade"><span>Nome real</span><span>${esc(p.nome)}</span><span>Modelo</span><span>${esc(p.modelo || '—')}</span><span>Configuração</span><span>${p.manual ? 'manual (pelo site, pela sua conta)' : p.id === 'codex' ? (!p.instalado ? 'não instalado' : p.login === 'chatgpt' ? 'instalado · logado com o ChatGPT' : p.login === 'api' ? 'instalado · logado por chave de API (a NOVA não usa)' : p.login === 'nenhum' ? 'instalado · sem login' : 'instalado') : p.configurado ? (p.tipo === 'api' ? 'chave no cofre' : 'instalado') : 'não configurado'}</span>
            <span>Conexão</span><span>${esc({ ok: 'respondendo', limite: 'limite de requisições atingido', falha: 'falha recente', nenhuma: 'sem configuração', desconhecida: 'estado desconhecido', local: 'programa local', manual: 'manual' }[p.conexao] || p.conexao)}</span>
            <span>Agora</span><span>${p.ativos ? p.ativos + ' em andamento' : 'nada em andamento'}</span><span>Tarefas hoje</span><span>${p.tarefas_hoje}${p.tipo === 'api' ? ' · ' + p.pedidos_hoje + ' chamadas' : ''}</span>
            <span>Última atividade</span><span>${dataHora(p.ultima_atividade)}</span>${p.id === 'codex' && p.ultimo_erro ? `<span>Último erro</span><span style="color:var(--sem-erro)">${dataHora(p.ultimo_erro.quando)} · ${esc(p.ultimo_erro.msg)}</span>` : ''}${p.tipo === 'api' ? `<span>Último sucesso</span><span>${dataHora(p.ultimo_ok)}</span><span>Último erro</span><span>${p.ultimo_erro ? `<span style="color:var(--sem-erro)">${dataHora(p.ultimo_erro.quando)} · ${esc(p.ultimo_erro.msg)}</span>` : '—'}</span>
            <span>No período</span><span>${q.pedidos} pedidos · ${q.ok} ok · ${q.erros} erros · ${q.limite} × 429${q.ms_medio ? ' · ' + (q.ms_medio / 1000).toFixed(1) + ' s em média' : ''}</span><span>Tokens</span><span>${(q.entrada || 0).toLocaleString('pt-BR')} entrada / ${(q.saida || 0).toLocaleString('pt-BR')} saída</span>` : ''}</div>
          ${p.id === 'chatgpt' ? (() => { const cx = S.est.provedores.find(x => x.id === 'codex'); return cx ? `<h4>Codex (auditorias automáticas)</h4><div class="ctl-card" data-pv="codex" style="--k:${COR_PROV_EST[cx.estado]}"><div class="l1"><span class="tt">🤖 ${esc(S.apelidos.codex || 'Codex')}</span><span class="ctl-badge" style="color:${COR_PROV_EST[cx.estado]}">${esc(cx.rotulo)}</span></div><div class="sub">${esc(cx.modelo || '')}${cx.tarefas_hoje ? ' · ' + cx.tarefas_hoje + ' hoje' : ''} · última ${dataHora(cx.ultima_atividade)}</div></div>` : ''; })() : ''}
          ${p.id === 'codex' ? (() => { const l = [...S.est.execucoes.ativas, ...S.est.execucoes.recentes].filter(e => e.provedor === 'codex').slice(0, 6); return l.length ? '<h4>Últimas auditorias</h4>' + l.map(cardExec).join('') : ''; })() : ''}
          <h4>O que está fazendo</h4>${atv.map(cardExec).join('') || `<div class="ctl-vazio">${p.agora ? esc((p.agora.projeto || p.agora.missao || '') + ' · ' + (p.agora.acao || '')) : 'Nenhuma execução usando este agente agora.'}</div>`}
          <h4>Apelido</h4><div class="ctl-apelido"><input id="ctlApIn" maxlength="24" placeholder="ex.: Faísca" value="${esc(S.apelidos[id] || '')}"><button class="cb" id="ctlApOk">Salvar</button></div>
          <div class="ctl-nota">O apelido aparece na Central e a NOVA entende quando você usa ele na conversa. O nome real continua visível.</div>
          <div class="ctl-linha">${p.id === 'groq' || p.id === 'gemini' || p.id === 'openrouter' ? '<button class="cb" id="ctlCfg">⚙ Configurações do provedor</button>' : ''}${p.id === 'claude' ? '<button class="cb" id="ctlCfg">⚙ Configurar o Claude Code</button>' : ''}</div>`;
        $('ctlApOk').onclick = () => salvarApelido(id, $('ctlApIn').value);
        const cf = $('ctlCfg'); if (cf) cf.onclick = () => { fechar(); const b = $('btnSettings'); b && b.click(); };
        c.querySelectorAll('[data-pv]').forEach(el => el.onclick = () => abrirDet('prov', el.dataset.pv));
        c.querySelectorAll('[data-x]').forEach(el => el.onclick = () => abrirDet('exec', el.dataset.x));
      } else if (tipo === 'esp') {
        const e = S.est.especialistas.find(x => x.arquivo === id); if (!e) return;
        c.innerHTML = `<h4>ESPECIALISTA · perfil de execução</h4><h3>🧑‍🔧 ${esc(nomeEsp(e))}${S.apelidos['esp:' + id] ? ` <small style="opacity:.6">${esc(e.nome)}</small>` : ''}</h3>
          <div class="ctl-nota">Não é uma IA separada: roda na NOVA, com as IAs grátis (Groq/Gemini), com limite por dia e as confirmações de sempre.</div>
          <div class="ctl-grade"><span>Função</span><span>${esc(e.funcao || '—')}</span><span>Estado</span><span>${esc({ executando: 'executando agora', pausado: 'pausado', agendado: 'agendado', parado: 'só quando você chamar' }[e.estado])}</span>
            <span>Provedor real</span><span>${e.provedores_usados.length ? e.provedores_usados.map(pchip).join(' ') + (e.ultimo_modelo ? ' · ' + esc(e.ultimo_modelo) : '') + ' <small style="opacity:.6">(na última execução com IA)</small>' : 'ainda sem execução registrada'}</span>
            <span>Agenda</span><span>${esc(e.agenda || 'sem agenda')}</span><span>Hoje</span><span>${e.hoje} de ${e.limite_dia}</span><span>Última</span><span>${e.ultima ? dataHora(e.ultima.quando) + (e.ultima.ok === false ? ' · ⚠ falhou' : '') : '—'}</span><span>Próxima</span><span>${e.proxima && !e.pausado ? dataHora(e.proxima) : '—'}</span>
            ${e.ferramentas && e.ferramentas.length ? `<span>Ferramentas</span><span>${e.ferramentas.map(esc).join(', ')}</span>` : ''}</div>
          <h4>Histórico (Central)</h4>${e.historico.map(h => `<div class="ctl-card" data-x="${esc(h.id)}" style="--k:${CORES_EST[h.estado]}"><div class="l1"><span class="tt">${dataHora(h.inicio)}</span><span class="ctl-badge" style="color:${CORES_EST[h.estado]}">${ROT_EST[h.estado] || h.estado}</span></div><div class="sub">${(h.provedores || []).map(pchip).join(' ')} ${esc(String(h.resultado || '').slice(0, 140))}</div></div>`).join('') || '<div class="ctl-vazio">Sem execuções registradas pela Central ainda.</div>'}
          <h4>Apelido</h4><div class="ctl-apelido"><input id="ctlApIn" maxlength="24" value="${esc(S.apelidos['esp:' + id] || '')}" placeholder="apelido na Central"><button class="cb" id="ctlApOk">Salvar</button></div>
          <div class="ctl-linha"><button class="cb" data-ea="${e.pausado ? 'retomar' : 'pausar'}">${e.pausado ? '▶ Retomar' : '⏸ Pausar'}</button><button class="cb" data-ea="rodar">▶ Executar agora</button><button class="cb" data-ea="config">⚙ Painel de especialistas</button></div>`;
        $('ctlApOk').onclick = () => salvarApelido('esp:' + id, $('ctlApIn').value, e.nome);
        c.querySelectorAll('[data-x]').forEach(el => el.onclick = () => abrirDet('exec', el.dataset.x));
        c.querySelectorAll('[data-ea]').forEach(b => b.onclick = async () => {
          const a = b.dataset.ea;
          if (a === 'config') { fechar(); const h = (window.__novaCmdHandlers || {}).especialistas_ver; return h && h(); }
          if (a === 'rodar') { if (!(await confirmar(`Executar o especialista "${e.nome}" agora?\nConta 1 das ${e.limite_dia} execuções de hoje e usa a cota grátis das IAs.`, 'Executar', false))) return; if (!window.__especialistas) return aviso('Os especialistas não estão disponíveis nesta tela.', true); window.__especialistas.executar({ arquivo: e.arquivo }, 'manual').catch(er => aviso(er.message, true)); aviso('Especialista chamado.'); return setTimeout(carregar, 800); }
          if (!(await confirmar(a === 'pausar' ? `Pausar o especialista "${e.nome}"? A agenda dele para até você retomar.` : `Retomar o especialista "${e.nome}"?`, a === 'pausar' ? 'Pausar' : 'Retomar', false))) return;
          await acao(null, a === 'pausar' ? 'pausar_especialista' : 'retomar_especialista', { arquivo: e.arquivo }, a === 'pausar' ? 'Especialista pausado.' : 'Especialista retomado.');
        });
      } else if (tipo === 'mis') {
        const { missao: m } = await sys('central_execucao', { id });
        c.innerHTML = `<h4>MISSÃO · modo trabalho</h4><h3>◆ ${esc(m.titulo)}</h3>
          <div class="ctl-grade"><span>Projeto</span><span>${esc(m.projeto)}</span><span>Criada</span><span>${dataHora(m.criado)}</span><span>Atualizada</span><span>${dataHora(m.atualizado)}</span><span>Coordenação</span><span>NOVA (acompanha o fluxo, valida e consolida)</span></div>
          <h4>Objetivo</h4><div class="ctl-nota">${esc(m.objetivo)}</div>
          <h4>Etapas</h4><div class="ctl-pipe">${m.etapas.map((t, i) => { const [ic, k, rot] = ETAPA_EST[t.estado] || ['?', 'var(--sem-neutro)', t.estado]; return `<div class="ctl-etp ${/executando|aguardando_voce|em_analise/.test(t.estado) ? 'at' : ''}" style="--k:${k}"><span class="ic">${ic}</span><div><b style="font-size:12.5px">${i + 1}. ${esc(t.nome)}</b> <span class="ctl-badge" style="color:${k}">${esc(rot)}</span>
            <div class="sub" style="font-size:11px;opacity:.7">responsável: ${t.responsavel === 'nova' ? 'NOVA' : pchip(t.responsavel)}${t.manual ? ' — <b>depende de você</b> colar no site; não é automático' : ''}${t.depende.length ? ' · depois de: ' + t.depende.map(d => m.etapas.find(x => x.id === d).nome).join(' e ') : ''}${t.rodadas ? ' · ' + t.rodadas + ' rodada(s)' : ''}</div>
            ${t.arquivos && t.arquivos.length ? `<div class="sub" style="font-size:10.5px;opacity:.6">✎ ${t.arquivos.slice(0, 8).map(esc).join(', ')}${t.arquivos.length > 8 ? '…' : ''}</div>` : ''}</div></div>`; }).join('')}</div>
          ${m.resultado ? `<h4>Resultado</h4><div class="ctl-nota">${esc(m.resultado.status)}${m.resultado.resumo ? ' — ' + esc(m.resultado.resumo) : ''}</div>` : ''}
          <h4>Histórico</h4><div class="ctl-tl">${m.historico.slice().reverse().map(h => `<div><small>${dataHora(h.quando)}</small>${esc(h.de || 'início')} → ${esc(h.para)}${h.nota ? ' · ' + esc(h.nota) : ''}</div>`).join('')}</div>
          <div class="ctl-linha">${m.controles.includes('cancelar_missao') ? '<button class="cb perigo" data-ma="cancelar_missao">✕ Cancelar missão</button>' : ''}<button class="cb" data-ma="abrir_projeto">📁 Abrir projeto</button><button class="cb" data-ma="painel">🛠 Painel de desenvolvimento</button></div>
          ${!m.controles.includes('cancelar_missao') && m.ativa ? '<div class="ctl-nota">Para cancelar enquanto o Claude Code trabalha, cancele a execução dele primeiro (aba Execuções).</div>' : ''}`;
        c.querySelectorAll('[data-ma]').forEach(b => b.onclick = async () => {
          const a = b.dataset.ma;
          if (a === 'painel') { fechar(); const f = window.novaFluxo || window.__novaFluxo; if (f && f.abrir) f.abrir(); else processInput('abre o painel de desenvolvimento'); return; }
          if (a === 'cancelar_missao' && !(await confirmar(`Cancelar a missão "${m.titulo}"?\nEla fica registrada como cancelada; nada no projeto é desfeito.`, 'Sim, cancelar'))) return;
          await acao(m.id, a, {}, a === 'cancelar_missao' ? 'Missão cancelada.' : 'Abrindo a pasta.'); setTimeout(() => abrirDet('mis', m.id, true), 800);
        });
      } else if (tipo === 'nucleo') {
        const E = S.est, at = E.execucoes.ativas, st = E.estatisticas;
        c.innerHTML = `<h4>INTELIGÊNCIA CENTRAL</h4><h3>NOVA · ${esc(E.geral.rotulo)}</h3>
          <div class="ctl-grade"><span>Executando</span><span>${at.filter(e => e.estado === 'executando').length}</span><span>Aguardando</span><span>${at.filter(e => e.estado !== 'executando').length}</span>
            <span>Modo atual</span><span>${esc((E.origens || {})[window.__novaModo || 'central'] || window.__novaModo || 'Central')}</span><span>Provedores</span><span>${st.configurados} de ${st.total_provedores} configurados</span>
            <span>Chamadas às IAs agora</span><span>${Object.values(S.emVoo).reduce((a, l) => a + l.length, 0)}</span><span>Execuções (${esc(S.periodo)})</span><span>${st.execucoes.total} · ${st.execucoes.concluidas} concluídas · ${st.execucoes.erros} com erro</span></div>
          ${E.geral.alertas.length ? `<h4>Alertas</h4>${E.geral.alertas.map(a => `<div class="ctl-sug" style="--k:var(--sem-aviso)">${esc(a)}</div>`).join('')}` : ''}
          <h4>Coordenando agora</h4>${at.map(cardExec).join('') || '<div class="ctl-vazio">Nada em andamento: o núcleo está em repouso.</div>'}
          <h4>Por origem (${esc(S.periodo)})</h4><div class="ctl-linha">${Object.entries(st.execucoes.por_origem).map(([o, n]) => `<span class="ctl-pchip" style="--c:#8aa">${esc((E.origens || {})[o] || o)} · ${n}</span>`).join('') || '<span class="ctl-vazio">—</span>'}</div>`;
        c.querySelectorAll('[data-x]').forEach(el => el.onclick = () => abrirDet('exec', el.dataset.x));
      }
    } catch (e) { c.innerHTML = '<div class="ctl-vazio">⚠ ' + esc(e.message) + '</div>'; }
  }
  $('ctlDetX').onclick = () => { $('ctlDet').classList.remove('on'); S.det = null; };
  async function salvarApelido(agente, valor, nomeReal) {
    try { const r = await sys('central_apelido', { agente: nomeReal || agente, apelido: valor }); S.apelidos = { ...S.apelidos }; if (r.apelido) S.apelidos[r.agente] = r.apelido; else delete S.apelidos[r.agente]; window.__novaApelidos = S.apelidos; aviso(r.apelido ? `Agora ${r.nome_real} se chama ${r.apelido}.` : `${r.nome_real} voltou ao nome original.`); render(); }
    catch (e) { aviso(e.message, true); }
  }

  /* =====================================================================
     3) PALCO — núcleo neural, conexões e partículas (canvas 2D)
     ===================================================================== */
  const cv = $('ctlCv'), g = cv.getContext('2d');
  let fundo = null, DPR = 1, raf = 0, ultimo = 0, atividade = 0;
  const parts = [], pulsos = [], sats = [];
  const esfera = Array.from({ length: 42 }, (_, i) => { const y = 1 - (i / 41) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963; return [Math.cos(th) * r, y, Math.sin(th) * r]; });
  function rgbVar(n, padrao) { const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return v || padrao; }
  let ID = '214,168,59', IDC = '232,200,123';
  function dimensionar() {
    const p = $('ctlPalco'); DPR = Math.min(window.devicePixelRatio || 1, S.anim === 'normal' ? 1.5 : 1);
    cv.width = Math.max(1, p.clientWidth * DPR); cv.height = Math.max(1, p.clientHeight * DPR);
    ID = rgbVar('--id-rgb', ID); IDC = rgbVar('--id-clara-rgb', IDC);
    fundo = document.createElement('canvas'); fundo.width = cv.width; fundo.height = cv.height;
    const f = fundo.getContext('2d'); f.scale(DPR, DPR);
    f.fillStyle = 'rgba(255,255,255,.035)';
    for (let x = 12; x < L.w; x += 26) for (let y = 12; y < L.h; y += 26) f.fillRect(x, y, 1, 1);
    f.strokeStyle = `rgba(${ID},.07)`; f.lineWidth = 1;
    for (const k of [2.4, 3.6, 5]) { f.beginPath(); f.ellipse(L.cx, L.cy, L.R * k * 1.25, L.R * k, 0, 0, Math.PI * 2); f.setLineDash(k === 3.6 ? [2, 7] : []); f.stroke(); }
    f.setLineDash([]);
  }
  const curva = (a, b, k = .18) => { const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y; return { x: mx - dy * k, y: my + dx * k }; };
  const ponto = (a, c, b, t) => ({ x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return `${n >> 16 & 255},${n >> 8 & 255},${n & 255}`; }
  // efeitos disparados por eventos reais
  function efeito(e) {
    if (!S.aberto) return;
    const n = e.provedor && L.nos[e.provedor];
    if (e.tipo === 'task_started') pulsos.push({ t0: performance.now(), cor: 'id' });
    else if (e.tipo === 'task_completed') pulsos.push({ t0: performance.now(), cor: '77,255,176' });
    else if (e.tipo === 'task_failed') pulsos.push({ t0: performance.now(), cor: '255,77,109' });
    else if (e.tipo === 'waiting_approval') pulsos.push({ t0: performance.now(), cor: '255,181,71' });
    if (n && e.tipo === 'provider_selected') for (let i = 0; i < 6; i++) parts.push({ p: e.provedor, t: -i * .07, v: .9, ida: true, cor: hexRgb(corP(e.provedor)) });
    if (n && e.meta && e.meta.resposta) { const cor = e.meta.ok ? hexRgb(corP(e.provedor)) : e.meta.status === 429 ? '255,181,71' : '255,77,109'; for (let i = 0; i < (e.meta.ok ? 9 : 5); i++) parts.push({ p: e.provedor, t: -i * .05, v: 1.1, ida: false, cor, forte: !e.meta.ok }); }
    if (e.tipo === 'tool_started' && e.ferramenta) { const s = sats.find(x => x.nome === e.ferramenta && !x.fim); if (!s) { sats.push({ nome: e.ferramenta, t0: performance.now(), fim: 0, a: [-2.55, -0.6, 0.42, 2.72, -2.05, -1.1][sats.length % 6] }); if (sats.length > 6) sats.shift(); } }
    if (e.tipo === 'tool_completed' && e.ferramenta) { const s = sats.find(x => x.nome === e.ferramenta && !x.fim); if (s) { s.fim = performance.now(); s.ok = !(e.meta && e.meta.ok === false); } }
    if (pulsos.length > 8) pulsos.shift(); if (parts.length > 260) parts.splice(0, parts.length - 260);
    if (S.anim === 'desligadas') desenhar(performance.now(), 0);
  }
  function desenhar(agora, dt) {
    if (!fundo || !S.est) return;
    const w = L.w, h = L.h, c = { x: L.cx, y: L.cy }, R = L.R, red = S.anim !== 'normal';
    g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, w, h); g.drawImage(fundo, 0, 0, w, h);
    const at = S.est.execucoes.ativas, voo = Object.values(S.emVoo).reduce((a, l) => a + l.length, 0);
    const alvo = Math.min(1, at.filter(e => e.estado === 'executando').length * .35 + voo * .4 + (S.claude.length ? .3 : 0));
    atividade += (alvo - atividade) * Math.min(1, dt * 2.5);
    const boot = Math.min(1, (agora - S.abertoEm) / 1300), eb = 1 - Math.pow(1 - boot, 3), T = agora / 1000;
    const aguardando = at.some(e => e.estado === 'aguardando');
    // conexões núcleo ↔ agentes
    for (const p of S.est.provedores) {
      const n = L.nos[p.id]; if (!n) continue;
      const b = { x: c.x + (n.x - c.x) * eb, y: c.y + (n.y - c.y) * eb }, k = curva(c, b), cor = hexRgb(p.cor);
      const ativo = p.estado === 'processando' || (S.emVoo[p.id] || []).length, off = p.estado === 'nao_configurado';
      g.beginPath(); g.moveTo(c.x, c.y); g.quadraticCurveTo(k.x, k.y, b.x, b.y);
      g.setLineDash(off ? [2, 8] : p.manual ? [5, 6] : []); g.lineWidth = ativo ? 2 : 1;
      g.strokeStyle = off ? 'rgba(150,160,175,.12)' : `rgba(${cor},${ativo ? .55 : .2})`;
      if (ativo && !red) { g.shadowColor = `rgba(${cor},.8)`; g.shadowBlur = 12; }
      g.stroke(); g.shadowBlur = 0; g.setLineDash([]);
      // fluxo contínuo enquanto há chamada real em voo / Claude trabalhando
      if (ativo && Math.random() < (red ? .08 : .22)) parts.push({ p: p.id, t: 0, v: .55 + Math.random() * .3, ida: Math.random() < .6, cor });
      // ChatGPT esperando você: um ponto parado no meio, respirando
      if (p.estado === 'aguardando') { const q = ponto(c, k, b, .5), a = .5 + .5 * Math.sin(T * 3); g.beginPath(); g.arc(q.x, q.y, 4 + a * 3, 0, 7); g.fillStyle = `rgba(255,181,71,${.35 + a * .4})`; g.fill(); }
      // halo do nó
      const rg = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, ativo ? 60 : 40); rg.addColorStop(0, `rgba(${cor},${off ? .03 : ativo ? .32 : .1})`); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.beginPath(); g.arc(b.x, b.y, ativo ? 60 : 40, 0, 7); g.fill();
      if (ativo) { g.strokeStyle = `rgba(${cor},.85)`; g.lineWidth = 1.5; g.beginPath(); g.arc(b.x, b.y, 33, T * 3, T * 3 + 1.9); g.stroke(); g.beginPath(); g.arc(b.x, b.y, 33, T * 3 + Math.PI, T * 3 + Math.PI + 1.2); g.stroke(); }
    }
    // partículas (pedidos indo, respostas voltando)
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i]; q.t += dt * q.v; if (q.t > 1) { parts.splice(i, 1); continue; } if (q.t < 0) continue;
      const n = L.nos[q.p]; if (!n) { parts.splice(i, 1); continue; }
      const k = curva(c, n), u = q.ida ? q.t : 1 - q.t, pt = ponto(c, k, n, u), a = Math.sin(q.t * Math.PI);
      g.beginPath(); g.arc(pt.x, pt.y, q.forte ? 3 : 2.2, 0, 7); g.fillStyle = `rgba(${q.cor},${a})`; g.fill();
      if (!red) { g.beginPath(); g.arc(pt.x, pt.y, 7, 0, 7); g.fillStyle = `rgba(${q.cor},${a * .15})`; g.fill(); }
    }
    // satélites: ferramentas em uso (reais), em volta do núcleo
    for (let i = sats.length - 1; i >= 0; i--) {
      const s = sats[i], vida = s.fim ? 1 - (agora - s.fim) / 2500 : Math.min(1, (agora - s.t0) / 300); if (s.fim && vida <= 0) { sats.splice(i, 1); continue; }
      const ang = s.a + (red ? 0 : Math.sin(T * .3) * .06), rr = R * 2.25, p = { x: c.x + Math.cos(ang) * rr * 1.2, y: c.y + Math.sin(ang) * rr };
      g.globalAlpha = Math.max(0, vida); g.strokeStyle = `rgba(${IDC},.35)`; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]);
      g.font = '10.5px Inter,system-ui'; const tw = g.measureText(s.nome).width + 26;
      g.fillStyle = 'rgba(5,10,20,.82)'; g.strokeStyle = s.fim ? (s.ok ? 'rgba(77,255,176,.7)' : 'rgba(255,77,109,.7)') : `rgba(${IDC},.7)`;
      g.beginPath(); g.roundRect(p.x - tw / 2, p.y - 10, tw, 20, 10); g.fill(); g.stroke();
      g.fillStyle = '#e6eefb'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((s.fim ? (s.ok ? '✓ ' : '✕ ') : '🔧 ') + s.nome, p.x, p.y + .5); g.globalAlpha = 1;
    }
    // núcleo
    const A = atividade, Rb = R * eb;
    const halo = g.createRadialGradient(c.x, c.y, Rb * .2, c.x, c.y, Rb * (2.6 + A * .6));
    halo.addColorStop(0, `rgba(${ID},${.28 + A * .25})`); halo.addColorStop(.45, `rgba(${ID},${.08 + A * .08})`); halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo; g.beginPath(); g.arc(c.x, c.y, Rb * 3.2, 0, 7); g.fill();
    const vel = red ? .3 : 1;
    const anel = (r, segs, larg, gira, alfa, lw) => { for (let i = 0; i < segs; i++) { const a0 = gira + i * (Math.PI * 2 / segs); g.beginPath(); g.arc(c.x, c.y, r, a0, a0 + (Math.PI * 2 / segs) * larg); g.strokeStyle = `rgba(${IDC},${alfa})`; g.lineWidth = lw; g.stroke(); } };
    anel(Rb * 1.32, 8, .62, T * (.15 + A * .9) * vel, .32 + A * .4, 1.6);
    anel(Rb * 1.55, 48, .18, -T * (.07 + A * .3) * vel, .2 + A * .25, 1);
    anel(Rb * 1.13, 3, .28, T * (.4 + A * 1.4) * vel, .55 + A * .35, 2.4);
    // esfera neural
    const rot = T * (.25 + A * .8) * vel, cs = Math.cos(rot), sn = Math.sin(rot), ct = Math.cos(.4), st = Math.sin(.4);
    const pj = esfera.map(([x, y, z]) => { const X = x * cs + z * sn, Z = -x * sn + z * cs, Y = y * ct - Z * st, Z2 = y * st + Z * ct; return { x: c.x + X * Rb * .82, y: c.y + Y * Rb * .82, z: Z2 }; });
    if (S.anim === 'normal') { g.lineWidth = .6; for (let i = 0; i < pj.length; i++) for (let j = i + 1; j < pj.length; j++) { const dx = pj[i].x - pj[j].x, dy = pj[i].y - pj[j].y, d2 = dx * dx + dy * dy; if (d2 < (Rb * .42) ** 2) { g.strokeStyle = `rgba(${IDC},${(.08 + A * .14) * (1 - d2 / (Rb * .42) ** 2) * (1 + (pj[i].z + pj[j].z) / 4)})`; g.beginPath(); g.moveTo(pj[i].x, pj[i].y); g.lineTo(pj[j].x, pj[j].y); g.stroke(); } } }
    for (const q of pj) { g.beginPath(); g.arc(q.x, q.y, 1.1 + (q.z + 1) * .9, 0, 7); g.fillStyle = `rgba(${IDC},${.25 + (q.z + 1) * .32})`; g.fill(); }
    const nuc = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, Rb * .55); const bat = .75 + .25 * Math.sin(T * (1.6 + A * 3));
    nuc.addColorStop(0, `rgba(255,248,225,${.85 * bat})`); nuc.addColorStop(.35, `rgba(${IDC},${.55 * bat})`); nuc.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = nuc; g.beginPath(); g.arc(c.x, c.y, Rb * .55, 0, 7); g.fill();
    // aguardando aprovação: anel âmbar respirando
    if (aguardando) { const a = .5 + .5 * Math.sin(T * 2.4); g.strokeStyle = `rgba(255,181,71,${.3 + a * .45})`; g.lineWidth = 2; g.beginPath(); g.arc(c.x, c.y, Rb * (1.8 + a * .08), 0, 7); g.stroke(); }
    // ondas: início / conclusão / falha / aprovação
    for (let i = pulsos.length - 1; i >= 0; i--) { const p = pulsos[i], k = (agora - p.t0) / 1500; if (k >= 1) { pulsos.splice(i, 1); continue; } g.strokeStyle = `rgba(${p.cor === 'id' ? IDC : p.cor},${(1 - k) * .7})`; g.lineWidth = 2.5 * (1 - k) + .5; g.beginPath(); g.arc(c.x, c.y, Rb * (1.05 + k * 2.4), 0, 7); g.stroke(); }
  }
  function laco(agora) {
    raf = 0;
    if (!S.aberto || document.hidden || S.anim === 'desligadas') return;
    const minDt = S.anim === 'reduzidas' ? 1000 / 24 : 0;
    if (agora - ultimo >= minDt) { const dt = Math.min(.1, (agora - (ultimo || agora)) / 1000); ultimo = agora; desenhar(agora, dt); }
    raf = requestAnimationFrame(laco);
  }
  const iniciaLaco = () => { if (!raf && S.aberto) { ultimo = 0; raf = requestAnimationFrame(laco); } };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) iniciaLaco(); });
  new ResizeObserver(() => { if (S.aberto) { layout(); if (S.est) renderNos(); if (S.anim === 'desligadas') desenhar(performance.now(), 0); } }).observe($('ctlPalco'));

  function aplicarAnim() {
    raiz.classList.remove('anim-normal', 'anim-reduzidas', 'anim-desligadas'); raiz.classList.add('anim-' + S.anim);
    $('ctlAnim').textContent = { normal: '✦ normal', reduzidas: '✧ reduzidas', desligadas: '○ sem animação' }[S.anim];
    dimensionar(); if (S.anim === 'desligadas') { cancelAnimationFrame(raf); raf = 0; S.abertoEm = 0; desenhar(performance.now(), 0); } else iniciaLaco();
  }
  $('ctlAnim').onclick = async () => { S.anim = { normal: 'reduzidas', reduzidas: 'desligadas', desligadas: 'normal' }[S.anim]; aplicarAnim(); try { await sys('central_config', { animacoes: S.anim }); } catch (_) {} };
  $('ctlPer').onchange = () => { S.periodo = $('ctlPer').value; carregar(); };
  $('ctlExp').onclick = () => { raiz.classList.toggle('exp'); try { if (!document.fullscreenElement) raiz.requestFullscreen && raiz.requestFullscreen().catch(() => {}); else document.exitFullscreen(); } catch (_) {} setTimeout(layout, 300); };
  $('ctlX').onclick = () => fechar();
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.aberto) { if ($('ctlDet').classList.contains('on')) { $('ctlDet').classList.remove('on'); S.det = null; } else fechar(); e.stopPropagation(); } }, true);

  /* ---------------- abrir / fechar ---------------- */
  let relT = null;
  function abrir() {
    if (S.aberto) return { aberto: true };
    for (const o of document.querySelectorAll('.side.open')) if (o.id !== 'drawer') o.classList.remove('open');
    S.aberto = true; window.__centralAberta = true; S.abertoEm = performance.now();
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && S.anim === 'normal') S.anim = 'reduzidas';
    raiz.classList.add('on'); layout();
    const rel = () => { $('ctlRel').textContent = new Date().toLocaleTimeString('pt-BR'); document.querySelectorAll('#ctl [data-dec]').forEach(el => { if (el.dataset.dec) el.textContent = dur(Date.now() - Date.parse(el.dataset.dec)); }); };
    rel(); relT = setInterval(rel, 1000);
    carregar().then(() => { aplicarAnim(); iniciaLaco(); });
    clearInterval(pollT); pollT = setInterval(incremental, 1500);
    return { aberto: true };
  }
  function fechar() {
    S.aberto = false; window.__centralAberta = false; raiz.classList.remove('on', 'exp');
    clearInterval(pollT); clearInterval(relT); cancelAnimationFrame(raf); raf = 0; parts.length = 0; pulsos.length = 0; sats.length = 0;
    try { if (document.fullscreenElement === raiz) document.exitFullscreen(); } catch (_) {}
  }
  window.novaCentral = { abrir, fechar, get aberta() { return S.aberto; } };
  const bt = $('btnCentral'); if (bt) bt.onclick = () => abrir();
  (window.__novaCmdHandlers ||= {}).central_abrir = () => abrir();

  /* =====================================================================
     4) PARA A IA: abrir, apelidos (e ela conhece os apelidos na conversa)
     ===================================================================== */
  window.__novaApelidos = {};
  sys('central_config', {}).then(r => { S.anim = r.animacoes || 'normal'; S.apelidos = r.apelidos || {}; window.__novaApelidos = { ...S.apelidos }; }).catch(() => {});
  if (typeof LOCAL_TOOLS !== 'undefined') {
    LOCAL_TOOLS.abrir_central_controle = async () => { abrir(); const r = S.est || await sys('central_estado', {}).catch(() => null); return { aberta: true, estado: r && r.geral && r.geral.rotulo, instrucao: 'Diga em 1 frase que a Central de Controle está aberta e o estado geral.' }; };
    LOCAL_TOOLS.central_apelido = async a => { const r = await sys('central_apelido', a); if (r.apelido) S.apelidos[r.agente] = r.apelido; else delete S.apelidos[r.agente]; window.__novaApelidos = { ...S.apelidos }; if (S.aberto) render(); return { ...r, instrucao: 'Confirme em 1 frase o novo apelido (ou que voltou ao nome original).' }; };
  }
  if (typeof TOOL_DECLS !== 'undefined') TOOL_DECLS.push(
    { name: 'abrir_central_controle', description: 'Abre a CENTRAL DE CONTROLE: sala de comando com o núcleo da NOVA, as IAs/provedores (Groq, Gemini, OpenRouter, Claude Code, ChatGPT), execuções ao vivo, especialistas, missões, feed e estatísticas.', parameters: { type: 'OBJECT', properties: {} } },
    { name: 'central_apelido', description: 'Dá um APELIDO a um agente: provedor (Groq, Gemini, OpenRouter, Claude Code, Codex, ChatGPT) ou especialista. "chama o Groq de Faísca". Apelido vazio volta ao nome original.', parameters: { type: 'OBJECT', properties: { agente: { type: 'STRING', description: 'nome real ou apelido atual' }, apelido: { type: 'STRING' } }, required: ['agente'] } });
  if (typeof ACTION_LABEL !== 'undefined') Object.assign(ACTION_LABEL, { abrir_central_controle: 'Abrindo a Central de Controle', central_apelido: 'Mudando o apelido' });
  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function () {
      const ap = Object.entries(window.__novaApelidos || {});
      return _b.apply(this, arguments) + '\nCENTRAL DE CONTROLE: "abre a central de controle" → abrir_central_controle; "chama o Groq de X" → central_apelido.' +
        (ap.length ? '\nAPELIDOS DOS AGENTES (o usuário pode usar estes nomes): ' + ap.map(([k, v]) => `${v} = ${k.startsWith('esp:') ? 'especialista ' + k.slice(4).replace(/\.md$/, '') : realP(k)}`).join('; ') + '.' : '');
    };
  }
})();
