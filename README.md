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

The image (NGINX, port `8080`, non-root; amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386)
serves the app and fetches the menu from the Studierendenwerk, cached for 1 hour.

| Environment variable | Default | Description |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | source of the menu |
| `SPEISEPLAN_CACHE_TIME` | `1h` | how long a fetched menu is reused (NGINX time, e.g. `30m`, `2h`) |

The app can also be hosted as a static site (GitHub / GitLab Pages), see
[DEVELOPMENT.md](DEVELOPMENT.md).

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
