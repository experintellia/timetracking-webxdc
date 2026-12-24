import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    dir: "e2e",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
