import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { Cow, MatingApiService } from '../../shared/mating/mating-api.service';
import { ErrorMessagePipe, formatDate, formatDateTime } from '../../shared/mating/mating-messages';
import { CalfSex, MatingOutcomeStatus, MatingOutcomesService, PendingMating } from './mating-outcomes.service';

/** mating_outcomes_moomatch prototype (H-4): confirmed matings and the form that closes each one. */
@Component({
  selector: 'app-mating-outcomes',
  standalone: true,
  imports: [TranslocoModule, FormsModule, ErrorMessagePipe],
  templateUrl: './mating-outcomes.html',
})
export class MatingOutcomesComponent implements OnInit {
  private readonly service = inject(MatingOutcomesService);
  private readonly api = inject(MatingApiService);
  private readonly transloco = inject(TranslocoService);

  readonly pending = signal<PendingMating[]>([]);
  readonly selected = signal<PendingMating | null>(null);
  /** Cows of the selected mating's herd that could be the calf: all but the dam. */
  readonly calfOptions = signal<Cow[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<unknown>(null);
  readonly saving = signal(false);
  readonly saveError = signal<unknown>(null);
  /** i18n key of what is missing in the form. */
  readonly problem = signal<string | null>(null);
  readonly savedFor = signal<string | null>(null);
  readonly alreadyLogged = signal(false);

  status: MatingOutcomeStatus = 'LIVE_BIRTH_HEALTHY';
  birthDate = '';
  calfSex: CalfSex | null = null;
  calfIdentifier = '';
  notes = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.service.listPending().subscribe({
      next: (rows) => {
        this.pending.set(rows);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.loadError.set(err);
      },
    });
  }

  select(mating: PendingMating): void {
    if (this.saving() || this.selected()?.recommendationId === mating.recommendationId) {
      return; // keeps what is already typed for this mating
    }
    this.selected.set(mating);
    this.status = 'LIVE_BIRTH_HEALTHY';
    this.birthDate = '';
    this.calfSex = null;
    this.calfIdentifier = '';
    this.notes = '';
    this.problem.set(null);
    this.saveError.set(null);
    this.savedFor.set(null);
    this.alreadyLogged.set(false);
    this.calfOptions.set([]);
    this.api.cows(mating.herdId).subscribe({
      next: (cows) => {
        if (this.selected()?.recommendationId === mating.recommendationId) {
          this.calfOptions.set(cows.filter((c) => c.id !== mating.cowId));
        }
      },
      error: () => undefined, // the calf is optional; typing one then says it was not found
    });
  }

  alive(): boolean {
    return this.status === 'LIVE_BIRTH_HEALTHY' || this.status === 'COMPLICATIONS';
  }

  saveOutcome(): void {
    const mating = this.selected();
    if (!mating) {
      return;
    }
    const typed = this.alive() ? this.calfIdentifier.trim().toLowerCase() : '';
    const calf = typed ? this.calfOptions().find((c) => c.identifier.toLowerCase() === typed) : undefined;
    this.saveError.set(null);
    this.problem.set(
      !this.birthDate || this.birthDate > this.today() ? 'matingOutcomes.missingDate'
      : this.alive() && !this.calfSex ? 'matingOutcomes.missingSex'
      : typed && !calf ? 'matingOutcomes.calfNotFound'
      : null,
    );
    if (this.problem()) {
      return;
    }
    this.saving.set(true);
    this.service
      .logOutcome({
        recommendationId: mating.recommendationId,
        status: this.status,
        birthDate: `${this.birthDate}T00:00:00Z`,
        calfSex: this.status === 'ABORTED' ? null : this.calfSex,
        calfId: calf?.id ?? null,
        outcomeNotes: this.notes.trim() || null,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.savedFor.set(mating.cowIdentifier);
          this.pending.update((rows) => rows.filter((p) => p.recommendationId !== mating.recommendationId));
          this.selected.set(null);
        },
        error: (err) => {
          this.saving.set(false);
          if (err instanceof HttpErrorResponse && err.status === 409) {
            this.alreadyLogged.set(true);
            this.selected.set(null);
            this.load();
          } else {
            this.saveError.set(err);
          }
        },
      });
  }

  /** The user's own calendar day, YYYY-MM-DD. */
  today(): string {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  }

  overdue(mating: PendingMating): boolean {
    return mating.expectedCalvingDate !== null && mating.expectedCalvingDate < this.today();
  }

  bullName(mating: PendingMating): string {
    return mating.bullName || mating.bullRegistryId || '—';
  }

  signed(value: number | null): string {
    return value === null ? '—' : `${value > 0 ? '+' : ''}${value}`;
  }

  date(date: string | null): string {
    return formatDate(date, this.transloco.getActiveLang());
  }

  dateTime(iso: string | null): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }
}
