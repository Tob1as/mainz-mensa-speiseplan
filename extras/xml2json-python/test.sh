#!/bin/sh
# Tests of speiseplan_xml2json.py (needs network access to the Studierendenwerk).
# Run in extras/ (the script needs ../locations.json):
#   docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/xml2json-python/test.sh
set -u
cd "$(dirname "$0")"
echo "=== download -> file"
python3 speiseplan_xml2json.py -o /tmp/Speiseplan.json; echo "exit=$?"
ls -la /tmp/Speiseplan.json
echo "=== summary"
python3 - <<'EOF'
import json, collections
d = json.load(open("/tmp/Speiseplan.json", encoding="utf-8"))
print("version", d["version"], "| generated", d["generated"], "| lastModified", d["source"]["lastModified"])
print("range", d["range"], "| stats", d["stats"], "| warnings", d["warnings"])
print("per location:", dict(collections.Counter(x["location"] for x in d["dishes"])))
print("no price:", sum(1 for x in d["dishes"] if x["prices"]["students"] is None))
print("with nutrition:", [x["nutrition"] for x in d["dishes"] if x["nutrition"]][:2])
print(json.dumps(d["dishes"][0], ensure_ascii=False, indent=2))
EOF
echo "=== local file + pretty (head)"
python3 -c "import urllib.request;open('/tmp/in.xml','wb').write(urllib.request.urlopen('https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml').read())"
python3 speiseplan_xml2json.py -i /tmp/in.xml --pretty | head -n 8
echo "=== error cases"
echo '<html><body>Error</body></html>' > /tmp/bad1.xml
python3 speiseplan_xml2json.py -i /tmp/bad1.xml >/dev/null; echo "exit=$? (wrong root)"
printf '<DATAPACKET><ROWDATA><ROW DATUM="01.01.2027"' > /tmp/bad2.xml
python3 speiseplan_xml2json.py -i /tmp/bad2.xml >/dev/null; echo "exit=$? (truncated)"
printf '<?xml version="1.0"?>\n<!DOCTYPE x [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>\n<DATAPACKET><ROWDATA><ROW DATUM="11.12.2026" VERBRAUCHSORT="310" SPEISE="A" AUSGABETEXT="&xxe;"/></ROWDATA></DATAPACKET>' > /tmp/xxe.xml
python3 speiseplan_xml2json.py -i /tmp/xxe.xml; echo "exit=$? (XXE)"
printf '<DATAPACKET><ROWDATA/></DATAPACKET>' > /tmp/empty.xml
python3 speiseplan_xml2json.py -i /tmp/empty.xml; echo "exit=$? (empty, e.g. semester break)"
python3 speiseplan_xml2json.py -u https://nonexistent.invalid/x.xml; echo "exit=$? (download)"
python3 speiseplan_xml2json.py -i /nonexistent.xml; echo "exit=$? (missing file)"
echo "=== error JSON: existing output file is kept, otherwise status error"
cp /tmp/Speiseplan.json /tmp/keep.json
python3 speiseplan_xml2json.py -u https://nonexistent.invalid/x.xml -o /tmp/keep.json; echo "exit=$? (kept)"
cmp /tmp/Speiseplan.json /tmp/keep.json && echo "unchanged: yes"
rm -f /tmp/new.json
python3 speiseplan_xml2json.py -i /tmp/bad1.xml -o /tmp/new.json; echo "exit=$? (new file)"
python3 -c "import json;d=json.load(open('/tmp/new.json'));print(d['status'],d['error'],d['stats'],len(d['locations']),d['dishes'])"
python3 -c "import json;d=json.load(open('/tmp/Speiseplan.json'));print('ok doc:',d['status'],d['error'],list(d)[:4])"
echo "=== locations file"
LOCATIONS_FILE=/nonexistent.json python3 speiseplan_xml2json.py -i /tmp/in.xml | cut -c1-160; echo "(missing file, see exit below)"
LOCATIONS_FILE=/nonexistent.json python3 speiseplan_xml2json.py -i /tmp/in.xml >/dev/null 2>&1; echo "exit=$? (missing file)"
printf '[{"id":"310"}]' > /tmp/loc-noname.json
python3 speiseplan_xml2json.py -i /tmp/in.xml --locations /tmp/loc-noname.json >/dev/null; echo "exit=$? (no name)"
printf '[{"id":"310","name":"A"},{"id":"310","name":"B"}]' > /tmp/loc-dup.json
python3 speiseplan_xml2json.py -i /tmp/in.xml --locations /tmp/loc-dup.json >/dev/null; echo "exit=$? (duplicate id)"
printf '{"id":"310","name":"A"}' > /tmp/loc-obj.json
python3 speiseplan_xml2json.py -i /tmp/in.xml --locations /tmp/loc-obj.json >/dev/null; echo "exit=$? (no array)"
printf '[{"id":"310","name":"A",' > /tmp/loc-broken.json
python3 speiseplan_xml2json.py -i /tmp/in.xml --locations /tmp/loc-broken.json >/dev/null; echo "exit=$? (invalid JSON)"
printf '[{"id":"310","name":"Zentralmensa","address":{"street":"Staudingerweg 15"},"lat":49.99,"extra":{}}]' > /tmp/loc-extra.json
python3 speiseplan_xml2json.py -i /tmp/in.xml --locations /tmp/loc-extra.json 2>/dev/null \
  | python3 -c "import json,sys;d=json.load(sys.stdin);print('extra fields:',d['locations'][0],'| unknown:',[l['id'] for l in d['locations'][1:]])"
