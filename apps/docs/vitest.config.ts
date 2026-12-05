import { plugin } from "@effect/doctest/Plugin"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [plugin()],
  test: { include: ["test/**/*.test.ts"], includeSource: ["content/**/*.md", "fixtures/**/*.ts"] },
})
