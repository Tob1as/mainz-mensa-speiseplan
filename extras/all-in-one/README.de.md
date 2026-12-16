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

## Hinter Traefik oder einem eigenen Reverse-Proxy

[docker-compose.proxy-ip.yml](docker-compose.proxy-ip.yml) sorgt dafür, dass die Logs aller Dienste
die Client-IP (aus `X-Forwarded-For`) statt der IP des vorgeschalteten Proxys zeigen. Sie enthält
außerdem die Traefik-Labels (auskommentiert).

1. Das vertrauenswürdige Subnetz (Standard `172.16.0.0/12`) in [nginx/realip.conf](nginx/realip.conf)
   und [apache/remoteip.conf](apache/remoteip.conf) auf die Docker-Netze deines Proxys und dieses
   Projekts setzen (`docker network inspect mynetwork mainz-mensa-all-in-one_default`).
2. Traefik: `ports`, `networks`, `labels` von `proxy` und `networks` am Ende der Datei einkommentieren.
3. Mit beiden Dateien starten:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.proxy-ip.yml up -d --build
   ```

Nur hinter einem Proxy verwenden: Sonst kommen Clients über das Docker-Gateway (im vertrauenswürdigen
Subnetz) und könnten ihre IP fälschen.

- Eigener NGINX davor: Er muss `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` senden.
- IPv6-Adressen der Clients kommen nur an, wenn Traefik bzw. dein Proxy selbst IPv6 empfängt (z. B.
  Docker-Netz mit aktiviertem IPv6 oder Host-Netz). Läuft eine Verbindung zwischen den Proxys über
  IPv6, deren IPv6-Subnetz eintragen.

## Dateien

| Datei | Inhalt |
|---|---|
| [docker-compose.yml](docker-compose.yml) | Dienste `proxy`, `speiseplan`, `map`, `json` |
| [docker-compose.proxy-ip.yml](docker-compose.proxy-ip.yml) | optionales Override: Client-IP in den Logs, Traefik-Labels (auskommentiert) |
| [nginx/default.conf](nginx/default.conf) | Proxy-Routen; die Sicherheits-Header kommen von den Diensten selbst |
| [nginx/realip.conf](nginx/realip.conf), [apache/remoteip.conf](apache/remoteip.conf) | vertrauenswürdige Proxys für das Override (NGINX / Apache) |
