import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { Observable, forkJoin, map, switchMap } from 'rxjs';
import { Bull, Cow, MatingApiService, bullLabel } from '../../../shared/mating/mating-api.service';
import { ErrorMessagePipe, formatDateTime, formatPercent, translateReason } from '../../../shared/mating/mating-messages';
import { TraitExplanationsComponent } from '../../../shared/mating/trait-explanations';
import { CandidateCardComponent } from '../../../shared/ui/candidate-card/candidate-card';
import { kinshipGapKey } from '../../../shared/mating/kinship-gap';
import { ConfirmDialogService } from '../../../shared/ui/confirm-dialog/confirm-dialog.service';
import { ReliabilityBandComponent } from '../../../shared/ui/reliability-band/reliability-band';
import { StatusPillComponent } from '../../../shared/ui/status-pill/status-pill';
import { STATUS_LABEL_KEY, STATUS_TONE } from '../recommendation-status';
import { Recommendation, RecommendationService } from '../recommendation.service';

/** recommendation_analysis_updated prototype (F-2..F-5, H-1/H-2) for one stored recommendation. */
@Component({
  selector: 'app-recommendation-analysis',
  standalone: true,
  imports: [
    TranslocoModule,
    ErrorMessagePipe,
    FormsModule,
    RouterLink,
    CandidateCardComponent,
    ReliabilityBandComponent,
    StatusPillComponent,
    TraitExplanationsComponent,
  ],
  templateUrl: './recommendation-analysis.html',
})
export class RecommendationAnalysisComponent implements OnInit {
  private readonly api = inject(MatingApiService);
  private readonly service = inject(RecommendationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly transloco = inject(TranslocoService);

  readonly recommendation = signal<Recommendation | null>(null);
  readonly cow = signal<Cow | null>(null);
  readonly bulls = signal<Map<string, Bull>>(new Map());
  readonly selectedBullId = signal<string | null>(null);
  readonly loadError = signal<unknown>(null);
  readonly actionError = signal<unknown>(null);
  readonly saving = signal(false);
  readonly discarding = signal(false);
  discardReason = '';

  readonly candidate = computed(
    () => this.recommendation()?.candidates.find((c) => c.bullId === this.selectedBullId()) ?? null,
  );
  readonly bull = computed(() => this.bulls().get(this.selectedBullId() ?? '') ?? null);
  /** The country whose evaluation the bull's data come from, as an i18n key. */
  readonly evaluationCountryKey = computed(() => {
    const body = this.bull()?.evaluatingBody;
    return body ? `recommendationAnalysis.evaluationCountry.${body}` : 'recommendationAnalysis.evaluationCountry.unknown';
  });
  /** Only a recommendation still waiting for a decision can be confirmed or discarded. */
  readonly open = computed(() => ['SCORED', 'REVIEWED'].includes(this.recommendation()?.status ?? ''));

  readonly bullLabel = bullLabel;
  readonly formatPercent = formatPercent;
  readonly statusTone = STATUS_TONE;
  readonly statusLabelKey = STATUS_LABEL_KEY;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loadError.set(null);
    const id = this.route.snapshot.paramMap.get('recommendationId') ?? '';
    this.service
      .get(id)
      .pipe(
        switchMap((recommendation) =>
          forkJoin({
            cow: this.api.cow(recommendation.cowId),
            bulls: this.api.bullsById(recommendation.candidates.map((c) => c.bullId)),
          }).pipe(map((names) => ({ recommendation, ...names }))),
        ),
      )
      .subscribe({
        next: ({ recommendation, cow, bulls }) => {
          this.cow.set(cow);
          this.bulls.set(bulls);
          this.recommendation.set(recommendation);
          this.selectedBullId.set(recommendation.confirmedBullId ?? recommendation.candidates[0]?.bullId ?? null);
        },
        error: (err) => this.loadError.set(err),
      });
  }

  date(iso: string): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }

  reason(text: string): string {
    return translateReason(this.transloco, text);
  }

  ptaMilk(): string {
    const milk = this.bull()?.ptaValues?.['MILK'];
    return milk === undefined || milk === null ? '—' : `${milk > 0 ? '+' : ''}${milk}`;
  }

  /** Why the selected bull has no inbreeding figure: whose pedigree line is missing. */
  kinshipGap(): string {
    return kinshipGapKey(this.cow()?.pedigree, this.bull()?.pedigree);
  }

  /** Width of the inbreeding bar; the threshold is the herd's own at the time of scoring. */
  inbreedingBar(coefficient: number, threshold: number): number {
    return threshold > 0 ? Math.min(100, (coefficient / threshold) * 100) : 100;
  }

  async confirmMating(): Promise<void> {
    const recommendation = this.recommendation();
    const bullId = this.selectedBullId();
    if (!recommendation || !bullId) {
      return;
    }
    const confirmed = await this.confirmDialog.confirm({
      title: this.transloco.translate('recommendationAnalysis.confirmMating'),
      message: this.transloco.translate('recommendationAnalysis.confirmQuestion', {
        bull: bullLabel(this.bull()),
        cow: this.cow()?.identifier,
      }),
      confirmLabel: this.transloco.translate('recommendationAnalysis.confirm'),
      cancelLabel: this.transloco.translate('common.cancel'),
    });
    if (confirmed) {
      this.save(this.service.confirm(recommendation, bullId));
    }
  }

  discard(): void {
    const recommendation = this.recommendation();
    const reason = this.discardReason.trim();
    if (recommendation && reason) {
      this.save(this.service.discard(recommendation, reason));
    }
  }

  private save(change: Observable<Recommendation>): void {
    this.actionError.set(null);
    this.saving.set(true);
    change.subscribe({
      next: () => this.router.navigateByUrl('/recommendations/history'),
      error: (err) => {
        this.saving.set(false);
        this.actionError.set(err);
        this.load(); // the review step may have been saved, or someone else decided first
      },
    });
  }
}
