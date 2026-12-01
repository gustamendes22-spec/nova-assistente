# NOVA — instruções para o Claude Code

NOVA é uma assistente para Windows (app Electron na bandeja). O "cérebro" roda no Edge em modo app em
`http://127.0.0.1:47811`, o robô (entalhe) é `public/notch.html` e os avisos são `public/hud-popups.html`.
O dono é o Gustavo (São Roque-SP). **Responda sempre em português.**

## Equipe de agentes

A sessão principal é o **construtor**: é a única que edita arquivos. No fim de cada mudança importante, chame
os revisores em paralelo (eles só leem, então não há conflito):

- `revisor` — bugs, casos esquecidos, duplicação, o que pode quebrar o que já funciona
- `seguranca` — chaves, permissões, entradas abusáveis, dados pessoais, o que vai para a internet
- `testador` — roda os testes e usa o sistema como o Gustavo usaria, para provar que funciona
- `ideias` — só quando pedido: sugere melhorias que agregam ao projeto, dentro das regras abaixo

Corrija o que eles apontarem (ou explique por que não) **antes** de dizer que está pronto ou de pedir para publicar.
Os revisores não são chamados para mudanças triviais (texto, um ajuste de uma linha).

## Regras do projeto (valem para todos os agentes)

- **Não reconstruir o projeto do zero nem criar funcionalidades duplicadas.** Procure antes se já existe algo parecido.
- **Não alterar funções que já funcionam** sem necessidade. Prefira acrescentar a mudar.
- **Nada de APIs pagas, assinaturas ou serviços com custo** sem autorização explícita. Nunca usar uma API paga
  como alternativa silenciosa. Hoje: Groq e Gemini nas cotas grátis, Open-Meteo/MET Norway para o clima.
- **Não usar IA local.**
- **Chaves de API nunca no código nem no frontend.** Elas ficam no cofre (`src/cofre.js`, DPAPI). O repositório é público.
- **Não publicar, enviar para produção, apagar dados importantes ou mudar configuração crítica sem autorização.**
  Publicar só depois de o Gustavo escrever "pode publicar" (ou "publicar") para aquela mudança.
- **Não sobrescrever arquivos do usuário; apagar = mandar para a Lixeira.** Gmail e WhatsApp são só leitura.
  Nunca digitar senhas no PC dele. Não automatizar o ChatGPT nem o claude.ai.
- **Nada de reescrita grande de uma vez.** Mudanças pequenas, testadas, uma de cada vez.
- **Uma função só está pronta depois de testada.** Diga exatamente o que foi validado e o que não deu para testar
  (por exemplo, o que só funciona no Windows real).

## Como testar

- `npm test` — testes do núcleo (`test/nucleo.test.js`). Toda função nova ganha teste aqui.
- `node -e "require('./src/server')"` — o `npm test` não carrega o `server.js`; isto pega erro de sintaxe nele.
- Interface (cérebro, robô, avisos): abrir as páginas de `public/` com um servidor de teste (`startServer` de
  `src/server.js` com `tools.loadConfig` apontando para um config temporário) e usar Playwright. No cérebro,
  esconda o `#novaBoot` com `style.display='none'` (não remova: ele segura as teclas).
- Muita coisa só existe no Windows (PowerShell, menu Iniciar, Lixeira, janelas). Nesses casos, simule a parte do
  Windows no teste e avise que falta conferir no PC dele.

## Mapa rápido

- `src/main.js` — Electron: bandeja, janelas, entalhe, HUD.
- `src/server.js` — servidor local; ferramentas registradas com `Object.assign(tools.TOOLS, …)`.
- `src/tools.js` — ferramentas do PC (`runTool` registra auditoria e desfazer).
- `src/*.js` — módulos (zona azul, estudo, documentos, transcrição, limpeza, uso da IA, etc.).
- `public/index.html` — o cérebro: atalhos locais (`processInput`), `TOOL_DECLS`, `LOCAL_TOOLS`, `buildSystemPrompt`.
- `public/nova-*.js` — extensões do cérebro (cada uma embrulha `processInput`/`buildSystemPrompt`).
- `public/nova-groq.js` — escolhe quais ferramentas vão para o Groq em cada pedido (`pickTools`).

## Publicar (só com autorização)

```
npm version X.Y.Z --no-git-tag-version
git add -A && git commit
git push
gh workflow run release.yml -R gustamendes22-spec/nova-assistente --ref main
```
Nunca force-push.
