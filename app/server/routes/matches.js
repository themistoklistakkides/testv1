const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { loadMatch, isParticipant } = require('../matchAccess');

const router = express.Router();

// Ranked buyer-interest matches for one of my listings.
router.get('/for-listing/:listingId', requireAuth, (req, res) => {
  const listingId = Number(req.params.listingId);
  const listing = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId);
  if (!listing) return res.status(404).json({ error: 'Listing not found' });
  if (listing.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

  const rows = db
    .prepare(
      `SELECT m.id, m.score, m.status, m.created_at,
              ir.id AS request_id, ir.title, ir.property_type, ir.min_price, ir.max_price,
              ir.min_bedrooms, ir.notes,
              u.id AS buyer_id, u.name AS buyer_name,
              (SELECT COUNT(*) FROM messages msg WHERE msg.match_id = m.id) AS message_count
       FROM matches m
       JOIN interest_requests ir ON ir.id = m.request_id
       JOIN users u ON u.id = ir.user_id
       WHERE m.listing_id = ?
       ORDER BY m.score DESC`
    )
    .all(listingId);
  res.json({ matches: rows });
});

// Ranked seller-listing matches for one of my interest requests.
router.get('/for-request/:requestId', requireAuth, (req, res) => {
  const requestId = Number(req.params.requestId);
  const request = db.prepare('SELECT * FROM interest_requests WHERE id = ?').get(requestId);
  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.user_id !== req.user.id) return res.status(403).json({ error: 'Forbidden' });

  const rows = db
    .prepare(
      `SELECT m.id, m.score, m.status, m.created_at,
              l.id AS listing_id, l.title, l.property_type, l.price, l.bedrooms, l.address,
              l.lat, l.lng, l.description,
              u.id AS seller_id, u.name AS seller_name,
              (SELECT COUNT(*) FROM messages msg WHERE msg.match_id = m.id) AS message_count
       FROM matches m
       JOIN listings l ON l.id = m.listing_id
       JOIN users u ON u.id = l.user_id
       WHERE m.request_id = ?
       ORDER BY m.score DESC`
    )
    .all(requestId);
  res.json({ matches: rows });
});

// All conversations (matches with activity or contact) across both roles for the current user.
router.get('/mine', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT m.id, m.score, m.status, m.created_at,
              ir.id AS request_id, ir.title AS request_title, ir.user_id AS buyer_id,
              l.id AS listing_id, l.title AS listing_title, l.user_id AS seller_id,
              buyer.name AS buyer_name, seller.name AS seller_name,
              (SELECT COUNT(*) FROM messages msg WHERE msg.match_id = m.id) AS message_count,
              (SELECT msg.body FROM messages msg WHERE msg.match_id = m.id ORDER BY msg.id DESC LIMIT 1) AS last_message,
              (SELECT msg.created_at FROM messages msg WHERE msg.match_id = m.id ORDER BY msg.id DESC LIMIT 1) AS last_message_at
       FROM matches m
       JOIN interest_requests ir ON ir.id = m.request_id
       JOIN listings l ON l.id = m.listing_id
       JOIN users buyer ON buyer.id = ir.user_id
       JOIN users seller ON seller.id = l.user_id
       WHERE ir.user_id = ? OR l.user_id = ?
       ORDER BY COALESCE(last_message_at, m.created_at) DESC`
    )
    .all(req.user.id, req.user.id);
  res.json({ matches: rows.map((r) => ({ ...r, is_buyer: r.buyer_id === req.user.id })) });
});

router.patch('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const match = loadMatch(id);
  if (!match) return res.status(404).json({ error: 'Not found' });
  if (!isParticipant(match, req.user.id)) return res.status(403).json({ error: 'Forbidden' });

  const status = req.body?.status;
  if (!['pending', 'contacted', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'status must be pending, contacted, or dismissed' });
  }
  db.prepare('UPDATE matches SET status = ? WHERE id = ?').run(status, id);
  res.json({ match: loadMatch(id) });
});

module.exports = router;
