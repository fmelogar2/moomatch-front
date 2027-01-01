import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { forkJoin, map, of, switchMap } from 'rxjs';
import { downloadCsv } from '../../../shared/csv';
import { Bull, Cow, MatingApiService, TraitExplanation } from '../../../shared/mating/mating-api.service';
import { ErrorMessagePipe, formatDateTime, formatPercent, translateReason } from '../../../shared/mating/mating-messages';
import { kinshipGapKey } from '../../../shared/mating/kinship-gap';
import { TraitExplanationsComponent } from '../../../shared/mating/trait-explanations';
import { StatCardComponent } from '../../../shared/ui/stat-card/stat-card';
import { HerdOptimizationService, MatingPlan, OptimizationJob } from '../herd-optimization.service';

export interface AssignmentRow {
  cowId: string;
  cow: string;
  bullName: string;
  registryId: string;
  fitScore: number | null;
  inbreeding: number | null;
  /** i18n key saying whose pedigree line is missing when there is no inbreeding figure. */
  kinshipGap: string;
  explanation: TraitExplanation[];
}

export interface UnassignedRow {
  cowId: string;
  cow: string;
  reason: string;
}

const POLL_MS = 3000;

/** Joins the plan (ids only) with the names of its cows and bulls. A cow deleted since then keeps her id. */
export function toRows(plan: MatingPlan, cows: Cow[], bulls: Map<string, Bull>): { assigned: AssignmentRow[]; unassigned: UnassignedRow[] } {
  const names = new Map(cows.map((c) => [c.id, c.identifier]));
  const cowById = new Map(cows.map((c) => [c.id, c]));
  const byCow = (a: { cow: string }, b: { cow: string }) => a.cow.localeCompare(b.cow, undefined, { numeric: true });
  const assigned = Object.entries(plan.assignments).map(([cowId, bullId]): AssignmentRow => {
    const bull = bulls.get(bullId);
    const detail = plan.details?.[cowId];
    return {
      cowId,
      cow: names.get(cowId) ?? cowId,
      bullName: bull?.name || bull?.registryId || bullId,
      registryId: bull?.registryId ?? '—',
      fitScore: detail?.fitScore ?? null,
      inbreeding: detail?.inbreedingCoefficient ?? null,
      kinshipGap: kinshipGapKey(cowById.get(cowId)?.pedigree, bull?.pedigree),
      explanation: detail?.explanation ?? [],
    };
  });
  const unassigned = Object.entries(plan.details ?? {})
    .filter(([cowId]) => !(cowId in plan.assignments))
    .map(([cowId, detail]): UnassignedRow => ({ cowId, cow: names.get(cowId) ?? cowId, reason: detail.unassignedReason ?? '' }));
  return { assigned: assigned.sort(byCow), unassigned: unassigned.sort(byCow) };
}

/** whole_herd_mating_plan_results prototype (G-2/G-3). */
@Component({
  selector: 'app-herd-optimization-results',
  standalone: true,
  imports: [TranslocoModule, ErrorMessagePipe, RouterLink, StatCardComponent, TraitExplanationsComponent],
  templateUrl: './herd-optimization-results.html',
})
export class HerdOptimizationResultsComponent implements OnInit, OnDestroy {
  private readonly api = inject(MatingApiService);
  private readonly service = inject(HerdOptimizationService);
  private readonly route = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  readonly job = signal<OptimizationJob | null>(null);
  readonly plan = signal<MatingPlan | null>(null);
  readonly assigned = signal<AssignmentRow[]>([]);
  readonly unassigned = signal<UnassignedRow[]>([]);
  readonly error = signal<unknown>(null);
  readonly expandedCowId = signal<string | null>(null);

  readonly inProgress = computed(() => ['QUEUED', 'RUNNING'].includes(this.job()?.status ?? ''));
  /** Average over the matings where it could be calculated; null when none could. */
  readonly averageInbreeding = computed(() => {
    const known = this.assigned().map((r) => r.inbreeding).filter((v): v is number => v !== null);
    return known.length === 0 ? null : known.reduce((a, b) => a + b, 0) / known.length;
  });
  readonly withoutInbreeding = computed(() => this.assigned().filter((r) => r.inbreeding === null).length);

  readonly formatPercent = formatPercent;

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.timer);
  }

  load(): void {
    this.error.set(null);
    this.service
      .job(this.route.snapshot.paramMap.get('jobId') ?? '')
      .pipe(
        switchMap((job) => {
          if (job.status !== 'COMPLETE') {
            return of({ job, plan: null, cows: [] as Cow[], bulls: new Map<string, Bull>() });
          }
          return forkJoin({ plan: this.service.planOf(job), cows: this.api.cows(job.herdId) }).pipe(
            switchMap(({ plan, cows }) =>
              this.api.bullsById(Object.values(plan?.assignments ?? {})).pipe(map((bulls) => ({ job, plan, cows, bulls }))),
            ),
          );
        }),
      )
      .subscribe({
        next: ({ job, plan, cows, bulls }) => {
          if (plan) {
            const rows = toRows(plan, cows, bulls);
            this.assigned.set(rows.assigned);
            this.unassigned.set(rows.unassigned);
          }
          this.plan.set(plan);
          this.job.set(job);
          if (this.inProgress() && !this.destroyed) {
            this.timer = setTimeout(() => this.load(), POLL_MS);
          }
        },
        error: (err) => this.error.set(err),
      });
  }

  toggle(cowId: string): void {
    this.expandedCowId.set(this.expandedCowId() === cowId ? null : cowId);
  }

  date(iso: string | null): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }

  reason(text: string): string {
    return translateReason(this.transloco, text);
  }

  exportCsv(): void {
    const t = (key: string) => this.transloco.translate(key);
    downloadCsv('moomatch-plan-de-cruzamiento.csv', [
      ['mating.cow', 'mating.bull', 'mating.registryId', 'herdOptimizationResults.expInbreeding', 'mating.fitScore', 'herdOptimizationResults.unassignedReason'].map(t),
      ...this.assigned().map((r) => [r.cow, r.bullName, r.registryId, formatPercent(r.inbreeding), r.fitScore, null]),
      ...this.unassigned().map((r) => [r.cow, null, null, null, null, this.reason(r.reason)]),
    ]);
  }
}
