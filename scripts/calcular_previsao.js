#!/usr/bin/env node
// Lê data/produtos.json e data/vendas_simuladas.json, roda o método de
// previsão e o backtest e grava data/previsao.json.
// Uso: node scripts/calcular_previsao.js [--dados data]

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { calcularTudo } from '../assets/js/calc/modelo.js';

const i = process.argv.indexOf('--dados');
const DADOS = i > 0 ? process.argv[i + 1] : 'data';

const { produtos, data_base: dataBase } = JSON.parse(readFileSync(join(DADOS, 'produtos.json'), 'utf8'));
const { vendas, eventos } = JSON.parse(readFileSync(join(DADOS, 'vendas_simuladas.json'), 'utf8'));

const resultado = calcularTudo({ produtos, vendas, eventos, dataBase });
const saida = {
  _aviso: 'DADOS FICTÍCIOS. Previsão calculada por scripts/calcular_previsao.js com o método de assets/js/calc/previsao.js. É uma estimativa, não uma garantia.',
  ...resultado,
};

writeFileSync(join(DADOS, 'previsao.json'), JSON.stringify(saida, null, 1) + '\n');

const r = resultado.resumo;
console.log(
  `Previsão gravada em ${DADOS}/previsao.json: ${r.risco_ruptura_15d} em ruptura, ${r.atencao_16a30d} em atenção, ` +
    `${r.ok_31a90d} ok, ${r.excesso_90d} em excesso; MAPE médio ${r.mape_medio}%.`,
);
