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
