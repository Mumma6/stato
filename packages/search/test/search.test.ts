import { assert, it } from "@effect/vitest"
import { buildDocumentIndex } from "@stato/core"
import { Array, Effect } from "effect"
import { createSearchIndex, searchDocuments } from "../src/index.js"

it.effect(
  "searches the published index across sources, ranks titles and preserves base and heading URLs",
  () => {
    return Effect.gen(function* () {
      const index = yield* buildDocumentIndex(
        Array.map(
          [
            {
              id: "markdown:guide",
              title: "Schema guide",
              route: "/guide/",
              text: "Introduction",
              headings: [],
              draft: false,
            },
            {
              id: "schema:user",
              title: "User",
              route: "/user/",
              text: "Schema string fields",
              headings: [{ id: "fields", text: "Schema fields", level: 2 }],
              draft: false,
            },
            {
              id: "http-api:api",
              title: "API",
              route: "/api/",
              text: "Payload schema",
              headings: [],
              draft: false,
            },
            {
              id: "typescript:source",
              title: "Source",
              route: "/source/",
              text: "Schema helper",
              headings: [],
              draft: false,
            },
            {
              id: "draft",
              title: "Schema secret",
              route: "/draft/",
              text: "Secret",
              headings: [],
              draft: true,
            },
          ],
          (entry) => {
            return {
              ...entry,
              source: entry.id,
              metadata: { title: entry.title, draft: entry.draft },
              links: [],
            }
          },
        ),
        { base: "/docs/" },
      )

      const entries = createSearchIndex(index, "/docs/")

      const results = searchDocuments(entries, "SCHEMA")

      assert.strictEqual(results.length, 4)
      assert.strictEqual(results[0]?.url, "/docs/guide/")
      assert.strictEqual(results[1]?.url, "/docs/user/#fields")
      assert.deepEqual(
        Array.map(searchDocuments(entries, "schema fields"), (entry) => {
          return entry.title
        }),
        ["User"],
      )
      assert.deepEqual(searchDocuments(entries, "secret"), [])
      assert.deepEqual(searchDocuments(entries, "  "), [])
      assert.deepEqual(searchDocuments(entries, "unknown"), [])
      assert.strictEqual(searchDocuments(entries, "schema", 1).length, 1)
      assert.deepEqual(searchDocuments(entries, "schema", -1), [])
    })
  },
)
