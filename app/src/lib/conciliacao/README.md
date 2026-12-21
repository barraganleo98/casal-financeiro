# src/lib/conciliacao/

Matching de transferências entre contas (`docs/REQUISITOS.md` R4.1-R4.5):

- Casa uma saída de uma conta com uma entrada em outra por valor + janela de
  data + (quando disponível) contraparte — ver `contrapartes.entidade_propria_id`
  no schema: quando preenchido, a contraparte É uma entidade do próprio
  usuário, o que é o sinal mais forte de transferência interna.
- Grava a sugestão em `conciliacoes` com `status = 'sugerida'` e um `score`;
  nunca marca como `transferencia_interna` direto — isso só acontece quando o
  usuário confirma na tela de conciliação (R4.5), virando `status = 'confirmada'`
  e setando `transferencia_par_id` nos dois lançamentos envolvidos.
- Classifica a `natureza` do par (PJ→PF pró-labore/lucro/mútuo, PF→PJ aporte,
  entre os 2 CNPJs, entre marido e esposa — ver `docs/GLOSSARIO.md`) usando o
  `tipo`/`pessoa_id` das entidades de cada ponta.
- Só lançamentos com `transferencia_par_id` preenchido (ou
  `classificacao = 'transferencia_interna'` confirmada) saem do consolidado
  de receita/despesa — isso é regra de leitura nos relatórios, não um campo
  booleano extra no lançamento.

Ainda vazio — implementação é trabalho da sessão A1, depois que R3
(classificação) estiver de pé.
