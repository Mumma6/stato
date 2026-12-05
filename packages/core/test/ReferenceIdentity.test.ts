import { assert, it } from "@effect/vitest"
import { Array, Effect, HashMap, Option } from "effect"
import { allocateHeadings, buildDocumentIndex, type Document } from "../src/index.js"

const schemaPage = (route: string, draft = false): Document => {
  return {
    id: "source-specific-id",
    reference: "schema:User",
    source: "definitions.ts#User",
    route,
    metadata: { title: "A different display title", draft },
    headings: allocateHeadings([{ text: "Fields", level: 2 }]),
    links: [],
    text: "User fields",
  }
}

const guide: Document = {
  id: "guide",
  source: "guide.md",
  route: "/guide/",
  metadata: { title: "Guide" },
  headings: [],
  links: [{ target: "@ref/schema:User#fields", image: false }],
  text: "Guide",
}

it.effect(
  "resolves stable references through route changes, anchors, bases and draft publication",
  () => {
    return Effect.gen(function* () {
      yield* Effect.forEach(["/user/", "/new-location/"], (route) => {
        return Effect.gen(function* () {
          const index = yield* buildDocumentIndex([guide, schemaPage(route)], { base: "/docs/" })
          assert.strictEqual(
            Option.getOrThrow(HashMap.get(index.byRoute, "/guide/")).links[0]?.href,
            `/docs${route}#fields`,
          )
          assert.strictEqual(
            Option.getOrThrow(HashMap.get(index.byReference, "schema:User")).route,
            route,
          )
        })
      })

      const production = yield* buildDocumentIndex([guide, schemaPage("/user/", true)], {
        base: "/",
      }).pipe(Effect.flip)
      assert.isTrue(
        Array.some(production.diagnostics, (diagnostic) => {
          return diagnostic.kind === "draft" && diagnostic.target === "@ref/schema:User#fields"
        }),
      )
      const preview = yield* buildDocumentIndex([schemaPage("/user/", true)], {
        base: "/",
        development: true,
      })
      assert.isTrue(HashMap.has(preview.byReference, "schema:User"))
      const published = yield* buildDocumentIndex([schemaPage("/user/", true)], { base: "/" })
      assert.isFalse(HashMap.has(published.byReference, "schema:User"))
    })
  },
)

it.effect(
  "reports duplicate identities, missing references and invalid anchors with source context",
  () => {
    return Effect.gen(function* () {
      const duplicate = yield* buildDocumentIndex(
        [schemaPage("/one/"), { ...schemaPage("/two/"), id: "other", source: "other.ts#User" }],
        { base: "/" },
      ).pipe(Effect.flip)
      assert.isTrue(
        Array.some(duplicate.diagnostics, (diagnostic) => {
          return diagnostic.kind === "reference" && diagnostic.target === "schema:User"
        }),
      )
      const missing = yield* buildDocumentIndex([guide], { base: "/" }).pipe(Effect.flip)
      assert.strictEqual(missing.diagnostics[0]?.kind, "reference")
      assert.strictEqual(missing.diagnostics[0]?.source, "guide.md")
      const anchor = yield* buildDocumentIndex(
        [
          { ...guide, links: [{ target: "@ref/schema:User#absent", image: false }] },
          schemaPage("/user/"),
        ],
        { base: "/" },
      ).pipe(Effect.flip)
      assert.strictEqual(anchor.diagnostics[0]?.kind, "anchor")
    })
  },
)
