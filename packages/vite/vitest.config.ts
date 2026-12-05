import { defineConfig } from "vitest/config"

// Compilation fixtures own real Vite servers and TypeScript programs; bound their CPU/memory use.
export default defineConfig({ test: { maxWorkers: 1 } })
