// Weekend open-house map. Data: window.OH_DATA (JSON written by open-houses-scan.py).
(function () {
  const S = window.SVEN;
  const $ = (id) => document.getElementById(id);
  const SALE_PRICES = [0, 200000, 300000, 400000, 500000, 600000, 750000, 1000000, 1500000, 2000000, 3000000, 5000000];
  const RENT_PRICES = [0, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
  const HOURS = [];
  for (let h = 7; h <= 20; h++) HOURS.push(h * 60);

  const AREA0 = "fort-lauderdale"; // the map opens on Fort Lauderdale; "east-broward" is everything the scan keeps
  const state = { area: AREA0, day: "all", deal: "sale", from: 7 * 60, to: 20 * 60, pmin: 0, pmax: 0, type: new Set(), beds: 0, town: "", hood: "" };
  let all = [], shown = [], map, popup, data, byId = {};
  let setView = () => {}, isMobile = () => false;
  let picks = {}; // MLS id -> "go" | "sven"

  // ---------- formatting ----------
  const money = (n, rent) => {
    if (!n) return "Any";
    if (rent) return "$" + n.toLocaleString() + "/mo";
    return n >= 1e6 ? "$" + (n / 1e6).toFixed(n % 1e6 ? 2 : 0).replace(/0$/, "") + "M" : "$" + Math.round(n / 1000) + "K";
  };
  const fullPrice = (l) => "$" + l.price.toLocaleString() + (l.lease ? "/mo" : "");
  const clock = (m, ampm = true) => {
    const h = Math.floor(m / 60), mm = m % 60, h12 = ((h + 11) % 12) + 1;
    return h12 + (mm ? ":" + String(mm).padStart(2, "0") : "") + (ampm ? (h < 12 ? " AM" : " PM") : "");
  };
  const span = (s) => {
    const same = (s.start < 720) === (s.end < 720);
    return clock(s.start, !same) + "–" + clock(s.end);
  };
  const dayName = { sat: "Sat", sun: "Sun" };
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const title = (t) => String(t || "").toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\b(Ne|Nw|Se|Sw)\b/g, (m) => m.toUpperCase());
  const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const kind = (l) => {
    const t = (l.type || "").toLowerCase();
    if (t.includes("single family")) return "house";
    if (t.includes("condo") || t.includes("cooperative") || t.includes("apartment")) return "condo";
    if (t.includes("town")) return "town";
    return "other";
  };
  const days = (l) => [...new Set(l.sessions.map((s) => s.day))];
  const dayKey = (l) => { const d = days(l); return d.length > 1 ? "both" : d[0]; };

  function listingUrl(l) {
    if (!S.listingUrl) return S.withSource(S.mainSite, { utm_medium: "map", utm_campaign: "open-houses", mls: l.id });
    const u = S.listingUrl.replace("{id}", encodeURIComponent(l.id)).replace("{mls}", l.mls)
      .replace("{slug}", `${slug(`${l.address} ${l.city}`)}-FL-${l.zip}`);
    return S.withSource(u, { utm_medium: "map", utm_campaign: "open-houses" });
  }

  // ---------- filtering ----------
  function sessionsInView(l) {
    return l.sessions.filter((s) => (state.day === "all" || s.day === state.day) && s.end > state.from && s.start < state.to);
  }
  function matches(l) {
    if (state.deal === "sale" && l.lease) return false;
    if (state.deal === "rent" && !l.lease) return false;
    if (!sessionsInView(l).length) return false;
    if (state.deal !== "all") {
      if (state.pmin && l.price < state.pmin) return false;
      if (state.pmax && l.price > state.pmax) return false;
    }
    if (state.type.size && !state.type.has(kind(l))) return false;
    if (state.beds && (l.beds || 0) < state.beds) return false;
    if (state.town && l._town !== state.town) return false;
    if (state.hood && !l._hoods.includes(state.hood)) return false;
    if (!l._focus.includes(state.area)) return false;
    return true;
  }

  // ---------- URL state (shareable links; utm_* kept) ----------
  function readUrl() {
    const p = new URLSearchParams(location.search);
    if (focus[p.get("area")]) state.area = p.get("area");
    if (["all", "sat", "sun"].includes(p.get("day"))) state.day = p.get("day");
    if (["all", "sale", "rent"].includes(p.get("deal"))) state.deal = p.get("deal");
    if (p.get("from")) state.from = +p.get("from") * 60 || state.from;
    if (p.get("to")) state.to = +p.get("to") * 60 || state.to;
    state.pmin = +p.get("min") || 0; state.pmax = +p.get("max") || 0;
    (p.get("type") || "").split(",").filter(Boolean).forEach((t) => state.type.add(t));
    state.beds = +p.get("beds") || 0;
    state.town = slug(p.get("town") || p.get("city") || ""); // ?city= links from before the Town filter still work
    state.hood = slug(p.get("hood") || "");
  }
  function writeUrl() {
    const p = new URLSearchParams(location.search);
    const set = (k, v, dflt) => (v === dflt || v === "" ? p.delete(k) : p.set(k, v));
    set("area", state.area, AREA0); set("day", state.day, "all"); set("deal", state.deal, "sale");
    set("from", state.from / 60, 7); set("to", state.to / 60, 20);
    set("min", state.pmin, 0); set("max", state.pmax, 0);
    set("type", [...state.type].join(","), ""); set("beds", state.beds, 0);
    set("town", state.town, ""); set("hood", state.hood, ""); p.delete("city");
    const q = p.toString();
    history.replaceState(null, "", location.pathname + (q ? "?" + q : ""));
  }

  // ---------- controls ----------
  function fillPrice() {
    const rent = state.deal === "rent";
    const opts = rent ? RENT_PRICES : SALE_PRICES;
    $("priceBox").style.display = state.deal === "all" ? "none" : "";
    $("priceLabel").textContent = rent ? "Monthly rent" : "Price";
    $("pmin").innerHTML = opts.map((v) => `<option value="${v}">${v ? money(v, rent) : "No min"}</option>`).join("");
    $("pmax").innerHTML = opts.map((v) => `<option value="${v}">${v ? money(v, rent) : "No max"}</option>`).join("");
    if (!opts.includes(state.pmin)) state.pmin = 0;
    if (!opts.includes(state.pmax)) state.pmax = 0;
    $("pmin").value = state.pmin; $("pmax").value = state.pmax;
  }
  function syncControls() {
    document.querySelectorAll("[data-filter=area] button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === state.area));
    fillTowns();
    document.querySelectorAll("[data-filter=day] button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === state.day));
    document.querySelectorAll("[data-filter=deal] button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === state.deal));
    document.querySelectorAll("[data-filter=type] button").forEach((b) => b.setAttribute("aria-pressed", state.type.has(b.dataset.v)));
    $("from").value = state.from; $("to").value = state.to; $("beds").value = state.beds; $("town").value = state.town;
    fillHoods();
    fillPrice();
  }
  function wire() {
    $("from").innerHTML = HOURS.slice(0, -1).map((m) => `<option value="${m}">${clock(m)}</option>`).join("");
    $("to").innerHTML = HOURS.slice(1).map((m) => `<option value="${m}">${clock(m)}</option>`).join("");
    document.querySelectorAll(".seg").forEach((seg) => seg.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const f = seg.dataset.filter;
      if (f === "area" && state.area !== b.dataset.v) {
        state.area = b.dataset.v;
        if (state.town && !inFocus(state.town)) { state.town = ""; state.hood = ""; }
        return update(true);
      }
      state[f] = b.dataset.v; if (f === "deal") { state.pmin = state.pmax = 0; }
      update();
    }));
    document.querySelector("[data-filter=type]").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      state.type.has(b.dataset.v) ? state.type.delete(b.dataset.v) : state.type.add(b.dataset.v); update();
    });
    $("from").onchange = (e) => { state.from = +e.target.value; if (state.to <= state.from) state.to = state.from + 60; update(); };
    $("to").onchange = (e) => { state.to = +e.target.value; if (state.from >= state.to) state.from = state.to - 60; update(); };
    $("pmin").onchange = (e) => { state.pmin = +e.target.value; update(); };
    $("pmax").onchange = (e) => { state.pmax = +e.target.value; update(); };
    $("beds").onchange = (e) => { state.beds = +e.target.value; update(); };
    $("town").onchange = (e) => { state.town = e.target.value; state.hood = ""; if (state.town && !inFocus(state.town)) state.area = "east-broward"; update(true); };
    $("hood").onchange = (e) => { state.hood = e.target.value; update(true); };
    $("reset").onclick = () => {
      Object.assign(state, { area: AREA0, day: "all", deal: "sale", from: 420, to: 1200, pmin: 0, pmax: 0, beds: 0, town: "", hood: "" }); state.type.clear(); update(true);
    };
    const mobile = () => matchMedia("(max-width: 820px)").matches;
    setView = (v) => {
      document.body.classList.toggle("view-list", v === "list");
      document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
      if (v === "map" && map) setTimeout(() => map.resize(), 30);
    };
    isMobile = mobile;
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    $("m-filters").onclick = () => {
      const open = !document.body.classList.contains("filters-open");
      document.body.classList.toggle("filters-open", open);
      $("m-filters").setAttribute("aria-expanded", open);
      if (open) { setView("list"); $("scroll").scrollTop = 0; }
    };
    const src = { utm_medium: "map", utm_campaign: "open-houses" };
    S.wireHeader(src);
  }

  // ---------- render ----------
  function timesHtml(l) {
    return l.sessions.map((s) => `<span class="t ${s.day}">${dayName[s.day]} ${span(s)}</span>`).join("");
  }
  function facts(l) {
    return [l.beds != null && l.beds !== 0 ? l.beds + " bd" : null, l.baths ? l.baths + " ba" : null,
      l.sqft ? l.sqft.toLocaleString() + " sq ft" : null].filter(Boolean).join(" · ");
  }
  function renderList() {
    const ul = $("list");
    if (!shown.length) {
      const ar = areaNow(), none = ar && !all.some((l) => (ar.kind === "town" ? l._town === ar.slug : l._hoods.includes(ar.slug)));
      const wider = !ar && state.area !== "east-broward" ? all.filter((l) => matches(Object.assign({}, l, { _focus: ["east-broward"] }))).length : 0;
      ul.innerHTML = `<li class="empty">${none ? `No open houses in ${esc(ar.name)} this weekend.` : `No open houses in ${esc(focus[state.area].name)} match. ` + (wider ? "" : "Try widening the filters.")}${wider ? ` <button type="button" class="linkbtn" id="widen">See ${wider} in all of East Broward</button>` : ""}</li>`;
      if (wider) $("widen").onclick = () => { state.area = "east-broward"; update(true); };
      return;
    }
    const cta = `<li class="cta-row"><span>Want this list every week, or help picking which ones are worth your Saturday?</span><a href="${esc(S.withSource(S.contactUrl, { utm_medium: "map", utm_campaign: "open-houses", utm_content: "weekly-list" }))}">Ask Sven</a></li>`;
    ul.innerHTML = shown.map((l, i) => (i === 8 ? cta : "") + `
      <li class="card" data-i="${i}">
        <img loading="lazy" src="${esc(l.photo || "")}" alt="">
        <div><div class="price">${fullPrice(l)}</div>
          <div class="addr">${esc(title(l.address))}, ${esc(l.city)}</div>
          <div class="meta">${esc(facts(l))}${facts(l) ? " · " : ""}${esc(l.type || "")}</div>
          <div class="times">${timesHtml(l)}</div>${firmHtml(l)}${pickHtml(l)}</div>
      </li>`).join("") + (shown.length <= 8 ? cta : "");
  }
  // MLS attribution (BeachesMLS IDX rules 20.3.3 and 20.3.6; Miami broker attribution): listing firm + the contact the
  // listing broker supplies, at the same type size as the listing details, and the BeachesMLS logo on its listings.
  const ASSET = window.OH_ASSETS || "../../assets/";
  function firmHtml(l) {
    const c = l.firm_contact || "";
    const tel = /^[\d\s().+-]{10,}$/.test(c) ? `<a href="tel:${esc(c.replace(/[^\d+]/g, ""))}">${esc(c)}</a>` : /@/.test(c) ? `<a href="mailto:${esc(c)}">${esc(c)}</a>` : esc(c);
    const bm = String(l.mls) === "793" ? `<img class="bmls" src="${ASSET}img/beachesmls-mark.png" alt="BeachesMLS">` : "";
    return `<div class="firm">${bm}Listed by ${esc(l.brokerage || "the listing brokerage")}${c ? `<span class="fc">${tel}</span>` : ""}</div>`;
  }
  function pickHtml(l) {
    const p = picks[l.id];
    return `<div class="pick" data-id="${esc(l.id)}"><button type="button" data-p="go" aria-pressed="${p === "go"}">I'll go</button><button type="button" data-p="sven" aria-pressed="${p === "sven"}">Send Sven</button></div>`;
  }
  function popupHtml(l) {
    const st = l.status && l.status !== "Active" ? `<span class="status">${esc(l.status)}</span>` : "";
    return `<div class="pop"><img src="${esc(l.photo_large || l.photo || "")}" alt="">
      <div class="body"><div class="price">${fullPrice(l)}${st}</div>
      <div class="addr">${esc(title(l.address))}, ${esc(l.city)} ${esc(l.zip || "")}</div>
      <div class="meta">${esc(facts(l))}${facts(l) ? " · " : ""}${esc(l.type || "")}${l.year ? " · Built " + l.year : ""}</div>
      <div class="times">${timesHtml(l)}</div>${pickHtml(l)}
      <a class="go" href="${esc(listingUrl(l))}" target="_blank" rel="noopener">View details &amp; photos</a>
      ${firmHtml(l)}<div class="courtesy">MLS# ${esc(l.id)} · ${String(l.mls) === "793" ? "BeachesMLS" : "Miami REALTORS® MLS"}</div></div></div>`;
  }
  function geojson() {
    return { type: "FeatureCollection", features: shown.map((l, i) => ({
      type: "Feature", id: i, geometry: { type: "Point", coordinates: [l.lng, l.lat] },
      properties: { i, day: dayKey(l), pick: picks[l.id] || "" } })) };
  }
  function openPopup(i, fly) {
    const l = shown[i]; if (!l) return;
    document.querySelectorAll(".card.active").forEach((c) => c.classList.remove("active"));
    const card = document.querySelector(`.card[data-i="${i}"]`);
    if (card) { card.classList.add("active"); card.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    // Phones: the listing opens as a bottom sheet over the map (always fully on screen), and the map centres the pin
    // in the part of the map still visible above the sheet. Desktop: a normal map popup.
    const phone = window.matchMedia("(max-width:820px)").matches;
    if (popup) popup.remove();
    if (phone) {
      const sheet = $("sheet");
      sheet.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${popupHtml(l)}`;
      sheet.hidden = false; document.body.classList.add("pop-open");
      sheet.querySelector(".sheet-x").onclick = () => popup && popup.remove();
      popup = { remove() { sheet.hidden = true; sheet.innerHTML = ""; document.body.classList.remove("pop-open"); popup = null; } };
      const up = [0, -Math.round(Math.min(sheet.offsetHeight, map.getContainer().clientHeight * 0.75) / 2)];
      if (fly) map.flyTo({ center: [l.lng, l.lat], zoom: Math.max(map.getZoom(), 14), speed: 1.4, offset: up });
      else map.easeTo({ center: [l.lng, l.lat], offset: up, duration: 400 });
      return;
    }
    if (fly) map.flyTo({ center: [l.lng, l.lat], zoom: Math.max(map.getZoom(), 14), speed: 1.4 });
    popup = new maplibregl.Popup({ offset: 12, maxWidth: "290px" }).setLngLat([l.lng, l.lat]).setHTML(popupHtml(l)).addTo(map);
  }
  function fitTo(list) {
    const a = areaNow() || focus[state.area];
    if (a) return map.fitBounds([[a.bbox[0], a.bbox[1]], [a.bbox[2], a.bbox[3]]], { padding: isMobile() ? 24 : 50, maxZoom: 15, duration: 700 });
    if (!list.length) return;
    const b = new maplibregl.LngLatBounds();
    list.forEach((l) => b.extend([l.lng, l.lat]));
    map.fitBounds(b, { padding: isMobile() ? 30 : 50, maxZoom: 14, duration: 600 });
  }
  function update(refit) {
    shown = all.filter(matches).sort((a, b) => {
      const sa = sessionsInView(a)[0], sb = sessionsInView(b)[0];
      return (sa.day > sb.day) - (sa.day < sb.day) || sa.start - sb.start || a.price - b.price;
    });
    syncControls(); writeUrl();
    const inArea = all.filter((l) => l._focus.includes(state.area)).length;
    $("count").textContent = `${shown.length} of ${inArea} open houses in ${focus[state.area].name}`;
    $("m-count").textContent = `${shown.length} of ${inArea}`;
    renderList();
    if (popup) popup.remove();
    const src = map && map.getSource("oh");
    if (src) { src.setData(geojson()); showArea(); if (refit) fitTo(shown); }
  }

  // ---------- towns and neighborhoods (data/open-houses/areas.geojson, built by sven-homes/bin/build-open-house-areas.py) ----------
  // Listings are placed by where they are on the map (inside the official town line), not by the MLS mailing city.
  let areas = { town: {}, hood: {} }, areaGeo = {};
  const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const inPoly = (x, y, poly) => inRing(x, y, poly[0]) && !poly.slice(1).some((h) => inRing(x, y, h));
  const inGeom = (x, y, g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates).some((p) => inPoly(x, y, p));
  // The two focus areas (data/south-florida/focus-areas.geojson, built by sven-homes/bin/build-focus-areas.py).
  let focus = {}, focusGeo = {};
  const inFocus = (town) => (focus[state.area].towns.includes(town) || focus[state.area].parts.includes(town));
  function placeListings(fc, foc) {
    foc.features.forEach((f) => { focus[f.properties.id] = f.properties; focusGeo[f.properties.id] = f; });
    all.forEach((l) => { l._focus = foc.features.filter((f) => inGeom(l.lng, l.lat, f.geometry)).map((f) => f.properties.id); });
    all = all.filter((l) => l._focus.includes("east-broward")); // data files from before 2026-12-21 held all of Broward
    byId = {}; all.forEach((l) => (byId[l.id] = l));
    fc.features.forEach((f) => { const p = f.properties; areas[p.kind][p.slug] = p; areaGeo[p.kind + ":" + p.slug] = f; p.count = 0; });
    all.forEach((l) => {
      l._town = ""; l._hoods = [];
      for (const f of fc.features) {
        const p = f.properties, b = p.bbox;
        if (l.lng < b[0] || l.lng > b[2] || l.lat < b[1] || l.lat > b[3] || !inGeom(l.lng, l.lat, f.geometry)) continue;
        if (p.kind === "town") l._town = p.slug; else l._hoods.push(p.slug);
        p.count++;
      }
    });
  }
  const areaNow = () => (state.hood && areas.hood[state.hood]) || (state.town && areas.town[state.town]) || null;
  function fillTowns() {
    // Towns of the current area; a town that is only partly in it (the east end of Tamarac) only when it has open houses.
    const t = Object.values(areas.town).filter((p) => focus[state.area].towns.includes(p.slug) || (focus[state.area].parts.includes(p.slug) && p.count) || p.slug === state.town)
      .sort((a, b) => a.name.localeCompare(b.name));
    const key = state.area + t.map((p) => p.slug).join();
    if ($("town").dataset.key !== key) {
      $("town").innerHTML = `<option value="">All of ${esc(focus[state.area].name)}</option>` + t.map((p) => `<option value="${p.slug}">${esc(p.name)}${focus[state.area].parts.includes(p.slug) ? " (east end)" : ""} (${p.count})</option>`).join("");
      $("town").dataset.key = key;
    }
    $("town").value = state.town;
  }
  function fillHoods() {
    const h = Object.values(areas.hood).filter((p) => p.town === state.town).sort((a, b) => a.name.localeCompare(b.name));
    $("hoodBox").hidden = !h.length;
    if (!h.length) { state.hood = ""; return; }
    const key = state.town + h.length;
    if ($("hood").dataset.key !== key) {
      $("hood").innerHTML = `<option value="">All of ${esc(areas.town[state.town].name)}</option>` + h.map((p) => `<option value="${p.slug}">${esc(p.name)} (${p.count})</option>`).join("");
      $("hood").dataset.key = key;
    }
    $("hood").value = state.hood;
  }
  function showArea() {
    const src = map && map.getSource("area"); if (!src) return;
    const a = areaNow();
    const f = a ? areaGeo[a.kind + ":" + a.slug] : focusGeo[state.area];
    src.setData({ type: "FeatureCollection", features: f ? [{ ...f, properties: { focus: !a } }] : [] });
  }

  // ---------- map ----------
  function initMap() {
    const shot = new URLSearchParams(location.search).has("shot"); // tests: keep the canvas readable, expose the map
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, center: [-80.15, 26.15], zoom: 10.6, attributionControl: { compact: true },
      ...(shot ? { preserveDrawingBuffer: true } : {}) });
    if (shot) window.__map = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: false } }), "top-right");
    map.on("style.load", () => SVEN.applyMapTheme(map));
    SVEN.addOffice(map, { utm_medium: "map", utm_campaign: "open-houses" }, { labelZoom: 12 });
    const T = SVEN.mapTheme;
    map.on("load", () => {
      map.addSource("area", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "area-fill", type: "fill", source: "area", paint: { "fill-color": "#E5A663", "fill-opacity": ["case", ["get", "focus"], 0.03, 0.08] } });
      map.addLayer({ id: "area-line", type: "line", source: "area", paint: { "line-color": "#E5A663", "line-width": ["case", ["get", "focus"], 1.6, 2.5], "line-opacity": ["case", ["get", "focus"], 0.7, 1] } });
      showArea();
      map.addSource("oh", { type: "geojson", data: geojson(), cluster: true, clusterRadius: 38, clusterMaxZoom: 13 });
      map.addLayer({ id: "clusters", type: "circle", source: "oh", filter: ["has", "point_count"],
        paint: { "circle-color": T.cluster, "circle-opacity": 0.92, "circle-stroke-color": "rgba(233,216,190,0.35)", "circle-stroke-width": 5,
          "circle-radius": ["step", ["get", "point_count"], 15, 10, 19, 30, 24] } });
      map.addLayer({ id: "cluster-count", type: "symbol", source: "oh", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Noto Sans Bold"] },
        paint: { "text-color": T.clusterText } });
      map.addLayer({ id: "points", type: "circle", source: "oh", filter: ["!", ["has", "point_count"]],
        paint: { "circle-radius": ["match", ["get", "pick"], "", 8, 12],
          "circle-stroke-color": ["match", ["get", "pick"], "", T.pinStroke, "#FCFAF6"],
          "circle-stroke-width": ["match", ["get", "pick"], "", 2, 3],
          "circle-color": ["match", ["get", "day"], "sat", T.pinSat, "sun", T.pinSun, T.pinBoth] } });
      map.addLayer({ id: "pick-label", type: "symbol", source: "oh", filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "pick"], ""]],
        layout: { "text-field": ["match", ["get", "pick"], "sven", "S", "go", "Me", ""], "text-size": 10, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true },
        paint: { "text-color": T.clusterText, "text-halo-color": "#FCFAF6", "text-halo-width": 0.5 } });
      map.on("click", "clusters", async (e) => {
        const f = e.features[0];
        const z = await map.getSource("oh").getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: f.geometry.coordinates, zoom: z + 0.3 });
      });
      map.on("click", "points", (e) => openPopup(e.features[0].properties.i, false));
      for (const id of ["clusters", "points"]) {
        map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
      }
      fitTo(shown);
    });
    $("list").addEventListener("click", (e) => {
      if (e.target.closest(".pick")) return;
      const c = e.target.closest(".card"); if (!c) return;
      if (isMobile()) { setView("map"); setTimeout(() => openPopup(+c.dataset.i, true), 60); return; }
      openPopup(+c.dataset.i, true);
    });
  }

  // ---------- picks: "Go yourself, or send Sven" ----------
  const storeKey = () => "sven-oh-picks-" + data.saturday;
  function loadPicks() {
    try { picks = JSON.parse(localStorage.getItem(storeKey()) || "{}"); } catch (e) { picks = {}; }
    const fromUrl = new URLSearchParams(location.search).get("picks");
    if (fromUrl) fromUrl.split(",").forEach((x) => { const [id, p] = x.split("."); if (byId[id]) picks[id] = p === "s" ? "sven" : "go"; });
    for (const id in picks) if (!byId[id]) delete picks[id];
  }
  function savePicks() { try { localStorage.setItem(storeKey(), JSON.stringify(picks)); } catch (e) {} }
  const pickList = (kind) => Object.keys(picks).filter((id) => picks[id] === kind).map((id) => byId[id])
    .sort((a, b) => (a.sessions[0].day > b.sessions[0].day) - (a.sessions[0].day < b.sessions[0].day) || a.sessions[0].start - b.sessions[0].start);
  function refreshPicks() {
    savePicks();
    document.querySelectorAll(".pick").forEach((el) => el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", picks[el.dataset.id] === b.dataset.p)));
    const go = pickList("go").length, sv = pickList("sven").length;
    const bar = $("pickbar");
    bar.hidden = !(go + sv);
    document.body.classList.toggle("has-picks", !!(go + sv));
    if (map) setTimeout(() => map.resize(), 30);
    $("pickcount").textContent = [sv ? `${sv} for Sven to preview` : "", go ? `${go} I'll visit` : ""].filter(Boolean).join(" · ");
    const src = map && map.getSource("oh"); if (src) src.setData(geojson());
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".pick button"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const id = b.closest(".pick").dataset.id;
    picks[id] = picks[id] === b.dataset.p ? undefined : b.dataset.p;
    if (!picks[id]) delete picks[id];
    refreshPicks();
  }, true);

  const tsWidgets = {};
  function tsRender(el) {
    if (!S.leadEndpoint || !S.turnstileSiteKey || !window.turnstile) return;
    if (tsWidgets[el] !== undefined) { try { turnstile.reset(tsWidgets[el]); } catch (e) {} return; }
    tsWidgets[el] = turnstile.render("#" + el, { sitekey: S.turnstileSiteKey, size: "flexible", theme: "light" });
  }
  function tsToken(el) { try { return tsWidgets[el] !== undefined ? turnstile.getResponse(tsWidgets[el]) || "" : ""; } catch (e) { return ""; } }
  async function postLead(payload) {
    const r = await fetch(S.leadEndpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "HTTP " + r.status);
    return d;
  }
  function shareLink() {
    const u = new URL(location.href);
    u.search = ""; u.searchParams.set("picks", Object.keys(picks).map((id) => id + "." + (picks[id] === "sven" ? "s" : "g")).join(","));
    return u.toString();
  }
  const line = (l) => `${title(l.address)}, ${l.city} (MLS ${l.id}) ${l.sessions.map((s) => dayName[s.day] + " " + span(s)).join(", ")}`;
  function openForm() {
    const sv = pickList("sven"), go = pickList("go");
    const item = (l, kind) => `<li><span>${esc(title(l.address))}, ${esc(l.city)} · ${fullPrice(l)}<br><small>${l.sessions.map((s) => dayName[s.day] + " " + span(s)).join(" · ")}</small></span><button type="button" class="x" data-id="${esc(l.id)}" aria-label="Remove">×</button></li>`;
    $("f-sven").hidden = !sv.length; $("f-go").hidden = !go.length;
    $("f-sven-list").innerHTML = sv.map((l) => item(l, "sven")).join("");
    $("f-go-list").innerHTML = go.map((l) => item(l, "go")).join("");
    $("f-done").hidden = true; $("f-form").hidden = false;
    if (!sv.length && !go.length) { $("dlg").close(); return; }
    if (!$("dlg").open) $("dlg").showModal();
    tsRender("f-ts");
  }
  function message(f) {
    const sv = pickList("sven"), go = pickList("go");
    const out = [`Hi Sven, from your open-house map (${data.saturday} weekend).`];
    if (sv.length) out.push("", "Please preview for me:", ...sv.map((l) => "- " + line(l)), "Report back by: " + f.get("report"));
    if (go.length) out.push("", "I'll go myself:", ...go.map((l) => "- " + line(l)), "Meet me at one: " + (f.get("meet") ? "yes" : "no"));
    if (f.get("notes")) out.push("", "Notes: " + f.get("notes"));
    out.push("", `${f.get("name")} · ${f.get("phone")}${f.get("email") ? " · " + f.get("email") : ""}`, "Working with an agent: " + f.get("agent"), "", "List: " + shareLink());
    return out.join("\n");
  }
  function selfMessage(name) {
    const mine = [...pickList("go"), ...pickList("sven")].sort((a, b) => (a.sessions[0].day > b.sessions[0].day) - (a.sessions[0].day < b.sessions[0].day) || a.sessions[0].start - b.sessions[0].start);
    const out = [`Hi ${name}, here is your open-house list for the ${data.saturday} weekend.`, ""];
    mine.forEach((l) => out.push(`${title(l.address)}, ${l.city} · ${fullPrice(l)}`, "  " + l.sessions.map((s) => dayName[s.day] + " " + span(s)).join(", "), "  " + listingUrl(l), ""));
    out.push("Your list on the map: " + shareLink(), "", `Want me to preview any of these for you? Reply or text ${S.phone}.`, `${S.name}, ${S.title}`);
    return out.join("\n");
  }
  function openSelf() {
    const n = Object.keys(picks).length; if (!n) return;
    $("s-count").textContent = n === 1 ? "open house" : n + " open houses";
    $("s-form").hidden = false; $("s-done").hidden = true;
    $("dlg2").showModal();
    tsRender("s-ts");
  }
  function wireSelf() {
    $("pickbar-self").onclick = openSelf;
    $("dlg2-close").onclick = () => $("dlg2").close();
    $("s-sms-text").textContent = S.consentText;
    $("s-phone").addEventListener("input", (e) => { $("s-sms").hidden = e.target.value.replace(/\D/g, "").length < 10; });
    $("s-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const btn = $("s-submit"); btn.disabled = true;
      try {
        if (S.leadEndpoint) {
          await postLead({
            cf_token: tsToken("s-ts"), kind: "open-house-list-self", weekend: data.saturday, page: location.pathname,
            source: Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith("utm_"))),
            name: f.get("name"), email: f.get("email"), phone: f.get("phone"), sms: !!f.get("sms"), list: shareLink(),
            picks: Object.keys(picks).map((id) => ({ id, pick: picks[id], address: byId[id].address, city: byId[id].city, zip: byId[id].zip, sessions: byId[id].sessions })),
          });
          $("s-done-text").textContent = `Your list is on its way to ${f.get("email")}.`;
        } else {
          location.href = `mailto:${encodeURIComponent(f.get("email"))}?subject=${encodeURIComponent("My open-house list")}&body=${encodeURIComponent(selfMessage(f.get("name")))}`;
          $("s-done-text").textContent = "Your email app has the list ready. Press send to email it to yourself.";
        }
        $("s-form").hidden = true; $("s-done").hidden = false;
      } catch (err) {
        tsRender("s-ts");
        alert(err.message === "verification" ? "Please complete the quick check above the button, then send again." : "That didn't go through. Please try again, or text Sven at " + S.phone + ".");
      } finally { btn.disabled = false; }
    });
  }
  function wireForm() {
    $("pickbar-send").onclick = openForm;
    $("pickbar-clear").onclick = () => { picks = {}; refreshPicks(); };
    $("dlg-close").onclick = () => $("dlg").close();
    $("dlg").addEventListener("click", (e) => {
      const x = e.target.closest(".x"); if (!x) return;
      delete picks[x.dataset.id]; refreshPicks(); openForm();
    });
    $("f-agent").addEventListener("change", () => { $("agent-note").hidden = $("f-form").agent.value !== "yes"; });
    $("f-copy").onclick = async () => { try { await navigator.clipboard.writeText(shareLink()); $("f-copy").textContent = "Link copied"; } catch (e) { prompt("Copy this link", shareLink()); } };
    $("f-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const payload = {
        kind: "open-house-preview", weekend: data.saturday, page: location.pathname,
        source: Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith("utm_"))),
        name: f.get("name"), phone: f.get("phone"), email: f.get("email"), agent: f.get("agent"),
        report: f.get("report"), meet: !!f.get("meet"), notes: f.get("notes"), consent: !!f.get("consent"),
        sven: pickList("sven").map((l) => ({ id: l.id, address: l.address, city: l.city, zip: l.zip, sessions: l.sessions })),
        go: pickList("go").map((l) => ({ id: l.id, address: l.address, city: l.city, zip: l.zip, sessions: l.sessions })),
      };
      const btn = $("f-submit"); btn.disabled = true;
      try {
        if (S.leadEndpoint) {
          payload.cf_token = tsToken("f-ts");
          await postLead(payload);
          $("f-done-text").textContent = "Sent. Sven has your list and your notes.";
        } else {
          const body = encodeURIComponent(message(f));
          const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent);
          location.href = mobile ? `sms:${S.phoneE164}?&body=${body}`
            : `mailto:${S.email}?subject=${encodeURIComponent("Open-house list for " + data.saturday)}&body=${body}`;
          $("f-done-text").textContent = mobile ? "Your message to Sven is ready in Messages. Tap send to share your list." : "Your email to Sven is ready. Press send to share your list.";
        }
        $("f-form").hidden = true; $("f-done").hidden = false;
      } catch (err) {
        tsRender("f-ts");
        alert(err.message === "verification" ? "Please complete the quick check above the button, then send again." : "That didn't go through. Please try again, or text Sven at " + S.phone + ".");
      } finally { btn.disabled = false; }
    });
  }

  // ---------- boot ----------
  const AREAS = window.OH_AREAS || "../../data/open-houses/areas.geojson";
  const FOCUS = window.OH_FOCUS || "../../data/south-florida/focus-areas.geojson";
  Promise.all([fetch(window.OH_DATA, { cache: "no-cache" }).then((r) => r.json()),
    fetch(AREAS).then((r) => r.json()).catch(() => ({ features: [] })), fetch(FOCUS).then((r) => r.json())]).then(([d, areaFc, foc]) => {
    data = d; all = d.listings; all.forEach((l) => (byId[l.id] = l));
    const sat = new Date(d.saturday + "T12:00"), sun = new Date(d.sunday + "T12:00");
    const md = (x) => x.toLocaleDateString("en-US", { month: "long", day: "numeric" });
    placeListings(areaFc, foc);
    $("when").textContent = `Saturday ${md(sat)} & Sunday ${md(sun)} · ${all.length} open houses in East Broward`;
    readUrl();
    const east = focus["east-broward"];
    if (!areas.town[state.town] || !(east.towns.includes(state.town) || east.parts.includes(state.town))) state.town = "";
    if (state.town && !inFocus(state.town)) state.area = "east-broward";
    if (!areas.hood[state.hood] || areas.hood[state.hood].town !== state.town) state.hood = "";
    const upd = new Date(d.updated).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    $("disclaimer").innerHTML = `
      <p>Open-house times are set by listing agents and can change. Confirm before you go.</p>
      <p>IDX information is provided exclusively for consumers' personal, non-commercial use, may not be used for any purpose other than to identify prospective properties consumers may be interested in purchasing, and is deemed reliable but not guaranteed. Listing data comes from the Miami Association of REALTORS® MLS and from BeachesMLS, Inc., and was last updated ${esc(upd)}. Each listing names its listing brokerage.</p>
      <p class="bmls-note"><img src="${ASSET}img/beachesmls-logo.png" alt="BeachesMLS" height="14"> All listings featuring the BMLS logo are provided by BeachesMLS, Inc. This information is not verified for authenticity or accuracy and is not guaranteed. Copyright ©${new Date().getFullYear()} BeachesMLS, Inc.</p>
      <p>${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.</p>`;
    $("mapnote").textContent = `MLS data via IDX · Updated ${upd}`;
    $("f-consent-text").textContent = S.consentText;
    loadPicks(); wire(); wireForm(); wireSelf(); initMap(); update(false); refreshPicks();
  }).catch((err) => { $("count").textContent = "Could not load this weekend's open houses."; console.error(err); });
})();
