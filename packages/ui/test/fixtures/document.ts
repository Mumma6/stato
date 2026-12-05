import { buildDocumentIndex, pageNavigationFor } from "@stato/core"
import { Array, Effect, Option } from "effect"
import { MarkdownParser } from "effect/ui/html"
import {
  ContentIslands,
  MarkdownBody,
  markdownFacts,
  validateContentComponents,
} from "../../src/index.js"
import markdown from "./document.md?raw"

/** Preview uses the same source-neutral index and UI components as static builds. */
export const loadDocumentFixture = Effect.fnUntraced(function* () {
  const body = yield* Effect.try(() => {
    return MarkdownParser.parseMarkdown(markdown, { islands: ContentIslands })
  })

  yield* validateContentComponents("document.md", body)

  const page = {
    id: "fixture:home",
    source: "document.md",
    route: "/",
    metadata: {
      title: "Documentation preview",
      description: "A local preview of Stato’s shared documentation components.",
    },
    ...markdownFacts(body),
  }

  const index = yield* buildDocumentIndex([page], { base: "/" })

  return {
    document: Option.getOrThrow(Array.head(index.documents)),
    body: new MarkdownBody({ document: body }),
    siteTitle: "Stato",
    home: "/",
    base: "/",
    sidebar: index.navigation,
    navigation: pageNavigationFor(index, "/"),
  }
})
