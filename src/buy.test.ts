import { describe, expect, it } from 'vitest';
import { beRegionOf, buyAt, loanFor, maxPrice, monthlyPayment, mortgageDeed, registrationDuty, saleNotary, type BuyAssumptions } from './buy';

const a: BuyAssumptions = { region: 'flanders', onlyHome: true, rate: 3.6, years: 25, maxShare: 1 / 3, maxLtv: 0.9 };

describe('buy', () => {
  it('finds the region from the municipality code', () => {
    expect(beRegionOf('11002')).toBe('flanders');
    expect(beRegionOf('24062')).toBe('flanders');
    expect(beRegionOf('21004')).toBe('brussels');
    expect(beRegionOf('25121')).toBe('wallonia');
    expect(beRegionOf('62063')).toBe('wallonia');
    expect(beRegionOf('92094')).toBe('wallonia');
  });

  it('charges registration duty by region', () => {
    expect(registrationDuty('flanders', 300_000, true)).toBe(6_000);
    expect(registrationDuty('flanders', 300_000, false)).toBe(36_000);
    expect(registrationDuty('wallonia', 300_000, true)).toBe(9_000);
    expect(registrationDuty('wallonia', 300_000, false)).toBe(37_500);
    // Brussels: nothing on the first 200,000, only up to a 600,000 price.
    expect(registrationDuty('brussels', 300_000, true)).toBe(12_500);
    expect(registrationDuty('brussels', 150_000, true)).toBe(0);
    expect(registrationDuty('brussels', 600_000, true)).toBe(50_000);
    expect(registrationDuty('brussels', 610_000, true)).toBe(76_250);
    expect(registrationDuty('brussels', 300_000, false)).toBe(37_500);
  });

  it('follows the legal notary scale', () => {
    // Scale fee on 300,000 is about 2,477; plus VAT and admin costs.
    expect(saleNotary(300_000)).toBeCloseTo(2_477.4 * 1.21 + 1_100, 0);
    // A 200,000 loan: deed costs land in the usual 2–3% of the loan.
    const deed = mortgageDeed(200_000);
    expect(deed).toBeGreaterThan(4_000);
    expect(deed).toBeLessThan(6_500);
  });

  it('works out payments and loans both ways', () => {
    const p = monthlyPayment(250_000, 3.6, 25);
    expect(p).toBeCloseTo(1_265, 0);
    expect(loanFor(p, 3.6, 25)).toBeCloseTo(250_000, 0);
    expect(monthlyPayment(120_000, 0, 10)).toBe(1_000);
  });

  it('limits the loan by income and by the share of the price', () => {
    const rich = buyAt(300_000, 10_000, 100_000, a);
    expect(rich.loan).toBeCloseTo(270_000, 0);
    expect(rich.limitedBy).toBe('ltv');
    const modest = buyAt(300_000, 2_400, 100_000, a);
    expect(modest.loan).toBeCloseTo(loanFor(800, 3.6, 25), 0);
    expect(modest.limitedBy).toBe('income');
    expect(modest.cash).toBeCloseTo(modest.price - modest.loan + modest.extra, 6);
    expect(modest.ok).toBe(modest.cash <= 100_000);
  });

  it('finds the highest price the savings and income allow', () => {
    const top = maxPrice(3_000, 60_000, a);
    expect(buyAt(top, 3_000, 60_000, a).ok).toBe(true);
    expect(buyAt(top + 1_000, 3_000, 60_000, a).ok).toBe(false);
    expect(maxPrice(3_000, 0, a)).toBe(0);
  });
});
