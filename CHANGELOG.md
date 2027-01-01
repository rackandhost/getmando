# Changelog

## Unreleased

### CI & Tooling

- **Angular 22**: the app moves from Angular 21 to 22, with TypeScript 6 and `@ng-icons` 36. Building from source needs Node.js 24.15 or later; the Docker image is built as before. This also clears the known advisories in the build and test dependencies.
- **Documentation pushes no longer rerun the tests**: a pull request, or a push over a commit that already passed, that only changes Markdown (other than `AGENTS.md`) or `screenshots/` skips the test, container and browser jobs. The secret scan still runs.

### New Features

- **Install Mando as an app**: over HTTPS (or on `localhost`), your browser can install the dashboard on a phone or desktop, where it opens in its own window. The browser's bar takes the colour of the theme. No offline mode. See [Install as an app](README.md#-install-as-an-app).

- **Dated backups**: every save from the configurator now keeps the previous file as `backups/dashboard-YYYYMMDD-HHMMSS-<hash>.yaml` next to `dashboard.yaml`. How many to keep is the new `settings.backups` (default 5, up to 50; `0` makes none), also in the configurator's Settings. The sidecar lists, serves and deletes them under `/api/backups`, with the write token.

- **An empty dashboard shows the way**: with no applications or bookmarks it welcomes you with links to the configurator, to import a YAML file and to restore a backup; an empty category says which one it is.
- **Restore a backup from the configurator**: `Data` lists the backups with their date and how many changes each would make; each can be opened to see them, loaded into the editor (applied when you save), downloaded or deleted.

### Changed

- **Clearer notifications**: each one has an icon for its level; errors now stay until you dismiss them, and at most three are shown at once. Saving says when the previous version was kept as a backup, and saving with an empty write token says what is missing.
- **A tidier configurator and dashboard**: no section numbers beside the headings and no setup or welcome eyebrows, 44 px buttons, a simpler section list, a star on the Favorites category, and accent-coloured text selection and caret.
- **Save is always at hand in the configurator**: it moves to a bar at the bottom of the screen that says how many changes are unsaved (Save is off when there are none), offers to discard them, and asks for the write token there.
- **No starting-point step in the configurator**: it opens with your saved configuration, or empty on a first run. `Starting point` and `Export` become one `Data` section at the end, with Start empty, Import YAML, Reload saved, Copy, Download and the backups.
- **Refreshed controls**: a palette icon for themes, a sliders icon for the configurator in the header, named `Settings` / `Dashboard` and `Theme` buttons in the vertical bar, and no row numbers on applications and bookmarks.
- **`dashboard.yaml.bak` is no longer written**: the copy of the previous version now lives in `backups/`. An existing `.bak` is left where it is; point any script that read it at `backups/`.

### Bug Fixes

- **New items in the configurator no longer repeat an ID**: after deleting one, Add could give the next category, application or bookmark the ID of another, and the draft did not validate until one was renamed.
- **A backup that failed to load is read again**: after a network blip its row kept saying it could not be read until you left the page. Opening the row again, or the next save or deletion, now retries.
- **Saving no longer overwrites newer changes**: if `dashboard.yaml` changed since the configurator loaded it, Save writes nothing and asks whether to load the server's version or overwrite it. Scripts that post to `/api/config` work as before; they can send `If-Match` to get the same protection.
- **Unsaved changes in the configurator are no longer lost without a warning**: reloading or closing the page now asks first, and going to the dashboard and back keeps your draft.
- **Applications with automatic initials each get their own icon**: they all showed the first one's. Names or initials with `&` or `<` no longer give a broken image.
- **Background images with spaces or parentheses in their name are shown**.
- **The configurator's dropdowns behave**: choosing with the mouse no longer reopens the list, and `Escape` closes only the list, not the row being edited.
- **Status badges recover on their own**: after about a minute without an answer the dashboard gave up until reloaded and kept showing the last `UP` / `DOWN` as if current. Now the badges are hidden while there is no answer, and it asks again every 5 minutes and when you return to the tab.
- **Save stays busy while it is saving, even if you leave and come back**: going to the dashboard and back during a save used to enable the button again, so a second save could be sent over the first.
- **Renaming a category in the configurator keeps its applications**: they followed the old ID, so the draft stopped being valid until each one was reassigned.
- **Saving no longer sorts your categories**: showing the dashboard reordered the loaded configuration, and a later save wrote the categories in A–Z order.
- **Local image builds no longer include your configuration**: `docker build` from a working copy put `public/config/`, with `dashboard.yaml` and `backups/`, in the web root. If you published such an image, treat what was in that folder as seen.
- **A failed save no longer shows server paths**: the sidecar answers a fixed message and writes the cause to its log.
- **The security headers are now sent**: the dashboard, its files and `dashboard.yaml` went out without `X-Frame-Options`, `X-Content-Type-Options` and `Referrer-Policy`. **If you embed Mando in an iframe from another origin (for example in another dashboard), it will stop showing there.** The obsolete `X-XSS-Protection` header is no longer sent.
- **The previous configuration is no longer public**: the web server answered `/config/dashboard.yaml.bak` (the copy made by every Save from the configurator) and `/config/dashboard.yaml.tmp` to anyone who asked, without the write token. Only `/config/dashboard.yaml` is served now. If the previous configuration held internal addresses you did not mean to expose, treat them as seen.

## v3.0.1

### CI & Tooling

- **Node 24**: the Docker build stages move from `node:20-alpine`, which is out of support, to `node:24-alpine`, CI moves from Node 22 to 24, and the sidecar bundle targets Node 24, the version the production image already ran. Dependabot no longer proposes Node majors.
- **Dependency updates**: Angular 21.2.28 and the other minor and patch releases of the app and the sidecar, including `fastify` 5.12.10; `npm audit fix` updates the vulnerable development dependencies. Dependabot no longer proposes major versions of `typescript`, `@types/node`, `js-yaml`, `@ng-icons/*` or `@angular-eslint/*`, and raises Playwright on its own.
- **The running app is verified on every pull request**: the `browser` job now drives the production build against the real write sidecar (`e2e/verify/`): dashboard, first run, search, theme, saving from the configurator with a wrong and a right token, the read-only deployment and the status badges. A failing scenario fails the job, which blocks the merge. The pull request report shows each scenario with a screenshot and, when it fails, its error; the full evidence is in the `verify-evidence` artifact. The same checks run locally with `e2e/verify/verify-mando.sh all`.

## v3.0.0

### New Features

- **Interface redesign**: the dashboard and the configurator have a new look built on shared design tokens and glass surfaces that keep an opaque floor under the glass, so text stays legible over any background image in both themes. The dashboard has a one-row clock and a sticky dock (clock, search, categories) that compacts into a band while you scroll; on phones the search and tabs stick on their own. The dock only compacts when the page has enough rows to keep scrolling and the window is tall enough (720 px; 500 px on the phone layout and the configurator), so it never loops between its two states. The configurator has a section navigation (a column on desktop, a chip bar up to 900 px), inline row editors, an error summary whose entries jump to the field, and no horizontal overflow down to 195 px. Nunito and IBM Plex Mono are now served by the app instead of Google Fonts. No change to `dashboard.yaml`.
- **Layout option: horizontal bar or vertical bar**: a new `settings.layout` (`horizontal` or `vertical`, default `horizontal`) chooses how the dashboard and the configurator are arranged. `horizontal` is the existing page, unchanged. `vertical` puts the brand, clock, search, categories and actions in a sticky sidebar beside an app grid that uses the full width (below 1024 px the sidebar becomes a bar on top that keeps the search and the categories stuck while you scroll). The configurator follows the same layout, with its section navigation in the sidebar. Choose it in the configurator's Settings section (a Layout control with a schematic of each) or in the YAML. A file without `layout` keeps rendering the horizontal layout, and `itemsPerRow` only applies to it, so the configurator disables that field with the vertical layout. Saving a layout change redraws the editor in the new layout and keeps you at the same section.
- **Status badge is a text pill**: the health badge of an application card is now a pill with a status dot and the label `UP` or `DOWN` instead of a ✓ / ✕ circle. The label, not only the colour, carries the state, and the card's accessible name reads `<name>, online` or `<name>, offline`. Nothing changes in `healthCheck` or in `GET /api/status`.
- **Write capability endpoint**: the sidecar exposes a public, read-only `GET /api/capabilities` that answers `{ "write": boolean }`. The configurator disables Save when the server reports that writing is off (no `CONFIG_WRITE_TOKEN`); if the endpoint cannot be reached Save stays enabled, as before. The endpoint never returns the token.
- **Catppuccin Mocha and the theme picker**: a third theme, `catppuccin-mocha` ([Catppuccin](https://catppuccin.com) Mocha, with the palette's mauve accent), and a picker to choose among the themes. The picker opens from the **Change theme** button of the header (or the bottom of the sidebar in the vertical layout) as a modal dialog with a search field and a swatch per theme: `↑ ↓` or the mouse preview a theme on the page, `↵` or a click applies it, `Esc`, Close or a click outside go back to the one you had. The choice is kept in this browser (`dashboard-theme`). The dialog is a native `<dialog>` (focus trapped, page behind inert) with a listbox the keyboard drives from the search field; axe reports no violation in the three themes at 1440, 390 and 320 px. Because axe cannot decide contrast over the dialog's translucent panel, every text / surface pair of every theme, that panel included, is checked by the unit contrast audit instead. Initial bundle 828.0 kB (+15.9 kB over `develop`; 181.0 kB transferred).
- **Default theme control in the configurator**: the Settings section has a **Default theme** control (the same swatches, plus `Auto`, which follows the system) that sets `settings.theme`. Like Layout it changes the draft only: the page keeps the theme you picked until you save.
- **Spotlight search**: the in-page search bar and its engine menu are replaced by a Search button (a magnifier before the category tabs, a full-width button with a `/` keycap in the vertical layout's sidebar) that opens a search window. Press `/` on the dashboard to open it (never while typing in a field, with another dialog open or with Ctrl, Cmd or Alt held; Shift is allowed for layouts where `/` needs it). The window lists the applications and bookmarks matching the name, description or tags, and one "Search the web" row per enabled engine. `↑ ↓` move the highlight (wrapping), `↵` or a click opens the result as a real link, so `target`, `rel` and the Ctrl, Cmd and Shift keys behave like the cards, and `Esc`, the `ESC` button or a click on the backdrop close it. Applications with `healthCheck: true` show their `UP` / `DOWN` pill. With no match only the web rows show; with no engine enabled it says so.

### Changed

- **Light and dark are themes, and `Toggle theme` is the picker**: `settings.theme` accepts `auto`, `dark`, `light` and `catppuccin-mocha` (default `dark`, as the schema already had; the README listed `auto`) and is the default for every browser that has not picked a theme. `auto` keeps following the system. The one-click light/dark toggle is gone: the picker needs one more click for the same switch. A stored `dashboard-theme` that is not a theme is now ignored instead of trusted. Saving a configuration whose `theme` differs from the one in force clears that browser's own choice, so the theme you saved shows at once; saving other settings keeps it. `catppuccin-mocha` uses `darkBackgroundImage`. Existing `dashboard.yaml` files keep their meaning; the app now selects a theme with `<html data-theme>` instead of the `dark` class.
- **Search no longer filters the dashboard**: typing in the search window leaves the grid, the category tabs and the heading alone; the `Results` heading, the dimmed categories and the `Try adjusting your search query` message are gone. The sticky docks were re-measured without the search bar: the desktop dock goes from 324 px to 228 px when compact, and the phone dock keeps its height when scrolled.
- **`zod` 4.6.7 and a larger initial bundle**: the schema library is updated in the app and in the sidecar to fix `GHSA-mrhx-c7xc-m3w5` (validating oversized collections could exhaust memory); the same `npm audit fix` brings `fastify` to 5.12.8 and `fast-uri` to 3.1.9 and 4.2.4. The initial bundle grows from 823.8 kB to 967.7 kB (+144 kB, measured: the release that fixes the advisory is the one that grew), so the first load is heavier. Behaviour and configuration files are unchanged.

### Bug Fixes

- **Status badge behind a reverse proxy**: an application can set an optional `healthCheckUrl` (http or https) that the status check probes instead of `url`. A reverse proxy such as Pangolin answers every request itself, so checking `url` kept reporting `UP` for an app that was down; point `healthCheckUrl` at the app's internal address to get its real state. Without it the check uses `url`, as before. The configurator shows a Health check URL field while Health check is on, and `GET /api/status` still never exposes the URL.
- **Accessibility findings of the previous UI**: the toast host no longer carries an ARIA attribute that its role prohibits, and each application card's accessible name now contains its visible text. Lighthouse accessibility goes from 96 to 100 on desktop and mobile.
- **Contrast and focus findings of the layout verification**: the placeholder of the configurator's text fields uses the muted colour (3.4 : 1 → 8 : 1 in the light theme); the section numbers of the configurator keep 4.5 : 1 under the shadow of the sticky chip bar; the categories row no longer counts as a scrollable region with nothing to focus while a search is typed; and a category tab that takes focus at the edge of the bar is scrolled clear of the edge fade.
- **Names that contain the visible text**: the configurator's "Start empty" and "Load mounted YAML" cards, the theme picker's options (name, description and the Active marker) and its Close button (`Close ESC`) now have accessible names that contain the text they show, so voice-control users can say what they see. Found by running axe in a real browser, which the jsdom tests cannot do.

### CI & Tooling

- **Pull request report**: every pull request from this repository, Dependabot's included, gets one comment with the result of each CI job, the unit test counts, the coverage of the app and the sidecar against their thresholds, the browser tests, the Lighthouse scores and the six screenshots as images (with the diff of any that changed). It is rebuilt on every push. Images need the `PR_ATTACHMENT_TOKEN` secret; without it the comment is posted as text. The sidecar's coverage reporters were silently ignored (a misspelt option); fixed, so its coverage summary is now produced.
- **Browser checks on every pull request**: a new `browser` job builds the production application and runs the accessibility matrix, the keyboard and dock tests, the six screenshots and Lighthouse inside the official Playwright image, so a visual, accessibility or performance regression fails the pull request and leaves the Playwright report, the screenshot diffs and the Lighthouse reports as downloadable artifacts. A spec fails when the image tag and the installed Playwright version differ, so a Playwright update has to bring its screenshots with it.
- **Beta images on Forgejo**: a manually dispatched Forgejo workflow (`.forgejo/workflows/beta-publish.yml`) builds `develop` and publishes a multi-arch `beta` image to the Forgejo container registry. The GitHub workflows are untouched: Forgejo ignores `.github/workflows` once `.forgejo/workflows` exists and GitHub ignores `.forgejo`. Betas are tagged `beta`, `v<version>-beta.<run number>`, and `sha-<commit>`, never `latest`.
- **Stricter lint**: `npm run lint` now also checks the Angular templates (external and inline) with the accessibility rules of `angular-eslint`, the sidecar in `server/src/` and `scripts/`, and it enforces by rule what `AGENTS.md` only asked for: the import boundaries between `core/`, `shared/`, `features/`, `views/` and the sidecar, no raw `console` in the app outside `LoggerService`, and no `NgClass`, `NgStyle`, `BehaviorSubject`, `.mutate()` or host decorators. Staged `.html`, `server/` and `scripts/` files are linted on commit. The static header logo now uses `NgOptimizedImage`.
- **Secret and private-address scan**: pull requests run `gitleaks` (pinned and checksum-verified) over their commits with the repository's `.gitleaks.toml`, which adds a rule for private, CGNAT and link-local IPv4 addresses so real network addresses do not reach the repository; examples use `192.0.2.x`. `npm run verify:gitleaks` checks the rules, the pre-commit hook scans staged changes when `gitleaks` is installed, and a pull request template carries the documentation checklist. The configurator's health check URL placeholder now shows `https://192.0.2.10:8006`.
- **Safer, bounded CI runs**: the `Test` workflow now runs with a read-only repository token, cancels the run of a pull request when a newer commit is pushed to it, and gives its `test` job a 15-minute limit (the slowest of the last five runs took about 3 minutes), as the `gitleaks` job already had.
- **Pinned actions and Dependabot**: the third-party actions of the GitHub workflows are now pinned by commit SHA instead of a moving tag, and Dependabot opens weekly, grouped update pull requests against `develop` for the app's npm dependencies, the sidecar's, the actions and the Docker base images (`@angular/*` major versions are left to `ng update`). Dependabot reads its configuration from `main`, so it starts once this reaches a release; its security updates always target `main` and ignore these groups.
- **Production dependency audit**: pull requests fail when `npm audit` finds a critical advisory in a production dependency of the app or of the sidecar; development-only tooling never fails them.
- **Container build and start on every pull request**: the `Test` workflow now builds the whole image (linux/amd64, not pushed) and starts it with no write token and no mounted config, and fails unless nginx answers `/health` and the sidecar answers `/api/capabilities` with `{"write":false}` through it. A `Dockerfile` that cannot build the sidecar, as happened when the theme registry was not copied into the sidecar stage, now fails the pull request instead of the build on `main`.
- **Wider formatting scope**: `npm run format:check` and the pre-commit hook now cover the sidecar (`server/src`), the scripts, the stylesheets, the TypeScript, build and proxy configuration, the example and deployment YAML and the GitHub and Forgejo workflow files, not only `src/**/*.{ts,html,scss}`; ten files that did not follow the project style were reformatted in a formatting-only commit, which `.git-blame-ignore-revs` lists so `git blame` skips it. Markdown, lockfiles and `package.json` stay out.
- **Browser test harness**: a `e2e/` project runs Playwright in Chromium against the production build, with a fixture that opens the dashboard or the configurator in a given layout, theme and width from the example configuration, with a fixed clock and reduced motion, and that fails any test that requests another origin (the icon CDN is answered locally). `npm run test:e2e` builds and runs it; `e2e/` is linted and formatted like the rest. The browser matrix and the CI job come in the following changes of this series.

### Testing & Quality

- **Performance**: Lighthouse performance median 86 on desktop (84 before) and 61 on mobile (62 before); the initial bundle is 770.9 kB against 743.4 kB on `develop` (the 500 kB warning budget was already exceeded). With a hardware GPU the dashboard keeps its frame rate while scrolling at 4× CPU throttle; with a software rasteriser (no GPU) the sticky band's blur over many cards can drop desktop frames. The layout option, measured against that same `develop` on the desktop preset (median of 3): 89 horizontal and 85 vertical against 86, accessibility and best practices 100 in both, and the initial bundle grows to 812.1 kB (+41 kB).
- **The example configuration is tested**: a spec fails when `config/dashboard.example.yaml` lacks a field of the configuration schema (the lists of fields are read from the schema), when it is not accepted by the schema, or when it does not survive parse, serialize and parse, and a sidecar test posts it to `POST /api/config`. A field added to the schema without the example, or dropped by the canonical serializer, now fails the tests instead of being found by hand.
- **Coverage over the whole app and the sidecar**: `npm run test:coverage` now measures every file under `src/app` (it covered only `core/services` and `core/initializers`) and fails below 90 % statements, 85 % branches, 90 % functions and 90 % lines (today 95.4, 92.5, 93.9 and 96.4 %), where it only checked 70 % of statements. The sidecar measures its own coverage in CI (88 / 80 / 78 / 88 % thresholds against 94.3, 87.2, 84.4 and 95.4 %) and uploads the report; a new test covers the atomic write when the backup step fails, which leaves the live file intact and removes the temporary file.
- **Initial bundle budget**: the production build now warns above 1000 kB and fails above 1050 kB for the initial bundle (it is 967.7 kB), instead of a 500 kB warning that was already exceeded and an error at 1 MB, so growth is noticed when it happens and not after several releases.
- **Accessibility matrix in a real browser**: Playwright runs axe in Chromium, with colour contrast on, over the dashboard and the configurator in the horizontal and vertical layouts, every theme and 1440, 834 and 390 px wide (72 states, about half a minute), including the search modal and the theme picker open. Contrast is checked over a solid backdrop, so text over a background image is not covered.
- **Keyboard and dock behaviour in a real browser**: Playwright checks that `/` opens the search on both dashboard layouts (and Shift+7 on layouts where `/` needs Shift) and stays out of the way on the configurator, in a text field, with the theme picker open and with Ctrl, Meta or Alt held; that Escape closes the search and returns focus to its trigger; that the arrow keys move and wrap the highlight and Enter opens the result in a new tab; that the theme picker previews, applies, restores and keeps the choice after a reload; that the configurator starts from the mounted YAML and its Default theme control changes the draft and not the page; and that the sticky dock settles in one state, with many and with few applications, on desktop and phone.
- **Lighthouse gate**: `npm run lighthouse` audits the production build three times on desktop and on mobile and fails when accessibility or best practices drop below 100, or performance below 70 (desktop) or 50 (mobile); measured with the committed example configuration: performance 77 desktop / 63 mobile locally and 78 / 57–88 in CI, accessibility and best practices 100. Reports stay local (no public upload). The local test server can now answer the two startup API calls (`--stub-api`), and serves the committed example dashboard configuration, so the audit sees neither 404 console errors nor the icon CDN. This replaces the manual performance line above.
- **Screenshot baselines**: six screenshots of the dashboard and the configurator (both layouts, light, dark and Catppuccin Mocha, 1440 and 390 px wide) are compared with committed baselines at a 0.2 % pixel tolerance, so an unintended visual change fails the tests and leaves the expected, actual and diff images. The baselines are generated inside the official Playwright container so they match CI; `npm run test:e2e:update:docker` regenerates them and `-- --check` compares without changing anything.

### Documentation

- **Specs moved to their own repository**: the `openspec/` directory now lives in
  [getmando-specs](https://github.com/rackandhost/getmando-specs) instead of this repository, so
  specifications evolve in their own history while this repository stays code-only. README.md and
  ARCHITECTURE.md point there now. Historical entries below keep their original `openspec/...`
  paths: they refer to where those files lived at the time.
- **Example configuration path and completeness**: the committed example is `config/dashboard.example.yaml` (the documentation pointed at `public/config/`, which is git-ignored). The example now shows every field of the schema: `settings.theme`, `lightBackgroundImage` and `darkBackgroundImage` (replacing a commented `backgroundImage` key that the schema does not have), and an application's `favorite`, `healthCheck` and `healthCheckUrl`.

## v2.1.1

### Bug Fixes

- **Kubernetes Smoke Test Port-Forward**: `npm run verify:k8s` could fail intermittently at its PVC-persistence step with `Timed out waiting for /health via port-forward`. The script restarted `kubectl port-forward` on the same local port without waiting for the previous process to exit, so the new forward could die with "address already in use". It now waits for the previous forward to exit before starting the next one, and a late exit event no longer clears the reference to the new forward. Only the verification script changed; the image and the manifests are untouched.

### Testing & Quality

- **Kubernetes Runtime Verification**: The Kustomize base was verified end to end on a kind cluster against the published v2.1.0 image: `kubectl apply -k` and rollout, `POST /api/config` rejected with `401` when no write token is configured, Save with the token served back, and the saved configuration surviving a pod deletion.

### Documentation

- **Release Markers**: The README current-release marker and pinned-tag references now point at v2.1.1, and the verification result is recorded in the archived `kubernetes-support` change.

### Changed Files

- `README.md`
- `openspec/changes/archive/2026-10-03-kubernetes-support/tasks.md`
- `openspec/changes/archive/2026-10-03-kubernetes-support/verify-report.md`
- `package-lock.json`
- `package.json`
- `scripts/verify-k8s.mjs`
- `server/package-lock.json`
- `server/package.json`

### Summary

Patch release with no runtime change to the dashboard or the sidecar: the published image differs from v2.1.0 only by its version number. It fixes the Kubernetes verification script and records the successful runtime verification of the Kubernetes base.

## v2.1.0

### Bug Fixes

- **Configurator Category Select**: In the `/configure` application editor, the Category dropdown showed the first category for every application after loading a `dashboard.yaml`, instead of the application's own. Each application now shows its saved category.

### New Features

- **App Status Indicator**: Applications can opt in to a live health badge with `healthCheck: true`. Dashboard cards show a green ✓ when the app answers and a red ✕ when it does not. Checks run server-side from the `config-write-api` sidecar, so they reflect reachability from the server rather than the viewer's browser and are not blocked by CORS or mixed content. Any HTTP response (2xx–5xx) counts as up; only a connection error or timeout counts as down. Self-signed TLS certificates are accepted for these checks only. Apps without `healthCheck: true` are never probed, so existing `dashboard.yaml` files behave exactly as before.
- **`GET /api/status`**: New unauthenticated, read-only sidecar endpoint returning each monitored app's status and last-checked time. It exposes no URLs or other configuration, and mirrors the already-public `GET /config/dashboard.yaml`.
- **`STATUS_CHECK_INTERVAL_MS`**: New environment variable (default `60000`, validated and clamped) controlling how often the sidecar re-checks monitored apps. The dashboard follows the cadence the server reports, and only polls while at least one app is monitored.
- **Health Check Toggle in the Configurator**: The `/configure` app editor now has a `healthCheck` toggle, preserved across save, load, import, and export.
- **Kubernetes Deployment**: Added a Kustomize base in `deploy/kubernetes/` (namespace, Deployment with the config-write sidecar, Service, Ingress, PVC for `dashboard.yaml`, and an example write-token Secret), with a README section covering kind, k3s, and Talos, including the StorageClass caveat. Deploy with `kubectl apply -k deploy/kubernetes` (never `apply -f`). The base pins the published image by digest, and a new `npm run verify:k8s` script checks the manifests and, when `kind` is available, runs them on a throwaway cluster.

### Changed

- **Sidecar Starts Without `CONFIG_WRITE_TOKEN`**: The `config-write-api` sidecar no longer exits at startup when the token is unset. Read-only deployments now get status checks, while `POST /api/config` keeps rejecting every write with `401`. Deployments that set the token are unaffected.

### Security

- **Production Dependency Updates**: Updated the Angular runtime packages (`@angular/core`, `common`, `compiler`, `forms`, `platform-browser`, `router`, and the matching `compiler-cli`) to 21.2.25, and refreshed `fast-uri` and the sidecar's `fastify` (5.12.5), clearing the production-reachable advisories reported since v2.0.0: an Angular router denial-of-service advisory (it concerns server-side rendering, which Mando does not use), two `fast-uri` parsing advisories, and a `fastify` HTTP/2 trailer denial-of-service. `npm audit --omit=dev` now reports zero vulnerabilities in both the app and the sidecar. No application behavior changed. Advisories that remain are in build and test tooling only (`@angular/cli`, `vitest`, `brace-expansion`) and are never shipped to the browser or the sidecar.

### Accessibility

- **Status Badge**: The badge is decorative (`aria-hidden`) and the state is part of the card's accessible name (for example, "Open Plex, currently up"). A check mark versus a cross keeps the state distinguishable without relying on color (WCAG 1.4.1).

### CI & Tooling

- **Kubernetes Manifest Validation**: CI builds the kustomization and validates it with `kubeconform -strict`. The `kubeconform` download is verified against its published SHA-256 checksum before it runs.
- **Automatic Digest Pinning**: The Docker publish workflow pins the digest of each newly published image into `deploy/kubernetes/`, committed through a bypass-scoped bot account so the `main` branch ruleset stays in force.
- **Windows Portability**: `scripts/check-focused-tests.mjs` now guards its `pathToFileURL` entry-point check so it also runs on Windows.

### Testing & Quality

- **Status Check Coverage**: Added server tests for the status poller, checker, and `GET /api/status` route (real local HTTP, HTTPS, and TCP servers; fake timers), and frontend tests for `AppStatusService` and the card badge, including AXE checks.
- **Category Select Regression Test**: Added a configurator test that renders applications with different categories, including a non-first one, so the dropdown can no longer silently fall back to the first option.

### Documentation

- **Status Indicator and Kubernetes Guides**: Documented the status indicator, the `healthCheck` field, and `STATUS_CHECK_INTERVAL_MS` in the README, documented Kubernetes deployment (including digest precedence), and added `deploy/kubernetes/` to the `ARCHITECTURE.md` repository layout.

### Changed Files

- `.github/workflows/docker-publish.yml`
- `.github/workflows/test.yml`
- `ARCHITECTURE.md`
- `README.md`
- `deploy/kubernetes/*`
- `package-lock.json`
- `package.json`
- `scripts/check-focused-tests.mjs`
- `scripts/verify-k8s.mjs`
- `server/package-lock.json`
- `server/package.json`
- `server/src/app.ts`
- `server/src/index.ts`
- `server/src/status-checker.ts`
- `server/src/status-poller.ts`
- `src/app/core/models/dashboard.models.ts`
- `src/app/core/services/app-status.service.ts`
- `src/app/core/services/app.service.ts`
- `src/app/core/services/yaml-codec.service.ts`
- `src/app/features/configurator/components/collection-editor.component.html`
- `src/app/features/configurator/components/collection-editor.component.ts`
- `src/app/features/configurator/configurator.store.ts`
- `src/app/shared/components/app-card/app-card.component.html`
- `src/app/shared/components/app-card/app-card.component.ts`

### Summary

Adds an opt-in, server-side health badge for dashboard apps and first-class Kubernetes deployment manifests. Fully backward compatible: `healthCheck` defaults to `false`, no `dashboard.yaml` change is required, and the `:rw` volume guidance from v2.0.0 is unchanged. `Dockerfile`, `entrypoint.sh`, and `nginx.conf` are unchanged; the only behavior change for existing deployments is that the sidecar no longer needs `CONFIG_WRITE_TOKEN` to start.

## v2.0.0

### ⚠️ Breaking Changes

- **Config Volume Now Recommended `:rw`**: The `dashboard.yaml` volume mount documented in the README and `docker-compose` examples changed from `:ro` to `:rw` so the new configurator "Save" action can write to it. Existing deployments are unaffected on upgrade: without setting `CONFIG_WRITE_TOKEN`, or if the volume stays `:ro`, the dashboard continues to serve exactly as before — only the new save action fails, with copy/download remaining available.

### Bug Fixes

- **First Run Without YAML**: Starting without a mounted `dashboard.yaml` now uses the default dashboard silently, shows a single Apps category, and leaves the visual configurator ready to start with an empty draft. Invalid or unavailable existing YAML continues to show a configuration warning.
- **Settings Field Error Association**: The configurator's "Items per row" setting now surfaces its validation error inline with `aria-invalid`/`aria-describedby`, matching the pattern already used by metadata and collection fields, instead of only appearing in the top validation summary.
- **Focus After Adding a Collection Item**: Adding a category, application, or bookmark in the configurator now moves keyboard focus to the new item's Name field, matching the existing focus-management behavior after Remove.

### New Features

- **Config Write API**: Added an optional sidecar process (bundled into the existing Docker image, started alongside nginx) exposing `POST /api/config`. It validates a submitted configuration against the same schema the browser already enforces, then atomically overwrites the mounted `dashboard.yaml` (temp file + rename), rotating the previous contents into `dashboard.yaml.bak` first. Requires a shared-secret `CONFIG_WRITE_TOKEN` environment variable; without it, the endpoint rejects every request and the rest of the app is unaffected.
- **Save to Server**: The `/configure` editor now offers a "Save" action alongside copy/download that writes to the mounted `dashboard.yaml` over the server. The first use prompts for the write token (the same value as `CONFIG_WRITE_TOKEN`), stored in this browser only; a rejected token clears the stored value and re-prompts on the next attempt.
- **Browser-Based YAML Configurator**: Added a lazy `/configure` route with typed reactive forms for building and editing dashboard configuration (metadata, settings, categories, applications, bookmarks) without hand-authoring YAML. Users can start from an empty draft, load the currently mounted `dashboard.yaml`, or import a local YAML file, then copy, download, or save a validated, canonically-serialized result.
- **Header Navigation to Configurator**: Added a link next to the theme toggle so users can jump into the configurator (gear icon) and back to the dashboard (arrow icon) without editing the URL by hand. The header tracks the active route to decide which icon, label, and target to show.

### Changed

- **Themed Header Icons**: Replaced the header emoji controls with Heroicons outline so the configurator gear, back arrow, and theme sun/moon inherit light and dark text color instead of staying platform-colored.
- **Shared Configuration Validation**: Extended the dashboard schema with cross-collection validation shared by the loader and configurator: unique IDs across categories, applications, and bookmarks, application `category` values that must match a declared category ID, and category IDs reserved for virtual categories (`apps`, `bookmarks`, `favorites`).
- **YAML Loader Outcomes**: Reworked `YamlLoaderService` to preserve distinguishable outcomes (mounted config, runtime fallback, parse/validation errors) so the configurator can accurately offer a "load mounted YAML" entry point.
- **Footer Landing Page Link**: The "Powered by Mando" footer credit now links to the product landing page (`https://getmando.rackandhost.com`), opening in a new tab.
- **Export Serialization Safety**: Removed an unreachable fallback path in the configurator's copy/download export flow that bypassed schema validation via an unsafe type cast; canonical YAML is now only ever produced from a fully validated `DashboardConfig`.

### Security

- **Dependency Vulnerability Cleanup**: Updated `@angular/core`/`common`/`compiler`/`forms`/`platform-browser`/`router` to 21.2.22 and `js-yaml` to 4.3.2, resolving 13 GitHub-flagged advisories reachable from production dependencies (Angular XSS/sanitization-bypass/denial-of-service issues and a `js-yaml` quadratic-CPU parsing issue). A follow-up `npm audit fix` also cleared the remaining build-tooling-only transitive advisories (bundled in `@angular/cli`'s dependency tree, never shipped to the browser or the server). `npm audit` now reports zero vulnerabilities; no application behavior changed.

### Testing & Quality

- **Configurator Test Coverage**: Added unit and component tests for the configurator routes, store, collection editor, and page component, plus expanded coverage for dashboard model validation, the YAML codec, and the export service.

### Documentation

- **Configurator Export Guidance**: Documented the `/configure` export flow, browser-only validation, and normalization behavior in the README, along with the ID-uniqueness and category-reference constraints for categories, applications, and bookmarks.
- **Refreshed README Screenshots**: Regenerated the light and dark dashboard screenshots in the README from the v2.0.0 UI (themed header icons and the configurator link).
- **UI-First Quick Start**: Rewrote the README "Quick Start (Docker)" around the visual editor: bring up the container with a writable config **directory** mount (`./config:/app/config:rw`, or a named volume) and `CONFIG_WRITE_TOKEN`, then build and save the dashboard from `/configure` with no hand-authored YAML. The full inline `dashboard.yaml` example moved to a new "File-based configuration (advanced)" subsection that points to `config/dashboard.example.yaml`.

### Changed Files

- `.dockerignore`
- `.gitignore`
- `Dockerfile`
- `README.md`
- `config/dashboard.example.yaml`
- `entrypoint.sh`
- `nginx.conf`
- `openspec/changes/archive/2026-09-05-yaml-configurator/proposal.md` (archived after v2.0.0)
- `package-lock.json`
- `package.json`
- `screenshots/dashboard.png`
- `screenshots/dashboard_light.png`
- `server/package.json`
- `server/src/app.spec.ts`
- `server/src/app.ts`
- `server/src/index.ts`
- `server/src/write-config.spec.ts`
- `server/src/write-config.ts`
- `server/tsconfig.json`
- `server/vitest.config.ts`
- `src/app/app.html`
- `src/app/app.routes.spec.ts`
- `src/app/app.routes.ts`
- `src/app/app.spec.ts`
- `src/app/app.ts`
- `src/app/core/models/dashboard.models.spec.ts`
- `src/app/core/models/dashboard.models.ts`
- `src/app/core/services/config-export.service.spec.ts`
- `src/app/core/services/config-export.service.ts`
- `src/app/core/services/config-write.service.spec.ts`
- `src/app/core/services/config-write.service.ts`
- `src/app/core/services/yaml-codec.service.spec.ts`
- `src/app/core/services/yaml-codec.service.ts`
- `src/app/core/services/yaml-loader.service.spec.ts`
- `src/app/core/services/yaml-loader.service.ts`
- `src/app/features/configurator/components/collection-editor.component.html`
- `src/app/features/configurator/components/collection-editor.component.spec.ts`
- `src/app/features/configurator/components/collection-editor.component.ts`
- `src/app/features/configurator/configurator-page.component.html`
- `src/app/features/configurator/configurator-page.component.spec.ts`
- `src/app/features/configurator/configurator-page.component.ts`
- `src/app/features/configurator/configurator.routes.ts`
- `src/app/features/configurator/configurator.store.spec.ts`
- `src/app/features/configurator/configurator.store.ts`
- `src/app/shared/components/app-footer/app-footer.component.html`
- `src/app/shared/components/app-footer/app-footer.component.spec.ts`
- `src/app/shared/components/app-header/app-header.component.html`
- `src/app/shared/components/app-header/app-header.component.spec.ts`
- `src/app/shared/components/app-header/app-header.component.ts`
- `src/app/shared/components/app-shell/app-shell.component.html`
- `src/app/shared/components/app-shell/app-shell.component.ts`
- `src/app/views/dashboard/dashboard.component.html`
- `src/app/views/dashboard/dashboard.component.spec.ts`
- `src/app/views/dashboard/dashboard.component.ts`
- `test-setup.ts`

### Summary

Adds a browser-based visual configurator for building and editing `dashboard.yaml` through accessible forms, plus header navigation between the dashboard and the new `/configure` route with theme-aware header icons, and an optional server-side write API so the configurator can save directly to the mounted file instead of only copy/download. **Breaking change**: the documented volume mount moves from `:ro` to `:rw`; deployments that don't update their mount or set `CONFIG_WRITE_TOKEN` keep working exactly as before, read-only.

## v1.1.0

### New Features

- **Accessible Search Engine Selector**: Added a focused search engine selector with arrow, Home, End, and Escape keyboard navigation, predictable focus management, and focus-based closing.
- **Resilient Error Feedback**: Added a signal-based notification service and accessible toast UI, bounded retries for transient dashboard loading failures, warnings when theme preferences cannot be persisted, and a safe fallback for uncaught application errors.

### Bug Fixes

- **Sticky Header and Finder**: Header, finder, and categories now stay fixed while only the apps area scrolls, improving navigation when dealing with many applications.
- **Toast Styling**: Aligned notification toasts with the application card design through consistent borders, shadows, spacing, and status accents.
- **Dashboard App Grid Spacing**: Added spacing above the application grid so cards no longer sit directly against the dashboard controls.
- **Production Logging Cleanup**: Replaced development-only `console.log` usage in dashboard initialization and config loading flows with a centralized logger service, while removing the dashboard click debug log from production code.
- **Search Popup Query Preservation**: Preserved the current search query when the browser blocks an external search popup.

### Performance

- **OnPush Change Detection**: Enabled `ChangeDetectionStrategy.OnPush` across all application components and made theme and card visibility state signal-reactive so their rendered values remain current without unnecessary tree-wide change detection.
- **Signal-Based Application State**: Migrated synchronous configuration, settings, search, category, bookmark, metadata, filtering, and theme state to Angular signals while retaining RxJS only for asynchronous YAML loading. Theme initialization now tolerates unavailable browser storage and reconciles delayed YAML configuration without overriding user preferences.

### CI / Tooling

- **Release Notes Template**: Updated the `create-release.yml` workflow to generate notes for a new tag from the pushed commit and load the custom categories and exclusions through `configuration_file_path=.github/release.yml`.
- **Node 22 LTS CI Runtime**: Pinned the GitHub Actions Node.js test workflow to Node 22 LTS and documented Node 22 LTS in the README as the recommended local version because it matches CI.
- **Focused Test CI Guard**: Added a repository-level guard that fails pull request CI when committed focused tests such as `.only`, `fit`, `fdescribe`, or `.only.each(...)` are present, with regression coverage for the checker and its CLI contract.
- **ESLint and Scoped Source Formatting**: Added lint-staged ESLint autofixes for staged TypeScript, including `test-setup.ts`, and Prettier formatting for staged TypeScript, HTML, and SCSS. Pull request CI now enforces focused-test detection, linting, scoped formatting, tests, and the production build.

### Testing & Quality

- **Automated Axe Accessibility Checks**: Added reusable axe-core assertions for covered `app-finder`, `app-card`, `app-categories`, and `dashboard` render states. Because CI already runs `npm test`, violations found by those checks now fail the existing test workflow automatically.
- **Core Coverage CI Gate**: Added behavior coverage for core services and initializers, reaching 97.31% statement coverage with a 70% CI threshold and uploaded coverage reports.

### Documentation

- **Architecture Guide**: Added a current contributor architecture guide and linked it from the
  README.
- **Accessibility Testing Policy**: Documented that `npm test` includes axe-core accessibility checks for the covered component states, and that the jsdom helper excludes `color-contrast` until browser-level support is available.
- **Linting Workflow**: Documented local linting, source-only formatting, and staged-file pre-commit automation.

### Changed Files

- `.github/workflows/create-release.yml`
- `.github/workflows/test.yml`
- `.husky/pre-commit`
- `AGENTS.md`
- `ARCHITECTURE.md`
- `CHANGELOG.md`
- `README.md`
- `angular.json`
- `eslint.config.js`
- `package-lock.json`
- `package.json`
- `scripts/check-focused-tests.mjs`
- `scripts/check-focused-tests.test.mjs`
- `src/app/app.config.spec.ts`
- `src/app/app.config.ts`
- `src/app/app.html`
- `src/app/app.spec.ts`
- `src/app/app.ts`
- `src/app/core/errors/global-error-handler.spec.ts`
- `src/app/core/errors/global-error-handler.ts`
- `src/app/core/initializers/dashboard.initializer.spec.ts`
- `src/app/core/initializers/dashboard.initializer.ts`
- `src/app/core/models/dashboard.models.ts`
- `src/app/core/services/app.service.spec.ts`
- `src/app/core/services/app.service.ts`
- `src/app/core/services/bookmark.service.spec.ts`
- `src/app/core/services/bookmark.service.ts`
- `src/app/core/services/category.service.spec.ts`
- `src/app/core/services/category.service.ts`
- `src/app/core/services/config.service.spec.ts`
- `src/app/core/services/config.service.ts`
- `src/app/core/services/icon.service.spec.ts`
- `src/app/core/services/icon.service.ts`
- `src/app/core/services/logger.service.spec.ts`
- `src/app/core/services/logger.service.ts`
- `src/app/core/services/metadata.service.spec.ts`
- `src/app/core/services/metadata.service.ts`
- `src/app/core/services/notification.service.spec.ts`
- `src/app/core/services/notification.service.ts`
- `src/app/core/services/search.service.spec.ts`
- `src/app/core/services/search.service.ts`
- `src/app/core/services/settings.service.spec.ts`
- `src/app/core/services/settings.service.ts`
- `src/app/core/services/theme.service.spec.ts`
- `src/app/core/services/theme.service.ts`
- `src/app/core/services/yaml-loader.service.spec.ts`
- `src/app/core/services/yaml-loader.service.ts`
- `src/app/core/services/yaml-parser.service.spec.ts`
- `src/app/core/services/yaml-parser.service.ts`
- `src/app/shared/components/app-card/app-card.component.html`
- `src/app/shared/components/app-card/app-card.component.spec.ts`
- `src/app/shared/components/app-card/app-card.component.ts`
- `src/app/shared/components/app-categories/app-categories.component.html`
- `src/app/shared/components/app-categories/app-categories.component.spec.ts`
- `src/app/shared/components/app-categories/app-categories.component.ts`
- `src/app/shared/components/app-clock/app-clock.component.html`
- `src/app/shared/components/app-clock/app-clock.component.spec.ts`
- `src/app/shared/components/app-clock/app-clock.component.ts`
- `src/app/shared/components/app-finder/app-finder.component.html`
- `src/app/shared/components/app-finder/app-finder.component.spec.ts`
- `src/app/shared/components/app-finder/app-finder.component.ts`
- `src/app/shared/components/app-footer/app-footer.component.html`
- `src/app/shared/components/app-footer/app-footer.component.ts`
- `src/app/shared/components/app-header/app-header.component.spec.ts`
- `src/app/shared/components/app-header/app-header.component.ts`
- `src/app/shared/components/app-loading/app-loading.component.ts`
- `src/app/shared/components/app-search-engine-selector/app-search-engine-selector.component.html`
- `src/app/shared/components/app-search-engine-selector/app-search-engine-selector.component.spec.ts`
- `src/app/shared/components/app-search-engine-selector/app-search-engine-selector.component.ts`
- `src/app/shared/components/app-toast/app-toast.component.css`
- `src/app/shared/components/app-toast/app-toast.component.html`
- `src/app/shared/components/app-toast/app-toast.component.spec.ts`
- `src/app/shared/components/app-toast/app-toast.component.ts`
- `src/app/views/dashboard/dashboard.component.html`
- `src/app/views/dashboard/dashboard.component.spec.ts`
- `src/app/views/dashboard/dashboard.component.ts`
- `src/index.html`
- `src/main.ts`
- `src/testing/a11y.ts`
- `src/testing/check-focused-tests-cli.spec.ts`
- `src/testing/node-test-harness.d.ts`
- `src/testing/tooling-setup.spec.ts`
- `tsconfig.spec.json`

### Summary

Minor release introducing new user-facing accessibility and error-feedback capabilities, alongside substantial reliability, performance, testing, and contributor-tooling improvements. There are no intentional breaking changes.

## v1.0.1

### Bug Fixes

- **Mobile Background**: Fixed background image shifting when navigating between categories on mobile devices. The background is now rendered on a fixed-position layer independent of content height.

### CI / Tooling

- **Auto-Release Workflow**: Added GitHub Actions workflow that automatically creates a tag and GitHub release when pushing to `main`.

### Legal

- **License**: Added GNU General Public License v3.0 (project was previously unlicensed).
- **License Badge**: Updated shields badge to reflect GPL v3.0.

### Documentation

- **README**: Updated version references and license information.

### Changed Files

- `package.json`
- `package-lock.json`
- `README.md`
- `CHANGELOG.md`
- `LICENSE`
- `src/index.html`
- `src/styles.css`
- `src/app/views/dashboard/dashboard.component.ts`
- `src/app/views/dashboard/dashboard.component.spec.ts`
- `.github/workflows/create-release.yml`

### Summary

Patch release that fixes a mobile background shifting issue, adds automatic release CI/CD, and licenses the project under GPL v3.0.

## v1.0.0

### New Features

- **Favorite Applications**: Added support for marking applications as favorites. Favorites are automatically grouped into a dedicated "Favorites" category and can be filtered via search.

### Testing & Quality

- **Component Test Suite**: Added comprehensive tests for `app-header`, `app-card`, `app-categories`, `app-finder`, and `dashboard` components.
- **Service Test Coverage**: Added unit tests for `AppService`, `CategoryService`, `SearchService`, and `YamlParserService`.
- **Keyboard Accessibility**: Added keyboard event handling and test coverage for `Space` and `Enter` activation on interactive elements.

### CI / Tooling

- **PR Test Workflow**: Added automated test execution for pull requests targeting `develop` and `main`.
- **CODEOWNERS**: Added `CODEOWNERS` file requiring `rackandhost` approval for changes.

### Changed Files

- `src/app/core/models/dashboard.models.ts`
- `src/app/core/services/app.service.ts`
- `src/app/core/services/app.service.spec.ts`
- `src/app/core/services/category.service.ts`
- `src/app/core/services/category.service.spec.ts`
- `src/app/core/services/search.service.ts`
- `src/app/core/services/search.service.spec.ts`
- `src/app/core/services/yaml-parser.service.spec.ts`
- `src/app/shared/components/app-card/app-card.component.html`
- `src/app/shared/components/app-card/app-card.component.ts`
- `src/app/shared/components/app-card/app-card.component.spec.ts`
- `src/app/shared/components/app-categories/app-categories.component.html`
- `src/app/shared/components/app-categories/app-categories.component.ts`
- `src/app/shared/components/app-categories/app-categories.component.spec.ts`
- `src/app/shared/components/app-finder/app-finder.component.html`
- `src/app/shared/components/app-finder/app-finder.component.spec.ts`
- `src/app/shared/components/app-header/app-header.component.spec.ts`
- `src/app/views/dashboard/dashboard.component.spec.ts`
- `README.md`
- `package.json`
- `package-lock.json`
- `.github/workflows/test.yml`
- `CODEOWNERS`

### Summary

This release marks the v1.0.0 stable release, removing beta references. It introduces favorite application support, significantly expands test coverage across components and services, and adds CI automation for pull requests.

## v0.2.0

### Bug Fixes & Improvements
- **Theme Support**: Added light and dark theme support with different background images
- **Custom Background**: Added ability to use custom background images with URL support
- **Service Improvements**: Added destroy subscriptions in config service to prevent memory leaks

### Changed Files
- `src/app/core/models/dashboard.models.ts`
- `src/app/core/services/app.service.ts`
- `src/app/core/services/config.service.ts`
- `src/app/core/services/settings.service.ts`
- `src/app/core/services/theme.service.ts`
- `src/app/views/dashboard/dashboard.component.ts`
- `src/styles.css`

## v0.1.2-beta

### Bug Fixes & Improvements

- **Mobile UX**: Added arrow icon to app-finder to enable search functionality on mobile devices
- **Documentation**: Added new screenshot and updated version in README.md

### Changed Files

- `src/app/shared/components/app-finder/app-finder.component.html`
- `src/app/shared/components/app-finder/app-finder.component.ts`
- `README.md`
- `screenshots/dashboard.png`

### Summary

Focused on improving mobile user experience with a search icon, alongside documentation and version updates for v0.1.2-beta.

## v0.1.1-beta

### Bug Fixes & Improvements

- **Accessibility**: Added accessibility attributes to the search engines selector (`app-finder`)
- **UI Consistency**: Controlled icon sizes in application cards (`app-card`)
- **Branding**: Added/updated favicon in the application
- **Documentation**: Updated dashboard screenshots

### Changed Files

- `src/components/app-card/app-card.component.html`
- `src/components/app-finder/app-finder.component.html`
- `src/index.html`
- `screenshots/dashboard.png`

### Summary

Improvements focused on accessibility, visual consistency, and visual asset updates for v0.1.1-beta version.
