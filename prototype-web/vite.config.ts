import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname),
    },
  },
  server: {
    // The native iOS project is generated and prepared from this folder; it is
    // not part of the web bundle and must not be watched (font files are
    // locked by the build tools on Windows).
    watch: {
      ignored: ["**/ios/**"],
    },
  },
  build: {
    // The Stockfish Worker and its .wasm stay as separate files in public/.
    assetsInlineLimit: 0,
  },
});
