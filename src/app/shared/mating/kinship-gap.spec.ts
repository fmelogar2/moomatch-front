import { kinshipGapKey } from './kinship-gap';

const full = { sireRegistryId: 'HO1', maternalGrandsireRegistryId: 'HO2' };

describe('kinshipGapKey', () => {
  it('names the line the cow is missing', () => {
    expect(kinshipGapKey({ sireRegistryId: 'HO1' }, full)).toBe('mating.noKnownKinship.cow.maternal');
    expect(kinshipGapKey({ maternalGrandsireRegistryId: 'HO2' }, full)).toBe('mating.noKnownKinship.cow.paternal');
    expect(kinshipGapKey(null, full)).toBe('mating.noKnownKinship.cow.both');
  });

  it("names the bull's missing line when the cow is complete", () => {
    expect(kinshipGapKey(full, { sireRegistryId: 'HO3' })).toBe('mating.noKnownKinship.bull.maternal');
    expect(kinshipGapKey(full, null)).toBe('mating.noKnownKinship.bull.both');
  });

  it('falls back when both pedigrees are complete', () => {
    expect(kinshipGapKey(full, full)).toBe('mating.notCalculated');
  });
});
