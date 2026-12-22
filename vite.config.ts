import { defineConfig } from "vite";
// localhost counts as a secure context, which Web Bluetooth needs.
export default defineConfig({ server: { port: 5199, host: "localhost" }, build: { chunkSizeWarningLimit: 1500 } });
