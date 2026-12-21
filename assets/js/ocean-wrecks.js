// The Ocean: Wrecks and Reefs (maps.sven.homes/south-florida/ocean/wrecks-and-reefs/).
// The list is written into the page by build-ocean-landmarks.py; this adds the map, filters and cards.
// ?site=<id> opens one landmark, ?town=<slug> opens at that town's stretch of coast.
(function () {
  const S = window.SVEN, K = S.landmarks, $ = (id) => document.getElementById(id), ROOT = "../../../";
  const src = { utm_medium: "map", utm_campaign: "ocean-wrecks-reefs" };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const phone = () => matchMedia("(max-width:820px)").matches, params = new URLSearchParams(location.search), shot = params.get("shot") === "1";
  const on = new Set(Object.keys(K.KINDS)); let snorkel = false, map, F, popup = null;
  const pad = () => phone() ? { top: 90, left: 30, right: 60, bottom: 70 } : { top: 90, left: 40, right: 140, bottom: 50 };
  const shown = (p) => on.has(p.kind) && (!snorkel || p.snorkel);
  function bounds(fs) { const b = new maplibregl.LngLatBounds(); fs.forEach((f) => b.extend(f.geometry.coordinates)); return b; }

  function setView(v) {
    document.body.classList.toggle("view-list", v === "list");
    document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
    if (v === "map" && map) setTimeout(() => map.resize(), 0);
  }
  function filter() {
    const n = F.features.filter((f) => shown(f.properties)).length;
    $("m-count").textContent = `${n} landmark${n === 1 ? "" : "s"}`;
    document.querySelectorAll("#list li").forEach((l) => { l.hidden = !(on.has(l.dataset.kind) && (!snorkel || l.dataset.snorkel === "1")); });
    document.querySelectorAll("#list .sec-h").forEach((h) => { h.hidden = !h.nextElementSibling.querySelector("li:not([hidden])"); });
    $("none").hidden = n > 0;
    if (popup) popup.remove();
    if (map && map.getLayer(K.LAYER)) map.setFilter(K.LAYER, ["all", ["in", ["get", "kind"], ["literal", [...on]]], snorkel ? ["get", "snorkel"] : true]);
  }
  function open(f, fly) {
    if (popup) popup.remove();
    const p = f.properties, at = f.geometry.coordinates, html = K.card(p, src, false);
    setView("map");
    document.querySelectorAll("#list li").forEach((l) => l.classList.toggle("active", l.dataset.id === p.id));
    const h = $("map").clientHeight;
    if (phone()) {
      const sh = $("sheet"); sh.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${html}`; sh.hidden = false; sh.scrollTop = 0; document.body.classList.add("pop-open");
      const dot = new maplibregl.Marker({ color: "#E5A663", scale: 0.8, offset: [0, -10] }).setLngLat(at).addTo(map);
      popup = { remove() { sh.hidden = true; dot.remove(); document.body.classList.remove("pop-open"); popup = null; } };
      sh.querySelector(".sheet-x").onclick = () => popup && popup.remove();
      map.easeTo({ center: at, zoom: fly ? Math.max(map.getZoom(), 11) : map.getZoom(), offset: [0, -h * 0.25], duration: shot ? 0 : 700 });
    } else {
      if (fly) map.easeTo({ center: at, zoom: Math.max(map.getZoom(), 11), offset: [0, h * 0.18], duration: shot ? 0 : 700 });
      const q = popup = new maplibregl.Popup({ offset: 16, maxWidth: "300px" }).setLngLat(at).setHTML(html).addTo(map); q.on("close", () => { if (popup === q) popup = null; });
    }
  }
  function wire() {
    S.wireHeader(src);
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    const pick = (e) => { const l = e.target.closest("li[data-id]"); if (l) open(F.features.find((f) => f.properties.id === l.dataset.id), true); };
    $("list").addEventListener("click", pick);
    $("list").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e); } });
    document.querySelectorAll("i.k").forEach((i) => { const k = i.className.replace(/^k /, ""); if (K.KINDS[k]) i.innerHTML = K.svg(k, 18); });
    $("kinds").innerHTML = Object.entries(K.KINDS).map(([k, v]) => `<button type="button" data-k="${k}" aria-pressed="true">${K.svg(k, 18)}${esc(v.label)}</button>`).join("");
    $("kinds").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return; const k = b.dataset.k, all = Object.keys(K.KINDS);
      // The first tap shows only that kind; after that, taps add or remove kinds. Emptying it shows everything again.
      if (on.size === all.length) { on.clear(); on.add(k); } else if (on.has(k)) on.delete(k); else on.add(k);
      if (!on.size) all.forEach((x) => on.add(x));
      $("kinds").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", on.has(x.dataset.k))); filter();
    });
    $("snorkel").addEventListener("click", () => { snorkel = !snorkel; $("snorkel").setAttribute("aria-pressed", snorkel); filter(); });
    $("disc-sven").innerHTML = `${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.`;
  }
  function initMap(land) {
    const T = S.mapTheme;
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: bounds(F.features), fitBoundsOptions: { padding: pad() }, minZoom: 6.5, maxZoom: 15, maxBounds: [[-82.5, 24.4], [-77.5, 28]],
      dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true, customAttribution: "Reef records: Florida Fish and Wildlife" }, preserveDrawingBuffer: shot });
    if (shot) window.__map = map;
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    S.addOffice(map, src, { labelZoom: 11 });
    map.on("style.load", () => {
      S.applyMapTheme(map);
      map.getStyle().layers.forEach((l) => { if (/^boundary/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none"); });
      const first = map.getStyle().layers.find((l) => l.type === "symbol").id;
      map.addSource("land", { type: "geojson", data: shoreline(land) });
      map.addLayer({ id: "shore", type: "line", source: "land", paint: { "line-color": "#E9D8BE", "line-opacity": 0.5, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 12, 1.4] } }, first);
      const c = document.querySelector(".maplibregl-ctrl-attrib"); if (c) { c.classList.remove("maplibregl-compact-show"); c.removeAttribute("open"); }
      K.add(map, F).then(() => {
        filter();
        const f = F.features.find((x) => x.properties.id === params.get("site"));
        if (f) open(f, true); else if (params.get("town")) fitTown(params.get("town"));
      });
    });
    map.on("click", (e) => { const h = K.hit(map, e.point); if (h) open(F.features.find((f) => f.properties.id === h.properties.id), false); });
  }
  // The land polygons as lines, without the straight edges where the data was cut off.
  function shoreline(land) {
    let x0 = 999, x1 = -999, y0 = 999, y1 = -999; const out = [];
    const each = (fn) => land.features.forEach((f) => f.geometry.coordinates.forEach(fn));
    each((r) => r.forEach(([x, y]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
    const cut = (a, b) => [[0, x0], [0, x1], [1, y0], [1, y1]].some(([i, v]) => Math.abs(a[i] - v) < 1e-3 && Math.abs(b[i] - v) < 1e-3);
    each((r) => { let run = [r[0]]; for (let i = 1; i < r.length; i++) { if (cut(r[i - 1], r[i])) { if (run.length > 1) out.push(run); run = [r[i]]; } else run.push(r[i]); } if (run.length > 1) out.push(run); });
    return { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: out } };
  }
  function fitTown(slug) {
    fetch(ROOT + "data/south-florida/municipalities.geojson").then((r) => r.json()).then((fc) => {
      const t = fc.features.find((x) => x.properties.slug === slug); if (!t) return;
      const b = t.properties.bbox, lat = (b[1] + b[3]) / 2, lon = b[2];
      // The town's beach and the three nearest landmarks, so there's always something to see.
      const near = F.features.slice().sort((p, q) => Math.hypot((p.geometry.coordinates[0] - lon) * 0.9, p.geometry.coordinates[1] - lat) - Math.hypot((q.geometry.coordinates[0] - lon) * 0.9, q.geometry.coordinates[1] - lat)).slice(0, 3);
      map.fitBounds(bounds(near).extend([b[2] - 0.03, b[1]]).extend([b[2], b[3]]), { padding: pad(), maxZoom: 12, duration: 0 });
    }).catch(() => {});
  }
  wire();
  Promise.all([K.load(), fetch(ROOT + "data/ocean/land.geojson?v=1").then((r) => r.json())]).then(([fc, land]) => { F = fc; filter(); initMap(land); })
    .catch((err) => { $("none").hidden = false; $("none").textContent = "The map could not load. Please try again in a few minutes."; console.error(err); });
})();
