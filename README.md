# MoomatchFront

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.9.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

End-to-end tests use [Playwright](https://playwright.dev/), against a real `ng serve` instance it
starts automatically (see `playwright.config.ts`). One-time setup, then run:

```bash
npx playwright install chromium   # first time only, downloads the browser binary
npm run e2e                        # headless run
npm run e2e:ui                     # interactive UI mode
```

Signed-in screens are tested without a real Firebase account or backend: `e2e/support/fixtures.ts`
intercepts Firebase Auth's REST calls (identitytoolkit/securetoken) and returns an unsigned test
token, and fakes `/api/**` (user provisioning, farm, herds and bulk cow import; every other API call answers 503 so each
service falls back to its in-app mock data, the same as local dev without `moomatch-service`).
Use the `adminPage` fixture to get a page already signed in as `FARM_ADMIN`, or `mockBackend(page,
{ role: 'BREEDER_TECHNICIAN' })` + `signIn(page)` for other roles.

| Spec | Covers |
| --- | --- |
| `login.spec.ts`, `auth-guard.spec.ts` | Login form, validation, real invalid-login error, guard redirect |
| `navigation.spec.ts` | Every side-nav screen, role-based nav, language switch, logout, no-invitation error |
| `screens.spec.ts` | Main interaction on each screen (dashboard, herds, recommendations, mating outcomes, optimization, program config, users) |
| `cow-intake.spec.ts` | Manual cow intake across all tabs |
| `cow-import.spec.ts` | Bulk cow import from CSV/XLSX, validation errors, templates |

## Bulk cow import format

The CSV/XLSX format for loading many cows at once (`/cows/import`) is documented in
[docs/cow-import-format.md](docs/cow-import-format.md).

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
