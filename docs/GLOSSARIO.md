# GLOSSARIO.md

Este é o arquivo mais subestimado do pacote. É ele que impede o Construtor e
o QA de discordarem sobre o que o sistema deveria ter feito. As definições
abaixo são operacionais — escritas como regra implementável, não como teoria
contábil.

| Termo | Regra no sistema | Classificação |
|---|---|---|
| Pró-labore | Remuneração mensal do sócio pelo trabalho. Sai da PJ, entra na PF do dono. Valor tende a ser fixo e recorrente | `pro_labore` |
| Distribuição de lucro | Repartição do resultado. Sai da PJ, entra na PF do sócio. Valor variável, frequência irregular | `distribuicao_lucro` |
| Mútuo concedido | A empresa empresta ao sócio. Sai da PJ, entra na PF, com expectativa de devolução. Gera saldo devedor na conta-corrente de sócios | `mutuo_concedido` |
| Devolução de mútuo | O sócio paga de volta. Sai da PF, entra na PJ. Abate o saldo devedor | `mutuo_devolucao` |
| Aporte de sócio | O sócio põe dinheiro na empresa sem expectativa de devolução imediata. Sai da PF, entra na PJ | `aporte_socio` |
| Transferência interna | Qualquer movimento entre duas contas do mesmo tenant. NÃO entra em receita nem em despesa no consolidado | `transferencia_interna` |
| Despesa operacional | Gasto da PJ ligado à atividade (insumo, ferramenta, tarifa, serviço) | `despesa_operacional` |
| Despesa pessoal | Gasto de consumo do indivíduo. Se for pago por conta de PJ, gera alerta (R5.6) | `despesa_pessoal` |
| Receita de serviço | Entrada na PJ por serviço prestado a cliente | `receita_servico` |
| Freela | Entrada na PF por trabalho avulso, sem vínculo e sem passar por PJ | `freela` |
| Salário CLT | Entrada recorrente na PF vinda de empregador, com mesma contraparte todo mês | `salario_clt` |

## Regime de caixa contra regime de competência

`data` é quando o dinheiro entrou ou saiu da conta. `data_competencia` é
quando o fato gerador aconteceu. Compra parcelada em 3 vezes: a competência é
a data da compra, o caixa são as 3 datas de débito.

- Fluxo de caixa usa `data`.
- DRE usa `data_competencia`.
- Quando `data_competencia` está nula, vale `data`.

## Conta-corrente de sócios

Saldo acumulado entre cada PJ e cada sócio. Fórmula:

```
saldo = soma(mutuo_concedido) - soma(mutuo_devolucao) - soma(aporte_socio)
```

Saldo positivo significa que o sócio deve à empresa. Esse número importa
porque retirada sem classificação vira distribuição disfarçada, e isso é
problema fiscal do cliente, não detalhe técnico.

## Limite do sistema

O sistema entrega o insumo para o contador. Ele não apura imposto, não emite
guia, não decide o que é dedutível e não substitui a contabilidade. Nenhum
agente implementa cálculo fiscal, mesmo que pareça fácil.
