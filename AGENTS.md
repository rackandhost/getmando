# AGENTS instructions

Mando is a client-rendered Angular dashboard configured from one YAML file, plus a small Fastify
sidecar (`server/`) that saves that file. You are an expert in TypeScript, Angular, and scalable web
application development. You write functional, maintainable, performant, and accessible code
following Angular and TypeScript best practices.

## Naming

Write **Mando** (title case) in prose for the product. Keep the lowercase spelling only when
reproducing a literal token — never rewrite these, even inside fenced code blocks:

- Repository, image and package names: `getmando`, `rackandhost/getmando`, `ghcr.io/rackandhost/getmando`.
- The config file and URLs: `dashboard.yaml`, `/config/dashboard.yaml`, `/configure`.
- Storage keys and identifiers such as `dashboard-theme`.

Use **configurator** for the `/configure` page and **sidecar** for `server/` (the
`config-write-api`). Do not call either "backend" or "admin".

## Environment Setup

- Node 22 is what CI uses; the Docker build stages use `node:20-alpine`. Do not rely on APIs that
  Node 20 lacks in `server/`.
- Package manager is `npm` (pinned in `package.json`). Never switch to yarn or pnpm and never commit
  a second lockfile.
- Install the app with `npm install` (this also installs the Husky pre-commit hook through
  `prepare`). The sidecar is a **separate package**: install it with `npm --prefix server install`
  (`npm run dev` does it automatically when `server/node_modules` is missing).
- `public/config/dashboard.yaml` is the local runtime config served by `ng serve` and is
  git-ignored, like all of `public/config/`. Edit `config/dashboard.example.yaml` for the committed
  user-facing example.
- Place temporary scripts and scratch output outside `src/` and `server/src/`, and delete them
  before finishing. Never commit them.

## Commands

All commands run from the repository root (the folder holding `package.json`).

- **Dev server (app only):** `npm start` (http://localhost:4200)
- **Dev server + sidecar:** `npm run dev` (needed only to exercise the configurator's Save, status
  badges or `/api/*`; `proxy.conf.json` forwards `/api` to the sidecar on :3000 with token
  `dev-token`)
- **Run all app tests once:** `npm test -- --watch=false` (coverage is on by default and enforces the thresholds)
- **Run one spec file:** `npm test -- --watch=false --coverage=false --include src/app/path/to/file.spec.ts`
- **Browser tests:** `npm run test:e2e` (builds, then runs Playwright; `npx playwright install
  chromium` once, or set `PLAYWRIGHT_CHROMIUM_PATH` to a local Chromium). The six `@visual`
  screenshots are left out of it: they only match CI's rendering, so compare and regenerate them in
  the CI image with `npm run test:e2e:update:docker -- --check` and `npm run test:e2e:update:docker`
  (needs docker or podman), never from a laptop's own browser; review the changed images in the PR.
- **Lighthouse:** `npm run lighthouse` (builds, then 3 runs each on desktop and mobile against the
  production build; set `CHROME_PATH` to a local Chromium). Fails below accessibility 1, best
  practices 1, performance 0.7 desktop / 0.5 mobile (`lighthouserc.*.json`); reports in
  `.lighthouseci/`. Raise the numbers when the measured scores rise; never lower them to pass.
- **Coverage:** `npm run test:coverage`
- **Lint:** `npm run lint` (TypeScript, Angular templates, the sidecar and `scripts/`)
- **Check formatting:** `npm run format:check` (fix with `npm run format`); Markdown is not covered
- **Committed `.only`/`fit`/`fdescribe` guard:** `npm run check:focused-tests` (also runs as `pretest`)
- **Production build:** `npm run build -- --configuration production`
- **Sidecar typecheck:** `npm --prefix server run typecheck`
- **Sidecar tests:** `npm --prefix server test` (CI runs `npm --prefix server run test:coverage`)
- **Validate Kubernetes manifests:** `npm run verify:k8s` (after touching `deploy/kubernetes/`)
- **Secret and private-address scan:** CI runs `gitleaks`; `npm run verify:gitleaks` checks
  `.gitleaks.toml`. Install gitleaks to get the scan in the pre-commit hook. Use the RFC 5737 range
  (`192.0.2.x`) for example addresses.

Pick the narrowest check that covers the change. Before a pull request, the CI bar is:
`check:focused-tests`, `lint`, `format:check`, `test:coverage`, the production build, the gitleaks
scan, the container build and start, the `browser` job (accessibility matrix, keyboard and dock
behaviour, the six screenshots, Lighthouse), and — for sidecar changes — `typecheck` and `test` in `server/`.

## Repository Structure

Single-repo, two npm packages (app at the root, sidecar in `server/`). Key paths:

- `src/app/` — the Angular application
  - `core/` — Zod schemas and defaults (`models/`), startup (`initializers/`), config, state and
    domain services (`services/`), `errors/`, `scroll/`, `search/`, `themes/` (the only theme list)
  - `features/configurator/` — browser YAML editor, a lazy route
  - `shared/components/`, `shared/directives/` — reusable presentation components and directives
  - `views/dashboard/` — route component; `horizontal/` and `vertical/` page compositions
- `src/styles/` — design tokens, one stylesheet per theme, glass surface recipes, self-hosted fonts
- `src/testing/` — shared test helpers (axe, contrast, scroll simulation) and tooling tests
- `public/` — static output copied as-is (`config/`, `img/`); never import runtime config from it
- `server/` — Fastify sidecar: authenticated `POST /api/config`, public `GET /api/status` and
  `GET /api/capabilities`
- `deploy/kubernetes/` — Kustomize base; the image digest is pinned by CI, not by hand
- `Dockerfile`, `nginx.conf`, `entrypoint.sh`, `.github/workflows/`, `.forgejo/workflows/` — build and delivery
- `scripts/` — dev and tooling scripts (`dev.sh`, `check-focused-tests.mjs`, `verify-k8s.mjs`)

[ARCHITECTURE.md](ARCHITECTURE.md) is the source of truth for ownership, flows and the **Change Map**
(which files to start from and what to verify for each kind of change). Read the relevant section
before a non-trivial change and update it in the same work unit when ownership or a flow changes.

Specifications live in a **separate repository**,
[getmando-specs](https://github.com/rackandhost/getmando-specs) (`openspec/specs/` = shipped
behaviour, `openspec/changes/` = active proposals), normally opened as `specs/` in the
`getmando.code-workspace` multi-root workspace. For any non-trivial change, read the applicable
capability spec first. Spec updates go to that repository, never into this one.

## Architecture Boundaries

Rules 2, 3, 4 and 7 are enforced by `no-restricted-imports` in `eslint.config.js` (static imports;
the lazy route entry in `app.routes.ts` is outside the checked folders).

1. Startup is owned by one initializer: `provideAppInitializer(initializeDashboard)` loads
   `/config/dashboard.yaml` once, validates it with `DashboardConfigSchema` and calls
   `AppService.initializeConfig` exactly once. Services expose state and transformations; they do not
   start configuration loads on their own.
2. `core/` must not depend on `views/`, `features/` or `shared/components/`.
3. `shared/components/` may consume core services and models and communicates with parents through
   `input()` and `output()`.
4. `views/` and `features/` compose shared components and connect them to core state. Nothing
   depends back into a view or a feature.
5. Feature-scoped services are provided at the route, not at root (`ConfiguratorStore` lives in
   `CONFIGURATOR_ROUTES`).
6. `app.ts` is composition only; it owns no feature state.
7. `server/` imports exactly one file from the app —
   `src/app/core/models/dashboard.models.ts` — to share the Zod schema. Keep that file free of
   Angular and browser-only imports, and never add another cross-package import.
8. The browser never writes the config file or probes app URLs itself: saving and status checks go
   through the sidecar (`/api/config`, `/api/status`).
9. The theme registry (`core/themes/theme.registry.ts`) is the only list of themes; derive other
   lists from it.
10. Tests stay beside the code they protect; cross-cutting helpers belong in `src/testing/`.

## Security Model

When reviewing code, writing security documentation, or doing security research, keep in mind:

- `POST /api/config` is the only mutating endpoint. The `onRequest` hook compares the
  `x-config-token` header with `CONFIG_WRITE_TOKEN` **before** the body is parsed; without a
  configured token every write is rejected with `401`. The token is never returned by any endpoint,
  logged, or bundled in the browser.
- The body is validated with the shared `DashboardConfigSchema` on the server too; client-side
  validation is a convenience, not a boundary.
- Writes are atomic (`.tmp` + fsync + `.bak` + rename). A failed step must leave the live file intact.
- `GET /api/status` and `GET /api/capabilities` are unauthenticated and read-only by design. They
  must never expose URLs, `healthCheckUrl`, tokens, or other configuration.
- CI audits production dependencies at the `critical` level (app and `server/`). An advisory that
  cannot be fixed is recorded here with its id, date and reason, never by lowering the level.

**When flagging security concerns, distinguish between:**

1. **Actual vulnerabilities** — code that breaks the model above (a write without the token, a
   token or internal URL leaking in a response or log, schema validation bypassed on the server,
   user-controlled YAML or text rendered as HTML).
2. **Intentional design choices** — not vulnerabilities: status checks disable TLS verification for
   that request only and treat any HTTP response as `up`; the status endpoint is public; the
   dashboard config is served unauthenticated by nginx.
3. **Deployment hardening opportunities** — a reverse proxy with authentication in front of
   `/configure` and `/api/`, a strong `CONFIG_WRITE_TOKEN`, a read-only config mount. These belong
   in deployment docs, not as code-level issues.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain
- Prefix intentionally unused parameters with `_` (the lint rule allows it)
- Do not silence the compiler or linter with `@ts-ignore`, `@ts-expect-error` or `eslint-disable`
  to get a check green; fix the cause. A suppression needs a comment naming the constraint.

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.
- Component selectors use the `app` prefix (`app-` kebab-case elements, `app` camelCase attributes); ESLint enforces it.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.
- Use semantic HTML first; preserve visible focus, keyboard operation and accessible names.
- jsdom cannot evaluate `color-contrast`, so the shared axe helper disables it. The browser matrix in
  `e2e/a11y.spec.ts` checks it in Chromium in every layout, registered theme and width, over a solid
  backdrop (background images and gradients removed, so text over a real image is not covered). A
  passing axe test is not proof of WCAG compliance: look at the result in a real browser when you
  change colours, surfaces or tokens, and name controls from their visible text.

### Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `computed()` for derived state
- Set `changeDetection: ChangeDetectionStrategy.OnPush` in `@Component` decorator
- Prefer inline templates for small components
- Prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- When using external templates/styles, use paths relative to the component TS file.
- Take surfaces from a recipe class in `surfaces.css` and colours from design tokens; do not
  hard-code either in a template.
- Reuse the shared form controls (`AppSegmentedComponent`, `AppSwitchComponent`,
  `AppSelectComponent`) and `CollectionEditorComponent` instead of building new ones.

## State Management

- Use signals for component-local state, derived state, and synchronous application or UI state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead
- Use RxJS for genuinely asynchronous streams such as HTTP, browser events, debouncing, or multi-source async orchestration
- Do not use `BehaviorSubject` as a general-purpose state container; expose readonly signals and update state through service methods
- Use `toSignal()` only at a component or service boundary that consumes a genuine RxJS stream
- Expose state as readonly public signals over writable private signals.

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.
- Do not write arrow functions in templates (they are not supported).

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services (feature-scoped services are provided at the route instead)
- Use the `inject()` function instead of constructor injection
- Services that expose state do not perform I/O in a constructor.

## Error Handling

- Send diagnostics through `LoggerService`; show concise, user-safe copy through `NotificationService`.
- Retry only transient operations. The final fallback owns one notification, and producers must not duplicate it.
- Treat the global error handler as a last resort for uncaught errors, not a replacement for local recovery.
- Do not use raw `console` calls except for the documented last-resort fallback in the global error handler.
  ESLint enforces this in `src/` (`LoggerService` and `main.ts` are the other exceptions) and also
  rejects `NgClass`/`NgStyle`, `BehaviorSubject`, `.mutate()` and the host decorators; the limits of
  those rules are in [ARCHITECTURE.md](ARCHITECTURE.md).
- In `server/`, return the documented status for each failure (`401` bad token, `400` schema
  rejection in the browser's `ParseError` shape, `413` oversized body) and never leak stack traces,
  file paths or the token in a response.

## Coding Standards

- **Format and lint what you touch.** Run `npx prettier --write <file>` and `npx eslint --fix <file>`
  on each file you create or modify. Prettier is `printWidth: 100`, single quotes; `.editorconfig`
  sets 2-space indent and a final newline. The pre-commit hook (`lint-staged`) enforces the same.
  Formatting-only commits go in `.git-blame-ignore-revs` (`git config blame.ignoreRevsFile
  .git-blame-ignore-revs` makes `git blame` skip them); merge pull requests with a merge commit,
  not a squash, so those SHAs survive.
- **Comment only when context is not readily apparent from the code.**
  Generic explanations do not qualify: `// Log for debugging` above a log call,
  `// Validate for safety`, `// Retry for reliability`. Useful comments record a specific constraint,
  invariant, browser or jsdom quirk, or tradeoff. Before adding a comment, identify the
  misunderstanding or incorrect change it would prevent; if there is none, omit it. Do not narrate
  or repeat code, and do not repeat a comment at each call site.
- Name functions and methods with action verbs (`get`, `load`, `build`, `resolve`, `compute`).
  Avoid noun-only names for callables. Predicates (`is…`, `has…`) are the exception.
- Keep `dashboard.models.ts` the single home of the config schema and cross-collection rules (IDs
  unique across categories, applications and bookmarks; `apps`, `bookmarks`, `favorites` reserved).
  When the schema changes, update in the same work unit: parser and loader specs, sidecar validation,
  `config/dashboard.example.yaml`, and the README configuration reference. `dashboard.example.spec.ts`
  and `server/src/app.spec.ts` fail when the example misses a schema field or the sidecar rejects it.
- Do not hand-edit generated or pinned output: `package-lock.json` (use `npm install`), `dist/`,
  `coverage/`, and the image digest in `deploy/kubernetes/` (pinned by CI).
- Third-party GitHub Actions are pinned by commit SHA with the version in a trailing comment;
  Dependabot (`.github/dependabot.yml`) raises the updates. `@playwright/test`, `@axe-core/playwright`
  and `@lhci/cli` arrive in its `dev-tooling` group. A Playwright bump must be paired in the same PR
  with the `image: mcr.microsoft.com/playwright:v<version>-noble` line of the `browser` job in
  `test.yml` (a unit spec fails until they match) and with `npm run test:e2e:update:docker`, since a
  new Chromium can change the screenshots.
- The pull request report comment is built by `scripts/ci-report.mjs` (tests in
  `scripts/ci-report.test.mjs`). It must keep validating what it reads from artifacts: they are
  written by code of the pull request. `PR_ATTACHMENT_TOKEN` expires; when images stop appearing in
  the comment, renew it (Actions and Dependabot secrets).
- No new dependencies without need: the app is intentionally small (the initial bundle has a warning
  and an error budget in `angular.json`). Ask first (see Boundaries).

## Testing Standards

- Test observable behaviour: startup completion, retry boundaries, fallback ownership, signal
  derivations, rendered interactions, accessibility, and failure guards. Do not test wiring,
  framework internals, echoes of the implementation or private fields.
- Target exactly the code your change touches: every changed or added behaviour has a test, and
  every new test must fail without the change. Do not add tests for unrelated pre-existing logic.
- Use Vitest (`describe`/`it`/`vi`) and `@testing-library/angular` with `@testing-library/user-event`;
  query by role and accessible name, not by CSS class or component internals.
- Component specs of a covered state run the shared axe helper in `src/testing/a11y.ts`.
- Browser tests live in `e2e/` (Playwright, Chromium, run against the production build). They load
  a controlled configuration, theme, layout and viewport through the `dashboard` fixture, use a fixed
  clock and reduced motion, and fail on any request to another origin; never add fixed waits.
- Use fake timers or an injectable clock for time-dependent tests (retry delays, toast dismissal,
  polling). Never rely on real waits.
- Specs sit beside their source as `*.spec.ts`; the sidecar's live in `server/src/*.spec.ts`.
- Never commit `.only`, `fit`, `fdescribe` or skipped tests to get green; `check:focused-tests` fails CI on them.
- Never weaken a test, a coverage threshold (`angular.json`; the sidecar's are in
  `server/vitest.config.ts`), or an assertion to pass a check. A file with nothing to cover is
  excluded with a reason, not by lowering a threshold.
- Sidecar changes need tests for token auth, schema rejection and the atomic write path.

## Verification by change

Use the Change Map in [ARCHITECTURE.md](ARCHITECTURE.md#change-map) for the full list. Minimum:

| Change                       | Run                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| App logic, services          | the affected specs, then `npm run lint` and `npm run format:check`                  |
| Templates, styles, tokens    | affected specs, `npm run build -- --configuration production`, the browser job (`npm run test:e2e`); look in a real browser for a new design |
| Config schema                | parser, loader and sidecar specs; keep the example YAML and README aligned          |
| `server/`                    | `npm --prefix server run typecheck` and `npm --prefix server test`                  |
| Dockerfile, nginx, `deploy/` | `npm run verify:k8s` for manifests; CI builds and starts the image on every PR     |

UI changes are verified on the real surface: open the app in a browser, in both layouts
(`horizontal`, `vertical`) and every registered theme when the change is visual.

## Commits and PRs

- Branch from `develop`; use `feat/…`, `feature/…`, `fix/…` or `docs/…` names. Pull requests target
  `develop`; `main` is the release branch (the Docker and release workflows run there).
- Use Conventional Commit subjects with a scope, matching history: `feat(configurator): …`,
  `fix(status): …`, `docs(search): …`, `test(dock): …`.
- User-visible changes add an entry under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md), in the
  existing sections (New Features, Changed, Bug Fixes, CI & Tooling, Testing & Quality,
  Documentation) and in user terms. Internal refactors and test-only changes do not.
- Documentation changes follow the code: update `README.md` for user-facing behaviour and
  `ARCHITECTURE.md` for ownership, flows or the change map in the same pull request.
- Never push to `main` or `develop` directly, never force-push, and never list an agent as a
  commit co-author. Drafting a commit or PR does not authorize publishing it.
- Before working on an issue, check for an existing branch or pull request.

## Boundaries

- **Ask first**
  - Large cross-cutting refactors (moving ownership between `core/`, `shared/`, `features/`).
  - New runtime dependencies in the app or the sidecar.
  - Changes to the `dashboard.yaml` schema that break existing files (the app must keep reading old
    files; additive, optional fields are the default).
  - Changes to the sidecar's HTTP contract, auth, or the atomic-write procedure.
  - Destructive changes to deployment manifests, the Dockerfile, or CI workflows.
- **Never**
  - Commit secrets, tokens, or a real `dashboard.yaml`.
  - Put `CONFIG_WRITE_TOKEN` or any credential in the browser bundle, a log, or an API response.
  - Edit generated or pinned files by hand when a generation workflow exists.
  - Use destructive git operations unless explicitly requested.
  - Bypass hooks (`--no-verify`) or CI gates.

## References

- [`README.md`](README.md) — setup, user-facing configuration, deployment
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — ownership, flows, change map
- [`CHANGELOG.md`](CHANGELOG.md) — user-visible change log
- [`config/dashboard.example.yaml`](config/dashboard.example.yaml) — configuration example
- [getmando-specs](https://github.com/rackandhost/getmando-specs) — capability specs and active proposals
