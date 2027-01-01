# Configuration

Mando's configuration is a single `dashboard.yaml` in the mounted config directory,
written for you by the visual editor at `/configure` — **you normally never touch it**.
Until you save from the editor there's no file at all and the dashboard runs on built-in
defaults. Manage the file directly only if you prefer a file-based workflow.

## Visual editor (recommended)

Open `/configure` (there's a button in the header, **Settings** in the vertical layout, too). Build metadata, categories,
applications, and bookmarks through typed forms. The editor opens with your saved configuration
(or an empty draft on a first run), and **Save** stays at the bottom of the screen, saying how many
changes are unsaved, with **Discard** to drop them. The **Data** section at the end can start from an
empty draft, import a YAML file, reload the saved configuration, and **copy** or **download** the draft
as `dashboard.yaml`. Copy and download happen entirely in the browser and never touch the server.

**Backups**, in the same section, lists the previous versions the server kept, newest first, and how
many of your **Backups to keep** are used. Each one says how many changes restoring it would make
compared with your saved configuration and opens to list them (a renamed item shows as removed and
added). It can be restored into the editor (nothing changes on the server until you press Save; your
current **Backups to keep** value is kept), downloaded or deleted. It needs the write token, which the
section asks for if this browser does not have it yet.

The **Layout** control in the Settings section chooses how the dashboard and the editor itself are
arranged (see `settings.layout` below). Picking one changes the draft only; the page switches
once you save the configuration.

The **Default theme** control in the same section sets `settings.theme` (see "Themes" below). It also
changes the draft only: the page keeps the theme you picked until you save.

**Save** writes the validated draft to the mounted `dashboard.yaml` over
`POST /api/config`, so the running dashboard reflects it immediately without a manual copy. It
requires the volume to be mounted `:rw` and `CONFIG_WRITE_TOKEN` to be set on the container (see
[Quick Start](../README.md#-quick-start-docker)); the first save prompts for that same token value, which is
then kept in this browser's `localStorage` for subsequent saves. This is a single shared secret, not
a user account — anyone who knows it (or who already has write access to your deployment) can save
changes, and it's not a substitute for keeping the dashboard off the public internet or behind your
own access control.

If `dashboard.yaml` changed since the editor loaded it (another tab, another device or an edit by
hand), Save writes nothing and asks whether to load the server's version or overwrite it.

Valid configurations must use IDs that are unique across categories, applications, and bookmarks.
Application `category` values must refer to an existing category ID, and category IDs must not be
`apps`, `bookmarks`, or `favorites` because those are reserved virtual categories. Exported YAML is
normalized to the supported schema and field order. Comments, original formatting, and unknown keys
are not preserved, and schema defaults can be written explicitly in the output.

## File-based configuration (advanced)

If you'd rather manage the configuration as a file — GitOps, bulk edits, or migrating an
existing dashboard — author `dashboard.yaml` yourself and mount it into the config
directory. The `/configure` editor's copy and download actions produce a file in exactly
this format, so you can start visually and take over the file later.

**Backups** live in `backups/` next to `dashboard.yaml`, one
`dashboard-YYYYMMDD-HHMMSS-<hash>.yaml` (UTC) per save from the editor that changed the file, up to
`settings.backups`. They are exact copies, comments included, and are never served to the public: to
restore one by hand, copy it over `dashboard.yaml`. Editing the file by hand makes no backup.

**Top-level structure:**

```yaml
metadata:           # Dashboard metadata
categories:         # Your app categories
applications:       # Your self-hosted applications
bookmarks:          # Quick-access bookmarks
settings:           # Dashboard settings
```

A complete, annotated example ships in the repository at
[`config/dashboard.example.yaml`](../config/dashboard.example.yaml). Minimal starting point:

```yaml
metadata:
  title: 'My Homelab'
  description: 'All my self-hosted services'

categories:
  - id: 'media'
    name: 'Media'

applications:
  - id: 'jellyfin'
    name: 'Jellyfin'
    description: 'Free software media system'
    url: 'https://jellyfin.example.com'
    icon:
      type: 'name'
      value: 'jellyfin'
    category: 'media'
```

Mount it the same way as the config directory shown in [Quick Start](../README.md#-quick-start-docker); the running
dashboard picks it up on load. If the file is missing or invalid, Mando falls back to
built-in defaults and shows a notification.

---

## 📋 Configuration Reference

### `metadata` - Dashboard Information

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `title` | `string` | ✅ Yes | - | Dashboard title displayed in header |
| `description` | `string` | ✅ Yes | - | Short description or tagline |

**Example:**
```yaml
metadata:
  title: 'My Homelab'
  description: 'All my self-hosted services'
```

---

### `categories` - App Categories

Each category needs:
| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `id` | `string` | ✅ Yes | - | Unique identifier (used by apps) |
| `name` | `string` | ✅ Yes | - | Display name |

Category IDs must be unique across the whole configuration. Do not use `apps`, `bookmarks`, or
`favorites`; the dashboard reserves those IDs for virtual categories.

**Example:**
```yaml
categories:
  - id: 'media'
    name: 'Media'
  - id: 'productivity'
    name: 'Productivity'
  - id: 'home-automation'
    name: 'Home Automation'
  - id: 'networking'
    name: 'Networking'
```

---

### `applications` - Your Self-Hosted Apps

Each application supports:

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `id` | `string` | ✅ Yes | - | Unique identifier |
| `name` | `string` | ✅ Yes | - | App display name (max 100 chars) |
| `description` | `string` | ✅ Yes | - | Short description (max 255 chars) |
| `url` | `string` (URL) | ✅ Yes | - | Full URL to the application |
| `icon` | `object` | ✅ Yes | - | Icon configuration (see below) |
| `category` | `string` | ✅ Yes | - | Category ID to belong to |
| `openNewTab` | `boolean` | No | `true` | Open in new tab or same window |
| `tags` | `array[string]` | No | `[]` | Searchable tags |
| `favorite` | `boolean` | No | `false` | Mark as favorite and show in Favorites category |
| `healthCheck` | `boolean` | No | `false` | Show a live up/down status badge (see [App Status Indicator](#-app-status-indicator)) |
| `healthCheckUrl` | `string` (URL) | No | *(uses `url`)* | Only with `healthCheck: true`. Probe this URL instead of `url` — e.g. the app's internal address (`https://192.0.2.10:8006`) when `url` goes through a reverse proxy that answers even if the app is down |

Application IDs must be unique across the whole configuration, and every `category` value must
match a declared category ID.

**Icon Configuration:**

The `icon` object supports three types:

| Type | Value | Description |
|------|-------|-------------|
| `name` | `{ type: 'name', value: 'plex' }` | Use icon by name (see [haroeris01/walkxcode-dashboard-icons](https://github.com/haroeris01/walkxcode-dashboard-icons/blob/main/ICONS.md)) |
| `url` | `{ type: 'url', value: 'https://...' }` | Use custom URL for icon |
| `initials` | `{ type: 'initials', value: 'AB' }` | Generate icon from initials |

**Example:**
```yaml
applications:
  - id: 'plex'
    name: 'Plex'
    description: 'Media server for movies, TV shows, and music'
    url: 'https://plex.example.com'
    icon:
      type: 'name'
      value: 'plex'
    category: 'media'
    openNewTab: true
    favorite: true
    tags:
      - media
      - streaming

  - id: 'nextcloud'
    name: 'Nextcloud'
    description: 'Productivity platform for file storage and collaboration'
    url: 'https://nextcloud.example.com'
    icon:
      type: 'name'
      value: 'nextcloud'
    category: 'productivity'
    openNewTab: true
    tags:
      - cloud
      - files

  - id: 'custom-app'
    name: 'Custom App'
    description: 'App with custom icon'
    url: 'https://custom.example.com'
    icon:
      type: 'url'
      value: 'https://example.com/icon.png'
    category: 'networking'
    openNewTab: true
    tags:
      - custom
```

---

### `bookmarks` - Quick Access Bookmarks

Bookmarks work exactly like applications but don't require a category.

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `id` | `string` | ✅ Yes | - | Unique identifier |
| `name` | `string` | ✅ Yes | - | Bookmark name (max 100 chars) |
| `description` | `string` | ✅ Yes | - | Short description (max 255 chars) |
| `url` | `string` (URL) | ✅ Yes | - | Full URL |
| `icon` | `object` | ✅ Yes | - | Icon configuration (same as apps) |
| `openNewTab` | `boolean` | No | `true` | Open in new tab |
| `tags` | `array[string]` | No | `[]` | Searchable tags |

Bookmark IDs must also be unique across categories, applications, and bookmarks.

**Example:**
```yaml
bookmarks:
  - id: 'google'
    name: 'Google'
    description: 'The search engine'
    url: 'https://google.com'
    openNewTab: true
    icon:
      type: 'name'
      value: 'google'
    tags:
      - web
```

---

### `settings` - Dashboard Settings

| Field                  | Type            | Default          | Options                      | Description                                   |
|------------------------|-----------------|------------------|------------------------------|-----------------------------------------------|
| `theme`                | `string`        | `dark`           | `auto`, `dark`, `light`, `catppuccin-mocha` | Default theme; `auto` follows the system's light or dark setting (see Themes below) |
| `layout`               | `string`        | `horizontal`     | `horizontal`, `vertical`     | Page layout of the dashboard and the editor   |
| `dateFormat`           | `string`        | `dd-MM-yyyy`     | Any format                   | Date format for clock display                 |
| `datePosition`         | `string`        | `top`            | `top`, `bottom`              | Clock date position                           |
| `showSeconds`          | `boolean`       | `false`          | -                            | Show seconds in clock                         |
| `showDate`             | `boolean`       | `false`          | -                            | Show date in clock                            |
| `itemsPerRow`          | `number`        | `4`              | `1-10`                       | Apps per row on desktop (horizontal layout only) |
| `backups`              | `number`        | `5`              | `0-50`                       | Previous versions of the file kept in `backups/` when the editor saves; `0` makes none |
| `allowBookmarks`       | `boolean`       | `false`          | -                            | Enable bookmarks section                      |
| `showAllCategory`      | `boolean`       | `true`           | -                            | Show "All" category filter                    |
| `showDescriptions`     | `boolean`       | `true`           | -                            | Show app descriptions in cards                |
| `showLabels`           | `boolean`       | `true`           | -                            | Show app tags as labels                       |
| `searchEngines`        | `array[string]` | `[]`             | See below                    | Available search engines                      |
| `lightBackgroundImage` | `string`        | `background.jpg` | -                            | Custom image or url as the background of the `light` theme |
| `darkBackgroundImage`  | `string`        | `background.jpg` | -                            | Custom image or url as the background of the dark themes (`dark`, `catppuccin-mocha`) |

**Layouts:** `horizontal` is the original page: header, clock and categories on top, in a
centred column, with the Search button next to the categories. `vertical` puts them in a sticky sidebar next to an app grid that uses the full
width, so `itemsPerRow` does not apply to it (the editor disables that field). Below 1024 px the
sidebar becomes a bar at the top of the page. A file without `layout` renders the horizontal layout,
so upgrading changes nothing until you choose the other one. The configurator follows the same
setting.

**Themes:** Mando ships `dark` (the default), `light` and `catppuccin-mocha`. The **Change theme** button
(next to the gear in the header; at the bottom of the sidebar in the vertical layout) opens the theme
picker: `↑ ↓` or the mouse preview a theme on the page, `↵` or a click applies it, `Esc` goes back to
the one you had. The choice is kept in this browser's `localStorage` (`dashboard-theme`) and wins over
the file on that device. `settings.theme` is the default for every browser that has not picked one;
`auto` follows the system's light or dark setting and is only a default, the picker never lists it.
Saving a configuration whose `theme` differs from the one in force clears that browser's own choice, so
what you just saved shows at once; saving anything else leaves it alone. A stored value that is not a
theme is ignored.

**Backgrounds and legibility:** every card, bar and panel keeps an opaque floor under its glass, so
text keeps its contrast over any image you set in `lightBackgroundImage` / `darkBackgroundImage`,
bright or dark.

**Search:** the Search button (the magnifier before the categories; a full-width button in the vertical
layout's sidebar) opens a window over the dashboard. Press `/` anywhere on the dashboard to open it too
(on keyboards where `/` needs Shift it works as well; `Ctrl`, `Cmd` and `Alt` combinations are left to
the browser, and it does nothing while you type in a field or another dialog is open). It lists the
applications and bookmarks whose name, description or tags contain what you typed, whatever the selected
category, and then one "Search the web" row for each engine in `searchEngines`. `↵` or a click opens the
highlighted result like its card does (a new tab only if `openNewTab` is on; web searches always open in a
new tab), and `Ctrl`, `Cmd` or `Shift` work as on any link. With no match, only the web rows show; with no
engine turned on you get a hint to turn one on in Settings. Applications with `healthCheck: true` show
their `UP` / `DOWN` pill. Typing does not filter the dashboard.

**Scrolling (horizontal layout):** the dock (clock and categories) compacts into a band while you scroll, but only when the page has enough rows to
keep scrolling afterwards (roughly four rows of apps on a 1440 × 900 window). With fewer apps, or
on a window shorter than 720 px (500 px on the phone layout and the configurator), they stay where
they are. In the vertical layout the sidebar does not compact; below 1024 px, on a window at least
500 px tall, the bar scrolls away until only the categories and the Search button remain stuck at the top.

**Search Engine Options:**
- `google` - Google Search
- `duckduckgo` - DuckDuckGo
- `startpage` - Startpage
- `youtube` - YouTube

**Example:**
```yaml
settings:
  theme: 'auto'
  layout: 'vertical' # or 'horizontal' (default)
  dateFormat: 'd MMMM yyyy'
  datePosition: 'bottom'
  showSeconds: false
  showDate: true
  itemsPerRow: 5
  backups: 5
  allowBookmarks: true
  showAllCategory: true
  showDescriptions: true
  showLabels: true
  lightBackgroundImage: 'my-custom-background.jpg' # Or 'https://domain.tld/my-custom-image.jpg'
  darkBackgroundImage: 'my-custom-background.jpg' # Or 'https://domain.tld/my-custom-image.jpg'
  searchEngines:
    - 'google'
    - 'duckduckgo'
    - 'youtube'
```

---

## 🟢 App Status Indicator

Applications with `healthCheck: true` show a small pill on their card — a green dot and `UP` when the
app is reachable, a red dot and `DOWN` when it is not (the text label carries the state, so it does
not rely on colour vision). The state is also part of the card's accessible name for screen readers
(for example "Plex, online"). Checks run
server-side, from the same container as the dashboard (not from each viewer's browser), so the badge
reflects reachability from the dashboard host's network.

Semantics and guarantees:

- **Any HTTP response counts as up** (2xx through 5xx). Many self-hosted apps redirect to a login
  page or return 401/500 while perfectly healthy; only a network-level failure (connection
  refused/reset, DNS failure) or a timeout (5s per check) counts as down.
- **Self-signed/invalid TLS certificates are accepted** for these checks specifically — a status
  dot answers "is something listening", not "does this app have a browser-trusted certificate".
  TLS verification is unchanged for every other request the process makes.
- **Opt-in per app, default off** — apps without `healthCheck: true` are never probed, and they
  show no badge.
- Checks run every `STATUS_CHECK_INTERVAL_MS` (see [Environment Variables](#environment-variables)),
  and the badge is unknown (not shown) until the first check completes. Results are cached in
  memory only — after a container restart every monitored app briefly shows no badge again.
- The dashboard only polls the status endpoint while at least one application has `healthCheck`
  enabled — no app monitored means no periodic requests at all — and it picks up or drops polling
  automatically as the configuration changes.
- The cached results are served by the unauthenticated, read-only `GET /api/status` endpoint,
  which exposes only the status and last-checked timestamp per app id — no URLs or other config
  data.
- **Reverse proxies can hide a dead app.** A proxy such as Pangolin answers every request itself,
  so a check against `url` reports `up` even when the app behind it is down. Set `healthCheckUrl`
  to the app's internal address and the check goes straight to it. The dashboard host must be able
  to reach that address, and the URL is never exposed by `GET /api/status`.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `production` | Environment mode |
| `CONFIG_WRITE_TOKEN` | *(unset)* | Shared secret required by the configurator's "Save" action. Unset means the dashboard runs read-only; the write endpoint returns 401 for every request. |
| `STATUS_CHECK_INTERVAL_MS` | `60000` | How often (in milliseconds) the sidecar re-checks every `healthCheck: true` application. The dashboard polls `GET /api/status` at this same cadence. |
