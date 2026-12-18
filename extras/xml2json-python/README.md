# Menu XML → JSON (Python)

English | [Deutsch](README.de.md)

Converts the menu XML of the Studierendenwerk Mainz
(`https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`) into a
cleaned-up JSON file. For a web service with cache see the PHP variant:
[../xml2json-php](../xml2json-php/README.md).

- Script: [speiseplan_xml2json.py](speiseplan_xml2json.py) – Python standard library only (Python ≥ 3.9), no packages needed
- Locations: [../locations.json](../locations.json) – shared with the PHP variant, needed at runtime (see [Locations](#locations-locationsjson))
- Image: [Dockerfile](Dockerfile) – `python:3-alpine`, runs as `nobody`
- Test: [test.sh](test.sh) – download, output and error cases, run in `extras/`:
  `docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/xml2json-python/test.sh`

The cleanup matches the web app ([html/app.js](../../html/app.js)): ISO dates, numeric prices,
internal/duplicate rows removed, allergen codes as list, Mensa-Blitz split from
location 446, unknown locations are kept (with a warning).

## 1. Plain Python

```bash
# download from the Studierendenwerk and save as file
python3 speiseplan_xml2json.py -o Speiseplan.json

# convert a local XML file, indented to stdout
python3 speiseplan_xml2json.py -i Speiseplan.xml --pretty

# other source
python3 speiseplan_xml2json.py -u https://example.com/Speiseplan.xml -o Speiseplan.json
```

| Option | Description |
|---|---|
| `-i`, `--input FILE` | local XML file instead of download |
| `-u`, `--url URL` | XML URL (default: Studierendenwerk Mainz) |
| `-o`, `--output FILE` | output file (default: stdout) |
| `--pretty` | indented JSON (otherwise compact) |
| `--source-url URL` | value for `source.url` (default: the URL or input file) |
| `--last-modified VALUE` | value for `source.lastModified`, e.g. the `Last-Modified` header of a separate download |
| `--locations FILE` | canteen list (default: env `LOCATIONS_FILE`, otherwise `../locations.json` relative to the script) |

Exit codes: `0` ok, `1` download/read error, `2` wrong options, `3` invalid XML / unexpected format,
`4` locations file missing/invalid.
Messages (summary, warnings, errors) go to stderr, the JSON to stdout or the file.

A JSON is always available: the output file is only replaced after a successful run –
on errors an existing file stays unchanged. If there is no file yet (or output goes to
stdout), a JSON with `"status": "error"` is written instead (see [JSON format](#json-format)).

## 2. Docker without own image

The official Python image is enough; the `extras/` directory (script + `locations.json`) is
mounted. Run in `extras/`.

PowerShell (Windows):

```powershell
docker run --rm -v "${PWD}:/work" -w /work python:3-alpine `
  python3 xml2json-python/speiseplan_xml2json.py -o /work/Speiseplan.json
```

Linux/macOS (with your own user ID, so the file belongs to you):

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work python:3-alpine \
  python3 xml2json-python/speiseplan_xml2json.py -o /work/Speiseplan.json
```

## 3. Own Docker image

Build the image (in this directory; the build context is the parent directory `extras/`,
because the image also contains `locations.json`):

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python -f Dockerfile ..
```

Write the JSON to a local directory `out/` (default command: `-o /data/Speiseplan.json`):

```powershell
# PowerShell (Windows)
New-Item -ItemType Directory -Force out | Out-Null
docker run --rm -v "${PWD}\out:/data" ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python
```

```bash
# Linux/macOS
mkdir -p out
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/out:/data" ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python
```

Result: `out/Speiseplan.json`. Other options are simply appended (they replace the default command):

```bash
# stdout only
docker run --rm ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python --pretty
# convert local XML
docker run --rm -v "$PWD/out:/data" ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python \
  -i /data/Speiseplan.xml -o /data/Speiseplan.json
```

Note for Linux: the image runs as `nobody` (UID 65534). Without `--user` it can only
write to world-writable directories – hence `--user "$(id -u):$(id -g)"`.
Not needed with Docker Desktop (Windows/macOS).

The image also contains the GeoJSON script of [../geojson-python](../geojson-python/README.md)
(`--entrypoint speiseplan_geojson.py`, source: the included `locations.json`).

### With Docker Compose

```yaml
services:
  xml2json-python:
    build:
      context: ..   # extras/ (script + locations.json)
      dockerfile: xml2json-python/Dockerfile
    image: ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python
    user: "1000:1000"   # your UID:GID (Linux)
    volumes:
      - ./out:/data
```

```bash
docker compose run --rm xml2json-python
```

## 4. Regular updates

The script runs once and exits. For regular updates, e.g.:

- **Linux (cron)**, daily at 08:30:
  ```cron
  30 8 * * * docker run --rm --user 1000:1000 -v /srv/speiseplan:/data ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python
  ```
- **Windows**: Task Scheduler with the PowerShell command from section 3.

Please do not fetch more often than necessary – the menu rarely changes.

## JSON format

```json
{
  "version": 1,
  "status": "ok",
  "error": null,
  "generated": "2026-12-12T00:07:12Z",
  "source": { "url": "https://…/Speiseplan.xml", "lastModified": "Fri, 11 Dec 2026 21:58:47 GMT" },
  "range": { "from": "2026-12-04", "to": "2026-12-22" },
  "locations": [ { "id": "310", "name": "Zentralmensa" } ],
  "dishes": [
    {
      "date": "2026-12-04",
      "location": "310",
      "counter": "Ausgabe Menü ZM",
      "type": 120,
      "kitchen": "Küche Zentralmensa",
      "text": { "de": "Gemüsesuppe (Sl) …", "en": "Vegetable soup (Sl) …" },
      "codes": ["1", "Gl", "La", "Sl", "Sf", "R", "We", "Ge"],
      "vegan": false,
      "vegetarian": false,
      "prices": { "students": 4.2, "others": 6.96 },
      "nutrition": null,
      "soldOut": false
    }
  ],
  "stats": { "rows": 536, "dishes": 503, "skipped": 33 },
  "warnings": []
}
```

| Field | Description |
|---|---|
| `version` | version of the JSON format |
| `status` | `ok` or `error` (no menu available) |
| `error` | `null` or `"menu not available"` (details only in the log/stderr) |
| `generated` | time of conversion (UTC) |
| `source.lastModified` | `Last-Modified` of the XML (download only) |
| `range` | first/last date with dishes, `null` if empty (e.g. semester break) |
| `locations` | locations from [../locations.json](../locations.json) in display order (all fields copied, see [Locations](#locations-locationsjson)); unknown ones only with `id` and `name: null` |
| `dishes[].location` | `VERBRAUCHSORT`; `446b` = Mensa-Blitz |
| `dishes[].counter` | serving counter (`SPEISE`, prefix like `Y_` removed) |
| `dishes[].type` | `TYP` (number), e.g. 401 salad buffet, 102 stew; basis of the counter grouping of the web app |
| `dishes[].kitchen` | producing kitchen (`MENSA`, e.g. "Küche Zentralmensa", "Mensa FH Bingen"), not the serving location; `null` if empty. Needed for **per-kg prices**: salad buffet (`type` 401) and stew (`type` 102) from "Küche Zentralmensa" have the price per kg in `prices` (the web app shows it /10 "per 100 g"), the stew from Bingen is a portion price |
| `dishes[].codes` | additives (numbers) and allergens/meat types (abbreviations) |
| `dishes[].prices` | `students` / `others` in euros, `null` = no price given |
| `dishes[].nutrition` | `kj`, `kcal`, `protein_g`, `fat_g`, `carbs_g`, `fibre_g`, or `{ "raw": "…" }` for an unknown format, `null` if empty |

Which XML attribute becomes which JSON field (and which are not used, with the reason):
[DEVELOPMENT.md – XML fields: used or not](../../DEVELOPMENT.md#xml-fields-used-or-not);
rules the web app applies on top (salad buffet, per-kg prices, counters):
[Derived values](../../DEVELOPMENT.md#derived-values-rules-instead-of-xml-fields).

Error document (`status: error`) – same structure, so apps can always read the file:

```json
{
  "version": 1,
  "status": "error",
  "error": "menu not available",
  "generated": "2026-12-14T08:39:56Z",
  "source": { "url": "https://…/Speiseplan.xml", "lastModified": null },
  "range": null,
  "locations": [ { "id": "310", "name": "Zentralmensa" } ],
  "dishes": [],
  "stats": { "rows": 0, "dishes": 0, "skipped": 0 },
  "warnings": []
}
```

The PHP version ([../xml2json-php](../xml2json-php)) produces byte-identical output
(apart from `generated`/`source`).

### Locations (locations.json)

The locations (canteens, café, mobile sales) are maintained in one place only:
[../locations.json](../locations.json), used by both converters (the web app in `html/` does
not need it). Its content is copied unchanged into `locations` of every generated JSON, so
consumers only need `Speiseplan.json`.

```json
{
  "id": "446b",
  "name": "Mensa-Blitz",
  "type": "mobile",
  "menu": true,
  "description": { "de": "rund um den Campus unterwegs – Haltezeiten siehe Studierendenwerk", "en": "on the move around campus – see the Studierendenwerk for stop times" },
  "places": [
    {
      "name": { "de": "HDI-Gebäude", "en": "HDI building" },
      "address": { "street": "Hegelstraße 59", "zip": "55122", "city": "Mainz" },
      "coordinates": { "lat": 49.994198, "lon": 8.228747 },
      "uniMap": { "uuid": "045c53a6-8179-4e36-bc20-f938930b640d", "buildingId": 151, "buildingNumber": "9133" }
    }
  ]
}
```

| Field | Description |
|---|---|
| `id` | `VERBRAUCHSORT` of the XML, always a **string** and not always numeric: `446b` = Mensa-Blitz (location `446` with `TYP` 500–599), `insgruene` = Café insgrüne (not in the XML) |
| `name` | display name |
| `type` | `canteen`, `cafe` or `mobile` (e.g. for map icons: [assets/icon.svg](../../assets/icon.svg) / [assets/icon-foodtruck.svg](../../assets/icon-foodtruck.svg)) |
| `menu` | `false` = never has dishes in the menu (hide it in menu views) |
| `description` | short description `{ "de", "en" }` |
| `places` | one or more places (Mensa-Blitz: one per stop) |
| `places[].name` | `null` for a single place, otherwise `{ "de", "en" }` |
| `places[].address` | `{ "street", "zip", "city" }` or `null`; for open-air places the nearest address (e.g. Mensa-Blitz stops: nearest building, Döner-Mobil: Zentralmensa) |
| `places[].coordinates` | WGS84 `{ "lat", "lon" }` (note: GeoJSON uses the order `[lon, lat]`) |
| `places[].uniMap` | entry on the university map [maps.uni-mainz.de](https://maps.uni-mainz.de/) (`uuid` of the point of interest, or of the building if there is none, optional `buildingId`, `buildingNumber`) or `null`; Mensa-Blitz: `uuid` = the stop (POI "Mensablitz Standort …", site "Stadtgebiet Mainz"), `buildingId`/`buildingNumber` = nearest building (does not belong to the POI) |

Sources (as of December 2026):

| Data | Source |
|---|---|
| names, addresses, descriptions, Mensa-Blitz stops | Studierendenwerk Mainz: [opening hours & addresses](https://www.studierendenwerk-mainz.de/essentrinken/adressen), [canteens on the university campus](https://www.studierendenwerk-mainz.de/essentrinken/universitaetscampus) |
| coordinates, `uniMap`, addresses of the Mensa-Blitz stops (nearest building) | university map of the JGU Mainz: [maps.uni-mainz.de](https://maps.uni-mainz.de/) (API `api/v2/geo-json`, `api/v2/site/<id>/building`, `api/v2/site/<id>/point-of-interest`) |
| building numbers (e.g. Mensa K3 in building 3668) | site plans of the JGU (campus plan with building numbers): [verwaltung.immobilien.uni-mainz.de/plaene](https://www.verwaltung.immobilien.uni-mainz.de/plaene/) |
| coordinates of Mensa K3, Mensa Bingen, Döner-Mobil | determined manually (not on the university map) |
| English descriptions | own translation |

- The converters only require a JSON array of objects with unique string `id` and string `name`;
  all other fields are copied unchanged.
- Mensa-Blitz stop "HDI building": the stop is named after the HDI building (Hegelstraße 61,
  building 9135, ~100 m away), but address and building number are those of the nearest building
  Hegelstraße 59 (building 9133, ~25 m). The Studierendenwerk only names "HDI-Gebäude" without a
  house number.
- Path: option `--locations` (PHP: env `LOCATIONS_FILE`), otherwise env `LOCATIONS_FILE`,
  otherwise `../locations.json` next to the script directory. The Docker images contain the file.

## Error handling

| Case | Behaviour |
|---|---|
| server unreachable, HTTP error, timeout (30 s) | exit 1 |
| response > 10 MB or shorter than `Content-Length` | exit 3 |
| no XML (e.g. HTML error page) / wrong root element | exit 3 |
| truncated XML | exit 3 |
| external entities (XXE) | not resolved, exit 3 |
| any error above | existing output file kept, otherwise JSON with `status: error` |
| locations file missing/invalid | exit 4, existing output file kept, otherwise JSON with `status: error` and `locations: []` |
| empty XML (no dishes) | exit 0, `status: ok`, `dishes: []`, `range: null` |
| expected fields missing in `METADATA` | warning (hint at a format change) |
| unknown location | warning, dishes are kept |
