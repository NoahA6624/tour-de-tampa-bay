import { defineConfig } from "vitest/config";
// Riding uses the finished build on 5199. The development server on 5198 reloads the page on every edit, which would end a ride.
// localhost counts as a secure context, which Web Bluetooth needs.
export default defineConfig({ server: { port: 5198, host: "localhost" }, preview: { port: 5199, strictPort: true, host: "localhost" }, build: { chunkSizeWarningLimit: 1500 }, /* Whole races are simulated, and a busy computer takes its time. */ test: { testTimeout: 30000 } });
