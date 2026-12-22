import { describe, expect, it } from 'vitest';
import { stockStatus } from './stock';

describe('stockStatus', () => {
  it('uses one threshold everywhere', () => {
    expect(stockStatus(0, 3)).toBe('OUT');
    expect(stockStatus(-1, 3)).toBe('OUT');
    expect(stockStatus(3, 3)).toBe('LOW');
    expect(stockStatus(4, 3)).toBe('OK');
    expect(stockStatus(1, 0)).toBe('OK');
  });
});
