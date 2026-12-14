# Canteen locations → GeoJSON (Python)

English | [Deutsch](README.de.md)

Creates a [GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946) file with the locations of
the Studierendenwerk Mainz canteens (coordinates, address, description), e.g. for maps with
Leaflet, OpenLayers, MapLibre or QGIS. For a web service see the PHP variant:
[../geojson-php](../geojson-php/README.md).

- Script: [speiseplan_geojson.py](speiseplan_geojson.py) – standalone, Python standard library only (Python ≥ 3.9)
- Test: [test.sh](test.sh), run in `extras/`:
  `docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/geojson-python/test.sh`

The input is the `Speiseplan.json` of the [JSON converters](../xml2json-python/README.md)
(object with `locations`) **or** directly a [locations.json](../locations.json) (array) –
as file or URL; the format is detected automatically. Default source is the published
`Speiseplan.json`: <https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json>.
The ready-made file is also published there: [locations.geojson](https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson).

## Usage

```bash
# from the published Speiseplan.json, indented to stdout
python3 speiseplan_geojson.py --pretty

# from a local locations.json into a file
python3 speiseplan_geojson.py -i ../locations.json -o locations.geojson

# from another Speiseplan.json (e.g. GitLab Pages or the PHP web service)
python3 speiseplan_geojson.py -i https://example.com/Speiseplan.json -o locations.geojson
```

| Option | Description |
|---|---|
| `-i`, `--input FILE\|URL` | `Speiseplan.json` or `locations.json` (default: env `GEOJSON_SOURCE`, otherwise the published `Speiseplan.json`) |
| `-o`, `--output FILE` | output file (default: stdout) |
| `--pretty` | indented JSON (otherwise compact) |
| `--source-url URL` | value for `source` (default: the input if it is a URL, otherwise `null`) |
| `--max-age SECONDS` | URL input only: an existing output file younger than this is kept (default `2592000` = 30 days, `0` = always regenerate) |

Exit codes: `0` ok (or still up to date), `1` download/read error, `2` wrong options, `3` invalid input.
Messages go to stderr. On errors an existing output file stays unchanged; if there is none
(or output to stdout), a FeatureCollection without features and `"status": "error"` is written.

## Docker

Without own image (in `extras/`):

```bash
docker run --rm -v "$PWD:/work" -w /work python:3-alpine \
  python3 geojson-python/speiseplan_geojson.py -i locations.json -o /work/locations.geojson
```

The image of [../xml2json-python](../xml2json-python/README.md#3-own-docker-image) contains the
script as well, with `GEOJSON_SOURCE` set to the included `locations.json` (no download).
Only the entrypoint has to be replaced:

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/out:/data" --entrypoint speiseplan_geojson.py \
  ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python -o /data/locations.geojson
```

## GeoJSON format

```json
{
  "type": "FeatureCollection",
  "status": "ok",
  "error": null,
  "generated": "2026-12-14T10:00:00Z",
  "source": "https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json",
  "features": [
    {
      "type": "Feature",
      "id": "446b-1",
      "geometry": { "type": "Point", "coordinates": [8.228747, 49.994198] },
      "properties": {
        "id": "446b",
        "name": "Mensa-Blitz",
        "type": "mobile",
        "menu": true,
        "description": { "de": "rund um den Campus unterwegs – Haltezeiten siehe Studierendenwerk", "en": "on the move around campus – see the Studierendenwerk for stop times" },
        "place": { "de": "HDI-Gebäude", "en": "HDI building" },
        "address": { "street": "Hegelstraße 59", "zip": "55122", "city": "Mainz" },
        "uniMap": { "uuid": "045c53a6-8179-4e36-bc20-f938930b640d", "buildingId": 151, "buildingNumber": "9133" }
      }
    }
  ]
}
```

- **One Point feature per place** (`places[]` of a location): the Mensa-Blitz has one per stop,
  all other locations one.
- `geometry.coordinates`: `[lon, lat]` (GeoJSON order!), WGS84.
- Feature `id`: the location id for a single place (`"310"`), otherwise location id + number
  of the place (`"446b-1"` … `"446b-5"`). `properties.id` is always the location id (as in
  `locations` and `dishes[].location` of `Speiseplan.json`).
- `properties`: all fields of the location except `places` (`id`, `name`, `type`, `menu`,
  `description`, …), then the fields of the place: its `name` as `place` (`null` for a single
  place), `address`, `uniMap` and any additional fields. Place fields win over location fields
  with the same name, except `id`. Field description: [locations.json](../xml2json-python/README.md#locations-locationsjson).
- Additional fields in `locations.json` (e.g. opening hours) are copied without code changes.
- `status` / `error` / `generated` / `source` are additional members (allowed by RFC 7946):
  `status` `ok` or `error`, `error` `null` or `"locations not available"`, `source` the input URL.
- Locations without `places` (e.g. unknown locations in `Speiseplan.json`) create no feature;
  invalid places are skipped with a warning.

The PHP version ([../geojson-php](../geojson-php/README.md)) produces byte-identical output
(apart from `generated`).

### Example: Leaflet

```js
const res = await fetch("https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson");
L.geoJSON(await res.json(), {
  onEachFeature: (f, layer) => {
    const p = f.properties;
    layer.bindPopup(p.place ? `${p.name} – ${p.place.de}` : p.name);
  },
}).addTo(map);
```

For own markers per `type` (e.g. [assets/icon.svg](../../assets/icon.svg) for canteens,
[assets/icon-foodtruck.svg](../../assets/icon-foodtruck.svg) for `mobile`) use `pointToLayer`.
