# NOVA · Operador

Abra **Menu → Trabalho → Operador** no aplicativo para Windows. Também dá para escrever ou falar o pedido. Os botões Spotify, Planilha e Computador preenchem exemplos que você pode editar.

## Playlist

> Monta uma playlist de rock internacional.
> Monta uma playlist com as músicas do Chitãozinho e Xororó.
> Monta uma playlist do show Entre Tempos.
> Cria uma playlist para treinar com 30 músicas, sem ao vivo.

A NOVA entende artista (mesmo com o nome falado errado), estilo, show, turnê, álbum, filme e momento, e mostra o que entendeu antes de montar.

- **Nacional e internacional**: o país de cada artista é conferido no MusicBrainz, um cadastro público de música (grátis, recebe só o nome do artista).
- **Show e turnê**: ela procura na internet quem toca e o repertório. Só vale o que está escrito na página. Se a turnê ainda não estreou, usa os sucessos dos artistas e avisa.
- **Estilo e momento**: a IA sugere e cada música é procurada no Spotify. Título e artista têm de bater. O que ficou de fora aparece numa lista.
- **Na dúvida ela pergunta.** Se entendeu errado, escreva em "Não era isso?" e ela refaz.

Com a seleção completa, a montagem começa sozinha em 14 segundos. Qualquer clique, tecla ou rolagem na janela do Operador segura a contagem (Ctrl + Alt + P também), e aí você pode desmarcar músicas e mudar o nome.

- **Com o mouse** (padrão): a playlist já nasce privada, a NOVA abre ela no Spotify, digita cada música na busca da própria playlist e clica em Adicionar. Deixe o Spotify instalado, maximizado e na mesma conta da NOVA. Se um controle não aparecer na tela, só aquela música vai pela conexão, depois de conferir que ela não entrou. A última falha fica em `auditoria/operador-spotify.json`, na pasta de dados da NOVA, com o que o Spotify mostrava.
- **Ao vivo**: adiciona uma música por vez, com o mouse livre.
- **Rápido**: salva todas de uma vez, sem abrir o Spotify.

Para escolher as músicas uma a uma, escreva **Playlist:** e cole um título por linha, com o artista depois de um travessão, ou o link da música.

Mover o mouse ou apertar **Ctrl + Alt + P** pausa; **Continuar** refaz a busca da música em que parou. **Parar** mantém a playlist e as músicas já adicionadas. Em **Configurar → Spotify**, conecte a conta para liberar a criação de playlists.

## Agenda

> Organiza a minha semana.
> Organiza minha agenda: 2 horas para estudar e terça às 9h dentista.

Ela junta tarefas, prazos em aberto e o que você escreveu, e encaixa nos horários livres: dentro do expediente, com o almoço livre, antes do prazo e sem bater com o que já está marcado. É uma proposta: nada é gravado antes de **Colocar na agenda**, e **Desfazer** tira só o que ela marcou. Compromissos que já existem não são movidos nem apagados.

## Planilha ao vivo

> Pesquise cinco opções de SSD de 1 TB e monte uma planilha com preços e fontes.

> Crie uma planilha da lista "Peças da loja".

Para testar diretamente, cole estas três linhas no Operador.

```
Produto;Quantidade;Preço unitário
Memória;2;149,90
SSD;1;295,00
```

O Excel para Windows, quando instalado e disponível, abre uma pasta de trabalho nova e preenche as linhas. Sem Excel instalado, acompanhe pelo painel. O arquivo fica em **Documentos → NOVA Planilhas**. Confira o total de R$ 594,80 e altere a quantidade para testar as fórmulas. A NOVA confere os dados gravados. Revise preços e fontes de pesquisas antes de enviar uma cotação.

A entrada direta com tabulações ou ponto e vírgula dispensa a IA para organizar as células. Pedidos em linguagem natural usam o modelo configurado. Limites por arquivo de 500 linhas e 20 colunas, com até 15.000 caracteres por pedido. Pedidos de pesquisa aceitam até 600 caracteres.

## Computador

> Operador, abra o Bloco de Notas e escreva uma lista de tarefas para hoje.

Leia o pedido e clique em **Iniciar no PC**. O modelo pode receber os títulos das janelas e os elementos da janela em uso. Se precisar de uma captura, o Gemini pode receber a imagem da janela. Feche dados privados antes de iniciar. A automação depende dos controles que cada aplicativo expõe ao Windows. Deixe o computador desbloqueado e acompanhe as etapas.

- Use **Ctrl + Alt + P**, o botão **Pausar** ou mova o mouse durante a automação do PC. Para continuar, acrescente uma orientação se necessário.
- O painel aceita uma tarefa por vez. A rodada de controle do PC para após 40 ações ou 15 minutos e permite continuar. O pedido pode ter até 600 caracteres.
- A NOVA pede confirmação para ações identificadas como sensíveis. Bancos, terminais e campos de senha têm restrições. Assuma a tarefa se precisar entrar em uma conta.
- Cancelar interrompe as próximas ações. As que já foram feitas podem permanecer no aplicativo. Confira também arquivos parciais caso interrompa o Excel.
