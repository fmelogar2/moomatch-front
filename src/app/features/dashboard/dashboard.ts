import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import type { EChartsOption } from 'echarts';
import { FarmService } from '../../core/farm.service';
import { ErrorMessagePipe, formatDateTime } from '../../shared/mating/mating-messages';
import { EChartComponent } from '../../shared/ui/echart/echart';
import { StatCardComponent } from '../../shared/ui/stat-card/stat-card';
import { OUTCOME_LABEL_KEY } from '../mating-outcomes/mating-outcomes.service';
import { Activity, Dashboard, DashboardService, MonthlyMatings } from './dashboard.service';

const ACTIVITY_STYLE: Record<Activity['type'], { icon: string; tone: string }> = {
  COWS_ADDED: { icon: 'add_circle', tone: 'bg-surface-container-highest text-on-surface-variant' },
  MATING_CONFIRMED: { icon: 'done_all', tone: 'bg-secondary-container text-on-secondary-container' },
  MATING_DISCARDED: { icon: 'block', tone: 'bg-surface-container-highest text-on-surface-variant' },
  OUTCOME_LOGGED: { icon: 'event_available', tone: 'bg-secondary-container text-on-secondary-container' },
  PLAN_COMPLETE: { icon: 'science', tone: 'bg-secondary-container text-on-secondary-container' },
  PLAN_FAILED: { icon: 'warning', tone: 'bg-error-container text-on-error-container' },
};

/** dashboard_moomatch_updated prototype (HERD-6), on the farm's own data. */
@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [TranslocoModule, ErrorMessagePipe, RouterLink, StatCardComponent, EChartComponent],
  templateUrl: './dashboard.html',
})
export class DashboardComponent implements OnInit {
  private readonly service = inject(DashboardService);
  private readonly transloco = inject(TranslocoService);
  private readonly farmService = inject(FarmService);
  readonly router = inject(Router);
  readonly farm = this.farmService.farm;

  readonly data = signal<Dashboard | null>(null);
  readonly loading = signal(true);
  readonly error = signal<unknown>(null);
  readonly activityStyle = ACTIVITY_STYLE;

  /** Emits when the texts arrive and on a language change, so the chart follows both. */
  private readonly texts = toSignal(this.transloco.selectTranslation());
  readonly hasMatings = computed(() => this.data()?.monthlyMatings.some((m) => m.confirmed > 0) ?? false);
  readonly chartOptions = computed<EChartsOption>(() => {
    this.texts();
    return this.chart(this.data()?.monthlyMatings ?? []);
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.service.get().subscribe({
      next: (data) => {
        this.data.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err);
      },
    });
  }

  private chart(months: MonthlyMatings[]): EChartsOption {
    const lang = this.transloco.getActiveLang();
    const label = new Intl.DateTimeFormat(lang, { month: 'short', year: '2-digit', timeZone: 'UTC' });
    const fitScore = this.transloco.translate('mating.fitScore');
    return {
      grid: { left: 32, right: 16, top: 24, bottom: 24 },
      tooltip: {
        trigger: 'axis',
        formatter: (params) => {
          const m = months[(Array.isArray(params) ? params[0] : params).dataIndex];
          return m.averageFitScore === null ? `${m.confirmed}` : `${m.confirmed} · ${fitScore} ${m.averageFitScore}`;
        },
      },
      xAxis: { type: 'category', data: months.map((m) => label.format(new Date(`${m.month}-01T00:00:00Z`))), axisLine: { lineStyle: { color: '#c4c6cf' } } },
      yAxis: { type: 'value', minInterval: 1, axisLine: { show: false }, splitLine: { lineStyle: { color: '#e0e3e5' } } },
      series: [{ type: 'bar', data: months.map((m) => m.confirmed), barMaxWidth: 28, itemStyle: { color: '#127f45', borderRadius: [4, 4, 0, 0] } }],
    };
  }

  percent(part: number, total: number): number {
    return total > 0 ? Math.round((part / total) * 100) : 0;
  }

  activityText(a: Activity): string {
    const key =
      a.type === 'COWS_ADDED' && a.cowIdentifier ? 'COW_ADDED'
      : a.type === 'MATING_CONFIRMED' && !a.bullName ? 'MATING_CONFIRMED_NO_BULL'
      : a.type;
    return this.transloco.translate(`dashboard.activity.${key}`, {
      count: a.count,
      cow: a.cowIdentifier,
      bull: a.bullName,
      herd: a.herdName,
      outcome: a.outcome && this.transloco.translate(OUTCOME_LABEL_KEY[a.outcome]),
    });
  }

  date(iso: string): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }

  goToNewRun(): void {
    this.router.navigateByUrl('/herd-optimization/setup');
  }
}
