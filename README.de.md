# <img src="assets/icon.svg" alt="" width="40" height="40" align="top"> Mainz Mensa Speiseplan

[English](README.md) | Deutsch

Inoffizielle Ansicht der Speisepläne der Mensen des
[Studierendenwerks Mainz](https://www.studierendenwerk-mainz.de/essentrinken/speiseplan2) –
läuft vollständig im Browser.

## Funktionen

* Ansichten: **Tag** (Standard: heute), **Woche**, **alle veröffentlichten Tage**
* Mensen auswählen: Zentralmensa, Mensaria, Mensa Bambus, Mensa ReWi, Mensa K3,
  Mensa Bingen, Mensa-Blitz, Food-Truck, Döner-Mobil
* Filter: vegetarisch / vegan, Gerichte mit bestimmten Allergenen oder Fleisch ausblenden
* Gerichte nach Theken gruppiert wie auf der offiziellen Webseite
* Kennzeichnung für vegan, vegetarisch, Rind, Schwein, Geflügel und Fisch; Allergen-Kürzel mit Erklärung
* Preise für Studierende und Nicht-Studierende, Nährwerte (sofern angegeben)
* Wochenenden und Feiertage in Rheinland-Pfalz werden gekennzeichnet
* Deutsch / Englisch (Browsersprache; alles außer Deutsch wird Englisch)
* Heller / dunkler Modus (Systemeinstellung), für Smartphones geeignet
* Links lassen sich teilen oder als Lesezeichen speichern: Ansicht, Datum und Mensa-Auswahl
  stehen in der Adresse (z. B. `?view=week&m=310,312`); Pfeiltasten ← → wechseln Tag / Woche
* Keine Cookies, kein Tracking: Einstellungen (Sprache, Mensen, Filter) werden nur in deinem Browser gespeichert

Das Studierendenwerk veröffentlicht den Speiseplan meist etwa eine Woche zurück und bis zu
zwei Wochen im Voraus. An Wochenenden, Feiertagen und in der vorlesungsfreien Zeit haben
einige oder alle Mensen kein Angebot.

## Info

Dies ist ein persönliches Projekt. Nutzung gerne :-), aber ohne Support und ohne Gewähr.

> [!NOTE]
> Dieses Projekt wird mit KI-Unterstützung entwickelt, alle Änderungen werden von mir geprüft und getestet.

## Selbst betreiben (Docker)

```bash
docker run -d --name speiseplan -p 8080:8080 ghcr.io/tob1as/mainz-mensa-speiseplan:latest
# http://localhost:8080 öffnen
```

Oder mit [docker-compose.yml](docker-compose.yml) (mit auskommentierten Traefik-Labels):

```bash
docker compose up -d
```

Speiseplan, [Karte](extras/map/README.de.md) und JSON zusammen hinter einem Port:
[extras/all-in-one](extras/all-in-one/README.de.md).

Das Image (NGINX, Port `8080`, ohne root; amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386)
liefert die App aus und holt den Speiseplan vom Studierendenwerk, zwischengespeichert für 1 Stunde.

| Umgebungsvariable | Standard | Beschreibung |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | Quelle des Speiseplans |
| `XML_CACHE_TTL` | `3600` | Sekunden, wie lange ein geladener Speiseplan wiederverwendet wird |
| `MAP_URL` | *(leer)* | Link „Karte“ in der Fußzeile, z. B. zur [Karte](extras/map/README.de.md) (leer = kein Link) |
| `PRIVACY_URL` | *(leer)* | Link „Datenschutz“ zu deiner bestehenden Datenschutzerklärung (leer = kein Link) |
| `IMPRINT_URL` | *(leer)* | Link „Impressum“ zu deinem bestehenden Impressum (leer = kein Link) |
| `COUNTER_GROUPING` | `true` | `false` = Gerichte als einfache Liste statt nach Theken gruppiert (falls die Einteilung nicht mehr zur offiziellen Webseite passt; zum schnellen Testen `?counters=0` bzw. `?counters=1` an die Adresse anhängen) |

Das Image enthält kein Impressum und keine Datenschutzerklärung; die Links zeigen auf deine eigenen Seiten.

## Selbst betreiben (ohne Docker)

Die Dateien in [html/](html/) sind eine statische App für jeden Webserver. Die App lädt den Speiseplan
aus `Speiseplan.xml` neben der `index.html` (gleicher Server; der Server des Studierendenwerks erlaubt
kein Laden von anderen Webseiten). Diese Datei auf eine der folgenden Arten bereitstellen:

- **Reverse Proxy** für `/Speiseplan.xml` auf
  `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`
  (NGINX-Beispiel mit Cache: [nginx/default.conf.template](nginx/default.conf.template)).
- **Regelmäßiger Download** (z. B. cron, stündlich oder täglich):
  ```bash
  curl -fsSLR -o /var/www/speiseplan/Speiseplan.xml.tmp https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml \
    && mv /var/www/speiseplan/Speiseplan.xml.tmp /var/www/speiseplan/Speiseplan.xml
  ```
- **Statischer Build** wie bei GitHub / GitLab Pages: `bash ci/build-pages.sh` → `public/`,
  siehe [DEVELOPMENT.de.md](DEVELOPMENT.de.md).

Optionale Links (Karte, Impressum, Datenschutz) stehen in [html/env.js](html/env.js).

## Speiseplan als JSON

Wird die App als statische Seite betrieben (Pages), stellt die Seite neben der App auch die
Daten bereit, aktualisiert bei jeder Veröffentlichung (täglich):

| Datei | Inhalt |
|---|---|
| `<Seite>/Speiseplan.xml` | Kopie der Speiseplan-XML des Studierendenwerks |
| `<Seite>/Speiseplan.json` | derselbe Speiseplan als bereinigtes JSON, inklusive der Ausgabeorte |
| `<Seite>/locations.geojson` | Standorte der Mensen als GeoJSON, z. B. für Karten |

Du brauchst die Speiseplandaten als JSON für ein eigenes Projekt? Siehe die Extras:
[extras/xml2json-python](extras/xml2json-python/README.de.md) (Skript) und
[extras/xml2json-php](extras/xml2json-php/README.de.md) (Webdienst).
Die Standorte der Mensen für Karten gibt es auch als GeoJSON:
[extras/geojson-python](extras/geojson-python/README.de.md) (Skript) und
[extras/geojson-php](extras/geojson-php/README.de.md) (Webdienst).

## Entwicklung

Projektaufbau, lokale Entwicklung, Docker-Image, GitHub / GitLab Pages und CI-Einrichtung:
[DEVELOPMENT.de.md](DEVELOPMENT.de.md).

## Haftungsausschluss

Dieses Projekt steht in keiner Verbindung zum Studierendenwerk Mainz. Alle Angaben ohne
Gewähr – bitte den offiziellen Speiseplan und die Kennzeichnung an der Ausgabe beachten.

## Lizenz

[Apache License 2.0](LICENSE). Die Speiseplandaten gehören dem Studierendenwerk Mainz
und sind nicht Teil dieses Repositorys.
