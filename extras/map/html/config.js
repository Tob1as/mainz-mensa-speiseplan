// Settings of the map. Values from env.js (window.MAINZMAP_ENV) take precedence over
// the defaults below (Docker: environment variables, Pages: relative URLs).
(() => {
	"use strict";

	const ENV = window.MAINZMAP_ENV || {};
	// value from env.js if the key is set there (also "" = disabled), otherwise the default
	const env = (key, def) => (Object.prototype.hasOwnProperty.call(ENV, key) ? String(ENV[key]) : def);

	const CONFIG = {
		// GeoJSON of the canteen locations (published with the menu on GitHub Pages)
		geojsonUrl: env("geojsonUrl", "https://tob1as.github.io/mainz-mensa-speiseplan/locations.geojson"),
		// Menu web app; popups link to ?m=<id>&lang=<de|en> (canteen preselected)
		speiseplanUrl: env("speiseplanUrl", "https://tob1as.github.io/mainz-mensa-speiseplan/"),
		// Source code (link bottom right) and its icon: "github" or "gitlab"
		sourceUrl: env("sourceUrl", "https://github.com/Tob1as/mainz-mensa-speiseplan"),
		sourceIcon: env("sourceIcon", "github"),
		// Address search (Nominatim, https://operations.osmfoundation.org/policies/nominatim/:
		// max. 1 request/s, no autocomplete -> only on Enter). "" = search only the own locations.
		geocoderUrl: env("geocoderUrl", "https://nominatim.openstreetmap.org/search"),
		// Imprint / privacy policy (links bottom right), "" = no link
		imprintUrl: env("imprintUrl", ""),
		privacyUrl: env("privacyUrl", ""),

		// --- only here (not via env.js) ---
		// Preferred search area (lon1,lat1,lon2,lat2), results outside are still possible
		searchViewbox: "7.75,50.15,8.55,49.8",
		// Initial view: bounds of all places in this city (Bingen is ~25 km away)
		focusCity: "Mainz",
		// OpenStreetMap tiles (respect https://operations.osmfoundation.org/policies/tiles/).
		// Another tile server also needs to be allowed in img-src of the CSP (nginx/).
		tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
		tileAttribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
	};

	// Links at the bottom right before "Leaflet", in this order ("[icon] text | ... | Leaflet | © OpenStreetMap").
	// Same order as on the other pages: menu, (map), source code, privacy, imprint.
	//   url:      target ("" = link not shown; relative URLs are resolved against the page)
	//   icon:     "menu" (app icon), "github", "gitlab" or null
	//   showText: false = icon only (text is then only the hover text), true = icon + text
	//   text:     visible text (I18N key in map.js or literal text)
	//   title:    hover text "<title>: <url>" (I18N key or literal text)
	//   lang:     true = append ?lang=<de|en>
	// With imprint/privacy links the menu link shows only its icon (less space).
	const legalLinks = Boolean(CONFIG.imprintUrl || CONFIG.privacyUrl);
	CONFIG.links = [
		{ url: CONFIG.speiseplanUrl, icon: "menu", showText: !legalLinks, text: "linkMenu", title: "linkMenu", lang: true },
		{ url: CONFIG.sourceUrl, icon: CONFIG.sourceIcon, showText: false, text: CONFIG.sourceIcon === "gitlab" ? "GitLab" : "GitHub", title: "linkSource" },
		{ url: CONFIG.privacyUrl, icon: null, showText: true, text: "linkPrivacy", title: "linkPrivacy" },
		{ url: CONFIG.imprintUrl, icon: null, showText: true, text: "linkImprint", title: "linkImprint" }
	];

	window.MAINZMAP_CONFIG = CONFIG;
})();
