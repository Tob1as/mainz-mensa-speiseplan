# Ausgabeorte → GeoJSON als Webdienst (PHP)

[English](README.md) | Deutsch

PHP-Variante von [../geojson-python](../geojson-python/README.de.md): eine einzelne Datei
[geojson.php](geojson.php), die `Speiseplan.json` oder `locations.json` (URL oder lokaler Pfad)
liest und die Standorte der Mensen als [GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946)
ausliefert. Gleiches Format und byte-identische Ausgabe wie die Python-Version (abgesehen von
`generated`), siehe [GeoJSON-Format](../geojson-python/README.de.md#geojson-format).

- [geojson.php](geojson.php) – Webdienst und CLI, eigenständig, keine Abhängigkeiten (PHP ≥ 8.1, OpenSSL für https)
- [test.sh](test.sh) – Tests (lokale Datei, URL mit Cache, Fehler, Header/ETag des Webservers), in `extras/` ausführen:
  `docker run --rm -v "$PWD:/work:ro" php:8-apache bash /work/geojson-php/test.sh`

## Konfiguration (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
|---|---|---|
| `GEOJSON_SOURCE` | `https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json` | `Speiseplan.json` oder `locations.json`: `http(s)://`-URL oder lokaler Pfad |
| `GEOJSON_CACHE_TTL` | `2592000` (30 Tage) | Sekunden, wie lange das GeoJSON einer URL-Quelle wiederverwendet wird; `0` = kein Cache |
| `CACHE_DIR` | `<temp>/speiseplan-cache` | Cache-Verzeichnis (gemeinsam mit [../xml2json-php](../xml2json-php/README.de.md), eigene Dateinamen) |

Die Quelle ist bewusst nur per Umgebungsvariable einstellbar, nicht per Query-Parameter
(sonst könnte jeder den Server beliebige URLs abrufen lassen).

## Verhalten

- **Lokale Datei:** wird bei jeder Anfrage gelesen (wenige KB), kein Cache nötig.
- **URL:** das erzeugte GeoJSON wird `GEOJSON_CACHE_TTL` lang wiederverwendet; gleichzeitige Anfragen
  warten auf eine Sperrdatei. Ist die Quelle nicht erreichbar oder ungültig, wird der abgelaufene
  Cache genutzt (`X-Cache: STALE`).
- **Gar keine Daten:** trotzdem HTTP 200 mit einer FeatureCollection ohne Features und
  `"status": "error"`, `"error": "locations not available"` (`X-Cache: ERROR`, `Cache-Control: no-store`).
  Details stehen nur im Log (Container-Log).

## HTTP-Schnittstelle

| Anfrage | Antwort |
|---|---|
| `GET /geojson.php` | GeoJSON kompakt |
| `GET /geojson.php?pretty` | GeoJSON eingerückt |
| `HEAD` | nur Header |
| `OPTIONS` | `204` (CORS) |
| andere Methoden | `405` |

Header: `Content-Type: application/geo+json`, `Access-Control-Allow-Origin: *`,
`Cache-Control: public, max-age=86400` (Browser: 1 Tag, damit Korrekturen schneller ankommen als
über den Server-Cache; `no-cache` bei STALE, `no-store` bei Fehlern), `ETag` (schwach) +
`Last-Modified` → `If-None-Match` wird mit `304` beantwortet, `X-Cache: LOCAL|HIT|MISS|STALE|ERROR`.

## Docker

Das Image von [../xml2json-php](../xml2json-php/README.de.md#docker) enthält `geojson.php` neben
`index.php`, mit `GEOJSON_SOURCE=/var/www/locations.json` (die enthaltene Datei, kein Download):
<http://localhost:8083/geojson.php>.

Eigenständig mit dem offiziellen Image (Port 80), z. B. mit den veröffentlichten Daten:

```bash
docker run --rm -p 8084:80 -v "$PWD/geojson.php:/var/www/html/index.php:ro" php:8-apache
```

Oder mit dem eingebauten PHP-Webserver (nicht für Produktion), Quelle aus lokaler Datei, in `extras/` ausführen:

```bash
docker run --rm -p 8084:8080 -v "$PWD:/app:ro" -w /app -e GEOJSON_SOURCE=/app/locations.json \
  php:8-cli php -S 0.0.0.0:8080 geojson-php/geojson.php
```

## CLI

```bash
php geojson.php                                   # GeoJSON auf stdout
GEOJSON_SOURCE=../locations.json php geojson.php --pretty > locations.geojson
```

Exit-Codes: `0` ok, `1` Download-/Lesefehler, `3` ungültige Eingabe. Bei Fehlern wird zusätzlich
das GeoJSON mit `"status": "error"` ausgegeben.

## Sicherheit

- Quelle nur `http(s)://` oder lokaler Pfad (andere Schemata wie `file://`, `php://` werden
  abgelehnt), nur per Umgebungsvariable einstellbar.
- Download: TLS-Zertifikat wird geprüft, max. 3 Weiterleitungen, 30 s Timeout, max. 10 MB.
- Keine Fehlerdetails in der öffentlichen Antwort, nur im Log.
