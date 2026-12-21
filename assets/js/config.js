// Site-wide settings for maps.sven.homes. Change values here, not in each page.
window.SVEN = {
  name: "Sven Koppány",
  title: "Realtor® · Miranda Executive Realty",
  license: "SL3608257",
  phone: "(954) 243-2410",
  phoneE164: "+19542432410",
  mainSite: "https://sven.mymxrealty.com/index.php",
  // Sven's Boldtrail site. The header mirrors its logos and menu so the maps feel like part of it.
  boldtrail: "https://sven.mymxrealty.com",
  contactUrl: "https://sven.mymxrealty.com/contact.php",
  // Listing detail page on Sven's Boldtrail agent site (leads register to Sven there).
  // Pattern from a real link: /property/793-B26077153-531-sw-11th-avenue-hallandale-beach-FL-33009
  // Tokens: {mls} = Boldtrail feed number (43 Miami, 793 Beaches), {id} = MLS number, {slug} = address-city-FL-zip.
  listingUrl: "https://sven.mymxrealty.com/property/{mls}-{id}-{slug}",
  email: "welcome@sven.homes",
  // Cloudflare Worker that creates the Boldtrail contact. Set to null to fall back to a pre-filled text (phone) or email (desktop).
  leadEndpoint: "https://leads.sven.homes", // Cloudflare Worker maps-leads (private repo sven-homes/workers/maps-leads)
  turnstileSiteKey: "0x4AAAAAAG2kJhPbO8V6x6Xr",
  // Approved by Sven on 2026-12-18.
  consentText: "By sending this, I agree that Sven Koppány of Miranda Executive Realty may contact me by call, text or email about these homes and related real estate services, including automated texts. Consent isn't a condition of any purchase. Message and data rates may apply. Reply STOP to opt out.",
  brokerage: "Miranda Executive Realty",
  brokerageAddress: "2598 E Sunrise Blvd, Fort Lauderdale, FL 33304",
  mapStyle: "https://tiles.openfreemap.org/styles/fiord",
};

// Testing only: localStorage.setItem("svenLeadEndpoint", "https://leads.sven.homes") switches this browser to the Worker.
try { const t = localStorage.getItem("svenLeadEndpoint"); if (t) window.SVEN.leadEndpoint = t; } catch (e) {}

// Keep utm_* tags from the arriving link on every outbound link, so Boldtrail sees the source.
window.SVEN.withSource = function (url, extra) {
  try {
    const u = new URL(url, location.href);
    const here = new URLSearchParams(location.search);
    for (const [k, v] of here) if (k.startsWith("utm_") && !u.searchParams.has(k)) u.searchParams.set(k, v);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", "maps");
    if (extra) for (const k in extra) u.searchParams.set(k, extra[k]);
    return u.toString();
  } catch (e) { return url; }
};

// Header links (<a data-bt="/path">) go to the same pages as the Boldtrail site menu, with the visitor's utm tags.
window.SVEN.wireHeader = function (extra) {
  document.querySelectorAll("a[data-bt]").forEach(function (a) { a.href = window.SVEN.withSource(window.SVEN.boldtrail + a.dataset.bt, extra); });
};

// ---------- Site navigation ----------
// Every map is listed here once; the header's "Maps" menu (and the phone "Menu") is built from it on every page.
// Every map on the site. The navbar menu lists them; town and neighborhood cards on the cities map (the hub) list
// the ones that cover that place under "Maps for this place". A map that accepts ?town=<slug>&hood=<slug> opens
// straight at the place. To add a map: one entry here.
//   covers: { counties: [...] } and/or { towns: [...] } (town slugs); omit for all of South Florida
//   place: the card line, with {name} for the town or neighborhood; hoods: true if it takes ?hood=
window.SVEN.maps = [
  { path: "south-florida/cities/", label: "South Florida cities & towns", note: "Towns and neighborhoods in Palm Beach, Broward, Miami-Dade", hub: true },
  { path: "south-florida/population/", label: "Life in SoFlo", note: "The People of South Florida",
    covers: { counties: ["palm-beach", "broward", "miami-dade"] }, place: "The People of {name}", hoods: true },
  // East Broward only since 2026-12-21: the towns of "east-broward" in data/south-florida/focus-areas.geojson.
  { path: "broward/open-houses/", label: "Fort Lauderdale open houses", note: "East Broward this weekend, updated every 6 hours",
    covers: { towns: ["boulevard-gardens", "dania-beach", "deerfield-beach", "fort-lauderdale", "franklin-park", "hallandale-beach", "hillsboro-beach", "hollywood", "lauderdale-by-the-sea", "lazy-lake", "lighthouse-point", "oakland-park", "pembroke-park", "pompano-beach", "roosevelt-gardens", "sea-ranch-lakes", "washington-park", "west-park", "wilton-manors"] },
    place: "Open houses in {name} this weekend", hoods: true },
  { path: "south-florida/planes-and-trains/", label: "Navigating SoFlo", note: "Planes and Trains: airports and rail",
    covers: { counties: ["palm-beach", "broward", "miami-dade"] }, place: "Trains and airports near {name}", hoods: true },
  // The towns on the water, from sven-homes/bin/build-ocean-coast.py.
  { path: "south-florida/ocean/current/", label: "The Ocean", note: "The Current: the Gulf Stream, updated daily",
    covers: { towns: ["aventura", "bal-harbour", "bay-harbor-islands", "boca-raton", "boynton-beach", "briny-breezes", "coral-gables", "cutler-bay", "dania-beach", "deerfield-beach", "delray-beach", "fort-lauderdale", "golden-beach", "gulf-stream", "hallandale-beach", "highland-beach", "hillsboro-beach", "hollywood", "hypoluxo", "indian-creek", "juno-beach", "jupiter", "jupiter-inlet-colony", "key-biscayne", "lake-park", "lake-worth-beach", "lantana", "lauderdale-by-the-sea", "lighthouse-point", "manalapan", "miami", "miami-beach", "miami-shores", "north-bay-village", "north-miami", "north-miami-beach", "north-palm-beach", "ocean-ridge", "palm-beach", "palm-beach-shores", "palmetto-bay", "pompano-beach", "riviera-beach", "sea-ranch-lakes", "south-palm-beach", "sunny-isles-beach", "surfside", "tequesta", "west-palm-beach"] }, place: "The ocean current off {name}" },
  { path: "south-florida/ocean/wrecks-and-reefs/", label: "The Ocean", note: "Wrecks and Reefs: shipwrecks and dive sites",
    covers: { towns: ["aventura", "bal-harbour", "bay-harbor-islands", "boca-raton", "boynton-beach", "briny-breezes", "coral-gables", "cutler-bay", "dania-beach", "deerfield-beach", "delray-beach", "fort-lauderdale", "golden-beach", "gulf-stream", "hallandale-beach", "highland-beach", "hillsboro-beach", "hollywood", "hypoluxo", "indian-creek", "juno-beach", "jupiter", "jupiter-inlet-colony", "key-biscayne", "lake-park", "lake-worth-beach", "lantana", "lauderdale-by-the-sea", "lighthouse-point", "manalapan", "miami", "miami-beach", "miami-shores", "north-bay-village", "north-miami", "north-miami-beach", "north-palm-beach", "ocean-ridge", "palm-beach", "palm-beach-shores", "palmetto-bay", "pompano-beach", "riviera-beach", "sea-ranch-lakes", "south-palm-beach", "sunny-isles-beach", "surfside", "tequesta", "west-palm-beach"] }, place: "Wrecks and reefs off {name}" },
];
// The maps that cover a place (a town slug and its county; hood slug optional), with links that open at it.
window.SVEN.mapsFor = function (town, county, hood) {
  return window.SVEN.maps.filter((m) => !m.hub && m.place && (!m.covers ||
    (m.covers.counties || []).includes(county) || (m.covers.towns || []).includes(town)))
    .map((m) => {
      const u = new URL(window.SVEN.root + m.path);
      u.searchParams.set("town", town);
      if (hood && m.hoods) u.searchParams.set("hood", hood);
      return { map: m, href: window.SVEN.keepUtm(u.href) };
    });
};
// Site root, from where this file is served (assets/js/config.js), so links work from any page depth.
window.SVEN.root = (function () {
  try { return new URL("../../", document.currentScript.src).href; } catch (e) { return location.origin + "/"; }
})();
// Internal links keep only the visitor's own utm tags (no utm_source=maps: they haven't left the maps yet).
window.SVEN.keepUtm = function (url) {
  const u = new URL(url, location.href);
  for (const [k, v] of new URLSearchParams(location.search)) if (k.startsWith("utm_")) u.searchParams.set(k, v);
  return u.toString();
};
window.SVEN.buildNav = function () {
  const nav = document.querySelector(".site-header nav");
  if (!nav || nav.querySelector(".navmenu")) return;
  const S = window.SVEN, esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const here = location.pathname.replace(/index\.html$/, "");
  const item = (path, label, note) => {
    const href = S.root + path, cur = new URL(href).pathname === here;
    return `<a href="${esc(S.keepUtm(href))}"${cur ? ' aria-current="page" class="cur"' : ""}><span class="nt">${esc(label)}</span>${note ? `<span class="ns">${esc(note)}</span>` : ""}</a>`;
  };
  // On phones the Boldtrail links (hidden in the bar) move into this menu.
  const bt = [...nav.querySelectorAll("a.hide-md")].map((a) => `<a class="only-sm" data-bt="${esc(a.dataset.bt)}" href="${esc(a.href)}"><span class="nt">${esc(a.textContent)}</span></a>`).join("");
  const box = document.createElement("div");
  box.className = "navmenu";
  box.innerHTML = `<button type="button" aria-expanded="false" aria-haspopup="true"><span class="w">Maps</span><span class="n">Menu</span><svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
    <div class="navpanel" hidden><div class="nh">Maps</div>${item("", "All maps")}${S.maps.map((m) => item(m.path, m.label, m.note)).join("")}${bt ? `<div class="nh only-sm">Sven's site</div>${bt}` : ""}</div>`;
  nav.insertBefore(box, nav.firstChild);
  const btn = box.querySelector("button"), panel = box.querySelector(".navpanel");
  const set = (open) => { panel.hidden = !open; btn.setAttribute("aria-expanded", open); };
  btn.addEventListener("click", (e) => { e.stopPropagation(); set(panel.hidden); });
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) set(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false); });
};
// config.js loads at the end of <body>, so the header is already there; pages call wireHeader() afterwards for utm tags.
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", window.SVEN.buildNav); else window.SVEN.buildNav();
