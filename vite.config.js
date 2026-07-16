import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev we proxy requests to the Philadelphia Carto API through the Vite
// server. That means the browser only ever talks to localhost, so there is
// no cross-origin request to block. In a production build the app calls the
// API directly (the Carto endpoint sends permissive CORS headers, so that
// works from any deployed origin too).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/carto": {
        target: "https://phl.carto.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/carto/, ""),
      },
    },
  },
});
