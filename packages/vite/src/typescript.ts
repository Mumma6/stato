import * as NodePath from "@effect/platform-node/NodePath"
import type { TypeScriptSource } from "@stato/core"
import { MarkdownBody, markdownFacts } from "@stato/ui"
import { Effect } from "effect"
import { MarkdownParser } from "effect/ui/html"
import { ContentError } from "./content.js"

export const loadTypeScriptReference = Effect.fn("stato.loadTypeScriptReference")(function* (
  root: string,
  selection: TypeScriptSource,
) {
  const { generateTypeScriptReference } = yield* Effect.tryPromise({
    try: () => {
      return import("@stato/docgen/typescript")
    },
    catch: (cause) => {
      return new ContentError({
        source: selection.source,
        detail: `Cannot load TypeScript reference adapters. Install compatible @stato/docgen and its optional tooling. ${cause instanceof Error ? cause.message : String(cause)}`,
      })
    },
  })

  const generated = yield* generateTypeScriptReference(root, selection).pipe(
    Effect.provide(NodePath.layer),
    Effect.mapError((cause) => {
      return new ContentError({ source: selection.source, detail: cause.message })
    }),
  )

  const body = yield* Effect.try({
    try: () => {
      return MarkdownParser.parseMarkdown(generated.markdown, { islands: {} })
    },
    catch: (cause) => {
      return new ContentError({
        source: selection.source,
        detail: `Unsupported generated Markdown: ${cause instanceof Error ? cause.message : String(cause)}`,
      })
    },
  })

  return {
    document: {
      id: generated.id,
      source: generated.source,
      route: generated.route,
      metadata: generated.metadata,
      ...(selection.referenceSources === undefined
        ? {}
        : { referenceSources: selection.referenceSources }),
      ...markdownFacts(body),
    },
    body: new MarkdownBody({ document: body }),
    dependencies: generated.dependencies,
  }
})
