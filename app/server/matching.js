const db = require('./db');

const EARTH_RADIUS_M = 6371000;

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

// Ray-casting point-in-polygon. polygon is an array of [lat, lng] pairs.
function pointInPolygon(lat, lng, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latI, lngI] = polygon[i];
    const [latJ, lngJ] = polygon[j];
    const intersects =
      latI > lat !== latJ > lat &&
      lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI;
    if (intersects) inside = !inside;
  }
  return inside;
}

function locationMatch(request, lat, lng) {
  if (request.area_type === 'polygon') {
    const polygon = JSON.parse(request.polygon_json || '[]');
    if (polygon.length < 3) return null;
    if (!pointInPolygon(lat, lng, polygon)) return null;
    return 1;
  }
  const distance = haversineMeters(request.center_lat, request.center_lng, lat, lng);
  if (distance > request.radius_m) return null;
  return Math.max(0, 1 - distance / request.radius_m);
}

function typeCompatible(requestType, listingType) {
  return requestType === 'any' || requestType === listingType;
}

function priceScore(request, listing) {
  const { min_price: min, max_price: max } = request;
  if (min == null && max == null) return 1;
  if (min != null && listing.price < min) return null;
  if (max != null && listing.price > max) return null;
  if (min != null && max != null && max > min) {
    const mid = (min + max) / 2;
    const halfRange = (max - min) / 2;
    return 1 - Math.abs(listing.price - mid) / halfRange;
  }
  return 1;
}

function bedroomScore(request, listing) {
  if (request.min_bedrooms == null) return 1;
  if (listing.bedrooms == null) return 0.5;
  if (listing.bedrooms >= request.min_bedrooms) return 1;
  return Math.max(0, 1 - (request.min_bedrooms - listing.bedrooms) * 0.25);
}

// Returns a score in [0,1] or null if this listing does not qualify for the request at all.
function computeScore(request, listing) {
  if (!typeCompatible(request.property_type, listing.property_type)) return null;
  const loc = locationMatch(request, listing.lat, listing.lng);
  if (loc == null) return null;
  const price = priceScore(request, listing);
  if (price == null) return null;
  const bedrooms = bedroomScore(request, listing);
  return loc * 0.5 + price * 0.3 + bedrooms * 0.2;
}

const upsertMatch = db.prepare(`
  INSERT INTO matches (request_id, listing_id, score)
  VALUES (?, ?, ?)
  ON CONFLICT(request_id, listing_id) DO UPDATE SET score = excluded.score
`);

const deleteMatch = db.prepare('DELETE FROM matches WHERE request_id = ? AND listing_id = ?');

function refreshMatchesForRequest(request) {
  if (request.status !== 'active') return;
  const listings = db.prepare("SELECT * FROM listings WHERE status = 'active'").all();
  for (const listing of listings) {
    const score = computeScore(request, listing);
    if (score == null) {
      deleteMatch.run(request.id, listing.id);
    } else {
      upsertMatch.run(request.id, listing.id, score);
    }
  }
}

function refreshMatchesForListing(listing) {
  if (listing.status !== 'active') return;
  const requests = db.prepare("SELECT * FROM interest_requests WHERE status = 'active'").all();
  for (const request of requests) {
    const score = computeScore(request, listing);
    if (score == null) {
      deleteMatch.run(request.id, listing.id);
    } else {
      upsertMatch.run(request.id, listing.id, score);
    }
  }
}

module.exports = {
  haversineMeters,
  pointInPolygon,
  computeScore,
  refreshMatchesForRequest,
  refreshMatchesForListing,
};
