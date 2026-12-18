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

Aufbau von [html/app.js](html/app.js): Konfiguration (`XML_PATH`, `LOCATIONS`, `COUNTERS`, `CODES`),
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
| `COUNTER_GROUPING` | `true` | `false` = einfache Liste statt Gruppierung nach Theken (Fallback, siehe [Theken](#theken)) |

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
   | `COUNTER_GROUPING` | `false` = einfache Liste statt Gruppierung nach Theken (Standard: `true`, siehe [Theken](#theken)) |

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
   (`IMPRINT_*`, `PRIVACY_URL`, `SPEISEPLAN_XML_URL`, `PAGES_MAP_ENABLE`, `COUNTER_GROUPING`), zusätzlich:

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
| `html/env.js` | optionale Einstellungen der Bereitstellung: Fußzeilen-Links, Theken-Gruppierung (leer; Docker: NGINX, Pages: Build-Skript) |
| `html/style.css` | Styles (hell / dunkel) |
| `nginx/default.conf.template` | NGINX-Konfiguration (XML-Proxy + Cache), Umgebungsvariablen per `envsubst` |
| `nginx/security-headers.conf` | Sicherheits-Header (CSP: nur gleicher Ursprung) |
| `ci/build-pages.sh` | baut die Pages-Seite (`public/`): App + XML + JSON + `locations.geojson` + Karte (`map/`) + optionale Rechtsseiten |
| `legal/` | Impressum / Datenschutz, nur auf Pages veröffentlicht |
| `.github/workflows/deploy_pages.yml` | Veröffentlichung auf GitHub Pages |
| `.github/workflows/build_docker_images.yaml` | Docker-Image-Build (GitHub Container Registry) |
| `.gitlab-ci.yml` | GitLab Container Registry (Job `docker`) und GitLab Pages (Job `pages`) |
| `extras/` | XML → JSON-Umwandler und GeoJSON der Ausgabeorte (Python, PHP), nicht Teil der App/des Images |
| `assets/` | App-Icon als SVG und PNG (16–512 px), z. B. für READMEs; gleiche Zeichnung wie das eingebettete Favicon; Foodtruck-Variante `icon-foodtruck*` (z. B. Kartenmarker für mobile Ausgabeorte); neu erzeugen mit `assets/make-icons.sh` (das eingebettete Favicon in `html/index.html`, data-URI, danach von Hand nachziehen) |

## Hinweise zu den Daten

* `VERBRAUCHSORT` ist die Mensa, `MENSA` nur die produzierende Küche.
  Die Zuordnung zu Mensanamen steht in `LOCATIONS` (`html/app.js`) und in
  `extras/locations.json` (JSON-Umwandler, zusätzlich mit Adresse, Koordinaten und dem
  Café insgrüne ohne Speiseplan) – Namen und Reihenfolge gleich halten.
  Ort `446` enthält sowohl den Mensa-Blitz als auch den Food-Truck (Trennung über `TYP`, siehe
  [Abgeleitete Werte](#abgeleitete-werte-regeln-statt-xml-felder)).
  Unbekannte Orte werden als „Ausgabeort <Nummer>“ angezeigt.
* Interne Zeilen (Veranstaltungen, Warenabschreibungen, Vorbereitungslisten) und Duplikate werden
  ausgeblendet (Regeln: siehe [Abgeleitete Werte](#abgeleitete-werte-regeln-statt-xml-felder)).
* `MENUEKENNZTEXT` „Glutenfrei“/„Lak-frei“ ist nicht zuverlässig, daher werden nur
  „Veggi“/„Vegan“ verwendet; Allergene kommen aus `ZSNUMMERN`.
* Bei Wiegegerichten (Salatbuffet und Eintopf der von der Zentralküche belieferten Mensen)
  enthält die XML ohne Einheit den **Kilopreis**. Wie die offizielle Webseite teilt die App ihn
  durch 10 und zeigt ihn „je 100 g“ an. In Bingen ist der Eintopf ein Portionspreis.
  Erkennung (`perKg`) und Hinweise für die JSON: siehe
  [Abgeleitete Werte](#abgeleitete-werte-regeln-statt-xml-felder).
* Salatbuffet (Erkennung: siehe [Abgeleitete Werte](#abgeleitete-werte-regeln-statt-xml-felder)): `ZSNUMMERN` umfasst alle
  Bestandteile inkl. Fleisch-Toppings (`S`, `R`), `MENUEKENNZTEXT` enthält kein „Veggi“/„Vegan“.
  Da man es sich selbst zusammenstellt, zeigt die App statt Fleisch-/Fisch-Symbolen das Symbol
  „vegetarisch / vegan möglich“ mit Hinweis, und weder Ernährungsfilter noch Fleisch-Ausschlüsse (`S`, `G`, `R`)
  blenden es aus. Allergen-Ausschlüsse (inkl. `Fi`) gelten weiterhin.
* Interne Ausgabeorte: `421` und `371` (Brötchen-Lieferungen, leer, Preis 0) und `445`
  (Catering, „Veranstaltung“) – durch die Regeln für interne Zeilen ausgeblendet.
* `ZSNUMMERN` enthält auch Codes, die nicht in der offiziellen Legende stehen (z. B. `W`). Die App
  zeigt sie ohne Erklärung an; im Ausschluss-Filter sind sie nicht wählbar.
* `0.00` kommt auch bei echten Gerichten vor (z. B. Würstchen in der Zentralmensa) – das Gericht
  wird dann ohne Preis angezeigt.
* `AUSVERKAUFT` war bisher **immer leer**. Die Regel für „ausverkauft“ ist eine Annahme und noch
  nicht mit echten Daten geprüft.
* `REZHINWEISE` (Nährwerte) ist selten gefüllt, Format z. B. „kJ 2602, Kcal 622, E 39g, F 21g, K 72g, B 8g“;
  Werte sind teils unplausibel und werden unverändert übernommen.
* Texte enthalten teils fehlende Trennzeichen („TagessalatBeilagensalat“), Tippfehler oder beginnen
  mit „oder …“. Sie werden unverändert angezeigt (nur Leerzeichen normalisiert).
* Nicht in der XML, aber auf der offiziellen Webseite: CO₂-Werte – die App kann sie daher nicht
  anzeigen. Auch die Einteilung in Theken steht nicht in der XML; die App nutzt eine eigene Tabelle,
  siehe [Theken](#theken).
* Feiertage (Rheinland-Pfalz) berechnet die App selbst. Leere Tage zeigen in dieser Reihenfolge:
  Feiertag > Wochenende > außerhalb des Datenbereichs („noch keine Daten“) > „Kein Angebot“.

### XML-Felder: übernommen oder nicht

Jede `ROW` der XML hat 16 Attribute. Die Web-App (`parseXml` in `html/app.js`) und die
JSON-Umwandler (`extras/xml2json-*`) nutzen dieselben Felder. Die JSON-Namen gelten für die Umwandler.

| XML | JSON | Hinweis |
|---|---|---|
| `DATUM` | `date` | ISO-Datum (`YYYY-MM-DD`) |
| `VERBRAUCHSORT` | `location` | Ausgabeort (Mensa); `446b` = Mensa-Blitz |
| `SPEISE` | `counter` | Ausgabetheke, Präfix wie `Y_` entfernt; interne Theken werden ausgefiltert |
| `TYP` | `type` | Thekentyp (Zahl) |
| `AUSGABETEXT` / `AUSGABETEXTENGL` | `text.de` / `text.en` | `en` fällt auf `de` zurück |
| `ZSNUMMERN` | `codes` | Zusatzstoffe und Allergene als Liste |
| `MENUEKENNZTEXT` | `vegan`, `vegetarian` | nur „Veggi“/„Vegan“; „Glutenfrei“/„Lak-frei“ sind nicht zuverlässig |
| `STUDIERENDE` / `BEDIENSTETE` | `prices.students` / `prices.others` | Zahl, `0.00` → `null` |
| `REZHINWEISE` | `nutrition` | Nährwerte zerlegt |
| `AUSVERKAUFT` | `soldOut` | |
| `MENSA` | `kitchen` | produzierende Küche, nicht der Ausgabeort. Die App nutzt es nur intern für `perKg` (Kilopreis beim Eintopf, siehe [Abgeleitete Werte](#abgeleitete-werte-regeln-statt-xml-felder)) |
| `ORT` | – | Nummer der produzierenden Küche (`311` = Küche Zentralmensa, `360` = Mensa FH Bingen), gleiche Information wie `MENSA` |
| `ARTNR` | – | interne Artikelnummer: dieselbe Nummer steht täglich bei wechselnden Gerichten derselben Theke, teils leer. Taugt nicht als Gerichtskennung |
| `GEBNR` | – | interne Nummer (vermutlich Gebinde/Rezeptur), teils leer, ohne Bedeutung für Nutzer |

Kommt ein Feld hinzu oder fällt eines weg, muss es in `parseXml` (`html/app.js`) und in beiden
Umwandlern (jeweils inkl. `EXPECTED_FIELDS`) angepasst werden, damit die Ausgabe identisch bleibt.

### Abgeleitete Werte (Regeln statt XML-Felder)

Einige Informationen stehen nicht als eigenes Feld in der XML, sondern werden über Regeln aus
anderen Feldern erkannt (Konstanten am Anfang von `html/app.js`). „App + JSON“ = gleiche Regel
auch in beiden Umwandlern. Hintergründe (z. B. warum Kilopreis, warum Salatbuffet gesondert):
[Hinweise zu den Daten](#hinweise-zu-den-daten).

| Wert | Regel | Wo |
|---|---|---|
| Mensa-Blitz (`446b`) | `VERBRAUCHSORT` `446` und `TYP` 500–599 (`locationKey`) | App + JSON |
| interne Zeile (ausgeblendet) | `AUSGABETEXT` leer, `DATUM` ungültig oder `SPEISE` beginnt mit `Veranstaltung`, `Warenabschreibung`, `Auswahltheke` (`IGNORED_COUNTERS`) | App + JSON |
| Duplikat (ausgeblendet) | gleiches Datum, Ort, `SPEISE`, `AUSGABETEXT` und `STUDIERENDE` | App + JSON |
| Thekenname | Präfix `^[A-Z]_` entfernt (`Y_Eintopf` → `Eintopf`) | App + JSON |
| vegetarisch | `MENUEKENNZTEXT` enthält „Veggi“ oder „Vegan“ | App + JSON |
| kein Preis | Preis `0.00` oder nicht lesbar → `null` | App + JSON |
| ausverkauft | `AUSVERKAUFT` nicht leer und nicht `0`/`n`/`nein`/`no`/`false` | App + JSON |
| englischer Text | `AUSGABETEXTENGL` leer → deutscher Text | App + JSON |
| Salatbuffet (`saladBuffet`) | `TYP` 401 oder `SPEISE` enthält „Salatbuffet“ | nur App |
| Kilopreis (`perKg`) | Salatbuffet, oder `TYP` 102 (Eintopf) und `MENSA` = „Küche Zentralmensa“ | nur App |
| Fleisch-/Fisch-Symbole | `ZSNUMMERN` enthält `R`, `S`, `G` bzw. `Fi` (nicht beim Salatbuffet) | nur App |
| Theke | je Mensa `TYP` → Theke (`COUNTERS`), siehe [Theken](#theken) | nur App |
| Bezeichnung am Gericht | gruppierte Ansicht: Art des Gerichts nach `TYP` (`DISH_LABELS`, z. B. Eintopf, Beilage) statt `SPEISE` | nur App |

Die JSON enthält bewusst weder `saladBuffet` noch `perKg` (App-eigene Anpassungen), die Preise bleiben Kilopreise. Wer die JSON
nutzt, muss diese Regeln selbst anwenden: Salatbuffet über `type` 401 / `counter`, Eintopf über
`type` 102 und `kitchen` = „Küche Zentralmensa“ (Bingen hat eine eigene Küche, dort ist der Eintopf ein Portionspreis).
Ändert das Studierendenwerk `TYP`-Nummern, Thekennamen oder den Küchennamen, greifen die Regeln
nicht mehr – dann die Konstanten in `html/app.js` (und ggf. in beiden Umwandlern) anpassen.

### Theken

Die offizielle Webseite gruppiert die Gerichte jeder Mensa nach Theken (z. B. Zentralmensa:
„1 Auswahl-Theke“, „Ausgabe 2“, „3/4 Menü-Theke“). Die XML hat **kein Thekenfeld**: Die Webseite
ordnet die Zeilen mit einer eigenen, nicht veröffentlichten Tabelle ihren Theken zu, meist über
`TYP`. Die App bildet das mit der Tabelle `COUNTERS` in `html/app.js` nach (ermittelt durch Abgleich
von Webseite und XML):

* Schlüssel = Ausgabeort (`VERBRAUCHSORT`, siehe `LOCATIONS`); Wert = Theken in der Reihenfolge der
  Webseite. Mensen ohne Eintrag (derzeit Mensa-Blitz, Food-Truck, Döner-Mobil) werden ungruppiert angezeigt.
* `name` (de/en), `types` (`TYP`-Werte in der Reihenfolge der Webseite), optional `speise`
  (Regex auf `SPEISE` für Zeilen mit unbekanntem `TYP`, nur eine Vermutung), `note` (i18n-Schlüssel
  eines festen Hinweises der Webseite, z. B. „Tagessuppe & Tagesdessert sind inklusive“).
* Haupttheken werden immer angezeigt, ohne Gerichte mit „Heute keine Ausgabe“ (wie die Webseite).
  Sondertheken (`extra: true`; auf der Webseite `specialcounter`, z. B. Beilagen, Tagessuppe,
  Eintopf, One Pot) nur, wenn sie Gerichte haben. Eine Theke, deren Gerichte alle weggefiltert sind,
  entfällt.
* Derselbe `TYP` kann je Mensa zu verschiedenen Theken gehören (z. B. Eintopf 102: Haupttheke in der
  Zentralmensa, sonst eigene Theke „Eintopf“) – daher eine Tabelle pro Mensa.
* Zeilen, deren `TYP` nicht in der Tabelle steht, kommen in die Gruppe **„Weiteres Angebot“** am
  Ende – es geht nichts verloren. Dazu gehören auch Zeilen, die die Webseite gar nicht zeigt
  (z. B. Beilagensalat, Würstchen).
* Die kleine Bezeichnung am Gericht ist nicht der Kassenname aus `SPEISE` („Ausgabe 1.1 ZM“), sondern
  die Art des Gerichts nach `TYP` (`DISH_LABELS`, übersetzt); Gerichte an Sondertheken bekommen keine
  (die Überschrift sagt es), Zeilen in „Weiteres Angebot“ ohne Bezeichnung zeigen `SPEISE`.
* Innerhalb einer Theke folgen die Gerichte der Reihenfolge in `types`. Ungruppiert bleibt die
  Reihenfolge der XML (grob nach `SPEISE`; die Präfixe `Y_`/`Z_` schieben Eintopf und Salatbuffet ans Ende).
* Die JSON der Umwandler hat keine Theken-Gruppierung (`counter` = `SPEISE`, `type` = `TYP`).

**Fallback:** Die Zuordnung ist nirgends dokumentiert und kann sich ohne Ankündigung ändern (neuer
`TYP`, Gericht an andere Theke verschoben, Theke umbenannt). Dann landen Gerichte unter einer falschen
Überschrift oder in „Weiteres Angebot“. `COUNTER_GROUPING=false` (Docker-Umgebungsvariable,
Pages-Variable; `env.js` `counterGrouping`) schaltet für alle auf die bisherige einfache Liste um.
Der URL-Parameter `?counters=0` / `?counters=1` überschreibt das für einen schnellen Test (nicht gespeichert).

**Tabelle prüfen und anpassen** (am besten in der Vorlesungszeit – in der vorlesungsfreien Zeit sind
manche Theken leer und lassen sich nicht zuordnen):

1. Webseite einer Mensa öffnen:
   `https://www.studierendenwerk-mainz.de/speisen/speiseplan/frontend/index.php?building_id=<id>&display_type=2`
   (`2` = aktuelle Woche, `3` = nächste Woche). `building_id` → Ausgabeort: 1 = 310 Zentralmensa,
   7 = 312 Mensaria, 2 = 370 Bambus, 3 = 425 ReWi, 5 = 340 K3, 4 = 360 Bingen, 9 = Mensa-Blitz,
   8 = Food-Truck, 11 = Döner-Mobil. Im HTML: Haupttheken `class="speiseplancounter"`
   (leer: „Heute keine Ausgabe“), Sondertheken `class="specialcounter"`, Gerichte
   `class="speiseplanname"`.
2. Dieselben Gerichte in der XML suchen (gleicher `VERBRAUCHSORT` und `DATUM`, Text in `AUSGABETEXT`)
   und je Theke `SPEISE` und `TYP` notieren. Einfacher mit der JSON (`Speiseplan.json` auf Pages oder
   `extras/xml2json-*`): `location`, `date`, `counter`, `type`, `text.de`. Mehrere Tage prüfen.
3. `COUNTERS` in `html/app.js` anpassen (Reihenfolge der Theken und der `types` wie auf der Webseite,
   `extra` für Sondertheken). Neue Arten von Gerichten: `DISH_LABELS`; neue Hinweise: i18n-Schlüssel
   in **allen** Sprachen.
4. App (`?view=day&date=JJJJ-MM-TT&m=<id>`) für diese Tage mit der Webseite vergleichen.
