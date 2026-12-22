# Configurator

`/configure` edits the dashboard through forms and saves `dashboard.yaml` to the server with a shared
token, or exports it by copy or download.

## Sub-features

- `conf-load` starts from the mounted YAML when there is one.
- `conf-edit` edits change only the draft.
- `conf-layout` chooses horizontal or vertical.
- `conf-save` asks for the token, writes the file, keeps a `.bak`, updates the live dashboard.
- `conf-reject` a wrong token writes nothing and asks again.
- `conf-readonly` without a server token Save is disabled; Copy and Download work.

## How to get to it (user POV)

- Choose `Open configurator` on the dashboard.
- Open `/configure` directly.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- `conf-readonly` needs `$h launch --no-token`; the rest need a plain `$h launch`.

- **Edit and save.** Run `$h run <id> scenarios/configurator.mjs`. Change the title, rename an app, pick
  `Vertical`; the file is unchanged. A wrong token is rejected; the right one shows
  `Configuration saved to the server.`, the file holds the three edits, `.bak` the previous one, and a
  reload of `/` shows them. Proof: `dashboard.saved.yaml`.
- **Read-only.** Run `$h run <id> scenarios/read-only.mjs`. Save is disabled with `Save is off`, `Copy
  YAML` puts the config on the clipboard, and a direct `POST /api/config` is 401.

## Gotchas

- The page keeps the saved layout's arrangement until Save: choosing `Vertical` redraws nothing before.
- Locate the token field as a `textbox`; `getByLabel('Write token')` also hits the error toast's
  `Dismiss` button.
- Edit buttons are named after the current item (`Edit Beta Media`), so the name changes as you type.
- Switching theme default in the draft does not change `<html data-theme>`.
