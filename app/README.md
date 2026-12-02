# ValuScope — Cyprus property valuation

ValuScope estimates what a property is worth. Pick a location on the map,
enter the property's specs (type, size, bedrooms), and it returns an
**estimated price range** backed by:

- **Comparable listings** — other properties of the same type near that
  location.
- **Location amenities** — real distance to the nearest beach, school,
  hospital, supermarket, and a dozen other categories, pulled from
  OpenStreetMap.
- **A machine-learned model** (Random Forest, trained in pure JavaScript —
  no Python/native dependencies) that learns how location + amenities +
  property specs translate into price, and expresses uncertainty as a
  range rather than a single number.

It's an installable Progressive Web App — works on desktop and mobile
browsers, can be added to a phone's home screen, and caches its app shell
for offline use (the live valuation call itself needs a connection).

> ⚠️ **Current status: mostly placeholder data.** The model trains on
> ~400 **synthetic, clearly-labeled comparables** plus a small seed of
> **real Bazaraki listings** (9 so far) — see "Real comparables: Bazaraki"
> below for how to grow the real side. Every comparable is tagged by
> `source` (`synthetic` or `bazaraki`) in the database and in the UI.

## Getting started

```bash
npm install
npm run seed:synthetic    # populates ~400 synthetic comparable listings (placeholder)
npm run import:bazaraki   # imports real listings from data-sources/bazaraki/*.json
npm run train             # trains the price-range model from whatever is in `comparables`
npm start                 # http://localhost:3000
```

Requires Node.js 22.5+ (uses the built-in `node:sqlite`, no separate
database install). Re-run `npm run train` any time the `comparables` table
changes (new real data imported, etc.) to retrain.

## How it works

```
public/  (PWA frontend, vanilla JS, no build step)
  index.html, manifest.webmanifest, service-worker.js
  js/map.js     Leaflet map: pin picker + OSM/Esri-satellite layer toggle
  js/views.js   HTML templates: property form, results (range, amenities, comparables)
  js/app.js     two-view state machine (form -> results) + fetch wiring

server/
  db.js             node:sqlite schema: comparables, amenity_cache, geocode_cache, models
  nominatim.js      rate-limited client for nominatim.openstreetmap.org
  amenities.js      14 amenity categories -> nearest distance + count-nearby, cached per ~1.1km grid cell
  valuation.js      feature engineering + Random Forest train/predict (price range from the spread across trees)
  geo.js            haversine distance
  routes/valuate.js POST /api/valuate -> { estimate, comparables }

scripts/
  generate-synthetic-comparables.js   seeds placeholder comparable data (5 Cyprus towns)
  import-bazaraki.js                  imports real listings from data-sources/bazaraki/*.json
  train-model.js                      retrains and stores the active model in the `models` table

data-sources/
  bazaraki/*.json   real listings (price, size, bedrooms, bathrooms, GPS, source URL),
                     committed to git so they don't need re-fetching — see below
```

### Why Nominatim instead of the Overpass API

The original plan was to pull amenity data from the Overpass API. From
this environment, the main public Overpass instances (overpass-api.de,
kumi.systems, private.coffee, and Geofabrik's extract downloads) were all
unreachable — connections reset mid-handshake, consistent with the known
practice of those operators blocking cloud/datacenter IP ranges to protect
their infrastructure. **Nominatim** (OpenStreetMap's geocoder, also free,
no API key) turned out to support the same category lookups via its
"special phrase" matching (`q=school`, `q=beach`, `q=hospital`, ...) and is
reachable from here, so the amenities engine is built on that instead. If
you deploy this somewhere with working Overpass access, the categories in
`server/amenities.js` are straightforward to re-point at a real Overpass
query for more exhaustive coverage.

Nominatim's usage policy caps clients at ~1 request/second, which the
client in `server/nominatim.js` enforces globally. Every location's
amenity profile is cached (`amenity_cache`, ~1.1km grid, 30-day TTL) so
repeat lookups near the same area are instant; only genuinely new areas
pay the ~15-second cost of 14 sequential category lookups.

### The price range

A Random Forest doesn't give you quantiles out of the box, so the range is
built from the model's point estimate (the forest's averaged prediction)
widened by the spread across its individual trees' predictions for that
specific property — clamped to a sane multiple of the model's overall
test-set error, so an unstable location can't blow the range out to
something absurd.

## Real comparables: Bazaraki

The synthetic data exists so the full pipeline (amenities -> model -> UI)
could be built and tested end-to-end while real data sourcing got sorted
out. That's now partly done: `data-sources/bazaraki/sample-listings.json`
holds 9 real, fully-detailed listings (price, exact size, bedrooms,
bathrooms, property type, and GPS coordinates), fetched directly from
listing pages and imported via `npm run import:bazaraki`. Bazaraki's
`robots.txt` explicitly allows crawling (`Allow: /`, and even lists AI
crawlers like `ClaudeBot`/`anthropic-ai` by name) for everything except
admin/profile/API paths — real estate listing pages aren't restricted.

**To grow this beyond 9 listings**, add more objects in the same shape to
a `.json` file under `data-sources/bazaraki/` (an array of `{source_id,
title, property_type, price, currency, size_m2, plot_size_m2, bedrooms,
bathrooms, area_name, lat, lng, listing_url}`) and re-run `npm run
import:bazaraki` — it upserts by `source_id`, so re-importing is safe.
`lat`/`lng` can be omitted if you only have an area name; the importer
geocodes it via the same Nominatim client the amenities engine uses.
Each listing's GPS coordinates are visible in its page's embedded static
map image URL (`https://m.bazaraki.com/api/v2/geo/static/.../{lng}/{lat}/...`).

A few ways to get more listings, in increasing order of effort:

1. **A dedicated Apify actor** — `sian.agency/bazaraki-property-scraper`
   in the Apify Store returns exactly this shape of data (price, €/m²,
   areas, bedrooms, bathrooms, GPS) directly, no parsing needed. It isn't
   runnable through this session's Apify MCP connection (which only
   exposes a handful of generic actors as tools), so either: (a) run it
   yourself at apify.com and hand off the resulting dataset, or (b) if
   you've added your own Apify API token as a network secret for
   `api.apify.com`, call it directly via Apify's REST API
   (`POST /v2/acts/{actorId}/run-sync-get-dataset-items`) instead of
   through the MCP tool restriction. Its free tier caps runs at 25 rows
   each, so budget multiple runs (e.g. one per district × property
   category) to build up volume.
2. **The generic `website-content-crawler` Apify tool** — this is what
   produced the first 9 listings' detail pages. Note: with Apify's
   default **datacenter** proxy it gets a hard `403` from Bazaraki's bot
   protection; it needs `proxyConfiguration: { apifyProxyGroups:
   ["RESIDENTIAL"] }` to get through. A single-page `apify/web-fetch` call
   (no bulk crawl) works fine even on the default proxy — that's how the
   9 current listings were actually fetched, one page at a time.
3. **A direct scraper you run yourself**, no Apify involved — more
   exposed to anti-bot measures, but no third-party account needed.

Whichever path, re-run `npm run train` after importing more data, and
once real comparables comfortably outnumber synthetic ones for a given
area, drop the synthetic rows for it
(`DELETE FROM comparables WHERE source = 'synthetic' AND area_name LIKE '%...%'`).

## Known limitations

- Mostly placeholder comparables (see above) — with only 9 real listings
  so far, treat current estimates as illustrative, not real valuations.
- No authentication — this is a stateless, anonymous tool by design (no
  accounts needed to get a valuation).
- The model retrains from scratch via a manual script; there's no
  scheduled/automatic retraining job.
- Amenity lookups depend on Nominatim's public instance being reachable
  and within its fair-use limits — heavy concurrent traffic could get
  rate-limited.
