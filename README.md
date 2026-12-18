# svenhomes-site

Interactive maps for Sven Homes, served at **maps.sven.homes** with GitHub Pages.

The main site is [sven.homes](https://sven.homes) (Boldtrail). These pages are the visual layer: weekend open houses, town and neighborhood maps. Listing details, search and sign-up live on the main site.

## Layout

```
index.html                  list of current maps
assets/css, assets/js       shared styles and map code (brand, header/footer, IDX disclaimer)
assets/img                  logos and social preview images
data/open-houses/<date>.json  one weekend of open houses (Sat date), trimmed for display
data/places/<town>.geojson    town and neighborhood boundaries
broward/open-houses/        countywide weekend open-house map (always the latest weekend)
<town>/                     town map, e.g. fort-lauderdale/
<town>/<neighborhood>/      neighborhood map, e.g. fort-lauderdale/victoria-park/
```

## URL rules

Paths are permanent once published: other sites link to them. Lowercase, words joined by hyphens, no dates except in archive folders such as `broward/open-houses/2026-12-19/`.

## What is not here

This repository is public. Data collection scripts, API access and anything about contacts live elsewhere. Only finished, display-ready data is committed.

Listing information is provided by the MLS through the broker's IDX participation and is deemed reliable but not guaranteed.
