# All in one (Docker Compose)

English | [Deutsch](README.de.md)

Menu app, [map](../map/README.md) and JSON service ([xml2json-php](../xml2json-php/README.md)
incl. [geojson.php](../geojson-php/README.md)) behind one NGINX reverse proxy, so everything
runs on one port and the same origin.

| Path | Service |
|---|---|
| `/` | menu app (incl. `/Speiseplan.xml`) |
| `/map/` | map (locations from `/json/geojson.php`) |
| `/json/` | menu as JSON |
| `/json/geojson.php` | canteen locations as GeoJSON |

## Start

```bash
cd extras/all-in-one
docker compose up -d --build
# open http://localhost:8080
```

The images are built from this repository (`--build` again after changes).

## Settings

In [docker-compose.yml](docker-compose.yml):

- `x-footer-links`: imprint and privacy links of all pages (empty = no link, use absolute
  URLs).
- Per service: the environment variables of the images, see the READMEs of the
  [menu app](../../README.md), the [map](../map/README.md) and
  [xml2json-php](../xml2json-php/README.md). The map uses relative URLs (`../json/geojson.php`,
  `../`), the menu app links to `map/`.

The menu app and the JSON service each fetch the XML from the Studierendenwerk themselves
(own caches, independent of each other). The map only needs the locations (`locations.json`
in the image), not the XML.

## Behind Traefik or your own reverse proxy

[docker-compose.proxy-ip.yml](docker-compose.proxy-ip.yml) makes the logs of all services show
the client IP (from `X-Forwarded-For`) instead of the IP of the proxy in front. It also contains
the Traefik labels (commented).

1. Set the trusted subnet (default `172.16.0.0/12`) in [nginx/realip.conf](nginx/realip.conf) and
   [apache/remoteip.conf](apache/remoteip.conf) to the Docker networks of your proxy and of this
   project (`docker network inspect mynetwork mainz-mensa-all-in-one_default`).
2. Traefik: uncomment `ports`, `networks`, `labels` of `proxy` and `networks` at the end of the file.
3. Start with both files:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.proxy-ip.yml up -d --build
   ```

Only use it behind a proxy: otherwise clients come in via the Docker gateway (inside the trusted
subnet) and could fake their IP.

- Own NGINX in front: it must send `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`.
- Client IPv6 addresses only arrive if Traefik / your proxy itself receives IPv6 (e.g. Docker
  network with IPv6 enabled or host network). If a connection between the proxies uses IPv6, add
  its IPv6 subnet.

## Files

| File | Content |
|---|---|
| [docker-compose.yml](docker-compose.yml) | services `proxy`, `speiseplan`, `map`, `json` |
| [docker-compose.proxy-ip.yml](docker-compose.proxy-ip.yml) | optional override: client IP in the logs, Traefik labels (commented) |
| [nginx/default.conf](nginx/default.conf) | proxy routes; the security headers come from the services themselves |
| [nginx/realip.conf](nginx/realip.conf), [apache/remoteip.conf](apache/remoteip.conf) | trusted proxies for the override (NGINX / Apache) |
