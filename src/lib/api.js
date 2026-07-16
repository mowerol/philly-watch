export const RECORD_LIMIT = 30000;

// In dev, hit the Vite proxy (/carto -> phl.carto.com) so the browser makes a
// same-origin request. In a build, call the public endpoint directly.
const BASE = import.meta.env.DEV
  ? "/carto/api/v2/sql"
  : "https://phl.carto.com/api/v2/sql";

export function buildUrl(days) {
  const sql =
    "SELECT cartodb_id, dispatch_date, dispatch_time, text_general_code, location_block, " +
    "point_y AS lat, point_x AS lng " +
    "FROM incidents_part1_part2 " +
    `WHERE dispatch_date_time >= (current_date - interval '${days} days') ` +
    "AND point_y IS NOT NULL AND point_x IS NOT NULL " +
    `ORDER BY dispatch_date_time DESC LIMIT ${RECORD_LIMIT}`;
  return `${BASE}?format=json&q=${encodeURIComponent(sql)}`;
}

export async function fetchIncidents(days) {
  const res = await fetch(buildUrl(days));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data?.rows ?? [];
}
