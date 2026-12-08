#!/usr/bin/env node
// Gera data/explicacoes.json: um texto curto por produto e o resumo dos
// 5 produtos mais urgentes.
//
//   node scripts/gerar_explicacoes.js           -> textos escritos pelo Claude
//   node scripts/gerar_explicacoes.js --sem-ia  -> textos montados por regras (sem API)
//
// Regras deste script:
// - O Claude recebe só os números já calculados (data/previsao.json). Ele não calcula nada.
// - Todo texto devolvido passa por validarTexto(): se citar um número que não está
//   no cálculo, o texto é pedido de novo uma vez; se falhar de novo, fica o texto por regras.
// - Credenciais: `ant auth login` ou a variável ANTHROPIC_API_KEY (em .env, fora do Git).
//   Nada disso vai para o site: o site só lê o JSON gerado aqui.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { maisUrgentes } from '../assets/js/calc/modelo.js';
import {
  fatosDoProduto, textoPorRegras, resumoUrgentesPorRegras, validarTexto,
} from '../assets/js/texto/explicacao.js';
import { fmtInt, fmtMoeda, fmtPct, fmtCobertura, MOTIVOS } from '../assets/js/texto/formato.js';

const MODELO = 'claude-opus-5-5';
const SEM_IA = process.argv.includes('--sem-ia');
const SAIDA = 'data/explicacoes.json';

// Carrega .env simples (KEY=valor), se existir. O .env está no .gitignore.
if (existsSync('.env')) {
  for (const linha of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const previsao = JSON.parse(readFileSync('data/previsao.json', 'utf8'));
const urgentes = maisUrgentes(previsao);

const SISTEMA = `Você explica previsões de estoque de uma loja fictícia para um comprador, em português do Brasil, com frases simples.
Regras obrigatórias:
- Use SOMENTE os números que aparecem nos fatos recebidos, escritos exatamente como estão (mesma vírgula, mesmo ponto de milhar). Não faça contas, não arredonde, não converta, não crie porcentagens nem totais novos.
- Não invente vendas, preços, fornecedores, datas ou motivos. O motivo principal é o informado nos fatos.
- A previsão é uma estimativa: nunca prometa que não vai faltar e cite o erro do backtest.
- Sem títulos, listas, markdown ou emojis.`;

function pedidoProduto(p) {
  return `Fatos calculados do produto (JSON):
${JSON.stringify(fatosDoProduto(p), null, 2)}

Escreva de 3 a 5 frases curtas, em um único parágrafo, explicando: o motivo principal da previsão, a previsão de 90 dias, a cobertura do estoque atual, o que comprar (ou por que não comprar) e o quanto confiar, citando o erro do backtest.`;
}

function pedidoResumo() {
  const fatos = urgentes.map((p) => ({
    produto: p.nome,
    cobertura: fmtCobertura(p.cobertura_dias),
    motivo_principal: MOTIVOS[p.motivo],
    tendencia_90d: fmtPct(Math.abs(p.tendencia_90d_pct)),
    variacao_sazonal: fmtPct(Math.abs(p.variacao_sazonal_pct)),
    sugestao_de_compra: `${fmtInt(p.sugestao_compra)} unidades`,
    custo_da_sugestao: fmtMoeda(p.custo_sugestao),
  }));
  return `Estes são os ${urgentes.length} produtos mais urgentes, já em ordem de urgência (JSON):
${JSON.stringify(fatos, null, 2)}

Escreva exatamente ${urgentes.length} linhas, uma por produto e na mesma ordem, sem numeração. Cada linha: nome do produto, cobertura, motivo principal com o número correspondente e a sugestão de compra.`;
}

async function chamarClaude(cliente, pedido) {
  const resposta = await cliente.beta.messages.create({
    model: MODELO,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SISTEMA,
    messages: [{ role: 'user', content: pedido }],
  });
  if (resposta.stop_reason === 'refusal') throw new Error('o modelo recusou o pedido');
  return resposta.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

/** Pede o texto, confere os números e tenta mais uma vez se algum número não bater. */
async function textoConferido(cliente, pedido, produtosDoTexto, opcoes) {
  let texto = await chamarClaude(cliente, pedido);
  let v = validarTexto(texto, produtosDoTexto, previsao, opcoes);
  if (!v.ok) {
    const correcao = `${pedido}\n\nSua resposta anterior citou números que não estão nos fatos: ${v.invalidos.join(', ')}. Reescreva usando só os números dos fatos, exatamente como estão.`;
    texto = await chamarClaude(cliente, correcao);
    v = validarTexto(texto, produtosDoTexto, previsao, opcoes);
  }
  return { texto, v };
}

async function emParalelo(itens, limite, fn) {
  const resultados = new Array(itens.length);
  let proximo = 0;
  await Promise.all(
    Array.from({ length: limite }, async () => {
      while (proximo < itens.length) {
        const i = proximo++;
        resultados[i] = await fn(itens[i], i);
      }
    }),
  );
  return resultados;
}

const saida = {
  _aviso: 'DADOS FICTÍCIOS. Textos gerados por scripts/gerar_explicacoes.js a partir de data/previsao.json. Cada número foi conferido com o cálculo.',
  data_base: previsao.data_base,
  modelo: SEM_IA ? null : MODELO,
  produtos: {},
  resumo_urgentes: null,
};

if (SEM_IA) {
  for (const p of previsao.produtos) saida.produtos[p.codigo] = { fonte: 'regras', texto: textoPorRegras(p) };
  saida.resumo_urgentes = { fonte: 'regras', linhas: resumoUrgentesPorRegras(urgentes) };
} else {
  let Anthropic;
  try {
    ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
  } catch {
    console.error('Instale a dependência de desenvolvimento antes: npm install');
    process.exit(1);
  }
  const cliente = new Anthropic();
  let recusados = 0;

  await emParalelo(previsao.produtos, 4, async (p) => {
    try {
      const { texto, v } = await textoConferido(cliente, pedidoProduto(p), [p]);
      if (v.ok) saida.produtos[p.codigo] = { fonte: 'ia', texto };
      else {
        recusados++;
        saida.produtos[p.codigo] = { fonte: 'regras', texto: textoPorRegras(p), recusado: v.invalidos };
      }
      console.log(`${p.codigo} ${v.ok ? 'ok' : `recusado (${v.invalidos.join(', ')})`}`);
    } catch (erro) {
      recusados++;
      saida.produtos[p.codigo] = { fonte: 'regras', texto: textoPorRegras(p), erro: erro.message };
      console.log(`${p.codigo} erro: ${erro.message}`);
    }
  });

  try {
    const { texto, v } = await textoConferido(cliente, pedidoResumo(), urgentes, { incluirResumo: true });
    const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    saida.resumo_urgentes = v.ok && linhas.length === urgentes.length
      ? { fonte: 'ia', linhas }
      : { fonte: 'regras', linhas: resumoUrgentesPorRegras(urgentes), recusado: v.invalidos };
  } catch (erro) {
    saida.resumo_urgentes = { fonte: 'regras', linhas: resumoUrgentesPorRegras(urgentes), erro: erro.message };
  }
  console.log(`${previsao.produtos.length - recusados} de ${previsao.produtos.length} textos da IA aprovados na conferência.`);
}

// Ordem fixa por código, para o diff no Git ficar estável.
saida.produtos = Object.fromEntries(Object.entries(saida.produtos).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(SAIDA, JSON.stringify(saida, null, 2) + '\n');
console.log(`Gravado ${SAIDA}${SEM_IA ? ' (textos por regras)' : ''}.`);
