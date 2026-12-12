# Image for speiseplan_xml2json.py (example).
# Writes the JSON to /data (mount a local directory there).
FROM docker.io/library/python:3-alpine

LABEL org.opencontainers.image.source="https://github.com/Tob1as/mainz-mensa-speiseplan"

COPY --chmod=0755 speiseplan_xml2json.py /usr/local/bin/speiseplan_xml2json.py

# Non-root; on Linux start with --user "$(id -u):$(id -g)" to write into the mounted directory.
USER 65534:65534
WORKDIR /data

ENTRYPOINT ["python3", "/usr/local/bin/speiseplan_xml2json.py"]
CMD ["-o", "/data/Speiseplan.json"]
