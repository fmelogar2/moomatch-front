import { assignableHerds, herdAccessView, HerdOption, toggleHerd } from './herd-access';

const herds: HerdOption[] = [
  { id: 'h1', name: 'Norte', status: 'ACTIVE' },
  { id: 'h2', name: 'Sur', status: 'ACTIVE' },
  { id: 'h3', name: 'Viejo', status: 'INACTIVE' },
];

describe('herd access (HERD-4)', () => {
  it('a farm admin sees every herd, whatever is assigned', () => {
    expect(herdAccessView('FARM_ADMIN', ['h1'], herds)).toEqual({ kind: 'all' });
  });

  it('a technician with no herds assigned sees none', () => {
    expect(herdAccessView('BREEDER_TECHNICIAN', [], herds)).toEqual({ kind: 'none' });
  });

  it('a technician shows the names of the assigned herds, and the id of a herd that is not loaded', () => {
    expect(herdAccessView('BREEDER_TECHNICIAN', ['h2', 'gone'], herds)).toEqual({ kind: 'herds', names: ['Sur', 'gone'] });
  });

  it('offers active herds plus inactive herds that are already assigned', () => {
    expect(assignableHerds(herds, []).map((h) => h.id)).toEqual(['h1', 'h2']);
    expect(assignableHerds(herds, ['h3']).map((h) => h.id)).toEqual(['h1', 'h2', 'h3']);
  });

  it('toggles a herd in and out of the selection', () => {
    expect(toggleHerd(['h1'], 'h2')).toEqual(['h1', 'h2']);
    expect(toggleHerd(['h1', 'h2'], 'h1')).toEqual(['h2']);
  });
});
