import { Array } from "effect"
import type { Document } from "./Document.js"

export const hasTableOfContents = (document: Document) => {
  return (
    document.metadata.layout !== "landing" &&
    Array.some(document.headings, (heading) => {
      return heading.level === 2 || heading.level === 3
    })
  )
}

export const layoutAnchorsFor = (document: Document): ReadonlyArray<string> => {
  return [
    "content",
    "top",
    ...(document.metadata.layout === "landing" ? [] : ["sidebar"]),
    ...(hasTableOfContents(document) ? ["toc"] : []),
    ...(document.tocTitleId === undefined ? [] : [document.tocTitleId]),
  ]
}

export const documentAnchorsFor = (document: Document): ReadonlyArray<string> => {
  return [
    ...layoutAnchorsFor(document),
    ...Array.flatMap(document.headings, (heading) => {
      return [
        heading.id,
        ...(heading.aliases ?? []),
        ...Array.flatMap(heading.declarations ?? [], (declaration) => {
          return declaration.id === undefined ? [] : [declaration.id]
        }),
      ]
    }),
  ]
}
