export type Lang = 'en' | 'nl';
export type Localized = Record<Lang, string>;

/** How a figure was obtained, shown as a label next to every cost. */
export type SourceType = 'official' | 'yearly' | 'listings' | 'estimate' | 'shared';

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
  /** listings: the rent is the asking rent in ads on property sites. */
  source?: 'listings';
  /** Number of ads the figure is based on, where the source tells. */
  ads?: number;
  /** Set when the rent shown is our estimate rather than the official figure:
   *  few: too few leases, so the region's figure is used;
   *  rooms: student rooms pull the median far below what a flat costs;
   *  asking: registered leases, raised to the level of asking rents;
   *  adjusted: an average of current tenants' rents, raised to new-lease level;
   *  none: no official figure at all, a hand estimate;
   *  scaled: no figure for the chosen home type here, so the place's usual
   *  rent is scaled by how that home type compares across the country. */
  estimated?: 'few' | 'rooms' | 'asking' | 'adjusted' | 'none' | 'scaled';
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
  /** Rent for other home types than the default one, where the source splits
   *  rents by home type (Canada, Korea). Keyed by HomeType id. */
  types?: Record<string, TypedRent>;
  /** Median sale prices by kind of home (Belgium), for "Can I buy?". */
  buy?: Record<string, SalePrice>;
  /** Set on a copy of the city when a home type other than the default is
   *  chosen, so a rent the user typed is kept per home type. */
  homeType?: string;
}

/** Median sale price of one kind of home in one place. */
export interface SalePrice {
  price: number;
  /** Middle half of prices: 25th to 75th percentile. */
  range?: [number, number];
  /** Number of sales in the year. */
  sales: number;
  /** area: too few sales here, so the arrondissement's median is used. */
  estimated?: 'area';
}

/** What "Can I buy?" needs for a country. */
export interface BuyData {
  /** Year of the sale prices. */
  year: string;
  /** Kinds of home with sale prices; the first is the default. */
  types: { id: string; name: Localized }[];
  /** Average rate on new home loans, % per year. */
  rate: { value: number; period: string; url: string };
}

/** The rent of one home type in one place. */
export type TypedRent = Pick<City, 'rent' | 'range' | 'leases' | 'source' | 'ads' | 'estimated' | 'official' | 'deposit'>;

/** A kind of home one can rent: studio, flat, house, room... */
export interface HomeType {
  id: string;
  name: Localized;
  /** Short line under the name: what it usually is. */
  hint?: Localized;
  /** Typical rent of this home type compared to the default one, across the
   *  country. Used where a place has no figure for this type of its own. */
  ratio: number;
  /** What the figure means where it comes from the data, e.g. which statistic. */
  note?: Localized;
  /** Where the ratio comes from, shown when a rent is scaled with it. */
  ratioNote?: Localized;
  /** Typical deposit for this home type, where the country's deposit is an
   *  amount (Korea) and the type's deposit differs a lot from the usual one. */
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
  code: 'BE' | 'CA' | 'KR' | 'PH' | 'RO';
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
  /** Home types one can choose; the first is the default the city rent
   *  describes. Absent: the country has only its one rent figure. */
  homeTypes?: HomeType[];
  regions: Region[];
  /** Sale prices and mortgage rate, where "Can I buy?" is available. */
  buy?: BuyData;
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
