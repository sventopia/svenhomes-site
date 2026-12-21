// Life in SoFlo (maps.sven.homes/south-florida/population/).
// Default view, The People of South Florida: one ivory dot per 100 people.
// Flying out (?layer=flying-out): the same dots, colored by the drive to DJT, FLL and MIA.
// A walk to the beach (?layer=beach): the same dots, colored by the walk to a public ocean beach.
// The Dead (?layer=dead): the same dots, colored by the walk to a cemetery.
//   Orange shapes are the grounds. Lime green is 30 minutes. A longer walk is left off.
// Dots: data/south-florida/population-dots.geojson. Totals: population.json.
// Colors: flying.json, beach.json and cemetery-walk.json.
// Built by sven-homes/bin/build-south-florida-population.py, build-south-florida-flying.py,
// build-south-florida-beach.py and build-south-florida-cemetery-walk.py.
// ?county=<id> opens a county, ?town=<slug> a town, ?town=<slug>&hood=<slug> a neighborhood.
(function () {
  const S = window.SVEN, $ = (id) => document.getElementById(id);
  const ROOT = "../../";
  const ORDER = ["palm-beach", "broward", "miami-dade"];
  const SHORT = { "palm-beach": "Palm Beach", broward: "Broward", "miami-dade": "Miami-Dade" };
  const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (t) => String(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const num = (n) => (n || 0).toLocaleString("en-US");
  const src = { utm_medium: "map", utm_campaign: "south-florida-population" };
  const phone = () => window.matchMedia("(max-width:820px)").matches;
  const setUrl = (k, v) => { const u = new URL(location.href); v ? u.searchParams.set(k, v) : u.searchParams.delete(k); history.replaceState(null, "", u); };

  let map, popup = null, allBounds = null, refreshing = false;
  let places = [], bySlug = {}, counties = [], byCounty = {}, labels = {};
  let hoods = [], byHood = {}, hoodsByTown = {}, hoodLabels = {};
  let stats = null, flying = null, beach = null, cemetery = null;
  let hoodFeatures = [];
  let beachBins = null, cemeteryBins = null;
  let county = null, selected = null, hoodSel = null;
  const LAYERS = { "flying-out": 1, beach: 1, dead: 1 };
  const asked = new URLSearchParams(location.search).get("layer");
  let view = asked === "cemetery" || asked === "dead" ? "dead" : (LAYERS[asked] ? asked : "people");
  if (asked === "cemetery") setUrl("layer", "dead");

  const peopleOf = (group, key) => (stats && stats[group] && stats[group][key] && stats[group][key].pop) || 0;
  const driveRec = (group, key) => flying && flying[group] && flying[group][key];
  function driveRows(group, key) {
    const rec = driveRec(group, key);
    if (!rec) return null;
    return [["DJT", rec.djt], ["FLL", rec.fll], ["MIA", rec.mia]].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  }
  function drivePhrase(group, key) {
    const rows = driveRows(group, key);
    if (!rows) return "";
    return `A typical drive is about ${rows[0][1]} minutes to ${rows[0][0]}, ${rows[1][1]} to ${rows[1][0]} and ${rows[2][1]} to ${rows[2][0]}.`;
  }
  const walkRec = (group, key) => beach && beach[group] && beach[group][key];
  function walkPhrase(group, key) {
    const rec = walkRec(group, key);
    if (!rec || rec.min == null) return "";
    if (rec.min > 60) return "A typical walk to a public beach is over an hour.";
    const unit = rec.min === 1 ? "minute" : "minutes";
    return `A typical walk to a public beach is about ${rec.min} ${unit}.`;
  }
  function closestBit(group, key) {
    if (view === "flying-out") {
      const rows = driveRows(group, key);
      return rows ? ` · ${rows[0][0]} ${rows[0][1]} min` : "";
    }
    if (view === "beach") {
      const rec = walkRec(group, key);
      if (!rec || rec.min == null) return "";
      return rec.min > 60 ? " · over an hour" : ` · ${rec.min} min walk`;
    }
    if (view === "dead") {
      const rec = cemRec(group, key);
      if (!rec || rec.min == null) return "";
      return rec.min > 30 ? " · over 30 min" : ` · ${rec.min} min walk`;
    }
    return "";
  }
  const cemRec = (group, key) => cemetery && cemetery[group] && cemetery[group][key];
  function cemPhrase(group, key) {
    const rec = cemRec(group, key);
    if (!rec || rec.min == null) return "";
    if (rec.min > 30) return "A typical walk to a cemetery is over 30 minutes.";
    const unit = rec.min === 1 ? "minute" : "minutes";
    return `A typical walk to a cemetery is about ${rec.min} ${unit}.`;
  }
  function withLayer(group, key, text) {
    const phrase = view === "flying-out" ? drivePhrase(group, key) : view === "beach" ? walkPhrase(group, key) : view === "dead" ? cemPhrase(group, key) : "";
    return phrase ? text + " " + phrase : text;
  }
  const byPop = (group, keyOf) => (a, b) => (peopleOf(group, keyOf(b)) - peopleOf(group, keyOf(a))) || a.name.localeCompare(b.name);
  const isPlace = (p) => p.kind === "municipality" || p.kind === "community";
  const hasHoods = (t) => !!(hoodsByTown[t] && hoodsByTown[t].length);
  const area = (sq) => sq >= 1 ? sq.toFixed(1) + " sq mi" : sq.toFixed(2) + " sq mi";

  function words(n) {
    if (!n) return "no one";
    if (n === 1) return "1 person";
    return num(n) + " people";
  }

  function setView(v) {
    document.body.classList.toggle("view-list", v === "list");
    document.querySelectorAll("#m-view button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === v));
    if (v === "map" && map) setTimeout(() => map.resize(), 0);
  }

  function sep(t) { return `<li class="sep">${esc(t)}</li>`; }
  function placeLi(p) {
    const on = selected === p.slug && !hoodSel ? " active" : "";
    return `<li data-town="${esc(p.slug)}" class="${on.trim()}"><span class="sw"></span><span><div class="nm">${esc(p.name)}</div><div class="mt">${esc(p.type)}${county ? "" : " · " + esc(SHORT[p.county])}${closestBit("places", p.slug)}</div></span><span class="pop">${num(peopleOf("places", p.slug))}</span></li>`;
  }
  function hoodLi(h) {
    const on = hoodSel === h.id ? " active" : "";
    const n = peopleOf("hoods", h.id);
    return `<li data-hood="${esc(h.id)}" class="${on.trim()}"><span class="sw"></span><span><div class="nm">${esc(h.name)}</div><div class="mt">Neighborhood · ${esc(h.town_name)}${closestBit("hoods", h.id)}</div></span><span class="pop">${n ? num(n) : "—"}</span></li>`;
  }
  function countyLi(c) {
    const pop = peopleOf("counties", c.id);
    return `<li class="county" data-county="${esc(c.id)}"><span class="sw" style="background:transparent;border:2.5px solid #c9b48f"></span><span><div class="nm">${esc(c.name)}</div><div class="mt">${num(c.towns)} cities and towns${c.communities ? " · " + num(c.communities) + " communities" : ""}${closestBit("counties", c.id)}</div></span><span class="pop">${num(pop)}</span></li>`;
  }

  function renderPanel() {
    const q = norm($("search").value);
    const back = $("back");
    let html = "", title = "The People of South Florida", intro = "";
    if (q) {
      const hits = places.filter((p) => norm(p.name).includes(q)).sort(byPop("places", (p) => p.slug));
      const hh = hoods.filter((h) => norm(h.name).includes(q) || norm(h.town_name).includes(q)).sort(byPop("hoods", (h) => h.id));
      html = hits.map(placeLi).join("") + (hh.length ? sep("Neighborhoods") + hh.map(hoodLi).join("") : "");
      if (!html) html = sep("Nothing matches");
      title = "Search";
      intro = "Towns and neighborhoods in Palm Beach, Broward and Miami-Dade.";
      back.hidden = false; back.textContent = "‹ Clear search";
    } else if (selected && hasHoods(selected)) {
      const p = bySlug[selected];
      const list = hoodsByTown[selected].slice().sort(byPop("hoods", (h) => h.id));
      html = list.map(hoodLi).join("");
      title = p.name;
      const dash = list.some((h) => !peopleOf("hoods", h.id)) ? " A dash means no census block is centered in that area, so its people are counted with the neighborhood around it." : "";
      intro = view === "beach"
        ? `${words(peopleOf("places", p.slug))} in the 2020 Census. Neighborhoods below, largest first. The time on a row is that whole neighborhood. Click the map for the walk around a spot.`
        : view === "dead"
        ? `${words(peopleOf("places", p.slug))} in the 2020 Census. Neighborhoods below, largest first. The time on a row is that whole neighborhood. Click the map for the walk around a spot.`
        : withLayer("places", p.slug, `${words(peopleOf("places", p.slug))} in the 2020 Census. Neighborhoods below, largest first. A neighborhood drawn inside another is included in both.${dash}`);
      back.hidden = false; back.textContent = "‹ " + SHORT[p.county] + " County";
    } else if (county) {
      const list = places.filter((p) => p.county === county);
      const towns = list.filter((p) => p.kind === "municipality").sort(byPop("places", (p) => p.slug));
      const comm = list.filter((p) => p.kind === "community").sort(byPop("places", (p) => p.slug));
      const other = list.filter((p) => !isPlace(p)).sort(byPop("places", (p) => p.slug));
      html = towns.map(placeLi).join("")
        + (comm.length ? sep("Unincorporated communities") + comm.map(placeLi).join("") : "")
        + (other.length ? sep("The rest of the county") + other.map(placeLi).join("") : "");
      title = SHORT[county] + " County";
      intro = withLayer("counties", county, `${words(peopleOf("counties", county))} in the 2020 Census. Towns are listed largest first.`);
      back.hidden = false; back.textContent = "‹ South Florida";
    } else {
      html = ORDER.filter((id) => byCounty[id]).map((id) => countyLi(byCounty[id])).join("");
      title = view === "flying-out" ? "Flying out" : view === "beach" ? "A walk to the beach" : view === "dead" ? "The Dead" : "The People of South Florida";
      intro = view === "flying-out"
        ? "Each dot is 100 people, colored by the drive to DJT in West Palm Beach, FLL in Fort Lauderdale and MIA in Miami. Red is a shorter drive to DJT, yellow to FLL, blue to MIA. South of MIA the color continues to purple, and Florida City is purple. A color between the airports means those drives are about the same."
        : view === "beach"
        ? "Each dot is 100 people, colored by the walk to a public ocean beach. Bright orange is about 5 minutes or less. The color passes through yellow and reaches lime green at one hour. A longer walk is left off the map. Click the map for the walk around that spot."
        : view === "dead"
        ? "Each dot is 100 people, colored by the walk to the nearest cemetery in Palm Beach, Broward and Miami-Dade. The orange shapes are the grounds. Bright orange dots are about 5 minutes or less. Yellow is about 15 minutes. Lime green is 30 minutes. A longer walk is left off the map. Click the map for the walk around that spot."
        : (stats
          ? `${words(stats.pop)} across Palm Beach, Broward and Miami-Dade. Each dot is 100 of them. Pick a county, or search.`
          : "Each dot is 100 people from the 2020 Census.");
      back.hidden = true;
    }
    $("title").textContent = title;
    $("intro").textContent = intro;
    $("towns").innerHTML = html;
    const shown = county ? peopleOf("counties", county) : (stats && stats.pop);
    $("m-count").textContent = shown ? num(shown) + " people" : "2020 Census";
  }

  function ask(name, content) {
    const href = S.withSource(S.contactUrl, Object.assign({ utm_content: content }, src));
    return `<a class="ask" href="${esc(href)}">Ask Sven about ${esc(name)}</a>`;
  }
  function moreLinks(townSlug, hoodSlug, name) {
    const p = bySlug[townSlug];
    const bits = [];
    if (p.county === "broward") {
      const page = S.root + townSlug + "/" + (hoodSlug ? hoodSlug + "/" : "");
      bits.push(`<a class="oh" href="${esc(S.keepUtm(page))}">About ${esc(name)}</a>`);
    }
    const cities = new URL(S.root + "south-florida/cities/");
    cities.searchParams.set("town", townSlug);
    if (hoodSlug) cities.searchParams.set("hood", hoodSlug);
    bits.push(`<a class="oh" href="${esc(S.keepUtm(cities.href))}">${esc(name)} on the cities map</a>`);
    for (const m of S.mapsFor(townSlug, p.county, hoodSlug || "")) {
      if (m.map.path === "south-florida/population/") continue;
      bits.push(`<a class="oh" href="${esc(m.href)}">${esc(m.map.place.replace("{name}", name))}</a>`);
    }
    return `<div class="more"><div class="mh">Also</div>${bits.join("")}</div>`;
  }

  function townHtml(p) {
    const n = peopleOf("places", p.slug);
    const hl = (hoodsByTown[p.slug] || []).slice().sort(byPop("hoods", (h) => h.id));
    const hoodNum = (h) => peopleOf("hoods", h.id) ? num(peopleOf("hoods", h.id)) : "—";
    const hoodList = hl.length
      ? `<div class="bd hl"><b>${hl.length} neighborhoods</b>, largest first: ${hl.slice(0, 8).map((h) => `<a href="?town=${p.slug}&amp;hood=${h.slug}" data-hood="${h.id}">${esc(h.name)}</a> ${hoodNum(h)}`).join(", ")}${hl.length > 8 ? "…" : ""}</div>`
      : "";
    const drive = view === "flying-out" && drivePhrase("places", p.slug) ? `<div class="bd">${drivePhrase("places", p.slug)}</div>` : "";
    const walk = view === "beach" && walkPhrase("places", p.slug) ? `<div class="bd">${walkPhrase("places", p.slug)}</div>` : "";
    const cem = view === "dead" && cemPhrase("places", p.slug) ? `<div class="bd">${cemPhrase("places", p.slug)}</div>` : "";
    if (view === "beach" || view === "dead") {
      return `<div class="info"><h2>${esc(p.name)}</h2><div class="sub">${esc(p.type)} · ${esc(SHORT[p.county])} County</div>${walk}${cem}${moreLinks(p.slug, "", p.name)}${ask(p.name, p.slug)}</div>`;
    }
    return `<div class="info"><h2>${esc(p.name)}</h2><div class="sub">${esc(p.type)} · ${esc(SHORT[p.county])} County · ${area(p.sq_mi)}</div><div class="bd">The 2020 Census counted ${words(n)} here. Each census block is counted with the place that holds its center.</div>${drive}${hoodList}${moreLinks(p.slug, "", p.name)}${ask(p.name, p.slug)}</div>`;
  }
  function hoodHtml(h) {
    const n = peopleOf("hoods", h.id);
    const line = n
      ? `The 2020 Census counted ${words(n)} in the area drawn here. A block counts when its center falls inside, so a neighborhood drawn inside this one is included in both.`
      : "No census block is centered in this area, so the people on these streets are counted with the neighborhood around it.";
    const drive = view === "flying-out" && drivePhrase("hoods", h.id) ? `<div class="bd">${drivePhrase("hoods", h.id)}</div>` : "";
    const walk = view === "beach" && walkPhrase("hoods", h.id) ? `<div class="bd">${walkPhrase("hoods", h.id)}</div>` : "";
    const cem = view === "dead" && cemPhrase("hoods", h.id) ? `<div class="bd">${cemPhrase("hoods", h.id)}</div>` : "";
    if (view === "beach" || view === "dead") {
      return `<div class="info"><h2>${esc(h.name)}</h2><div class="sub">Neighborhood · ${esc(h.town_name)}</div>${walk}${cem}${moreLinks(h.town, h.slug, h.name)}${ask(h.name, h.id)}</div>`;
    }
    return `<div class="info"><h2>${esc(h.name)}</h2><div class="sub">Neighborhood · ${esc(h.town_name)} · ${area(h.sq_mi)}</div><div class="bd">${line}</div>${drive}${moreLinks(h.town, h.slug, h.name)}${ask(h.name, h.id)}</div>`;
  }

  const pad = () => phone()
    ? (view === "flying-out" ? { top: 28, right: 148, bottom: 72, left: 8 } : 24)
    : { top: 30, right: 30, left: 30, bottom: 70 };
  const cardPad = () => phone() ? { top: 24, left: 16, right: 16, bottom: Math.round($("map").clientHeight * 0.46) } : { top: 50, bottom: 50, left: 40, right: 320 };

  function restyle() {
    if (!map || !map.getLayer("fill")) return;
    const inC = ["==", ["get", "county"], county || ""];
    map.setPaintProperty("fill", "fill-opacity", county ? ["case", inC, 0.16, 0.05] : 0.1);
    map.setPaintProperty("edge", "line-opacity", county ? ["case", inC, 0.7, 0.2] : 0.35);
    map.setFilter("names", county ? ["==", ["get", "county"], county] : ["==", ["get", "county"], ""]);
    map.setFilter("county-names", ["!=", ["get", "id"], county || ""]);
    map.setFilter("sel-line", ["==", ["get", "slug"], selected || ""]);
    const showHoods = selected && hasHoods(selected);
    const hoodFilter = showHoods ? ["==", ["get", "town"], selected] : ["==", ["get", "town"], ""];
    for (const id of ["hood-fill", "hood-edge", "hood-names"]) map.setFilter(id, hoodFilter);
    map.setFilter("hood-sel", ["==", ["get", "id"], hoodSel || ""]);
  }

  // Beach clicks read the dots around the pointer. The town median stays on the
  // list. Hue math matches color_of() in build-south-florida-beach.py.
  const BEACH_CELL = 0.003;
  const BEACH_NEAR_M = 220;
  const BEACH_MISS_M = 450;
  function rgbHue(hex) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const maxc = Math.max(r, g, b), minc = Math.min(r, g, b), rangec = maxc - minc;
    if (minc === maxc) return 0;
    const rc = (maxc - r) / rangec, gc = (maxc - g) / rangec, bc = (maxc - b) / rangec;
    let h = r === maxc ? bc - gc : g === maxc ? 2 + rc - bc : 4 + gc - rc;
    h = (h / 6) % 1;
    if (h < 0) h += 1;
    return h * 360;
  }
  function minutesFromColor(hex) {
    if (hex === "#1b3f7a") return null;
    const hue = rgbHue(hex);
    if (hue <= 28.6) return 5;
    const along = hue <= 52
      ? 0.5 * (hue - 28) / (52 - 28)
      : 0.5 + 0.5 * (hue - 52) / (96 - 52);
    return 5 + along * 55;
  }
  function minutesFromCemetery(hex) {
    if (hex === "#1b3f7a") return null;
    const hue = rgbHue(hex);
    if (hue <= 28.6) return 5;
    if (hue <= 52) return 5 + 10 * (hue - 28) / (52 - 28);
    return 15 + 15 * (hue - 52) / (96 - 52);
  }
  function metersBetween(x1, y1, x2, y2) {
    const scale = Math.cos(((y1 + y2) / 2) * Math.PI / 180);
    return Math.hypot((x1 - x2) * scale, y1 - y2) * 111320;
  }
  function indexBeach(geo) {
    beachBins = new Map();
    for (const f of geo.features) {
      const x = f.geometry.coordinates[0], y = f.geometry.coordinates[1];
      const m = minutesFromColor(f.properties.c);
      if (m == null) continue;
      const key = Math.floor(x / BEACH_CELL) + "," + Math.floor(y / BEACH_CELL);
      const bin = beachBins.get(key);
      if (bin) bin.push({ x: x, y: y, m: m });
      else beachBins.set(key, [{ x: x, y: y, m: m }]);
    }
  }
  function minutesNear(x, y) {
    return minutesNearBins(beachBins, x, y);
  }
  function minutesNearBins(bins, x, y) {
    if (!bins) return null;
    const cx = Math.floor(x / BEACH_CELL), cy = Math.floor(y / BEACH_CELL);
    let best = null, bestD = Infinity;
    const pool = [];
    for (let ix = cx - 2; ix <= cx + 2; ix++) {
      for (let iy = cy - 2; iy <= cy + 2; iy++) {
        const bin = bins.get(ix + "," + iy);
        if (!bin) continue;
        for (const p of bin) {
          const d = metersBetween(x, y, p.x, p.y);
          if (d < bestD) { bestD = d; best = p; }
          if (d <= BEACH_MISS_M + BEACH_NEAR_M) pool.push(p);
        }
      }
    }
    if (!best || bestD > BEACH_MISS_M) return null;
    const cluster = pool.filter((p) => metersBetween(best.x, best.y, p.x, p.y) <= BEACH_NEAR_M);
    const vals = (cluster.length ? cluster : [best]).map((p) => p.m).sort((a, b) => a - b);
    const n = vals.length;
    const med = n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2;
    return Math.round(med);
  }
  function ringHas(ring, x, y) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const yi = ring[i][1], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < (ring[j][0] - ring[i][0]) * (y - yi) / (yj - yi) + ring[i][0]) inside = !inside;
    }
    return inside;
  }
  function geomHas(geom, x, y) {
    const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
    return polys.some((rings) => ringHas(rings[0], x, y) && !rings.slice(1).some((hole) => ringHas(hole, x, y)));
  }
  function hoodAt(x, y) {
    let best = null;
    for (const f of hoodFeatures) {
      const b = f.properties.bbox;
      if (!b || x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      if (!geomHas(f.geometry, x, y)) continue;
      if (!best || f.properties.sq_mi < best.sq_mi) best = f.properties;
    }
    return best;
  }
  function spotPhrase(min) {
    if (min == null || min > 60) return "Around this spot, a walk to a public beach is over an hour.";
    if (min <= 5) return "Around this spot, a walk to a public beach is about 5 minutes or less.";
    const unit = min === 1 ? "minute" : "minutes";
    return `Around this spot, a walk to a public beach is about ${min} ${unit}.`;
  }
  function cemSpotPhrase(min) {
    if (min == null || min > 30) return "Around this spot, a walk to a cemetery is over 30 minutes.";
    if (min <= 5) return "Around this spot, a walk to a cemetery is about 5 minutes or less.";
    const unit = min === 1 ? "minute" : "minutes";
    return `Around this spot, a walk to a cemetery is about ${Math.round(min)} ${unit}.`;
  }
  function spotHtml(title, sub, phrase, townSlug, hoodSlug, linkName, askId) {
    const links = townSlug ? moreLinks(townSlug, hoodSlug, linkName) + ask(linkName, askId) : "";
    return `<div class="info"><h2>${esc(title)}</h2><div class="sub">${esc(sub)}</div><div class="bd">${phrase}</div>${links}</div>`;
  }
  function placeSelection(countyId, townSlug, hoodId) {
    county = countyId;
    selected = townSlug;
    hoodSel = hoodId;
    setUrl("county", countyId);
    setUrl("town", townSlug);
    setUrl("hood", hoodId ? byHood[hoodId].slug : null);
    $("search").value = "";
    renderPanel();
    restyle();
  }
  function cemeteryClick(e) {
    const x = e.lngLat.lng, y = e.lngLat.lat;
    const hood = hoodAt(x, y);
    const town = featureAt(e.point, "fill");
    const p = town && bySlug[town.properties.slug];
    const phrase = cemSpotPhrase(minutesNearBins(cemeteryBins, x, y));
    if (hood) {
      placeSelection(hood.county, hood.town, hood.id);
      showCard(spotHtml(hood.name, "Neighborhood · " + hood.town_name, phrase, hood.town, hood.slug, hood.name, hood.id), [x, y]);
      return;
    }
    if (p) {
      placeSelection(p.county, p.slug, null);
      showCard(spotHtml(p.name, p.type + " · " + SHORT[p.county] + " County", phrase, p.slug, "", p.name, p.slug), [x, y]);
      return;
    }
    const c = featureAt(e.point, "county-hit");
    if (!c) return;
    const name = SHORT[c.properties.id] + " County";
    placeSelection(c.properties.id, null, null);
    showCard(spotHtml(name, "County", phrase, null), [x, y]);
  }
  function beachClick(e) {
    const x = e.lngLat.lng, y = e.lngLat.lat;
    const hood = hoodAt(x, y);
    const town = featureAt(e.point, "fill");
    const p = town && bySlug[town.properties.slug];
    const phrase = spotPhrase(minutesNear(x, y));
    if (hood) {
      placeSelection(hood.county, hood.town, hood.id);
      showCard(spotHtml(hood.name, "Neighborhood · " + hood.town_name, phrase, hood.town, hood.slug, hood.name, hood.id), [x, y]);
      return;
    }
    if (p) {
      placeSelection(p.county, p.slug, null);
      showCard(spotHtml(p.name, p.type + " · " + SHORT[p.county] + " County", phrase, p.slug, "", p.name, p.slug), [x, y]);
      return;
    }
    const c = featureAt(e.point, "county-hit");
    if (!c) return;
    const name = SHORT[c.properties.id] + " County";
    placeSelection(c.properties.id, null, null);
    showCard(spotHtml(name, "County", phrase, null), [x, y]);
  }

  function featureAt(point, layer, pred) {
    if (!map.getLayer(layer)) return null;
    return map.queryRenderedFeatures(point, { layers: [layer] }).find(pred || (() => true)) || null;
  }

  function showCard(html, at) {
    refreshing = true;
    if (popup) popup.remove();
    refreshing = false;
    if (phone()) {
      setView("map");
      const sheet = $("sheet");
      sheet.innerHTML = `<button type="button" class="sheet-x" aria-label="Close">×</button>${html}`;
      sheet.hidden = false; document.body.classList.add("pop-open");
      sheet.querySelector(".sheet-x").onclick = () => popup && popup.remove();
      popup = { remove() { sheet.hidden = true; sheet.innerHTML = ""; document.body.classList.remove("pop-open"); popup = null; if (!refreshing) clearSelection(); } };
    } else {
      popup = new maplibregl.Popup({ offset: 12, maxWidth: "300px", anchor: "left", closeOnClick: false }).setLngLat(at).setHTML(html).addTo(map);
      popup.on("close", () => { popup = null; if (!refreshing) clearSelection(); });
    }
  }
  function legendHtml() {
    const ramp = (beach && beach.ramp) || { fast: "#fb8926", mid: "#fbe44b", hour: "#79ed2c", over: "#1b3f7a" };
    if (view === "flying-out") {
      return '<span><i class="dot" style="background:#f55542;box-shadow:none"></i>DJT</span><span><i class="dot" style="background:#f6e864;box-shadow:none"></i>FLL</span><span><i class="dot" style="background:#3d84f5;box-shadow:none"></i>MIA</span><span><i class="dot" style="background:#bf3bf7;box-shadow:none"></i>South of MIA</span><span>A mix means a similar drive</span>';
    }
    if (view === "beach") {
      return `<span><i class="dot" style="background:${ramp.fast};box-shadow:none"></i>5 min</span><span><i class="dot" style="background:${ramp.mid};box-shadow:none"></i>30 min</span><span><i class="dot" style="background:${ramp.hour};box-shadow:none"></i>1 hour</span><span>Over an hour is not shown</span>`;
    }
    if (view === "dead") {
      const cem = (cemetery && cemetery.ramp) || { fast: "#fb8926", mid: "#fbe44b", limit: "#79ed2c" };
      return `<span><i style="background:${cem.fast}"></i>Grounds</span><span><i class="dot" style="background:${cem.fast};box-shadow:none"></i>5 min</span><span><i class="dot" style="background:${cem.mid};box-shadow:none"></i>15 min</span><span><i class="dot" style="background:${cem.limit};box-shadow:none"></i>30 min</span><span>Over 30 min is not shown</span>`;
    }
    return '<span><i class="dot"></i>100 people</span><span><i class="ln"></i>County line</span><span><i style="background:#5d93cc;opacity:.8"></i>City or town</span>';
  }
  function syncLayer() {
    document.querySelectorAll("#layers button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.layer === view));
    const note = $("fly-note");
    if (note) note.hidden = view !== "flying-out";
    const beachNote = $("beach-note");
    if (beachNote) beachNote.hidden = view !== "beach";
    const cemNote = $("cemetery-note");
    if (cemNote) cemNote.hidden = view !== "dead";
    const leg = $("legend");
    if (leg) leg.innerHTML = legendHtml();
    if (!map || !map.getLayer("dots")) return;
    const show = (id, on) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); };
    show("dots", view === "people");
    show("fly", view === "flying-out");
    show("beach", view === "beach");
    show("cemetery", view === "dead");
    show("cem-fill", view === "dead");
    show("cem-line", view === "dead");
    show("cem-name", view === "dead");
    show("cem-sea", view === "dead");
    for (const id of ["airport-dot", "airport-line", "airport-name"]) show(id, view === "flying-out");
  }
  function setLayer(id) {
    view = LAYERS[id] ? id : "people";
    setUrl("layer", view === "people" ? null : view);
    syncLayer();
    renderPanel();
    if (phone() && map && !selected) {
      if (county) fitCounty(county);
      else map.fitBounds(allBounds, { padding: pad(), duration: 450 });
    }
    if (hoodSel) showCard(hoodHtml(byHood[hoodSel]), pointOf(byHood[hoodSel].town, hoodSel));
    else if (selected) showCard(townHtml(bySlug[selected]), pointOf(selected));
  }
  function clearSelection() {
    if (!selected && !hoodSel) return;
    selected = null; hoodSel = null;
    setUrl("town", null); setUrl("hood", null);
    renderPanel(); restyle();
  }
  function pointOf(slug, hoodId) {
    if (hoodId && hoodLabels[hoodId]) return hoodLabels[hoodId];
    if (labels[slug]) return labels[slug];
    const p = bySlug[slug];
    return [(p.bbox[0] + p.bbox[2]) / 2, (p.bbox[1] + p.bbox[3]) / 2];
  }

  function enterCounty(id, fly) {
    if (!byCounty[id]) return;
    if (county !== id) {
      if (popup) popup.remove();
      county = id; selected = null; hoodSel = null;
      setUrl("county", id); setUrl("town", null); setUrl("hood", null);
      $("search").value = "";
      renderPanel(); restyle();
    }
    if (fly !== false) { setView("map"); fitCounty(id); }
  }
  function leaveCounty(fly) {
    if (popup) popup.remove();
    county = null; selected = null; hoodSel = null;
    setUrl("county", null); setUrl("town", null); setUrl("hood", null);
    $("search").value = "";
    renderPanel(); restyle();
    if (fly !== false) { setView("map"); map.fitBounds(allBounds, { padding: pad(), duration: 700 }); }
  }
  function fitCounty(id) {
    const b = byCounty[id].bbox;
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad(), duration: 700 });
  }
  function selectTown(s, fly) {
    const p = bySlug[s]; if (!p) return;
    if (popup) popup.remove();
    county = p.county; selected = s; hoodSel = null;
    setUrl("county", p.county); setUrl("town", s); setUrl("hood", null);
    $("search").value = "";
    renderPanel(); restyle();
    showCard(townHtml(p), pointOf(s));
    if (fly !== false) {
      const b = isPlace(p) ? p.bbox : byCounty[p.county].bbox;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: cardPad(), maxZoom: 14, duration: 700 });
    }
  }
  function selectHood(id, fly) {
    const h = byHood[id]; if (!h) return;
    if (popup) popup.remove();
    county = h.county; selected = h.town; hoodSel = id;
    setUrl("county", h.county); setUrl("town", h.town); setUrl("hood", h.slug);
    $("search").value = "";
    renderPanel(); restyle();
    showCard(hoodHtml(h), pointOf(h.town, id));
    if (fly !== false) map.fitBounds([[h.bbox[0], h.bbox[1]], [h.bbox[2], h.bbox[3]]], { padding: cardPad(), maxZoom: 16, duration: 700 });
  }

  function onMove() {
    if (!map || !map.getLayer("county-hit") || selected) return;
    const z = map.getZoom();
    const overZ = map.cameraForBounds(allBounds, { padding: pad() }).zoom;
    if (z >= overZ + 0.9) {
      const f = featureAt(map.project(map.getCenter()), "county-hit");
      if (f && f.properties.id !== county) enterCounty(f.properties.id, false);
    } else if (county) {
      const b = byCounty[county].bbox;
      const cz = map.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: pad() }).zoom;
      if (z < Math.min(cz, overZ + 0.9) - 0.6) leaveCounty(false);
    }
  }

  function centerOf(g) {
    const xs = [], ys = [];
    const walk = (c) => typeof c[0] === "number" ? (xs.push(c[0]), ys.push(c[1])) : c.forEach(walk);
    walk(g.coordinates);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  }

  // Full names, broken so the code stays on the last line. Label anchors sit
  // just east of the coast, and the text runs further out over the Atlantic.
  function airportLabel(a) {
    if (a.code === "DJT") return "President Donald J. Trump\nInternational Airport (DJT)";
    if (a.code === "FLL") return "Fort Lauderdale-Hollywood\nInternational Airport (FLL)";
    return a.name + "\nAirport (" + a.code + ")";
  }
  const AIRPORT_AT = {
    DJT: [-80.012, 26.689],
    FLL: [-80.082, 26.072],
    MIA: [-80.092, 25.794],
  };
  function airportGeo(list) {
    const marks = [], names = [], lines = [];
    for (const a of list || []) {
      const at = AIRPORT_AT[a.code] || [a.lng + 0.06, a.lat];
      marks.push({ type: "Feature", properties: { color: a.color }, geometry: { type: "Point", coordinates: [a.lng, a.lat] } });
      names.push({ type: "Feature", properties: { label: airportLabel(a) }, geometry: { type: "Point", coordinates: at } });
      lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: [[a.lng, a.lat], at] } });
    }
    return {
      marks: { type: "FeatureCollection", features: marks },
      names: { type: "FeatureCollection", features: names },
      lines: { type: "FeatureCollection", features: lines },
    };
  }

  function buildColors(dots, b64, label, skip) {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const coords = dots.features[0].geometry.coordinates;
    if (bin.length !== coords.length * 3) throw new Error(label + " colors do not match the dots");
    const hex = "0123456789abcdef";
    const features = [];
    for (let i = 0; i < coords.length; i++) {
      const o = i * 3;
      let c = "#";
      for (let k = 0; k < 3; k++) { const v = bin[o + k]; c += hex[v >> 4] + hex[v & 15]; }
      if (skip && c === skip) continue;
      features.push({ type: "Feature", properties: { c: c }, geometry: { type: "Point", coordinates: coords[i] } });
    }
    return { type: "FeatureCollection", features: features };
  }

  function indexCemetery(geo) {
    cemeteryBins = new Map();
    for (const f of geo.features) {
      const x = f.geometry.coordinates[0], y = f.geometry.coordinates[1];
      const m = minutesFromCemetery(f.properties.c);
      if (m == null) continue;
      const key = Math.floor(x / BEACH_CELL) + "," + Math.floor(y / BEACH_CELL);
      const bin = cemeteryBins.get(key);
      if (bin) bin.push({ x: x, y: y, m: m });
      else cemeteryBins.set(key, [{ x: x, y: y, m: m }]);
    }
  }

  function initMap(geo, lab, cty, hgeo, hlab, dots, flyGeo, beachGeo, cemGeo, grounds) {
    const xs = [], ys = [];
    const walk = (c) => typeof c[0] === "number" ? (xs.push(c[0]), ys.push(c[1])) : c.forEach(walk);
    cty.features.forEach((f) => walk(f.geometry.coordinates));
    allBounds = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
    const shot = /[?&]shot=1/.test(location.search);
    map = new maplibregl.Map({ container: "map", style: S.mapStyle, bounds: allBounds, fitBoundsOptions: { padding: pad() },
      attributionControl: { compact: true }, preserveDrawingBuffer: shot });
    if (shot) window.__map = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    S.addOffice(map, src, { labelZoom: 12 });
    map.on("style.load", () => {
      S.applyMapTheme(map);
      for (const l of map.getStyle().layers) if (/^place_/.test(l.id)) map.setLayoutProperty(l.id, "visibility", "none");
      map.addSource("towns", { type: "geojson", data: geo, promoteId: "slug" });
      map.addSource("labels", { type: "geojson", data: lab });
      map.addSource("counties", { type: "geojson", data: cty, promoteId: "id" });
      map.addSource("county-labels", { type: "geojson", data: { type: "FeatureCollection", features: cty.features.map((f) => ({
        type: "Feature", properties: { id: f.properties.id, name: SHORT[f.properties.id].toUpperCase() + "\nCOUNTY" },
        geometry: { type: "Point", coordinates: centerOf(f.geometry) } })) } });
      map.addSource("hoods", { type: "geojson", data: hgeo, promoteId: "id" });
      map.addSource("hood-labels", { type: "geojson", data: hlab });
      map.addSource("dots", { type: "geojson", data: dots });
      map.addSource("fly", { type: "geojson", data: flyGeo });
      map.addSource("beach", { type: "geojson", data: beachGeo });
      map.addSource("cemetery", { type: "geojson", data: cemGeo });
      map.addSource("cem-grounds", { type: "geojson", data: grounds });
      const airports = airportGeo(flying.airports);
      map.addSource("airports", { type: "geojson", data: airports.marks });
      map.addSource("airport-names", { type: "geojson", data: airports.names });
      map.addSource("airport-lines", { type: "geojson", data: airports.lines });

      map.addLayer({ id: "fill", type: "fill", source: "towns", paint: { "fill-color": "#5d93cc", "fill-opacity": 0.1 } });
      map.addLayer({ id: "county-hit", type: "fill", source: "counties", paint: { "fill-color": "#E9D8BE", "fill-opacity": 0 } });
      map.addLayer({ id: "hood-fill", type: "fill", source: "hoods", filter: ["==", ["get", "town"], ""], paint: {
        "fill-color": "#E9D8BE", "fill-opacity": 0.08 } });
      map.addLayer({ id: "edge", type: "line", source: "towns", filter: ["match", ["get", "kind"], ["unincorporated", "community"], false, true], paint: {
        "line-color": "#FCFAF6", "line-opacity": 0.35, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.4, 11, 1.1, 14, 1.8] } });
      map.addLayer({ id: "edge-comm", type: "line", source: "towns", filter: ["==", ["get", "kind"], "community"], paint: {
        "line-color": "#FCFAF6", "line-opacity": 0.4, "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 13, 1.3], "line-dasharray": [2, 1.5] } });
      const dotRadius = ["interpolate", ["linear"], ["zoom"], 6, 0.45, 8, 0.8, 10, 1.6, 12, 3.2, 14, 5.5, 16, 8];
      const dotOpacity = ["interpolate", ["linear"], ["zoom"], 6, 0.95, 10, 0.9, 14, 0.88];
      const showFly = view === "flying-out" ? "visible" : "none";
      const showBeach = view === "beach" ? "visible" : "none";
      const showCem = view === "dead" ? "visible" : "none";
      map.addLayer({ id: "dots", type: "circle", source: "dots", layout: { visibility: view === "people" ? "visible" : "none" }, paint: {
        "circle-radius": dotRadius, "circle-color": "#F7F1E6", "circle-opacity": dotOpacity } });
      map.addLayer({ id: "fly", type: "circle", source: "fly", layout: { visibility: showFly }, paint: {
        "circle-radius": dotRadius, "circle-color": ["get", "c"], "circle-opacity": dotOpacity } });
      map.addLayer({ id: "beach", type: "circle", source: "beach", layout: { visibility: showBeach }, paint: {
        "circle-radius": dotRadius, "circle-color": ["get", "c"], "circle-opacity": dotOpacity } });
      map.addLayer({ id: "cemetery", type: "circle", source: "cemetery", layout: { visibility: showCem }, paint: {
        "circle-radius": dotRadius, "circle-color": ["get", "c"], "circle-opacity": dotOpacity } });
      map.addLayer({ id: "cem-fill", type: "fill", source: "cem-grounds", layout: { visibility: showCem }, paint: {
        "fill-color": "#fb8926", "fill-opacity": 0.92 } });
      map.addLayer({ id: "cem-line", type: "line", source: "cem-grounds", layout: { visibility: showCem }, paint: {
        "line-color": "#FCFAF6", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 13, 1.8] } });
      map.addLayer({ id: "cem-name", type: "symbol", source: "cem-grounds", filter: ["all", ["!=", ["get", "name"], ""], ["!=", ["get", "underwater"], true]], minzoom: 12, layout: {
        visibility: showCem, "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"],
        "text-size": 12, "text-max-width": 12, "text-padding": 2 },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.4 } });
      map.addLayer({ id: "cem-sea", type: "symbol", source: "cem-grounds", filter: ["==", ["get", "underwater"], true], minzoom: 8, layout: {
        visibility: showCem, "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"],
        "text-size": 12, "text-max-width": 12, "text-offset": [0, 1.2] },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.4 } });
      map.addLayer({ id: "hood-edge", type: "line", source: "hoods", filter: ["==", ["get", "town"], ""], paint: {
        "line-color": "#E9D8BE", "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.6, 15, 1.4] } });
      map.addLayer({ id: "county-case", type: "line", source: "counties", paint: {
        "line-color": "#0a1f36", "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 7, 4, 11, 7] } });
      map.addLayer({ id: "county-line", type: "line", source: "counties", paint: {
        "line-color": "#E9D8BE", "line-width": ["interpolate", ["linear"], ["zoom"], 7, 2.6, 11, 3.6] } });
      map.addLayer({ id: "sel-line", type: "line", source: "towns", filter: ["==", ["get", "slug"], ""], paint: {
        "line-color": "#E5A663", "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.2, 13, 3.6] } });
      map.addLayer({ id: "hood-sel", type: "line", source: "hoods", filter: ["==", ["get", "id"], ""], paint: {
        "line-color": "#E5A663", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 2, 15, 3.2] } });
      map.addLayer({ id: "hood-names", type: "symbol", source: "hood-labels", filter: ["==", ["get", "town"], ""], minzoom: 12, layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-max-width": 8, "text-padding": 2 },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.4 } });
      map.addLayer({ id: "names", type: "symbol", source: "labels", filter: ["==", ["get", "county"], ""], minzoom: 9.2, layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 9, 11, 13, 16],
        "text-max-width": 8, "text-padding": 2, "symbol-sort-key": ["-", 0, ["get", "sq_mi"]] },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.5 } });
      map.addLayer({ id: "county-names", type: "symbol", source: "county-labels", layout: {
        "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 7, 13, 10, 20],
        "text-letter-spacing": 0.12, "text-line-height": 1.15, "text-allow-overlap": true },
        paint: { "text-color": "#E9D8BE", "text-halo-color": "#0a1f36", "text-halo-width": 2 } });
      map.addLayer({ id: "airport-line", type: "line", source: "airport-lines", layout: { visibility: showFly }, paint: {
        "line-color": "#FCFAF6", "line-width": 1.25, "line-opacity": 0.85 } });
      map.addLayer({ id: "airport-dot", type: "circle", source: "airports", layout: { visibility: showFly }, paint: {
        "circle-radius": 5.5, "circle-color": ["get", "color"], "circle-stroke-width": 2, "circle-stroke-color": "#FCFAF6" } });
      map.addLayer({ id: "airport-name", type: "symbol", source: "airport-names", layout: {
        visibility: showFly, "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 6, phone() ? 11 : 12, 9, 14, 12, 16],
        "text-anchor": "left", "text-offset": [0.35, 0], "text-max-width": phone() ? 11 : 16, "text-line-height": 1.15,
        "text-allow-overlap": true, "text-justify": "left" },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0a1f36", "text-halo-width": 1.6 } });

      map.on("click", (e) => {
        if (view === "beach") return beachClick(e);
        if (view === "dead") return cemeteryClick(e);
        const h = featureAt(e.point, "hood-fill");
        if (h) return selectHood(h.properties.id);
        const t = featureAt(e.point, "fill");
        if (t) return selectTown(t.properties.slug);
        const c = featureAt(e.point, "county-hit");
        if (c) enterCounty(c.properties.id);
      });
      map.on("mousemove", (e) => {
        const hit = featureAt(e.point, "hood-fill") || featureAt(e.point, "fill") || featureAt(e.point, "county-hit");
        map.getCanvas().style.cursor = hit ? "pointer" : "";
      });
      map.on("moveend", onMove);
      restyle();
      const qs = new URLSearchParams(location.search);
      const t = slug(qs.get("town")), hd = slug(qs.get("hood")), k = qs.get("county");
      const hoodId = t && hd && byHood[t + "--" + hd] ? t + "--" + hd : null;
      if (hoodId) selectHood(hoodId, true);
      else if (t && bySlug[t]) selectTown(t, true);
      else if (k && byCounty[k]) enterCounty(k, true);
      syncLayer();
      const at = (qs.get("at") || "").split(",").map(Number);
      if (view === "dead" && at.length === 2 && at.every((n) => !isNaN(n))) {
        const lngLat = { lng: at[0], lat: at[1] };
        cemeteryClick({ lngLat, point: map.project([lngLat.lng, lngLat.lat]) });
      }
    });
  }

  function wire() {
    S.wireHeader(src);
    $("m-view").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setView(b.dataset.v); });
    $("layers").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setLayer(b.dataset.layer); });
    $("search").addEventListener("input", renderPanel);
    $("back").addEventListener("click", (e) => {
      e.preventDefault();
      if ($("search").value) { $("search").value = ""; renderPanel(); return; }
      if (selected) {
        const stay = county;
        if (popup) popup.remove();
        else clearSelection();
        if (stay && !county) enterCounty(stay, false);
        return;
      }
      leaveCounty();
    });
    $("towns").addEventListener("click", (e) => {
      const c = e.target.closest("li[data-county]"); if (c) return enterCounty(c.dataset.county);
      const h = e.target.closest("li[data-hood]"); if (h) return selectHood(h.dataset.hood);
      const li = e.target.closest("li[data-town]"); if (li) selectTown(li.dataset.town);
    });
    document.addEventListener("click", (e) => {
      const h = e.target.closest("a[data-hood]");
      if (h) { e.preventDefault(); selectHood(h.dataset.hood); }
    });
  }

  const files = ["municipalities", "labels", "counties", "neighborhoods", "neighborhood-labels"].map((n) => ROOT + "data/south-florida/" + n + ".geojson");
  Promise.all(files.concat([ROOT + "data/south-florida/population.json", ROOT + "data/south-florida/population-dots.geojson", ROOT + "data/south-florida/flying.json", ROOT + "data/south-florida/beach.json?v=202612210200", ROOT + "data/south-florida/cemetery-walk.json?v=202612212700", ROOT + "data/south-florida/cemetery-walk-grounds.geojson?v=202612212700"]).map((u) => fetch(u).then((r) => {
    if (!r.ok) throw new Error(u);
    return r.json();
  }))).then(([geo, lab, cty, hgeo, hlab, pop, dots, fly, beachData, cemData, grounds]) => {
    stats = pop;
    flying = fly;
    beach = beachData;
    cemetery = cemData;
    places = geo.features.map((f) => f.properties);
    places.forEach((p) => { bySlug[p.slug] = p; });
    lab.features.forEach((f) => { labels[f.properties.slug] = f.geometry.coordinates; });
    counties = cty.features.map((f) => f.properties);
    counties.forEach((c) => { byCounty[c.id] = c; });
    hoodFeatures = hgeo.features;
    hoods = hgeo.features.map((f) => f.properties);
    hoods.forEach((h) => { byHood[h.id] = h; (hoodsByTown[h.town] = hoodsByTown[h.town] || []).push(h); });
    hlab.features.forEach((f) => { hoodLabels[f.properties.id] = f.geometry.coordinates; });
    const when = (d) => d ? ", updated " + new Date(d + "T12:00").toLocaleDateString("en-US", { month: "long", year: "numeric" }) : "";
    $("disclaimer").innerHTML = `<p>${esc(pop.note)}</p>
      <p>City and county lines: ${counties.map((c) => esc(c.source) + esc(when(c.edited))).join("; ")}. Neighborhood lines are each city's published map. A dot is not an address, and the map says nothing about who those people are.</p>
      <p id="fly-note" ${view === "flying-out" ? "" : "hidden"}>Drive times are a free-flow estimate to each airport's arrivals road, not live traffic. The color shows which drive is shorter. South of MIA it turns purple, and Florida City is the purple end. A dot is not a driveway.</p>
      <p id="beach-note" ${view === "beach" ? "" : "hidden"}>Walk times are a free-flow estimate on public streets and paths to the nearest public ocean beach, about 5 km/h, not live conditions. The walk uses the bridges. Bay and lake beaches are not included. A walk over an hour is left off the map. A dot is not a driveway.</p>
      <p id="cemetery-note" ${view === "dead" ? "" : "hidden"}>Walk times are a free-flow estimate on public streets and paths to the nearest cemetery in Palm Beach, Broward and Miami-Dade, about 5 km/h, not live conditions. The orange shapes are the grounds. Neptune Memorial Reef, off Key Biscayne, is drawn as a 16-acre circle at the operator's published GPS point. It is underwater, and the walk does not use it. A walk over 30 minutes is left off the map. A dot is not a driveway.</p>
      <p>${esc(S.name)}, ${esc(S.title)} · Lic. ${esc(S.license)} · ${esc(S.brokerage)}, ${esc(S.brokerageAddress)} · <a href="tel:${S.phoneE164}">${esc(S.phone)}</a> · Equal Housing Opportunity.</p>`;
    renderPanel();
    syncLayer();
    wire();
    const beachGeo = buildColors(dots, beachData.rgb, "A walk to the beach", (beachData.ramp && beachData.ramp.over) || "#1b3f7a");
    const cemGeo = buildColors(dots, cemData.rgb, "A walk to a cemetery", (cemData.ramp && cemData.ramp.over) || "#1b3f7a");
    indexBeach(beachGeo);
    indexCemetery(cemGeo);
    initMap(geo, lab, cty, hgeo, hlab, dots, buildColors(dots, fly.rgb, "Flying out"), beachGeo, cemGeo, grounds);
  }).catch((err) => { $("towns").innerHTML = `<li class="sep">Could not load the map data.</li>`; console.error(err); });
})();
