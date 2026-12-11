import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The page builds into dist/, which the Worker (worker/index.js) serves as static assets.
// `npm run dev` runs only the page and sends /api and /go to the deployed Worker;
// `npm run preview` builds and runs the Worker itself locally.
const LIVE = "https://valorant-pro-trackers.araise197.workers.dev";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // flag-icons' SVGs stay separate files (fetched per flag shown) instead of inlined into the CSS
    assetsInlineLimit: (file) => (file.includes("flag-icons") ? false : undefined),
  },
  server: {
    proxy: {
      "/api": { target: LIVE, changeOrigin: true },
      "/go": { target: LIVE, changeOrigin: true },
    },
  },
});
