// Datas sempre no formato AAAA-MM-DD e calculadas em UTC,
// para o resultado não mudar com o fuso horário de quem roda.

export function paraData(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

export function paraIso(data) {
  return data.toISOString().slice(0, 10);
}

export function somarDias(iso, dias) {
  const d = paraData(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return paraIso(d);
}

export function diasEntre(isoInicio, isoFim) {
  return Math.round((paraData(isoFim) - paraData(isoInicio)) / 86400000);
}

/** Mês de 1 a 12. */
export function mesDe(iso) {
  return Number(iso.slice(5, 7));
}

export function diaDoMes(iso) {
  return Number(iso.slice(8, 10));
}

export function ultimoDiaDoMes(iso) {
  const d = paraData(iso);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

/** 0 = domingo ... 6 = sábado. */
export function diaDaSemana(iso) {
  return paraData(iso).getUTCDay();
}

export function formatarDataBr(iso) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}
