# NOVA • Atalhos

Versão 2.71.1. Nenhuma IA local, dependência nova ou alteração do atualizador.

## Testar no Windows

1. Extraia o ZIP em uma pasta nova, separada da instalação. Feche a NOVA pelo ícone na bandeja antes de testar. A versão de desenvolvimento pode compartilhar configurações e rotinas com a instalação atual.
2. Com Node.js LTS instalado, abra o terminal nessa pasta. Execute `npm ci` e depois `npm start`.
3. Na janela principal, pressione **Alt+J** ou abra o seletor de modos e escolha **Atalhos e GSM**. Esc fecha. Os pedidos “abrir GSM”, “abrir Studio” e “abrir atalhos” funcionam na entrada normal de texto e voz.

## O que experimentar

- **Meu dia** reúne as ferramentas da NOVA. Ative as cores por estado no núcleo de pontos. Os três perfis usam animação leve e mudam o tom das respostas. Foco pausa as verificações proativas básicas. Os outros dois as ativam. Para reverter, use Desfazer antes de sair dessa aba.
- **Rotinas** abre programas por frase, início do dia ou horário diário enquanto a NOVA estiver em execução. O histórico pode sugerir programas se houver dados suficientes. Revise antes de salvar. Diga “minhas rotinas” para gerenciar.
- **GSM ERP** aceita arquivos Excel confiáveis de até 8 MB. Exporte o financeiro (Receitas e Despesas) ou a base (os, estoque, despesas) do GSM comercial. Também aceita o banco_de_dados.xlsx antigo. Os filtros usam o horário de São Paulo. Os valores refletem apenas o arquivo selecionado. Receita menos despesas não desconta custos de peças separadamente. O mês anterior pode estar incompleto no arquivo. Estoque, retiradas e valores a receber são gerais. O mínimo cadastrado prevalece e a sugestão repõe até uma unidade acima. Abra uma nova exportação para atualizar.
- **Visão** captura um quadro da janela escolhida, encerra o compartilhamento e permite revisar antes de enviar ao Gemini. Não compartilhe senhas nem dados de clientes.
- **Studio** produz textos, roteiros e briefings. Visão e Studio usam a configuração atual do Gemini, sujeitos à cota da conta. Não executam ferramentas nem publicam conteúdo.

Para instalar no Windows, baixe NOVA-Setup-2.71.1.exe na página de versões do GitHub. O ZIP contém o código-fonte.
