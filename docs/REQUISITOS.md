# REQUISITOS.md

Cada linha tem ID. Toda entrega cita o ID que resolveu. Só o A3 muda a coluna
Status.

Status parte todo de **Não atende**, conforme a análise de cobertura do
sistema atual (ver `legacy/reserva-emergencia-e-whatsapp.md` e o histórico da
conversa de planejamento). Valores possíveis: `Não atende`, `Parcial`, `Atende`.

| ID | Requisito | Dono | Fase | Status |
|---|---|---|---|---|
| R1.1 | Cadastro de N entidades (PJ1, PJ2, PF dele, PF dela) com saldo independente | A1 | 2 | Não atende |
| R1.2 | Isolamento contábil entre entidades | A1 | 2 | Não atende |
| R1.3 | Visão consolidada do casal com filtro por entidade | A1 | 2 | Não atende |
| R1.4 | Múltiplas contas bancárias por entidade | A1 | 2 | Não atende |
| R2.1 | Upload de extrato em PDF | A2 | 3 | Não atende |
| R2.2 | Importador de OFX e CSV | A2 | 3 | Não atende |
| R2.3 | Parser por banco com detecção automática (3 bancos iniciais) | A2 | 3 | Não atende |
| R2.4 | Fallback de OCR para PDF escaneado | A2 | 3 | Não atende |
| R2.5 | Deduplicação ao reimportar o mesmo arquivo | A1 + A2 | 3 | Não atende |
| R2.6 | Detecção de período e saldo inicial/final para validar importação | A2 | 3 | Não atende |
| R3.1 | Classificação contábil completa (18 tipos do enum) | A1 | 4 | Não atende |
| R3.2 | Motor de regras por descrição, contraparte, valor e entidade | A1 | 4 | Não atende |
| R3.3 | Nível de confiança por lançamento | A1 | 4 | Não atende |
| R3.4 | Fila de revisão no app para baixa confiança | A1 | 4 | Não atende |
| R3.5 | Aprendizado a partir de correção manual | A1 | 4 | Não atende |
| R3.6 | Migração dos apelidos do bot do Telegram para o motor | A1 | 4 | Não atende |
| R4.1 | Match de transferência por valor, janela de data e contraparte | A1 | 5 | Não atende |
| R4.2 | Transferência interna fora das somas de receita e despesa | A1 | 5 | Não atende |
| R4.3 | Identificação de PJ para PF (pró-labore, lucro, mútuo) e PF para PJ (aporte) | A1 | 5 | Não atende |
| R4.4 | Identificação de transferência entre os 2 CNPJs e entre marido e esposa | A1 | 5 | Não atende |
| R4.5 | Tela de conciliação com confirmação, rejeição e órfãos | A1 | 5 | Não atende |
| R5.1 | DRE simplificado por CNPJ, por competência | A1 | 6 | Não atende |
| R5.2 | Fluxo de caixa realizado e projetado, por entidade e consolidado | A1 | 6 | Não atende |
| R5.3 | Renda do casal separando PF de PJ | A1 | 6 | Não atende |
| R5.4 | Pró-labore e lucro distribuído no ano, por PJ | A1 | 6 | Não atende |
| R5.5 | Conta-corrente de sócios (saldo de mútuo) | A1 | 6 | Não atende |
| R5.6 | Alerta de despesa pessoal paga pela PJ | A1 | 6 | Não atende |
| R5.7 | Pacote de exportação para o contador | A1 | 6 | Não atende |
| R6.1 | Isolamento multi-tenant por RLS no banco | A1 + A4 | 1 | Não atende |
| R6.2 | Criptografia em repouso dos dados financeiros | A1 + A4 | 1 | Não atende |
| R6.3 | Política documentada de armazenamento do PDF | A4 | 1 | Não atende |
| R6.4 | Log de acesso | A1 + A4 | 7 | Não atende |
| R6.5 | Política de retenção e rotina de expurgo | A1 + A4 | 7 | Não atende |
| R6.6 | Fluxo de consentimento e direito de exclusão (LGPD) | A1 + A4 | 7 | Não atende |
| R7.1 | Migração do .xlsx atual sem perda nem alteração de valor | A1 | 1 | Não atende |
| R7.2 | Preservação de patrimônio, metas, recorrentes e bot do Telegram | A1 | 6 | Não atende |
