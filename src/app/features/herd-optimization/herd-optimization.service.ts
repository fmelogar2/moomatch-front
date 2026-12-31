import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Herd, MatingApiService, ObjectiveCode, TraitExplanation } from '../../shared/mating/mating-api.service';

/** HerdOptimizationJob (G-1/G-2). */
export interface OptimizationJob {
  id: string;
  herdId: string;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETE' | 'FAILED';
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface OptimizationJobWithHerd extends OptimizationJob {
  herdName: string;
}

/** What the plan says about one cow: her bull and why, or the reason she has none. */
export interface PlanDetail {
  bullId?: string;
  fitScore?: number;
  inbreedingCoefficient?: number | null;
  explanation?: TraitExplanation[];
  unassignedReason?: string;
}

/** HerdMatingPlan (G-3). `details` is null in plans made before it existed. */
export interface MatingPlan {
  id: string;
  herdId: string;
  jobId: string;
  assignments: Record<string, string>;
  details: Record<string, PlanDetail> | null;
  aggregateFitScore: number;
  generatedAt: string;
}

/** BullUsageCap (G-4), as bull-pool-service returns it. */
export interface UsageCap {
  id: { bullId: string; herdId: string; season: string };
  maxMatings: number;
  currentAssignedCount: number;
}

@Injectable({ providedIn: 'root' })
export class HerdOptimizationService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(MatingApiService);
  private readonly base = `${environment.apiBaseUrl}/herd-optimization`;

  /** Runs of every herd the user can see, newest first. */
  recentJobs(): Observable<OptimizationJobWithHerd[]> {
    return this.api.herds().pipe(
      switchMap((herds) => (herds.length === 0 ? of([]) : forkJoin(herds.map((h) => this.jobsOf(h))))),
      map((byHerd) => byHerd.flat().sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))),
    );
  }

  private jobsOf(herd: Herd): Observable<OptimizationJobWithHerd[]> {
    return this.http
      .get<OptimizationJob[]>(`${this.base}/herds/${herd.id}/jobs`)
      .pipe(map((jobs) => jobs.map((job) => ({ ...job, herdName: herd.name }))));
  }

  job(jobId: string): Observable<OptimizationJob> {
    return this.http.get<OptimizationJob>(`${this.base}/jobs/${jobId}`);
  }

  /** The plan a run produced; null when it produced none. */
  planOf(job: OptimizationJob): Observable<MatingPlan | null> {
    return this.http
      .get<MatingPlan[]>(`${this.base}/herds/${job.herdId}/mating-plans`)
      .pipe(map((plans) => plans.find((p) => p.jobId === job.id) ?? null));
  }

  /** The server runs the optimization before answering, so this can take a while on a large herd. */
  start(herdId: string, objective: ObjectiveCode): Observable<OptimizationJob> {
    return this.http.post<OptimizationJob>(`${this.base}/herds/${herdId}/jobs`, { objective });
  }

  usageCaps(herdId: string): Observable<UsageCap[]> {
    return this.http.get<UsageCap[]>(`${environment.apiBaseUrl}/bulls/usage-caps`, { params: { herdId } });
  }

  saveUsageCap(bullId: string, herdId: string, season: string, maxMatings: number): Observable<UsageCap> {
    return this.http.put<UsageCap>(`${environment.apiBaseUrl}/bulls/${bullId}/usage-caps`, { herdId, season, maxMatings });
  }

  /** 0-1: the herd's own maximum, set in the program configuration. */
  inbreedingThreshold(herdId: string): Observable<number> {
    return this.http
      .get<{ inbreedingThreshold: number }>(`${environment.apiBaseUrl}/backoffice/herds/${herdId}/program-config`)
      .pipe(map((config) => config.inbreedingThreshold));
  }
}

/** The cap in force per bull. Seasons are free text; as in the scoring engine, the last in order counts. */
export function currentCaps(caps: UsageCap[]): Map<string, UsageCap> {
  const current = new Map<string, UsageCap>();
  for (const cap of caps) {
    const known = current.get(cap.id.bullId);
    if (!known || cap.id.season >= known.id.season) {
      current.set(cap.id.bullId, cap);
    }
  }
  return current;
}
