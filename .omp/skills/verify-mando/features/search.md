# Search

A search window over applications and bookmarks, with one web search row per enabled engine. It never
filters the dashboard grid.

## Sub-features

- `search-open` opens with focus in the field.
- `search-match` matches name, description and tags.
- `search-open-result` Enter or click opens the highlighted row.
- `search-web` a `Search “<query>” on <engine>` row per engine.
- `search-close` Escape or `ESC` closes, clears and returns focus.

## How to get to it (user POV)

- Press `/` on the dashboard, outside an editable field.
- Choose the `Search` button.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- A plain `$h launch`.

- **Both entry points.** Run `$h run <id> scenarios/search.mjs`. `/` then `alpha` lists the app and the
  DuckDuckGo row; Enter opens the app in a new tab and closes the window. The button then `zzz` lists
  only the web row; Escape returns focus to the button.

## Gotchas

- Keys typed before the combobox is focused are lost: assert focus first.
- Do not activate the web row: it leaves the machine and the run fails on the unexpected origin.
- `/` does nothing on `/configure` or with the theme picker open (`e2e/keyboard.spec.ts`).
