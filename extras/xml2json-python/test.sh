#!/bin/sh
# Tests of speiseplan_xml2json.py (needs network access to the Studierendenwerk).
# Run from this directory:
#   docker run --rm -v "$PWD:/work:ro" python:3-alpine sh /work/test.sh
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
