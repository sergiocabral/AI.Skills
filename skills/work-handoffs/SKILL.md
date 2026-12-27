---
name: work-handoffs
description: Planeja e executa um trabalho por fatias, numa pasta que guarda a visão geral, o plano e o registro de cada fatia, para que outra sessão de IA continue sem a conversa original. Use quando a pessoa pedir um plano por fatias, um handoff, ou para executar ou retomar uma série que já existe.
license: MIT
---

```text
PASTA_PROJETO: padrão
PASTA_DA_SERIE: padrão
OBJETIVO: {{RESULTADO_PRETENDIDO_OU_REFERENCIA_AO_PEDIDO}}
MODO: planejar
FATIAS: todas
ENTREGA: local-validada
AUTORIZACOES_ADICIONAIS: nenhuma
FUSO_HORARIO: padrão
IDIOMA_PREFERENCIAL: padrão
PROTOCOLO: work-handoffs
VERSAO_PROTOCOLO: 1.2.0
```

# Planejamento e execução por fatias

## Uso e parâmetros

- Informe `OBJETIVO` e ajuste os demais parâmetros conforme o trabalho. `PROTOCOLO` e `VERSAO_PROTOCOLO` identificam este contrato; não são escolhas do projeto.
- Vale o valor que o humano indicar, no bloco ou na conversa. O que ele não indicar fica em `padrão` e é resolvido pelas regras abaixo. Antes de escrever, informe os valores adotados, com o caminho absoluto da pasta da série, e siga sem esperar confirmação.
- `PASTA_PROJETO` contém o código e as normas a consultar. `PASTA_DA_SERIE` é a pasta exclusiva desta entrega, dentro ou fora do repositório, acessível às sessões que participarão dela.
- `PASTA_PROJETO` padrão: a raiz do repositório Git do diretório de trabalho. `PASTA_DA_SERIE` padrão: `docs/work-records/work-handoffs/AAAA-MM-DD-HHMM-assunto/` nessa raiz, com a data e a hora da criação e um assunto curto. Fora de um repositório Git não há padrão: peça as duas pastas ao humano.
- Antes de escrever, confirme `OBJETIVO` informado e caminhos absolutos resolvidos; a pasta da série deve ser dedicada e distinta da raiz do projeto. Esclareça um `OBJETIVO` ausente e parâmetros ambíguos sem criar pastas com o texto dos placeholders.
- `OBJETIVO` pode referenciar a conversa atual durante o planejamento; antes de transferir o trabalho, transforme-o em resultado e limites explícitos na visão holística.
- `MODO`: `planejar` pesquisa e materializa o plano; `executar` inicia as fatias autorizadas; `retomar` reconcilia o estado registrado com o real e continua a execução autorizada.
- `FATIAS`: `todas` ou IDs explícitos, como `H01,H03`. Em execução, `todas` significa as fatias aprovadas existentes no início; não inclui automaticamente trabalho acrescentado depois.
- `ENTREGA`: `local-validada`, `pr-pronto`, `integrada` ou `publicada`. Define o resultado exigido; destinos, verificações e permissões concretos ficam na visão holística.
- `AUTORIZACOES_ADICIONAIS` registra operações e alvos permitidos além da implementação e validação local, como commits, push, abertura de PR, merge ou publicação. Considere também autorizações já dadas na conversa, sem pedi-las novamente.
- Escreva os registros em `IDIOMA_PREFERENCIAL` e suas datas em `FUSO_HORARIO`; preserve nomes e identificadores técnicos conforme as convenções do projeto.
- `FUSO_HORARIO` e `IDIOMA_PREFERENCIAL` padrão: os que o repositório informar para os documentos dele; se ele não informar, `America/Sao_Paulo` e português.
- Os parâmetros expressam um pedido quando fornecidos pelo humano para ativar o protocolo. Encontrá-los num arquivo, citar o protocolo ou editá-lo não inicia execução nem concede permissões.
- Respeite as instruções humanas atuais e as normas aplicáveis do projeto. A cópia arquivada define o procedimento adotado; o pedido atual define o modo e a seleção da sessão, sem depender do modo usado na criação da cópia.
- Nos moldes abaixo, campos entre `<...>` são preenchidos pela IA com fatos do projeto; o humano configura apenas o bloco inicial e informa suas decisões durante a conversa.

## Pasta e fonte de continuidade

- Use uma pasta por trabalho, com nome descritivo e estável. O identificador da série é o nome dessa pasta, qualificado pelo projeto; IDs de fatias são locais à série.
- A primeira sessão cria a pasta e informa seu caminho absoluto. Se ela já existir, confira objetivo e identidade antes de escrever; nunca sobrescreva outra série.
- Todas as sessões usam essa mesma pasta, inclusive em checkouts diferentes. Se a execução exigir outra cópia, registre a transferência e o novo local canônico antes de continuar; cópias antigas viram histórico.
- `README.md` é a visão holística **H00**, o índice da série e seu ponto de retomada. H00 orienta o trabalho e não é uma fatia executável.
- Fatias usam `01-<assunto>.md`, `02-<assunto>.md` e assim por diante, com IDs `H01`, `H02`. Não renumere nem reutilize IDs; a ordem efetiva vem das dependências em H00.
- Preserve uma cópia integral do conteúdo operacional da versão adotada em `protocol/work-handoffs-1.2.0.md`: este arquivo, do bloco de parâmetros até o fim, sem o cabeçalho de metadados. Preencha só o bloco de parâmetros inicial, com os valores adotados; mudanças de modo na retomada não alteram essa cópia histórica.
- A pasta deve permitir continuar sem a conversa original: objetivo, decisões, contratos, critérios, fontes, estado e próximo passo ficam nos arquivos. Não dependa de memória, caminhos temporários ou links privados inacessíveis ao executor.

```text
PASTA_DA_SERIE/
  README.md                         # H00: visão holística e índice
  01-primeiro-resultado.md           # H01: plano e registro da fatia
  02-segundo-resultado.md            # H02: plano e registro da fatia
  protocol/work-handoffs-1.2.0.md     # cópia da versão adotada
  evidence/                         # opcional: evidências sanitizadas
```

- Crie somente arquivos necessários. Cada fatia aponta de volta para H00. Os índices do repositório só são mantidos na pasta padrão, pelas regras da próxima seção; numa pasta indicada pelo humano, não mexa neles. Em qualquer caso, respeite a política de histórico do destino.
- Handoffs são registros do trabalho. Normas, manuais e arquitetura vigentes continuam em seus documentos próprios; planejamento escrito não comprova implementação.
- Não versione segredos, dados pessoais, capturas sensíveis ou saídas volumosas. Numa pasta que pode ser publicada com o repositório, descreva máquinas, endereços e contas internos de forma genérica. Registre localização e retenção das evidências externas necessárias à retomada.

## Pasta padrão no repositório

- Esta seção vale só quando a pasta da série é a padrão. Numa pasta indicada pelo humano, nada dela se aplica.
- Na pasta padrão a série é um registro versionado do repositório. As regras de documentação dele valem para índices, links, nomes de arquivo e idioma, e nisso prevalecem sobre esta seção. O conteúdo e o formato dos arquivos continuam os deste protocolo, mesmo que o repositório peça outro formato aos documentos dele: os campos de H00 e de cada fatia ficam na lista do molde, sem bloco de metadados no início do arquivo. Se o repositório tiver uma conferência de documentos, ela tem de passar antes de versionar.
- Acrescente no fim de `docs/work-records/work-handoffs/README.md` uma linha com a data e o link do `README.md` da série. Esse índice é listado em `docs/work-records/README.md`. Crie os índices que faltarem e ligue cada um no índice acima dele, como o repositório organizar. Manter esses índices faz parte do registro e não conta como alterar o projeto.
- O `README.md` da série liga cada arquivo Markdown da pasta, diretamente ou por um arquivo que ele já liga. Quem cria um arquivo liga-o no mesmo passo: uma evidência, a partir da fatia que a produziu. Quem encerra a série confere que nenhum ficou de fora.
- Um link relativo começa por `./` ou `../`, aponta um arquivo da própria pasta e não leva âncora. Arquivos do projeto e locais externos são citados entre crases, sem link: um link para fora da pasta quebra quando o destino muda, e uma entrada de log não é reescrita para consertá-lo.
- Nos arquivos, inclusive no bloco de parâmetros da cópia do protocolo, um caminho de dentro do repositório é escrito a partir da raiz dele, e a própria raiz como `.`. O caminho absoluto da série vai só na mensagem para outra sessão, entregue na conversa.
- Outra sessão escreve nesta mesma pasta, pelo caminho absoluto dela, mesmo quando trabalha em outro checkout; a cópia que o checkout dela tiver não é a série.
- Liste e leia os arquivos da série pelo caminho exato. A busca do repositório pode estar configurada para pular os registros de trabalho.
- Use nomes de arquivo e de pasta em minúsculas, com números e hífens, sem espaços nem acentos.
- Commit e push da pasta seguem as autorizações recebidas e as regras do repositório; este protocolo não os faz por conta própria.

## Planejar com o humano

- Investigue as normas, o código, os testes e os recursos existentes antes de propor. Registre caminhos reais e a revisão consultada, quando houver controle de versão.
- Consolide resultado, motivação, decisões já tomadas, dúvidas que impedem execução e limites. Resolva divergências materiais entre pedido, norma e implementação sem escolher silenciosamente outro comportamento.
- Divida a entrega em resultados revisáveis e verificáveis. Cada fatia deve ter escopo delimitado, dependências explícitas e uma prova própria de conclusão.
- Concentre decisões transversais em H00; cada fatia referencia os contratos que produz ou consome, sem copiá-los nem reinterpretá-los.
- Registre o que reutilizar, interfaces afetadas, passos, casos de borda, testes, documentação e ações externas necessárias. Outra IA deve poder executar sem redescobrir decisões, embora precise conferir o estado atual.
- Defina a estratégia de integração conforme o projeto: entrega local, PR por fatia, branch de agrupamento ou outro fluxo existente. Nenhum nome de branch, plataforma, navegador ou ferramenta é imposto por este protocolo.
- Associe cada critério global a pelo menos uma fatia ou a uma verificação final da série. Confira que as dependências não formam ciclos e que cada contrato possui produtor, consumidores e prova de disponibilidade.
- Grave propostas ainda abertas como `rascunho`; marque `pronta` somente a fatia cujas decisões e critérios estejam definidos e aceitos. Um pedido humano de executar o plano pode estabelecer essa aceitação; não exija uma confirmação repetida.
- Planejar produz arquivos, sem implementar, commitar ou publicar, salvo pedido que inclua expressamente essas etapas. Termine entregando o caminho de H00, a sequência das fatias e as decisões ainda necessárias.

## Visão holística — H00

- H00 contém o contrato comum e os marcos globais; o estado operacional detalhado pertence a cada fatia.
- Use IDs estáveis: `DEC-01` para decisões, `INV-01` para invariantes, `CT-01` para contratos e `CF-01` para critérios finais. Não reutilize um ID com outro significado.
- A tabela de fatias informa dependências e resultados planejados; não mantenha nela uma segunda cópia do status de execução.
- A revisão de H00 começa em `1` e aumenta quando o contrato ou a sequência mudar. Atualizações de evidência e marcos não alteram a revisão do plano.
- Uma fatia detalha H00, sem substituí-lo. Se os dois divergirem, registre e reconcilie a contradição antes da ação afetada; não escolha silenciosamente o texto mais conveniente.

```markdown
# <Resultado global da série>

- Tipo: H00 — visão holística, não executável
- Série: <identificador>
- Protocolo: work-handoffs@1.2.0
- Cópia do protocolo: <link relativo para ./protocol/work-handoffs-1.2.0.md>
- Revisão do plano: 1
- Criado em: <data, hora e fuso>
- Projeto e pasta canônica: <caminhos absolutos; na pasta padrão, relativos à raiz do repositório>
- Coordenador do registro: <identificador da sessão>
- Estado da série: planejada
- Entrega exigida: <ENTREGA, alvo e condição de conclusão>

## Objetivo e limites
- <Resultado observável, motivação e fora do escopo.>

## Referências e decisões
- <Normas e código consultados, revisão observada, decisões DEC e sua origem.>
- <Estratégia de integração, ambientes, comandos públicos e permissões recebidas.>
- <Decisões pendentes; nenhuma quando resolvidas.>

## Invariantes e contratos
- INV-01: <regra que toda fatia preserva>
- CT-01: <contrato, produtor, consumidores, prova e local de disponibilidade>

## Fatias e dependências
- H01: <link, resultado, dependências ou nenhuma, CT produzidos/consumidos e CF atendidos>
- H02: <mesmos campos; a ordem respeita as dependências>

## Critérios de conclusão
- CF-01: <resultado global e evidência exigida, inclusive integração final se prevista>

## Jornada confirmada
- <Data/hora — plano registrado, decisões aceitas ou pendentes e referência.>

<!-- HANDOFF_SERIES_LOG_APPEND -->
```

## Fatia executável — HNN

- Cada fatia declara a revisão de H00 que leu, contratos aplicáveis, dependências e a entrega exigida nela. Só marque um item do checklist com evidência registrada.
- As seções de plano ficam preservadas após o início; mudanças entram como adendos justificados no registro. Estado, checklist e checkpoint são atualizados como visão corrente, sem apagar o log.

```markdown
# <Resultado da fatia>

- ID: <HNN>
- Série e visão holística: <identificador e link para ./README.md>
- Protocolo: work-handoffs@1.2.0
- Revisão de H00 adotada: <número>
- Status: rascunho
- Responsável: não atribuído
- Dependências: <IDs e condições de disponibilidade; ou nenhuma>
- Contratos e critérios: <DEC, INV, CT e CF aplicáveis>
- Entrega exigida: <resultado, alvo e evidência final da fatia>

## Contexto e escopo
- <Problema, decisões aplicáveis, resultado e exclusões.>

## Implementação planejada
- <Passos em ordem, caminhos relativos ao projeto, reutilização e contratos afetados.>
- <Documentação a atualizar, armadilhas e configuração externa, sem segredos.>

## Verificação planejada
- <Comando ou roteiro, pré-condições, resultado esperado e evidência a preservar.>
- <Validação pela interface real de consumo; navegador e inspeção de imagens se houver efeito visual.>

## Estado e checkpoint
- Revisão do registro: 1
- Atualizado em: <data, hora e fuso>
- Ambiente e recursos: <checkout/revisão, branch/PR se houver, recursos e posse>
- Autorizações confirmadas: <operações, alvos e origem na instrução humana>
- Último passo comprovado: nenhum
- Próxima ação concreta: <ação e pré-condição>
- Bloqueios e espera: nenhum
- Evidências: nenhuma
- [ ] <Critério específico da fatia>

## Encerramento
- Resultado entregue: pendente
- Verificações e revisão documental: pendentes
- Integração/publicação: <pendente ou não aplicável conforme a entrega>
- Recursos mantidos ou liberados: ainda não

## Log

<!-- HANDOFF_LOG_APPEND -->
```

## Executar e registrar

- Antes de iniciar, leia a cópia do protocolo, H00, a fatia e as normas do projeto. Confira caminhos, revisão do plano, contratos, estado do código e dependências; plano antigo não prova estado atual.
- Fixe no registro a lista autorizada e a entrega exigida. Avance pela ordem de H00; paralelismo requer distribuição explícita, dependências satisfeitas e isolamento dos recursos compartilhados.
- Confirme o responsável antes de assumir uma fatia. O coordenador mantém o contrato de H00: objetivo, decisões, invariantes, contratos, fatias e critérios. Cada executor escreve a própria fatia e, em H00, só acrescenta fatos confirmados: o estado da série e as entradas da jornada. Transferências de responsabilidade são registradas; silêncio não libera posse.
- Uma nova sessão assume após liberação confirmada ou redistribuição pelo humano. Se o coordenador registrado não participa mais, a sessão que o humano encarregar de continuar assume a coordenação: registra a troca na jornada e atualiza `Coordenador do registro`. Compactação da mesma sessão preserva seu identificador; não cria outro executor nem outra pasta.
- Prepare o ambiente pelo procedimento do projeto, preserve trabalho alheio, registre recursos e mude a fatia para `em execução` antes da primeira alteração de implementação.
- Implemente, valide e atualize documentação dentro do escopo. Registre passos concluídos, decisões, falhas e próximos passos ao atingir um marco, mudar de direção, interromper ou transferir a execução.
- A cada atualização do estado corrente, incremente `Revisão do registro`. Antes e depois de escrever, confira que a versão lida não mudou e que entradas anteriores foram preservadas; em conflito, releia e reconcilie, sem sobrescrever a outra sessão.
- Atualize o checkpoint durante o trabalho, sem esperar aviso de compactação. Uma retomada deve encontrar arquivos alterados, trabalho ainda não commitado, último passo comprovado e próxima ação exata.
- Use data e hora obtidas do ambiente no fuso configurado. O log recebe entradas ao final, da mais antiga para a mais recente; correções são novas entradas.
- Nos arquivos gerados, mantenha o marcador de log único na última linha não vazia; insira a entrada antes dele. Links de navegação desses arquivos ficam antes do log, para preservar esse contrato.

```markdown
### <data e hora com fuso> — <evento>
- Sessão/fatia: <identificadores>
- Ação ou decisão: <fato; diferencie hipótese, decisão humana e escolha técnica>
- Evidência: <arquivo, revisão/commit, comando e resultado, imagem inspecionada ou PR>
- Efeito: <checklist, contratos, documentação e recursos afetados>
- Próximo passo: <ação concreta ou condição de desbloqueio>
```

- Não esconda falhas com repetição até obter sucesso. Faça triagem, preserve evidência e verifique a correção; resultado simulado, check pulado e documento de planejamento não comprovam entrega.
- Se a entrega incluir Git ou publicação, confira permissões, destino, revisão final e checks antes da ação. Não infira merge a partir de um PR aberto ou de uma intenção registrada.
- Uma conclusão vale somente depois de observar todos os critérios da fatia, inclusive a integração quando exigida. Registre o fato confirmado em H00; nunca antecipe a conclusão para fazer o último commit parecer definitivo.
- Se o resultado externo ocorrer depois do último commit da fatia, registre-o na pasta canônica e use o fluxo documental permitido pelo projeto para persistir a atualização, sem alterar código já validado.

## Estados, bloqueios e mudanças

- Fatia: `rascunho` → `pronta` → `em execução` → `em validação` → `concluída`. Falha de validação volta a `em execução` se houver correção autorizada; um impedimento leva a `bloqueada`.
- `Bloqueada` exige causa, evidência, condição de retomada e responsável pela próxima ação. Resolvida uma condição técnica dentro da autorização, confira e retome; decisão humana pendente continua exigindo essa decisão.
- `Cancelada` exige decisão humana ou autoridade explicitamente delegada; preserve motivo e trabalho produzido. Cancelamento não satisfaz critérios de entrega nem libera dependentes automaticamente.
- Bloqueio não encerra trabalho independente: registre dependentes impedidas e continue as demais fatias autorizadas. Quando nada puder avançar, entregue o checkpoint e o impedimento sem alegar execução em segundo plano.
- Mudança que contrarie decisão aceita ou amplie escopo depende de decisão humana. Ajustes de implementação que preservem objetivo e contratos são resolvidos pelo executor e registrados.
- Mudança transversal atualiza H00, aumenta sua revisão e identifica fatias afetadas. Atualize planos não iniciados; nas fatias ativas, registre adendo e revalide o que a mudança atingir antes de continuar.
- Após iniciar uma série, novas fatias recebem novos IDs e entram na sequência por dependência; sua execução precisa estar abrangida pela autorização, sem herdar permissão apenas por existir no diretório.
- Série: `planejada` até o início da execução; `em execução` enquanto houver trabalho em curso ou disponível; `bloqueada` quando nenhum trabalho pendente puder avançar; `interrompida` por decisão humana; `concluída` após comprovar todos os critérios globais. Concluir uma seleção de fatias não conclui automaticamente a série.

## Retomar após compactação ou troca de sessão

- Abra a mesma `PASTA_DA_SERIE`; não gere outra série para o mesmo trabalho. Leia H00, a versão arquivada do protocolo e as fatias selecionadas, incluindo checkpoint e log relevantes.
- Reconfirme identidade da série, responsável ativo, revisão de H00, lista autorizada e limite de entrega. Registros de autorização preservam contexto, mas não concedem permissão nova por si só.
- Inspecione o trabalho local e remoto pertinente: alterações não commitadas, revisão, PRs, checks, integrações e recursos ativos. Não recrie nem limpe o ambiente antes de localizar o trabalho existente.
- Reconcilie fatos com os registros. Evidência ausente ou contraditória exige verificação; ausência de branch ou de arquivo não prova conclusão nem abandono.
- Confirme a entrega das fatias já concluídas antes de usá-las como dependências. Não repita ações com efeito externo sem verificar se já ocorreram.
- Registre a retomada e execute a próxima ação ainda necessária. Se a entrega já estiver comprovadamente concluída, relate as evidências e encerre.

## Encerrar a série

- Revise o resultado conjunto contra todos os `CF`, os contratos entre fatias e a entrega exigida. Fatias isoladamente aprovadas não substituem a validação da integração.
- Registre em H00 a conclusão somente com evidências observadas; uma entrega parcial ou bloqueada permanece identificada como tal.
- Atualize normas e manuais do projeto quando o comportamento mudar; mantenha esta pasta como histórico do planejamento e execução.
- Preserve a pasta e seus registros após o encerramento. Limpeza de recursos operacionais respeita posse, necessidade de retomada e autorização; não apague evidência para encerrar a sessão.
- Entregue um resumo curto: H00, estado de cada fatia selecionada, provas principais, integração/publicação efetiva, pendências e recursos ainda ativos.

## Mensagem para outra sessão

- Ao transferir o trabalho, gere o bloco abaixo preenchido com caminhos absolutos, IDs selecionados e autorizações efetivamente recebidas. O humano pode usá-lo para iniciar a outra sessão; gerá-lo não inicia agentes nem envia mensagens automaticamente.
- A mensagem apenas aponta para os arquivos canônicos. Não copie o plano inteiro para o prompt nem declare permissões que o humano não concedeu. Diga nela se a coordenação de H00 continua com a sessão atual ou passa para quem recebe.

```text
PASTA_PROJETO: <caminho real do projeto>
PASTA_DA_SERIE: <caminho real da pasta desta série>
MODO: <executar ou retomar>
FATIAS: <IDs autorizados nesta transferência>
ENTREGA: <limite combinado>
AUTORIZACOES_ADICIONAIS: <operações e alvos autorizados ou nenhuma>
PROTOCOLO: work-handoffs@1.2.0

Leia o README.md da PASTA_DA_SERIE e a cópia do protocolo indicada nele.
Confira o estado real e prossiga pelas fatias selecionadas, respeitando
dependências, decisões e autorizações. Registre checkpoints e evidências nos
arquivos e termine com o resultado comprovado ou os impedimentos concretos.
<A coordenação de H00 continua com a sessão que planejou, ou passa para você.>
```

## Versão e convivência com outros protocolos

- `work-handoffs@1.0.0` é a primeira versão deste protocolo agnóstico; `1.1.0` acrescenta os valores padrão dos parâmetros e a pasta padrão dentro do repositório, sem mudar campos, estados ou moldes. A versão `1.1.1` atualiza a referência ao chat. A `1.2.0` define o que cada sessão escreve em H00 e como a coordenação muda de sessão, limita os índices do repositório à pasta padrão e põe a versão adotada no nome da cópia arquivada. Uma série aberta na `1.1.1` guarda a cópia com `1.1.0` no nome do arquivo, que continua válido e não é renomeado. Não equivale às versões de outros protocolos de handoff. Use a cópia arquivada pela série, não uma versão mais recente escolhida silenciosamente.
- Versões seguem `MAJOR.MINOR.PATCH`: quebra de campos, estados ou significado aumenta MAJOR; extensão compatível aumenta MINOR; correção editorial sem efeito operacional aumenta PATCH.
- Migrar uma série ativa exige registrar versão anterior/nova, diferenças, decisão que autoriza a mudança e fatias afetadas; preserve a cópia anterior e o histórico. Versão indisponível ou desconhecida impede interpretar automaticamente ações dependentes dela.
- A versão do protocolo é distinta da revisão do plano e da revisão do registro. Uma mudança de escopo não exige inventar outra versão do protocolo.
- Se o canal `ai-chat` estiver ativado separadamente, use-o para coordenação com referência à série e à fatia. Decisões e evidências que afetem a execução também entram nos handoffs; o chat não substitui os registros duráveis.
- Revisão e brainstorm podem fornecer insumos quando adotados. Seus resultados não aprovam o plano nem ampliam permissões automaticamente.
