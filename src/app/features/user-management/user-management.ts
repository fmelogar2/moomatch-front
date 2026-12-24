import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { AuthService, UserRole } from '../../core/auth.service';
import { ConfirmDialogService } from '../../shared/ui/confirm-dialog/confirm-dialog.service';
import { StatusPillComponent, StatusTone } from '../../shared/ui/status-pill/status-pill';
import { Observable, of, switchMap } from 'rxjs';
import { assignableHerds, HerdAccessView, herdAccessView, HerdOption, toggleHerd } from './herd-access';
import { InvitationSummary, UserManagementService, UserStatus, UserSummary } from './user-management.service';

const STATUS_TONE: Record<UserStatus, StatusTone> = {
  ACTIVE: 'success',
  DEACTIVATED: 'neutral',
  PENDING_INVITE: 'warning',
};

const STATUS_LABEL_KEY: Record<UserStatus, string> = {
  ACTIVE: 'userManagement.status.active',
  DEACTIVATED: 'userManagement.status.deactivated',
  PENDING_INVITE: 'userManagement.status.pending',
};

/** user_management_moomatch prototype (BO-USER-1..5) — real HTTP against backoffice-service, gated to FARM_ADMIN. */
@Component({
  selector: 'app-user-management',
  standalone: true,
  imports: [TranslocoModule, FormsModule, DatePipe, StatusPillComponent],
  templateUrl: './user-management.html',
})
export class UserManagementComponent implements OnInit {
  private readonly service = inject(UserManagementService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmDialogService);

  readonly isAdmin = signal(false);
  readonly users = signal<UserSummary[]>([]);
  readonly invitations = signal<InvitationSummary[]>([]);
  readonly showInviteForm = signal(false);
  readonly editingUserId = signal<string | null>(null);
  readonly herds = signal<HerdOption[]>([]);
  /** Set when the server refuses a herd assignment, so the admin knows nothing was saved. */
  readonly herdError = signal(false);

  inviteEmail = '';
  inviteRole: UserRole = 'BREEDER_TECHNICIAN';
  editRole: UserRole = 'BREEDER_TECHNICIAN';
  inviteHerds: string[] = [];
  editHerds: string[] = [];

  ngOnInit(): void {
    const admin = this.auth.profile()?.role === 'FARM_ADMIN';
    this.isAdmin.set(admin);
    if (!admin) {
      this.router.navigateByUrl('/dashboard');
      return;
    }
    this.reload();
  }

  private reload(): void {
    this.service.list().subscribe((users) => this.users.set(users));
    this.service.listInvitations().subscribe((invitations) => this.invitations.set(invitations));
    this.service.listHerds().subscribe({ next: (herds) => this.herds.set(herds), error: () => this.herds.set([]) });
  }

  herdAccess(user: UserSummary): HerdAccessView {
    return herdAccessView(user.role, user.herdAccess, this.herds());
  }

  herdChoices(assigned: readonly string[]): HerdOption[] {
    return assignableHerds(this.herds(), assigned);
  }

  toggleInviteHerd(herdId: string): void {
    this.inviteHerds = toggleHerd(this.inviteHerds, herdId);
  }

  toggleEditHerd(herdId: string): void {
    this.editHerds = toggleHerd(this.editHerds, herdId);
  }

  get activeCount(): number {
    return this.users().filter((u) => u.status === 'ACTIVE').length;
  }

  get pendingCount(): number {
    return this.invitations().filter((i) => i.status === 'PENDING').length;
  }

  toneFor(status: UserStatus): StatusTone {
    return STATUS_TONE[status];
  }

  labelKeyFor(status: UserStatus): string {
    return STATUS_LABEL_KEY[status];
  }

  initials(email: string): string {
    return email.slice(0, 2).toUpperCase();
  }

  toggleInviteForm(): void {
    this.showInviteForm.set(!this.showInviteForm());
  }

  sendInvite(): void {
    if (!this.inviteEmail) {
      return;
    }
    // HERD-4: a technician is invited with the herds they will work with; an admin sees all.
    const herdScope = this.inviteRole === 'BREEDER_TECHNICIAN' ? this.inviteHerds : null;
    this.service.invite({ email: this.inviteEmail, role: this.inviteRole, herdScope }).subscribe(() => {
      this.inviteEmail = '';
      this.inviteHerds = [];
      this.showInviteForm.set(false);
      this.reload();
    });
  }

  startEdit(user: UserSummary): void {
    this.editingUserId.set(user.id);
    this.editRole = user.role;
    this.editHerds = [...user.herdAccess];
    this.herdError.set(false);
  }

  cancelEdit(): void {
    this.editingUserId.set(null);
  }

  saveRole(user: UserSummary): void {
    // The role change keeps the herds (herdScope null); a technician's herds are then saved
    // through the assignment endpoint, which checks they belong to the farm.
    const role$: Observable<unknown> =
      this.editRole === user.role ? of(null) : this.service.changeRole(user.id, { role: this.editRole, herdScope: null });
    role$
      .pipe(switchMap(() => (this.editRole === 'BREEDER_TECHNICIAN' ? this.service.assignHerds(user.id, this.editHerds) : of(null))))
      .subscribe({
        next: () => {
          this.editingUserId.set(null);
          this.reload();
        },
        error: () => this.herdError.set(true),
      });
  }

  async deactivate(user: UserSummary): Promise<void> {
    const confirmed = await this.confirmDialog.confirm({
      title: 'Deactivate User',
      message: `Deactivate ${user.email}? They will lose access immediately.`,
      confirmLabel: 'Deactivate',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (confirmed) {
      this.service.deactivate(user.id).subscribe(() => this.reload());
    }
  }

  reactivate(user: UserSummary): void {
    this.service.reactivate(user.id).subscribe(() => this.reload());
  }
}
