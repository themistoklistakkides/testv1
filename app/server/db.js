const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(path.join(dataDir, 'app.db'));

db.exec(`
  PRAGMA journal_mode = WAL;

  -- Comparable sales/listings, scraped or imported from external sources (e.g. Bazaraki)
  CREATE TABLE IF NOT EXISTS comparables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,              -- 'bazaraki' | 'synthetic' | ...
    source_id TEXT,                    -- external listing id/url, for dedup
    title TEXT,
    property_type TEXT NOT NULL,       -- house, apartment, land, commercial
    price REAL NOT NULL,
    size_m2 REAL,
    bedrooms INTEGER,
    bathrooms INTEGER,
    area_name TEXT,                    -- raw location text from the source (town/area)
    lat REAL,
    lng REAL,
    listing_url TEXT,
    scraped_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(source, source_id)
  );

  CREATE INDEX IF NOT EXISTS idx_comparables_location ON comparables(lat, lng);
  CREATE INDEX IF NOT EXISTS idx_comparables_type ON comparables(property_type);

  -- Cached amenity feature vectors keyed by rounded lat/lng, so repeated
  -- Overpass queries for nearby points (comparables, valuation requests) are free.
  CREATE TABLE IF NOT EXISTS amenity_cache (
    cache_key TEXT PRIMARY KEY,        -- "lat_round,lng_round"
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    features_json TEXT NOT NULL,       -- { "school_dist_m": 800, "school_count_2km": 3, ... }
    fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Geocoding cache for free-text area names -> coordinates (Nominatim), to stay
  -- within its 1 req/sec usage policy and avoid re-geocoding the same area.
  CREATE TABLE IF NOT EXISTS geocode_cache (
    query TEXT PRIMARY KEY,
    lat REAL,
    lng REAL,
    display_name TEXT,
    fetched_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- One row per trained model version, so the API always knows which to load.
  CREATE TABLE IF NOT EXISTS models (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trained_at TEXT NOT NULL DEFAULT (datetime('now')),
    training_rows INTEGER NOT NULL,
    feature_names_json TEXT NOT NULL,
    mae REAL,
    r2 REAL,
    model_json TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0
  );
`);

module.exports = db;
