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

> ⚠️ **Current status: placeholder data.** The model is trained on
> **synthetic, clearly-labeled comparable listings**, not real Bazaraki
> data yet — see "Wiring in real comparables" below. Every synthetic
> listing is tagged `source: 'synthetic'` in the database and in the UI.

## Getting started

```bash
npm install
npm run seed:synthetic   # populates ~400 synthetic comparable listings (placeholder)
npm run train            # trains the price-range model from whatever is in `comparables`
npm start                # http://localhost:3000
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
  train-model.js                      retrains and stores the active model in the `models` table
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

## Wiring in real comparables

The synthetic data exists purely so the full pipeline (amenities -> model
-> UI) could be built and tested end-to-end before a real data source was
settled on. To replace it with real Bazaraki listings:

1. Build an importer that inserts rows into `comparables` with
   `source = 'bazaraki'`, a stable `source_id` (for dedup), `price`,
   `size_m2`, `property_type`, and `lat`/`lng` (geocode the listing's area
   name with `server/nominatim.js`'s `geocode()` if Bazaraki doesn't give
   coordinates directly).
2. Delete the synthetic rows (`DELETE FROM comparables WHERE source =
   'synthetic'`) once you have enough real ones (treat ~100+ per region as
   a reasonable floor).
3. Re-run `npm run train`.

Getting the Bazaraki data itself needs one more decision: Bazaraki has no
public API, so it's either scraped directly or via a service like Apify.
Scraping is likely against their Terms of Service even though the listing
data itself is publicly visible — worth deciding how you want to handle
that risk before building the importer.

## Known limitations

- Placeholder comparables (see above) — treat all current estimates as
  illustrative, not real valuations.
- No authentication — this is a stateless, anonymous tool by design (no
  accounts needed to get a valuation).
- The model retrains from scratch via a manual script; there's no
  scheduled/automatic retraining job.
- Amenity lookups depend on Nominatim's public instance being reachable
  and within its fair-use limits — heavy concurrent traffic could get
  rate-limited.
