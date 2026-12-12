# Menu XML → JSON (Python)

English | [Deutsch](README.de.md)

Converts the menu XML of the Studierendenwerk Mainz
(`https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`) into a
cleaned-up JSON file. For a web service with cache see the PHP variant:
[../xml2json-php](../xml2json-php/README.md).

- Script: [speiseplan_xml2json.py](speiseplan_xml2json.py) – Python standard library only (Python ≥ 3.9), no packages needed
- Image: [Dockerfile](Dockerfile) – `python:3-alpine`, runs as `nobody`
- Test: [test.sh](test.sh) – download, output and error cases:
  `docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/test.sh`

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

Exit codes: `0` ok, `1` download/read error, `2` wrong options, `3` invalid XML / unexpected format.
Messages (summary, warnings, errors) go to stderr, the JSON to stdout or the file.
The output file is only replaced after a successful run – on errors the old file stays.

## 2. Docker without own image

The official Python image is enough; script and target directory are mounted.

PowerShell (Windows):

```powershell
docker run --rm -v "${PWD}:/work" -w /work python:3-alpine `
  python3 speiseplan_xml2json.py -o /work/Speiseplan.json
```

Linux/macOS (with your own user ID, so the file belongs to you):

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work python:3-alpine \
  python3 speiseplan_xml2json.py -o /work/Speiseplan.json
```

## 3. Own Docker image

Build the image (in the directory with `Dockerfile` and script):

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python .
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

### With Docker Compose

```yaml
services:
  xml2json-python:
    build: .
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
| `generated` | time of conversion (UTC) |
| `source.lastModified` | `Last-Modified` of the XML (download only) |
| `range` | first/last date with dishes, `null` if empty (e.g. semester break) |
| `locations` | locations in display order; unknown ones with `name: null` |
| `dishes[].location` | `VERBRAUCHSORT`; `446b` = Mensa-Blitz |
| `dishes[].counter` | serving counter (`SPEISE`, prefix like `Y_` removed) |
| `dishes[].codes` | additives (numbers) and allergens/meat types (abbreviations) |
| `dishes[].prices` | `students` / `others` in euros, `null` = no price given |
| `dishes[].nutrition` | `kj`, `kcal`, `protein_g`, `fat_g`, `carbs_g`, `fibre_g`, or `{ "raw": "…" }` for an unknown format, `null` if empty |

## Error handling

| Case | Behaviour |
|---|---|
| server unreachable, HTTP error, timeout (30 s) | exit 1 |
| response > 10 MB or shorter than `Content-Length` | exit 3 |
| no XML (e.g. HTML error page) / wrong root element | exit 3 |
| truncated XML | exit 3 |
| external entities (XXE) | not resolved, exit 3 |
| empty XML (no dishes) | exit 0, `dishes: []`, `range: null` |
| expected fields missing in `METADATA` | warning (hint at a format change) |
| unknown location | warning, dishes are kept |
