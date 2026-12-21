// The Ocean: The Current (maps.sven.homes/south-florida/ocean/current/).
// Data: data/ocean/current.json (HYCOM surface currents, refreshed daily by sven-homes/bin/ocean-current-daily.sh)
// and data/ocean/land.geojson (OpenStreetMap shoreline, sven-homes/bin/build-ocean-coast.py).
// Color = speed, moving streaks = direction. ?town=<slug> opens at that town's stretch of coast. ?landmarks=1 starts with the wrecks and reefs on.
(function () {
  const S = window.SVEN, $ = (id) => document.getElementById(id), ROOT = "../../../";
  const src = { utm_medium: "map", utm_campaign: "ocean-current" };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const phone = () => matchMedia("(max-width:820px)").matches;
  const shot = /[?&]shot=1/.test(location.search);
  const still = shot || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const KN = 1.94384, MPH = 2.23694, MI = 69.05;
  const COAST = [[-80.45, 25.45], [-79.0, 27.05]];
  const PLACES = [["Jupiter", 26.94], ["Palm Beach", 26.705], ["Boca Raton", 26.35], ["Fort Lauderdale", 26.12], ["Miami Beach", 25.8], ["Key Biscayne", 25.69]];
  // Speed in knots -> color, dark to light, so faster always reads brighter.
  const RAMP = [[0, 10, 31, 54], [0.5, 18, 64, 107], [1, 31, 111, 160], [1.5, 53, 165, 165], [2, 140, 205, 160], [3, 244, 214, 137]];
  let map, D, U, V, F, land, frame = 0, nowFrame = 0, popup = null, paused = false;
  let mask, MW, MH;

  // ---------- the field ----------
  const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
  const unmerc = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
  const bytes = (b64) => Int8Array.from(atob(b64), (c) => c.charCodeAt(0));
  let LON1, LAT1, Y0, Y1;
  // Bilinear between model cells, ignoring land cells. null where the model has nothing nearby.
  function at(lon, lat, u, v) {
    const x = (lon - D.lon0) / D.dlon, y = (lat - D.lat0) / D.dlat, i = Math.floor(x), j = Math.floor(y);
    if (i < 0 || j < 0 || i >= D.nlon - 1 || j >= D.nlat - 1) return null;
    const fx = x - i, fy = y - j; let w = 0, a = 0, b = 0;
    for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) {
      const k = (j + dj) * D.nlon + i + di; if (u[k] === D.land) continue;
      const q = (di ? fx : 1 - fx) * (dj ? fy : 1 - fy); w += q; a += q * u[k]; b += q * v[k];
    }
    return w > 0.25 ? [a / w * D.scale, b / w * D.scale] : null;
  }
  function setField() {
    const n = D.nlon * D.nlat, o = frame * n;
    F = { u: U.subarray(o, o + n), v: V.subarray(o, o + n) };
    // For the color only: carry the nearest readings to the beach, so no gap shows between the model's cells and the shore.
    let u = Int8Array.from(F.u), v = Int8Array.from(F.v);
    for (let pass = 0; pass < 3; pass++) {
      const u2 = u.slice(), v2 = v.slice();
      for (let j = 0; j < D.nlat; j++) for (let i = 0; i < D.nlon; i++) {
        const k = j * D.nlon + i; if (u[k] !== D.land) continue;
        let c = 0, a = 0, b = 0;
        for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) {
          const jj = j + dj, ii = i + di, m = jj * D.nlon + ii;
          if (jj < 0 || ii < 0 || jj >= D.nlat || ii >= D.nlon || u[m] === D.land) continue;
          c++; a += u[m]; b += v[m];
        }
        if (c) { u2[k] = a / c; v2[k] = b / c; }
      }
      u = u2; v = v2;
    }
    F.fu = u; F.fv = v;
  }
  function color(kn) {
    for (let i = 1; i < RAMP.length; i++) if (kn <= RAMP[i][0] || i === RAMP.length - 1) {
      const a = RAMP[i - 1], b = RAMP[i], t = Math.min(1, (kn - a[0]) / (b[0] - a[0]));
      return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * t);
    }
  }
  function speedImage() {
    const w = 444, h = Math.round(w * (Y1 - Y0) / ((LON1 - D.lon0) * Math.PI / 180));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"), im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const lat = unmerc(Y1 - (y + 0.5) / h * (Y1 - Y0));
      for (let x = 0; x < w; x++) {
        const r = at(D.lon0 + (x + 0.5) / w * (LON1 - D.lon0), lat, F.fu, F.fv); if (!r) continue;
        const edge = Math.min(x, w - x, y, h - y) / 24, p = (y * w + x) * 4, col = color(Math.hypot(r[0], r[1]) * KN);
        im.data[p] = col[0]; im.data[p + 1] = col[1]; im.data[p + 2] = col[2]; im.data[p + 3] = 255 * Math.min(1, edge);
      }
    }
    g.putImageData(im, 0, 0);
    return c.toDataURL();
  }
  function landMask() {
    MW = 1400; MH = Math.round(MW * (Y1 - Y0) / ((LON1 - D.lon0) * Math.PI / 180));
    const c = document.createElement("canvas"); c.width = MW; c.height = MH;
    const g = c.getContext("2d", { willReadFrequently: true }); g.beginPath();
    for (const f of land.features) for (const ring of f.geometry.coordinates) {
      ring.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"]((x - D.lon0) / (LON1 - D.lon0) * MW, (Y1 - merc(y)) / (Y1 - Y0) * MH)); g.closePath();
    }
    g.fill("evenodd");
    const d = g.getImageData(0, 0, MW, MH).data; mask = new Uint8Array(MW * MH);
    for (let i = 0; i < mask.length; i++) mask[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  }
  const isLand = (lon, my) => { const x = Math.floor((lon - D.lon0) / (LON1 - D.lon0) * MW), y = Math.floor((Y1 - my) / (Y1 - Y0) * MH); return x < 0 || y < 0 || x >= MW || y >= MH ? 0 : mask[y * MW + x]; };

  // ---------- streaks ----------
  const cv = document.createElement("canvas"), g = cv.getContext("2d");
  let P = [], raf = 0, lastT = 0, view = null, timer = 0;
  function resetView() {
    const el = $("map"), dpr = Math.min(2, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr; cv.style.width = w + "px"; cv.style.height = h + "px"; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const o = map.project([D.lon0, D.lat0]), z = 512 * Math.pow(2, map.getZoom());
    view = { w, h, ox: o.x, oy: o.y, kx: z / 360, ky: z / (2 * Math.PI) };
    P = Array.from({ length: Math.min(2600, Math.round(w * h / 300)) }, () => spawn({}));
  }
  function spawn(p) {
    p.life = 0;
    for (let k = 0; k < 6; k++) {
      p.x = Math.random() * view.w; p.y = Math.random() * view.h;
      if (velocity(p)) { p.life = 40 + Math.random() * 110; break; }
    }
    return p;
  }
  function velocity(p) {
    const lon = D.lon0 + (p.x - view.ox) / view.kx, my = Y0 - (p.y - view.oy) / view.ky;
    if (lon <= D.lon0 || lon >= LON1 || my <= Y0 || my >= Y1 || isLand(lon, my)) return null;
    return at(lon, unmerc(my), F.u, F.v);
  }
  function step(dt, fade) {
    g.globalCompositeOperation = "destination-in"; g.fillStyle = `rgba(0,0,0,${fade})`; g.fillRect(0, 0, view.w, view.h);
    g.globalCompositeOperation = "source-over"; g.strokeStyle = "rgba(252,250,246,.8)"; g.lineWidth = 1.15; g.beginPath();
    for (const p of P) {
      const r = p.life > 0 ? velocity(p) : null;
      if (!r) { spawn(p); continue; }
      const x = p.x + r[0] * 34 * dt, y = p.y - r[1] * 34 * dt;
      g.moveTo(p.x, p.y); g.lineTo(x, y); p.x = x; p.y = y; p.life -= dt * 60;
    }
    g.stroke();
  }
  function stillStreaks() { g.clearRect(0, 0, view.w, view.h); for (let i = 0; i < 75; i++) step(1 / 60, 0.985); }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
    if (dt > 0) step(dt, Math.pow(0.955, dt * 60));
  }
  function start() {
    cancelAnimationFrame(raf); if (!map || !F) return;
    resetView(); cv.style.opacity = 1;
    if (still || paused) return stillStreaks();
    lastT = performance.now(); raf = requestAnimationFrame(loop);
  }
  function stop() { cancelAnimationFrame(raf); clearTimeout(timer); cv.style.opacity = 0; }

  // ---------- readings ----------
  const DIRS = ["north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast", "south-southeast", "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest", "northwest", "north-northwest"];
  const toward = (r) => DIRS[Math.round(((Math.atan2(r[0], r[1]) * 180 / Math.PI + 360) % 360) / 22.5) % 16];
  const miles = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos(26.1 * Math.PI / 180) * MI, (a[1] - b[1]) * MI);
  function offshore(pt) {
    let d = 1e9;
    for (const f of land.features) if (f.properties.place === "florida") for (const r of f.geometry.coordinates) for (const q of r) { const m = miles(pt, q); if (m < d) d = m; }
    return d;
  }
  const shoreLon = {}; // the beach at each listed place: the easternmost Florida land on that latitude
  function beach(lat) {
    if (shoreLon[lat]) return shoreLon[lat];
    let e = -999;
    for (const f of land.features) if (f.properties.place === "florida") for (const r of f.geometry.coordinates) for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i]; if ((a[1] > lat) === (b[1] > lat)) continue;
      e = Math.max(e, a[0] + (lat - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    return (shoreLon[lat] = e);
  }
  function strongest(lat) {
    const s = beach(lat); let best = null;
    for (let lon = s; lon < s + 0.95; lon += 0.02) { const r = at(lon, lat, F.u, F.v), m = r && Math.hypot(r[0], r[1]); if (r && (!best || m > best.m)) best = { m, r, lon, mi: miles([lon, lat], [s, lat]) }; }
    // Where the current gets going: the first water at 1 knot or more, heading out from the beach.
    if (best) for (let lon = s; lon < best.lon; lon += 0.02) { const r = at(lon, lat, F.u, F.v); if (r && Math.hypot(r[0], r[1]) * KN >= 1) { best.from = miles([lon, lat], [s, lat]); break; } }
    return best;
  }
  const mi = (d) => d < 1 ? "less than a mile" : `about ${Math.round(d)} mile${Math.round(d) === 1 ? "" : "s"}`;
  const fmt = (t, o) => new Date(t * 1000).toLocaleString("en-US", Object.assign({ timeZone: "America/New_York" }, o));
  const when = (i) => fmt(D.times[i], { weekday: "short", month: "short", day: "numeric", hour: "numeric" });
  function renderPlaces() {
    $("places").innerHTML = PLACES.map(([n, lat], i) => { const b = strongest(lat); return b ? `<li data-i="${i}" tabindex="0" role="button"><div class="nm">Off ${esc(n)}<span class="kn">${(b.m * KN).toFixed(1)} knots</span></div><div class="tx">${b.from != null ? `Reaches 1 knot ${mi(b.from)} out, and is strongest ${mi(b.mi)} out` : `Strongest ${mi(b.mi)} out`}, flowing ${toward(b.r)}.</div></li>` : ""; }).join("");
    $("pl-h").textContent = `Strongest current · ${when(frame)}`;
  }
  function card(pt, title) {
    const r = at(pt[0], pt[1], F.u, F.v), dist = offshore(pt);
    const ask = `<a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: "card" }, src)))}">Ask Sven about living by the water</a>`;
    let html;
    if (!r) html = `<div class="info"><h2>No reading here</h2><div class="bd">The ocean model's squares are about five miles wide, so it can't see bays, inlets or water right at the beach.</div></div>`;
    else {
      const m = Math.hypot(r[0], r[1]), kn = m * KN;
      html = `<div class="info"><h2>${kn < 0.2 ? "Almost still" : kn.toFixed(1) + " knots " + toward(r)}</h2><div class="sub">${title ? esc(title) + " · " : ""}${esc(when(frame))}</div>
        <div class="bd">${mi(dist)[0].toUpperCase() + mi(dist).slice(1)} from the Florida shore. ${kn < 0.2 ? "The water is barely moving here." : `That's ${(m * MPH).toFixed(1)} mph: in one hour, the current alone would carry a drifting boat about ${(m * MPH).toFixed(1)} miles ${toward(r)}.`}</div>${ask}</div>`;
    }
    show(pt, html);
  }
  function show(pt, html) {
    if (popup) popup.remove();
    if (phone()) {
      setView("map"); const sh = $("sheet");
      sh.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${html}`; sh.hidden = false; document.body.classList.add("pop-open");
      const dot = new maplibregl.Marker({ color: "#E5A663", scale: 0.7 }).setLngLat(pt).addTo(map);
      popup = { remove() { sh.hidden = true; dot.remove(); document.body.classList.remove("pop-open"); popup = null; } };
      sh.querySelector(".sheet-x").onclick = () => popup && popup.remove();
    } else { const p = popup = new maplibregl.Popup({ offset: 6, maxWidth: "300px" }).setLngLat(pt).setHTML(html).addTo(map); p.on("close", () => { if (popup === p) popup = null; }); }
  }
  function selectPlace(i) {
    const [n, lat] = PLACES[i], b = strongest(lat); if (!b) return;
    setView("map");
    // Keep the beach in view, with room for the card.
    const h = $("map").clientHeight;
    map.fitBounds([[beach(lat) - 0.12, lat - 0.3], [b.lon + 0.2, lat + 0.3]], { padding: phone() ? { top: 90, left: 10, right: 10, bottom: Math.round(h * 0.42) } : { top: Math.min(260, h * 0.4), left: 20, right: 60, bottom: 60 }, duration: 700 });
    card([b.lon, lat], "Off " + n);
  }

  // ---------- wrecks and reefs ----------
  let lmReady = null;
  function landmarks(on) {
    if (on && !lmReady) lmReady = S.landmarks.load().then((fc) => S.landmarks.add(map, fc, { labelZoom: 9.3 })).catch((e) => { lmReady = null; $("lm").checked = false; console.error(e); });
    if (lmReady) lmReady.then(() => { if (map.getLayer(S.landmarks.LAYER)) map.setLayoutProperty(S.landmarks.LAYER, "visibility", $("lm").checked ? "visible" : "none"); });
  }

  // ---------- controls ----------
  function setFrame(i) {
    frame = i; setField();
    const s = map.getSource("speed"); if (s) s.updateImage({ url: speedImage() });
    $("time").value = i; $("t-label").textContent = when(i) + (i === nowFrame ? " · now" : " · forecast"); $("time").setAttribute("aria-valuetext", $("t-label").textContent);
    if (popup) popup.remove();
    renderPlaces();
    if (view && (still || paused)) stillStreaks();
  }
  function setView(v) {
    document.body.classList.toggle("view-list", v === "list");
    document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
    if (v === "map" && map) setTimeout(() => map.resize(), 0);
  }
  const pad = () => phone() ? { top: 90, left: 8, right: 8, bottom: 90 } : { top: 60, left: 20, right: 20, bottom: 60 };
  function wire() {
    S.wireHeader(src);
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    $("places").addEventListener("click", (e) => { const l = e.target.closest("li[data-i]"); if (l) selectPlace(+l.dataset.i); });
    $("places").addEventListener("keydown", (e) => { const l = e.target.closest("li[data-i]"); if (l && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); selectPlace(+l.dataset.i); } });
    $("time").max = D.times.length - 1;
    $("time").addEventListener("input", (e) => setFrame(+e.target.value));
    if (still) $("pause").hidden = true;
    $("pause").addEventListener("click", () => { paused = !paused; $("pause").textContent = paused ? "▶" : "❚❚"; $("pause").setAttribute("aria-label", paused ? "Play the moving streaks" : "Pause the moving streaks"); start(); });
  }

  // ---------- map ----------
  function initMap() {
    const T = S.mapTheme;
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: COAST, fitBoundsOptions: { padding: pad() }, minZoom: 5.5, maxZoom: 12, maxBounds: [[-83.5, 23.6], [-75.5, 28.6]],
      dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true, customAttribution: "Currents: HYCOM" }, preserveDrawingBuffer: shot });
    if (shot) window.__map = map;
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    cv.id = "streaks"; cv.setAttribute("aria-hidden", "true"); map.getCanvas().after(cv);
    S.addOffice(map, src, { labelZoom: 11 });
    map.on("style.load", () => {
      S.applyMapTheme(map);
      map.getStyle().layers.forEach((l) => { if (/^boundary/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none"); });
      const layers = map.getStyle().layers, next = layers[layers.findIndex((l) => l.id === "water") + 1].id, w = layers.find((l) => l.id === "water");
      map.addSource("speed", { type: "image", url: speedImage(), coordinates: [[D.lon0, LAT1], [LON1, LAT1], [LON1, D.lat0], [D.lon0, D.lat0]] });
      map.addSource("land", { type: "geojson", data: land });
      map.addLayer({ id: "speed", type: "raster", source: "speed", paint: { "raster-fade-duration": 0 } }, next);
      map.addLayer({ id: "land", type: "fill", source: "land", paint: { "fill-color": T.land } }, next);
      map.addLayer({ id: "inland-water", type: "fill", source: w.source, "source-layer": "water", filter: ["all", ["==", ["geometry-type"], "Polygon"], ["!=", ["get", "class"], "ocean"]], paint: { "fill-color": T.water } }, next);
      map.addLayer({ id: "shore", type: "line", source: "land", paint: { "line-color": "#E9D8BE", "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 11, 1.4] } }, next);
      const q = new URLSearchParams(location.search).get("town");
      if (q) fitTown(q);
      // The credits start folded behind the (i), so they don't cover the legend.
      const at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); }
      start();
      $("lm").addEventListener("change", (e) => { if (popup) popup.remove(); landmarks(e.target.checked); });
      if (/[?&]landmarks=1/.test(location.search)) $("lm").checked = true;
      if ($("lm").checked) landmarks(true);
    });
    map.on("movestart", stop);
    map.on("moveend", () => { clearTimeout(timer); timer = setTimeout(start, 60); });
    map.on("resize", () => { clearTimeout(timer); timer = setTimeout(start, 60); });
    map.on("click", (e) => {
      const h = S.landmarks.hit(map, e.point); if (h) return show(h.geometry.coordinates, S.landmarks.card(h.properties, src, true));
      const p = [e.lngLat.lng, e.lngLat.lat]; if (p[0] > D.lon0 && p[0] < LON1 && p[1] > D.lat0 && p[1] < LAT1 && !isLand(p[0], merc(p[1]))) card(p); });
    map.on("mousemove", (e) => { if (S.landmarks.hit(map, e.point)) { map.getCanvas().style.cursor = "pointer"; return; } map.getCanvas().style.cursor = isLand(e.lngLat.lng, merc(e.lngLat.lat)) ? "" : "crosshair"; });
  }
  function fitTown(slug) {
    fetch(ROOT + "data/south-florida/municipalities.geojson").then((r) => r.json()).then((fc) => {
      const f = fc.features.find((x) => x.properties.slug === slug); if (!f) return;
      const b = f.properties.bbox;
      map.fitBounds([[b[0] - 0.05, b[1] - 0.06], [b[2] + 0.6, b[3] + 0.06]], { padding: pad(), duration: 0 });
    }).catch(() => {});
  }

  Promise.all([fetch(ROOT + "data/ocean/current.json", { cache: "no-cache" }), fetch(ROOT + "data/ocean/land.geojson?v=1")].map((p) => p.then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }))).then(([d, l]) => {
    D = d; land = l; U = bytes(d.u); V = bytes(d.v);
    LON1 = D.lon0 + (D.nlon - 1) * D.dlon; LAT1 = D.lat0 + (D.nlat - 1) * D.dlat; Y0 = merc(D.lat0); Y1 = merc(LAT1);
    const now = Date.now() / 1000;
    D.times.forEach((t, i) => { if (Math.abs(t - now) < Math.abs(D.times[nowFrame] - now)) nowFrame = i; });
    landMask(); frame = nowFrame; setField(); wire(); initMap(); setFrame(nowFrame);
    const upd = new Date(D.updated).toLocaleString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    const old = now - new Date(D.updated) / 1000 > 48 * 3600;
    if (old) { $("stale").hidden = false; $("stale").textContent = `The daily update is late. This forecast is from ${upd}.`; }
    $("upd").textContent = `Last updated ${upd}.`;
    $("disc-sven").innerHTML = `${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.`;
  }).catch((err) => { $("places").innerHTML = `<li><div class="tx">Could not load the current. Please try again in a few minutes.</div></li>`; console.error(err); });
})();
