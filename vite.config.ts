import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const { version } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "package.json"), "utf8"),
) as { version: string };
const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const versionDatePattern = new RegExp(`^## \\[?${escapedVersion}\\]? - (.+)$`);
const versionDate =
  readFileSync(resolve(import.meta.dirname, "CHANGELOG.md"), "utf8")
    .split(/\r?\n/)
    .map((line) => line.match(versionDatePattern)?.[1]?.trim())
    .find(Boolean) ?? null;

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_VERSION_DATE__: JSON.stringify(versionDate),
  },
  css: { postcss: {} },
  plugins: [react(), tailwindcss()],
  build: {
    emptyOutDir: true,
    sourcemap: false,
    // Large UI/motion bundles are acceptable for a bundled desktop app.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
      },
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom"))
            return "react";
          if (id.includes("node_modules/lucide-react")) return "icons";
          if (
            id.includes("node_modules/motion/") ||
            id.includes("node_modules/framer-motion") ||
            id.includes("node_modules/@kumix/ui/dist/components/motion") ||
            id.includes("node_modules/@kumix/ui/dist/components/custom")
          )
            return "motion";
          if (id.includes("node_modules/@kumix") || id.includes("node_modules/@base-ui"))
            return "ui";
        },
      },
    },
  },
  server: {
    port: 8000,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/target/**"],
    },
  },
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
});
