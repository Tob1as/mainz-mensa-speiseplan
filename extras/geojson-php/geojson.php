<?php
/**
 * Canteen locations as GeoJSON (RFC 7946) — single file, no dependencies.
 *
 * Web:  GET /geojson.php   GeoJSON (compact)      GET /geojson.php?pretty   (indented)
 * CLI:  php geojson.php [--pretty]                (GeoJSON to stdout, messages to stderr)
 *
 * Input: Speiseplan.json (object with "locations") or locations.json (array), as URL or
 * local path. Output: one Point feature per place of a location (the Mensa-Blitz has
 * several stops). The output is identical to extras/geojson-python.
 *
 * Configuration (environment variables):
 *   GEOJSON_SOURCE     URL (http/https) or local path (default: Speiseplan.json on GitHub Pages)
 *   GEOJSON_CACHE_TTL  seconds the GeoJSON of a URL source is reused (default 2592000 = 30 days,
 *                      0 = no cache); local files are read on every request
 *   CACHE_DIR          cache directory (default: <system temp>/speiseplan-cache)
 *
 * If the source is not available (or invalid), an expired cached GeoJSON is used. Without
 * cache the response is still HTTP 200 with a FeatureCollection without features and
 * "status": "error". Browsers may cache the response for one day (ETag/Last-Modified).
 *
 * Requires PHP >= 8.1 with OpenSSL (for https sources).
 */

declare(strict_types=1);

namespace Speiseplan\GeoJson;

const DEFAULT_SOURCE = 'https://tob1as.github.io/mainz-mensa-speiseplan/Speiseplan.json';
const USER_AGENT = 'mainz-mensa-speiseplan (php geojson)';
const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT = 30;
const DEFAULT_TTL = 30 * 24 * 3600; // 30 days
const BROWSER_MAX_AGE = 24 * 3600;   // 1 day, so corrections arrive faster than the server cache
const ERROR_MESSAGE = 'locations not available';

// JSON_PRESERVE_ZERO_FRACTION: 6.0 instead of 6 (same output as the Python version).
const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR;

/** Source not reachable / not readable. */
final class FetchError extends \RuntimeException {}
/** Source is not a Speiseplan.json / locations.json. */
final class FormatError extends \RuntimeException {}

function log_msg(string $msg): void
{
    file_put_contents('php://stderr', $msg . PHP_EOL);
}

function config(): array
{
    $source = getenv('GEOJSON_SOURCE') ?: DEFAULT_SOURCE;
    $ttl = getenv('GEOJSON_CACHE_TTL');
    if ($ttl === false || trim($ttl) === '') {
        $ttl = DEFAULT_TTL;
    } elseif (preg_match('/^\d+$/', trim($ttl))) {
        $ttl = (int) trim($ttl);
    } else {
        log_msg("WARNING: invalid GEOJSON_CACHE_TTL='$ttl', using " . DEFAULT_TTL);
        $ttl = DEFAULT_TTL;
    }
    $dir = rtrim(getenv('CACHE_DIR') ?: sys_get_temp_dir() . '/speiseplan-cache', '/');
    return [
        'source' => $source,
        'ttl' => $ttl,
        'dir' => $dir,
        // own cache file per source, so changing the source invalidates the cache
        'file' => $dir . '/geojson-' . substr(sha1($source), 0, 12) . '.json',
    ];
}

function is_url(string $s): bool
{
    return (bool) preg_match('#^https?://#i', $s);
}

// ---------------------------------------------------------------------------
// Reading the source
// ---------------------------------------------------------------------------

function read_source(string $source): string
{
    if (str_contains($source, '://') && !is_url($source)) {
        throw new FetchError("unsupported source (http/https URL or local path only): $source");
    }
    if (!is_url($source)) {
        $data = @file_get_contents($source, false, null, 0, MAX_BYTES + 1);
        if ($data === false) {
            throw new FetchError("cannot read $source");
        }
    } else {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'header' => 'User-Agent: ' . USER_AGENT . "\r\nAccept: application/json",
                'timeout' => TIMEOUT,
                'follow_location' => 1,
                'max_redirects' => 3,
                'ignore_errors' => true, // read the status of HTTP errors ourselves
            ],
            'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
        ]);
        error_clear_last();
        $fp = @fopen($source, 'rb', false, $ctx);
        if ($fp === false) {
            throw new FetchError('download failed: ' . (error_get_last()['message'] ?? 'unknown error'));
        }
        try {
            $meta = stream_get_meta_data($fp);
            $data = stream_get_contents($fp, MAX_BYTES + 1);
            $timedOut = stream_get_meta_data($fp)['timed_out'] ?? false;
        } finally {
            fclose($fp);
        }
        if ($timedOut || $data === false) {
            throw new FetchError('download timed out');
        }
        $status = 0; // after redirects only the last response counts
        foreach ($meta['wrapper_data'] ?? [] as $line) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $line, $m)) {
                $status = (int) $m[1];
            }
        }
        if ($status !== 200) {
            throw new FetchError("HTTP $status");
        }
    }
    if (strlen($data) > MAX_BYTES) {
        throw new FormatError('input larger than ' . MAX_BYTES . ' bytes');
    }
    return $data;
}

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

function is_number(mixed $v): bool
{
    return is_int($v) || is_float($v);
}

/**
 * Speiseplan.json / locations.json (raw JSON) -> list of GeoJSON features.
 * Decoded as objects, so empty {} stay {}. Checks and messages as in the Python version.
 */
function to_features(string $json, array &$warnings): array
{
    try {
        $data = json_decode($json, false, 512, JSON_THROW_ON_ERROR);
    } catch (\JsonException $e) {
        throw new FormatError('invalid JSON: ' . $e->getMessage());
    }
    if (is_array($data)) {
        $locations = $data;
    } elseif ($data instanceof \stdClass && is_array($data->locations ?? null)) {
        $locations = $data->locations;
    } else {
        throw new FormatError('expected locations.json (array) or Speiseplan.json (object with "locations")');
    }

    $features = [];
    foreach ($locations as $i => $loc) {
        if (!($loc instanceof \stdClass) || !is_string($loc->id ?? null) || $loc->id === '') {
            $warnings[] = "location $i: no string \"id\", skipped";
            continue;
        }
        $places = $loc->places ?? null;
        if ($places === null) { // e.g. unknown locations in Speiseplan.json
            continue;
        }
        if (!is_array($places)) {
            $warnings[] = "location {$loc->id}: \"places\" is not an array, skipped";
            continue;
        }
        foreach ($places as $k => $place) {
            $n = $k + 1;
            $c = $place instanceof \stdClass ? ($place->coordinates ?? null) : null;
            if (!($c instanceof \stdClass) || !is_number($c->lat ?? null) || !is_number($c->lon ?? null)
                || $c->lat < -90 || $c->lat > 90 || $c->lon < -180 || $c->lon > 180) {
                $warnings[] = "location {$loc->id} place $n: invalid coordinates, skipped";
                continue;
            }
            // location fields (without "places"), then the place fields (they win, except
            // "id" = location id); "name" of the place becomes "place", the coordinates
            // become the geometry
            $props = new \stdClass();
            foreach (get_object_vars($loc) as $key => $v) {
                if ($key !== 'places') {
                    $props->{$key} = $v;
                }
            }
            $props->place = $place->name ?? null;
            foreach (get_object_vars($place) as $key => $v) {
                if ($key !== 'id' && $key !== 'name' && $key !== 'coordinates') {
                    $props->{$key} = $v;
                }
            }
            $features[] = [
                'type' => 'Feature',
                'id' => count($places) === 1 ? $loc->id : "{$loc->id}-$n",
                'geometry' => ['type' => 'Point', 'coordinates' => [$c->lon, $c->lat]],
                'properties' => $props,
            ];
        }
    }
    if (!$features) {
        throw new FormatError('no locations with coordinates');
    }
    return $features;
}

function collection(array $features, ?string $source, ?string $error = null): array
{
    return [
        'type' => 'FeatureCollection',
        'status' => $error === null ? 'ok' : 'error',
        'error' => $error,
        'generated' => gmdate('Y-m-d\TH:i:s\Z'),
        'source' => $source,
        'features' => $features,
    ];
}

function pretty(string $json): string
{
    // decoded as objects, so empty {} stay {} (same output as the Python version)
    return json_encode(json_decode($json, false, 512, JSON_THROW_ON_ERROR), JSON_FLAGS | JSON_PRETTY_PRINT);
}

/** Source -> compact GeoJSON string. */
function build(string $source): string
{
    $warnings = [];
    try {
        $features = to_features(read_source($source), $warnings);
    } finally {
        foreach ($warnings as $w) {
            log_msg("WARNING: $w");
        }
    }
    return json_encode(collection($features, is_url($source) ? $source : null), JSON_FLAGS);
}

// ---------------------------------------------------------------------------
// Cache: URL sources only (local files are small and read on every request)
// ---------------------------------------------------------------------------

/**
 * Returns ['json' => string, 'cache' => LOCAL|HIT|MISS|STALE, 'mtime' => int, 'etag' => string].
 * @throws FetchError|FormatError if no data is available at all
 */
function get_geojson(array $cfg): array
{
    $source = $cfg['source'];
    if (!is_url($source)) {
        $json = build($source);
        // weak ETag from the input file: same input -> same features ("generated" differs)
        return ['json' => $json, 'cache' => 'LOCAL', 'mtime' => (int) @filemtime($source),
            'etag' => 'W/"' . sha1_file($source) . '"'];
    }

    $file = $cfg['file'];
    $fresh = static fn (): bool => $cfg['ttl'] > 0 && is_file($file) && (time() - (int) filemtime($file)) < $cfg['ttl'];
    $cached = static fn (string $status): array => [
        'json' => (string) file_get_contents($file), 'cache' => $status, 'mtime' => (int) filemtime($file),
        'etag' => 'W/"' . sha1_file($file) . '"'];

    if ($fresh()) {
        return $cached('HIT');
    }
    $lock = null;
    if ($cfg['ttl'] > 0) {
        if (!is_dir($cfg['dir']) && !@mkdir($cfg['dir'], 0700, true) && !is_dir($cfg['dir'])) {
            log_msg("WARNING: could not create cache directory {$cfg['dir']}");
        }
        // Only one request refreshes the cache; others wait and then reuse it.
        $lock = @fopen($file . '.lock', 'c');
        if ($lock) {
            flock($lock, LOCK_EX);
            clearstatcache();
        }
    }
    try {
        if ($fresh()) {
            return $cached('HIT');
        }
        try {
            $json = build($source);
        } catch (FetchError|FormatError $e) {
            if ($cfg['ttl'] > 0 && is_file($file)) { // stale-if-error
                log_msg('WARNING: ' . $e->getMessage() . " ($source), using cached GeoJSON");
                return $cached('STALE');
            }
            throw $e;
        }
        if ($cfg['ttl'] > 0) {
            $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
            if (@file_put_contents($tmp, $json) === false || !@rename($tmp, $file)) {
                @unlink($tmp);
                log_msg("WARNING: could not write cache file $file");
            }
        }
        return ['json' => $json, 'cache' => 'MISS', 'mtime' => time(), 'etag' => 'W/"' . sha1($json) . '"'];
    } finally {
        if ($lock) {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }
}

function error_json(?string $source): string
{
    return json_encode(collection([], $source !== null && is_url($source) ? $source : null, ERROR_MESSAGE), JSON_FLAGS);
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

function run_cli(array $argv): int
{
    $prettyOut = in_array('--pretty', $argv, true);
    $cfg = config();
    try {
        $res = get_geojson($cfg);
        $rc = 0;
    } catch (FetchError|FormatError $e) {
        log_msg('ERROR: ' . $e->getMessage());
        // always output GeoJSON (same document as the Python version)
        $res = ['json' => error_json($cfg['source']), 'cache' => 'ERROR'];
        $rc = $e instanceof FormatError ? 3 : 1;
    }
    echo ($prettyOut ? pretty($res['json']) : $res['json']), PHP_EOL;
    $count = count(json_decode($res['json'], true)['features'] ?? []);
    log_msg("cache: {$res['cache']}, features: $count");
    return $rc;
}

function run_web(): void
{
    header('Content-Type: application/geo+json');
    header('X-Content-Type-Options: nosniff');
    header('Access-Control-Allow-Origin: *'); // public data: usable from any web app
    header_remove('X-Powered-By');

    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($method === 'OPTIONS') {
        header('Access-Control-Allow-Methods: GET, HEAD');
        http_response_code(204);
        return;
    }
    if ($method !== 'GET' && $method !== 'HEAD') {
        header('Allow: GET, HEAD');
        http_response_code(405);
        echo json_encode(['error' => 'method not allowed'], JSON_FLAGS);
        return;
    }

    $source = null;
    try {
        $cfg = config();
        $source = $cfg['source'];
        $res = get_geojson($cfg);
    } catch (\Throwable $e) {
        // The GeoJSON is always available: HTTP 200 with "status": "error" (same document as
        // the Python version). Details only in the log, not in the public response.
        $known = $e instanceof FetchError || $e instanceof FormatError;
        log_msg('ERROR: ' . ($known ? $e->getMessage() : (string) $e));
        header('Cache-Control: no-store');
        header('X-Cache: ERROR');
        $json = error_json($source);
        echo isset($_GET['pretty']) ? pretty($json) : $json;
        return;
    }

    header('Cache-Control: ' . ($res['cache'] === 'STALE' ? 'no-cache' : 'public, max-age=' . BROWSER_MAX_AGE));
    header('ETag: ' . $res['etag']);
    if ($res['mtime'] > 0) {
        header('Last-Modified: ' . gmdate('D, d M Y H:i:s', $res['mtime']) . ' GMT');
    }
    header('X-Cache: ' . $res['cache']);
    $inm = $_SERVER['HTTP_IF_NONE_MATCH'] ?? '';
    if ($inm !== '' && in_array($res['etag'], array_map('trim', explode(',', $inm)), true)) {
        http_response_code(304);
        return;
    }
    echo isset($_GET['pretty']) ? pretty($res['json']) : $res['json'];
}

// Run only when called directly (not when included, e.g. by tests).
if (get_included_files()[0] !== __FILE__) {
    return;
}
if (PHP_SAPI === 'cli') {
    exit(run_cli($argv));
}
run_web();
