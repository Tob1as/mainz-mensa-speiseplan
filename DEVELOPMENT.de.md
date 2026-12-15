# Entwicklung

[English](DEVELOPMENT.md) | Deutsch

Entwicklerdokumentation zum Mainz Mensa Speiseplan. Für Benutzer siehe [README.de.md](README.de.md).

Die App besteht aus reinem HTML + CSS + JavaScript (kein Framework, kein Build-Schritt) und
wird von NGINX (Docker) oder als statische Seite (GitHub / GitLab Pages) ausgeliefert.

## Funktionsweise

Das Studierendenwerk veröffentlicht den Speiseplan als XML:
`https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml`
(meist etwa eine Woche zurück und bis zu zwei Wochen voraus).

Dieser Server sendet keine CORS-Header, daher kann ein Browser die XML nicht von einer
anderen Domain laden. Die App lädt `Speiseplan.xml` deshalb immer **vom eigenen Ursprung**
(relative URL). Wie die Datei dorthin kommt, hängt vom Hosting ab:

| Hosting | `Speiseplan.xml` kommt von |
|---|---|
| Docker / eigener Server (dieses Repo) | NGINX-Reverse-Proxy mit Cache (Standard 1 Stunde) |
| GitHub Pages | zeitgesteuerter Workflow, der die XML lädt und neben der App veröffentlicht |
| GitLab Pages | gleiches Build-Skript, zeitgesteuerte Pipeline |

## Lokale Entwicklung

Die App braucht `Speiseplan.xml` vom gleichen Ursprung, daher funktioniert das direkte
Öffnen von `html/index.html` als Datei nicht. Möglichkeiten:

```bash
# Docker (NGINX + XML-Proxy), nach Änderungen neu bauen
docker compose up -d --build        # http://localhost:8080

# statischer Build wie auf Pages (benötigt bash, curl, optional python3) + beliebiger Webserver
bash ci/build-pages.sh              # -> public/ inkl. aktueller Speiseplan.xml
python3 -m http.server -d public 8000
```

Aufbau von [html/app.js](html/app.js): Konfiguration (`XML_PATH`, `LOCATIONS`, `CODES`),
i18n-Tabelle, Hilfsfunktionen (Datum, Feiertage RLP), XML-Parsing (`parseXml`), Zustand + URL,
Darstellung, Init. Alle Daten aus der XML werden per `textContent` eingefügt (kein `innerHTML`).

### Sprache hinzufügen

1. Code in `LANGUAGES` in [html/app.js](html/app.js) ergänzen (Reihenfolge = Auswahlliste).
2. Block in der `i18n`-Tabelle in `html/app.js` mit **allen** Schlüsseln von `en` ergänzen.
3. Ebenso in [legal/legal.js](legal/legal.js) (Impressum / Datenschutz).
4. Allergen-Texte: die Sprache in jedem Eintrag von `CODES` in `html/app.js` ergänzen.

Reihenfolge der Sprachwahl: `?lang=` > gespeicherte Wahl (`localStorage`, nur bei aktiver
Auswahl geschrieben) > Browsersprache > Englisch.

## Docker-Image

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:latest \
  --build-arg VERSION=dev \
  --build-arg VCS_REF="$(git rev-parse --short HEAD)" \
  --build-arg BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" .
```

Das Image basiert auf `nginxinc/nginx-unprivileged:alpine` (Port `8080`, ohne root).
Die NGINX-Konfiguration ist ein Template ([nginx/default.conf.template](nginx/default.conf.template)),
die Umgebungsvariablen werden beim Containerstart eingesetzt (`envsubst`).
Fertige Multi-Arch-Images (amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386) baut
[.github/workflows/build_docker_images.yaml](.github/workflows/build_docker_images.yaml):
`ghcr.io/tob1as/mainz-mensa-speiseplan:latest` (und `:<commit>`).

**Aktualisierung des Basis-Images:** Das Image wird nur automatisch neu gebaut, wenn sich die
Image-Dateien ändern (GitHub und GitLab). Um ein neues Basis-Image zu übernehmen (z. B.
Sicherheitskorrekturen in `nginxinc/nginx-unprivileged:alpine`), den Build manuell starten –
er holt immer das aktuelle Basis-Image:

* GitHub: *Actions → docker images build → Run workflow*
* GitLab: *Build → Pipelines → Run pipeline* auf dem Default-Branch (Job `docker`; der Job
  `pages` läuft mit, das ist harmlos)

Ein Neubau ohne Code-Änderung überschreibt `:latest` und `:<commit>`. Laufende Container
müssen neu gezogen werden, z. B. `docker compose pull && docker compose up -d`.

| Umgebungsvariable | Standard | Beschreibung |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | Quell-XML |
| `XML_CACHE_TTL` | `3600` | Sekunden, wie lange NGINX eine geladene XML wiederverwendet (gleicher Name wie in `extras/xml2json-php`) |
| `MAP_URL` | *(leer)* | Link „Karte“ in der Fußzeile (leer = kein Link) |
| `SOURCE_URL` | `https://github.com/Tob1as/mainz-mensa-speiseplan` | Link „Quellcode“ (leer = kein Link); bitte den Standard beibehalten, um das Projekt zu unterstützen |
| `SOURCE_ICON` | `github` | Icon dieses Links: `github` oder `gitlab`; bitte den Standard beibehalten |
| `PRIVACY_URL` | *(leer)* | Link „Datenschutz“ auf eine bestehende Seite (leer = kein Link) |
| `IMPRINT_URL` | *(leer)* | Link „Impressum“ auf eine bestehende Seite (leer = kein Link) |

Die Fußzeilen-Links kommen über `/env.js` in die App: NGINX erzeugt sie aus den Umgebungsvariablen
(ersetzt die leere [html/env.js](html/env.js); gleiches Muster wie bei der Karte, Pages schreibt dieselbe
Datei). Werte dürfen keine Anführungszeichen enthalten; `app.js` übernimmt nur http(s)-URLs (absolut
oder relativ zur App).

Hinweise:

* Der Proxy leitet keine Client-Header (Cookies, User-Agent, …) an den Upstream weiter.
* Ist der Upstream nicht erreichbar, wird die zuletzt zwischengespeicherte XML ausgeliefert (Cache in `/tmp`, geht bei Neustart verloren).
* Der Response-Header `X-Cache-Status` zeigt `MISS` / `HIT` / `STALE` / … für `/Speiseplan.xml`.
* Sicherheits-Header / CSP: [nginx/security-headers.conf](nginx/security-headers.conf)
  (nur gleicher Ursprung; für Pages zusätzlich als `<meta>` in `html/index.html`).

## GitHub Pages

Workflow: [.github/workflows/deploy_pages.yml](.github/workflows/deploy_pages.yml),
Build-Skript: [ci/build-pages.sh](ci/build-pages.sh) (gemeinsam mit GitLab Pages).

Einrichtung:

1. *Settings → Pages → Build and deployment → Source:* **GitHub Actions**
2. Optional: Repository-Variablen (*Settings → Secrets and variables → Actions → Variables*):

   | Variable | Beschreibung |
   |---|---|
   | `IMPRINT_URL` | Footer-Link „Impressum“; `imprint.html` veröffentlicht [legal/imprint.html](legal/imprint.html) (benötigt mindestens ein `IMPRINT_*`-Feld), oder eine externe URL |
   | `PRIVACY_URL` | Footer-Link „Datenschutz“; `privacy.html` veröffentlicht [legal/privacy.html](legal/privacy.html), oder eine externe URL |
   | `IMPRINT_NAME`, `IMPRINT_STREET`, `IMPRINT_ZIP`, `IMPRINT_CITY`, `IMPRINT_COUNTRY`, `IMPRINT_EMAIL`, `IMPRINT_PHONE`, `IMPRINT_RESPONSIBLE` | Kontaktfelder des Impressums (leere Felder werden ausgeblendet) |
   | `SPEISEPLAN_XML_URL` | andere Quell-XML (Standard: Studierendenwerk Mainz) |
   | `PAGES_MAP_ENABLE` | `false` = Karte nicht unter `/map/` veröffentlichen (Standard: `true`) |

3. Den Workflow einmal manuell starten (*Actions → GitHub Pages → Run workflow*).

Verhalten:

* Push auf `main`/`master` (Seitendateien) und manuelle Läufe veröffentlichen immer.
* Zeitgesteuerter Lauf: einmal täglich um 08:30 Uhr Europe/Berlin (Winter- und Sommerzeit).
  GitHub-Cron kennt nur UTC, daher hat der Workflow zwei Einträge (07:30 und 06:30 UTC),
  und ein kleiner Job lässt nur den zur aktuellen Zeitverschiebung passenden veröffentlichen.
  Veröffentlicht wird nur, wenn sich die XML von der veröffentlichten Kopie unterscheidet.
* Ist die Quell-XML nicht erreichbar, wird die aktuell veröffentlichte Kopie wiederverwendet;
  ohne gültige XML schlägt der Lauf fehl und die letzte Veröffentlichung bleibt online.
* GitHub deaktiviert zeitgesteuerte Workflows nach 60 Tagen ohne Aktivität im Repository
  (im Actions-Tab wieder aktivieren).
* Auf Pages ist „Datenstand“ im Footer der Zeitpunkt der Veröffentlichung.
* Neben `Speiseplan.xml` enthält die Seite `Speiseplan.json` und `locations.geojson`
  (aus `extras/locations.json`; dessen `source` ist `PAGES_URL/Speiseplan.json`, von den
  Workflows aus der Pages-URL gesetzt).
* Die Karte ([extras/map](extras/map/README.de.md)) wird unter `/map/` veröffentlicht und nutzt
  `locations.geojson` und den Speiseplan derselben Bereitstellung (relative URLs); abschaltbar mit
  `PAGES_MAP_ENABLE=false`. Mit Karte verlinken alle Seiten auf sie und der Datenschutzhinweis
  enthält einen Abschnitt zur Karte; ohne Karte entfällt beides.
* Alle Seiten (Speiseplan, Karte, Datenschutz, Impressum) zeigen dieselben Links in derselben
  Reihenfolge (Speiseplan, Karte, Quellcode, Datenschutz, Impressum; auf Speiseplan und Karte ohne
  Link auf sich selbst), damit man von jeder Seite zu jeder Seite kommt.

Lokaler Build (benötigt bash, curl, optional python3): `bash ci/build-pages.sh` → `public/`.

## GitLab Pages

Pipeline: [.gitlab-ci.yml](.gitlab-ci.yml) (Job `pages`, Image `python:3-alpine`),
gleiches Build-Skript wie bei GitHub Pages. Der Link „Quellcode“ zeigt auf das
GitLab-Projekt (`CI_PROJECT_URL`) und mit dem GitLab-Logo.

Einrichtung:

1. *Build → Pipeline schedules → New schedule*: `30 8 * * *` (täglich 08:30),
   Zeitzone Europe/Berlin, Ziel-Branch = Default-Branch.
2. Optional: CI/CD-Variablen (*Settings → CI/CD → Variables*), wie bei GitHub
   (`IMPRINT_*`, `PRIVACY_URL`, `SPEISEPLAN_XML_URL`, `PAGES_MAP_ENABLE`), zusätzlich:

   | Variable | Standard | Beschreibung |
   |---|---|---|
   | `HOSTING_PROVIDER` | `GitLab Pages (<GitLab-Host>)` | auf der Datenschutzseite genannter Hosting-Anbieter |
   | `HOSTING_PRIVACY_URL` | – | Datenschutzerklärung der GitLab-Instanz (Link ausgeblendet, wenn leer) |
   | `PAGES_IMAGE` | `docker.io/library/python:3-alpine` | Job-Image (benötigt `apk`; z. B. ein Registry-Mirror) |

3. Die Pipeline einmal manuell starten (*Build → Pipelines → Run pipeline*).

Verhalten:

* Push auf den Default-Branch (Seitendateien), zeitgesteuerte und manuelle Pipelines
  veröffentlichen. Anders als bei GitHub veröffentlicht jeder zeitgesteuerte Lauf
  (keine Änderungserkennung).
* Ist die Quell-XML nicht erreichbar, wird die aktuell veröffentlichte Kopie (`CI_PAGES_URL`)
  wiederverwendet; das funktioniert nicht, wenn die Pages-Zugriffskontrolle eine Anmeldung verlangt.

## GitLab Container Registry

Der Job `docker` in [.gitlab-ci.yml](.gitlab-ci.yml) baut dasselbe Multi-Arch-Image wie
GitHub (amd64, arm64, arm/v7, ppc64le, riscv64, s390x, 386) mit Docker-in-Docker + buildx
und pusht es in die Container Registry des GitLab-Projekts (`$CI_REGISTRY_IMAGE`).

* Voraussetzungen: Runner mit Docker-Executor im **privileged**-Modus (dind), Container
  Registry im Projekt aktiviert. Kein QEMU nötig (das Dockerfile hat kein `RUN`).
* Tags: immer `:<short sha>`, `:latest` auf dem Default-Branch, `:<Git-Tag>` bei Tag-Pipelines.
* Läuft bei Push auf den Default-Branch, wenn sich `Dockerfile`, `html/`, `nginx/` oder
  `.gitlab-ci.yml` ändern, bei manuellen Pipelines und bei Git-Tags – nicht beim täglichen
  Pages-Zeitplan.
* Die Labels `org.opencontainers.image.source/url/documentation` zeigen auf das GitLab-Projekt.
* Variablen: `DOCKER_VERSION` (Standard `29`, Image `docker:<version>-cli` + Service
  `docker:<version>-dind`), `DOCKER_PLATFORMS`.
* Die TLS-Client-Zertifikate von dind liegen in `/builds/certs` (von Job und Service
  gemeinsam genutzt, keine Runner-Konfiguration nötig). Stellt dein Runner stattdessen
  `/certs/client` als Volume bereit, `DOCKER_TLS_CERTDIR=/certs` und
  `DOCKER_CERT_PATH=/certs/client` setzen.

## Extras

Nicht Teil der Web-App/des Images; eigene READMEs und Tests:

| Verzeichnis | Beschreibung |
|---|---|
| [extras/xml2json-python](extras/xml2json-python/README.de.md) | Python-Skript (nur Standardbibliothek): lädt oder liest die XML und schreibt eine JSON-Datei; optional Docker-Image |
| [extras/xml2json-php](extras/xml2json-php/README.de.md) | einzelne PHP-Datei als Webdienst (Docker: `php:8-apache`) mit einstellbarem XML-/JSON-Cache und CORS |
| [extras/geojson-python](extras/geojson-python/README.de.md) | eigenständiges Python-Skript: Standorte der Mensen aus `Speiseplan.json` / `locations.json` als GeoJSON (Pages: `locations.geojson`) |
| [extras/geojson-php](extras/geojson-php/README.de.md) | dasselbe als eigenständige PHP-Datei / Webdienst (auch im xml2json-php-Image: `/geojson.php`) |
| [extras/map](extras/map/README.de.md) | Karte der Mensen (Leaflet + OpenStreetMap, Suche, Standort); Docker-Image (NGINX) und auf Pages unter `/map/` |
| [extras/all-in-one](extras/all-in-one/README.de.md) | Docker Compose: Speiseplan, Karte und JSON-Dienst hinter einem NGINX-Reverse-Proxy (ein Port) |

Beide erzeugen für dieselbe XML byte-identisches JSON (außer `generated` / `source`).
Ändert sich die Bereinigung in `html/app.js`, beide Umwandler mit anpassen. Die Ausgabeorte
für beide Umwandler werden nur in [extras/locations.json](extras/locations.json) gepflegt
(werden samt weiterer Felder in `locations` des JSON übernommen); die Web-App hat ihre eigene `LOCATIONS`-Liste.

## Dateien

| Pfad | Inhalt |
|---|---|
| `html/index.html` | Markup + statische i18n-Texte (`data-i18n`) |
| `html/app.js` | Laden/Parsen der XML, i18n-Tabelle, Darstellung |
| `html/env.js` | optionale Fußzeilen-Links der Bereitstellung (leer; Docker: NGINX, Pages: Build-Skript) |
| `html/style.css` | Styles (hell / dunkel) |
| `nginx/default.conf.template` | NGINX-Konfiguration (XML-Proxy + Cache), Umgebungsvariablen per `envsubst` |
| `nginx/security-headers.conf` | Sicherheits-Header (CSP: nur gleicher Ursprung) |
| `ci/build-pages.sh` | baut die Pages-Seite (`public/`): App + XML + JSON + `locations.geojson` + Karte (`map/`) + optionale Rechtsseiten |
| `legal/` | Impressum / Datenschutz, nur auf Pages veröffentlicht |
| `.github/workflows/deploy_pages.yml` | Veröffentlichung auf GitHub Pages |
| `.github/workflows/build_docker_images.yaml` | Docker-Image-Build (GitHub Container Registry) |
| `.gitlab-ci.yml` | GitLab Container Registry (Job `docker`) und GitLab Pages (Job `pages`) |
| `extras/` | XML → JSON-Umwandler und GeoJSON der Ausgabeorte (Python, PHP), nicht Teil der App/des Images |
| `assets/` | App-Icon als SVG und PNG (16–512 px), z. B. für READMEs; gleiche Zeichnung wie das eingebettete Favicon; Foodtruck-Variante `icon-foodtruck*` (z. B. Kartenmarker für mobile Ausgabeorte); neu erzeugen mit `assets/make-icons.sh` |

## Hinweise zu den Daten

* `VERBRAUCHSORT` ist die Mensa, `MENSA` nur die produzierende Küche.
  Die Zuordnung zu Mensanamen steht in `LOCATIONS` (`html/app.js`) und in
  `extras/locations.json` (JSON-Umwandler, zusätzlich mit Adresse, Koordinaten und dem
  Café insgrüne ohne Speiseplan) – Namen und Reihenfolge gleich halten.
  Ort `446` enthält sowohl den Mensa-Blitz (`TYP` 500–599) als auch den Food-Truck.
  Unbekannte Orte werden als „Ausgabeort <Nummer>“ angezeigt.
* Interne Zeilen (leerer Text, Veranstaltungen, Warenabschreibungen, Vorbereitungslisten) werden ausgeblendet.
* `MENUEKENNZTEXT` „Glutenfrei“/„Lak-frei“ ist nicht zuverlässig, daher werden nur
  „Veggi“/„Vegan“ verwendet; Allergene kommen aus `ZSNUMMERN`.
* Bei Wiegegerichten enthält die XML ohne Einheit den **Kilopreis**: Salatbuffet
  (`Z_Salatbuffet`, `TYP` 401) und Eintopf (`Y_Eintopf`, `TYP` 102) der von der Zentralküche
  belieferten Mensen (`MENSA="Küche Zentralmensa"`). Wie die offizielle Webseite teilt die App
  sie durch 10 und zeigt sie „je 100 g“ an (`perKg` in `html/app.js`). In Bingen ist der
  Eintopf ein Portionspreis. XML und JSON der Extras behalten die Kilopreise.
* Salatbuffet (`TYP` 401 oder `SPEISE` mit „Salatbuffet“): `ZSNUMMERN` umfasst alle
  Bestandteile inkl. Fleisch-Toppings (`S`, `R`), `MENUEKENNZTEXT` enthält kein „Veggi“/„Vegan“.
  Da man es sich selbst zusammenstellt, zeigt die App statt Fleisch-/Fisch-Symbolen das Symbol
  „vegetarisch / vegan möglich“ mit Hinweis, und weder Ernährungsfilter noch Fleisch-Ausschlüsse (`S`, `G`, `R`)
  blenden es aus. Allergen-Ausschlüsse (inkl. `Fi`) gelten weiterhin.
