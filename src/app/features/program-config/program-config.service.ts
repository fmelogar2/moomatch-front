import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ObjectiveCode } from '../../shared/mating/mating-api.service';

export type TraitWeights = Record<string, number>;

/** ProgramConfigResponse of backoffice-service (BO-CFG-1..3). Thresholds are fractions: 0.0625 is 6.25%. */
export interface ProgramConfig {
  herdId: string;
  inbreedingThreshold: number;
  reliabilityFloor: number;
  youngSireFloor: number;
  objectiveWeightOverrides: Partial<Record<ObjectiveCode, TraitWeights>> | null;
  showWeightsCountry: string;
  /** SHOW weights of showWeightsCountry. */
  showTraitWeights: TraitWeights;
  version: number;
}

export interface UpdateProgramConfigRequest {
  inbreedingThreshold: number;
  reliabilityFloor: number;
  youngSireFloor: number;
  /** Replaces the stored ones, so send back those that were loaded. */
  objectiveWeightOverrides: ProgramConfig['objectiveWeightOverrides'];
  showWeightsCountry: string;
  expectedVersion: number;
}

/** ProgramConfigChangeLog (BO-CFG-4), newest first. */
export interface ProgramConfigChange {
  id: string;
  field: string;
  oldValue: string;
  newValue: string;
  /** User id; see userEmails(). */
  changedBy: string;
  changedAt: string;
}

export interface ShowCountry {
  countryCode: string;
  countryName: string;
}

/** The backend rejected the update because someone saved after this screen loaded (HTTP 409). */
export class ConfigConflictError extends Error {}

@Injectable({ providedIn: 'root' })
export class ProgramConfigService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/backoffice`;

  get(herdId: string): Observable<ProgramConfig> {
    return this.http.get<ProgramConfig>(`${this.base}/herds/${herdId}/program-config`);
  }

  update(herdId: string, request: UpdateProgramConfigRequest): Observable<ProgramConfig> {
    return this.http
      .put<ProgramConfig>(`${this.base}/herds/${herdId}/program-config`, request)
      .pipe(
        catchError((err: unknown) =>
          throwError(() => (err instanceof HttpErrorResponse && err.status === 409 ? new ConfigConflictError() : err)),
        ),
      );
  }

  history(herdId: string): Observable<ProgramConfigChange[]> {
    return this.http.get<ProgramConfigChange[]>(`${this.base}/herds/${herdId}/program-config/history`);
  }

  /** Platform default weights of each objective. */
  defaultWeights(): Observable<Map<ObjectiveCode, TraitWeights>> {
    return this.http
      .get<{ code: ObjectiveCode; traitWeights: TraitWeights }[]>(`${this.base}/breeding-objectives`)
      .pipe(map((objectives) => new Map(objectives.map((o) => [o.code, o.traitWeights]))));
  }

  showCountries(): Observable<ShowCountry[]> {
    return this.http.get<ShowCountry[]>(`${this.base}/show-weight-profiles`);
  }

  /** Emails by user id, to sign the history. Without them the history still shows, unsigned. */
  userEmails(): Observable<Map<string, string>> {
    return this.http.get<{ id: string; email: string }[]>(`${this.base}/users`).pipe(
      map((users) => new Map(users.map((u) => [u.id, u.email]))),
      catchError(() => of(new Map<string, string>())),
    );
  }
}
