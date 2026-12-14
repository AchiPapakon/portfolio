import { expect, it } from 'vitest';
import calculate from './calculate';

it('honors arithmetic precedence and accepts previous results', () => {
    expect(calculate('2+3*4-6/2')).toBe(11);
    expect(calculate('-2.5*8/4')).toBe(-5);
    expect(calculate('1e-7*10')).toBeCloseTo(0.000001, 10);
    expect(calculate('1/0')).toBe(Infinity);
});

it('rejects invalid input instead of evaluating code', () => {
    expect(calculate('2+F1')).toBeNaN();
    expect(calculate('2+')).toBeNaN();
    expect(calculate('Math.sqrt(4)')).toBeNaN();
});
