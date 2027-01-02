import { Component, computed, input } from '@angular/core';
import { TranslocoModule } from '@jsverse/transloco';
import { TraitExplanation } from './mating-api.service';

/** Objective weights that are not linear type traits (scoring-engine MeritCode). */
const MERITS = new Set(['INDEX', 'MILK', 'FAT', 'PROTEIN', 'SCS', 'DPR', 'PL']);
/** Bulls are evaluated for these, but the cow intake does not capture them, so `trait.*` has no name. */
const TRAITS_NOT_CAPTURED = new Set(['RUMP_WIDTH', 'CENTRAL_LIGAMENT', 'FRONT_TEAT_POSITION', 'REAR_TEAT_POSITION', 'UDDER_BALANCE']);

/** i18n key with the name of a trait or merit code. */
export function traitNameKey(code: string): string {
  return MERITS.has(code) || TRAITS_NOT_CAPTURED.has(code) ? `mating.trait.${code}` : `trait.${code}.name`;
}

export interface ExplanationView {
  kind: 'corrects' | 'improves' | 'watch';
  icon: string;
  nameKey: string;
  /** Null when the service gives no note about the cow (index and PTAs without records). */
  cowKey: string | null;
  bullKey: string;
  z: string | null;
}

export function toExplanationView(e: TraitExplanation): ExplanationView {
  const kind = e.description.startsWith('Watch') ? 'watch' : e.description.startsWith('Corrects') ? 'corrects' : 'improves';
  const merit = MERITS.has(e.traitCode);
  const deficiency = e.cowDeficiencyZ;
  const cow = deficiency === null ? 'unknown' : deficiency >= 0.5 ? 'weaker' : deficiency <= -0.5 ? 'stronger' : 'average';
  const z = e.bullContributionZ;
  return {
    kind,
    icon: kind === 'watch' ? 'warning' : kind === 'corrects' ? 'check_circle' : 'trending_up',
    nameKey: traitNameKey(e.traitCode),
    cowKey: merit && cow === 'unknown' ? null : `mating.explanation.${merit ? 'cowMerit' : 'cowTrait'}.${cow}`,
    bullKey: merit ? 'mating.explanation.bullMerit' : 'mating.explanation.bullTrait',
    z: z === null ? null : (z > 0 ? '+' : '') + z.toFixed(1),
  };
}

/** "Why this bull": benefits first, then the points to watch, in the user's language. */
@Component({
  selector: 'app-trait-explanations',
  standalone: true,
  imports: [TranslocoModule],
  template: `
    <ul class="space-y-sm">
      @for (e of views(); track $index) {
        <li class="flex gap-md items-start p-sm">
          <span class="material-symbols-outlined mt-1" [class]="e.kind === 'watch' ? 'text-error' : 'text-secondary'">{{ e.icon }}</span>
          <div>
            <span class="font-body-md text-body-md font-bold text-on-surface block">
              {{ 'mating.explanation.' + e.kind | transloco: { trait: (e.nameKey | transloco) } }}
            </span>
            <span class="font-body-sm text-body-sm text-on-surface-variant">
              @if (e.cowKey) {
                {{ e.cowKey | transloco }}
              }
              @if (e.z !== null) {
                {{ e.bullKey | transloco: { z: e.z } }}
              }
            </span>
          </div>
        </li>
      } @empty {
        <li class="p-sm font-body-sm text-body-sm text-on-surface-variant">{{ 'mating.explanation.none' | transloco }}</li>
      }
    </ul>
  `,
})
export class TraitExplanationsComponent {
  readonly items = input.required<TraitExplanation[]>();
  readonly views = computed(() => this.items().map(toExplanationView));
}
