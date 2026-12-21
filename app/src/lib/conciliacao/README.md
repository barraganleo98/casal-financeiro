# src/lib/conciliacao/

Matching de transferências entre contas (`docs/REQUISITOS.md` R4.1-R4.5).

- `matching.ts` — funções puras:
  - `calcularScore(saida, entrada)` (R4.1): `null` se não é candidato (mesma
    conta, valor não bate, ou fora da janela de 3 dias); senão 0.5 base +
    até 0.2 por data mais perto + 0.3 se a contraparte de um dos lados é
    uma entidade do próprio usuário (`contrapartes.entidade_propria_id`,
    o sinal mais forte do contrato).
  - `derivarNatureza(saida, entrada)` (R4.3/R4.4): usa a `classificacao`
    que a saída já tem (de R3) quando existe uma correspondência direta
    (pró-labore, lucro, mútuo, aporte, devolução); senão cai pro
    estrutural (mesma entidade, entre PJs, entre PFs); PJ↔PF sem nenhuma
    pista fica `null` — o humano decide na tela, o algoritmo não inventa.
  - `encontrarCandidatos(saidas, entradas)`: casamento guloso (greedy, não
    bipartido ótimo — não precisa pra volume de uma conta de casal) que
    garante que cada lançamento só entra em UM par sugerido.
- `db/queries/conciliacoes.ts` orquestra com banco: `gerarSugestoes` grava
  os pares achados em `conciliacoes` com `status='sugerida'`;
  `confirmarConciliacao` é o único lugar que de fato tira os dois
  lançamentos de receita/despesa (`tipo='transferencia'`) e aplica a
  classificação derivada da natureza nos dois lados (R4.2); `rejeitarConciliacao`
  só marca `status='rejeitada'`, não mexe nos lançamentos. `listOrfaos`
  (R4.5) é uma heurística (Pix/TED/DOC sem par) pra chamar atenção, não
  uma classificação automática.
- Tela em `/conciliacao`: gerar sugestões, confirmar, rejeitar, e a lista
  de órfãos.

Nunca confirma sozinho — toda sugestão nasce `sugerida` e só vira
`confirmada` por ação explícita do usuário (R4.5).
