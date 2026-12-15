// Map of the Studierendenwerk Mainz canteens (Leaflet + OpenStreetMap + GeoJSON):
// search (own locations + addresses via Nominatim), current location, fullscreen,
// position in the address bar (#map=zoom/lat/lng), scale, mouse position.
// Settings: config.js (+ env.js). Content from the GeoJSON and from the address
// search is only inserted as text (no innerHTML).
(() => {
	"use strict";

	const CFG = window.MAINZMAP_CONFIG;

	// Marker icons: copies of ../../../assets/icon.svg and ../../../assets/icon-foodtruck.svg
	// (inline, so the map needs no extra files). If the icons change, paste the new SVG here.
	const ICONS = {
		canteen: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round"><circle cx="16" cy="16" r="8"/><path d="M4 5v8M2.5 5v5a1.5 1.5 0 0 0 3 0V5M4 13v14M28 5c-2 2-2 7 0 9v13"/></g></svg>`,
		mobile: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g fill="none" stroke="#22c55e" stroke-linecap="round" stroke-linejoin="round"><g stroke-width="3" transform="translate(64 0) scale(-1 1)"><path d="M5 46V15a3 3 0 0 1 3-3h32a3 3 0 0 1 3 3v31M43 22h8l8 9v15M46 25h4.5l5 6H46z"/><path d="M5 46h5M22 46h22M56 46h3"/><circle cx="16" cy="47" r="5"/><circle cx="50" cy="47" r="5"/></g><g stroke-width="2.8" transform="translate(26.275 14.6) scale(0.9)"><circle cx="16" cy="16" r="8"/><path d="M4 5v8M2.5 5v5a1.5 1.5 0 0 0 3 0V5M4 13v14M28 5c-2 2-2 7 0 9v13"/></g></g></svg>`
	};
	const iconUrl = type => "data:image/svg+xml," + encodeURIComponent(ICONS[type]);

	// Logos for the source link (filled): GitHub mark (16x16), GitLab (Simple Icons, CC0, 24x24)
	const LOGOS = {
		github: ["0 0 16 16", "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"],
		gitlab: ["0 0 24 24", "m23.6004 9.5927-.0337-.0862L20.3.9814a.851.851 0 0 0-.3362-.405.8748.8748 0 0 0-.9997.0539.8748.8748 0 0 0-.29.4399l-2.2055 6.748H7.5375l-2.2057-6.748a.8573.8573 0 0 0-.29-.4412.8748.8748 0 0 0-.9997-.0537.8585.8585 0 0 0-.3362.4049L.4332 9.5015l-.0325.0862a6.0657 6.0657 0 0 0 2.0119 7.0105l.0113.0087.03.0213 4.976 3.7264 2.462 1.8633 1.4995 1.1321a1.0085 1.0085 0 0 0 1.2197 0l1.4995-1.1321 2.4619-1.8633 5.006-3.7489.0125-.01a6.0682 6.0682 0 0 0 2.0094-7.003z"]
	};

	// Button icons (24x24, stroke only)
	const BTN = {
		search: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM16 16l5 5",
		locate: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM12 2v4M12 18v4M2 12h4M18 12h4",
		fullscreen: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
		exitFullscreen: "M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5"
	};

	const params = new URLSearchParams(location.search);
	const lang = ["de", "en"].includes(params.get("lang"))
		? params.get("lang")
		: ((navigator.language || "").toLowerCase().startsWith("de") ? "de" : "en");
	document.documentElement.lang = lang;

	const I18N = {
		de: {
			title: "Karte der Mensen",
			type_canteen: "Mensa",
			type_cafe: "Café",
			type_mobile: "Mobiler Verkauf",
			building: "Gebäude",
			menu: "Zum Speiseplan",
			noMenu: "Kein Speiseplan verfügbar.",
			legendCanteen: "Mensa / Café",
			legendMobile: "Mobil (Food-Truck, Döner-Mobil, Mensa-Blitz)",
			loadError: "Die Standorte konnten nicht geladen werden.",
			search: "Suche",
			searchPlaceholder: "Mensa, Straße, Ort …",
			searchButton: "Suchen",
			searchLocations: "Standorte",
			searchAddresses: "Adressen (OpenStreetMap)",
			searchHint: "Enter drücken, um auch nach Adressen zu suchen.",
			searching: "Suche läuft …",
			searchNone: "Nichts gefunden.",
			searchError: "Die Adresssuche ist fehlgeschlagen.",
			locate: "Mein Standort",
			locateHere: "Mein Standort (± {m} m)",
			locateDenied: "Der Zugriff auf den Standort wurde nicht erlaubt.",
			locateError: "Der Standort konnte nicht ermittelt werden.",
			locateInsecure: "Der Standort ist nur über HTTPS verfügbar.",
			fullscreen: "Vollbild",
			exitFullscreen: "Vollbild beenden",
			linkMenu: "Speiseplan",
			linkSource: "Quellcode", // same word as in the menu app
			linkImprint: "Impressum",
			linkPrivacy: "Datenschutz"
		},
		en: {
			title: "Map of the canteens",
			type_canteen: "Canteen",
			type_cafe: "Café",
			type_mobile: "Mobile sales",
			building: "Building",
			menu: "Show menu",
			noMenu: "No menu available.",
			legendCanteen: "Canteen / café",
			legendMobile: "Mobile (food truck, Döner-Mobil, Mensa-Blitz)",
			loadError: "The locations could not be loaded.",
			search: "Search",
			searchPlaceholder: "Canteen, street, place …",
			searchButton: "Search",
			searchLocations: "Locations",
			searchAddresses: "Addresses (OpenStreetMap)",
			searchHint: "Press Enter to search addresses as well.",
			searching: "Searching …",
			searchNone: "Nothing found.",
			searchError: "The address search failed.",
			locate: "My location",
			locateHere: "My location (± {m} m)",
			locateDenied: "Access to the location was not allowed.",
			locateError: "The location could not be determined.",
			locateInsecure: "The location is only available via HTTPS.",
			fullscreen: "Fullscreen",
			exitFullscreen: "Exit fullscreen",
			linkMenu: "Menu",
			linkSource: "Source code",
			linkImprint: "Imprint",
			linkPrivacy: "Privacy"
		}
	};
	const t = key => I18N[lang][key] || "";
	const label = key => t(key) || String(key || ""); // I18N key or literal text
	document.getElementById("map").setAttribute("aria-label", t("title"));

	// {de, en} object or plain string -> text in the current language
	function text(v) {
		if (v && typeof v === "object") return v[lang] || v.de || v.en || "";
		return typeof v === "string" ? v : "";
	}

	function el(tag, cls, content) {
		const e = document.createElement(tag);
		if (cls) e.className = cls;
		if (content) e.textContent = content;
		return e;
	}

	function svgIcon(d, viewBox, cls) {
		const ns = "http://www.w3.org/2000/svg";
		const svg = document.createElementNS(ns, "svg");
		svg.setAttribute("viewBox", viewBox || "0 0 24 24");
		svg.setAttribute("aria-hidden", "true");
		if (cls) svg.setAttribute("class", cls);
		const path = document.createElementNS(ns, "path");
		path.setAttribute("d", d);
		svg.append(path);
		return svg;
	}

	const isMobile = type => type === "mobile";

	function markerElement(type) {
		const div = el("div", `mm-marker ${isMobile(type) ? "mm-mobile" : "mm-canteen"}`);
		const img = el("img");
		img.src = iconUrl(isMobile(type) ? "mobile" : "canteen");
		img.alt = "";
		div.append(img);
		return div;
	}

	function markerIcon(type) {
		const size = 36;
		return L.divIcon({
			html: markerElement(type),
			className: "",
			iconSize: [size, size],
			iconAnchor: [size / 2, size / 2],
			popupAnchor: [0, -size / 2]
		});
	}

	function title(p) {
		const place = text(p.place);
		return place ? `${p.name} – ${place}` : (p.name || p.id);
	}

	// Link to the menu web app with this canteen preselected (speiseplanUrl may be relative, e.g. on Pages).
	function menuLink(id) {
		const u = new URL(CFG.speiseplanUrl, location.href);
		u.searchParams.set("m", id);
		u.searchParams.set("lang", lang); // remove this line to let the app choose the language
		return u.href;
	}

	function popupContent(p) {
		const box = el("div", "mm-popup");
		box.append(el("h3", null, p.name || p.id));
		const place = text(p.place);
		if (place) box.append(el("p", "mm-place", place));
		box.append(el("p", "mm-type", t(`type_${p.type}`)));
		const desc = text(p.description);
		if (desc) box.append(el("p", null, desc));

		const a = p.address;
		if (a && typeof a === "object") {
			const lines = [a.street, [a.zip, a.city].filter(Boolean).join(" ")].filter(Boolean);
			if (lines.length) {
				const pa = el("p");
				lines.forEach((line, i) => {
					if (i) pa.append(el("br"));
					pa.append(String(line));
				});
				box.append(pa);
			}
		}
		// Building number from the uni map (disabled; remove the comments to show it again)
		//if (p.uniMap && p.uniMap.buildingNumber) {
		//	box.append(el("p", "mm-hint", `${t("building")} ${p.uniMap.buildingNumber}`));
		//}

		if (p.menu === false) {
			box.append(el("p", "mm-hint", t("noMenu")));
		} else if (CFG.speiseplanUrl) {
			const link = el("a", "mm-menu", t("menu"));
			link.href = menuLink(p.id);
			link.target = "_blank"; // new tab, the map stays open (remove this line for the same tab)
			link.rel = "noopener";
			box.append(link);
		}
		return box;
	}

	// Message box top right; with timeout it disappears again.
	function showMessage(msg, timeoutMs) {
		const ctl = L.control({ position: "topright" });
		ctl.onAdd = () => el("div", "mm-message", msg);
		ctl.addTo(map);
		if (timeoutMs) setTimeout(() => ctl.remove(), timeoutMs);
	}

	// Control with leaflet-bar look; clicks/scrolling inside do not move the map.
	function barControl(position, cls, build) {
		const ctl = L.control({ position });
		ctl.onAdd = () => {
			const div = el("div", `leaflet-bar ${cls || ""}`.trim());
			L.DomEvent.disableClickPropagation(div);
			L.DomEvent.disableScrollPropagation(div);
			build(div);
			return div;
		};
		return ctl.addTo(map);
	}

	function barButton(parent, buttonLabel, icon, onClick) {
		const a = el("a", "mm-btn");
		a.href = "#";
		a.setAttribute("role", "button");
		a.title = buttonLabel;
		a.setAttribute("aria-label", buttonLabel);
		a.append(svgIcon(icon));
		L.DomEvent.on(a, "click", e => {
			L.DomEvent.preventDefault(e);
			onClick();
		});
		parent.append(a);
		return a;
	}

	// --- map -------------------------------------------------------------------
	const map = L.map("map");
	L.tileLayer(CFG.tileUrl, { maxZoom: 19, attribution: CFG.tileAttribution }).addTo(map);

	// --- links at the bottom right, before "Leaflet" (CFG.links); texts are inserted as text only
	function linkIcon(name) {
		if (name === "menu") {
			const img = el("img", "mm-link-icon");
			img.src = iconUrl("canteen");
			img.alt = "";
			return img;
		}
		if (LOGOS[name]) {
			const logo = svgIcon(LOGOS[name][1], LOGOS[name][0], "mm-link-icon");
			logo.firstChild.setAttribute("fill", "currentColor");
			return logo;
		}
		return null;
	}
	const links = (CFG.links || []).filter(l => l.url).map(l => {
		const u = new URL(l.url, location.href);
		if (l.lang) u.searchParams.set("lang", lang);
		const a = el("a");
		a.href = u.href; // own pages: same tab (no target)
		a.rel = "noopener noreferrer";
		a.dataset.ownLink = "";
		a.title = `${label(l.title)}: ${u.href.replace(/[?&]lang=(de|en)$/, "")}`;
		const icon = linkIcon(l.icon);
		if (icon) a.append(icon);
		if (l.showText || !icon) a.append((icon ? " " : "") + label(l.text));
		else a.setAttribute("aria-label", a.title); // icon only
		return a.outerHTML;
	});
	if (links.length) {
		const sep = ' <span aria-hidden="true">|</span> ';
		const ctl = map.attributionControl;
		ctl.setPrefix(links.join(sep) + sep + ctl.options.prefix);
	}
	// Other links at the bottom right (Leaflet, OpenStreetMap) open in a new tab. Set on click,
	// because Leaflet re-renders the attribution (their HTML stays unchanged).
	map.attributionControl.getContainer().addEventListener("click", e => {
		const a = e.target.closest("a");
		if (a && !a.hasAttribute("data-own-link")) {
			a.target = "_blank";
			a.rel = "noopener noreferrer";
		}
	});

	// --- position in the address bar: #map=<zoom>/<lat>/<lng> (like openstreetmap.org)
	function parseHash() {
		const m = /^#map=(\d{1,2})\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)$/.exec(location.hash);
		if (!m) return null;
		const zoom = Number(m[1]), lat = Number(m[2]), lng = Number(m[3]);
		if (zoom > 19 || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
		return { center: [lat, lng], zoom };
	}
	function formatHash() {
		const c = map.getCenter(), zoom = map.getZoom();
		const digits = Math.max(0, Math.ceil(Math.log(zoom) / Math.LN2)); // ~ zoom-dependent precision
		return `#map=${zoom}/${c.lat.toFixed(digits)}/${c.lng.toFixed(digits)}`;
	}
	const startView = parseHash();
	map.setView(startView ? startView.center : [49.993, 8.24], startView ? startView.zoom : 15);
	map.on("moveend", () => {
		const hash = formatHash();
		if (hash !== location.hash) history.replaceState(null, "", hash);
	});
	window.addEventListener("hashchange", () => {
		const v = parseHash();
		if (v) map.setView(v.center, v.zoom);
	});

	// --- search: own locations (while typing) + addresses via Nominatim (on Enter)
	const places = []; // { marker, label, sub, haystack }
	const norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
	function strings(v, out) {
		if (typeof v === "string" || typeof v === "number") out.push(String(v));
		else if (v && typeof v === "object") Object.values(v).forEach(x => strings(x, out));
		return out;
	}
	function searchLocal(q) {
		const words = norm(q).split(/\s+/).filter(Boolean);
		if (!words.length) return [];
		return places.filter(p => words.every(w => p.haystack.includes(w))).slice(0, 8);
	}

	const geocodeCache = new Map();
	let lastGeocode = 0, geocodeAbort = null;
	async function geocode(q) {
		if (geocodeCache.has(q)) return geocodeCache.get(q);
		const wait = 1000 - (Date.now() - lastGeocode); // Nominatim: max. 1 request per second
		if (wait > 0) await new Promise(r => setTimeout(r, wait));
		lastGeocode = Date.now();
		if (geocodeAbort) geocodeAbort.abort();
		geocodeAbort = new AbortController();
		const u = new URL(CFG.geocoderUrl, location.href);
		u.search = new URLSearchParams({
			q, format: "jsonv2", limit: "5", countrycodes: "de",
			"accept-language": lang, viewbox: CFG.searchViewbox
		}).toString();
		const res = await fetch(u, { signal: geocodeAbort.signal });
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const data = await res.json();
		if (!Array.isArray(data)) throw new Error("unexpected response");
		geocodeCache.set(q, data);
		return data;
	}

	let searchLayer = null;
	function showAddress(r) {
		if (searchLayer) searchLayer.remove();
		const latlng = [Number(r.lat), Number(r.lon)];
		const bb = (r.boundingbox || []).map(Number); // [minLat, maxLat, minLon, maxLon]
		if (bb.length === 4 && bb.every(Number.isFinite)) {
			map.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]], { maxZoom: 18 });
		} else {
			map.setView(latlng, 17);
		}
		searchLayer = L.circleMarker(latlng, { radius: 8, color: "#2563eb", weight: 3, fillOpacity: .3 })
			.bindPopup(el("div", null, r.display_name))
			.addTo(map)
			.openPopup();
	}

	function openPlace(p) {
		map.setView(p.marker.getLatLng(), Math.max(map.getZoom(), 17));
		p.marker.openPopup();
	}

	barControl("topleft", "mm-search", box => {
		const btn = barButton(box, t("search"), BTN.search, () => setOpen(panel.hidden));
		btn.setAttribute("aria-expanded", "false");
		const panel = el("div", "mm-search-panel");
		panel.hidden = true;
		const form = el("form");
		form.setAttribute("role", "search");
		const input = el("input");
		input.type = "search";
		input.placeholder = t("searchPlaceholder");
		input.setAttribute("aria-label", t("search"));
		input.autocomplete = "off";
		const submit = el("button", null, t("searchButton"));
		submit.type = "submit";
		form.append(input, submit);
		const list = el("ul", "mm-results");
		list.hidden = true;
		const note = el("p", "mm-note", t("searchHint"));
		note.hidden = true;
		panel.append(form, list, note);
		box.append(panel);

		function setOpen(open) {
			panel.hidden = !open;
			btn.setAttribute("aria-expanded", String(open));
			if (open) input.focus();
		}
		const closeOnSmallScreen = () => { if (matchMedia("(max-width: 600px)").matches) setOpen(false); };

		function item(itemLabel, sub, onSelect) {
			const li = el("li");
			const b = el("button");
			b.type = "button";
			b.append(el("span", null, itemLabel));
			if (sub) b.append(el("small", null, sub));
			b.addEventListener("click", () => { onSelect(); closeOnSmallScreen(); });
			li.append(b);
			return li;
		}

		// remote: undefined = not searched yet, "loading", "error" or array of results
		function render(q, remote) {
			list.replaceChildren();
			note.hidden = true;
			if (!q.trim()) { list.hidden = true; return; }
			const local = searchLocal(q);
			if (local.length) {
				list.append(el("li", "mm-head", t("searchLocations")));
				local.forEach(p => list.append(item(p.label, p.sub, () => openPlace(p))));
			}
			if (remote === "loading") list.append(el("li", "mm-info", t("searching")));
			else if (remote === "error") list.append(el("li", "mm-info", t("searchError")));
			else if (Array.isArray(remote) && remote.length) {
				list.append(el("li", "mm-head", t("searchAddresses")));
				remote.forEach(r => list.append(item(r.name || r.display_name.split(",")[0], r.display_name, () => showAddress(r))));
			}
			if (!list.children.length && (remote !== undefined || !CFG.geocoderUrl)) {
				list.append(el("li", "mm-info", t("searchNone")));
			}
			list.hidden = !list.children.length;
			note.hidden = !(CFG.geocoderUrl && remote === undefined);
		}

		input.addEventListener("input", () => render(input.value));
		input.addEventListener("keydown", e => { if (e.key === "Escape") setOpen(false); });
		form.addEventListener("submit", e => {
			e.preventDefault();
			const q = input.value.trim();
			if (!q || !CFG.geocoderUrl) return render(input.value);
			render(q, "loading");
			geocode(q)
				.then(results => { if (input.value.trim() === q) render(q, results); })
				.catch(err => {
					if (err.name === "AbortError") return;
					console.error("Geocoder:", err);
					if (input.value.trim() === q) render(q, "error");
				});
		});
		map.on("click", () => setOpen(false));
	});

	// --- current location (Leaflet: map.locate + events; button and display here)
	const locLayer = L.layerGroup().addTo(map);
	let locating = false, firstFix = true, locBtn;
	function stopLocate() {
		map.stopLocate();
		locLayer.clearLayers();
		locating = false;
		locBtn.classList.remove("mm-busy", "mm-active");
	}
	barControl("topleft", null, box => {
		locBtn = barButton(box, t("locate"), BTN.locate, () => {
			if (locating) return stopLocate();
			if (!window.isSecureContext) return showMessage(t("locateInsecure"), 6000);
			locating = true;
			firstFix = true;
			locBtn.classList.add("mm-busy");
			map.locate({ watch: true, enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
		});
	});
	map.on("locationfound", e => {
		if (!locating) return;
		locBtn.classList.remove("mm-busy");
		locBtn.classList.add("mm-active");
		locLayer.clearLayers();
		L.circle(e.latlng, { radius: e.accuracy, color: "#2563eb", weight: 1, fillOpacity: .1, interactive: false }).addTo(locLayer);
		L.circleMarker(e.latlng, { radius: 7, color: "#fff", weight: 2, fillColor: "#2563eb", fillOpacity: 1 })
			.bindTooltip(t("locateHere").replace("{m}", Math.round(e.accuracy)))
			.addTo(locLayer);
		if (firstFix) { // only center once, then the user can move the map freely
			firstFix = false;
			map.fitBounds(e.bounds, { maxZoom: 17 });
		}
	});
	map.on("locationerror", e => {
		if (!locating) return;
		if (e.code === 3 && !firstFix) return; // timeout while watching: keep the last position
		stopLocate();
		showMessage(e.code === 1 ? t("locateDenied") : t("locateError"), 6000);
	});

	// --- fullscreen (Fullscreen API; not available for page elements on iPhone -> no button)
	const container = map.getContainer();
	const fsEnabled = document.fullscreenEnabled || document.webkitFullscreenEnabled;
	const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
	if (fsEnabled) {
		let fsBtn;
		barControl("topleft", null, box => {
			fsBtn = barButton(box, t("fullscreen"), BTN.fullscreen, () => {
				const p = fsElement()
					? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
					: (container.requestFullscreen || container.webkitRequestFullscreen).call(container);
				Promise.resolve(p).catch(err => console.error("Fullscreen:", err));
			});
		});
		const onChange = () => {
			const on = Boolean(fsElement());
			const fsLabel = t(on ? "exitFullscreen" : "fullscreen");
			fsBtn.title = fsLabel;
			fsBtn.setAttribute("aria-label", fsLabel);
			fsBtn.replaceChildren(svgIcon(on ? BTN.exitFullscreen : BTN.fullscreen));
			map.invalidateSize();
		};
		document.addEventListener("fullscreenchange", onChange);
		document.addEventListener("webkitfullscreenchange", onChange);
	}

	// --- scale + mouse position (only with a mouse)
	L.control.scale({ imperial: false }).addTo(map);
	if (matchMedia("(pointer: fine)").matches) {
		const pos = L.control({ position: "bottomright" });
		pos.onAdd = () => {
			const div = el("div", "mm-coords");
			map.on("mousemove", e => { div.textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`; });
			map.on("mouseout", () => { div.textContent = ""; });
			return div;
		};
		pos.addTo(map);
	}

	// --- legend
	const legend = L.control({ position: "bottomleft" });
	legend.onAdd = () => {
		const box = el("div", "mm-legend");
		for (const [type, key] of [["canteen", "legendCanteen"], ["mobile", "legendMobile"]]) {
			const row = el("div");
			row.append(markerElement(type), el("span", null, t(key)));
			box.append(row);
		}
		return box;
	};
	legend.addTo(map);

	// --- locations
	fetch(CFG.geojsonUrl)
		.then(res => {
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return res.json();
		})
		.then(geojson => {
			if (geojson.status === "error" || !Array.isArray(geojson.features) || !geojson.features.length) {
				throw new Error(geojson.error || "no features");
			}
			const layer = L.geoJSON(geojson, {
				pointToLayer: (f, latlng) => L.marker(latlng, {
					icon: markerIcon(f.properties.type),
					title: title(f.properties),
					riseOnHover: true
				}),
				onEachFeature: (f, marker) => {
					marker.bindPopup(() => popupContent(f.properties));
					places.push({
						marker,
						label: title(f.properties),
						sub: t(`type_${f.properties.type}`),
						haystack: norm(strings(f.properties, []).join(" "))
					});
				}
			}).addTo(map);

			// Initial view (unless given in the address): all places in the focus city (or no address), otherwise all.
			if (startView) return;
			const focus = geojson.features
				.filter(f => !f.properties.address || f.properties.address.city === CFG.focusCity)
				.map(f => [f.geometry.coordinates[1], f.geometry.coordinates[0]]);
			map.fitBounds(focus.length ? L.latLngBounds(focus) : layer.getBounds(), { padding: [30, 30] });
		})
		.catch(err => {
			console.error("GeoJSON:", err);
			showMessage(t("loadError"));
		});
})();
