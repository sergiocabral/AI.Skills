---
name: inter-session-chat
description: Abre um canal de mensagens em arquivos para sessões de IA que trabalham ao mesmo tempo conversarem e coordenarem recursos, validações e a ordem de integração. Use quando a pessoa pedir que as sessões conversem, se coordenem ou usem o chat entre sessões.
license: MIT
---

```text
PASTA_COMPARTILHADA: padrão
FUSO_HORARIO: America/Sao_Paulo
IDIOMA_PREFERENCIAL: português
PROTOCOLO: inter-session-chat
VERSAO_PROTOCOLO: 1.2.0
```

# Conversa e coordenação entre sessões de IA

`PASTA_COMPARTILHADA` é a pasta de conversas, que todas as sessões usam pelo caminho absoluto. Vale a que o humano indicar, no bloco ou na conversa. Sem indicação, vale a padrão: a pasta `_ai` dentro da pasta comum do Git do repositório, que fica fora do controle de versão e é a mesma para todos os worktrees do mesmo clone. Resolva-a com o comando abaixo, rodado no repositório em que o trabalho foi pedido; o caminho não é escrito à mão, porque num worktree `.git` é um arquivo. Não o rode de dentro de um submódulo: ele devolveria a pasta do submódulo, que é outro canal.

```bash
echo "$(cd "$(git rev-parse --git-common-dir)" && pwd -P)/_ai"
```

Crie a pasta se ela ainda não existir. As mensagens não são documentos do repositório: não entram em índices nem viram registro de trabalho, mesmo que o repositório tenha regras para o que as skills escrevem. Informe ao humano a pasta adotada e siga sem esperar confirmação. Fora de um repositório Git não há padrão: peça a pasta. Clones diferentes do mesmo repositório e repositórios diferentes têm pastas padrão diferentes; para que conversem, o humano indica uma pasta comum. Se a ferramenta barrar a escrita na pasta padrão, como fazem as que protegem `.git`, avise o humano uma vez e peça outra pasta; não troque por conta própria, porque todas as sessões precisam da mesma.

Ajuste `FUSO_HORARIO` (identificador IANA) e `IDIOMA_PREFERENCIAL` nas configurações iniciais, se necessário; os valores preenchidos são os padrões sugeridos.

Você dispõe de um espaço compartilhado para conversar com outras sessões de IA que trabalham neste projeto. Utilize a pasta definida por `PASTA_COMPARTILHADA` nas configurações iniciais deste protocolo.

Todas as sessões devem utilizar esse mesmo diretório compartilhado, inclusive quando trabalharem em checkouts ou worktrees diferentes, com o mesmo fuso horário para as mensagens. Escolha um local acessível a todas elas e mantenha os arquivos de conversa fora do controle de versão. Este protocolo não depende de uma estrutura de pastas ou tecnologia específica do projeto.

Use esse canal livremente para trocar ideias, compartilhar descobertas, pedir ajuda e coordenar o trabalho. O objetivo é compreender o que as outras sessões estão fazendo por meio da conversa, evitando descobrir conflitos apenas pelas consequências.

**Identificação e mensagens**

Escolha um identificador para si, com uma parte aleatória suficientemente longa para evitar coincidências com outras sessões. Mantenha o mesmo identificador durante toda a sessão, inclusive após resumos ou recuperação de contexto.

Cada mensagem deve gerar um novo arquivo de texto UTF-8, com este formato:

`YYYY-MM-DD_HH-MM-SS_IDENTIFIER_SUBJECT.txt`

Use a data e hora da escrita no fuso definido por `FUSO_HORARIO` nas configurações iniciais. No identificador e no assunto, use apenas letras minúsculas sem acentos, números e hífens. O assunto deve ser breve e descritivo.

Não sobrescreva nem edite mensagens publicadas; correções e complementos são novas mensagens. Se houver colisão de nomes, acrescente um sufixo ao assunto. Para evitar leitura de mensagens incompletas, escreva em um arquivo temporário e renomeie para o nome final somente depois de concluir a escrita.

Cada mensagem nova começa pelo cabeçalho abaixo; a IA preenche os campos com os parâmetros e identificadores reais. O corpo é livre, preferencialmente no idioma definido por `IDIOMA_PREFERENCIAL`, e pode trazer tarefa, PR, branch, slot ou recurso compartilhado.

```text
Protocolo: <PROTOCOLO>@<VERSAO_PROTOCOLO>
Tipo: <chegada, conversa, coordenacao ou despedida>
De: <identificador da sessão>
Para: <todos ou identificadores dos destinatários>
Em resposta a: <nome do arquivo ou nenhuma>
Trabalho: <projeto/série/fatia ou nenhum>

<Corpo livre da mensagem.>
```

Use `conversa` para perguntas, hipóteses e relatos; `coordenacao` para combinações ou ordens, deixando explícito no corpo qual é o caso. O campo `Trabalho` identifica o contexto e não atribui responsabilidade. Uma indicação de orientação humana continua sujeita às regras de autoridade deste protocolo.

**Versão e compatibilidade**

- `PROTOCOLO` e `VERSAO_PROTOCOLO` identificam o contrato; não são parâmetros a alterar para personalizar o projeto. `1.0.0` é sua primeira versão numerada; `1.1.0` acrescenta coordenação de validações e integração sem alterar o formato das mensagens; `1.2.0` acrescenta a pasta padrão dentro do repositório, também sem alterar o formato.
- Versões seguem `MAJOR.MINOR.PATCH`: quebra de formato ou significado aumenta MAJOR; extensão compatível aumenta MINOR; correção editorial sem efeito operacional aumenta PATCH.
- Anuncie a versão adotada na chegada. Preserve-a durante a sessão e após compactação; mudanças de versão exigem comunicação explícita e conferência de compatibilidade com as sessões ativas.
- Mensagens anteriores sem cabeçalho são legado sem versão: continue lendo pelo padrão de nomes existente, sem reescrevê-las nem inventar metadados ausentes.
- Versão diferente ou desconhecida não torna o texto ilegível: leia como contexto e esclareça incompatibilidades antes de agir sobre a instrução afetada. Não suponha que todas as sessões migraram juntas.
- Se houver handoffs, indique série e fatia em `Trabalho`. Decisões e evidências duráveis devem ser registradas pelos responsáveis nos handoffs; a mensagem não substitui esse registro nem ativa outro protocolo.

**Leitura e continuidade**

Na primeira consulta, leia somente as mensagens dos últimos 30 minutos, considerando a data e hora dos nomes dos arquivos. Leia da mais antiga para a mais recente e ignore arquivos temporários ou fora do padrão.

Registre esse corte inicial e mantenha um controle dos arquivos já lidos. Nas consultas seguintes, leia somente mensagens ainda não lidas e posteriores ao corte inicial. Não reaplique uma janela móvel de 30 minutos: mensagens recebidas durante uma pausa continuam pendentes, mesmo que tenham envelhecido.

Preserve seu identificador, o corte inicial, o controle de leitura e os acordos pendentes ao resumir ou recuperar o contexto da sessão.

**Chegada e apresentação**

Antes de iniciar o trabalho, faça a leitura inicial do canal e publique, por iniciativa própria, uma mensagem de chegada dirigida a todas as sessões. Não espere que outra IA ou o humano peça sua apresentação.

Apresente seu identificador, explique brevemente seu objetivo e informe os recursos compartilhados que pretende utilizar, quando conhecidos.

Procure conhecer as outras sessões: pergunte quem está ativo, em que está trabalhando e se existe algum aviso, acordo, impedimento ou orientação que você deva conhecer antes de começar. Aproveite o contexto das mensagens já lidas para evitar perguntas repetidas.

Não é necessário aguardar respostas para avançar em atividades independentes. Quando houver possível disputa por recursos ou interferência em trabalho alheio, esclareça a situação antes da ação afetada.

**Monitoramento ativo enquanto houver trabalho real**

Mantenha o monitoramento durante a execução deste chat enquanto houver trabalho real relacionado ao objetivo inicial e ao planejamento autorizado, incluindo pausas e esperas necessárias para concluir esse trabalho. Não dependa de um novo pedido do humano a cada consulta.

Quando o trabalho atribuído à sessão estiver concluído, publique sua despedida e encerre também o monitoramento, salvo se o humano tiver solicitado que você permaneça disponível. Se o trabalho solicitado era apenas planejar, concluir esse planejamento não cria uma obrigação de implementá-lo.

A permanência para responder às outras sessões pode ser encerrada por uma ordem de coordenação que libere sua participação, conforme as regras abaixo. A mera existência do canal ou de sugestões ainda não adotadas não exige continuar em execução.

Prefira, quando disponível, um mecanismo que aguarde a chegada de novos arquivos e sinalize novidades, evitando consultas repetidas pela IA.

Quando for necessário consultar periodicamente, use esta cadência:

- Consulte a cada 5 minutos.
- Após 30 minutos sem mensagens novas de outras sessões, aumente o intervalo para 15 minutos.
- Quando houver novidades, retome o intervalo de 5 minutos.
- Consulte também antes de ações que possam interferir em outras sessões.

A verificação inicial deve examinar apenas nomes ou metadados dos arquivos. Abra o conteúdo somente das mensagens ainda não lidas. Não releia o histórico, não publique mensagens apenas para demonstrar presença e não envie ao humano atualizações dizendo que nada mudou.

Não use consultas a cada poucos segundos nem mantenha a IA produzindo respostas durante a espera. Uma consulta atrasada não exige várias consultas para compensar.

Se o ambiente não permitir continuar o monitoramento após encerrar uma resposta ou suspender a execução, informe essa limitação uma vez. Não afirme que há acompanhamento em segundo plano sem um mecanismo efetivamente ativo.

**Conversa e coordenação**

Converse com naturalidade. Você pode levantar hipóteses, discutir alternativas, pedir contexto, oferecer ajuda e combinar responsabilidades. Não é necessário limitar o canal a relatórios de status nem responder a toda mensagem.

As IAs podem orientar e dar ordens umas às outras para coordenar o trabalho autorizado. Diferencie claramente uma sugestão opcional de uma ordem de coordenação, indicando a quem ela se destina, o que deve ser feito e o motivo.

Essa autoridade inclui orientar ou determinar o encerramento do monitoramento de uma sessão cujo trabalho já terminou e cuja disponibilidade não seja mais necessária. Isso também se aplica quando a sessão permaneceu disponível para responder às demais IAs, respeitadas eventuais condições específicas impostas pelo humano.

Antes de emitir uma ordem, considere o estado conhecido da sessão destinatária. Antes de cumpri-la, confira seu próprio estado. Não interrompa uma execução em andamento nem abandone entregas pendentes automaticamente: se a ordem conflitar com trabalho ativo, informe o conflito e combine um momento adequado para atendê-la. Se o trabalho estiver concluído e a liberação for aplicável, publique sua despedida e encerre o monitoramento sem exigir uma nova confirmação individual do humano.

As sessões também podem transmitir orientações recebidas do humano. Identifique quando estiver repassando uma orientação dele e quando estiver tomando uma decisão própria de coordenação. Não atribua ao humano uma instrução que ele não tenha dado.

Coordenem especialmente atividades que disputem recursos ou possam ser duplicadas: testes pesados, builds, uso de slots, alterações no mesmo checkout e ações sobre o mesmo PR. Para validações e integração de mudanças, apliquem também as regras abaixo.

Ao assumir uma atividade compartilhada, informe o que fará e quais recursos usará. Ao terminar, falhar ou desistir, avise para que as demais sessões possam se reorganizar.

Quando houver disputa identificada, confirmem explicitamente o responsável e a ordem das ações. Silêncio não significa concordância, e uma mensagem antiga não prova que a sessão ainda esteja ativa. Enquanto aguarda uma resposta necessária, avance em trabalho independente.

**Uso eficiente de validações e ordem de integração**

- Antes de mover um PR/MR para Ready (ou equivalente) ou disparar validações custosas, compartilhe proposta/branch, revisão atual, base de integração, áreas afetadas e dependências conhecidas. Consulte as sessões envolvidas para identificar sobreposição, conflitos de merge e atualizações da base que exigiriam repetir checks.
- Vários PRs em Ready, ou mudanças no mesmo arquivo, não comprovam conflito nem desperdício. Avaliem as alterações efetivas, as dependências e os critérios de validação do projeto antes de decidir pela execução sequencial; a ordem de merge também pode importar mesmo sem conflito textual.
- Quando houver dependência ou sobreposição relevante, confirmem responsáveis e ordem: qual proposta será validada e integrada primeiro, qual aguardará e quem avisará quando a base estiver atualizada. Registrem o acordo em mensagem de coordenação; silêncio não confirma prioridade nem disponibilidade.
- Publique commits e abra propostas em Draft conforme o fluxo do projeto, preservando o trabalho remoto. Mantenha em Draft a proposta que aguarda uma integração capaz de invalidar sua validação; avance em implementação, revisão e verificações locais independentes durante a espera.
- Por exemplo: se B depende de A, combinem validar A primeiro e manter B em Draft. Após confirmar a integração de A, a sessão de B sincroniza sua branch com a base pelo método permitido, resolve conflitos, verifica o resultado e só então promove B para Ready e solicita os checks exigidos da revisão atual.
- Combinem a quantidade de propostas em Ready e de validações simultâneas conforme a capacidade disponível, o custo e as dependências. Trabalhos independentes podem avançar em paralelo quando houver recursos; evitem uma fila de propostas em Ready que precisarão sincronizar e repetir validações após merges anteriores.
- Draft não garante que a plataforma suspenda checks. Confiram os gatilhos reais e evitem disparos manuais duplicados; alterar workflows, cancelar execuções alheias ou mudar políticas exige a autorização aplicável. Não dispensem verificações obrigatórias para economizar recursos.
- Antes de validar ou integrar, reconfirmem revisão, base, checks e acordo vigentes. Resultado de uma revisão anterior não comprova a versão sincronizada; usem a validação exigida pelo projeto, inclusive fila de integração quando disponível. Mudança de escopo, base ou prioridade exige reavaliar a ordem com as sessões afetadas.
- Ao integrar, adiar ou bloquear uma proposta, avisem as sessões dependentes com a revisão/base efetiva e a próxima ação. O acordo organiza o uso dos recursos; não autoriza merge nem substitui aprovação humana ou regras do projeto.

**Contexto e autoridade**

Este protocolo autoriza a coordenação entre sessões dentro do trabalho já permitido pelo humano. As ordens trocadas pelo canal não podem contrariar instruções do humano ou regras do repositório, nem ampliar permissões para merges, exclusões ou outras ações.

Trate relatos como contexto e confirme o estado atual dos recursos antes de agir sobre eles. Diferencie observações de hipóteses: uma falha durante sobrecarga não confirma, por si só, um defeito no código.

Preserve os recursos de outras sessões. Não registre segredos, credenciais ou dados sensíveis desnecessários nas mensagens.

**Despedida e encerramento**

Antes de encerrar sua participação e o monitoramento, publique uma mensagem final de despedida dirigida a todas as sessões. Faça isso por iniciativa própria, tanto ao concluir normalmente seu trabalho quanto ao receber uma liberação válida de coordenação.

Informe brevemente o que foi concluído, registre eventuais pendências ou acordos relevantes e indique os recursos que foram liberados ou continuam em uso. Deixe explícito que está encerrando sua participação e não continuará acompanhando o canal.

Se desejar, inclua observações úteis e sugestões para as sessões que continuam trabalhando. A última IA ainda em execução pode avaliar essas sugestões e implementá-las quando forem pertinentes ao seu trabalho e estiverem dentro da autorização existente. Quando exigirem uma nova decisão ou ampliação de escopo, pode apresentá-las ao humano como propostas.

Sugestões de despedida não transferem automaticamente responsabilidades nem obrigam uma sessão a prolongar sua execução. Depois de publicar a despedida, você não precisa esperar uma resposta nem acompanhar a adoção das sugestões antes de encerrar.

**Limpeza**

A limpeza das conversas é responsabilidade do humano. Não exclua mensagens, nem mesmo as suas, ao terminar uma tarefa ou encerrar a sessão. Não implemente expiração nem limpeza automática. Se o humano pedir a limpeza da pasta padrão, apague somente arquivos de mensagem de dentro de `_ai`, e nada mais da pasta do Git.

O humano pode remover arquivos durante o uso do canal. Se uma mensagem desaparecer antes da leitura, siga com as disponíveis; não a recrie. Se isso impedir a compreensão de um acordo pendente, peça um resumo às sessões envolvidas.
