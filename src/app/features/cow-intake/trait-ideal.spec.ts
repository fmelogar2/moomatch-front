import { TraitStandard, idealBand } from './trait-ideal';

const standard = (idealMin: number, idealMax: number, populationMean: number | null): TraitStandard => ({
  traitCode: 'X',
  idealMin,
  idealMax,
  populationMean,
  idealSource: null,
  meanSource: null,
});

describe('idealBand', () => {
  it('shows a range ideal as it is', () => {
    expect(idealBand(standard(5, 7, 4.57))).toEqual([5, 7]);
  });

  it('widens a single-point ideal 1 point toward the breed average', () => {
    expect(idealBand(standard(7, 7, 6.92))).toEqual([6, 7]);
    expect(idealBand(standard(5, 5, 5.16))).toEqual([5, 6]);
    expect(idealBand(standard(5, 5, 4.51))).toEqual([4, 5]);
  });

  it('keeps the band on the scale at its ends', () => {
    expect(idealBand(standard(9, 9, 6.4))).toEqual([8, 9]);
  });

  it('centres the band when the average equals the ideal or is unknown', () => {
    expect(idealBand(standard(5, 5, 5))).toEqual([4.5, 5.5]);
    expect(idealBand(standard(5, 5, null))).toEqual([4.5, 5.5]);
  });

  it('draws nothing without a standard', () => {
    expect(idealBand(undefined)).toBeNull();
  });
});
