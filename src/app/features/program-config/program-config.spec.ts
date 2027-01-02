import { toFraction, toPercent } from './program-config';

describe('program config percentages', () => {
  it('converts both ways without floating-point noise', () => {
    for (const [fraction, percent] of [[0.0625, 6.25], [0.07, 7], [0.29, 29], [0.65, 65], [0.9375, 93.75], [0, 0], [1, 100]]) {
      expect(toPercent(fraction)).toBe(percent);
      expect(toFraction(percent)).toBe(fraction);
    }
  });
});
