# Configurator

`/configure` edits the dashboard through forms and saves `dashboard.yaml` to the server with a shared
token, keeping dated backups, or exports it by copy or download.

## Sub-features

- `conf-load` starts from the file as it is on entering, unless the draft has unsaved changes.
- `conf-edit` edits change only the draft.
- `conf-rename` renaming a category carries its applications to the new ID.
- `conf-select` a dropdown closes on a mouse choice; `Escape` closes the list, not the row.
- `conf-unsaved` unsaved changes survive going to the dashboard and back, and a reload asks first.
- `conf-layout` chooses horizontal or vertical.
- `conf-save` asks for the token, writes the file, keeps a dated backup, updates the live dashboard.
- `conf-conflict` a file changed since it was loaded is not overwritten unless the user says so.
- `conf-backups` lists, compares, restores, downloads and deletes the backups.
- `conf-reject` a wrong token writes nothing and asks again.
- `conf-readonly` without a server token Save is disabled; Copy and Download work.

## How to get to it (user POV)

- Choose `Open configurator` on the dashboard.
- Open `/configure` directly.

## Driving it with e2e/verify/verify-mando.sh

Preconditions:

- `conf-readonly` needs `$h launch --no-token`; the rest need a plain `$h launch`.

- **Edit and save.** Run `$h run <id> scenarios/configurator.mjs`. Change the title, rename an app, pick
  `Vertical`; the file is unchanged. A wrong token is rejected; the right one shows `Configuration
  saved. The previous version is now the latest backup.`, the file holds the three edits, the backup the
  previous one, and a reload of `/` shows them. Proof: `dashboard.saved.yaml`.
- **Conflict.** Run `$h run <id> scenarios/save-conflict.mjs`. The file is edited on disk while the page
  is open: Save writes nothing and offers `Load the server version` and `Overwrite`.
- **Backups.** Run `$h run <id> scenarios/backups.mjs`. Save, compare, download, restore, discard and
  delete, also with a broken file on disk.
- **Rename, dropdown, unsaved draft.** No shipped scenario: write one. Fill `Category name for Media`
  and read the category under each application; choose in `Application category for <app>` with the
  mouse, then open it and press `Escape`; type in `Dashboard title`, use `Back to dashboard` and come
  back, then reload and dismiss the `beforeunload` dialog.
- **Read-only.** Run `$h run <id> scenarios/read-only.mjs`. Save is disabled with `Save is off`, `Copy
  YAML` puts the config on the clipboard, and a direct `POST /api/config` is 401.

## Gotchas

- The page keeps the saved layout's arrangement until Save: choosing `Vertical` redraws nothing before.
- Locate the token field as a `textbox`; `getByLabel('Write token')` also hits the error toast's
  `Dismiss` button.
- Edit buttons are named after the current item (`Edit Beta Media`), so the name changes as you type.
- Switching theme default in the draft does not change `<html data-theme>`.
- The browser asks `beforeunload` only after a real gesture: type with `page.keyboard`.
- Category IDs under the applications differ from the names only in case: match with `exact: true`.
