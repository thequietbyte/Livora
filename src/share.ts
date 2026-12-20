// Opt-in sharing of the costs a visitor typed in, to improve the estimates for
// their area. Only the place, the household size and the cost lines the visitor
// typed themselves are sent. Salary, benefits and savings never leave the
// browser: they are not part of the report at all.
import type { CostRow } from './calc';
import type { CostKey } from './types';

// Supabase project "livora". The publishable key is meant to be public: the
// database only lets it add reports, never read or change them.
const SUPABASE_URL = 'https://pycoilkxnvhjynqhnnsn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_QkQftjFD5TtridYnMt2YoQ_ZecL9s4Q';

export const SHARED_LINES: Array<'rent' | CostKey> = ['rent', 'util', 'energy', 'internet', 'mobile', 'food', 'transport'];

export interface Report {
  country: string;
  region_id: string;
  city_id: string;
  household: 'alone' | 'two';
  [line: string]: string | number;
}

/** The report for this city, or null when the visitor typed no cost lines. */
export function buildReport(country: string, regionId: string, cityId: string, household: 'alone' | 'two', rows: CostRow[]): Report | null {
  const typed = rows.filter((r) => r.edited && !r.covered && (SHARED_LINES as string[]).includes(r.key));
  if (typed.length === 0) return null;
  const report: Report = { country, region_id: regionId, city_id: cityId, household };
  for (const r of typed) report[r.key] = Math.round(r.value * 100) / 100;
  return report;
}

export async function sendReport(report: Report): Promise<void> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/cost_reports`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(report),
  });
  if (!res.ok) throw new Error(`Sharing failed (${res.status})`);
}

const sharedKey = (r: Pick<Report, 'country' | 'region_id' | 'city_id'>) => `livora.shared.${r.country}/${r.region_id}/${r.city_id}`;
export const sharedOn = (r: Pick<Report, 'country' | 'region_id' | 'city_id'>) => localStorage.getItem(sharedKey(r));
export const markShared = (r: Report) => localStorage.setItem(sharedKey(r), new Date().toISOString().slice(0, 10));
