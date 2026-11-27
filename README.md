# NOVA — assistente pessoal para Windows

Assistente de voz com esfera animada, comandos rápidos, conversa com IA (Gemini, grátis), câmera (escaneamento facial e poderes com gestos) e **acesso ao computador**: navegar em pastas, procurar arquivos, abrir programas, organizar, renomear e mandar para a Lixeira — sempre pedindo confirmação antes de qualquer ação arriscada.

## Instalar (jeito fácil)

1. Abra a aba **Releases** deste repositório e baixe o arquivo `NOVA-Setup-x.y.z.exe`.
2. Dê dois cliques. Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações → Executar assim mesmo** (o aviso aparece porque o app não tem certificado pago; é normal para apps pessoais).
3. A NOVA abre sozinha. Depois, ela fica no ícone ao lado do relógio, e **Ctrl+Alt+N** abre a janela.

As atualizações chegam sozinhas: quando sair uma versão nova, o app baixa e pergunta se pode reiniciar.

## Primeira configuração

- Permita o **microfone** (e a **câmera**, se for usar os poderes) quando a janela pedir.
- Em **⚙ Configurar**, cole sua chave grátis do Gemini (https://aistudio.google.com/apikey). Sem ela, os comandos rápidos funcionam, mas a conversa e o controle do computador por IA não.
- Em **Voz**, escolha uma voz com "Online (Natural)" no nome (ex.: Francisca) para uma fala mais natural.

## O que dá para pedir

| Pedido | O que acontece |
|---|---|
| "abre a pasta Downloads" | abre no Explorador |
| "abre o Word" / "abre a calculadora" | abre o programa |
| "o que tem na minha área de trabalho?" | lista e resume |
| "procura meu currículo" | busca pelo nome nas suas pastas |
| "organiza meus downloads por tipo" | cria pastas e move os arquivos (pede confirmação) |
| "renomeia o arquivo X para Y" | renomeia (pede confirmação) |
| "apaga o arquivo X" | manda para a Lixeira (pede confirmação) |
| "cria um arquivo lista.txt nos documentos com…" | salva o texto (pede confirmação) |
| "previsão do tempo para amanhã", "timer de 5 minutos", "toca lo-fi no YouTube" | comandos rápidos |
| "escaneia meu rosto", "ativar poderes" | câmera |

## Segurança

- Por padrão, a NOVA só mexe dentro da sua pasta de usuário (`C:\Users\seu-nome`). Outras pastas/discos podem ser liberados no ícone da bandeja → **Pastas permitidas → Liberar outra pasta…**
- Ela nunca mexe em pastas do sistema (`Windows`, `AppData`, chaves SSH etc.), nunca sobrescreve arquivos e **não apaga de verdade**: tudo vai para a Lixeira.
- Mover, renomear, apagar e salvar arquivos sempre mostram o que vai acontecer e esperam o seu "sim".
- A ponte com o computador só aceita pedidos da própria janela da NOVA (servidor local em `127.0.0.1` com token secreto que muda a cada abertura).
- A chave do Gemini fica salva só no seu computador, nunca no código.
- Tudo o que ela faz fica registrado em **bandeja → Ver registro de atividades**.

## Para desenvolver

Precisa do [Node.js](https://nodejs.org) (versão LTS).

```bash
npm install     # uma vez (ou quando mudarem as dependências)
npm start       # abre a NOVA em modo desenvolvimento
```

- Mudou algo em `public/index.html`? Aperte **Ctrl+R** na janela da NOVA.
- Mudou algo em `src/`? Feche pela bandeja (Sair) e rode `npm start` de novo.

### Lançar uma versão nova

1. Aumente `"version"` no `package.json` (ex.: `1.0.1`).
2. Crie uma tag `v1.0.1` e envie para o GitHub. O GitHub Actions gera o instalador e publica em Releases.
3. Os apps instalados se atualizam sozinhos.

## Estrutura

```
src/main.js     app da bandeja: inicia o servidor e abre a janela (Edge/Chrome em modo app)
src/server.js   servidor local (127.0.0.1) com token
src/tools.js    ferramentas do computador (arquivos, programas, sites)
public/         interface (esfera, voz, câmera, IA)
assets/         ícones
```
