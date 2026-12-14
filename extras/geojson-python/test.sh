#!/bin/sh
# Tests of speiseplan_geojson.py (partly needs network access to GitHub Pages).
# Run in extras/:
#   docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/geojson-python/test.sh
set -u
cd "$(dirname "$0")"
G="python3 speiseplan_geojson.py"
summary() {
	python3 -c "
import json, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))
f = d['features']
print('status', d['status'], '| error', d['error'], '| source', d['source'], '| features', len(f))
print('ids', [x['id'] for x in f])
" "$1"
}
echo "=== locations.json -> file"
$G -i ../locations.json -o /tmp/loc.geojson; echo "exit=$?"
summary /tmp/loc.geojson
python3 -c "
import json; d = json.load(open('/tmp/loc.geojson', encoding='utf-8'))
print(json.dumps(d['features'][7], ensure_ascii=False, indent=2))"
echo "=== Speiseplan.json (local, from xml2json-python) -> same features"
python3 ../xml2json-python/speiseplan_xml2json.py -o /tmp/Speiseplan.json 2>/dev/null; echo "xml2json exit=$?"
$G -i /tmp/Speiseplan.json -o /tmp/sp.geojson; echo "exit=$?"
python3 -c "
import json
a = json.load(open('/tmp/loc.geojson', encoding='utf-8'))['features']
b = json.load(open('/tmp/sp.geojson', encoding='utf-8'))['features']
print('features identical:', a == b)"
echo "=== default source (GitHub Pages) + --source-url"
$G | python3 -c "import json,sys; d=json.load(sys.stdin); print('status', d['status'], 'features', len(d['features']), 'source', d['source'])"
$G -i ../locations.json --source-url https://example.com/Speiseplan.json | python3 -c "import json,sys; print('source', json.load(sys.stdin)['source'])"
echo "=== --max-age (URL source only; local HTTP server with the Speiseplan.json from above)"
python3 -m http.server 8099 --bind 127.0.0.1 -d /tmp >/dev/null 2>&1 &
sleep 1
U=http://127.0.0.1:8099/Speiseplan.json
rm -f /tmp/url.geojson
$G -i $U -o /tmp/url.geojson; echo "exit=$? (first run)"
$G -i $U -o /tmp/url.geojson; echo "exit=$? (second run: up to date)"
$G -i $U -o /tmp/url.geojson --max-age 0; echo "exit=$? (--max-age 0: regenerated)"
printf '{"type":"FeatureCollection","status":"error"}' > /tmp/url.geojson
$G -i $U -o /tmp/url.geojson; echo "exit=$? (existing error document is not up to date)"
summary /tmp/url.geojson | head -n 1
echo "=== invalid places are skipped"
printf '[{"id":"1","name":"A","places":[{"name":null,"coordinates":{"lat":50,"lon":8}},{"coordinates":{"lat":"x","lon":8}},{"coordinates":{"lat":95,"lon":8}}]},{"name":"no id"},{"id":"2","name":"B","places":{}},{"id":"3","name":"C"}]' > /tmp/mixed.json
$G -i /tmp/mixed.json; echo "exit=$?"
echo "=== error cases"
printf '{"x":1}' > /tmp/bad1.json
$G -i /tmp/bad1.json >/dev/null; echo "exit=$? (wrong structure)"
printf '[{"id":"1",' > /tmp/bad2.json
$G -i /tmp/bad2.json >/dev/null; echo "exit=$? (invalid JSON)"
printf '[{"id":"1","name":"A","lat":NaN}]' > /tmp/bad3.json
$G -i /tmp/bad3.json >/dev/null; echo "exit=$? (NaN)"
printf '[{"id":"1","name":"A"}]' > /tmp/bad4.json
$G -i /tmp/bad4.json >/dev/null; echo "exit=$? (no coordinates)"
$G -i /nonexistent.json >/dev/null; echo "exit=$? (missing file)"
$G -i file:///etc/passwd >/dev/null; echo "exit=$? (file:// rejected)"
$G -i https://tob1as.github.io/mainz-mensa-speiseplan/nonexistent.json >/dev/null; echo "exit=$? (404)"
echo "=== error: existing output kept, otherwise status error"
cp /tmp/loc.geojson /tmp/keep.geojson
$G -i /tmp/bad1.json -o /tmp/keep.geojson; echo "exit=$?"
cmp /tmp/loc.geojson /tmp/keep.geojson && echo "unchanged: yes"
rm -f /tmp/new.geojson
$G -i /tmp/bad1.json -o /tmp/new.geojson; echo "exit=$?"
summary /tmp/new.geojson
