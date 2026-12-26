import { UserRole } from '../../core/auth.service';

/** A herd as the user-management screen needs it (from GET /api/herds). */
export interface HerdOption {
  id: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/**
 * HERD-4: what the "Herd Access" column shows. A Farm Admin sees every herd; a Breeder Technician
 * only the herds assigned to them, and none when nothing is assigned. Unknown ids (a herd the
 * list could not load) are shown as they are rather than dropped.
 */
export type HerdAccessView = { kind: 'all' } | { kind: 'none' } | { kind: 'herds'; names: string[] };

export function herdAccessView(role: UserRole, herdIds: readonly string[], herds: readonly HerdOption[]): HerdAccessView {
  if (role === 'FARM_ADMIN') {
    return { kind: 'all' };
  }
  if (herdIds.length === 0) {
    return { kind: 'none' };
  }
  const names = new Map(herds.map((herd) => [herd.id, herd.name]));
  return { kind: 'herds', names: herdIds.map((id) => names.get(id) ?? id) };
}

/** Herds offered for assignment: the active ones, plus any inactive herd already assigned. */
export function assignableHerds(herds: readonly HerdOption[], assigned: readonly string[]): HerdOption[] {
  return herds.filter((herd) => herd.status === 'ACTIVE' || assigned.includes(herd.id));
}

/** Adds or removes one herd from a selection, keeping the order of the first selection. */
export function toggleHerd(selected: readonly string[], herdId: string): string[] {
  return selected.includes(herdId) ? selected.filter((id) => id !== herdId) : [...selected, herdId];
}
