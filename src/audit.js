// Registro de auditoria: toda ação que a NOVA executa no computador fica anotada (sem segredos),
// num arquivo por mês em userData/auditoria/AAAA-MM.jsonl. Só fica no computador do usuário.
const fs = require('fs');
const path = require('path');
const os = require('os');

let electron = null;
try { electron = require('electron'); if (typeof electron === 'string') electron = null; } catch (_) { electron = null; }
let DIR = null;
function dir() { return DIR ||= path.join(electron && electron.app ? electron.app.getPath('userData') : path.join(os.tmpdir(), 'nova-test'), 'auditoria'); }
function setDir(d) { DIR = d; }

// ferramentas de leitura de estado/polling que não precisam ir para o registro
const QUIET = /^(automacao_nomes|situacao_ver|regras_ver|regra_completar|espacos_(ver|agora)|comandos_ver|comando_(andamento|previa|pasta)|barra_(buscar|fazer|falhou)|robo_recado_botao|ideias_tela|placa_(inicio|ver|arquivo|salvar|parar)|tecnico_(inicio|estado|tela|laudo)|esperando_voce|operador_aprendidas|navegador_ao_vivo|oficina_(inicio|github_repos|memoria_ver|sessao_novidades|ver|chat_ver|chat_imagem|anexo_ver|prototipo|entrega|arquivo|projeto|config|previa_estado)|vitrine_site_estado|pedido_estado|pedido_falando|pesquisa_lista_status|nova_hoje|revisao_semanal|assinaturas_ver|assinaturas_detectar|papeis_buscar|papeis_vencimentos|ui_\w+|clima_http|contexto_vivo|memoria_mapa|memoria_atividade|robo_estado|robo_erros|estudo_status|estudo_(inicio|ver|prova_ver)|tarefa_status|tela_ler|robo_monitor|robo_live_config|melhorias_ver|habilidades_listar|habitos_ver|ia_proxy|ia_token_live|ia_chave_live|cofre_status|seg_pin_status|seg_pin_conferir|notebook_saude|financa_resumo|financa_listar|agenda_eventos|vigias_listar|zona_azul_status|zona_azul_perguntas|montador_(ver|trocas)|agenda_(ver|proximos|livre|intervalo|painel|resumo_hoje)|prazo_listar|atividade_buscar|entalhe_\w+|hud_popup|noticias_cidade|repositorio_ler|rascunho_ver|rascunho_atualizar|rascunho_prompt|git_soltos|diag_voz_salvar|palmas_estado|palmas_sensor|cotacao_resultado|mensagens_(ver|abrir)|comunicacoes_(pendentes_ia|listar|ver|acoes)|email_status|email_listar|email_ler|whatsapp_mensagens|projeto_abrir_editor|url_binario|arquivo_3d_ler|modelo3d_buscar|modelo3d_polyhaven|cotacao|eventos|seg_status|musica_atual|status_pc|memoria_vetores_pendentes|memoria_definir_vetores|pesquisas_status|claude_status|telegram_status|spotify_status|spotify_tocando|atividade_agora|saude|groq_chat|auditoria_listar|tarefa_agente_\w+|listar_\w+|memoria_listar|memoria_buscar|memoria_do_dia|projeto_listar|ia_uso|audio_status|planejamento_status)$/;
const SECRET_KEY = /(chave|key|token|senha|password|secret|descritor|descritores|vec|vetor|corpo|base64)/i;
// o endereço secreto da agenda do Google (…/private-<chave>/basic.ics) também é segredo
const SECRET_VAL = /(https?:\/\/calendar\.google\.com\/calendar\/ical\/[^\s"]+|\b(?:gsk_[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_-][0-9A-Za-z_.-]{19,}|sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|xox[bap]-[A-Za-z0-9-]{10,})\b)/g;

function clean(v, d = 0) {
  if (v == null || d > 4) return v;
  if (typeof v === 'string') return v.replace(SECRET_VAL, '[segredo]').slice(0, 240);
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.slice(0, 10).map(x => clean(x, d + 1));
  if (typeof v === 'object') { const o = {}; for (const k of Object.keys(v).slice(0, 20)) o[k] = SECRET_KEY.test(k) ? '[omitido]' : clean(v[k], d + 1); return o; }
  return String(v).slice(0, 60);
}

// ctx (opcional): de onde veio o pedido — { via: 'atalho' | 'ia', pedido: frase dele } — para o relatório de melhorias
function registrar(nome, args, ok, erro, ctx) {
  if (!nome || QUIET.test(nome)) return;
  if (nome === 'operador_iniciar') { args={};ctx=null; }
  if (/^placa_/.test(nome)) args = { slug: args?.slug, arquivo: args?.arquivo?.nome, resumo: args?.resumo };   // o arquivo e a conversa não vão para o registro
  if (/^tecnico_laudo/.test(nome)) args = {};   // nome do cliente e o texto do laudo não vão para o registro
  if ((nome === 'robo_perguntar' || nome === 'robo_ao_vivo') && require('../public/pedidos-simples').ideia(args?.texto)) args = { texto: 'uma ideia' };
  if (/^ideia_(guardar|conversar)$/.test(nome)) args = { id: args?.id };   // o texto da ideia não vai para o registro
  if (nome === 'vitrine_config_ler') args = { modelo: args?.modelo, imagens: args?.fotos?.length };
  if (nome === "vitrine_gsm_gerar") args = { modelo: args?.modelo, quantidade: args?.fotos?.length };
  if (nome === 'comunicacoes_salvar_analise') args = { analisadas: args?.analises?.length, falharam: args?.falhou?.length, motivo: args?.motivo };   // o resumo das mensagens não vai para o registro
  if (nome === 'mensagens_decidir') args = { como: args?.como, caixa: args?.caixa, mensagens: args?.ids?.length };   // o texto da resposta não vai para o registro
  if (nome === 'whatsapp_escrever') args = { letras: String(args?.texto || '').length };   // o texto da mensagem não vai para o registro
  if (nome === 'voz_transcrever') args = { audio_kb: Math.round(String(args?.b64 || '').length * .75 / 1024) };   // o áudio não vai para o registro
  if (/^tecnico_ponte_/.test(nome) || nome === 'tecnico_conectar' || nome === 'tecnico_diagnostico') args = {};   // o código e os dados do outro computador não vão para o registro
  if (nome === 'estudo_criar') args = { tema: args?.tema, prazo_semanas: args?.prazo_semanas, material: args?.anexo?.nome || args?.documento?.nome };
  if (nome === 'estudo_corrigir') args = { prova_id: args?.prova_id };
  if (nome === 'oficina_criar') args = { tipo: args?.tipo, projeto: args?.projeto, texto: args?.texto };
  if (nome === 'oficina_chat_anexar') args = { projeto: args?.projeto, nome: args?.nome };
  if (nome === 'oficina_anexar') args = { id: args?.id, nome: args?.nome, uso: args?.uso };
  if (nome === 'vitrine_site_postar') args = { nome: args?.item?.nome, preco: args?.item?.preco, quantidade: args?.fotos?.length, status_celular: !!args?.status };
  if (nome === 'vitrine_status_celular') args = { nome: args?.nome };
  if (nome === 'vitrine_site_config') args = { endereco: args?.endereco ? '[endereço privado omitido]' : '' };
  if (/^seg_pin_/.test(nome) || /^(diario_|clip_)/.test(nome)) args = {};   // senha e texto pessoal (diário, área de transferência) nunca vão para o registro
  if (nome === 'agenda_configurar') args = { url: args && args.url ? '[endereço secreto omitido]' : '' };
  try {
    const d = dir(); fs.mkdirSync(d, { recursive: true });
    const now = new Date();
    const f = path.join(d, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}.jsonl`);
    const row = { t: now.toISOString(), acao: nome, args: clean(args || {}), ok: !!ok, ...(erro ? { erro: String(erro).replace(SECRET_VAL, '[segredo]').slice(0, 200) } : {}),
      ...(ctx && typeof ctx === 'object' && !/^(seg_|diario_|clip_)/.test(nome) ? { via: String(ctx.via || '').slice(0, 10), pedido: clean(String(ctx.pedido || '')).slice(0, 200) } : {}) };
    fs.appendFileSync(f, JSON.stringify(row) + '\n');
  } catch (_) {}
}

async function auditoria_listar({ limite = 40, filtro = '' } = {}) {
  const d = dir(); let files = [];
  try { files = fs.readdirSync(d).filter(f => /^\d{4}-\d{2}\.jsonl$/.test(f)).sort().reverse(); } catch (_) {}
  const out = [], q = String(filtro || '').toLowerCase();
  for (const f of files) {
    const lines = fs.readFileSync(path.join(d, f), 'utf8').split('\n').filter(Boolean).reverse();
    for (const l of lines) {
      if (q && !l.toLowerCase().includes(q)) continue;
      try { out.push(JSON.parse(l)); } catch (_) {}
      if (out.length >= Math.min(200, +limite || 40)) return { acoes: out, pasta: d };
    }
  }
  return { acoes: out, pasta: d };
}

module.exports = { registrar, setDir, dir, clean, semSegredos: t => String(t || '').replace(SECRET_VAL, '[segredo]'), TOOLS: { auditoria_listar } };
