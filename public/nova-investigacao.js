/* NOVA — MOTOR DE INVESTIGAÇÃO (pesquisa profunda/exaustiva dos especialistas e "faça uma análise completa de…").
   Etapas reais, cada uma registrada (dá para retomar quando a cota grátis acaba no meio):
     1) plano por frentes (adaptado ao assunto; teto por nível, não meta)  2) buscas, uma por vez, com pausa e espera no 429
     3) lacunas, contradições e dados a conferir  4) buscas complementares + conferência em fonte oficial/independente
     5) análise cruzada das evidências  6) relatório escrito SEÇÃO POR SEÇÃO (sem limite de linhas)
     7) resumo executivo + conclusões  8) comparação com a pesquisa anterior do mesmo especialista
     9) relatório completo salvo em .md (Documentos\NOVA Relatórios) — no histórico fica só o resumo + o arquivo.
   Só usa as IAs grátis da NOVA (Groq/Gemini e a busca do Google pelo Gemini). Não inventa fonte: as fontes do relatório
   são só as que as buscas devolveram. Interrompida (cota, você parou, erro): salva o que achou como INCOMPLETA.
   O mesmo arquivo roda nos testes (Node) com dependências falsas: criarMotor({ ia, buscar, sys, espera, agora, prog }). */
(function (raiz) {
  const NIVEIS = {
    // ia = teto de chamadas de IA (plano, lacunas, análise, capítulos, fechamento); lote = perguntas por busca agrupada
    profunda: { inicial: 12, compl: 4, conf: 3, frentes: 6, secoes: 10, ia: 20, lote: 3, rotulo: 'profunda' },
    exaustiva: { inicial: 20, compl: 6, conf: 5, frentes: 8, secoes: 14, ia: 32, lote: 3, rotulo: 'exaustiva' },
  };
  const N = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const FIN = /\b(bolsa|b3|ibovespa|acoes|acao|mercado financeiro|investiment\w*|dividend\w*|fiis?|fundos imobiliarios|renda variavel|cotac\w*|selic|valuation|small caps?)\b/;
  const json = t => { const m = String(t || '').match(/\{[\s\S]*\}|\[[\s\S]*\]/); if (!m) return null; try { return JSON.parse(m[0]); } catch (_) { try { return JSON.parse(m[0].replace(/,\s*([}\]])/g, '$1')); } catch (__) { return null; } } };
  // falha passageira (servidor demorou, sem conexão, sobrecarregado): tenta de novo com menos material
  const ehPassageiro = e => !!(e && !ehCotaX(e) && ([500, 502, 503, 504].includes(+e.status) || /demorou demais|sem conex|timeout|timed out|overloaded|high demand|unavailable|fetch failed|econnreset|socket hang up|voltou vazia/i.test(e.message || '')));
  const ehCotaX = e => ehCota(e);
  const ehCota = e => !!(e && (e.cota || e.status === 429 || /\b429\b|quota|rate.?limit|limite por minuto|resource.?exhausted|exhausted|too many requests/i.test(e.message || '')));
  // quanto o serviço mandou esperar (Groq: "try again in 7m12s"; Gemini: "retry in 37.6s"; ou o campo esperaMs/Retry-After)
  function esperaDe(e) {
    if (!e) return null; if (+e.esperaMs > 0) return +e.esperaMs; if (+e.retryAfter > 0) return +e.retryAfter * 1000;
    const m = String(e.message || '').match(/(?:try again|retry)\s+in\s+(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*([\d.]+)?\s*s?/i);
    if (m && (m[1] || m[2] || m[3])) return Math.round(((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000);
    return null;
  }
  // evidências: domínio, endereço normalizado, conteúdo repetido
  function normUrl(u) { try { const x = new URL(u); x.hash = ''; [...x.searchParams.keys()].filter(k => /^(utm_|fbclid|gclid|ref$|src$)/i.test(k)).forEach(k => x.searchParams.delete(k)); return (x.hostname.replace(/^www\./, '').toLowerCase() + x.pathname.replace(/\/+$/, '') + (x.search || '')).slice(0, 300); } catch (_) { return String(u || ''); } }
  function dominio(l) { try { const h = new URL(l.url).hostname.replace(/^www\./, ''); if (!/vertexaisearch|google\./.test(h)) return h.toLowerCase(); } catch (_) {} return String(l.titulo || '').toLowerCase().replace(/^www\./, '').trim(); }
  const palavras = t => new Set(N(t).split(/\W+/).filter(w => w.length > 3));
  function parecido(a, b) { const A = palavras(a), B = palavras(b); if (A.size < 15 || B.size < 15) return 0; let i = 0; for (const w of A) if (B.has(w)) i++; return i / (A.size + B.size - i); }
  function classificar(a) {
    const ds = [...new Set([...(a.links || []).map(dominio), ...(a.fontes || []).map(f => String(f).toLowerCase())].filter(Boolean))];
    a.dominios = ds.slice(0, 8);
    a.classe = !ds.length ? 'não confirmada (sem fonte)' : ds.some(x => OFICIAL.test(x)) ? 'fato confirmado (fonte oficial)' : ds.length >= 2 ? 'confirmada por fontes independentes' : 'uma fonte só (a confirmar)';
    return a;
  }
  const OFICIAL = /(b3\.com\.br|\bb3\b|cvm\.gov|\bcvm\b|bcb\.gov|banco central|ibge|tesouro|anbima|gov\.br|\bri\.|relac\w* com investidores|investidores\.|\bipea\b|receita federal|planalto)/i;
  const IMPRENSA = /(valor|infomoney|estadao|folha|g1|globo|uol|exame|reuters|bloomberg|cnn|moneytimes|investing|seudinheiro|einvestidor|bmc ?news|istoe|veja|forbes|financial times|wsj|cnbc|marketwatch|xp|btg|itau|bradesco|suno|status ?invest|fundamentus|tradingview|google finance|yahoo)/i;
  function confianca(f) { const s = (f.titulo || '') + ' ' + (f.url || ''); return OFICIAL.test(s) ? 'alta (fonte oficial)' : IMPRENSA.test(s) ? 'média (imprensa/portal)' : 'a confirmar'; }
  const SECOES_FIN = ['Cenário econômico', 'Visão geral do mercado', 'Análise dos índices', 'Análise setorial', 'Análise das principais empresas', 'Notícias relevantes', 'Análise técnica', 'Riscos identificados', 'Oportunidades que merecem acompanhamento', 'Cenários possíveis'];
  const SECOES_GERAL = ['Contexto', 'Principais achados', 'Análise', 'Riscos e pontos de atenção', 'Oportunidades', 'Cenários possíveis'];
  const METODO_FIN = 'É uma análise financeira: mercado brasileiro, com a B3 como mercado principal e os fatores internacionais que o influenciam. Frentes típicas (adapte ao pedido, não force as que não importam): Cenário econômico (Selic, IPCA, PIB, desemprego, câmbio, juros futuros, política fiscal e dívida, Banco Central, economia e juros dos EUA, commodities); Desempenho da bolsa (Ibovespa, índices da B3, volume, volatilidade, tendências, comparação com índices de fora); Setores (bancos, energia, petróleo, mineração, varejo, tecnologia, saneamento, construção, agro); Empresas (resultados recentes, receita, lucro, margens, endividamento, geração de caixa, dividendos, P/L, P/VP, ROE; inclua também empresas menores quando houver evidência); Notícias e acontecimentos (resultados trimestrais, Copom, mudanças regulatórias, fusões); Riscos e oportunidades para acompanhar. Seções sugeridas: ' + SECOES_FIN.join('; ') + '.';

  function criarMotor(d) {
    const espera = d.espera || (ms => new Promise(r => setTimeout(r, ms)));
    const agora = d.agora || (() => new Date());
    const pausa = d.pausa == null ? 1500 : d.pausa;
    const ESPERAS = d.esperasCota || [20000, 60000];
    function hojeTxt() { return agora().toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }

    // chamada com espera quando a IA grátis responde "limite" (429): espera 20 s, depois 60 s; na 3ª desiste (a investigação pausa)
    async function comCota(fn, aviso) {
      for (let t = 0; ; t++) {
        try { return await fn(); }
        catch (e) {
          const pedido = ehCota(e) ? esperaDe(e) : null;
          // o serviço mandou esperar mais de 90 s: não fica insistindo — a investigação pausa e volta na hora certa
          if (!ehCota(e) || t >= ESPERAS.length || (pedido && pedido > 90000)) { if (ehCota(e)) { e.cota = true; e.esperaMs = pedido; } throw e; }
          const ms = pedido || ESPERAS[t];
          if (aviso) await aviso(`⏳ limite das IAs grátis: espero ${Math.round(ms / 1000)} s${pedido ? ' (tempo pedido pelo serviço)' : ''} e tento de novo`);
          await espera(ms);
        }
      }
    }

    async function investigar(o = {}) {
      const tok = o.token || {};
      const parou = () => !!(tok.cancelado || tok.pausar);
      const dono = 'm' + Math.random().toString(36).slice(2, 10);
      let e;
      if (o.id) e = await d.sys('investigacao_ver', { id: o.id });
      else { const m = await d.sys('investigacao_criar', { objetivo: o.objetivo, nivel: o.nivel, titulo: o.titulo, especialista: o.especialista, limite_buscas: o.limite_buscas, fontes_prioritarias: o.fontes }); e = await d.sys('investigacao_ver', { id: m.id }); }
      e.fila ||= []; e.achados ||= []; e.secoes ||= {}; e.lacunas ||= []; e.contradicoes ||= []; e.erros ||= [];
      await d.sys('investigacao_tomar', { id: e.id, dono });   // recusa se já estiver rodando (sem execução duplicada)
      e.status = 'em_andamento'; e.motivo = '';
      e.consumo ||= { buscas: 0, do_cache: 0, chamadas_ia: 0, tokens_estimados: 0 };
      const cfg = NIVEIS[e.nivel] || NIVEIS.profunda;
      const lim = Math.min(e.limite_buscas || 99, cfg.inicial + cfg.compl + cfg.conf);
      const fin = FIN.test(N(e.objetivo));
      const maxIA = (e.orcamento && e.orcamento.max_ia) || cfg.ia;
      e.orcamento = { max_buscas: lim, max_ia: maxIA, lote: cfg.lote };
      const salvar = patch => d.sys('investigacao_salvar', { id: e.id, dono, consumo: e.consumo, orcamento: e.orcamento, ...patch });
      const fontesUnicas = () => { const m = new Map(); for (const a of e.achados) for (const l of (a.links || [])) { const k = l.url || l.titulo; if (!k) continue; const x = m.get(k) || { titulo: l.titulo || '', url: l.url || '', frentes: new Set() }; x.frentes.add(a.frente || ''); m.set(k, x); }
        for (const a of e.achados) for (const t of (a.fontes || [])) if (![...m.values()].some(x => N(x.titulo) === N(t))) m.set('t:' + t, { titulo: t, url: '', frentes: new Set([a.frente || '']) });
        return [...m.values()].map(x => ({ ...x, frentes: [...x.frentes].filter(Boolean) })); };
      const frentes = () => ((e.plano && e.plano.frentes) || []).map(f => f.nome);
      const stats = busca => ({ estado: 'em_andamento', do_cache: e.consumo.do_cache, chamadas_ia: e.consumo.chamadas_ia, max_ia: maxIA, tokens_estimados: e.consumo.tokens_estimados,
        secoes_feitas: Object.keys(e.secoes).length, secoes_total: ((e.plano && e.plano.secoes) || []).length, fase: e.fase, busca_atual: busca || '', buscas_planejadas: e.achados.length + e.fila.length, buscas_feitas: e.achados.length, buscas_ok: e.achados.filter(a => a.ok).length, fontes: fontesUnicas().length,
        frentes: frentes(), frentes_feitas: frentes().filter(n => e.achados.some(a => a.frente === n) && !e.fila.some(q => q.frente === n)), lacunas: e.lacunas.slice(0, 8) });
      const prog = (etapa, busca) => Promise.resolve(o.prog && o.prog(etapa, stats(busca), e.id)).catch(() => {});
      const avisoCota = t => prog(t);
      // toda chamada de IA passa aqui: confere o orçamento, conta e estima tokens (caracteres ÷ 4 — estimativa, não medição)
      const ia = async (sys, txt) => {
        checa();
        if (e.consumo.chamadas_ia >= maxIA) throw Object.assign(new Error(`Orçamento desta investigação acabou (${maxIA} chamadas de IA).`), { orcamento: true });
        e.consumo.chamadas_ia++;
        let r, t = String(txt);
        for (let k = 0; ; k++) {
          try { r = await comCota(() => d.ia(sys, t), avisoCota); break; }
          catch (err) {
            if (!ehPassageiro(err) || k >= 2) { if (ehPassageiro(err)) err.transitorio = true; throw err; }
            // menos material na próxima tentativa: mantém o começo (pedido) e o fim (instruções), corta o meio
            const alvo = Math.round(String(txt).length * (k === 0 ? 0.6 : 0.35)), ini = Math.round(alvo * 0.4);
            if (String(txt).length > 3000) t = String(txt).slice(0, ini) + '\n[… parte do material omitida para a IA responder a tempo; está guardada no arquivo …]\n' + String(txt).slice(-(alvo - ini));
            await prog(`⏳ a IA demorou/falhou; tento de novo${String(txt).length > 3000 ? ' com menos material' : ''}`);
            await espera(k === 0 ? 4000 : 10000);
          }
        }
        e.consumo.tokens_estimados += Math.round((String(sys).length + String(txt).length + String(r).length) / 4);
        return r;
      };
      const checa = () => { if (tok.cancelado) throw Object.assign(new Error('Cancelada por você.'), { parado: true, cancelado: true }); if (tok.pausar) throw Object.assign(new Error('Pausada por você.'), { parado: true, pausado: true }); };
      // etapas opcionais (lacunas, análise cruzada) só entram se sobrar orçamento para os capítulos e o fechamento
      const sobraIA = () => maxIA - e.consumo.chamadas_ia - ((((e.plano && e.plano.secoes) || []).filter(x => !e.secoes[x]).length) + 2);
      e.pulos ||= [];

      try {
        /* 1) plano */
        if (!e.plano) {
          await prog('Planejando a investigação');
          checa();
          const p = json(await ia('Você planeja investigações na internet para um relatório profissional. Responda SÓ com JSON válido, sem comentários.',
            `Hoje: ${hojeTxt()}.\nPedido: """${e.objetivo}"""\nNível: ${cfg.rotulo}. Teto: ${cfg.frentes} frentes e ${Math.min(cfg.inicial, lim)} perguntas no total — use MENOS se o assunto for simples (não encha linguiça; amplo como "a bolsa toda" pede perto do teto).\n${fin ? METODO_FIN + '\n' : ''}${e.fontes_prioritarias ? 'Fontes que ele prefere: ' + e.fontes_prioritarias + '.\n' : ''}Cada pergunta deve buscar algo DIFERENTE (nada de repetir a mesma busca com outras palavras), ser específica e pesquisável no Google, em português. Não invente ano.\nFormato: {"titulo": "título do relatório", "escopo": "o que entra e o que fica de fora", "frentes": [{"nome": "...", "perguntas": ["..."]}], "secoes": ["seções de análise do relatório, na ordem"]}`)) || {};
          let fr = (Array.isArray(p.frentes) ? p.frentes : []).map(f => ({ nome: String(f.nome || 'Geral').slice(0, 80), perguntas: (Array.isArray(f.perguntas) ? f.perguntas : []).map(q => String(q).trim()).filter(q => q.length > 8) })).filter(f => f.perguntas.length).slice(0, cfg.frentes);
          if (!fr.length) fr = [{ nome: 'Visão geral', perguntas: [e.objetivo, `Notícias recentes e contexto: ${e.objetivo}`, `Riscos, oportunidades e o que acompanhar: ${e.objetivo}`] }];
          // sem repetição (mesma pergunta com outras palavras) e dentro do teto
          const vistos = new Set(), fila = [];
          const chave = q => N(q).replace(/\b(o|a|os|as|de|da|do|das|dos|e|em|no|na|para|com|hoje|atual|atuais|qual|quais|como|esta|estao)\b/g, '').replace(/\W+/g, ' ').trim();
          const maxQ = Math.min(cfg.inicial, lim), maxLen = Math.max(...fr.map(f => f.perguntas.length));
          for (let i = 0; i < maxLen && fila.length < maxQ; i++) for (const f of fr) {   // alterna entre as frentes: o teto não corta uma frente inteira
            const q = f.perguntas[i]; if (!q || fila.length >= maxQ) continue;
            const k = chave(q); if (vistos.has(k)) continue; vistos.add(k); fila.push({ q, frente: f.nome, tipo: 'inicial' });
          }
          let secoes = (Array.isArray(p.secoes) ? p.secoes : []).map(s => String(s).replace(/^\d+[.)]\s*/, '').trim()).filter(s => s.length > 2 && !/^(capa|t[ií]tulo|data|objetivo|resumo|metodologia|conclus|limita|fontes|refer)/i.test(N(s))).slice(0, cfg.secoes);
          if (secoes.length < 2) secoes = fin ? SECOES_FIN.slice(0, cfg.secoes) : SECOES_GERAL;
          e.plano = { frentes: fr.map(f => ({ nome: f.nome, perguntas: f.perguntas })), secoes, escopo: String(p.escopo || '').slice(0, 1200) };
          e.titulo = String(p.titulo || e.titulo || e.objetivo).slice(0, 120); e.escopo = e.plano.escopo; e.fila = fila; e.fase = 'buscas'; e.tipo_assunto = fin ? 'financeiro' : 'geral';
          await salvar({ plano: e.plano, titulo: e.titulo, escopo: e.escopo, fila: e.fila, fase: e.fase, tipo_assunto: e.tipo_assunto });
        }

        /* 2) e 4) buscas, uma por vez */
        // guarda o achado com a origem, classifica pela fonte e marca conteúdo repetido (não entra duas vezes na análise)
        const registrar = (it, r, extra = {}) => {
          const a = classificar({ ...it, id: 'E' + (e.achados.length + 1), ok: String(r.texto || '').length > 40, texto: String(r.texto || '').slice(0, 20000),
            links: [...new Map((r.links || []).map(l => [normUrl(l.url) || l.titulo, l])).values()].slice(0, 10), fontes: (r.fontes || []).slice(0, 8), via: r.via || '', quando: agora().toISOString(), ...extra });
          if (a.ok) { const igual = e.achados.find(b => b.ok && !b.repetido && parecido(a.texto, b.texto) > 0.8); if (igual) { a.repetido = igual.id; a.ok = false; a.erro = 'conteúdo igual ao de ' + igual.id; } }
          e.achados.push(a); return a;
        };
        const PEDIDO = `Para cada dado: o número, a DATA de referência e de qual fonte veio. Diga claramente o que é fato confirmado, expectativa de mercado ou opinião de analista. Cotações: diga a data/hora (podem estar atrasadas). Se não encontrar, diga que não encontrou. Não invente.`;
        async function rodarFila(rot) {
          while (e.fila.length) {
            checa();
            if (e.achados.length >= lim) { e.pulou = (e.pulou || []).concat(e.fila.map(x => x.q)); e.fila = []; await salvar({ fila: [] }); break; }
            const it = e.fila[0];
            // 1) cache válido? (cotação 3 h, notícia 24 h, indicador 7 dias, conceito 30 dias) — não gasta busca
            const tira = x => { const k = e.fila.indexOf(x); if (k >= 0) e.fila.splice(k, 1); };
            const doCache = async x => { if (o.forcar) return false; let c = null; try { c = await d.sys('investigacao_cache_buscar', { q: x.q }); } catch (_) {} if (!(c && c.achou)) return false;
              tira(x); registrar(x, c, { cache: { quando: c.quando, tipo: c.tipo } }); e.consumo.do_cache++; return true; };
            if (await doCache(it)) { await salvar({ fila: e.fila, achados: e.achados }); continue; }
            // 2) lote: até N perguntas da MESMA frente numa busca só (menos chamadas); conferência vai sempre sozinha
            const lote = [it];
            if (!e.semLote && it.tipo !== 'conferencia') for (const x of e.fila.slice(1)) {
              if (lote.length >= cfg.lote || e.achados.length + lote.length >= lim) break;
              if (x.frente !== it.frente || x.tipo !== it.tipo) continue;
              if (await doCache(x)) continue;
              lote.push(x);
            }
            const n = e.achados.length + 1, tot = e.achados.length + e.fila.length;
            await prog(`${rot(it)} — busca ${n}${lote.length > 1 ? '–' + (n + lote.length - 1) : ''} de ${tot}`, lote.map(x => x.q).join(' | '));
            const pref = `Data de hoje: ${hojeTxt()}. ${e.fontes_prioritarias ? 'Prefira estas fontes: ' + e.fontes_prioritarias + '. ' : ''}`;
            const prompt = lote.length === 1 ? `${pref}Pesquise na internet e responda em português, em tópicos curtos e objetivos: ${it.q}\n${PEDIDO}`
              : `${pref}Pesquise na internet e responda em português cada pergunta SEPARADAMENTE, em tópicos curtos. Comece cada resposta com uma linha só com o marcador (### P1, ### P2…).\n${lote.map((x, k) => `P${k + 1}: ${x.q}`).join('\n')}\n${PEDIDO}`;
            try {
              const r = await comCota(() => d.buscar(prompt, lote.map(x => x.q).join(' ; ')), avisoCota);
              e.consumo.buscas++;
              if (lote.length === 1) { tira(it); const a = registrar(it, r); if (a.ok) d.sys('investigacao_cache_salvar', { q: it.q, texto: a.texto, links: a.links, fontes: a.fontes, via: a.via }).catch(() => {}); }
              else {
                const partes = String(r.texto || '').split(/^\s*#{1,4}\s*P(\d+)\b[^\n]*$/m); const por = {};
                for (let k = 1; k < partes.length; k += 2) por[+partes[k]] = (partes[k + 1] || '').trim();
                if (lote.every((x, k) => String(por[k + 1] || '').length > 40)) {
                  lote.forEach((x, k) => { tira(x); const a = registrar(x, { ...r, texto: por[k + 1] }, { lote: lote.length }); if (a.ok) d.sys('investigacao_cache_salvar', { q: x.q, texto: a.texto, links: a.links, fontes: a.fontes, via: a.via }).catch(() => {}); });
                } else { e.semLote = true; }   // a resposta não veio separada: volta a uma por vez (nada se perde, as perguntas continuam na fila)
              }
            } catch (err) {
              if (ehCota(err) || err.parado) throw err;
              if (lote.length > 1) e.semLote = true;
              else { tira(it); e.achados.push({ ...it, id: 'E' + (e.achados.length + 1), ok: false, erro: String(err.message || err).slice(0, 200), quando: agora().toISOString() }); }
            }
            await salvar({ fila: e.fila, achados: e.achados });
            if (e.fila.length) await espera(pausa);
          }
        }
        if (e.fase === 'buscas') {
          await rodarFila(it => `Pesquisando: ${it.frente}`);
          if (!e.achados.some(a => a.ok)) throw Object.assign(new Error('Nenhuma busca trouxe resultado (a busca pode estar fora do ar).'), { semDados: true });
          e.fase = 'lacunas'; await salvar({ fase: e.fase });
        }

        /* 3) lacunas, contradições e o que conferir */
        const digest = (max, por) => e.achados.filter(a => a.ok).map((a, i) => `[${i + 1}] (${a.frente}${a.tipo !== 'inicial' ? ' · ' + a.tipo : ''}) ${a.q}\n${a.texto.slice(0, por)}`).join('\n\n').slice(0, max);
        if (e.fase === 'lacunas' && sobraIA() < 1) { e.pulos.push('revisão de lacunas e conferência (orçamento de IA guardado para o relatório)'); e.fila = []; e.fase = 'complementar'; await salvar({ fila: [], fase: e.fase, pulos: e.pulos }); }
        if (e.fase === 'lacunas') {
          checa();
          await prog('Procurando lacunas, divergências e dados a conferir');
          const resto = Math.max(0, lim - e.achados.length);
          const r = json(await ia('Você revisa uma investigação em andamento. Responda SÓ com JSON válido.',
            `Pedido: """${e.objetivo}"""\nFrentes: ${frentes().join('; ')}\n\nACHADOS ATÉ AGORA:\n${digest(16000, 650)}\n\nIdentifique: informações que faltam, assuntos pouco explorados, divergências entre fontes, dados importantes que precisam de confirmação, empresas/setores/notícias que pedem aprofundamento. Só sugira busca quando houver motivo real (pode ser lista vazia). No máximo ${Math.min(cfg.compl, resto)} complementares e ${Math.min(cfg.conf, Math.max(0, resto - Math.min(cfg.compl, resto)))} conferências.\nFormato: {"lacunas": ["..."], "contradicoes": ["..."], "complementares": [{"pergunta": "...", "frente": "...", "motivo": "..."}], "conferir": [{"dado": "o dado com número e data", "pergunta": "..."}]}`)) || {};
          e.lacunas = (r.lacunas || []).map(String).slice(0, 12); e.contradicoes = (r.contradicoes || []).map(String).slice(0, 12);
          const ja = new Set(e.achados.map(a => N(a.q)));
          const comp = (r.complementares || []).filter(x => x && x.pergunta && !ja.has(N(x.pergunta))).slice(0, Math.min(cfg.compl, resto)).map(x => ({ q: String(x.pergunta), frente: String(x.frente || 'Complementar'), tipo: 'complementar', motivo: String(x.motivo || '') }));
          const conf = (r.conferir || []).filter(x => x && (x.pergunta || x.dado)).slice(0, Math.min(cfg.conf, Math.max(0, resto - comp.length)))
            .map(x => ({ q: `Confirme em fonte oficial (B3, Banco Central, IBGE, CVM, Tesouro ou relações com investidores) ou em duas fontes independentes: ${x.pergunta || x.dado}`, frente: 'Conferência', tipo: 'conferencia', dado: String(x.dado || '') }));
          e.fila = comp.concat(conf); e.fase = 'complementar';
          await salvar({ lacunas: e.lacunas, contradicoes: e.contradicoes, fila: e.fila, fase: e.fase });
        }
        if (e.fase === 'complementar') {
          await rodarFila(it => it.tipo === 'conferencia' ? 'Conferindo dados importantes' : 'Pesquisa complementar');
          e.fase = 'cruzada'; await salvar({ fase: e.fase });
        }

        /* 5) análise cruzada */
        if (e.fase === 'cruzada' && sobraIA() < 1) { e.pulos.push('análise cruzada (orçamento de IA guardado para o relatório)'); e.analise = ''; e.fase = 'secoes'; await salvar({ analise: '', fase: e.fase }); }
        if (e.fase === 'cruzada') {
          checa();
          await prog('Cruzando as evidências (relações, contradições, dados antigos)');
          e.analise = await ia('Você é um analista sênior. Escreve em português do Brasil, em Markdown, usando SÓ as evidências dadas. Não invente nada.',
            `Pedido: """${e.objetivo}"""\nContradições já vistas: ${e.contradicoes.join(' | ') || 'nenhuma'}\n\nEVIDÊNCIAS:\n${digest(18000, 900)}\n\nNão resuma busca por busca: raciocine sobre o CONJUNTO. Escreva com estes subtítulos (###): "Como os achados se relacionam" (ex.: ação caiu + receita cresceu + dívida subiu → o que isso sugere), "Contradições e divergências entre fontes", "Dados antigos ou sem confirmação", "Relações de causa e efeito ainda não comprovadas", "Cuidados com conclusões precipitadas". Cite os números com data quando houver.`);
          e.fase = 'secoes'; await salvar({ analise: e.analise, fase: e.fase });
        }

        /* 6) relatório seção por seção (sem limite de linhas) */
        if (e.fase === 'secoes') {
          const secs = e.plano.secoes;
          for (let i = 0; i < secs.length; i++) {
            const s = secs[i]; if (e.secoes[s]) continue;
            checa();
            await prog(`Escrevendo o relatório: ${s} (${i + 1} de ${secs.length})`);
            const chaves = N(s + ' ' + (e.plano.frentes.find(f => N(s).includes(N(f.nome).split(' ')[0])) || {}).nome).split(/\W+/).filter(w => w.length > 3);
            const pont = a => chaves.reduce((t, w) => t + (N(a.q + ' ' + a.frente + ' ' + a.texto.slice(0, 600)).includes(w.slice(0, 6)) ? 1 : 0), 0);
            const ord = e.achados.filter(a => a.ok).map(a => [pont(a), a]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
            const mat = ord.map((a, k) => `[${a.frente}${a.tipo !== 'inicial' ? ' · ' + a.tipo : ''}] ${a.q}\n${a.texto.slice(0, k < 7 ? 1800 : 300)}${(a.fontes || []).length ? '\n(fontes: ' + a.fontes.join(', ') + ')' : ''}`).join('\n\n').slice(0, 15000);
            const tec = /t[eé]cnic/i.test(s) ? ' Só mostre RSI, MACD, médias móveis, suportes e resistências se o material trouxer esses números ou uma série histórica; senão diga claramente que não há dados históricos suficientes.' : '';
            const emp = /empresa/i.test(N(s)) ? ' Explique os critérios usados para escolher as empresas; deixe claro que é uma amostra (não a bolsa inteira); use tabela (código, setor, preço e data, P/L, P/VP, DY, ROE, dívida) só com os dados que existirem no material; aponte risco de liquidez em empresas pequenas.' : '';
            const op = /oportun|cenario/i.test(N(s)) ? ' Para cada item: motivo, indicadores, pontos positivos e negativos, riscos, eventos futuros conhecidos, horizonte, o que falta confirmar e o que invalidaria a hipótese. Nunca apresente como lucro garantido ou recomendação de compra.' : '';
            e.secoes[s] = await ia(`Você escreve UMA seção de um relatório profissional em português do Brasil, em Markdown (use tabelas quando ajudarem a comparar, e listas). Use SÓ o material dado. Não invente números, datas, empresas nem fontes; quando faltar dado, escreva "não encontrado nas pesquisas". Para números importantes, diga a data de referência e a fonte entre parênteses quando o material trouxer. Separe fato confirmado, expectativa de mercado, opinião de analista e hipótese (marque com "Hipótese:"). Explique termos técnicos em poucas palavras. Não repita conteúdo de outras seções nem encha para ficar maior. Comece direto pelo conteúdo, sem repetir o título.${fin ? ' É análise, não recomendação de investimento: não diga para comprar ou vender.' : ''}${tec}${emp}${op}`,
              `Relatório: ${e.titulo}\nSeção: ${s}\nOutras seções: ${secs.filter(x => x !== s).join('; ')}\n\nANÁLISE CRUZADA (para usar como guia):\n${String(e.analise || '').slice(0, 3000)}\n\nMATERIAL:\n${mat}`);
            await salvar({ secoes: e.secoes });
          }
          e.fase = 'final'; await salvar({ fase: e.fase });
        }

        /* 7) resumo executivo + conclusões; 8) o que mudou desde a última */
        checa();
        await prog('Escrevendo o resumo executivo e as conclusões');
        const blocos = e.plano.secoes.map(s => `## ${s}\n${String(e.secoes[s] || '').slice(0, 1400)}`).join('\n\n').slice(0, 16000);
        const fecho = await ia('Você fecha um relatório profissional em português do Brasil, em Markdown, usando SÓ o que está nas seções. Não invente.',
          `Relatório: ${e.titulo}\n\n${blocos}\n\nEscreva exatamente duas partes, com estes títulos:\n## Resumo executivo\n(6 a 10 tópicos com o essencial e os números principais, com data)\n## Conclusões\n(conclusões justificadas pelas evidências, pontos de atenção e o que acompanhar${fin ? '; sem recomendação de compra/venda' : ''})`);
        const pr = String(fecho).split(/^##\s*conclus\S*\s*$/im);
        const resumo = (pr[0] || '').replace(/^##\s*resumo executivo\s*$/im, '').trim() || String(fecho).slice(0, 1500);
        const conclusoes = (pr[1] || '').trim();
        let mudou = '';
        if (e.especialista) {
          try {
            const ant = await d.sys('investigacao_anterior', { especialista: e.especialista.arquivo, antes_de: e.id });
            if (ant && ant.existe) {
              checa();
              await prog('Comparando com a pesquisa anterior');
              const dt = new Date(ant.criado).toLocaleDateString('pt-BR');
              mudou = `## O que mudou desde a pesquisa de ${dt}\n\n` + await ia('Você compara duas edições do mesmo relatório. Português do Brasil, Markdown. Use SÓ os dois textos; não invente.',
                `RELATÓRIO ANTERIOR (${dt}):\n${String(ant.markdown).slice(0, 7000)}\n\nRELATÓRIO NOVO (${agora().toLocaleDateString('pt-BR')}):\n## Resumo executivo\n${resumo}\n## Conclusões\n${conclusoes}\n${blocos.slice(0, 6000)}\n\nCom estes subtítulos (###): "O que mudou", "Indicadores que melhoraram", "Indicadores que pioraram", "Notícias novas", "Oportunidades que perderam relevância", "Riscos que aumentaram", "Conclusões anteriores que não valem mais". Se não der para comparar algo, diga. Não repita o relatório.`);
            }
          } catch (err) { if (err.parado) throw err; mudou = ''; }
        }

        await prog('Validando as referências e salvando o relatório');
        const md = montar({ e, fin, resumo, conclusoes, mudou, fontes: fontesUnicas(), status: 'concluida' });
        const s = await d.sys('investigacao_relatorio_salvar', { id: e.id, markdown: md, resumo, status: 'concluida' });
        await salvar({ fase: 'feito', status: 'concluida', progresso: null, resumo, pulos: e.pulos });
        await prog('Relatório concluído');
        return { id: e.id, status: 'concluida', consumo: e.consumo, titulo: e.titulo, resumo, arquivo: s.arquivo, tamanho: md.length, fontes: fontesUnicas().map(f => f.titulo).filter(Boolean).slice(0, 12), buscas: e.achados.length };
      } catch (err) {
        // interrompida: guarda o que tem, marca INCOMPLETA, diz o que faltou (dá para retomar do mesmo ponto)
        const cota = ehCota(err), passageira = !cota && (err.transitorio || ehPassageiro(err)) && (e.auto_tentativas || 0) < 2;
        if (passageira) e.auto_tentativas = (e.auto_tentativas || 0) + 1;
        const retomar_em = cota && err.esperaMs ? new Date(agora().getTime() + err.esperaMs + 5000).toISOString() : passageira ? new Date(agora().getTime() + 10 * 60000).toISOString() : null;
        const status = err.cancelado ? 'cancelada' : err.pausado ? 'pausada' : cota ? 'aguardando_cota' : 'incompleta';
        const motivo = passageira ? `A IA grátis demorou demais ou ficou indisponível (${String(err.message || '').slice(0, 120)}). A NOVA tenta de novo sozinha às ${new Date(retomar_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, de onde parou.` : err.cancelado ? 'Cancelada por você.' : err.pausado ? 'Pausada por você. Dá para continuar de onde parou.' : cota ? `As IAs grátis chegaram no limite. ${retomar_em ? 'O serviço informou que libera às ' + new Date(retomar_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '; a NOVA continua sozinha nessa hora.' : 'O serviço não informou quando libera; dá para continuar depois.'} O que já foi pesquisado está guardado.` : String(err.message || err).slice(0, 300);
        const faltou = [...e.fila.map(x => 'busca: ' + x.q), ...((e.plano && e.plano.secoes) || []).filter(s => !e.secoes[s]).map(s => 'seção: ' + s)].concat(e.fase === 'lacunas' ? ['análise de lacunas'] : e.fase === 'cruzada' ? ['análise cruzada'] : []).slice(0, 40);
        e.erros.push({ quando: agora().toISOString(), fase: e.fase, motivo });
        await salvar({ status, motivo, faltou, retomar_em, auto_tentativas: e.auto_tentativas || 0, fila: e.fila, achados: e.achados, secoes: e.secoes, fase: e.fase, erros: e.erros.slice(-10), progresso: null, pulos: e.pulos }).catch(() => {});
        let arquivo = null, resumo = '';
        if (e.achados.some(a => a.ok)) {
          resumo = `Investigação ${status === 'cancelada' ? 'CANCELADA' : 'INCOMPLETA'} (parcial): ${motivo} Pesquisas com resultado: ${e.achados.filter(a => a.ok).length}.`;
          try { arquivo = (await d.sys('investigacao_relatorio_salvar', { id: e.id, markdown: montar({ e, fin, resumo, conclusoes: '', mudou: '', fontes: fontesUnicas(), status: 'incompleta', motivo, faltou }), resumo, status: 'incompleta' })).arquivo; } catch (_) {}
          await d.sys('investigacao_salvar', { id: e.id, dono, status, motivo }).catch(() => {});   // o arquivo parcial não muda o estado real
        }
        return { id: e.id, status, motivo, faltou, retomar_em, titulo: e.titulo, resumo: resumo || motivo, arquivo, buscas: e.achados.length, consumo: e.consumo };
      }
    }

    // compara dois relatórios salvos (Parte 2: "comparar duas pesquisas" na Central dos Especialistas)
    async function comparar(idA, idB, o = {}) {
      const [a, b] = await Promise.all([d.sys('investigacao_ler_relatorio', { id: idA, max: 9000 }), d.sys('investigacao_ler_relatorio', { id: idB, max: 9000 })]);
      const [va, vb] = [await d.sys('investigacao_ver', { id: idA }), await d.sys('investigacao_ver', { id: idB })];
      const [ant, nov] = Date.parse(va.criado) <= Date.parse(vb.criado) ? [[va, a], [vb, b]] : [[vb, b], [va, a]];
      const dt = x => new Date(x.criado).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      if (o.prog) o.prog('Comparando as duas pesquisas');
      const txt = await comCota(() => d.ia('Você compara duas pesquisas/relatórios. Português do Brasil, Markdown. Use SÓ os dois textos; não invente.',
        `PESQUISA A (${dt(ant[0])}): ${ant[0].titulo}\n${ant[1].markdown}\n\nPESQUISA B (${dt(nov[0])}): ${nov[0].titulo}\n${nov[1].markdown}\n\nCom estes subtítulos (###): "O que mudou", "Indicadores que melhoraram", "Indicadores que pioraram", "Notícias novas", "Oportunidades que perderam relevância", "Riscos que aumentaram", "Conclusões anteriores que não valem mais", "O que continua igual". Se algo não der para comparar (dados ausentes num dos dois), diga.`));
      const m = await d.sys('investigacao_criar', { objetivo: `Comparação: ${ant[0].titulo} (${dt(ant[0])}) × ${nov[0].titulo} (${dt(nov[0])})`, nivel: 'profunda', titulo: `Comparação — ${nov[0].titulo}`, especialista: nov[0].especialista, tipo: 'comparacao' });
      const md = `# Comparação de pesquisas\n\n| | |\n|---|---|\n| Pesquisa A | ${ant[0].titulo} — ${dt(ant[0])} |\n| Pesquisa B | ${nov[0].titulo} — ${dt(nov[0])} |\n| Feita em | ${hojeTxt()} |\n\n${txt}\n\n---\nArquivos comparados:\n- A: ${ant[1].arquivo}\n- B: ${nov[1].arquivo}\n`;
      const s = await d.sys('investigacao_relatorio_salvar', { id: m.id, markdown: md, resumo: String(txt).slice(0, 1500), status: 'concluida' });
      await d.sys('investigacao_salvar', { id: m.id, fase: 'feito' });
      return { id: m.id, arquivo: s.arquivo, markdown: md };
    }

    function montar({ e, fin, resumo, conclusoes, mudou, fontes, status, motivo, faltou }) {
      const ok = e.achados.filter(a => a.ok), por = t => e.achados.filter(a => a.tipo === t);
      const L = [];
      L.push(`# ${e.titulo}`, '');
      L.push(status === 'incompleta' ? `> ⚠ **RELATÓRIO INCOMPLETO** — ${motivo} Não trate como análise completa.` : '> Relatório de investigação da NOVA', '');
      L.push('| | |', '|---|---|', `| Data e horário | ${hojeTxt()} |`, `| Especialista | ${e.especialista ? e.especialista.nome : 'investigação avulsa'} |`, `| Nível | ${e.nivel} |`, `| Identificação | ${e.id} |`,
        `| Situação | ${status === 'incompleta' ? 'Incompleta' : 'Concluída'} |`, `| Pesquisas | ${e.achados.length} feitas (${ok.length} com resultado) · ${fontes.length} fontes |`, '');
      if (fin) L.push('> **Aviso:** material de pesquisa e análise. Não é recomendação de investimento personalizada, não promete rentabilidade e não substitui um profissional. Cotações podem estar atrasadas; confira os dados antes de decidir.', '');
      L.push('## Objetivo e escopo', '', e.objetivo, '', e.escopo ? '**Escopo:** ' + e.escopo : '', '');
      L.push('## Resumo executivo', '', resumo || '—', '');
      if (mudou) L.push(mudou, '');
      L.push('## Metodologia', '', `- **Plano:** ${(e.plano && e.plano.frentes || []).length} frentes — ${(e.plano && e.plano.frentes || []).map(f => f.nome).join('; ')}.`,
        `- **Etapas:** ${por('inicial').length} buscas iniciais, ${por('complementar').length} complementares (lacunas e divergências) e ${por('conferencia').length} de conferência em fonte oficial ou independente; depois, análise cruzada e relatório escrito seção por seção.`,
        `- **Busca:** Google pelo Gemini${e.achados.some(a => a.via === 'busca') ? ' e, quando a cota acabou, a busca da própria NOVA' : ''}; análise e redação pelas IAs grátis da NOVA (Groq/Gemini).`,
        `- **Consumo:** ${e.consumo.buscas} buscas na internet${e.consumo.do_cache ? ` + ${e.consumo.do_cache} respostas reaproveitadas do cache (com a data de quando foram obtidas)` : ''}${e.achados.some(a => a.lote) ? ', perguntas da mesma frente agrupadas na mesma busca' : ''}; ${e.consumo.chamadas_ia} chamadas de IA (orçamento ${e.orcamento.max_ia}); ~${e.consumo.tokens_estimados.toLocaleString('pt-BR')} tokens (estimativa por caracteres, não medição do provedor).`,
        ...(e.pulos.length ? [`- **Etapas puladas:** ${e.pulos.join('; ')}.`] : []),
        `- **Confiabilidade das fontes:** alta = órgão oficial (B3, CVM, Banco Central, IBGE, Tesouro, ANBIMA, relações com investidores); média = imprensa/portais; "a confirmar" = demais. Só aparecem fontes devolvidas pelas buscas.`, '');
      if (status === 'incompleta') {
        L.push('## Achados das pesquisas (sem a análise final)', '');
        for (const a of ok) L.push(`### ${a.frente}: ${a.q}`, '', a.texto, '');
        L.push('## O que faltou', '', ...(faltou || []).map(x => '- ' + x), '', 'Para continuar do mesmo ponto: na Central dos Especialistas, abra a investigação e clique em **Retomar**.', '');
      } else {
        for (const s of e.plano.secoes) L.push(`## ${s}`, '', String(e.secoes[s] || 'não escrita').trim(), '');
        L.push('## Análise cruzada das evidências', '', String(e.analise || '—').trim(), '');
        L.push('## Conclusões', '', conclusoes || '—', '');
      }
      const lim = ['- As buscas devolvem textos e títulos de fontes; a data de publicação de cada página nem sempre vem junto — quando um dado não traz data de referência, trate como não confirmado.',
        '- Os links de fonte podem passar por um redirecionamento do Google (é assim que a busca devolve).'];
      if (fin) lim.push('- Cotações e indicadores podem estar atrasados; não são valores em tempo real.', '- Análise técnica só aparece quando as buscas trouxeram os números; a NOVA não tem série histórica de preços própria.', '- As empresas analisadas são uma amostra, não a bolsa inteira.');
      const falhas = e.achados.filter(a => !a.ok); if (falhas.length) lim.push(`- ${falhas.length} busca(s) não trouxeram resultado: ${falhas.map(a => '"' + a.q.slice(0, 80) + '"').join('; ')}.`);
      if ((e.pulou || []).length) lim.push(`- Limite de buscas desta execução atingido; ficaram de fora: ${e.pulou.slice(0, 6).map(q => '"' + q.slice(0, 70) + '"').join('; ')}.`);
      const doCache = e.achados.filter(a => a.cache); if (doCache.length) lim.push(`- ${doCache.length} resposta(s) vieram do cache de pesquisas anteriores (dentro da validade do tipo de dado); a data de cada uma está no apêndice.`);
      if (e.lacunas.length) lim.push(`- Lacunas apontadas na revisão: ${e.lacunas.slice(0, 8).join('; ')}.`);
      if (e.contradicoes.length) lim.push(`- Divergências entre fontes: ${e.contradicoes.slice(0, 6).join('; ')}.`);
      L.push('## Limitações da pesquisa', '', ...lim, '');
      L.push('## Fontes e referências', '');
      if (fontes.length) { L.push('| # | Fonte | Link | Usada em | Confiança |', '|---|---|---|---|---|'); fontes.forEach((f, i) => L.push(`| ${i + 1} | ${String(f.titulo || '—').replace(/\|/g, '/')} | ${f.url ? `[abrir](${f.url})` : '—'} | ${(f.frentes || []).join(', ').replace(/\|/g, '/') || '—'} | ${confianca(f)} |`)); }
      else L.push('Nenhuma fonte foi devolvida pelas buscas: trate todos os dados como não confirmados.');
      L.push('', '## Apêndice — evidências coletadas', '', '| # | Frente | Pergunta | Classificação | Fontes | Obtida em |', '|---|---|---|---|---|---|');
      const dt = x => new Date(x).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      for (const a of e.achados) L.push(`| ${a.id || ''} | ${String(a.frente || '').replace(/\|/g, '/')}${a.tipo !== 'inicial' ? ' · ' + a.tipo : ''} | ${String(a.q).replace(/\|/g, '/').slice(0, 160)} | ${a.ok ? (a.classe || '—') : '✕ ' + String(a.erro || 'sem resultado').replace(/\|/g, '/')} | ${(a.dominios || []).join(', ').replace(/\|/g, '/') || '—'} | ${a.cache ? 'cache de ' + dt(a.cache.quando) : a.quando ? dt(a.quando) : '—'} |`);
      L.push('');
      return L.join('\n').replace(/\n{3,}/g, '\n\n');
    }

    return { investigar, comparar, _montar: montar };
  }

  const api = { criarMotor, NIVEIS, ehCota, confianca, FIN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  /* ---------- na tela da NOVA: liga o motor às IAs grátis e ao servidor ---------- */
  if (typeof window !== 'undefined' && typeof sysCall === 'function') {
    const sysW = async (n, a) => { const r = await sysCall(n, a || {}); const x = (r && r.result !== undefined ? r.result : r) || {}; if (x.error) throw new Error(x.error); return x; };
    const txt = parts => ((parts || []).filter(p => p && p.text && !p.thought).map(p => p.text).join('') || '').trim();
    const deps = o => ({
      sys: sysW,
      ia: async (s, t) => { if (typeof window.novaInternal !== 'function') throw new Error('As IAs grátis não estão configuradas.'); const x = txt(await window.novaInternal(s, [{ role: 'user', parts: [{ text: t }] }])); if (!x) throw new Error('A IA voltou vazia.'); return x; },
      buscar: async (prompt, q) => { if (typeof window.novaGrounded !== 'function') throw new Error('A pesquisa na internet não está disponível.'); const r = await window.novaGrounded(prompt, 70000, q); return { texto: r.text, links: r.links || [], fontes: r.fontes || [], via: r.via }; },
      prog: o && o.prog,
    });
    raiz.NovaInvestigacao = { ...api, investigar: o => criarMotor(deps(o)).investigar(o), comparar: (a, b, o) => criarMotor(deps(o)).comparar(a, b, o) };
  } else raiz.NovaInvestigacao = api;
})(typeof window !== 'undefined' ? window : globalThis);
