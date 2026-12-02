const MapUtil = (() => {
  const CYPRUS_CENTER = [34.9, 33.1];
  const DEFAULT_ZOOM = 9;

  function addBaseLayers(map) {
    const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    });
    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19, attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics' }
    );
    streets.addTo(map);
    L.control.layers({ Streets: streets, Satellite: satellite }, null, { position: 'topright' }).addTo(map);
    return { streets, satellite };
  }

  function baseMap(el, { center = CYPRUS_CENTER, zoom = DEFAULT_ZOOM } = {}) {
    const map = L.map(el, { zoomControl: true });
    map.setView(center, zoom);
    addBaseLayers(map);
    return map;
  }

  // Single draggable pin for placing the subject property.
  function createPinPicker(el, { initial, onPlace } = {}) {
    const map = baseMap(el);
    let marker = null;

    function place(lat, lng) {
      if (marker) {
        marker.setLatLng([lat, lng]);
      } else {
        marker = L.marker([lat, lng], { draggable: true }).addTo(map);
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          if (onPlace) onPlace(p.lat, p.lng);
        });
      }
      if (onPlace) onPlace(lat, lng);
    }

    map.on('click', (e) => place(e.latlng.lat, e.latlng.lng));

    if (initial && initial.lat != null) {
      place(initial.lat, initial.lng);
      map.setView([initial.lat, initial.lng], 14);
    }

    return {
      map,
      place,
      getValue() {
        if (!marker) return null;
        const { lat, lng } = marker.getLatLng();
        return { lat, lng };
      },
      hasPoint: () => !!marker,
    };
  }

  const PRICE_ICON = L.divIcon({
    className: 'comp-marker',
    html: '🏷️',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });

  const SUBJECT_ICON = L.divIcon({
    className: 'subject-marker',
    html: '📍',
    iconSize: [28, 28],
    iconAnchor: [14, 28],
  });

  // Read-only results map: the subject property plus nearby comparables.
  function renderResultsMap(el, subject, comparables) {
    const map = baseMap(el, { center: [subject.lat, subject.lng], zoom: 13 });
    L.marker([subject.lat, subject.lng], { icon: SUBJECT_ICON }).addTo(map).bindPopup('Subject property');

    const bounds = [[subject.lat, subject.lng]];
    for (const c of comparables) {
      bounds.push([c.lat, c.lng]);
      L.marker([c.lat, c.lng], { icon: PRICE_ICON })
        .addTo(map)
        .bindPopup(`<strong>${c.title}</strong><br>€${c.price.toLocaleString()}${c.size_m2 ? ` · ${c.size_m2} m²` : ''}`);
    }
    if (bounds.length > 1) map.fitBounds(bounds, { padding: [30, 30] });
    return map;
  }

  return { createPinPicker, renderResultsMap };
})();
