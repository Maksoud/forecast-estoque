// Método de previsão. Funções puras: recebem dados, devolvem números.
// É o mesmo arquivo usado pelo script (scripts/calcular_previsao.js) e pela tela.
// Explicação passo a passo em docs/metodo.md.

import { somarDias, mesDe } from './datas.js';

export const METODO = {
  janelaMedia: 90, // dias usados na média e na tendência
  janelaRecente: 30, // dias da média recente (só para comparação)
  horizonte: 90, // dias previstos
  tetoMultiplo: 2, // previsão limitada a 2x a média histórica
  z80: 1.2816, // faixa de 80% da distribuição normal
  diasBacktest: 30,
  blocosBacktest: 3, // erro medido em 3 blocos de 10 dias
  limites: { ruptura: 15, atencao: 30, excesso: 90 },
  multiploCompra: 10,
};

// --------------------------------------------------------------------------
// Estatística básica
// --------------------------------------------------------------------------
export function media(valores) {
  if (!valores.length) return 0;
  return valores.reduce((s, v) => s + v, 0) / valores.length;
}

/**
 * Regressão linear simples y = a + b·x (mínimos quadrados).
 * @param {number[]} y
 * @param {number[]} [x] posições; se omitido, x = 0, 1, 2, ...
 */
export function regressaoLinear(y, x = y.map((_, i) => i)) {
  const n = y.length;
  if (n < 2) return { inclinacao: 0, intercepto: y[0] ?? 0 };
  const mx = media(x);
  const my = media(y);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i] - mx) * (y[i] - my);
    den += (x[i] - mx) ** 2;
  }
  const inclinacao = den === 0 ? 0 : num / den;
  return { inclinacao, intercepto: my - inclinacao * mx };
}

export function desvioPadrao(valores) {
  if (valores.length < 2) return 0;
  const m = media(valores);
  return Math.sqrt(valores.reduce((s, v) => s + (v - m) ** 2, 0) / (valores.length - 1));
}

// --------------------------------------------------------------------------
// Sazonalidade mensal por categoria
// fator do mês = venda média por dia no mês / venda média por dia no período
// --------------------------------------------------------------------------
/**
 * @param {Array<{data:string, quantidade:number, categoria:string}>} vendas
 * @returns {Record<string, number[]>} categoria -> 12 fatores (índice 0 = janeiro)
 */
export function fatoresSazonais(vendas) {
  const acc = {};
  for (const v of vendas) {
    const c = (acc[v.categoria] ??= { total: 0, dias: new Set(), mes: Array.from({ length: 12 }, () => ({ total: 0, dias: new Set() })) });
    const m = c.mes[mesDe(v.data) - 1];
    c.total += v.quantidade;
    c.dias.add(v.data);
    m.total += v.quantidade;
    m.dias.add(v.data);
  }
  const fatores = {};
  for (const [categoria, c] of Object.entries(acc)) {
    const mediaGeral = c.total / c.dias.size;
    fatores[categoria] = c.mes.map((m) => (m.dias.size && mediaGeral > 0 ? m.total / m.dias.size / mediaGeral : 1));
  }
  return fatores;
}

const fatorDoDia = (fatores, iso) => fatores[mesDe(iso) - 1];

// --------------------------------------------------------------------------
// Previsão de um produto
// --------------------------------------------------------------------------
/**
 * @param {Array<{data:string, quantidade:number, atipico?:boolean}>} serie histórico diário, em ordem de data.
 *        Dias marcados como atípicos (promoção ou ruptura conhecida) entram nas médias
 *        simples, mas ficam fora do nível, da tendência e do desvio.
 * @param {number[]} fatores 12 fatores sazonais da categoria do produto
 * @param {number} horizonte dias a prever
 */
export function preverSerie(serie, fatores, horizonte = METODO.horizonte) {
  const J = METODO.janelaMedia;
  const janela = serie.slice(-J);
  const brutas = janela.map((d) => d.quantidade);
  const ultimaData = serie[serie.length - 1].data;

  // 1. Médias simples (venda bruta)
  const media90 = media(brutas);
  const media30 = media(brutas.slice(-METODO.janelaRecente));
  const mediaHistorica = media(serie.map((d) => d.quantidade));

  // 2. Tira a sazonalidade de cada dia antes de medir nível e tendência,
  //    para a sazonalidade não ser contada duas vezes.
  const fatorJanela = media(janela.map((d) => fatorDoDia(fatores, d.data)));
  const tipicos = janela.map((d, x) => ({ x, y: d.quantidade / fatorDoDia(fatores, d.data), atipico: d.atipico }))
    .filter((d) => !d.atipico);
  const ys = tipicos.map((d) => d.y);
  const xs = tipicos.map((d) => d.x);
  const { inclinacao, intercepto } = regressaoLinear(ys, xs);
  const nivel = media(ys);
  const centro = media(xs);

  // Variação da tendência em 90 dias, em % do nível (para explicar em texto)
  const tendencia90 = nivel > 0 ? (inclinacao * J) / nivel : 0;

  // 3. Desvio dos resíduos (venda dessazonalizada - reta), para a faixa de incerteza
  const residuos = tipicos.map((d) => d.y - (intercepto + inclinacao * d.x));
  const desvio = desvioPadrao(residuos);

  // 4. Projeção dia a dia: nível + tendência, limitado entre 0 e 2x a média
  //    histórica, multiplicado pelo fator sazonal do mês previsto.
  const teto = METODO.tetoMultiplo * mediaHistorica;
  const dias = [];
  let limitada = false;
  for (let h = 1; h <= horizonte; h++) {
    const data = somarDias(ultimaData, h);
    const bruto = nivel + inclinacao * (J - 1 - centro + h);
    const base = Math.min(Math.max(bruto, 0), teto);
    if (base !== bruto) limitada = true;
    const f = fatorDoDia(fatores, data);
    const previsto = base * f;
    const margem = METODO.z80 * desvio * f;
    dias.push({ data, previsto, minimo: Math.max(0, previsto - margem), maximo: previsto + margem });
  }

  const totalPrevisto = dias.reduce((s, d) => s + d.previsto, 0);
  return {
    media90,
    media30,
    mediaHistorica,
    nivelDessazonalizado: nivel,
    fatorSazonalJanela: fatorJanela,
    fatorSazonalHorizonte: media(dias.map((d) => fatorDoDia(fatores, d.data))),
    inclinacaoDia: inclinacao,
    diasAtipicosNaJanela: J - tipicos.length,
    tendencia90,
    desvioResiduos: desvio,
    limitadaPeloTeto: limitada,
    dias,
    totalPrevisto,
    totalMinimo: dias.reduce((s, d) => s + d.minimo, 0),
    totalMaximo: dias.reduce((s, d) => s + d.maximo, 0),
  };
}

// --------------------------------------------------------------------------
// Indicadores de estoque. Os arredondamentos ficam aqui, num lugar só,
// para a tela e o texto sempre mostrarem o mesmo número.
// --------------------------------------------------------------------------
export function arredondarParaCima(valor, multiplo) {
  return Math.ceil(valor / multiplo) * multiplo;
}

export function classificar(cobertura) {
  const { ruptura, atencao, excesso } = METODO.limites;
  if (cobertura === null) return 'excesso'; // sem venda prevista: todo o estoque está parado
  if (cobertura <= ruptura) return 'ruptura';
  if (cobertura <= atencao) return 'atencao';
  if (cobertura > excesso) return 'excesso';
  return 'ok';
}

/**
 * @param {{estoque_atual:number, estoque_minimo:number, lead_time_dias:number, preco_custo:number}} produto
 * @param {number} previsaoDiaria média diária prevista (unidades/dia, 1 casa decimal)
 * @param {number} previsao90 total previsto para 90 dias (unidades inteiras)
 */
export function indicadoresEstoque(produto, previsaoDiaria, previsao90) {
  const estoque = produto.estoque_atual;
  // Cobertura: dias inteiros, arredondada para baixo (11,25 dias -> 11 dias)
  const cobertura = previsaoDiaria > 0 ? Math.floor(estoque / previsaoDiaria) : null;
  const pontoPedido = Math.ceil(previsaoDiaria * produto.lead_time_dias + produto.estoque_minimo);
  const necessidade = previsao90 + produto.estoque_minimo - estoque;
  const sugestaoCompra = necessidade > 0 ? arredondarParaCima(necessidade, METODO.multiploCompra) : 0;
  const status = classificar(cobertura);
  return {
    cobertura,
    pontoPedido,
    sugestaoCompra,
    custoSugestao: round2(sugestaoCompra * produto.preco_custo),
    status,
    valorEstoque: round2(estoque * produto.preco_custo),
    abaixoPontoPedido: estoque <= pontoPedido,
  };
}

export const round1 = (x) => Math.round(x * 10) / 10;
export const round2 = (x) => Math.round(x * 100) / 100;

// --------------------------------------------------------------------------
// Backtest: esconde os últimos 30 dias, prevê esses dias e compara.
// MAPE = média do erro percentual absoluto em 3 blocos de 10 dias,
// com o realizado no denominador: |previsto - realizado| / realizado.
// --------------------------------------------------------------------------
export function erroPercentual(previsto, realizado) {
  if (realizado === 0) return previsto === 0 ? 0 : null; // indefinido: não entra na média
  return (Math.abs(previsto - realizado) / realizado) * 100;
}

/**
 * @param {Array<{data:string, quantidade:number}>} serie histórico completo
 * @param {number[]} fatoresTreino fatores calculados SEM os últimos 30 dias
 */
export function backtestSerie(serie, fatoresTreino) {
  const D = METODO.diasBacktest;
  const treino = serie.slice(0, -D);
  const teste = serie.slice(-D);
  const prev = preverSerie(treino, fatoresTreino, D);
  const tamanhoBloco = D / METODO.blocosBacktest;
  const blocos = [];
  for (let b = 0; b < METODO.blocosBacktest; b++) {
    const ini = b * tamanhoBloco;
    const fim = ini + tamanhoBloco;
    const previsto = Math.round(prev.dias.slice(ini, fim).reduce((s, d) => s + d.previsto, 0));
    const realizado = teste.slice(ini, fim).reduce((s, d) => s + d.quantidade, 0);
    blocos.push({ inicio: teste[ini].data, fim: teste[fim - 1].data, previsto, realizado, erro: erroPercentual(previsto, realizado) });
  }
  const validos = blocos.map((b) => b.erro).filter((e) => e !== null);
  const previsto30 = blocos.reduce((s, b) => s + b.previsto, 0);
  const realizado30 = blocos.reduce((s, b) => s + b.realizado, 0);
  return {
    inicio: teste[0].data,
    fim: teste[D - 1].data,
    blocos,
    mape: validos.length ? round1(media(validos)) : null,
    previsto30,
    realizado30,
    erroTotal30: erroPercentual(previsto30, realizado30) === null ? null : round1(erroPercentual(previsto30, realizado30)),
  };
}
