# <img src="assets/icon.svg" alt="" width="40" height="40" align="top"> Mainz Mensa Speiseplan

English | [Deutsch](README.de.md)

Unofficial viewer for the menus of the canteens (Mensen) of the
[Studierendenwerk Mainz](https://www.studierendenwerk-mainz.de/essentrinken/speiseplan2) –
runs entirely in the browser.

## Features

* Views: **day** (default: today), **week**, **all published days**
* Select your canteens: Zentralmensa, Mensaria, Mensa Bambus, Mensa ReWi, Mensa K3,
  Mensa Bingen, Mensa-Blitz, Food-Truck, Döner-Mobil
* Filters: vegetarian / vegan, hide dishes with certain allergens or meat
* Dishes grouped by counter like on the official website
* Badges for vegan, vegetarian, beef, pork, poultry and fish; allergen codes with explanation
* Prices for students and non-students, nutritional values (if provided)
* Weekends and public holidays of Rhineland-Palatinate are labelled
* German / English (browser language; anything other than German uses English)
* Light / dark mode (system setting), works on mobile
* Links can be shared or bookmarked: view, date and canteen selection are part of the
  address (e.g. `?view=week&m=310,312`); arrow keys ← → switch day / week
* No cookies, no tracking: settings (language, canteens, filters) are stored in your browser only

The menu is published by the Studierendenwerk usually about one week back and up to
two weeks ahead. On weekends, public holidays and during semester breaks some or all
canteens have no menu.

## Info

This is a personal project. Feel free to use it :-), but there is no support and no guarantee.

> [!NOTE]
> This project is developed with AI assistance, all changes are reviewed and tested by me.

## Run it yourself (Docker)

```bash
docker run -d --name speiseplan -p 8080:8080 ghcr.io/tob1as/mainz-mensa-speiseplan:latest
# open http://localhost:8080
```

Or with [docker-compose.yml](docker-compose.yml) (includes commented Traefik labels):

```bash
docker compose up -d
```

Menu, [map](extras/map/README.md) and JSON together behind one port:
[extras/all-in-one](extras/all-in-one/README.md).

The image (NGINX, port `8080`, non-root; amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386)
serves the app and fetches the menu from the Studierendenwerk, cached for 1 hour.

| Environment variable | Default | Description |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | source of the menu |
| `XML_CACHE_TTL` | `3600` | seconds a fetched menu is reused |
| `MAP_URL` | *(empty)* | link "Map" in the footer, e.g. to the [map](extras/map/README.md) (empty = no link) |
| `PRIVACY_URL` | *(empty)* | link "Privacy" to your existing privacy policy (empty = no link) |
| `IMPRINT_URL` | *(empty)* | link "Imprint" to your existing imprint (empty = no link) |
| `COUNTER_GROUPING` | `true` | `false` = show the dishes as a simple list instead of grouped by counter (if the grouping no longer matches the official website; for a quick test add `?counters=0` or `?counters=1` to the address) |

The image does not contain an imprint or privacy policy; the links point to your own pages.

## Run it yourself (without Docker)

The files in [html/](html/) are a static app for any web server. The app loads the menu from
`Speiseplan.xml` next to `index.html` (same server; the Studierendenwerk server does not allow
loading it from other websites). Provide that file in one of these ways:

- **Reverse proxy** for `/Speiseplan.xml` to
  `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`
  (NGINX example with cache: [nginx/default.conf.template](nginx/default.conf.template)).
- **Scheduled download** (e.g. cron, hourly or daily):
  ```bash
  curl -fsSLR -o /var/www/speiseplan/Speiseplan.xml.tmp https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml \
    && mv /var/www/speiseplan/Speiseplan.xml.tmp /var/www/speiseplan/Speiseplan.xml
  ```
- **Static build** like GitHub / GitLab Pages: `bash ci/build-pages.sh` → `public/`,
  see [DEVELOPMENT.md](DEVELOPMENT.md).

Optional links (map, imprint, privacy) are set in [html/env.js](html/env.js).

## Menu as JSON

When the app is hosted as a static site (Pages), the site also provides the data next to
the app, updated with every deployment (daily):

| File | Content |
|---|---|
| `<site>/Speiseplan.xml` | copy of the menu XML of the Studierendenwerk |
| `<site>/Speiseplan.json` | the same menu as cleaned-up JSON, including the canteen locations |
| `<site>/locations.geojson` | canteen locations as GeoJSON, e.g. for maps |

Need the menu data as JSON for your own project? See the extras:
[extras/xml2json-python](extras/xml2json-python/README.md) (script) and
[extras/xml2json-php](extras/xml2json-php/README.md) (web service).
The canteen locations for maps are also available as GeoJSON:
[extras/geojson-python](extras/geojson-python/README.md) (script) and
[extras/geojson-php](extras/geojson-php/README.md) (web service).

## Development

Project layout, local development, Docker image, GitHub / GitLab Pages and CI setup:
[DEVELOPMENT.md](DEVELOPMENT.md).

## Disclaimer

This project is not affiliated with the Studierendenwerk Mainz. All information
without guarantee — check the official menu and the labelling at the counter.

## License

[Apache License 2.0](LICENSE). The menu data belongs to the Studierendenwerk Mainz
and is not part of this repository.
