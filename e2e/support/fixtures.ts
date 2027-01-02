import { Page, Route, test as base, expect } from '@playwright/test';

/**
 * Signed-in E2E without a real Firebase account or backend.
 *
 * Firebase Auth's web SDK talks to Google over plain REST (identitytoolkit / securetoken) and only
 * base64-decodes the ID token on the client — it never verifies the signature there; that's the API
 * Gateway's job. So we intercept those calls and hand back a well-formed unsigned JWT, then fake the
 * MooMatch API under /api/**. Everything else in the app (routing, guard, provisioning, every
 * screen) runs for real in the browser.
 *
 * API calls with no explicit fixture answer 503, and the screens show the error.
 */

export type TestRole = 'FARM_ADMIN' | 'BREEDER_TECHNICIAN';

export interface MockBackendOptions {
  role?: TestRole;
  /** Return 404 from /users/provision (signed-in Firebase user without an invitation). */
  noInvitation?: boolean;
  /** Mark the signed-in user as platform owner and serve /backoffice/platform/*. */
  platformOwner?: boolean;
  /** Someone else saves the program configuration between this user's load and save. */
  configConflict?: boolean;
  /** Answer 503 to every recommendation, bull, herd-optimization, dashboard, outcome and program-config call. */
  matingDown?: boolean;
}

export const TEST_USER = {
  uid: 'e2e-user-1',
  email: 'e2e.admin@moomatch.test',
  password: 'e2e-password',
};

function base64Url(value: object | string): string {
  const json = typeof value === 'string' ? value : JSON.stringify(value);
  return Buffer.from(json)
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fakeIdToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', kid: 'e2e', typ: 'JWT' };
  const payload = {
    iss: 'https://securetoken.google.com/moomatch-e2e',
    aud: 'moomatch-e2e',
    auth_time: now,
    user_id: TEST_USER.uid,
    sub: TEST_USER.uid,
    iat: now,
    exp: now + 3600,
    email: TEST_USER.email,
    email_verified: true,
    firebase: { identities: { email: [TEST_USER.email] }, sign_in_provider: 'password' },
  };
  return `${base64Url(header)}.${base64Url(payload)}.${base64Url('e2e-signature')}`;
}

async function fulfillJson(route: Route, body: unknown, status = 200): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(body),
  });
}

const PLATFORM_FIXTURES = {
  overview: { farms: 2, users: 2, activeUsers: 2, pendingInvitations: 1, usersSeenLast7Days: 1, usersSeenLast30Days: 2, neverLoggedIn: 0 },
  users: [
    { id: 'user-1', email: TEST_USER.email, farmId: 'farm-1', farmName: 'Finca E2E', role: 'FARM_ADMIN', status: 'ACTIVE', platformOwner: true, createdAt: '2026-11-01T10:00:00Z', lastLoginAt: '2026-12-20T09:00:00Z', loginCount: 12 },
    { id: 'user-2', email: 'tech@other.farm', farmId: 'farm-2', farmName: 'Other Farm', role: 'BREEDER_TECHNICIAN', status: 'ACTIVE', platformOwner: false, createdAt: '2026-12-01T10:00:00Z', lastLoginAt: '2026-12-02T08:30:00Z', loginCount: 1 },
  ],
  logins: [
    { userId: 'user-1', email: TEST_USER.email, farmId: 'farm-1', farmName: 'Finca E2E', occurredAt: '2026-12-20T09:00:00Z', firstLogin: false },
    { userId: 'user-2', email: 'tech@other.farm', farmId: 'farm-2', farmName: 'Other Farm', occurredAt: '2026-12-02T08:30:00Z', firstLogin: true },
  ],
  invitations: [
    { id: 'inv-1', email: 'new@other.farm', farmId: 'farm-2', farmName: 'Other Farm', role: 'BREEDER_TECHNICIAN', status: 'PENDING', createdAt: '2026-12-10T10:00:00Z', expiresAt: '2027-01-10T10:00:00Z' },
  ],
};

const candidate = (bullId: string, fitScore: number, inbreedingCoefficient: number | null) => ({
  id: `cand-${bullId}`,
  bullId,
  fitScore,
  explanation: [
    { traitCode: 'UDDER_DEPTH', cowDeficiencyZ: 1.7, bullContributionZ: 1.3, description: 'Corrects udder depth: ...' },
    { traitCode: 'INDEX', cowDeficiencyZ: null, bullContributionZ: 2.29, description: 'Improves the national index: ...' },
    { traitCode: 'RUMP_ANGLE', cowDeficiencyZ: null, bullContributionZ: -0.8, description: 'Watch rump angle: ...' },
  ],
  comparisonMethod: 'NATIVE',
  environmentCaveat: false,
  inbreedingCoefficient,
  reliabilityTier: 'PROVEN',
  dataCoverage: 0.9,
});

/** Backend answers of the recommendation and herd-optimization screens. */
const MATING = {
  cows: [
    { id: 'cow-1', herdId: 'herd-1', identifier: 'CO 1001', registrationName: null, breedingObjective: 'MILK', pedigree: { sireRegistryId: 'HO840003258825379' } },
    { id: 'cow-2', herdId: 'herd-1', identifier: 'CO 1002', registrationName: 'LUNA', breedingObjective: null },
    { id: 'cow-3', herdId: 'herd-1', identifier: 'CO 1003', registrationName: null, breedingObjective: null },
  ],
  bulls: [
    { id: 'bull-1', registryId: 'HO840000000000001', name: 'JACO', naabCode: '7HO1', ptaValues: { MILK: 1842 }, reliability: 0.85, semenInventory: 40, evaluatingBody: 'HOLSTEIN_USA' },
    { id: 'bull-2', registryId: 'HO840000000000002', name: 'SONA', naabCode: null, ptaValues: null, reliability: null, semenInventory: null },
  ],
  notEligible:
    'This cow is not eligible for mating right now (reproductive status PREGNANT; only OPEN or FRESH cows can be bred).',
};

/** Installs the fake Firebase + API routes on a page. Call before the first navigation. */
export async function mockBackend(page: Page, options: MockBackendOptions = {}): Promise<void> {
  const role = options.role ?? 'FARM_ADMIN';

  await page.route(
    /identitytoolkit\.googleapis\.com\/.*accounts:signInWithPassword/,
    async (route) => {
      const { email, password } = route.request().postDataJSON() as {
        email: string;
        password: string;
      };
      if (email !== TEST_USER.email || password !== TEST_USER.password) {
        await fulfillJson(
          route,
          { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } },
          400,
        );
        return;
      }
      await fulfillJson(route, {
        kind: 'identitytoolkit#VerifyPasswordResponse',
        localId: TEST_USER.uid,
        email: TEST_USER.email,
        displayName: 'E2E Admin',
        idToken: fakeIdToken(),
        registered: true,
        refreshToken: 'e2e-refresh-token',
        expiresIn: '3600',
      });
    },
  );

  await page.route(/identitytoolkit\.googleapis\.com\/.*accounts:lookup/, (route) =>
    fulfillJson(route, {
      kind: 'identitytoolkit#GetAccountInfoResponse',
      users: [
        {
          localId: TEST_USER.uid,
          email: TEST_USER.email,
          displayName: 'E2E Admin',
          emailVerified: true,
          providerUserInfo: [
            {
              providerId: 'password',
              email: TEST_USER.email,
              federatedId: TEST_USER.email,
              rawId: TEST_USER.email,
            },
          ],
          validSince: '0',
          lastLoginAt: String(Date.now()),
          createdAt: String(Date.now()),
        },
      ],
    }),
  );

  await page.route(/securetoken\.googleapis\.com\//, (route) =>
    fulfillJson(route, {
      access_token: fakeIdToken(),
      id_token: fakeIdToken(),
      refresh_token: 'e2e-refresh-token',
      expires_in: '3600',
      token_type: 'Bearer',
      user_id: TEST_USER.uid,
      project_id: 'moomatch-e2e',
    }),
  );

  // Bodies of POST /api/cows/manual, exposed to tests through window.__manualIntakes.
  const manualIntakes: unknown[] = [];
  await page.exposeFunction('__manualIntakes', () => manualIntakes);
  // Bodies of PUT /api/cows/{id}, exposed through window.__cowUpdates.
  const cowUpdates: unknown[] = [];
  await page.exposeFunction('__cowUpdates', () => cowUpdates);
  // The record screen of cow-1: what GET /api/cows/cow-1/details answers (PUT replaces it).
  let cowDetails: Record<string, unknown> = {
    cow: { ...MATING.cows[0], dateOfBirth: '2021-03-15', dataSource: 'MANUAL_ENTRY' },
    linearClassifications: { STATURE: 6, UDDER_DEPTH: 8 },
    production: { lactationNumber: 2, daysInMilk: 140, milkYieldKg: 31, fatPercent: 3.7, proteinPercent: 3.2, solidsPercent: null, somaticCellScore: 3.32, measurementBasis: 'LACTATION_AVERAGE' },
    reproductiveStatus: { status: 'FRESH', lastCalvingDate: '2026-09-15T00:00:00Z', daysOpen: null, eligibleForMating: true },
    healthEvents: [{ id: 'h1', eventType: 'MASTITIS', severity: 'MILD', occurredAt: '2026-11-02T00:00:00Z' }],
  };

  // Mutable per test, so a herd created through POST /api/herds shows up in the next GET.
  const herds: Record<string, unknown>[] = [
    { id: 'herd-1', farmId: 'farm-1', name: 'Main Herd', managementSystem: 'CONFINEMENT', region: 'Antioquia', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'herd-2', farmId: 'farm-1', name: 'Old Herd', managementSystem: 'GRAZING', region: null, status: 'INACTIVE', createdAt: '2025-01-01T00:00:00Z' },
  ];

  // One stored recommendation; requesting, confirming and discarding change it like the real API does.
  const recommendation: Record<string, unknown> = {
    id: 'rec-1',
    cowId: 'cow-1',
    objective: 'TPI',
    status: 'SCORED',
    noMatchReason: null,
    candidates: [candidate('bull-1', 89.87, 0.0313), candidate('bull-2', 81.2, null)],
    confirmedBullId: null,
    discardReason: null,
    constraintsApplied: { inbreedingThreshold: 0.0625 },
    createdAt: '2026-12-30T15:00:00Z',
  };
  const usageCaps: { id: { bullId: string; herdId: string; season: string }; maxMatings: number; currentAssignedCount: number }[] = [];
  const jobs: Record<string, unknown>[] = [
    { id: 'job-1', herdId: 'herd-1', status: 'COMPLETE', startedAt: '2026-12-29T15:00:00Z', completedAt: '2026-12-29T15:00:04Z', errorMessage: null },
    { id: 'job-2', herdId: 'herd-1', status: 'FAILED', startedAt: '2026-12-28T15:00:00Z', completedAt: '2026-12-28T15:00:04Z', errorMessage: 'boom' },
  ];

  // Program configuration of both herds; a save bumps the version and logs each change, like the real API.
  const config = (herdId: string) => ({
    herdId, inbreedingThreshold: 0.0625, reliabilityFloor: 0.65, youngSireFloor: 0.4, minimumBreedPurity: 0.9375, objectiveWeightOverrides: null,
    showWeightsCountry: 'COL', showTraitWeights: { RIB_STRUCTURE: 0.2, UDDER_DEPTH: 0.08 }, version: 3,
  });
  const configs: Record<string, Record<string, unknown>> = { 'herd-1': config('herd-1'), 'herd-2': { ...config('herd-2'), inbreedingThreshold: 0.1 } };
  const configLog: Record<string, unknown>[] = [
    { id: 'log-1', field: 'reliabilityFloor', oldValue: '0.7000', newValue: '0.65', changedBy: 'user-1', changedAt: '2026-12-20T15:00:00Z' },
  ];
  let conflictPending = options.configConflict === true;

  const pendingOutcome = (id: string, cow: number, expectedCalvingDate: string | null) => ({
    recommendationId: id, cowId: `cow-${cow}`, cowIdentifier: MATING.cows[cow - 1].identifier, herdId: 'herd-1', herdName: 'Main Herd',
    bullRegistryId: MATING.bulls[0].registryId, bullName: 'JACO', fitScore: 89.87, bullMilkPta: 1842, bullProductiveLifePta: null,
    confirmedAt: expectedCalvingDate ? '2026-01-10T15:00:00Z' : null, expectedCalvingDate,
  });
  const pendingOutcomes = [pendingOutcome('rec-8', 1, '2020-10-17'), pendingOutcome('rec-9', 2, '2099-10-17')];

  /** Returns true when it answered. */
  const answerMating = async (route: Route, path: string, method: string): Promise<boolean> => {
    const reply = async (body: unknown, status = 200) => {
      await fulfillJson(route, body, status);
      return true;
    };
    const mating = /\/api\/(recommendations|bulls|herd-optimization|dashboard|mating-outcomes)|program-config/.test(path);
    if (mating && options.matingDown) {
      return reply({ message: 'down' }, 503);
    }
    if (path.endsWith('/api/cows/cow-1/details')) {
      return reply(cowDetails);
    }
    if (path.endsWith('/api/cows/cow-1') && method === 'PUT') {
      const body = route.request().postDataJSON() as { cow: Record<string, unknown>; healthEvents: unknown[] };
      cowUpdates.push(body);
      if (body.cow['identifier'] === 'CO 1002') {
        return reply({ message: 'This herd already has a cow with identifier CO 1002.' }, 409);
      }
      cowDetails = {
        ...cowDetails,
        cow: { ...(cowDetails['cow'] as object), identifier: body.cow['identifier'], pedigree: body.cow['pedigree'] },
      };
      return reply(cowDetails);
    }
    const cow = path.match(/\/api\/cows\/(cow-\d)$/);
    if (cow) {
      return reply(MATING.cows.find((c) => c.id === cow[1]));
    }
    if (path.endsWith('/api/recommendations') && method === 'POST') {
      const { cowId, objective } = route.request().postDataJSON() as { cowId: string; objective: string };
      if (cowId === 'cow-3') {
        return reply({ message: MATING.notEligible }, 409);
      }
      return reply(Object.assign(recommendation, { cowId, objective }));
    }
    if (path.endsWith('/api/recommendations')) {
      const best = recommendation['confirmedBullId'] === 'bull-2' ? 1 : 0;
      return reply([
        {
          id: 'rec-1', cowIdentifier: 'CO 1001', herdName: 'Main Herd', objective: recommendation['objective'], status: recommendation['status'],
          createdAt: recommendation['createdAt'], bullRegistryId: MATING.bulls[best].registryId, bullName: MATING.bulls[best].name, fitScore: 89.87,
          requestedBy: TEST_USER.email, reviewedBy: null, confirmedBy: null, discardedBy: null, discardReason: recommendation['discardReason'],
          noMatchReason: null, correlationId: 'corr-1', configVersion: 3, scoringVersion: 'v1-complementarity', bullPoolVersion: 'pool-1',
        },
        {
          id: 'rec-2', cowIdentifier: 'CO 1002', herdName: 'Main Herd', objective: 'SHOW', status: 'NO_MATCH',
          createdAt: '2026-12-29T15:00:00Z', bullRegistryId: null, bullName: null, fitScore: null,
          requestedBy: TEST_USER.email, reviewedBy: null, confirmedBy: null, discardedBy: null, discardReason: null,
          noMatchReason: 'No eligible bulls: of 12 in the pool, excluded 9 by reliability (below 40%), 3 by inbreeding (above 6.25%).',
          correlationId: 'corr-2', configVersion: 3, scoringVersion: 'v1-complementarity', bullPoolVersion: 'pool-1',
        },
      ]);
    }
    const action = path.match(/\/api\/recommendations\/rec-1(?:\/(review|confirm|discard))?$/);
    if (action) {
      const step = action[1];
      if (step) {
        if (recommendation['status'] !== (step === 'review' ? 'SCORED' : 'REVIEWED')) {
          return reply({ message: 'wrong status' }, 409);
        }
        const body = route.request().postDataJSON() as { bullId?: string; reason?: string } | null;
        recommendation['status'] = { review: 'REVIEWED', confirm: 'CONFIRMED', discard: 'DISCARDED' }[step];
        recommendation['confirmedBullId'] = body?.bullId ?? null;
        recommendation['discardReason'] = body?.reason ?? null;
      }
      return reply(recommendation);
    }
    if (path.endsWith('/api/bulls')) {
      return reply(MATING.bulls);
    }
    if (path.endsWith('/api/bulls/usage-caps')) {
      return reply(usageCaps);
    }
    const bull = path.match(/\/api\/bulls\/(bull-\d)(\/usage-caps)?$/);
    if (bull && bull[2]) {
      const { herdId, season, maxMatings } = route.request().postDataJSON() as { herdId: string; season: string; maxMatings: number };
      const cap = { id: { bullId: bull[1], herdId, season }, maxMatings, currentAssignedCount: 0 };
      usageCaps.push(cap);
      return reply(cap);
    }
    if (bull) {
      return reply(MATING.bulls.find((b) => b.id === bull[1]));
    }
    const herdConfig = path.match(/\/backoffice\/herds\/([^/]+)\/program-config(\/history)?$/);
    if (herdConfig && herdConfig[2]) {
      return reply(herdConfig[1] === 'herd-1' ? configLog : []);
    }
    if (herdConfig && method === 'PUT') {
      const stored = configs[herdConfig[1]];
      const { expectedVersion, ...changes } = route.request().postDataJSON() as Record<string, unknown>;
      if (conflictPending) {
        conflictPending = false;
        Object.assign(stored, { inbreedingThreshold: 0.05, version: 4 });
      }
      if (expectedVersion !== stored['version']) {
        return reply({ message: 'stale' }, 409);
      }
      for (const field of ['inbreedingThreshold', 'reliabilityFloor', 'youngSireFloor', 'showWeightsCountry']) {
        if (changes[field] !== stored[field]) {
          configLog.unshift({
            id: `log-${configLog.length + 1}`, field, oldValue: String(stored[field]), newValue: String(changes[field]), changedBy: 'user-1', changedAt: new Date().toISOString(),
          });
        }
      }
      return reply(Object.assign(stored, changes, { version: expectedVersion + 1 }));
    }
    if (herdConfig) {
      return reply(configs[herdConfig[1]]);
    }
    if (path.endsWith('/backoffice/breeding-objectives')) {
      return reply([
        { code: 'TPI', traitWeights: { UDDER_DEPTH: 0.5, INDEX: 1.5 } },
        { code: 'MILK', traitWeights: { MILK: 0.6, FAT: 0.4 } },
      ]);
    }
    if (path.endsWith('/backoffice/show-weight-profiles')) {
      return reply([{ countryCode: 'COL', countryName: 'Colombia' }, { countryCode: 'DEU', countryName: 'Germany' }]);
    }
    if (path.endsWith('/api/dashboard')) {
      return reply({
        totalCows: 21, cowsAddedLast30Days: 2, pendingDecisions: 4, pendingOutcomes: 3,
        latestPlans: [{ jobId: 'job-1', herdName: 'Main Herd', generatedAt: '2026-12-29T15:00:04Z', cows: 3, assignedCows: 2, bulls: 2, averageFitScore: 85.54 }],
        monthlyMatings: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, confirmed: i === 11 ? 3 : 0, averageFitScore: i === 11 ? 81.2 : null })),
        recentActivity: [
          { type: 'OUTCOME_LOGGED', occurredAt: '2026-12-30T15:00:00Z', actor: TEST_USER.email, herdName: 'Main Herd', cowIdentifier: 'CO 1002', bullName: null, outcome: 'STILLBORN', count: null },
          { type: 'MATING_CONFIRMED', occurredAt: '2026-12-29T15:00:00Z', actor: TEST_USER.email, herdName: 'Main Herd', cowIdentifier: 'CO 1001', bullName: 'JACO', outcome: null, count: null },
          { type: 'COWS_ADDED', occurredAt: '2026-12-28T15:00:00Z', actor: null, herdName: 'Main Herd', cowIdentifier: null, bullName: null, outcome: null, count: 20 },
        ],
      });
    }
    if (path.endsWith('/api/mating-outcomes/pending')) {
      return reply(pendingOutcomes);
    }
    if (path.endsWith('/api/mating-outcomes') && method === 'POST') {
      const body = route.request().postDataJSON() as { recommendationId: string };
      const index = pendingOutcomes.findIndex((p) => p.recommendationId === body.recommendationId);
      pendingOutcomes.splice(index, 1);
      // rec-9 is the one somebody else logs first.
      return body.recommendationId === 'rec-9' ? reply({ message: 'is CLOSED, expected CONFIRMED' }, 409) : reply({ id: 'outcome-1' });
    }
    const herdJobs = path.match(/\/api\/herd-optimization\/herds\/([^/]+)\/(jobs|mating-plans)$/);
    if (herdJobs && herdJobs[2] === 'jobs' && method === 'POST') {
      const job = { id: 'job-3', herdId: herdJobs[1], status: 'COMPLETE', startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), errorMessage: null };
      jobs.push(job);
      return reply(job);
    }
    if (herdJobs && herdJobs[2] === 'jobs') {
      return reply(jobs.filter((j) => j['herdId'] === herdJobs[1]));
    }
    if (herdJobs) {
      return reply(
        jobs.filter((j) => j['status'] === 'COMPLETE').map((j) => ({
          id: `plan-${j['id']}`, herdId: 'herd-1', jobId: j['id'], generatedAt: '2026-12-29T15:00:04Z', aggregateFitScore: 85.54,
          assignments: { 'cow-1': 'bull-1', 'cow-2': 'bull-2' },
          details: { 'cow-1': candidate('bull-1', 89.87, 0.0313), 'cow-2': candidate('bull-2', 81.2, null), 'cow-3': { unassignedReason: MATING.notEligible } },
        })),
      );
    }
    const job = path.match(/\/api\/herd-optimization\/jobs\/([^/]+)$/);
    if (job) {
      return reply(jobs.find((j) => j['id'] === job[1]) ?? { message: 'not found' }, jobs.some((j) => j['id'] === job[1]) ? 200 : 404);
    }
    return false;
  };

  // Farm users for the user-management screen; PUT .../herds updates them (HERD-4).
  const users: { id: string; email: string; role: string; status: string; herdAccess: string[]; lastLoginAt: string | null }[] = [
    { id: 'user-1', email: TEST_USER.email, role: 'FARM_ADMIN', status: 'ACTIVE', herdAccess: [], lastLoginAt: null },
    { id: 'user-2', email: 'tech@farm.test', role: 'BREEDER_TECHNICIAN', status: 'ACTIVE', herdAccess: ['herd-1'], lastLoginAt: null },
  ];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
      return;
    }

    const path = new URL(request.url()).pathname;
    if (await answerMating(route, path, request.method())) {
      return;
    }
    if (path.endsWith('/backoffice/users/provision')) {
      if (options.noInvitation) {
        await fulfillJson(route, { message: 'No pending invitation' }, 404);
        return;
      }
      await fulfillJson(route, {
        id: 'user-1',
        email: TEST_USER.email,
        role,
        status: 'ACTIVE',
        herdAccess: ['herd-1'],
        lastLoginAt: null,
        platformOwner: options.platformOwner === true,
      });
      return;
    }
    if (path.includes('/backoffice/platform/')) {
      if (!options.platformOwner) {
        await fulfillJson(route, { message: 'Only the platform owner can see platform-wide data.' }, 403);
        return;
      }
      await fulfillJson(route, PLATFORM_FIXTURES[path.split('/').pop() as keyof typeof PLATFORM_FIXTURES]);
      return;
    }
    if (path.endsWith('/backoffice/users') && request.method() === 'GET') {
      await fulfillJson(route, users);
      return;
    }
    if (path.endsWith('/backoffice/users/invitations') && request.method() === 'GET') {
      await fulfillJson(route, []);
      return;
    }
    const herdsOfUser = path.match(/\/backoffice\/users\/([^/]+)\/herds$/);
    if (herdsOfUser && request.method() === 'PUT') {
      const user = users.find((u) => u.id === herdsOfUser[1]);
      const { herdIds } = request.postDataJSON() as { herdIds: string[] };
      if (!user || herdIds.some((id) => !herds.some((h) => h.id === id))) {
        await fulfillJson(route, { message: 'Herd not found' }, 404);
        return;
      }
      user.herdAccess = herdIds;
      await fulfillJson(route, user);
      return;
    }
    if (path.endsWith('/backoffice/farms/me')) {
      await fulfillJson(route, { id: 'farm-1', name: 'Finca E2E', mfaRequired: false });
      return;
    }
    if (path.endsWith('/api/herds') && request.method() === 'GET') {
      await fulfillJson(route, herds);
      return;
    }
    if (path.endsWith('/api/herds') && request.method() === 'POST') {
      const body = request.postDataJSON() as { name: string; managementSystem: string; region: string | null };
      const created = { id: `herd-${herds.length + 1}`, farmId: 'farm-1', status: 'ACTIVE', createdAt: new Date().toISOString(), ...body };
      herds.push(created);
      await fulfillJson(route, created);
      return;
    }
    if (path.endsWith('/api/cows') && request.method() === 'GET') {
      const herdId = new URL(request.url()).searchParams.get('herdId');
      await fulfillJson(route, herdId === 'herd-1' ? MATING.cows : []);
      return;
    }
    if (path.endsWith('/api/cows/reference/bull-lookup')) {
      const catalog: Record<string, [string, string]> = {
        '744HO17043': ['HO840003260842983', 'MR TATOO FLASH-ET'],
        HO840003260842983: ['HO840003260842983', 'MR TATOO FLASH-ET'],
        HO840003258825379: ['HO840003258825379', 'RIPCORD'],
      };
      const { codes } = request.postDataJSON() as { codes: string[] };
      await fulfillJson(
        route,
        codes.map((code) => {
          const bull = catalog[code];
          return bull
            ? { code, registryId: bull[0], name: bull[1], identified: true }
            : { code, registryId: code, name: null, identified: false };
        }),
      );
      return;
    }
    if (path.endsWith('/api/cows/reference/whff-editions/current')) {
      const t = (traitCode: string, idealMin: number, idealMax: number, populationMean: number) => ({
        traitCode,
        idealMin,
        idealMax,
        populationMean,
        idealSource: 'Brazilian Holsteins longevity study',
        meanSource: 'Lactanet April 2026',
      });
      await fulfillJson(route, {
        editionYear: 2026,
        traits: [t('STATURE', 7, 7, 6.92), t('RUMP_ANGLE', 5, 7, 4.57), t('RIB_STRUCTURE', 9, 9, 6.4)],
      });
      return;
    }
    if (path.endsWith('/api/cows/manual') && request.method() === 'POST') {
      const body = request.postDataJSON() as { cow: { identifier: string } };
      if (body.cow.identifier === 'DUPLICADA') {
        await fulfillJson(route, { message: 'This herd already has a cow with identifier DUPLICADA.' }, 409);
        return;
      }
      manualIntakes.push(body);
      await fulfillJson(route, { cowId: `cow-manual-${manualIntakes.length}` });
      return;
    }
    if (path.endsWith('/api/cows/bulk')) {
      const { cows } = request.postDataJSON() as { cows: { identifier: string }[] };
      await fulfillJson(route, {
        created: cows.map((c, i) => ({ identifier: c.identifier, cowId: `cow-${i}` })),
        duplicates: [],
      });
      return;
    }
    await fulfillJson(route, { message: 'e2e: backend not available' }, 503);
  });
}

/** Signs in through the real login form (against the faked Firebase) and lands on the dashboard. */
export async function signIn(page: Page): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(TEST_USER.email);
  await page.locator('#password').fill(TEST_USER.password);
  await page.getByRole('button', { name: 'Access Terminal' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

interface Fixtures {
  /** A page already signed in as FARM_ADMIN, sitting on /dashboard. */
  adminPage: Page;
  /** Uncaught page errors collected during the test; asserted empty at the end. */
  pageErrors: Error[];
}

export const test = base.extend<Fixtures>({
  pageErrors: async ({ page }, use) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await use(errors);
    expect(errors, 'uncaught errors in the page').toEqual([]);
  },
  adminPage: async ({ page, pageErrors: _pageErrors }, use) => {
    await mockBackend(page, { role: 'FARM_ADMIN' });
    await signIn(page);
    await use(page);
  },
});

export { expect };
