import { parseCellCount, sccToScs } from './somatic-cells';

describe('somatic cells', () => {
  it('converts the count to the linear score', () => {
    expect(sccToScs(100_000)).toBe(3);
    expect(sccToScs(125_000)).toBe(3.32);
    expect(sccToScs(200_000)).toBe(4);
    expect(sccToScs(50_000)).toBe(2);
  });

  it('clamps to the 0–10 range', () => {
    expect(sccToScs(1_000)).toBe(0);
    expect(sccToScs(10_000_000)).toBe(9.64);
  });

  it('reads counts with thousands separators', () => {
    expect(parseCellCount('125.000')).toBe(125000);
    expect(parseCellCount('125,000')).toBe(125000);
    expect(parseCellCount('1 250 000')).toBe(1250000);
    expect(parseCellCount(125000)).toBe(125000);
    expect(parseCellCount('3,5')).toBe(35);
    expect(parseCellCount('abc')).toBeNull();
    expect(parseCellCount(3.5)).toBeNull();
  });
});
