# App status

Applications with `healthCheck` show an UP or DOWN badge. The sidecar probes them from the server; the
browser only reads `GET /api/status`.

## Sub-features

- `status-up` any HTTP response is UP.
- `status-down` a network failure or timeout is DOWN.
- `status-name` the state is part of the card link and search option names.
- `status-private` `/api/status` carries only status and time per app id.

## How to get to it (user POV)

- Open `/` and read the card badge.
- Search for the app and read the row badge.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- A plain `$h launch` (the sidecar checks every 2 s; the browser polls no faster than every 5 s).

- **Badges.** Run `$h run <id> scenarios/app-status.mjs`. Links `Up Service, online` and `Down Service,
  offline`, the same states in search, and an API body with only `up` and `down`, each with `status`
  and `checkedAt`. Proof: `api-status.json`.

## Gotchas

- Allow 15 s for the first badge.
- In search options Chromium computes `Up Service , online` (space before the comma): match ` ?,`.
- The badge itself is `aria-hidden`; assert the accessible name and read the screenshot.
