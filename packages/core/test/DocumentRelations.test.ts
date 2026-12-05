import { assert, it } from "@effect/vitest"
import { Array, Effect, HashMap, Option } from "effect"
import { buildDocumentIndex, type Document, linkedFromFor } from "../src/index.js"

const page = (id: string, route: string, links: ReadonlyArray<string> = []): Document => {
  return {
    id,
    source: `${id}.md`,
    route,
    metadata: { title: id },
    headings: [{ id: "overview", text: "Overview", level: 2 }],
    links: Array.map(links, (target) => {
      return { target, image: false }
    }),
    text: "Reading text",
  }
}

it.effect(
  "connects authored and generated documents by validated identity without duplicate or self links",
  () => {
    return Effect.gen(function* () {
      const schema = {
        ...page("schema", "/reference/person/", ["#overview"]),
        reference: "schema:Person",
      }
      const guide = {
        ...page("guide", "/guide/", [
          "@ref/schema:Person",
          "/reference/person/?mode=read#overview",
          "https://example.com",
          "/download.json",
        ]),
        metadata: { title: "Guide", description: "How to use a person." },
      }
      const api = page("api", "/reference/api/", ["@ref/schema:Person#overview"])
      const documents = [guide, schema, api]
      const index = yield* buildDocumentIndex(documents, {
        base: "/docs/",
        assets: ["/download.json"],
      })
      const related = linkedFromFor(index, schema.route)
      assert.lengthOf(related, 2)
      assert.sameMembers(
        Array.map(related, (document) => {
          return document.route
        }),
        [guide.route, api.route],
      )
      assert.strictEqual(related[0]?.draft, false)
      const resolved = Option.getOrThrow(HashMap.get(index.byId, "guide"))
      assert.strictEqual(resolved.links[0]?.documentId, "schema")
      assert.strictEqual(resolved.links[1]?.documentId, "schema")
      assert.isUndefined(resolved.links[2]?.documentId)
      assert.isUndefined(resolved.links[3]?.documentId)
      assert.deepEqual(linkedFromFor(index, "/missing/"), [])
      const reordered = yield* buildDocumentIndex(Array.reverse(documents), {
        base: "/elsewhere/",
        assets: ["/download.json"],
      })
      assert.deepEqual(linkedFromFor(reordered, schema.route), related)
    })
  },
)

it.effect(
  "uses the current publication set and visibly identifies development-only sources",
  () => {
    return Effect.gen(function* () {
      const target = page("target", "/target/")
      const published = page("published", "/published/", ["/target/"])
      const draft = {
        ...page("draft", "/draft/", ["/target/"]),
        metadata: { title: "Unpublished title", draft: true },
      }
      const production = yield* buildDocumentIndex([target, published, draft], { base: "/" })
      assert.deepEqual(
        Array.map(linkedFromFor(production, target.route), (document) => {
          return document.title
        }),
        ["published"],
      )
      const development = yield* buildDocumentIndex([target, published, draft], {
        base: "/",
        development: true,
      })
      assert.lengthOf(linkedFromFor(development, target.route), 2)
      assert.isTrue(
        Option.getOrThrow(
          Array.findFirst(linkedFromFor(development, target.route), (document) => {
            return document.title === "Unpublished title"
          }),
        ).draft,
      )
    })
  },
)

it.effect(
  "rebuilds relationships after reference moves, link edits and metadata changes without trusting stale IDs",
  () => {
    return Effect.gen(function* () {
      const reference = { ...page("person", "/old/"), reference: "schema:Person" }
      const guide = page("guide", "/guide/", ["@ref/schema:Person"])
      const old = yield* buildDocumentIndex([reference, guide], { base: "/" })
      const previous = Option.getOrThrow(HashMap.get(old.byId, guide.id))
      const moved = yield* buildDocumentIndex(
        [
          { ...reference, route: "/new/" },
          { ...previous, metadata: { title: "Updated guide", description: "Current explanation" } },
        ],
        { base: "/manual/" },
      )
      assert.deepEqual(linkedFromFor(moved, "/old/"), [])
      assert.strictEqual(linkedFromFor(moved, "/new/")[0]?.title, "Updated guide")
      assert.strictEqual(linkedFromFor(moved, "/new/")[0]?.description, "Current explanation")
      const edited = yield* buildDocumentIndex(
        [
          reference,
          {
            ...previous,
            links: [
              {
                target: "https://example.com",
                href: "/old/",
                image: false,
                documentId: reference.id,
              },
            ],
          },
        ],
        { base: "/" },
      )
      assert.deepEqual(linkedFromFor(edited, reference.route), [])
      assert.isUndefined(Option.getOrThrow(HashMap.get(edited.byId, guide.id)).links[0]?.documentId)
    })
  },
)
