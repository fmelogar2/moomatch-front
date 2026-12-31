import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { ErrorMessagePipe, formatDateTime } from '../../../shared/mating/mating-messages';
import { StatusPillComponent, StatusTone } from '../../../shared/ui/status-pill/status-pill';
import { HerdOptimizationService, OptimizationJob, OptimizationJobWithHerd } from '../herd-optimization.service';

const STATUS_TONE: Record<OptimizationJob['status'], StatusTone> = {
  QUEUED: 'neutral',
  RUNNING: 'info',
  COMPLETE: 'success',
  FAILED: 'error',
};

/** Small landing screen at /herd-optimization — no prototype; a simple list + CTA card (G-1/G-2/G-3). */
@Component({
  selector: 'app-herd-optimization-landing',
  standalone: true,
  imports: [TranslocoModule, ErrorMessagePipe, RouterLink, StatusPillComponent],
  templateUrl: './herd-optimization-landing.html',
})
export class HerdOptimizationLandingComponent implements OnInit {
  private readonly service = inject(HerdOptimizationService);
  private readonly transloco = inject(TranslocoService);

  readonly recentJobs = signal<OptimizationJobWithHerd[]>([]);
  readonly loading = signal(true);
  readonly error = signal<unknown>(null);
  readonly statusTone = STATUS_TONE;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.recentJobs().subscribe({
      next: (jobs) => {
        this.recentJobs.set(jobs);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err);
      },
    });
  }

  date(iso: string | null): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }
}
