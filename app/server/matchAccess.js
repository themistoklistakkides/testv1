const db = require('./db');

// Loads a match with its request/listing owners, or null if it doesn't exist.
function loadMatch(matchId) {
  return db
    .prepare(
      `SELECT m.*, ir.user_id AS buyer_id, l.user_id AS seller_id
       FROM matches m
       JOIN interest_requests ir ON ir.id = m.request_id
       JOIN listings l ON l.id = m.listing_id
       WHERE m.id = ?`
    )
    .get(matchId);
}

function isParticipant(match, userId) {
  return !!match && (match.buyer_id === userId || match.seller_id === userId);
}

module.exports = { loadMatch, isParticipant };
