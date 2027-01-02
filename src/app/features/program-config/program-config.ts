import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { Herd, MatingApiService, OBJECTIVES, ObjectiveCode } from '../../shared/mating/mating-api.service';
import { ErrorMessagePipe, formatDateTime, formatPercent } from '../../shared/mating/mating-messages';
import { traitNameKey } from '../../shared/mating/trait-explanations';
import {
  ConfigConflictError,
  ProgramConfig,
  ProgramConfigChange,
  ProgramConfigService,
  ShowCountry,
  TraitWeights,
} from './program-config.service';

/** 0.0625 -> 6.25. Rounded because 0.07 * 100 is 7.000000000000001. */
export function toPercent(fraction: number): number {
  return Math.round(fraction * 10000) / 100;
}

/** 6.25 -> 0.0625, with the four decimals the backend stores. */
export function toFraction(percent: number): number {
  return Math.round(percent * 100) / 10000;
}

/** Alpha-2 codes of the countries with a scorecard: the browser only translates country names from these. */
const ALPHA2: Record<string, string> = {
  AUS: 'AU', BEL: 'BE', CAN: 'CA', COL: 'CO', HRV: 'HR', CZE: 'CZ', FRA: 'FR', DEU: 'DE', HUN: 'HU', ITA: 'IT', JPN: 'JP', LVA: 'LV',
  MEX: 'MX', NLD: 'NL', PRT: 'PT', ZAF: 'ZA', KOR: 'KR', SVK: 'SK', ESP: 'ES', SWE: 'SE', CHE: 'CH', GBR: 'GB', USA: 'US',
};

/** program_configuration_moomatch prototype (BO-CFG-1..4): one herd's thresholds, weights and change history. */
@Component({
  selector: 'app-program-config',
  standalone: true,
  imports: [TranslocoModule, FormsModule, ErrorMessagePipe],
  templateUrl: './program-config.html',
})
export class ProgramConfigComponent implements OnInit {
  private readonly service = inject(ProgramConfigService);
  private readonly api = inject(MatingApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);

  readonly objectives = OBJECTIVES;
  readonly nameKey = traitNameKey;

  readonly isAdmin = signal(false);
  readonly herds = signal<Herd[]>([]);
  readonly herdId = signal('');
  readonly config = signal<ProgramConfig | null>(null);
  readonly history = signal<ProgramConfigChange[]>([]);
  readonly countries = signal<ShowCountry[]>([]);
  private readonly defaults = signal(new Map<ObjectiveCode, TraitWeights>());
  private readonly emails = signal(new Map<string, string>());

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<unknown>(null);
  readonly conflict = signal(false);
  readonly saved = signal(false);

  // The form, in percent.
  readonly inbreedingThreshold = signal(0);
  readonly reliabilityFloor = signal(0);
  readonly youngSireFloor = signal(0);
  readonly showCountry = signal('');
  readonly activeObjective = signal<ObjectiveCode>('TPI');

  readonly dirty = computed(() => {
    const cfg = this.config();
    return (
      cfg !== null &&
      (this.inbreedingThreshold() !== toPercent(cfg.inbreedingThreshold) ||
        this.reliabilityFloor() !== toPercent(cfg.reliabilityFloor) ||
        this.youngSireFloor() !== toPercent(cfg.youngSireFloor) ||
        this.showCountry() !== cfg.showWeightsCountry)
    );
  });
  readonly bandsValid = computed(() => this.youngSireFloor() <= this.reliabilityFloor());
  readonly canSave = computed(() => this.dirty() && this.bandsValid() && !this.saving());

  /** Where the weights of the chosen objective come from, in the scoring engine's own order. */
  readonly weightSource = computed<'own' | 'country' | 'default'>(() => {
    const own = this.config()?.objectiveWeightOverrides?.[this.activeObjective()];
    return own && Object.keys(own).length > 0 ? 'own' : this.activeObjective() === 'SHOW' ? 'country' : 'default';
  });
  /** The server works out the weights of a country, so a newly chosen one has none until it is saved. */
  readonly weightsAwaitSave = computed(
    () => this.weightSource() === 'country' && this.showCountry() !== this.config()?.showWeightsCountry,
  );
  /** Share of each trait, largest first. */
  readonly weights = computed(() => {
    const cfg = this.config();
    const objective = this.activeObjective();
    const weights = {
      own: cfg?.objectiveWeightOverrides?.[objective],
      country: cfg?.showTraitWeights,
      default: this.defaults().get(objective),
    }[this.weightSource()];
    const entries = Object.entries(weights ?? {});
    const total = entries.reduce((sum, [, w]) => sum + w, 0);
    return entries
      .map(([code, w]) => ({ code, percent: total > 0 ? Math.round((w / total) * 1000) / 10 : 0 }))
      .sort((a, b) => b.percent - a.percent);
  });

  ngOnInit(): void {
    const admin = this.auth.profile()?.role === 'FARM_ADMIN';
    this.isAdmin.set(admin);
    if (!admin) {
      this.router.navigateByUrl('/dashboard');
      return;
    }
    this.loadAll();
  }

  /** What does not depend on the herd, then the first active herd. */
  loadAll(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      herds: this.api.herds(),
      defaults: this.service.defaultWeights(),
      countries: this.service.showCountries(),
      emails: this.service.userEmails(),
    }).subscribe({
      next: ({ herds, defaults, countries, emails }) => {
        this.herds.set(herds);
        this.defaults.set(defaults);
        this.countries.set(countries);
        this.emails.set(emails);
        const first = herds.find((h) => h.status === 'ACTIVE') ?? herds[0];
        if (first) {
          this.selectHerd(first.id);
        } else {
          this.loading.set(false);
        }
      },
      error: (err) => this.fail(err),
    });
  }

  selectHerd(herdId: string): void {
    this.herdId.set(herdId);
    this.conflict.set(false);
    this.saved.set(false);
    this.loadHerd();
  }

  private loadHerd(): void {
    const herdId = this.herdId();
    this.loading.set(true);
    this.error.set(null);
    this.config.set(null);
    forkJoin({ config: this.service.get(herdId), history: this.service.history(herdId) }).subscribe({
      next: ({ config, history }) => {
        if (this.herdId() !== herdId) {
          return; // another herd was chosen meanwhile
        }
        this.show(config);
        this.history.set(history);
        this.loading.set(false);
      },
      error: (err) => {
        if (this.herdId() === herdId) {
          this.fail(err);
        }
      },
    });
  }

  private fail(err: unknown): void {
    this.loading.set(false);
    this.error.set(err);
  }

  private show(config: ProgramConfig): void {
    this.config.set(config);
    this.inbreedingThreshold.set(toPercent(config.inbreedingThreshold));
    this.reliabilityFloor.set(toPercent(config.reliabilityFloor));
    this.youngSireFloor.set(toPercent(config.youngSireFloor));
    this.showCountry.set(config.showWeightsCountry);
  }

  save(): void {
    const cfg = this.config();
    if (!cfg || !this.canSave()) {
      return;
    }
    this.conflict.set(false);
    this.saved.set(false);
    this.error.set(null);
    this.saving.set(true);
    this.service
      .update(cfg.herdId, {
        inbreedingThreshold: toFraction(this.inbreedingThreshold()),
        reliabilityFloor: toFraction(this.reliabilityFloor()),
        youngSireFloor: toFraction(this.youngSireFloor()),
        objectiveWeightOverrides: cfg.objectiveWeightOverrides,
        showWeightsCountry: this.showCountry(),
        expectedVersion: cfg.version,
      })
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.show(updated);
          this.saved.set(true);
          // The save itself succeeded: a history that does not load keeps the previous lines.
          this.service.history(cfg.herdId).subscribe({ next: (h) => this.history.set(h), error: () => undefined });
        },
        error: (err) => {
          this.saving.set(false);
          if (err instanceof ConfigConflictError) {
            this.conflict.set(true);
            this.loadHerd();
          } else {
            this.error.set(err);
          }
        },
      });
  }

  retry(): void {
    if (this.herdId()) {
      this.loadHerd();
    } else {
      this.loadAll();
    }
  }

  discard(): void {
    const cfg = this.config();
    if (cfg) {
      this.show(cfg);
    }
  }

  historyValue(change: ProgramConfigChange, value: string): string {
    return change.field === 'showWeightsCountry'
      ? this.countryName(value)
      : (formatPercent(Number(value)) ?? value);
  }

  /** In the user's language; the backend only has the English name. */
  countryName(code: string): string {
    const alpha2 = ALPHA2[code];
    const translated = alpha2 && new Intl.DisplayNames(this.transloco.getActiveLang(), { type: 'region' }).of(alpha2);
    return translated || (this.countries().find((c) => c.countryCode === code)?.countryName ?? code);
  }

  historyAuthor(change: ProgramConfigChange): string {
    return this.emails().get(change.changedBy) ?? '—';
  }

  date(iso: string): string {
    return formatDateTime(iso, this.transloco.getActiveLang());
  }
}
