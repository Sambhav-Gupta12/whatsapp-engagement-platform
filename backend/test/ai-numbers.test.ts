import { describe, expect, it } from 'vitest';
import { hasUnsupportedNumber } from '../src/ai/numbers.ts';

describe('reply numeric grounding', () => {
  it('compares whole numeric tokens and keeps decimal precision', () => {
    expect(hasUnsupportedNumber('Price 50', 'Price 150')).toBe(true);
    expect(hasUnsupportedNumber('Price 1', 'Price 1.5')).toBe(true);
    expect(hasUnsupportedNumber('Price 1.5', 'Price 1')).toBe(true);
  });
  it('accepts equivalent grouped and Hindi digit formatting', () => {
    expect(hasUnsupportedNumber('Price 1,500', 'Price 1500')).toBe(false);
    expect(hasUnsupportedNumber('Price 1500', 'Price 1,500')).toBe(false);
    expect(hasUnsupportedNumber('मूल्य १५००', 'मूल्य 1500')).toBe(false);
  });
  it('does not infer a business price from unrelated numbers', () => {
    expect(hasUnsupportedNumber('Price 500', 'Customer budget 1500')).toBe(
      true,
    );
    expect(hasUnsupportedNumber('Price 500', 'Verified price 400')).toBe(true);
    expect(
      hasUnsupportedNumber('The plan costs 1000', '', 'My budget is 1000'),
    ).toBe(true);
    expect(
      hasUnsupportedNumber('Your budget of 1000', '', 'My budget is 1000'),
    ).toBe(false);
  });
});
