# All in one (Docker Compose)

English | [Deutsch](README.de.md)

Menu app, [map](../map/README.md) and JSON service ([xml2json-php](../xml2json-php/README.md)
incl. [geojson.php](../geojson-php/README.md)) behind one NGINX reverse proxy, so everything
runs on one port and the same origin.

| Path | Service |
|---|---|
| `/` | menu app (incl. `/Speiseplan.xml`) |
| `/map/` | map (locations from `/json/geojson.php`) |
| `/json/` | menu as JSON |
| `/json/geojson.php` | canteen locations as GeoJSON |

## Start

```bash
cd extras/all-in-one
docker compose up -d --build
# open http://localhost:8080
```

The images are built from this repository (`--build` again after changes).

## Settings

In [docker-compose.yml](docker-compose.yml):

- `x-footer-links`: imprint and privacy links of all pages (empty = no link, use absolute
  URLs).
- Per service: the environment variables of the images, see the READMEs of the
  [menu app](../../README.md), the [map](../map/README.md) and
  [xml2json-php](../xml2json-php/README.md). The map uses relative URLs (`../json/geojson.php`,
  `../`), the menu app links to `map/`.

The menu app and the JSON service each fetch the XML from the Studierendenwerk themselves
(own caches, independent of each other). The map only needs the locations (`locations.json`
in the image), not the XML.

## Files

| File | Content |
|---|---|
| [docker-compose.yml](docker-compose.yml) | services `proxy`, `speiseplan`, `map`, `json` (commented Traefik labels on `proxy`) |
| [nginx/default.conf](nginx/default.conf) | proxy routes; the security headers come from the services themselves |

Behind Traefik: uncomment `networks` and `labels` of `proxy` and remove its `ports`.
