import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { CowIntakeService, CowSummary, HerdOption } from '../cow-intake/cow-intake.service';

/** Cows of a herd, each linking to her record screen (/cows/:cowId) to view or edit her data. */
@Component({
  selector: 'app-cow-list',
  standalone: true,
  imports: [FormsModule, RouterLink, TranslocoModule],
  templateUrl: './cow-list.html',
})
export class CowListComponent implements OnInit {
  private readonly service = inject(CowIntakeService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly herds = signal<HerdOption[] | null>(null);
  readonly herdsError = signal(false);
  readonly herdId = signal('');
  readonly cows = signal<CowSummary[] | null>(null);
  readonly cowsError = signal(false);
  readonly search = signal('');

  readonly visibleCows = computed(() => {
    const query = this.search().trim().toLowerCase();
    const cows = [...(this.cows() ?? [])].sort((a, b) =>
      a.identifier.localeCompare(b.identifier, undefined, { numeric: true }),
    );
    return query
      ? cows.filter(
          (c) => c.identifier.toLowerCase().includes(query) || (c.registrationName ?? '').toLowerCase().includes(query),
        )
      : cows;
  });

  ngOnInit(): void {
    this.service.listHerds().subscribe({
      next: (herds) => {
        this.herds.set(herds);
        const wanted = this.route.snapshot.queryParamMap.get('herdId');
        const active = herds.filter((h) => h.status === 'ACTIVE');
        const initial = herds.find((h) => h.id === wanted) ?? (active.length === 1 ? active[0] : null);
        if (initial) this.selectHerd(initial.id);
      },
      error: () => this.herdsError.set(true),
    });
  }

  selectHerd(herdId: string): void {
    this.herdId.set(herdId);
    this.cows.set(null);
    this.cowsError.set(false);
    this.router.navigate([], { queryParams: { herdId }, replaceUrl: true });
    this.service.listCows(herdId).subscribe({
      next: (cows) => this.cows.set(cows),
      error: () => this.cowsError.set(true),
    });
  }

  /** Which ancestors are on file, as i18n keys. */
  ancestors(cow: CowSummary): string[] {
    const p = cow.pedigree;
    return [
      p?.sireRegistryId ? 'cowList.pedigree.sire' : null,
      p?.damRegistryId ? 'cowList.pedigree.dam' : null,
      p?.paternalGrandsireRegistryId ? 'cowList.pedigree.pgs' : null,
      p?.maternalGrandsireRegistryId ? 'cowList.pedigree.mgs' : null,
    ].filter((k): k is string => k !== null);
  }
}
