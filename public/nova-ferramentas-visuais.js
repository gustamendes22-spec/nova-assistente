(() => {
  const D = document;
  const brl = valor => valor == null ? '—' : valor.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
  const inteiros = valor => valor == null ? '—' : valor.toLocaleString('pt-BR');
  const percentual = valor => valor == null ? '—' : valor.toLocaleString('pt-BR', {maximumFractionDigits:2}) + '%';
  const texto = (el, mensagem, tag = 'p') => {
    const item = D.createElement(tag);
    item.textContent = mensagem;
    el.append(item);
    return item;
  };
  const botao = (el, rotulo, acao) => {
    const b = texto(el, rotulo, 'button');
    b.type = 'button';
    b.onclick = acao;
    return b;
  };
  function campo(el, titulo, tipo, atributos = {}) {
    const label = texto(el, titulo, 'label'), input = D.createElement('input');
    input.type = tipo;
    Object.assign(input, atributos);
    label.append(input);
    return input;
  }
  function tabela(el, cab, linhas) {
    const table = D.createElement('table');
    const head = table.createTHead().insertRow(), body = table.createTBody();
    for (const coluna of cab) texto(head,coluna,'th').scope = 'col';
    for (const linha of linhas) {
      const row = body.insertRow();
      texto(row,linha[0],'th').scope = 'row';
      for (const valor of linha.slice(1)) row.insertCell().textContent = valor;
    }
    el.append(table);
  }

  function simulador({bloco}) {
    const form = bloco('Hipóteses por período'), saida = bloco('Comparação');
    form.classList.add('nova-sim');
    saida.classList.add('nova-sim');
    const campos = {};
    const defs = [
      ['preco','Preço atual por unidade (R$)',100,0.01,0.01],['custo','Custo variável por unidade (R$)',60,0,0.01],
      ['unidades','Unidades vendidas',100,0,1],['fixo','Custos fixos (R$)',2000,0,0.01],
      ['desconto','Desconto proposto (%)',10,0,0.01,99.99],
      ['pessimista','Variação de volume · pessimista (%)',-10,-100,1,10000],
      ['base','Variação de volume · base (%)',10,-100,1,10000],
      ['otimista','Variação de volume · otimista (%)',40,-100,1,10000]
    ];
    for (const [k,titulo,value,min,step,max] of defs) {
      campos[k] = campo(form,titulo,'number',{value,min,step,required:true});
      if (max != null) campos[k].max = max;
    }
    const dados = D.createElement('div');
    dados.setAttribute('aria-live','polite');
    function calcular() {
      dados.replaceChildren();
      try {
        if (!Object.values(campos).every(e=>e.checkValidity())) throw Error('Revise os campos marcados e use valores dentro dos limites.');
        const ler = k => campos[k].valueAsNumber;
        const r = window.novaCalcularCenarios({...Object.fromEntries(Object.keys(campos).map(k=>[k,ler(k)])),
          variacoes:['pessimista','base','otimista'].map(ler)});
        texto(dados,'Novo preço · ' + brl(r.novoPreco),'h3');
        const meta = r.meta === null ? 'Sem volume viável para manter o resultado atual.' :
          'Para manter o resultado atual · ' + inteiros(r.meta) + ' un. · ' + inteiros(r.unidadesExtras) + ' un. extras · ' + brl(r.faturamentoMeta);
        texto(dados,meta);
        const nomes = ['Atual','Mesmo volume','Pessimista','Base','Otimista'];
        const opcoes = [r.atual,r.mesmoVolume,...r.cenarios];
        tabela(dados,['Cenário','Unidades','Receita','Margem','Resultado','Equilíbrio'],opcoes.map((v,i)=>[
          nomes[i],inteiros(v.volume),brl(v.receita),percentual(v.margem),brl(v.resultado),inteiros(v.equilibrio)
        ]));
        const teto = Math.max(1,...opcoes.map(v=>Math.abs(v.resultado)));
        opcoes.forEach((v,i) => {
          const linha = texto(dados, nomes[i] + ' · ' + brl(v.resultado),'div');
          linha.className = 'nova-resultado';
          const barra = D.createElement('span');
          barra.className = v.resultado < 0 ? 'prejuizo' : '';
          barra.style.width = (Math.abs(v.resultado)/teto*100) + '%';
          barra.setAttribute('aria-hidden','true');
          linha.append(barra);
        });
      } catch (e) { texto(dados,e.message); }
    }
    botao(form,'Calcular cenários',calcular);
    texto(form,'Valores iniciais ilustrativos. Inclua taxas e impostos no custo variável e use o mesmo período para todos os campos.','small');
    saida.append(dados);
    texto(saida,'Margem de contribuição por unidade. Resultado após custos fixos. Equilíbrio em unidades.','small');
    calcular();
  }

  let tarefa3d, rascunho3d, pronto3d, visor3d, timer3d;
  const nomesAgente = {codex:'Codex',claude:'Claude Code'};
  const dadosGerados = job => ({fonte:'gerado',plano:job.plano,titulo:job.nome,
    sub:[nomesAgente[job.agente],job.modelo,job.plano.observacao || 'Modelo ilustrativo'].filter(Boolean).join(' · ')});
  function solicitarModelo(nome, agente) {
    rascunho3d = {nome,agente};
    window.novaPresenca?.abrir('Laboratório');
  }
  function projetarPronto() {
    if (!pronto3d || pronto3d.mostrado || !pronto3d.auto || D.hidden ||
        window.__novaVisivel===false || window.NovaLocked || window.novaPresenca?.privada) return;
    pronto3d.mostrado = true;
    if (visor3d) visor3d.mostrar(pronto3d);
    else window.novaPresenca?.abrir('Laboratório');
  }
  async function observarModelagem() {
    const tarefa = tarefa3d;
    if (!tarefa) return;
    if (window.NovaLocked) {
      timer3d = setTimeout(observarModelagem,4000);
      return;
    }
    try {
      const r = await sysCall('modelo3d_progresso',{id:tarefa.id});
      if (tarefa!==tarefa3d) return;
      if (r.estado==='gerando') {
        timer3d=setTimeout(observarModelagem,2500);
        return;
      }
      tarefa3d=null;
      if(r.estado==='pronto'){
        pronto3d={...r,auto:tarefa.auto,mostrado:false};
        visor3d?.atualizar('Modelo pronto · '+r.plano.pecas.length+' peças.');
        projetarPronto();
      } else {
        visor3d?.atualizar(r.erro||'Modelagem cancelada.');
        if(r.erro)addMsg(r.erro,'sys');
      }
    } catch (erro) {
      if(window.NovaLocked){timer3d=setTimeout(observarModelagem,4000);return;}
      tarefa3d=null;
      visor3d?.atualizar(erro.message);
    }
  }
  function gerador3d({menu,carregar,material}) {
    const bloco=D.createElement('div');
    bloco.className='nova-gerador-3d';
    menu.prepend(bloco);
    texto(bloco,'Criar com Codex ou Claude','h3');
    const nome=campo(bloco,'Nome e modelo do objeto','text',{maxLength:140,value:rascunho3d?.nome||''});
    nome.placeholder='Ex.: Samsung Galaxy S23';
    const detalhes=texto(bloco,'Detalhes ou medidas de referência','label');
    const notas=D.createElement('textarea');
    notas.rows=2;notas.maxLength=2500;detalhes.append(notas);
    const agente=D.createElement('select');
    agente.setAttribute('aria-label','Agente de modelagem');
    agente.replaceChildren(new Option('Codex','codex'),new Option('Claude Code','claude'));
    agente.value=rascunho3d?.agente || 'codex';
    rascunho3d=null;
    bloco.append(agente);
    // Profissional: pesquisa na internet + um pedido por componente (public/nova-projecao-pro.js + src/projecao-pro.js)
    const temPro=!!window.__novaProjecaoPro;
    const qualidade=D.createElement('select');
    qualidade.setAttribute('aria-label','Qualidade da projeção');
    qualidade.replaceChildren(new Option('Profissional · pesquisa + componentes (10–60 min)','pro'),new Option('Rápida · sem internet (1–4 min)','rapida'));
    const comps=D.createElement('select');
    comps.setAttribute('aria-label','Quantos componentes no máximo');
    comps.replaceChildren(new Option('Até 8 componentes','8'),new Option('Até 16 componentes','16'),new Option('Até 24 componentes (mais demora)','24'));
    comps.value='16';
    if(temPro){bloco.append(qualidade,comps);qualidade.onchange=()=>{comps.hidden=qualidade.value!=='pro';};}
    const l=texto(bloco,'Projetar ao terminar','label'), auto=D.createElement('input');
    auto.type='checkbox';auto.checked=true;l.prepend(auto);
    const acoes=D.createElement('div');acoes.className='nova-gerador-acoes';bloco.append(acoes);
    const aviso=texto(bloco,'O agente recebe o nome e os detalhes. Use referências para aumentar a fidelidade.','small');
    aviso.setAttribute('role','status');
    const mostrar = job => carregar(()=>dadosGerados(job));
    const iniciar=botao(acoes,'Gerar modelo 3D',async ()=>{
      if(!nome.value.trim())return aviso.textContent='Informe o objeto e, se souber, a versão exata.';
      if(window.NovaLocked || window.novaPresenca?.privada)return aviso.textContent='Saia do protocolo Privacidade para modelar.';
      if(temPro && qualidade.value==='pro'){
        try{await window.__novaProjecaoPro.iniciar({nome:nome.value,detalhes:notas.value,agente:agente.value,componentes:+comps.value,caixa:pro.caixa,carregar});
          aviso.textContent=nomesAgente[agente.value]+' está pesquisando. Você pode fechar o Laboratório: o andamento fica salvo e avisa quando terminar.';}
        catch(erro){aviso.textContent=erro.message;}
        return;
      }
      iniciar.disabled=true;
      aviso.textContent='Enviando para '+nomesAgente[agente.value]+'…';
      try {
        const job=await sysCall('modelo3d_criar',{nome:nome.value,detalhes:notas.value,agente:agente.value});
        if(!job.id)throw Error('Modelagem disponível na NOVA com um dos CLIs conectado.');
        tarefa3d={...job,auto:auto.checked};
        visor3d?.atualizar(nomesAgente[job.agente]+' está descrevendo as peças.');
        clearTimeout(timer3d);
        timer3d=setTimeout(observarModelagem,1000);
      } catch(erro) {aviso.textContent=erro.message;iniciar.disabled=false;}
    });
    const cancelar=botao(acoes,'Cancelar',async ()=>{
      if(!tarefa3d)return;
      cancelar.disabled=true;
      try{await sysCall('modelo3d_interromper',{id:tarefa3d.id});aviso.textContent='Interrompendo…';}
      catch(e){aviso.textContent=e.message;cancelar.disabled=false;}
    });
    const abrir=botao(acoes,'Projetar último modelo',()=>{if(pronto3d){pronto3d.mostrado=true;mostrar(pronto3d);}});
    const atualizar = mensagem => {
      iniciar.disabled=!!tarefa3d;
      cancelar.hidden=!tarefa3d;
      abrir.hidden=!pronto3d;
      if(mensagem)aviso.textContent=mensagem;
    };
    material.hidden=!pronto3d;
    const atual = visor3d = {atualizar,mostrar};
    atualizar(tarefa3d ? nomesAgente[tarefa3d.agente]+' está descrevendo as peças.' : '');
    const pro = temPro ? window.__novaProjecaoPro.painel(menu,carregar) : {fechar(){}};
    return ()=>{if(visor3d===atual)visor3d=null;pro.fechar();};
  }
  function eventoModelagem(evento) {
    if(evento.pro){addMsg(evento.texto+' Abra o Laboratório e escolha em “Minhas projeções profissionais”.','sys');return;}
    if(evento.id===tarefa3d?.id)return;
    if(evento.id===pronto3d?.id)return;
    // Depois de recarregar, ainda é possível trazer o último resultado da sessão do servidor.
    sysCall('modelo3d_progresso',{id:evento.id}).then(r=>{
      if(r.estado!=='pronto'||tarefa3d||r.id===pronto3d?.id)return;
      pronto3d={...r,auto:false,mostrado:false};
      visor3d?.atualizar('Modelo pronto. Use “Projetar último modelo”.');
      addMsg(evento.texto+' Abra o Laboratório para projetar.','sys');
    }).catch(()=>{});
  }
  addEventListener('nova-visivel',projetarPronto);
  addEventListener('nova-desbloqueada',projetarPronto);
  D.addEventListener('visibilitychange',projetarPronto);

  function laboratorio({bloco, aoFechar}) {
    const menu = bloco('Modelos'), visor = bloco('Projeção 3D');
    const host = D.createElement('div'), status = texto(menu,'','small');
    visor.classList.add('nova-lab');
    host.className = 'nova-lab-visor';
    visor.append(host);
    let ativo = true, renderer, geracao = 0;
    const lista = D.createElement('select');
    lista.setAttribute('aria-label','Peça visível');
    const pecas = campo(menu,'Separação das peças','range',{min:0,max:2,step:.05,value:0,disabled:true});
    pecas.oninput = () => renderer?.separar(pecas.valueAsNumber);
    lista.onchange = () => renderer?.isolar(Number(lista.value));
    // isolou clicando no visor (clique duplo ou botão do cartão): o seletor acompanha
    const sincronizar = e => { lista.value = String(e.detail); };
    addEventListener('holo3d-isolar', sincronizar);
    aoFechar(() => removeEventListener('holo3d-isolar', sincronizar));
    menu.append(lista);
    const arquivo = campo(menu,'Abrir modelo local','file',{accept:'.glb,.obj,.stl,.ply'});
    const modelos = D.createElement('select');
    modelos.setAttribute('aria-label','Modelo didático');
    for (const [id,nome] of [['bancada','Celular didático'],['engrenagem','Engrenagem'],['foguete','Foguete'],['terra','Terra']]) modelos.add(new Option(nome,id));
    menu.insertBefore(modelos,pecas.parentElement);
    const carregar = async criarPedido => {
      const id = ++geracao;
      status.textContent = 'Carregando…';
      try {
        const pedido = await criarPedido();
        const modulo = await import('/holo3d.js');
        if (!ativo || id !== geracao) return;
        renderer = modulo;
        const ok = await modulo.abrir(pedido,sysCall,host);
        if (!ativo || id !== geracao) return;
        materiais.hidden = !ok || pedido.fonte !== 'gerado';
        const partes = ok ? modulo.partes() : [];
        lista.replaceChildren(new Option('Todas as peças',-1),...partes.map((nome,i)=>new Option(nome,i)));
        pecas.value = 0;
        pecas.disabled = lista.disabled = partes.length < 2;
        status.textContent = !ok ? 'Confira a mensagem no visor.' :
          partes.length > 1 ? partes.length+' malhas. Use o controle para separá-las.' : 'Arquivos de uma malha podem girar e ampliar.';
      } catch (e) { if (ativo && id === geracao) status.textContent = e.message; }
    };
    function abrirDidatico() {
      return carregar(() => ({fonte:'pronto',nome:modelos.value,titulo:modelos.selectedOptions[0].textContent,
        sub:modelos.value==='bancada'?'Esquema genérico · posição de peças ilustrativa':'Modelo didático'}));
    }
    modelos.onchange = abrirDidatico;
    arquivo.onchange = () => {
      const file = arquivo.files[0];
      if (!file) return;
      carregar(async () => {
        if (file.size > 30 * 1024 * 1024) throw Error('Use um arquivo de até 30 MB.');
        return {fonte:'local',ext:file.name.split('.').at(-1).toLowerCase(),buffer:await file.arrayBuffer(),titulo:file.name};
      });
    };
    const controles = D.createElement('div');
    controles.className = 'nova-lab-controles';
    visor.append(controles);
    for (const [t,a] of [['Girar / parar','girar'],['Arame','arame'],['Centralizar','reset'],['Ampliar','aumentar'],['Reduzir','diminuir']]) botao(controles,t,()=>renderer?.controle(a));
    const materiais=botao(controles,'Materiais / holograma',()=>renderer?.controle('materiais'));
    materiais.hidden=true;
    const temRascunho=!!rascunho3d;
    const fecharGerador=gerador3d({menu,carregar,material:materiais});
    aoFechar(fecharGerador);
    texto(menu,'Arraste para girar. Use a roda para ampliar. Para inspecionar um aparelho real, importe o modelo correspondente.','small');
    window.__novaLabAberto = true;
    aoFechar(() => { ativo=false; window.__novaLabAberto=false; renderer?.fechar(); });
    if(pronto3d?.mostrado && !temRascunho)carregar(()=>dadosGerados(pronto3d));
    else abrirDidatico();
  }

  function visao({bloco, fechar, msg}) {
    const a = bloco('Destacar no Windows');
    const alvo = campo(a,'Nome do controle ou trecho visível','text',{maxLength:150,placeholder:'Configurações'});
    texto(a,'Depois de iniciar, você tem quatro segundos para trazer o programa para a frente. Os contornos aparecem por nove segundos e deixam os cliques passarem.','small');
    botao(a,'Localizar e destacar',()=>{if(alvo.value.trim()) destacar(alvo.value.trim(),'controle',fechar);else msg('Digite um nome.');});
    botao(a,'Destacar avisos e erros',()=>destacar('','erros',fechar));
    botao(a,'Limpar destaque',()=>limparDestaque());
    const b = bloco('Analisar imagens');
    botao(b,'Abrir Visão da NOVA',()=>{fechar();window.novaAtalhos.abrir('Visão');});
    texto(b,'Para comparar documentos e traduzir textos na captura, use a Visão da NOVA. O destaque do Windows usa os controles e textos que o programa expõe à acessibilidade.','small');
  }
  let espera = 0, tentativa = 0, destaqueIniciado = false;
  function limparDestaque() {
    tentativa++;
    clearTimeout(espera);
    espera = 0;
    if (!destaqueIniciado) return;
    destaqueIniciado = false;
    return sysCall('tela_limpar_destaque',{}).catch(()=>{});
  }
  function destacar(termo, modo, fechar) {
    if (!DESK || window.NOVA_DESKTOP?.platform !== 'win32') return addMsg('O destaque sobre aplicativos está disponível no app Windows.','sys');
    if (window.NovaLocked || window.novaPresenca?.privada) return addMsg('Desbloqueie a NOVA e saia do protocolo Privacidade para usar a Visão.','sys');
    limparDestaque();
    fechar?.();
    const id = tentativa;
    addMsg('Traga o programa para a frente. Vou aguardar quatro segundos.','sys');
    espera = setTimeout(async () => {
      espera = 0;
      if (id !== tentativa || window.NovaLocked || window.novaPresenca?.privada) return;
      destaqueIniciado = true;
      try {
        const r = await sysCall('tela_destacar',{termo,modo});
        if (id !== tentativa) return;
        if (!r.cancelado) addMsg(r.total ? 'Destaques aplicados em '+r.janela+'.' : 'Nenhum elemento correspondente apareceu na leitura do Windows.','sys');
      } catch (e) { if (id === tentativa) addMsg(e.message,'sys'); }
    },4000);
  }
  D.addEventListener('keydown',e=>{if(e.key==='Escape') limparDestaque();});
  window.novaVisuais = {simulador,laboratorio,visao,destacar,limparDestaque,solicitarModelo,eventoModelagem};
})();
