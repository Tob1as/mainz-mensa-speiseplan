#!/usr/bin/env python3
"""Creates a GeoJSON file (RFC 7946) with the locations of the Studierendenwerk Mainz
canteens, e.g. for maps (Leaflet, OpenLayers, MapLibre, QGIS).

Part of the extras (extras/geojson-python), standalone, standard library only (Python >= 3.9).

Input: Speiseplan.json (object with "locations") or locations.json (array), as file or URL.
Output: one Point feature per place of a location (the Mensa-Blitz has several stops).

Usage:
    # from the published Speiseplan.json (default source) to stdout
    python3 speiseplan_geojson.py --pretty

    # from a local locations.json into a file
    python3 speiseplan_geojson.py -i ../locations.json -o locations.geojson

Exit codes: 0 ok (or output still up to date, see --max-age), 1 download/read error,
2 usage error (argparse), 3 invalid input.

On errors an existing output file is kept, otherwise a FeatureCollection without features
and "status": "error" is written. The output is identical to the PHP version
(extras/geojson-php).
"""

import argparse
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request

DEFAULT_SOURCE = "https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json"
USER_AGENT = "mainz-mensa-speiseplan (python geojson)"
MAX_BYTES = 10 * 1024 * 1024
TIMEOUT = 30
DEFAULT_MAX_AGE = 30 * 24 * 3600  # 30 days
ERROR_MESSAGE = "locations not available"


class FormatError(Exception):
    """The input is not a Speiseplan.json / locations.json."""


def is_url(s):
    return s.lower().startswith(("http://", "https://"))


def now_utc():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def read_source(source):
    """Returns the raw bytes of a file or URL (http/https only)."""
    if "://" in source and not is_url(source):
        raise OSError(f"unsupported source (http/https URL or local path only): {source}")
    if is_url(source):
        req = urllib.request.Request(source, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            data = res.read(MAX_BYTES + 1)
    else:
        with open(source, "rb") as f:
            data = f.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise FormatError(f"input larger than {MAX_BYTES} bytes")
    return data


def is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def reject_constant(name):
    raise ValueError(f"invalid number {name}")


def to_features(data, warnings):
    """Speiseplan.json / locations.json (parsed) -> list of GeoJSON features.
    Checks and messages are the same as in the PHP version."""
    if isinstance(data, list):
        locations = data
    elif isinstance(data, dict) and isinstance(data.get("locations"), list):
        locations = data["locations"]
    else:
        raise FormatError("expected locations.json (array) or Speiseplan.json (object with \"locations\")")

    features = []
    for i, loc in enumerate(locations):
        if not (isinstance(loc, dict) and isinstance(loc.get("id"), str) and loc["id"]):
            warnings.append(f"location {i}: no string \"id\", skipped")
            continue
        places = loc.get("places")
        if places is None:  # e.g. unknown locations in Speiseplan.json
            continue
        if not isinstance(places, list):
            warnings.append(f"location {loc['id']}: \"places\" is not an array, skipped")
            continue
        for n, place in enumerate(places, 1):
            c = place.get("coordinates") if isinstance(place, dict) else None
            if not (isinstance(c, dict) and is_number(c.get("lat")) and is_number(c.get("lon"))
                    and -90 <= c["lat"] <= 90 and -180 <= c["lon"] <= 180):
                warnings.append(f"location {loc['id']} place {n}: invalid coordinates, skipped")
                continue
            # location fields (without "places"), then the place fields (they win, except
            # "id" = location id); "name" of the place becomes "place", the coordinates
            # become the geometry
            props = {k: v for k, v in loc.items() if k != "places"}
            props["place"] = place.get("name")
            for k, v in place.items():
                if k not in ("id", "name", "coordinates"):
                    props[k] = v
            features.append({
                "type": "Feature",
                "id": loc["id"] if len(places) == 1 else f"{loc['id']}-{n}",
                "geometry": {"type": "Point", "coordinates": [c["lon"], c["lat"]]},
                "properties": props,
            })
    if not features:
        raise FormatError("no locations with coordinates")
    return features


def collection(features, source, error=None):
    return {
        "type": "FeatureCollection",
        "status": "error" if error else "ok",
        "error": error,
        "generated": now_utc(),
        "source": source,
        "features": features,
    }


def output_ok(path):
    """True if the existing output file is a GeoJSON with status "ok" (an error document
    must not count as up to date)."""
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f).get("status") == "ok"
    except (OSError, ValueError, AttributeError):
        return False


def main():
    p = argparse.ArgumentParser(description="Create a GeoJSON file with the canteen locations "
                                "from Speiseplan.json or locations.json.")
    p.add_argument("-i", "--input", metavar="FILE|URL",
                   help=f"Speiseplan.json or locations.json (default: $GEOJSON_SOURCE or {DEFAULT_SOURCE})")
    p.add_argument("-o", "--output", help="output file (default: stdout)")
    p.add_argument("--pretty", action="store_true", help="indented JSON")
    p.add_argument("--source-url", help="value for \"source\" (default: the input if it is a URL, otherwise null)")
    p.add_argument("--max-age", type=int, default=DEFAULT_MAX_AGE, metavar="SECONDS",
                   help="URL input only: keep an existing output file younger than this "
                   f"(default: {DEFAULT_MAX_AGE} = 30 days, 0 = always regenerate)")
    args = p.parse_args()

    source = args.input or os.environ.get("GEOJSON_SOURCE") or DEFAULT_SOURCE
    source_url = args.source_url if args.source_url is not None else (source if is_url(source) else None)

    if args.output and is_url(source) and args.max_age > 0 and os.path.exists(args.output):
        age = time.time() - os.path.getmtime(args.output)
        if age < args.max_age and output_ok(args.output):
            print(f"{args.output}: up to date ({int(age)} s < max-age {args.max_age} s), not regenerated",
                  file=sys.stderr)
            return 0

    warnings, rc = [], 0
    try:
        try:
            # strict UTF-8 and no NaN/Infinity, like PHP's json_decode
            data = json.loads(read_source(source).decode("utf-8"), parse_constant=reject_constant)
        except ValueError as e:  # JSONDecodeError, UnicodeDecodeError
            raise FormatError(f"invalid JSON: {e}") from e
        doc = collection(to_features(data, warnings), source_url)
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        print(f"ERROR: download/read failed: {e}", file=sys.stderr)
        doc, rc = None, 1
    except FormatError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        doc, rc = None, 3
    for w in warnings:
        print(f"WARNING: {w}", file=sys.stderr)

    if doc is None:
        # Keep an existing output file, otherwise output an empty FeatureCollection
        # with status "error" (the file is always available).
        if args.output and os.path.exists(args.output):
            print(f"{args.output}: kept (not overwritten)", file=sys.stderr)
            return rc
        doc = collection([], source_url, ERROR_MESSAGE)

    # indent=4 and the separators match PHP's json_encode (identical output of both versions)
    out = json.dumps(doc, ensure_ascii=False, indent=4 if args.pretty else None,
                     separators=None if args.pretty else (",", ":"))
    if args.output:
        tmp = args.output + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(out + "\n")
        os.replace(tmp, args.output)
        print(f"{args.output}: status {doc['status']}, {len(doc['features'])} features", file=sys.stderr)
    else:
        try:
            print(out)
        except BrokenPipeError:
            sys.stderr.close()
    return rc


if __name__ == "__main__":
    sys.exit(main())
