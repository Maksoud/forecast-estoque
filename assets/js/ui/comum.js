// Partes comuns das telas: topo, rodapé, carregamento dos JSON e utilitários de HTML.
// Nenhuma conta de previsão acontece aqui.

import { STATUS } from '../texto/formato.js';

export const REPOSITORIO = 'https://github.com/Maksoud/forecast-estoque';

const PAGINAS = [
  ['index.html', 'Dashboard'],
  ['produto.html', 'Produto'],
  ['simulador.html', 'Simulador'],
  ['sobre.html', 'Sobre e dados'],
];

const LOGO = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M3 20h18"/><path d="M5 16l4-5 4 3 6-8"/><path d="M15 6h4v4" stroke-dasharray="2 2"/></svg>`;

export function montarLayout(paginaAtual) {
  const topo = document.createElement('header');
  topo.className = 'topbar';
  topo.innerHTML = `<div class="topbar-inner">
    <a class="logo" href="index.html">${LOGO}<b>Forecast</b><span>de Estoque</span><em class="selo">DEMO</em></a>
    <nav class="nav" aria-label="Telas">
      ${PAGINAS.map(([href, nome]) => `<a href="${href}"${href === paginaAtual ? ' aria-current="page"' : ''}>${nome}</a>`).join('')}
    </nav></div>`;
  const aviso = document.createElement('div');
  aviso.className = 'aviso';
  aviso.textContent = 'Distribuidora Horizonte é uma loja fictícia. Todos os dados são simulados e a previsão é uma estimativa, não uma garantia.';
  document.body.prepend(topo, aviso);

  const rodape = document.createElement('footer');
  rodape.innerHTML = `Projeto aberto de portfólio, sem relação com nenhuma loja real.
    Código, gerador de dados e método: <a href="${REPOSITORIO}" target="_blank" rel="noopener">github.com/Maksoud/forecast-estoque</a>
    · <a href="https://maksoud.dev" target="_blank" rel="noopener">maksoud.dev</a>`;
  document.body.append(rodape);
}

const cache = {};
export function carregarJson(nome) {
  cache[nome] ??= fetch(`data/${nome}`).then((r) => {
    if (!r.ok) throw new Error(`Não foi possível carregar data/${nome} (${r.status})`);
    return r.json();
  });
  return cache[nome];
}

/** Escapa texto antes de colocar em HTML. */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function selo(status) {
  const s = STATUS[status];
  return `<span class="status status-${status}" title="${esc(s.descricao)}">${esc(s.rotulo)}</span>`;
}

export function parametro(nome) {
  return new URLSearchParams(location.search).get(nome);
}

export function mostrarErro(alvo, erro) {
  alvo.innerHTML = `<div class="painel"><p><strong>Não foi possível abrir os dados.</strong></p>
    <p class="muted">${esc(erro.message)}. Se abriu o arquivo direto do disco, rode <code>npm run servir</code> e acesse pelo endereço indicado.</p></div>`;
  console.error(erro);
}

/** Bloco "quem escreveu este texto", mostrado abaixo de cada explicação. */
export function fonteDoTexto(escolha) {
  if (escolha.fonte === 'ia') {
    return `<div class="fonte-texto"><span class="tag">Texto escrito por IA (${esc(escolha.modelo)})</span>
      <span>Cada número do texto foi conferido com o cálculo antes de aparecer aqui.</span></div>`;
  }
  const recusa = escolha.recusado?.length
    ? ` O texto da IA foi recusado porque citou números que não estão no cálculo: ${esc(escolha.recusado.join(', '))}.`
    : '';
  return `<div class="fonte-texto"><span class="tag">Texto montado por regras</span>
    <span>Frases fixas preenchidas com os números do cálculo.${recusa}</span></div>`;
}
