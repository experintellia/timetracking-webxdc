import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { buildXDC, mockWebxdc } from "@webxdc/vite-plugins";

//@ts-ignore
import packageJson from "./package.json";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    buildXDC({
      outFileName:
        (packageJson.name || "app") +
        "_" +
        (packageJson.version || "") +
        ".xdc",
      outDir: "dist-zip",
    }) /* mockWebxdc() because it doesn't currently work with hash based routing */,
  ],
  build: {
    // Delta Chat runs on phones whose browser engine gets no updates anymore.
    // This is only about syntax; "lib" in tsconfig.json is about functions.
    target: ["chrome87", "safari14"],
    chunkSizeWarningLimit: 600,
    cssMinify: false,
  },
});
