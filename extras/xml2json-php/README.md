# Menu XML → JSON as web service (PHP)

English | [Deutsch](README.de.md)

PHP variant of [../xml2json-python](../xml2json-python/README.md): a single file
[index.php](index.php) that downloads the menu XML of the Studierendenwerk Mainz,
caches it and serves it as JSON. Same JSON format (`version: 1`) and same cleanup
as the Python version (verified: identical output for the same XML).

- [index.php](index.php) – web service and CLI, no dependencies (PHP ≥ 8.1, SimpleXML, OpenSSL)
- [Dockerfile](Dockerfile) – official image `php:8-apache`, port 8080, runs as `www-data`
- [docker-compose.yml](docker-compose.yml) – example (port 8083)
- [test-cli.sh](test-cli.sh) – tests (download, cache, error cases, XXE):
  `docker run --rm -v "$PWD:/work:ro" php:8-apache bash /work/test-cli.sh`

## Configuration (environment variables)

| Variable | Default | Description |
|---|---|---|
| `SPEISEPLAN_XML_URL` | `https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml` | source (`http://`/`https://` only) |
| `XML_CACHE_TTL` | `900` | seconds the downloaded XML is reused; `0` = no cache |
| `JSON_CACHE_TTL` | `900` | seconds the generated JSON is reused; `0` = no cache |
| `CACHE_DIR` | `<temp>/speiseplan-cache` (image: `/tmp/speiseplan-cache`) | cache directory |

Invalid TTL values (not an integer ≥ 0) → default value + warning in the log.
The URL can only be set via environment variable on purpose, not via query parameter
(otherwise anyone could make the server fetch arbitrary URLs).

## Flow and cache

1. **JSON cache** valid → serve it (`X-Cache: HIT`).
2. Otherwise **XML cache** valid → generate JSON from it (`X-Cache: XML-HIT`).
3. Otherwise **download**. If an old XML is cached, the request uses `If-Modified-Since`;
   on `304 Not Modified` the old XML is reused (`X-Cache: MISS`).
4. A new XML is validated/converted first and stored afterwards – a broken response
   never overwrites the cache.
5. **Upstream unavailable / invalid XML:** expired XML from the cache, otherwise expired
   JSON (`X-Cache: STALE`, note in `warnings`). Without cache: HTTP 502
   `{"error":"menu not available"}`. Details are only in the log (container log).

Concurrent requests with an expired cache wait for a lock file, so only one request
fetches from the Studierendenwerk. Each URL has its own cache files.

Typical settings:

| Goal | `XML_CACHE_TTL` | `JSON_CACHE_TTL` |
|---|---|---|
| default | `900` | `900` |
| fetch the XML less often, e.g. hourly | `3600` | `900` |
| always live (testing only) | `0` | `0` |

With `0` for both there is also no fallback if the upstream is down.

## HTTP interface

| Request | Response |
|---|---|
| `GET /` | compact JSON |
| `GET /?pretty` | indented JSON |
| `HEAD /` | headers only |
| `OPTIONS /` | `204` (CORS) |
| other methods | `405` |

Headers: `Content-Type: application/json; charset=utf-8`, `Access-Control-Allow-Origin: *`
(public data, usable from any web app), `Cache-Control: public, max-age=<remaining TTL>`
or `no-cache` (TTL 0 / STALE) or `no-store` (error), `X-Cache: HIT|XML-HIT|MISS|STALE`.

## Docker

Build and start the image (in the directory with `Dockerfile` and `index.php`):

```bash
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php .
docker run -d --name speiseplan-json -p 8083:8080 \
  -e XML_CACHE_TTL=3600 -e JSON_CACHE_TTL=900 \
  ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php
```

PowerShell (Windows):

```powershell
docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php .
docker run -d --name speiseplan-json -p 8083:8080 `
  -e XML_CACHE_TTL=3600 -e JSON_CACHE_TTL=900 `
  ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php
```

Open: <http://localhost:8083/> or <http://localhost:8083/?pretty>

Or with Compose: `docker compose up -d --build`

Keep the cache across restarts: mount a directory to `/tmp/speiseplan-cache` (must be
writable for UID 33 = `www-data`), see the commented `volumes` in
[docker-compose.yml](docker-compose.yml).

### Without own image

For quick tests the built-in PHP web server is enough (not for production):

```bash
docker run --rm -p 8083:8080 -v "$PWD:/app:ro" -w /app php:8-cli php -S 0.0.0.0:8080 index.php
```

Or the official Apache image with the file mounted (port 80):

```bash
docker run --rm -p 8083:80 -v "$PWD/index.php:/var/www/html/index.php:ro" php:8-apache
```

## CLI

```bash
php index.php            # JSON to stdout (uses the same cache)
php index.php --pretty
XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php > Speiseplan.json
```

Exit codes: `0` ok, `1` download/configuration error, `3` invalid XML.

## Security

- XML: no entity substitution (`LIBXML_NOENT` not set), external entities are not
  loaded, `LIBXML_NONET` forbids network access by the parser; XXE attempts end as
  "invalid XML".
- Download: `http(s)` only, TLS certificate is verified, max. 3 redirects,
  30 s timeout, max. 10 MB, incomplete downloads (Content-Length) are detected.
- Responses contain no internal error details (log only).
- Image: `php.ini-production` (no `X-Powered-By`, no error display), Apache without
  version information, runs as `www-data` on port 8080.

## JSON format

See [../xml2json-python/README.md](../xml2json-python/README.md#json-format).
