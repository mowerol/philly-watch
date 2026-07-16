import { useCallback, useEffect, useMemo, useState } from "react";
import Sidebar from "./components/Sidebar.jsx";
import CrimeMap from "./components/CrimeMap.jsx";
import { fetchIncidents, RECORD_LIMIT } from "./lib/api.js";
import { categorize, CATEGORIES, CAT_BY_ID } from "./lib/categories.js";
import {
  loadNeighborhoods,
  aggregateByNeighborhood,
} from "./lib/neighborhoods.js";

const initialActive = Object.fromEntries(CATEGORIES.map((c) => [c.id, true]));

function Overlay({ status, onRetry }) {
  const error = status.state === "error";
  return (
    <div className="overlay show">
      {!error && <div className="spinner" />}
      <div className="msg">
        {error ? (
          <>
            <strong>Could not reach the live feed.</strong>
            <br />
            The Philadelphia data API may be busy, or unreachable from your
            network right now.
            <br />
            <span style={{ color: "#55647c" }}>{status.message}</span>
          </>
        ) : (
          "Pulling the latest incidents…"
        )}
      </div>
      {error && (
        <button className="retry" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export default function App() {
  const [days, setDays] = useState(14);
  const [view, setView] = useState("points");
  const [active, setActive] = useState(initialActive);
  const [records, setRecords] = useState([]);
  const [neighborhoods, setNeighborhoods] = useState(null);
  const [focusRequest, setFocusRequest] = useState(null);
  const [status, setStatus] = useState({
    state: "loading",
    text: "connecting to feed",
  });

  // Load the neighborhood polygons once. Cached by the loader module so this
  // is idempotent across HMR reloads too.
  useEffect(() => {
    loadNeighborhoods()
      .then(setNeighborhoods)
      .catch((err) => console.warn("neighborhoods load failed:", err));
  }, []);

  // Aggregate filtered records into neighborhoods. Memoized on inputs so the
  // ~30k × 150 bbox-pruned spatial join only re-runs when they change.
  const nbAggregate = useMemo(() => {
    if (!neighborhoods) return null;
    const filtered = records.filter((r) => active[r.cat]);
    const stats = aggregateByNeighborhood(filtered, neighborhoods.index);
    let max = 0;
    for (const s of stats.values()) if (s.weighted > max) max = s.weighted;
    return { stats, max, index: neighborhoods.index };
  }, [records, active, neighborhoods]);

  // Bumps a serial number so <CrimeMap> can react to repeated focus clicks on
  // the same neighborhood (e.g. click Fishtown twice to re-zoom).
  const focusNeighborhood = useCallback((id) => {
    setFocusRequest({ id, nonce: Date.now() });
  }, []);

  const load = useCallback(async () => {
    setStatus({ state: "loading", text: "connecting to feed" });
    try {
      const rows = await fetchIncidents(days);
      const parsed = rows
        .map((row) => {
          const cat = categorize(row.text_general_code);
          return {
            id: row.cartodb_id,
            lat: +row.lat,
            lng: +row.lng,
            type: row.text_general_code || "Unknown",
            cat,
            weight: CAT_BY_ID[cat]?.weight ?? 0.3,
            date: (row.dispatch_date || "").slice(0, 10),
            time: (row.dispatch_time || "").slice(0, 5),
            block: row.location_block || "",
          };
        })
        .filter((d) => Number.isFinite(d.lat) && Number.isFinite(d.lng));
      setRecords(parsed);
      const now = new Date().toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
      });
      setStatus({ state: "live", text: `feed live · updated ${now}` });
    } catch (err) {
      setStatus({
        state: "error",
        text: "feed unreachable",
        message: err?.message || "network error",
      });
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleCat = (id) => setActive((a) => ({ ...a, [id]: !a[id] }));

  return (
    <div id="app">
      <Sidebar
        days={days}
        setDays={setDays}
        view={view}
        setView={setView}
        active={active}
        toggleCat={toggleCat}
        records={records}
        status={status}
        limit={RECORD_LIMIT}
        neighborhoods={neighborhoods}
        nbAggregate={nbAggregate}
        onFocusNb={focusNeighborhood}
      />
      <div id="map-wrap">
        <CrimeMap
          records={records}
          view={view}
          active={active}
          neighborhoods={neighborhoods}
          nbAggregate={nbAggregate}
          focusRequest={focusRequest}
        />
        {status.state !== "live" && <Overlay status={status} onRetry={load} />}
      </div>
    </div>
  );
}
