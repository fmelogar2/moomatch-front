import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { UserManagementService, UserSummary } from './user-management.service';

describe('UserManagementService herd assignment (HERD-4)', () => {
  let service: UserManagementService;
  let httpMock: HttpTestingController;
  const api = environment.apiBaseUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(UserManagementService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('replaces the herds of a user with PUT /backoffice/users/{id}/herds', () => {
    let result: UserSummary | undefined;
    service.assignHerds('u2', ['h1', 'h2']).subscribe((user) => (result = user));

    const req = httpMock.expectOne(`${api}/backoffice/users/u2/herds`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ herdIds: ['h1', 'h2'] });
    req.flush({ id: 'u2', email: 't@farm', role: 'BREEDER_TECHNICIAN', status: 'ACTIVE', herdAccess: ['h1', 'h2'], lastLoginAt: null });

    expect(result?.herdAccess).toEqual(['h1', 'h2']);
  });

  it('reports a refused assignment instead of pretending it worked', () => {
    let failed = false;
    service.assignHerds('u2', ['other-farm']).subscribe({ error: () => (failed = true) });

    httpMock.expectOne(`${api}/backoffice/users/u2/herds`).flush({ message: 'Herd not found' }, { status: 404, statusText: 'Not Found' });

    expect(failed).toBe(true);
  });

  it('loads the farm herds offered for assignment', () => {
    let names: string[] = [];
    service.listHerds().subscribe((herds) => (names = herds.map((h) => h.name)));

    httpMock.expectOne(`${api}/herds`).flush([
      { id: 'h1', name: 'Norte', status: 'ACTIVE', farmId: 'f', managementSystem: 'GRAZING', region: null, createdAt: '' },
    ]);

    expect(names).toEqual(['Norte']);
  });

  it('sends the chosen herds with an invitation', () => {
    service.invite({ email: 'new@farm', role: 'BREEDER_TECHNICIAN', herdScope: ['h1'] }).subscribe();

    const req = httpMock.expectOne(`${api}/backoffice/users/invitations`);
    expect(req.request.body).toEqual({ email: 'new@farm', role: 'BREEDER_TECHNICIAN', herdScope: ['h1'] });
    req.flush({ id: 'i9' });
  });
});
