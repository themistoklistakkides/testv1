// Thin, rate-limited client for nominatim.openstreetmap.org — the public
// instance's usage policy caps clients at ~1 request/second and requires an
// identifying User-Agent. Every call in this app goes through here so that
// limit is enforced globally, not per-caller.
const USER_AGENT = 'ValuScope-PropertyValuation/1.0 (research prototype)';
const MIN_INTERVAL_MS = 1100;

let chain = Promise.resolve();
let lastRequestAt = 0;

function throttled(fn) {
  const run = chain.then(async () => {
    const wait = Math.max(0, lastRequestAt + MIN_INTERVAL_MS - Date.now());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequestAt = Date.now();
    return fn();
  });
  // Keep the chain alive even if this call fails, so later calls still run.
  chain = run.catch(() => {});
  return run;
}

async function nominatimGet(path, params) {
  const url = new URL(`https://nominatim.openstreetmap.org${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return throttled(async () => {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Nominatim request failed (${res.status})`);
    return res.json();
  });
}

// Free-text geocoding, e.g. turning a Bazaraki area name into coordinates.
async function geocode(query) {
  const results = await nominatimGet('/search', { q: query, format: 'jsonv2', limit: '1', countrycodes: 'cy' });
  if (!results.length) return null;
  const r = results[0];
  return { lat: Number(r.lat), lng: Number(r.lon), display_name: r.display_name };
}

// Category search ("school", "beach", "hospital", ...) within a bounding box,
// using Nominatim's "special phrase" matching rather than free text search.
async function searchCategoryNear(term, lat, lng, radiusDeg, limit = 15) {
  const viewbox = [lng - radiusDeg, lat + radiusDeg, lng + radiusDeg, lat - radiusDeg].join(',');
  const results = await nominatimGet('/search', {
    q: term,
    viewbox,
    bounded: '1',
    format: 'jsonv2',
    limit: String(limit),
  });
  return results.map((r) => ({
    lat: Number(r.lat),
    lng: Number(r.lon),
    name: r.name || (r.display_name ? r.display_name.split(',')[0] : 'Nearby'),
    type: r.type,
  }));
}

module.exports = { geocode, searchCategoryNear };
