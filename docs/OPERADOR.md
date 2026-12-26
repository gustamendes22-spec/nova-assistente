# NOVA · Operador

Abra **Menu → Trabalho → Operador** no aplicativo para Windows. Também dá para escrever ou falar o pedido. Os botões Spotify, Planilha e Computador preenchem exemplos que você pode editar.

## Playlist privada

> NOVA, crie uma playlist com 20 músicas de rock dos anos 2000 sem versões ao vivo.

Para pedir faixas específicas, escreva **Playlist:** e cole um título por linha. Acrescente o artista com um travessão ou cole o link de uma faixa do Spotify. A NOVA busca no catálogo e exibe as correspondências na ordem do pedido. Confira as versões e os artistas, veja as faixas ausentes, desmarque as que quiser e edite o nome. O botão **Criar playlist privada** autoriza a criação de uma nova lista de até 100 faixas.

Deixe **Acompanhar ao vivo** marcado na revisão. Ao clicar em **Criar playlist privada**, a NOVA abre a nova lista no Spotify e mantém o painel visível. O contador recomeça do zero e avança a cada faixa aceita. No final, a NOVA confere a ordem e a quantidade. O Spotify pode demorar para atualizar a tela. O painel acompanha as respostas da API e o botão **Ver no Spotify** reabre a lista.

Use **Pausar** ou **Ctrl + Alt + P** para interromper antes da próxima faixa e **Continuar** para retomar. **Parar** preserva a playlist e as faixas enviadas, inclusive uma que já esteja em trânsito. Para salvar em lote sem abrir o aplicativo, desmarque **Acompanhar ao vivo** antes de criar.

Em **Configurar → Spotify**, conecte a conta novamente para liberar a permissão de criar playlists privadas. A API requer um aplicativo Spotify autorizado para sua conta. Se perder a conexão durante a gravação, confira o Spotify antes de repetir. A lista pode já existir, inclusive vazia.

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
