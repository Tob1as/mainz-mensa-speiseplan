# Speiseplan XML -> JSON as web service (PHP + Apache, official image).
# Build context is extras/ (for locations.json), e.g. in this directory:
#   docker build -t ghcr.io/tob1as/mainz-mensa-speiseplan:xml2json-php -f Dockerfile ..
FROM docker.io/library/php:8-apache

LABEL org.opencontainers.image.source="https://github.com/Tob1as/mainz-mensa-speiseplan"

# Production php.ini (expose_php=Off, no error display), Apache on port 8080
# (runs as www-data, no root needed), no version in headers/error pages.
RUN mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
 && sed -ri 's/^Listen 80$/Listen 8080/' /etc/apache2/ports.conf \
 && sed -ri 's/<VirtualHost \*:80>/<VirtualHost *:8080>/' /etc/apache2/sites-available/000-default.conf \
 && printf 'ServerName localhost\nServerTokens Prod\nServerSignature Off\n' > /etc/apache2/conf-available/zz-speiseplan.conf \
 && a2enconf zz-speiseplan

COPY xml2json-php/index.php /var/www/html/index.php
# GeoJSON of the locations (extras/geojson-php): GET /geojson.php
COPY geojson-php/geojson.php /var/www/html/geojson.php
# outside the document root (not served directly)
COPY locations.json /var/www/locations.json

# Defaults, override with -e / environment (TTL in seconds, 0 = no cache).
ENV SPEISEPLAN_XML_URL="https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml" \
    XML_CACHE_TTL="900" \
    JSON_CACHE_TTL="900" \
    CACHE_DIR="/tmp/speiseplan-cache" \
    LOCATIONS_FILE="/var/www/locations.json" \
    GEOJSON_SOURCE="/var/www/locations.json"

USER www-data
EXPOSE 8080
