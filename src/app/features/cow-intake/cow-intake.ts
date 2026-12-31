import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { SCC_MAX, SCC_MIN, parseCellCount, sccToScs } from './somatic-cells';
import { TraitStandard, idealBand } from './trait-ideal';
import { ConfirmDialogService } from '../../shared/ui/confirm-dialog/confirm-dialog.service';
import { TraitSliderComponent } from '../../shared/ui/trait-slider/trait-slider';
import {
  BreedingObjectiveCode,
  CowIntakePayload,
  CowIntakeService,
  HealthEventInput,
  HealthEventType,
  HealthSeverity,
  HerdOption,
  MeasurementBasis,
  ReproductiveStatusCode,
  TraitCategory,
  TraitDefinition,
} from './cow-intake.service';

type IntakeTab = 'linear' | 'production' | 'reproductive' | 'health';

/** Same ranges the server validates (BulkCowIntakeRequest), checked first so the user sees which field to fix. */
const PRODUCTION_RANGES: { field: keyof CowIntakeComponent['production']; min: number; max: number }[] = [
  { field: 'lactationNumber', min: 1, max: 20 },
  { field: 'daysInMilk', min: 0, max: 1000 },
  { field: 'milkYieldKg', min: 0, max: 100000 },
  { field: 'fatPercent', min: 0, max: 100 },
  { field: 'proteinPercent', min: 0, max: 100 },
  { field: 'solidsPercent', min: 0, max: 100 },
];

const CATEGORY_LABEL_KEY: Record<TraitCategory, string> = {
  FRAME: 'cowIntake.category.frame',
  DAIRY_STRENGTH: 'cowIntake.category.dairyStrength',
  FEET_LEGS: 'cowIntake.category.feetLegs',
  UDDER: 'cowIntake.category.udder',
  BODY_CONDITION: 'cowIntake.category.bodyCondition',
};

/**
 * cow_intake_manual_entry_updated prototype, rebuilt on the canonical 1–9 app-trait-slider scale
 * (not the prototype's 1–50 custom slider), plus three new sections (Production, Reproductive
 * Status, Health Events) that have no prototype of their own — see docs/moomatch-user-stories.md
 * E-6/E-7/E-8.
 */
@Component({
  selector: 'app-cow-intake',
  standalone: true,
  imports: [TranslocoModule, FormsModule, RouterLink, TraitSliderComponent],
  templateUrl: './cow-intake.html',
})
export class CowIntakeComponent implements OnInit {
  private readonly cowIntakeService = inject(CowIntakeService);
  private readonly transloco = inject(TranslocoService);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly traitDefinitions = signal<TraitDefinition[]>([]);
  readonly activeTab = signal<IntakeTab>('linear');
  readonly saving = signal(false);
  readonly herds = signal<HerdOption[]>([]);
  readonly herdsLoadFailed = signal(false);
  /** Transloco key of the save error, or null. */
  readonly saveError = signal<string | null>(null);
  /** Values interpolated into the save error message (field, range, server detail). */
  readonly saveErrorParams = signal<Record<string, string | number>>({});
  /** Identifier of the cow just saved, for the confirmation banner. */
  readonly savedIdentifier = signal<string | null>(null);

  herdId = '';
  /** Traits the user actually moved; untouched sliders are not saved as a classification. */
  private readonly touchedTraits = new Set<string>();

  identifier = '';
  registrationName = '';
  dateOfBirth = '';
  objective: BreedingObjectiveCode = 'TPI';

  traitValues: Record<string, number> = {};

  production = {
    lactationNumber: null as number | null,
    daysInMilk: null as number | null,
    milkYieldKg: null as number | null,
    fatPercent: null as number | null,
    proteinPercent: null as number | null,
    solidsPercent: null as number | null,
    somaticCellScore: null as number | null,
    measurementBasis: 'CURRENT_TEST_DAY' as MeasurementBasis,
  };

  /** Somatic cell count as typed (cells/mL, "125.000"); converted to the score on save. */
  somaticCellCount = '';

  /** Live score shown under the count, or null while the count is blank or not valid. */
  scsPreview(): string | null {
    const count = this.somaticCellCount.trim() ? parseCellCount(this.somaticCellCount) : null;
    return count !== null && count >= SCC_MIN && count <= SCC_MAX
      ? sccToScs(count).toLocaleString(this.transloco.getActiveLang())
      : null;
  }

  reproductiveStatus = {
    status: 'OPEN' as ReproductiveStatusCode,
    lastCalvingDate: null as string | null,
    daysOpen: null as number | null,
  };

  healthEvents: HealthEventInput[] = [];

  pedigree = {
    sireRegistryId: '',
    damRegistryId: '',
    paternalGrandsireRegistryId: '',
    maternalGrandsireRegistryId: '',
  };

  readonly measurementBasisOptions: MeasurementBasis[] = ['CURRENT_TEST_DAY', 'LACTATION_AVERAGE', 'MATURE_EQUIVALENT_305D'];
  readonly reproductiveStatusOptions: ReproductiveStatusCode[] = ['OPEN', 'BRED', 'PREGNANT', 'DRY', 'FRESH'];
  readonly healthEventTypeOptions: HealthEventType[] = [
    'MASTITIS',
    'LAMENESS',
    'KETOSIS',
    'DISPLACED_ABOMASUM',
    'MILK_FEVER',
    'RETAINED_PLACENTA',
    'METRITIS',
    'OTHER',
  ];
  readonly healthSeverityOptions: HealthSeverity[] = ['MILD', 'MODERATE', 'SEVERE'];

  ngOnInit(): void {
    this.cowIntakeService.getTraitDefinitions().subscribe((defs) => {
      this.traitDefinitions.set(defs);
      this.resetTraits();
    });
    this.cowIntakeService.getTraitStandards().subscribe((standards) => {
      this.traitStandards.set(new Map(standards.map((s) => [s.traitCode, s])));
    });
    this.cowIntakeService.listActiveHerds().subscribe({
      next: (herds) => {
        this.herds.set(herds);
        if (herds.length === 1) {
          this.herdId = herds[0].id;
        }
      },
      error: () => this.herdsLoadFailed.set(true),
    });
  }

  private resetTraits(): void {
    this.touchedTraits.clear();
    for (const def of this.traitDefinitions()) {
      this.traitValues[def.traitCode] = 5;
    }
  }

  markTraitTouched(traitCode: string): void {
    this.touchedTraits.add(traitCode);
  }

  get categories(): TraitCategory[] {
    const seen = new Set<TraitCategory>();
    for (const def of this.traitDefinitions()) {
      seen.add(def.category);
    }
    return [...seen];
  }

  traitsFor(category: TraitCategory): TraitDefinition[] {
    return this.traitDefinitions().filter((d) => d.category === category);
  }

  categoryLabelKey(category: TraitCategory): string {
    return CATEGORY_LABEL_KEY[category];
  }

  /** Breed standards by trait code; empty until loaded (or when the server can't be reached). */
  readonly traitStandards = signal<ReadonlyMap<string, TraitStandard>>(new Map());

  sweetSpotFor(traitCode: string): [number, number] | null {
    return idealBand(this.traitStandards().get(traitCode));
  }

  breedAverageFor(traitCode: string): number | null {
    return this.traitStandards().get(traitCode)?.populationMean ?? null;
  }

  /** "Ideal 7 · breed avg 6.9": the exact ideal, not the widened band. */
  idealCaptionFor(traitCode: string): string {
    const standard = this.traitStandards().get(traitCode);
    if (!standard || standard.idealMin === null || standard.idealMax === null) return '';
    const lang = this.transloco.getActiveLang();
    const fmt = (n: number) => n.toLocaleString(lang, { maximumFractionDigits: 1 });
    const ideal =
      standard.idealMin === standard.idealMax
        ? fmt(standard.idealMin)
        : `${fmt(standard.idealMin)}–${fmt(standard.idealMax)}`;
    return standard.populationMean === null
      ? this.transloco.translate('cowIntake.idealCaptionNoMean', { ideal })
      : this.transloco.translate('cowIntake.idealCaption', { ideal, mean: fmt(standard.populationMean) });
  }

  idealSourceFor(traitCode: string): string {
    const standard = this.traitStandards().get(traitCode);
    if (!standard) return '';
    return this.transloco.translate('cowIntake.idealSources', {
      ideal: standard.idealSource ?? '—',
      mean: standard.meanSource ?? '—',
    });
  }

  get classifiedCount(): number {
    return this.touchedTraits.size;
  }

  addHealthEvent(): void {
    this.healthEvents = [...this.healthEvents, { eventType: 'MASTITIS', severity: 'MILD', occurredAt: '' }];
  }

  removeHealthEvent(index: number): void {
    this.healthEvents = this.healthEvents.filter((_, i) => i !== index);
  }

  setTab(tab: IntakeTab): void {
    this.activeTab.set(tab);
  }

  save(): void {
    this.savedIdentifier.set(null);
    const identifier = this.identifier.trim();
    if (!this.herdId) {
      this.saveError.set('cowIntake.errors.herdRequired');
      return;
    }
    if (!identifier) {
      this.saveError.set('cowIntake.errors.identifierRequired');
      return;
    }
    for (const { field, min, max } of PRODUCTION_RANGES) {
      const value = this.production[field] as number | null;
      if (value !== null && (value < min || value > max)) {
        this.saveErrorParams.set({ field: this.transloco.translate('cowIntake.production.' + field), min, max, value });
        this.saveError.set('cowIntake.errors.outOfRange');
        this.activeTab.set('production');
        return;
      }
    }
    let somaticCellScore: number | null = null;
    if (this.somaticCellCount.trim()) {
      const count = parseCellCount(this.somaticCellCount);
      if (count === null || count < SCC_MIN || count > SCC_MAX) {
        const lang = this.transloco.getActiveLang();
        this.saveErrorParams.set({
          field: this.transloco.translate('cowIntake.production.somaticCellCount'),
          min: SCC_MIN.toLocaleString(lang),
          max: SCC_MAX.toLocaleString(lang),
          value: this.somaticCellCount.trim(),
        });
        this.saveError.set('cowIntake.errors.outOfRange');
        this.activeTab.set('production');
        return;
      }
      somaticCellScore = sccToScs(count);
    }
    const daysOpen = this.reproductiveStatus.daysOpen;
    if (daysOpen !== null && (daysOpen < 0 || daysOpen > 1000)) {
      this.saveErrorParams.set({ field: this.transloco.translate('cowIntake.reproductive.daysOpen'), min: 0, max: 1000, value: daysOpen });
      this.saveError.set('cowIntake.errors.outOfRange');
      this.activeTab.set('reproductive');
      return;
    }
    if (this.healthEvents.some((event) => !event.occurredAt)) {
      this.saveError.set('cowIntake.errors.healthDateRequired');
      this.activeTab.set('health');
      return;
    }
    this.saveError.set(null);
    this.saveErrorParams.set({});
    this.saving.set(true);
    const linearClassifications: Record<string, number> = {};
    for (const code of this.touchedTraits) {
      linearClassifications[code] = this.traitValues[code];
    }
    this.cowIntakeService
      .submitIntake(this.herdId, {
        identifier,
        registrationName: this.registrationName.trim() || null,
        dateOfBirth: this.dateOfBirth || null,
        objective: this.objective,
        linearClassifications,
        production: { ...this.production, somaticCellScore },
        reproductiveStatus: { ...this.reproductiveStatus },
        healthEvents: this.healthEvents.map((event) => ({ ...event })),
        pedigree: this.pedigreeInput(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.savedIdentifier.set(identifier);
          this.resetForm();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          const detail = typeof err.error?.message === 'string' ? err.error.message : '';
          this.saveErrorParams.set({ detail });
          this.saveError.set(
            err.status === 409
              ? 'cowIntake.errors.conflict'
              : err.status === 400
                ? detail ? 'cowIntake.errors.invalidDetail' : 'cowIntake.errors.invalid'
                : err.status === 0
                  ? 'cowIntake.errors.network'
                  : 'cowIntake.errors.server',
          );
        },
      });
  }

  /** Blank IDs are unknown ancestors; no ancestor at all is sent as null. */
  private pedigreeInput(): CowIntakePayload['pedigree'] {
    const clean = (v: string) => v.trim().toUpperCase() || null;
    const pedigree = {
      sireRegistryId: clean(this.pedigree.sireRegistryId),
      damRegistryId: clean(this.pedigree.damRegistryId),
      paternalGrandsireRegistryId: clean(this.pedigree.paternalGrandsireRegistryId),
      maternalGrandsireRegistryId: clean(this.pedigree.maternalGrandsireRegistryId),
    };
    return Object.values(pedigree).some((v) => v !== null) ? pedigree : null;
  }

  /** "Clear form" button: starts the cow over, keeping the herd and objective, after confirming. */
  async clearForm(): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: this.transloco.translate('cowIntake.clearConfirm.title'),
      message: this.transloco.translate('cowIntake.clearConfirm.message'),
      confirmLabel: this.transloco.translate('cowIntake.clearConfirm.confirm'),
      cancelLabel: this.transloco.translate('cowIntake.clearConfirm.cancel'),
      tone: 'danger',
    });
    if (!confirmed) return;
    this.saveError.set(null);
    this.saveErrorParams.set({});
    this.savedIdentifier.set(null);
    this.resetForm();
  }

  /** Clears the cow's own data and keeps the herd and objective, so the next cow is quick to enter. */
  private resetForm(): void {
    this.identifier = '';
    this.registrationName = '';
    this.dateOfBirth = '';
    this.resetTraits();
    this.production = {
      lactationNumber: null,
      daysInMilk: null,
      milkYieldKg: null,
      fatPercent: null,
      proteinPercent: null,
      solidsPercent: null,
      somaticCellScore: null,
      measurementBasis: 'CURRENT_TEST_DAY',
    };
    this.somaticCellCount = '';
    this.reproductiveStatus = { status: 'OPEN', lastCalvingDate: null, daysOpen: null };
    this.healthEvents = [];
    this.pedigree = { sireRegistryId: '', damRegistryId: '', paternalGrandsireRegistryId: '', maternalGrandsireRegistryId: '' };
    this.activeTab.set('linear');
  }
}
