// Site-wide settings for maps.sven.homes. Change values here, not in each page.
window.SVEN = {
  name: "Sven Koppány",
  title: "Realtor® · Miranda Executive Realty",
  license: "SL3608257",
  phone: "(954) 243-2410",
  phoneE164: "+19542432410",
  mainSite: "https://sven.homes",
  // Where "Get this list" and contact buttons go until the Boldtrail lead form (Cloudflare Worker) is live.
  contactUrl: "https://sven.homes",
  // Listing detail page on the Boldtrail site. Tokens: {id} = MLS number (e.g. A12120407),
  // {mls} = Boldtrail MLS feed number, {slug} = address-city-state-zip.
  // null = listings link to the main site search until the pattern is confirmed.
  listingUrl: null,
  brokerage: "Miranda Executive Realty",
  brokerageAddress: "2598 E Sunrise Blvd, Fort Lauderdale, FL 33304",
  mapStyle: "https://tiles.openfreemap.org/styles/positron",
};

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
