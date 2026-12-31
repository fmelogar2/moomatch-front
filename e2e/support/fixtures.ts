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
 * API calls with no explicit fixture answer 503, which every service already treats as "backend not
 * running" and falls back to its in-app mock data — the same thing a developer sees locally.
 */

export type TestRole = 'FARM_ADMIN' | 'BREEDER_TECHNICIAN';

export interface MockBackendOptions {
  role?: TestRole;
  /** Return 404 from /users/provision (signed-in Firebase user without an invitation). */
  noInvitation?: boolean;
  /** Mark the signed-in user as platform owner and serve /backoffice/platform/*. */
  platformOwner?: boolean;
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

  // Mutable per test, so a herd created through POST /api/herds shows up in the next GET.
  const herds: Record<string, unknown>[] = [
    { id: 'herd-1', farmId: 'farm-1', name: 'Main Herd', managementSystem: 'CONFINEMENT', region: 'Antioquia', status: 'ACTIVE', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'herd-2', farmId: 'farm-1', name: 'Old Herd', managementSystem: 'GRAZING', region: null, status: 'INACTIVE', createdAt: '2025-01-01T00:00:00Z' },
  ];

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
      await fulfillJson(route, herdId === 'herd-1' ? [{ id: 'cow-1' }, { id: 'cow-2' }] : []);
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
