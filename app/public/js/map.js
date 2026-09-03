const MapUtil = (() => {
  const DEFAULT_CENTER = [40.7128, -74.006]; // New York, used only if geolocation is unavailable
  const DEFAULT_ZOOM = 12;

  function baseMap(el) {
    const map = L.map(el, { zoomControl: true });
    map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => map.setView([pos.coords.latitude, pos.coords.longitude], DEFAULT_ZOOM),
        () => {},
        { timeout: 4000 }
      );
    }
    return map;
  }

  // Pin + radius picker for buyers: click to place the center, slider controls radius.
  function createRadiusPicker(el, { initial } = {}) {
    const map = baseMap(el);
    let marker = null;
    let circle = null;
    let radiusM = (initial && initial.radius_m) || 2000;

    function place(lat, lng) {
      if (marker) {
        marker.setLatLng([lat, lng]);
        circle.setLatLng([lat, lng]);
      } else {
        marker = L.marker([lat, lng], { draggable: true }).addTo(map);
        circle = L.circle([lat, lng], { radius: radiusM, color: '#2563eb', fillOpacity: 0.15 }).addTo(map);
        marker.on('drag', (e) => circle.setLatLng(e.target.getLatLng()));
      }
    }

    map.on('click', (e) => place(e.latlng.lat, e.latlng.lng));

    if (initial && initial.center_lat != null) {
      place(initial.center_lat, initial.center_lng);
      map.setView([initial.center_lat, initial.center_lng], 12);
    }

    return {
      map,
      setRadius(m) {
        radiusM = m;
        if (circle) circle.setRadius(m);
      },
      getValue() {
        if (!marker) return null;
        const { lat, lng } = marker.getLatLng();
        return { center_lat: lat, center_lng: lng, radius_m: radiusM };
      },
      hasPoint: () => !!marker,
    };
  }

  // Freehand polygon picker for buyers who want to draw a specific area.
  function createPolygonPicker(el, { initial } = {}) {
    const map = baseMap(el);
    let points = (initial && initial.polygon) || [];
    let polygon = null;
    const vertexMarkers = [];

    function redraw() {
      if (polygon) map.removeLayer(polygon);
      vertexMarkers.forEach((m) => map.removeLayer(m));
      vertexMarkers.length = 0;
      if (points.length) {
        polygon = L.polygon(points, { color: '#2563eb', fillOpacity: 0.15 }).addTo(map);
        points.forEach((p) => {
          vertexMarkers.push(L.circleMarker(p, { radius: 5, color: '#1d4ed8' }).addTo(map));
        });
      } else {
        polygon = null;
      }
    }

    map.on('click', (e) => {
      points.push([e.latlng.lat, e.latlng.lng]);
      redraw();
    });

    if (points.length) {
      redraw();
      map.fitBounds(L.polygon(points).getBounds(), { maxZoom: 14 });
    }

    return {
      map,
      undo() {
        points.pop();
        redraw();
      },
      clear() {
        points = [];
        redraw();
      },
      getValue() {
        return points.length >= 3 ? { polygon: points } : null;
      },
      pointCount: () => points.length,
    };
  }

  // Single draggable pin for sellers placing a listing.
  function createPinPicker(el, { initial } = {}) {
    const map = baseMap(el);
    let marker = null;

    function place(lat, lng) {
      if (marker) {
        marker.setLatLng([lat, lng]);
      } else {
        marker = L.marker([lat, lng], { draggable: true }).addTo(map);
      }
    }

    map.on('click', (e) => place(e.latlng.lat, e.latlng.lng));

    if (initial && initial.lat != null) {
      place(initial.lat, initial.lng);
      map.setView([initial.lat, initial.lng], 14);
    }

    return {
      map,
      getValue() {
        if (!marker) return null;
        const { lat, lng } = marker.getLatLng();
        return { lat, lng };
      },
      hasPoint: () => !!marker,
    };
  }

  // Read-only preview of a buyer's declared area (used on match/detail cards).
  function renderAreaPreview(el, request) {
    const map = L.map(el, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);

    if (request.area_type === 'polygon') {
      const points = JSON.parse(request.polygon_json);
      const polygon = L.polygon(points, { color: '#2563eb', fillOpacity: 0.2 }).addTo(map);
      map.fitBounds(polygon.getBounds(), { padding: [10, 10] });
    } else {
      const circle = L.circle([request.center_lat, request.center_lng], {
        radius: request.radius_m,
        color: '#2563eb',
        fillOpacity: 0.2,
      }).addTo(map);
      map.fitBounds(circle.getBounds(), { padding: [10, 10] });
    }
    return map;
  }

  // Read-only preview of a single listing pin.
  function renderPinPreview(el, listing) {
    const map = L.map(el, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    L.marker([listing.lat, listing.lng]).addTo(map);
    map.setView([listing.lat, listing.lng], 14);
    return map;
  }

  return { createRadiusPicker, createPolygonPicker, createPinPicker, renderAreaPreview, renderPinPreview };
})();
