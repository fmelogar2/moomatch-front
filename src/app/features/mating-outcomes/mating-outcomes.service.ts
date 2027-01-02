import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export type MatingOutcomeStatus = 'LIVE_BIRTH_HEALTHY' | 'COMPLICATIONS' | 'STILLBORN' | 'ABORTED';
export type CalfSex = 'HEIFER' | 'BULL';

export const OUTCOME_LABEL_KEY: Record<MatingOutcomeStatus, string> = {
  LIVE_BIRTH_HEALTHY: 'matingOutcomes.outcome.liveBirthHealthy',
  COMPLICATIONS: 'matingOutcomes.outcome.complications',
  STILLBORN: 'matingOutcomes.outcome.stillborn',
  ABORTED: 'matingOutcomes.outcome.aborted',
};

/** PendingOutcome of recommendation-api: a confirmed mating without an outcome (H-4). */
export interface PendingMating {
  recommendationId: string;
  cowId: string;
  cowIdentifier: string;
  herdId: string;
  herdName: string;
  bullRegistryId: string | null;
  bullName: string | null;
  fitScore: number | null;
  bullMilkPta: number | null;
  bullProductiveLifePta: number | null;
  /** Null, like the calving date, in old matings whose confirmation time is unknown. */
  confirmedAt: string | null;
  /** YYYY-MM-DD */
  expectedCalvingDate: string | null;
}

export interface LogMatingOutcomeRequest {
  recommendationId: string;
  status: MatingOutcomeStatus;
  /** ISO instant. */
  birthDate: string;
  calfSex: CalfSex | null;
  /** Id of the calf's own cow record, when she already has one. */
  calfId: string | null;
  outcomeNotes: string | null;
}

@Injectable({ providedIn: 'root' })
export class MatingOutcomesService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/mating-outcomes`;

  /** The next to calve first. */
  listPending(): Observable<PendingMating[]> {
    return this.http.get<PendingMating[]>(`${this.base}/pending`);
  }

  /** Also closes the recommendation; 409 when someone logged the outcome before. */
  logOutcome(request: LogMatingOutcomeRequest): Observable<unknown> {
    return this.http.post(this.base, request);
  }
}
