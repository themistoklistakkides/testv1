const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { refreshMatchesForListing } = require('../matching');
const { LISTING_PROPERTY_TYPES } = require('../propertyTypes');

const router = express.Router();

function validatePayload(body) {
  const errors = [];
  const title = (body.title || '').trim();
  if (!title) errors.push('Title is required');

  const propertyType = body.property_type;
  if (!LISTING_PROPERTY_TYPES.includes(propertyType)) {
    errors.push(`property_type must be one of ${LISTING_PROPERTY_TYPES.join(', ')}`);
  }

  const price = Number(body.price);
  if (Number.isNaN(price) || price <= 0) errors.push('price must be a positive number');

  const bedrooms = body.bedrooms != null && body.bedrooms !== '' ? Number(body.bedrooms) : null;
  if (bedrooms != null && (Number.isNaN(bedrooms) || bedrooms < 0)) {
    errors.push('bedrooms must be a non-negative number');
  }

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    errors.push('A valid map location is required');
  }

  return {
    errors,
    values: {
      title,
      property_type: propertyType,
      price: Number.isNaN(price) ? null : price,
      bedrooms,
      address: (body.address || '').trim() || null,
      lat: Number.isNaN(lat) ? null : lat,
      lng: Number.isNaN(lng) ? null : lng,
      description: (body.description || '').trim() || null,
    },
  };
}

router.get('/mine', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT l.*, (
         SELECT COUNT(*) FROM matches m WHERE m.listing_id = l.id
       ) AS match_count
       FROM listings l
       WHERE l.user_id = ?
       ORDER BY l.created_at DESC`
    )
    .all(req.user.id);
  res.json({ listings: rows });
});

router.post('/', requireAuth, (req, res) => {
  const { errors, values } = validatePayload(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join('; ') });

  const result = db
    .prepare(
      `INSERT INTO listings (user_id, title, property_type, price, bedrooms, address, lat, lng, description)
       VALUES (@user_id, @title, @property_type, @price, @bedrooms, @address, @lat, @lng, @description)`
    )
    .run({ user_id: req.user.id, ...values });

  const id = Number(result.lastInsertRowid);
  const created = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  refreshMatchesForListing(created);
  res.status(201).json({ listing: created });
});

router.patch('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

  const status = req.body?.status;
  if (!['active', 'sold', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'status must be active, sold, or closed' });
  }

  db.prepare('UPDATE listings SET status = ? WHERE id = ?').run(status, id);
  if (status !== 'active') {
    db.prepare('DELETE FROM matches WHERE listing_id = ?').run(id);
  }
  const updated = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  if (status === 'active') refreshMatchesForListing(updated);
  res.json({ listing: updated });
});

router.delete('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM listings WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Not found' });
  if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  db.prepare('DELETE FROM listings WHERE id = ?').run(id);
  res.status(204).end();
});

module.exports = router;
