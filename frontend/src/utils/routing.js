const OSRM_BASE = import.meta.env.VITE_OSRM_BASE_URL || 'https://router.project-osrm.org';
const routeCache = new Map();

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function fetchRoadRoute(fromLat, fromLng, toLat, toLng, offlineMode = false) {
  const cacheKey = `${fromLat.toFixed(3)},${fromLng.toFixed(3)}->${toLat.toFixed(3)},${toLng.toFixed(3)}`;
  if (routeCache.has(cacheKey)) {
    return routeCache.get(cacheKey);
  }

  const distKm = haversineKm(fromLat, fromLng, toLat, toLng);
  const fallbackRoute = {
    source: 'FALLBACK_HAVERSINE',
    coordinates: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    distanceKm: Number((distKm * 1.28).toFixed(2)),
    durationMin: Number(Math.max(0.8, ((distKm * 1.28) / 52) * 60).toFixed(1)),
  };

  if (offlineMode) {
    return fallbackRoute;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const url = `${OSRM_BASE}/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) return fallbackRoute;
    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return fallbackRoute;

    const result = {
      source: 'OSRM',
      coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Number(Math.max(0.6, route.duration / 60).toFixed(1)),
    };
    routeCache.set(cacheKey, result);
    return result;
  } catch {
    clearTimeout(timeoutId);
    return fallbackRoute;
  }
}
