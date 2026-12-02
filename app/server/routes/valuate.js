const express = require('express');
const db = require('../db');
const { haversineMeters } = require('../geo');
const { estimateValue, PROPERTY_TYPES } = require('../valuation');

const router = express.Router();

function validate(body) {
  const errors = [];
  const propertyType = body.property_type;
  if (!PROPERTY_TYPES.includes(propertyType)) {
    errors.push(`property_type must be one of ${PROPERTY_TYPES.join(', ')}`);
  }

  const sizeM2 = Number(body.size_m2);
  if (!Number.isFinite(sizeM2) || sizeM2 <= 0) errors.push('size_m2 must be a positive number');

  const bedrooms = body.bedrooms != null && body.bedrooms !== '' ? Number(body.bedrooms) : null;
  const bathrooms = body.bathrooms != null && body.bathrooms !== '' ? Number(body.bathrooms) : null;
  if (bedrooms != null && (!Number.isFinite(bedrooms) || bedrooms < 0)) errors.push('bedrooms must be a non-negative number');
  if (bathrooms != null && (!Number.isFinite(bathrooms) || bathrooms < 0)) errors.push('bathrooms must be a non-negative number');

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) errors.push('A valid map location is required');

  return { errors, values: { property_type: propertyType, size_m2: sizeM2, bedrooms, bathrooms, lat, lng } };
}

function nearbyComparables(propertyType, lat, lng, limit = 8) {
  const rows = db.prepare('SELECT * FROM comparables WHERE property_type = ?').all(propertyType);
  return rows
    .map((r) => ({ ...r, distance_m: haversineMeters(lat, lng, r.lat, r.lng) }))
    .sort((a, b) => a.distance_m - b.distance_m)
    .slice(0, limit)
    .map((r) => ({
      title: r.title,
      price: r.price,
      size_m2: r.size_m2,
      bedrooms: r.bedrooms,
      area_name: r.area_name,
      lat: r.lat,
      lng: r.lng,
      distance_m: Math.round(r.distance_m),
      source: r.source,
      listing_url: r.listing_url,
    }));
}

router.post('/', async (req, res, next) => {
  const { errors, values } = validate(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });

  try {
    const estimate = await estimateValue(values);
    const comparables = nearbyComparables(values.property_type, values.lat, values.lng);
    res.json({ estimate, comparables });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
