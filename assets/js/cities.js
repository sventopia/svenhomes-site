// South Florida cities and towns map (maps.sven.homes/south-florida/cities/): Palm Beach, Broward, Miami-Dade.
// Data: data/south-florida/{municipalities,labels,counties}.geojson, built by sven-homes/bin/build-south-florida-municipalities.py.
// Overview: the three counties, towns faint in blues, county lines strong. A county (click, list, or zooming in)
// shows its towns in colour with names; zoomed in further, the town in the middle is highlighted.
// Towns with neighborhood data (data/south-florida/neighborhoods.geojson, sven-homes/bin/build-neighborhoods.py) show
// their neighborhoods when the town is in focus; zoomed in further, the neighborhood in the middle is highlighted.
// ?county=<id> opens a county, ?town=<slug> a town, ?town=<slug>&hood=<slug> a neighborhood. Boundaries only: no listings.
(function () {
  const S = window.SVEN, $ = (id) => document.getElementById(id);
  const ROOT = "../../";
  const PALETTE = ["#4f8fd0", "#E5A663", "#3fb0a8", "#cf7f9a", "#93b98d", "#a091d3", "#E9D8BE"];
  const BLUES = ["#5d93cc", "#3e73ab", "#86b4e2", "#2f6299", "#4b84c0", "#729fd2", "#3769a3"];
  const OTHER = { unincorporated: "#9baaba", tribal: "#c4a068", county: "#c4a068" };
  const SHORT = { "palm-beach": "Palm Beach", broward: "Broward", "miami-dade": "Miami-Dade" };
  const UNINC = {
    broward: "Land in Broward that isn't part of any city, mostly the Everglades west of the suburbs. The County provides its services.",
    "miami-dade": "Land in Miami-Dade that isn't part of any city, including large communities such as Kendall and Westchester, farmland and the Everglades. The County provides its services.",
    "palm-beach": "Land in Palm Beach County that isn't part of any city, including large suburban areas west of the coastal cities, farmland and the Everglades. The County provides its services.",
  };
  const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const src = { utm_medium: "map", utm_campaign: "south-florida-cities" };
  const phone = () => window.matchMedia("(max-width:820px)").matches;
  let map, places = [], bySlug = {}, counties = [], byCounty = {}, labels = {}, popup = null;
  let county = null, selected = null, focused = null, allBounds = null;
  let hoods = [], byHood = {}, hoodsByTown = {}, hoodLabels = {}, hoodSel = null, hoodFocus = null;
  const hasHoods = (t) => !!(t && hoodsByTown[t] && hoodsByTown[t].length);
  const hoodId = (town, name) => town + "--" + slug(name);

  // Towns and unincorporated communities (census designated places such as Westchester) are both "places people name".
  const isPlace = (p) => p.kind === "municipality" || p.kind === "community";
  const COMM_NOTE = (p) => `Not a city: ${p.name} is an unincorporated community, so ${SHORT[p.county]} County provides its services, zoning and permits. Its lines are the U.S. Census Bureau's census designated place.`;
  const colorOf = (p) => isPlace(p) ? PALETTE[p.color % PALETTE.length] : OTHER[p.kind];
  const area = (p) => (p.sq_mi < 0.1 ? p.sq_mi.toFixed(2) : p.sq_mi.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })) + " sq mi";
  const labelOf = (p) => labels[p.slug] || [(p.bbox[0] + p.bbox[2]) / 2, (p.bbox[1] + p.bbox[3]) / 2];
  const setUrl = (k, v) => { const u = new URL(location.href); v ? u.searchParams.set(k, v) : u.searchParams.delete(k); history.replaceState(null, "", u); };

  // ---------- cards and lists ----------
  function infoHtml(p) {
    const sw = `<span class="sw" style="background:${colorOf(p)}"></span>`;
    if (!isPlace(p)) {
      const note = p.kind === "unincorporated" ? UNINC[p.county]
        : p.kind === "tribal" ? "Seminole Tribe of Florida land, including the Hollywood Reservation." : "County-run land such as the airport and Port Everglades.";
      return `<div class="info"><div class="hd">${sw}<h2>${esc(p.name)}</h2></div><div class="sub">${esc(p.type)} · ${area(p)}</div><div class="bd">${esc(note)}</div></div>`;
    }
    const nb = p.borders.map((s) => bySlug[s]).filter(Boolean);
    const borders = nb.length ? `<b>Borders:</b> ${nb.map((b) => `<a href="?town=${b.slug}" data-town="${b.slug}">${esc(b.name)}</a>${b.county !== p.county ? ` <span class="cty">(${SHORT[b.county]})</span>` : ""}`).join(", ")}` : "";
    const ask = `<a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: p.slug }, src)))}">Ask Sven about ${esc(p.name)}</a>`;
    const hl = hoodsByTown[p.slug] || [];
    const hoodList = hl.length ? `<div class="bd hl"><b>${hl.length} neighborhoods:</b> ${hl.map((h) => `<a href="?town=${p.slug}&hood=${h.slug}" data-hood="${h.id}">${esc(h.name)}</a>`).join(", ")}</div>` : "";
    const note = p.kind === "community" ? `<div class="bd">${esc(COMM_NOTE(p))}</div>` : "";
    return `<div class="info"><div class="hd">${sw}<h2>${esc(p.name)}</h2></div><div class="sub">${esc(p.type)} · ${SHORT[p.county]} County · ${area(p)}</div>${note}<div class="bd">${borders}</div>${hoodList}${ohLink(p.slug, "", p.name)}${ask}</div>`;
  }
  // "Maps for this place": every other map that covers it (SVEN.maps in config.js), opened at this town or neighborhood.
  function ohLink(town, hood, name) {
    const t = bySlug[town]; if (!t) return "";
    const l = S.mapsFor(town, t.county, hood);
    // Place pages exist for Broward towns and their neighborhoods (sven-homes/bin/build-place-pages.py).
    const pageUrl = t.county === "broward" ? S.root + town + "/" + (hood ? hood + "/" : "") : null;
    const about = pageUrl ? `<a class="oh" href="${esc(S.keepUtm(pageUrl))}">About ${esc(name)}: boundaries and streets →</a>` : "";
    return `<div class="more"><div class="mh">More on ${esc(name)}</div>${about}${l.map((x) => `<a class="oh" href="${esc(x.href)}">${esc(x.map.place.replace("{name}", name))} →</a>`).join("")}</div>`;
  }
  function hoodHtml(h) {
    const sw = `<span class="sw" style="background:${PALETTE[h.color % PALETTE.length]}"></span>`;
    const nb = h.borders.map((n) => byHood[hoodId(h.town, n)]).filter(Boolean);
    const borders = nb.length ? `<b>Borders:</b> ${nb.map((b) => `<a href="?town=${b.town}&hood=${b.slug}" data-hood="${b.id}">${esc(b.name)}</a>`).join(", ")}` : "";
    const ask = `<a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: h.id }, src)))}">Ask Sven about ${esc(h.name)}</a>`;
    return `<div class="info"><div class="hd">${sw}<h2>${esc(h.name)}</h2></div><div class="sub">Neighborhood · <a href="?town=${h.town}" data-town="${h.town}">${esc(h.town_name)}</a> · ${area(h)}</div><div class="bd">${borders}</div>${ohLink(h.town, h.slug, h.name)}${ask}</div>`;
  }

  const townLi = (p, showCounty) => `<li data-town="${p.slug}" class="${focused === p.slug ? "active" : ""}"><span class="sw" style="background:${colorOf(p)}"></span>
      <span><div class="nm">${esc(p.name)}</div><div class="mt">${esc(isPlace(p) ? p.type + " · " + (showCounty ? SHORT[p.county] + " · " : "") + area(p) : p.type)}</div></span></li>`;

  function renderPanel() {
    const q = slug($("search").value);
    document.body.classList.toggle("in-county", !!county);
    const c = county && byCounty[county];
    $("back").hidden = !county;
    $("title").textContent = c ? c.name : "South Florida cities and towns";
    const nAll = places.filter((p) => p.kind === "municipality").length;
    $("intro").textContent = c
      ? `${c.name} has ${c.towns} cities, towns and villages` + (c.communities ? `, and ${c.communities} named unincorporated communities` : "") + `. Tap one to see its boundaries and which places it borders.` + hoodNote(county)
      : `Palm Beach, Broward and Miami-Dade counties have ${nAll} cities, towns and villages. Pick a county to see its towns, or search for one.`;
    $("m-count").textContent = c ? `${c.towns} in ${SHORT[county]}` : `${nAll} cities and towns`;
    let html;
    if (q) {
      const rank = (p) => p.kind === "municipality" ? 0 : p.kind === "community" ? 1 : 2;
      const hits = places.filter((p) => p.slug.includes(q)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
      const hh = hoods.filter((h) => h.slug.includes(q)).sort((a, b) => a.name.localeCompare(b.name));
      html = hits.map((p) => townLi(p, true)).join("") + (hh.length ? `<li class="sep">Neighborhoods</li>` + hh.map((h) => `<li data-hood="${h.id}" class="${hoodFocus === h.id ? "active" : ""}"><span class="sw" style="background:${PALETTE[h.color % PALETTE.length]}"></span>
        <span><div class="nm">${esc(h.name)}</div><div class="mt">Neighborhood · ${esc(h.town_name)}</div></span></li>`).join("") : "")
        || `<li class="sep">No match</li>`;
    } else if (c) {
      const inC = places.filter((p) => p.county === county);
      const cm = inC.filter((p) => p.kind === "community"), o = inC.filter((p) => !isPlace(p));
      html = inC.filter((p) => p.kind === "municipality").map((p) => townLi(p)).join("")
        + (cm.length ? `<li class="sep">Unincorporated communities</li>` + cm.map((p) => townLi(p)).join("") : "")
        + (o.length ? `<li class="sep">Other land outside the cities</li>` + o.map((p) => townLi(p)).join("") : "");
    } else {
      html = counties.map((k) => `<li class="county" data-county="${k.id}"><span class="cmark"></span><span><div class="nm">${esc(k.name)}</div>
        <div class="mt">${k.towns} cities, towns and villages</div></span><span class="go">›</span></li>`).join("");
    }
    $("towns").innerHTML = html;
  }

  function hoodNote(c) {
    const t = Object.keys(hoodsByTown).filter((s) => bySlug[s] && bySlug[s].county === c).map((s) => bySlug[s].name).sort();
    if (!t.length) return "";
    const list = t.length === 1 ? t[0] : t.slice(0, -1).join(", ") + " and " + t[t.length - 1];
    return ` Zoom into ${list} to see ${t.length === 1 ? "its" : "their"} neighborhoods.`;
  }

  function setView(v) {
    document.body.classList.toggle("view-list", v === "list");
    document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
    if (v === "map" && map) setTimeout(() => map.resize(), 0);
  }

  // ---------- map styling for the current state ----------
  const byIdx = (pal) => { const e = ["match", ["get", "color"]]; pal.forEach((c, i) => e.push(i, c)); e.push(pal[0]); return e; };
  const COLORS = ["match", ["get", "kind"], "unincorporated", OTHER.unincorporated, "tribal", OTHER.tribal, "county", OTHER.county, byIdx(PALETTE)];
  const FAINT = ["match", ["get", "kind"], ["municipality", "community"], byIdx(BLUES), "#7f97b2"];
  const isM = ["match", ["get", "kind"], ["municipality", "community"], true, false];
  const inC = () => ["==", ["get", "county"], county || "-"];

  function restyle() {
    if (!map || !map.getLayer("fill")) return;
    const A = county;
    map.setPaintProperty("fill", "fill-color", A ? ["case", inC(), COLORS, FAINT] : FAINT);
    map.setPaintProperty("hover", "fill-color", A ? ["case", inC(), COLORS, FAINT] : FAINT);
    map.setPaintProperty("fill", "fill-opacity",
      !A ? ["case", isM, 0.34, 0.05]
        : focused ? ["case", ["==", ["get", "slug"], focused], hasHoods(focused) ? 0.14 : 0.8, inC(), ["case", isM, 0.16, 0.08], ["case", isM, 0.12, 0.03]]
          : ["case", inC(), ["case", isM, 0.6, 0.25], ["case", isM, 0.16, 0.03]]);
    map.setPaintProperty("edge", "line-opacity", A ? ["case", inC(), 0.85, 0.28] : 0.38);
    map.setPaintProperty("edge-comm", "line-opacity", A ? ["case", inC(), 0.85, 0.28] : 0.38);
    map.setFilter("edge-uninc", ["all", ["==", ["get", "kind"], "unincorporated"], inC()]);
    map.setFilter("names", ["all", inC(), ["!=", ["get", "slug"], hasHoods(focused) ? focused : "-"]]);
    const T = hasHoods(focused) ? focused : "-", inT = ["==", ["get", "town"], T];
    for (const id of ["hood-fill", "hood-hover", "hood-edge", "hood-names"]) map.setFilter(id, inT);
    map.setPaintProperty("hood-fill", "fill-opacity", hoodFocus ? ["case", ["==", ["get", "id"], hoodFocus], 0.8, 0.18] : 0.5);
    map.setFilter("hood-sel", ["==", ["get", "id"], hoodFocus || ""]);
    map.setFilter("county-names", ["!=", ["get", "id"], A || "-"]);
    map.setFilter("sel-line", ["==", ["get", "slug"], focused || ""]);
    document.querySelectorAll("#towns li[data-town]").forEach((li) => li.classList.toggle("active", li.dataset.town === focused));
    document.querySelectorAll("#towns li[data-hood]").forEach((li) => li.classList.toggle("active", li.dataset.hood === hoodFocus));
  }

  // ---------- county mode ----------
  const pad = () => phone() ? 24 : { top: 30, right: 30, left: 30, bottom: 70 };
  function fitCounty(id) {
    const b = byCounty[id].bbox;
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad(), duration: 800 });
  }
  function enterCounty(id, fly) {
    if (!byCounty[id]) return;
    if (county !== id) {
      if (popup) popup.remove();
      county = id; focused = null;
      if (selected && bySlug[selected].county !== id) selected = null;
      setUrl("county", id);
      $("search").value = "";
      renderPanel(); restyle();
    }
    if (fly !== false) { setView("map"); fitCounty(id); }
  }
  function leaveCounty(fly) {
    if (popup) popup.remove();
    county = null; selected = null; focused = null;
    setUrl("county", null); setUrl("town", null);
    renderPanel(); restyle();
    if (fly !== false) { setView("map"); map.fitBounds(allBounds, { padding: pad(), duration: 800 }); }
  }

  // ---------- towns ----------
  const FOCUS_AT = 11.5; // zoom from which the town in the middle of the screen is highlighted
  const HOOD_AT = 13.3; // zoom from which the neighborhood in the middle of the screen is highlighted
  function setFocus(s, h) {
    h = h || null;
    if (s === focused && h === hoodFocus) return;
    focused = s; hoodFocus = h; restyle();
  }
  function featureAt(point, layer, pred) {
    return map.queryRenderedFeatures(point, { layers: [layer] }).find(pred || (() => true));
  }
  function autoMode() {
    if (!map || !map.getLayer("fill")) return;
    const z = map.getZoom(), c = map.project(map.getCenter());
    // Zoomed in past the overview: the county in the middle opens. Zoomed out well past a county: back to the overview.
    const overZ = map.cameraForBounds(allBounds, { padding: pad() }).zoom;
    if (!selected) {
      if (z >= overZ + 0.9) {
        const f = featureAt(c, "county-hit");
        if (f && f.properties.id !== county) enterCounty(f.properties.id, false);
      } else if (county) {
        const b = byCounty[county].bbox;
        const cz = map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad() }).zoom;
        if (z < Math.min(cz, overZ + 0.9) - 0.6) leaveCounty(false);
      }
    }
    if (hoodSel) return setFocus(byHood[hoodSel].town, hoodSel);
    let town = selected;
    if (!town) {
      if (!county || z < FOCUS_AT) return setFocus(null);
      const t = featureAt(c, "fill", (f) => isPlace(f.properties) && f.properties.county === county);
      town = t ? t.properties.slug : null;
    }
    let hood = null;
    if (hasHoods(town) && z >= HOOD_AT) {
      if (focused !== town) setFocus(town); // the neighborhood layers must show this town before they can be queried
      const h = featureAt(c, "hood-fill", (f) => f.properties.town === town);
      hood = h ? h.properties.id : null;
    }
    setFocus(town, hood);
  }

  function showCard(html, at) {
    if (phone()) {
      setView("map");
      const sheet = $("sheet");
      sheet.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${html}`;
      sheet.hidden = false; document.body.classList.add("pop-open");
      sheet.querySelector(".sheet-x").onclick = () => popup && popup.remove();
      popup = { remove() { sheet.hidden = true; sheet.innerHTML = ""; document.body.classList.remove("pop-open"); popup = null; deselect(); } };
    } else {
      // The card opens to the right of the place: the fit leaves room there.
      popup = new maplibregl.Popup({ offset: 10, maxWidth: "300px", anchor: "left" }).setLngLat(at).setHTML(html).addTo(map);
      popup.on("close", () => { popup = null; deselect(); });
    }
  }
  const cardPad = () => phone() ? { top: 30, left: 30, right: 30, bottom: Math.round($("map").clientHeight * 0.5) } : { top: 60, bottom: 60, left: 60, right: 340 };

  function selectHood(id, fly) {
    const h = byHood[id]; if (!h) return;
    if (popup) popup.remove();
    enterCounty(h.county, false);
    selected = h.town; hoodSel = id; setUrl("town", h.town); setUrl("hood", h.slug);
    setFocus(h.town, id);
    showCard(hoodHtml(h), hoodLabels[id] || [(h.bbox[0] + h.bbox[2]) / 2, (h.bbox[1] + h.bbox[3]) / 2]);
    if (fly !== false) map.fitBounds([[h.bbox[0], h.bbox[1]], [h.bbox[2], h.bbox[3]]], { padding: cardPad(), maxZoom: 16, duration: 700 });
  }

  function select(s, fly) {
    const p = bySlug[s]; if (!p) return;
    if (popup) popup.remove(); // closing the previous card deselects it, so do that first
    enterCounty(p.county, false);
    selected = s; hoodSel = null; setUrl("town", s); setUrl("hood", null);
    setFocus(s);
    showCard(infoHtml(p), labelOf(p));
    if (fly !== false) {
      const big = !isPlace(p); // unincorporated areas are huge: keep the county view
      const b = big ? byCounty[p.county].bbox : p.bbox;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: cardPad(), maxZoom: 14, duration: 700 });
    }
  }
  function deselect() {
    if (!selected && !hoodSel) return;
    selected = null; hoodSel = null; setUrl("town", null); setUrl("hood", null);
    focused = undefined; autoMode();
  }

  // ---------- wiring ----------
  function wire() {
    S.wireHeader(src);
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    $("search").addEventListener("input", renderPanel);
    $("back").addEventListener("click", (e) => { e.preventDefault(); $("search").value = ""; leaveCounty(); });
    $("towns").addEventListener("click", (e) => {
      const c = e.target.closest("li[data-county]"); if (c) return enterCounty(c.dataset.county);
      const hl = e.target.closest("li[data-hood]"); if (hl) return selectHood(hl.dataset.hood);
      const li = e.target.closest("li[data-town]"); if (li) select(li.dataset.town);
    });
    document.addEventListener("click", (e) => {
      const h = e.target.closest("a[data-hood]");
      if (h) { e.preventDefault(); return selectHood(h.dataset.hood); }
      const a = e.target.closest("a[data-town]"); if (!a) return;
      e.preventDefault(); select(a.dataset.town);
    });
  }

  // County names sit in the middle of the whole county (open land), clear of the towns along the coast.
  function centerOf(g) {
    const xs = [], ys = [];
    const walk = (c) => typeof c[0] === "number" ? (xs.push(c[0]), ys.push(c[1])) : c.forEach(walk);
    walk(g.coordinates);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  }

  function initMap(geo, lab, cty, hgeo, hlab) {
    const xs = [], ys = [];
    const walk = (c) => typeof c[0] === "number" ? (xs.push(c[0]), ys.push(c[1])) : c.forEach(walk);
    cty.features.forEach((f) => walk(f.geometry.coordinates));
    allBounds = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
    const shot = /[?&]shot=1/.test(location.search); // ?shot=1 lets test tools copy the map image
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: allBounds, fitBoundsOptions: { padding: pad() },
      attributionControl: { compact: true }, preserveDrawingBuffer: shot });
    if (shot) window.__map = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    S.addOffice(map, src);
    map.on("style.load", () => {
      S.applyMapTheme(map);
      for (const l of map.getStyle().layers) if (/^place_/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
      map.addSource("towns", { type: "geojson", data: geo, promoteId: "slug" });
      map.addSource("labels", { type: "geojson", data: lab });
      map.addSource("counties", { type: "geojson", data: cty, promoteId: "id" });
      map.addSource("county-labels", { type: "geojson", data: { type: "FeatureCollection", features: cty.features.map((f) => ({
        type: "Feature", properties: { id: f.properties.id, name: SHORT[f.properties.id].toUpperCase() + "\nCOUNTY" }, geometry: { type: "Point", coordinates: centerOf(f.geometry) } })) } });

      map.addLayer({ id: "fill", type: "fill", source: "towns", paint: { "fill-color": FAINT, "fill-opacity": 0.3 } });
      map.addLayer({ id: "hover", type: "fill", source: "towns", paint: {
        "fill-color": FAINT, "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.25, 0] } });
      map.addLayer({ id: "county-hit", type: "fill", source: "counties", paint: {
        "fill-color": "#E9D8BE", "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.12, 0] } });
      map.addLayer({ id: "edge", type: "line", source: "towns", filter: ["match", ["get", "kind"], ["unincorporated", "community"], false, true], paint: {
        "line-color": "#FCFAF6", "line-opacity": 0.38, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.5, 9, 1, 13, 2.2] } });
      // Unincorporated communities: a lighter dashed edge, so they read as named places that aren't cities.
      map.addLayer({ id: "edge-comm", type: "line", source: "towns", filter: ["==", ["get", "kind"], "community"], paint: {
        "line-color": "#FCFAF6", "line-opacity": 0.38, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.4, 9, 0.8, 13, 1.8], "line-dasharray": [3, 1.5] } });
      map.addLayer({ id: "edge-uninc", type: "line", source: "towns", filter: ["==", ["get", "slug"], ""], paint: {
        "line-color": "rgba(190,204,218,0.75)", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1, 13, 2], "line-dasharray": [2, 2] } });
      map.addSource("hoods", { type: "geojson", data: hgeo, promoteId: "id" });
      map.addSource("hood-labels", { type: "geojson", data: hlab });
      const none = ["==", ["get", "town"], "-"];
      map.addLayer({ id: "hood-fill", type: "fill", source: "hoods", filter: none, paint: { "fill-color": byIdx(PALETTE), "fill-opacity": 0.5 } });
      map.addLayer({ id: "hood-hover", type: "fill", source: "hoods", filter: none, paint: {
        "fill-color": "#FCFAF6", "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.15, 0] } });
      map.addLayer({ id: "hood-edge", type: "line", source: "hoods", filter: none, paint: {
        "line-color": "#FCFAF6", "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.7, 15, 1.8] } });
      map.addLayer({ id: "county-case", type: "line", source: "counties", paint: {
        "line-color": "#0a1f36", "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 5, 10, 7, 13, 9] } });
      map.addLayer({ id: "county-line", type: "line", source: "counties", paint: {
        "line-color": "#E9D8BE", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 2.2, 10, 3.2, 13, 4.5] } });
      map.addLayer({ id: "sel-line", type: "line", source: "towns", filter: ["==", ["get", "slug"], ""], paint: {
        "line-color": "#E5A663", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 13, 4] } });
      map.addLayer({ id: "hood-sel", type: "line", source: "hoods", filter: ["==", ["get", "id"], ""], paint: {
        "line-color": "#E5A663", "line-width": ["interpolate", ["linear"], ["zoom"], 11, 2, 15, 3.5] } });
      map.addLayer({ id: "hood-names", type: "symbol", source: "hood-labels", filter: none, layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-max-width": 8,
        "text-size": ["interpolate", ["linear"], ["zoom"], 11, ["interpolate", ["linear"], ["get", "sq_mi"], 0, 9, 1, 11], 15, ["interpolate", ["linear"], ["get", "sq_mi"], 0, 12, 1, 16]],
        "symbol-sort-key": ["-", 0, ["get", "sq_mi"]], "text-padding": 2 },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.5 } });
      map.addLayer({ id: "names", type: "symbol", source: "labels", filter: ["==", ["get", "county"], "-"], layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-max-width": 7,
        "text-size": ["interpolate", ["linear"], ["zoom"], 9, ["interpolate", ["linear"], ["get", "sq_mi"], 0, 9, 10, 11, 35, 13],
          13, ["interpolate", ["linear"], ["get", "sq_mi"], 0, 13, 10, 16, 35, 19]],
        "text-letter-spacing": 0.02, "symbol-sort-key": ["-", 0, ["get", "sq_mi"]], "text-padding": 2 },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.6 } });
      map.addLayer({ id: "county-names", type: "symbol", source: "county-labels", layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-letter-spacing": 0.14, "text-line-height": 1.15,
        "text-size": ["interpolate", ["linear"], ["zoom"], 7, 13, 9, 19, 11, 24], "text-allow-overlap": true },
        paint: { "text-color": "#E9D8BE", "text-halo-color": "#0a1f36", "text-halo-width": 2 } });

      // Hover: a county in the overview (or another county), a town inside the open county.
      let hov = null;
      const setHover = (h) => {
        if (hov && (!h || hov.source !== h.source || hov.id !== h.id)) map.setFeatureState(hov, { hover: false });
        if (h) map.setFeatureState(h, { hover: true });
        hov = h;
      };
      map.on("mousemove", (e) => {
        const h = featureAt(e.point, "hood-fill");
        const t = !h && county && featureAt(e.point, "fill", (f) => f.properties.county === county);
        const c = h || t ? null : featureAt(e.point, "county-hit");
        setHover(h ? { source: "hoods", id: h.properties.id } : t ? { source: "towns", id: t.properties.slug } : c ? { source: "counties", id: c.properties.id } : null);
        map.getCanvas().style.cursor = h || t || c ? "pointer" : "";
      });
      map.on("mouseout", () => { setHover(null); map.getCanvas().style.cursor = ""; });
      map.on("click", (e) => {
        const h = featureAt(e.point, "hood-fill"); // only drawn for the town in focus
        if (h) return selectHood(h.properties.id);
        const t = county && featureAt(e.point, "fill", (f) => f.properties.county === county);
        if (t) return select(t.properties.slug); // zoom to it, same as picking it from the list
        const c = featureAt(e.point, "county-hit");
        if (c) { setHover(null); enterCounty(c.properties.id); }
      });
      map.on("moveend", autoMode);

      restyle();
      const qs = new URLSearchParams(location.search), t = slug(qs.get("town")), k = qs.get("county"), hd = slug(qs.get("hood"));
      if (t && hd && byHood[hoodId(t, hd)]) selectHood(hoodId(t, hd));
      else if (t && bySlug[t]) select(t);
      else if (k && byCounty[k]) enterCounty(k);
    });
  }

  Promise.all(["municipalities", "labels", "counties", "neighborhoods", "neighborhood-labels"].map((n) => fetch(ROOT + `data/south-florida/${n}.geojson`).then((r) => r.json())))
    .then(([geo, lab, cty, hgeo, hlab]) => {
      hoods = hgeo.features.map((f) => f.properties);
      hoods.forEach((h) => { byHood[h.id] = h; (hoodsByTown[h.town] = hoodsByTown[h.town] || []).push(h); });
      Object.values(hoodsByTown).forEach((l) => l.sort((a, b) => a.name.localeCompare(b.name)));
      hlab.features.forEach((f) => { hoodLabels[f.properties.id] = f.geometry.coordinates; });
      places = geo.features.map((f) => f.properties);
      places.forEach((p) => { bySlug[p.slug] = p; });
      lab.features.forEach((f) => { labels[f.properties.slug] = f.geometry.coordinates; });
      counties = cty.features.map((f) => f.properties);
      counties.forEach((c) => { byCounty[c.id] = c; });
      const when = (d) => d ? `, updated ${new Date(d + "T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : "";
      $("disclaimer").innerHTML = `
        <p>City limits: ${counties.map((c) => `${esc(c.source)}${esc(when(c.edited))}`).join("; ")}. Unincorporated communities: U.S. Census Bureau census designated places, trimmed to the county's unincorporated land. Neighborhoods: each city's published neighborhood or association map (${esc(Object.keys(hoodsByTown).map((t) => bySlug[t] ? bySlug[t].name : t).sort().join(", "))}). Lines are approximate. For a specific address, check with the county property appraiser or the city.</p>
        <p>${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.</p>`;
      renderPanel();
      wire();
      initMap(geo, lab, cty, hgeo, hlab);
    }).catch((err) => { $("towns").innerHTML = `<li class="sep">Could not load the map data.</li>`; console.error(err); });
})();
