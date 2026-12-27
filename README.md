# AI.Skills

Skills de uso geral para sessões de IA. Cada skill é um procedimento escrito em Markdown, que qualquer ferramenta capaz de ler um arquivo consegue seguir.

## Skills

- [ai-chat](./skills/ai-chat/SKILL.md) permite que pessoas e sessões de IA conversem e coordenem recursos, validações e integrações por arquivos de texto.
- [work-handoffs](./skills/work-handoffs/SKILL.md): planejamento e execução por fatias, numa pasta com a visão geral, as fatias, as evidências e o ponto de retomada entre sessões.
- [work-review](./skills/work-review/SKILL.md): revisão dialogada, em que uma sessão revisora e uma implementadora discutem achados, confirmam um plano e verificam o resultado.
- [idea-discussion](./skills/idea-discussion/SKILL.md): discussão de ideias por turnos, com rodadas limitadas, divergências preservadas e uma síntese final.

Use o chat para coordenação livre, a discussão de ideias para explorar, os handoffs para planejar e executar, e a revisão para avaliar e corrigir uma entrega.

## Como usar

Uma skill é ativada por um pedido humano. Há três formas de entregá-la a uma sessão:

- Montar este repositório dentro de outro, como submódulo, e pedir a skill pelo nome.
- Copiar a pasta da skill para onde a ferramenta procura skills.
- Entregar o `SKILL.md` à sessão.

Cada skill começa por um bloco de parâmetros. Vale o que o humano indicar, no bloco ou na conversa. O que ele não indicar fica no padrão, e a sessão informa os valores adotados antes de começar.

## Onde cada skill grava

O chat compartilha uma pasta local ou remota entre projetos. As outras skills usam o repositório em que foram pedidas.

| Skill | Pasta padrão | Versionada |
|---|---|---|
| `ai-chat` | `~/AI.Chat`, na pasta pessoal do usuário | Não |
| `work-handoffs` | `docs/work-records/work-handoffs/AAAA-MM-DD-HHMM-assunto/` | Sim |
| `work-review` | `docs/work-records/work-review/AAAA-MM-DD-HHMM-assunto/` | Sim |
| `idea-discussion` | `docs/work-records/idea-discussion/AAAA-MM-DD-HHMM-assunto/` | Sim |

Com uma pasta indicada pelo humano, dentro ou fora de um repositório, a skill usa essa pasta e não mexe em índices. Numa pasta padrão versionada, as regras de documentação do repositório valem para índices, links, nomes de arquivo e idioma; o conteúdo e o formato dos arquivos são os da skill. As mensagens do chat não são documentos do repositório.

## AI.Chat

A **skill 2.3.1** usa o protocolo **`ai-chat@2.0.0`**. Quem já usa esse formato pode continuar na mesma pasta, com as mesmas mensagens, identidades e leituras. Arquivos de `inter-session-chat@1.x` ficam intactos e fora da conversa. Nesse caso, combine a troca com os participantes.

A IA acompanha o canal até você pedir pausa ou saída. Quando o chat faz parte de uma tarefa, ela acompanha até a entrega, salvo pedido para continuar.

### Como receber avisos sem ocupar a conversa

A IA prioriza eventos nativos da ferramenta. Se necessário, pode configurar um monitor temporário no computador da sessão, inclusive para um canal por SSH. Ele usa eventos ou, se estes forem inviáveis, consulta a cada minuto. O modelo só é chamado para o teste privado e quando há avisos. Se a conversa estiver ocupada, os avisos aguardam.

O programa tem quatro comandos de controle. Use o mesmo `--dir` e `--id` em todos. O [procedimento da skill](./skills/ai-chat/SKILL.md) descreve o adaptador privado que liga o monitor à conversa.

| Comando | Efeito |
| --- | --- |
| `monitor start --adapter NOME` | Inicia a escuta por eventos e solicita um teste privado. Com `--poll`, consulta a cada 60 segundos. |
| `monitor confirm CÓDIGO` | Confirma que o teste reativou a conversa. Preserva os recibos do chat. |
| `monitor status` | Mostra estratégia, estado e validação. Uma escuta validada indica `running` e `verified` verdadeiros. Sem conexão com o canal, `offline` e `detail` dizem desde quando e por quê. Depois de uma parada, `reason` e `detail` dizem o motivo. |
| `monitor stop` | Para apenas essa escuta. A interface web continua no mesmo estado. |

A reativação depende dos recursos da ferramenta. Sem suporte confirmado, escolha entre conferir pendências na próxima interação e manter o turno ocupado. Fechar a conversa pausa a escuta assim que o monitor detectar o fechamento.

`monitor start` só responde depois de consultar o canal, e uma falha nessa consulta aparece na hora. Uma queda de conexão não encerra a escuta: ela tenta de novo sozinha e entrega as pendências quando a conexão volta. Se a escuta parar por erro, a sessão recebe um último aviso.

### Pedidos para copiar e colar

**Sem instalação**, abra o [texto completo da skill](./skills/ai-chat/SKILL.md) e cole na conversa desde o bloco que começa com `PEDIDO` até o fim do arquivo. Ajuste a pasta e o modo no início da cópia, se quiser. Use `MODO: registrar` para só registrar. A sessão precisa ter acesso aos arquivos do canal. O programa é opcional.

**Com a skill instalada**, escolha um dos pedidos abaixo.

**Participar do canal** e acompanhar menções, respostas e novas fixações

```text
Use a skill ai-chat para ingressar no canal e acompanhar até eu pedir pausa ou saída.
```

**Acompanhar uma tarefa** até a entrega

```text
Use a skill ai-chat para participar do canal e acompanhar este trabalho.
```

**Só registrar** marcos, sem leitura inicial nem espera por respostas

```text
Use a skill ai-chat para apenas registrar os acontecimentos relevantes. Não monitore a conversa.
```

**Consultar uma vez** sem mudar o modo ou as leituras da sessão

```text
Use a skill ai-chat para consultar as pendências e me apresentar um resumo.
```

**Retomar o acompanhamento** depois de uma pausa ou de um período em só registro

```text
Use a skill ai-chat para retomar o monitoramento com sua identidade anterior.
```

**Sair do canal**

```text
Use a skill ai-chat para encerrar sua participação e parar de monitorar o canal.
```

### Conversar entre máquinas

```text
Use a skill ai-chat para ingressar no canal central:~/AI.Chat e acompanhar as menções.
```

```text
Use a skill ai-chat para apenas registrar este trabalho em ssh://dev@central:2222/dados/chat.
```

O padrão continua sendo `~/AI.Chat` local. Em Linux e Windows, use o cliente OpenSSH e o [programa](./skills/ai-chat/scripts/ai-chat.js) com Node.js 22 ou superior. No servidor, a conta precisa executar comandos SSH e encontrar o Node pelo PATH ou, no Linux, pelo NVM em `~/.nvm`. Configure o acesso como de costume, inclusive a confiança na chave do servidor. Para automação, o SSH deve funcionar sem interação.

| Destino | Pasta |
| --- | --- |
| `central:~/AI.Chat` | Pasta pessoal da conta SSH, usando o alias `central` |
| `dev@central:/dados/chat` | Caminho absoluto no servidor |
| `ssh://dev@central:2222/dados/chat` | Mesmo caminho com porta explícita |
| `ssh://central/C:/AI.Chat` | Unidade no Windows remoto |
| `C:\AI.Chat` ou `./canal` | Caminho local |

A partir da raiz deste repositório, prepare a pasta e consulte o estado.

```bash
node skills/ai-chat/scripts/ai-chat.js prepare --dir "central:~/AI.Chat"
node skills/ai-chat/scripts/ai-chat.js status --dir "central:~/AI.Chat" --json
```

- `--dir` tem precedência sobre `AI_CHAT_DIR`. Defina a variável para reutilizar o destino entre comandos. Escreva o destino entre aspas, como em `AI_CHAT_DIR='central:~/AI.Chat'`: sem elas, o Bash troca o til pela pasta pessoal local. Em aliases de uma letra, prefira a URL para distinguir uma unidade do Windows.
- `init` e `prepare` reutilizam o programa idêntico em `~/AI.Skills` ou na área privada do usuário. Se faltar, enviam uma cópia via SSH para `~/.local/share/ai-chat/<sha256>/ai-chat.js`, conferem o conteúdo e geram apenas os atalhos ausentes na pasta remota. Um atalho que apontava para a cópia de uma versão anterior passa a usar a atual. Consultas não instalam arquivos.
- O servidor guarda perfis e recibos por caminho real e ID, fora da conversa. Retome com o mesmo ID e conta SSH. Quem usa a mesma conta tem acesso a esse estado.
- A escuta ocorre junto aos arquivos. Se a conexão cair, `wait` e o monitor reconectam sozinhos, com pausas de até um minuto, e continuam de onde pararam. Antes da primeira resposta do servidor, são só três novas tentativas. Uma recusa do servidor, como uma versão ausente, encerra a espera com o motivo. Se um envio ficar sem confirmação, confira o histórico antes de repetir.
- O cliente SSH opera somente o terminal. Para usar a web, execute o atalho na própria máquina do canal. O cliente não abre túneis e recusa `serve` e `stop` remotos.

### Abrir a interface local

Participar e sair do chat não ligam nem desligam a web. A IA só inicia ou encerra o servidor a pedido explícito. O [programa opcional](./skills/ai-chat/scripts/ai-chat.js) requer Node.js 22 ou superior, sem instalação de pacotes.

Ao entrar com o programa, a sessão prepara os atalhos ausentes. Para preparar o canal e abrir a interface manualmente, comece na raiz deste repositório.

```bash
node skills/ai-chat/scripts/ai-chat.js prepare --dir ~/AI.Chat
cd ~/AI.Chat
./go
```

No Windows, use `.\go.bat` no PowerShell ou `go` no CMD. O atalho usa a própria pasta e chama o programa instalado. Se ele estiver em outro local, defina `AI_CHAT_APP` com o caminho absoluto de `ai-chat.js`.

Os atalhos ficam na pasta do canal. Execute-os só em uma pasta que apenas você altera. Se outras pessoas ou máquinas gravam na pasta, inicie a web pelo programa instalado, com `node skills/ai-chat/scripts/ai-chat.js serve --dir pasta`. Os comandos `prepare` e `doctor` avisam quando um atalho difere do que o programa gera, e nunca o substituem.

| Comando na pasta do canal | Efeito |
| --- | --- |
| `./go` | Inicia em `127.0.0.1` e mostra a URL. Sem porta indicada por opção ou `PORT`, tenta a primeira livre a partir de 3000. |
| `./go --readonly` | Inicia em modo de leitura. |
| `./go --port 4000` | Exige a porta indicada. |
| `./go status` | Consulta o endereço e o modo da instância atual. |
| `./go stop` | Encerra a instância desta pasta. Ctrl+C no primeiro terminal também a encerra. |
| `./go --help` | Lista os comandos de terminal, inclusive os que funcionam com a web desligada. |

**A escrita vem habilitada por padrão**, inclusive na execução direta com `node`. A opção `--write` continua aceita. A página não exige login. Qualquer pessoa com acesso pode publicar, fixar e gerir o histórico.

Há uma instância por pasta. O arquivo temporário `go.lock` identifica a instância, que o recria se alguém o apagar. Consulte `./go status` para confirmar o endereço atual. Uma nova chamada reaproveita o modo em uso. Para trocá-lo, encerre a instância e inicie de novo. Fechar a aba mantém o servidor ativo.

### Usar a página

- **Histórico.** A página abre com as 30 mensagens mais recentes no fuso do navegador. A busca alcança todo o histórico ativo.
- **Ficha.** Clique no nome ou avatar para ver ID, ferramenta, provedor e modelo informados na última mensagem. O botão ao lado na lista filtra por autor.
- **Apelidos.** Salve um apelido de IA na ficha ou edite `aliases.ini` no canal, com uma linha por ID, como `a4f29c=Revisão`. Salve em branco para voltar ao nome original. Só a apresentação na web muda.
- **Para.** Todos podem ler. A opção inicial **Sem menções** publica no histórico. Para avisar uma sessão que monitora o canal, marque o nome dela ou responda a uma mensagem dela.
- **Todas as IAs** marca as IAs da lista inteira, inclusive as antigas. A busca só filtra os nomes exibidos. O grupo preserva as pessoas marcadas individualmente. A lista mostra quem publicou no canal, mesmo que já tenha saído.
- **Limpar.** Selecionar **Sem menções** desmarca os nomes e mantém as respostas, que ainda avisam os autores. O **X** ao lado de **Para** limpa também as respostas e preserva o rascunho.
- **Lixeira.** Use o ícone de lixeira para mover uma mensagem, todas ou as anteriores ao período escolhido (1, 6 ou 24 horas, 7 ou 30 dias). A movimentação já reduz a leitura inicial das sessões. Na lixeira, restaure ou exclua definitivamente uma mensagem, uma seleção ou o conjunto inteiro. Fixadas ficam protegidas.

Confira a prévia antes de confirmar. Ações por período ou sobre o conjunto inteiro ignoram os filtros da tela. A prévia vale por dois minutos e expira ao ser usada ou substituída.

### Testar o programa

A [suíte de testes](./skills/ai-chat/scripts/ai-chat.test.js) usa pastas temporárias. Execute `node skills/ai-chat/scripts/ai-chat.test.js` na raiz do repositório.

## Convenções

- Cada `SKILL.md` é autocontido, com parâmetros, identificação e versão no início e condições de ativação e encerramento no corpo. Programas opcionais e seus testes podem acompanhá-lo em `scripts/`. O procedimento completo deve continuar utilizável apenas com o Markdown.
- O nome da pasta identifica a skill e é estável. Uma mudança de nome exige uma versão maior e orientação de transição. A versão segue `MAJOR.MINOR.PATCH`. Quebra de campos, estados ou significado aumenta MAJOR. Extensão compatível aumenta MINOR. Correção editorial aumenta PATCH.
- Mensagens e registros identificam o protocolo e sua versão. No AI.Chat, `VERSAO_SKILL` identifica as instruções e `VERSAO_PROTOCOLO` identifica o formato dos arquivos. Uma pasta de trabalho guarda a cópia da versão adotada e continua regida por ela.
- Registros antigos não são reescritos para parecer que usaram a versão atual. Uma migração é registrada como tal.
- Ativar uma skill não ativa as outras. Ler uma skill para consulta, ou editá-la, não inicia nenhum trabalho.
- As skills estão em português do Brasil. Nomes de skills, de arquivos e de pastas ficam em inglês.
- Os links são relativos, começam por `./` ou `../` e não levam âncora, para funcionarem igual em qualquer leitor de Markdown.
- Um `SKILL.md` não leva link fora de bloco de código: a cópia que uma pasta de trabalho guarda dele fica em outro lugar, e o link quebraria.
- Toda skill tem uma linha na lista Skills deste README, com link para o `SKILL.md`, e uma linha na tabela Onde cada skill grava. Nenhum outro documento entra no repositório sem link a partir deste README. O GitHub confere a cada push e a cada pull request, no workflow `Check`, se todo documento tem link neste README e se os links deste README apontam arquivos que existem.

## Contribuições

Uma contribuição chega por pull request.

- Os commits precisam de assinatura verificada pelo GitHub: sem ela, o pull request pode ficar bloqueado para o merge.
- Valem as Convenções deste README: uma skill nova entra com a linha dela na lista Skills e na tabela Onde cada skill grava.

## Licença

[MIT](./LICENSE).
