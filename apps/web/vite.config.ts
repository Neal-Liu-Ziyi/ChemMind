import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/v2/",
  plugins: [react()],
  build: {
    outDir: "dist",
    // Keep the currently served hashed assets available during live verification
    // builds. Full application startup uses the explicit clean build command.
    emptyOutDir: false,
    sourcemap: true
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:4173"
    }
  }
});
