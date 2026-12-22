# Themes

A picker that previews a theme while it is highlighted, applies it on Enter or click, and remembers
the choice in this browser.

## Sub-features

- `theme-preview` highlighting a row changes the page without storing it.
- `theme-cancel` Escape restores the theme in force.
- `theme-apply` Enter or click commits and stores it.
- `theme-persist` the choice survives a reload.

## How to get to it (user POV)

- Choose `Change theme, current: <name>` in the header, or in the sidebar with the vertical layout.
- The same button on `/configure`. The configurator's `Default theme` control edits the YAML draft, not
  this device's choice.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- A plain `$h launch`.

- **Preview, cancel, apply.** Run `$h run <id> scenarios/theme.mjs`. `<html data-theme>` changes on
  ArrowDown and returns to `dark` on Escape with nothing stored; after ArrowDown and Enter,
  `localStorage['dashboard-theme']` holds it and a reload keeps it.

## Gotchas

- The attribute changing is not proof of a commit: preview changes it too. Check storage or reload.
- For a visual change, repeat per theme in `src/app/core/themes/theme.registry.ts` and read the
  screenshots; contrast over a real background image is not measured by anything.
