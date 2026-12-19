// Sven Homes dark map theme: recolors OpenFreeMap "fiord" into the brand's Atlantic palette.
// Use: map.on("style.load", () => SVEN.applyMapTheme(map));
window.SVEN = window.SVEN || {};
SVEN.mapTheme = {
  land: "#10304f", water: "#0a1f36", park: "#143a52", building: "#0c2740",
  roadMinor: "#1f4468", roadMajor: "#2a5582", roadCasing: "#0d2a47",
  highway: "rgba(229,166,99,0.45)", highwayCasing: "rgba(229,166,99,0.18)",
  label: "#E9D8BE", labelMuted: "#9fb3c8", waterLabel: "#5f86ad", halo: "#0d2a47",
  pinSat: "#6FB1EA", pinSun: "#E5A663", pinBoth: "#FCFAF6", pinStroke: "#0d2a47",
  cluster: "#E9D8BE", clusterText: "#17416A",
};
SVEN.applyMapTheme = function (map) {
  const T = SVEN.mapTheme;
  const set = (id, prop, val) => { try { map.setPaintProperty(id, prop, val); } catch (e) {} };
  for (const l of map.getStyle().layers) {
    const id = l.id;
    if (l.type === "background") set(id, "background-color", T.land);
    else if (l.type === "fill") {
      if (/water|ocean|lake/.test(id)) set(id, "fill-color", T.water);
      else if (/park|wood|grass|landcover/.test(id)) set(id, "fill-color", T.park);
      else if (/building/.test(id)) set(id, "fill-color", T.building);
      else if (/residential|landuse/.test(id)) { set(id, "fill-color", T.land); set(id, "fill-opacity", 1); }
      else if (/aeroway|pier|road_area/.test(id)) set(id, "fill-color", T.roadMinor);
    } else if (l.type === "line") {
      if (/waterway/.test(id)) set(id, "line-color", T.water);
      else if (/motorway.*(inner|subtle)/.test(id)) set(id, "line-color", T.highway);
      else if (/motorway.*casing/.test(id)) set(id, "line-color", T.highwayCasing);
      else if (/major.*casing/.test(id)) set(id, "line-color", T.roadCasing);
      else if (/major|trunk|primary/.test(id)) set(id, "line-color", T.roadMajor);
      else if (/minor|path|service|road|aeroway/.test(id)) set(id, "line-color", T.roadMinor);
      else if (/park_outline/.test(id)) set(id, "line-color", T.park);
      else if (/rail/.test(id)) set(id, "line-color", T.roadCasing);
      else if (/boundary/.test(id)) set(id, "line-color", "rgba(233,216,190,0.25)");
    } else if (l.type === "symbol") {
      const water = /water/.test(id), road = /highway|road/.test(id);
      set(id, "text-color", water ? T.waterLabel : road ? T.labelMuted : T.label);
      set(id, "text-halo-color", T.halo);
    }
  }
};

// Sven's office (Miranda Executive Realty, 2598 E Sunrise Blvd): a gold star with a label on every map.
// Use once after creating a map: SVEN.addOffice(map, utmSource, { labelZoom }). A DOM marker, so it survives style reloads and sits above map layers.
SVEN.office = { lng: -80.1111, lat: 26.1375, label: "Sven @ Miranda Executive Realty" };
SVEN.addOffice = function (map, src, opts) {
  opts = opts || {};
  const O = SVEN.office, S = SVEN;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const el = document.createElement("button");
  el.type = "button"; el.className = "sv-office"; el.setAttribute("aria-label", O.label + ": office details");
  el.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z" fill="#E5A663" stroke="#0a1f36" stroke-width="1.6" stroke-linejoin="round"/></svg><span>${esc(O.label)}</span>`;
  const contact = S.withSource ? S.withSource(S.contactUrl, Object.assign({ utm_content: "office" }, src || {})) : S.contactUrl;
  const dir = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Miranda Executive Realty, " + S.brokerageAddress);
  const html = `<div class="sv-office-pop"><div class="k">My office</div><h3>${esc(S.name)}</h3><div>${esc(S.brokerage)}</div>
    <div class="ad">${esc(S.brokerageAddress)}</div><a class="ph" href="tel:${S.phoneE164}">${esc(S.phone)}</a>
    <div class="bt"><a class="c" href="${esc(contact)}">Contact Sven</a><a href="${esc(dir)}" target="_blank" rel="noopener">Directions</a></div></div>`;
  const popup = new maplibregl.Popup({ offset: 16, maxWidth: "260px", className: "sv-office-popup" }).setHTML(html);
  // Taps on the star are for the star only, not the town or listing underneath it.
  ["click", "mousedown", "mouseup", "touchstart", "touchend", "pointerdown", "pointerup", "dblclick"].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));
  const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([O.lng, O.lat]).setPopup(popup).addTo(map);
  el.addEventListener("click", () => marker.togglePopup()); // MapLibre opens marker popups from the map's click, which the line above stops
  // The label only once the map is close enough that it doesn't crowd the view.
  const labelZoom = opts.labelZoom || 10.5; // busier maps (open houses) pass a higher one
  const sync = () => el.classList.toggle("far", map.getZoom() < labelZoom);
  map.on("zoom", sync); sync();
};
