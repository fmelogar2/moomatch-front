import { toCsv } from '../csv';
import { currentCaps } from '../../features/herd-optimization/herd-optimization.service';
import { toRows } from '../../features/herd-optimization/results/herd-optimization-results';
import { formatPercent } from './mating-messages';
import { toExplanationView } from './trait-explanations';

describe('mating helpers', () => {
  it('tells apart "not calculated" and zero inbreeding', () => {
    expect(formatPercent(null)).toBeNull();
    expect(formatPercent(0)).toBe('0%');
    expect(formatPercent(0.0625)).toBe('6.25%');
  });

  it('reads the direction of an explanation from the service sentence', () => {
    const base = { traitCode: 'RUMP_ANGLE', cowDeficiencyZ: 1.5, bullContributionZ: -0.84 };
    expect(toExplanationView({ ...base, description: 'Watch rump angle: ...' })).toMatchObject({
      kind: 'watch',
      nameKey: 'trait.RUMP_ANGLE.name',
      cowKey: 'mating.explanation.cowTrait.weaker',
      z: '-0.8',
    });
    expect(toExplanationView({ traitCode: 'INDEX', cowDeficiencyZ: null, bullContributionZ: 2.2, description: 'Improves ...' })).toMatchObject({
      kind: 'improves',
      nameKey: 'mating.trait.INDEX',
      cowKey: null,
      z: '+2.2',
    });
  });

  it('uses the cap of the last season, like the scoring engine', () => {
    const cap = (season: string, maxMatings: number) => ({ id: { bullId: 'b', herdId: 'h', season }, maxMatings, currentAssignedCount: 0 });
    expect(currentCaps([cap('2027', 5), cap('2026', 9)]).get('b')?.maxMatings).toBe(5);
  });

  it('joins a plan with names, and still shows cows or bulls that no longer exist', () => {
    const plan = {
      id: 'p', herdId: 'h', jobId: 'j', generatedAt: '', aggregateFitScore: 80,
      assignments: { c10: 'b1', c2: 'gone' },
      details: { c10: { bullId: 'b1', fitScore: 80, inbreedingCoefficient: null }, c3: { unassignedReason: 'why' } },
    };
    const cow = (id: string, identifier: string) => ({ id, herdId: 'h', identifier, registrationName: null, breedingObjective: null });
    const bull = { id: 'b1', registryId: 'HO1', name: 'JACO', naabCode: null, ptaValues: null, reliability: null, semenInventory: null };
    const rows = toRows(plan, [cow('c10', 'CO 10'), cow('c2', 'CO 2')], new Map([['b1', bull]]));
    expect(rows.assigned.map((r) => [r.cow, r.bullName, r.fitScore])).toEqual([
      ['CO 2', 'gone', null],
      ['CO 10', 'JACO', 80],
    ]);
    expect(rows.unassigned).toEqual([{ cowId: 'c3', cow: 'c3', reason: 'why' }]);
  });

  it('quotes CSV cells and neutralizes formulas', () => {
    expect(toCsv([['a,b', 'di"jo', null, 3], ['=1+1', 'ok', '', 0]])).toBe('"a,b","di""jo",,3\r\n\'=1+1,ok,,0');
  });
});
