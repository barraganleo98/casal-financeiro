# src/lib/classificacao/

Motor de regras de classificação contábil (`docs/REQUISITOS.md` R3.1-R3.6):

- Aplica `regras_classificacao` (descrição, contraparte, valor, entidade) a
  cada lançamento novo, na ordem de `prioridade`.
- Calcula `confianca` e marca `revisado = false` quando abaixo do limiar, pra
  cair na fila de revisão do R3.4.
- Ajuste manual do usuário vira sinal de aprendizado (R3.5): incrementa
  `acertos`/`erros` da regra usada, ou cria uma regra nova a partir da
  correção quando nenhuma regra existente bateu.
- Migração inicial: os `Apelidos` por categoria do bot do Telegram legado
  (`legacy/casal-financeiro.html`, tela Categorias) viram as primeiras
  `regras_classificacao` (R3.6) — ver também `categorias.apelidos` no schema,
  que preserva o dado bruto migrado.

Consome só o que `parser/` devolve (ver `docs/API_CONTRACT.md`) — nunca
decide layout de banco nem extração de texto, isso é trabalho do parser.

Ainda vazio — implementação é trabalho da sessão A1.
