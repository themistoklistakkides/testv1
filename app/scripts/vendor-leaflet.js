// Copies Leaflet's dist assets into public/vendor so the app can load the
// map library from same-origin (works offline, no CDN dependency).
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '..', 'node_modules', 'leaflet', 'dist');
const dest = path.join(__dirname, '..', 'public', 'vendor', 'leaflet');

fs.mkdirSync(dest, { recursive: true });
fs.copyFileSync(path.join(src, 'leaflet.js'), path.join(dest, 'leaflet.js'));
fs.copyFileSync(path.join(src, 'leaflet.css'), path.join(dest, 'leaflet.css'));
fs.cpSync(path.join(src, 'images'), path.join(dest, 'images'), { recursive: true });

console.log('Vendored Leaflet into', dest);
