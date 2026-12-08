import { montarLayout, carregarJson, esc, selo, mostrarErro, fonteDoTexto } from './comum.js';
import { fmtInt, fmtDec, fmtMoeda, fmtPct, fmtCobertura, CATEGORIAS, STATUS } from '../texto/formato.js';
import { escolherResumo } from '../texto/explicacao.js';
import { maisUrgentes } from '../calc/modelo.js';
import { formatarDataBr } from '../calc/datas.js';

montarLayout('index.html');
const raiz = document.querySelector('main');

const COLUNAS = [
  { chave: 'nome', rotulo: 'Produto', tipo: 'texto' },
  { chave: 'estoque_atual', rotulo: 'Estoque', n: true },
  { chave: 'media_90d', rotulo: 'Venda média/dia', n: true, titulo: 'Média dos últimos 90 dias' },
  { chave: 'previsao_diaria', rotulo: 'Previsão/dia', n: true, titulo: 'Média diária prevista para os próximos 90 dias' },
  { chave: 'cobertura_dias', rotulo: 'Cobertura', n: true },
  { chave: 'status', rotulo: 'Status', tipo: 'status' },
  { chave: 'sugestao_compra', rotulo: 'Compra 90 dias', n: true },
  { chave: 'custo_sugestao', rotulo: 'Custo da compra', n: true },
  { chave: 'mape', rotulo: 'Erro backtest', n: true, titulo: 'MAPE dos últimos 30 dias' },
];
const ORDEM_STATUS = { ruptura: 0, atencao: 1, ok: 2, excesso: 3 };

const estado = { categoria: '', status: '', busca: '', ordem: 'cobertura_dias', sentido: 1 };

try {
  const [previsao, explicacoes] = await Promise.all([carregarJson('previsao.json'), carregarJson('explicacoes.json').catch(() => null)]);
  desenhar(previsao, explicacoes);
} catch (erro) {
  mostrarErro(raiz, erro);
}

function desenhar(previsao, explicacoes) {
  const r = previsao.resumo;
  const urgentes = maisUrgentes(previsao);
  const resumo = escolherResumo(urgentes, explicacoes, previsao);

  raiz.innerHTML = `
    <div class="cabecalho">
      <div>
        <h1>Distribuidora Horizonte</h1>
        <p class="muted">Estoque em ${formatarDataBr(previsao.data_base)} e previsão de ${formatarDataBr(previsao.horizonte.inicio)} a ${formatarDataBr(previsao.horizonte.fim)} para os ${r.produtos} produtos.</p>
      </div>
      <a class="botao" href="sobre.html">Como a previsão é calculada</a>
    </div>

    <section class="cartoes" aria-label="Resumo">
      <div class="cartao destaque-ruptura">
        <div class="rotulo">Risco de ruptura</div>
        <div class="valor">${fmtInt(r.risco_ruptura_15d)}</div>
        <div class="nota">produtos com cobertura de até 15 dias</div>
      </div>
      <div class="cartao destaque-excesso">
        <div class="rotulo">Excesso de estoque</div>
        <div class="valor">${fmtInt(r.excesso_90d)}</div>
        <div class="nota">produtos com mais de 90 dias de cobertura</div>
      </div>
      <div class="cartao">
        <div class="rotulo">Valor parado em excesso</div>
        <div class="valor">${fmtMoeda(r.valor_parado_excesso)}</div>
        <div class="nota">estoque dos itens em excesso, a preço de custo</div>
      </div>
      <div class="cartao">
        <div class="rotulo">Erro médio do backtest</div>
        <div class="valor">${fmtPct(r.mape_medio)}</div>
        <div class="nota">MAPE médio nos últimos 30 dias (acurácia de ${fmtPct(100 - r.mape_medio)})</div>
      </div>
    </section>

    <section class="secao">
      <h2>Os ${urgentes.length} produtos mais urgentes</h2>
      <div class="painel explicacao">
        <ol>${resumo.linhas.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>
        ${fonteDoTexto(resumo)}
      </div>
    </section>

    <section class="secao">
      <h2>Todos os produtos</h2>
      <div class="filtros" role="search">
        <label class="sr-only" for="busca">Buscar produto</label>
        <input id="busca" type="search" placeholder="Buscar por nome" autocomplete="off">
        <label class="sr-only" for="f-categoria">Categoria</label>
        <select id="f-categoria">
          <option value="">Todas as categorias</option>
          ${Object.entries(CATEGORIAS).map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}
        </select>
        <label class="sr-only" for="f-status">Status</label>
        <select id="f-status">
          <option value="">Todos os status</option>
          ${Object.entries(STATUS).map(([v, s]) => `<option value="${v}">${s.rotulo} (${s.descricao})</option>`).join('')}
        </select>
        <span id="contagem" class="muted small" aria-live="polite"></span>
      </div>
      <div class="tabela-wrap">
        <table>
          <caption class="sr-only">Produtos, ordenados por dias de cobertura</caption>
          <thead><tr>${COLUNAS.map((c) => `<th scope="col" class="${c.n ? 'n' : ''}" data-chave="${c.chave}"${c.titulo ? ` title="${c.titulo}"` : ''}><button type="button">${c.rotulo}</button></th>`).join('')}</tr></thead>
          <tbody id="linhas"></tbody>
        </table>
      </div>
      <p class="muted small" style="margin-top:12px">Sugestão de compra = previsão de 90 dias + estoque mínimo − estoque atual, arredondada para cima em múltiplos de 10. Clique em um produto para ver o gráfico e a explicação.</p>
    </section>`;

  const linhas = raiz.querySelector('#linhas');
  const contagem = raiz.querySelector('#contagem');

  const valorOrdem = (p, chave) => {
    if (chave === 'cobertura_dias') return p.cobertura_dias ?? Infinity;
    if (chave === 'status') return ORDEM_STATUS[p.status];
    if (chave === 'mape') return p.backtest.mape ?? Infinity;
    return p[chave];
  };

  function atualizar() {
    const termo = estado.busca.trim().toLocaleLowerCase('pt-BR');
    const lista = previsao.produtos
      .filter((p) => (!estado.categoria || p.categoria === estado.categoria) && (!estado.status || p.status === estado.status))
      .filter((p) => !termo || p.nome.toLocaleLowerCase('pt-BR').includes(termo))
      .sort((a, b) => {
        const va = valorOrdem(a, estado.ordem);
        const vb = valorOrdem(b, estado.ordem);
        const c = typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : va - vb;
        return c * estado.sentido || a.codigo.localeCompare(b.codigo);
      });

    linhas.innerHTML = lista.length
      ? lista.map((p) => `<tr>
          <td><a class="produto" href="produto.html?p=${p.codigo}">${esc(p.nome)}</a><span class="sub">${p.codigo} · ${CATEGORIAS[p.categoria]}</span></td>
          <td class="n num">${fmtInt(p.estoque_atual)}</td>
          <td class="n num">${fmtDec(p.media_90d)}</td>
          <td class="n num">${fmtDec(p.previsao_diaria)}</td>
          <td class="n num">${fmtCobertura(p.cobertura_dias)}</td>
          <td>${selo(p.status)}</td>
          <td class="n num">${p.sugestao_compra ? fmtInt(p.sugestao_compra) : '—'}</td>
          <td class="n num">${p.sugestao_compra ? fmtMoeda(p.custo_sugestao) : '—'}</td>
          <td class="n num">${p.backtest.mape === null ? '—' : fmtPct(p.backtest.mape)}</td>
        </tr>`).join('')
      : `<tr><td colspan="${COLUNAS.length}" class="vazio">Nenhum produto com esses filtros.</td></tr>`;
    contagem.textContent = `${lista.length} de ${previsao.produtos.length} produtos`;

    raiz.querySelectorAll('th').forEach((th) => {
      th.setAttribute('aria-sort', th.dataset.chave === estado.ordem ? (estado.sentido > 0 ? 'ascending' : 'descending') : 'none');
    });
  }

  raiz.querySelector('#busca').addEventListener('input', (e) => { estado.busca = e.target.value; atualizar(); });
  raiz.querySelector('#f-categoria').addEventListener('change', (e) => { estado.categoria = e.target.value; atualizar(); });
  raiz.querySelector('#f-status').addEventListener('change', (e) => { estado.status = e.target.value; atualizar(); });
  raiz.querySelectorAll('th button').forEach((b) => b.addEventListener('click', () => {
    const chave = b.parentElement.dataset.chave;
    estado.sentido = estado.ordem === chave ? -estado.sentido : 1;
    estado.ordem = chave;
    atualizar();
  }));

  atualizar();
}
