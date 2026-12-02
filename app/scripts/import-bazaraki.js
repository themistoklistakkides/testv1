// Imports real Bazaraki listings into the comparables table.
//
// Reads every *.json file in data-sources/bazaraki/ (each an array of
// records with the shape saved by our fetches — see sample-listings.json).
// Records that already carry lat/lng (parsed from the listing's embedded
// static-map image URL) are used as-is; records with only an area_name are
// geocoded via Nominatim, the same free/rate-limited path the amenities
// engine uses, so bulk re-imports stay polite to the public instance.
const fs = require('node:fs');
const path = require('node:path');
const db = require('../server/db');
const nominatim = require('../server/nominatim');

const DATA_DIR = path.join(__dirname, '..', 'data-sources', 'bazaraki');

async function resolveLocation(record) {
  if (record.lat != null && record.lng != null) {
    return { lat: record.lat, lng: record.lng };
  }
  const query = `${record.area_name}, Cyprus`;
  const cached = db.prepare('SELECT * FROM geocode_cache WHERE query = ?').get(query);
  if (cached && cached.lat != null) return { lat: cached.lat, lng: cached.lng };

  const result = await nominatim.geocode(query);
  db.prepare(
    `INSERT INTO geocode_cache (query, lat, lng, display_name) VALUES (@query, @lat, @lng, @display_name)
     ON CONFLICT(query) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, display_name = excluded.display_name`
  ).run({ query, lat: result?.lat ?? null, lng: result?.lng ?? null, display_name: result?.display_name ?? null });

  return result ? { lat: result.lat, lng: result.lng } : null;
}

async function importFile(filePath) {
  const records = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const insert = db.prepare(`
    INSERT INTO comparables
      (source, source_id, title, property_type, price, size_m2, bedrooms, bathrooms, area_name, lat, lng, listing_url)
    VALUES ('bazaraki', @source_id, @title, @property_type, @price, @size_m2, @bedrooms, @bathrooms, @area_name, @lat, @lng, @listing_url)
    ON CONFLICT(source, source_id) DO UPDATE SET
      title = excluded.title, property_type = excluded.property_type, price = excluded.price,
      size_m2 = excluded.size_m2, bedrooms = excluded.bedrooms, bathrooms = excluded.bathrooms,
      area_name = excluded.area_name, lat = excluded.lat, lng = excluded.lng, listing_url = excluded.listing_url
  `);

  let imported = 0;
  let skipped = 0;
  for (const record of records) {
    const loc = await resolveLocation(record);
    if (!loc) {
      skipped++;
      console.warn(`  skipped ${record.source_id} (${record.area_name}) — could not resolve a location`);
      continue;
    }
    insert.run({
      source_id: record.source_id,
      title: record.title,
      property_type: record.property_type,
      price: record.price,
      size_m2: record.size_m2,
      bedrooms: record.bedrooms,
      bathrooms: record.bathrooms,
      area_name: record.area_name,
      lat: loc.lat,
      lng: loc.lng,
      listing_url: record.listing_url,
    });
    imported++;
  }
  return { imported, skipped, total: records.length };
}

(async () => {
  if (!fs.existsSync(DATA_DIR)) {
    console.error(`No data-sources/bazaraki directory at ${DATA_DIR}`);
    process.exit(1);
  }
  const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith('.json'));
  if (!files.length) {
    console.error('No .json files found in data-sources/bazaraki/');
    process.exit(1);
  }

  let totalImported = 0;
  for (const file of files) {
    console.log(`Importing ${file}...`);
    const { imported, skipped, total } = await importFile(path.join(DATA_DIR, file));
    console.log(`  ${imported}/${total} imported${skipped ? `, ${skipped} skipped` : ''}`);
    totalImported += imported;
  }

  const row = db.prepare("SELECT COUNT(*) AS n FROM comparables WHERE source = 'bazaraki'").get();
  console.log(`\nDone. ${totalImported} listings imported this run; ${row.n} real Bazaraki comparables in the database total.`);
})().catch((err) => {
  console.error('Import failed:', err.message);
  process.exit(1);
});
