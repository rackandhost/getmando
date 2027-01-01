<p align="center">
  <img alt="getMando logo" width="128" src="public/img/mando.png" />
</p>

<h1 align="center">getMando</h1>

<p align="center">A calmer home for your self-hosted apps</p>

<p align="center">
  <a href="https://getmando.rackandhost.com"><strong>Website</strong></a> ·
  <a href="#-quick-start-docker"><strong>Quick start</strong></a> ·
  <a href="#-documentation"><strong>Documentation</strong></a> ·
  <a href="https://github.com/rackandhost/getmando/releases"><strong>Releases</strong></a>
</p>

<p align="center">
  <a href="https://github.com/rackandhost/getmando/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/rackandhost/getmando?style=for-the-badge&color=cba6f7&labelColor=11111b" /></a>
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/github/license/rackandhost/getmando?style=for-the-badge&color=cba6f7&labelColor=11111b" /></a>
  <a href="https://github.com/rackandhost/getmando/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/rackandhost/getmando?style=for-the-badge&color=cba6f7&labelColor=11111b" /></a>
  <a href="https://www.buymeacoffee.com/rackandhost"><img alt="Buy me a coffee" src="https://img.shields.io/badge/Buy%20me%20a%20coffee-cba6f7?style=for-the-badge&logo=buymeacoffee&logoColor=11111b" /></a>
</p>

<img alt="Dashboard, horizontal layout" width="1024" src="screenshots/dashboard.webp" />

Mando puts the services of your homelab on one page. Build it from the browser or from a single
YAML file. No widgets, no weather: your apps and bookmarks, easy to find.

## ✨ Features

- **🛠️ Visual configurator** - Build the whole dashboard through forms at `/configure` and save it to the server, with dated backups
- **⚙️ Optional YAML** - The same configuration as a declarative `dashboard.yaml` file
- **🔍 Spotlight search** - Press `/` to search your applications and bookmarks, or the web with Google, DuckDuckGo, Startpage or YouTube
- **🎨 Themes and layouts** - Dark, Light and [Catppuccin Mocha](https://catppuccin.com), with a horizontal or a vertical bar
- **🟢 Status badges** - An opt-in `UP` / `DOWN` pill per application, checked from the server
- **🏷️ Categories and favorites** - Group your apps the way you use them
- **📱 Responsive and accessible** - From phone to desktop, with keyboard navigation and WCAG AA
- **🐳 Docker and Kubernetes** - Pre-built images and one `kubectl apply -k` for k8s, k3s or Talos

## 🚀 Quick Start (Docker)

Mando starts with sensible defaults and a built-in visual editor. You bring up the
container, open `/configure`, build your dashboard through forms, and click **Save** —
there is no configuration file to write by hand.

### Using Docker Compose (Recommended)

1. **Create a `docker-compose.yaml` file:**
```yaml
services:
  dashboard:
    image: ghcr.io/rackandhost/getmando:latest
    container_name: getmando-dashboard
    ports:
      - '8080:80'
    volumes:
      # Persists whatever the visual editor saves. A host directory keeps
      # dashboard.yaml visible and version-controllable; it's created on first run
      # if it doesn't exist. Prefer a Docker-managed named volume? See below.
      - ./config:/app/config:rw
    restart: unless-stopped
    environment:
      - NODE_ENV=production
      # Lets the visual editor's "Save" write to the mounted config — pick your own secret.
      # Leave it unset to run fully read-only (copy/download from the editor still work).
      - CONFIG_WRITE_TOKEN=change-me
    healthcheck:
      test: ['CMD', 'curl', '-f', 'http://localhost/health']
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 5s
    networks:
      - dashboard-network

networks:
  dashboard-network:
    driver: bridge
```

<details>
<summary>Prefer a Docker-managed named volume instead of a host directory?</summary>

```yaml
services:
  dashboard:
    # ...same as above, but swap the config volume for:
    volumes:
      - getmando-config:/app/config

volumes:
  getmando-config:
```

</details>

2. **Start it:** `docker compose up -d`

3. **Open** `http://localhost:8080` — the dashboard is empty and links to the configurator.

4. **Build your dashboard.** Go to `http://localhost:8080/configure`, add your
   categories, applications, and bookmarks through the forms, then click **Save**.
   The first save asks once for the `CONFIG_WRITE_TOKEN` value (kept in your browser
   afterwards). The dashboard updates immediately and the config is written to the
   mounted volume as `dashboard.yaml`.

That's the whole setup — no file authored by hand. If you'd rather manage the
configuration as a file (GitOps, bulk edits, migrating an existing dashboard), see
[Configuration](docs/configuration.md).

<details>
<summary>Using the Docker CLI instead?</summary>

```bash
docker run -d \
  --name getmando-dashboard \
  -p 8080:80 \
  -v $(pwd)/config:/app/config:rw \
  -e CONFIG_WRITE_TOKEN=change-me \
  --restart unless-stopped \
  ghcr.io/rackandhost/getmando:latest
```

Then open `http://localhost:8080/configure` and Save.

</details>

> **⚠️ Upgrading from an earlier version?** Earlier setups mounted a read-only
> `dashboard.yaml` and had no `CONFIG_WRITE_TOKEN`. That still works unchanged — the
> dashboard serves your existing file read-only and the editor's "Save" is simply
> disabled (copy and download still work). To edit from the browser, mount the config
> **directory** `:rw` (`./config:/app/config:rw`, keeping your existing
> `./config/dashboard.yaml` in place) and set `CONFIG_WRITE_TOKEN`.

## ⚙️ Configuration

The editor at `/configure` writes `dashboard.yaml` for you, so you normally never touch the file.
The [configuration reference](docs/configuration.md) covers every field, the file-based workflow,
backups, status checks and environment variables.

## 📲 Install as an app

Mando can be installed on a phone or desktop and opens from its own icon in a standalone window.
Use your browser's menu: **Install app** in Chrome or Edge, **Add to Home Screen** in Safari on iOS.

- **It needs HTTPS** (`localhost` also works). Opened as `http://192.0.2.10`, the dashboard works as
  usual but the browser does not offer to install it.
- **It needs the server.** There is no offline mode, and browsers do not prompt you to install it on
  their own.
- **Behind an authentication proxy**, the manifest is requested with your session cookies. If the
  installed app has no icon, let `/img/icons/` through without authentication.
- The installed app is always named **Mando**, whatever `metadata.title` says.

## ☸️ Deploying on Kubernetes

Mando ships a Kustomize base that runs on any stock distribution:

```bash
git clone https://github.com/rackandhost/getmando.git
kubectl apply -k getmando/deploy/kubernetes
```

It starts read-only until you create the write token. See the
[Kubernetes guide](docs/kubernetes.md) for the token, Ingress, image pinning and storage.

## 🖼️ Screenshots

<details>
<summary><strong>Vertical layout, search, configurator, themes and phone</strong></summary>
<br>

<img alt="Dashboard, vertical layout" width="1024" src="screenshots/dashboard_vertical.webp" />

<img alt="Spotlight search window with an application and one web search row per engine" width="1024" src="screenshots/search.webp" />

<img alt="Visual configurator with the layout selector open" width="1024" src="screenshots/configurator_layout.webp" />

<img alt="Dashboard, horizontal layout, light theme" width="1024" src="screenshots/dashboard_light.webp" />

<img alt="Dashboard, vertical layout, light theme" width="1024" src="screenshots/dashboard_vertical_light.webp" />

<img alt="Dashboard, horizontal layout, Catppuccin Mocha theme" width="1024" src="screenshots/dashboard_mocha.webp" />

<img alt="Dashboard, vertical layout, Catppuccin Mocha theme" width="1024" src="screenshots/dashboard_vertical_mocha.webp" />

<img alt="Visual configurator, horizontal layout" width="1024" src="screenshots/configurator.webp" />

<img alt="Dashboard, vertical layout, on a phone" width="320" src="screenshots/dashboard_vertical_mobile.webp" />

</details>

## 📚 Documentation

| Guide | What it covers |
|-------|----------------|
| [Configuration](docs/configuration.md) | The visual editor, `dashboard.yaml`, every setting and environment variable |
| [Kubernetes](docs/kubernetes.md) | Install, write token, Ingress, image pinning and storage |
| [Development](docs/development.md) | Local setup, tests and contributing guidelines |
| [Architecture](ARCHITECTURE.md) | System flows, ownership boundaries and change map |
| [Changelog](CHANGELOG.md) | What changed in each release |

## 🗺️ Roadmap

- [ ] Optional database as an alternative to `dashboard.yaml`
- [ ] Statistics and analytics, once the database is available
- [ ] Wiki

## 🤝 Contributing

Contributions are welcome! Please feel free to submit issues or pull requests, and read the
[development guide](docs/development.md) first.

## 📝 License

This project is licensed under the GNU General Public License v3.0 - see the LICENSE file for details.

---

## 🙏 Acknowledgments

- Built with [Angular](https://angular.dev/)
- Styled with [TailwindCSS](https://tailwindcss.com/)
- Icons from [ng-icons](https://ng-icons.github.io/ng-icons/)
- App Icons from [haroeris01/walkxcode-dashboard-icons](https://github.com/haroeris01/walkxcode-dashboard-icons)

---

## 📮 Support

- 🐛 **Bug Reports:** [GitHub Issues](https://github.com/rackandhost/getmando/issues)
- 💡 **Feature Requests:** [GitHub Discussions](https://github.com/rackandhost/getmando/discussions)
- ☕ **Support the project:** [Buy me a coffee](https://www.buymeacoffee.com/rackandhost)

---

## ⭐ Star History

<a href="https://www.star-history.com/?type=date&legend=top-left&repos=rackandhost%2Fgetmando">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=rackandhost/getmando&type=date&theme=dark&legend=top-left&sealed_token=XuQntX5nbzSy--PFt4qUdr0-yhsVXpUhpudaCYzQ0SLlgAWHw2bGfDXc5xHkUs4Z_X_YMontQnBHia5tLKWTkJYo3OUhei4h71DDWHv5smlYewoqKJNYAgjyNxdRJji0VwBgZiH6Cg77_aVappaBnJXNe04xtEOwz6ArhpEgax6vM50ud_sACceuTMkd" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=rackandhost/getmando&type=date&legend=top-left&sealed_token=XuQntX5nbzSy--PFt4qUdr0-yhsVXpUhpudaCYzQ0SLlgAWHw2bGfDXc5xHkUs4Z_X_YMontQnBHia5tLKWTkJYo3OUhei4h71DDWHv5smlYewoqKJNYAgjyNxdRJji0VwBgZiH6Cg77_aVappaBnJXNe04xtEOwz6ArhpEgax6vM50ud_sACceuTMkd" />
   <img alt="Star History Chart" src="https://api.star-history.com/chart?repos=rackandhost/getmando&type=date&legend=top-left&sealed_token=XuQntX5nbzSy--PFt4qUdr0-yhsVXpUhpudaCYzQ0SLlgAWHw2bGfDXc5xHkUs4Z_X_YMontQnBHia5tLKWTkJYo3OUhei4h71DDWHv5smlYewoqKJNYAgjyNxdRJji0VwBgZiH6Cg77_aVappaBnJXNe04xtEOwz6ArhpEgax6vM50ud_sACceuTMkd" />
 </picture>
</a>
---

<div align="center">
  Built with ❤️ for the homelab community
</div>
