# Canteen locations → GeoJSON as web service (PHP)

English | [Deutsch](README.de.md)

PHP variant of [../geojson-python](../geojson-python/README.md): a single file
[geojson.php](geojson.php) that reads `Speiseplan.json` or `locations.json` (URL or local path)
and serves the canteen locations as [GeoJSON](https://datatracker.ietf.org/doc/html/rfc7946).
Same format and byte-identical output as the Python version (apart from `generated`), see
[GeoJSON format](../geojson-python/README.md#geojson-format).

- [geojson.php](geojson.php) – web service and CLI, standalone, no dependencies (PHP ≥ 8.1, OpenSSL for https)
- [test.sh](test.sh) – tests (local file, URL with cache, errors, web server headers/ETag), run in `extras/`:
  `docker run --rm -v "$PWD:/work:ro" php:8-apache bash /work/geojson-php/test.sh`

## Configuration (environment variables)

| Variable | Default | Description |
|---|---|---|
| `GEOJSON_SOURCE` | `https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json` | `Speiseplan.json` or `locations.json`: `http(s)://` URL or local path |
| `GEOJSON_CACHE_TTL` | `2592000` (30 days) | seconds the GeoJSON of a URL source is reused; `0` = no cache |
| `CACHE_DIR` | `<temp>/speiseplan-cache` | cache directory (shared with [../xml2json-php](../xml2json-php/README.md), own file names) |

The source can only be set via environment variable on purpose, not via query parameter
(otherwise anyone could make the server fetch arbitrary URLs).

## Behaviour

- **Local file:** read on every request (a few KB), no cache needed.
- **URL:** the generated GeoJSON is cached for `GEOJSON_CACHE_TTL`; concurrent requests wait for a
  lock file. If the source is not available or invalid, the expired cache is used (`X-Cache: STALE`).
- **No data at all:** still HTTP 200 with a FeatureCollection without features and
  `"status": "error"`, `"error": "locations not available"` (`X-Cache: ERROR`, `Cache-Control: no-store`).
  Details are only in the log (container log).

## HTTP interface

| Request | Response |
|---|---|
| `GET /geojson.php` | compact GeoJSON |
| `GET /geojson.php?pretty` | indented GeoJSON |
| `HEAD` | headers only |
| `OPTIONS` | `204` (CORS) |
| other methods | `405` |

Headers: `Content-Type: application/geo+json`, `Access-Control-Allow-Origin: *`,
`Cache-Control: public, max-age=86400` (browsers: 1 day, so corrections arrive faster than the
server cache; `no-cache` for STALE, `no-store` on errors), `ETag` (weak) + `Last-Modified`
→ `If-None-Match` is answered with `304`, `X-Cache: LOCAL|HIT|MISS|STALE|ERROR`.

## Docker

The image of [../xml2json-php](../xml2json-php/README.md#docker) contains `geojson.php` next to
`index.php`, with `GEOJSON_SOURCE=/var/www/locations.json` (the included file, no download):
<http://localhost:8083/geojson.php>.

Standalone with the official image (port 80), e.g. with the published data:

```bash
docker run --rm -p 8084:80 -v "$PWD/geojson.php:/var/www/html/index.php:ro" php:8-apache
```

Or with the built-in PHP web server (not for production), source from a local file, run in `extras/`:

```bash
docker run --rm -p 8084:8080 -v "$PWD:/app:ro" -w /app -e GEOJSON_SOURCE=/app/locations.json \
  php:8-cli php -S 0.0.0.0:8080 geojson-php/geojson.php
```

## CLI

```bash
php geojson.php                                   # GeoJSON to stdout
GEOJSON_SOURCE=../locations.json php geojson.php --pretty > locations.geojson
```

Exit codes: `0` ok, `1` download/read error, `3` invalid input. On errors the GeoJSON with
`"status": "error"` is printed as well.

## Security

- Source only `http(s)://` or a local path (other schemes like `file://`, `php://` are rejected),
  only configurable via environment variable.
- Download: TLS certificate is verified, max. 3 redirects, 30 s timeout, max. 10 MB.
- No details of errors in the public response, only in the log.
