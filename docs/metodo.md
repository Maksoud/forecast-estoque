# Método de previsão

Tudo o que está aqui está em código em [`assets/js/calc/previsao.js`](../assets/js/calc/previsao.js) e [`assets/js/calc/modelo.js`](../assets/js/calc/modelo.js). O mesmo código roda no script (`npm run calcular`) e na tela, e os testes em [`tests/`](../tests/previsao.test.js) conferem os exemplos abaixo.

## 1. Fatores sazonais por categoria

Um fator para cada mês e cada categoria, com os 12 meses de histórico e somando os 10 produtos da categoria:

```
fator do mês = venda média por dia no mês ÷ venda média por dia nos 12 meses
```

Dezembro aparece duas vezes no histórico (09 a 31/12/2025 e 01 a 08/12/2026); os dois pedaços entram juntos no mesmo fator.

## 2. Nível e tendência, sem sazonalidade

Na janela dos últimos 90 dias:

1. Cada dia é dividido pelo fator do seu mês (venda "dessazonalizada"). Sem esse passo, a alta de novembro em bebidas apareceria como tendência **e** como sazonalidade.
2. Dias com promoção ou ruptura registradas como evento ficam de fora. Eles não representam a venda normal e distorceriam a reta. O número de dias excluídos aparece na tela do produto.
3. `nível` = média dos dias restantes.
4. `tendência` = inclinação da regressão linear simples (mínimos quadrados) desses dias, em unidades por dia, por dia.

A tela mostra a tendência como variação em 90 dias: `tendência × 90 ÷ nível`.

## 3. Previsão diária dos próximos 90 dias

Para cada dia futuro `h` (1 a 90):

```
base(h)     = nível + tendência × (distância do centro da janela até o dia h)
base(h)     = limitada entre 0 e 2 × média dos 12 meses
previsto(h) = base(h) × fator sazonal do mês do dia h
```

```
previsão 90 dias = soma de previsto(h), arredondada para inteiro
previsão diária  = soma ÷ 90, com 1 casa decimal
```

## 4. Indicadores de estoque

```
cobertura       = estoque atual ÷ previsão diária, arredondada para baixo
                  (previsão diária zero: "sem venda prevista", sem divisão)
ponto de pedido = previsão diária × lead time + estoque mínimo (para cima)
sugestão 90 d   = previsão 90 dias + estoque mínimo − estoque atual,
                  para cima em múltiplos de 10; zero se der negativo
custo sugestão  = sugestão × preço de custo
```

| Status   | Cobertura         |
|----------|-------------------|
| Ruptura  | até 15 dias       |
| Atenção  | de 16 a 30 dias   |
| OK       | de 31 a 90 dias   |
| Excesso  | acima de 90 dias, ou sem venda prevista |

Valor parado em excesso = soma de `estoque atual × preço de custo` dos produtos em Excesso.

### Exemplo 1: Café 500g (da especificação)

Estoque 180, previsão diária 16, lead time 7, estoque mínimo 100:

```
cobertura       = 180 ÷ 16 = 11,25 → 11 dias            (Ruptura)
ponto de pedido = 16 × 7 + 100 = 212 unidades
previsão 90 d   = 16 × 90 = 1.440 unidades
sugestão        = 1.440 + 100 − 180 = 1.360 → 1.360 unidades
```

### Exemplo 2: estoque alto e venda baixa

Estoque 900, previsão diária 5: cobertura de 900 ÷ 5 = 180 dias, status Excesso, sugestão 0 e valor parado de 900 × preço de custo.

## 5. Faixa de incerteza (80%)

```
desvio      = desvio padrão dos resíduos (venda dessazonalizada − reta de tendência)
faixa(h)    = previsto(h) ± 1,2816 × desvio × fator do mês, nunca abaixo de 0
faixa 90 d  = soma dos limites diários
```

A faixa de 90 dias soma os limites de cada dia, como se todos os dias errassem para o mesmo lado. Por isso ela é larga, de propósito conservadora.

## 6. Backtest

1. Esconde os últimos 30 dias (09/11 a 08/12/2026), inclusive do cálculo dos fatores sazonais, para não olhar o futuro.
2. Roda o mesmo método e prevê esses 30 dias.
3. Divide os 30 dias em 3 blocos de 10 dias e mede o erro de cada bloco:

```
erro do bloco = |previsto − vendido| ÷ vendido × 100
MAPE          = média dos 3 blocos
MAPE médio    = média do MAPE dos 30 produtos
```

Os blocos de 10 dias evitam o problema do erro diário: um dia com venda zero torna a divisão impossível, e o erro de um dia isolado é muito instável.

### Exemplo 3: previsto 300, vendido 270

```
erro = |300 − 270| ÷ 270 = 30 ÷ 270 = 11,1%
```

O denominador é o que foi **vendido**. Dividindo pelo previsto (30 ÷ 300) daria 10%, mas isso subestima o erro quando a previsão fica acima da venda.

A tela também mostra o erro do total de 30 dias, que costuma ser menor que o MAPE porque erros de blocos diferentes se compensam.

## 7. Motivo principal (usado no texto)

Regra fixa, em ordem de força:

- **Sazonalidade**: se o fator médio dos próximos 90 dias difere 10% ou mais do fator médio dos últimos 90 dias.
- **Tendência**: se a tendência em 90 dias é de 10% ou mais, para cima ou para baixo.
- **Promoção**: se houve promoção nos últimos 30 dias.
- Quando mais de um vale, ganha o de maior variação. Se nenhum vale: **venda estável**.

## 8. Explicação por IA e conferência

- O script [`scripts/gerar_explicacoes.js`](../scripts/gerar_explicacoes.js) manda ao Claude (`claude-opus-5-5`) só os fatos já formatados de cada produto e pede 3 a 5 frases.
- [`validarTexto()`](../assets/js/texto/explicacao.js) extrai cada número do texto e confere se ele existe no resultado **daquele produto** (ou nas constantes do método: 30, 90, 80%...). Datas também são conferidas.
- Se algum número não bater, o script pede de novo uma vez; se falhar de novo, guarda o texto por regras. A tela repete a conferência ao abrir, então um texto antigo não aparece se a previsão mudar.

## Limitações

- 12 meses dão um único ano para cada fator sazonal; parte da tendência do ano fica misturada nos fatores.
- A tendência dos últimos 90 dias é projetada em linha reta; viradas bruscas não são previstas. O teto de 2× evita exageros.
- Promoções futuras não entram na previsão.
- O backtest cobre só 30 dias.
- Não há estoque em trânsito, pedido mínimo, validade nem restrição de caixa.
- Dados simulados são mais regulares que dados reais.
