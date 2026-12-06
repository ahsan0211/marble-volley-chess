import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: { chunkSizeWarningLimit: 1500 },
  // Bot runs simulate whole stages, which can exceed 5s when the suite runs in parallel.
  test: { environment: "node", testTimeout: 30000 },
} as Parameters<typeof defineConfig>[0]);
