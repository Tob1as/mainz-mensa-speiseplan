# Development

English | [Deutsch](DEVELOPMENT.de.md)

Developer documentation for the Mainz Mensa Speiseplan. For users see [README.md](README.md).

The app is plain HTML + CSS + JavaScript (no framework, no build step), served by
NGINX (Docker) or as a static site (GitHub / GitLab Pages).

## How it works

The Studierendenwerk publishes the menu as XML:
`https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`
(usually about one week back and up to two weeks ahead).

That server sends no CORS headers, so a browser cannot load the XML from another
origin. The app therefore always loads `Speiseplan.xml` **from its own origin**
(relative URL). How that file gets there depends on the hosting:

| Hosting | `Speiseplan.xml` provided by |
|---|---|
| Docker / own server (this repo) | NGINX reverse proxy with cache (default 1 hour) |
| GitHub Pages | scheduled workflow that downloads the XML and deploys it next to the app |
| GitLab Pages | same build script, scheduled pipeline |

## Local development

The app needs `Speiseplan.xml` from the same origin, so opening `html/index.html`
directly as file does not work. Options:

```bash
# Docker (NGINX + XML proxy), rebuild after changes
docker compose up -d --build        # http://localhost:8080

# static build like on Pages (needs bash, curl, optionally python3) + any web server
bash ci/build-pages.sh              # -> public/ incl. current Speiseplan.xml
python3 -m http.server -d public 8000
```

Code map of [html/app.js](html/app.js): configuration (`XML_PATH`, `LOCATIONS`, `CODES`),
i18n table, helpers (dates, RLP holidays), XML parsing (`parseXml`), state + URL,
rendering, init. All data from the XML is inserted via `textContent` (no `innerHTML`).

### Adding a language

1. Add the code to `LANGUAGES` in [html/app.js](html/app.js) (order = dropdown order).
2. Add a block to the `i18n` table in `html/app.js` with **all** keys of `en`.
3. Same for [legal/legal.js](legal/legal.js) (imprint / privacy pages).
4. Allergen texts: add the language to each entry of `CODES` in `html/app.js`.

Language priority: `?lang=` > stored choice (`localStorage`, only written when the user
picks a language) > browser language > English.

## Docker image

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:latest \
  --build-arg VERSION=dev \
  --build-arg VCS_REF="$(git rev-parse --short HEAD)" \
  --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" .
```

The image is based on `nginxinc/nginx-unprivileged:alpine` (port `8080`, non-root).
The NGINX config is a template ([nginx/default.conf.template](nginx/default.conf.template)),
environment variables are filled in at container start (`envsubst`).
Prebuilt multi-arch images (amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386) are
built by [.github/workflows/build_docker_images.yaml](.github/workflows/build_docker_images.yaml):
`ghcr.io/tob1as/mainz-mensa-speiseplan:latest` (and `:<commit>`).

**Base image updates:** the image is only rebuilt automatically when the image files change
(GitHub and GitLab). To pick up a new base image (e.g. security fixes in
`nginxinc/nginx-unprivileged:alpine`), start the build manually – it always pulls the
current base image:

* GitHub: *Actions → docker images build → Run workflow*
* GitLab: *Build → Pipelines → Run pipeline* on the default branch (job `docker`; the
  `pages` job runs as well, which is harmless)

A rebuild without code changes overwrites `:latest` and `:<commit>`. Running containers
need a new pull, e.g. `docker compose pull && docker compose up -d`.

| Environment variable | Default | Description |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | upstream XML |
| `XML_CACHE_TTL` | `3600` | seconds NGINX reuses a fetched XML (same name as in `extras/xml2json-php`) |
| `MAP_URL` | *(empty)* | footer link "Map" (empty = no link) |
| `SOURCE_URL` | `https://github.com/Tob1as/mainz-mensa-speiseplan` | footer link "Source code" (empty = no link); please keep the default to support the project |
| `SOURCE_ICON` | `github` | icon of that link: `github` or `gitlab`; please keep the default |
| `PRIVACY_URL` | *(empty)* | footer link "Privacy" to an existing page (empty = no link) |
| `IMPRINT_URL` | *(empty)* | footer link "Imprint" to an existing page (empty = no link) |

The footer links reach the app via `/env.js`: NGINX generates it from the environment variables
(replaces the empty [html/env.js](html/env.js); same pattern as the map, Pages writes the same
file). Values must not contain quotes; `app.js` only accepts http(s) URLs (absolute or relative to
the app).

Notes:

* The proxy does not forward any client headers (cookies, user agent, …) to the upstream.
* If the upstream is unavailable, the last cached XML is served (cache in `/tmp`, lost on restart).
* Response header `X-Cache-Status` shows `MISS` / `HIT` / `STALE` / … for `/Speiseplan.xml`.
* Security headers / CSP: [nginx/security-headers.conf](nginx/security-headers.conf)
  (same origin only; also set as `<meta>` in `html/index.html` for Pages).

## GitHub Pages

Workflow: [.github/workflows/deploy_pages.yml](.github/workflows/deploy_pages.yml),
build script: [ci/build-pages.sh](ci/build-pages.sh) (shared with GitLab Pages).

Setup:

1. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**
2. Optional: repository variables (*Settings → Secrets and variables → Actions → Variables*):

   | Variable | Description |
   |---|---|
   | `IMPRINT_URL` | footer link "Imprint"; `imprint.html` publishes [legal/imprint.html](legal/imprint.html) (needs at least one `IMPRINT_*` field), or an external URL |
   | `PRIVACY_URL` | footer link "Privacy"; `privacy.html` publishes [legal/privacy.html](legal/privacy.html), or an external URL |
   | `IMPRINT_NAME`, `IMPRINT_STREET`, `IMPRINT_ZIP`, `IMPRINT_CITY`, `IMPRINT_COUNTRY`, `IMPRINT_EMAIL`, `IMPRINT_PHONE`, `IMPRINT_RESPONSIBLE` | contact fields of the imprint (empty fields are hidden) |
   | `SPEISEPLAN_XML_URL` | other upstream XML (default: Studierendenwerk Mainz) |
   | `PAGES_MAP_ENABLE` | `false` = do not publish the map under `/map/` (default: `true`) |

3. Run the workflow once manually (*Actions → GitHub Pages → Run workflow*).

Behaviour:

* Push to `main`/`master` (site files) and manual runs always deploy.
* Scheduled run: once a day at 08:30 Europe/Berlin (winter and summer time). GitHub
  cron only knows UTC, so the workflow has two entries (07:30 and 06:30 UTC) and a
  small job lets only the one matching the current offset deploy. It deploys only
  if the XML differs from the deployed copy.
* If the upstream XML is not available, the currently deployed copy is reused;
  without any valid XML the run fails and the last deployment stays online.
* GitHub disables scheduled workflows after 60 days without repository activity
  (re-enable in the Actions tab).
* On Pages, "data as of" in the footer is the time of the deployment.
* Besides `Speiseplan.xml` the site contains `Speiseplan.json` and `locations.geojson`
  (from `extras/locations.json`; its `source` is `PAGES_URL/Speiseplan.json`, set by the
  workflows from the Pages URL).
* The map ([extras/map](extras/map/README.md)) is published under `/map/` and uses the
  `locations.geojson` and the menu of the same deployment (relative URLs); turn it off with
  `PAGES_MAP_ENABLE=false`. With the map, all pages link to it and the privacy page contains
  a map section; without it both are left out.
* All pages (menu, map, privacy, imprint) show the same links in the same order (menu, map,
  source code, privacy, imprint; without the link to the page itself on menu and map), so every
  page can be reached from every other page.

Local build (needs bash, curl, optionally python3): `bash ci/build-pages.sh` → `public/`.

## GitLab Pages

Pipeline: [.gitlab-ci.yml](.gitlab-ci.yml) (job `pages`, image `python:3-alpine`),
same build script as GitHub Pages. The "Source code" link points to the GitLab
project (`CI_PROJECT_URL`) and shows the GitLab logo.

Setup:

1. *Build → Pipeline schedules → New schedule*: `30 8 * * *` (daily 08:30),
   time zone Europe/Berlin, target branch = default branch.
2. Optional: CI/CD variables (*Settings → CI/CD → Variables*), same as for GitHub
   (`IMPRINT_*`, `PRIVACY_URL`, `SPEISEPLAN_XML_URL`, `PAGES_MAP_ENABLE`) plus:

   | Variable | Default | Description |
   |---|---|---|
   | `HOSTING_PROVIDER` | `GitLab Pages (<GitLab host>)` | hosting provider shown on the privacy page |
   | `HOSTING_PRIVACY_URL` | – | privacy statement of the GitLab instance (link hidden if empty) |
   | `PAGES_IMAGE` | `docker.io/library/python:3-alpine` | job image (needs `apk`; e.g. a registry mirror) |

3. Run the pipeline once manually (*Build → Pipelines → Run pipeline*).

Behaviour:

* Push to the default branch (site files), scheduled and manual pipelines deploy.
  Unlike GitHub, every scheduled run deploys (no change detection).
* If the upstream XML is not available, the currently deployed copy (`CI_PAGES_URL`)
  is reused; this does not work if Pages access control requires a login.

## GitLab container registry

The job `docker` in [.gitlab-ci.yml](.gitlab-ci.yml) builds the same multi-arch image as
GitHub (amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386) with Docker-in-Docker + buildx
and pushes it to the container registry of the GitLab project (`$CI_REGISTRY_IMAGE`).

* Requirements: runner with Docker executor in **privileged** mode (dind), container
  registry enabled for the project. No QEMU needed (the Dockerfile has no `RUN`).
* Tags: `:<short sha>` always, `:latest` on the default branch, `:<git tag>` for tag pipelines.
* Runs on push to the default branch when `Dockerfile`, `html/`, `nginx/` or `.gitlab-ci.yml`
  change, on manual pipelines and for git tags – not for the daily Pages schedule.
* The labels `org.opencontainers.image.source/url/documentation` point to the GitLab project.
* Variables: `DOCKER_VERSION` (default `29`, image `docker:<version>-cli` + service
  `docker:<version>-dind`), `DOCKER_PLATFORMS`.
* The TLS client certificates of dind are in `/builds/certs` (shared between job and
  service, no runner configuration needed). If your runner provides `/certs/client` as
  volume instead, set `DOCKER_TLS_CERTDIR=/certs` and `DOCKER_CERT_PATH=/certs/client`.

## Extras

Not part of the web app/image; separate READMEs and tests:

| Directory | Description |
|---|---|
| [extras/xml2json-python](extras/xml2json-python/README.md) | Python script (standard library only): downloads or reads the XML and writes a JSON file; optional Docker image |
| [extras/xml2json-php](extras/xml2json-php/README.md) | single PHP file as web service (Docker: `php:8-apache`) with configurable XML/JSON cache and CORS |
| [extras/geojson-python](extras/geojson-python/README.md) | standalone Python script: canteen locations from `Speiseplan.json` / `locations.json` as GeoJSON (Pages: `locations.geojson`) |
| [extras/geojson-php](extras/geojson-php/README.md) | the same as standalone PHP file / web service (also in the xml2json-php image: `/geojson.php`) |
| [extras/map](extras/map/README.md) | map of the canteens (Leaflet + OpenStreetMap, search, location); Docker image (NGINX) and on Pages under `/map/` |
| [extras/all-in-one](extras/all-in-one/README.md) | Docker Compose: menu, map and JSON service behind one NGINX reverse proxy (one port) |

Both produce byte-identical JSON for the same XML (except `generated` / `source`). If the
cleanup in `html/app.js` changes, update both converters too. The canteens for both
converters are maintained only in [extras/locations.json](extras/locations.json) (copied into
`locations` of the JSON, additional fields included); the web app keeps its own `LOCATIONS`.

## Files

| Path | Content |
|---|---|
| `html/index.html` | markup + static i18n texts (`data-i18n`) |
| `html/app.js` | loading/parsing the XML, i18n table, rendering |
| `html/env.js` | optional footer links of the deployment (empty; Docker: NGINX, Pages: build script) |
| `html/style.css` | styles (light / dark) |
| `nginx/default.conf.template` | NGINX config (XML proxy + cache), env vars via `envsubst` |
| `nginx/security-headers.conf` | security headers (CSP: same origin only) |
| `ci/build-pages.sh` | builds the Pages site (`public/`): app + XML + JSON + `locations.geojson` + map (`map/`) + optional legal pages |
| `legal/` | imprint / privacy pages, published only on Pages |
| `.github/workflows/deploy_pages.yml` | GitHub Pages deployment |
| `.github/workflows/build_docker_images.yaml` | Docker image build (GitHub Container Registry) |
| `.gitlab-ci.yml` | GitLab container registry (job `docker`) and GitLab Pages (job `pages`) |
| `extras/` | XML → JSON converters and GeoJSON of the locations (Python, PHP), not part of the app/image |
| `assets/` | app icon as SVG and PNG (16–512 px), e.g. for READMEs; same drawing as the inline favicon; food truck variant `icon-foodtruck*` (e.g. map markers for mobile locations); regenerate with `assets/make-icons.sh` |

## Data notes

* `VERBRAUCHSORT` is the canteen, `MENSA` is only the producing kitchen.
  The mapping to canteen names is in `LOCATIONS` (`html/app.js`) and in
  `extras/locations.json` (JSON converters, additionally with address, coordinates and the
  Café insgrüne without menu) – keep names and order in sync.
  Location `446` contains both Mensa-Blitz (`TYP` 500-599) and Food-Truck.
  Unknown locations are shown as "Location <number>".
* Internal rows (empty text, catering events, write-offs, preparation lists) are hidden.
* `MENUEKENNZTEXT` "Glutenfrei"/"Lak-frei" is not reliable, so only "Veggi"/"Vegan"
  are used; allergens come from `ZSNUMMERN`.
* For weighed dishes the XML contains the price **per kg** without any unit: salad buffet
  (`Z_Salatbuffet`, `TYP` 401) and stew (`Y_Eintopf`, `TYP` 102) of the canteens supplied by
  the central kitchen (`MENSA="Küche Zentralmensa"`). Like the official website, the app
  divides them by 10 and shows them "per 100 g" (`perKg` in `html/app.js`). In Bingen the
  stew is a portion price. The XML and the JSON of the extras keep the per-kg values.
* Salad buffet (`TYP` 401 or `SPEISE` containing "Salatbuffet"): `ZSNUMMERN` covers all
  components incl. meat toppings (`S`, `R`), and `MENUEKENNZTEXT` has no "Veggi"/"Vegan".
  As guests compose it themselves, the app shows a badge "vegetarian / vegan possible" with a
  hint instead of meat/fish badges, and the diet filter and the meat exclusions (`S`, `G`, `R`) do not hide
  it. Allergen exclusions (incl. `Fi`) still apply.
