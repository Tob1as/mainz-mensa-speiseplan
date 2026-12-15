# Karte der Mensen

[English](README.md) | Deutsch

Karte der Mensen des Studierendenwerks Mainz mit [Leaflet](https://leafletjs.com/) und
[OpenStreetMap](https://www.openstreetmap.org/). Die Standorte kommen aus dem GeoJSON des
Projekts (`locations.geojson`, erzeugt aus [../locations.json](../locations.json)).

Funktionen:

- Marker je Standort (Mensa/Café oder mobiler Verkauf), Popup mit Beschreibung, Adresse
  und Link zum Speiseplan (Mensa vorausgewählt), Legende
- Suche: eigene Standorte schon beim Tippen, Adressen über
  [Nominatim](https://nominatim.org/) nach Enter (max. 1 Anfrage pro Sekunde, keine
  Autovervollständigung, wie in der
  [Nutzungsrichtlinie](https://operations.osmfoundation.org/policies/nominatim/) gefordert)
- aktueller Standort (nur über `https://` oder `http://localhost`), Vollbild,
  Position in der Adresszeile (`#map=<zoom>/<lat>/<lng>`), Maßstab, Mausposition
- Links unten rechts: Speiseplan, Quellcode, Datenschutz und Impressum (falls eingestellt; dann
  zeigt der Speiseplan-Link nur sein Icon)
- Deutsch / Englisch (Browsersprache oder `?lang=de|en`)

## Dateien

| Datei | Inhalt |
|---|---|
| [html/index.html](html/index.html) | Seite; lädt Leaflet von unpkg.com (SRI) |
| [html/map.js](html/map.js) | die Karte (Texte, Marker, Suche, Standort, …) |
| [html/map.css](html/map.css) | Styles |
| [html/config.js](html/config.js) | **Einstellungen** mit Standardwerten (GitHub Pages des Projekts) und die Links unten rechts |
| [html/env.js](html/env.js) | Überschreibungen je Bereitstellung, im Repository leer (siehe unten) |
| [nginx/](nginx/) | NGINX-Vorlagen: Server, `/env.js`, Sicherheits-Header (CSP) |
| [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml) | Docker-Image (NGINX, Port 8080, ohne Root) |

## Einstellungen

Alle Einstellungen stehen in [html/config.js](html/config.js). Einige davon kann die
Bereitstellung in `env.js` überschreiben, ohne Code zu ändern:

- **Repository / `index.html` direkt öffnen:** `env.js` ist leer → Standardwerte
  (GitHub Pages des Projekts).
- **Docker:** NGINX erzeugt `/env.js` und die Content Security Policy aus den
  Umgebungsvariablen unten.
- **GitHub/GitLab Pages:** [ci/build-pages.sh](../../ci/build-pages.sh) kopiert die Karte nach
  `/map/` (außer bei `PAGES_MAP_ENABLE=false`) und schreibt `env.js` mit relativen URLs
  (`../locations.geojson`, `../`, Impressum/Datenschutz), damit jede Pages-Bereitstellung ihre
  eigenen Daten nutzt. Der Quellcode-Link folgt `SOURCE_URL`/`SOURCE_ICON` wie bei der Speiseplan-App.

Die Variablennamen sind dieselben wie in den anderen Images und im Pages-Build.

| Umgebungsvariable (Docker) | Schlüssel in `env.js` | Standard | Beschreibung |
|---|---|---|---|
| `GEOJSON_URL` | `geojsonUrl` | `https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson` | GeoJSON der Standorte (absolute URLs werden auch in der CSP erlaubt; relativ = gleicher Server) |
| `SPEISEPLAN_URL` | `speiseplanUrl` | `https://tob1as.github.io/mainz-mensa-speiseplan/` | Speiseplan-Web-App (Popups, Link unten rechts) |
| `SOURCE_URL` | `sourceUrl` | `https://github.com/Tob1as/mainz-mensa-speiseplan` | Quellcode-Link; bitte den Standard beibehalten, um das Projekt zu unterstützen |
| `SOURCE_ICON` | `sourceIcon` | `github` | Icon dieses Links: `github` oder `gitlab`; bitte den Standard beibehalten |
| `GEOCODER_URL` | `geocoderUrl` | `https://nominatim.openstreetmap.org/search` | Adresssuche (Nominatim-API); leer = nur eigene Standorte durchsuchen |
| `IMPRINT_URL` | `imprintUrl` | leer | Impressum-Link; leer = kein Link |
| `PRIVACY_URL` | `privacyUrl` | leer | Datenschutz-Link; leer = kein Link |

Werte dürfen keine Anführungszeichen enthalten. Weitere Einstellungen (Kachel-Server,
Startansicht, Suchgebiet, Links) werden direkt in `config.js` geändert; ein anderer
Kachel-Server muss zusätzlich bei `img-src` in
[nginx/security-headers.conf.template](nginx/security-headers.conf.template) eingetragen werden.

## Docker

Build-Kontext ist `extras/` (wie bei den anderen Extras):

```sh
cd extras
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:map -f map/Dockerfile .
docker run -d --name mainz-mensa-map -p 8084:8080 ghcr.io/tob1as/mainz-mensa-speiseplan:map
# oder: cd extras/map && docker compose up -d --build
```

→ <http://localhost:8084/>. Das Image wird nicht per CI veröffentlicht (selbst bauen).

Beispiel mit eigenem GeoJSON (z. B. `geojson.php` des [xml2json-php](../xml2json-php/README.de.md)-Images):

```sh
docker run -d -p 8084:8080 -e GEOJSON_URL="https://json.example.com/geojson.php" \
  ghcr.io/tob1as/mainz-mensa-speiseplan:map
```

## Ohne Docker

[html/index.html](html/index.html) im Browser öffnen (oder den Ordner `html/` mit einem
beliebigen Webserver ausliefern). Dann gelten die Standardwerte. „Mein Standort“ braucht
`https://` oder `localhost`; über `file://` werden die OpenStreetMap-Kacheln ggf. gesperrt
(kein Referer).

## Leaflet selbst ausliefern

Standardmäßig wird Leaflet 1.9.4 von unpkg.com geladen (mit SRI-Prüfsummen), damit das
Repository keinen Fremdcode enthält. Um Leaflet selbst auszuliefern (kein Abruf bei
unpkg.com, z. B. aus Datenschutzgründen):

1. Leaflet nach `html/vendor/leaflet/` herunterladen (von git ignoriert):

   ```sh
   cd extras/map/html
   curl -fsSLo /tmp/leaflet.tgz https://registry.npmjs.org/leaflet/-/leaflet-1.9.4.tgz
   tar -xzf /tmp/leaflet.tgz -C /tmp
   mkdir -p vendor && cp -R /tmp/package/dist vendor/leaflet && cp /tmp/package/LICENSE vendor/leaflet/
   # optionale Prüfung, muss zu den integrity-Werten in index.html passen:
   openssl dgst -sha256 -binary vendor/leaflet/leaflet.js | openssl base64 -A
   ```

2. In [html/index.html](html/index.html) statt der beiden unpkg.com-Zeilen die
   auskommentierten `vendor/leaflet/…`-Zeilen verwenden.
3. Docker: `https://unpkg.com` aus der CSP in
   [nginx/security-headers.conf.template](nginx/security-headers.conf.template) entfernen
   (das Image enthält `vendor/` automatisch).
4. Pages: Der Build entfernt `vendor/` (die Karte nutzt dort immer unpkg.com); für ein selbst
   ausgeliefertes Leaflet auf Pages müsste der Download in [ci/build-pages.sh](../../ci/build-pages.sh)
   ergänzt und das CSP-Meta-Tag angepasst werden.

## Icons

Die Marker-Icons sind Kopien von [assets/icon.svg](../../assets/icon.svg) und
[assets/icon-foodtruck.svg](../../assets/icon-foodtruck.svg), direkt in
[html/map.js](html/map.js) (`ICONS`) eingebettet, damit die Karte keine zusätzlichen Dateien
braucht und der Build in `extras/` laufen kann. Ändern sich die Icons
([assets/make-icons.sh](../../assets/make-icons.sh)), den neuen SVG-Code dort einfügen
(das Favicon in `index.html` ist das URL-kodierte `icon.svg`).

## Datenschutz

Der Browser eines Besuchers ruft auf (IP-Adresse, Referer):

| Dienst | Wann |
|---|---|
| unpkg.com | immer (Leaflet), außer bei selbst ausgeliefertem Leaflet |
| tile.openstreetmap.org (OpenStreetMap Foundation) | immer (Kartenkacheln) |
| GeoJSON-Server (Standard: GitHub Pages) | immer (Standorte) |
| nominatim.openstreetmap.org | nur bei einer Adresssuche (Enter) |

Der Standort („Mein Standort“) wird nur im Browser verwendet und nirgendwohin gesendet.
