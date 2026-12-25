import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import { buildXDC, mockWebxdc } from "@webxdc/vite-plugins";

//@ts-ignore
import packageJson from "./package.json";

/** The app as a website: the browser does what the messenger does otherwise. */
const website = (): Plugin => ({
  name: "website",
  transformIndexHtml: {
    order: "pre",
    handler: (html) =>
      html
        .replace(
          '<script src="/webxdc.js"></script>',
          '<script type="module" src="/web/webxdc.ts"></script>',
        )
        .replace("TimeTracking (webxdc)", "TimeTracking"),
  },
});

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  // the website can be in a folder, like on GitHub Pages
  base: mode === "web" ? "./" : "/",
  plugins: [
    react(),
    mode === "web"
      ? website()
      : buildXDC({
          outFileName:
            (packageJson.name || "app") +
            "_" +
            (packageJson.version || "") +
            ".xdc",
          outDir: "dist-zip",
        }) /* mockWebxdc() because it doesn't currently work with hash based routing */,
  ],
  build: {
    outDir: mode === "web" ? "dist-web" : "dist",
    // Delta Chat runs on phones whose browser engine gets no updates anymore.
    // This is only about syntax; "lib" in tsconfig.json is about functions.
    target: ["chrome87", "safari14"],
    chunkSizeWarningLimit: 600,
    cssMinify: false,
  },
}));
