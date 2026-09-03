const express = require('express');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { loadMatch, isParticipant } = require('../matchAccess');

const router = express.Router({ mergeParams: true });

router.get('/', requireAuth, (req, res) => {
  const matchId = Number(req.params.matchId);
  const match = loadMatch(matchId);
  if (!match) return res.status(404).json({ error: 'Not found' });
  if (!isParticipant(match, req.user.id)) return res.status(403).json({ error: 'Forbidden' });

  const since = req.query.since_id ? Number(req.query.since_id) : 0;
  const rows = db
    .prepare(
      `SELECT msg.id, msg.body, msg.created_at, msg.sender_id, u.name AS sender_name
       FROM messages msg
       JOIN users u ON u.id = msg.sender_id
       WHERE msg.match_id = ? AND msg.id > ?
       ORDER BY msg.id ASC`
    )
    .all(matchId, since);

  if (match.status === 'pending') {
    db.prepare("UPDATE matches SET status = 'contacted' WHERE id = ?").run(matchId);
  }

  res.json({ messages: rows });
});

router.post('/', requireAuth, (req, res) => {
  const matchId = Number(req.params.matchId);
  const match = loadMatch(matchId);
  if (!match) return res.status(404).json({ error: 'Not found' });
  if (!isParticipant(match, req.user.id)) return res.status(403).json({ error: 'Forbidden' });

  const body = (req.body?.body || '').trim();
  if (!body) return res.status(400).json({ error: 'Message body is required' });
  if (body.length > 4000) return res.status(400).json({ error: 'Message is too long' });

  const result = db
    .prepare('INSERT INTO messages (match_id, sender_id, body) VALUES (?, ?, ?)')
    .run(matchId, req.user.id, body);

  if (match.status === 'pending') {
    db.prepare("UPDATE matches SET status = 'contacted' WHERE id = ?").run(matchId);
  }

  const created = db
    .prepare(
      `SELECT msg.id, msg.body, msg.created_at, msg.sender_id, u.name AS sender_name
       FROM messages msg JOIN users u ON u.id = msg.sender_id WHERE msg.id = ?`
    )
    .get(Number(result.lastInsertRowid));

  res.status(201).json({ message: created });
});

module.exports = router;
