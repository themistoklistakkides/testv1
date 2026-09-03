const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { refreshMatchesForRequest } = require('../matching');
const { REQUEST_PROPERTY_TYPES } = require('../propertyTypes');

const router = express.Router();

function validatePayload(body) {
  const errors = [];
  const title = (body.title || '').trim();
  if (!title) errors.push('Title is required');

  const propertyType = body.property_type;
  if (!REQUEST_PROPERTY_TYPES.includes(propertyType)) {
    errors.push(`property_type must be one of ${REQUEST_PROPERTY_TYPES.join(', ')}`);
  }

  const minPrice = body.min_price != null && body.min_price !== '' ? Number(body.min_price) : null;
  const maxPrice = body.max_price != null && body.max_price !== '' ? Number(body.max_price) : null;
  if (minPrice != null && Number.isNaN(minPrice)) errors.push('min_price must be a number');
  if (maxPrice != null && Number.isNaN(maxPrice)) errors.push('max_price must be a number');
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    errors.push('min_price cannot be greater than max_price');
  }

  const minBedrooms =
    body.min_bedrooms != null && body.min_bedrooms !== '' ? Number(body.min_bedrooms) : null;
  if (minBedrooms != null && (Number.isNaN(minBedrooms) || minBedrooms < 0)) {
    errors.push('min_bedrooms must be a non-negative number');
  }

  const areaType = body.area_type;
  let centerLat = null;
  let centerLng = null;
  let radiusM = null;
  let polygon = null;

  if (areaType === 'radius') {
    centerLat = Number(body.center_lat);
    centerLng = Number(body.center_lng);
    radiusM = Number(body.radius_m);
    if (Number.isNaN(centerLat) || Number.isNaN(centerLng)) {
      errors.push('A valid map point is required');
    }
    if (Number.isNaN(radiusM) || radiusM < 50 || radiusM > 100000) {
      errors.push('radius_m must be between 50 and 100000 meters');
    }
  } else if (areaType === 'polygon') {
    polygon = Array.isArray(body.polygon) ? body.polygon : null;
    if (!polygon || polygon.length < 3) {
      errors.push('A drawn area needs at least 3 points');
    } else if (!polygon.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
      errors.push('Polygon points must be [lat, lng] pairs');
    }
  } else {
    errors.push('area_type must be "radius" or "polygon"');
  }

  return {
    errors,
    values: {
      title,
      property_type: propertyType,
      min_price: minPrice,
      max_price: maxPrice,
      min_bedrooms: minBedrooms,
      notes: (body.notes || '').trim() || null,
      area_type: areaType,
      center_lat: centerLat,
      center_lng: centerLng,
      radius_m: radiusM,
      polygon_json: polygon ? JSON.stringify(polygon) : null,
    },
  };
}

router.get('/mine', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT ir.*, (
         SELECT COUNT(*) FROM matches m WHERE m.request_id = ir.id
       ) AS match_count
       FROM interest_requests ir
       WHERE ir.user_id = ?
       ORDER BY ir.created_at DESC`
    )
    .all(req.user.id);
  res.json({ requests: rows });
});

router.post('/', requireAuth, (req, res) => {
  const { errors, values } = validatePayload(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });

  const result = db
    .prepare(
      `INSERT INTO interest_requests
       (user_id, title, property_type, min_price, max_price, min_bedrooms, notes, area_type, center_lat, center_lng, radius_m, polygon_json)
       VALUES (@user_id, @title, @property_type, @min_price, @max_price, @min_bedrooms, @notes, @area_type, @center_lat, @center_lng, @radius_m, @polygon_json)`
    )
    .run({ user_id: req.user.id, ...values });

  const id = Number(result.lastInsertRowid);
  const created = db.prepare('SELECT * FROM interest_requests WHERE id = ?').get(id);
  refreshMatchesForRequest(created);
  res.status(201).json({ request: created });
});

router.patch('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM interest_requests WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

  const status = req.body?.status;
  if (!['active', 'paused', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'status must be active, paused, or closed' });
  }

  db.prepare('UPDATE interest_requests SET status = ? WHERE id = ?').run(status, id);
  if (status !== 'active') {
    db.prepare('DELETE FROM matches WHERE request_id = ?').run(id);
  }
  const updated = db.prepare('SELECT * FROM interest_requests WHERE id = ?').get(id);
  if (status === 'active') refreshMatchesForRequest(updated);
  res.json({ request: updated });
});

router.delete('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM interest_requests WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  db.prepare('DELETE FROM interest_requests WHERE id = ?').run(id);
  res.status(204).end();
});

module.exports = router;
