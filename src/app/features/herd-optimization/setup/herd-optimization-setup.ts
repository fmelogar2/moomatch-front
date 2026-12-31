import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { concat, defer, finalize, forkJoin, last, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth.service';
import { Bull, Herd, MatingApiService, OBJECTIVES, ObjectiveCode } from '../../../shared/mating/mating-api.service';
import { ErrorMessagePipe, formatPercent } from '../../../shared/mating/mating-messages';
import { HerdOptimizationService, UsageCap, currentCaps } from '../herd-optimization.service';

/** One bull of the pool with this herd's cap (G-4). */
export interface PoolRow {
  bull: Bull;
  cap: UsageCap | null;
  /** What the input shows; null = no limit. */
  maxMatings: number | null;
}

const VISIBLE_ROWS = 25;

/**
 * whole_herd_optimization_setup prototype (G-1). DEVIATION: rendered inside the standard
 * AppShell sidenav layout rather than the prototype's standalone top-nav variant, for consistency
 * with every other screen (decided up front — see task brief).
 */
@Component({
  selector: 'app-herd-optimization-setup',
  standalone: true,
  imports: [TranslocoModule, ErrorMessagePipe, FormsModule],
  templateUrl: './herd-optimization-setup.html',
})
export class HerdOptimizationSetupComponent implements OnInit {
  private readonly api = inject(MatingApiService);
  private readonly service = inject(HerdOptimizationService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly objectives = OBJECTIVES;
  readonly objective = signal<ObjectiveCode>('TPI');
  readonly herds = signal<Herd[]>([]);
  readonly herdId = signal('');
  readonly cowCount = signal(0);
  readonly pool = signal<PoolRow[]>([]);
  readonly inbreedingThreshold = signal<number | null>(null);
  readonly loading = signal(true);
  readonly ready = signal(false);
  readonly starting = signal(false);
  readonly error = signal<unknown>(null);
  readonly search = signal('');

  /** Only a farm admin may change usage caps; the API enforces it too. */
  readonly canEditCaps = computed(() => this.auth.profile()?.role === 'FARM_ADMIN');
  readonly matchingRows = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.pool().filter(({ bull }) =>
      [bull.name, bull.registryId, bull.naabCode].some((value) => value?.toLowerCase().includes(text)),
    );
  });
  readonly visibleRows = computed(() => this.matchingRows().slice(0, VISIBLE_ROWS));
  /** Bulls with doses, or whose stock nobody recorded (the optimizer does not limit those). */
  readonly availableBulls = computed(() => this.pool().filter(({ bull }) => bull.semenInventory !== 0).length);
  readonly recordedStraws = computed(() => {
    const known = this.pool().filter(({ bull }) => bull.semenInventory !== null);
    return known.length === 0 ? null : known.reduce((sum, { bull }) => sum + (bull.semenInventory ?? 0), 0);
  });

  readonly formatPercent = formatPercent;

  ngOnInit(): void {
    this.api.herds().subscribe({
      next: (herds) => {
        const active = herds.filter((h) => h.status === 'ACTIVE');
        this.herds.set(active);
        this.loading.set(false);
        const asked = this.route.snapshot.queryParamMap.get('herdId');
        const initial = active.find((h) => h.id === asked) ?? (active.length === 1 ? active[0] : undefined);
        if (initial) {
          this.selectHerd(initial.id);
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err);
      },
    });
  }

  selectHerd(herdId: string): void {
    this.herdId.set(herdId);
    this.ready.set(false);
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      cows: this.api.cows(herdId),
      bulls: this.api.bulls(),
      caps: this.service.usageCaps(herdId),
      threshold: this.service.inbreedingThreshold(herdId),
    }).subscribe({
      next: ({ cows, bulls, caps, threshold }) => {
        if (this.herdId() !== herdId) {
          return; // another herd was chosen meanwhile
        }
        const inForce = currentCaps(caps);
        this.cowCount.set(cows.length);
        this.inbreedingThreshold.set(threshold);
        this.pool.set(
          bulls
            .map((bull) => {
              const cap = inForce.get(bull.id) ?? null;
              return { bull, cap, maxMatings: cap?.maxMatings ?? null };
            })
            // Bulls this herd already limits go first, then by name.
            .sort(
              (a, b) =>
                Number(b.cap !== null) - Number(a.cap !== null) ||
                (a.bull.name ?? a.bull.registryId).localeCompare(b.bull.name ?? b.bull.registryId),
            ),
        );
        this.loading.set(false);
        this.ready.set(true);
      },
      error: (err) => {
        if (this.herdId() !== herdId) {
          return;
        }
        this.loading.set(false);
        this.error.set(err);
      },
    });
  }

  /** A saved cap can be changed but the API cannot remove it, so an emptied one goes back to its value. */
  setMaxMatings(row: PoolRow, input: HTMLInputElement): void {
    const value = input.value.trim() === '' ? NaN : Number(input.value);
    if (Number.isInteger(value) && value >= 0) {
      row.maxMatings = value;
    } else {
      row.maxMatings = row.cap?.maxMatings ?? null;
      input.value = row.maxMatings === null ? '' : String(row.maxMatings);
    }
  }

  /** Saves the changed caps first, because the optimizer reads them from the bull pool. */
  start(): void {
    const herdId = this.herdId();
    this.error.set(null);
    this.starting.set(true);
    const saves = this.pool()
      .filter((row) => row.maxMatings !== null && row.maxMatings !== (row.cap?.maxMatings ?? null))
      .map((row) =>
        this.service.saveUsageCap(row.bull.id, herdId, row.cap?.id.season ?? String(new Date().getFullYear()), row.maxMatings!),
      );
    const run = defer(() => this.service.start(herdId, this.objective()));
    (saves.length === 0 ? run : concat(...saves).pipe(last(), switchMap(() => run)))
      .pipe(finalize(() => this.starting.set(false)))
      .subscribe({
        next: (job) => this.router.navigate(['/herd-optimization/results', job.id]),
        error: (err) => this.error.set(err),
      });
  }
}
