import { montarLayout, carregarJson, esc, selo, parametro, mostrarErro, fonteDoTexto } from './comum.js';
import { fmtInt, fmtDec, fmtMoeda, fmtPct, fmtFator, fmtCobertura, CATEGORIAS, MOTIVOS, EVENTOS, STATUS } from '../texto/formato.js';
import { escolherTexto } from '../texto/explicacao.js';
import { formatarDataBr } from '../calc/datas.js';

montarLayout('produto.html');
const raiz = document.querySelector('main');
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
let grafico = null;

try {
  const [previsao, vendas, explicacoes] = await Promise.all([
    carregarJson('previsao.json'),
    carregarJson('vendas_simuladas.json'),
    carregarJson('explicacoes.json').catch(() => null),
  ]);
  const codigo = parametro('p') ?? previsao.produtos[0].codigo;
  const p = previsao.produtos.find((x) => x.codigo === codigo) ?? previsao.produtos[0];
  desenhar(p, previsao, vendas, explicacoes);
} catch (erro) {
  mostrarErro(raiz, erro);
}

function cartao(rotulo, valor, nota = '') {
  return `<div class="cartao"><div class="rotulo">${rotulo}</div><div class="valor">${valor}</div>${nota ? `<div class="nota">${nota}</div>` : ''}</div>`;
}

function desenhar(p, previsao, vendas, explicacoes) {
  const historico = vendas.vendas.filter((v) => v.codigo === p.codigo);
  const escolha = escolherTexto(p, explicacoes, previsao);
  const bt = p.backtest;
  const fatores = previsao.fatores_sazonais[p.categoria];

  document.title = `${p.nome} · Forecast de Estoque`;
  raiz.innerHTML = `
    <div class="cabecalho">
      <div>
        <label class="sr-only" for="trocar">Trocar de produto</label>
        <select id="trocar">${previsao.produtos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
          .map((x) => `<option value="${x.codigo}"${x.codigo === p.codigo ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
        <h1 style="margin-top:12px">${esc(p.nome)} ${selo(p.status)}</h1>
        <p class="muted">${p.codigo} · ${CATEGORIAS[p.categoria]} · ${esc(p.fornecedor)} (fictício) · lead time de ${fmtInt(p.lead_time_dias)} dias · estoque mínimo de ${fmtInt(p.estoque_minimo)} unidades</p>
      </div>
      <a class="botao primario" href="simulador.html?p=${p.codigo}">Simular compra</a>
    </div>

    <section class="cartoes" aria-label="Indicadores">
      ${cartao('Estoque atual', fmtInt(p.estoque_atual), `vale ${fmtMoeda(p.valor_estoque)} a custo`)}
      ${cartao('Previsão diária', fmtDec(p.previsao_diaria), `${fmtInt(p.previsao_90d)} unidades em 90 dias`)}
      ${cartao('Cobertura', fmtCobertura(p.cobertura_dias), STATUS[p.status].descricao)}
      ${cartao('Ponto de pedido', fmtInt(p.ponto_pedido), p.abaixo_ponto_pedido ? 'estoque já está abaixo' : 'estoque acima do ponto')}
      ${cartao('Sugestão de compra', fmtInt(p.sugestao_compra), 'para os próximos 90 dias')}
      ${cartao('Custo da sugestão', fmtMoeda(p.custo_sugestao), 'a preço de custo')}
      ${cartao('Erro do backtest', bt.mape === null ? '—' : fmtPct(bt.mape), 'MAPE nos últimos 30 dias')}
    </section>

    <section class="secao">
      <h2>Explicação</h2>
      <div class="painel explicacao">
        <p>${esc(escolha.texto)}</p>
        ${fonteDoTexto(escolha)}
      </div>
    </section>

    <section class="secao">
      <h2>Histórico de 12 meses e previsão de 90 dias</h2>
      <div class="painel">
        <div class="legenda" aria-hidden="true">
          <span><i style="background:var(--chart-historico)"></i>Venda diária (histórico)</span>
          <span><i style="background:var(--chart-previsao)"></i>Previsão diária</span>
          <span><i class="faixa"></i>Faixa de incerteza (80%)</span>
        </div>
        <div class="grafico"><canvas id="grafico" role="img" aria-label="Venda diária de ${esc(p.nome)} nos últimos 12 meses e previsão para os próximos 90 dias"></canvas></div>
        <details style="margin-top:16px">
          <summary class="muted">Ver os dados do gráfico em tabela, por mês</summary>
          <div class="tabela-wrap" style="margin-top:12px">${tabelaMensal(historico, p.serie_prevista)}</div>
        </details>
      </div>
    </section>

    <section class="secao grade-2">
      <div>
        <h2 style="margin-bottom:12px">Backtest: o método previu os últimos 30 dias sem vê-los</h2>
        <div class="painel">
          <p>Nos últimos 30 dias, este método errou em média ${bt.mape === null ? '—' : fmtPct(bt.mape)} para este produto.</p>
          <div class="tabela-wrap">
            <table>
              <thead><tr><th>Período</th><th class="n">Previsto</th><th class="n">Vendido</th><th class="n">Erro</th></tr></thead>
              <tbody>
                ${bt.blocos.map((b) => `<tr><td class="num">${formatarDataBr(b.inicio)} a ${formatarDataBr(b.fim)}</td><td class="n num">${fmtInt(b.previsto)}</td><td class="n num">${fmtInt(b.realizado)}</td><td class="n num">${b.erro === null ? '—' : fmtPct(Math.round(b.erro * 10) / 10)}</td></tr>`).join('')}
                <tr><td><strong>30 dias</strong></td><td class="n num">${fmtInt(bt.previsto30)}</td><td class="n num">${fmtInt(bt.realizado30)}</td><td class="n num">${bt.erroTotal30 === null ? '—' : fmtPct(bt.erroTotal30)}</td></tr>
              </tbody>
            </table>
          </div>
          <p class="muted small" style="margin-top:12px">Erro = |previsto − vendido| ÷ vendido. O MAPE é a média do erro dos 3 blocos de 10 dias.</p>
        </div>
      </div>
      <div>
        <h2 style="margin-bottom:12px">Eventos simulados</h2>
        <div class="painel">
          ${p.eventos.length ? `<ul class="eventos">${p.eventos.map((e) => `<li><span class="quando">${formatarDataBr(e.inicio)} a ${formatarDataBr(e.fim)}</span><span><strong>${EVENTOS[e.tipo]}</strong><br><span class="muted small">${esc(e.descricao)}</span></span></li>`).join('')}</ul>`
            : '<p class="muted">Nenhuma promoção ou ruptura simulada para este produto.</p>'}
          <p class="muted small" style="margin-top:12px">Dias de promoção e ruptura ficam fora do cálculo de nível e tendência${p.dias_atipicos_janela ? ` (${fmtInt(p.dias_atipicos_janela)} dias nos últimos 90)` : ''}. A sazonalidade da categoria (${CATEGORIAS[p.categoria].toLowerCase()}) está nos fatores ao lado.</p>
        </div>
      </div>
    </section>

    <section class="secao grade-2">
      <div>
        <h2 style="margin-bottom:12px">Como o número foi calculado</h2>
        <div class="painel">
          <dl class="lista-def">
            <dt>Venda média, últimos 90 dias</dt><dd>${fmtDec(p.media_90d)}/dia</dd>
            <dt>Venda média, últimos 30 dias</dt><dd>${fmtDec(p.media_30d)}/dia</dd>
            <dt>Venda média, 12 meses</dt><dd>${fmtDec(p.media_12m)}/dia</dd>
            <dt>Nível sem sazonalidade (90 dias)</dt><dd>${fmtDec(p.nivel_dessazonalizado)}/dia</dd>
            <dt>Tendência em 90 dias (regressão linear)</dt><dd>${p.tendencia_90d_pct > 0 ? '+' : ''}${fmtPct(p.tendencia_90d_pct)}</dd>
            <dt>Fator sazonal médio, últimos 90 dias</dt><dd>${fmtFator(p.fator_sazonal_janela)}</dd>
            <dt>Fator sazonal médio, próximos 90 dias</dt><dd>${fmtFator(p.fator_sazonal_horizonte)}</dd>
            <dt>Teto da previsão (2 × média de 12 meses)</dt><dd>${fmtDec(p.media_12m * 2)}/dia${p.limitada_pelo_teto ? ' · aplicado' : ''}</dd>
            <dt>Previsão diária (média dos 90 dias)</dt><dd>${fmtDec(p.previsao_diaria)}/dia</dd>
            <dt>Previsão de 90 dias e faixa de 80%</dt><dd>${fmtInt(p.previsao_90d)} (${fmtInt(p.previsao_90d_min)} a ${fmtInt(p.previsao_90d_max)})</dd>
            <dt>Ponto de pedido</dt><dd>${fmtDec(p.previsao_diaria)} × ${fmtInt(p.lead_time_dias)} + ${fmtInt(p.estoque_minimo)} = ${fmtInt(p.ponto_pedido)}</dd>
            <dt>Sugestão de compra</dt><dd>${fmtInt(p.previsao_90d)} + ${fmtInt(p.estoque_minimo)} − ${fmtInt(p.estoque_atual)} → ${fmtInt(p.sugestao_compra)}</dd>
            <dt>Motivo principal</dt><dd>${MOTIVOS[p.motivo]}</dd>
          </dl>
        </div>
      </div>
      <div>
        <h2 style="margin-bottom:12px">Fatores sazonais: ${CATEGORIAS[p.categoria]}</h2>
        <div class="painel">
          <dl class="lista-def">${fatores.map((f, i) => `<dt>${MESES[i]}</dt><dd>${fmtFator(f)}</dd>`).join('')}</dl>
          <p class="muted small" style="margin-top:12px">Venda média por dia no mês ÷ venda média por dia nos 12 meses, somando os produtos da categoria.</p>
        </div>
      </div>
    </section>`;

  raiz.querySelector('#trocar').addEventListener('change', (e) => { location.search = `?p=${e.target.value}`; });
  desenharGrafico(historico, p.serie_prevista);
}

function tabelaMensal(historico, prevista) {
  const meses = new Map();
  for (const v of historico) {
    const m = (meses.get(v.data.slice(0, 7)) ?? { vendido: 0, previsto: 0, dias: 0 });
    m.vendido += v.quantidade; m.dias++;
    meses.set(v.data.slice(0, 7), m);
  }
  for (const d of prevista) {
    const m = (meses.get(d.data.slice(0, 7)) ?? { vendido: 0, previsto: 0, dias: 0 });
    m.previsto += d.previsto; m.diasPrev = (m.diasPrev ?? 0) + 1;
    meses.set(d.data.slice(0, 7), m);
  }
  const linhas = [...meses.entries()].map(([chave, m]) => {
    const [a, mm] = chave.split('-');
    return `<tr><td>${MESES[Number(mm) - 1]}/${a}</td>
      <td class="n num">${m.dias ? `${fmtInt(m.vendido)} <span class="muted">(${m.dias} dias)</span>` : '—'}</td>
      <td class="n num">${m.diasPrev ? `${fmtInt(Math.round(m.previsto))} <span class="muted">(${m.diasPrev} dias)</span>` : '—'}</td></tr>`;
  });
  return `<table><thead><tr><th>Mês</th><th class="n">Vendido</th><th class="n">Previsto</th></tr></thead><tbody>${linhas.join('')}</tbody></table>`;
}

function cor(nome) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
}

function desenharGrafico(historico, prevista) {
  if (!window.Chart) {
    raiz.querySelector('.grafico').innerHTML = '<p class="muted">Não foi possível carregar a biblioteca do gráfico. Os dados estão na tabela abaixo.</p>';
    return;
  }
  const rotulos = [...historico.map((v) => v.data), ...prevista.map((d) => d.data)];
  const n = historico.length;
  const vazio = (k) => Array(k).fill(null);
  // A linha de previsão começa no último dia real, para as duas linhas se encontrarem.
  const ultimo = historico[n - 1].quantidade;

  const dados = {
    labels: rotulos,
    datasets: [
      {
        label: 'Faixa mínima', data: [...vazio(n), ...prevista.map((d) => d.minimo)],
        borderWidth: 0, pointRadius: 0, fill: false,
      },
      {
        label: 'Faixa de incerteza (80%)', data: [...vazio(n), ...prevista.map((d) => d.maximo)],
        borderWidth: 0, pointRadius: 0, backgroundColor: cor('--chart-faixa'), fill: '-1',
      },
      {
        label: 'Venda diária', data: [...historico.map((v) => v.quantidade), ...vazio(prevista.length)],
        borderColor: cor('--chart-historico'), borderWidth: 1.5, pointRadius: 0, tension: 0,
      },
      {
        label: 'Previsão diária', data: [...vazio(n - 1), ultimo, ...prevista.map((d) => d.previsto)],
        borderColor: cor('--chart-previsao'), borderWidth: 2, pointRadius: 0, tension: 0,
      },
    ],
  };

  const eixo = cor('--chart-eixo');
  const grade = cor('--chart-grade');
  grafico?.destroy();
  grafico = new window.Chart(document.getElementById('grafico'), {
    type: 'line',
    data: dados,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0B0F17', borderColor: grade, borderWidth: 1, padding: 10,
          titleColor: '#E6EAF2', bodyColor: '#E6EAF2',
          filter: (item) => item.raw !== null && item.datasetIndex !== 0 && !(item.datasetIndex === 3 && item.dataIndex === n - 1),
          callbacks: {
            title: (itens) => formatarDataBr(itens[0].label),
            label: (item) => {
              if (item.datasetIndex === 1) {
                const min = dados.datasets[0].data[item.dataIndex];
                return ` Faixa de 80%: ${fmtDec(min)} a ${fmtDec(item.raw)}`;
              }
              return ` ${item.dataset.label}: ${fmtDec(item.raw)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: grade },
          ticks: {
            color: eixo, autoSkip: false, maxRotation: 0,
            callback: (_, i) => {
              const d = rotulos[i];
              return d.endsWith('-01') ? `${MESES[Number(d.slice(5, 7)) - 1]}${d.slice(5, 7) === '01' ? `/${d.slice(2, 4)}` : ''}` : null;
            },
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: grade },
          border: { display: false },
          ticks: { color: eixo, callback: (v) => fmtInt(v) },
          title: { display: true, text: 'unidades por dia', color: eixo },
        },
      },
    },
  });
}
