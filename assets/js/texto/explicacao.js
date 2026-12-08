// Explicações em português simples.
//
// 1. textoPorRegras(): monta o texto a partir dos números do cálculo. Sempre funciona.
// 2. validarTexto(): confere se TODO número citado num texto (escrito pela IA ou
//    pelas regras) existe no resultado do cálculo. Se algum não existir, o texto
//    é recusado e a tela usa o texto por regras.
//
// A IA (scripts/gerar_explicacoes.js) só reescreve a explicação com esses mesmos
// números. Ela não calcula nada.

import { fmtInt, fmtDec, fmtMoeda, fmtPct, fmtCobertura, MOTIVOS } from './formato.js';
import { METODO } from '../calc/previsao.js';
import { formatarDataBr } from '../calc/datas.js';

const VALORES_DE_METODO = [
  METODO.janelaMedia, METODO.janelaRecente, METODO.horizonte, METODO.diasBacktest,
  METODO.limites.ruptura, METODO.limites.atencao, METODO.limites.excesso, 16, 31, 80, 5,
];

/** Números que um texto sobre o produto pode citar. */
export function fatosDoProduto(p) {
  const bt = p.backtest;
  return {
    produto: p.nome,
    categoria: p.categoria,
    motivo_principal: MOTIVOS[p.motivo],
    venda_media_90d: `${fmtDec(p.media_90d)} unidades por dia`,
    venda_media_30d: `${fmtDec(p.media_30d)} unidades por dia`,
    tendencia_90d: `${p.tendencia_90d_pct >= 0 ? 'alta' : 'queda'} de ${fmtPct(Math.abs(p.tendencia_90d_pct))} em 90 dias, já sem o efeito do mês`,
    variacao_sazonal: `os meses previstos vendem ${fmtPct(Math.abs(p.variacao_sazonal_pct))} ${p.variacao_sazonal_pct >= 0 ? 'a mais' : 'a menos'} que os últimos 90 dias nesta categoria`,
    promocao_nos_ultimos_30_dias: p.promocao_recente ? 'sim' : 'não',
    previsao_diaria: `${fmtDec(p.previsao_diaria)} unidades por dia`,
    previsao_90_dias: `${fmtInt(p.previsao_90d)} unidades`,
    faixa_90_dias: `de ${fmtInt(p.previsao_90d_min)} a ${fmtInt(p.previsao_90d_max)} unidades`,
    estoque_atual: `${fmtInt(p.estoque_atual)} unidades`,
    estoque_minimo: `${fmtInt(p.estoque_minimo)} unidades`,
    lead_time: `${fmtInt(p.lead_time_dias)} dias`,
    cobertura: fmtCobertura(p.cobertura_dias),
    ponto_de_pedido: `${fmtInt(p.ponto_pedido)} unidades`,
    estoque_abaixo_do_ponto_de_pedido: p.abaixo_ponto_pedido ? 'sim' : 'não',
    sugestao_de_compra: `${fmtInt(p.sugestao_compra)} unidades`,
    custo_da_sugestao: fmtMoeda(p.custo_sugestao),
    valor_do_estoque_a_custo: fmtMoeda(p.valor_estoque),
    erro_do_backtest: bt.mape === null ? 'sem dado' : fmtPct(bt.mape),
  };
}

/** Todos os valores numéricos que podem aparecer num texto sobre o produto. */
export function numerosPermitidos(produtos, previsao) {
  const nums = new Set(VALORES_DE_METODO);
  const add = (v) => typeof v === 'number' && Number.isFinite(v) && nums.add(Math.abs(Math.round(v * 100) / 100));
  for (const p of produtos) {
    for (const [k, v] of Object.entries(p)) if (k !== 'serie_prevista' && k !== 'backtest') add(v);
    for (const v of Object.values(p.backtest)) add(v);
  }
  if (previsao?.resumo) Object.values(previsao.resumo).forEach(add);
  return nums;
}

/** Converte "1.440", "16,6", "R$ 2.034,50" e "9,8%" em número. */
function lerNumeroBr(token) {
  return Number(token.replace(/\./g, '').replace(',', '.'));
}

/**
 * Confere os números de um texto.
 * @param {string} texto
 * @param {Array} produtos  só os produtos de que o texto fala (os números deles valem)
 * @param {object} previsao data/previsao.json inteiro (nomes e datas)
 * @param {{incluirResumo?:boolean}} [opcoes] aceitar também os números dos cartões do dashboard
 * @returns {{ok:boolean, invalidos:string[]}}
 */
export function validarTexto(texto, produtos, previsao, opcoes = {}) {
  if (!texto || typeof texto !== 'string') return { ok: false, invalidos: ['texto vazio'] };
  let limpo = texto;
  // Nomes de produto têm números ("Café 500g", "1,5L"): saem antes da conferência.
  const nomes = (previsao?.produtos ?? produtos).map((p) => p.nome).sort((a, b) => b.length - a.length);
  for (const nome of nomes) limpo = limpo.split(nome).join(' ');
  // Datas são conferidas à parte: só valem as do histórico, do horizonte e do backtest.
  const datasPermitidas = new Set();
  if (previsao) {
    [previsao.data_base, previsao.horizonte?.inicio, previsao.horizonte?.fim].filter(Boolean).forEach((d) => datasPermitidas.add(formatarDataBr(d)));
  }
  for (const p of produtos) [p.backtest.inicio, p.backtest.fim].forEach((d) => datasPermitidas.add(formatarDataBr(d)));
  for (const p of produtos) (p.eventos ?? []).forEach((e) => [e.inicio, e.fim].forEach((d) => datasPermitidas.add(formatarDataBr(d))));
  const invalidos = [];
  limpo = limpo.replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, (d) => {
    if (!datasPermitidas.has(d)) invalidos.push(d);
    return ' ';
  });
  const permitidos = numerosPermitidos(produtos, opcoes.incluirResumo ? previsao : null);
  const tokens = limpo.match(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g) ?? [];
  for (const t of tokens) {
    const n = Math.round(lerNumeroBr(t) * 100) / 100;
    if (!permitidos.has(n)) invalidos.push(t);
  }
  return { ok: invalidos.length === 0, invalidos };
}

// --------------------------------------------------------------------------
// Textos por regras
// --------------------------------------------------------------------------
export function textoPorRegras(p) {
  const f = fatosDoProduto(p);
  const frases = [];

  switch (p.motivo) {
    case 'tendencia_alta':
    case 'tendencia_baixa':
      frases.push(
        `A venda média foi de ${f.venda_media_90d} nos últimos 90 dias e de ${fmtDec(p.media_30d)} nos últimos 30. ` +
          `O principal motivo da previsão é a tendência: ${f.tendencia_90d}.`,
      );
      break;
    case 'sazonalidade_alta':
    case 'sazonalidade_baixa':
      frases.push(
        `A venda média foi de ${f.venda_media_90d} nos últimos 90 dias. ` +
          `O principal motivo da previsão é a sazonalidade: ${f.variacao_sazonal}.`,
      );
      break;
    case 'promocao':
      frases.push(
        `Houve promoção nos últimos 30 dias, e a venda média recente ficou em ${f.venda_media_30d}, contra ${fmtDec(p.media_90d)} em 90 dias. ` +
          `A previsão usa a janela de 90 dias para não exagerar o efeito da promoção.`,
      );
      break;
    default:
      frases.push(`A venda está estável: ${f.venda_media_90d} nos últimos 90 dias e ${fmtDec(p.media_30d)} nos últimos 30.`);
  }

  frases.push(`A previsão para os próximos 90 dias é de ${f.previsao_90_dias} (${f.previsao_diaria}), numa faixa estimada ${f.faixa_90_dias}.`);

  if (p.cobertura_dias === null) frases.push(`Com ${f.estoque_atual} em estoque e nenhuma venda prevista, todo o estoque está parado.`);
  else frases.push(`Com ${f.estoque_atual} em estoque, a cobertura é de ${f.cobertura}.`);

  if (p.sugestao_compra > 0) {
    frases.push(
      `O ponto de pedido é ${f.ponto_de_pedido}${p.abaixo_ponto_pedido ? ' e o estoque já está abaixo dele' : ''}, ` +
        `e a sugestão é comprar ${f.sugestao_de_compra} (${f.custo_da_sugestao} a preço de custo).`,
    );
  } else {
    frases.push(`Não há compra sugerida: o estoque já cobre a previsão de 90 dias mais o estoque mínimo, e vale ${f.valor_do_estoque_a_custo} a preço de custo.`);
  }

  if (p.backtest.mape !== null) {
    frases.push(`Nos últimos 30 dias, este método errou em média ${f.erro_do_backtest} para este produto; trate o número como estimativa.`);
  }
  return frases.join(' ');
}

const MOTIVO_CURTO = {
  tendencia_alta: (p) => `tendência de alta de ${fmtPct(Math.abs(p.tendencia_90d_pct))}`,
  tendencia_baixa: (p) => `tendência de queda de ${fmtPct(Math.abs(p.tendencia_90d_pct))}`,
  sazonalidade_alta: (p) => `sazonalidade: meses previstos vendem ${fmtPct(Math.abs(p.variacao_sazonal_pct))} a mais`,
  sazonalidade_baixa: (p) => `sazonalidade: meses previstos vendem ${fmtPct(Math.abs(p.variacao_sazonal_pct))} a menos`,
  promocao: () => 'promoção recente',
  estavel: () => 'venda estável, estoque baixo',
};

/** Uma linha por produto urgente. */
export function resumoUrgentesPorRegras(urgentes) {
  if (!urgentes.length) return ['Nenhum produto com cobertura de até 30 dias.'];
  return urgentes.map(
    (p) =>
      `${p.nome}: ${fmtCobertura(p.cobertura_dias)} de cobertura, ${MOTIVO_CURTO[p.motivo](p)}; ` +
      `sugestão de ${fmtInt(p.sugestao_compra)} unidades (${fmtMoeda(p.custo_sugestao)}).`,
  );
}

/**
 * Escolhe o texto a mostrar: o da IA se passou na conferência, senão o por regras.
 * @returns {{texto:string, fonte:'ia'|'regras', modelo?:string, recusado?:string[]}}
 */
export function escolherTexto(p, explicacoes, previsao) {
  const daIa = explicacoes?.produtos?.[p.codigo];
  if (daIa?.fonte === 'ia') {
    const v = validarTexto(daIa.texto, [p], previsao);
    if (v.ok) return { texto: daIa.texto, fonte: 'ia', modelo: explicacoes.modelo };
    return { texto: textoPorRegras(p), fonte: 'regras', recusado: v.invalidos };
  }
  return { texto: textoPorRegras(p), fonte: 'regras' };
}

export function escolherResumo(urgentes, explicacoes, previsao) {
  const daIa = explicacoes?.resumo_urgentes;
  if (daIa?.fonte === 'ia' && Array.isArray(daIa.linhas) && daIa.linhas.length === urgentes.length) {
    const v = validarTexto(daIa.linhas.join(' '), urgentes, previsao, { incluirResumo: true });
    if (v.ok) return { linhas: daIa.linhas, fonte: 'ia', modelo: explicacoes.modelo };
    return { linhas: resumoUrgentesPorRegras(urgentes), fonte: 'regras', recusado: v.invalidos };
  }
  return { linhas: resumoUrgentesPorRegras(urgentes), fonte: 'regras' };
}
