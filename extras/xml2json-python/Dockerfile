# Image for speiseplan_xml2json.py (example).
# Writes the JSON to /data (mount a local directory there).
# Build context is extras/ (for locations.json), e.g. in this directory:
#   docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-python -f Dockerfile ..
FROM docker.io/library/python:3-alpine

LABEL org.opencontainers.image.source="https://github.com/Tob1as/mainz-mensa-speiseplan"

COPY --chmod=0755 xml2json-python/speiseplan_xml2json.py /usr/local/bin/speiseplan_xml2json.py
# GeoJSON of the locations (extras/geojson-python), use with --entrypoint speiseplan_geojson.py
COPY --chmod=0755 geojson-python/speiseplan_geojson.py /usr/local/bin/speiseplan_geojson.py
# no --chmod here: it would also apply to the created directory (not searchable for nobody)
COPY locations.json /usr/local/share/mainz-mensa-speiseplan/locations.json

# Canteen list (override by mounting your own file and setting this variable); the GeoJSON
# script reads it directly (no download).
ENV LOCATIONS_FILE="/usr/local/share/mainz-mensa-speiseplan/locations.json" \
    GEOJSON_SOURCE="/usr/local/share/mainz-mensa-speiseplan/locations.json"

# Non-root; on Linux start with --user "$(id -u):$(id -g)" to write into the mounted directory.
USER 65534:65534
WORKDIR /data

ENTRYPOINT ["python3", "/usr/local/bin/speiseplan_xml2json.py"]
CMD ["-o", "/data/Speiseplan.json"]
