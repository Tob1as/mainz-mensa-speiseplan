// Mainz canteen menu — static, client-side single-page app.
//
// Loads "Speiseplan.xml" (same origin, see XML_PATH) and renders it as
// day / week / all-days view. No framework, no build step.
//
// Structure of this file:
//   1. Configuration  (XML path, canteen locations, counters, codes legend)
//   2. i18n           (German / English UI strings)
//   3. Helpers        (dates, holidays, DOM)
//   4. Data           (load + parse the XML)
//   5. State + URL    (view, date, filters, persistence)
//   6. Rendering
//   7. Init
//
// Security: all data from the XML is inserted via textContent / DOM nodes,
// never via innerHTML.
"use strict";

// =====================================================================
// 1. Configuration
// =====================================================================

// Path of the menu XML on the SAME server as the app (relative, so the app also works
// under a sub path, e.g. GitHub Pages). The upstream (SPEISEPLAN_XML_URL) sends no CORS
// headers, so the file is provided by a proxy (Docker) or copied there (Pages, cron).
const XML_PATH = "Speiseplan.xml";

// Settings of this deployment from env.js (Docker: environment variables,
// Pages: build script): footer links mapUrl, sourceUrl, sourceIcon, privacyUrl, imprintUrl.
// Missing key = default of index.html, "" = no link.
const DEPLOYMENT_SETTINGS = window.SPEISEPLAN_ENV || {};

// Counter grouping (see COUNTERS) is on by default. Fallback if the Studierendenwerk
// changes its counters: env.js counterGrouping "false" (Docker: COUNTER_GROUPING) turns it
// off for everyone -> flat list in XML order; URL ?counters=0|1 overrides it (quick test,
// not stored).
const isOff = v => ["false", "0", "off", "no"].includes(String(v).trim().toLowerCase());

// Canteens in display order. "id" is the VERBRAUCHSORT of the XML.
// Location 446 serves both the Food-Truck and the Mensa-Blitz; the website
// separates them by TYP (500-599 = Mensa-Blitz), see locationKey().
const LOCATIONS = [
	{ id: "310", name: "Zentralmensa" },
	{ id: "312", name: "Mensaria" },
	{ id: "370", name: "Mensa Bambus" },
	{ id: "425", name: "Mensa ReWi" },
	{ id: "340", name: "Mensa K3" },
	{ id: "360", name: "Mensa Bingen" },
	{ id: "446b", name: "Mensa-Blitz" },
	{ id: "446", name: "Food-Truck" },
	{ id: "447", name: "Döner-Mobil" }
];

function locationKey(verbrauchsort, typ) {
	if (verbrauchsort === "446" && typ >= 500 && typ < 600) return "446b";
	return verbrauchsort;
}

// Internal rows (catering events, write-offs, kitchen preparation lists).
const IGNORED_COUNTERS = /^(Veranstaltung|Warenabschreibung|Auswahltheke)/i;

// Salad buffet (self-service, composed by the guest): the XML codes cover all
// components (incl. meat toppings), so it gets a hint instead of meat/fish
// badges and is not hidden by the diet / meat filters (allergens still apply).
const SALAD_BUFFET_TYP = 401;
const SALAD_BUFFET_NAME = /salatbuffet/i;
const MEAT_CODES = ["S", "G", "R"];

// Weighed dishes: the XML price is per kg (without unit). Like the official
// website, the app shows it per 100 g. Salad buffet and the stew of the
// canteens supplied by the central kitchen (in Bingen the stew is a portion).
const STEW_TYP = 102;
const CENTRAL_KITCHEN = "Küche Zentralmensa";

// Counters ("Theken") like on the official website. The XML has no counter field;
// the website assigns each TYP to a counter per canteen (own, unpublished table).
// This table was derived by comparing website and XML (December 2026); how to check
// and update it: DEVELOPMENT.md, section "Counters".
//   name   counter name (de/en), website order
//   types  TYP values in display order
//   speise optional regex on SPEISE for rows with an unknown TYP (guess)
//   extra  side counter (website "specialcounter"): only shown when it has dishes,
//          no label at its dishes (all of the same kind); main counters are always
//          shown ("not served today" when empty)
//   note   i18n key of a fixed hint shown below the counter name
// Rows with a TYP not listed here go to the group "More dishes" (nothing is lost).
// Canteens without an entry (Mensa-Blitz, Food-Truck, Döner-Mobil) are not grouped.
const COUNTER_SIDES = { de: "Beilagen", en: "Side dishes" };
const COUNTER_SOUP = { de: "Tagessuppe", en: "Soup of the day" };
const COUNTER_STEW = { de: "Eintopf", en: "Stew" };

// Small label at a dish in the grouped view (instead of the XML SPEISE, e.g.
// "Ausgabe 1.1 ZM"): kind of dish by TYP. Dishes of main counters without an entry
// here get no label; rows in "More dishes" without an entry show SPEISE.
const DISH_LABELS = {
	18: { de: "Beilagensalat", en: "Side salad" },
	100: COUNTER_SOUP,
	[STEW_TYP]: COUNTER_STEW,
	103: { de: "Würstchen", en: "Sausages" },
	200: { de: "Beilage", en: "Side dish" },
	201: { de: "Pommes frites", en: "Fries" },
	202: { de: "Beilage", en: "Side dish" },
	204: { de: "One Pot", en: "One pot" },
	[SALAD_BUFFET_TYP]: { de: "Salatbuffet", en: "Salad buffet" }
};
const COUNTERS = {
	"310": [ // Zentralmensa
		{ name: { de: "1 Auswahl-Theke", en: "1 Choice counter" }, types: [110, 112, STEW_TYP, SALAD_BUFFET_TYP] },
		{ name: { de: "Ausgabe 2", en: "Counter 2" }, types: [], speise: /^Ausgabe 2\b/i }, // TYP unknown (empty since Dec 2026)
		{ name: { de: "3/4 Menü-Theke", en: "3/4 Set menu counter" }, types: [120, 121], note: "noteMenuIncluded" },
		{ name: COUNTER_SIDES, types: [200, 202], extra: true },
		{ name: COUNTER_SOUP, types: [100], extra: true, note: "noteSoupMenuOnly" }
	],
	"312": [ // Mensaria
		{ name: { de: "Ausgabe 1", en: "Counter 1" }, types: [304] },
		{ name: { de: "Ausgabe 2", en: "Counter 2" }, types: [303] }, // TYP 303 "Ausgabe 2 Mensaria" (not verified on the website yet)
		{ name: { de: "Ausgabe 3", en: "Counter 3" }, types: [302] },
		{ name: COUNTER_STEW, types: [STEW_TYP], extra: true }
	],
	"370": [ // Mensa Bambus
		{ name: { de: "Ausgabe 1", en: "Counter 1" }, types: [170] },
		{ name: { de: "2 Aktions-Theke", en: "2 Special counter" }, types: [300] },
		{ name: { de: "One Pot (ab 15 Uhr)", en: "One pot (from 3 pm)" }, types: [204], extra: true },
		{ name: COUNTER_STEW, types: [STEW_TYP], extra: true }
	],
	"425": [ // Mensa ReWi
		{ name: { de: "Essen 1", en: "Meal 1" }, types: [180] },
		{ name: { de: "Essen 2", en: "Meal 2" }, types: [187] },
		{ name: { de: "Bowl", en: "Bowl" }, types: [182] },
		{ name: { de: "Beilage", en: "Side dish" }, types: [200], extra: true },
		{ name: COUNTER_SOUP, types: [100], extra: true },
		{ name: COUNTER_STEW, types: [STEW_TYP], extra: true }
	],
	"340": [ // Mensa K3
		{ name: { de: "Menü 1", en: "Set menu 1" }, types: [120], note: "noteMenuIncluded" },
		{ name: { de: "Menü 2", en: "Set menu 2" }, types: [121], note: "noteMenuIncluded" },
		{ name: { de: "Snack", en: "Snack" }, types: [163] },
		{ name: COUNTER_SOUP, types: [100], extra: true },
		{ name: COUNTER_STEW, types: [STEW_TYP], extra: true }
	],
	"360": [ // Mensa Bingen
		{ name: { de: "Ausgabe 1", en: "Counter 1" }, types: [150] },
		{ name: { de: "2 Aktions-Theke", en: "2 Special counter" }, types: [151] },
		{ name: { de: "Ausgabe 3", en: "Counter 3" }, types: [152] }, // TYP 152 "Bingen Snack/Aktion" (guess)
		{ name: COUNTER_SIDES, types: [200, 201], extra: true },
		{ name: COUNTER_STEW, types: [STEW_TYP], extra: true }
	]
};

// Additives / allergens (legend of the official website).
const CODES = {
	"1": { de: "Farbstoffe", en: "colourings" },
	"2": { de: "Konservierungsstoffe", en: "preservatives" },
	"3": { de: "Antioxidationsmittel", en: "antioxidants" },
	"4": { de: "Geschmacksverstärker", en: "flavour enhancers" },
	"5": { de: "geschwefelt", en: "sulphured" },
	"6": { de: "geschwärzt", en: "blackened" },
	"7": { de: "gewachst", en: "waxed" },
	"8": { de: "Phosphat", en: "phosphate" },
	"9": { de: "Süßungsmittel", en: "sweeteners" },
	"10": { de: "enthält eine Phenylalaninquelle", en: "contains a source of phenylalanine" },
	Ho: { de: "Honig", en: "honey" },
	S: { de: "Schweinefleisch", en: "pork" },
	G: { de: "Geflügelfleisch", en: "poultry" },
	R: { de: "Rindfleisch", en: "beef" },
	Gl: { de: "Gluten", en: "gluten" },
	We: { de: "Weizen (inkl. Dinkel)", en: "wheat (incl. spelt)" },
	Ro: { de: "Roggen", en: "rye" },
	Ge: { de: "Gerste", en: "barley" },
	Haf: { de: "Hafer", en: "oats" },
	Kr: { de: "Krebstiere", en: "crustaceans" },
	Ei: { de: "Eier", en: "eggs" },
	Fi: { de: "Fisch", en: "fish" },
	En: { de: "Erdnüsse", en: "peanuts" },
	So: { de: "Soja", en: "soy" },
	La: { de: "Milch (Laktose)", en: "milk (lactose)" },
	Sl: { de: "Sellerie", en: "celery" },
	Sf: { de: "Senf", en: "mustard" },
	Se: { de: "Sesam", en: "sesame" },
	Sw: { de: "Schwefeldioxid und Sulfite", en: "sulphur dioxide and sulphites" },
	Lu: { de: "Lupine", en: "lupin" },
	Wt: { de: "Weichtiere", en: "molluscs" },
	Nu: { de: "Schalenfrüchte", en: "tree nuts" },
	Man: { de: "Mandeln", en: "almonds" },
	Has: { de: "Haselnüsse", en: "hazelnuts" },
	Wa: { de: "Walnüsse", en: "walnuts" },
	Ka: { de: "Kaschunüsse", en: "cashews" },
	Pe: { de: "Pecannüsse", en: "pecans" },
	Pa: { de: "Paranüsse", en: "Brazil nuts" },
	Pi: { de: "Pistazien", en: "pistachios" },
	Mac: { de: "Macadamianüsse", en: "macadamia nuts" }
};

// Codes offered in the "exclude" filter (allergens + meat + honey).
const EXCLUDABLE = ["Gl", "We", "Ro", "Ge", "Haf", "Kr", "Ei", "Fi", "En", "So", "La", "Sl", "Sf",
	"Se", "Sw", "Lu", "Wt", "Nu", "Man", "Has", "Wa", "Ka", "Pe", "Pa", "Pi", "Mac", "S", "G", "R", "Ho"];

// =====================================================================
// 2. i18n
// =====================================================================

const LANGUAGES = ["en", "de"];

const i18n = {
	en: {
		title: "Mainz Canteen Menu",
		subtitle: "Unofficial view of the Studierendenwerk Mainz menus",
		viewDay: "Day", viewWeek: "Week", viewAll: "All days",
		prev: "Previous", next: "Next", today: "Today",
		mensen: "Canteens", allMensen: "All",
		filters: "Filters", diet: "Diet",
		dietAll: "All dishes", dietVeggie: "Vegetarian", dietVegan: "Vegan",
		exclude: "Exclude dishes containing", resetFilters: "Reset filters",
		counterEmpty: "Not served today", counterOther: "More dishes",
		noteMenuIncluded: "Soup and dessert of the day are included with the main dishes.",
		noteSoupMenuOnly: "Only available as part of the set menu at the set menu counter.",
		loading: "Loading menu …",
		loadError: "The menu could not be loaded.", retry: "Retry",
		weekend: "Weekend – no menu.",
		noOffer: "No menu (e.g. closed or semester break).",
		noData: "No data available (yet) for this day.",
		noDataMensa: "No menu",
		noMatch: "No dishes match the filter.",
		noMensaSelected: "No canteen selected.",
		noneSelectedDay: "The selected canteens have no menu on this day.",
		holiday: "Public holiday", todayMark: "today", week: "Week",
		students: "Students", staff: "Non-students", priceNA: "n/a", per100g: "per 100 g",
		priceNote: "Prices: students / non-students.",
		soldOut: "Sold out",
		saladBuffet: "vegetarian / vegan possible",
		saladBuffetHint: "Salad buffet to compose yourself. The labelling covers all components (incl. meat toppings).",
		vegan: "Vegan", veggie: "Vegetarian", beef: "Beef", pork: "Pork", poultry: "Poultry", fish: "Fish",
		protein: "protein", fat: "fat", carbs: "carbs", fibre: "fibre",
		legend: "Additives & allergens",
		dataSource: "Data source", dataAsOf: "data as of",
		disclaimer: "All information without guarantee. Please check the official menu and the labelling at the counter.",
		source: "Source code", location: "Location",
		imprint: "Imprint", privacy: "Privacy", map: "Map",
		hol_newYear: "New Year's Day", hol_goodFriday: "Good Friday", hol_easterMonday: "Easter Monday",
		hol_labourDay: "Labour Day", hol_ascension: "Ascension Day", hol_whitMonday: "Whit Monday",
		hol_corpusChristi: "Corpus Christi", hol_unity: "German Unity Day", hol_allSaints: "All Saints' Day",
		hol_xmas1: "Christmas Day", hol_xmas2: "Boxing Day"
	},
	de: {
		title: "Mensa-Speiseplan Mainz",
		subtitle: "Inoffizielle Ansicht der Speisepläne des Studierendenwerks Mainz",
		viewDay: "Tag", viewWeek: "Woche", viewAll: "Alle Tage",
		prev: "Zurück", next: "Weiter", today: "Heute",
		mensen: "Mensen", allMensen: "Alle",
		filters: "Filter", diet: "Ernährung",
		dietAll: "Alle Gerichte", dietVeggie: "Vegetarisch", dietVegan: "Vegan",
		exclude: "Gerichte ausblenden mit", resetFilters: "Filter zurücksetzen",
		counterEmpty: "Heute keine Ausgabe", counterOther: "Weiteres Angebot",
		noteMenuIncluded: "Tagessuppe & Tagesdessert sind bei den Hauptspeisen inklusive.",
		noteSoupMenuOnly: "Nur im Menü an der Menü-Theke erhältlich.",
		loading: "Lade Speiseplan …",
		loadError: "Der Speiseplan konnte nicht geladen werden.", retry: "Erneut versuchen",
		weekend: "Wochenende – kein Angebot.",
		noOffer: "Kein Angebot (z. B. geschlossen oder vorlesungsfreie Zeit).",
		noData: "Für diesen Tag liegen (noch) keine Daten vor.",
		noDataMensa: "Kein Angebot",
		noMatch: "Keine Gerichte passend zum Filter.",
		noMensaSelected: "Keine Mensa ausgewählt.",
		noneSelectedDay: "Die ausgewählten Mensen haben an diesem Tag kein Angebot.",
		holiday: "Feiertag", todayMark: "heute", week: "KW",
		students: "Studierende", staff: "Nicht-Studierende", priceNA: "k. A.", per100g: "je 100 g",
		priceNote: "Preise: Studierende / Nicht-Studierende.",
		soldOut: "Ausverkauft",
		saladBuffet: "vegetarisch / vegan möglich",
		saladBuffetHint: "Salatbuffet zum Selbstzusammenstellen. Die Kennzeichnung gilt für alle Bestandteile (inkl. Fleisch-Toppings).",
		vegan: "Vegan", veggie: "Vegetarisch", beef: "Rind", pork: "Schwein", poultry: "Geflügel", fish: "Fisch",
		protein: "Eiweiß", fat: "Fett", carbs: "Kohlenhydrate", fibre: "Ballaststoffe",
		legend: "Zusatzstoffe & Allergene",
		dataSource: "Datenquelle", dataAsOf: "Datenstand",
		disclaimer: "Alle Angaben ohne Gewähr. Bitte den offiziellen Speiseplan und die Kennzeichnung an der Ausgabe beachten.",
		source: "Quellcode", location: "Ausgabeort",
		imprint: "Impressum", privacy: "Datenschutz", map: "Karte",
		hol_newYear: "Neujahr", hol_goodFriday: "Karfreitag", hol_easterMonday: "Ostermontag",
		hol_labourDay: "Tag der Arbeit", hol_ascension: "Christi Himmelfahrt", hol_whitMonday: "Pfingstmontag",
		hol_corpusChristi: "Fronleichnam", hol_unity: "Tag der Deutschen Einheit", hol_allSaints: "Allerheiligen",
		hol_xmas1: "1. Weihnachtstag", hol_xmas2: "2. Weihnachtstag"
	}
};

function t(key) {
	return (i18n[lang] && i18n[lang][key]) || i18n.en[key] || key;
}

// Primary browser language: German -> "de", everything else -> "en".
function detectBrowserLang() {
	const nav = ((navigator.languages && navigator.languages[0]) || navigator.language || "").toLowerCase();
	return nav.startsWith("de") ? "de" : "en";
}

function locale() {
	return lang === "de" ? "de-DE" : "en-GB";
}

// =====================================================================
// 3. Helpers
// =====================================================================

const $ = id => document.getElementById(id);

// Creates an element. attrs: class, text, on<event>, other attributes.
// Children may be nodes, strings (inserted as text) or arrays.
function el(tag, attrs, ...children) {
	const e = document.createElement(tag);
	if (attrs) {
		for (const [k, v] of Object.entries(attrs)) {
			if (v === null || v === undefined || v === false) continue;
			if (k === "class") e.className = v;
			else if (k === "text") e.textContent = v;
			else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
			else e.setAttribute(k, v === true ? "" : v);
		}
	}
	for (const c of children.flat(Infinity)) {
		if (c !== null && c !== undefined && c !== false) e.append(c);
	}
	return e;
}

// Dates are handled as ISO strings "YYYY-MM-DD" and computed in UTC
// (no time zone / daylight saving issues).
function isoToDate(iso) {
	const [y, m, d] = iso.split("-").map(Number);
	return new Date(Date.UTC(y, m - 1, d));
}
function dateToIso(date) {
	return date.toISOString().slice(0, 10);
}
function addDays(iso, n) {
	const d = isoToDate(iso);
	d.setUTCDate(d.getUTCDate() + n);
	return dateToIso(d);
}
function weekday(iso) { // 0 = Sunday ... 6 = Saturday
	return isoToDate(iso).getUTCDay();
}
function mondayOf(iso) {
	return addDays(iso, -((weekday(iso) + 6) % 7));
}
function isoWeek(iso) {
	const d = isoToDate(iso);
	d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // Thursday of this week
	const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
	return 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
}
function localTodayIso() {
	const n = new Date();
	return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}
function isValidIso(s) {
	return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(isoToDate(s)) && dateToIso(isoToDate(s)) === s;
}

function fmtDate(iso, opts) {
	return new Intl.DateTimeFormat(locale(), Object.assign({ timeZone: "UTC" }, opts)).format(isoToDate(iso));
}
const fmtLong = iso => fmtDate(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtShort = iso => fmtDate(iso, { day: "2-digit", month: "2-digit" });
const fmtShortYear = iso => fmtDate(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
const fmtWeekdayShort = iso => fmtDate(iso, { weekday: "short" });

function fmtPrice(value) {
	if (value === null) return t("priceNA");
	return new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR" }).format(value);
}

// Easter Sunday (Gregorian calendar, Meeus/Jones/Butcher algorithm).
function easterSunday(y) {
	const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
	const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
	const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
	const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
	const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
	return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Public holidays in Rhineland-Palatinate (RLP), cached per year: Map iso -> i18n key.
const holidayCache = new Map();
function holidaysOf(y) {
	if (!holidayCache.has(y)) {
		const e = easterSunday(y);
		holidayCache.set(y, new Map([
			[`${y}-01-01`, "hol_newYear"],
			[addDays(e, -2), "hol_goodFriday"],
			[addDays(e, 1), "hol_easterMonday"],
			[`${y}-05-01`, "hol_labourDay"],
			[addDays(e, 39), "hol_ascension"],
			[addDays(e, 50), "hol_whitMonday"],
			[addDays(e, 60), "hol_corpusChristi"],
			[`${y}-10-03`, "hol_unity"],
			[`${y}-11-01`, "hol_allSaints"],
			[`${y}-12-25`, "hol_xmas1"],
			[`${y}-12-26`, "hol_xmas2"]
		]));
	}
	return holidayCache.get(y);
}
function holidayName(iso) {
	const key = holidaysOf(Number(iso.slice(0, 4))).get(iso);
	return key ? t(key) : null;
}

// =====================================================================
// 4. Data
// =====================================================================

// data = { items, byDate: Map(iso -> items[]), dates: sorted iso[], min, max, locations }
let data = null;
let lastModified = null;

const cleanText = s => (s || "").replace(/\s+/g, " ").trim();

function parsePrice(s) {
	const v = parseFloat((s || "").trim());
	return isFinite(v) && v > 0 ? v : null;
}

// "kJ 2602, Kcal 622, E 39g, F 21g, K 72g, B 8g" -> [{label, value}] or null.
function parseNutrition(s) {
	s = cleanText(s);
	if (!s) return null;
	const labels = { E: "protein", F: "fat", K: "carbs", B: "fibre" };
	const parts = [];
	for (const p of s.split(",")) {
		const m = /^\s*(\S+)\s+(.+?)\s*$/.exec(p);
		if (!m) return [{ raw: s }];
		const unit = m[1].toLowerCase();
		if (unit === "kj" || unit === "kcal") parts.push({ value: `${m[2]} ${unit === "kj" ? "kJ" : "kcal"}` });
		else if (labels[m[1]]) parts.push({ label: labels[m[1]], value: m[2].replace(/(\d)\s*g$/, "$1 g") });
		else parts.push({ label: null, value: p.trim() });
	}
	return parts;
}

function isSoldOut(s) {
	s = cleanText(s).toLowerCase();
	return s !== "" && !["0", "n", "nein", "no", "false"].includes(s);
}

function parseXml(text) {
	const doc = new DOMParser().parseFromString(text, "application/xml");
	if (doc.getElementsByTagName("parsererror").length) throw new Error("XML parse error");
	const rows = doc.getElementsByTagName("ROW");
	const seen = new Set();
	const items = [];
	for (const r of rows) {
		const a = name => r.getAttribute(name) || "";
		const de = cleanText(a("AUSGABETEXT"));
		const counter = cleanText(a("SPEISE"));
		if (!de || IGNORED_COUNTERS.test(counter)) continue;
		const dm = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(a("DATUM").trim());
		if (!dm) continue;
		const date = `${dm[3]}-${dm[2]}-${dm[1]}`;
		const typ = parseInt(a("TYP"), 10) || 0;
		const loc = locationKey(a("VERBRAUCHSORT").trim(), typ);
		const key = [date, loc, counter, de, a("STUDIERENDE").trim()].join("|");
		if (seen.has(key)) continue; // exact duplicates
		seen.add(key);
		const flags = a("MENUEKENNZTEXT").split(",").map(s => s.trim().toLowerCase());
		const codes = a("ZSNUMMERN").split(",").map(s => s.trim()).filter(Boolean);
		const saladBuffet = typ === SALAD_BUFFET_TYP || SALAD_BUFFET_NAME.test(counter);
		items.push({
			date, loc, typ,
			speise: counter,
			counter: counter.replace(/^[A-Z]_/, ""), // "Y_Eintopf" -> "Eintopf"
			de,
			en: cleanText(a("AUSGABETEXTENGL")) || de,
			codes,
			vegan: flags.includes("vegan"),
			veggie: flags.includes("veggi") || flags.includes("vegan"),
			saladBuffet,
			perKg: saladBuffet || (typ === STEW_TYP && cleanText(a("MENSA")) === CENTRAL_KITCHEN),
			student: parsePrice(a("STUDIERENDE")),
			staff: parsePrice(a("BEDIENSTETE")),
			nutrition: parseNutrition(a("REZHINWEISE")),
			soldOut: isSoldOut(a("AUSVERKAUFT"))
		});
	}

	const byDate = new Map();
	const locIds = new Set();
	for (const it of items) {
		if (!byDate.has(it.date)) byDate.set(it.date, []);
		byDate.get(it.date).push(it);
		locIds.add(it.loc);
	}
	const dates = [...byDate.keys()].sort();

	// Known canteens first (fixed order), then unknown locations from the data.
	const locations = LOCATIONS.slice();
	for (const id of [...locIds].sort()) {
		if (!locations.some(l => l.id === id)) locations.push({ id, name: null });
	}
	return { items, byDate, dates, min: dates[0] || null, max: dates[dates.length - 1] || null, locations };
}

async function loadData() {
	const res = await fetch(XML_PATH, { cache: "no-cache" });
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	const lm = res.headers.get("Last-Modified");
	lastModified = lm ? new Date(lm) : null;
	return parseXml(await res.text());
}

// =====================================================================
// 5. State + URL / persistence
// =====================================================================

const params = new URLSearchParams(location.search);
const today = localTodayIso();

let lang = params.get("lang") || localStorage.getItem("lang") || detectBrowserLang();
if (!LANGUAGES.includes(lang)) lang = "en";

const state = {
	view: ["day", "week", "all"].includes(params.get("view")) ? params.get("view") : "day",
	date: isValidIso(params.get("date") || "") ? params.get("date") : today,
	mensen: null, // Set of location ids, initialised after loading (needs unknown locations)
	diet: ["all", "veggie", "vegan"].includes(localStorage.getItem("diet")) ? localStorage.getItem("diet") : "all",
	exclude: new Set(readJson("exclude", []).filter(c => EXCLUDABLE.includes(c))),
	groupCounters: params.has("counters")
		? !isOff(params.get("counters"))
		: DEPLOYMENT_SETTINGS.counterGrouping === undefined || !isOff(DEPLOYMENT_SETTINGS.counterGrouping)
};

function readJson(key, fallback) {
	try {
		const v = JSON.parse(localStorage.getItem(key));
		return Array.isArray(v) ? v : fallback;
	} catch (e) {
		return fallback;
	}
}

// Canteen selection: URL ?m=310,312 > stored selection > all.
function initMensen() {
	const all = data.locations.map(l => l.id);
	const fromUrl = params.get("m");
	let sel = fromUrl !== null ? fromUrl.split(",") : readJson("mensen", null);
	if (sel) sel = sel.filter(id => all.includes(id));
	state.mensen = new Set(sel && sel.length ? sel : all);
}

function allMensenSelected() {
	return data.locations.every(l => state.mensen.has(l.id));
}

// Reflects view/date/canteens in the URL (shareable, no history spam).
function updateUrl() {
	const p = new URLSearchParams(location.search);
	p.set("view", state.view);
	if (state.view !== "all" && state.date !== today) p.set("date", state.date); else p.delete("date");
	if (data && !allMensenSelected()) p.set("m", [...state.mensen].join(",")); else p.delete("m");
	// Commas are valid in query strings; keep "m=310,312" readable instead of "%2C".
	const qs = p.toString().replace(/%2C/gi, ",");
	history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

// =====================================================================
// 6. Rendering
// =====================================================================

function locationName(loc) {
	return loc.name || `${t("location")} ${loc.id}`;
}

// First/last day shown: published range, extended to include today.
function range() {
	const start = data.min && data.min < today ? data.min : today;
	const end = data.max && data.max > today ? data.max : today;
	return { start, end };
}

// Days shown in day chips and "all" view: weekdays, today and any day with data.
function isShownDay(iso) {
	const wd = weekday(iso);
	return (wd >= 1 && wd <= 5) || iso === today || data.byDate.has(iso);
}

function shownDays(start, end) {
	const out = [];
	for (let d = start; d <= end; d = addDays(d, 1)) if (isShownDay(d)) out.push(d);
	return out;
}

function emptyReason(iso) {
	const h = holidayName(iso);
	if (h) return `${t("holiday")}: ${h}`;
	const wd = weekday(iso);
	if (wd === 0 || wd === 6) return t("weekend");
	if (!data.min || iso < data.min || iso > data.max) return t("noData");
	return t("noOffer");
}

function passesFilter(it) {
	if (state.diet === "vegan" && !it.vegan && !it.saladBuffet) return false;
	if (state.diet === "veggie" && !it.veggie && !it.saladBuffet) return false;
	for (const c of it.codes) {
		if (it.saladBuffet && MEAT_CODES.includes(c)) continue; // meat is optional at the buffet
		if (state.exclude.has(c)) return false;
	}
	return true;
}

function renderDish(it, label = it.counter) {
	const badges = [];
	if (it.vegan) badges.push(el("span", { class: "badge vegan", text: t("vegan") }));
	else if (it.veggie) badges.push(el("span", { class: "badge veggie", text: t("veggie") }));
	if (it.saladBuffet) {
		badges.push(el("span", { class: "badge buffet", text: t("saladBuffet") }));
	} else {
		if (it.codes.includes("R")) badges.push(el("span", { class: "badge meat", text: t("beef") }));
		if (it.codes.includes("S")) badges.push(el("span", { class: "badge meat", text: t("pork") }));
		if (it.codes.includes("G")) badges.push(el("span", { class: "badge meat", text: t("poultry") }));
		if (it.codes.includes("Fi")) badges.push(el("span", { class: "badge fish", text: t("fish") }));
	}
	if (it.soldOut) badges.push(el("span", { class: "badge soldout", text: t("soldOut") }));

	const codes = it.codes.length
		? el("div", { class: "codes" }, it.codes.map(c =>
			el("abbr", { title: CODES[c] ? CODES[c][lang] : null, text: c })))
		: null;

	let nutrition = null;
	if (it.nutrition) {
		nutrition = el("div", { class: "nutrition" }, it.nutrition.map((n, i) => [
			i ? " · " : "",
			n.raw ? n.raw : (n.label ? `${t(n.label)} ${n.value}` : n.value)
		]));
	}

	return el("li", { class: "dish" + (it.soldOut ? " sold-out" : "") },
		el("div", { class: "dish-main" },
			el("div", { class: "dish-head" }, label ? el("span", { class: "counter", text: label }) : null, badges),
			el("p", { class: "dish-text", text: lang === "de" ? it.de : it.en }),
			it.saladBuffet ? el("p", { class: "dish-hint", text: t("saladBuffetHint") }) : null,
			codes,
			nutrition
		),
		el("div", { class: "prices", title: `${t("students")} / ${t("staff")}` },
			el("span", { class: "price-student", text: fmtPrice(per100g(it.student, it.perKg)) }),
			el("span", { class: "price-staff", text: fmtPrice(per100g(it.staff, it.perKg)) }),
			it.perKg ? el("span", { class: "price-unit", text: t("per100g") }) : null
		)
	);
}

// Dishes of one canteen: grouped by counter (COUNTERS) or as a flat list.
function renderDishes(locId, raw) {
	const counters = COUNTERS[locId];
	if (!state.groupCounters || !counters) {
		return el("ul", { class: "dishes" }, raw.filter(passesFilter).map(it => renderDish(it)));
	}
	const groups = counters.map(c => ({ c, items: [] }));
	const other = { c: { name: null, types: [], extra: true }, items: [] };
	for (const it of raw) {
		const g = groups.find(g => g.c.types.includes(it.typ))
			|| groups.find(g => g.c.speise && g.c.speise.test(it.speise))
			|| other;
		g.items.push(it);
	}
	const out = [];
	for (const { c, items } of [...groups, other]) {
		if (!items.length && c.extra) continue; // side counters only with dishes
		const shown = items.filter(passesFilter);
		if (items.length && !shown.length) continue; // everything hidden by the filters
		// Website order: order of "types", otherwise XML order (stable sort).
		const pos = it => { const i = c.types.indexOf(it.typ); return i < 0 ? c.types.length : i; };
		shown.sort((a, b) => pos(a) - pos(b));
		const label = it => {
			if (c.extra && c.name) return null; // side counter: heading says it
			if (DISH_LABELS[it.typ]) return DISH_LABELS[it.typ][lang];
			return c.name ? null : it.counter; // "More dishes": SPEISE as hint
		};
		out.push(el("section", { class: "counter-group" + (items.length ? "" : " is-empty") },
			el("h4", { class: "counter-title", text: c.name ? c.name[lang] : t("counterOther") }),
			c.note ? el("p", { class: "counter-note", text: t(c.note) }) : null,
			items.length
				? el("ul", { class: "dishes" }, shown.map(it => renderDish(it, label(it))))
				: el("p", { class: "empty", text: t("counterEmpty") })));
	}
	return el("div", { class: "counters" }, out);
}

// XML per-kg price -> price per 100 g (display only).
function per100g(value, perKg) {
	return perKg && value !== null ? value / 10 : value;
}

// Renders one day. mode "day": single-day view (shows closed canteens too);
// mode "list": part of week / all view (heading per day, closed canteens hidden).
function renderDay(iso, mode) {
	const section = el("section", { class: "day" + (iso === today ? " is-today" : "") });
	const hol = holidayName(iso);
	if (mode === "list") {
		section.append(el("h2", { class: "day-title" },
			fmtLong(iso),
			iso === today ? el("span", { class: "today-mark", text: t("todayMark") }) : null,
			hol ? el("span", { class: "holiday-mark", text: hol }) : null));
	}

	const items = data.byDate.get(iso) || [];
	if (!items.length) {
		section.append(el("p", { class: "empty", text: emptyReason(iso) }));
		return section;
	}
	if (hol && mode === "day") section.append(el("p", { class: "empty", text: `${t("holiday")}: ${hol}` }));

	const selected = data.locations.filter(l => state.mensen.has(l.id));
	if (!selected.length) {
		section.append(el("p", { class: "empty", text: t("noMensaSelected") }));
		return section;
	}

	const open = [], closed = [];
	for (const loc of selected) {
		const raw = items.filter(it => it.loc === loc.id);
		if (!raw.length) {
			if (mode === "day") closed.push(el("article", { class: "mensa closed" },
				el("h3", { text: locationName(loc) }), el("p", { class: "empty", text: t("noDataMensa") })));
			continue;
		}
		open.push(el("article", { class: "mensa" },
			el("h3", { text: locationName(loc) }),
			raw.some(passesFilter)
				? renderDishes(loc.id, raw)
				: el("p", { class: "empty", text: t("noMatch") })));
	}
	if (!open.length && mode === "list") {
		section.append(el("p", { class: "empty", text: t("noneSelectedDay") }));
	} else {
		section.append(el("div", { class: "grid" }, open, closed));
	}
	return section;
}

function renderToolbar() {
	const { start, end } = range();
	const prev = $("prevBtn"), next = $("nextBtn"), label = $("periodLabel");
	$("toolbar").hidden = false;
	prev.hidden = next.hidden = state.view === "all";
	$("todayBtn").hidden = state.view === "all";
	prev.title = t("prev");
	prev.setAttribute("aria-label", t("prev"));
	next.title = t("next");
	next.setAttribute("aria-label", t("next"));

	if (state.view === "day") {
		label.textContent = fmtLong(state.date);
		prev.disabled = !shownDays(start, end).some(d => d < state.date);
		next.disabled = !shownDays(start, end).some(d => d > state.date);
	} else if (state.view === "week") {
		const mon = mondayOf(state.date), sun = addDays(mon, 6);
		label.textContent = `${t("week")} ${isoWeek(mon)} · ${fmtShort(mon)} – ${fmtShortYear(sun)}`;
		prev.disabled = addDays(mon, -1) < start;
		next.disabled = addDays(sun, 1) > end;
	} else {
		label.textContent = `${fmtShort(start)} – ${fmtShortYear(end)}`;
	}
	$("todayBtn").disabled = state.view === "day" ? state.date === today : mondayOf(state.date) === mondayOf(today);
}

function renderDayChips() {
	const box = $("dayChips");
	box.replaceChildren();
	box.hidden = state.view !== "day";
	if (state.view !== "day") return;
	const { start, end } = range();
	for (const d of shownDays(start, end)) {
		const hasData = data.byDate.has(d);
		box.append(el("button", {
			type: "button",
			class: "chip day-chip" + (hasData ? "" : " no-data") + (d === today ? " today" : ""),
			"aria-pressed": String(d === state.date),
			title: hasData ? fmtLong(d) : `${fmtLong(d)} – ${emptyReason(d)}`,
			onclick: () => { state.date = d; render(); }
		}, el("span", { class: "wd", text: fmtWeekdayShort(d) }), el("span", { text: fmtShort(d) })));
	}
	const sel = box.querySelector('[aria-pressed="true"]');
	if (sel) sel.scrollIntoView({ block: "nearest", inline: "center" });
}

function renderMensaChips() {
	const box = $("mensaChips");
	box.replaceChildren(el("button", {
		type: "button", class: "chip", "aria-pressed": String(allMensenSelected()), text: t("allMensen"),
		onclick: () => {
			state.mensen = new Set(allMensenSelected() ? [] : data.locations.map(l => l.id));
			saveMensen();
		}
	}));
	for (const loc of data.locations) {
		box.append(el("button", {
			type: "button", class: "chip", "aria-pressed": String(state.mensen.has(loc.id)), text: locationName(loc),
			onclick: () => {
				if (state.mensen.has(loc.id)) state.mensen.delete(loc.id); else state.mensen.add(loc.id);
				saveMensen();
			}
		}));
	}
}

function saveMensen() {
	localStorage.setItem("mensen", JSON.stringify([...state.mensen]));
	render();
}

function renderFilters() {
	$("dietSelect").value = state.diet;
	const list = $("excludeList");
	list.replaceChildren();
	for (const c of EXCLUDABLE) {
		const id = `ex-${c}`;
		list.append(el("label", { for: id, class: "exclude-item" },
			el("input", {
				type: "checkbox", id, checked: state.exclude.has(c),
				onchange: e => {
					if (e.target.checked) state.exclude.add(c); else state.exclude.delete(c);
					localStorage.setItem("exclude", JSON.stringify([...state.exclude]));
					render();
				}
			}),
			el("span", { class: "code", text: c }), " ", CODES[c][lang]));
	}
	const active = (state.diet !== "all" ? 1 : 0) + state.exclude.size;
	$("filterCount").textContent = active ? `(${active})` : "";
}

function renderLegend() {
	const dl = $("legendList");
	dl.replaceChildren();
	for (const [code, text] of Object.entries(CODES)) {
		dl.append(el("div", null, el("dt", { text: code }), el("dd", { text: text[lang] })));
	}
}

function renderFooter() {
	$("dataAsOf").textContent = lastModified && !isNaN(lastModified)
		? `(${t("dataAsOf")}: ${new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeStyle: "short" }).format(lastModified)})`
		: "";
}

function renderContent() {
	const main = $("content");
	main.replaceChildren();
	if (state.view === "day") {
		main.append(renderDay(state.date, "day"));
	} else {
		let days;
		if (state.view === "week") {
			const mon = mondayOf(state.date);
			days = shownDays(mon, addDays(mon, 6));
		} else {
			const { start, end } = range();
			days = shownDays(start, end);
		}
		for (const d of days) main.append(renderDay(d, "list"));
	}
}

function render() {
	document.querySelectorAll(".views button").forEach(b =>
		b.setAttribute("aria-pressed", String(b.dataset.view === state.view)));
	if (!data) return;
	renderToolbar();
	renderDayChips();
	renderMensaChips();
	renderFilters();
	renderContent();
	renderFooter();
	updateUrl();
}

// Static texts (data-i18n) + everything rendered.
function applyLang(l, persist) {
	lang = l;
	if (persist) localStorage.setItem("lang", l);
	document.documentElement.lang = l;
	document.querySelectorAll("[data-i18n]").forEach(e => {
		const key = e.getAttribute("data-i18n");
		if (i18n[l][key]) e.textContent = i18n[l][key];
	});
	// Source link: the text is the platform name, the hover text says what it is.
	const sourceLink = $("sourceLink");
	if (sourceLink) sourceLink.title = `${t("source")}: ${sourceLink.getAttribute("href")}`;
	$("langSelect").value = l;
	renderLegend();
	render();
}

function navigate(dir) {
	if (state.view === "day") {
		const { start, end } = range();
		const days = shownDays(start, end);
		const target = dir > 0 ? days.find(d => d > state.date) : days.filter(d => d < state.date).pop();
		if (target) state.date = target;
	} else if (state.view === "week") {
		state.date = addDays(mondayOf(state.date), 7 * dir);
	}
	render();
}

// =====================================================================
// 7. Init
// =====================================================================

// URL from env.js: only http(s), absolute or relative to the app; "" / missing = no link.
function configuredUrl(value) {
	if (typeof value !== "string" || !value.trim()) return null;
	try {
		const url = new URL(value.trim(), location.href);
		if (url.protocol === "http:" || url.protocol === "https:") return value.trim();
	} catch (e) { /* invalid URL */ }
	console.warn("env.js: ignored invalid URL", value);
	return null;
}

// Footer link row: map | source code | privacy | imprint.
function initFooterLinks() {
	const footerLinks = $("footerLinks");
	const mapUrl = configuredUrl(DEPLOYMENT_SETTINGS.mapUrl);
	if (mapUrl) {
		const mapItem = $("mapLinkTemplate").content.firstElementChild.cloneNode(true);
		mapItem.querySelector("a").setAttribute("href", mapUrl);
		footerLinks.prepend(mapItem);
	}
	initSourceLink();
	for (const [i18nKey, value] of [["privacy", DEPLOYMENT_SETTINGS.privacyUrl], ["imprint", DEPLOYMENT_SETTINGS.imprintUrl]]) {
		const url = configuredUrl(value);
		if (url) footerLinks.append(el("li", null,
			el("a", { href: url, rel: "noopener noreferrer" }, el("span", { "data-i18n": i18nKey, text: t(i18nKey) }))));
	}
}

// Source link: URL and icon + text ("GitHub" | "GitLab") from env.js, otherwise as in index.html.
function initSourceLink() {
	const sourceLink = $("sourceLink");
	if (Object.prototype.hasOwnProperty.call(DEPLOYMENT_SETTINGS, "sourceUrl")) {
		if (String(DEPLOYMENT_SETTINGS.sourceUrl).trim() === "") {
			sourceLink.closest("li").remove();
			return;
		}
		const sourceUrl = configuredUrl(DEPLOYMENT_SETTINGS.sourceUrl);
		if (sourceUrl) sourceLink.setAttribute("href", sourceUrl);
	}
	const sourceIcon = DEPLOYMENT_SETTINGS.sourceIcon;
	if (sourceIcon === "gitlab") {
		sourceLink.querySelector("svg").replaceWith($("gitlabIconTemplate").content.firstElementChild.cloneNode(true));
		$("sourceLinkText").textContent = "GitLab";
	} else if (sourceIcon && sourceIcon !== "github") {
		console.warn("env.js: unknown sourceIcon (github|gitlab)", sourceIcon);
	}
}

function showError(err) {
	console.error(err);
	$("toolbar").hidden = true;
	$("content").replaceChildren(el("div", { class: "status error" },
		el("p", { text: t("loadError") }),
		el("button", { type: "button", class: "secondary", text: t("retry"), onclick: start })));
}

async function start() {
	$("content").replaceChildren(el("p", { class: "status", text: t("loading") }));
	try {
		data = await loadData();
		initMensen();
		render();
	} catch (err) {
		showError(err);
	}
}

function init() {
	const langSelect = $("langSelect");
	langSelect.replaceChildren(...LANGUAGES.map(code => el("option", { value: code, text: code.toUpperCase() })));
	langSelect.addEventListener("change", () => applyLang(langSelect.value, true));

	document.querySelectorAll(".views button").forEach(b =>
		b.addEventListener("click", () => { state.view = b.dataset.view; render(); }));
	$("prevBtn").addEventListener("click", () => navigate(-1));
	$("nextBtn").addEventListener("click", () => navigate(1));
	$("todayBtn").addEventListener("click", () => { state.date = today; render(); });
	$("dietSelect").addEventListener("change", e => {
		state.diet = e.target.value;
		localStorage.setItem("diet", state.diet);
		render();
	});
	$("resetFilters").addEventListener("click", () => {
		state.diet = "all";
		state.exclude.clear();
		localStorage.removeItem("diet");
		localStorage.removeItem("exclude");
		render();
	});
	// Arrow keys switch day / week (not while typing in form controls).
	document.addEventListener("keydown", e => {
		if (!data || e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
		if (e.key === "ArrowLeft" && !$("prevBtn").disabled) navigate(-1);
		if (e.key === "ArrowRight" && !$("nextBtn").disabled) navigate(1);
	});

	$("toolbar").hidden = true;
	initFooterLinks();
	applyLang(lang, false);
	start();
}

init();
