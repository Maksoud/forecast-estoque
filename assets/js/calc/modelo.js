// Junta tudo: dos dados brutos (produtos + vendas) ao resultado que vai para
// data/previsao.json. Nenhuma tela ou texto calcula previsão fora daqui.

import {
  METODO, fatoresSazonais, preverSerie, indicadoresEstoque, backtestSerie, media, round1, round2,
} from './previsao.js';
import { somarDias } from './datas.js';

const r1 = round1;

/** Motivo principal da previsão, escolhido por regra fixa (ver docs/metodo.md). */
export function motivoPrincipal({ promocaoRecente, tendencia90, fatorSazonalJanela, fatorSazonalHorizonte }) {
  const variacaoSazonal = fatorSazonalHorizonte / fatorSazonalJanela - 1;
  const candidatos = [];
  if (Math.abs(variacaoSazonal) >= 0.1) candidatos.push({ tipo: variacaoSazonal > 0 ? 'sazonalidade_alta' : 'sazonalidade_baixa', peso: Math.abs(variacaoSazonal) });
  if (Math.abs(tendencia90) >= 0.1) candidatos.push({ tipo: tendencia90 > 0 ? 'tendencia_alta' : 'tendencia_baixa', peso: Math.abs(tendencia90) });
  if (promocaoRecente) candidatos.push({ tipo: 'promocao', peso: 0.1 });
  if (!candidatos.length) return 'estavel';
  return candidatos.sort((a, b) => b.peso - a.peso)[0].tipo;
}

/**
 * @param {object} entrada
 * @param {Array} entrada.produtos   data/produtos.json -> produtos
 * @param {Array} entrada.vendas     data/vendas_simuladas.json -> vendas
 * @param {Array} entrada.eventos    data/vendas_simuladas.json -> eventos
 * @param {string} entrada.dataBase  último dia do histórico
 */
export function calcularTudo({ produtos, vendas, eventos, dataBase }) {
  const categoriaDe = Object.fromEntries(produtos.map((p) => [p.codigo, p.categoria]));
  const comCategoria = vendas.map((v) => ({ data: v.data, quantidade: v.quantidade, categoria: categoriaDe[v.codigo] }));

  // Fatores com 12 meses (previsão) e sem os últimos 30 dias (backtest, sem olhar o futuro)
  const fatores = fatoresSazonais(comCategoria);
  const corteBacktest = somarDias(dataBase, -METODO.diasBacktest);
  const fatoresTreino = fatoresSazonais(comCategoria.filter((v) => v.data <= corteBacktest));

  // Dias atípicos conhecidos (promoção e ruptura) ficam fora do nível e da tendência.
  const atipico = (codigo, data) =>
    eventos.some((e) => e.codigo === codigo && (e.tipo === 'promocao' || e.tipo === 'ruptura') && data >= e.inicio && data <= e.fim);
  const series = {};
  for (const v of vendas) (series[v.codigo] ??= []).push({ data: v.data, quantidade: v.quantidade, atipico: atipico(v.codigo, v.data) });
  for (const s of Object.values(series)) s.sort((a, b) => a.data.localeCompare(b.data));

  const inicioRecente = somarDias(dataBase, -(METODO.janelaRecente - 1));

  const resultado = produtos.map((p) => {
    const serie = series[p.codigo];
    const prev = preverSerie(serie, fatores[p.categoria]);
    const previsaoDiaria = r1(prev.totalPrevisto / METODO.horizonte);
    const previsao90 = Math.round(prev.totalPrevisto);
    const ind = indicadoresEstoque(p, previsaoDiaria, previsao90);
    const bt = backtestSerie(serie, fatoresTreino[p.categoria]);
    const eventosProduto = eventos.filter((e) => e.codigo === p.codigo);
    const promocaoRecente = eventosProduto.some((e) => e.tipo === 'promocao' && e.fim >= inicioRecente);

    return {
      codigo: p.codigo,
      nome: p.nome,
      categoria: p.categoria,
      fornecedor: p.fornecedor,
      preco_custo: p.preco_custo,
      preco_venda: p.preco_venda,
      estoque_atual: p.estoque_atual,
      estoque_minimo: p.estoque_minimo,
      lead_time_dias: p.lead_time_dias,
      media_90d: r1(prev.media90),
      media_30d: r1(prev.media30),
      media_12m: r1(prev.mediaHistorica),
      nivel_dessazonalizado: r1(prev.nivelDessazonalizado),
      tendencia_dia: Math.round(prev.inclinacaoDia * 1000) / 1000,
      dias_atipicos_janela: prev.diasAtipicosNaJanela,
      tendencia_90d_pct: r1(prev.tendencia90 * 100),
      fator_sazonal_janela: round2(prev.fatorSazonalJanela),
      fator_sazonal_horizonte: round2(prev.fatorSazonalHorizonte),
      variacao_sazonal_pct: r1((prev.fatorSazonalHorizonte / prev.fatorSazonalJanela - 1) * 100),
      limitada_pelo_teto: prev.limitadaPeloTeto,
      previsao_diaria: previsaoDiaria,
      previsao_90d: previsao90,
      previsao_90d_min: Math.round(prev.totalMinimo),
      previsao_90d_max: Math.round(prev.totalMaximo),
      cobertura_dias: ind.cobertura,
      ponto_pedido: ind.pontoPedido,
      abaixo_ponto_pedido: ind.abaixoPontoPedido,
      sugestao_compra: ind.sugestaoCompra,
      custo_sugestao: ind.custoSugestao,
      valor_estoque: ind.valorEstoque,
      status: ind.status,
      motivo: motivoPrincipal({
        promocaoRecente,
        tendencia90: prev.tendencia90,
        fatorSazonalJanela: prev.fatorSazonalJanela,
        fatorSazonalHorizonte: prev.fatorSazonalHorizonte,
      }),
      promocao_recente: promocaoRecente,
      eventos: eventosProduto.map(({ tipo, inicio, fim, descricao }) => ({ tipo, inicio, fim, descricao })),
      backtest: bt,
      serie_prevista: prev.dias.map((d) => ({ data: d.data, previsto: r1(d.previsto), minimo: r1(d.minimo), maximo: r1(d.maximo) })),
    };
  });

  // Ordem padrão: menor cobertura primeiro; "sem venda prevista" no fim.
  resultado.sort((a, b) => (a.cobertura_dias ?? Infinity) - (b.cobertura_dias ?? Infinity) || a.codigo.localeCompare(b.codigo));

  const mapes = resultado.map((r) => r.backtest.mape).filter((m) => m !== null);
  const emExcesso = resultado.filter((r) => r.status === 'excesso');
  const resumo = {
    produtos: resultado.length,
    risco_ruptura_15d: resultado.filter((r) => r.status === 'ruptura').length,
    atencao_16a30d: resultado.filter((r) => r.status === 'atencao').length,
    ok_31a90d: resultado.filter((r) => r.status === 'ok').length,
    excesso_90d: emExcesso.length,
    valor_parado_excesso: round2(emExcesso.reduce((s, r) => s + r.valor_estoque, 0)),
    mape_medio: r1(media(mapes)),
    custo_total_sugestoes: round2(resultado.reduce((s, r) => s + r.custo_sugestao, 0)),
  };

  return {
    data_base: dataBase,
    horizonte: { inicio: somarDias(dataBase, 1), fim: somarDias(dataBase, METODO.horizonte) },
    metodo: METODO,
    fatores_sazonais: Object.fromEntries(Object.entries(fatores).map(([c, f]) => [c, f.map(round2)])),
    resumo,
    produtos: resultado,
  };
}

/** Os 5 produtos mais urgentes: menor cobertura entre os que estão em ruptura ou atenção. */
export function maisUrgentes(previsao, n = 5) {
  return previsao.produtos.filter((p) => p.status === 'ruptura' || p.status === 'atencao').slice(0, n);
}
