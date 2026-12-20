import type { BenefitType, City, Cost, CostKey, CountryData, Inputs, Region, SourceType } from './types';

export type RowKey = 'rent' | CostKey | 'other';
export type RowTag = SourceType | 'yours' | 'covered';

export interface CostRow {
  key: RowKey;
  /** Key in Inputs.overrides (rent is stored per city). */
  overrideKey: string;
  value: number;
  /** Our figure before any user edit, after splitting with a housemate. */
  estimate: number;
  edited: boolean;
  covered: boolean;
  tag: RowTag;
}

export type Verdict = 'comfortable' | 'tight' | 'notYet';

/** What each benefit does: adds money, or covers a cost line entirely. */
export const BENEFIT_EFFECT: Record<BenefitType, 'add' | 'transport' | 'telecom'> = {
  meal: 'add',
  eco: 'add',
  commute: 'add',
  other: 'add',
  car: 'transport',
  phone: 'telecom',
};

/** Rows split in half when sharing a home: rent and the bills that come with it. */
const SPLITS: Record<RowKey, boolean> = {
  rent: true, util: true, energy: true, internet: true,
  mobile: false, food: false, transport: false, other: false,
};

const COVERED_BY: Partial<Record<RowKey, 'transport' | 'telecom'>> = {
  transport: 'transport', internet: 'telecom', mobile: 'telecom',
};

export const ROW_ORDER: RowKey[] = ['rent', 'util', 'energy', 'internet', 'mobile', 'food', 'transport', 'other'];

export const num = (v: string | number | undefined): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const rentKey = (region: Region, city: City) => `rent:${region.id}/${city.id}`;

export function moneyIn(inputs: Inputs) {
  const benefits = inputs.benefits
    .filter((b) => BENEFIT_EFFECT[b.type] === 'add')
    .reduce((sum, b) => sum + num(b.amount), 0);
  const salary = num(inputs.salary);
  return { salary, benefits, total: salary + benefits };
}

/** The cost line for a place: the city's value if it has one, described by the
 *  region's entry if it has one, else the country's. */
export function costFor(data: CountryData, region: Region, city: City, key: CostKey): Cost {
  const described = region.costs?.[key] ?? data.costs[key];
  const own = city.costs?.[key];
  const line = own === undefined ? described : { ...described, value: own };
  // Where we only have an estimate, what locals shared is the better figure.
  const shared = city.shared?.[key];
  if (shared && (line.type === 'estimate' || line.type === 'shared')) {
    return {
      value: shared.median, type: 'shared',
      note: { en: `Median of what ${shared.reports} people living here shared on Livora`,
              nl: `Mediaan van wat ${shared.reports} mensen die hier wonen deelden op Livora` },
    };
  }
  return line;
}

export function costRows(data: CountryData, region: Region, city: City, inputs: Inputs): CostRow[] {
  const factor = inputs.share === 'two' ? 0.5 : 1;
  const effects = new Set(inputs.benefits.map((b) => BENEFIT_EFFECT[b.type]));

  return ROW_ORDER.map((key) => {
    const overrideKey = key === 'rent' ? rentKey(region, city) : key;
    const base = key === 'rent' ? city.rent : key === 'other' ? 0 : costFor(data, region, city, key).value;
    const estimate = base * (SPLITS[key] ? factor : 1);
    const coverer = COVERED_BY[key];
    const covered = !!coverer && effects.has(coverer);
    const edited = !covered && inputs.overrides[overrideKey] !== undefined;
    const value = covered ? 0 : edited ? num(inputs.overrides[overrideKey]) : estimate;
    const source: RowTag = key === 'rent' ? (city.estimated ? 'estimate' : data.rentType) : key === 'other' ? 'yours' : costFor(data, region, city, key).type;
    const tag: RowTag = covered ? 'covered' : edited ? 'yours' : source;
    return { key, overrideKey, value, estimate, edited, covered, tag };
  });
}

export const total = (rows: CostRow[]) => rows.reduce((sum, r) => sum + r.value, 0);

/**
 * Comfortable: at least 20% of money in is left after bills.
 * Tight: 5–20% left. Not yet: less than 5% left, or short.
 */
export function verdict(left: number, income: number): Verdict {
  if (income <= 0) return 'notYet';
  const ratio = left / income;
  if (ratio >= 0.2) return 'comfortable';
  if (ratio >= 0.05) return 'tight';
  return 'notYet';
}

/** Money needed on day one: deposit, first month's rent and basic furnishing. */
export function moveIn(data: CountryData, region: Region, rent: number, inputs: Inputs, city?: City) {
  const factor = inputs.share === 'two' ? 0.5 : 1;
  const deposit = data.deposit.kind === 'amount' ? (city?.deposit ?? region.deposit) * factor : rent * region.deposit;
  return { deposit, total: deposit + rent + data.furnishing };
}

export interface CityResult {
  region: Region;
  city: City;
  rows: CostRow[];
  costs: number;
  left: number;
  verdict: Verdict;
}

export function evaluate(data: CountryData, region: Region, city: City, inputs: Inputs): CityResult {
  const rows = costRows(data, region, city, inputs);
  const costs = total(rows);
  const income = moneyIn(inputs).total;
  const left = income - costs;
  return { region, city, rows, costs, left, verdict: verdict(left, income) };
}
