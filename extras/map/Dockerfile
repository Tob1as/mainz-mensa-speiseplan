# Map of the canteens (Leaflet + OpenStreetMap), static files served by NGINX.
# Build context is extras/ (like the other extras), e.g. in extras/:
#   docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:map -f map/Dockerfile .
FROM docker.io/nginxinc/nginx-unprivileged:alpine

LABEL org.opencontainers.image.title="Mainz Mensa Speiseplan – Map" \
      org.opencontainers.image.description="Map of the Studierendenwerk Mainz canteens (Leaflet + OpenStreetMap)" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.source="https://github.com/Tob1as/mainz-mensa-speiseplan"

# Settings of the map (env.js + CSP, see map/nginx/). Defaults: GitHub Pages of the project.
# Same variable names as in the other images / the Pages build. An empty GEOCODER_URL
# disables the address search; empty IMPRINT_URL / PRIVACY_URL = no link.
ENV GEOJSON_URL="https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson" \
    SPEISEPLAN_URL="https://tob1as.github.io/mainz-mensa-speiseplan/" \
    SOURCE_URL="https://github.com/Tob1as/mainz-mensa-speiseplan" \
    SOURCE_ICON="github" \
    GEOCODER_URL="https://nominatim.openstreetmap.org/search" \
    IMPRINT_URL="" \
    PRIVACY_URL=""

COPY map/nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY map/nginx/security-headers.conf.template /etc/nginx/templates/snippets/map-security-headers.conf.template
COPY map/html/ /usr/share/nginx/html/
