#!/usr/bin/env python3
"""Converts the Studierendenwerk Mainz menu XML (Speiseplan.xml) to JSON.

Part of the extras (extras/xml2json-python), standard library only (Python >= 3.9).

Usage:
    # download from the Studierendenwerk and write JSON
    python3 speiseplan_xml2json.py -o Speiseplan.json

    # convert a local file, pretty-printed to stdout
    python3 speiseplan_xml2json.py -i Speiseplan.xml --pretty

    # in the Pages build (ci/build-pages.sh) it could run after the download:
    python3 speiseplan_xml2json.py -i "$OUTPUT_DIR/Speiseplan.xml" -o "$OUTPUT_DIR/Speiseplan.json"

Exit codes: 0 ok, 1 download/read error, 2 usage error (argparse), 3 invalid XML / unexpected format.

The cleanup follows html/app.js (parseXml): ISO dates, numeric prices,
internal rows and duplicates removed, codes as list, Mensa-Blitz split
from location 446, unknown locations kept.
"""

import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

DEFAULT_URL = "https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml"
USER_AGENT = "mainz-mensa-speiseplan (python xml2json)"
MAX_BYTES = 10 * 1024 * 1024  # upstream is ~0.3 MB; protects against huge responses
TIMEOUT = 30
SCHEMA_VERSION = 1

# Canteens in display order (VERBRAUCHSORT; "446b" = Mensa-Blitz, see location_key()).
LOCATIONS = [
    ("310", "Zentralmensa"),
    ("312", "Mensaria"),
    ("370", "Mensa Bambus"),
    ("425", "Mensa ReWi"),
    ("340", "Mensa K3"),
    ("360", "Mensa Bingen"),
    ("446b", "Mensa-Blitz"),
    ("446", "Food-Truck"),
    ("447", "Döner-Mobil"),
]

# Internal rows: catering events, write-offs, kitchen preparation lists.
IGNORED_COUNTERS = re.compile(r"^(Veranstaltung|Warenabschreibung|Auswahltheke)", re.IGNORECASE)

# Attributes the converter relies on (from METADATA/FIELDS of the XML).
EXPECTED_FIELDS = {
    "DATUM", "VERBRAUCHSORT", "TYP", "SPEISE", "AUSGABETEXT", "AUSGABETEXTENGL",
    "MENUEKENNZTEXT", "ZSNUMMERN", "STUDIERENDE", "BEDIENSTETE", "REZHINWEISE", "AUSVERKAUFT",
}

NUTRITION_KEYS = {"kj": "kj", "kcal": "kcal", "e": "protein_g", "f": "fat_g", "k": "carbs_g", "b": "fibre_g"}


class FormatError(Exception):
    """The XML is not the expected menu format."""


def fetch(url):
    """Downloads the XML. Returns (bytes, Last-Modified header or None)."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/xml"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
        data = res.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise FormatError(f"response larger than {MAX_BYTES} bytes")
        length = res.headers.get("Content-Length")
        if length and length.isdigit() and int(length) != len(data):
            raise FormatError(f"incomplete download ({len(data)} of {length} bytes)")
        return data, res.headers.get("Last-Modified")


def clean_text(s):
    return re.sub(r"\s+", " ", s or "").strip()


def parse_price(s):
    try:
        v = float((s or "").strip())
    except ValueError:
        return None
    return v if v > 0 else None  # 0.00 = no price


def parse_nutrition(s):
    """'kJ 2602, Kcal 622, E 39g, F 21g, K 72g, B 8g' -> dict, or {'raw': s} if unknown."""
    s = clean_text(s)
    if not s:
        return None
    out = {}
    for part in s.split(","):
        m = re.fullmatch(r"\s*(\S+)\s+([\d.,]+)\s*g?\s*", part)
        key = NUTRITION_KEYS.get(m.group(1).lower()) if m else None
        if not key:
            return {"raw": s}
        num = float(m.group(2).replace(",", "."))
        out[key] = int(num) if num.is_integer() else num
    return out


def is_sold_out(s):
    s = clean_text(s).lower()
    return s != "" and s not in ("0", "n", "nein", "no", "false")


def location_key(verbrauchsort, typ):
    if verbrauchsort == "446" and 500 <= typ < 600:
        return "446b"
    return verbrauchsort


def parse_date(s):
    m = re.fullmatch(r"(\d{2})\.(\d{2})\.(\d{4})", (s or "").strip())
    if not m:
        return None
    try:
        return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
    except ValueError:
        return None


def convert(xml_bytes, source_url=None, last_modified=None):
    """Parses the XML and returns the JSON document (dict)."""
    # xml.etree does not resolve external entities (no XXE); expat >= 2.4.1
    # (Python 3.9+) also limits entity expansion ("billion laughs").
    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError as e:
        raise FormatError(f"invalid XML: {e}") from e
    if root.tag != "DATAPACKET":
        raise FormatError(f"unexpected root element: {root.tag}")

    warnings = []
    fields = {f.get("FieldName") for f in root.iterfind("./METADATA/FIELDS/FIELD")}
    missing = EXPECTED_FIELDS - fields
    if fields and missing:
        warnings.append(f"fields missing in METADATA: {', '.join(sorted(missing))}")

    dishes, seen, skipped = [], set(), 0
    for row in root.iterfind("./ROWDATA/ROW"):
        a = lambda name: row.get(name, "")  # noqa: E731 - missing attribute -> ""
        text_de = clean_text(a("AUSGABETEXT"))
        counter = clean_text(a("SPEISE"))
        date = parse_date(a("DATUM"))
        if not text_de or not date or IGNORED_COUNTERS.match(counter):
            skipped += 1
            continue
        try:
            typ = int(a("TYP"))
        except ValueError:
            typ = 0
        loc = location_key(a("VERBRAUCHSORT").strip(), typ)
        key = (date, loc, counter, text_de, a("STUDIERENDE").strip())
        if key in seen:  # exact duplicates
            skipped += 1
            continue
        seen.add(key)
        flags = [f.strip().lower() for f in a("MENUEKENNZTEXT").split(",")]
        vegan = "vegan" in flags
        dishes.append({
            "date": date,
            "location": loc,
            "counter": re.sub(r"^[A-Z]_", "", counter),  # "Y_Eintopf" -> "Eintopf"
            "type": typ,
            "text": {"de": text_de, "en": clean_text(a("AUSGABETEXTENGL")) or text_de},
            "codes": [c.strip() for c in a("ZSNUMMERN").split(",") if c.strip()],
            "vegan": vegan,
            "vegetarian": vegan or "veggi" in flags,
            "prices": {"students": parse_price(a("STUDIERENDE")), "others": parse_price(a("BEDIENSTETE"))},
            "nutrition": parse_nutrition(a("REZHINWEISE")),
            "soldOut": is_sold_out(a("AUSVERKAUFT")),
        })

    dishes.sort(key=lambda d: d["date"])  # stable: keeps the XML order within a day
    known = {lid for lid, _ in LOCATIONS}
    locations = [{"id": lid, "name": name} for lid, name in LOCATIONS]
    for lid in sorted({d["location"] for d in dishes} - known):
        locations.append({"id": lid, "name": None})
        warnings.append(f"unknown location: {lid}")
    dates = [d["date"] for d in dishes]

    return {
        "version": SCHEMA_VERSION,
        "generated": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "source": {"url": source_url, "lastModified": last_modified},
        "range": {"from": min(dates), "to": max(dates)} if dates else None,
        "locations": locations,
        "dishes": dishes,
        "stats": {"rows": len(dishes) + skipped, "dishes": len(dishes), "skipped": skipped},
        "warnings": warnings,
    }


def main():
    p = argparse.ArgumentParser(description="Convert Speiseplan.xml (Studierendenwerk Mainz) to JSON.")
    src = p.add_mutually_exclusive_group()
    src.add_argument("-i", "--input", help="local XML file (default: download from --url)")
    src.add_argument("-u", "--url", default=DEFAULT_URL, help=f"XML URL (default: {DEFAULT_URL})")
    p.add_argument("-o", "--output", help="output file (default: stdout)")
    p.add_argument("--pretty", action="store_true", help="indented JSON")
    p.add_argument("--source-url", help="value for source.url (default: the URL or input file)")
    p.add_argument("--last-modified", help="value for source.lastModified, e.g. the Last-Modified "
                   "header of a separate download (default: from the download, none for -i)")
    args = p.parse_args()

    try:
        if args.input:
            with open(args.input, "rb") as f:
                xml_bytes, source, last_modified = f.read(MAX_BYTES + 1), args.input, None
            if len(xml_bytes) > MAX_BYTES:
                raise FormatError(f"file larger than {MAX_BYTES} bytes")
        else:
            xml_bytes, last_modified = fetch(args.url)
            source = args.url
        doc = convert(xml_bytes, args.source_url or source, args.last_modified or last_modified)
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        print(f"ERROR: download/read failed: {e}", file=sys.stderr)
        return 1
    except FormatError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 3

    for w in doc["warnings"]:
        print(f"WARNING: {w}", file=sys.stderr)
    # indent=4 and the separators match PHP's json_encode (identical output of both versions)
    out = json.dumps(doc, ensure_ascii=False, indent=4 if args.pretty else None,
                     separators=None if args.pretty else (",", ":"))
    if args.output:
        # write to a temp file first, so a failed run never leaves a broken JSON
        tmp = args.output + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(out + "\n")
        os.replace(tmp, args.output)
        s = doc["stats"]
        print(f"{args.output}: {s['dishes']} dishes ({s['skipped']} rows skipped), "
              f"range {doc['range']['from'] if doc['range'] else '-'} .. {doc['range']['to'] if doc['range'] else '-'}",
              file=sys.stderr)
    else:
        try:
            print(out)
        except BrokenPipeError:  # e.g. "| head"
            sys.stderr.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
