# Forecast de Estoque: previsão de demanda com IA que não inventa número

MVP aberto de previsão de demanda e estoque para uma loja **fictícia**, a Distribuidora Horizonte. Mostra o que vai faltar, o que está sobrando e quanto comprar nos próximos 90 dias, e explica cada previsão em português simples.

> **Dados fictícios.** Produtos, vendas, estoques e fornecedores são gerados por script com semente fixa. A previsão é uma estimativa, não uma garantia: cada produto mostra o erro do método no backtest.

**Ver ao vivo:** [maksoud.dev/forecast-estoque](https://maksoud.dev/forecast-estoque/)

![Dashboard com cartões de risco, excesso, valor parado e erro médio, resumo dos 5 produtos mais urgentes e tabela](docs/img/dashboard.png)

<table>
  <tr>
    <td width="50%"><img src="docs/img/produto.png" alt="Detalhe do produto com histórico de 12 meses, previsão de 90 dias, faixa de incerteza e explicação"></td>
    <td width="50%"><img src="docs/img/simulador.png" alt="Simulador de compra com três cenários lado a lado"></td>
  </tr>
</table>

## A regra principal: a IA não faz conta

- Todo número (médias, tendência, sazonalidade, previsão, cobertura, ponto de pedido, compra e erro) sai de código em [`assets/js/calc/`](assets/js/calc/), com o método escrito na tela e em [`docs/metodo.md`](docs/metodo.md).
- O Claude só escreve a explicação a partir desses números, uma vez, fora do site ([`scripts/gerar_explicacoes.js`](scripts/gerar_explicacoes.js)).
- **Todo número citado no texto é conferido por código.** Se um número não existe no cálculo daquele produto, o texto é recusado e a tela usa uma explicação montada por regras. A tela mostra qual dos dois está aparecendo.
- O site não chama nenhuma API: não tem chave, custo por visita nem banco.

## Telas

| Tela | O que mostra |
|---|---|
| Dashboard | 4 cartões (risco de ruptura, excesso, valor parado, erro médio), os 5 produtos mais urgentes e a tabela dos 30 produtos com filtros por categoria e status, busca e ordenação por cobertura |
| Produto | Histórico de 12 meses, previsão de 90 dias com faixa de 80%, cartões, explicação, backtest, eventos simulados e o passo a passo do cálculo |
| Simulador | Quantidade e prazo (30/60/90 dias) mudam na hora a cobertura, a data de ruptura, o capital parado e o custo de faltar, com 3 cenários lado a lado |
| Sobre e dados | Método, fórmulas, backtest, papel da IA e limitações |

## Método em uma frase

Média dos últimos 90 dias sem sazonalidade e sem dias de promoção ou ruptura, mais a tendência da regressão linear, limitada entre 0 e 2× a média de 12 meses e multiplicada pelo fator sazonal mensal da categoria. O backtest esconde os últimos 30 dias, prevê esses dias com o mesmo método e mede o MAPE. Detalhes e exemplos: [`docs/metodo.md`](docs/metodo.md).

## Como rodar

Precisa de Node 18 ou mais novo. O site é HTML, CSS e JavaScript puro, sem build.

```bash
npm run servir          # abre em http://localhost:8080
npm test                # 18 testes, inclusive os exemplos da especificação
```

Para gerar os dados de novo:

```bash
npm run gerar           # data/produtos.json e data/vendas_simuladas.json (seed fixa)
npm run calcular        # data/previsao.json
npm run explicar:regras # data/explicacoes.json sem IA
```

Para gerar as explicações com o Claude (opcional):

```bash
npm install             # instala só o SDK da Anthropic, usado por este script
ant auth login          # ou: ANTHROPIC_API_KEY no arquivo .env (fora do Git)
npm run explicar
```

Os parâmetros do gerador estão em [`scripts/README.md`](scripts/README.md).

## Estrutura

```
data/                 JSON gerados (fictícios): produtos, vendas, previsão, explicações
scripts/              gerador de dados, cálculo, explicações e servidor local
assets/js/calc/       método de previsão, backtest e simulador (funções puras)
assets/js/texto/      formatação, textos por regras e conferência de números
assets/js/ui/         telas (só desenham; não calculam previsão)
tests/                testes com node:test
docs/metodo.md        método, exemplos e limitações
```

## Limitações

12 meses de histórico dão um único ano para a sazonalidade; a tendência é projetada em linha reta; promoções futuras não entram; o backtest cobre só 30 dias; não há estoque em trânsito, pedido mínimo nem validade. Dados simulados são mais regulares que dados reais.

## Licença

MIT. Projeto de portfólio de [Renée Maksoud](https://maksoud.dev), sem relação com nenhuma loja, cliente ou fornecedor real.
