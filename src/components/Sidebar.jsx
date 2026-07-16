import { useMemo, useState } from "react";
import { CATEGORIES, CAT_BY_ID } from "../lib/categories.js";

const RANGES = [7, 14, 30];
const fmt = (n) => n.toLocaleString("en-US");

function dominantCat(byCat) {
  let bestId = null;
  let bestN = 0;
  for (const id in byCat) {
    if (byCat[id] > bestN) {
      bestN = byCat[id];
      bestId = id;
    }
  }
  return bestId;
}

export default function Sidebar({
  days,
  setDays,
  view,
  setView,
  active,
  toggleCat,
  records,
  status,
  limit,
  neighborhoods,
  nbAggregate,
  onFocusNb,
}) {
  const [nbSort, setNbSort] = useState("weighted");
  const [nbSortDir, setNbSortDir] = useState("desc"); // 'asc' or 'desc'
  const [nbLimit, setNbLimit] = useState(10);

  const counts = useMemo(() => {
    const c = { violent: 0, property: 0, drugs: 0, fraud: 0, other: 0 };
    records.forEach((d) => {
      c[d.cat] += 1;
    });
    return c;
  }, [records]);

  const visibleTotal = useMemo(
    () => records.reduce((n, d) => n + (active[d.cat] ? 1 : 0), 0),
    [records, active],
  );

  const capped = records.length >= limit;

  // Build a ranked, filtered list of neighborhoods for the table. Drop any
  // polygon with zero matching incidents so the table only shows relevant
  // areas — Philly has ~150 polygons and most edge slivers are empty.
  const nbRows = useMemo(() => {
    if (!nbAggregate || !neighborhoods) return [];
    const rows = [];
    for (const item of neighborhoods.index) {
      const s = nbAggregate.stats.get(item.id);
      if (!s || s.count === 0) continue;
      rows.push({
        id: item.id,
        name: item.name,
        count: s.count,
        weighted: s.weighted,
        top: dominantCat(s.byCat),
      });
    }
    rows.sort((a, b) => {
      const diff = b[nbSort] - a[nbSort];
      return nbSortDir === "asc" ? -diff : diff;
    });
    return rows;
  }, [nbAggregate, neighborhoods, nbSort, nbSortDir]);

  const handleNbSort = (field) => {
    if (nbSort === field) {
      setNbSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setNbSort(field);
      setNbSortDir("desc");
    }
  };

  return (
    <aside id="panel">
      <div className="pad">
        <div className="brandrow">
          <span className="eyebrow">Philadelphia PD</span>
        </div>
        <h1>Incident Feed</h1>
        <span className="live">
          <span className={"dot" + (status.state === "error" ? " err" : "")} />
          <span>{status.text}</span>
        </span>
      </div>

      <div className="pad divide">
        <div className="label">Timeframe</div>
        <div className="seg" role="group" aria-label="Timeframe">
          {RANGES.map((r) => (
            <button
              key={r}
              aria-pressed={days === r}
              onClick={() => setDays(r)}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>

      <div className="pad divide">
        <div className="label">Incidents shown</div>
        <div className="count-wrap">
          <span className="count">
            {status.state === "loading" ? "—" : fmt(visibleTotal)}
          </span>
          <span className="count-sub">
            of {fmt(records.length)}
            <br />
            reported
          </span>
        </div>
        {capped && (
          <div className="cap-note show">
            feed capped at {fmt(limit)} — narrow the range
          </div>
        )}
      </div>

      <div className="pad divide">
        <div className="label">Category — tap to filter</div>
        <div className="chips">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              className="chip"
              aria-pressed={active[cat.id]}
              onClick={() => toggleCat(cat.id)}
            >
              <span className="swatch" style={{ background: cat.color }} />
              <span className="chip-name">{cat.label}</span>
              <span className="chip-count">{fmt(counts[cat.id])}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="pad divide">
        <div className="label">Display</div>
        <div className="seg" role="group" aria-label="Map display">
          <button
            aria-pressed={view === "points"}
            onClick={() => setView("points")}
          >
            Points
          </button>
          <button
            aria-pressed={view === "heat"}
            onClick={() => setView("heat")}
          >
            Heatmap
          </button>
          <button
            aria-pressed={view === "neighborhoods"}
            onClick={() => setView("neighborhoods")}
          >
            Neighborhoods
          </button>
        </div>
      </div>

      {nbRows.length > 0 && (
        <div className="pad divide">
          <div className="nb-head">
            <div className="label" style={{ marginBottom: 0 }}>
              By neighborhood
            </div>
            <div
              className="nb-sort"
              role="group"
              aria-label="Sort neighborhoods"
            >
              <button
                aria-pressed={nbSort === "weighted"}
                onClick={() => handleNbSort("weighted")}
                title="Sort by severity-weighted incidents"
              >
                Severity
                {nbSort === "weighted" && (
                  <span className="sort-arrow">
                    {nbSortDir === "desc" ? " ↓" : " ↑"}
                  </span>
                )}
              </button>
              <button
                aria-pressed={nbSort === "count"}
                onClick={() => handleNbSort("count")}
                title="Sort by incident count"
              >
                Count
                {nbSort === "count" && (
                  <span className="sort-arrow">
                    {nbSortDir === "desc" ? " ↓" : " ↑"}
                  </span>
                )}
              </button>
            </div>
          </div>
          <ol className="nb-list">
            {nbRows.slice(0, nbLimit).map((r, i) => {
              const cat = r.top ? CAT_BY_ID[r.top] : null;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className="nb-row"
                    onClick={() => onFocusNb?.(r.id)}
                    title={cat ? `Top category: ${cat.label}` : undefined}
                  >
                    <span className="nb-rank">{i + 1}</span>
                    <span
                      className="nb-dot"
                      style={{
                        background: cat ? cat.color : "var(--muted-dim)",
                      }}
                    />
                    <span className="nb-name">{r.name}</span>
                    <span className="nb-count">{fmt(r.count)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {nbRows.length > nbLimit && (
            <button
              type="button"
              className="nb-more"
              onClick={() => setNbLimit((n) => n + 15)}
            >
              Show {Math.min(15, nbRows.length - nbLimit)} more
            </button>
          )}
        </div>
      )}

      <div className="pad divide">
        <footer>
          Live data from the Philadelphia Police Department via{" "}
          <a
            href="https://opendataphilly.org/datasets/crime-incidents/"
            target="_blank"
            rel="noopener"
          >
            OpenDataPhilly
          </a>
          . Locations are rounded to the block. Counts reflect reported
          incidents, not a measure of neighborhood safety.
        </footer>
      </div>
    </aside>
  );
}
