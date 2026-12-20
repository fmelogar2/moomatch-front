import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { HerdListItem, HerdListService, HerdProfile } from './herd-list.service';

const herd = (id: string, name: string): HerdProfile => ({
  id,
  farmId: 'farm-1',
  name,
  managementSystem: 'GRAZING',
  region: null,
  status: 'ACTIVE',
  createdAt: '2026-12-20T00:00:00Z',
});

describe('HerdListService', () => {
  let service: HerdListService;
  let httpMock: HttpTestingController;
  const api = environment.apiBaseUrl;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(HerdListService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('loads herds from the API and adds each headcount', () => {
    let result: HerdListItem[] | undefined;
    service.list().subscribe((herds) => (result = herds));

    httpMock.expectOne(`${api}/herds`).flush([herd('h1', 'Rebaño A'), herd('h2', 'Rebaño B')]);
    httpMock.expectOne(`${api}/cows?herdId=h1`).flush([{}, {}, {}]);
    httpMock.expectOne(`${api}/cows?herdId=h2`).flush('boom', { status: 500, statusText: 'Server Error' });

    expect(result?.map((h) => [h.name, h.headcount])).toEqual([
      ['Rebaño A', 3],
      ['Rebaño B', null],
    ]);
  });

  it('returns an empty list without counting cows when the farm has no herds', () => {
    let result: HerdListItem[] | undefined;
    service.list().subscribe((herds) => (result = herds));
    httpMock.expectOne(`${api}/herds`).flush([]);
    expect(result).toEqual([]);
  });

  it('posts a new herd', () => {
    service.create({ name: 'Nuevo', managementSystem: 'MIXED', region: null }).subscribe();
    const req = httpMock.expectOne(`${api}/herds`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'Nuevo', managementSystem: 'MIXED', region: null });
    req.flush(herd('h3', 'Nuevo'));
  });
});
