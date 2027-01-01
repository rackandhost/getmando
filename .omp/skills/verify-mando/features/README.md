# Mando verification map

The maintained source for verifying what users see in Mando. Read this index before driving, then the
matching feature file. A change that touches several entry points of a feature is not proven by one.

## Baseline preconditions

- From the app repository root: `h=e2e/verify/verify-mando.sh`.
- `$h launch`, then `$h doctor <id>` with no `FAIL`. Only drive an instance this run launched.
- Every `$h run` restores `e2e/verify/seed.yaml` and starts with empty browser storage.
- Seed: title `Mando Verify`, horizontal layout, dark theme, categories `Media` and `Network`, apps
  `Alpha Media` (favorite), `Beta Media`, `Up Service`, `Down Service` (both monitored), bookmark
  `Docs`, search engine DuckDuckGo.

## Driving conventions

- Prefer role and accessible name over CSS or position. `data-theme` on `<html>` and `data-dock` are
  the stable attribute handles.
- Desktop and phone chrome can both exist in the DOM: filter with `{ visible: true }`.
- After opening a dialog, assert its combobox is focused before typing.
- Never use fixed waits; assert the state you expect.

## Proof and skip reporting

- Record the feature, the sub-feature IDs and the evidence directory.
- Report an entry point you did not drive as not verified, even if another one passed.

## Keeping it true

A change to what a user sees or does updates its feature file in the same pull request, and a new
scenario in `e2e/verify/scenarios/` is named in one.

## Feature entry contract

H1, one paragraph, then exactly: `Sub-features`, `How to get to it (user POV)`,
`Driving it with e2e/verify/verify-mando.sh`, `Gotchas`.

## Features

- [Dashboard](./dashboard.md): header, categories, favorites, bookmarks, app links, first run.
- [Search](./search.md): `/` and button, results, web search row, keyboard.
- [Themes](./theme.md): picker, preview, cancel, persistence.
- [Configurator](./configurator.md): editing, unsaved changes, layout, Save with token, conflicts,
  backups, export, read-only.
- [App status](./app-status.md): UP/DOWN badges from the sidecar.
- [Demo mode](./demo.md): the public demo, where saves and backups stay in the browser.

Not mapped yet: sticky dock and rail while scrolling (`e2e/dock.spec.ts`), import and download of a
local YAML, adding, removing and reordering items in the configurator.
