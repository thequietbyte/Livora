export type Lang = 'en' | 'nl';
export type Localized = Record<Lang, string>;

/** How a figure was obtained, shown as a label next to every cost. */
export type SourceType = 'official' | 'yearly' | 'estimate' | 'shared';

export type CostKey = 'util' | 'energy' | 'internet' | 'mobile' | 'food' | 'transport';

/** A monthly cost line for one person living alone. */
export interface Cost {
  value: number;
  type: SourceType;
  /** Where the figure comes from, shown under the line. */
  note?: Localized;
}

export interface City {
  id: string;
  name: string;
  /** Name in the local script (Korean), shown beside the name and searchable. */
  local?: string;
  /** Typical monthly rent for a one-bedroom home (Korea: monthly wolse rent). */
  rent: number;
  /** Official municipality code, where the source has one. */
  nis?: string;
  /** Middle half of rents: 25th to 75th percentile. */
  range?: [number, number];
  /** Number of leases the figure is based on. */
  leases?: number;
  /** Set when the rent shown is our estimate rather than the official figure:
   *  few: too few leases, so the region's figure is used;
   *  rooms: student rooms pull the median far below what a flat costs;
   *  adjusted: an average of current tenants' rents, raised to new-lease level;
   *  none: no official figure at all, a hand estimate. */
  estimated?: 'few' | 'rooms' | 'adjusted' | 'none';
  /** The official figure, kept when we show a different one. */
  official?: number;
  /** City-level values for cost lines whose region-level entry (or the
   *  country's) describes the source, e.g. transport by city size. */
  costs?: Partial<Record<CostKey, number>>;
  /** Medians of what at least 5 visitors living here shared. */
  shared?: Partial<Record<'rent' | CostKey, { median: number; reports: number }>>;
  /** Typical deposit here, where the country's deposit is an amount (Korea).
   *  Falls back to the region's deposit. */
  deposit?: number;
}

export interface Region {
  id: string;
  name: string;
  /** Deposit: months of rent where deposit.kind is "months", else an amount. */
  deposit: number;
  /** Costs for this region, where the source has regional figures. */
  costs?: Partial<Record<CostKey, Cost>>;
  cities: City[];
}

export interface Source {
  name: string;
  url: string;
  covers: string;
}

export interface CountryData {
  code: 'BE' | 'CA' | 'KR' | 'PH';
  name: Localized;
  currency: string;
  locale: string;
  regionLabel: Localized;
  deposit: { kind: 'months' | 'amount' };
  /** One-off cost of basic furniture and kitchen items. */
  furnishing: number;
  defaults: { salary: number; savings: number };
  /** Country-wide costs; a region or city can override them. */
  costs: Record<CostKey, Cost>;
  rentType: SourceType;
  /** What the rent figure means, e.g. which statistic and year. */
  rentNote?: Localized;
  regions: Region[];
  /** True while the file holds sample figures rather than fetched data. */
  sample: boolean;
  updated: string;
  sources: Source[];
}

export type BenefitType = 'meal' | 'eco' | 'car' | 'phone' | 'commute' | 'other';

export interface Benefit {
  key: number;
  type: BenefitType;
  /** Monthly value, as typed (may be an empty string while editing). */
  amount: string;
}

export interface Inputs {
  salary: string;
  savings: string;
  share: 'alone' | 'two';
  benefits: Benefit[];
  /** Costs the user typed in themselves, by row key. Rent is keyed per city. */
  overrides: Record<string, string>;
}
