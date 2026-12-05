import { fileURLToPath } from "node:url"

/** Keep browser startup with the components and their shared optimized runtime. */
export const searchClientSource = (): string => {
  return `import { launchSearch } from ${JSON.stringify(fileURLToPath(import.meta.resolve("@stato/ui/search-browser")))}; launchSearch();`
}
