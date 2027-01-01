---
name: verify-mando
description: Verify Mando (the Angular dashboard in this repository, with its configurator and config-write sidecar) by driving a throwaway production instance headless. Use after changing anything a user sees or saves - dashboard, search, themes, layouts, /configure, Save, status badges - and before claiming such a change works.
---

# Verify Mando

The surface is a web UI (`/` and `/configure`) backed by the sidecar in `server/`. The harness builds
the production bundle, runs the real sidecar against a disposable `dashboard.yaml`, serves both from
one origin as `nginx.conf` does, and drives it with Playwright on the system Chromium. Your
`public/config/` is never read or written.

The harness lives in `e2e/verify/` because CI runs it too: the `browser` job of
`.github/workflows/test.yml` runs every shipped scenario and blocks the merge when one fails.

Run every command from the app repository root. `h=e2e/verify/verify-mando.sh`.

Prerequisites, once: `npm install`, `npm --prefix server install`, and a Chromium on `PATH` (or
`PLAYWRIGHT_CHROMIUM_PATH`, or Playwright's own). `flock` and `setsid` are also needed.

## Launch

```bash
$h launch                # seeded config, Save enabled (token `verify-token`)
$h launch --no-token     # read-only deployment: Save disabled, every write 401
$h launch --no-config    # first run: no dashboard.yaml mounted
$h launch --demo         # public demo (DEMO_MODE): writes stay in the browser, token rejected
```

It builds (into the run's own directory, not `dist/`), picks two free ports and returns once the
instance answers, printing `RUN=<id>` and `URL=`. Several instances can run side by side. Teardown is
`$h stop <id>`.

## Doctor

```bash
$h doctor <id>
```

Read-only; exits 1 on any `FAIL`. Checks that both processes and the port belong to this run, that the
sidecar's write capability matches how it was launched, that Chromium exists, and that no source is
newer than the build. A stale build means `stop` and `launch` again: there is no hot reload.

## Drive

```bash
$h run <id> scenarios/<name>.mjs          # shipped in e2e/verify/scenarios/ (see features/)
$h run <id> /tmp/my-check.mjs             # your own, for the change at hand
$h all                                    # every shipped scenario, as CI does; evidence in .verify/all/
```

`all` launches what each scenario needs: a first line `// launch: --no-token`, `--no-config` or `--demo`
asks for that instance. A new shipped scenario needs nothing else to run in CI.

`run` first restores the seed config (`e2e/verify/seed.yaml`), opens a fresh browser (1440x900, dark
system scheme, reduced motion, empty storage) and calls the file's default export:

```js
export default async function ({ page, context, expect, shot, run }) {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mando Verify');
  await shot('home'); // screenshot + ARIA snapshot
  // run.url, run.token, run.evidence, run.configPath, await run.readConfig() / run.readBackups()
}
```

Exit code is 1 on a failed assertion, an uncaught page error or a request to another origin (the icon
CDN is answered locally, as in `e2e/fixtures.ts`). One `run` at a time per instance. A scenario outside
the repository cannot import packages; use what it is given.

Locate by role and accessible name, as `e2e/` does. Phone and tablet: `page.setViewportSize`. The other
layout: change `settings.layout` through the configurator, as `scenarios/configurator.mjs` does.

## Evidence

`.verify/<id>/<scenario>-<HHMMSS>/` (git-ignored by its own `.gitignore`): `<scenario>-NN-<label>.png` and
`.aria.yaml` pairs, `report.json` (result, `/api/` and `/config/` requests with status, console and
page errors), `trace.zip` (`npx playwright show-trace`), and what the scenario writes, such as
`dashboard.saved.yaml`. `stop` adds the build, web and sidecar logs.

Proof standards:

- Drive the path a user takes. Do not set signals or storage, and do not replace the sidecar with
  `page.route`: the real one is running.
- `shot` the action and the resulting state, and look at the screenshots for visual changes.
- For a write, assert the file (`run.readConfig()`, `run.readBackups()`), not only the toast, then reload.
- `PASSED` with unread `consoleErrors` is not clean: a 401 is expected only where a scenario provokes it.
- State what was not covered (see below).

## Cleanup

```bash
$h stop <id>
```

Kills only the two processes carrying this run's `--verify-run=` marker, copies logs into the
evidence, and deletes `$TMPDIR/mando-verify/<id>`. Evidence stays. A failed `launch` stops what it
started but leaves its directory and logs for inspection. Never kill by process name.

## Not covered

- `nginx.conf`, `Dockerfile`, `entrypoint.sh`, `deploy/`: `e2e/verify/serve.mjs` stands in for nginx. Use
  `npm run verify:k8s` and CI.
- Real icons, real background-image contrast, browsers other than Chromium.
- Unit specs, lint and pixel baselines: see "Verification by change" in `AGENTS.md`. This skill adds
  proof on the running app; it replaces none of them.
