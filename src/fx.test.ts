import { describe, expect, it } from 'vitest';
import { convertTyped, rate, type Rates } from './fx';

const fx: Rates = { base: 'EUR', date: '2026-12-18', source: 'ECB', url: '', rates: { KRW: 1500, CAD: 1.5 } };

describe('exchange rates', () => {
  it('converts through the base currency', () => {
    expect(rate(fx, 'EUR', 'KRW')).toBe(1500);
    expect(rate(fx, 'KRW', 'EUR')).toBeCloseTo(1 / 1500);
    expect(rate(fx, 'CAD', 'KRW')).toBe(1000);
    expect(rate(fx, 'EUR', 'EUR')).toBe(1);
  });
  it('gives null for unknown currencies or missing rates', () => {
    expect(rate(fx, 'EUR', 'XYZ')).toBeNull();
    expect(rate(null, 'EUR', 'KRW')).toBeNull();
  });
  it('rounds won to thousands and euro to whole units', () => {
    expect(convertTyped('2400', 1500.4, 1500.4)).toBe('3601000');
    expect(convertTyped('3601000', 1 / 1500.4, 1)).toBe('2400');
    expect(convertTyped('', 1500, 1500)).toBe('');
  });
});
