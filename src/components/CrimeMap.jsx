import { useEffect, useMemo, useRef, useState } from "react";
import Map, {
  Layer,
  NavigationControl,
  Popup,
  Source,
} from "react-map-gl/maplibre";
import { CAT_BY_ID, CATEGORIES } from "../lib/categories.js";

const INITIAL_VIEW = { longitude: -75.1652, latitude: 39.9526, zoom: 11 };

// MapTiler API key. Priority order:
//   1. `VITE_MAPTILER_KEY` in a `.env.local` file at the project root (preferred).
//   2. The `DEFAULT_MAPTILER_KEY` constant below.
// MapTiler keys are meant to be embedded client-side; restrict them by URL in
// the MapTiler dashboard so a leaked key can't be used elsewhere.
const DEFAULT_MAPTILER_KEY = "jHeFNlU59A2qFRvewtbc";
const MAPTILER_KEY =
  import.meta.env.VITE_MAPTILER_KEY ||
  (DEFAULT_MAPTILER_KEY.startsWith("PASTE_") ? "" : DEFAULT_MAPTILER_KEY);

const mtStyle = (id) =>
  `https://api.maptiler.com/maps/${id}/style.json?key=${MAPTILER_KEY}`;

const BASEMAPS = [
  { id: "satellite", label: "Satellite", styleId: "hybrid" },
  { id: "streets", label: "Streets", styleId: "streets-v2" },
  { id: "dark", label: "Dark", styleId: "streets-v2-dark" },
];
const BASEMAP_BY_ID = Object.fromEntries(BASEMAPS.map((b) => [b.id, b]));

const POINTS_SOURCE_ID = "incidents-points-src";
const CLUSTER_SOURCE_ID = "incidents-cluster-src";
const NB_SOURCE_ID = "neighborhoods-src";
const POINT_LAYER_ID = "incidents-points";
const CLUSTER_LAYER_ID = "incidents-clusters";
const CLUSTER_COUNT_LAYER_ID = "incidents-cluster-count";
const NB_FILL_ID = "neighborhoods-fill";
const NB_LINE_ID = "neighborhoods-line";

// The `case`/`feature-state` blocks let us bump the radius and stroke of the
// hovered point or cluster without re-rendering the whole layer.
const POINT_LAYER = {
  id: POINT_LAYER_ID,
  type: "circle",
  source: POINTS_SOURCE_ID,
  // Clusters run through zoom 14; hand off to individual points at 14+.
  minzoom: 14,
  paint: {
    "circle-radius": [
      "interpolate",
      ["linear"],
      ["zoom"],
      10,
      ["case", ["boolean", ["feature-state", "hover"], false], 6, 3],
      14,
      ["case", ["boolean", ["feature-state", "hover"], false], 8, 5],
      17,
      ["case", ["boolean", ["feature-state", "hover"], false], 11, 8],
    ],
    "circle-color": ["get", "color"],
    "circle-opacity": 0.9,
    "circle-stroke-color": [
      "case",
      ["boolean", ["feature-state", "hover"], false],
      "#eaf1fb",
      "#0a0f18",
    ],
    "circle-stroke-width": [
      "case",
      ["boolean", ["feature-state", "hover"], false],
      2,
      0.6,
    ],
    "circle-stroke-opacity": 0.95,
  },
};

const CLUSTER_LAYER = {
  id: CLUSTER_LAYER_ID,
  type: "circle",
  source: CLUSTER_SOURCE_ID,
  filter: ["has", "point_count"],
  paint: {
    "circle-color": "rgba(75, 143, 224, 0.55)",
    "circle-stroke-color": [
      "case",
      ["boolean", ["feature-state", "hover"], false],
      "#eaf1fb",
      "rgba(75, 143, 224, 0.9)",
    ],
    "circle-stroke-width": [
      "case",
      ["boolean", ["feature-state", "hover"], false],
      3,
      1.5,
    ],
    "circle-radius": [
      "step",
      ["get", "point_count"],
      14,
      10,
      18,
      50,
      22,
      200,
      28,
      500,
      34,
    ],
  },
};

const CLUSTER_COUNT_LAYER = {
  id: CLUSTER_COUNT_LAYER_ID,
  type: "symbol",
  source: CLUSTER_SOURCE_ID,
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    "text-font": ["Open Sans Semibold", "Noto Sans Regular"],
    "text-size": 12,
    "text-allow-overlap": true,
  },
  paint: {
    "text-color": "#eaf1fb",
  },
};

const HEAT_LAYER = {
  id: "incidents-heat",
  type: "heatmap",
  source: POINTS_SOURCE_ID,
  // Fade out at high zoom so individual points can take over.
  maxzoom: 16,
  paint: {
    // Weight per point comes from category severity (violent = 1.0,
    // fraud/other much lower). With ~30k features on the map this keeps
    // hotspots meaningful instead of "the whole city is red".
    "heatmap-weight": [
      "interpolate",
      ["linear"],
      ["get", "weight"],
      0,
      0,
      1,
      0.8,
    ],
    // Kernels multiply once they overlap, so keep intensity conservative.
    "heatmap-intensity": [
      "interpolate",
      ["linear"],
      ["zoom"],
      8,
      0.4,
      11,
      0.8,
      14,
      1.4,
    ],
    // Smaller radius = tighter blobs = readable structure.
    "heatmap-radius": [
      "interpolate",
      ["linear"],
      ["zoom"],
      8,
      4,
      11,
      10,
      14,
      18,
      16,
      24,
    ],
    // Fade the heatmap out as we approach the zoom where dots take over.
    "heatmap-opacity": [
      "interpolate",
      ["linear"],
      ["zoom"],
      8,
      0.85,
      14,
      0.7,
      16,
      0,
    ],
    // Ramp reserves red for real hotspots; low density fades to transparent
    // navy so light-crime areas visibly stay cool.
    "heatmap-color": [
      "interpolate",
      ["linear"],
      ["heatmap-density"],
      0,
      "rgba(20, 40, 80, 0)",
      0.15,
      "rgba(75, 143, 224, 0.55)",
      0.35,
      "#4b8fe0",
      0.55,
      "#5fb37a",
      0.75,
      "#e8b84b",
      0.9,
      "#e5533d",
      1.0,
      "#ff2d1a",
    ],
  },
};

// Neighborhood choropleth. Fill color is driven by `feature-state.norm`, a
// 0..1 value set at runtime once we've aggregated records into polygons.
const NB_FILL_LAYER = {
  id: NB_FILL_ID,
  type: "fill",
  source: NB_SOURCE_ID,
  paint: {
    "fill-color": [
      "interpolate",
      ["linear"],
      ["coalesce", ["feature-state", "norm"], 0],
      0,
      "rgba(75, 143, 224, 0)",
      0.001,
      "rgba(75, 143, 224, 0.22)",
      0.25,
      "rgba(95, 179, 122, 0.4)",
      0.5,
      "rgba(232, 184, 75, 0.55)",
      0.75,
      "rgba(229, 83, 61, 0.68)",
      1.0,
      "rgba(255, 45, 26, 0.82)",
    ],
    // Full color at low/mid zoom, then fade so individual points can read
    // cleanly once they appear (POINT_LAYER's minzoom is 14).
    "fill-opacity": [
      "interpolate",
      ["linear"],
      ["zoom"],
      13,
      ["case", ["boolean", ["feature-state", "hover"], false], 0.95, 0.85],
      15,
      ["case", ["boolean", ["feature-state", "hover"], false], 0.55, 0.4],
      17,
      ["case", ["boolean", ["feature-state", "hover"], false], 0.35, 0.2],
    ],
  },
};

const NB_LINE_LAYER = {
  id: NB_LINE_ID,
  type: "line",
  source: NB_SOURCE_ID,
  paint: {
    "line-color": [
      "case",
      ["boolean", ["feature-state", "hover"], false],
      "#eaf1fb",
      "rgba(234, 241, 251, 0.35)",
    ],
    "line-width": [
      "case",
      ["boolean", ["feature-state", "hover"], false],
      2.5,
      0.7,
    ],
  },
};

function titleCase(s) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

// Combine YYYY-MM-DD + HH:MM into a Date. The Philly feed reports local
// (Philadelphia) time, so we parse as local — good enough for a US-East user
// base and avoids a timezone dependency.
function toDate(d) {
  if (!d?.date) return null;
  const dt = new Date(`${d.date}T${d.time || "00:00"}:00`);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

const WHEN_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatWhen(d) {
  const dt = toDate(d);
  if (!dt) return [d.date, d.time].filter(Boolean).join(" \u00b7 ");
  return WHEN_FMT.format(dt);
}

function relativeAge(d) {
  const dt = toDate(d);
  if (!dt) return "";
  const diffMs = Date.now() - dt.getTime();
  if (diffMs < 0) return "";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return mins <= 1 ? "just now" : `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

function toFeatureCollection(records, active) {
  return {
    type: "FeatureCollection",
    features: records
      .filter((d) => active[d.cat])
      .map((d) => ({
        type: "Feature",
        id: d.id, // enables feature-state hover + stable identity
        geometry: { type: "Point", coordinates: [d.lng, d.lat] },
        properties: {
          id: d.id, // duplicated here so `promoteId: 'id'` picks it up post-clustering
          cat: d.cat,
          color: CAT_BY_ID[d.cat].color,
          weight: CAT_BY_ID[d.cat].weight ?? 0.3,
          type: d.type,
          date: d.date,
          time: d.time,
          block: d.block,
        },
      })),
  };
}

function PopupBody({ d }) {
  const cat = CAT_BY_ID[d.cat];
  const when = formatWhen(d);
  const rel = relativeAge(d);
  return (
    <>
      <div className="pop-type">{d.type}</div>
      <div className="pop-cat">
        <span className="swatch" style={{ background: cat.color }} />
        {cat.label}
      </div>
      {when && (
        <div className="pop-row">
          <b>{when}</b>
          {rel && <span className="pop-rel">{" \u00b7 " + rel}</span>}
        </div>
      )}
      {d.block && <div className="pop-row">{titleCase(d.block)}</div>}
    </>
  );
}

function NeighborhoodPopupBody({ nb }) {
  // Sort categories by their per-neighborhood count, descending, and drop
  // zero-count buckets so we don't show empty rows.
  const rows = CATEGORIES.map((c) => ({
    ...c,
    n: nb.byCat?.[c.id] || 0,
  }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  return (
    <>
      <div className="pop-type">{nb.name}</div>
      <div className="pop-row">
        <b>{nb.count.toLocaleString("en-US")}</b>
        <span className="pop-rel">{" incidents in view"}</span>
      </div>
      {rows.length > 0 && (
        <div className="pop-nb-rows">
          {rows.map((r) => (
            <div className="pop-nb-row" key={r.id}>
              <span className="swatch" style={{ background: r.color }} />
              <span className="pop-nb-label">{r.label}</span>
              <span className="pop-nb-n">{r.n}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function CrimeMap({
  records,
  view,
  active,
  neighborhoods,
  nbAggregate,
  focusRequest,
}) {
  const data = useMemo(
    () => toFeatureCollection(records, active),
    [records, active],
  );
  const [basemap, setBasemap] = useState("satellite");
  const [selected, setSelected] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [selectedNb, setSelectedNb] = useState(null);
  const mapRef = useRef(null);
  const hoveredIdRef = useRef(null);

  const isPoints = view === "points";
  const isHeat = view === "heat";
  const isNb = view === "neighborhoods";

  // Push aggregated stats into feature-state so the fill's color expression
  // can read `feature-state.norm`. Feature-state gets wiped on style changes,
  // so we re-apply after basemap swaps too. We wait for `sourcedata` if the
  // source isn't attached yet (React and MapLibre don't guarantee ordering).
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !isNb || !nbAggregate) return;
    const { stats, max } = nbAggregate;
    const apply = () => {
      if (!map.getSource(NB_SOURCE_ID)) return false;
      for (const [id, s] of stats) {
        map.setFeatureState(
          { source: NB_SOURCE_ID, id },
          { norm: max ? s.weighted / max : 0 },
        );
      }
      return true;
    };
    if (apply()) return;
    const onSourceData = (e) => {
      if (e.sourceId === NB_SOURCE_ID && e.isSourceLoaded) {
        if (apply()) map.off("sourcedata", onSourceData);
      }
    };
    map.on("sourcedata", onSourceData);
    return () => map.off("sourcedata", onSourceData);
  }, [nbAggregate, isNb, basemap]);

  // Sidebar row click → zoom + popover. `focusRequest` includes a nonce so
  // clicking the same row twice re-triggers the zoom.
  useEffect(() => {
    if (!focusRequest || !neighborhoods) return;
    const map = mapRef.current?.getMap();
    const item = neighborhoods.index.find((x) => x.id === focusRequest.id);
    if (!map || !item) return;
    const [minX, minY, maxX, maxY] = item.bbox;
    map.fitBounds(
      [
        [minX, minY],
        [maxX, maxY],
      ],
      { padding: 60, maxZoom: 15, duration: 700 },
    );
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const stats = nbAggregate?.stats.get(item.id) || {
      count: 0,
      weighted: 0,
      byCat: {},
    };
    setSelectedNb({
      id: item.id,
      name: item.name,
      lng: cx,
      lat: cy,
      ...stats,
    });
    setSelected(null);
  }, [focusRequest, neighborhoods, nbAggregate]);

  // Style change wipes MapLibre's feature-state, so clear our React mirror
  // of it too. Prevents a stale "hovered" ring drifting to the wrong point.
  useEffect(() => {
    hoveredIdRef.current = null;
    setHovered(null);
    setSelected(null);
  }, [basemap]);

  const setFeatureHover = (feature) => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    const nextId = feature?.id ?? null;
    let nextSource = null;
    if (feature) {
      if (feature.layer?.id === CLUSTER_LAYER_ID)
        nextSource = CLUSTER_SOURCE_ID;
      else if (feature.layer?.id === NB_FILL_ID) nextSource = NB_SOURCE_ID;
      else nextSource = POINTS_SOURCE_ID;
    }
    const prevId = hoveredIdRef.current?.id ?? null;
    const prevSource = hoveredIdRef.current?.source ?? null;
    if (prevId === nextId && prevSource === nextSource) return;
    if (prevId != null && prevSource) {
      try {
        map.removeFeatureState({ source: prevSource, id: prevId }, "hover");
      } catch {
        /* source may not exist yet during style transitions */
      }
    }
    if (nextId != null) {
      try {
        map.setFeatureState(
          { source: nextSource, id: nextId },
          { hover: true },
        );
      } catch {
        /* ditto */
      }
    }
    hoveredIdRef.current =
      nextId == null ? null : { id: nextId, source: nextSource };
  };

  const handleMouseMove = (e) => {
    const f = e.features?.[0];
    if (!f) {
      setFeatureHover(null);
      setHovered(null);
      return;
    }
    setFeatureHover(f);
    // Neighborhood + cluster features draw their own visual state; no popup.
    if (f.layer?.id === NB_FILL_ID || f.properties?.cluster) {
      setHovered(null);
      return;
    }
    const [lng, lat] = f.geometry.coordinates;
    setHovered({ id: f.id, lng, lat, ...f.properties });
  };

  const handleMouseLeave = () => {
    setFeatureHover(null);
    setHovered(null);
  };

  const zoomToCluster = async (f) => {
    const map = mapRef.current?.getMap();
    const src = map?.getSource(CLUSTER_SOURCE_ID);
    if (!map || !src) return;
    const clusterId = f.properties.cluster_id;
    const [cx, cy] = f.geometry.coordinates;

    let expansionZoom;
    try {
      // maplibre-gl v4 returns a Promise here (the callback signature was removed).
      expansionZoom = await src.getClusterExpansionZoom(clusterId);
    } catch {
      return;
    }

    const currentZoom = map.getZoom();
    // If expansion won't materially change the zoom (usually because we're
    // already past clusterMaxZoom and the leaves are coincident), fall back
    // to fitting the leaf bounds so the click always feels like progress.
    if (expansionZoom <= currentZoom + 0.25) {
      let leaves;
      try {
        leaves = await src.getClusterLeaves(clusterId, Infinity, 0);
      } catch {
        return;
      }
      if (!leaves?.length) return;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const leaf of leaves) {
        const [lng, lat] = leaf.geometry.coordinates;
        if (lng < minX) minX = lng;
        if (lat < minY) minY = lat;
        if (lng > maxX) maxX = lng;
        if (lat > maxY) maxY = lat;
      }
      if (minX === maxX && minY === maxY) {
        map.flyTo({ center: [minX, minY], zoom: 18, speed: 1.4 });
      } else {
        map.fitBounds(
          [
            [minX, minY],
            [maxX, maxY],
          ],
          { padding: 60, maxZoom: 17, duration: 700 },
        );
      }
      return;
    }
    map.flyTo({ center: [cx, cy], zoom: expansionZoom, speed: 1.4 });
  };

  const handleClick = (e) => {
    const f = e.features?.[0];
    if (!f) {
      setSelected(null);
      setSelectedNb(null);
      return;
    }
    if (f.properties?.cluster) {
      zoomToCluster(f);
      return;
    }
    if (f.layer?.id === NB_FILL_ID) {
      const map = mapRef.current?.getMap();
      if (!map || !neighborhoods) return;
      const nbId = f.id;
      const item = neighborhoods.index.find((x) => x.id === nbId);
      if (!item) return;
      const [minX, minY, maxX, maxY] = item.bbox;
      map.fitBounds(
        [
          [minX, minY],
          [maxX, maxY],
        ],
        { padding: 60, maxZoom: 15, duration: 700 },
      );
      // Anchor the popover at the polygon centroid-ish (bbox center is fine).
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const stats = nbAggregate?.stats.get(nbId) || {
        count: 0,
        weighted: 0,
        byCat: {},
      };
      setSelectedNb({
        id: nbId,
        name: f.properties.name,
        lng: cx,
        lat: cy,
        ...stats,
      });
      setSelected(null);
      return;
    }
    const [lng, lat] = f.geometry.coordinates;
    setSelected({ id: f.id, lng, lat, ...f.properties });
    setSelectedNb(null);
    setHovered(null);
  };

  const interactiveLayerIds = [
    ...(isPoints ? [POINT_LAYER_ID, CLUSTER_LAYER_ID] : []),
    ...(isNb ? [POINT_LAYER_ID, NB_FILL_ID] : []),
  ];

  const showHover =
    (isPoints || isNb) && hovered && (!selected || selected.id !== hovered.id);

  if (!MAPTILER_KEY) {
    return (
      <div className="map-key-missing">
        <strong>MapTiler key missing.</strong>
        <p>
          Either paste your key into <code>DEFAULT_MAPTILER_KEY</code> at the
          top of <code>src/components/CrimeMap.jsx</code>, or set{" "}
          <code>VITE_MAPTILER_KEY</code> in <code>.env.local</code>.
        </p>
        <p>
          Grab a free key at{" "}
          <a
            href="https://cloud.maptiler.com/account/keys/"
            target="_blank"
            rel="noreferrer"
          >
            cloud.maptiler.com
          </a>
          , then restart <code>npm run dev</code>.
        </p>
      </div>
    );
  }

  return (
    <>
      <Map
        ref={mapRef}
        initialViewState={INITIAL_VIEW}
        mapStyle={mtStyle(BASEMAP_BY_ID[basemap].styleId)}
        style={{ position: "absolute", inset: 0 }}
        interactiveLayerIds={interactiveLayerIds}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        cursor={hovered || selected ? "pointer" : "grab"}
      >
        <NavigationControl position="top-right" showCompass={false} />
        {isNb && neighborhoods && (
          <Source
            id={NB_SOURCE_ID}
            type="geojson"
            data={neighborhoods.collection}
          >
            <Layer {...NB_FILL_LAYER} />
            <Layer {...NB_LINE_LAYER} />
          </Source>
        )}
        <Source id={POINTS_SOURCE_ID} type="geojson" data={data} promoteId="id">
          <Layer
            {...POINT_LAYER}
            layout={{
              visibility: isPoints || isNb ? "visible" : "none",
            }}
          />
          <Layer
            {...HEAT_LAYER}
            layout={{ visibility: isHeat ? "visible" : "none" }}
          />
        </Source>
        {isPoints && (
          <Source
            id={CLUSTER_SOURCE_ID}
            type="geojson"
            data={data}
            cluster
            clusterRadius={46}
            clusterMaxZoom={14}
          >
            <Layer {...CLUSTER_LAYER} />
            <Layer {...CLUSTER_COUNT_LAYER} />
          </Source>
        )}
        {selected && (isPoints || isNb) && (
          <Popup
            longitude={selected.lng}
            latitude={selected.lat}
            anchor="bottom"
            onClose={() => setSelected(null)}
            closeOnClick={false}
            maxWidth="260px"
          >
            <PopupBody d={selected} />
          </Popup>
        )}
        {selectedNb && isNb && (
          <Popup
            longitude={selectedNb.lng}
            latitude={selectedNb.lat}
            anchor="bottom"
            onClose={() => setSelectedNb(null)}
            closeOnClick={false}
            maxWidth="280px"
          >
            <NeighborhoodPopupBody nb={selectedNb} />
          </Popup>
        )}
        {showHover && (
          <Popup
            longitude={hovered.lng}
            latitude={hovered.lat}
            anchor="bottom"
            offset={12}
            closeButton={false}
            closeOnClick={false}
            className="pop-hover"
          >
            <span
              className="pop-hover-swatch"
              style={{ background: hovered.color }}
            />
            {hovered.type}
          </Popup>
        )}
      </Map>
      <div className="basemap-switcher" role="group" aria-label="Basemap">
        {BASEMAPS.map((b) => (
          <button
            key={b.id}
            type="button"
            aria-pressed={basemap === b.id}
            onClick={() => setBasemap(b.id)}
          >
            {b.label}
          </button>
        ))}
      </div>
    </>
  );
}
