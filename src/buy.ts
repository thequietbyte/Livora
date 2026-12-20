/**
 * "Can I buy?" for Belgium: what a bank would lend, what buying costs on top
 * of the price, and what the monthly payment would be.
 *
 * Registration duties follow the law of each region. Notary and mortgage-deed
 * costs follow the legal notary fee scale, with admin costs we estimate. The
 * bank rules are typical ones, not law: every figure can be changed.
 */

export type BeRegion = 'flanders' | 'wallonia' | 'brussels';

/** Region of a Belgian municipality, from the first two digits of its NIS code. */
export function beRegionOf(nis: string | undefined, provinceId?: string): BeRegion {
  const p = nis?.slice(0, 2) ?? '';
  if (p === '21' || provinceId === 'brussels') return 'brussels';
  if (['25', '5', '6', '8', '9'].some((x) => p.startsWith(x))) return 'wallonia';
  if (!p && provinceId && ['walloon-brabant', 'hainaut', 'liege', 'luxembourg', 'namur'].includes(provinceId)) return 'wallonia';
  return 'flanders';
}

/** Registration duty rates in force in 2026 (deeds for sale agreements signed in 2026). */
export const DUTIES = {
  flanders: { own: 0.02, other: 0.12 },
  wallonia: { own: 0.03, other: 0.125 },
  brussels: { own: 0.125, other: 0.125, abatement: 200_000, cap: 600_000 },
} as const;

/** Registration duty on buying an existing home (not a new build sold with VAT). */
export function registrationDuty(region: BeRegion, price: number, onlyHome: boolean): number {
  if (price <= 0) return 0;
  if (region === 'brussels') {
    const b = DUTIES.brussels;
    const base = onlyHome && price <= b.cap ? Math.max(0, price - b.abatement) : price;
    return base * b.own;
  }
  const r = DUTIES[region];
  return price * (onlyHome ? r.own : r.other);
}

/** Apply a sliding fee scale: [upper bound, rate] per band. */
function scale(amount: number, bands: [number, number][]): number {
  let fee = 0;
  let lower = 0;
  for (const [upper, rate] of bands) {
    if (amount <= lower) break;
    fee += (Math.min(amount, upper) - lower) * rate;
    lower = upper;
  }
  return fee;
}

/** Legal notary fee scale for a sale (Royal Decree of 16 December 1950, scale A). */
const SALE_SCALE: [number, number][] = [
  [7_500, 0.0456], [17_500, 0.0285], [30_000, 0.0228], [45_495, 0.0171],
  [64_095, 0.0114], [250_095, 0.0057], [Infinity, 0.00057],
];
/** Legal notary fee scale for a mortgage deed (same decree, scale for credit deeds). */
const CREDIT_SCALE: [number, number][] = [
  [7_500, 0.01425], [17_500, 0.0114], [30_000, 0.00684], [45_495, 0.0057],
  [64_095, 0.00456], [250_095, 0.00228], [Infinity, 0.000456],
];
const VAT = 0.21;
/** Searches, copies and formalities on the deed of sale, VAT included. Our estimate. */
export const SALE_ADMIN = 1_100;
/** Same for the mortgage deed, plus the fixed legal-certainty fee. Our estimate. */
export const DEED_ADMIN = 800;
/** A mortgage is registered for the loan plus about 10% for interest and costs. */
const ACCESSORIES = 1.1;
/** Registration duty (1%, regional) plus mortgage duty (0.3%, federal). */
const MORTGAGE_DUTIES = 0.013;

/** Notary fee, VAT and admin costs on the deed of sale. */
export function saleNotary(price: number): number {
  return price > 0 ? scale(price, SALE_SCALE) * (1 + VAT) + SALE_ADMIN : 0;
}

/** Duties, notary fee, VAT and admin costs on the mortgage deed. */
export function mortgageDeed(loan: number): number {
  if (loan <= 0) return 0;
  const registered = loan * ACCESSORIES;
  return registered * MORTGAGE_DUTIES + scale(registered, CREDIT_SCALE) * (1 + VAT) + DEED_ADMIN;
}

/** Monthly payment on a loan repaid in equal monthly payments. */
export function monthlyPayment(loan: number, ratePct: number, years: number): number {
  const n = Math.round(years * 12);
  if (loan <= 0 || n <= 0) return 0;
  const i = ratePct / 100 / 12;
  return i === 0 ? loan / n : (loan * i) / (1 - (1 + i) ** -n);
}

/** The loan a monthly payment can repay. */
export function loanFor(payment: number, ratePct: number, years: number): number {
  const n = Math.round(years * 12);
  if (payment <= 0 || n <= 0) return 0;
  const i = ratePct / 100 / 12;
  return i === 0 ? payment * n : (payment * (1 - (1 + i) ** -n)) / i;
}

export interface BuyAssumptions {
  region: BeRegion;
  onlyHome: boolean;
  /** Yearly interest rate in %. */
  rate: number;
  years: number;
  /** Most of the net monthly income a bank lets go to the loan, 0–1. */
  maxShare: number;
  /** Most of the price a bank lends, 0–1. */
  maxLtv: number;
}

export interface BuyResult {
  price: number;
  duty: number;
  notary: number;
  deed: number;
  /** Duty + notary + mortgage deed. */
  extra: number;
  loan: number;
  /** Largest loan the income allows. */
  maxLoan: number;
  /** Part of the price paid from savings. */
  downPayment: number;
  /** Cash needed on the day: down payment plus all costs. */
  cash: number;
  payment: number;
  /** Savings left after buying (negative: short). */
  savingsLeft: number;
  /** Why the loan is smaller than the price: the income or the bank's share of the price. */
  limitedBy: 'income' | 'ltv' | null;
  ok: boolean;
}

/**
 * Buying a home at this price: the bank lends as much as both the income rule
 * and the loan-to-value rule allow (never more than the price), savings pay
 * for the rest and for all costs.
 */
export function buyAt(price: number, income: number, savings: number, a: BuyAssumptions): BuyResult {
  const maxLoan = loanFor(income * a.maxShare, a.rate, a.years);
  const byLtv = price * a.maxLtv;
  const loan = Math.max(0, Math.min(maxLoan, byLtv));
  const duty = registrationDuty(a.region, price, a.onlyHome);
  const notary = saleNotary(price);
  const deed = mortgageDeed(loan);
  const extra = duty + notary + deed;
  const downPayment = price - loan;
  const cash = downPayment + extra;
  const limitedBy = loan >= price * a.maxLtv - 0.5 ? 'ltv' : 'income';
  return {
    price, duty, notary, deed, extra, loan, maxLoan, downPayment, cash,
    payment: monthlyPayment(loan, a.rate, a.years),
    savingsLeft: savings - cash,
    limitedBy: price > 0 ? limitedBy : null,
    ok: price > 0 && savings >= cash,
  };
}

/** The highest price one can buy at with these savings and this income. */
export function maxPrice(income: number, savings: number, a: BuyAssumptions): number {
  if (savings <= 0) return 0;
  let lo = 0;
  let hi = 5_000_000;
  if (buyAt(hi, income, savings, a).ok) return hi;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (buyAt(mid, income, savings, a).ok) lo = mid;
    else hi = mid;
  }
  // Round down to a whole thousand, the way homes are priced.
  return Math.floor(lo / 1000) * 1000;
}
