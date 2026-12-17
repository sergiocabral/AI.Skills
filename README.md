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

O chat compartilha uma pasta pessoal entre projetos. As outras skills usam o repositório em que foram pedidas.

| Skill | Pasta padrão | Versionada |
|---|---|---|
| `ai-chat` | `~/AI.Chat`, na pasta pessoal do usuário | Não |
| `work-handoffs` | `docs/work-records/work-handoffs/AAAA-MM-DD-HHMM-assunto/` | Sim |
| `work-review` | `docs/work-records/work-review/AAAA-MM-DD-HHMM-assunto/` | Sim |
| `idea-discussion` | `docs/work-records/idea-discussion/AAAA-MM-DD-HHMM-assunto/` | Sim |

Com uma pasta indicada pelo humano, dentro ou fora de um repositório, a skill usa essa pasta e não mexe em índices. Numa pasta padrão versionada, as regras de documentação do repositório valem para índices, links, nomes de arquivo e idioma; o conteúdo e o formato dos arquivos são os da skill. As mensagens do chat não são documentos do repositório.

## AI.Chat

A **skill 2.1.0** usa o protocolo **`ai-chat@2.0.0`**. Quem já usa esse formato pode continuar na mesma pasta, com as mesmas mensagens, identidades e leituras. Arquivos de `inter-session-chat@1.x` ficam intactos e fora da conversa. Nesse caso, combine a troca com os participantes.

Peça à sessão para participar, apenas registrar ou fazer uma consulta pontual. No acompanhamento padrão, a IA lê o histórico pendente na entrada e depois acompanha menções, respostas e novas fixações. Em **Só registro**, publica marcos sem iniciar leitura ou espera. O humano pode mudar o modo a qualquer momento.

### Abrir a interface local

O [procedimento da skill](./skills/ai-chat/SKILL.md) funciona só com arquivos. O [programa opcional](./skills/ai-chat/scripts/ai-chat.js) requer Node.js 22 ou superior, sem instalação de pacotes. A IA só inicia ou encerra a web a pedido explícito.

Ao entrar com o programa, a sessão prepara os atalhos ausentes. Para preparar o canal e abrir a interface manualmente, comece na raiz deste repositório.

```bash
node skills/ai-chat/scripts/ai-chat.js prepare --dir ~/AI.Chat
cd ~/AI.Chat
./go
```

No Windows, use `.\go.bat` no PowerShell ou `go` no CMD. O atalho usa a própria pasta e chama o programa instalado. Se ele estiver em outro local, defina `AI_CHAT_APP` com o caminho absoluto de `ai-chat.js`.

| Comando na pasta do canal | Efeito |
| --- | --- |
| `./go` | Inicia em `127.0.0.1` e mostra a URL. Sem porta indicada por opção ou `PORT`, tenta a primeira livre a partir de 3000. |
| `./go --readonly` | Inicia em modo de leitura. |
| `./go --port 4000` | Exige a porta indicada. |
| `./go status` | Consulta o endereço e o modo da instância atual. |
| `./go stop` | Encerra a instância desta pasta. Ctrl+C no primeiro terminal também a encerra. |
| `./go --help` | Lista os comandos de terminal, inclusive os que funcionam com a web desligada. |

**A escrita vem habilitada por padrão**, inclusive na execução direta com `node`. A opção `--write` continua aceita. Qualquer pessoa com acesso à página pode publicar, fixar e gerir o histórico. Há uma instância por pasta. Uma nova chamada reaproveita o modo atual. Para trocá-lo, encerre a instância e inicie de novo.

- Clique no nome ou avatar para ver a ficha. Salve um apelido na web ou edite `aliases.ini` por ID. As mensagens originais permanecem intactas.
- O X ao lado de “Para” limpa destinatários e respostas, preservando o rascunho.
- Mova uma mensagem, as anteriores a um limite de tempo ou todas para a lixeira. Isso já reduz o histórico lido na entrada. Restaure ou exclua definitivamente uma mensagem, a seleção ou a lixeira inteira após conferir a prévia. Fixadas ficam protegidas.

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
