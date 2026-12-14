# Speiseplan XML → JSON als Webdienst (PHP)

[English](README.md) | Deutsch

PHP-Variante von [../xml2json-python](../xml2json-python/README.de.md): eine einzelne Datei
[index.php](index.php), die die Speiseplan-XML des Studierendenwerks Mainz lädt,
zwischenspeichert und als JSON ausliefert. Gleiches JSON-Format (`version: 1`) und
gleiche Bereinigung wie die Python-Version (geprüft: identische Ausgabe für dieselbe XML).

- [index.php](index.php) – Webdienst und CLI, keine Abhängigkeiten (PHP ≥ 8.1, SimpleXML, OpenSSL)
- [../locations.json](../locations.json) – Ausgabeorte, gemeinsam mit der Python-Version, zur Laufzeit nötig
  (Format: [Ausgabeorte](../xml2json-python/README.de.md#ausgabeorte-locationsjson))
- [Dockerfile](Dockerfile) – offizielles Image `php:8-apache`, Port 8080, läuft als `www-data`
- [docker-compose.yml](docker-compose.yml) – Beispiel (Port 8083)
- [test-cli.sh](test-cli.sh) – Tests (Download, Cache, Fehlerfälle, XXE), in `extras/` ausführen:
  `docker run --rm -v "$PWD:/work:ro" php:8-apache bash /work/xml2json-php/test-cli.sh`

## Konfiguration (Umgebungsvariablen)

| Variable | Standard | Bedeutung |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | Quelle (nur `http://`/`https://`) |
| `XML_CACHE_TTL` | `900` | Sekunden, wie lange die heruntergeladene XML wiederverwendet wird; `0` = kein Cache |
| `JSON_CACHE_TTL` | `900` | Sekunden, wie lange das erzeugte JSON wiederverwendet wird; `0` = kein Cache |
| `CACHE_DIR` | `<temp>/speiseplan-cache` (Image: `/tmp/speiseplan-cache`) | Cache-Verzeichnis |
| `LOCATIONS_FILE` | `../locations.json` relativ zu `index.php` (Image: `/var/www/locations.json`) | Liste der Ausgabeorte; fehlt/ungültig → JSON mit `status: error` und `locations: []` |

Ungültige TTL-Werte (keine ganze Zahl ≥ 0) → Standardwert + Warnung im Log.
Die URL ist bewusst nur per Umgebungsvariable einstellbar, nicht per Query-Parameter
(sonst könnte jeder den Server beliebige URLs abrufen lassen).

## Ablauf und Cache

1. **JSON-Cache** gültig → ausliefern (`X-Cache: HIT`).
2. Sonst **XML-Cache** gültig → daraus JSON erzeugen (`X-Cache: XML-HIT`).
3. Sonst **Download**. Liegt eine alte XML im Cache, wird mit `If-Modified-Since`
   gefragt; bei `304 Not Modified` wird die alte XML weiterverwendet (`X-Cache: MISS`).
4. Neue XML wird erst geprüft/umgewandelt und danach gespeichert – eine kaputte
   Antwort überschreibt nie den Cache.
5. **Upstream nicht erreichbar / ungültige XML:** abgelaufene XML aus dem Cache, sonst
   abgelaufenes JSON (`X-Cache: STALE`, Hinweis in `warnings`). Ohne Cache: trotzdem
   HTTP 200 mit JSON `"status": "error"`, `"error": "menu not available"`, den
   Ausgabeorten und `"dishes": []` (`X-Cache: ERROR`, identisch zur Python-Variante, siehe
   [JSON-Format](../xml2json-python/README.de.md#json-format)). Details stehen nur im
   Log (Container-Log).

Gleichzeitige Anfragen bei abgelaufenem Cache warten auf eine Sperrdatei, sodass nur
eine Anfrage das Studierendenwerk abruft. Pro URL gibt es eigene Cache-Dateien.
Änderungen an `locations.json` sind spätestens nach `JSON_CACHE_TTL` sichtbar.

Typische Einstellungen:

| Ziel | `XML_CACHE_TTL` | `JSON_CACHE_TTL` |
|---|---|---|
| Standard | `900` | `900` |
| XML selten laden, z. B. stündlich | `3600` | `900` |
| immer live (nur zum Testen) | `0` | `0` |

Bei `0` für beide gibt es auch keinen Fallback bei Ausfall des Upstreams.

## HTTP-Schnittstelle

| Anfrage | Antwort |
|---|---|
| `GET /` | JSON kompakt |
| `GET /?pretty` | JSON eingerückt |
| `HEAD /` | nur Header |
| `OPTIONS /` | `204` (CORS) |
| andere Methoden | `405` |

Header: `Content-Type: application/json; charset=utf-8`, `Access-Control-Allow-Origin: *`
(öffentliche Daten, nutzbar von beliebigen Web-Apps), `Cache-Control: public, max-age=<Rest-TTL>`
bzw. `no-cache` (TTL 0 / STALE) bzw. `no-store` (Fehler), `X-Cache: HIT|XML-HIT|MISS|STALE|ERROR`.
Das JSON kommt immer mit HTTP 200; `status` (`ok` / `error`) prüfen.

## Docker

Image bauen und starten (in diesem Ordner; Build-Kontext ist der übergeordnete Ordner
`extras/`, weil das Image auch `locations.json` enthält):

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php -f Dockerfile ..
docker run -d --name speiseplan-json -p 8083:8080 \
  -e XML_CACHE_TTL=3600 -e JSON_CACHE_TTL=900 \
  ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php
```

PowerShell (Windows):

```powershell
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php -f Dockerfile ..
docker run -d --name speiseplan-json -p 8083:8080 `
  -e XML_CACHE_TTL=3600 -e JSON_CACHE_TTL=900 `
  ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php
```

Aufruf: <http://localhost:8083/> bzw. <http://localhost:8083/?pretty>

Das Image liefert auch die Standorte der Mensen als GeoJSON aus: <http://localhost:8083/geojson.php>
(siehe [../geojson-php](../geojson-php/README.de.md), Quelle: die enthaltene `locations.json`).

Oder mit Compose: `docker compose up -d --build`

Cache über Neustarts behalten: Verzeichnis nach `/tmp/speiseplan-cache` mounten (muss für
UID 33 = `www-data` beschreibbar sein), siehe auskommentiertes `volumes` in
[docker-compose.yml](docker-compose.yml).

### Ohne eigenes Image

Für schnelle Tests reicht der eingebaute PHP-Webserver (nicht für Produktion), in `extras/` ausführen:

```bash
docker run --rm -p 8083:8080 -v "$PWD:/app:ro" -w /app php:8-cli php -S 0.0.0.0:8080 xml2json-php/index.php
```

Oder das offizielle Apache-Image mit eingebundenen Dateien (Port 80), in `extras/` ausführen:

```bash
docker run --rm -p 8083:80 -v "$PWD/xml2json-php/index.php:/var/www/html/index.php:ro" \
  -v "$PWD/locations.json:/var/www/locations.json:ro" php:8-apache
```

## CLI

```bash
php index.php            # JSON auf stdout (nutzt denselben Cache)
php index.php --pretty
XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php > Speiseplan.json
```

Exit-Codes: `0` ok, `1` Download-/Konfigurationsfehler, `3` ungültige XML, `4` Ausgabeorte-Datei fehlt/ungültig.
Bei Fehlern wird zusätzlich das JSON mit `"status": "error"` ausgegeben.

## Sicherheit

- XML: keine Entity-Ersetzung (`LIBXML_NOENT` nicht gesetzt), externe Entities werden
  nicht geladen, `LIBXML_NONET` verbietet Netzwerkzugriffe des Parsers; XXE-Versuche
  enden als „invalid XML“.
- Download: nur `http(s)`, TLS-Zertifikat wird geprüft, max. 3 Weiterleitungen,
  30 s Timeout, max. 10 MB, unvollständige Downloads (Content-Length) werden erkannt.
- Antworten enthalten keine internen Fehlerdetails (nur im Log).
- Image: `php.ini-production` (kein `X-Powered-By`, keine Fehlerausgabe), Apache ohne
  Versionsangabe, läuft als `www-data` auf Port 8080.

## JSON-Format

Siehe [../xml2json-python/README.de.md](../xml2json-python/README.de.md#json-format).
