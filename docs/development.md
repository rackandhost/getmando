# Development

## Prerequisites

- Node.js 24 LTS, 24.15 or later (Angular 22 requires it; CI uses Node 24)
- npm 11+

GitHub Actions CI runs on Node.js 24 LTS, and using the same version locally is recommended.

## Setup

```bash
# Clone the repository
git clone https://github.com/rackandhost/getmando.git
cd getmando

# Install dependencies
npm install

# Start development server
npm start

# Build for production
npm run build

# Run lint checks
npm run lint

# Check source formatting
npm run format:check

# Run tests
npm test
```

`npm test` includes axe-core accessibility assertions for the rendered `search-modal`, `app-card`, `app-categories`, and `dashboard` states covered by the component specs, so the existing CI test job fails on violations found in those checks. The shared jsdom helper currently disables axe's `color-contrast` rule because that rule needs browser APIs that are not reliably available in this test environment.

`npm install` runs the Husky `prepare` script automatically. The pre-commit hook uses `lint-staged` to lint staged TypeScript and format staged TypeScript, HTML, and SCSS files under `src/`. The formatting scripts and CI check use that same source-only scope.

## Development Server

The dev server runs on `http://localhost:4200` with hot-reload enabled.

## Local Development with the Write API

`npm start` alone serves a read-only dashboard — the configurator's `Save` action needs the
`config-write-api` sidecar, which normally only runs inside the Docker image. To run both locally
without building the image:

```bash
npm run dev
```

This starts the Angular dev server (`:4200`) and the sidecar (`:3000`) together; `proxy.conf.json`
forwards `/api/*` requests from the dev server to the sidecar, and Ctrl+C stops both. It writes to
`public/config/dashboard.yaml` — the same file the dev server already reads — using the default
token `dev-token` (enter that in the configurator's save prompt). Override `CONFIG_WRITE_TOKEN`,
`CONFIG_PATH`, or `SERVER_PORT` as environment variables to change any of that.

## Building for Production

```bash
npm run build
```

Build artifacts are created in the `dist/` directory.

## Performance budgets

`npm run lighthouse` enforces Accessibility 100, Best Practices 100 and Performance ≥70 on desktop
and ≥50 on mobile.

## Contributing guidelines

- Read [ARCHITECTURE.md](../ARCHITECTURE.md) for the current system flows, ownership boundaries, and
  change map.
- Non-trivial changes follow the spec-driven workflow in the separate
  [getmando-specs](https://github.com/rackandhost/getmando-specs) repository: `openspec/specs/`
  holds the shipped capabilities and `openspec/changes/` the active proposals.
- Follow Angular best practices
- Use TypeScript strict mode
- Write tests for new features
- Do not commit focused tests such as `.only`, `fit`, or `fdescribe`; CI fails fast on them
- Run `npm run lint` before opening a pull request
- Run `npm run format:check` to verify source formatting before opening a pull request
- Ensure accessibility (WCAG AA)
- Keep axe-core component accessibility checks passing; they run as part of `npm test` for the covered component states, with `color-contrast` excluded in jsdom
- Keep components small and focused
