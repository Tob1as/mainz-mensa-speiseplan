#!/bin/sh
# Creates the app icon: assets/icon.svg + PNGs (16-512 px, transparent background),
# and a food truck variant: assets/icon-foodtruck.svg + PNGs (e.g. map markers for
# mobile locations like Food-Truck / Döner-Mobil, the plain icon for canteens).
#
# The icon is a simple line drawing on a 32x32 grid (same as the inline favicon in
# html/index.html), all strokes 2.5 px wide, round line caps, colour #22c55e:
#
#   plate  circle, centre (16,16), radius 8
#   fork   left:  three tines (x 2.5 / 4 / 5.5) from y 5 down to y 10, joined by an arc
#          (radius 1.5) at the bottom, handle from (4,13) down to (4,27)
#   knife  right: blade curve from (28,5) bulging left to (28,14), handle down to (28,27)
#
# Food truck (64x64 grid, strokes 3 px, round caps/joins, same colour), side view facing left.
# The truck is drawn facing right and mirrored (translate(64 0) scale(-1 1), x -> 64 - x);
# the app icon is not mirrored (fork stays left, knife right). Coordinates before mirroring:
#
#   body   box x 5..43, y 12..46, corner radius 3; bottom line interrupted by the wheels
#   cab    from (43,22) to (51,22), windscreen down to (59,31), front down to y 46
#   window in the cab, (46,25) (50.5,25) (55.5,31) (46,31)
#   wheels circles r 5 at (16,47) and (50,47)
#   icon   the app icon above, scaled 0.9 and centred on the mirrored box (x 21..59, centre 40)
#
# Map icon (64x64, links to the map): a folded map (three panels) in OpenStreetMap colours
# with a location pin on top. Reusable for other map projects: the pin colour is a single
# attribute (PIN_COLOR, default the app colour; e.g. PIN_COLOR="#dc2626" for red).
#
#   map    outline (4,12) (22,6) (42,12) (60,6) (60,52) (42,58) (22,52) (4,58), stroke 2 #6b7280
#   inside clipped to the outline: land #f2efe9, park #add19e, river #aad3df,
#          road white with casing, main road #fcd6a4 with casing, shaded middle panel, fold lines
#   pin    drop shape, tip at (32,38), head centre (32,17) radius 11, white outline and dot
#
# Usage (from the repository root):
#   sh assets/make-icons.sh                      # needs rsvg-convert (librsvg)
#   docker run --rm -v "$PWD:/src" -w /src alpine sh assets/make-icons.sh
#   PIN_COLOR="#dc2626" sh assets/make-icons.sh   # map icon with a red pin
#
# The favicon in html/index.html (data: URI) must be updated by hand if the drawing changes.
set -eu

cd "$(dirname "$0")"

COLOR="#22c55e"
PIN_COLOR="${PIN_COLOR:-$COLOR}"
SIZES="16 32 48 64 128 256 512"

# --- SVG ----------------------------------------------------------------------
cat > icon.svg <<EOF
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
	<title>Mainz Mensa Speiseplan</title>
	<!-- Plate with fork (left) and knife (right); same drawing as the favicon in html/index.html. -->
	<g fill="none" stroke="${COLOR}" stroke-width="2.5" stroke-linecap="round">
		<circle cx="16" cy="16" r="8"/>
		<path d="M4 5v8M2.5 5v5a1.5 1.5 0 0 0 3 0V5M4 13v14M28 5c-2 2-2 7 0 9v13"/>
	</g>
</svg>
EOF
echo "written: icon.svg"

cat > icon-foodtruck.svg <<EOF
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
	<title>Mainz Mensa Speiseplan – food truck</title>
	<!-- Food truck (side view, facing left) with the app icon (plate, fork, knife) on the box; see make-icons.sh. -->
	<g fill="none" stroke="${COLOR}" stroke-linecap="round" stroke-linejoin="round">
		<g stroke-width="3" transform="translate(64 0) scale(-1 1)">
			<path d="M5 46V15a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v31M43 22h8l8 9v15M46 25h4.5l5 6H46z"/>
			<path d="M5 46h5M22 46h22M56 46h3"/>
			<circle cx="16" cy="47" r="5"/>
			<circle cx="50" cy="47" r="5"/>
		</g>
		<g stroke-width="2.8" transform="translate(26.275 14.6) scale(0.9)">
			<circle cx="16" cy="16" r="8"/>
			<path d="M4 5v8M2.5 5v5a1.5 1.5 0 0 0 3 0V5M4 13v14M28 5c-2 2-2 7 0 9v13"/>
		</g>
	</g>
</svg>
EOF
echo "written: icon-foodtruck.svg"

cat > icon-map.svg <<EOF
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
	<title>Map</title>
	<!-- Folded map in OpenStreetMap colours with a location pin; see make-icons.sh.
	     Reuse: only the fill of the group "pin" sets the pin colour. -->
	<defs>
		<clipPath id="map-shape">
			<path d="M4 12 22 6 42 12 60 6V52L42 58 22 52 4 58Z"/>
		</clipPath>
	</defs>
	<g clip-path="url(#map-shape)">
		<rect width="64" height="64" fill="#f2efe9"/>
		<path d="M0 40C8 36 16 38 22 44S30 64 30 64H0Z" fill="#add19e"/>
		<path d="M50 0C44 18 58 30 50 64" fill="none" stroke="#aad3df" stroke-width="7"/>
		<g fill="none" stroke-linecap="round">
			<path d="M0 32 64 24" stroke="#b8b0a2" stroke-width="6"/>
			<path d="M0 32 64 24" stroke="#ffffff" stroke-width="4"/>
			<path d="M14 64 34 0" stroke="#c8a26e" stroke-width="7"/>
			<path d="M14 64 34 0" stroke="#fcd6a4" stroke-width="5"/>
		</g>
		<path d="M22 6 42 12V58L22 52Z" fill="#000000" fill-opacity=".08"/>
		<path d="M22 6V52M42 12V58" stroke="#000000" stroke-opacity=".25" stroke-width="1.5"/>
	</g>
	<path d="M4 12 22 6 42 12 60 6V52L42 58 22 52 4 58Z" fill="none" stroke="#6b7280" stroke-width="2" stroke-linejoin="round"/>
	<g id="pin" fill="${PIN_COLOR}">
		<path d="M32 38C32 38 21 26.5 21 17A11 11 0 0 1 43 17C43 26.5 32 38 32 38Z" stroke="#ffffff" stroke-width="2.5" stroke-linejoin="round"/>
	</g>
	<circle cx="32" cy="17" r="4.5" fill="#ffffff"/>
</svg>
EOF
echo "written: icon-map.svg (pin colour ${PIN_COLOR})"

# --- PNG ----------------------------------------------------------------------
if ! command -v rsvg-convert >/dev/null 2>&1; then
	if command -v apk >/dev/null 2>&1; then
		apk add --no-cache rsvg-convert >/dev/null 2>&1 || apk add --no-cache librsvg >/dev/null
	else
		echo "rsvg-convert not found (package librsvg2-bin / librsvg), PNGs not created" >&2
		exit 1
	fi
fi
for s in $SIZES; do
	rsvg-convert -w "$s" -h "$s" icon.svg -o "icon-$s.png"
	echo "written: icon-$s.png"
	rsvg-convert -w "$s" -h "$s" icon-foodtruck.svg -o "icon-foodtruck-$s.png"
	echo "written: icon-foodtruck-$s.png"
	rsvg-convert -w "$s" -h "$s" icon-map.svg -o "icon-map-$s.png"
	echo "written: icon-map-$s.png"
done
