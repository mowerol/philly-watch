# Philadelphia Incident Feed

An interactive map of recent Philadelphia Police incidents, pulled live from the
[OpenDataPhilly](https://opendataphilly.org/datasets/crime-incidents/) Carto SQL
API (`phl.carto.com`, table `incidents_part1_part2`).

## Run it

Requires Node 18+.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

## Build for deployment

```bash
npm run build      # outputs to ./dist
npm run preview    # serve the production build locally
```

## How the data works

- **Live query.** On load, and whenever you change the timeframe, the app runs
  a SQL query against the city's Carto endpoint for incidents in the selected
  window (7 / 14 / 30 days).
- **No CORS drama.** In dev, requests go through a Vite proxy (`/carto` ->
  `phl.carto.com`), so the browser only ever talks to localhost. In a
  production build the API is called directly; the endpoint sends permissive
  CORS headers, so that works from any origin.
- **Categories.** The raw `text_general_code` offense labels are bucketed into
  five families (violent, theft & property, drugs & alcohol, fraud & financial,
  quality of life & other) for color-coding and filtering. See
  `src/lib/categories.js`.
- **Caveats.** Locations are rounded to the hundred block by the city. The feed
  typically lags the current day by a couple of days. There is a 30,000-record
  cap per pull, so a 30-day citywide window can hit it.

## Structure

```
src/
  main.jsx                 entry, imports Leaflet CSS
  App.jsx                  state + data fetching + overlay
  index.css                all styling
  lib/
    api.js                 builds + runs the Carto SQL query
    categories.js          offense-code bucketing
  components/
    Sidebar.jsx            filters, counts, toggles
    CrimeMap.jsx           imperative Leaflet map (clusters + heatmap)
```

## Ideas to extend

- Filter by police district (`dc_dist`) or neighborhood.
- A "today" view or an incidents-per-day trend chart.
- A search box for a specific offense type.
