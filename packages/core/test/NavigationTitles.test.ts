import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { buildDocumentIndex, type Document, decodeConfig } from "../src/index.js"

const document: Document = {
  id: "guide",
  source: "guides/start.md",
  route: "/guides/start/",
  metadata: { title: "Start" },
  headings: [],
  links: [],
  text: "Start here",
}

it.effect(
  "labels directories and page navigation without changing document titles or routes",
  () => {
    return Effect.gen(function* () {
      const config = yield* decodeConfig({
        site: { title: "Docs" },
        navigationTitles: { "/guides/": "Learn", "/guides/start/": "Quick start" },
      })
      const index = yield* buildDocumentIndex([document], {
        base: "/docs/",
        navigationTitles: config.navigationTitles,
      })
      assert.deepEqual(index.navigation, [
        {
          title: "Learn",
          directory: "/guides/",
          collapsed: false,
          children: [{ title: "Quick start", route: "/guides/start/", children: [] }],
        },
      ])
      assert.strictEqual(index.documents[0]?.metadata.title, "Start")
      const failure = yield* buildDocumentIndex([document], {
        base: "/",
        navigationTitles: { "/missing/": "Missing" },
      }).pipe(Effect.flip)
      assert.include(failure.message, "navigationTitles")
      yield* decodeConfig({ site: { title: "Docs" }, navigationTitles: { invalid: "Title" } }).pipe(
        Effect.flip,
      )
    })
  },
)
