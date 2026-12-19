// Place pages: header links, and a small map of the place (geometry is in the page, #placegeo).
(function () {
  var S = window.SVEN;
  S.wireHeader({ utm_medium: "place-page" });
  var el = document.getElementById("placemap"), g = document.getElementById("placegeo");
  if (!el || !g) return;
  var data = JSON.parse(g.textContent);
  function load(cb) {
    var c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css"; document.head.appendChild(c);
    var s = document.createElement("script"); s.src = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"; s.onload = function () {
      var t = document.createElement("script"); t.src = S.root + "assets/js/map-theme.js"; t.onload = cb; document.head.appendChild(t);
    }; document.head.appendChild(s);
  }
  // Load the map when it scrolls into view.
  var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); load(draw); } }, { rootMargin: "200px" });
  io.observe(el);
  function draw() {
    var b = data.bbox, shot = /[?&]shot=1/.test(location.search);
    var map = new maplibregl.Map({ container: el, style: S.mapStyle, bounds: [[b[0], b[1]], [b[2], b[3]]], fitBoundsOptions: { padding: 30 },
      attributionControl: { compact: true }, scrollZoom: false, preserveDrawingBuffer: shot, cooperativeGestures: false });
    if (shot) window.__map = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    if (S.addOffice) S.addOffice(map, { utm_medium: "place-page" }, { labelZoom: 13 });
    map.on("style.load", function () {
      if (S.applyMapTheme) S.applyMapTheme(map);
      map.addSource("ctx", { type: "geojson", data: { type: "FeatureCollection", features: data.context } });
      map.addSource("focus", { type: "geojson", data: { type: "FeatureCollection", features: data.focus } });
      map.addLayer({ id: "ctx-fill", type: "fill", source: "ctx", paint: { "fill-color": "#4f8fd0", "fill-opacity": 0.22 } });
      map.addLayer({ id: "ctx-line", type: "line", source: "ctx", paint: { "line-color": "#FCFAF6", "line-opacity": 0.6, "line-width": 1.2 } });
      map.addLayer({ id: "focus-fill", type: "fill", source: "focus", paint: { "fill-color": "#E5A663", "fill-opacity": 0.14 } });
      map.addLayer({ id: "focus-line", type: "line", source: "focus", paint: { "line-color": "#E5A663", "line-width": 3 } });
      map.addLayer({ id: "ctx-names", type: "symbol", source: "ctx", layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-max-width": 8 },
        paint: { "text-color": "#FCFAF6", "text-halo-color": "#0d2a47", "text-halo-width": 1.5 } });
      map.on("mousemove", "ctx-fill", function () { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "ctx-fill", function () { map.getCanvas().style.cursor = ""; });
      map.on("click", "ctx-fill", function (e) { var u = e.features[0].properties.url; if (u) location.href = u; });
      map.on("click", "focus-fill", function (e) { var u = e.features[0].properties.url; if (u) location.href = u; });
    });
  }
})();
