import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, of, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ComparisonMethod, ObjectiveCode, ReliabilityTier, TraitExplanation } from '../../shared/mating/mating-api.service';

export type RecommendationStatus = 'DRAFT' | 'SCORED' | 'REVIEWED' | 'CONFIRMED' | 'DISCARDED' | 'NO_MATCH' | 'CLOSED';

export interface RecommendationCandidate {
  bullId: string;
  /** 0-100; 50 is a bull that neither helps nor hurts this cow. */
  fitScore: number;
  explanation: TraitExplanation[];
  comparisonMethod: ComparisonMethod;
  environmentCaveat: boolean;
  /** 0-1; null when the pedigrees on file do not allow calculating it. */
  inbreedingCoefficient: number | null;
  reliabilityTier: ReliabilityTier;
  /** 0-1: share of the objective's weight for which the bull has data. */
  dataCoverage: number | null;
}

/** RecommendationResponse of recommendation-api; candidates come best first. */
export interface Recommendation {
  id: string;
  cowId: string;
  objective: ObjectiveCode;
  status: RecommendationStatus;
  noMatchReason: string | null;
  candidates: RecommendationCandidate[];
  confirmedBullId: string | null;
  discardReason: string | null;
  constraintsApplied: { inbreedingThreshold?: number } | null;
  createdAt: string;
}

/** RecommendationHistoryEntry: one line of the farm's history (H-3). */
export interface RecommendationHistoryRow {
  id: string;
  cowIdentifier: string;
  herdName: string;
  objective: ObjectiveCode;
  status: RecommendationStatus;
  createdAt: string;
  /** Confirmed bull, or the best candidate while none is confirmed. */
  bullRegistryId: string | null;
  bullName: string | null;
  fitScore: number | null;
  requestedBy: string | null;
  reviewedBy: string | null;
  confirmedBy: string | null;
  discardedBy: string | null;
  discardReason: string | null;
  noMatchReason: string | null;
  correlationId: string;
  configVersion: number;
  scoringVersion: string;
  bullPoolVersion: string;
}

@Injectable({ providedIn: 'root' })
export class RecommendationService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/recommendations`;

  /** F-1. The same cow, objective and data give the existing recommendation instead of a new one. */
  request(cowId: string, objective: ObjectiveCode): Observable<Recommendation> {
    return this.http.post<Recommendation>(this.base, { cowId, objective });
  }

  get(id: string): Observable<Recommendation> {
    return this.http.get<Recommendation>(`${this.base}/${id}`);
  }

  history(): Observable<RecommendationHistoryRow[]> {
    return this.http.get<RecommendationHistoryRow[]>(this.base);
  }

  /** H-1. */
  confirm(recommendation: Recommendation, bullId: string): Observable<Recommendation> {
    return this.reviewed(recommendation).pipe(
      switchMap(() => this.http.put<Recommendation>(`${this.base}/${recommendation.id}/confirm`, { bullId })),
    );
  }

  /** H-2. */
  discard(recommendation: Recommendation, reason: string): Observable<Recommendation> {
    return this.reviewed(recommendation).pipe(
      switchMap(() => this.http.put<Recommendation>(`${this.base}/${recommendation.id}/discard`, { reason })),
    );
  }

  /** Deciding on this screen is the review: the API only confirms or discards a REVIEWED one. */
  private reviewed(recommendation: Recommendation): Observable<Recommendation> {
    return recommendation.status === 'SCORED'
      ? this.http.put<Recommendation>(`${this.base}/${recommendation.id}/review`, null)
      : of(recommendation);
  }
}
