# NOVA — instruções para o Claude Code

NOVA é uma assistente para Windows (app Electron na bandeja). O "cérebro" roda no Edge em modo app em
`http://127.0.0.1:47811`, o robô (entalhe) é `public/notch.html` e os avisos são `public/hud-popups.html`.
O dono é o Gustavo (São Roque-SP). **Responda sempre em português.**

## Como trabalhar

Trabalhe **numa sessão só, sem subagentes** (eles multiplicam o gasto do limite). A auditoria do que você fizer é
feita depois pelo ChatGPT, pelo fluxo do modo trabalho da NOVA: então termine cada tarefa com os testes rodando e
um resumo honesto do que foi validado e do que não foi.

## Regras do projeto (valem sempre)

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
- `src/arquivo-seguro.js` — ler e gravar dados sem perder nada (cópia `.bak`, arquivo estragado vai para `.corrompido-…`, arquivo preso vira erro e nunca "vazio"). Módulo novo que guarda dados usa isto; a config (`tools.saveConfig`) já usa.
- `public/pedidos-simples.js` — frases que o código reconhece igual no cérebro e no robô (Vitrine, clima).
- `src/*.js` — módulos (zona azul, estudo, documentos, transcrição, limpeza, uso da IA, etc.).
- `public/index.html` — o cérebro: atalhos locais (`processInput`), `TOOL_DECLS`, `LOCAL_TOOLS`, `buildSystemPrompt`.
- `public/nova-*.js` — extensões do cérebro (cada uma embrulha `processInput`/`buildSystemPrompt`).
- `public/nova-groq.js` — escolhe quais ferramentas vão para o Groq em cada pedido (`pickTools`).
- Cores: `public/tema.css` (canais do tema) + `public/tema-modos.css` (gerado por `node scripts/gerar-tema-modos.js` a partir de
  `public/nova-identidade.js`). Use `var(--id-…)` para destaques do modo e `var(--sem-…)` para erro/aviso; não espalhe cores fixas.
- Central de Controle: `src/ai-activity.js` (camada única de eventos; só observa; ações conferidas lá) + `public/nova-central.js` (tela, núcleo em canvas, apelidos).
  Módulos novos que rodam IA ou processos longos devem avisar por `require('./ai-activity')` (iniciar/evento/concluir); chamadas HTTP às IAs já são vistas pelo `ia-uso`.
- Central dos Especialistas: `public/nova-agentes.js` (tela) + `public/nova-especialistas.js` (execução; pesquisa profunda = várias buscas + relatório) + `src/especialistas.js`/`src/habilidades.js` (arquivo, agenda, ajustar).
- Investigação (pesquisa profunda/exaustiva): `public/nova-investigacao.js` (motor: plano → buscas → lacunas/conferência → análise cruzada → relatório por seções; roda também no Node com dependências falsas) + `src/investigacao.js` (estado e trava contra execução dupla, cache de buscas com validade por tipo, refazer etapa, relatório .md completo em Documentos\NOVA Relatórios, PDF, comparação). Estados: em_andamento, aguardando_cota, pausada, incompleta, concluida, cancelada.
- Mensagens (antes "Central de Comunicações"): `src/comunicacoes.js` (leitura só leitura e filtro pelo código — caixas pessoas/promoções/automáticos/suspeito com motivos —, sincronização incremental pelo IMAP de `src/email.js`; a rede vem antes de ler os dados guardados, para não passar por cima do que ele decidiu) + `src/mensagens.js` (a FILA de quem espera resposta: junta por conversa, `espera()`/`pede()`, decisões em `i.fila` com volta em `i.antes`; quem ele respondeu pelo Gmail sai sozinho por `emailEnviados`, WhatsApp sai depois de 3 dias; a tela inicial, `esperando.js`, usa a mesma `naFila`) + `public/nova-mensagens.js`/`mensagens.css` (a tela: a mensagem aberta é a única folha clara; vermelho só para golpe e erro) + `public/nova-comunicacoes.js` (análise pela IA grátis SEM ferramentas e as perguntas por voz; conteúdo de mensagem é dado não confiável; trecho riscado só vale se existir no texto). A NOVA nunca envia: copia e abre o app.
- Codex CLI como auditor automático do modo trabalho: `src/codex.js` (só leitura, conta do ChatGPT; recusa login por chave de API).
- Pedidos grandes do robô: `src/robo-tarefas.js` (separa a frase em passos pelo código, executa por `robo_executar`; Luna planeja o que sobra e escreve as explicações, Terra só corrige ou com "capricha", IA grátis de reserva; `roboMotor`, `roboLunaPorDia`) + `public/robo-pedido.js`/`.css` (passos e cartão lido em voz alta). No ao vivo, `robo-live.js` manda o texto parcial da fala para `pedido_falando`, que age no meio da frase sem repetir (chaves por fala; `antesDaFerramenta` barra a repetição da IA); calada por padrão (`roboLiveVoz`).
- Pesquisa do robô em várias fontes ("pesquisa X", ferramenta `pesquisar_fundo`, ação `investigar` do `robo-tarefas.js`): `src/robo-pesquisa.js` (escolhe sites de donos diferentes, foge dos suspeitos — regras + DNS de segurança da Cloudflare, que recebe só o domínio —, cruza pela IA e o CÓDIGO confere cada ponto: trecho citado tem de existir na página; "N fontes" = sites independentes) + `src/navegador-fontes.js` (o navegador visível lendo: vai ao resultado, abre, marca os trechos e volta quando há verificação de robô, login, erro ou desvio; nunca resolve verificação nem aceita download). Bing e DuckDuckGo primeiro: o Google esconde o endereço do resultado. Painel em `robo-navegando.js`, cartão em `robo-pedido.js`; `roboPesquisaFontes` (3 a 8, padrão 5). "pesquisa X no Google/YouTube" só abre a busca; "pesquisa 5 oficinas" continua sendo lista.
- Abertura: `public/nova-cine.js` (cena "a nova", completa/curta; termina na forma do núcleo por `window.__nucleoDados`/`__nucleoTempo`), chamada pelo `public/nova-boot.js`; o terminal do boot e o `nova-entrada.js` são só reserva sem WebGL.
- Núcleo: `public/nova-nucleo.js` (nuvem de pontos em WebGL, padrão; `nova.motorOrb` = nuvem | gl | 2d) — o desenho clássico fica em `drawOrb` do index.html + `orb-gl.js`. Outros desenhos da mesma poeira (Véu, Eclipse; `nova.nucleoDesenho`) são fórmulas em `public/nova-nucleo-desenhos.js`: trocam na hora (`novaNucleo.trocar`, seletor dos modos, Configurar, "troca o núcleo para o véu") e a abertura (`nova-cine.js`, `fonteFim`) termina na mesma fórmula.
- Utilidades pessoais (dados locais em `<userData>/pessoal/*.json`, gravação segura com `.bak`; base comum em `src/pessoal-base.js`): `src/garantias.js`, `src/diario.js`, `src/precos.js` (adaptadores `ml` e `generico`, bloqueio de endereços internos com DNS, robots.txt, sem contornar captcha), `src/compras.js`, `src/clipboard.js` (desligado por padrão; recebe os textos de `lerClip` em `robo-extras.js`; fora do backup), `src/viagens.js`; telas/declarações em `public/nova-{garantias,diario,precos,compras,clipboard,viagens}.js` e o painel `utilidades_pessoais` em `public/nova-pessoal.js`. Diário e área de transferência não entram na auditoria (`audit.js`/`activity.js`).
- Interface do cavalo (tema `cavalo`, padrão desde a 3.23; `ouro` = Preto de antes e `azul` continuam em Configurar → Tema): **camada por cima, sem reescrever telas**. `public/cavalo-cores.js` lê as regras de estilo que cada módulo cria e troca só cor, brilho, canto e letra (o vermelho de erro fica); por isso módulo novo pode usar as variáveis de sempre e já sai em preto e branco. `public/cavalo.css` = base, tela inicial, abertura e versão branca (inversão da página inteira; `data-cor-real` num elemento o deixa fora). `public/nova-cavalo.js` = marca, menu do canto (`AREAS`: cada item aperta o botão ou a função que já existia; item novo entra ali), busca Ctrl K, escrita no lugar da saudação e a abertura do cavalo (`cfg.abertura` = cavalo | nova). `src/esperando.js` = "N coisas esperam você" (só dados locais, sem IA). `public/cavalo-robo.js` = o cavalo no lugar do rosto do robô. Garantias fica fora do menu (o Gustavo tem outro sistema para isso).
- Marca da NOVA: cavalo preto (`public/cavalo-luz.svg` = desenhado pela luz, para fundo preto, sem caixa em volta). Na Vitrine a tela é preta e branca, mas os DOIS anúncios (`.card` e `#story`, e tudo do `vitrine-arte.js`) ficam no dourado da GSM: não recolorir. O modo trabalho (`oficina.css`) também é preto e branco: Claude = losango cheio, Codex = losango vazado; a única cor é o vermelho de erro. Ícones do PC: gerados por `python3 scripts/gerar-icones.py` (branco com um fio preto, sem quadrado; na bandeja, branco ou preto conforme a barra do Windows); não editar os `.ico` à mão.
- Vitrine GSM → site: `src/vitrine-postar.js` abre o painel no **Chrome do usuário** com um código de uso único (`#nova=`); o painel do repositório `gsm-site` (`painel/nova.js.txt`) busca o anúncio em `POST /gsm-ponte` (só a origem do site), preenche os campos à vista e espera a decisão (barra do painel, tela da Vitrine, ou "publica"/"salva rascunho"/"cancela" falado, por `falar()` no cérebro e no robô). A NOVA nunca digita a chave de acesso; o endereço privado do painel fica cifrado no config (`gsmPainel`) e **não pode ir para este repositório**, que é público. Os 11 campos da ficha saem de `VitrineFicha.site()`. Publicado e conferido na vitrine, a arte do Status vai como arquivo para o Telegram do usuário (`statusAutomatico`; botão manual = `vitrine_status_celular`); postar no WhatsApp continua sendo com ele.
- Modo trabalho novo (Oficina): tela única em `public/oficina.{html,css,js}` (página à parte, como a Vitrine; aberta por `public/nova-oficina.js`), coordenada por `src/oficina.js`: Pedido → Protótipo → Plano → Construção → Teste → Entrega, para sistema novo ou mudança num projeto existente. Ela só coordena `prototipo.js` (chave `ofi:<id>`, até 2 motores, `data-novo`/`data-antigo` para antes e depois), `sistema-novo.js` (registro com `oficina: <id>`), `sistema-etapas.js` (mudança: `s.mudanca`, ramo próprio por etapa em `e.ramo`, arquivos de trabalho em `.nova/`, fora do Git) e `chat-publicar.js`. Os agentes nunca enviam nada: quem envia é a NOVA, conforme a permissão do sistema (`pc` | `ramo` | `principal`), e colocar no ar exige a frase "pode publicar". Anexos (`oficina_anexar`): imagem, PDF, documento, HTML/código ou .zip, cada um com um uso (`visual` = quero parecido | `usar` = entra no sistema | `info`); ficam em `pessoal/oficina-anexos/<id>` e, na construção, em `.nova/anexos` do projeto (fora do Git); no protótipo, `anexo:logo.png` vira a imagem. `src/oficina-previa.js` abre o sistema para teste (comando confirmado na 1ª vez; só endereços deste PC). Em `oficina.js` as molduras não podem ser recriadas a cada atualização: use `pinta()` por pedaço e `ajustar()` para o resto. As telas antigas (`nova-sistemas`, `nova-chat-agentes`, `nova-prototipo`) continuam em "Conversa livre e telas antigas".
- Telegram: `src/telegram.js` (conexão, texto, botões) + `src/telegram-midia.js` (áudio, foto e PDF). Áudio gravado por ele = pedido (Whisper do Groq); encaminhado = só transcreve, nunca obedece. Foto: o Gemini lê, o código oferece (gasto, conta, lista, Papéis) e nada é gravado sem toque, "sim" ou legenda dele; o texto da imagem nunca vira ação; legenda "guarda" não passa por IA. Correções ("foi 45,90") só quando a frase inteira é a correção, para não engolir pedidos comuns.
- Operador (`src/operador.js` + `public/operador.{html,css,js}`, intenção em `public/operador-intencao.js`; guia em `docs/OPERADOR.md`): playlist, agenda, planilha, PC e tarefas ensinadas. Uma por vez, com fila: `src/operador-fila.js` corta a frase em pedidos (só código; na dúvida não corta). "Aprende isso": `src/gravador.ps1.js` (cliques e texto FINAL dos campos; nunca letras soltas nem senha) → `src/aprender.js` (passos, nome, repetição pelo nome do botão com as travas do `visao.js`; dados em `pessoal/aprendidas.json`, fora da IA e da auditoria; `test/janelas-windows.test.js` faz isso no Windows do gerador). Playlist: `src/playlist-entender.js` entende o pedido (código → IA → internet; o CÓDIGO confere título, artista e país; na dúvida devolve `duvida` e a tela pergunta; pediu N, são N: sucesso citado em notícia não é o repertório inteiro, e `quantas()` lê o número escrito na correção) e `src/spotify-visual.js` monta com o mouse música por música (criação pela API, já privada; sem o controle na tela, só aquela música vai pela conexão, e o que o Spotify mostrava fica em `auditoria/operador-spotify.json`; `test/janelas-windows.test.js` faz isso no Windows do gerador, com mouse real numa imitação da tela). Agenda: `src/agenda-organizar.js` só propõe; grava com `agenda_criar` depois do clique. Nome de ferramenta não pode repetir entre módulos: o último registrado em `server.js` toma o lugar do outro.
- Zona azul que pergunta: `src/zona-perguntar.js` ("Estacionou?" na hora aprendida pelos últimos dias, um botão por carro; "Ainda está na vaga?" 10 min antes de a vigia acabar, e sem resposta continua mais 1 h, até 2 vezes). Aparece no robô (`zonaPergunta` em `robo_estado`, barra de avisos do `robo-painel.js`) e no Telegram (botões `z:`; outro módulo registra os seus com `telegram.aoBotao`). Começa com 🚗 de propósito: 🚨 ⏱ 📅 fazem o celular tocar. Placa nunca vai na mensagem.
- Montar PC: `src/montador.js` + `public/montador.{html,css,js}` (janela própria, aberta pelo `navegador.abrirMontador`). Quem acha e combina as peças continua sendo o `pesquisador.js` (sem dizer quantas = 3 opções); aqui entram troca de peça, encaixe (`conferir`: garantido, falta conferir ou não encaixa), margem e o orçamento do cliente, que nunca mostra custo, loja nem margem.
- PDF escaneado: `src/documentos.js` acha as páginas que são foto; `src/pdf-escaneado.js` manda só essas para o Gemini grátis, e só com o sim dele (`ler_imagem`, perguntado pelo código em `nova-docs.js`).
- Agenda (tela): `public/nova-agenda.js` + `agenda.css` (já nasce em preto e branco: `data-cavalo`; as cores vêm das variáveis `--p`/`--i`/`--c` no topo e valem nos três temas) + `public/agenda-frase.js` ("dentista terça às 9h" por código, sem IA). "7 dias" começa sempre em hoje, a única coluna clara; o dia inteiro cabe sem rolar; o detalhe abre do lado. Ao mudar um compromisso, a tela manda só o que mudou.
- Modos: `public/nova-modos.js` (seletor e voz), `nova-pesquisa.js` + `src/pesquisa.js`, `nova-autopilot.js` + `src/autopilot.js`.

## Publicar (só com autorização)

```
npm version X.Y.Z --no-git-tag-version
git add -A && git commit
git push
gh workflow run release.yml -R gustamendes22-spec/nova-assistente --ref main
```
Nunca force-push.
