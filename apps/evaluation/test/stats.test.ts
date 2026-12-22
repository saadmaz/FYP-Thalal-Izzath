import { describe, expect, it } from 'vitest';
import { createRng } from '../src/lib/prng';
import { meanCi, percentile, susScore, wilson } from '../src/lib/stats';

describe('evaluation statistics', () => {
  it('interpolates percentiles', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([10, 20, 30, 40, 50], 95)).toBeCloseTo(48);
  });

  it('gives a t-based confidence interval', () => {
    const ci = meanCi([10, 12, 14]);
    expect(ci.mean).toBe(12);
    expect(ci.high - ci.mean).toBeCloseTo((4.303 * 2) / Math.sqrt(3), 3);
  });

  it('keeps a Wilson interval inside 0–1 at 100 %', () => {
    const w = wilson(200, 200);
    expect(w.rate).toBe(1);
    expect(w.high).toBeCloseTo(1, 10);
    expect(w.low).toBeGreaterThan(0.98);
  });

  it('scores SUS on the standard scale', () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(() => susScore([5, 1])).toThrow();
  });

  it('repeats a seeded random sequence exactly', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });
});
