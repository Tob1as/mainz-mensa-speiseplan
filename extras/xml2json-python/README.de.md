# Speiseplan XML → JSON (Python)

[English](README.md) | Deutsch

Wandelt die Speiseplan-XML des Studierendenwerks Mainz
(`https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`) in eine
bereinigte JSON-Datei um. Als Webdienst mit Cache gibt es eine PHP-Variante:
[../xml2json-php](../xml2json-php/README.de.md).

- Skript: [speiseplan_xml2json.py](speiseplan_xml2json.py) – nur Python-Standardbibliothek (Python ≥ 3.9), keine Pakete nötig
- Image: [Dockerfile](Dockerfile) – `python:3-alpine`, läuft als `nobody`
- Test: [test.sh](test.sh) – Download, Ausgabe und Fehlerfälle:
  `docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/test.sh`

Die Bereinigung entspricht der Web-App ([html/app.js](../../html/app.js)): ISO-Datum, Preise als Zahl,
interne/doppelte Zeilen entfernt, Allergen-Codes als Liste, Mensa-Blitz aus Ort 446
abgetrennt, unbekannte Ausgabeorte bleiben erhalten (mit Warnung).

## 1. Direkt mit Python

```bash
# vom Studierendenwerk laden und als Datei speichern
python3 speiseplan_xml2json.py -o Speiseplan.json

# lokale XML-Datei umwandeln, eingerückt auf stdout
python3 speiseplan_xml2json.py -i Speiseplan.xml --pretty

# andere Quelle
python3 speiseplan_xml2json.py -u https://example.com/Speiseplan.xml -o Speiseplan.json
```

| Option | Bedeutung |
|---|---|
| `-i`, `--input DATEI` | lokale XML-Datei statt Download |
| `-u`, `--url URL` | XML-URL (Standard: Studierendenwerk Mainz) |
| `-o`, `--output DATEI` | Ausgabedatei (Standard: stdout) |
| `--pretty` | eingerückte JSON (sonst kompakt) |
| `--source-url URL` | Wert für `source.url` (Standard: URL bzw. Eingabedatei) |
| `--last-modified WERT` | Wert für `source.lastModified`, z. B. der `Last-Modified`-Header eines separaten Downloads |

Exit-Codes: `0` ok, `1` Download-/Lesefehler, `2` falsche Optionen, `3` ungültige XML / unerwartetes Format.
Meldungen (Zusammenfassung, Warnungen, Fehler) gehen nach stderr, die JSON nach stdout bzw. in die Datei.
Die Ausgabedatei wird erst nach erfolgreichem Lauf ersetzt – bei Fehlern bleibt die alte Datei erhalten.

## 2. Docker ohne eigenes Image

Das offizielle Python-Image reicht, Skript und Zielordner werden eingebunden.

PowerShell (Windows):

```powershell
docker run --rm -v "${PWD}:/work" -w /work python:3-alpine `
  python3 speiseplan_xml2json.py -o /work/Speiseplan.json
```

Linux/macOS (mit eigener User-ID, damit die Datei dir gehört):

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work python:3-alpine \
  python3 speiseplan_xml2json.py -o /work/Speiseplan.json
```

## 3. Eigenes Docker-Image

Image bauen (im Ordner mit `Dockerfile` und Skript):

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python .
```

JSON in einen lokalen Ordner `out/` schreiben (Standard-Kommando: `-o /data/Speiseplan.json`):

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

Ergebnis: `out/Speiseplan.json`. Andere Optionen einfach anhängen (ersetzen das Standard-Kommando):

```bash
# nur auf stdout
docker run --rm ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python --pretty
# lokale XML umwandeln
docker run --rm -v "$PWD/out:/data" ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python \
  -i /data/Speiseplan.xml -o /data/Speiseplan.json
```

Hinweis Linux: Das Image läuft als `nobody` (UID 65534). Ohne `--user` darf es nur in
Ordner schreiben, die für alle beschreibbar sind – daher `--user "$(id -u):$(id -g)"`.
Unter Docker Desktop (Windows/macOS) ist das nicht nötig.

### Mit Docker Compose

```yaml
services:
  xml2json-python:
    build: .
    image: ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python
    user: "1000:1000"   # eigene UID:GID (Linux)
    volumes:
      - ./out:/data
```

```bash
docker compose run --rm xml2json-python
```

## 4. Regelmäßig aktualisieren

Das Skript läuft einmal und beendet sich. Für regelmäßige Aktualisierung z. B.:

- **Linux (cron)**, täglich um 08:30 Uhr:
  ```cron
  30 8 * * * docker run --rm --user 1000:1000 -v /srv/speiseplan:/data ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python
  ```
- **Windows**: Aufgabenplanung mit dem PowerShell-Befehl aus Abschnitt 3.

Bitte nicht häufiger abrufen als nötig – der Speiseplan ändert sich selten.

## JSON-Format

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

| Feld | Bedeutung |
|---|---|
| `version` | Version des JSON-Formats |
| `generated` | Zeitpunkt der Umwandlung (UTC) |
| `source.lastModified` | `Last-Modified` der XML (nur bei Download) |
| `range` | erstes/letztes Datum mit Gerichten, `null` wenn leer (z. B. Semesterferien) |
| `locations` | Ausgabeorte in Anzeigereihenfolge; unbekannte mit `name: null` |
| `dishes[].location` | `VERBRAUCHSORT`; `446b` = Mensa-Blitz |
| `dishes[].counter` | Ausgabetheke (`SPEISE`, Präfix wie `Y_` entfernt) |
| `dishes[].codes` | Zusatzstoffe (Zahlen) und Allergene/Fleischsorten (Kürzel) |
| `dishes[].prices` | `students` / `others` in Euro, `null` = kein Preis angegeben |
| `dishes[].nutrition` | `kj`, `kcal`, `protein_g`, `fat_g`, `carbs_g`, `fibre_g`, oder `{ "raw": "…" }` bei unbekanntem Format, `null` wenn leer |

## Was abgefangen wird

| Fall | Verhalten |
|---|---|
| Server nicht erreichbar, HTTP-Fehler, Timeout (30 s) | Exit 1 |
| Antwort > 10 MB oder kürzer als `Content-Length` | Exit 3 |
| keine XML (z. B. HTML-Fehlerseite) / falsches Wurzelelement | Exit 3 |
| abgebrochene XML | Exit 3 |
| externe Entities (XXE) | werden nicht aufgelöst, Exit 3 |
| leere XML (keine Gerichte) | Exit 0, `dishes: []`, `range: null` |
| erwartete Felder fehlen in `METADATA` | Warnung (Hinweis auf Formatänderung) |
| unbekannter Ausgabeort | Warnung, Gerichte bleiben erhalten |
