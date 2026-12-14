# Ausgabeorte → GeoJSON (Python)

[English](README.md) | Deutsch

Erzeugt eine [GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946)-Datei mit den Standorten
der Mensen des Studierendenwerks Mainz (Koordinaten, Adresse, Beschreibung), z. B. für Karten mit
Leaflet, OpenLayers, MapLibre oder QGIS. Als Webdienst gibt es eine PHP-Variante:
[../geojson-php](../geojson-php/README.de.md).

- Skript: [speiseplan_geojson.py](speiseplan_geojson.py) – eigenständig, nur Python-Standardbibliothek (Python ≥ 3.9)
- Test: [test.sh](test.sh), in `extras/` ausführen:
  `docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/geojson-python/test.sh`

Eingabe ist die `Speiseplan.json` der [JSON-Umwandler](../xml2json-python/README.de.md)
(Objekt mit `locations`) **oder** direkt eine [locations.json](../locations.json) (Array) –
als Datei oder URL; das Format wird automatisch erkannt. Standardquelle ist die veröffentlichte
`Speiseplan.json`: <https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json>.
Dort liegt auch die fertige Datei: [locations.geojson](https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson).

## Aufruf

```bash
# aus der veröffentlichten Speiseplan.json, eingerückt auf stdout
python3 speiseplan_geojson.py --pretty

# aus einer lokalen locations.json in eine Datei
python3 speiseplan_geojson.py -i ../locations.json -o locations.geojson

# aus einer anderen Speiseplan.json (z. B. GitLab Pages oder der PHP-Webdienst)
python3 speiseplan_geojson.py -i https://example.com/Speiseplan.json -o locations.geojson
```

| Option | Bedeutung |
|---|---|
| `-i`, `--input DATEI\|URL` | `Speiseplan.json` oder `locations.json` (Standard: Umgebungsvariable `GEOJSON_SOURCE`, sonst die veröffentlichte `Speiseplan.json`) |
| `-o`, `--output DATEI` | Ausgabedatei (Standard: stdout) |
| `--pretty` | eingerückte JSON (sonst kompakt) |
| `--source-url URL` | Wert für `source` (Standard: die Eingabe, wenn sie eine URL ist, sonst `null`) |
| `--max-age SEKUNDEN` | nur bei URL als Eingabe: eine vorhandene Ausgabedatei, die jünger ist, bleibt (Standard `2592000` = 30 Tage, `0` = immer neu erzeugen) |

Exit-Codes: `0` ok (oder noch aktuell), `1` Download-/Lesefehler, `2` falsche Optionen, `3` ungültige Eingabe.
Meldungen gehen nach stderr. Bei Fehlern bleibt eine vorhandene Ausgabedatei unverändert; gibt es
keine (oder Ausgabe auf stdout), wird eine FeatureCollection ohne Features mit `"status": "error"` geschrieben.

## Docker

Ohne eigenes Image (in `extras/`):

```bash
docker run --rm -v "$PWD:/work" -w /work python:3-alpine \
  python3 geojson-python/speiseplan_geojson.py -i locations.json -o /work/locations.geojson
```

Das Image von [../xml2json-python](../xml2json-python/README.de.md#3-eigenes-docker-image) enthält
das Skript ebenfalls, mit `GEOJSON_SOURCE` auf die enthaltene `locations.json` (kein Download).
Nur der Einstiegspunkt muss ersetzt werden:

```bash
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD/out:/data" --entrypoint speiseplan_geojson.py \
  ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python -o /data/locations.geojson
```

## GeoJSON-Format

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

- **Ein Point-Feature pro Standort** (`places[]` eines Ausgabeorts): der Mensa-Blitz hat eines pro
  Haltestelle, alle anderen Orte eines.
- `geometry.coordinates`: `[lon, lat]` (Reihenfolge von GeoJSON!), WGS84.
- Feature-`id`: bei einem Standort die Orts-id (`"310"`), sonst Orts-id + Nummer des Standorts
  (`"446b-1"` … `"446b-5"`). `properties.id` ist immer die Orts-id (wie in `locations` und
  `dishes[].location` der `Speiseplan.json`).
- `properties`: alle Felder des Ortes außer `places` (`id`, `name`, `type`, `menu`,
  `description`, …), danach die Felder des Standorts: sein `name` als `place` (`null` bei nur einem
  Standort), `address`, `uniMap` und eventuelle weitere Felder. Felder des Standorts gehen bei
  gleichem Namen vor, außer `id`. Feldbeschreibung: [locations.json](../xml2json-python/README.de.md#ausgabeorte-locationsjson).
- Weitere Felder in `locations.json` (z. B. Öffnungszeiten) werden ohne Codeänderung übernommen.
- `status` / `error` / `generated` / `source` sind zusätzliche Felder (laut RFC 7946 erlaubt):
  `status` `ok` oder `error`, `error` `null` oder `"locations not available"`, `source` die URL der Eingabe.
- Orte ohne `places` (z. B. unbekannte Orte in `Speiseplan.json`) ergeben kein Feature;
  ungültige Standorte werden mit Warnung übersprungen.

Die PHP-Variante ([../geojson-php](../geojson-php/README.de.md)) erzeugt byte-identische Ausgabe
(abgesehen von `generated`).

### Beispiel: Leaflet

```js
const res = await fetch("https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson");
L.geoJSON(await res.json(), {
  onEachFeature: (f, layer) => {
    const p = f.properties;
    layer.bindPopup(p.place ? `${p.name} – ${p.place.de}` : p.name);
  },
}).addTo(map);
```

Für eigene Marker je `type` (z. B. [assets/icon.svg](../../assets/icon.svg) für Mensen,
[assets/icon-foodtruck.svg](../../assets/icon-foodtruck.svg) für `mobile`) `pointToLayer` nutzen.
