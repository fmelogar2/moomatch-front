import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { downloadCsv } from '../../../shared/csv';
import { ErrorMessagePipe, formatDateTime, translateReason } from '../../../shared/mating/mating-messages';
import { StatusPillComponent } from '../../../shared/ui/status-pill/status-pill';
import { STATUS_LABEL_KEY, STATUS_TONE } from '../recommendation-status';
import { RecommendationHistoryRow, RecommendationService } from '../recommendation.service';

/** recommendation_history_moomatch prototype (H-3). */
@Component({
  selector: 'app-recommendation-history',
  standalone: true,
  imports: [TranslocoModule, ErrorMessagePipe, RouterLink, StatusPillComponent],
  templateUrl: './recommendation-history.html',
})
export class RecommendationHistoryComponent implements OnInit {
  private readonly service = inject(RecommendationService);
  private readonly transloco = inject(TranslocoService);

  readonly rows = signal<RecommendationHistoryRow[]>([]);
  readonly loading = signal(true);
  readonly error = signal<unknown>(null);
  readonly expandedId = signal<string | null>(null);
  readonly statusTone = STATUS_TONE;
  readonly statusLabelKey = STATUS_LABEL_KEY;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.history().subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err);
      },
    });
  }

  toggle(row: RecommendationHistoryRow): void {
    this.expandedId.set(this.expandedId() === row.id ? null : row.id);
  }

  date(iso: string): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }

  reason(text: string): string {
    return translateReason(this.transloco, text);
  }

  exportCsv(): void {
    const t = (key: string) => this.transloco.translate(key);
    const header = [
      'recommendationHistory.cowId',
      'mating.herd',
      'recommendationHistory.date',
      'recommendationHistory.objective',
      'recommendationHistory.recBull',
      'mating.registryId',
      'mating.fitScore',
      'recommendationHistory.status.label',
      'recommendationHistory.requestedBy',
      'recommendationHistory.confirmedBy',
      'recommendationHistory.discardedBy',
      'recommendationHistory.reason',
    ].map(t);
    downloadCsv('moomatch-recomendaciones.csv', [
      header,
      ...this.rows().map((r) => [
        r.cowIdentifier,
        r.herdName,
        this.date(r.createdAt),
        t(`mating.objective.${r.objective}.title`),
        r.bullName,
        r.bullRegistryId,
        r.fitScore,
        t(STATUS_LABEL_KEY[r.status]),
        r.requestedBy,
        r.confirmedBy,
        r.discardedBy,
        r.discardReason ?? (r.noMatchReason ? this.reason(r.noMatchReason) : null),
      ]),
    ]);
  }
}
