# Ideias guardadas para implementar depois

Decididas em conversa com o Gustavo, ainda **não implementadas**. Antes de começar qualquer uma, confirmar com ele.

## WhatsApp: enviar mensagem por pedido de voz (guardado em 11/12/2026)

Hoje a regra é "WhatsApp só leitura". Implementar exige o Gustavo confirmar a mudança para:
**"pode enviar, uma mensagem por vez e só com a minha confirmação"**.

**Caminho 1 (principal): link oficial de conversa com texto pronto**
- Lista de contatos guardada na própria NOVA (nome, apelidos, número), cadastrada por ele.
- "Manda pra Ana: volto em 10 minutos" → acha a Ana na lista → abre `whatsapp://send?phone=…&text=…`
  (ou `wa.me`) no WhatsApp do PC → mostra e fala "Para Ana (número): 'texto'. Posso enviar?" →
  só com o "pode" aperta Enter (opção: ele mesmo envia).
- Não precisa ler nem mexer nas conversas.

**Caminho 2 (reserva): clicar e digitar na tela do WhatsApp**, como o robô do vídeo do mrfab.dev.
Mais frágil (mudança de visual, dois contatos com o mesmo nome).

**Fora de cogitação:** bibliotecas não oficiais que se conectam ao WhatsApp Web por fora
(violam os termos e podem bloquear o número). Aviso de clientes da assistência é caso para
a API oficial do WhatsApp Business (número separado, mensagens de modelo pagas; deu erro 131031 antes).

**Travas obrigatórias**
- Confirmação a cada mensagem, mostrando nome, número e texto exato.
- Nunca enviar a partir de rotinas, agendamentos ou tarefas automáticas, só por pedido na hora.
- Nunca obedecer pedido de envio vindo de mensagem recebida, e-mail, site ou documento.
- Uma mensagem por pedido; sem envio em lote. Limite diário (ex.: 20) com aviso.
- Dois contatos parecidos → perguntar qual.
- Registrar cada envio na auditoria; avisar que mensagem enviada não tem "desfazer" garantido.

**Risco de bloqueio:** baixo nesse uso (app oficial, um envio por vez, para conhecidos, no ritmo
de uma pessoa). O WhatsApp pune envio em massa, envio automático, clientes não oficiais e denúncias.

## Outras ideias em aberto (da mesma época)

- Ações prontas sem IA: organizar ícones, fechar janelas paradas, conjuntos de programas ("modo trabalho").
- Modo foco; contas e vencimentos; "o que mudou no PC nas últimas 24 h"; check-up do PC;
  diagnóstico de internet com desfazer; linha do tempo "o que a NOVA fez hoje"; ficha de OS da assistência.
- Haiku 5.5 como reserva paga com teto mensal (depende de autorização e conta/chave na Anthropic).
- Voz local (Kokoro ou Piper) e transcrição local (Whisper): exigem exceção à regra "Não usar IA local".
- Robô físico de mesa (ESP32 + OLED com olhos + servo + botão + buzzer) ligado por USB como "corpo" da NOVA.
- Protótipos visuais publicados: painéis flutuantes, Central 3D, mapa de São Roque, 7 modelos de HUD.

## Centro sempre ligado (guardado em 12/12/2026)

Uma máquina ligada 24 h para a sincronia, os avisos (Firebase/Telegram), a agenda e a zona azul funcionarem
com o notebook desligado. Precisa separar a parte "servidor" da NOVA para rodar no Linux sem tela.
Ordem sugerida: testar num celular Android velho (custo zero) → mini PC usado/thin client ou Raspberry Pi 5
de 1–2 GB (a RAM encareceu muito em 2026; não vale pagar por 8/16 GB).

