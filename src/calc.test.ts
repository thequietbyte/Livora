import { describe, expect, it } from 'vitest';
import { costFor, evaluate, moneyIn, moveIn, num, verdict } from './calc';
import type { CountryData, Inputs } from './types';

const data: CountryData = {
  code: 'BE', name: { en: 'Belgium', nl: 'België' }, currency: 'EUR', locale: 'nl-BE',
  regionLabel: { en: 'Province', nl: 'Provincie' }, deposit: { kind: 'months' }, furnishing: 1000,
  defaults: { salary: 2000, savings: 0 },
  costs: {
    util: { value: 40, type: 'estimate' }, energy: { value: 100, type: 'yearly' }, internet: { value: 50, type: 'yearly' },
    mobile: { value: 20, type: 'yearly' }, food: { value: 300, type: 'estimate' }, transport: { value: 40, type: 'yearly' },
  },
  rentType: 'official', sample: true, updated: '2026-12-20', sources: [],
  regions: [{ id: 'r', name: 'Region', deposit: 3, cities: [{ id: 'c', name: 'City', rent: 900 }] }],
};
const region = data.regions[0];
const city = region.cities[0];
const base: Inputs = { salary: '2000', savings: '0', share: 'alone', benefits: [], overrides: {} };

describe('calc', () => {
  it('adds up all monthly costs', () => {
    const r = evaluate(data, region, city, base);
    expect(r.costs).toBe(900 + 40 + 100 + 50 + 20 + 300 + 40);
    expect(r.left).toBe(2000 - 1450);
    expect(r.verdict).toBe('comfortable');
  });

  it('splits rent and housing bills, not personal costs, when sharing', () => {
    const r = evaluate(data, region, city, { ...base, share: 'two' });
    expect(r.costs).toBe(450 + 20 + 50 + 25 + 20 + 300 + 40);
  });

  it('uses figures the user typed in, rent per city', () => {
    const r = evaluate(data, region, city, { ...base, overrides: { 'rent:r/c': '700', energy: '80', other: '100' } });
    expect(r.rows.find((x) => x.key === 'rent')!.tag).toBe('yours');
    expect(r.costs).toBe(700 + 40 + 80 + 50 + 20 + 300 + 40 + 100);
  });

  it('counts money benefits as income and lets a company car cover transport', () => {
    const inputs: Inputs = { ...base, benefits: [{ key: 1, type: 'meal', amount: '176' }, { key: 2, type: 'car', amount: '' }] };
    expect(moneyIn(inputs).total).toBe(2176);
    const r = evaluate(data, region, city, { ...inputs, overrides: { transport: '99' } });
    const transport = r.rows.find((x) => x.key === 'transport')!;
    expect(transport.value).toBe(0);
    expect(transport.tag).toBe('covered');
  });

  it('employer-paid phone covers both phone and internet', () => {
    const r = evaluate(data, region, city, { ...base, benefits: [{ key: 1, type: 'phone', amount: '' }] });
    expect(r.rows.filter((x) => x.covered).map((x) => x.key)).toEqual(['internet', 'mobile']);
  });

  it('grades the result by the share of income left', () => {
    expect(verdict(400, 2000)).toBe('comfortable');
    expect(verdict(100, 2000)).toBe('tight');
    expect(verdict(50, 2000)).toBe('notYet');
    expect(verdict(-10, 2000)).toBe('notYet');
    expect(verdict(0, 0)).toBe('notYet');
  });

  it('computes move-in money from the regional deposit rule', () => {
    expect(moveIn(data, region, 900, base).total).toBe(900 * 3 + 900 + 1000);
    const kr = { ...data, deposit: { kind: 'amount' as const } };
    const krRegion = { ...region, deposit: 10_000_000 };
    expect(moveIn(kr, krRegion, 600_000, { ...base, share: 'two' }).deposit).toBe(5_000_000);
    const krCity = { id: 'x', name: 'X', rent: 600_000, deposit: 4_000_000 };
    expect(moveIn(kr, krRegion, 600_000, base, krCity).deposit).toBe(4_000_000);
  });

  it('reads empty and comma-decimal input safely', () => {
    expect(num('')).toBe(0);
    expect(num('12,5')).toBe(12.5);
    expect(num('-4')).toBe(0);
  });

  it('uses region and city costs, and shared medians only over estimates', () => {
    const r2 = { ...region, costs: { energy: { value: 120, type: 'yearly' as const } } };
    const c2 = { ...city, costs: { transport: 60 }, shared: { food: { median: 280, reports: 6 }, energy: { median: 90, reports: 5 } } };
    expect(costFor(data, r2, c2, 'energy')).toMatchObject({ value: 120, type: 'yearly' });
    expect(costFor(data, r2, c2, 'transport')).toMatchObject({ value: 60, type: 'yearly' });
    expect(costFor(data, r2, c2, 'food')).toMatchObject({ value: 280, type: 'shared' });
    expect(costFor(data, r2, city, 'food')).toMatchObject({ value: 300, type: 'estimate' });
  });
});
