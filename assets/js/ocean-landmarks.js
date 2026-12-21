// The Ocean's underwater landmarks, shared by Wrecks and Reefs and the switch on The Current.
// Data: data/ocean/landmarks.geojson, from sven-homes/bin/build-ocean-landmarks.py.
(function () {
  const S = window.SVEN, LAYER = "landmarks";
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // Color and shape both tell the kinds apart. Glyphs are drawn in a 24 x 24 box.
  const KINDS = {
    wreck: { label: "Historic wrecks", one: "Historic wreck", color: "#E5A663", glyph: '<path d="M12 5v13M8.5 9h7M5.5 13c.6 3.4 3.3 5 6.5 5s5.9-1.6 6.5-5"/><circle cx="12" cy="5.2" r="1.3"/>' },
    ship: { label: "Ships sunk as reefs", one: "Ship sunk as a reef", color: "#FCFAF6", glyph: '<path d="M5 13.5h14l-2 4.5H7zM8 13V9.5h6V13M11 9.5V6"/>' },
    reef: { label: "Natural reefs", one: "Natural reef", color: "#7FDCC4", glyph: '<path d="M12 18.5V6M12 14l-4.5-3V7.5M12 12l4.5-2.5V6.5M8 18.5h8"/>' },
    art: { label: "Art and oddities", one: "Art and oddities", color: "#F2919B", glyph: '<path d="M12 5.5l1.9 4.3 4.6.500-3.5 3.1 1 4.6-4-2.4-4 2.4 1-4.6-3.5-3.1 4.6-.5z"/>' },
  };
  const svg = (k, size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.8" fill="${KINDS[k].color}" stroke="#0a1f36" stroke-width="1.8"/><g fill="none" stroke="#0a1f36" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${KINDS[k].glyph}</g></svg>`;
  const image = (k) => new Promise((ok, no) => { const i = new Image(72, 72); i.onload = () => ok(i); i.onerror = no; i.src = "data:image/svg+xml," + encodeURIComponent(svg(k, 72)); });
  const depth = (p) => p.d0 === p.d1 ? `${p.d0} feet` : `${p.d0} to ${p.d1} feet`;
  const shore = (p) => p.id === "phil-foster" ? "In the Intracoastal, a short swim from the beach" : p.shore < 0.2 ? `About ${Math.round(p.shore * 1760 / 50) * 50} yards off the beach` : p.shore < 0.95 ? `About ${p.shore.toFixed(1)} miles off the beach` : `About ${p.shore.toFixed(1).replace(".0", "")} mile${p.shore.toFixed(1) === "1.0" ? "" : "s"} off the beach`;
  S.landmarks = {
    LAYER, KINDS, svg, depth,
    load: () => fetch(S.root + "data/ocean/landmarks.geojson?v=1").then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }),
    // Adds the icons and names on top of the map. Resolves when they're in place.
    add: (map, fc, opts) => Promise.all(Object.keys(KINDS).map((k) => image(k).then((i) => { if (!map.hasImage("lm-" + k)) map.addImage("lm-" + k, i, { pixelRatio: 2.4 }); }))).then(() => {
      if (map.getSource(LAYER)) return;
      map.addSource(LAYER, { type: "geojson", data: fc });
      map.addLayer({ id: LAYER, type: "symbol", source: LAYER, layout: Object.assign({
        "icon-image": ["concat", "lm-", ["get", "kind"]], "icon-size": ["interpolate", ["linear"], ["zoom"], 7, 0.62, 10, 0.95, 13, 1.15], "icon-allow-overlap": true, "icon-ignore-placement": false,
        "text-field": ["step", ["zoom"], "", opts && opts.labelZoom || 8.8, ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": 13, "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 1.15, "text-justify": "auto", "text-optional": true, "text-max-width": 9,
      }, opts && opts.layout), paint: { "text-color": "#FCFAF6", "text-halo-color": "#0a1f36", "text-halo-width": 1.6 } });
      map.on("mouseenter", LAYER, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", LAYER, () => { map.getCanvas().style.cursor = ""; });
    }),
    // The nearest landmark to a tap, with a finger-sized margin.
    hit: (map, pt) => {
      if (!map.getLayer(LAYER) || map.getLayoutProperty(LAYER, "visibility") === "none") return null;
      const m = 14, f = map.queryRenderedFeatures([[pt.x - m, pt.y - m], [pt.x + m, pt.y + m]], { layers: [LAYER] });
      const d = (q) => { const o = map.project(q.geometry.coordinates); return Math.hypot(o.x - pt.x, o.y - pt.y); };
      return f.sort((a, b) => d(a) - d(b))[0] || null;
    },
    card: (p, src, link) => {
      const notes = [];
      if (p.preserve) notes.push("A state underwater archaeological preserve. Look, but don't take anything.");
      if (p.buoys) notes.push(`${p.buoys} mooring buoys, so boats don't have to anchor on the ${p.kind === "reef" ? "reef" : "site"}.`);
      if (p.approx) notes.push("This pin is approximate.");
      return `<div class="info"><h2>${esc(p.name)}</h2><div class="sub">${esc(p.what)} · off ${esc(p.near)}</div>
        <div class="bd"><p class="lm-f"><b>${depth(p)} deep</b> · ${esc(p.level)}<br>${esc(shore(p))}</p><p>${esc(p.text)}</p>${notes.length ? `<p class="lm-n">${notes.map(esc).join(" ")}</p>` : ""}<p class="lm-n">Source: <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.src)}</a></p></div>
        ${link ? `<a class="oh" href="${esc(S.keepUtm(S.root + "south-florida/ocean/wrecks-and-reefs/?site=" + p.id))}">See it on Wrecks and Reefs →</a>` : ""}
        <a class="ask" href="${esc(S.withSource(S.contactUrl, Object.assign({ utm_content: "landmark-" + p.id }, src)))}">Ask Sven about living by the water</a></div>`;
    },
  };
  const st = document.createElement("style");
  st.textContent = ".info .bd p{margin:0 0 .5rem}.info .lm-n{font-size:.82rem;color:var(--muted)}.info .lm-n a{color:var(--cobalt)}";
  document.head.appendChild(st);
})();
