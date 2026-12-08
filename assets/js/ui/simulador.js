import { montarLayout, carregarJson, esc, selo, parametro, mostrarErro } from './comum.js';
import { fmtInt, fmtDec, fmtMoeda, fmtCobertura } from '../texto/formato.js';
import { simularCompra } from '../calc/simulador.js';
import { arredondarParaCima } from '../calc/previsao.js';
import { formatarDataBr } from '../calc/datas.js';

montarLayout('simulador.html');
const raiz = document.querySelector('main');

try {
  const previsao = await carregarJson('previsao.json');
  const codigo = parametro('p') ?? previsao.produtos[0].codigo;
  const p = previsao.produtos.find((x) => x.codigo === codigo) ?? previsao.produtos[0];
  desenhar(p, previsao);
} catch (erro) {
  mostrarErro(raiz, erro);
}

function desenhar(p, previsao) {
  const metade = arredondarParaCima(p.sugestao_compra / 2, 10);
  const estado = { quantidade: p.sugestao_compra, prazo: 90 };

  raiz.innerHTML = `
    <div class="cabecalho">
      <div>
        <h1>Simulador de compra</h1>
        <p class="muted">Mude a quantidade e o prazo para ver o efeito na hora. Nada é salvo: é só cálculo na tela.</p>
      </div>
      <a class="botao" href="produto.html?p=${p.codigo}">Ver detalhe do produto</a>
    </div>

    <div class="painel">
      <div class="controles-sim">
        <label>Produto
          <select id="produto">${previsao.produtos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .map((x) => `<option value="${x.codigo}"${x.codigo === p.codigo ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
        </label>
        <label>Quantidade a comprar
          <input id="quantidade" type="number" min="0" step="10" value="${estado.quantidade}" inputmode="numeric">
        </label>
        <div>
          <span class="muted small" id="rotulo-prazo" style="display:block;margin-bottom:6px">Prazo analisado</span>
          <div class="segmentado" role="group" aria-labelledby="rotulo-prazo">
            ${[30, 60, 90].map((d) => `<button type="button" data-prazo="${d}" aria-pressed="${d === estado.prazo}">${d} dias</button>`).join('')}
          </div>
        </div>
      </div>
      <p class="muted small" style="margin:16px 0 0">
        ${selo(p.status)} Estoque atual de <span class="num">${fmtInt(p.estoque_atual)}</span>,
        previsão de <span class="num">${fmtDec(p.previsao_diaria)}</span> por dia,
        cobertura de ${fmtCobertura(p.cobertura_dias)}, lead time de <span class="num">${fmtInt(p.lead_time_dias)}</span> dias,
        custo de <span class="num">${fmtMoeda(p.preco_custo)}</span> e venda a <span class="num">${fmtMoeda(p.preco_venda)}</span> por unidade.
      </p>
    </div>

    <section class="secao">
      <h2>Cenários lado a lado</h2>
      <div class="cenarios" id="cenarios" aria-live="polite"></div>
    </section>

    <section class="secao painel">
      <h2 style="margin-bottom:12px">Como ler</h2>
      <ul class="muted" style="margin:0;padding-left:20px">
        <li><strong>Nova cobertura</strong> = (estoque atual + compra) ÷ previsão diária, em dias inteiros.</li>
        <li><strong>Data estimada de ruptura</strong> = data-base (${formatarDataBr(previsao.data_base)}) + nova cobertura + 1 dia.</li>
        <li>A compra chega depois do lead time. Se o estoque atual acabar antes, a venda desses dias é perdida, mesmo comprando hoje.</li>
        <li><strong>Capital parado</strong> = unidades que sobram no fim do prazo × preço de custo.</li>
        <li><strong>Custo de faltar</strong> = unidades sem estoque no prazo × margem por unidade (venda − custo).</li>
      </ul>
    </section>`;

  const alvo = raiz.querySelector('#cenarios');

  function cenario(titulo, subtitulo, quantidade, classe = '') {
    const s = simularCompra(p, quantidade, estado.prazo, previsao.data_base);
    const linhas = [
      ['Investimento', fmtMoeda(s.investimento)],
      ['Nova cobertura', fmtCobertura(s.cobertura)],
      ['Data estimada de ruptura', s.dataRuptura ? formatarDataBr(s.dataRuptura) : '—'],
      [`Sobra no fim de ${estado.prazo} dias`, `${fmtInt(s.sobraFimPrazo)} un.`],
      ['Capital parado', fmtMoeda(s.capitalParado)],
      ['Unidades em falta no prazo', `${fmtInt(s.unidadesFaltando)} un.`],
      ['Custo de faltar (margem perdida)', fmtMoeda(s.margemPerdida)],
    ];
    let alerta = '';
    if (s.diasSemEstoqueAteChegar > 0) {
      alerta = `<div class="alerta ruim">O estoque atual acaba antes da compra chegar: cerca de ${fmtInt(s.diasSemEstoqueAteChegar)} dias sem produto.</div>`;
    } else if (s.unidadesFaltando > 0) {
      alerta = `<div class="alerta ruim">Falta produto antes do fim do prazo de ${estado.prazo} dias.</div>`;
    } else {
      alerta = `<div class="alerta bom">Sem falta prevista em ${estado.prazo} dias.</div>`;
    }
    return `<div class="painel cenario ${classe}">
      <h3>${titulo}</h3><p class="muted small">${subtitulo}</p>
      <div class="qtd">${fmtInt(s.quantidade)} un.</div>
      <dl class="lista-def">${linhas.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      ${alerta}
    </div>`;
  }

  function atualizar() {
    alvo.innerHTML =
      cenario('Sua quantidade', 'o valor digitado acima', estado.quantidade, 'seu') +
      cenario('Comprar a sugestão', 'sugestão de compra para 90 dias', p.sugestao_compra) +
      cenario('Comprar metade', 'metade da sugestão, em múltiplos de 10', metade);
    raiz.querySelectorAll('[data-prazo]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.prazo) === estado.prazo)));
  }

  raiz.querySelector('#quantidade').addEventListener('input', (e) => {
    estado.quantidade = Math.max(0, Math.round(Number(e.target.value) || 0));
    atualizar();
  });
  raiz.querySelectorAll('[data-prazo]').forEach((b) => b.addEventListener('click', () => { estado.prazo = Number(b.dataset.prazo); atualizar(); }));
  raiz.querySelector('#produto').addEventListener('change', (e) => { location.search = `?p=${e.target.value}`; });
  atualizar();
}
