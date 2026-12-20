import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslocoModule } from '@jsverse/transloco';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { StatusPillComponent, StatusTone } from '../../shared/ui/status-pill/status-pill';
import {
  InvitationStatus,
  PlatformAdminService,
  PlatformInvitation,
  PlatformLoginEvent,
  PlatformOverview,
  PlatformUser,
} from './platform-admin.service';

type Tab = 'users' | 'logins' | 'invitations';

const USER_STATUS_TONE: Record<PlatformUser['status'], StatusTone> = {
  ACTIVE: 'success',
  DEACTIVATED: 'neutral',
  PENDING_INVITE: 'warning',
};

const USER_STATUS_KEY: Record<PlatformUser['status'], string> = {
  ACTIVE: 'userManagement.status.active',
  DEACTIVATED: 'userManagement.status.deactivated',
  PENDING_INVITE: 'userManagement.status.pending',
};

const INVITATION_TONE: Record<InvitationStatus, StatusTone> = {
  PENDING: 'warning',
  ACCEPTED: 'success',
  REVOKED: 'neutral',
  EXPIRED: 'error',
};

/** Platform owner's view of every farm's users, their sign-ins and invitations. */
@Component({
  selector: 'app-platform-admin',
  standalone: true,
  imports: [TranslocoModule, FormsModule, DatePipe, StatusPillComponent],
  templateUrl: './platform-admin.html',
})
export class PlatformAdminComponent implements OnInit {
  private readonly service = inject(PlatformAdminService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly allowed = signal(false);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly tab = signal<Tab>('users');
  readonly overview = signal<PlatformOverview | null>(null);
  readonly users = signal<PlatformUser[]>([]);
  readonly logins = signal<PlatformLoginEvent[]>([]);
  readonly invitations = signal<PlatformInvitation[]>([]);
  readonly query = signal('');

  readonly filteredUsers = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.users();
    return this.users().filter(
      (u) => u.email.toLowerCase().includes(q) || (u.farmName ?? '').toLowerCase().includes(q),
    );
  });

  ngOnInit(): void {
    if (this.auth.profile()?.platformOwner !== true) {
      this.router.navigateByUrl('/dashboard');
      return;
    }
    this.allowed.set(true);
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set(false);
    forkJoin({
      overview: this.service.overview(),
      users: this.service.users(),
      logins: this.service.logins(),
      invitations: this.service.invitations(),
    }).subscribe({
      next: (data) => {
        this.overview.set(data.overview);
        this.users.set(data.users);
        this.logins.set(data.logins);
        this.invitations.set(data.invitations);
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      },
    });
  }

  setTab(tab: Tab): void {
    this.tab.set(tab);
  }

  roleKey(role: string): string {
    return role === 'FARM_ADMIN' ? 'userManagement.roleFarmAdmin' : 'userManagement.roleBreederTech';
  }

  userStatusKey(status: PlatformUser['status']): string {
    return USER_STATUS_KEY[status];
  }

  userStatusTone(status: PlatformUser['status']): StatusTone {
    return USER_STATUS_TONE[status];
  }

  invitationTone(status: InvitationStatus): StatusTone {
    return INVITATION_TONE[status];
  }
}
