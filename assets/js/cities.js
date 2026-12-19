// Broward cities and towns map (maps.sven.homes/broward/cities/).
// Data: data/broward/municipalities.geojson + labels.geojson, built by sven-homes/bin/build-broward-municipalities.py.
// Open-house counts come from data/open-houses/latest.json. ?town=<slug> selects a town on load.
(function () {
  const S = window.SVEN, $ = (id) => document.getElementById(id);
  const ROOT = "../../";
  const PALETTE = ["#4f8fd0", "#E5A663", "#3fb0a8", "#cf7f9a", "#93b98d", "#a091d3", "#E9D8BE"];
  const OTHER = { unincorporated: "#9baaba", tribal: "#c4a068", county: "#c4a068" };
  const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const src = { utm_medium: "map", utm_campaign: "broward-cities" };
  let map, places = [], bySlug = {}, ohCount = {}, popup = null, selected = null, meta = {};

  const colorOf = (p) => p.kind === "municipality" ? PALETTE[p.color % PALETTE.length] : OTHER[p.kind];
  const area = (p) => (p.sq_mi < 0.1 ? p.sq_mi.toFixed(2) : p.sq_mi.toFixed(1)) + " sq mi";

  function infoHtml(p) {
    const sw = `<span class="sw" style="background:${colorOf(p)}"></span>`;
    if (p.kind !== "municipality") {
      const note = p.kind === "unincorporated"
        ? "Land in Broward that isn't part of any city. The County provides its services."
        : p.kind === "tribal" ? "Seminole Tribe of Florida land, including the Hollywood Reservation." : "County-run land such as the airport and Port Everglades.";
      return `<div class="info"><div class="hd">${sw}<h2>${esc(p.name)}</h2></div><div class="sub">${esc(p.type)}</div><div class="bd">${note}</div></div>`;
    }
    const n = ohCount[p.slug] || 0;
    const borders = p.borders.length ? `<b>Borders:</b> ${p.borders.map((b) => `<a href="?town=${slug(b)}" data-town="${slug(b)}">${esc(b)}</a>`).join(", ")}` : "";
    const oh = `<a class="go" href="${esc(S.withSource(ROOT + "broward/open-houses/?city=" + p.slug, src))}">${n ? `${n} open house${n === 1 ? "" : "s"} this weekend →` : "Open-house map →"}</a>`;
    const ask = `<a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: p.slug }, src)))}">Ask Sven about ${esc(p.name)}</a>`;
    return `<div class="info"><div class="hd">${sw}<h2>${esc(p.name)}</h2></div><div class="sub">${esc(p.type)} · ${area(p)}</div><div class="bd">${borders}</div>${oh}${ask}</div>`;
  }

  function renderList(q) {
    q = slug(q);
    const m = places.filter((p) => p.kind === "municipality" && (!q || p.slug.includes(q)));
    const o = places.filter((p) => p.kind !== "municipality" && (!q || p.slug.includes(q)));
    const li = (p) => `<li data-town="${p.slug}" class="${selected === p.slug ? "active" : ""}"><span class="sw" style="background:${colorOf(p)}"></span>
      <span><div class="nm">${esc(p.name)}</div><div class="mt">${esc(p.kind === "municipality" ? p.type + " · " + area(p) : p.type)}</div></span>
      ${ohCount[p.slug] ? `<span class="oh">${ohCount[p.slug]} open</span>` : ""}</li>`;
    $("towns").innerHTML = m.map(li).join("") + (o.length ? `<li class="sep">Not part of a city</li>` + o.map(li).join("") : "")
      || `<li class="sep">No match</li>`;
  }

  function setView(v) {
    document.body.classList.toggle("view-list", v === "list");
    document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
    if (v === "map" && map) setTimeout(() => map.resize(), 0);
  }

  function closeInfo() {
    if (popup) popup.remove();
  }

  function select(s, fly) {
    const p = bySlug[s]; if (!p) return;
    selected = s;
    map.setFilter("sel-line", ["==", ["get", "slug"], s]);
    map.setPaintProperty("fill", "fill-opacity", ["case", ["==", ["get", "slug"], s], 0.75, ["match", ["get", "kind"], "municipality", 0.42, 0.2]]);
    document.querySelectorAll("#towns li").forEach((li) => li.classList.toggle("active", li.dataset.town === s));
    const u = new URL(location.href); u.searchParams.set("town", s); history.replaceState(null, "", u);
    const phone = window.matchMedia("(max-width:820px)").matches;
    if (popup) popup.remove();
    if (phone) {
      setView("map");
      const sheet = $("sheet");
      sheet.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${infoHtml(p)}`;
      sheet.hidden = false; document.body.classList.add("pop-open");
      sheet.querySelector(".sheet-x").onclick = closeInfo;
      popup = { remove() { sheet.hidden = true; sheet.innerHTML = ""; document.body.classList.remove("pop-open"); popup = null; } };
    } else {
      const lp = labelOf(p);
      popup = new maplibregl.Popup({ offset: 6, maxWidth: "300px" }).setLngLat(lp).setHTML(infoHtml(p)).addTo(map);
      popup.on("close", () => { popup = null; });
    }
    if (fly !== false) {
      const pad = phone ? { top: 30, left: 30, right: 30, bottom: Math.round($("map").clientHeight * 0.5) } : { top: 60, bottom: 60, left: 60, right: 340 };
      map.fitBounds([[p.bbox[0], p.bbox[1]], [p.bbox[2], p.bbox[3]]], { padding: pad, maxZoom: 14, duration: 700 });
    }
  }

  let labels = {};
  const labelOf = (p) => labels[p.slug] || [(p.bbox[0] + p.bbox[2]) / 2, (p.bbox[1] + p.bbox[3]) / 2];

  function wire() {
    S.wireHeader(src);
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    $("search").addEventListener("input", (e) => renderList(e.target.value));
    $("towns").addEventListener("click", (e) => { const li = e.target.closest("li[data-town]"); if (li) select(li.dataset.town); });
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-town]"); if (!a) return;
      e.preventDefault(); select(a.dataset.town);
    });
  }

  function initMap(geo, lab) {
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: [[-80.48, 25.95], [-80.06, 26.34]],
      fitBoundsOptions: { padding: 20 }, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    map.on("style.load", () => {
      S.applyMapTheme(map);
      for (const l of map.getStyle().layers) if (/^place_/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
      map.addSource("towns", { type: "geojson", data: geo, promoteId: "slug" });
      map.addSource("labels", { type: "geojson", data: lab });
      const colorExpr = ["match", ["get", "kind"], "unincorporated", OTHER.unincorporated, "tribal", OTHER.tribal, "county", OTHER.county,
        ["at", ["%", ["get", "color"], PALETTE.length], ["literal", PALETTE]]];
      map.addLayer({ id: "fill", type: "fill", source: "towns", paint: {
        "fill-color": colorExpr, "fill-opacity": ["match", ["get", "kind"], "municipality", 0.42, 0.2] } });
      map.addLayer({ id: "hover", type: "fill", source: "towns", paint: {
        "fill-color": colorExpr, "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.25, 0] } });
      map.addLayer({ id: "edge", type: "line", source: "towns", paint: {
        "line-color": ["match", ["get", "kind"], "municipality", "rgba(252,250,246,0.75)", "rgba(159,179,200,0.6)"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 13, 1.8],
        "line-dasharray": ["match", ["get", "kind"], "unincorporated", ["literal", [2, 2]], ["literal", [1, 0]]] } });
      map.addLayer({ id: "sel-line", type: "line", source: "towns", filter: ["==", ["get", "slug"], ""], paint: {
        "line-color": "#E5A663", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.5, 13, 4] } });
      map.addLayer({ id: "names", type: "symbol", source: "labels", layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-max-width": 7,
        "text-size": ["interpolate", ["linear"], ["zoom"], 9, ["interpolate", ["linear"], ["get", "sq_mi"], 0, 9, 10, 11, 35, 13],
          13, ["interpolate", ["linear"], ["get", "sq_mi"], 0, 13, 10, 16, 35, 19]],
        "text-letter-spacing": 0.02, "symbol-sort-key": ["-", 0, ["get", "sq_mi"]], "text-padding": 2 },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.6 } });

      let hovered = null;
      map.on("mousemove", "fill", (e) => {
        map.getCanvas().style.cursor = "pointer";
        const id = e.features[0].properties.slug;
        if (hovered !== id) { if (hovered) map.setFeatureState({ source: "towns", id: hovered }, { hover: false }); hovered = id; map.setFeatureState({ source: "towns", id }, { hover: true }); }
      });
      map.on("mouseleave", "fill", () => { map.getCanvas().style.cursor = ""; if (hovered) map.setFeatureState({ source: "towns", id: hovered }, { hover: false }); hovered = null; });
      map.on("click", "fill", (e) => select(e.features[0].properties.slug, false));

      const t = new URLSearchParams(location.search).get("town");
      if (t && bySlug[slug(t)]) select(slug(t));
    });
  }

  Promise.all([
    fetch(ROOT + "data/broward/municipalities.geojson").then((r) => r.json()),
    fetch(ROOT + "data/broward/labels.geojson").then((r) => r.json()),
    fetch(ROOT + "data/open-houses/latest.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => null),
  ]).then(([geo, lab, oh]) => {
    meta = geo.meta || {};
    // GeoJSON properties arrive as plain values; borders/bbox are arrays.
    places = geo.features.map((f) => f.properties);
    places.forEach((p) => { bySlug[p.slug] = p; });
    lab.features.forEach((f) => { labels[f.properties.slug] = f.geometry.coordinates; });
    if (oh) oh.listings.forEach((l) => { const k = slug(l.city); ohCount[k] = (ohCount[k] || 0) + 1; });
    const n = places.filter((p) => p.kind === "municipality").length;
    $("m-count").textContent = `${n} cities and towns`;
    const edited = meta.source_edited ? new Date(meta.source_edited + "T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "";
    $("disclaimer").innerHTML = `
      <p>City limits: Broward County Property Appraiser GIS${edited ? `, updated ${esc(edited)}` : ""}. Lines are approximate. For a specific address, check with the Property Appraiser or the city. Open-house counts are for this weekend and change through the week.</p>
      <p>${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.</p>`;
    renderList("");
    wire();
    initMap(geo, lab);
  }).catch((err) => { $("towns").innerHTML = `<li class="sep">Could not load the map data.</li>`; console.error(err); });
})();
