import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Proxy Assemblée Nationale to sidestep CORS in dev.
      "/an": {
        target: "https://www.assemblee-nationale.fr",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/an/, "")
      },
      "/senat": {
        target: "https://data.senat.fr",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/senat/, "")
      },
      "/senat-html": {
        target: "https://www.senat.fr",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/senat-html/, "")
      }
    }
  }
});
