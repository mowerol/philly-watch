import bbox from "@turf/bbox";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";

const GEOJSON_URL = `${import.meta.env.BASE_URL || "/"}philly-neighborhoods.geojson`;

let cachedPromise = null;
let cachedPrepared = null;

/**
 * Fetch the Philly neighborhoods GeoJSON once and precompute per-polygon
 * bboxes + stable numeric ids for feature-state. The prepared payload is a
 * plain FeatureCollection ready to hand to <Source>, plus a lookup array
 * used by the spatial join.
 */
export function loadNeighborhoods() {
  if (cachedPromise) return cachedPromise;
  cachedPromise = fetch(GEOJSON_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`neighborhoods ${r.status}`);
      return r.json();
    })
    .then((geo) => {
      const features = geo.features.map((f, i) => {
        const id = i + 1; // 1..N, stable per load, used for feature-state
        const name =
          f.properties?.LISTNAME ||
          f.properties?.MAPNAME ||
          f.properties?.NAME ||
          `Neighborhood ${id}`;
        return {
          ...f,
          id,
          properties: { ...f.properties, id, name },
        };
      });
      const collection = { type: "FeatureCollection", features };
      const index = features.map((f) => ({
        id: f.id,
        name: f.properties.name,
        bbox: bbox(f),
        feature: f,
      }));
      cachedPrepared = { collection, index };
      return cachedPrepared;
    })
    .catch((err) => {
      cachedPromise = null; // allow retry
      throw err;
    });
  return cachedPromise;
}

/**
 * Bucket records into neighborhoods. Returns a Map<neighborhoodId, stats>
 * where stats = { count, weighted, byCat: {catId: n} }.
 * Uses a bbox pre-filter so 30k×150 ≈ 4.5M PIP calls collapse to only the
 * candidate polygons per point (usually 1-2).
 */
export function aggregateByNeighborhood(records, index) {
  const stats = new Map();
  for (const item of index) {
    stats.set(item.id, { count: 0, weighted: 0, byCat: {} });
  }
  for (const r of records) {
    const lng = r.lng;
    const lat = r.lat;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    for (const item of index) {
      const [minX, minY, maxX, maxY] = item.bbox;
      if (lng < minX || lng > maxX || lat < minY || lat > maxY) continue;
      if (
        booleanPointInPolygon(
          { type: "Point", coordinates: [lng, lat] },
          item.feature,
        )
      ) {
        const s = stats.get(item.id);
        s.count += 1;
        s.weighted += r.weight ?? 0;
        s.byCat[r.cat] = (s.byCat[r.cat] || 0) + 1;
        break; // neighborhoods don't overlap; first match wins
      }
    }
  }
  return stats;
}
