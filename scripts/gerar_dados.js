#!/usr/bin/env node
// Gera os dados FICTÍCIOS da Distribuidora Horizonte.
// Uso: node scripts/gerar_dados.js [--seed 20251209] [--saida data]
//
// A mesma seed gera sempre os mesmos arquivos, byte a byte.
// Cada efeito (tendência, sazonalidade, dia da semana, fim de mês, promoção,
// ruptura e ruído) está escrito separado abaixo, para poder ser revisado.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { somarDias, mesDe, diaDoMes, ultimoDiaDoMes, diaDaSemana } from '../assets/js/calc/datas.js';

// ---------------------------------------------------------------------------
// Parâmetros (explicados em scripts/README.md)
// ---------------------------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pares, v, i, a) => (v.startsWith('--') ? [...pares, [v.slice(2), a[i + 1]]] : pares), []),
);

export const PARAMETROS = {
  seed: Number(args.seed ?? 20251209),
  inicio: '2025-12-09',
  dias: 365, // 09/12/2025 a 08/12/2026
  promocoesPorMes: 2,
  duracaoPromocao: 7, // dias
  aumentoPromocao: 1.8, // venda x1,8 durante a promoção
  descontoPromocao: 0.10, // preço 10% menor na promoção
  quedaPosPromocao: 0.85, // 3 dias depois a venda fica em 85% (cliente estocou)
  diasPosPromocao: 3,
  rupturas: 4, // episódios de falta de estoque no passado (venda zero)
  duracaoRuptura: 5,
};

const SAIDA = args.saida ?? 'data';

// ---------------------------------------------------------------------------
// Gerador pseudoaleatório com seed (mulberry32): mesmo seed, mesma sequência.
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const aleatorio = mulberry32(PARAMETROS.seed);
const entre = (min, max) => min + (max - min) * aleatorio();
const inteiroEntre = (min, max) => Math.floor(entre(min, max + 1));
// Normal padrão (Box-Muller)
function normal() {
  const u = Math.max(aleatorio(), 1e-12);
  const v = aleatorio();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const r2 = (x) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------------------
// Catálogo fictício. Campos por produto:
// [código, nome, custo, venda, venda média/dia no início, tendência anual,
//  lead time (dias), dias de cobertura do estoque atual]
// A tendência anual é a variação da venda ao longo dos 12 meses (+0,30 = +30%).
// O último campo só serve para criar uma mistura de situações no estoque
// (falta, atenção, ok e excesso); o status real sai do cálculo de previsão.
// ---------------------------------------------------------------------------
const CATALOGO = {
  alimentos: [
    ['ALI-001', 'Arroz 5kg', 21.9, 29.9, 18, 0.05, 7, 40],
    ['ALI-002', 'Café 500g', 15.4, 21.9, 11, 0.45, 7, 11],
    ['ALI-003', 'Açúcar 1kg', 3.6, 5.2, 22, 0.0, 5, 25],
    ['ALI-004', 'Óleo de soja 900ml', 6.1, 8.5, 16, -0.1, 6, 60],
    ['ALI-005', 'Leite integral 1L', 4.2, 5.9, 35, 0.1, 3, 8],
    ['ALI-006', 'Feijão carioca 1kg', 6.8, 9.4, 14, 0.0, 7, 120],
    ['ALI-007', 'Macarrão espaguete 500g', 3.9, 5.6, 17, 0.15, 6, 35],
    ['ALI-008', 'Farinha de trigo 1kg', 4.4, 6.2, 9, -0.2, 8, 150],
    ['ALI-009', 'Molho de tomate 340g', 2.3, 3.5, 20, 0.2, 5, 18],
    ['ALI-010', 'Biscoito recheado 130g', 2.1, 3.3, 24, 0.3, 6, 28],
  ],
  limpeza: [
    ['LIM-001', 'Detergente 500ml', 1.9, 2.9, 26, 0.05, 6, 45],
    ['LIM-002', 'Sabão em pó 1kg', 11.2, 15.9, 10, 0.0, 9, 70],
    ['LIM-003', 'Água sanitária 1L', 2.6, 3.9, 15, 0.1, 5, 13],
    ['LIM-004', 'Amaciante 2L', 9.3, 13.5, 7, -0.15, 9, 110],
    ['LIM-005', 'Desinfetante 2L', 6.4, 9.2, 8, 0.25, 7, 20],
    ['LIM-006', 'Esponja de cozinha (3 un)', 2.8, 4.5, 12, 0.0, 10, 200],
    ['LIM-007', 'Papel higiênico 12 rolos', 14.5, 20.9, 13, 0.1, 8, 33],
    ['LIM-008', 'Sabão em barra (5 un)', 7.1, 10.4, 5, -0.25, 10, 140],
    ['LIM-009', 'Limpador multiuso 500ml', 3.7, 5.6, 9, 0.35, 6, 12],
    ['LIM-010', 'Saco de lixo 50L (10 un)', 5.2, 7.9, 11, 0.05, 7, 55],
  ],
  bebidas: [
    ['BEB-001', 'Refrigerante cola 2L', 6.3, 9.5, 30, 0.1, 4, 9],
    ['BEB-002', 'Água mineral 1,5L', 1.6, 2.8, 45, 0.2, 3, 6],
    ['BEB-003', 'Suco de uva 1L', 7.9, 11.9, 8, 0.15, 8, 40],
    ['BEB-004', 'Cerveja lata 350ml', 2.9, 4.5, 60, 0.05, 5, 14],
    ['BEB-005', 'Refrigerante guaraná 2L', 5.8, 8.9, 22, 0.0, 4, 24],
    ['BEB-006', 'Chá gelado 1,5L', 4.9, 7.5, 6, 0.4, 7, 30],
    ['BEB-007', 'Energético 250ml', 5.4, 8.9, 10, 0.3, 6, 10],
    ['BEB-008', 'Água de coco 1L', 6.6, 9.9, 7, 0.1, 8, 95],
    ['BEB-009', 'Achocolatado 200ml', 1.8, 2.9, 18, -0.1, 6, 50],
    ['BEB-010', 'Isotônico 500ml', 3.4, 5.4, 9, 0.2, 7, 170],
  ],
};

const FORNECEDORES = {
  alimentos: ['Fornecedor Alfa Alimentos', 'Fornecedor Beta Grãos'],
  limpeza: ['Fornecedor Gama Limpeza', 'Fornecedor Delta Higiene'],
  bebidas: ['Fornecedor Épsilon Bebidas', 'Fornecedor Zeta Distribuição'],
};

// ---------------------------------------------------------------------------
// Efeitos explícitos
// ---------------------------------------------------------------------------

// Sazonalidade mensal por categoria (1 = janeiro). Bebidas sobem no verão e
// nas festas; limpeza quase não varia; alimentos sobem um pouco no fim do ano.
export const SAZONALIDADE = {
  bebidas: [1.4, 1.3, 1.15, 1.0, 0.85, 0.75, 0.75, 0.8, 0.95, 1.05, 1.2, 1.4],
  limpeza: [1.0, 0.98, 1.0, 1.02, 1.0, 0.97, 0.98, 1.0, 1.02, 1.0, 1.0, 1.05],
  alimentos: [1.0, 0.95, 1.0, 1.0, 1.02, 1.0, 1.0, 0.98, 0.98, 1.0, 1.02, 1.12],
};

// Dia da semana (0 = domingo): sábado é o dia mais forte, domingo o mais fraco.
const DIA_DA_SEMANA = [0.6, 0.95, 0.95, 1.0, 1.05, 1.15, 1.3];

// Alimentos: pico nos últimos 5 dias do mês (dia de pagamento).
const PICO_FIM_DE_MES = { alimentos: 1.3, limpeza: 1.05, bebidas: 1.0 };
const DIAS_PICO_FIM_DE_MES = 5;

// Ruído: desvio da venda diária em torno do esperado.
const RUIDO = { alimentos: 0.18, limpeza: 0.12, bebidas: 0.22 };

// ---------------------------------------------------------------------------
// Montagem dos produtos
// ---------------------------------------------------------------------------
const produtos = [];
for (const [categoria, itens] of Object.entries(CATALOGO)) {
  itens.forEach(([codigo, nome, custo, venda, base, tendencia, leadTime, cobertura], i) => {
    produtos.push({
      codigo,
      nome,
      categoria,
      preco_custo: custo,
      preco_venda: venda,
      fornecedor: FORNECEDORES[categoria][i % 2],
      lead_time_dias: leadTime,
      _base: base,
      _tendencia: tendencia,
      _cobertura: cobertura,
    });
  });
}

// ---------------------------------------------------------------------------
// Eventos: promoções (2 por mês) e rupturas passadas
// ---------------------------------------------------------------------------
const eventos = [];
const fimHistorico = somarDias(PARAMETROS.inicio, PARAMETROS.dias - 1);

// Promoções: para cada mês do período, sorteia 2 produtos diferentes.
{
  let mesAtual = null;
  for (let d = 0; d < PARAMETROS.dias; d++) {
    const iso = somarDias(PARAMETROS.inicio, d);
    const chave = iso.slice(0, 7);
    if (chave === mesAtual) continue;
    mesAtual = chave;
    const escolhidos = new Set();
    while (escolhidos.size < PARAMETROS.promocoesPorMes) escolhidos.add(inteiroEntre(0, produtos.length - 1));
    for (const idx of escolhidos) {
      const inicio = somarDias(`${chave}-01`, inteiroEntre(2, 18));
      const fim = somarDias(inicio, PARAMETROS.duracaoPromocao - 1);
      if (inicio < PARAMETROS.inicio || fim > fimHistorico) continue;
      eventos.push({
        tipo: 'promocao',
        codigo: produtos[idx].codigo,
        inicio,
        fim,
        descricao: `Promoção com ${Math.round(PARAMETROS.descontoPromocao * 100)}% de desconto; venda simulada x${String(PARAMETROS.aumentoPromocao).replace('.', ',')}`,
      });
    }
  }
}

// Rupturas passadas: só nos 9 primeiros meses, para não cair no backtest.
for (let r = 0; r < PARAMETROS.rupturas; r++) {
  const idx = inteiroEntre(0, produtos.length - 1);
  const inicio = somarDias(PARAMETROS.inicio, inteiroEntre(20, 270));
  eventos.push({
    tipo: 'ruptura',
    codigo: produtos[idx].codigo,
    inicio,
    fim: somarDias(inicio, PARAMETROS.duracaoRuptura - 1),
    descricao: `Produto em falta por ${PARAMETROS.duracaoRuptura} dias; venda zero`,
  });
}
eventos.sort((a, b) => (a.inicio + a.codigo).localeCompare(b.inicio + b.codigo));

function eventoNoDia(codigo, iso, tipo) {
  return eventos.find((e) => e.codigo === codigo && e.tipo === tipo && iso >= e.inicio && iso <= e.fim);
}
function posPromocao(codigo, iso) {
  return eventos.some(
    (e) => e.codigo === codigo && e.tipo === 'promocao' && iso > e.fim && iso <= somarDias(e.fim, PARAMETROS.diasPosPromocao),
  );
}

// ---------------------------------------------------------------------------
// Vendas diárias
// venda esperada = base x tendência x sazonalidade x dia da semana x fim de mês x promoção
// venda = esperada x (1 + ruído), arredondada e nunca negativa
// ---------------------------------------------------------------------------
const vendas = [];
for (let d = 0; d < PARAMETROS.dias; d++) {
  const iso = somarDias(PARAMETROS.inicio, d);
  const mes = mesDe(iso);
  const fimDeMes = diaDoMes(iso) > ultimoDiaDoMes(iso) - DIAS_PICO_FIM_DE_MES;
  for (const p of produtos) {
    const fTendencia = 1 + p._tendencia * (d / PARAMETROS.dias);
    const fSazonal = SAZONALIDADE[p.categoria][mes - 1];
    const fSemana = DIA_DA_SEMANA[diaDaSemana(iso)];
    const fFimMes = fimDeMes ? PICO_FIM_DE_MES[p.categoria] : 1;
    const promo = eventoNoDia(p.codigo, iso, 'promocao');
    const fPromo = promo ? PARAMETROS.aumentoPromocao : posPromocao(p.codigo, iso) ? PARAMETROS.quedaPosPromocao : 1;
    const esperado = p._base * fTendencia * fSazonal * fSemana * fFimMes * fPromo;
    let quantidade = Math.max(0, Math.round(esperado * (1 + RUIDO[p.categoria] * normal())));

    let motivo = null;
    if (eventoNoDia(p.codigo, iso, 'ruptura')) {
      quantidade = 0;
      motivo = 'ruptura';
    } else if (promo) motivo = 'promocao';
    else if (fSazonal >= 1.15) motivo = 'sazonalidade';
    else if (fFimMes > 1.1) motivo = 'fim_de_mes';

    const preco = promo ? r2(p.preco_venda * (1 - PARAMETROS.descontoPromocao)) : p.preco_venda;
    vendas.push({ data: iso, codigo: p.codigo, quantidade, preco, motivo });
  }
}

// Estoque atual e mínimo: a partir da venda dos últimos 30 dias.
for (const p of produtos) {
  const ult30 = vendas.filter((v) => v.codigo === p.codigo).slice(-30);
  const media30 = ult30.reduce((s, v) => s + v.quantidade, 0) / 30;
  p.estoque_atual = Math.round((media30 * p._cobertura) / 10) * 10;
  p.estoque_minimo = Math.max(10, Math.round((media30 * 5) / 10) * 10); // ~5 dias de venda
}

// ---------------------------------------------------------------------------
// Gravação: um registro por linha, para o diff no Git ficar legível.
// ---------------------------------------------------------------------------
const AVISO = 'DADOS FICTÍCIOS gerados por scripts/gerar_dados.js. Nenhuma loja, cliente, produto ou fornecedor real.';

function jsonPorLinha(cabecalho, chave, lista) {
  const topo = JSON.stringify(cabecalho, null, 2).slice(0, -2);
  const linhas = lista.map((item) => '    ' + JSON.stringify(item)).join(',\n');
  return `${topo},\n  "${chave}": [\n${linhas}\n  ]\n}\n`;
}

const produtosSaida = produtos.map(({ _base, _tendencia, _cobertura, ...p }) => ({
  codigo: p.codigo,
  nome: p.nome,
  categoria: p.categoria,
  preco_custo: p.preco_custo,
  preco_venda: p.preco_venda,
  estoque_atual: p.estoque_atual,
  estoque_minimo: p.estoque_minimo,
  lead_time_dias: p.lead_time_dias,
  fornecedor: p.fornecedor,
}));

mkdirSync(SAIDA, { recursive: true });
writeFileSync(
  join(SAIDA, 'produtos.json'),
  jsonPorLinha(
    { _aviso: AVISO, loja: 'Distribuidora Horizonte (fictícia)', data_base: fimHistorico, seed: PARAMETROS.seed },
    'produtos',
    produtosSaida,
  ),
);
writeFileSync(
  join(SAIDA, 'vendas_simuladas.json'),
  jsonPorLinha(
    {
      _aviso: AVISO,
      seed: PARAMETROS.seed,
      periodo: { inicio: PARAMETROS.inicio, fim: fimHistorico },
      parametros: PARAMETROS,
      eventos,
    },
    'vendas',
    vendas,
  ),
);

console.log(`Gerados ${produtosSaida.length} produtos, ${vendas.length} vendas diárias e ${eventos.length} eventos em ${SAIDA}/ (seed ${PARAMETROS.seed}).`);
