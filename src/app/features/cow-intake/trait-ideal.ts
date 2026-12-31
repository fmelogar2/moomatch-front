/**
 * Breed standard for one linear trait, from the WHFF edition scoring uses
 * (GET /api/cows/reference/whff-editions/current, table whff_trait_standard).
 */
export interface TraitStandard {
  traitCode: string;
  idealMin: number | null;
  idealMax: number | null;
  idealSource: string | null;
  populationMean: number | null;
  meanSource: string | null;
}

/**
 * Band drawn on the slider. A range ideal is shown as it is. A single-point ideal (stature 7,
 * rib structure 9) would be invisible, so it is widened by 1 point toward the breed average:
 * stature 7 with average 6.9 shows 6–7, rib structure 9 shows 8–9. With no average to lean on,
 * it is widened half a point each way. Display only: scoring still measures the distance to
 * the exact ideal.
 */
export function idealBand(standard: TraitStandard | undefined): [number, number] | null {
  if (!standard || standard.idealMin === null || standard.idealMax === null) return null;
  const { idealMin: min, idealMax: max, populationMean: mean } = standard;
  if (max > min) return [min, max];
  if (min >= 9) return [8, 9];
  if (min <= 1) return [1, 2];
  if (mean !== null && mean < min) return [min - 1, min];
  if (mean !== null && mean > min) return [min, min + 1];
  return [min - 0.5, min + 0.5];
}
