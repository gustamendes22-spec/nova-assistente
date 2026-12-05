# NOVA — Auditoria, arquitetura e roteiro (v2.6.0)

Este documento registra a auditoria do código, a arquitetura atual e o que ainda falta. **Validado** significa "coberto por teste automático ou por teste de interface simulado". O que depende do Windows real (câmera, CDP, janelas, IA de verdade) está marcado como **não validado aqui**.

## 1. Auditoria (estado encontrado antes da v2.6.0)

| Área | Achado | Gravidade | Situação |
|---|---|---|---|
| Testes | Não existia nenhum teste automático (`npm test` inexistente). | Alta | **Corrigido**: `test/nucleo.test.js` com 8 testes, que também rodam no Windows antes de cada versão (release.yml). |
| Segurança de caminhos | `checkAllowed` comparava só o caminho textual. Um atalho (symlink/junction) dentro de uma pasta liberada podia apontar para fora dela. | Alta | **Corrigido**: resolve o caminho real (`realOf`) e exige que os dois estejam dentro da pasta liberada. Testado. |
| Rastreabilidade | Não havia registro do que a NOVA executava. | Média | **Corrigido**: `src/audit.js` grava em `userData/auditoria/AAAA-MM.jsonl` e esconde chaves e tokens. Testado. |
| Confirmações | Pedidos de confirmação só no app (lista `CONFIRM`); o servidor executa o que recebe com token válido. | Média | **Pendente**: política de ferramentas no servidor (ver roteiro). |
| Extensão por monkey-patch | Os módulos reescrevem as funções globais (`executeTool`, `processInput`, `runAgent`…) em cadeia, e a ordem de carregamento importa. | Média | **Aceito por ora**: ordem documentada abaixo. Substituir por API de ganchos (roteiro). |
| `index.html` | Cerca de 1.600 linhas com lógica central. | Baixa | Novas funções vão para módulos separados, sem reescrita. |
| Porta CDP | Depuração remota em 127.0.0.1 para a tela cheia. | Baixa | Risco aceito (só local). |
| Injeção de prompt | Já existia varredura (`SCAN_RX` em nova-pro.js). | — | Estendida às ferramentas de código, Git, terminal e tarefas. |
| Laços do agente | Limite de passos (`__agentMax`) e cancelamento. | — | Mantidos. |

## 2. Arquitetura

```
Electron (main.js) ── bandeja, janelas, CDP/F11, atualização automática
   │
   ├─ Servidor local 127.0.0.1:47811 (server.js, token x-nova-token)
   │    tools · memory · claude · screen · extras · activity · telegram · health
   │    audit (registro) · dev (programação/Git/terminal) · agenttasks (histórico/retomada)
   │
   └─ Cérebro (Edge --app → public/index.html)
        hud → nova-extra → mascot → nova-kobi → nova-groq → nova-pro → nova-hud
        → nova-agent → nova-dev → nova-mind → nova-boot   (ordem dos ganchos)
```

**Ciclo de uma tarefa (modo agente):** o pedido entra pelo `processInput`. A memória relevante é anexada pelo `recall`, que detecta o projeto citado. Depois `planejar_tarefa` monta o plano visível, e cada ferramenta executada é registrada em `acoes` e no registro de auditoria. Cada etapa termina com `etapa_concluida`, até o resumo final. O plano é salvo a cada mudança em `tarefas-agente.json`; se a NOVA reiniciar no meio, ela oferece retomar (válido por 24 h).

**Programação segura:** antes de editar, a NOVA cria um ponto de recuperação no Git (`git stash create` + `refs/nova/pontos/…`) sem mexer nos arquivos. Só edita dentro de repositórios Git, com troca exata de trecho, nunca sobrescreve arquivos e mostra o diff. Comandos de publicação (`git push`, `npm publish`) e destrutivos ficam bloqueados. O Claude Code também ganha ponto de recuperação e um resumo das alterações.

**Escolha de IA:** Gemini (chave do usuário) e Groq gratuito, nesta ordem de fallback (a IA local foi removida). Nenhum serviço pago novo foi adicionado. O modelo em uso aparece no HUD.

## 3. Roteiro (o que falta da especificação, em ordem combinada)

**Próximo (combinado):** modo Claude pelo Claude Code com a assinatura do usuário (Sonnet/Opus, liga/desliga, "pergunta pro Claude…", avisar se ANTHROPIC_API_KEY estiver definida); continuar sessões do Claude Code na web (`claude --teleport`); publicar na main só com autorização (mostra o diff antes do commit/push).

1. **Orquestração:** validar o resultado de cada etapa automaticamente; replanejar sozinha quando uma etapa falhar; tarefas em segundo plano.
2. **Programação:** aprovar ou desfazer as alterações de uma tarefa na Central (voltar ao ponto de recuperação); adaptadores para Gemini CLI, Codex e Aider.
3. **Provedores:** escolher a IA pelo tipo de tarefa (simples → Groq/local; complexa → Claude Code), sempre priorizando o gratuito.
4. **Windows:** controle de janelas e botões de programas (UI Automation) e preenchimento de formulários no navegador, com confirmação.
5. **Memória:** tela na Central para revisar, editar e apagar memórias.
6. **Segurança:** confirmação também no servidor (política de ferramentas); API de ganchos no lugar das reescritas de funções.
7. **Testes e otimização (fases 4–5):** levar os testes de interface para o CI; dividir o index.html em módulos; medir o desempenho.

**A validar no PC real:** retomada de tarefa após reiniciar, download de repositório privado (login do GitHub), câmera, tela cheia e IA real.

## 4. Como testar

- `npm test`: testes do núcleo (caminhos/atalhos, auditoria, memória híbrida/status/projeto, perfil de projeto, bloqueio do terminal, Git, histórico de tarefas).
- Testes de interface (Playwright com servidor simulado) foram usados no desenvolvimento para validar o modo agente, a retomada, a memória por projeto, a Central, o briefing e a tela de boot. Eles não fazem parte do pacote.
