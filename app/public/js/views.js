const Views = (() => {
  const AMENITY_ICON = {
    school: '🏫', beach: '🏖️', hospital: '🏥', pharmacy: '💊', supermarket: '🛒',
    restaurant: '🍽️', cafe: '☕', bank: '🏦', park: '🌳', gym: '🏋️',
    bus_stop: '🚌', police: '👮', airport: '✈️', marina: '⛵',
  };
  const TYPE_ICON = { house: '🏠', apartment: '🏢', land: '🌳', commercial: '🏬' };
  const TYPES_WITH_ROOMS = new Set(['house', 'apartment']);

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function money(n) {
    return '€' + Math.round(n).toLocaleString();
  }

  function formatDist(m) {
    if (m == null) return 'not found nearby';
    return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
  }

  function errorBanner(message) {
    return message ? `<div class="error-banner">${esc(message)}</div>` : '';
  }

  function topBar({ title, back }) {
    return `
      <div class="topbar">
        ${back ? `<button class="back" data-action="back">←</button>` : `<span style="width:28px"></span>`}
        <h1>🏡 ${esc(title)}</h1>
        <span style="width:28px"></span>
      </div>
    `;
  }

  function demoBanner() {
    return `
      <div class="demo-banner">
        ⚠️ Demo mode: estimates are currently trained on <strong>synthetic placeholder listings</strong>,
        not real Bazaraki comparables yet. Treat numbers as illustrative only.
      </div>
    `;
  }

  function typeOptions(selected) {
    return ['apartment', 'house', 'land', 'commercial']
      .map((t) => `<option value="${t}" ${selected === t ? 'selected' : ''}>${TYPE_ICON[t]} ${t[0].toUpperCase()}${t.slice(1)}</option>`)
      .join('');
  }

  function formView({ error, values = {} }) {
    const showRooms = TYPES_WITH_ROOMS.has(values.property_type || 'apartment');
    return `
      ${demoBanner()}
      ${errorBanner(error)}
      <form data-form="valuate" id="valuate-form">
        <label for="p-type">Property type</label>
        <select id="p-type" name="property_type">${typeOptions(values.property_type || 'apartment')}</select>

        <label for="p-size">Size (m²)</label>
        <input id="p-size" name="size_m2" type="number" min="1" required placeholder="e.g. 110" value="${esc(values.size_m2)}" />

        <div id="rooms-fields" style="display:${showRooms ? 'block' : 'none'}">
          <div class="field-group-2">
            <div>
              <label for="p-bed">Bedrooms</label>
              <input id="p-bed" name="bedrooms" type="number" min="0" placeholder="e.g. 3" value="${esc(values.bedrooms)}" />
            </div>
            <div>
              <label for="p-bath">Bathrooms</label>
              <input id="p-bath" name="bathrooms" type="number" min="0" placeholder="e.g. 2" value="${esc(values.bathrooms)}" />
            </div>
          </div>
        </div>
      </form>

      <label>Property location</label>
      <div id="map-picker" class="map-picker"></div>
      <p class="hint">Tap the map to drop a pin on the property. Toggle the layers icon (top-right of the map) for satellite view.</p>

      <div style="margin-top:20px;">
        <button class="primary" type="submit" form="valuate-form">Get valuation</button>
      </div>
    `;
  }

  function rangeBar(low, median, high) {
    const span = Math.max(1, high - low);
    const pct = Math.min(100, Math.max(0, ((median - low) / span) * 100));
    return `
      <div class="range-bar">
        <div class="range-track">
          <div class="range-marker" style="left:${pct}%"></div>
        </div>
        <div class="range-labels">
          <span>${money(low)}</span>
          <span>${money(high)}</span>
        </div>
      </div>
    `;
  }

  function amenitiesGrid(summary) {
    return `
      <div class="amenities-grid">
        ${summary
          .map(
            (a) => `
          <div class="amenity-chip">
            <span class="amenity-icon">${AMENITY_ICON[a.key] || '📍'}</span>
            <div>
              <div class="amenity-label">${esc(a.label)}</div>
              <div class="amenity-value">${formatDist(a.nearestM)}${a.countNearby ? ` · ${a.countNearby} nearby` : ''}</div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  function comparablesList(comparables) {
    if (!comparables.length) {
      return `<p class="hint">No comparable listings found nearby yet.</p>`;
    }
    return comparables
      .map(
        (c) => `
      <div class="card comp-card">
        <div class="row">
          <h3>${esc(c.title)}</h3>
          <span class="score-pill">${money(c.price)}</span>
        </div>
        <p>${c.size_m2 ? `${c.size_m2} m²` : ''}${c.bedrooms ? ` · ${c.bedrooms} bd` : ''} · ${formatDist(c.distance_m)} away</p>
        <p>${esc(c.area_name || '')} ${c.source === 'synthetic' ? '<span class="badge">synthetic</span>' : ''}</p>
      </div>`
      )
      .join('');
  }

  function resultsView({ estimate, comparables, property, error }) {
    if (error) return errorBanner(error);
    return `
      ${demoBanner()}
      <div class="card estimate-card">
        <div class="estimate-median">${money(estimate.median)}</div>
        <p class="hint" style="text-align:center;">Estimated value</p>
        ${rangeBar(estimate.low, estimate.median, estimate.high)}
      </div>

      <h3 style="margin-top:22px;">Location amenities</h3>
      ${amenitiesGrid(estimate.amenities)}

      <h3 style="margin-top:22px;">Map</h3>
      <div id="results-map" class="map-picker"></div>

      <h3 style="margin-top:22px;">Nearby comparables</h3>
      ${comparablesList(comparables)}

      <p class="hint" style="margin-top:16px;">
        Model trained on ${estimate.modelInfo.trainedAt ? new Date(estimate.modelInfo.trainedAt.replace(' ', 'T') + 'Z').toLocaleDateString() : '—'}
        ${estimate.modelInfo.mae ? ` · test error ≈ ${money(estimate.modelInfo.mae)}` : ''}
        ${estimate.modelInfo.r2 != null ? ` · R² ${estimate.modelInfo.r2.toFixed(2)}` : ''}
      </p>

      <div style="margin-top:20px;">
        <button class="primary" data-action="value-another">Value another property</button>
      </div>
    `;
  }

  return { topBar, formView, resultsView, money };
})();
