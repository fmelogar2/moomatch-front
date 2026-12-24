import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserRole } from '../../core/auth.service';

export interface PlatformOverview {
  farms: number;
  users: number;
  activeUsers: number;
  pendingInvitations: number;
  usersSeenLast7Days: number;
  usersSeenLast30Days: number;
  neverLoggedIn: number;
}

export interface PlatformUser {
  id: string;
  email: string;
  farmId: string;
  farmName: string | null;
  role: UserRole;
  status: 'ACTIVE' | 'DEACTIVATED' | 'PENDING_INVITE';
  platformOwner: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  loginCount: number;
}

export interface PlatformLoginEvent {
  userId: string | null;
  email: string | null;
  farmId: string | null;
  farmName: string | null;
  occurredAt: string;
  firstLogin: boolean;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export interface PlatformInvitation {
  id: string;
  email: string;
  farmId: string;
  farmName: string | null;
  role: UserRole;
  status: InvitationStatus;
  createdAt: string;
  expiresAt: string;
}

/**
 * Platform owner only: /api/backoffice/platform/* (403 for anyone else). Unlike the farm screens
 * there is no mock fallback here, so the owner never mistakes sample data for real users.
 */
@Injectable({ providedIn: 'root' })
export class PlatformAdminService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/backoffice/platform`;

  overview(): Observable<PlatformOverview> {
    return this.http.get<PlatformOverview>(`${this.base}/overview`);
  }

  users(): Observable<PlatformUser[]> {
    return this.http.get<PlatformUser[]>(`${this.base}/users`);
  }

  logins(limit = 100): Observable<PlatformLoginEvent[]> {
    return this.http.get<PlatformLoginEvent[]>(`${this.base}/logins`, { params: { limit } });
  }

  invitations(): Observable<PlatformInvitation[]> {
    return this.http.get<PlatformInvitation[]>(`${this.base}/invitations`);
  }
}
