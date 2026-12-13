const crypto = require('node:crypto');
const tools = require('./tools');
const A = require('./ai-activity');
const { isLocked } = require('./security');

const tipos = new Set(['caixa', 'cilindro', 'esfera', 'anel', 'perfil']);
const NOMES = { codex: 'Codex', claude: 'Claude Code' };
const numero = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const vetor = (v, tamanho, min, max) => Array.isArray(v) && v.length === tamanho && v.every(n => numero(n,min,max));
const curto = (v,n) => typeof v === 'string' ? v.trim().slice(0,n) : '';

function validar(plano) {
  if (!plano || !Array.isArray(plano.pecas) || plano.pecas.length < 2 || plano.pecas.length > 100)
    throw Error('O agente precisa devolver de 2 a 100 peças válidas.');
  const pecas = plano.pecas.map(validarPeca);
  return { observacao:curto(plano.observacao,280), pecas };
}
// uma peça (também usada pelas projeções profissionais, que montam o modelo componente por componente)
function validarPeca(p,i) {
    const nome = curto(p?.nome,80);
    if (!nome || !tipos.has(p.tipo) || !vetor(p.pos,3,-500,500) ||
        !vetor(p.dim,3,.015,500) || (p.rot != null && !vetor(p.rot,3,-360,360)) ||
        typeof p.cor !== 'string' || !/^#[0-9a-f]{6}$/i.test(p.cor)) {
      throw Error('Dimensões, posição, forma ou cor inválidas na peça '+(i+1)+'.');
    }
    const dim = p.dim;
    const raio = p.raio == null ? 0 : p.raio;
    if (!numero(raio,0,Math.min(dim[0],dim[1])/2)) throw Error('Arredondamento inválido na peça '+(i+1)+'.');
    if (p.tipo === 'perfil' && (!Array.isArray(p.contorno) || p.contorno.length < 3 || p.contorno.length > 24 ||
        !p.contorno.every(v=>vetor(v,2,-1,1)))) throw Error('Contorno inválido na peça '+(i+1)+'.');
    if (p.tipo === 'anel' && dim[2] > Math.min(dim[0],dim[1])/2) throw Error('Espessura do anel inválida na peça '+(i+1)+'.');
    return {
      nome, tipo:p.tipo, dim, pos:p.pos, rot:p.rot || [0,0,0], cor:p.cor, raio,
      metal:numero(p.metal,0,1) ? p.metal : .15,
      ...(p.tipo==='perfil' ? {contorno:p.contorno} : {})
    };
}

function decodificar(texto) {
  const json = String(texto || '').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  if (!json || json.length > 30000) throw Error('A descrição 3D está vazia ou é grande demais.');
  let plano;
  try { plano = JSON.parse(json); }
  catch { throw Error('O agente não devolveu um JSON completo. Tente um pedido com menos peças.'); }
  return validar(plano);
}

function instrucoes(nome, detalhes) {
  return `Crie a geometria de um modelo 3D ilustrativo. Responda somente com um objeto JSON curto, sem Markdown, sem código, sem URLs. Trabalhe só com o pedido. Não abra arquivos nem use ferramentas.
Pedido: ${JSON.stringify({nome, detalhes})}.
Estrutura: {"observacao":"explique em 1 frase o que foi estimado","pecas":[{"nome":"peça","tipo":"caixa","dim":[4,8,0.4],"pos":[0,0,0],"rot":[0,0,0],"cor":"#31567f","raio":0.3,"metal":0.45}]}.
Use peças separadas, identificáveis, com acabamento e detalhes característicos (furos representados por anéis, molduras, botões, juntas, conectores, superfícies). Mire 25 a 65 peças e priorize a silhueta, proporções e componentes característicos. Se não conhecer o produto exato, faça uma aproximação honesta. Não afirme dimensões técnicas.
Coordenadas relativas, Y para cima, Z para frente. dim é largura, altura, profundidade. Caixa aceita raio opcional para arredondar XY. Esfera é escalada nas 3 dimensões. Cilindro tem eixo Y. Anel está em XY, dim[2] é espessura do tubo. Perfil extruda pelo eixo Z e exige contorno com 3 a 24 pontos [x,y] normalizados de -1 a 1. Rotação em graus. Valores de pos entre -500 e 500, dim entre 0.015 e 500. Não inclua campos extras. Gere JSON compacto com no máximo 100 peças.`;
}

function criarServico({ executar, atividade = A, avisar = tools.pushEvent, bloqueado = isLocked } = {}) {
  const lista = new Map();
  let corrente;
  function obter(id) {
    const job = lista.get(id);
    if (!job) throw Error('Modelo indisponível nesta sessão.');
    return job;
  }
  function publico(job, detalhado = false) {
    return { id:job.id, nome:job.nome, agente:job.agente, modelo:job.modelo, estado:job.estado, erro:job.erro,
      ...(detalhado && job.plano ? {plano:job.plano} : {}) };
  }
  async function montar(job, detalhes) {
    const fornecedor = NOMES[job.agente];
    const id = 'modelagem:' + job.id;
    try {
      atividade.iniciar({id,titulo:'Modelo 3D · '+job.nome,origem:'criativo',provedor:job.agente,etapa:'Descrevendo peças'});
      const r = await executar(job.agente,instrucoes(job.nome,detalhes),job.aborter.signal);
      if (job.aborter.signal.aborted || bloqueado()) {
        job.estado = 'cancelado';
        atividade.concluir(id,{cancelado:true});
        return;
      }
      atividade.evento(id,'task_progress',{descricao:'Validando peças e dimensões'});
      job.plano = decodificar(r.resposta);
      job.modelo = r.modelo || ('Padrão do '+fornecedor);
      job.estado = 'pronto';
      atividade.concluir(id,{resultado:job.plano.pecas.length+' peças validadas'});
      avisar('modelo3d_pronto','Modelo 3D pronto: '+job.nome+'.',{id:job.id});
    } catch (erro) {
      job.estado = job.aborter.signal.aborted ? 'cancelado' : 'erro';
      if (job.estado === 'erro') job.erro = curto(erro.message,260) || 'A modelagem falhou.';
      atividade.concluir(id,{ok:false,cancelado:job.estado==='cancelado',erro:job.erro});
    } finally { corrente = null; }
  }
  async function modelo3d_criar({ nome, detalhes, agente = 'codex' } = {}) {
    if (bloqueado()) throw Error('Desbloqueie a NOVA para criar um modelo.');
    if (!Object.hasOwn(NOMES,agente)) throw Error('Escolha Codex ou Claude Code.');
    nome = curto(nome,140);
    if (!nome) throw Error('Digite o nome e o modelo do objeto.');
    if (corrente) throw Error('Já há uma modelagem em andamento.');
    const job = {id:crypto.randomUUID(),nome,agente,estado:'gerando',aborter:new AbortController()};
    corrente = job;
    lista.set(job.id,job);
    while(lista.size>5) lista.delete(lista.keys().next().value);
    void montar(job,curto(detalhes,2500));
    return publico(job);
  }
  async function modelo3d_progresso({id} = {}) { return publico(obter(id),true); }
  async function modelo3d_interromper({id} = {}) {
    const job = obter(id);
    if (job.estado==='gerando') job.aborter.abort();
    return publico(job);
  }
  return {modelo3d_criar,modelo3d_progresso,modelo3d_interromper};
}
const TOOLS = criarServico({
  executar: (agente,prompt,signal) => agente==='codex' ? require('./codex').modelar(prompt,signal) :
    require('./claude').modelar(prompt,signal)
});
module.exports = { TOOLS, criarServico, decodificar, validarPeca, instrucoes };
