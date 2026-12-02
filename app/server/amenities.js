const db = require('./db');
const { haversineMeters } = require('./geo');
const nominatim = require('./nominatim');

// Each category is a Nominatim "special phrase" term, a search radius tuned to
// how sparse that amenity usually is (beaches/airports need a wider net than
// cafes), and the count radius used for the "N nearby" feature.
const AMENITY_CATEGORIES = [
  { key: 'school', term: 'school', label: 'Schools', searchRadiusDeg: 0.09, countRadiusM: 2000 },
  { key: 'beach', term: 'beach', label: 'Beach', searchRadiusDeg: 0.25, countRadiusM: 5000 },
  { key: 'hospital', term: 'hospital', label: 'Hospitals', searchRadiusDeg: 0.2, countRadiusM: 5000 },
  { key: 'pharmacy', term: 'pharmacy', label: 'Pharmacies', searchRadiusDeg: 0.07, countRadiusM: 1500 },
  { key: 'supermarket', term: 'supermarket', label: 'Supermarkets', searchRadiusDeg: 0.07, countRadiusM: 1500 },
  { key: 'restaurant', term: 'restaurant', label: 'Restaurants', searchRadiusDeg: 0.05, countRadiusM: 1000 },
  { key: 'cafe', term: 'cafe', label: 'Cafes', searchRadiusDeg: 0.05, countRadiusM: 1000 },
  { key: 'bank', term: 'bank', label: 'Banks', searchRadiusDeg: 0.07, countRadiusM: 2000 },
  { key: 'park', term: 'park', label: 'Parks', searchRadiusDeg: 0.07, countRadiusM: 2000 },
  { key: 'gym', term: 'gym', label: 'Gyms', searchRadiusDeg: 0.07, countRadiusM: 2000 },
  { key: 'bus_stop', term: 'bus stop', label: 'Bus stops', searchRadiusDeg: 0.03, countRadiusM: 800 },
  { key: 'police', term: 'police station', label: 'Police', searchRadiusDeg: 0.15, countRadiusM: 5000 },
  { key: 'airport', term: 'airport', label: 'Airport', searchRadiusDeg: 0.6, countRadiusM: 30000 },
  { key: 'marina', term: 'marina', label: 'Marina', searchRadiusDeg: 0.3, countRadiusM: 10000 },
];

const CACHE_MAX_AGE_DAYS = 30;
const GRID_DECIMALS = 2; // ~1.1km grid cells, so nearby properties share a cache entry

function cacheKeyFor(lat, lng) {
  return `${lat.toFixed(GRID_DECIMALS)},${lng.toFixed(GRID_DECIMALS)}`;
}

function readCache(key) {
  const row = db.prepare('SELECT * FROM amenity_cache WHERE cache_key = ?').get(key);
  if (!row) return null;
  const ageDays = (Date.now() - new Date(row.fetched_at.replace(' ', 'T') + 'Z').getTime()) / 86400000;
  if (ageDays > CACHE_MAX_AGE_DAYS) return null;
  return JSON.parse(row.features_json);
}

function writeCache(key, lat, lng, features) {
  db.prepare(
    `INSERT INTO amenity_cache (cache_key, lat, lng, features_json, fetched_at)
     VALUES (@key, @lat, @lng, @features, datetime('now'))
     ON CONFLICT(cache_key) DO UPDATE SET features_json = excluded.features_json, fetched_at = excluded.fetched_at`
  ).run({ key, lat, lng, features: JSON.stringify(features) });
}

// Looks up every category near (lat, lng), one Nominatim call each (rate
// limited inside nominatim.js), and reduces each to a distance + nearby count.
// Cached per ~1.1km grid cell so repeated/nearby lookups are instant.
async function computeAmenityFeatures(lat, lng) {
  const key = cacheKeyFor(lat, lng);
  const cached = readCache(key);
  if (cached) return cached;

  const features = {};
  const summary = [];
  let hadErrors = false;

  for (const cat of AMENITY_CATEGORIES) {
    let matches = [];
    try {
      matches = await nominatim.searchCategoryNear(cat.term, lat, lng, cat.searchRadiusDeg);
    } catch (err) {
      matches = []; // one category failing shouldn't sink the whole lookup
      hadErrors = true;
    }

    let nearestM = null;
    let count = 0;
    let nearestName = null;
    for (const m of matches) {
      const d = haversineMeters(lat, lng, m.lat, m.lng);
      if (nearestM == null || d < nearestM) {
        nearestM = d;
        nearestName = m.name;
      }
      if (d <= cat.countRadiusM) count += 1;
    }

    features[`${cat.key}_dist_m`] = nearestM;
    features[`${cat.key}_count_nearby`] = count;
    summary.push({
      key: cat.key,
      label: cat.label,
      nearestM: nearestM != null ? Math.round(nearestM) : null,
      nearestName,
      countNearby: count,
    });
  }

  const result = { features, summary, computed_at: new Date().toISOString() };
  // A result where every category failed (not just "found nothing") is almost
  // certainly a transient network/rate-limit hiccup — never cache that, or a
  // bad 30-day entry poisons every future lookup near this point.
  if (!hadErrors) writeCache(key, lat, lng, result);
  return result;
}

module.exports = { AMENITY_CATEGORIES, computeAmenityFeatures };
