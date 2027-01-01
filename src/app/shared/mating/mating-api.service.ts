import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PedigreeIds } from './kinship-gap';

export type ObjectiveCode = 'TPI' | 'FERTILITY' | 'HEALTH' | 'MILK' | 'SHOW';
export const OBJECTIVES: readonly ObjectiveCode[] = ['TPI', 'MILK', 'FERTILITY', 'HEALTH', 'SHOW'];

export type ComparisonMethod = 'NATIVE' | 'MACE_CONVERTED' | 'PERCENTILE_APPROX';
export type ReliabilityTier = 'PROVEN' | 'YOUNG_GENOMIC' | 'EXCLUDED';

/** HerdProfile, only what the mating screens need. */
export interface Herd {
  id: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
}

/** CowProfile, only what the mating screens need. */
export interface Cow {
  id: string;
  herdId: string;
  identifier: string;
  registrationName: string | null;
  breedingObjective: ObjectiveCode | null;
  pedigree?: PedigreeIds | null;
}

/** BullProfile. Null means the source does not publish the value. */
export interface Bull {
  id: string;
  registryId: string;
  name: string | null;
  naabCode: string | null;
  ptaValues: Record<string, number> | null;
  /** 0-1 */
  reliability: number | null;
  semenInventory: number | null;
  pedigree?: PedigreeIds | null;
  /** Who published the bull's proof, which tells his evaluation country. */
  evaluatingBody?: 'HOLSTEIN_USA' | 'LACTANET' | null;
}

/** One reason for or against a bull (F-2). */
export interface TraitExplanation {
  traitCode: string;
  /** Positive when the cow is weaker than the breed; null when she has no data. */
  cowDeficiencyZ: number | null;
  bullContributionZ: number | null;
  /** English sentence; "Watch ..." marks a point against the bull. */
  description: string;
}

/**
 * Reads shared by the recommendation and herd-optimization screens. Errors are never replaced with
 * sample data: each screen shows them.
 */
@Injectable({ providedIn: 'root' })
export class MatingApiService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  herds(): Observable<Herd[]> {
    return this.http.get<Herd[]>(`${this.base}/herds`);
  }

  cows(herdId: string): Observable<Cow[]> {
    return this.http.get<Cow[]>(`${this.base}/cows`, { params: { herdId } });
  }

  cow(cowId: string): Observable<Cow> {
    return this.http.get<Cow>(`${this.base}/cows/${cowId}`);
  }

  bulls(): Observable<Bull[]> {
    return this.http.get<Bull[]>(`${this.base}/bulls`);
  }

  /** The given bulls by id. One that cannot be loaded is left out, so the rest still show. */
  bullsById(ids: string[]): Observable<Map<string, Bull>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return of(new Map());
    }
    return forkJoin(
      unique.map((id) => this.http.get<Bull>(`${this.base}/bulls/${id}`).pipe(catchError(() => of(null)))),
    ).pipe(map((bulls) => new Map(bulls.filter((b): b is Bull => b !== null).map((b) => [b.id, b]))));
  }
}

export function bullLabel(bull: { name: string | null; registryId: string } | undefined | null): string {
  return bull ? bull.name || bull.registryId : '—';
}
