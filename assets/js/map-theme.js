// Sven Homes dark map theme: recolors OpenFreeMap "fiord" into the brand's Atlantic palette.
// Use: map.on("style.load", () => SVEN.applyMapTheme(map));
window.SVEN = window.SVEN || {};
SVEN.mapTheme = {
  land: "#10304f", water: "#0a1f36", park: "#143a52", building: "#0c2740",
  roadMinor: "#1f4468", roadMajor: "#2a5582", roadCasing: "#0d2a47",
  highway: "rgba(229,166,99,0.45)", highwayCasing: "rgba(229,166,99,0.18)",
  label: "#E9D8BE", labelMuted: "#9fb3c8", waterLabel: "#5f86ad", halo: "#0d2a47",
  pinSat: "#6FB1EA", pinSun: "#E5A663", pinBoth: "#FCFAF6", pinStroke: "#0d2a47",
  cluster: "#E9D8BE", clusterText: "#17416A",
};
SVEN.applyMapTheme = function (map) {
  const T = SVEN.mapTheme;
  const set = (id, prop, val) => { try { map.setPaintProperty(id, prop, val); } catch (e) {} };
  for (const l of map.getStyle().layers) {
    const id = l.id;
    if (l.type === "background") set(id, "background-color", T.land);
    else if (l.type === "fill") {
      if (/water|ocean|lake/.test(id)) set(id, "fill-color", T.water);
      else if (/park|wood|grass|landcover/.test(id)) set(id, "fill-color", T.park);
      else if (/building/.test(id)) set(id, "fill-color", T.building);
      else if (/residential|landuse/.test(id)) { set(id, "fill-color", T.land); set(id, "fill-opacity", 1); }
      else if (/aeroway|pier|road_area/.test(id)) set(id, "fill-color", T.roadMinor);
    } else if (l.type === "line") {
      if (/waterway/.test(id)) set(id, "line-color", T.water);
      else if (/motorway.*(inner|subtle)/.test(id)) set(id, "line-color", T.highway);
      else if (/motorway.*casing/.test(id)) set(id, "line-color", T.highwayCasing);
      else if (/major.*casing/.test(id)) set(id, "line-color", T.roadCasing);
      else if (/major|trunk|primary/.test(id)) set(id, "line-color", T.roadMajor);
      else if (/minor|path|service|road|aeroway/.test(id)) set(id, "line-color", T.roadMinor);
      else if (/park_outline/.test(id)) set(id, "line-color", T.park);
      else if (/rail/.test(id)) set(id, "line-color", T.roadCasing);
      else if (/boundary/.test(id)) set(id, "line-color", "rgba(233,216,190,0.25)");
    } else if (l.type === "symbol") {
      const water = /water/.test(id), road = /highway|road/.test(id);
      set(id, "text-color", water ? T.waterLabel : road ? T.labelMuted : T.label);
      set(id, "text-halo-color", T.halo);
    }
  }
};
