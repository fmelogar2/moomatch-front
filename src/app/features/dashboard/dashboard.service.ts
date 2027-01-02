import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MatingOutcomeStatus } from '../mating-outcomes/mating-outcomes.service';

/** The newest whole-herd plan of one active herd. */
export interface HerdPlan {
  jobId: string;
  herdName: string;
  generatedAt: string;
  /** Every cow the run looked at, assigned or not. */
  cows: number;
  assignedCows: number;
  bulls: number;
  averageFitScore: number;
}

export interface MonthlyMatings {
  /** YYYY-MM */
  month: string;
  confirmed: number;
  /** Null in a month without confirmed matings. */
  averageFitScore: number | null;
}

/** Only the fields that apply to the type are set. */
export interface Activity {
  type: 'COWS_ADDED' | 'MATING_CONFIRMED' | 'MATING_DISCARDED' | 'OUTCOME_LOGGED' | 'PLAN_COMPLETE' | 'PLAN_FAILED';
  occurredAt: string;
  actor: string | null;
  herdName: string;
  cowIdentifier: string | null;
  bullName: string | null;
  outcome: MatingOutcomeStatus | null;
  count: number | null;
}

/** DashboardResponse of recommendation-api (HERD-6), limited to the herds the user can see. */
export interface Dashboard {
  totalCows: number;
  cowsAddedLast30Days: number;
  pendingDecisions: number;
  pendingOutcomes: number;
  latestPlans: HerdPlan[];
  /** 12 months, oldest first. */
  monthlyMatings: MonthlyMatings[];
  /** Newest first. */
  recentActivity: Activity[];
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);

  get(): Observable<Dashboard> {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
    return this.http.get<Dashboard>(`${environment.apiBaseUrl}/dashboard`, { params: { zone } });
  }
}
