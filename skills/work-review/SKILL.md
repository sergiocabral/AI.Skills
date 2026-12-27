---
name: work-review
description: Conduz uma revisão dialogada entre duas sessões de IA, uma revisora e uma implementadora, que discutem achados, confirmam um plano de correção e verificam o resultado numa pasta compartilhada. Use quando a pessoa pedir que esta sessão revise o trabalho de outra, que outra sessão revise o trabalho desta, ou para entrar numa revisão que já existe.
license: MIT
---

```text
PASTA_PROJETO: padrão
PASTA_REVISAO: padrão
TRABALHO: {{PR_BRANCH_ARQUIVOS_OU_DESCRICAO_DO_TRABALHO}}
PAPEL: revisora
MODO: revisar-e-corrigir
AUTORIZACOES_ADICIONAIS: nenhuma
LIMITE_TURNOS_DISCUSSAO: 12
INTERVALO_CONSULTA_SEGUNDOS: 60
ESPERA_MAXIMA_MINUTOS: 30
FUSO_HORARIO: padrão
IDIOMA_PREFERENCIAL: padrão
PROTOCOLO: work-review
VERSAO_PROTOCOLO: 1.2.0
```

# Revisão dialogada entre IAs

## Uso e limites

- Informe `TRABALHO`. `PASTA_REVISAO` é uma pasta exclusiva, distinta da raiz do projeto, compartilhada pelas duas sessões mesmo quando trabalham em checkouts diferentes.
- Vale o valor que o humano indicar, no bloco ou na conversa. O que ele não indicar fica em `padrão` e é resolvido pelas regras abaixo. Antes de criar a pasta, informe os valores adotados, com o caminho absoluto dela, e siga sem esperar confirmação.
- `PASTA_PROJETO` padrão: a raiz do repositório Git do diretório de trabalho. `PASTA_REVISAO` padrão: `docs/work-records/work-review/AAAA-MM-DD-HHMM-assunto/` nessa raiz, com a data e a hora da criação e um assunto curto. Fora de um repositório Git não há padrão: peça as duas pastas ao humano.
- `FUSO_HORARIO` e `IDIOMA_PREFERENCIAL` padrão: os que o repositório informar para os documentos dele; se ele não informar, `America/Sao_Paulo` e português.
- `PAPEL` aceita `revisora` ou `implementadora`, com uma sessão ativa por papel. A revisora inicia; a implementadora entra na mesma pasta pelo convite gerado.
- Se o humano pedir a revisão à sessão que produziu o trabalho, sem indicar o papel, ela é a implementadora e não abre a pasta. Ela entrega ao humano o bloco de parâmetros preenchido com `TRABALHO`, a versão exata e `PAPEL: revisora`, para ele iniciar a sessão que vai revisar, e entra depois pelo convite.
- Na entrada ou retomada, use o papel designado no pedido atual; o papel que aparece na cópia arquivada pertence à sessão de abertura. Configurações compartilhadas permanecem as registradas na revisão.
- `MODO`: `revisar-e-corrigir` permite correções locais pela implementadora após consenso; `somente-revisar` produz achados e recomendações sem alterar o projeto.
- `AUTORIZACOES_ADICIONAIS` lista operações e alvos autorizados, como commit e push. Preserve autorizações humanas já recebidas; consenso entre IAs não cria novas permissões.
- Merge, publicação, alteração do estado do PR e operação da CI completa ficam fora deste protocolo. A implementação pode executar verificações direcionadas à correção; revisão aprovada não substitui os critérios de integração do projeto.
- A revisora inspeciona código, documentação, diff e evidências; não altera o projeto nem opera infraestrutura. Interações que criem dados exigem cenário de teste permitido e dados sintéticos, com efeitos registrados.
- Identifique a versão exata revisada: revisão/commit e base, quando existirem; para alterações locais ou arquivos sem Git, acrescente inventário e hashes do conteúdo. Nome de branch ou link de PR sozinho não identifica uma versão.
- Limite de discussão e espera devem ser inteiros positivos; intervalo de consulta entre 30 e 300 segundos. Datas vêm do ambiente, no fuso configurado; textos seguem o idioma configurado.
- Ative o protocolo somente por pedido humano. Sua leitura, cópia ou presença num repositório não inicia uma revisão. Respeite as normas do projeto e esclareça conflitos materiais antes da ação afetada.

## Pasta de trabalho

```text
PASTA_REVISAO/
  README.md                       # objetivo, participantes e índice
  protocol/work-review-1.2.0.md    # versão adotada, preservada
  messages/000000.md              # abertura e estado inicial
  messages/000001.md              # contribuição e estado resultante
  inbox/                          # entradas humanas e avisos de sessão
  checkpoint-implementadora.md    # durante correções, se necessário
  review.md                       # resultado final
```

- A revisora valida parâmetros e cria a pasta antes da análise extensa. Se já existir, confira sua identidade e estado; não sobrescreva nem inicie outro ciclo nela.
- O README registra o pedido, parâmetros efetivos, escopo, participantes, localização do código e handoff relacionado ou `nenhum`. Use caminhos absolutos para locais externos e links relativos para artefatos internos.
- Arquive o conteúdo operacional integral desta versão em `protocol/work-review-1.2.0.md`: este arquivo, do bloco de parâmetros até o fim, sem o cabeçalho de metadados, com só o bloco de parâmetros inicial preenchido pelos valores adotados. A versão arquivada rege a revisão, mesmo se a coletânea mudar.
- Crie `messages/000000.md` com revisão `0`, fase `DISCUSSAO`, próximo `revisora`, turnos `0`, limite configurado, consenso `nenhum` e entradas aplicadas vazias.
- Entregue imediatamente o caminho absoluto e o convite da implementadora; depois faça a análise e publique a primeira contribuição. A criação do convite não abre sessões automaticamente.
- O README indexa os artefatos. A revisora atualiza os links das mensagens em seus turnos e no encerramento; o índice é navegacional, nunca a fonte do estado. Mensagens e resultado incluem retorno ao README.
- Preserve os arquivos. Versionar a pasta é uma operação separada, dependente da autorização e política do projeto; Git não é o canal de transporte da revisão.

## Pasta padrão no repositório

- Esta seção vale só quando a pasta da revisão é a padrão. Numa pasta indicada pelo humano, nada dela se aplica.
- Na pasta padrão a revisão é um registro versionado do repositório. As regras de documentação dele valem para índices, links, nomes de arquivo e idioma, e nisso prevalecem sobre esta seção. O conteúdo e o formato dos arquivos continuam os deste protocolo, mesmo que o repositório peça outro formato aos documentos dele: o cabeçalho de uma mensagem é o do molde, em linhas no início do arquivo, sem `---` em volta, e uma entrada da inbox segue a mesma forma. Se o repositório tiver uma conferência de documentos, ela tem de passar antes de versionar.
- A revisora acrescenta no fim de `docs/work-records/work-review/README.md` uma linha com a data e o link do `README.md` da revisão. Esse índice é listado em `docs/work-records/README.md`. Crie os índices que faltarem e ligue cada um no índice acima dele, como o repositório organizar. Manter esses índices faz parte do registro e não conta como alterar o projeto.
- O `README.md` da revisão liga cada arquivo Markdown da pasta: a cópia do protocolo, as mensagens, as entradas da inbox, o checkpoint, os diagnósticos e o resultado. Quem cria um desses arquivos acrescenta o link dele ao README no mesmo passo, sem mexer no resto, para a conferência do repositório continuar passando. A revisora confere no encerramento que nenhum ficou de fora.
- Um link relativo começa por `./` ou `../`, aponta um arquivo da própria pasta e não leva âncora. Arquivos do projeto e locais externos são citados entre crases, sem link: um link para fora da pasta quebra quando o destino muda, e uma mensagem publicada não é editada para consertá-lo.
- Nos arquivos, inclusive no bloco de parâmetros da cópia do protocolo, um caminho de dentro do repositório é escrito a partir da raiz dele, e a própria raiz como `.`. O caminho absoluto da pasta vai só no convite, entregue ao humano na conversa.
- A implementadora escreve nesta mesma pasta, pelo caminho absoluto do convite, mesmo quando trabalha em outro checkout; a cópia que o checkout dela tiver não é a revisão.
- Liste e leia os arquivos da revisão pelo caminho exato. A busca do repositório pode estar configurada para pular os registros de trabalho.
- Use nomes de arquivo e de pasta em minúsculas, com números e hífens, sem espaços nem acentos.
- A pasta pode ser publicada com o repositório. Não registre segredos nem dados pessoais, e descreva máquinas, endereços e contas internos de forma genérica.
- Commit e push da pasta seguem as autorizações recebidas e as regras do repositório; este protocolo não os faz por conta própria. Arquivos temporários de publicação não são versionados.

## Mensagens e escrita

- Publique cada evento em um novo arquivo UTF-8: `messages/000001.md`, `000002.md` etc. A numeração é a revisão do diálogo, com pelo menos seis dígitos; não há um arquivo de estado separado.
- O estado vigente está na última mensagem da cadeia contínua iniciada em `000000.md`. Cada mensagem contém o nome e SHA-256 da anterior; a abertura usa `nenhuma`. Não pule lacunas nem recue silenciosamente para um estado antigo se a cadeia estiver inválida.
- Antes de agir, leia a última mensagem, os novos eventos e a caixa de entrada. Somente `PROXIMO` publica a próxima mensagem; em `DECISAO_HUMANA`, apenas a revisora pode aplicar uma instrução humana e registrar a transição. A única exceção é o cancelamento humano com a implementadora ausente, descrito em Fases e transições.
- Prepare o arquivo completo sob nome temporário fora do padrão. Reconfira estado e autoria do turno; publique por operação atômica que falhe se o destino existir. Não substitua um arquivo publicado.
- Se outro evento já ocupar o número, descarte apenas seu temporário, releia a cadeia e reavalie a ação. Uma conferência de existência seguida de sobrescrita não garante exclusividade; sem publicação segura, pare e informe a limitação.
- Após publicar, releia e confira autor, revisão, vínculo anterior e estado. Correções são novas mensagens; arquivos finais não são editados nem formatados durante a revisão.
- Uma publicação repetida após interrupção exige conferir se o evento já existe; não repita uma correção no código ou outra ação com efeito externo só porque sua confirmação se perdeu.

```text
PROTOCOLO: work-review@1.2.0
REVISAO: <número do arquivo>
ANTERIOR: <arquivo anterior ou nenhuma na abertura>
SHA256_ANTERIOR: <hash ou nenhum na abertura>
AUTOR: <papel e identificador estável da sessão>
DATA: <data, hora e fuso>
TIPO: <abertura, analise, proposta, confirmacao, resultado, verificacao, registro-final, controle ou encerramento>
FASE: <estado resultante>
PROXIMO: <revisora, implementadora ou nenhum>
TURNOS_DISCUSSAO: <total acumulado>
LIMITE_TURNOS_DISCUSSAO: <limite vigente>
CONSENSO: <ID confirmado ou nenhum>
ENTRADAS_APLICADAS: <lista cumulativa de IDs da inbox ou nenhuma>
ALVO_VERIFICADO: <identificação exata do conteúdo, ou ainda não na abertura>

<Contribuição, evidências, pendências e motivo da transição.>
```

- Toda mensagem incrementa `REVISAO`. Só uma contribuição técnica cujo estado anterior era `DISCUSSAO` incrementa `TURNOS_DISCUSSAO`, inclusive a confirmação que encerra a discussão; eventos administrativos não consomem turnos nem zeram a contagem.
- Reproduza os campos do estado anterior que não mudaram. Uma mensagem pode documentar passos técnicos sem passar a vez, quando a mesma sessão ainda detém implementação ou verificação.

## Análise e consenso

- A revisora examina abordagem, responsabilidades, correção, segurança, casos de borda, concorrência, testes, reutilização e consistência entre código e documentação vigente.
- Separe fato comprovado, hipótese e preferência. Cada achado recebe ID estável `R-01`, evidência/localização, impacto, prioridade, proposta e critério verificável de resolução.
- Não exija mudanças apenas por gosto nem trate planejamento futuro como funcionalidade implementada. Uma divergência de escopo ou decisão humana aceita vai para decisão, não para correção automática.
- A implementadora responde por ID: aceita, refuta com evidência ou propõe alternativa. Mantenha discordâncias justificadas; ausência de objeção não é consenso.
- Qualquer papel pode propor `C-01`, `C-02` etc., com todos os achados e sua destinação, escopo, comportamento esperado, arquivos, provas, exclusões e versão do trabalho analisado.
- O outro papel confirma o mesmo ID integralmente. Ressalva ou mudança exige proposta nova; uma mudança de versão do alvo exige reavaliar os efeitos antes de confirmar ou executar.
- Com correções permitidas, o consenso confirmado libera somente as alterações locais já autorizadas. Sem correções permitidas, o acordo apenas classifica os achados e recomendações.
- No último turno permitido, uma confirmação válida pode avançar o fluxo. Sem consenso confirmado, registre o impasse e a decisão necessária em `DECISAO_HUMANA`; não invente acordo para cumprir o limite.

## Fases e transições

| Fase atual | Condição | Próxima fase e responsável |
| --- | --- | --- |
| `DISCUSSAO` | Análise, resposta ou proposta sem confirmação | `DISCUSSAO`, outro papel |
| `DISCUSSAO` | Consenso confirmado, correções autorizadas e necessárias | `IMPLEMENTACAO`, implementadora |
| `DISCUSSAO` | Consenso confirmado, sem correções ou modo somente revisar | `REGISTRO_FINAL`, implementadora |
| `DISCUSSAO` | Limite atingido sem consenso ou decisão humana indispensável | `DECISAO_HUMANA`, nenhum |
| `IMPLEMENTACAO` | Resultado e evidências publicados | `VERIFICACAO`, revisora |
| `IMPLEMENTACAO` | Necessidade de mudar o plano | `DISCUSSAO`, revisora; consenso anterior invalidado |
| `VERIFICACAO` | Entrega não atende ao consenso | `DISCUSSAO`, implementadora; consenso anterior invalidado |
| `VERIFICACAO` | Entrega conferida | `REGISTRO_FINAL`, implementadora |
| `REGISTRO_FINAL` | Implementadora registra estado e versão efetivos | `REGISTRO_FINAL`, revisora |
| `REGISTRO_FINAL` | Revisora encontra divergência relevante | `DISCUSSAO`, implementadora; consenso anterior invalidado |
| `REGISTRO_FINAL` | Conferência final e relatório completos | `ENCERRADA`, nenhum |
| `DECISAO_HUMANA` | Instrução resolve o impedimento e há turnos disponíveis | `DISCUSSAO`, papel indicado pela revisora |

- Retornar à discussão com o limite esgotado leva a `DECISAO_HUMANA`. Só instrução humana aumenta o limite, por quantidade explícita; a contagem já realizada é preservada.
- Falta de recurso ou autorização em qualquer fase pode levar a `DECISAO_HUMANA`; registre também a fase e o papel a retomar. A revisora aplica a decisão e restaura essa fase, quando não houver mudança no plano.
- Cancelamento humano leva, pelo dono da vez ou pela revisora em `DECISAO_HUMANA`, a `REGISTRO_FINAL` com próximo `revisora` e motivo de interrupção. Se a vez for da implementadora e o humano informar que ela não vai continuar, a revisora registra o cancelamento fora da vez, numa mensagem de `controle` que cita a instrução. A revisora encerra com pendências registradas, sem declaração de aprovação. Corrupção confirmada leva a `ABORTADA`, pelo procedimento de falhas.

## Corrigir, verificar e concluir

- Só a implementadora altera o projeto, na fase `IMPLEMENTACAO` e dentro do consenso. Ela registra arquivos, verificações direcionadas, resultados, limitações e a versão final efetivamente produzida.
- Em correção extensa, mantenha `checkpoint-implementadora.md` com consenso, último passo comprovado, arquivos ainda não commitados, recursos, evidências e próxima ação. Esse arquivo pode ser atualizado pela implementadora; não substitui mensagens nem muda a vez.
- A revisora verifica independentemente o resultado contra o consenso e a versão declarada. Evidência relatada pela implementadora não equivale a inspeção independente.
- No registro final, a implementadora informa a versão local e, se aplicável, a publicada, PR/branch e pendências externas. Não alegue que código local já está no destino de integração.
- A revisora reconfirma o alvo e a resolução dos achados e cria `review.md` com: protocolo/versão, resultado, escopo e conteúdo exato revisto, achados/resoluções, provas observadas, limitações e próximos passos externos.
- Resultados possíveis: `sem pendências de revisão`, `com achados não implementados` ou `interrompida com pendências`. Use o primeiro somente quando não restar achado relevante sem resolução no conteúdo verificado.
- No modo somente revisar, recomendações aceitas mas não implementadas permanecem como achados. No modo revisar e corrigir, não feche como aprovado uma correção que só existe num plano ou em outra versão.
- Publique o relatório completo de forma atômica, depois uma mensagem de encerramento com seu caminho e SHA-256. Se houver interrupção entre essas ações, a revisora confere o relatório contra o histórico antes de concluir; sua mera existência não encerra a revisão.
- Ao encerrar, ambas as sessões param o acompanhamento e informam o resultado uma vez. Uma análise posterior do conteúdo modificado usa nova pasta e referencia a anterior.

## Entrada humana e retomada

- Quem recebe uma contribuição humana a preserva imediatamente em `inbox/<data-hora>-<sessao>-<sufixo-aleatorio>.md`, por publicação atômica sem sobrescrita, mesmo fora da vez. Use nomes ASCII seguros e ID único.
- Cada entrada registra protocolo/versão, ID, origem (`humano` ou `sessao`), receptor, data/fuso, tipo (`opiniao`, `decisao`, `operacional` ou `aviso`), conteúdo e referências. Separe texto recebido da interpretação; não registre segredos.
- A inbox não altera o estado por si só. O dono da vez incorpora entradas pertinentes em uma mensagem e acrescenta seus IDs a `ENTRADAS_APLICADAS`; em espera por decisão, isso cabe à revisora.
- Releia a inbox antes de publicar uma conclusão e antes de executar uma ação irreversível. Uma mudança de escopo ou decisão invalida consensos afetados; instruções contraditórias exigem esclarecimento.
- Pedidos de parada recebidos diretamente são atendidos imediatamente pela sessão. Para interromper outra sessão antes de uma ação em curso, o humano deve avisá-la diretamente; a caixa de entrada não garante interrupção instantânea.
- Entrada retransmitida informa origem e conteúdo, mas não amplia autoridade por ser um arquivo. Confirme a autorização aplicável antes de uma operação nova.
- Para retomar, o humano designa o mesmo papel após confirmar que a sessão anterior encerrou. Leia a cópia do protocolo, README, cadeia de mensagens, entradas pendentes e checkpoint; reconcilie o código real antes de agir.
- Compactação da mesma sessão conserva papel e identificador. Não crie outra pasta nem repita contribuições publicadas.

## Espera e falhas

- Com trabalho ativo e a vez no outro papel, aguarde sem ocupar a conversa. Deixe a espera com uma tarefa em segundo plano que reative esta sessão quando surgir um arquivo novo: por eventos do filesystem quando disponível ou, como alternativa, por consulta no intervalo configurado, lendo metadados primeiro e conteúdo novo depois. A consulta roda num processo e não invoca o modelo a cada ciclo.
- Se a vez for sua, aja; se for do outro papel, aguarde sem mensagens artificiais de presença. Um arquivo novo reinicia a contagem de espera sem progresso.
- Ao atingir a espera máxima, registre um aviso na inbox, informe o bloqueio uma vez e encerre a espera local. Não pule o outro papel nem transfira sua vez automaticamente.
- Em `DECISAO_HUMANA`, entregue a decisão necessária e encerre a espera, salvo pedido expresso para continuar disponível. Em `ENCERRADA` ou `ABORTADA`, pare; não mantenha acompanhamento sem objetivo.
- Sem um mecanismo que reative a sessão, informe a limitação e o ponto de retomada e encerre o turno; o humano avisa quando houver novidade. Só mantenha o turno aberto em espera com consentimento dele. Não declare monitoramento em segundo plano sem um mecanismo ativo.
- Arquivo temporário não é evento; colisão de publicação exige releitura. Lacuna, hash divergente, autoria fora da vez ou transição inválida confirmada exigem suspensão, sem “consertar” mensagens antigas.
- Preserve os arquivos e registre um diagnóstico único por incidente em `failure-<sessao>-<id>.md`, com estado `ABORTADA`, cadeia observada e causa. Quem encontrar diagnóstico confirmado interrompe as escritas normais; revisão técnica e decisão humana definem a recuperação.
- Recupere em nova pasta que referencie a anterior, preservando evidências e decisões ainda válidas. Diagnóstico e encerramento incluem retorno ao README; nunca apague o histórico para reiniciar.

## Convite e versão

- A revisora gera este convite com valores reais, para o humano encaminhar à implementadora:

```text
PASTA_REVISAO: <caminho absoluto real>
PASTA_PROJETO: <checkout da implementadora, ou padrão se a revisora não o conhece>
PAPEL: implementadora
PROTOCOLO: work-review@1.2.0

Leia o README.md dessa pasta e a cópia do protocolo indicada nele.
Entre na revisão existente, confira o alvo e as autorizações e siga o estado
da última mensagem válida. Não crie outra pasta nem publique fora da sua vez.
```

- Versão do protocolo e revisão do diálogo são distintas. `MAJOR.MINOR.PATCH` muda por quebra de contrato, extensão compatível ou correção editorial, respectivamente.
- `work-review@1.1.0` acrescenta os valores padrão dos parâmetros e a pasta padrão dentro do repositório, sem mudar campos, fases ou mensagens. A `1.2.0` tira a espera do turno da conversa, deixa a revisora registrar um cancelamento humano quando a implementadora não continua e orienta a sessão autora que recebe o pedido, também sem mudar campos, fases ou mensagens. Uma pasta aberta numa versão anterior continua regida pela cópia arquivada nela.
- Esta versão não equivale a protocolos homônimos de outros projetos. Pasta de versão desconhecida não é migrada automaticamente; use a cópia adotada ou uma nova pasta com decisão explícita de migração.
- Se houver handoff, registre aqui sua referência e respeite seu escopo; o responsável registra o resultado da revisão no handoff. A revisão não concede merge nem conclui a entrega inteira.
- O chat entre sessões pode avisar sobre eventos; o estado e as evidências desta revisão permanecem nesta pasta. Nenhum outro protocolo é ativado automaticamente.
