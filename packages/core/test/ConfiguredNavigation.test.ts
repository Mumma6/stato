import { assert, it } from "@effect/vitest"
import { Array, Effect, HashMap } from "effect"
import {
  buildDocumentIndex,
  type Document,
  decodeConfig,
  linkedFromFor,
  pageNavigationFor,
} from "../src/index.js"

const page = (id: string, route: string): Document => {
  return {
    id,
    source: `${id}.md`,
    route,
    metadata: { title: id },
    links: [],
    headings: [],
    text: id,
  }
}
const home = page("Home", "/")
const guide = page("Guide", "/guides/start/")
const reference = { ...page("Person", "/reference/person/"), reference: "schema:Person" }

it.effect(
  "orders selected pages and references, labels pagination and preserves full document titles",
  () => {
    return Effect.gen(function* () {
      const index = yield* buildDocumentIndex([guide, home, reference], {
        base: "/manual/",
        navigationTitles: { "/guides/start/": "Start" },
        navigation: [
          { title: "Contracts", pages: ["@ref/schema:Person"] },
          { title: "Learn", pages: ["/", "/guides/start/"] },
        ],
      })
      assert.deepEqual(
        Array.flatMap(index.navigation, (entry) => {
          return entry.route === undefined ? [] : [entry.route]
        }),
        [reference.route, "/", guide.route],
      )
      const reading = pageNavigationFor(index, guide.route)
      assert.strictEqual(reading.previous?.route, "/")
      assert.isUndefined(reading.next)
      assert.deepEqual(
        Array.map(reading.breadcrumbs, (entry) => {
          return entry.title
        }),
        ["Home", "Learn", "Guide"],
      )
      assert.strictEqual(pageNavigationFor(index, "/").next?.title, "Start")
      assert.strictEqual(index.documents[0]?.metadata.title, "Guide")
      const moved = yield* buildDocumentIndex([{ ...reference, route: "/person/" }], {
        base: "/",
        navigation: [{ title: "Reference", pages: ["@ref/schema:Person"] }],
      })
      assert.strictEqual(moved.navigation[1]?.route, "/person/")
    })
  },
)

it.effect(
  "keeps omitted pages published and discoverable through incoming links with canonical breadcrumbs",
  () => {
    return Effect.gen(function* () {
      const omitted = {
        ...page("Extra reading", "/guides/extra/"),
        links: [{ target: "@ref/schema:Person", image: false }],
      }
      const index = yield* buildDocumentIndex([home, guide, reference, omitted], {
        base: "/",
        navigation: [{ title: "Selected", pages: [reference.route] }],
      })
      assert.lengthOf(index.documents, 4)
      assert.isTrue(HashMap.has(index.byRoute, omitted.route))
      assert.strictEqual(linkedFromFor(index, reference.route)[0]?.title, "Extra reading")
      const reading = pageNavigationFor(index, omitted.route)
      assert.deepEqual(
        Array.map(reading.breadcrumbs, (entry) => {
          return entry.title
        }),
        ["Home", "guides", "Extra reading"],
      )
      assert.isUndefined(reading.previous)
      assert.isUndefined(reading.next)
      assert.deepEqual(pageNavigationFor(index, "/missing/").breadcrumbs, [])
    })
  },
)

it.effect(
  "reports missing, draft and duplicate selections with the actual configuration file and field",
  () => {
    return Effect.gen(function* () {
      const draft = { ...page("Draft", "/draft/"), metadata: { title: "Draft", draft: true } }
      const failure = yield* buildDocumentIndex([reference, draft], {
        base: "/",
        configurationSource: "/project/manual.config.ts",
        navigation: [
          {
            title: "Reference",
            pages: ["/missing/", "/draft/", "@ref/schema:Person", reference.route],
          },
        ],
      }).pipe(Effect.flip)
      assert.lengthOf(failure.diagnostics, 3)
      assert.include(failure.message, "/project/manual.config.ts:navigation[0].pages[0]")
      assert.include(failure.message, "draft")
      assert.include(failure.message, "already selected")
      const development = yield* buildDocumentIndex([draft], {
        base: "/",
        development: true,
        navigation: [{ title: "Preview", pages: [draft.route] }],
      })
      assert.strictEqual(development.navigation[1]?.route, draft.route)
      const missingHome = yield* buildDocumentIndex([guide], {
        base: "/",
        navigationTitles: { "/": "Home" },
      }).pipe(Effect.flip)
      assert.include(missingHome.message, "navigationTitles")
    })
  },
)

it.effect("rejects malformed or empty navigation rather than dropping invalid selections", () => {
  return Effect.gen(function* () {
    yield* Effect.forEach(
      [
        [],
        [{ title: "Empty", pages: [] }],
        [{ title: "", pages: ["/"] }],
        [{ title: "Bad", pages: ["/guide/#heading"] }],
        [{ title: "Bad", pages: ["https://example.com"] }],
      ],
      (navigation) => {
        return decodeConfig({ site: { title: "Docs" }, navigation }).pipe(Effect.flip)
      },
    )
    const config = yield* decodeConfig({ site: { title: "Docs" } })
    assert.isUndefined(config.navigation)
  })
})

it.effect(
  "rejects aliases that shadow files or documents, form chains, or target unpublished sections",
  () => {
    return Effect.gen(function* () {
      const draft = { ...guide, metadata: { ...guide.metadata, draft: true } }
      const options = {
        base: "/",
        assets: ["/search", "/manual/file", "/old/openapi.json", "/reference/person/openapi.json"],
        downloads: { "/reference/person/": "openapi.json" },
      }
      yield* Effect.forEach(
        [
          { "/": reference.route },
          { "/old/": "/missing/" },
          { "/REFERENCE/PERSON/": "/" },
          { "/legacy/": "/", "/Legacy/": reference.route },
          { "/old/": draft.route },
          { "/a/": "/b/", "/b/": "/a/" },
          { "/manual/file/previous/": reference.route },
          { "/search/": "/" },
          { "/old/": reference.route },
          { "/../invalid/": "/" },
        ],
        (aliases) => {
          return Effect.gen(function* () {
            const failure = yield* Effect.flip(
              buildDocumentIndex([home, draft, reference], { ...options, aliases }),
            )
            assert.include(failure.message, "stato.config.ts:aliases")
          })
        },
      )
      const broken = { ...home, links: [{ target: "/prior/#unknown", image: false }] }
      const error = yield* Effect.flip(
        buildDocumentIndex([broken, reference], {
          ...options,
          aliases: { "/prior/": "@ref/schema:Person" },
        }),
      )
      assert.include(error.message, "Anchor unknown")
    })
  },
)
