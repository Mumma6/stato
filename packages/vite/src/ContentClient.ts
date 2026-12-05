import { fileURLToPath } from "node:url"

export const contentClientIdentifier = "virtual:stato-content"
export const contentClientPlaceholder = "__STATO_CONTENT_CLIENT__"

/** Start inside the UI package so Vite optimizes the same bare Effect imports as its components. */
export const contentClientSource = (explorer?: string, httpApiExplorer?: string): string => {
  const entry = JSON.stringify(fileURLToPath(import.meta.resolve("@stato/ui/browser")))

  const schemaImport =
    explorer === undefined ? "" : `import definitions from ${JSON.stringify(explorer)};`
  const httpImport =
    httpApiExplorer === undefined
      ? ""
      : `import httpDefinitions from ${JSON.stringify(httpApiExplorer)};`

  return `import {launchContentBrowser} from ${entry};${schemaImport}${httpImport}launchContentBrowser(${explorer === undefined ? "{}" : "definitions"},${httpApiExplorer === undefined ? "{}" : "httpDefinitions"});`
}
