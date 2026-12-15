# Alles in einem (Docker Compose)

[English](README.md) | Deutsch

Speiseplan-App, [Karte](../map/README.de.md) und JSON-Dienst ([xml2json-php](../xml2json-php/README.de.md)
inkl. [geojson.php](../geojson-php/README.de.md)) hinter einem NGINX-Reverse-Proxy, sodass alles
auf einem Port und unter demselben Ursprung läuft.

| Pfad | Dienst |
|---|---|
| `/` | Speiseplan-App (inkl. `/Speiseplan.xml`) |
| `/map/` | Karte (Standorte aus `/json/geojson.php`) |
| `/json/` | Speiseplan als JSON |
| `/json/geojson.php` | Standorte der Mensen als GeoJSON |

## Starten

```bash
cd extras/all-in-one
docker compose up -d --build
# http://localhost:8080 öffnen
```

Die Images werden aus diesem Repository gebaut (nach Änderungen erneut mit `--build`).

## Einstellungen

In [docker-compose.yml](docker-compose.yml):

- `x-footer-links`: Impressum- und Datenschutz-Link aller Seiten (leer = kein Link, absolute URLs
  verwenden).
- Je Dienst: die Umgebungsvariablen der Images, siehe die READMEs der
  [Speiseplan-App](../../README.de.md), der [Karte](../map/README.de.md) und von
  [xml2json-php](../xml2json-php/README.de.md). Die Karte nutzt relative URLs (`../json/geojson.php`,
  `../`), die Speiseplan-App verlinkt auf `map/`.

Speiseplan-App und JSON-Dienst holen die XML jeweils selbst beim Studierendenwerk (eigene Caches,
unabhängig voneinander). Die Karte braucht nur die Standorte (`locations.json` im Image), nicht die XML.

## Dateien

| Datei | Inhalt |
|---|---|
| [docker-compose.yml](docker-compose.yml) | Dienste `proxy`, `speiseplan`, `map`, `json` (auskommentierte Traefik-Labels an `proxy`) |
| [nginx/default.conf](nginx/default.conf) | Proxy-Routen; die Sicherheits-Header kommen von den Diensten selbst |

Hinter Traefik: `networks` und `labels` von `proxy` einkommentieren und dessen `ports` entfernen.
