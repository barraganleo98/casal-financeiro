# src/lib/classificacao/

Motor de regras de classificação contábil (`docs/REQUISITOS.md` R3.1-R3.6).

- `engine.ts` — função pura `classificar(lancamento, regrasOrdenadas)`. Casa
  `regras_classificacao` por entidade, valor (min/max), contraparte
  (documento) e descrição (regex no texto cru OU substring na descrição
  normalizada — ver comentário no código), na ordem de `prioridade`.
  Calcula a `confianca` (R3.3) com suavização de Laplace sobre o histórico
  `acertos`/`erros` da regra.
- `aplicar.ts` — orquestração com banco:
  - `aplicarRegrasEmLote(tenantId)`: roda o motor em todo lançamento
    `nao_classificado` do tenant.
  - `confirmarComAprendizado(tenantId, lancamentoId, escolha)`: usado pela
    fila de revisão (R3.4, em `/classificacao`). Re-roda o motor pra achar
    qual regra propôs a classificação atual (o schema não guarda esse
    vínculo), dá o feedback (`acertos`/`erros`) nela, e se o usuário
    corrigiu, nasce uma regra nova `origem='aprendida'` com match exato na
    descrição normalizada e prioridade alta (R3.5).
- Migração dos `Apelidos` do bot do Telegram legado
  (`categorias.apelidos`) em `regras_classificacao` iniciais: ver
  `migrarApelidosComoRegras` em `db/queries/regras-classificacao.ts` (R3.6).

O limiar de confiança que decide quem cai na fila de revisão é
`LIMIAR_CONFIANCA` em `engine.ts` (0.7).

Consome só o que já está em `lancamentos` — nunca decide layout de banco
nem extração de texto (isso é trabalho do parser, `docs/API_CONTRACT.md`).
