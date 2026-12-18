#!/usr/bin/env bash
# Builds the static site for GitHub / GitLab Pages.
#
#   1. copies html/ to $OUTPUT_DIR
#   2. downloads the menu XML next to the app ($OUTPUT_DIR/Speiseplan.xml);
#      if that fails, the copy from FALLBACK_XML_URL (e.g. the currently
#      deployed site) is used, otherwise the build fails
#      + converts exactly this XML to $OUTPUT_DIR/Speiseplan.json
#        (extras/xml2json-python, needs python3; skipped with a warning without it)
#      + creates $OUTPUT_DIR/locations.geojson from extras/locations.json
#        (extras/geojson-python, needs python3)
#   3. publishes and fills legal/imprint.html + legal/privacy.html (only if configured)
#   4. copies the map (extras/map/html) to $OUTPUT_DIR/map/ and writes its env.js
#      (relative URLs to the menu, locations.geojson and legal pages of this deployment,
#      source link); only if PAGES_MAP_ENABLE is not false
#   5. link row of all pages: menu app via env.js (map, source code, Privacy / Imprint),
#      legal pages via markers (same links); removes the map section of privacy.html
#      if the map is not published
#
# The committed html/ stays free of deployment specific content, so it can be
# used unchanged in the Docker image and by forks.
#
# Environment (all optional):
#   OUTPUT_DIR           output directory (default: public)
#   SPEISEPLAN_XML_URL   upstream XML (default: Studierendenwerk Mainz)
#   FALLBACK_XML_URL     used if the upstream download fails
#   PAGES_URL            base URL of the deployed site; "source" of locations.geojson
#                        becomes $PAGES_URL/Speiseplan.json (otherwise null)
#   IMPRINT_URL          footer link "Imprint" (e.g. imprint.html or external URL)
#   PRIVACY_URL          footer link "Privacy" (e.g. privacy.html or external URL)
#   IMPRINT_NAME IMPRINT_STREET IMPRINT_ZIP IMPRINT_CITY IMPRINT_COUNTRY
#   IMPRINT_EMAIL IMPRINT_PHONE IMPRINT_RESPONSIBLE
#                        contact fields of legal/imprint.html
#   HOSTING_PROVIDER     e.g. "GitHub Pages (GitHub, Inc.)"   (privacy.html)
#   HOSTING_PRIVACY_URL  privacy statement of the hosting provider (privacy.html)
#   SOURCE_URL           "Source code" link (default: GitHub URL from html/)
#   SOURCE_ICON          icon of that link: github (default) | gitlab
#   PAGES_MAP_ENABLE     publish the map under map/ (default: true; false|0|no|off = no map)
#   COUNTER_GROUPING     group dishes by counter (default: true; false|0|no|off = flat list,
#                        fallback if the Studierendenwerk changes its counters)
#
# Requires: bash, curl, python3 (for the JSON; without it only a basic XML check, no JSON).
set -euo pipefail
shopt -u patsub_replacement 2>/dev/null || true  # bash >= 5.2: no "&" magic in ${var//pat/rep}

cd "$(dirname "$0")/.."

OUTPUT_DIR="${OUTPUT_DIR:-public}"
SPEISEPLAN_XML_URL="${SPEISEPLAN_XML_URL:-https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml}"
FALLBACK_XML_URL="${FALLBACK_XML_URL:-}"
PAGES_URL="${PAGES_URL:-}"
SOURCE_URL="${SOURCE_URL:-}"
SOURCE_ICON="${SOURCE_ICON:-github}"
USER_AGENT="mainz-mensa-speiseplan (Pages build)"

case "$(printf '%s' "${PAGES_MAP_ENABLE:-true}" | tr '[:upper:]' '[:lower:]')" in
	true|1|yes|on) map_enabled="yes" ;;
	false|0|no|off) map_enabled="" ;;
	*) echo "invalid PAGES_MAP_ENABLE: $PAGES_MAP_ENABLE (true|false)" >&2; exit 1 ;;
esac
case "$(printf '%s' "${COUNTER_GROUPING:-true}" | tr '[:upper:]' '[:lower:]')" in
	true|1|yes|on) counter_grouping="true" ;;
	false|0|no|off) counter_grouping="false" ;;
	*) echo "invalid COUNTER_GROUPING: $COUNTER_GROUPING (true|false)" >&2; exit 1 ;;
esac
case "$SOURCE_ICON" in
	github|gitlab) ;;
	*) echo "unknown SOURCE_ICON: $SOURCE_ICON (github|gitlab)" >&2; exit 1 ;;
esac

# Source link as committed in html/index.html and legal/*.html.
DEFAULT_SOURCE_URL="https://github.com/Tob1as/mainz-mensa-speiseplan"

# GitLab logo (Simple Icons, CC0), replaces the GitHub logo for SOURCE_ICON=gitlab.
GITLAB_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m23.6004 9.5927-.0337-.0862L20.3.9814a.851.851 0 0 0-.3362-.405.8748.8748 0 0 0-.9997.0539.8748.8748 0 0 0-.29.4399l-2.2055 6.748H7.5375l-2.2057-6.748a.8573.8573 0 0 0-.29-.4412.8748.8748 0 0 0-.9997-.0537.8585.8585 0 0 0-.3362.4049L.4332 9.5015l-.0325.0862a6.0657 6.0657 0 0 0 2.0119 7.0105l.0113.0087.03.0213 4.976 3.7264 2.462 1.8633 1.4995 1.1321a1.0085 1.0085 0 0 0 1.2197 0l1.4995-1.1321 2.4619-1.8633 5.006-3.7489.0125-.01a6.0682 6.0682 0 0 0 2.0094-7.003z"/></svg>'

# Map icon (copy of assets/icon-map.svg, see assets/make-icons.sh) for the "Map" link.
MAP_ICON='<svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="map-icon-clip"><path d="M4 12 22 6 42 12 60 6V52L42 58 22 52 4 58Z"/></clipPath></defs><g clip-path="url(#map-icon-clip)"><rect width="64" height="64" fill="#f2efe9"/><path d="M0 40C8 36 16 38 22 44S30 64 30 64H0Z" fill="#add19e"/><path d="M50 0C44 18 58 30 50 64" fill="none" stroke="#aad3df" stroke-width="7"/><g fill="none" stroke-linecap="round"><path d="M0 32 64 24" stroke="#b8b0a2" stroke-width="6"/><path d="M0 32 64 24" stroke="#ffffff" stroke-width="4"/><path d="M14 64 34 0" stroke="#c8a26e" stroke-width="7"/><path d="M14 64 34 0" stroke="#fcd6a4" stroke-width="5"/></g><path d="M22 6 42 12V58L22 52Z" fill="#000000" fill-opacity=".08"/><path d="M22 6V52M42 12V58" stroke="#000000" stroke-opacity=".25" stroke-width="1.5"/></g><path d="M4 12 22 6 42 12 60 6V52L42 58 22 52 4 58Z" fill="none" stroke="#6b7280" stroke-width="2" stroke-linejoin="round"/><g fill="#22c55e"><path d="M32 38C32 38 21 26.5 21 17A11 11 0 0 1 43 17C43 26.5 32 38 32 38Z" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/></g><circle cx="32" cy="17" r="4.5" fill="#ffffff"/></svg>'

# Prints a warning (annotation on GitHub Actions, plain text elsewhere).
warn() {
	if [ "${GITHUB_ACTIONS:-}" = "true" ]; then echo "::warning::$*"; else echo "WARNING: $*"; fi
}

# Minimal HTML escaping so configured values cannot break the markup.
esc() {
	local s="$1"
	s="${s//&/&amp;}"
	s="${s//</&lt;}"
	s="${s//>/&gt;}"
	s="${s//\"/&quot;}"
	printf '%s' "$s"
}

# Escaping for a double-quoted JavaScript string (env.js).
js_esc() {
	local s="$1"
	s="${s//\\/\\\\}"
	s="${s//\"/\\\"}"
	s="${s//</\\u003c}"
	printf '%s' "$s"
}

# URL as seen from map/ (one level deeper): relative URLs get "../", absolute ones stay.
from_map_dir() {
	case "$1" in
		*://*|/*|mailto:*|"") printf '%s' "$1" ;;
		*) printf '../%s' "$1" ;;
	esac
}

# Literal (non-regex) replacement of all occurrences in a file.
replace_in_file() {
	local file="$1" search="$2" replacement="$3" content
	content="$(cat "$file")"
	content="${content//"$search"/"$replacement"}"
	printf '%s\n' "$content" > "$file"
}

# Replaces the content between two marker strings (markers are kept).
replace_block() {
	local file="$1" start="$2" end="$3" replacement="$4" content
	content="$(cat "$file")"
	if [[ "$content" != *"$start"*"$end"* ]]; then
		echo "markers $start ... $end not found in $file" >&2
		return 1
	fi
	printf '%s\n' "${content%%"$start"*}${start}${replacement}${end}${content#*"$end"}" > "$file"
}

# Checks that the file is a complete menu XML (root element DATAPACKET).
validate_xml() {
	local file="$1"
	[ -s "$file" ] || { echo "empty file" >&2; return 1; }
	if command -v python3 >/dev/null 2>&1; then
		python3 - "$file" <<-'EOF'
		import sys
		import xml.etree.ElementTree as ET
		try:
		    root = ET.parse(sys.argv[1]).getroot()
		except ET.ParseError as e:
		    sys.exit("invalid XML: " + str(e))
		if root.tag != "DATAPACKET":
		    sys.exit("unexpected root element: " + root.tag)
		print("XML ok, rows:", len(root.findall("./ROWDATA/ROW")))
		EOF
	else
		if ! grep -q '<DATAPACKET' "$file" || ! grep -q '</DATAPACKET>' "$file"; then
			echo "not a complete DATAPACKET XML" >&2
			return 1
		fi
		echo "XML ok (basic check)"
	fi
}

# Downloads + validates; the response headers are kept in $headers (Last-Modified).
headers="$(mktemp)"
trap 'rm -f "$headers"' EXIT
download_xml() {
	local url="$1" file="$2"
	curl -fsSL --retry 3 --retry-delay 10 --connect-timeout 10 --max-time 60 \
		-A "$USER_AGENT" -D "$headers" -o "$file" "$url" && validate_xml "$file"
}

# Last-Modified of the last response (after redirects).
last_modified() {
	grep -i '^last-modified:' "$headers" | tail -n 1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//' || true
}

# --- 1. site files ----------------------------------------------------------
rm -rf "$OUTPUT_DIR"
mkdir -p "$OUTPUT_DIR"
cp -R html/. "$OUTPUT_DIR/"
rm -f "$OUTPUT_DIR/Speiseplan.xml"   # never ship a local test copy

# --- 2. menu XML --------------------------------------------------------------
xml="$OUTPUT_DIR/Speiseplan.xml"
xml_last_modified=""
if download_xml "$SPEISEPLAN_XML_URL" "$xml"; then
	echo "XML source: upstream ($SPEISEPLAN_XML_URL)"
	xml_last_modified="$(last_modified)"
elif [ -n "$FALLBACK_XML_URL" ] && download_xml "$FALLBACK_XML_URL" "$xml"; then
	warn "Upstream XML not available, using fallback ($FALLBACK_XML_URL)"
	echo "XML source: fallback"
	# Last-Modified of the upstream is kept in the deployed JSON (the Pages header
	# would only be the deployment time).
	if command -v python3 >/dev/null 2>&1; then
		xml_last_modified="$(curl -fsSL --max-time 30 "${FALLBACK_XML_URL%.xml}.json" 2>/dev/null \
			| python3 -c 'import sys, json; print(json.load(sys.stdin)["source"]["lastModified"] or "")' 2>/dev/null || true)"
	fi
else
	if [ "${GITHUB_ACTIONS:-}" = "true" ]; then echo "::error::Could not download a valid Speiseplan.xml" >&2
	else echo "ERROR: Could not download a valid Speiseplan.xml" >&2; fi
	exit 1
fi

# JSON from exactly this XML (same state as Speiseplan.xml).
if command -v python3 >/dev/null 2>&1; then
	python3 extras/xml2json-python/speiseplan_xml2json.py -i "$xml" -o "$OUTPUT_DIR/Speiseplan.json" \
		--source-url "$SPEISEPLAN_XML_URL" ${xml_last_modified:+--last-modified "$xml_last_modified"}
	# GeoJSON of the locations (same data as "locations" in Speiseplan.json)
	python3 extras/geojson-python/speiseplan_geojson.py -i extras/locations.json \
		-o "$OUTPUT_DIR/locations.geojson" ${PAGES_URL:+--source-url "${PAGES_URL%/}/Speiseplan.json"}
else
	warn "python3 not found, Speiseplan.json and locations.geojson are not generated"
fi

# --- 3. legal pages -------------------------------------------------------------
imp="${IMPRINT_URL:-}"
pri="${PRIVACY_URL:-}"
legal_published=""

# Privacy page: only if a privacy URL is configured.
if [ -n "$pri" ]; then
	file="$OUTPUT_DIR/privacy.html"
	cp legal/privacy.html "$file"
	replace_in_file "$file" "{{HOSTING_PROVIDER}}" "$(esc "${HOSTING_PROVIDER:-}")"
	replace_in_file "$file" "{{HOSTING_PRIVACY_URL}}" "$(esc "${HOSTING_PRIVACY_URL:-}")"
	# The map section only applies if the map is published.
	[ -z "$map_enabled" ] && replace_block "$file" "<!-- MAP_PRIVACY" "<!-- /MAP_PRIVACY -->" " (map not published) -->"
	legal_published="yes"
	echo "privacy.html: published (map section: $([ -n "$map_enabled" ] && echo yes || echo no))"
else
	echo "privacy.html: skipped (PRIVACY_URL not set)"
fi

# Imprint page: only if an imprint URL AND at least one contact field is set
# (IMPRINT_URL alone may point to an existing external imprint).
have_fields=""
for key in IMPRINT_NAME IMPRINT_STREET IMPRINT_ZIP IMPRINT_CITY \
           IMPRINT_COUNTRY IMPRINT_EMAIL IMPRINT_PHONE IMPRINT_RESPONSIBLE; do
	[ -n "${!key:-}" ] && have_fields="yes"
done
if [ -n "$imp" ] && [ -n "$have_fields" ]; then
	file="$OUTPUT_DIR/imprint.html"
	cp legal/imprint.html "$file"
	for key in IMPRINT_NAME IMPRINT_STREET IMPRINT_ZIP IMPRINT_CITY \
	           IMPRINT_COUNTRY IMPRINT_EMAIL IMPRINT_PHONE IMPRINT_RESPONSIBLE; do
		replace_in_file "$file" "{{$key}}" "$(esc "${!key:-}")"
	done
	legal_published="yes"
	echo "imprint.html: published and filled"
else
	echo "imprint.html: skipped (IMPRINT_URL not set, or no IMPRINT_* fields provided)"
fi

[ -n "$legal_published" ] && cp legal/legal.js "$OUTPUT_DIR/legal.js"

# --- 4. map -----------------------------------------------------------------------
# Same files as the Docker image of extras/map; settings via env.js (see config.js there).
if [ -n "$map_enabled" ]; then
	map_dir="$OUTPUT_DIR/map"
	mkdir -p "$map_dir"
	cp -R extras/map/html/. "$map_dir/"
	rm -rf "$map_dir/vendor"   # never ship a locally self-hosted Leaflet copy (map uses unpkg.com)
	{
		echo "// Generated by ci/build-pages.sh: data of this deployment (overrides the defaults in config.js)."
		echo "window.MAINZMAP_ENV = {"
		# without locations.geojson (no python3) the default (GitHub Pages) is used
		[ -f "$OUTPUT_DIR/locations.geojson" ] && echo '	geojsonUrl: "../locations.geojson",'
		echo '	speiseplanUrl: "../",'
		echo "	sourceUrl: \"$(js_esc "${SOURCE_URL:-$DEFAULT_SOURCE_URL}")\","
		echo "	sourceIcon: \"$(js_esc "$SOURCE_ICON")\","
		echo "	imprintUrl: \"$(js_esc "$(from_map_dir "$imp")")\","
		echo "	privacyUrl: \"$(js_esc "$(from_map_dir "$pri")")\""
		echo "};"
	} > "$map_dir/env.js"
	# Pages cannot set HTTP headers -> CSP as meta tag (frame-ancestors is not possible there).
	map_csp="default-src 'none'; script-src 'self' https://unpkg.com; style-src 'self' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org https://unpkg.com; connect-src 'self' https://tob1as.github.io https://nominatim.openstreetmap.org; base-uri 'none'; form-action 'none'"
	replace_in_file "$map_dir/index.html" "<!-- PAGES_CSP -->" "<meta http-equiv=\"Content-Security-Policy\" content=\"$map_csp\">"
	echo "map: published in $map_dir/"
else
	echo "map: skipped (PAGES_MAP_ENABLE=$PAGES_MAP_ENABLE)"
fi

# --- 5. link row of all pages (index.html + legal pages) ------------------------------
# Menu app: links via env.js (same keys as the environment variables of the Docker image).
{
	echo "// Generated by ci/build-pages.sh: footer links and settings of this deployment."
	echo "window.SPEISEPLAN_ENV = {"
	echo "	mapUrl: \"$([ -n "$map_enabled" ] && echo "map/")\","
	echo "	sourceUrl: \"$(js_esc "${SOURCE_URL:-$DEFAULT_SOURCE_URL}")\","
	echo "	sourceIcon: \"$(js_esc "$SOURCE_ICON")\","
	echo "	imprintUrl: \"$(js_esc "$imp")\","
	echo "	privacyUrl: \"$(js_esc "$pri")\","
	echo "	counterGrouping: \"$counter_grouping\""
	echo "};"
} > "$OUTPUT_DIR/env.js"
# Legal pages: each link is an <li> at a marker; the separators come from CSS, so missing links leave no gaps.
map_item=""
[ -n "$map_enabled" ] && map_item="<li><a href=\"map/\">$MAP_ICON <span data-i18n=\"map\">Map</span></a></li>"
# order on all pages: menu, map, source code, privacy, imprint
legal_items=""
[ -n "$pri" ] && legal_items="<li><a href=\"$(esc "$pri")\" rel=\"noopener noreferrer\"><span data-i18n=\"privacy\">Privacy</span></a></li>"
[ -n "$imp" ] && legal_items="$legal_items<li><a href=\"$(esc "$imp")\" rel=\"noopener noreferrer\"><span data-i18n=\"imprint\">Imprint</span></a></li>"
for file in "$OUTPUT_DIR"/imprint.html "$OUTPUT_DIR"/privacy.html; do
	[ -f "$file" ] || continue
	replace_in_file "$file" "<!-- MAP_LINK -->" "$map_item"
	replace_in_file "$file" "<!-- LEGAL_LINKS -->" "$legal_items"
	if [ -n "$SOURCE_URL" ]; then
		replace_in_file "$file" "href=\"$DEFAULT_SOURCE_URL\"" "href=\"$(esc "$SOURCE_URL")\""
	fi
	if [ "$SOURCE_ICON" = "gitlab" ]; then
		replace_block "$file" "<!-- SOURCE_ICON -->" "<!-- /SOURCE_ICON -->" "$GITLAB_ICON"
		replace_in_file "$file" "<span data-source-name>GitHub</span>" "<span data-source-name>GitLab</span>"
	fi
done
echo "links: map=$([ -n "$map_enabled" ] && echo true || echo false) imprint=$([ -n "$imp" ] && echo true || echo false) privacy=$([ -n "$pri" ] && echo true || echo false)"
echo "source link: ${SOURCE_URL:-$DEFAULT_SOURCE_URL} (icon: $SOURCE_ICON)"

echo "site built in $OUTPUT_DIR/:"
ls -la "$OUTPUT_DIR"
