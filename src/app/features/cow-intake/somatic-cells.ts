/**
 * Farms record the somatic cell COUNT (RCS/SCC, cells per mL, e.g. 125.000). Bull proofs and the
 * scoring engine use the linear somatic cell SCORE (SCS, 0–10). The standard conversion is
 * SCS = log2(SCC / 100,000) + 3, so 100,000 → 3.0 and every doubling of the count adds 1.
 */
export const SCC_MIN = 1_000;
export const SCC_MAX = 10_000_000;

/** Score rounded to 2 decimals and clamped to the 0–10 range the server accepts. */
export function sccToScs(count: number): number {
  const scs = Math.log2(count / 100_000) + 3;
  return Math.round(Math.min(10, Math.max(0, scs)) * 100) / 100;
}

/** The count a score stands for, rounded to the thousand, to show a saved score as the farm writes it. */
export function scsToScc(score: number): number {
  return Math.round((100_000 * 2 ** (score - 3)) / 1000) * 1000;
}

/**
 * Parses a count typed or exported as-is: 125000, "125.000", "125,000", "125 000".
 * A count is a whole number, so dots, commas, spaces and apostrophes are thousands separators.
 * Returns null when it is not a whole number.
 */
export function parseCellCount(raw: string | number | boolean | Date): number | null {
  if (typeof raw === 'number') return Number.isInteger(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/[.,\s'’]/g, '');
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}
