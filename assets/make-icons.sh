#!/bin/sh
# Creates the app icon: assets/icon.svg + PNGs (16-512 px, transparent background).
#
# The icon is a simple line drawing on a 32x32 grid (same as the inline favicon in
# html/index.html), all strokes 2.5 px wide, round line caps, colour #22c55e:
#
#   plate  circle, centre (16,16), radius 8
#   fork   left:  three tines (x 2.5 / 4 / 5.5) from y 5 down to y 10, joined by an arc
#          (radius 1.5) at the bottom, handle from (4,13) down to (4,27)
#   knife  right: blade curve from (28,5) bulging left to (28,14), handle down to (28,27)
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
done
