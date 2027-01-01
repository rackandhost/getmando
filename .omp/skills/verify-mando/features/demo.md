# Demo mode

With `DEMO_MODE=true` the sidecar accepts no write: the configurator saves and keeps its backups in
the visitor's browser, and the mounted `dashboard.yaml` is what each visitor starts from.

## Sub-features

- `demo-notice` the dashboard and `/configure` say changes stay in this browser.
- `demo-save` Save asks for no token, survives a reload and leaves the mounted file untouched.
- `demo-backups` a save keeps a backup in the browser that can be restored.
- `demo-reject` the sidecar answers 401 even to the configured token.
- `demo-reset` a confirmed reset returns to the mounted configuration with no backups.

## How to get to it (user POV)

- Open `/` or `/configure` on the demo deployment.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- `$h launch --demo`, which keeps the write token set so that its rejection is observable.

- **Whole flow.** Run `$h run <id> scenarios/demo.mjs`. Save a title, reload `/`, restore the backup,
  save, then reset. The file and its `backups/` never change, the page sends no write and both
  protected routes answer 401 to the token.

## Gotchas

- `run` starts with empty browser storage, so a scenario is always a first visit.
- `demo-save` and the toast alone prove nothing: assert the mounted file and reload.
