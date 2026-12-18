<?php
/**
 * Speiseplan XML -> JSON (Studierendenwerk Mainz) — single file, no dependencies.
 *
 * Web:  GET /            JSON (compact)      GET /?pretty   JSON (indented)
 * CLI:  php index.php [--pretty]             (JSON to stdout, messages to stderr)
 *
 * Configuration (environment variables):
 *   SPEISEPLAN_XML_URL  upstream XML (default: Studierendenwerk Mainz), http(s) only
 *   XML_CACHE_TTL       seconds the downloaded XML is reused   (default 900, 0 = no cache)
 *   JSON_CACHE_TTL      seconds the generated JSON is reused   (default 900, 0 = no cache)
 *   CACHE_DIR           cache directory (default: <system temp>/speiseplan-cache)
 *   LOCATIONS_FILE      canteen list (default: ../locations.json = extras/locations.json)
 *
 * If the upstream is not available (or returns invalid XML), an expired cached
 * XML/JSON is used instead (only if it exists, i.e. TTL > 0) and a warning is
 * added. Without any cache the response is still HTTP 200 with a JSON document
 * "status": "error", "error": "menu not available", the locations and no dishes
 * (identical to the Python version).
 *
 * Output format: same as speiseplan_xml2json.py (version 1). The cleanup follows
 * html/app.js: ISO dates, numeric prices, internal rows and duplicates removed,
 * codes as list, Mensa-Blitz split from location 446, unknown locations kept.
 *
 * Requires PHP >= 8.1 with SimpleXML and OpenSSL (both in the official images).
 */

declare(strict_types=1);

const DEFAULT_URL = 'https://www.studierendenwerk-mainz.de/speiseplan/Speiseplan.xml';
const USER_AGENT = 'mainz-mensa-speiseplan (php xml2json)';
const MAX_BYTES = 10 * 1024 * 1024; // upstream is ~0.3 MB
const TIMEOUT = 30;
const SCHEMA_VERSION = 1;
const ERROR_MESSAGE = 'menu not available';

// Canteens in display order: maintained only in extras/locations.json (shared with the
// Python version). "446b" = Mensa-Blitz, see location_key(). Default path: next to this
// file's directory (repository layout; Docker: /var/www/locations.json), override with
// LOCATIONS_FILE.

// Internal rows: catering events, write-offs, kitchen preparation lists.
const IGNORED_COUNTERS = '/^(Veranstaltung|Warenabschreibung|Auswahltheke)/i';

// Attributes the converter relies on (from METADATA/FIELDS of the XML).
const EXPECTED_FIELDS = [
    'DATUM', 'VERBRAUCHSORT', 'TYP', 'SPEISE', 'MENSA', 'AUSGABETEXT', 'AUSGABETEXTENGL',
    'MENUEKENNZTEXT', 'ZSNUMMERN', 'STUDIERENDE', 'BEDIENSTETE', 'REZHINWEISE', 'AUSVERKAUFT',
];

const NUTRITION_KEYS = ['kj' => 'kj', 'kcal' => 'kcal', 'e' => 'protein_g', 'f' => 'fat_g', 'k' => 'carbs_g', 'b' => 'fibre_g'];

// JSON_PRESERVE_ZERO_FRACTION: 6.0 instead of 6 (same output as the Python version).
const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR;

/** Upstream not reachable / HTTP error. */
final class FetchError extends RuntimeException {}
/** Response is not the expected menu XML. */
final class FormatError extends RuntimeException {}
/** Locations file missing or invalid (installation/configuration error). */
final class LocationsError extends RuntimeException {}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function env_ttl(string $name, int $default): int
{
    $v = getenv($name);
    if ($v === false || trim($v) === '') {
        return $default;
    }
    if (!preg_match('/^\d+$/', trim($v))) {
        log_msg("WARNING: invalid $name='$v', using $default");
        return $default;
    }
    return (int) trim($v);
}

function config(): array
{
    $url = configured_url();
    if (!preg_match('#^https?://#i', $url)) {
        throw new FetchError('SPEISEPLAN_XML_URL must start with http:// or https://');
    }
    $dir = getenv('CACHE_DIR') ?: sys_get_temp_dir() . '/speiseplan-cache';
    return [
        'url' => $url,
        'xml_ttl' => env_ttl('XML_CACHE_TTL', 900),
        'json_ttl' => env_ttl('JSON_CACHE_TTL', 900),
        // one set of cache files per URL, so changing the URL invalidates the cache
        'prefix' => rtrim($dir, '/') . '/' . substr(sha1($url), 0, 12),
        'dir' => rtrim($dir, '/'),
    ];
}

function log_msg(string $msg): void
{
    // stderr in CLI and in the web server (Docker: container log)
    file_put_contents('php://stderr', $msg . PHP_EOL);
}

// ---------------------------------------------------------------------------
// Cache helpers
// ---------------------------------------------------------------------------

function is_fresh(string $file, int $ttl): bool
{
    return $ttl > 0 && is_file($file) && (time() - (int) filemtime($file)) < $ttl;
}

/** Writes atomically (temp file + rename); cache errors are logged, never fatal. */
function cache_write(string $file, string $data): void
{
    $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@file_put_contents($tmp, $data) === false || !@rename($tmp, $file)) {
        @unlink($tmp);
        log_msg("WARNING: could not write cache file $file");
    }
}

// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

/**
 * Downloads the XML. Returns ['status' => 200|304, 'body' => string, 'lastModified' => ?string].
 */
function fetch(string $url, ?string $ifModifiedSince): array
{
    $headers = ['User-Agent: ' . USER_AGENT, 'Accept: application/xml'];
    if ($ifModifiedSince) {
        $headers[] = 'If-Modified-Since: ' . $ifModifiedSince;
    }
    $ctx = stream_context_create([
        'http' => [
            'method' => 'GET',
            'header' => implode("\r\n", $headers),
            'timeout' => TIMEOUT,
            'follow_location' => 1,
            'max_redirects' => 3,
            'ignore_errors' => true, // read status/body of HTTP errors ourselves
        ],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);

    error_clear_last();
    $fp = @fopen($url, 'rb', false, $ctx);
    if ($fp === false) {
        throw new FetchError('download failed: ' . (error_get_last()['message'] ?? 'unknown error'));
    }
    try {
        $meta = stream_get_meta_data($fp);
        $body = stream_get_contents($fp, MAX_BYTES + 1);
        $timedOut = stream_get_meta_data($fp)['timed_out'] ?? false;
    } finally {
        fclose($fp);
    }
    if ($timedOut) {
        throw new FetchError('download timed out');
    }

    // Response headers; after redirects only the last response counts.
    $status = 0;
    $h = [];
    foreach ($meta['wrapper_data'] ?? [] as $line) {
        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $line, $m)) {
            $status = (int) $m[1];
            $h = [];
        } elseif (str_contains($line, ':')) {
            [$k, $v] = explode(':', $line, 2);
            $h[strtolower(trim($k))] = trim($v);
        }
    }

    if ($status === 304) {
        return ['status' => 304, 'body' => '', 'lastModified' => $h['last-modified'] ?? $ifModifiedSince];
    }
    if ($status !== 200) {
        throw new FetchError("HTTP $status");
    }
    if ($body === false || strlen($body) > MAX_BYTES) {
        throw new FormatError('response empty or larger than ' . MAX_BYTES . ' bytes');
    }
    if (isset($h['content-length']) && ctype_digit($h['content-length']) && (int) $h['content-length'] !== strlen($body)) {
        throw new FormatError('incomplete download (' . strlen($body) . ' of ' . $h['content-length'] . ' bytes)');
    }
    return ['status' => 200, 'body' => $body, 'lastModified' => $h['last-modified'] ?? null];
}

// ---------------------------------------------------------------------------
// Conversion
// ---------------------------------------------------------------------------

function clean_text(string $s): string
{
    $r = preg_replace('/\s+/u', ' ', $s);
    return trim($r ?? preg_replace('/\s+/', ' ', $s)); // fallback for invalid UTF-8
}

function parse_price(string $s): ?float
{
    $s = trim($s);
    if (!is_numeric($s)) {
        return null;
    }
    $v = (float) $s;
    return $v > 0 ? $v : null; // 0.00 = no price
}

/** "kJ 2602, Kcal 622, E 39g, F 21g, K 72g, B 8g" -> array, or ['raw' => ...] if unknown. */
function parse_nutrition(string $s): ?array
{
    $s = clean_text($s);
    if ($s === '') {
        return null;
    }
    $out = [];
    foreach (explode(',', $s) as $part) {
        if (!preg_match('/^\s*(\S+)\s+([\d.,]+)\s*g?\s*$/', $part, $m)
            || !isset(NUTRITION_KEYS[strtolower($m[1])])) {
            return ['raw' => $s];
        }
        $num = (float) str_replace(',', '.', $m[2]);
        $out[NUTRITION_KEYS[strtolower($m[1])]] = floor($num) === $num ? (int) $num : $num;
    }
    return $out;
}

function is_sold_out(string $s): bool
{
    $s = strtolower(clean_text($s));
    return $s !== '' && !in_array($s, ['0', 'n', 'nein', 'no', 'false'], true);
}

function location_key(string $verbrauchsort, int $typ): string
{
    return ($verbrauchsort === '446' && $typ >= 500 && $typ < 600) ? '446b' : $verbrauchsort;
}

function parse_date(string $s): ?string
{
    if (!preg_match('/^(\d{2})\.(\d{2})\.(\d{4})$/', trim($s), $m) || !checkdate((int) $m[2], (int) $m[1], (int) $m[3])) {
        return null;
    }
    return "$m[3]-$m[2]-$m[1]";
}

/**
 * Parses the XML and returns the JSON document (array).
 * $locations: result of load_locations() (default: loaded from the default file).
 */
function convert(string $xml, ?string $sourceUrl, ?string $lastModified, ?array $locations = null): array
{
    $locations ??= load_locations();
    // No LIBXML_NOENT: entities are not substituted, external entities are not
    // loaded (libxml >= 2.9); LIBXML_NONET forbids any network access.
    $prev = libxml_use_internal_errors(true);
    try {
        $root = simplexml_load_string($xml, SimpleXMLElement::class, LIBXML_NONET | LIBXML_COMPACT);
        $errors = libxml_get_errors();
        libxml_clear_errors();
    } finally {
        libxml_use_internal_errors($prev);
    }
    if ($root === false) {
        $e = $errors[0] ?? null;
        throw new FormatError('invalid XML' . ($e ? ': ' . trim($e->message) . " (line $e->line)" : ''));
    }
    if ($root->getName() !== 'DATAPACKET') {
        throw new FormatError('unexpected root element: ' . $root->getName());
    }
    // Entities that were not substituted (e.g. XXE attempts) are reported as errors.
    foreach ($errors as $e) {
        if ($e->level >= LIBXML_ERR_ERROR) {
            throw new FormatError('invalid XML: ' . trim($e->message) . " (line $e->line)");
        }
    }

    $warnings = [];
    $fields = [];
    foreach ($root->METADATA->FIELDS->FIELD ?? [] as $f) {
        $fields[] = (string) $f['FieldName'];
    }
    $missing = array_diff(EXPECTED_FIELDS, $fields);
    if ($fields && $missing) {
        sort($missing);
        $warnings[] = 'fields missing in METADATA: ' . implode(', ', $missing);
    }

    $dishes = [];
    $seen = [];
    $skipped = 0;
    foreach ($root->ROWDATA->ROW ?? [] as $row) {
        $a = static fn (string $name): string => isset($row[$name]) ? (string) $row[$name] : '';
        $textDe = clean_text($a('AUSGABETEXT'));
        $counter = clean_text($a('SPEISE'));
        $date = parse_date($a('DATUM'));
        if ($textDe === '' || $date === null || preg_match(IGNORED_COUNTERS, $counter)) {
            $skipped++;
            continue;
        }
        $typ = ctype_digit(trim($a('TYP'))) ? (int) trim($a('TYP')) : 0;
        $loc = location_key(trim($a('VERBRAUCHSORT')), $typ);
        $key = implode("\x1f", [$date, $loc, $counter, $textDe, trim($a('STUDIERENDE'))]);
        if (isset($seen[$key])) { // exact duplicates
            $skipped++;
            continue;
        }
        $seen[$key] = true;
        $flags = array_map(static fn ($f) => strtolower(trim($f)), explode(',', $a('MENUEKENNZTEXT')));
        $vegan = in_array('vegan', $flags, true);
        $textEn = clean_text($a('AUSGABETEXTENGL'));
        $kitchen = clean_text($a('MENSA'));
        $dishes[] = [
            'date' => $date,
            'location' => $loc,
            'counter' => preg_replace('/^[A-Z]_/', '', $counter), // "Y_Eintopf" -> "Eintopf"
            'type' => $typ,
            'kitchen' => $kitchen !== '' ? $kitchen : null, // producing kitchen (per-kg prices, see README)
            'text' => ['de' => $textDe, 'en' => $textEn !== '' ? $textEn : $textDe],
            'codes' => array_values(array_filter(array_map('trim', explode(',', $a('ZSNUMMERN'))), 'strlen')),
            'vegan' => $vegan,
            'vegetarian' => $vegan || in_array('veggi', $flags, true),
            'prices' => ['students' => parse_price($a('STUDIERENDE')), 'others' => parse_price($a('BEDIENSTETE'))],
            'nutrition' => parse_nutrition($a('REZHINWEISE')),
            'soldOut' => is_sold_out($a('AUSVERKAUFT')),
        ];
    }

    usort($dishes, static fn ($x, $y) => strcmp($x['date'], $y['date'])); // stable since PHP 8.0

    $known = array_map(static fn ($l) => $l->id, $locations);
    $unknown = array_diff(array_unique(array_column($dishes, 'location')), $known);
    sort($unknown);
    foreach ($unknown as $id) {
        $locations[] = ['id' => $id, 'name' => null];
        $warnings[] = "unknown location: $id";
    }

    return [
        'version' => SCHEMA_VERSION,
        'status' => 'ok',
        'error' => null,
        'generated' => gmdate('Y-m-d\TH:i:s\Z'),
        'source' => ['url' => $sourceUrl, 'lastModified' => $lastModified],
        'range' => $dishes ? ['from' => $dishes[0]['date'], 'to' => $dishes[count($dishes) - 1]['date']] : null,
        'locations' => $locations,
        'dishes' => $dishes,
        'stats' => ['rows' => count($dishes) + $skipped, 'dishes' => count($dishes), 'skipped' => $skipped],
        'warnings' => $warnings,
    ];
}

/**
 * JSON document if no menu is available: same structure, no dishes, status "error".
 * The message is generic (details go to the log) and identical to the Python version.
 * $locations: from load_locations(), [] if the locations file itself is the problem.
 */
function error_doc(?string $sourceUrl, array $locations): array
{
    return [
        'version' => SCHEMA_VERSION,
        'status' => 'error',
        'error' => ERROR_MESSAGE,
        'generated' => gmdate('Y-m-d\TH:i:s\Z'),
        'source' => ['url' => $sourceUrl, 'lastModified' => null],
        'range' => null,
        'locations' => $locations,
        'dishes' => [],
        'stats' => ['rows' => 0, 'dishes' => 0, 'skipped' => 0],
        'warnings' => [],
    ];
}

function configured_url(): string
{
    return getenv('SPEISEPLAN_XML_URL') ?: DEFAULT_URL;
}

/**
 * Reads the locations file: JSON array of objects with string "id" and "name", in
 * display order. Additional fields are copied unchanged into the JSON output (decoded
 * as objects, so e.g. an empty {} stays {}). Checks and messages as in the Python version.
 * @throws LocationsError
 */
function load_locations(?string $file = null): array
{
    $file = $file ?? (getenv('LOCATIONS_FILE') ?: dirname(__DIR__) . '/locations.json');
    $raw = @file_get_contents($file);
    if ($raw === false) {
        throw new LocationsError("locations file: cannot read $file");
    }
    try {
        $data = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
    } catch (JsonException $e) {
        throw new LocationsError("locations file: invalid JSON in $file: " . $e->getMessage());
    }
    if (!is_array($data) || !$data) {
        throw new LocationsError("locations file: expected a non-empty JSON array ($file)");
    }
    $ids = [];
    foreach ($data as $i => $loc) {
        if (!($loc instanceof stdClass) || !is_string($loc->id ?? null) || $loc->id === ''
            || !is_string($loc->name ?? null)) {
            throw new LocationsError("locations file: entry $i needs string \"id\" and \"name\" ($file)");
        }
        if (isset($ids[$loc->id])) {
            throw new LocationsError("locations file: duplicate id {$loc->id} ($file)");
        }
        $ids[$loc->id] = true;
    }
    return $data;
}

// ---------------------------------------------------------------------------
// Cached pipeline: JSON cache -> XML cache -> download
// ---------------------------------------------------------------------------

/**
 * Returns ['json' => string (compact), 'cache' => HIT|MISS|STALE, 'age' => seconds].
 * @throws FetchError|FormatError if no data is available at all
 */
function get_json(array $cfg, array $locations): array
{
    $jsonFile = $cfg['prefix'] . '.json';
    $xmlFile = $cfg['prefix'] . '.xml';
    $metaFile = $cfg['prefix'] . '.meta.json';
    $useCache = $cfg['xml_ttl'] > 0 || $cfg['json_ttl'] > 0;

    if (is_fresh($jsonFile, $cfg['json_ttl'])) {
        return ['json' => (string) file_get_contents($jsonFile), 'cache' => 'HIT', 'age' => time() - (int) filemtime($jsonFile)];
    }

    $lock = null;
    if ($useCache) {
        if (!is_dir($cfg['dir']) && !@mkdir($cfg['dir'], 0700, true) && !is_dir($cfg['dir'])) {
            log_msg("WARNING: could not create cache directory {$cfg['dir']}");
        }
        // Only one request refreshes the cache; others wait and then reuse it.
        $lock = @fopen($cfg['prefix'] . '.lock', 'c');
        if ($lock) {
            flock($lock, LOCK_EX);
            clearstatcache();
            if (is_fresh($jsonFile, $cfg['json_ttl'])) {
                flock($lock, LOCK_UN);
                fclose($lock);
                return ['json' => (string) file_get_contents($jsonFile), 'cache' => 'HIT', 'age' => time() - (int) filemtime($jsonFile)];
            }
        }
    }

    try {
        $meta = is_file($metaFile) ? (json_decode((string) file_get_contents($metaFile), true) ?: []) : [];
        $status = 'MISS';
        try {
            if (is_fresh($xmlFile, $cfg['xml_ttl'])) {
                $doc = convert((string) file_get_contents($xmlFile), $cfg['url'], $meta['lastModified'] ?? null, $locations);
                $status = 'XML-HIT';
            } else {
                $ims = ($cfg['xml_ttl'] > 0 && is_file($xmlFile)) ? ($meta['lastModified'] ?? null) : null;
                $res = fetch($cfg['url'], $ims);
                if ($res['status'] === 304) {
                    touch($xmlFile); // unchanged upstream -> cache is fresh again
                    $doc = convert((string) file_get_contents($xmlFile), $cfg['url'], $res['lastModified'], $locations);
                } else {
                    $doc = convert($res['body'], $cfg['url'], $res['lastModified'], $locations); // validates before caching
                    if ($cfg['xml_ttl'] > 0) {
                        cache_write($xmlFile, $res['body']);
                        cache_write($metaFile, json_encode(['url' => $cfg['url'], 'lastModified' => $res['lastModified']], JSON_FLAGS));
                    }
                }
            }
        } catch (FetchError|FormatError $e) {
            // stale-if-error: expired XML cache, then expired JSON cache
            log_msg('WARNING: ' . $e->getMessage() . ' (' . $cfg['url'] . ')');
            if (is_file($xmlFile)) {
                $doc = convert((string) file_get_contents($xmlFile), $cfg['url'], $meta['lastModified'] ?? null, $locations);
                $doc['warnings'][] = 'upstream not available, using cached XML from '
                    . gmdate('Y-m-d\TH:i:s\Z', (int) filemtime($xmlFile));
                $status = 'STALE';
            } elseif (is_file($jsonFile)) {
                // decoded as objects, so empty {} (e.g. in location fields) stay {}
                $doc = json_decode((string) file_get_contents($jsonFile), false, 512, JSON_THROW_ON_ERROR);
                $doc->warnings[] = 'upstream not available, using cached JSON';
                return ['json' => json_encode($doc, JSON_FLAGS), 'cache' => 'STALE', 'age' => 0];
            } else {
                throw $e;
            }
        }

        $json = json_encode($doc, JSON_FLAGS);
        if ($cfg['json_ttl'] > 0 && $status !== 'STALE') {
            cache_write($jsonFile, $json);
        }
        return ['json' => $json, 'cache' => $status, 'age' => 0];
    } finally {
        if ($lock) {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }
}

function pretty(string $json): string
{
    // decoded as objects, so empty {} stay {} (same output as the Python version)
    return json_encode(json_decode($json, false, 512, JSON_THROW_ON_ERROR), JSON_FLAGS | JSON_PRETTY_PRINT);
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

function run_cli(array $argv): int
{
    $prettyOut = in_array('--pretty', $argv, true);
    $locations = [];
    try {
        $locations = load_locations();
        $res = get_json(config(), $locations);
        $rc = 0;
    } catch (LocationsError|FetchError|FormatError $e) {
        log_msg('ERROR: ' . $e->getMessage());
        // always output JSON (same document as the Python version)
        $res = ['json' => json_encode(error_doc(configured_url(), $locations), JSON_FLAGS), 'cache' => 'ERROR'];
        $rc = match (true) {
            $e instanceof LocationsError => 4,
            $e instanceof FormatError => 3,
            default => 1,
        };
    }
    $doc = json_decode($res['json'], true);
    foreach ($doc['warnings'] ?? [] as $w) {
        log_msg("WARNING: $w");
    }
    echo ($prettyOut ? pretty($res['json']) : $res['json']), PHP_EOL;
    log_msg("cache: {$res['cache']}, status: " . ($doc['status'] ?? 'ok') . ", dishes: {$doc['stats']['dishes']}");
    return $rc;
}

function run_web(): void
{
    header('Content-Type: application/json; charset=utf-8');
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

    $locations = [];
    try {
        $locations = load_locations();
        $cfg = config();
        $res = get_json($cfg, $locations);
    } catch (Throwable $e) {
        // The JSON is always available: HTTP 200 with "status": "error" (same document as
        // the Python version). Details only in the log, not in the public response.
        $known = $e instanceof FetchError || $e instanceof FormatError || $e instanceof LocationsError;
        log_msg('ERROR: ' . ($known ? $e->getMessage() : (string) $e));
        header('Cache-Control: no-store');
        header('X-Cache: ERROR');
        $json = json_encode(error_doc(configured_url(), $locations), JSON_FLAGS);
        echo isset($_GET['pretty']) ? pretty($json) : $json;
        return;
    }

    $maxAge = $res['cache'] === 'STALE' ? 0 : max(0, $cfg['json_ttl'] - $res['age']);
    header($maxAge > 0 ? "Cache-Control: public, max-age=$maxAge" : 'Cache-Control: no-cache');
    header('X-Cache: ' . $res['cache']);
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
