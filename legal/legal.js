// Shared script for the legal pages (imprint.html, privacy.html).
//
// Same language handling as the app (app.js): ?lang= > localStorage "lang" >
// browser language (German -> "de", everything else -> "en"). The choice is
// stored ONLY when the user picks a language from the dropdown.
//
// These pages are published only by the Pages deployments (they live in
// legal/ and are copied into the site at deploy time). {{PLACEHOLDERS}} are
// filled there; unfilled placeholders are hidden by this script.
"use strict";

const LANGUAGES = ["en", "de"];

const i18n = {
	en: {
		imprintTitle: "Imprint",
		imprintIntro: "Information pursuant to § 5 DDG (German Digital Services Act).",
		fName: "Name",
		fAddress: "Address",
		fEmail: "Email",
		fPhone: "Phone",
		fResponsible: "Responsible for the content",
		dLiabilityH: "Liability for content",
		dLiabilityP: "The contents of this site were created with care. However, no guarantee is given for the accuracy, completeness or timeliness of the content. The menu data is provided by the Studierendenwerk Mainz; this site is not affiliated with it.",
		dLinksH: "Liability for links",
		dLinksP: "This site may contain links to external websites over whose content we have no influence. No liability is accepted for such external content; responsibility lies with the respective provider or operator of those sites.",

		privacyTitle: "Privacy Policy",
		updatedLabel: "Last updated:",
		pIntroH: "Overview",
		pIntroP: "This site shows the menus of the Studierendenwerk Mainz canteens. It runs entirely in your web browser. This page explains what data is processed when you use it.",
		pDataH: "Menu data",
		pDataP: "The menu data is a copy of the XML file published by the Studierendenwerk Mainz. It is downloaded regularly by an automated job and served from this site. When you use the menu, your browser therefore only connects to this site; there are no requests to the Studierendenwerk or other third parties unless you follow a link.",
		pCookiesH: "No cookies, no tracking",
		pCookiesP: "This site sets no cookies and uses no analytics or tracking.",
		pStorageH: "Local storage",
		pStorageP: "Your settings (language, selected canteens, diet and allergen filters) are stored in your browser's local storage (keys \"lang\", \"mensen\", \"diet\", \"exclude\") so the site can remember them on your next visit. They are written only when you actively change a setting, contain no personal data and never leave your device. You can remove them at any time by clearing your browser's site data.",
		pUrlH: "Address bar",
		pUrlP: "The current view, date and canteen selection are shown in the address bar, so you can bookmark or share them. This happens locally in your browser.",
		pMapH: "Map",
		pMapP: "The map (\"Map\" link) shows the locations of the canteens. Unlike the menu, it loads content from the following third parties. Your browser transmits your IP address and the address of the page (referrer) to them:",
		pMapLeaflet: "unpkg.com: the map library Leaflet, on every visit of the map.",
		pMapTiles: "tile.openstreetmap.org (OpenStreetMap Foundation): the map tiles, on every visit of the map.",
		pMapSearch: "nominatim.openstreetmap.org (OpenStreetMap Foundation): the address search, only when you search for an address (press Enter); your search term is transmitted.",
		pMapOsmLink: "Privacy policy of the OpenStreetMap Foundation",
		pMapLocationP: "Your location (\"My location\" button) is only determined after you click the button and allow it in your browser. It is only used in your browser to show it on the map and is not sent to this site or to third parties. Your device or browser may use its own location service for this.",
		pMapStorageP: "The map sets no cookies and stores nothing in local storage. The visible map section is shown in the address bar (#map=…), so you can bookmark or share it.",
		pHostingH: "Hosting",
		pHostingP: "This site is hosted on {provider}. When you visit, the hosting provider may process technical connection data, including your IP address, in server log files in order to deliver the site and ensure its security. For details, see the provider's privacy statement:",
		pHostingLink: "Privacy statement of the hosting provider",
		providerUnknown: "a third-party hosting service",

		menu: "Menu",
		map: "Map",
		source: "Source code",
		imprint: "Imprint",
		privacy: "Privacy"
	},
	de: {
		imprintTitle: "Impressum",
		imprintIntro: "Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz).",
		fName: "Name",
		fAddress: "Anschrift",
		fEmail: "E-Mail",
		fPhone: "Telefon",
		fResponsible: "Verantwortlich für den Inhalt",
		dLiabilityH: "Haftung für Inhalte",
		dLiabilityP: "Die Inhalte dieser Seite wurden mit Sorgfalt erstellt. Für die Richtigkeit, Vollständigkeit und Aktualität der Inhalte wird jedoch keine Gewähr übernommen. Die Speiseplandaten stammen vom Studierendenwerk Mainz; diese Seite steht in keiner Verbindung zum Studierendenwerk.",
		dLinksH: "Haftung für Links",
		dLinksP: "Diese Seite kann Links zu externen Websites enthalten, auf deren Inhalte wir keinen Einfluss haben. Für diese fremden Inhalte wird keine Haftung übernommen; verantwortlich ist stets der jeweilige Anbieter oder Betreiber der verlinkten Seiten.",

		privacyTitle: "Datenschutzhinweis",
		updatedLabel: "Zuletzt aktualisiert:",
		pIntroH: "Überblick",
		pIntroP: "Diese Seite zeigt die Speisepläne der Mensen des Studierendenwerks Mainz. Sie läuft vollständig in deinem Webbrowser. Diese Seite erklärt, welche Daten bei der Nutzung verarbeitet werden.",
		pDataH: "Speiseplandaten",
		pDataP: "Die Speiseplandaten sind eine Kopie der vom Studierendenwerk Mainz veröffentlichten XML-Datei. Sie wird regelmäßig automatisiert heruntergeladen und von dieser Seite ausgeliefert. Bei der Nutzung des Speiseplans verbindet sich dein Browser daher nur mit dieser Seite; es gibt keine Anfragen an das Studierendenwerk oder andere Dritte, außer du folgst einem Link.",
		pCookiesH: "Keine Cookies, kein Tracking",
		pCookiesP: "Diese Seite setzt keine Cookies und verwendet keine Statistik- oder Tracking-Dienste.",
		pStorageH: "Lokaler Speicher (Local Storage)",
		pStorageP: "Deine Einstellungen (Sprache, ausgewählte Mensen, Ernährungs- und Allergenfilter) werden im Local Storage deines Browsers gespeichert (Schlüssel \"lang\", \"mensen\", \"diet\", \"exclude\"), damit die Seite sie beim nächsten Besuch wiederverwenden kann. Sie werden nur geschrieben, wenn du aktiv eine Einstellung änderst, enthalten keine personenbezogenen Daten und verlassen dein Gerät nicht. Du kannst sie jederzeit durch Löschen der Websitedaten deines Browsers entfernen.",
		pUrlH: "Adresszeile",
		pUrlP: "Die aktuelle Ansicht, das Datum und die Mensa-Auswahl werden in der Adresszeile angezeigt, damit du sie als Lesezeichen speichern oder teilen kannst. Das geschieht lokal in deinem Browser.",
		pMapH: "Karte",
		pMapP: "Die Karte (Link \"Karte\") zeigt die Standorte der Mensen. Anders als der Speiseplan lädt sie Inhalte von folgenden Drittanbietern. Dein Browser übermittelt dabei deine IP-Adresse und die Adresse der Seite (Referrer):",
		pMapLeaflet: "unpkg.com: die Kartenbibliothek Leaflet, bei jedem Aufruf der Karte.",
		pMapTiles: "tile.openstreetmap.org (OpenStreetMap Foundation): die Kartenkacheln, bei jedem Aufruf der Karte.",
		pMapSearch: "nominatim.openstreetmap.org (OpenStreetMap Foundation): die Adresssuche, nur wenn du nach einer Adresse suchst (Enter); dabei wird dein Suchbegriff übermittelt.",
		pMapOsmLink: "Datenschutzerklärung der OpenStreetMap Foundation",
		pMapLocationP: "Dein Standort (Schaltfläche \"Mein Standort\") wird nur ermittelt, nachdem du die Schaltfläche anklickst und es in deinem Browser erlaubst. Er wird nur in deinem Browser verwendet, um ihn auf der Karte anzuzeigen, und weder an diese Seite noch an Dritte gesendet. Dein Gerät oder Browser kann dafür einen eigenen Ortungsdienst verwenden.",
		pMapStorageP: "Die Karte setzt keine Cookies und speichert nichts im Local Storage. Der sichtbare Kartenausschnitt wird in der Adresszeile angezeigt (#map=…), damit du ihn als Lesezeichen speichern oder teilen kannst.",
		pHostingH: "Hosting",
		pHostingP: "Diese Seite wird über {provider} bereitgestellt. Beim Aufruf kann der Hosting-Anbieter technische Verbindungsdaten, einschließlich deiner IP-Adresse, in Server-Logdateien verarbeiten, um die Seite auszuliefern und ihre Sicherheit zu gewährleisten. Einzelheiten findest du in der Datenschutzerklärung des Anbieters:",
		pHostingLink: "Datenschutzerklärung des Hosting-Anbieters",
		providerUnknown: "einen externen Hosting-Dienst",

		menu: "Speiseplan",
		map: "Karte",
		source: "Quellcode",
		imprint: "Impressum",
		privacy: "Datenschutz"
	}
};

const isPlaceholder = s => !s || /\{\{[^}]*\}\}/.test(s);

function detectBrowserLang() {
	const nav = ((navigator.languages && navigator.languages[0]) || navigator.language || "").toLowerCase();
	return nav.startsWith("de") ? "de" : "en";
}

const params = new URLSearchParams(location.search);
let lang = params.get("lang") || localStorage.getItem("lang") || detectBrowserLang();
if (!LANGUAGES.includes(lang)) lang = "en";

// Hosting provider name for the privacy page (filled at deploy time).
const provider = document.body.dataset.hostingProvider;

const langSelect = document.getElementById("langSelect");

function applyLang(l, persist) {
	lang = l;
	if (persist) localStorage.setItem("lang", l);
	document.documentElement.lang = l;
	document.querySelectorAll("[data-i18n]").forEach(el => {
		const text = i18n[l][el.getAttribute("data-i18n")];
		if (text) el.textContent = text.replace("{provider}", isPlaceholder(provider) ? i18n[l].providerUnknown : provider);
	});
	// Source link: the text is the platform name, the hover text says what it is.
	document.querySelectorAll("a[data-source-link]").forEach(a => {
		a.title = `${i18n[l].source}: ${a.getAttribute("href")}`;
	});
	langSelect.value = l;
}

for (const code of LANGUAGES) {
	const opt = document.createElement("option");
	opt.value = code;
	opt.textContent = code.toUpperCase();
	langSelect.append(opt);
}
langSelect.addEventListener("change", () => applyLang(langSelect.value, true));
applyLang(lang, false);

// Hide unfilled placeholders: address lines, contact rows and links.
document.querySelectorAll(".field-value .addr").forEach(el => {
	el.textContent = el.textContent.replace(/\{\{[^}]*\}\}/g, "").trim();
	if (!el.textContent) el.hidden = true;
});
document.querySelectorAll("[data-field]").forEach(row => {
	const v = row.querySelector(".field-value");
	if (!v || !v.textContent.replace(/\{\{[^}]*\}\}/g, "").trim()) row.hidden = true;
});
document.querySelectorAll("a[data-optional-link]").forEach(a => {
	if (isPlaceholder(a.getAttribute("href"))) a.closest("[data-optional]").hidden = true;
});
