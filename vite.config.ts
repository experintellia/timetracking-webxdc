import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import { buildXDC, mockWebxdc } from "@webxdc/vite-plugins";

//@ts-ignore
import packageJson from "./package.json";

/** The app as a website: the browser does what the messenger does otherwise. */
const website = (): Plugin => ({
  name: "website",
  // after the files that end up in the bundle are known
  enforce: "post",
  transformIndexHtml: {
    order: "pre",
    handler: (html) =>
      html
        .replace(
          '<script src="/webxdc.js"></script>',
          '<script type="module" src="/web/webxdc.ts"></script>',
        )
        .replace("TimeTracking (webxdc)", "TimeTracking")
        .replace(
          "</head>",
          '<link rel="manifest" href="manifest.webmanifest" /></head>',
        ),
  },
  generateBundle(_, bundle) {
    const emit = (fileName: string, source: string) =>
      this.emitFile({ type: "asset", fileName, source });
    const manifest = JSON.stringify({
      name: "TimeTracking",
      start_url: "./",
      display: "standalone",
      icons: [{ src: "icon.png", sizes: "400x400", type: "image/png" }],
    });
    emit("manifest.webmanifest", manifest);

    const hash = createHash("sha256").update(manifest);
    for (const file of Object.values(bundle))
      hash.update(file.type === "chunk" ? file.code : file.source);
    for (const file of ["index.html", "public/icon.png", "web/sw.js"])
      hash.update(readFileSync(file));
    const files = [
      "./",
      "icon.png",
      "manifest.webmanifest",
      ...Object.keys(bundle).filter((name) => name.startsWith("assets/")),
    ];
    emit(
      "sw.js",
      readFileSync("web/sw.js", "utf8")
        .replace("self.__FILES__", JSON.stringify(files))
        .replace(
          "self.__VERSION__",
          JSON.stringify(hash.digest("hex").slice(0, 12)),
        ),
    );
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
