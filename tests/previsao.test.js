import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

import {
  indicadoresEstoque, erroPercentual, regressaoLinear, classificar, preverSerie, METODO,
} from '../assets/js/calc/previsao.js';
import { calcularTudo } from '../assets/js/calc/modelo.js';
import { simularCompra } from '../assets/js/calc/simulador.js';
import { textoPorRegras, validarTexto, escolherTexto } from '../assets/js/texto/explicacao.js';
import { somarDias } from '../assets/js/calc/datas.js';

const lerJson = (f) => JSON.parse(readFileSync(f, 'utf8'));

// ---------------------------------------------------------------------------
// Exemplos da especificação
// ---------------------------------------------------------------------------
test('Exemplo 1: Café 500g (cobertura, ponto de pedido e sugestão)', () => {
  const cafe = { estoque_atual: 180, estoque_minimo: 100, lead_time_dias: 7, preco_custo: 15.4 };
  const r = indicadoresEstoque(cafe, 16, 16 * 90);
  assert.equal(r.cobertura, 11); // 180 / 16 = 11,25 -> 11 dias
  assert.equal(r.pontoPedido, 212); // 16 x 7 + 100
  assert.equal(r.sugestaoCompra, 1360); // 1.440 + 100 - 180
  assert.equal(r.status, 'ruptura');
});

test('Exemplo 2: estoque alto e venda baixa vira Excesso, sem compra', () => {
  const p = { estoque_atual: 900, estoque_minimo: 50, lead_time_dias: 7, preco_custo: 4 };
  const r = indicadoresEstoque(p, 5, 450);
  assert.equal(r.cobertura, 180);
  assert.equal(r.status, 'excesso');
  assert.equal(r.sugestaoCompra, 0);
  assert.equal(r.valorEstoque, 900 * 4);
});

test('Exemplo 3: previsto 300, realizado 270 -> erro de 11,1% (sobre o realizado)', () => {
  assert.equal(Math.round(erroPercentual(300, 270) * 10) / 10, 11.1);
  assert.equal(erroPercentual(0, 0), 0);
  assert.equal(erroPercentual(10, 0), null); // indefinido, não entra na média
});

test('sugestão arredonda para cima em múltiplo de 10 e nunca fica negativa', () => {
  const p = { estoque_atual: 100, estoque_minimo: 20, lead_time_dias: 5, preco_custo: 1 };
  assert.equal(indicadoresEstoque(p, 3.3, 297).sugestaoCompra, 220); // 297 + 20 - 100 = 217 -> 220
  assert.equal(indicadoresEstoque({ ...p, estoque_atual: 5000 }, 3.3, 297).sugestaoCompra, 0);
});

test('previsão zero: "sem venda prevista", sem divisão por zero', () => {
  const p = { estoque_atual: 100, estoque_minimo: 10, lead_time_dias: 5, preco_custo: 2 };
  const r = indicadoresEstoque(p, 0, 0);
  assert.equal(r.cobertura, null);
  assert.equal(r.status, 'excesso');
});

test('faixas de status: 15 ruptura, 16 e 30 atenção, 31 e 90 ok, 91 excesso', () => {
  assert.equal(classificar(15), 'ruptura');
  assert.equal(classificar(16), 'atencao');
  assert.equal(classificar(30), 'atencao');
  assert.equal(classificar(31), 'ok');
  assert.equal(classificar(90), 'ok');
  assert.equal(classificar(91), 'excesso');
});

// ---------------------------------------------------------------------------
// Método
// ---------------------------------------------------------------------------
test('regressão linear recupera uma reta exata', () => {
  const { inclinacao, intercepto } = regressaoLinear([2, 4, 6, 8, 10]);
  assert.ok(Math.abs(inclinacao - 2) < 1e-9);
  assert.ok(Math.abs(intercepto - 2) < 1e-9);
});

test('previsão fica entre 0 e 2x a média histórica', () => {
  const fatores = Array(12).fill(1);
  const inicio = '2026-01-01';
  // Série que despenca: a tendência projetada ficaria negativa sem o limite
  const caindo = Array.from({ length: 120 }, (_, i) => ({ data: somarDias(inicio, i), quantidade: Math.max(0, 100 - i) }));
  const r1 = preverSerie(caindo, fatores);
  assert.ok(r1.dias.every((d) => d.previsto >= 0));
  // Série que dispara: limitada a 2x a média histórica
  const subindo = Array.from({ length: 120 }, (_, i) => ({ data: somarDias(inicio, i), quantidade: i * 3 }));
  const r2 = preverSerie(subindo, fatores);
  const teto = METODO.tetoMultiplo * r2.mediaHistorica;
  assert.ok(r2.dias.every((d) => d.previsto <= teto + 1e-9));
  assert.equal(r2.limitadaPeloTeto, true);
});

// ---------------------------------------------------------------------------
// Dados gerados
// ---------------------------------------------------------------------------
test('mesma seed gera os mesmos arquivos, byte a byte', () => {
  const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
  const tmp = mkdtempSync(join(tmpdir(), 'forecast-'));
  try {
    execFileSync(process.execPath, ['scripts/gerar_dados.js', '--saida', tmp]);
    for (const f of ['produtos.json', 'vendas_simuladas.json']) {
      assert.equal(hash(join(tmp, f)), hash(join('data', f)), `${f} difere do gerado com a mesma seed`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('dados: 30 produtos, 3 categorias, 12 meses de 09/12/2025 a 08/12/2026', () => {
  const { produtos } = lerJson('data/produtos.json');
  const { vendas, periodo } = lerJson('data/vendas_simuladas.json');
  assert.equal(produtos.length, 30);
  assert.deepEqual([...new Set(produtos.map((p) => p.categoria))].sort(), ['alimentos', 'bebidas', 'limpeza']);
  assert.deepEqual(periodo, { inicio: '2025-12-09', fim: '2026-12-08' });
  assert.equal(vendas.length, 30 * 365);
});

test('data/previsao.json é exatamente o que o método calcula hoje', () => {
  const { produtos, data_base: dataBase } = lerJson('data/produtos.json');
  const { vendas, eventos } = lerJson('data/vendas_simuladas.json');
  const { _aviso, ...gravado } = lerJson('data/previsao.json');
  const recalculado = JSON.parse(JSON.stringify(calcularTudo({ produtos, vendas, eventos, dataBase })));
  assert.deepEqual(gravado, recalculado, 'rode: npm run calcular');
});

test('cartões do dashboard batem com a tabela', () => {
  const prev = lerJson('data/previsao.json');
  const conta = (s) => prev.produtos.filter((p) => p.status === s).length;
  assert.equal(prev.resumo.risco_ruptura_15d, conta('ruptura'));
  assert.equal(prev.resumo.excesso_90d, conta('excesso'));
  const parado = prev.produtos.filter((p) => p.status === 'excesso').reduce((s, p) => s + p.valor_estoque, 0);
  assert.ok(Math.abs(prev.resumo.valor_parado_excesso - parado) < 0.01);
  const ordenado = prev.produtos.map((p) => p.cobertura_dias ?? Infinity);
  assert.deepEqual(ordenado, [...ordenado].sort((a, b) => a - b), 'tabela ordenada por cobertura');
});

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------
test('todo texto por regras passa na conferência de números', () => {
  const prev = lerJson('data/previsao.json');
  for (const p of prev.produtos) {
    const v = validarTexto(textoPorRegras(p), [p], prev);
    assert.ok(v.ok, `${p.codigo}: ${v.invalidos}`);
  }
});

test('conferência recusa número inventado ou de outro produto', () => {
  const prev = lerJson('data/previsao.json');
  const [a, b] = prev.produtos;
  assert.equal(validarTexto(`A previsão é de ${a.previsao_90d + 1} unidades.`, [a], prev).ok, false);
  const deOutro = String(b.estoque_atual).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (b.estoque_atual !== a.estoque_atual) {
    assert.equal(validarTexto(`O estoque é de ${deOutro} unidades.`, [a], prev).ok, false);
  }
  assert.equal(validarTexto('Comprar até 31/12/2030.', [a], prev).ok, false);
});

test('texto da IA com número errado é trocado pelo texto por regras', () => {
  const prev = lerJson('data/previsao.json');
  const p = prev.produtos[0];
  const explicacoes = { modelo: 'teste', produtos: { [p.codigo]: { fonte: 'ia', texto: 'A previsão é de 999.999 unidades.' } } };
  const r = escolherTexto(p, explicacoes, prev);
  assert.equal(r.fonte, 'regras');
  assert.deepEqual(r.recusado, ['999.999']);
});

test('explicacoes.json passa na conferência com a previsão atual', () => {
  const prev = lerJson('data/previsao.json');
  const exp = lerJson('data/explicacoes.json');
  for (const p of prev.produtos) {
    const e = exp.produtos[p.codigo];
    assert.ok(e, `falta texto de ${p.codigo}`);
    assert.ok(validarTexto(e.texto, [p], prev).ok, `${p.codigo}: texto desatualizado, rode npm run explicar`);
  }
});

// ---------------------------------------------------------------------------
// Simulador
// ---------------------------------------------------------------------------
test('simulador: comprar mais aumenta a cobertura e adia a ruptura', () => {
  const p = { estoque_atual: 180, estoque_minimo: 100, lead_time_dias: 7, preco_custo: 15.4, preco_venda: 21.9, previsao_diaria: 16 };
  const nada = simularCompra(p, 0, 90, '2026-12-08');
  const sugestao = simularCompra(p, 1360, 90, '2026-12-08');
  assert.equal(nada.cobertura, 11);
  assert.equal(nada.dataRuptura, '2026-12-20');
  assert.equal(sugestao.cobertura, 96); // 1.540 / 16 = 96,25
  assert.ok(sugestao.dataRuptura > nada.dataRuptura);
  assert.equal(nada.unidadesFaltando, 90 * 16 - 180);
  assert.equal(sugestao.unidadesFaltando, 0);
  assert.equal(sugestao.investimento, 1360 * 15.4);
});

test('simulador: falta antes da compra chegar conta como perda e não consome estoque', () => {
  // Estoque cobre 2 dias, compra chega em 5: faltam 3 dias de venda
  const p = { estoque_atual: 20, estoque_minimo: 0, lead_time_dias: 5, preco_custo: 1, preco_venda: 2, previsao_diaria: 10 };
  const r = simularCompra(p, 1000, 30, '2026-12-08');
  assert.equal(r.diasSemEstoqueAteChegar, 3);
  assert.equal(r.unidadesFaltando, 30);
  assert.equal(r.sobraFimPrazo, 1000 - 250); // chega 1.000, vende 25 dias x 10
  assert.equal(r.margemPerdida, 30);
});
