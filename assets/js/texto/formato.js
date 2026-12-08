// Formatação única de números para a tela e para os textos.
// Se a tela e o texto usam a mesma função, o número aparece igual nos dois.

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const umaCasa = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const fmtInt = (n) => inteiro.format(n);
export const fmtDec = (n) => umaCasa.format(n);
export const fmtMoeda = (n) => moeda.format(n).replace(/ /g, ' ');
export const fmtPct = (n) => `${umaCasa.format(n)}%`;
export const fmtCobertura = (dias) => (dias === null ? 'sem venda prevista' : `${fmtInt(dias)} ${dias === 1 ? 'dia' : 'dias'}`);

export const STATUS = {
  ruptura: { rotulo: 'Ruptura', descricao: 'cobertura de até 15 dias' },
  atencao: { rotulo: 'Atenção', descricao: 'cobertura de 16 a 30 dias' },
  ok: { rotulo: 'OK', descricao: 'cobertura de 31 a 90 dias' },
  excesso: { rotulo: 'Excesso', descricao: 'cobertura acima de 90 dias' },
};

export const CATEGORIAS = { alimentos: 'Alimentos', limpeza: 'Limpeza', bebidas: 'Bebidas' };

export const MOTIVOS = {
  tendencia_alta: 'Tendência de alta',
  tendencia_baixa: 'Tendência de queda',
  sazonalidade_alta: 'Sazonalidade de alta',
  sazonalidade_baixa: 'Sazonalidade de baixa',
  promocao: 'Promoção recente',
  estavel: 'Venda estável',
};

export const EVENTOS = { promocao: 'Promoção', ruptura: 'Ruptura anterior' };

const duasCasas = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtFator = (n) => duasCasas.format(n);
