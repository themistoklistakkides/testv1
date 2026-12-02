const { RandomForestRegression } = require('ml-random-forest');
const db = require('./db');
const { AMENITY_CATEGORIES, computeAmenityFeatures } = require('./amenities');

const PROPERTY_TYPES = ['apartment', 'house', 'land', 'commercial'];
const MISSING_DIST_M = 50000; // sentinel for "no match found within search radius"

const FEATURE_NAMES = [
  ...PROPERTY_TYPES.map((t) => `type_${t}`),
  'size_m2',
  'bedrooms',
  'bathrooms',
  'lat',
  'lng',
  ...AMENITY_CATEGORIES.flatMap((c) => [`${c.key}_dist_m`, `${c.key}_count_nearby`]),
];

function buildFeatureVector({ property_type, size_m2, bedrooms, bathrooms, lat, lng }, amenityFeatures) {
  const vec = PROPERTY_TYPES.map((t) => (t === property_type ? 1 : 0));
  vec.push(size_m2 || 0, bedrooms || 0, bathrooms || 0, lat, lng);
  for (const cat of AMENITY_CATEGORIES) {
    const dist = amenityFeatures[`${cat.key}_dist_m`];
    vec.push(dist == null ? MISSING_DIST_M : dist, amenityFeatures[`${cat.key}_count_nearby`] || 0);
  }
  return vec;
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function maeOf(actual, predicted) {
  return actual.reduce((sum, a, i) => sum + Math.abs(a - predicted[i]), 0) / actual.length;
}

function r2Of(actual, predicted) {
  const mean = actual.reduce((s, a) => s + a, 0) / actual.length;
  const ssRes = actual.reduce((s, a, i) => s + (a - predicted[i]) ** 2, 0);
  const ssTot = actual.reduce((s, a) => s + (a - mean) ** 2, 0);
  return ssTot === 0 ? 0 : 1 - ssRes / ssTot;
}

async function trainModel({ nEstimators = 150 } = {}) {
  const rows = db.prepare('SELECT * FROM comparables').all();
  if (rows.length < 20) {
    throw new Error(`Need at least 20 comparables to train, have ${rows.length}`);
  }

  const X = [];
  const y = [];
  for (const row of rows) {
    const amenities = await computeAmenityFeatures(row.lat, row.lng);
    X.push(buildFeatureVector(row, amenities.features));
    y.push(row.price);
  }

  const rand = mulberry32(2026);
  const indices = X.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const splitAt = Math.floor(indices.length * 0.8);
  const trainIdx = indices.slice(0, splitAt);
  const testIdx = indices.slice(splitAt);

  const Xtrain = trainIdx.map((i) => X[i]);
  const ytrain = trainIdx.map((i) => y[i]);
  const Xtest = testIdx.map((i) => X[i]);
  const ytest = testIdx.map((i) => y[i]);

  const rf = new RandomForestRegression({
    nEstimators,
    seed: 2026,
    replacement: true,
    maxFeatures: 0.7,
    treeOptions: { maxDepth: 14, minNumSamples: 4 },
  });
  rf.train(Xtrain, ytrain);

  const predicted = Xtest.length ? rf.predict(Xtest) : [];
  const mae = Xtest.length ? maeOf(ytest, predicted) : null;
  const r2 = Xtest.length ? r2Of(ytest, predicted) : null;

  db.exec('UPDATE models SET is_active = 0');
  db.prepare(
    `INSERT INTO models (training_rows, feature_names_json, mae, r2, model_json, is_active)
     VALUES (@training_rows, @feature_names_json, @mae, @r2, @model_json, 1)`
  ).run({
    training_rows: rows.length,
    feature_names_json: JSON.stringify(FEATURE_NAMES),
    mae,
    r2,
    model_json: JSON.stringify(rf.toJSON()),
  });

  return { trainingRows: rows.length, testRows: Xtest.length, mae, r2 };
}

let cachedModel = null; // { id, rf }

function loadActiveModel() {
  const row = db.prepare('SELECT * FROM models WHERE is_active = 1 ORDER BY id DESC LIMIT 1').get();
  if (!row) return null;
  if (cachedModel && cachedModel.id === row.id) return cachedModel;
  const rf = RandomForestRegression.load(JSON.parse(row.model_json));
  cachedModel = { id: row.id, rf, trainedAt: row.trained_at, mae: row.mae, r2: row.r2 };
  return cachedModel;
}

// Price range = the ensemble's point estimate, widened by the spread across
// individual trees' predictions (location-specific uncertainty) but clamped
// to a sane multiple of the model's overall test-set error — a plain average
// of per-tree predictions is stable, but letting the *range* follow raw
// per-tree outliers unclamped can blow up to an unusably wide spread.
async function estimateValue(property) {
  const model = loadActiveModel();
  if (!model) throw new Error('No trained model yet — run `npm run train` first.');

  const amenities = await computeAmenityFeatures(property.lat, property.lng);
  const vec = buildFeatureVector(property, amenities.features);

  const treePredictions = model.rf.estimators.map((tree) => tree.predict([vec])[0]);
  const point = model.rf.predict([vec])[0];

  const variance = treePredictions.reduce((s, p) => s + (p - point) ** 2, 0) / treePredictions.length;
  const treeSpread = Math.sqrt(variance);
  const mae = model.mae || treeSpread || point * 0.15;
  const halfWidth = Math.min(Math.max(treeSpread, mae * 0.5), mae * 2.5);

  return {
    low: Math.max(0, Math.round(point - halfWidth)),
    median: Math.round(point),
    high: Math.round(point + halfWidth),
    treeCount: treePredictions.length,
    amenities: amenities.summary,
    modelInfo: { trainedAt: model.trainedAt, mae: model.mae, r2: model.r2 },
  };
}

module.exports = { FEATURE_NAMES, PROPERTY_TYPES, buildFeatureVector, trainModel, loadActiveModel, estimateValue };
