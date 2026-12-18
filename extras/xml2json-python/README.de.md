# Speiseplan XML → JSON (Python)

[English](README.md) | Deutsch

Wandelt die Speiseplan-XML des Studierendenwerks Mainz
(`https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`) in eine
bereinigte JSON-Datei um. Als Webdienst mit Cache gibt es eine PHP-Variante:
[../xml2json-php](../xml2json-php/README.de.md).

- Skript: [speiseplan_xml2json.py](speiseplan_xml2json.py) – nur Python-Standardbibliothek (Python ≥ 3.9), keine Pakete nötig
- Ausgabeorte: [../locations.json](../locations.json) – gemeinsam mit der PHP-Variante, zur Laufzeit nötig (siehe [Ausgabeorte](#ausgabeorte-locationsjson))
- Image: [Dockerfile](Dockerfile) – `python:3-alpine`, läuft als `nobody`
- Test: [test.sh](test.sh) – Download, Ausgabe und Fehlerfälle, in `extras/` ausführen:
  `docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/xml2json-python/test.sh`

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
| `--locations DATEI` | Liste der Ausgabeorte (Standard: Umgebungsvariable `LOCATIONS_FILE`, sonst `../locations.json` relativ zum Skript) |

Exit-Codes: `0` ok, `1` Download-/Lesefehler, `2` falsche Optionen, `3` ungültige XML / unerwartetes Format,
`4` Ausgabeorte-Datei fehlt/ungültig.
Meldungen (Zusammenfassung, Warnungen, Fehler) gehen nach stderr, die JSON nach stdout bzw. in die Datei.

Eine JSON ist immer verfügbar: Die Ausgabedatei wird erst nach erfolgreichem Lauf ersetzt –
bei Fehlern bleibt eine vorhandene Datei unverändert. Gibt es noch keine Datei (oder Ausgabe
auf stdout), wird stattdessen eine JSON mit `"status": "error"` geschrieben (siehe [JSON-Format](#json-format)).

## 2. Docker ohne eigenes Image

Das offizielle Python-Image reicht, der Ordner `extras/` (Skript + `locations.json`) wird
eingebunden. In `extras/` ausführen.

PowerShell (Windows):

```powershell
docker run --rm -v "${PWD}:/work" -w /work python:3-alpine `
  python3 xml2json-python/speiseplan_xml2json.py -o /work/Speiseplan.json
```

Linux/macOS (mit eigener User-ID, damit die Datei dir gehört):

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/work" -w /work python:3-alpine \
  python3 xml2json-python/speiseplan_xml2json.py -o /work/Speiseplan.json
```

## 3. Eigenes Docker-Image

Image bauen (in diesem Ordner; Build-Kontext ist der übergeordnete Ordner `extras/`,
weil das Image auch `locations.json` enthält):

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python -f Dockerfile ..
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

Das Image enthält auch das GeoJSON-Skript von [../geojson-python](../geojson-python/README.de.md)
(`--entrypoint speiseplan_geojson.py`, Quelle: die enthaltene `locations.json`).

### Mit Docker Compose

```yaml
services:
  xml2json-python:
    build:
      context: ..   # extras/ (Skript + locations.json)
      dockerfile: xml2json-python/Dockerfile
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

| Feld | Bedeutung |
|---|---|
| `version` | Version des JSON-Formats |
| `status` | `ok` oder `error` (kein Speiseplan verfügbar) |
| `error` | `null` oder `"menu not available"` (Details nur im Log/stderr) |
| `generated` | Zeitpunkt der Umwandlung (UTC) |
| `source.lastModified` | `Last-Modified` der XML (nur bei Download) |
| `range` | erstes/letztes Datum mit Gerichten, `null` wenn leer (z. B. Semesterferien) |
| `locations` | Ausgabeorte aus [../locations.json](../locations.json) in Anzeigereihenfolge (alle Felder übernommen, siehe [Ausgabeorte](#ausgabeorte-locationsjson)); unbekannte nur mit `id` und `name: null` |
| `dishes[].location` | `VERBRAUCHSORT`; `446b` = Mensa-Blitz |
| `dishes[].counter` | Ausgabetheke (`SPEISE`, Präfix wie `Y_` entfernt) |
| `dishes[].type` | `TYP` (Zahl), z. B. 401 Salatbuffet, 102 Eintopf; Grundlage der Theken-Einteilung der Web-App |
| `dishes[].kitchen` | produzierende Küche (`MENSA`, z. B. „Küche Zentralmensa“, „Mensa FH Bingen“), nicht der Ausgabeort; `null` wenn leer. Wichtig für **Kilopreise**: Salatbuffet (`type` 401) und Eintopf (`type` 102) aus der „Küche Zentralmensa“ haben in `prices` den Preis pro kg (die Web-App zeigt ihn /10 „je 100 g“), der Eintopf aus Bingen ist ein Portionspreis |
| `dishes[].codes` | Zusatzstoffe (Zahlen) und Allergene/Fleischsorten (Kürzel) |
| `dishes[].prices` | `students` / `others` in Euro, `null` = kein Preis angegeben |
| `dishes[].nutrition` | `kj`, `kcal`, `protein_g`, `fat_g`, `carbs_g`, `fibre_g`, oder `{ "raw": "…" }` bei unbekanntem Format, `null` wenn leer |

Welches XML-Attribut zu welchem JSON-Feld wird (und welche nicht übernommen werden, mit Begründung):
[DEVELOPMENT.de.md – XML-Felder: übernommen oder nicht](../../DEVELOPMENT.de.md#xml-felder-übernommen-oder-nicht);
Regeln, die die Web-App zusätzlich anwendet (Salatbuffet, Kilopreise, Theken):
[Abgeleitete Werte](../../DEVELOPMENT.de.md#abgeleitete-werte-regeln-statt-xml-felder).

Fehler-Dokument (`status: error`) – gleiche Struktur, Apps können die Datei also immer lesen:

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

Die PHP-Variante ([../xml2json-php](../xml2json-php)) erzeugt byte-identische Ausgabe
(abgesehen von `generated`/`source`).

### Ausgabeorte (locations.json)

Die Ausgabeorte (Mensen, Café, mobiler Verkauf) werden nur an einer Stelle gepflegt:
[../locations.json](../locations.json), genutzt von beiden Umwandlern (die Web-App in `html/`
braucht sie nicht). Der Inhalt wird unverändert in `locations` jeder erzeugten JSON übernommen –
Nutzer brauchen also nur `Speiseplan.json`.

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

| Feld | Bedeutung |
|---|---|
| `id` | `VERBRAUCHSORT` der XML, immer ein **String** und nicht immer numerisch: `446b` = Mensa-Blitz (Ort `446` mit `TYP` 500–599), `insgruene` = Café insgrüne (nicht in der XML) |
| `name` | Anzeigename |
| `type` | `canteen`, `cafe` oder `mobile` (z. B. für Kartensymbole: [assets/icon.svg](../../assets/icon.svg) / [assets/icon-foodtruck.svg](../../assets/icon-foodtruck.svg)) |
| `menu` | `false` = hat nie Gerichte im Speiseplan (in Speiseplan-Ansichten ausblenden) |
| `description` | Kurzbeschreibung `{ "de", "en" }` |
| `places` | ein oder mehrere Standorte (Mensa-Blitz: einer pro Haltestelle) |
| `places[].name` | `null` bei nur einem Standort, sonst `{ "de", "en" }` |
| `places[].address` | `{ "street", "zip", "city" }` oder `null`; bei Standorten im Freien die nächste Adresse (z. B. Mensa-Blitz-Haltestellen: nächstes Gebäude, Döner-Mobil: Zentralmensa) |
| `places[].coordinates` | WGS84 `{ "lat", "lon" }` (Achtung: GeoJSON nutzt die Reihenfolge `[lon, lat]`) |
| `places[].uniMap` | Eintrag auf der Uni-Karte [maps.uni-mainz.de](https://maps.uni-mainz.de/) (`uuid` des Point of Interest, falls es keinen gibt die des Gebäudes, optional `buildingId`, `buildingNumber`) oder `null`; Mensa-Blitz: `uuid` = Haltestelle (POI „Mensablitz Standort …“, Bereich „Stadtgebiet Mainz“), `buildingId`/`buildingNumber` = nächstes Gebäude (gehört nicht zum POI) |

Quellen (Stand: Dezember 2026):

| Daten | Quelle |
|---|---|
| Namen, Adressen, Beschreibungen, Haltestellen des Mensa-Blitz | Studierendenwerk Mainz: [Öffnungszeiten & Adressen](https://www.studierendenwerk-mainz.de/essentrinken/adressen), [Mensen auf dem Uni-Campus](https://www.studierendenwerk-mainz.de/essentrinken/universitaetscampus) |
| Koordinaten, `uniMap`, Adressen der Mensa-Blitz-Haltestellen (nächstes Gebäude) | Uni-Karte der JGU Mainz: [maps.uni-mainz.de](https://maps.uni-mainz.de/) (API `api/v2/geo-json`, `api/v2/site/<id>/building`, `api/v2/site/<id>/point-of-interest`) |
| Gebäudenummern (z. B. Mensa K3 in Gebäude 3668) | Lagepläne der JGU (Lageplan Campus mit Gebäudenummern): [verwaltung.immobilien.uni-mainz.de/plaene](https://www.verwaltung.immobilien.uni-mainz.de/plaene/) |
| Koordinaten von Mensa K3, Mensa Bingen, Döner-Mobil | selbst ermittelt (nicht auf der Uni-Karte) |
| englische Beschreibungen | eigene Übersetzung |

- Die Umwandler verlangen nur ein JSON-Array aus Objekten mit eindeutiger String-`id` und
  String-`name`; alle anderen Felder werden unverändert übernommen.
- Mensa-Blitz-Haltestelle „HDI-Gebäude“: Die Haltestelle ist nach dem HDI-Gebäude benannt
  (Hegelstraße 61, Gebäude 9135, ca. 100 m entfernt), Adresse und Gebäudenummer sind aber die des
  nächsten Gebäudes Hegelstraße 59 (Gebäude 9133, ca. 25 m). Das Studierendenwerk nennt nur
  „HDI-Gebäude“ ohne Hausnummer.
- Pfad: Option `--locations` (PHP: Umgebungsvariable `LOCATIONS_FILE`), sonst Umgebungsvariable
  `LOCATIONS_FILE`, sonst `../locations.json` neben dem Skript-Ordner. Die Docker-Images enthalten die Datei.

## Was abgefangen wird

| Fall | Verhalten |
|---|---|
| Server nicht erreichbar, HTTP-Fehler, Timeout (30 s) | Exit 1 |
| Antwort > 10 MB oder kürzer als `Content-Length` | Exit 3 |
| keine XML (z. B. HTML-Fehlerseite) / falsches Wurzelelement | Exit 3 |
| abgebrochene XML | Exit 3 |
| externe Entities (XXE) | werden nicht aufgelöst, Exit 3 |
| jeder Fehler oben | vorhandene Ausgabedatei bleibt, sonst JSON mit `status: error` |
| Ausgabeorte-Datei fehlt/ungültig | Exit 4, vorhandene Ausgabedatei bleibt, sonst JSON mit `status: error` und `locations: []` |
| leere XML (keine Gerichte) | Exit 0, `status: ok`, `dishes: []`, `range: null` |
| erwartete Felder fehlen in `METADATA` | Warnung (Hinweis auf Formatänderung) |
| unbekannter Ausgabeort | Warnung, Gerichte bleiben erhalten |
