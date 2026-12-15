# Map of the canteens

English | [Deutsch](README.de.md)

Map of the Studierendenwerk Mainz canteens with [Leaflet](https://leafletjs.com/) and
[OpenStreetMap](https://www.openstreetmap.org/). The locations come from the GeoJSON of
the project (`locations.geojson`, generated from [../locations.json](../locations.json)).

Features:

- marker per location (canteen/café or mobile sales), popup with description, address
  and link to the menu (canteen preselected), legend
- search: own locations while typing, addresses via
  [Nominatim](https://nominatim.org/) after pressing Enter (max. 1 request per second,
  no autocomplete, as required by the
  [usage policy](https://operations.osmfoundation.org/policies/nominatim/))
- current location (only via `https://` or `http://localhost`), fullscreen,
  position in the address bar (`#map=<zoom>/<lat>/<lng>`), scale, mouse position
- links at the bottom right: menu, source code, privacy and imprint (if configured; then the
  menu link shows only its icon)
- German / English (browser language or `?lang=de|en`)

## Files

| File | Content |
|---|---|
| [html/index.html](html/index.html) | page; loads Leaflet from unpkg.com (SRI) |
| [html/map.js](html/map.js) | the map (texts, markers, search, location, …) |
| [html/map.css](html/map.css) | styles |
| [html/config.js](html/config.js) | **settings** with defaults (GitHub Pages of the project) and the links at the bottom right |
| [html/env.js](html/env.js) | deployment specific overrides, empty in the repository (see below) |
| [nginx/](nginx/) | NGINX templates: server, `/env.js`, security headers (CSP) |
| [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml) | Docker image (NGINX, port 8080, unprivileged) |

## Settings

All settings are in [html/config.js](html/config.js). Some of them can be overridden by
the deployment in `env.js` without changing code:

- **Repository / opening `index.html` directly:** `env.js` is empty → defaults
  (GitHub Pages of the project).
- **Docker:** NGINX generates `/env.js` and the Content Security Policy from the
  environment variables below.
- **GitHub/GitLab Pages:** [ci/build-pages.sh](../../ci/build-pages.sh) copies the map to
  `/map/` (unless `PAGES_MAP_ENABLE=false`) and writes `env.js` with relative URLs
  (`../locations.geojson`, `../`, imprint/privacy pages), so each Pages deployment uses its own
  data. The source link follows `SOURCE_URL`/`SOURCE_ICON` like the menu app.

The variable names are the same as in the other images and the Pages build.

| Environment variable (Docker) | `env.js` key | Default | Description |
|---|---|---|---|
| `GEOJSON_URL` | `geojsonUrl` | `https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson` | GeoJSON of the locations (absolute URLs are also allowed in the CSP; relative = same server) |
| `SPEISEPLAN_URL` | `speiseplanUrl` | `https://tob1as.github.io/mainz-mensa-speiseplan/` | menu web app (popups, link at the bottom right) |
| `SOURCE_URL` | `sourceUrl` | `https://github.com/Tob1as/mainz-mensa-speiseplan` | source code link; please keep the default to support the project |
| `SOURCE_ICON` | `sourceIcon` | `github` | icon of that link: `github` or `gitlab`; please keep the default |
| `GEOCODER_URL` | `geocoderUrl` | `https://nominatim.openstreetmap.org/search` | address search (Nominatim API); empty = only the own locations are searched |
| `IMPRINT_URL` | `imprintUrl` | empty | imprint link; empty = no link |
| `PRIVACY_URL` | `privacyUrl` | empty | privacy policy link; empty = no link |

Values must not contain quotes. Other settings (tile server, initial view, search area,
links) are changed in `config.js` directly; another tile server also has to be added to
`img-src` in [nginx/security-headers.conf.template](nginx/security-headers.conf.template).

## Docker

Build context is `extras/` (like the other extras):

```sh
cd extras
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:map -f map/Dockerfile .
docker run -d --name mainz-mensa-map -p 8084:8080 ghcr.io/tob1as/mainz-mensa-speiseplan:map
# or: cd extras/map && docker compose up -d --build
```

→ <http://localhost:8084/>. The image is not published by CI (build it yourself).

Example with an own GeoJSON (e.g. `geojson.php` of the [xml2json-php](../xml2json-php/README.md) image):

```sh
docker run -d -p 8084:8080 -e GEOJSON_URL="https://json.example.com/geojson.php" \
  ghcr.io/tob1as/mainz-mensa-speiseplan:map
```

## Without Docker

Open [html/index.html](html/index.html) in a browser (or serve the `html/` folder with any
web server). Then the defaults are used. "My location" needs `https://` or `localhost`;
from `file://` the OpenStreetMap tiles may be blocked (no Referer).

## Self-hosting Leaflet

By default Leaflet 1.9.4 is loaded from unpkg.com (checked with SRI hashes), so the
repository contains no third-party code. To serve Leaflet yourself (no request to
unpkg.com, e.g. for privacy reasons):

1. Download Leaflet into `html/vendor/leaflet/` (ignored by git):

   ```sh
   cd extras/map/html
   curl -fsSLo /tmp/leaflet.tgz https://registry.npmjs.org/leaflet/-/leaflet-1.9.4.tgz
   tar -xzf /tmp/leaflet.tgz -C /tmp
   mkdir -p vendor && cp -R /tmp/package/dist vendor/leaflet && cp /tmp/package/LICENSE vendor/leaflet/
   # optional check, must match the integrity values in index.html:
   openssl dgst -sha256 -binary vendor/leaflet/leaflet.js | openssl base64 -A
   ```

2. In [html/index.html](html/index.html) use the commented `vendor/leaflet/…` lines
   instead of the two unpkg.com lines.
3. Docker: remove `https://unpkg.com` from the CSP in
   [nginx/security-headers.conf.template](nginx/security-headers.conf.template)
   (the image contains `vendor/` automatically).
4. Pages: the build removes `vendor/` (the map there always uses unpkg.com); for a self-hosted
   Leaflet on Pages, the download has to be added to [ci/build-pages.sh](../../ci/build-pages.sh)
   and the CSP meta tag adjusted.

## Icons

The marker icons are copies of [assets/icon.svg](../../assets/icon.svg) and
[assets/icon-foodtruck.svg](../../assets/icon-foodtruck.svg), inline in
[html/map.js](html/map.js) (`ICONS`), so the map needs no extra files and the build can
run in `extras/`. If the icons change ([assets/make-icons.sh](../../assets/make-icons.sh)),
paste the new SVG code there (the favicon in `index.html` is the URL-encoded `icon.svg`).

## Privacy

The browser of a visitor contacts (IP address, Referer):

| Service | When |
|---|---|
| unpkg.com | always (Leaflet), unless self-hosted |
| tile.openstreetmap.org (OpenStreetMap Foundation) | always (map tiles) |
| GeoJSON server (default: GitHub Pages) | always (locations) |
| nominatim.openstreetmap.org | only for an address search (Enter) |

The location ("My location") is only used in the browser and not sent anywhere.
