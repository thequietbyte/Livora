import { describe, expect, it } from 'vitest';
import type { CostRow } from './calc';
import { buildReport } from './share';

const row = (key: CostRow['key'], value: number, edited: boolean, covered = false): CostRow =>
  ({ key, overrideKey: key, value, estimate: value, edited, covered, tag: edited ? 'yours' : 'estimate' });

describe('buildReport', () => {
  it('sends only the place, household and the cost lines the visitor typed', () => {
    const rows = [row('rent', 800, true), row('energy', 140, false), row('internet', 45, true), row('mobile', 0, true, true), row('other', 50, true)];
    const report = buildReport('BE', 'antwerp', 'antwerpen', 'alone', rows);
    expect(report).toEqual({ country: 'BE', region_id: 'antwerp', city_id: 'antwerpen', household: 'alone', rent: 800, internet: 45 });
    for (const banned of ['salary', 'benefits', 'savings', 'other', 'energy', 'mobile']) expect(report).not.toHaveProperty(banned);
  });

  it('returns nothing when no cost line was typed', () => {
    expect(buildReport('BE', 'antwerp', 'antwerpen', 'alone', [row('rent', 800, false)])).toBeNull();
  });
});
