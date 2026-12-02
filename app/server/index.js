const path = require('node:path');
const express = require('express');

require('./db'); // ensure schema is initialized before routes run

const valuateRoutes = require('./routes/valuate');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.use('/api/valuate', valuateRoutes);

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`ValuScope server listening on http://localhost:${PORT}`);
});
