import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type ManagementSystem = 'GRAZING' | 'CONFINEMENT' | 'MIXED';
export type HerdStatus = 'ACTIVE' | 'INACTIVE';

export const MANAGEMENT_SYSTEMS: readonly ManagementSystem[] = ['GRAZING', 'CONFINEMENT', 'MIXED'];

/** HerdProfile as returned by Cow Profile Service (GET/POST /api/herds). */
export interface HerdProfile {
  id: string;
  farmId: string;
  name: string;
  managementSystem: ManagementSystem;
  region: string | null;
  status: HerdStatus;
  createdAt: string;
}

/** List row: the herd plus its headcount (null when the cow count could not be loaded). */
export interface HerdListItem extends HerdProfile {
  headcount: number | null;
}

/** Body of POST /api/herds (HERD-1/2/3). */
export interface CreateHerdRequest {
  name: string;
  managementSystem: ManagementSystem;
  region: string | null;
}

@Injectable({ providedIn: 'root' })
export class HerdListService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  /**
   * Herds of the caller's farm (GET /api/herds, tenant-scoped server-side), each with its
   * headcount from GET /api/cows?herdId=. A failed count shows as unknown instead of failing
   * the whole list.
   */
  list(): Observable<HerdListItem[]> {
    return this.http.get<HerdProfile[]>(`${this.baseUrl}/herds`).pipe(
      switchMap((herds) => {
        if (herds.length === 0) {
          return of([] as HerdListItem[]);
        }
        return forkJoin(
          herds.map((herd) =>
            this.http.get<unknown[]>(`${this.baseUrl}/cows`, { params: { herdId: herd.id } }).pipe(
              map((cows): HerdListItem => ({ ...herd, headcount: cows.length })),
              catchError(() => of<HerdListItem>({ ...herd, headcount: null })),
            ),
          ),
        );
      }),
    );
  }

  /** POST /api/herds — the server assigns the farm from the caller's identity. */
  create(request: CreateHerdRequest): Observable<HerdProfile> {
    return this.http.post<HerdProfile>(`${this.baseUrl}/herds`, request);
  }
}
