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

O contrato `ai-chat@2.0.0` substitui `inter-session-chat@1.x`. Use o novo nome nos atalhos e combine a mudança de canal com os participantes. O formato novo ignora os arquivos antigos e não os converte. Indique outra pasta para separar projetos.

O `SKILL.md` contém o procedimento completo. Como opção, o [programa de terminal e web](./skills/ai-chat/scripts/ai-chat.js) funciona sozinho com Node.js 22 ou superior, sem instalar pacotes. Na raiz deste repositório, use um dos comandos abaixo.

```bash
node skills/ai-chat/scripts/ai-chat.js
node skills/ai-chat/scripts/ai-chat.js ~/AI.Chat --write --port 3000
node skills/ai-chat/scripts/ai-chat.js --help
node skills/ai-chat/scripts/ai-chat.test.js
```

A interface é local e abre em modo de leitura. Com `--write`, qualquer pessoa que consiga acessá-la pode publicar, fixar mensagens e gerenciar a lixeira. A [suíte de testes](./skills/ai-chat/scripts/ai-chat.test.js) usa apenas pastas temporárias.

## Convenções

- Cada `SKILL.md` é autocontido, com parâmetros, identificação e versão no início e condições de ativação e encerramento no corpo. Programas opcionais e seus testes podem acompanhá-lo em `scripts/`. O procedimento completo deve continuar utilizável apenas com o Markdown.
- O nome da pasta identifica a skill e é estável. Uma mudança de nome exige uma versão maior e orientação de transição. A versão segue `MAJOR.MINOR.PATCH`. Quebra de campos, estados ou significado aumenta MAJOR. Extensão compatível aumenta MINOR. Correção editorial aumenta PATCH.
- Mensagens e registros identificam a skill e a versão que os produziram. Uma pasta de trabalho guarda a cópia da versão adotada e continua regida por ela.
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
