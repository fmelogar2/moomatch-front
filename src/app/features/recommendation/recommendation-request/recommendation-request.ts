import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { Cow, Herd, MatingApiService, OBJECTIVES, ObjectiveCode } from '../../../shared/mating/mating-api.service';
import { ErrorMessagePipe } from '../../../shared/mating/mating-messages';
import { RecommendationService } from '../recommendation.service';

/** F-1/E-4: pick a cow and an objective, and get her ranked bulls. */
@Component({
  selector: 'app-recommendation-request',
  standalone: true,
  imports: [TranslocoModule, ErrorMessagePipe, FormsModule],
  templateUrl: './recommendation-request.html',
})
export class RecommendationRequestComponent implements OnInit {
  private readonly api = inject(MatingApiService);
  private readonly recommendations = inject(RecommendationService);
  private readonly router = inject(Router);

  readonly objectives = OBJECTIVES;
  readonly herds = signal<Herd[]>([]);
  readonly cows = signal<Cow[]>([]);
  readonly loadingHerds = signal(true);
  readonly loadingCows = signal(false);
  readonly requesting = signal(false);
  readonly error = signal<unknown>(null);

  readonly herdId = signal('');
  readonly cowId = signal('');
  readonly objective = signal<ObjectiveCode>('TPI');
  readonly canRequest = computed(() => this.cowId() !== '' && !this.requesting());

  ngOnInit(): void {
    this.api.herds().subscribe({
      next: (herds) => {
        const active = herds.filter((h) => h.status === 'ACTIVE');
        this.herds.set(active);
        this.loadingHerds.set(false);
        if (active.length === 1) {
          this.selectHerd(active[0].id);
        }
      },
      error: (err) => {
        this.loadingHerds.set(false);
        this.error.set(err);
      },
    });
  }

  selectHerd(herdId: string): void {
    this.herdId.set(herdId);
    this.cowId.set('');
    this.cows.set([]);
    this.error.set(null);
    this.loadingCows.set(true);
    this.api.cows(herdId).subscribe({
      next: (cows) => {
        if (this.herdId() !== herdId) {
          return; // another herd was chosen meanwhile
        }
        this.cows.set([...cows].sort((a, b) => a.identifier.localeCompare(b.identifier, undefined, { numeric: true })));
        this.loadingCows.set(false);
      },
      error: (err) => {
        if (this.herdId() !== herdId) {
          return;
        }
        this.loadingCows.set(false);
        this.error.set(err);
      },
    });
  }

  /** Starts from the objective stored with the cow at intake. */
  selectCow(cowId: string): void {
    this.cowId.set(cowId);
    this.error.set(null);
    const own = this.cows().find((c) => c.id === cowId)?.breedingObjective;
    if (own) {
      this.objective.set(own);
    }
  }

  request(): void {
    this.error.set(null);
    this.requesting.set(true);
    this.recommendations.request(this.cowId(), this.objective()).subscribe({
      next: (r) => this.router.navigate(['/recommendations', r.id]),
      error: (err) => {
        this.requesting.set(false);
        this.error.set(err);
      },
    });
  }
}
