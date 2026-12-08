# Scripts

Todos rodam com Node 18 ou mais novo, a partir da pasta do projeto.

| Comando | O que faz |
|---|---|
| `npm run gerar` | `gerar_dados.js`: cria `data/produtos.json` e `data/vendas_simuladas.json` |
| `npm run calcular` | `calcular_previsao.js`: roda o método e o backtest e grava `data/previsao.json` |
| `npm run explicar` | `gerar_explicacoes.js`: textos do Claude, conferidos, em `data/explicacoes.json` |
| `npm run explicar:regras` | o mesmo, sem IA (textos montados por regras) |
| `npm run dados` | gerar + calcular + explicar por regras |
| `npm run servir` | servidor local em `http://localhost:8080` |
| `npm test` | testes (exemplos da especificação, seed, conferência de textos, simulador) |

## Parâmetros do gerador (`gerar_dados.js`)

Os dados são **fictícios**. Cada efeito é uma constante no topo do arquivo, para poder ser lido e alterado.

| Parâmetro | Valor | Significado |
|---|---|---|
| `seed` | `20251209` | semente do gerador pseudoaleatório (mulberry32). Mesma semente, mesmos arquivos. Mude com `--seed 123` |
| `inicio`, `dias` | `2025-12-09`, `365` | período do histórico: 09/12/2025 a 08/12/2026 |
| `CATALOGO` | 30 produtos | por produto: código, nome, custo, preço, venda média inicial por dia, tendência anual, lead time e cobertura inicial do estoque |
| tendência anual | −25% a +45% | variação linear da venda ao longo do ano (`+0.30` = termina o ano vendendo 30% mais) |
| `SAZONALIDADE` | 12 fatores por categoria | bebidas: 1,40 em janeiro e 0,75 em junho/julho; limpeza: entre 0,97 e 1,05; alimentos: 1,12 em dezembro |
| `DIA_DA_SEMANA` | domingo 0,6 … sábado 1,3 | efeito do dia da semana |
| `PICO_FIM_DE_MES` | alimentos 1,3 | multiplica a venda nos últimos 5 dias de cada mês |
| `RUIDO` | 12% a 22% | desvio aleatório da venda diária (normal), maior em bebidas |
| `promocoesPorMes` | 2 | produtos sorteados por mês para promoção |
| `duracaoPromocao` | 7 dias | duração de cada promoção |
| `aumentoPromocao` | 1,8 | venda durante a promoção |
| `descontoPromocao` | 10% | preço registrado na venda durante a promoção |
| `quedaPosPromocao`, `diasPosPromocao` | 0,85 por 3 dias | o cliente estocou e compra menos logo depois |
| `rupturas`, `duracaoRuptura` | 4 episódios de 5 dias | falta de estoque no passado (venda zero), só nos 9 primeiros meses |

Fórmula da venda de cada produto em cada dia:

```
esperado = base × (1 + tendência × dia/365) × sazonalidade[mês] × dia_da_semana × fim_de_mês × promoção
venda    = arredondar(esperado × (1 + ruído × normal())), nunca negativa; zero em ruptura
```

Estoque atual = venda média dos últimos 30 dias × cobertura inicial do catálogo, em múltiplos de 10. Estoque mínimo = cerca de 5 dias de venda.

Cada venda tem um `motivo` quando há algo além do normal: `promocao`, `ruptura`, `sazonalidade` (fator do mês ≥ 1,15) ou `fim_de_mes`.
