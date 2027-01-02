import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TraitStandard } from './trait-ideal';

/** TraitDefinition (docs/moomatch-HLD.md) — canonical WHFF 1–9 scale, seeded in V2__seed_reference_data.sql. */
export type TraitCategory = 'FRAME' | 'DAIRY_STRENGTH' | 'FEET_LEGS' | 'UDDER' | 'BODY_CONDITION';

export interface TraitDefinition {
  traitCode: string;
  category: TraitCategory;
  lowLabel: string;
  midLabel: string;
  highLabel: string;
}

export type BreedingObjectiveCode = 'TPI' | 'FERTILITY' | 'HEALTH' | 'MILK' | 'SHOW';

export type MeasurementBasis = 'CURRENT_TEST_DAY' | 'LACTATION_AVERAGE' | 'MATURE_EQUIVALENT_305D';

/** ProductionRecord (docs/moomatch-HLD.md Data Model → Cow & Herd), E-6. */
export interface ProductionRecordInput {
  lactationNumber: number | null;
  daysInMilk: number | null;
  milkYieldKg: number | null;
  fatPercent: number | null;
  proteinPercent: number | null;
  solidsPercent: number | null;
  somaticCellScore: number | null;
  measurementBasis: MeasurementBasis;
}

export type ReproductiveStatusCode = 'OPEN' | 'BRED' | 'PREGNANT' | 'DRY' | 'FRESH';

/** ReproductiveStatus (docs/moomatch-HLD.md Data Model → Cow & Herd), E-7. */
export interface ReproductiveStatusInput {
  /** null = not recorded (bulk import leaves it blank rather than assuming OPEN). */
  status: ReproductiveStatusCode | null;
  lastCalvingDate: string | null;
  daysOpen: number | null;
}

export type HealthEventType =
  | 'MASTITIS'
  | 'LAMENESS'
  | 'KETOSIS'
  | 'DISPLACED_ABOMASUM'
  | 'MILK_FEVER'
  | 'RETAINED_PLACENTA'
  | 'METRITIS'
  | 'OTHER';
export type HealthSeverity = 'MILD' | 'MODERATE' | 'SEVERE';

/** HealthRecord (docs/moomatch-HLD.md Data Model → Cow & Herd), E-8. */
export interface HealthEventInput {
  eventType: HealthEventType;
  severity: HealthSeverity | null;
  occurredAt: string;
}

/** Registry IDs of the parents and grandsires (e.g. HO840003283437601); null = unknown. */
export interface PedigreeInput {
  sireRegistryId: string | null;
  damRegistryId: string | null;
  paternalGrandsireRegistryId: string | null;
  maternalGrandsireRegistryId: string | null;
}

/** CowProfile + LinearClassification[] intake payload (E-2). */
export interface CowIntakePayload {
  identifier: string;
  registrationName: string | null;
  dateOfBirth: string | null;
  objective: BreedingObjectiveCode;
  linearClassifications: Record<string, number>;
  production: ProductionRecordInput;
  reproductiveStatus: ReproductiveStatusInput;
  healthEvents: HealthEventInput[];
  /** Null when no ancestor is known. */
  pedigree: PedigreeInput | null;
}

const TRAIT_DEFINITIONS: TraitDefinition[] = [
  { traitCode: 'STATURE', category: 'FRAME', lowLabel: 'Short', midLabel: 'Intermediate', highLabel: 'Tall' },
  { traitCode: 'CHEST_WIDTH', category: 'FRAME', lowLabel: 'Narrow', midLabel: 'Intermediate', highLabel: 'Wide' },
  { traitCode: 'BODY_DEPTH', category: 'FRAME', lowLabel: 'Shallow', midLabel: 'Intermediate', highLabel: 'Deep' },
  { traitCode: 'RUMP_ANGLE', category: 'FRAME', lowLabel: 'High pins', midLabel: 'Level', highLabel: 'Extreme slope' },
  { traitCode: 'RIB_STRUCTURE', category: 'DAIRY_STRENGTH', lowLabel: 'Lacks angularity', midLabel: 'Intermediate', highLabel: 'Very angular' },
  { traitCode: 'FOOT_ANGLE', category: 'FEET_LEGS', lowLabel: 'Very low angle', midLabel: 'Intermediate', highLabel: 'Very steep' },
  { traitCode: 'REAR_LEGS_SET', category: 'FEET_LEGS', lowLabel: 'Straight', midLabel: 'Intermediate', highLabel: 'Sickle' },
  { traitCode: 'LOCOMOTION', category: 'FEET_LEGS', lowLabel: 'Short stride, severe abduction', midLabel: 'Intermediate', highLabel: 'Long stride, no abduction' },
  { traitCode: 'FORE_UDDER_ATTACHMENT', category: 'UDDER', lowLabel: 'Weak and loose', midLabel: 'Intermediate', highLabel: 'Extremely strong and tight' },
  { traitCode: 'UDDER_DEPTH', category: 'UDDER', lowLabel: 'Below hock', midLabel: 'Intermediate', highLabel: 'Shallow' },
  { traitCode: 'REAR_UDDER_HEIGHT', category: 'UDDER', lowLabel: 'Very low', midLabel: 'Intermediate', highLabel: 'High' },
  { traitCode: 'TEAT_LENGTH', category: 'UDDER', lowLabel: 'Short', midLabel: 'Intermediate', highLabel: 'Long' },
  { traitCode: 'BODY_CONDITION_SCORE', category: 'BODY_CONDITION', lowLabel: 'Poor', midLabel: 'Intermediate', highLabel: 'Grossly fat' },
];

/** Trait codes in canonical display order (same order as TRAIT_DEFINITIONS). */
export const TRAIT_CODES: readonly string[] = TRAIT_DEFINITIONS.map((d) => d.traitCode);

/** Outcome of a bulk import (POST /api/cows/bulk). */
export interface BulkIntakeResult {
  created: { identifier: string; cowId: string }[];
  /** Identifiers skipped because the herd already has them. */
  duplicates: string[];
}

/** One cow of a herd list (subset of CowProfile). */
export interface CowSummary {
  id: string;
  herdId: string;
  identifier: string;
  registrationName: string | null;
  dateOfBirth: string | null;
  breedingObjective: BreedingObjectiveCode | null;
  dataSource: string | null;
  pedigree: PedigreeInput | null;
}

/** GET /api/cows/{id}/details — the cow's current values and health history. */
export interface CowDetails {
  cow: CowSummary;
  linearClassifications: Record<string, number>;
  production: (Omit<ProductionRecordInput, 'measurementBasis'> & { measurementBasis: MeasurementBasis | null }) | null;
  /** Dates as ISO instants. */
  reproductiveStatus: { status: ReproductiveStatusCode; lastCalvingDate: string | null; daysOpen: number | null } | null;
  healthEvents: { id: string; eventType: HealthEventType; severity: HealthSeverity | null; occurredAt: string }[];
}

/**
 * What a pedigree code stands for in the bull catalog (POST /cows/reference/bull-lookup). registryId
 * is what the server stores: the bull's registration number when identified, otherwise the code as typed.
 */
export interface BullMatch {
  code: string;
  registryId: string;
  name: string | null;
  identified: boolean;
}

/** The key the server matches a typed pedigree code by. */
export function pedigreeCodeKey(value: string | null | undefined): string {
  return (value ?? '').trim().toUpperCase();
}

/** A herd cows can be imported into (subset of HerdProfile). */
export interface HerdOption {
  id: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
}

@Injectable({ providedIn: 'root' })
export class CowIntakeService {
  private readonly http = inject(HttpClient);

  /** GET /api/reference/trait-definitions (mock; seeded from V2__seed_reference_data.sql). */
  getTraitDefinitions(): Observable<TraitDefinition[]> {
    return of(TRAIT_DEFINITIONS);
  }

  /** Breed ideal and average per trait, from the WHFF edition scoring uses. Empty if unavailable. */
  /** Matches for the distinct non-blank codes; an empty list needs no request. */
  lookupBulls(codes: string[]): Observable<BullMatch[]> {
    const distinct = [...new Set(codes.map(pedigreeCodeKey).filter((c) => c !== ''))];
    if (distinct.length === 0) return of([]);
    return this.http.post<BullMatch[]>(`${environment.apiBaseUrl}/cows/reference/bull-lookup`, { codes: distinct });
  }

  getTraitStandards(): Observable<TraitStandard[]> {
    return this.http
      .get<{ traits?: TraitStandard[] }>(`${environment.apiBaseUrl}/cows/reference/whff-editions/current`)
      .pipe(
        map((edition) => edition.traits ?? []),
        catchError(() => of([])),
      );
  }

  /**
   * POST /api/cows/manual — saves the cow with its classification, production, reproductive status
   * and health events in one transaction (E-2). Answers 409 when the herd already has the identifier.
   */
  submitIntake(herdId: string, payload: CowIntakePayload): Observable<{ cowId: string }> {
    const { healthEvents, ...cow } = payload;
    return this.http.post<{ cowId: string }>(`${environment.apiBaseUrl}/cows/manual`, { herdId, cow, healthEvents });
  }

  /** PUT /api/cows/{id} — saves the record screen's edits; health events are added, not replaced. */
  updateCow(cowId: string, payload: CowIntakePayload): Observable<CowDetails> {
    const { healthEvents, ...cow } = payload;
    return this.http.put<CowDetails>(`${environment.apiBaseUrl}/cows/${cowId}`, { cow, healthEvents });
  }

  getCowDetails(cowId: string): Observable<CowDetails> {
    return this.http.get<CowDetails>(`${environment.apiBaseUrl}/cows/${cowId}/details`);
  }

  listCows(herdId: string): Observable<CowSummary[]> {
    return this.http.get<CowSummary[]>(`${environment.apiBaseUrl}/cows`, { params: { herdId } });
  }

  /** Every herd of the user's farm, inactive ones too (their cows can still be looked up). */
  listHerds(): Observable<HerdOption[]> {
    return this.http.get<HerdOption[]>(`${environment.apiBaseUrl}/herds`);
  }

  /** Active herds of the user's farm (GET /api/herds). */
  listActiveHerds(): Observable<HerdOption[]> {
    return this.http
      .get<HerdOption[]>(`${environment.apiBaseUrl}/herds`)
      .pipe(map((herds) => herds.filter((h) => h.status === 'ACTIVE')));
  }

  /**
   * POST /api/cows/bulk — all new cows are saved, or none on error. Health events are not part of
   * the file format; see docs/cow-import-format.md.
   */
  submitBulkIntake(herdId: string, payloads: CowIntakePayload[]): Observable<BulkIntakeResult> {
    const cows = payloads.map(({ healthEvents: _, ...cow }) => cow);
    return this.http.post<BulkIntakeResult>(`${environment.apiBaseUrl}/cows/bulk`, { herdId, cows });
  }
}
