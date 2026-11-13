import { isValidIsoDate } from './dates.js';

// Decides which puzzle a URL asks for. `?n=` wins over `?date=`; numbers resolve through the
// published index (`numbers`: number -> date), never by date arithmetic.
export function resolveRequest(params, index, today) {
  const n = params.get('n');
  if (n !== null) {
    const date = /^\d+$/.test(n) ? index?.numbers?.[Number(n)] : undefined;
    return date ? { date } : { date: null, error: `There is no DataFables #${n} yet.` };
  }
  const requested = params.get('date');
  return { date: requested && isValidIsoDate(requested) ? requested : today };
}

export function numberForDate(index, date) {
  for (const [n, d] of Object.entries(index?.numbers ?? {})) if (d === date) return Number(n);
  return null;
}
