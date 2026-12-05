import { assert, it } from "@effect/vitest"
import { Array, Effect } from "effect"
import { buildDocumentIndex, type Document, pageNavigationFor } from "../src/index.js"

const document = (route: string, title: string, draft = false): Document => {
  return {
    id: route,
    route,
    source: route,
    metadata: { title, draft },
    headings: [],
    links: [],
    text: title,
  }
}

it.effect(
  "derives breadcrumbs and adjacent pages in published sidebar order across sources",
  () => {
    return Effect.gen(function* () {
      const index = yield* buildDocumentIndex(
        [
          document("/", "Home"),
          document("/guide/start/", "Start"),
          document("/reference/schema/", "Schema"),
          document("/guide/draft/", "Draft", true),
        ],
        { base: "/docs/" },
      )

      const navigation = pageNavigationFor(index, "/guide/start/")

      assert.deepEqual(
        Array.map(navigation.breadcrumbs, (entry) => {
          return [entry.title, entry.route]
        }),
        [
          ["Home", "/"],
          ["guide", undefined],
          ["Start", "/guide/start/"],
        ],
      )
      assert.strictEqual(navigation.previous?.title, "Home")
      assert.strictEqual(navigation.next?.title, "Schema")
      assert.isUndefined(pageNavigationFor(index, "/").previous)
      assert.isUndefined(pageNavigationFor(index, "/reference/schema/").next)
      assert.deepEqual(pageNavigationFor(index, "/missing/").breadcrumbs, [])
    })
  },
)
