// Simulador de compra: só cálculo, nada é salvo.
// Usa a mesma previsão diária, o mesmo arredondamento de cobertura e o mesmo
// lead time do dashboard, para os números baterem entre as telas.

import { somarDias } from './datas.js';
import { round2 } from './previsao.js';

/**
 * @param {object} p produto de data/previsao.json
 * @param {number} quantidade unidades a comprar
 * @param {30|60|90} prazo dias analisados
 * @param {string} dataBase hoje (último dia do histórico)
 */
export function simularCompra(p, quantidade, prazo, dataBase) {
  const q = Math.max(0, Math.round(Number(quantidade) || 0));
  const diaria = p.previsao_diaria;
  const estoqueFinal = p.estoque_atual + q;

  // Cobertura nova: (estoque atual + compra) / previsão diária, em dias inteiros
  const cobertura = diaria > 0 ? Math.floor(estoqueFinal / diaria) : null;
  const dataRuptura = cobertura === null ? null : somarDias(dataBase, cobertura + 1);

  // A compra chega depois do lead time. O prazo é dividido em duas fases:
  // fase 1, até a compra chegar, só com o estoque atual; fase 2, depois da chegada.
  const L = Math.min(p.lead_time_dias, prazo);
  const demanda1 = diaria * L;
  const atendido1 = Math.min(p.estoque_atual, demanda1);
  const falta1 = demanda1 - atendido1;
  const chegou = p.lead_time_dias <= prazo;
  const estoqueAposChegada = p.estoque_atual - atendido1 + q;
  const demanda2 = chegou ? diaria * (prazo - L) : 0;
  const falta2 = chegou ? Math.max(0, demanda2 - estoqueAposChegada) : 0;
  const sobra = Math.max(0, Math.floor(estoqueAposChegada - (chegou ? demanda2 : 0)));

  const coberturaAtual = diaria > 0 ? Math.floor(p.estoque_atual / diaria) : null;
  const diasSemEstoqueAteChegar = coberturaAtual === null ? 0 : Math.max(0, p.lead_time_dias - coberturaAtual);
  const unidadesFaltando = Math.ceil(falta1 + falta2);
  const margemUnitaria = p.preco_venda - p.preco_custo;

  return {
    quantidade: q,
    prazo,
    investimento: round2(q * p.preco_custo),
    cobertura,
    dataRuptura,
    rupturaNoPrazo: cobertura !== null && cobertura < prazo,
    diasSemEstoqueAteChegar,
    unidadesFaltando,
    margemPerdida: round2(unidadesFaltando * margemUnitaria),
    sobraFimPrazo: sobra,
    capitalParado: round2(sobra * p.preco_custo),
  };
}
