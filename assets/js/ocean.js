// The Ocean (maps.sven.homes/south-florida/ocean/): one map with layers that switch on and off.
//   current    data/ocean/current.json (HYCOM, refreshed daily by sven-homes/bin/ocean-current-daily.sh). Color = speed, streaks = direction.
//   seafloor   data/ocean/seafloor* (NOAA, sven-homes/bin/build-ocean-seafloor.py). Loaded the first time it's switched on.
//   flood      FEMA flood zones: vector tiles in data/flood/tiles (sven-homes/bin/build-flood-zones.py). Loaded the first time it's switched on.
//   landmarks  ocean-landmarks.js and data/ocean/landmarks.geojson. The list is written into the page by build-ocean-landmarks.py.
// The shoreline is data/ocean/land.geojson (OpenStreetMap, sven-homes/bin/build-ocean-coast.py).
// ?layers=current,seafloor,flood,landmarks picks the layers, ?town=<slug> opens at that town's coast (with flood on: the town itself, or ?hood=<slug>), ?site=<id> opens one landmark.
// To add a layer: a name in LAYERS, a <section data-sec> and a button in the page, and its map layers in apply().
(function () {
  const S = window.SVEN, K = S.landmarks, $ = (id) => document.getElementById(id), ROOT = "../../";
  const src = { utm_medium: "map", utm_campaign: "ocean" };
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const phone = () => matchMedia("(max-width:820px)").matches;
  const params = new URLSearchParams(location.search), shot = params.get("shot") === "1";
  const LAYERS = ["current", "seafloor", "flood", "landmarks"];
  const on = new Set((params.get("layers") || "").split(",").filter((l) => LAYERS.includes(l)));
  if (!on.size && params.get("layers") !== "none") { on.add("current"); on.add("landmarks"); }
  if (params.get("site")) on.add("landmarks");
  const still = shot || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const KN = 1.94384, MPH = 2.23694, MI = 69.05;
  const COAST = [[-80.45, 25.45], [-79.0, 27.05]];
  const PLACES = [["Jupiter", 26.94], ["Palm Beach", 26.705], ["Boca Raton", 26.35], ["Fort Lauderdale", 26.12], ["Miami Beach", 25.8], ["Key Biscayne", 25.69]];
  // Speed in knots -> color, dark to light, so faster always reads brighter.
  const RAMP = [[0, 10, 31, 54], [0.5, 18, 64, 107], [1, 31, 111, 160], [1.5, 53, 165, 165], [2, 140, 205, 160], [3, 244, 214, 137]];
  let ready = false, map, D, U, V, F, land, frame = 0, nowFrame = 0, popup = null, paused = false;
  let mask, MW, MH, ABOVE;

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
  const inGrid = (p) => p[0] > D.lon0 && p[0] < LON1 && p[1] > D.lat0 && p[1] < LAT1;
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
    if (!on.has("current")) { cv.style.opacity = 0; return; }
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
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  // One card for a spot in the water, with a line from each layer that's on.
  function card(pt, title, px) {
    const wet = inGrid(pt) && !isLand(pt[0], merc(pt[1])), fz = on.has("flood") ? floodAt(pt, px) : null;
    const cur = on.has("current") && wet, sea = on.has("seafloor") && wet, ft = sea ? depthAt(pt) : null, r = cur ? at(pt[0], pt[1], F.u, F.v) : null;
    if (!cur && !sea && !fz) return;
    if (!cur && !sea) return show(pt, floodCard(fz, pt, title));
    let head = "", out = "", sub = [title && esc(title)];
    if (r) {
      const m = Math.hypot(r[0], r[1]), kn = m * KN;
      head = kn < 0.2 ? "Almost still" : kn.toFixed(1) + " knots " + toward(r); sub.push(esc(when(frame)));
      out += `<p>${kn < 0.2 ? "The water is barely moving here." : `The current runs at ${(m * MPH).toFixed(1)} mph: in one hour, it alone would carry a drifting boat about ${(m * MPH).toFixed(1)} miles ${toward(r)}.`}</p>`;
    } else if (cur) out += "<p>No current reading here. The ocean model's squares are about five miles wide, so it can't see bays, inlets or water right at the beach.</p>";
    if (ft) {
      const d = say(ft); head = cap(d) + " deep" + (head ? "<br>" + head : "");
      out = `<p>The bottom is about ${d} down${compare(ft)}.</p>` + out;
    } else if (sea && !head) head = "No depth here";
    if (!head) head = "No reading here";
    if (fz) out += `<div class="more"><div class="mh">Flood zone</div><p><b>${esc(fz.title)}</b>. ${fz.text}</p></div>`;
    show(pt, `<div class="info"><h2>${head}</h2><div class="sub">${sub.filter(Boolean).join(" · ")}</div><div class="bd"><p>${cap(mi(offshore(pt)))} from the Florida shore.</p>${out}</div>
      <a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: "card" }, src)))}">Ask Sven about living by the water</a></div>`);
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

  // ---------- seafloor ----------
  let Z = null, seaReady = null;
  const RY = 6378137;
  // The tap grids hold one byte a cell: 0 land, 1-100 feet exactly, then even steps up to 8,000 feet.
  function depthAt([lon, lat]) {
    if (!Z) return null;
    for (const k of ["coast", "wide"]) {
      const q = Z[k], i = Math.floor((lon * Math.PI / 180 * RY - q.x0) / q.cell), j = Math.floor((q.y1 - merc(lat) * RY) / q.cell);
      if (i < 0 || j < 0 || i >= q.w || j >= q.h) continue;
      const c = q.b[j * q.w + i]; return c ? (c <= 100 ? c : 100 * Math.pow(80, (c - 100) / 155)) : null;
    }
    return null;
  }
  const say = (ft) => { const s = ft < 100 ? 1 : ft < 1000 ? 10 : 50, v = Math.round(ft / s) * s; return `${v.toLocaleString("en-US")} ${v === 1 ? "foot" : "feet"}`; };
  // The Statue of Liberty is 305 feet from the ground to the torch.
  const NUM = ["", "", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const compare = (ft) => { const n = Math.floor(ft / 305); return NUM[n] ? `, deep enough to stack ${NUM[n]} Statues of Liberty` : ""; };
  function loadSea() {
    if (seaReady) return seaReady;
    const V1 = "?v=1", get = (f) => fetch(ROOT + "data/ocean/" + f + V1).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return (seaReady = Promise.all([get("seafloor.json"), get("seafloor-lines.geojson")]).then(([m, lines]) => {
      for (const k of ["wide", "coast"]) {
        const [x0, y0, x1, y1] = m[k].box; m[k].b = Uint8Array.from(atob(m[k].d), (c) => c.charCodeAt(0));
        map.addSource("sea-" + k, { type: "image", url: ROOT + "data/ocean/seafloor-" + k + ".webp" + V1, coordinates: [[x0, y1], [x1, y1], [x1, y0], [x0, y0]] });
        map.addLayer({ id: "sea-" + k, type: "raster", source: "sea-" + k, paint: { "raster-fade-duration": 0 } }, "land");
      }
      Z = m;
      map.addSource("sea-lines", { type: "geojson", data: lines });
      map.addLayer({ id: "sea-lines", type: "line", source: "sea-lines", paint: { "line-color": ["case", ["<=", ["get", "ft"], 100], "#0d2a47", "#FCFAF6"], "line-width": 0.9, "line-opacity": ["step", ["zoom"], ["case", [">=", ["get", "ft"], 300], 0.4, 0], 9, 0.45] } }, "land");
      map.addLayer({ id: "sea-labels", type: "symbol", source: "sea-lines", layout: { "symbol-placement": "line", "symbol-spacing": 320, "text-field": ["step", ["zoom"], ["case", [">=", ["get", "ft"], 300], ["concat", ["to-string", ["get", "ft"]], " ft"], ""], 9, ["concat", ["to-string", ["get", "ft"]], " ft"]], "text-font": ["Noto Sans Regular"], "text-size": 11.5, "text-max-angle": 30 }, paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.4 } }, map.getLayer(K.LAYER) ? K.LAYER : undefined);
    }).catch((e) => { seaReady = null; throw e; }));
  }
  function selectDepth(l) {
    const lat = +l.dataset.lat, lon = +l.dataset.lon, out = +l.dataset.out, h = $("map").clientHeight;
    setView("map");
    map.fitBounds([[lon - 0.04, lat - 0.1], [lon + Math.min(out, 0.22) + 0.03, lat + 0.1]], { padding: phone() ? { top: 90, left: 10, right: 10, bottom: Math.round(h * 0.42) } : { top: Math.min(240, h * 0.35), left: 20, right: 60, bottom: 60 }, duration: shot ? 0 : 700 });
    // The spot where it first reaches 100 feet.
    for (let x = lon + 0.003; x < lon + 0.3; x += 0.001) if (depthAt([x, lat]) >= 100) return card([x, lat], "Off " + l.dataset.name);
  }

  // ---------- flood zones ----------
  let FM = null, COV = null, FS = null, floodReady = null;
  const FCOL = ["match", ["get", "g"], "V", "#F0806C", "A", "#3f9fe0", "#a9cdea"];
  function loadFlood() {
    if (floodReady) return floodReady;
    const get = (f) => fetch(ROOT + "data/flood/" + f + "?v=1").then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return (floodReady = Promise.all([get("meta.json"), get("coverage.geojson"), get("stats.json").catch(() => null)]).then(([m, cov, st]) => {
      FM = m; COV = cov; FS = st;
      map.addSource("flood", { type: "vector", tiles: [new URL(ROOT + "data/flood/tiles/", location.href).href + "{z}/{x}/{y}.pbf?v=1"], minzoom: m.minzoom, maxzoom: m.maxzoom, bounds: m.bounds, attribution: "Flood zones: FEMA" });
      map.addLayer({ id: "flood", type: "fill", source: "flood", "source-layer": "flood", paint: { "fill-color": FCOL, "fill-antialias": false,
        "fill-opacity": ["match", ["get", "g"], "V", 0.7, "A", 0.55, 0.3] } }, ABOVE);
      renderFloodTowns();
    }).catch((e) => { floodReady = null; throw e; }));
  }
  function inside(pt, g) {
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let hit = false;
    for (const poly of polys) for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > pt[1]) !== (r[j][1] > pt[1]) && pt[0] < (r[j][0] - r[i][0]) * (pt[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit;
    }
    return hit;
  }
  const RANK = { V: 3, A: 2, X: 1 };
  // What FEMA's map says at this spot: the zone drawn there, or zone X anywhere else on land in the three counties.
  function floodAt(pt, px) {
    if (!COV || !map.getLayer("flood")) return null;
    const fs = map.queryRenderedFeatures(px || map.project(pt), { layers: ["flood"] }).sort((a, b) => RANK[b.properties.g] - RANK[a.properties.g]);
    const p = fs[0] && fs[0].properties;
    if (!p) return COV.features.some((f) => inside(pt, f.geometry)) && isLandAny(pt) ? zone({ z: "min" }) : null;
    return zone(p);
  }
  const isLandAny = (pt) => !inGrid(pt) || isLand(pt[0], merc(pt[1]));
  const HIGH = "Lenders require flood insurance for a federally backed mortgage.";
  function zone(p) {
    const ft = (n) => `${n} ${n === 1 ? "foot" : "feet"}`;
    const bfe = p.bfe ? ` The base flood elevation is ${ft(p.bfe)}${p.dat ? ` (${p.dat})` : ""}: new buildings must be raised above it.` : (["AE", "AH", "VE"].includes(p.z) && map.getZoom() < 12 ? " Zoom in to see the base flood elevation." : "");
    switch (p.z) {
      case "VE": case "V": return { z: "VE", g: "V", title: "Zone VE: coastal high hazard", text: `In a storm with a 1% chance each year, waves 3 feet or higher can reach this spot. ${HIGH} Building rules are the strictest here.${bfe}` };
      case "AE": return { z: "AE", g: "A", title: p.fw ? "Zone AE floodway: high risk" : "Zone AE: high risk", text: `A 1% chance of flooding in any year, which adds up to about 1 in 4 over a 30-year mortgage. ${HIGH}${p.fw ? " A floodway is the channel that must stay open to carry floodwater, so building is tightly limited." : ""}${bfe}` };
      case "AH": return { z: "AH", g: "A", title: "Zone AH: high risk, shallow ponding", text: `A 1% chance each year of water pooling 1 to 3 feet deep. ${HIGH}${bfe}` };
      case "AO": return { z: "AO", g: "A", title: "Zone AO: high risk, shallow flow", text: `A 1% chance each year of water running across the ground 1 to 3 feet deep${p.dep ? `, about ${ft(p.dep)} here` : ""}. ${HIGH}` };
      case "A": return { z: "A", g: "A", title: "Zone A: high risk", text: `A 1% chance of flooding in any year. FEMA hasn't set a flood elevation here. ${HIGH}` };
      case "X": return { z: "X", g: "X", title: "Zone X (shaded): moderate risk", text: "A 0.2% chance of flooding each year, the so-called 500-year flood. Flood insurance isn't required, but it's recommended and usually costs less than in a high-risk zone." };
      default: return { z: "X", g: "min", title: "Zone X: minimal risk", text: "Outside FEMA's mapped flood zones, so insurance isn't required. Heavy rain can still flood streets and homes here: FEMA says more than 20% of flood insurance claims come from outside the high-risk zones." };
    }
  }
  const asOf = () => FM ? new Date(FM.data_date + "T12:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "";
  function floodCard(fz, pt, title) {
    const msc = "https://msc.fema.gov/portal/search?AddressQuery=" + encodeURIComponent(pt[1].toFixed(5) + "," + pt[0].toFixed(5));
    return `<div class="info"><h2>${esc(fz.title)}</h2><div class="sub">${[title && esc(title), "FEMA flood map, as of " + esc(asOf())].filter(Boolean).join(" · ")}</div>
      <div class="bd"><p>${fz.text}</p><p class="fine">For a specific home, check <a href="${msc}" rel="noopener" target="_blank">FEMA's official map</a>. Only a lender's flood determination is official.</p></div>
      <a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: "flood-card" }, src)))}">Ask Sven about flood zones and insurance</a></div>`;
  }
  // The panel's list: the towns with the most land in high-risk zones.
  let MUNI = null;
  const muni = () => MUNI || (MUNI = fetch(ROOT + "data/south-florida/municipalities.geojson").then((r) => r.json()));
  function renderFloodTowns() {
    if (!FS || !$("flood-towns")) return;
    const rows = Object.entries(FS.towns).filter(([, t]) => t.kind === "municipality" && t.A != null).map(([slug, t]) => [slug, t, t.A + t.V]).sort((a, b) => b[2] - a[2]).slice(0, 10);
    const CN = { "broward": "Broward", "miami-dade": "Miami-Dade", "palm-beach": "Palm Beach" };
    $("flood-towns").innerHTML = rows.map(([slug, t, hi]) => `<li data-town="${esc(slug)}" tabindex="0" role="button"><div class="nm">${esc(t.name)}<span class="kn">${Math.round(hi)}%</span></div><div class="tx">${esc(CN[t.county] || "")} · ${t.V >= 1 ? `${Math.round(t.V)}% coastal high hazard (VE), ` : ""}mostly zone ${esc(t.top || "AE")}</div></li>`).join("");
  }
  function selectFloodTown(slug) {
    muni().then((fc) => {
      const f = fc.features.find((x) => x.properties.slug === slug); if (!f) return;
      const b = f.properties.bbox; setView("map");
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad(), duration: shot ? 0 : 700, maxZoom: 14 });
    });
  }

  // ---------- wrecks and reefs ----------
  const kinds = new Set(Object.keys(K.KINDS)); let snorkel = false, L = null;
  function filter() {
    document.querySelectorAll("#list li").forEach((l) => { l.hidden = !(kinds.has(l.dataset.kind) && (!snorkel || l.dataset.snorkel === "1")); });
    document.querySelectorAll("#list .sec-h").forEach((h) => { h.hidden = !h.nextElementSibling.querySelector("li:not([hidden])"); });
    $("none").hidden = !!document.querySelector("#list li:not([hidden])");
    if (popup) popup.remove();
    if (map && map.getLayer(K.LAYER)) map.setFilter(K.LAYER, ["all", ["in", ["get", "kind"], ["literal", [...kinds]]], snorkel ? ["get", "snorkel"] : true]);
  }
  function openSite(id, fly) {
    const f = L && L.features.find((x) => x.properties.id === id); if (!f) return;
    const pt = f.geometry.coordinates, h = $("map").clientHeight;
    setView("map"); show(pt, K.card(f.properties, src));
    document.querySelectorAll("#list li").forEach((l) => l.classList.toggle("active", l.dataset.id === id));
    if (fly) map.easeTo({ center: pt, zoom: Math.max(map.getZoom(), 11), offset: [0, phone() ? -h * 0.25 : h * 0.18], duration: shot ? 0 : 700 });
  }
  function wireLandmarks() {
    const pick = (e) => { const l = e.target.closest("li[data-id]"); if (l) openSite(l.dataset.id, true); };
    $("list").addEventListener("click", pick);
    $("list").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(e); } });
    document.querySelectorAll("i.k").forEach((i) => { const k = i.className.replace(/^k /, ""); if (K.KINDS[k]) i.innerHTML = K.svg(k, 18); });
    $("kinds").innerHTML = Object.entries(K.KINDS).map(([k, v]) => `<button type="button" data-k="${k}" aria-pressed="true">${K.svg(k, 18)}${esc(v.label)}</button>`).join("");
    $("kinds").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return; const k = b.dataset.k, all = Object.keys(K.KINDS);
      // The first tap shows only that kind; after that, taps add or remove kinds. Emptying it shows everything again.
      if (kinds.size === all.length) { kinds.clear(); kinds.add(k); } else if (kinds.has(k)) kinds.delete(k); else kinds.add(k);
      if (!kinds.size) all.forEach((x) => kinds.add(x));
      $("kinds").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", kinds.has(x.dataset.k))); filter();
    });
    $("snorkel").addEventListener("click", () => { snorkel = !snorkel; $("snorkel").setAttribute("aria-pressed", snorkel); filter(); });
  }

  // ---------- layers ----------
  function apply() {
    const cur = on.has("current"), sea = on.has("seafloor"), fl = on.has("flood");
    document.querySelectorAll("[data-layer]").forEach((b) => b.setAttribute("aria-pressed", on.has(b.dataset.layer)));
    document.querySelectorAll("[data-sec]").forEach((s) => s.classList.toggle("off", !on.has(s.dataset.sec)));
    $("timebar").hidden = !cur; $("legend").hidden = !cur && !sea && !fl; $("lg-speed").hidden = !cur || sea; $("lg-sea").hidden = !sea; $("lg-flood").hidden = !fl;
    if (!ready) return;
    const vis = (id, v) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v ? "visible" : "none"); };
    // With both on, the seafloor gives the color and the streaks show the current over it.
    vis("speed", cur && !(sea && Z)); vis(K.LAYER, on.has("landmarks"));
    ["sea-wide", "sea-coast", "sea-lines", "sea-labels"].forEach((id) => vis(id, sea));
    vis("flood", fl);
    if (sea && !Z) loadSea().then(apply).catch((e) => { console.error(e); on.delete("seafloor"); apply(); });
    if (fl && !FM) loadFlood().then(apply).catch((e) => { console.error(e); on.delete("flood"); apply(); });
    if (cur !== (cv.style.opacity === "1")) start();
  }
  function toggle(l) {
    if (on.has(l)) on.delete(l); else on.add(l);
    if (popup) popup.remove();
    apply();
    // Keep the address in step, so a copied link opens the same layers.
    const u = new URL(location.href); u.searchParams.delete("site"); u.searchParams.set("layers", LAYERS.filter((x) => on.has(x)).join(",") || "none");
    history.replaceState(null, "", u.href.replace(/%2C/g, ","));
  }

  // ---------- controls ----------
  function setFrame(i) {
    frame = i; setField();
    const s = map.getSource("speed"); if (s) s.updateImage({ url: speedImage() });
    $("time").value = i; $("t-label").textContent = when(i) + (i === nowFrame ? " · now" : " · forecast"); $("time").setAttribute("aria-valuetext", $("t-label").textContent);
    if (popup) popup.remove();
    renderPlaces();
    if (view && on.has("current") && (still || paused)) stillStreaks();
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
    document.querySelectorAll("[data-layer]").forEach((b) => b.addEventListener("click", () => toggle(b.dataset.layer)));
    const ft = (e) => { const l = e.target.closest("li[data-town]"); if (l) selectFloodTown(l.dataset.town); };
    $("flood-towns").addEventListener("click", ft);
    $("flood-towns").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ft(e); } });
    const dep = (e) => { const l = e.target.closest("li[data-lat]"); if (l) selectDepth(l); };
    $("depths").addEventListener("click", dep);
    $("depths").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); dep(e); } });
    wireLandmarks();
    $("time").max = D.times.length - 1;
    $("time").addEventListener("input", (e) => setFrame(+e.target.value));
    if (still) $("pause").hidden = true;
    $("pause").addEventListener("click", () => { paused = !paused; $("pause").textContent = paused ? "▶" : "❚❚"; $("pause").setAttribute("aria-label", paused ? "Play the moving streaks" : "Pause the moving streaks"); start(); });
  }

  // ---------- map ----------
  function initMap() {
    const T = S.mapTheme;
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: COAST, fitBoundsOptions: { padding: pad() }, minZoom: 5.5, maxZoom: 14, maxBounds: [[-83.5, 23.6], [-75.5, 28.6]],
      dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true, customAttribution: "Currents: HYCOM · Seafloor: NOAA · Flood zones: FEMA" }, preserveDrawingBuffer: shot });
    if (shot) window.__map = map;
    map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    cv.id = "streaks"; cv.setAttribute("aria-hidden", "true"); map.getCanvas().after(cv);
    S.addOffice(map, src, { labelZoom: 11 });
    map.on("style.load", () => {
      S.applyMapTheme(map);
      map.getStyle().layers.forEach((l) => { if (/^boundary|park/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none"); });
      const layers = map.getStyle().layers, next = layers[layers.findIndex((l) => l.id === "water") + 1].id, w = layers.find((l) => l.id === "water");
      ABOVE = next;
      map.addSource("speed", { type: "image", url: speedImage(), coordinates: [[D.lon0, LAT1], [LON1, LAT1], [LON1, D.lat0], [D.lon0, D.lat0]] });
      map.addSource("land", { type: "geojson", data: land });
      map.addLayer({ id: "speed", type: "raster", source: "speed", paint: { "raster-fade-duration": 0 } }, next);
      map.addLayer({ id: "land", type: "fill", source: "land", paint: { "fill-color": T.land } }, next);
      map.addLayer({ id: "inland-water", type: "fill", source: w.source, "source-layer": "water", filter: ["all", ["==", ["geometry-type"], "Polygon"], ["!=", ["get", "class"], "ocean"]], paint: { "fill-color": T.water } }, next);
      map.addSource("shore", { type: "geojson", data: shoreline(land) });
      map.addLayer({ id: "shore", type: "line", source: "shore", paint: { "line-color": "#E9D8BE", "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 11, 1.4] } }, next);
      // The credits start folded behind the (i), so they don't cover the legend.
      const at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); }
      ready = true; start(); apply();
      if (params.get("town")) fitTown(params.get("town"));
      K.load().then((fc) => { L = fc; return K.add(map, fc, { labelZoom: 9.3 }); }).then(() => { apply(); filter(); if (params.get("site")) openSite(params.get("site"), true); }).catch((e) => console.error(e));
    });
    map.on("movestart", stop);
    map.on("moveend", () => { clearTimeout(timer); timer = setTimeout(start, 60); });
    map.on("resize", () => { clearTimeout(timer); timer = setTimeout(start, 60); });
    map.on("click", (e) => {
      const h = K.hit(map, e.point); if (h) return openSite(h.properties.id, false);
      card([e.lngLat.lng, e.lngLat.lat], null, e.point); });
    map.on("mousemove", (e) => {
      if (K.hit(map, e.point)) { map.getCanvas().style.cursor = "pointer"; return; }
      const p = [e.lngLat.lng, e.lngLat.lat], wet = inGrid(p) && !isLand(p[0], merc(p[1]));
      map.getCanvas().style.cursor = (wet && (on.has("current") || on.has("seafloor"))) || (on.has("flood") && FM) ? "crosshair" : "";
    });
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
  // With flood zones on, open on the town (or ?hood=) itself; otherwise on the water off its coast.
  function fitTown(slug) {
    const hood = params.get("hood"), fl = on.has("flood");
    const file = fl && hood ? "neighborhoods.geojson" : "municipalities.geojson";
    fetch(ROOT + "data/south-florida/" + file).then((r) => r.json()).then((fc) => {
      const f = fc.features.find((x) => fl && hood ? x.properties.town === slug && x.properties.slug === hood : x.properties.slug === slug); if (!f) return;
      const b = f.properties.bbox;
      if (fl) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad(), duration: 0, maxZoom: 15 });
      else map.fitBounds([[b[0] - 0.05, b[1] - 0.06], [b[2] + 0.6, b[3] + 0.06]], { padding: pad(), duration: 0 });
    }).catch(() => {});
  }

  Promise.all([fetch(ROOT + "data/ocean/current.json", { cache: "no-cache" }), fetch(ROOT + "data/ocean/land.geojson?v=1")].map((p) => p.then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }))).then(([d, l]) => {
    D = d; land = l; U = bytes(d.u); V = bytes(d.v);
    LON1 = D.lon0 + (D.nlon - 1) * D.dlon; LAT1 = D.lat0 + (D.nlat - 1) * D.dlat; Y0 = merc(D.lat0); Y1 = merc(LAT1);
    const now = Date.now() / 1000;
    D.times.forEach((t, i) => { if (Math.abs(t - now) < Math.abs(D.times[nowFrame] - now)) nowFrame = i; });
    apply(); landMask(); frame = nowFrame; setField(); wire(); initMap(); setFrame(nowFrame);
    const upd = new Date(D.updated).toLocaleString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    const old = now - new Date(D.updated) / 1000 > 48 * 3600;
    if (old) { $("stale").hidden = false; $("stale").textContent = `The daily update is late. This forecast is from ${upd}.`; }
    $("upd").textContent = `Last updated ${upd}.`;
    $("disc-sven").innerHTML = `${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.`;
  }).catch((err) => { $("places").innerHTML = `<li><div class="tx">Could not load the map. Please try again in a few minutes.</div></li>`; console.error(err); });
})();
