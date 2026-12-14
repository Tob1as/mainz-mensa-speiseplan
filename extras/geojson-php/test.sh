#!/usr/bin/env bash
# Tests of geojson.php (CLI + built-in web server; partly needs network access to GitHub Pages).
# Run in extras/:
#   docker run --rm -v "$PWD:/work:ro" php:8-apache bash /work/geojson-php/test.sh
set -u
cd "$(dirname "$0")"
php -l geojson.php
export CACHE_DIR=/tmp/c
summary() {
	php -r '$d = json_decode(file_get_contents($argv[1])); $f = $d->features;
echo "status ", $d->status, " | error ", json_encode($d->error), " | source ", json_encode($d->source, JSON_UNESCAPED_SLASHES), " | features ", count($f), PHP_EOL;
echo "ids ", json_encode(array_map(fn ($x) => $x->id, $f)), PHP_EOL;' "$1"
}
echo "=== locations.json (local source)"
GEOJSON_SOURCE=../locations.json php geojson.php > /tmp/loc.geojson; echo "exit=$?"
summary /tmp/loc.geojson
echo "=== default source (GitHub Pages)"
php geojson.php > /tmp/default.geojson; echo "exit=$?"
summary /tmp/default.geojson
echo "=== URL source with cache (local web server serving a Speiseplan.json)"
mkdir -p /tmp/www
CACHE_DIR=/tmp/x XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php ../xml2json-php/index.php > /tmp/www/Speiseplan.json 2>/dev/null
php -S 127.0.0.1:8098 -t /tmp/www >/dev/null 2>&1 &
sleep 1
U=http://127.0.0.1:8098/Speiseplan.json
GEOJSON_SOURCE=$U php geojson.php > /tmp/url1.geojson; echo "exit=$? (MISS)"
GEOJSON_SOURCE=$U php geojson.php > /tmp/url2.geojson; echo "exit=$? (HIT)"
cmp -s /tmp/url1.geojson /tmp/url2.geojson && echo "cached output identical: yes"
GEOJSON_SOURCE=$U GEOJSON_CACHE_TTL=0 php geojson.php >/dev/null; echo "exit=$? (TTL 0)"
mv /tmp/www/Speiseplan.json /tmp/www/off.json
GEOJSON_SOURCE=$U GEOJSON_CACHE_TTL=1 php geojson.php >/dev/null 2>/tmp/err.txt; sleep 2
GEOJSON_SOURCE=$U GEOJSON_CACHE_TTL=1 php geojson.php > /tmp/stale.geojson; echo "exit=$? (source gone, expired cache -> STALE)"
summary /tmp/stale.geojson | head -n 1
echo "=== invalid places are skipped"
printf '[{"id":"1","name":"A","places":[{"name":null,"coordinates":{"lat":50,"lon":8}},{"coordinates":{"lat":"x","lon":8}},{"coordinates":{"lat":95,"lon":8}}]},{"name":"no id"},{"id":"2","name":"B","places":{}},{"id":"3","name":"C"}]' > /tmp/mixed.json
GEOJSON_SOURCE=/tmp/mixed.json php geojson.php; echo "exit=$?"
echo "=== error cases (no cache)"
printf '{"x":1}' > /tmp/bad1.json
GEOJSON_SOURCE=/tmp/bad1.json php geojson.php >/dev/null; echo "exit=$? (wrong structure)"
printf '[{"id":"1",' > /tmp/bad2.json
GEOJSON_SOURCE=/tmp/bad2.json php geojson.php >/dev/null; echo "exit=$? (invalid JSON)"
printf '[{"id":"1","name":"A"}]' > /tmp/bad4.json
GEOJSON_SOURCE=/tmp/bad4.json php geojson.php >/dev/null; echo "exit=$? (no coordinates)"
GEOJSON_SOURCE=/nonexistent.json php geojson.php >/dev/null; echo "exit=$? (missing file)"
GEOJSON_SOURCE=file:///etc/passwd php geojson.php >/dev/null; echo "exit=$? (file:// rejected)"
GEOJSON_SOURCE=https://tob1as.github.io/mainz-mensa-speiseplan/nonexistent.json GEOJSON_CACHE_TTL=0 php geojson.php > /tmp/err.geojson; echo "exit=$? (404)"
summary /tmp/err.geojson
echo "=== web server: headers, ETag/304, pretty, methods"
GEOJSON_SOURCE=/work/locations.json php -S 127.0.0.1:8097 geojson.php >/dev/null 2>&1 &
sleep 1
curl -s -D /tmp/h.txt -o /tmp/web.geojson http://127.0.0.1:8097/
grep -iE '^(HTTP|content-type|etag|last-modified|cache-control|x-cache|access-control)' /tmp/h.txt | tr -d '\r'
etag=$(grep -i '^etag:' /tmp/h.txt | cut -d' ' -f2- | tr -d '\r')
curl -s -o /dev/null -w "If-None-Match -> %{http_code}\n" -H "If-None-Match: $etag" http://127.0.0.1:8097/
curl -s 'http://127.0.0.1:8097/?pretty' | head -n 4
curl -s -o /dev/null -w "POST -> %{http_code}\n" -X POST http://127.0.0.1:8097/
curl -s -o /dev/null -w "OPTIONS -> %{http_code}\n" -X OPTIONS http://127.0.0.1:8097/
GEOJSON_SOURCE=/tmp/bad1.json php -S 127.0.0.1:8096 geojson.php >/dev/null 2>&1 &
sleep 1
curl -s -i http://127.0.0.1:8096/ | tr -d '\r' | grep -iE '^(HTTP|x-cache|cache-control)|^\{'
