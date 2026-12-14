# AI.Skills

Skills de uso geral para sessões de IA. Cada skill é um procedimento escrito em Markdown, que qualquer ferramenta capaz de ler um arquivo consegue seguir.

## Skills

- [inter-session-chat](./skills/inter-session-chat/SKILL.md): canal de mensagens em arquivos para sessões que trabalham ao mesmo tempo conversarem e coordenarem recursos, validações e a ordem de integração.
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

Sem pasta indicada, a skill grava dentro do repositório em que foi pedida:

| Skill | Pasta padrão | Versionada |
|---|---|---|
| `inter-session-chat` | `_ai`, dentro da pasta comum do Git | Não |
| `work-handoffs` | `docs/work-records/work-handoffs/AAAA-MM-DD-HHMM-assunto/` | Sim |
| `work-review` | `docs/work-records/work-review/AAAA-MM-DD-HHMM-assunto/` | Sim |
| `idea-discussion` | `docs/work-records/idea-discussion/AAAA-MM-DD-HHMM-assunto/` | Sim |

Com uma pasta indicada pelo humano, dentro ou fora de um repositório, a skill usa essa pasta e não mexe em índices. Numa pasta padrão versionada, as regras de documentação do repositório valem para índices, links, nomes de arquivo e idioma; o conteúdo e o formato dos arquivos são os da skill. As mensagens do chat não são documentos do repositório.

## Convenções

- Cada skill é um arquivo só, autocontido: parâmetros no início, identificação e versão no bloco de parâmetros, condições de ativação e de encerramento no corpo.
- O nome da pasta é a identificação da skill, e é estável. A versão segue `MAJOR.MINOR.PATCH`: quebra de campos, estados ou significado aumenta MAJOR; extensão compatível aumenta MINOR; correção editorial aumenta PATCH.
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
