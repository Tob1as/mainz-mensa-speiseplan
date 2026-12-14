#!/usr/bin/env bash
# CLI tests of index.php (needs network access to the Studierendenwerk).
# Run in extras/ (index.php needs ../locations.json):
#   docker run --rm -v "$PWD:/work:ro" php:8-apache bash /work/xml2json-php/test-cli.sh
set -u
cd "$(dirname "$0")"
export INDEX_PHP="$PWD/index.php"
php -l index.php
export CACHE_DIR=/tmp/c
echo "=== download (no cache)"
XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php > /tmp/out.json; echo "exit=$?"; ls /tmp/c 2>&1 | head -1
echo "=== compare with python output format"
php -r '$d=json_decode(file_get_contents("/tmp/out.json"),true); echo "version ",$d["version"]," range ",json_encode($d["range"])," stats ",json_encode($d["stats"])," warnings ",json_encode($d["warnings"]),PHP_EOL; echo json_encode($d["dishes"][0], JSON_UNESCAPED_UNICODE|JSON_PRETTY_PRINT),PHP_EOL; $n=array_values(array_filter($d["dishes"], fn($x)=>$x["nutrition"]!==null)); echo "nutrition: ",json_encode($n[0]["nutrition"] ?? null),PHP_EOL; $c=[]; foreach($d["dishes"] as $x){$c[$x["location"]]=($c[$x["location"]]??0)+1;} echo json_encode($c),PHP_EOL;'
echo "=== cache MISS -> HIT"
php index.php >/dev/null; php index.php >/dev/null; ls /tmp/c
echo "=== JSON expired, XML fresh -> XML-HIT"
JSON_CACHE_TTL=0 php index.php >/dev/null
echo "=== error cases"
SPEISEPLAN_XML_URL=file:///etc/passwd php index.php >/dev/null; echo "exit=$? (file:// rejected)"
SPEISEPLAN_XML_URL=https://nonexistent.invalid/x.xml XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php >/dev/null; echo "exit=$? (dns, no cache)"
SPEISEPLAN_XML_URL=https://www.studierendenwerk-mainz.de/ XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php >/dev/null; echo "exit=$? (HTML instead of XML)"
SPEISEPLAN_XML_URL=https://www.studierendenwerk-mainz.de/nonexistent.xml XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php >/dev/null; echo "exit=$? (404)"
XML_CACHE_TTL=abc php index.php >/dev/null; echo "exit=$? (invalid TTL -> default)"
echo "=== error JSON (no cache)"
SPEISEPLAN_XML_URL=https://nonexistent.invalid/x.xml XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php --pretty 2>/dev/null | head -n 12
echo "=== locations file"
LOCATIONS_FILE=/nonexistent.json php index.php | cut -c1-160; echo "exit=${PIPESTATUS[0]} (missing file)"
printf '[{"id":"310"}]' > /tmp/loc-noname.json
LOCATIONS_FILE=/tmp/loc-noname.json php index.php >/dev/null; echo "exit=$? (no name)"
printf '[{"id":"310","name":"A"},{"id":"310","name":"B"}]' > /tmp/loc-dup.json
LOCATIONS_FILE=/tmp/loc-dup.json php index.php >/dev/null; echo "exit=$? (duplicate id)"
printf '{"id":"310","name":"A"}' > /tmp/loc-obj.json
LOCATIONS_FILE=/tmp/loc-obj.json php index.php >/dev/null; echo "exit=$? (no array)"
printf '[{"id":"310","name":"A",' > /tmp/loc-broken.json
LOCATIONS_FILE=/tmp/loc-broken.json php index.php >/dev/null; echo "exit=$? (invalid JSON)"
printf '[{"id":"310","name":"Zentralmensa","address":{"street":"Staudingerweg 15"},"lat":49.99,"extra":{}}]' > /tmp/loc-extra.json
LOCATIONS_FILE=/tmp/loc-extra.json XML_CACHE_TTL=0 JSON_CACHE_TTL=0 php index.php --pretty 2>/dev/null \
  | php -r '$d=json_decode(stream_get_contents(STDIN)); echo "extra fields: ", json_encode($d->locations[0], JSON_UNESCAPED_UNICODE), " | unknown: ", json_encode(array_map(fn($l)=>$l->id, array_slice($d->locations,1))), PHP_EOL;'
echo "=== convert() edge cases"
cat > /tmp/edge.php <<'EOF'
<?php
require getenv('INDEX_PHP');
$cases = [
    'html' => '<html><body>Error</body></html>',
    'truncated' => '<DATAPACKET><ROWDATA><ROW DATUM="01.01.2027"',
    'xxe' => "<?xml version=\"1.0\"?>\n<!DOCTYPE x [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>\n<DATAPACKET><ROWDATA><ROW DATUM=\"11.12.2026\" VERBRAUCHSORT=\"310\" SPEISE=\"A\" AUSGABETEXT=\"&xxe;\"/></ROWDATA></DATAPACKET>",
    'xxe-element' => "<?xml version=\"1.0\"?>\n<!DOCTYPE x [<!ENTITY xxe SYSTEM \"file:///etc/passwd\">]>\n<DATAPACKET><X>&xxe;</X><ROWDATA/></DATAPACKET>",
    'empty' => '<DATAPACKET><ROWDATA/></DATAPACKET>',
    'unknown-loc' => '<DATAPACKET><ROWDATA><ROW DATUM="11.12.2026" VERBRAUCHSORT="999" SPEISE="A" AUSGABETEXT="Test" STUDIERENDE=" 0.00"/></ROWDATA></DATAPACKET>',
];
foreach ($cases as $name => $xml) {
    try {
        $d = convert($xml, null, null);
        echo "$name: ok, dishes=", count($d['dishes']), ' range=', json_encode($d['range']), ' warnings=', json_encode($d['warnings']);
        if ($d['dishes']) echo ' first=', json_encode($d['dishes'][0]['text']), ' price=', json_encode($d['dishes'][0]['prices']);
        echo PHP_EOL;
    } catch (FormatError $e) {
        echo "$name: FormatError: ", $e->getMessage(), PHP_EOL;
    }
}
EOF
php /tmp/edge.php
