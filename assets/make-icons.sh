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
# Usage (from the repository root):
#   sh assets/make-icons.sh                      # needs rsvg-convert (librsvg)
#   docker run --rm -v "$PWD:/src" -w /src alpine sh assets/make-icons.sh
#
# The favicon in html/index.html (data: URI) must be updated by hand if the drawing changes.
set -eu

cd "$(dirname "$0")"

COLOR="#22c55e"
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
done
