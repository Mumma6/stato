import type { IncomingMessage, ServerResponse } from "node:http"
import { Array, HashSet } from "effect"

/** Installed after Vite's normal modules, public assets and HTML handling. */
export const notFoundMiddleware = (
  html: () => string | undefined,
  existingHtml: ReadonlyArray<string> = [],
) => {
  const files = HashSet.fromIterable(
    Array.map(existingHtml, (file) => {
      return `/${file}`
    }),
  )

  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return next()
    }

    // Vite has resolved directory requests, but its final HTML middleware runs next.
    const pathname = request.url?.split("?")[0] ?? ""

    const directoryPage = `${pathname}/index.html`

    if (!pathname.endsWith("/") && HashSet.has(files, directoryPage)) {
      request.url = request.url?.replace(pathname, directoryPage)

      return next()
    }

    if (HashSet.has(files, pathname)) {
      return next()
    }

    const content = html()

    if (content === undefined) {
      return next()
    }

    response.statusCode = 404
    response.setHeader("Content-Type", "text/html; charset=utf-8")
    response.setHeader("Cache-Control", "no-cache")
    response.end(request.method === "HEAD" ? undefined : content)
  }
}
