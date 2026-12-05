import type { Document } from "@stato/core"
import { Array, HashMap, Option } from "effect"

export const aliasClient = {
  fileName: "stato-page-alias.js",
  contentType: "text/javascript; charset=utf-8",
  content:
    "location.replace(document.currentScript.dataset.page + location.search + location.hash);",
}

/** Keep the actual page at old addresses for static hosts and readers without JavaScript. */
export const pageAliasOutput = <Resource extends { readonly fileName: string }>(
  aliases: {
    readonly pages: HashMap.HashMap<string, Document>
    readonly resources: HashMap.HashMap<string, string>
  },
  pages: ReadonlyArray<{ readonly fileName: string; readonly html: string }>,
  downloads: ReadonlyArray<Resource>,
  base: string,
  enhance: boolean,
) => {
  if (HashMap.size(aliases.pages) === 0) {
    return { pages: [], resources: [] }
  }
  const byFile = HashMap.fromIterable(
    Array.map(pages, (page) => {
      return [page.fileName, page.html] as const
    }),
  )
  const byDownload = HashMap.fromIterable(
    Array.map(downloads, (resource) => {
      return [resource.fileName, resource] as const
    }),
  )
  const copies = Array.map(Array.fromIterable(aliases.pages), ([route, document]) => {
    const file = document.route.slice(1)
    const html = Option.getOrThrow(HashMap.get(byFile, `${file}index.html`))
    const script = `<script src="${base}${aliasClient.fileName}" data-page="${base}${file}"></script>`
    return {
      fileName: `${route.slice(1)}index.html`,
      html: enhance ? html.replace("</head>", `${script}</head>`) : html,
    }
  })
  const resources = Array.map(Array.fromIterable(aliases.resources), ([route, canonical]) => {
    return {
      ...Option.getOrThrow(HashMap.get(byDownload, canonical.slice(1))),
      fileName: route.slice(1),
    }
  })
  return { pages: copies, resources: [...resources, ...(enhance ? [aliasClient] : [])] }
}
