/* NOVA — hologramas 3D, foto → 3D e criação de imagens.
   "mostra um holograma da Terra", "projeta um motor em 3D", "abre o modelo C:\…\carro.glb",
   "transforma a imagem 2 em 3D", "cria uma imagem de um dragão de cristal".
   Tudo gratuito: objetos prontos desenhados na hora, modelos de exemplo do Khronos/Poly Haven (CC0),
   profundidade por IA rodando no próprio PC e imagens pelo Pollinations (sem chave). */
(function () {
  if (typeof sysCall !== 'function' || typeof LOCAL_TOOLS === 'undefined') return;
  const push = p => sysCall('hud_popup', p).catch(() => null);
  const PRONTOS = ['terra', 'sistema_solar', 'atomo', 'dna', 'galaxia', 'cubo', 'cristal', 'esfera', 'rosquinha', 'piramide', 'coracao', 'engrenagem', 'foguete'];
  const APELIDO = { 'planeta terra': 'terra', planeta: 'terra', mundo: 'terra', globo: 'terra', earth: 'terra', 'sistema solar': 'sistema_solar', planetas: 'sistema_solar', 'solar system': 'sistema_solar',
    'átomo': 'atomo', atom: 'atomo', 'galáxia': 'galaxia', 'via lactea': 'galaxia', galaxy: 'galaxia', diamante: 'cristal', bola: 'esfera', 'pirâmide': 'piramide', pyramid: 'piramide',
    'coração': 'coracao', heart: 'coracao', gear: 'engrenagem', rocket: 'foguete', cube: 'cubo' };
  const tira = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function pronto(nome) {
    const n = tira(nome).replace(/^(um|uma|o|a|do|da|de)\s+/, '');
    if (PRONTOS.includes(n.replace(/\s+/g, '_'))) return n.replace(/\s+/g, '_');
    for (const [k, v] of Object.entries(APELIDO)) if (n === tira(k)) return v;
    for (const p of PRONTOS) if (n.split(/\s+/).includes(p)) return p;
    for (const [k, v] of Object.entries(APELIDO)) if (n.includes(tira(k))) return v;
    return null;
  }
  window.__holoPronto = pronto;
  const bonito = k => ({ terra: 'Planeta Terra', sistema_solar: 'Sistema Solar', atomo: 'Átomo', dna: 'DNA', galaxia: 'Galáxia', coracao: 'Coração', piramide: 'Pirâmide' }[k] || k.charAt(0).toUpperCase() + k.slice(1));
  const CONTROLES = '“gira/para”, “modo arame”, “aproxima/afasta”, “centraliza” ou “fecha o holograma” (dá para girar com o mouse também)';

  LOCAL_TOOLS.holograma = async a => {
    const alvo = String(a.o_que || '').trim();
    if (!alvo) throw new Error('O que você quer ver em holograma?');
    const k = pronto(alvo);
    if (k) { await push({ tipo: 'holo3d', fonte: 'pronto', nome: k, titulo: bonito(k), sub: 'projeção holográfica' }); return { mostrando: bonito(k), na_tela: true, controles: CONTROLES }; }
    const r = await sysCall('modelo3d_buscar', { busca: alvo, busca_em_ingles: a.busca_em_ingles || alvo });
    const m = (r.resultados || [])[0];
    if (!m) return { encontrado: false, aviso: `Não achei um modelo 3D gratuito de “${alvo}”.`, prontos: PRONTOS.map(bonito), dica: 'Ofereça um dos objetos prontos, ou abrir um arquivo 3D do usuário (abrir_modelo_3d).' };
    if (m.formato === 'polyhaven') await push({ tipo: 'holo3d', fonte: 'polyhaven', id: m.id, titulo: m.nome, sub: 'modelo 3D · Poly Haven (CC0)' });
    else await push({ tipo: 'holo3d', fonte: 'url', url: m.url, titulo: m.nome, sub: 'modelo 3D · exemplo Khronos' });
    return { mostrando: m.nome, fonte: m.fonte, na_tela: true, outras_opcoes: (r.resultados || []).slice(1).map(x => x.nome), controles: CONTROLES, instrucao: 'O modelo está carregando na tela. Diga em uma frase o que está sendo projetado.' };
  };
  TOOL_DECLS.push({ name: 'holograma', description: `Projeta um HOLOGRAMA 3D girando na tela (azul, com base de projetor). Objetos prontos: ${PRONTOS.join(', ')}. Para outras coisas (motor, carro, capacete, relógio, dragão, cadeira, raposa, câmera...) busca um modelo 3D gratuito. Use quando o usuário pedir holograma, projeção 3D, "mostra em 3D", "projeta um...".`, parameters: { type: 'OBJECT', properties: { o_que: { type: 'STRING', description: 'O que projetar, ex.: "Terra", "sistema solar", "motor"' }, busca_em_ingles: { type: 'STRING', description: 'O mesmo em inglês, curto (ex.: "engine"), para achar modelos' } }, required: ['o_que'] } });
  ACTION_LABEL.holograma = 'Projetando holograma';

  LOCAL_TOOLS.abrir_modelo_3d = async a => {
    const c = String(a.caminho || '').trim();
    if (!c) throw new Error('Qual arquivo? Diga o caminho do modelo (.glb, .gltf, .obj, .stl, .fbx ou .ply).');
    if (!/\.(glb|gltf|obj|stl|fbx|ply)$/i.test(c)) throw new Error('Esse formato não é de modelo 3D. Aceito .glb, .gltf, .obj, .stl, .fbx e .ply.');
    const nome = c.split(/[\\/]/).pop();
    await push({ tipo: 'holo3d', fonte: 'arquivo', caminho: c, titulo: nome, sub: 'seu modelo 3D' });
    return { abrindo: nome, na_tela: true, controles: CONTROLES };
  };
  TOOL_DECLS.push({ name: 'abrir_modelo_3d', description: 'Abre um arquivo de modelo 3D do computador do usuário (.glb, .gltf, .obj, .stl, .fbx, .ply) como holograma na tela. Só lê o arquivo, não altera nada. Se não souber o caminho, use buscar_arquivos antes.', parameters: { type: 'OBJECT', properties: { caminho: { type: 'STRING', description: 'Caminho completo do arquivo' } }, required: ['caminho'] } });
  ACTION_LABEL.abrir_modelo_3d = 'Abrindo modelo 3D';

  LOCAL_TOOLS.foto_em_3d = async a => {
    let imagem = '', titulo = 'Foto em 3D';
    if (a.caminho) {
      const c = String(a.caminho);
      if (!/\.(png|jpe?g|webp|bmp|gif)$/i.test(c)) throw new Error('Para virar 3D, preciso de uma imagem (.jpg, .png, .webp).');
      await push({ tipo: 'holo3d', fonte: 'arquivo', caminho: c, titulo: c.split(/[\\/]/).pop(), sub: 'foto → 3D · profundidade por IA no seu PC' });
      return { na_tela: true, aviso: 'Na primeira vez baixa o modelo de profundidade (~25 MB); depois é instantâneo.' };
    }
    if (a.url) { imagem = String(a.url); }
    else {
      const g = window.__ultimaGaleria;
      if (!g || !g.imagens || !g.imagens.length) throw new Error('Não há imagem na tela. Mostre ou crie uma imagem primeiro, ou diga o arquivo.');
      const n = Math.max(1, Math.min(g.imagens.length, +a.numero || 1)); const im = g.imagens[n - 1];
      imagem = im.exibir || im.imagem || im.thumb; titulo = `${g.consulta} · ${n}`;
      await push({ tipo: 'imagens_ctl', acao: 'fechar' });
    }
    await push({ tipo: 'holo3d', fonte: 'foto', imagem, titulo, sub: 'foto → 3D · profundidade por IA no seu PC' });
    return { na_tela: true, aviso: 'Na primeira vez baixa o modelo de profundidade (~25 MB); depois é instantâneo.', controles: CONTROLES };
  };
  TOOL_DECLS.push({ name: 'foto_em_3d', description: 'Transforma uma foto/imagem em 3D (estima a profundidade com IA no próprio PC) e mostra como holograma. Pode usar uma imagem que está na tela (pelo número), um arquivo do PC ou um link.', parameters: { type: 'OBJECT', properties: { numero: { type: 'NUMBER', description: 'Número da imagem na tela (padrão 1)' }, caminho: { type: 'STRING', description: 'Arquivo de imagem no PC' }, url: { type: 'STRING', description: 'Link de uma imagem' } } } });
  ACTION_LABEL.foto_em_3d = 'Foto em 3D';

  const FORMATO = { quadrado: [1024, 1024], paisagem: [1344, 768], retrato: [768, 1344], papel_de_parede: [1536, 864] };
  let criando = false;
  LOCAL_TOOLS.criar_imagem = async a => {
    const desc = String(a.descricao_em_ingles || a.descricao || '').trim();
    if (!desc) throw new Error('Descreva a imagem que você quer criar.');
    if (criando) return { aviso: 'Já estou criando uma imagem; espere ela aparecer.' };
    const n = Math.max(1, Math.min(4, +a.quantidade || 1)); const [w, h] = FORMATO[a.formato] || FORMATO.quadrado;
    const rotulo = String(a.titulo || a.descricao_pt || desc).slice(0, 60);
    const id = 'gen' + Date.now().toString(36);
    criando = true;
    await push({ id, tipo: 'imagens', consulta: 'criando: ' + rotulo, carregando: true, espera: 60000 + n * 50000 });
    try {
      const r = await sysCall('criar_imagem', { descricao: desc, quantidade: n, largura: w, altura: h });
      const imgs = (r.imagens || []).map((im, i) => ({ ...im, titulo: rotulo, numero: i + 1 }));
      await push({ id, tipo: 'imagens', consulta: rotulo, fonte: 'criada pela NOVA · Pollinations', imagens: imgs });
      window.__ultimaGaleria = { consulta: rotulo, imagens: imgs, ts: Date.now() };
      return { criadas: imgs.length, na_tela: true, dica: 'Para guardar: salvar_imagens_mostradas (pede autorização). Para virar 3D: foto_em_3d com o número.' + (imgs.length < n ? ' O serviço gratuito só entregou ' + imgs.length + '.' : '') };
    } catch (e) { await push({ tipo: 'imagens_ctl', acao: 'fechar' }); throw e; }
    finally { criando = false; }
  };
  TOOL_DECLS.push({ name: 'criar_imagem', description: 'CRIA (gera com IA, de graça) uma imagem nova a partir de uma descrição e mostra na tela. Use quando o usuário pedir para criar, gerar, desenhar ou imaginar uma imagem/arte/papel de parede. Leva ~20 s; o serviço grátis faz no máximo 1 imagem a cada 45 s, então use quantidade 1 a menos que o usuário peça mais.', parameters: { type: 'OBJECT', properties: { descricao_em_ingles: { type: 'STRING', description: 'Descrição DETALHADA em inglês (assunto, estilo, luz, cores, composição)' }, descricao_pt: { type: 'STRING', description: 'Título curto em português para mostrar na tela' }, quantidade: { type: 'NUMBER', description: '1 a 4 (padrão 1)' }, formato: { type: 'STRING', enum: Object.keys(FORMATO) } }, required: ['descricao_em_ingles'] } });
  ACTION_LABEL.criar_imagem = 'Criando imagem';

  LOCAL_TOOLS.holograma_controle = async a => {
    const MAP = { girar: 'girar_on', parar: 'parar', arame: 'arame', solido: 'solido', aproximar: 'aumentar', afastar: 'diminuir', centralizar: 'reset', fechar: 'fechar' };
    const acao = MAP[a.acao]; if (!acao) throw new Error('Ação inválida.');
    await push({ tipo: 'holo_ctl', acao }); return { ok: true, acao: a.acao };
  };
  TOOL_DECLS.push({ name: 'holograma_controle', description: 'Controla o holograma 3D que está na tela: girar, parar, modo arame, sólido, aproximar, afastar, centralizar ou fechar.', parameters: { type: 'OBJECT', properties: { acao: { type: 'STRING', enum: ['girar', 'parar', 'arame', 'solido', 'aproximar', 'afastar', 'centralizar', 'fechar'] } }, required: ['acao'] } });
  ACTION_LABEL.holograma_controle = 'Holograma';

  if (typeof buildSystemPrompt === 'function') {
    const _b = buildSystemPrompt;
    buildSystemPrompt = function () {
      return _b.apply(this, arguments) + '\n3D E IMAGENS: "holograma"/"projeta"/"mostra em 3D" → holograma; arquivo .glb/.obj/.stl/.fbx do usuário → abrir_modelo_3d; "transforma essa foto/imagem em 3D" → foto_em_3d; "cria/gera/desenha uma imagem" → criar_imagem (descrição detalhada em inglês). Não diga que criou ou projetou sem chamar a ferramenta. Depois, fale só uma frase curta.';
    };
  }
})();
