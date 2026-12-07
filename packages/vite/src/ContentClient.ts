import { fileURLToPath } from "node:url"

export const contentClientIdentifier = "virtual:stato-content"
export const contentClientPlaceholder = "__STATO_CONTENT_CLIENT__"

/** Start inside the UI package so Vite optimizes the same bare Effect imports as its components. */
export const contentClientSource = (explorer?: string, httpApiExplorer?: string): string => {
  const entry = JSON.stringify(fileURLToPath(import.meta.resolve("@stato/ui/browser")))

  const clipboard = JSON.stringify(
    fileURLToPath(import.meta.resolve("@stato/ui/browser-clipboard")),
  )

  const searchShortcut = JSON.stringify(
    fileURLToPath(import.meta.resolve("@stato/ui/search-shortcut")),
  )

  const registry = (file: string | undefined, selector: string) => {
    return file === undefined
      ? "undefined"
      : `document.querySelector(${JSON.stringify(selector)}) ? (await import(${JSON.stringify(file)})).default : undefined`
  }

  return `import { enableCopyControls, enableMarkdownCopy } from ${clipboard};
import { enableSearchShortcut } from ${searchShortcut};
enableSearchShortcut(document);
enableMarkdownCopy(document);
if (document.querySelector("[data-stato-tabs], [data-stato-explorer], [data-stato-http-api]")) {
  const { launchContentBrowser } = await import(${entry});
  launchContentBrowser(${registry(explorer, "[data-stato-explorer]")}, ${registry(httpApiExplorer, "[data-stato-http-api]")});
} else {
  enableCopyControls(document);
}`
}
