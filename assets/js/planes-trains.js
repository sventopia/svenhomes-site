// Hither and Thither: Planes and Trains (maps.sven.homes/south-florida/planes-and-trains/).
// Data: data/south-florida/rail.json, built by sven-homes/bin/build-south-florida-rail.py (OpenStreetMap, plus our
// estimate of Broward Commuter Rail South). The airports, lines and planned line are described in the page's HTML,
// so search engines read them; this script draws the map, the station list and the cards.
// ?view=sofla|miami|orlando, ?station=<id>, ?airport=<code>, ?town=<slug>[&hood=<slug>] (fits that place).
(function () {
  const S = window.SVEN, $ = (id) => document.getElementById(id);
  const ROOT = "../../";
  const src = { utm_medium: "map", utm_campaign: "planes-and-trains" };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const phone = () => window.matchMedia("(max-width:820px)").matches;
  const VIEWS = {
    sofla: [[-80.52, 25.62], [-79.98, 26.86]],
    miami: [[-80.31, 25.755], [-80.17, 25.86]],
    orlando: [[-81.75, 25.7], [-79.95, 28.66]],
  };
  let map, data, svc = {}, stations = [], byId = {}, airports = {}, popup = null, hidden = new Set();

  const setUrl = (k, v) => { const u = new URL(location.href); v ? u.searchParams.set(k, v) : u.searchParams.delete(k); history.replaceState(null, "", u); };
  const chip = (id) => { const s = svc[id]; return `<span class="chip"><i style="background:${s.color}"></i>${esc(s.name)}${s.kind === "planned" ? " (planned)" : ""}</span>`; };
  const ask = (name, id) => `<a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: id }, src)))}">Ask Sven about living near ${esc(name)}</a>`;
  const km = (a, b) => Math.hypot((a[0] - b[0]) * 111.32 * Math.cos(26.5 * Math.PI / 180), (a[1] - b[1]) * 110.57);

  // ---------- cards ----------
  function stationHtml(p, at) {
    const planned = p.planned;
    const near = Object.values(airports).filter((a) => km(a.at, at) < 3.2).map((a) => a.code);
    const svcLines = p.services.filter((s) => svc[s]).map((s) => svc[s].kind === "planned" && !planned
      ? `<div class="bd" style="margin-top:.35rem">${esc(svc[s].name)} plans to stop here too. <a href="${esc(svc[s].url)}" rel="noopener">Project page</a>.</div>` : "").join("");
    const aka = p.aka && p.aka.length ? `<div class="bd">Also called ${p.aka.map(esc).join(", ")}.</div>` : "";
    const note = planned ? `<div class="bd"><b>Planned station, location estimated.</b> ${esc(p.where)}. Broward Commuter Rail South service is planned for December 2032. <a href="${esc(svc["bcr-south"].url)}" rel="noopener">FDOT project page</a>.</div>` : "";
    const ap = near.length ? `<div class="bd" style="margin-top:.35rem">Near ${near.map((c) => `<a href="?airport=${c}" data-airport="${c}">${c}</a>`).join(", ")}.</div>` : "";
    return `<div class="info"><div class="hd"><h2>${esc(p.name)}</h2></div><div class="sub">${planned ? "Planned station" : "Station"}</div>
      <div class="chips">${p.services.filter((s) => svc[s] && (planned || svc[s].kind !== "planned")).map(chip).join("")}</div>${aka}${note}${ap}${svcLines}${ask(p.name, p.id)}</div>`;
  }
  function airportHtml(a) {
    const near = stations.filter((s) => !s.p.planned && (s.p.rank === 0 || s.p.services.includes("mia-mover"))).map((s) => [s, km(s.at, a.at)]).sort((x, y) => x[1] - y[1]).slice(0, 3);
    const list = near.map(([s, d]) => `<a href="?station=${s.p.id}" data-station="${s.p.id}">${esc(s.p.name)}</a> (${(d * 0.621).toFixed(1)} mi, ${s.p.services.filter((x) => svc[x] && svc[x].kind !== "planned").map((x) => svc[x].name).join(", ")})`).join("; ");
    return `<div class="info"><div class="hd"><h2>${esc(a.name)} (${a.code})</h2></div><div class="sub">Airport</div>
      <div class="bd">${esc(a.rail)}</div><div class="bd" style="margin-top:.4rem"><b>Nearest stations:</b> ${list}.</div>${ask(a.name, "airport-" + a.code)}</div>`;
  }

  function showCard(html, at) {
    if (popup) popup.remove();
    if (phone()) {
      setView("map");
      const sheet = $("sheet");
      sheet.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${html}`;
      sheet.hidden = false; document.body.classList.add("pop-open");
      sheet.querySelector(".sheet-x").onclick = () => popup && popup.remove();
      popup = { remove() { sheet.hidden = true; sheet.innerHTML = ""; document.body.classList.remove("pop-open"); popup = null; clearSel(); } };
    } else {
      popup = new maplibregl.Popup({ offset: 12, maxWidth: "300px" }).setLngLat(at).setHTML(html).addTo(map);
      popup.on("close", () => { popup = null; clearSel(); });
    }
  }
  function clearSel() { setUrl("station", null); setUrl("airport", null); if (map && map.getLayer("st-sel")) map.setFilter("st-sel", ["==", ["get", "id"], ""]); }
  const cardPad = () => phone() ? { top: 40, left: 40, right: 40, bottom: Math.round($("map").clientHeight * 0.5) } : { top: 80, bottom: 80, left: 80, right: 80 };

  function selectStation(id, fly) {
    const s = byId[id]; if (!s) return;
    showCard(stationHtml(s.p, s.at), s.at);
    setUrl("airport", null); setUrl("station", id);
    map.setFilter("st-sel", ["==", ["get", "id"], id]);
    if (fly !== false) map.easeTo({ center: s.at, zoom: Math.max(map.getZoom(), s.p.rank === 0 ? 12 : 14.5), padding: cardPad(), duration: 700 });
  }
  function selectAirport(code, fly) {
    const a = airports[code]; if (!a) return;
    showCard(airportHtml(a), a.at);
    setUrl("station", null); setUrl("airport", code);
    if (fly !== false) map.easeTo({ center: a.at, zoom: Math.max(map.getZoom(), 11.5), padding: cardPad(), duration: 700 });
  }
  function selectLine(id) {
    const fs = data.lines.features.filter((x) => x.properties.service === id); if (!fs.length) return;
    const xs = [], ys = [];
    const walk = (c) => typeof c[0] === "number" ? (xs.push(c[0]), ys.push(c[1])) : c.forEach(walk);
    fs.forEach((f) => walk(f.geometry.coordinates));
    if (hidden.has(id)) toggle(id);
    setView("map");
    map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: phone() ? 30 : 60, duration: 800 });
  }
  function fitView(v) {
    document.querySelectorAll("#views button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === v));
    setUrl("view", v === "sofla" ? null : v);
    if (popup) popup.remove();
    map.fitBounds(VIEWS[v], { padding: phone() ? { top: 70, left: 15, right: 15, bottom: 120 } : 40, duration: 800 });
  }

  // ---------- legend and list ----------
  function legend() {
    const items = data.services.map((s) => `<button type="button" data-svc="${s.id}" aria-pressed="${!hidden.has(s.id)}"><i class="${s.kind === "planned" ? "pl" : "ln"}" style="${s.kind === "planned" ? "" : "border-top-color:" + s.color}"></i>${esc(s.name)}${s.kind === "planned" ? " (planned, estimated)" : ""}</button>`);
    $("legend").innerHTML = `<span><i class="ap"></i>Airport</span>` + items.join("");
  }
  function toggle(id) {
    hidden.has(id) ? hidden.delete(id) : hidden.add(id);
    const show = ["!", ["in", ["get", "service"], ["literal", [...hidden]]]];
    for (const l of ["ln-case", "ln", "ln-planned"]) map.setFilter(l, l === "ln-planned" ? ["all", show, ["==", ["get", "kind"], "planned"]] : ["all", show, ["!=", ["get", "kind"], "planned"]]);
    const stShow = ["any", ...["brightline", "tri-rail", "amtrak", "metrorail", "metromover", "mia-mover", "bcr-south"].filter((s) => !hidden.has(s)).map((s) => ["in", "|" + s + "|", ["get", "svc"]])];
    for (const l of ["st", "st-names", "st-planned"]) map.setFilter(l, l === "st-planned" ? ["all", ["==", ["get", "planned"], true], stShow] : ["all", ["!=", ["get", "planned"], true], stShow]);
    map.setFilter("st-planned-names", ["all", ["==", ["get", "planned"], true], stShow]);
    legend();
  }
  function renderStations() {
    const q = $("search").value.trim().toLowerCase();
    $("lists").hidden = !!q;
    const list = stations.filter((s) => !q || s.p.name.toLowerCase().includes(q) || (s.p.aka || []).some((n) => n.toLowerCase().includes(q)))
      .sort((a, b) => a.p.rank - b.p.rank || a.p.name.localeCompare(b.p.name));
    $("st-h").textContent = q ? `Stations matching "${$("search").value.trim()}"` : `All ${stations.length} stations`;
    $("stations").innerHTML = list.map((s) => `<li data-station="${s.p.id}"><div class="nm">${esc(s.p.name)}</div><div class="chips">${s.p.services.filter((x) => svc[x]).map(chip).join("")}</div></li>`).join("")
      || `<li><div class="tx">No station by that name.</div></li>`;
  }
  function setView(v) {
    document.body.classList.toggle("view-list", v === "list");
    document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
    if (v === "map" && map) setTimeout(() => map.resize(), 0);
  }

  function wire() {
    S.wireHeader(src);
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    $("views").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) fitView(b.dataset.view); });
    $("legend").addEventListener("click", (e) => { const b = e.target.closest("button[data-svc]"); if (b) toggle(b.dataset.svc); });
    $("search").addEventListener("input", renderStations);
    document.addEventListener("click", (e) => {
      if (e.target.closest("a[href^='http']")) return;
      const st = e.target.closest("[data-station]"), ap = e.target.closest("[data-airport]"), ln = e.target.closest("[data-line]");
      if (st) { e.preventDefault(); setView("map"); return selectStation(st.dataset.station); }
      if (ap) { e.preventDefault(); setView("map"); return selectAirport(ap.dataset.airport); }
      if (ln) { e.preventDefault(); return selectLine(ln.dataset.line); }
    });
  }

  // ---------- map ----------
  function initMap() {
    const shot = /[?&]shot=1/.test(location.search);
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: VIEWS.sofla, fitBoundsOptions: { padding: phone() ? { top: 70, left: 15, right: 15, bottom: 120 } : 30 },
      attributionControl: { compact: true, customAttribution: "Rail lines © OpenStreetMap contributors" }, preserveDrawingBuffer: shot });
    if (shot) window.__map = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    S.addOffice(map, src, { labelZoom: 12 });
    map.on("style.load", () => {
      S.applyMapTheme(map);
      map.addSource("lines", { type: "geojson", data: data.lines });
      map.addSource("stations", { type: "geojson", data: data.stations, promoteId: "id" });
      map.addSource("airports", { type: "geojson", data: data.airports });
      const W = (k) => ["match", ["get", "kind"], "intercity", k * 1.25, "commuter", k * 1.1, "metro", k, k * 0.8];
      const width = (k) => ["interpolate", ["linear"], ["zoom"], 7, ["*", 0.5, W(k)], 10, W(k), 14, ["*", 1.7, W(k)]];
      const notPlanned = ["!=", ["get", "kind"], "planned"];
      // Shared track (Tri-Rail with Amtrak, Tri-Rail with Brightline into MiamiCentral) is drawn like a subway map:
      // each service's shared pieces carry a lane ("off": +1 or -1) and move about half a line width to that side.
      const lane = (k7, k10, k14) => ["interpolate", ["linear"], ["zoom"],
        7, ["*", ["coalesce", ["get", "off"], 0], k7], 10, ["*", ["coalesce", ["get", "off"], 0], k10], 14, ["*", ["coalesce", ["get", "off"], 0], k14]];
      const offset = lane(1.1, 2.2, 3.7);
      map.addLayer({ id: "ln-case", type: "line", source: "lines", filter: notPlanned, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#0a1f36", "line-width": width(4.6), "line-opacity": 0.85, "line-offset": offset } });
      map.addLayer({ id: "ln", type: "line", source: "lines", filter: notPlanned, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": width(2.8), "line-offset": offset } });
      // The planned line runs on the Brightline track: drawn beside it, dashed.
      map.addLayer({ id: "ln-planned", type: "line", source: "lines", filter: ["==", ["get", "kind"], "planned"],
        paint: { "line-color": "#E9D8BE", "line-width": ["interpolate", ["linear"], ["zoom"], 8, 2, 13, 3.5], "line-dasharray": [2, 1.4],
          "line-offset": ["interpolate", ["linear"], ["zoom"], 8, 4, 13, 9] } });
      const stR = ["interpolate", ["linear"], ["zoom"], 7, ["match", ["get", "rank"], 0, 2.5, 0.8], 11, ["match", ["get", "rank"], 0, 5, 2.5], 15, ["match", ["get", "rank"], 0, 8, 5.5]];
      map.addLayer({ id: "st", type: "circle", source: "stations", filter: ["!=", ["get", "planned"], true],
        paint: { "circle-radius": stR, "circle-color": "#FCFAF6", "circle-stroke-color": ["get", "color"], "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 1.2, 13, 2.5] } });
      map.addLayer({ id: "st-planned", type: "circle", source: "stations", filter: ["==", ["get", "planned"], true],
        paint: { "circle-radius": stR, "circle-color": "rgba(13,42,71,.6)", "circle-stroke-color": "#E9D8BE", "circle-stroke-width": 2 },
        layout: {} });
      map.addLayer({ id: "st-sel", type: "circle", source: "stations", filter: ["==", ["get", "id"], ""],
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, ["match", ["get", "rank"], 0, 6.5, 4.8], 11, ["match", ["get", "rank"], 0, 9, 6.5], 15, ["match", ["get", "rank"], 0, 12, 9.5]], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#E5A663", "circle-stroke-width": 3 } });
      map.addLayer({ id: "st-names", type: "symbol", source: "stations", filter: ["!=", ["get", "planned"], true],
        minzoom: 9, layout: {
          "text-field": ["step", ["zoom"], ["case", ["==", ["get", "rank"], 0], ["get", "name"], ""], 13, ["case", ["<=", ["get", "rank"], 1], ["get", "name"], ""], 14.5, ["get", "name"]],
          "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 11, 14, 13], "text-offset": [0.9, 0], "text-anchor": "left",
          "text-max-width": 9, "symbol-sort-key": ["get", "rank"], "text-optional": true },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.6 } });
      map.addLayer({ id: "st-planned-names", type: "symbol", source: "stations", filter: ["==", ["get", "planned"], true], minzoom: 9.5, layout: {
        "text-field": ["concat", ["get", "name"], "\n(planned)"], "text-font": ["Noto Sans Regular"], "text-size": 11.5, "text-offset": [1.6, 0], "text-anchor": "left", "text-max-width": 10 },
        paint: { "text-color": "#E9D8BE", "text-halo-color": "#0d2a47", "text-halo-width": 1.6 } });
      map.addLayer({ id: "ap", type: "circle", source: "airports", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 9, 10, 15, 14, 20], "circle-color": "#17416A", "circle-stroke-color": "#E5A663", "circle-stroke-width": 2.5 } });
      map.addLayer({ id: "ap-code", type: "symbol", source: "airports", layout: {
        "text-field": ["get", "code"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 6, 8, 10, 11, 14, 14], "text-allow-overlap": true },
        paint: { "text-color": "#FCFAF6" } });
      map.addLayer({ id: "ap-name", type: "symbol", source: "airports", minzoom: 8.5, layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-offset": [0, -1.9], "text-anchor": "bottom", "text-max-width": 12 },
        paint: { "text-color": "#E5A663", "text-halo-color": "#0d2a47", "text-halo-width": 1.6 } });

      const hit = (e) => map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ["ap", "st", "st-planned"] });
      map.on("mousemove", (e) => { map.getCanvas().style.cursor = hit(e).length ? "pointer" : ""; });
      map.on("click", (e) => {
        const f = hit(e)[0]; if (!f) return;
        if (f.layer.id === "ap") return selectAirport(f.properties.code, false);
        selectStation(f.properties.id, false);
      });

      const qs = new URLSearchParams(location.search);
      if (qs.get("station") && byId[qs.get("station")]) selectStation(qs.get("station"));
      else if (qs.get("airport") && airports[qs.get("airport").toUpperCase()]) selectAirport(qs.get("airport").toUpperCase());
      else if (qs.get("town")) fitPlace(qs.get("town"), qs.get("hood"));
      else if (VIEWS[qs.get("view")]) fitView(qs.get("view"));
    });
  }

  // Opened from a town or neighborhood card: fit to that place.
  function fitPlace(town, hood) {
    const file = hood ? "neighborhoods" : "municipalities";
    fetch(ROOT + `data/south-florida/${file}.geojson`).then((r) => r.json()).then((g) => {
      const f = g.features.find((x) => hood ? x.properties.town === town && x.properties.slug === hood : x.properties.slug === town);
      if (!f) return;
      const b = f.properties.bbox, pad = 0.04;
      map.fitBounds([[b[0] - pad, b[1] - pad], [b[2] + pad, b[3] + pad]], { padding: 30, duration: 0 });
    }).catch(() => {});
  }

  fetch(ROOT + "data/south-florida/rail.json").then((r) => r.json()).then((d) => {
    data = d;
    d.services.forEach((s) => { svc[s.id] = s; });
    // Expressions can't search an array property reliably: keep the services as a "|a|b|" string too.
    d.stations.features.forEach((f) => { f.properties.svc = "|" + f.properties.services.join("|") + "|"; });
    stations = d.stations.features.map((f) => ({ p: f.properties, at: f.geometry.coordinates }));
    stations.forEach((s) => { byId[s.p.id] = s; });
    d.airports.features.forEach((f) => { airports[f.properties.code] = Object.assign({ at: f.geometry.coordinates }, f.properties); });
    const when = (iso) => iso ? new Date(iso + "T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "";
    $("disclaimer").innerHTML = `
      <p>Rail lines and stations: © OpenStreetMap contributors (ODbL), ${esc(when(d.meta.osm))}. Broward Commuter Rail South is drawn by Sven Homes as an estimate from the descriptions by <a href="${esc(svc["bcr-south"].url)}" rel="noopener">FDOT</a> and <a href="${esc(svc["bcr-south"].url2)}" rel="noopener">Broward County</a>: its line and stations are not official. Schedules, fares and service change, so check <a href="https://www.gobrightline.com/" rel="noopener">Brightline</a>, <a href="https://www.tri-rail.com/" rel="noopener">Tri-Rail</a>, <a href="https://www.amtrak.com/" rel="noopener">Amtrak</a> and <a href="https://www.miamidade.gov/global/transportation/home.page" rel="noopener">Miami-Dade Transit</a> before you travel.</p>
      <p>${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.</p>`;
    legend();
    renderStations();
    wire();
    initMap();
  }).catch((err) => { $("stations").innerHTML = `<li><div class="tx">Could not load the map data.</div></li>`; console.error(err); });
})();
