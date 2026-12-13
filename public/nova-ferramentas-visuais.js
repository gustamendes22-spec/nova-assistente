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
    texto(menu,'Arraste para girar. Use a roda para ampliar. Para inspecionar um aparelho real, importe o modelo correspondente.','small');
    window.__novaLabAberto = true;
    aoFechar(() => { ativo=false; window.__novaLabAberto=false; renderer?.fechar(); });
    abrirDidatico();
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
  window.novaVisuais = {simulador,laboratorio,visao,destacar,limparDestaque};
})();
