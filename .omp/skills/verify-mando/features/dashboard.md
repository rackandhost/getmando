# Dashboard

The home page shows the dashboard identity and a grid of applications that can be narrowed by
category, favorites or bookmarks. With no configuration file it shows built-in defaults silently.

## Sub-features

- `dash-identity` title as the page heading.
- `dash-categories` category buttons filter the grid.
- `dash-virtual` `Favorites`, `Apps` and `Bookmarks` appear according to config.
- `dash-links` each card is a link to its app, in a new tab when configured.
- `dash-first-run` no mounted YAML: defaults, no warning.
- `dash-icons` applications with automatic initials each get their own icon.
- `dash-background` a background image whose name has spaces or parentheses is applied.

## How to get to it (user POV)

- Open `/`.
- Choose `Back to dashboard` from `/configure`.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- `dash-first-run` needs `$h launch --no-config`; the rest need a plain `$h launch`.

- **Identity and filters.** Run `$h run <id> scenarios/dashboard.mjs`. Heading `Mando Verify`; category
  buttons in order Favorites, Apps, Bookmarks, Media, Network; the pressed one shows only its cards.
- **First run.** Run `$h run <id> scenarios/first-run.mjs`. `GET /config/dashboard.yaml` is 404, the
  heading is `Mando`, no toast, the dashboard says it is empty, and the configurator offers `Start empty`
  but no `Reload saved`.
- **Icons and background.** No shipped scenario: rewrite `run.configPath` before `page.goto` (empty
  `initials` values, a `darkBackgroundImage` with spaces) and compare the `<img>` sources and the
  `#app-background` style.

## Gotchas

- Configured categories are sorted by name; virtual ones come first.
- A monitored card's link name changes to `<name>, online|offline` once a status arrives.
- The vertical layout puts the categories in a sidebar; the `Categories` navigation name is the same.
