// Generates a placeholder comparables dataset (source='synthetic') so the
// valuation pipeline (amenities -> features -> ML model -> price range) can
// be built and tested end-to-end before real Bazaraki data is wired in.
//
// Amenity features for each synthetic listing are written directly into
// amenity_cache (bypassing live Nominatim calls) so this stays fast; real
// comparables later will go through server/amenities.js for real.
const db = require('../server/db');
const { AMENITY_CATEGORIES } = require('../server/amenities');

const TOWNS = [
  { name: 'Limassol', lat: 34.707, lng: 33.022, basePricePerM2: 2600, coastal: true },
  { name: 'Nicosia', lat: 35.185, lng: 33.382, basePricePerM2: 1900, coastal: false },
  { name: 'Larnaca', lat: 34.916, lng: 33.624, basePricePerM2: 2100, coastal: true },
  { name: 'Paphos', lat: 34.776, lng: 32.424, basePricePerM2: 2300, coastal: true },
  { name: 'Ayia Napa', lat: 34.988, lng: 34.0, basePricePerM2: 2900, coastal: true },
];

const PROPERTY_TYPES = ['apartment', 'house', 'house', 'apartment', 'land', 'commercial'];

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(42);
const randRange = (min, max) => min + rand() * (max - min);
const randInt = (min, max) => Math.floor(randRange(min, max + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

function gridKey(lat, lng) {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

function syntheticAmenities(distBeachM, jitterSeed) {
  // Deterministic-ish pseudo amenity profile: denser / closer amenities near
  // the (synthetic) town center, i.e. when distBeachM is small for coastal
  // towns we also assume a denser urban core nearby.
  const urbanFactor = Math.max(0, 1 - distBeachM / 8000) * 0.6 + jitterSeed * 0.4;
  const features = {};
  for (const cat of AMENITY_CATEGORIES) {
    if (cat.key === 'beach') {
      features.beach_dist_m = distBeachM;
      features.beach_count_nearby = distBeachM < 3000 ? 1 : 0;
      continue;
    }
    const sparsity = { airport: 12000, marina: 6000, police: 4000, hospital: 2500, beach: 1 }[cat.key] || 1200;
    const dist = Math.max(50, sparsity * (1.4 - urbanFactor) * randRange(0.5, 1.3));
    features[`${cat.key}_dist_m`] = Math.round(dist);
    features[`${cat.key}_count_nearby`] = Math.max(0, Math.round(urbanFactor * randRange(0, 6)));
  }
  return features;
}

function seedAmenityCache(lat, lng, features) {
  const key = gridKey(lat, lng);
  db.prepare(
    `INSERT INTO amenity_cache (cache_key, lat, lng, features_json, fetched_at)
     VALUES (@key, @lat, @lng, @features, datetime('now'))
     ON CONFLICT(cache_key) DO UPDATE SET features_json = excluded.features_json, fetched_at = excluded.fetched_at`
  ).run({ key, lat, lng, features: JSON.stringify({ features, summary: [], synthetic: true }) });
}

function run(perTown = 80) {
  const insert = db.prepare(`
    INSERT INTO comparables
      (source, source_id, title, property_type, price, size_m2, bedrooms, bathrooms, area_name, lat, lng, listing_url)
    VALUES (@source, @source_id, @title, @property_type, @price, @size_m2, @bedrooms, @bathrooms, @area_name, @lat, @lng, @listing_url)
    ON CONFLICT(source, source_id) DO NOTHING
  `);

  let count = 0;
  const insertMany = (rows) => {
    db.exec('BEGIN');
    try {
      for (const row of rows) insert.run(row);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  };

  const rows = [];
  for (const town of TOWNS) {
    for (let i = 0; i < perTown; i++) {
      const latJitter = randRange(-0.05, 0.05);
      const lngJitter = randRange(-0.05, 0.05);
      const lat = town.lat + latJitter;
      const lng = town.lng + lngJitter;

      const type = pick(PROPERTY_TYPES);
      const isLand = type === 'land';
      const size = isLand ? randRange(300, 2000) : randRange(55, 260);
      const bedrooms = isLand || type === 'commercial' ? null : randInt(1, 5);
      const bathrooms = isLand || type === 'commercial' ? null : randInt(1, Math.max(1, Math.round(bedrooms * 0.75)));

      // Distance-to-beach drives a chunk of the synthetic price signal so the
      // model has something real to learn; inland towns just get a large value.
      const jitterMag = Math.sqrt(latJitter ** 2 + lngJitter ** 2);
      const distBeachM = town.coastal ? Math.round(jitterMag * 111000 + randRange(100, 1500)) : 60000 + randRange(0, 20000);
      const urbanFactor = Math.max(0, 1 - jitterMag / 0.07);

      const amenityFeatures = syntheticAmenities(distBeachM, urbanFactor);
      seedAmenityCache(lat, lng, amenityFeatures);

      const beachBonus = town.coastal ? Math.max(0.65, 1.5 - distBeachM / 6000) : 1;
      const typeFactor = { apartment: 1, house: 1.08, land: 0.4, commercial: 1.15 }[type];
      const bedroomBonus = bedrooms ? 1 + (bedrooms - 2) * 0.03 : 1;
      const noise = randRange(0.88, 1.12);

      const pricePerM2 = town.basePricePerM2 * beachBonus * typeFactor * bedroomBonus * noise;
      const price = Math.round((pricePerM2 * size) / 1000) * 1000;

      rows.push({
        source: 'synthetic',
        source_id: `${town.name}-${i}`,
        title: `${type[0].toUpperCase()}${type.slice(1)} in ${town.name}`,
        property_type: type,
        price,
        size_m2: Math.round(size),
        bedrooms,
        bathrooms,
        area_name: town.name,
        lat,
        lng,
        listing_url: null,
      });
      count++;
    }
  }
  insertMany(rows);
  return count;
}

if (require.main === module) {
  const n = run(80);
  console.log(`Seeded ${n} synthetic comparables (source='synthetic') across ${TOWNS.length} towns.`);
}

module.exports = { run };
