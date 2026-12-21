import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import dataSrc from "../plugin/vite-plugin-data-src/src/index.ts";

export default defineConfig({
  plugins: [dataSrc(), react()],
  server: { port: 5173 },
});
