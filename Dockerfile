FROM docker.io/nginxinc/nginx-unprivileged:alpine AS production

ARG BUILD_DATE
ARG VCS_REF
ARG VERSION

LABEL org.opencontainers.image.authors="Tobias Hargesheimer <docker@ison.ws>" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      org.opencontainers.image.revision="${VCS_REF}" \
      org.opencontainers.image.title="Mainz Mensa Speiseplan" \
      org.opencontainers.image.description="Unofficial client-side menu viewer for the Studierendenwerk Mainz canteens (NGINX serves the app and proxies/caches the XML)" \
      org.opencontainers.image.documentation="https://github.com/Tob1as/mainz-mensa-speiseplan/blob/main/README.md" \
      org.opencontainers.image.base.name="docker.io/nginxinc/nginx-unprivileged:alpine" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.url="ghcr.io/tob1as/mainz-mensa-speiseplan:latest" \
      org.opencontainers.image.source="https://github.com/Tob1as/mainz-mensa-speiseplan"

# Upstream XML and cache time (used by the nginx template, see nginx/).
# MAP_URL / IMPRINT_URL / PRIVACY_URL: optional footer links ("" = no link);
# SOURCE_URL / SOURCE_ICON: "Source code" link (same defaults as the map image).
# COUNTER_GROUPING: "false" = dishes not grouped by counter (fallback if the
# Studierendenwerk changes its counters, see DEVELOPMENT.md "Counters").
# NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 lets the entrypoint export the DNS
# servers of /etc/resolv.conf as NGINX_LOCAL_RESOLVERS.
ENV SPEISEPLAN_XML_URL="https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml" \
    XML_CACHE_TTL="3600" \
    MAP_URL="" \
    SOURCE_URL="https://github.com/Tob1as/mainz-mensa-speiseplan" \
    SOURCE_ICON="github" \
    IMPRINT_URL="" \
    PRIVACY_URL="" \
    COUNTER_GROUPING="true" \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS="1"

COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY html/ /usr/share/nginx/html/
