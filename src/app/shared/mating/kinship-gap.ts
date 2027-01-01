/** Pedigree ids as CowProfile and BullProfile return them. */
export interface PedigreeIds {
  sireRegistryId?: string | null;
  damRegistryId?: string | null;
  paternalGrandsireRegistryId?: string | null;
  maternalGrandsireRegistryId?: string | null;
}

/**
 * Why a mating has no inbreeding figure. The scoring engine gives one when the cow and the bull each
 * have the sire and the maternal grandsire on file (or when it finds a common ancestor). Otherwise no
 * relationship is known, and this says whose line is missing: the paternal line is the sire, the
 * maternal line is the maternal grandsire.
 */
export function kinshipGapKey(
  cow: PedigreeIds | null | undefined,
  bull: PedigreeIds | null | undefined,
): string {
  const gap = (p: PedigreeIds | null | undefined) => {
    const paternal = !p?.sireRegistryId;
    const maternal = !p?.maternalGrandsireRegistryId;
    return paternal && maternal ? 'both' : paternal ? 'paternal' : maternal ? 'maternal' : null;
  };
  const cowGap = gap(cow);
  if (cowGap) return `mating.noKnownKinship.cow.${cowGap}`;
  const bullGap = gap(bull);
  if (bullGap) return `mating.noKnownKinship.bull.${bullGap}`;
  return 'mating.notCalculated';
}
