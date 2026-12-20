/** Exchange rates, used to carry a salary across when the country changes. */
export interface Rates {
  /** Every rate is the value of 1 unit of the base currency. */
  base: string;
  /** Day the rates were published (YYYY-MM-DD). */
  date: string;
  source: string;
  url: string;
  rates: Record<string, number>;
}

/** How many `to` you get for 1 `from`, or null if either is unknown. */
export function rate(rates: Rates | null, from: string, to: string): number | null {
  if (!rates) return null;
  if (from === to) return 1;
  const a = from === rates.base ? 1 : rates.rates[from];
  const b = to === rates.base ? 1 : rates.rates[to];
  return a && b ? b / a : null;
}

/** Round a converted amount to a figure people would type: whole units,
 *  or whole thousands for currencies worth very little per unit (won, yen…). */
export function roundAmount(n: number, perEuro: number): number {
  const step = perEuro >= 500 ? 1000 : perEuro >= 50 ? 10 : 1;
  return Math.round(n / step) * step;
}

/** Convert an amount as typed (a string) to another currency, also as a string.
 *  Empty input stays empty. */
export function convertTyped(value: string, r: number, toPerEuro: number): string {
  const n = parseFloat(value.replace(',', '.'));
  if (!Number.isFinite(n)) return value;
  return String(roundAmount(n * r, toPerEuro));
}
