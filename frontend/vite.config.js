import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  plugins: [react(), {
    name: "local-pdfjs-resources",
    generateBundle() {
      const distribution = path.dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json")));
      for (const directory of ["cmaps", "standard_fonts", "wasm"]) {
        for (const filename of fs.readdirSync(path.join(distribution, directory))) {
          this.emitFile({ type: "asset", fileName: `pdfjs/${directory}/${filename}`,
            source: fs.readFileSync(path.join(distribution, directory, filename)) });
        }
      }
      this.emitFile({ type: "asset", fileName: "learnflow-logo.svg",
        source: fs.readFileSync(path.join(root, "public", "learnflow-logo.svg")) });
      this.emitFile({ type: "asset", fileName: "pdfjs/LICENSE",
        source: fs.readFileSync(path.join(distribution, "LICENSE")) });
    },
  }],
  base: "/assets/",
  build: {
    outDir: path.resolve(root, "../app/public/assets"),
    emptyOutDir: true,
    assetsDir: ".",
    rollupOptions: {
      output: {
        entryFileNames: "learning-app.js",
        chunkFileNames: "[name].js",
        assetFileNames: "[name][extname]",
        manualChunks(id) {
          if (id.includes("/node_modules/pdfjs-dist/")) return "pdfjs";
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react-vendor";
        },
      },
    },
  },
});
