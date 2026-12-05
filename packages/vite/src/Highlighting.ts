import { codeBlocks, MarkdownBody } from "@stato/ui"
import { Array, Effect } from "effect"
import { CodeHighlighter } from "./CodeHighlighter.js"
import { ContentError } from "./content.js"
import type { RenderablePage } from "./render.js"

export const highlightPages = Effect.fn("stato.highlightPages")(function* (
  pages: ReadonlyArray<RenderablePage>,
) {
  const hasCode = Array.some(pages, (page) => {
    return page.body._tag === "MarkdownBody" && codeBlocks(page.body.document.blocks).length > 0
  })

  if (!hasCode) {
    return pages
  }

  return yield* Effect.gen(function* () {
    const highlighter = yield* CodeHighlighter

    return yield* Effect.forEach(pages, (page) => {
      return Effect.gen(function* () {
        if (page.body._tag !== "MarkdownBody") {
          return page
        }

        const highlights = yield* highlighter.highlight(page.body.document).pipe(
          Effect.mapError((cause) => {
            return new ContentError({
              source: page.document.source,
              detail: `Cannot highlight code: ${String(cause.cause)}`,
            })
          }),
        )

        return { ...page, body: new MarkdownBody({ document: page.body.document, highlights }) }
      })
    })
  }).pipe(
    Effect.provide(CodeHighlighter.layer),
    Effect.mapError((cause) => {
      return cause instanceof ContentError
        ? cause
        : new ContentError({ source: "code highlighting", detail: String(cause.cause) })
    }),
  )
})
