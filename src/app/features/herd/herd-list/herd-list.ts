import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { StatusPillComponent } from '../../../shared/ui/status-pill/status-pill';
import { HerdListItem, HerdListService, MANAGEMENT_SYSTEMS, ManagementSystem } from './herd-list.service';

/** Herd management (HERD-1/2/3/6) backed by Cow Profile Service /api/herds. */
@Component({
  selector: 'app-herd-list',
  standalone: true,
  imports: [TranslocoModule, FormsModule, StatusPillComponent],
  templateUrl: './herd-list.html',
})
export class HerdListComponent implements OnInit {
  private readonly herdListService = inject(HerdListService);
  protected readonly router = inject(Router);

  protected readonly managementSystems = MANAGEMENT_SYSTEMS;

  readonly herds = signal<HerdListItem[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);

  readonly showCreateForm = signal(false);
  readonly saving = signal(false);
  /** Transloco key of the create-form error, or null. */
  readonly createError = signal<string | null>(null);

  newName = '';
  newManagementSystem: ManagementSystem | '' = '';
  newRegion = '';

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.herdListService.list().subscribe({
      next: (herds) => {
        this.herds.set(herds);
        this.loading.set(false);
      },
      error: () => {
        this.herds.set([]);
        this.loadError.set(true);
        this.loading.set(false);
      },
    });
  }

  openCreateForm(): void {
    this.newName = '';
    this.newManagementSystem = '';
    this.newRegion = '';
    this.createError.set(null);
    this.showCreateForm.set(true);
  }

  cancelCreate(): void {
    this.showCreateForm.set(false);
  }

  submitCreate(): void {
    const name = this.newName.trim();
    if (!name) {
      this.createError.set('herdList.create.errors.nameRequired');
      return;
    }
    if (!this.newManagementSystem) {
      this.createError.set('herdList.create.errors.managementSystemRequired');
      return;
    }
    this.createError.set(null);
    this.saving.set(true);
    this.herdListService
      .create({ name, managementSystem: this.newManagementSystem, region: this.newRegion.trim() || null })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.showCreateForm.set(false);
          this.load();
        },
        error: (err: HttpErrorResponse) => {
          this.saving.set(false);
          this.createError.set(
            err.status === 0
              ? 'herdList.create.errors.network'
              : err.status === 400
                ? 'herdList.create.errors.invalid'
                : 'herdList.create.errors.server',
          );
        },
      });
  }

  openHerd(herd: HerdListItem): void {
    // No single-herd detail screen in this phase's scope; whole-herd optimization is the closest
    // downstream action available today.
    this.router.navigate(['/herd-optimization/setup'], { queryParams: { herdId: herd.id } });
  }
}
