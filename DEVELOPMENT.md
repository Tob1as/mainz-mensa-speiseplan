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

Code map of [html/app.js](html/app.js): configuration (`XML_PATH`, `LOCATIONS`, `COUNTERS`, `CODES`),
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
| `COUNTER_GROUPING` | `true` | `false` = flat list instead of grouping by counter (fallback, see [Counters](#counters-theken)) |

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
   | `COUNTER_GROUPING` | `false` = flat list instead of grouping by counter (default: `true`, see [Counters](#counters-theken)) |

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
   (`IMPRINT_*`, `PRIVACY_URL`, `SPEISEPLAN_XML_URL`, `PAGES_MAP_ENABLE`, `COUNTER_GROUPING`) plus:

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
| `html/env.js` | optional settings of the deployment: footer links, counter grouping (empty; Docker: NGINX, Pages: build script) |
| `html/style.css` | styles (light / dark) |
| `nginx/default.conf.template` | NGINX config (XML proxy + cache), env vars via `envsubst` |
| `nginx/security-headers.conf` | security headers (CSP: same origin only) |
| `ci/build-pages.sh` | builds the Pages site (`public/`): app + XML + JSON + `locations.geojson` + map (`map/`) + optional legal pages |
| `legal/` | imprint / privacy pages, published only on Pages |
| `.github/workflows/deploy_pages.yml` | GitHub Pages deployment |
| `.github/workflows/build_docker_images.yaml` | Docker image build (GitHub Container Registry) |
| `.gitlab-ci.yml` | GitLab container registry (job `docker`) and GitLab Pages (job `pages`) |
| `extras/` | XML → JSON converters and GeoJSON of the locations (Python, PHP), not part of the app/image |
| `assets/` | app icon as SVG and PNG (16–512 px), e.g. for READMEs; same drawing as the inline favicon; food truck variant `icon-foodtruck*` (e.g. map markers for mobile locations); regenerate with `assets/make-icons.sh` (then update the inline favicon in `html/index.html`, data URI, by hand) |

## Data notes

* `VERBRAUCHSORT` is the canteen, `MENSA` is only the producing kitchen.
  The mapping to canteen names is in `LOCATIONS` (`html/app.js`) and in
  `extras/locations.json` (JSON converters, additionally with address, coordinates and the
  Café insgrüne without menu) – keep names and order in sync.
  Location `446` contains both Mensa-Blitz and Food-Truck (separated by `TYP`, see
  [Derived values](#derived-values-rules-instead-of-xml-fields)).
  Unknown locations are shown as "Location <number>".
* Internal rows (catering events, write-offs, preparation lists) and duplicates are hidden
  (rules: see [Derived values](#derived-values-rules-instead-of-xml-fields)).
* `MENUEKENNZTEXT` "Glutenfrei"/"Lak-frei" is not reliable, so only "Veggi"/"Vegan"
  are used; allergens come from `ZSNUMMERN`.
* For weighed dishes (salad buffet and stew of the canteens supplied by the central kitchen)
  the XML contains the price **per kg** without any unit. Like the official website, the app
  divides it by 10 and shows it "per 100 g". In Bingen the stew is a portion price.
  Detection (`perKg`) and notes for the JSON: see
  [Derived values](#derived-values-rules-instead-of-xml-fields).
* Salad buffet (detection: see [Derived values](#derived-values-rules-instead-of-xml-fields)): `ZSNUMMERN` covers all
  components incl. meat toppings (`S`, `R`), and `MENUEKENNZTEXT` has no "Veggi"/"Vegan".
  As guests compose it themselves, the app shows a badge "vegetarian / vegan possible" with a
  hint instead of meat/fish badges, and the diet filter and the meat exclusions (`S`, `G`, `R`) do not hide
  it. Allergen exclusions (incl. `Fi`) still apply.
* Internal locations: `421` and `371` (bread roll deliveries, empty, price 0) and `445`
  (catering, "Veranstaltung") – hidden by the rules for internal rows.
* `ZSNUMMERN` also contains codes that are not in the official legend (e.g. `W`). The app shows
  them without explanation; they cannot be selected in the exclude filter.
* `0.00` also occurs for real dishes (e.g. sausages in the Zentralmensa) – the dish is then shown
  without a price.
* `AUSVERKAUFT` has **always been empty** so far. The "sold out" rule is an assumption and has not
  been checked against real data.
* `REZHINWEISE` (nutrition) is rarely filled, format e.g. "kJ 2602, Kcal 622, E 39g, F 21g, K 72g, B 8g";
  values are sometimes implausible and are taken over unchanged.
* Texts sometimes lack separators ("TagessalatBeilagensalat"), contain typos or start with
  "oder …". They are shown unchanged (only whitespace normalized).
* Not in the XML, but on the official website: CO₂ values – so the app cannot show them. The
  grouping into counters is not in the XML either; the app uses its own table, see
  [Counters](#counters-theken).
* The app calculates the holidays (Rhineland-Palatinate) itself. Empty days show, in this order:
  holiday > weekend > outside the data range ("no data yet") > "no menu".

### XML fields: used or not

Each `ROW` of the XML has 16 attributes. The web app (`parseXml` in `html/app.js`) and the
JSON converters (`extras/xml2json-*`) use the same fields. The JSON names refer to the converters.

| XML | JSON | Note |
|---|---|---|
| `DATUM` | `date` | ISO date (`YYYY-MM-DD`) |
| `VERBRAUCHSORT` | `location` | serving location (canteen); `446b` = Mensa-Blitz |
| `SPEISE` | `counter` | serving counter, prefix like `Y_` removed; internal counters are filtered out |
| `TYP` | `type` | counter type (number) |
| `AUSGABETEXT` / `AUSGABETEXTENGL` | `text.de` / `text.en` | `en` falls back to `de` |
| `ZSNUMMERN` | `codes` | additives and allergens as a list |
| `MENUEKENNZTEXT` | `vegan`, `vegetarian` | only "Veggi"/"Vegan"; "Glutenfrei"/"Lak-frei" are not reliable |
| `STUDIERENDE` / `BEDIENSTETE` | `prices.students` / `prices.others` | number, `0.00` → `null` |
| `REZHINWEISE` | `nutrition` | nutrition values parsed |
| `AUSVERKAUFT` | `soldOut` | |
| `MENSA` | `kitchen` | producing kitchen, not the serving location. The app uses it only internally for `perKg` (per-kg price of the stew, see [Derived values](#derived-values-rules-instead-of-xml-fields)) |
| `ORT` | – | number of the producing kitchen (`311` = Küche Zentralmensa, `360` = Mensa FH Bingen), same information as `MENSA` |
| `ARTNR` | – | internal article number: the same number appears daily for changing dishes at the same counter, sometimes empty. Not usable as a dish ID |
| `GEBNR` | – | internal number (probably container/recipe), sometimes empty, no meaning for users |

If a field is added or removed, update `parseXml` (`html/app.js`) and both converters
(each incl. `EXPECTED_FIELDS`) so the output stays identical.

### Derived values (rules instead of XML fields)

Some information is not a field of its own in the XML but is detected by rules on other fields
(constants at the top of `html/app.js`). "App + JSON" = the same rule is also in both converters.
Background (e.g. why per kg, why the salad buffet is treated separately): [Data notes](#data-notes).

| Value | Rule | Where |
|---|---|---|
| Mensa-Blitz (`446b`) | `VERBRAUCHSORT` `446` and `TYP` 500–599 (`locationKey`) | app + JSON |
| internal row (hidden) | `AUSGABETEXT` empty, `DATUM` invalid or `SPEISE` starts with `Veranstaltung`, `Warenabschreibung`, `Auswahltheke` (`IGNORED_COUNTERS`) | app + JSON |
| duplicate (hidden) | same date, location, `SPEISE`, `AUSGABETEXT` and `STUDIERENDE` | app + JSON |
| counter name | prefix `^[A-Z]_` removed (`Y_Eintopf` → `Eintopf`) | app + JSON |
| vegetarian | `MENUEKENNZTEXT` contains "Veggi" or "Vegan" | app + JSON |
| no price | price `0.00` or unreadable → `null` | app + JSON |
| sold out | `AUSVERKAUFT` not empty and not `0`/`n`/`nein`/`no`/`false` | app + JSON |
| English text | `AUSGABETEXTENGL` empty → German text | app + JSON |
| salad buffet (`saladBuffet`) | `TYP` 401 or `SPEISE` contains "Salatbuffet" | app only |
| per-kg price (`perKg`) | salad buffet, or `TYP` 102 (stew) and `MENSA` = "Küche Zentralmensa" | app only |
| meat/fish badges | `ZSNUMMERN` contains `R`, `S`, `G` or `Fi` (not for the salad buffet) | app only |
| counter ("Theke") | per canteen `TYP` → counter (`COUNTERS`), see [Counters](#counters-theken) | app only |
| label at the dish | grouped view: kind of dish by `TYP` (`DISH_LABELS`, e.g. stew, side dish) instead of `SPEISE` | app only |

The JSON intentionally contains neither `saladBuffet` nor `perKg` (app-specific adjustments); prices stay per kg. JSON users have to apply
these rules themselves: salad buffet via `type` 401 / `counter`, stew via `type` 102 and
`kitchen` = "Küche Zentralmensa" (Bingen has its own kitchen, there the stew is a portion price).
If the Studierendenwerk changes `TYP` numbers, counter names or the kitchen name, the rules no longer
match – then update the constants in `html/app.js` (and, if affected, in both converters).

### Counters (Theken)

The official website groups the dishes of each canteen by counter (e.g. Zentralmensa:
"1 Auswahl-Theke", "Ausgabe 2", "3/4 Menü-Theke"). The XML has **no counter field**: the website
assigns the rows to its counters with its own, unpublished table, mostly by `TYP`. The app rebuilds
this with the table `COUNTERS` in `html/app.js` (derived by comparing website and XML):

* Key = location id (`VERBRAUCHSORT`, see `LOCATIONS`); value = counters in website order.
  Canteens without an entry (currently Mensa-Blitz, Food-Truck, Döner-Mobil) are shown ungrouped.
* `name` (de/en), `types` (`TYP` values in the order of the website), optional `speise`
  (regex on `SPEISE` for rows with an unknown `TYP`, only a guess), `note` (i18n key of a fixed
  hint of the website, e.g. "soup and dessert of the day are included").
* Main counters are always shown; without dishes "Not served today" (like the website). Side
  counters (`extra: true`; on the website `specialcounter`, e.g. side dishes, soup, stew, one pot)
  only when they have dishes. A counter whose dishes are all hidden by the filters is left out.
* The same `TYP` can belong to different counters per canteen (e.g. stew 102: main counter in the
  Zentralmensa, own counter "Eintopf" elsewhere) – so the table is per canteen.
* Rows whose `TYP` is not in the table go to the group **"More dishes"** at the end – nothing is
  lost. These are also rows the website does not show at all (e.g. side salad, sausages).
* The small label at a dish is not the cashier name from `SPEISE` ("Ausgabe 1.1 ZM") but the kind of
  dish by `TYP` (`DISH_LABELS`, translated); dishes at side counters get none (the heading says it),
  rows in "More dishes" without a label show `SPEISE`.
* Within a counter the dishes follow the order of `types`. Ungrouped, the app keeps the order of the
  XML (roughly by `SPEISE`; the prefixes `Y_`/`Z_` move stew and salad buffet to the end).
* The JSON of the converters has no counter grouping (`counter` = `SPEISE`, `type` = `TYP`).

**Fallback:** the assignment is not documented anywhere and can change without notice (new `TYP`,
dish moved to another counter, renamed counter). Then dishes end up under a wrong heading or in
"More dishes". `COUNTER_GROUPING=false` (Docker environment variable, Pages variable; `env.js`
`counterGrouping`) switches to the previous flat list for everyone. The URL parameter
`?counters=0` / `?counters=1` overrides that for a quick test (not stored).

**Checking and updating the table** (best during the lecture period – in the semester break some
counters are empty and cannot be assigned):

1. Open the website of a canteen:
   `https://www.studierendenwerk-mainz.de/speisen/speiseplan/frontend/index.php?building_id=<id>&display_type=2`
   (`2` = current week, `3` = next week). `building_id` → location: 1 = 310 Zentralmensa,
   7 = 312 Mensaria, 2 = 370 Bambus, 3 = 425 ReWi, 5 = 340 K3, 4 = 360 Bingen, 9 = Mensa-Blitz,
   8 = Food-Truck, 11 = Döner-Mobil. In the HTML: main counters `class="speiseplancounter"`
   (empty: "Heute keine Ausgabe"), side counters `class="specialcounter"`, dishes
   `class="speiseplanname"`.
2. Find the same dishes in the XML (same `VERBRAUCHSORT` and `DATUM`, text in `AUSGABETEXT`) and
   note `SPEISE` and `TYP` per counter. Easier with the JSON (`Speiseplan.json` on Pages or
   `extras/xml2json-*`): `location`, `date`, `counter`, `type`, `text.de`. Check several days.
3. Update `COUNTERS` in `html/app.js` (order of counters and of `types` as on the website,
   `extra` for side counters). New kinds of dishes: `DISH_LABELS`; new hints: i18n keys in **all**
   languages.
4. Compare the app (`?view=day&date=YYYY-MM-DD&m=<id>`) with the website for these days.
