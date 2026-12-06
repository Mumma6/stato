import { assert, it } from "@effect/vitest"
import { Array, Effect, HashMap, Option } from "effect"
import { allocateHeadings, buildDocumentIndex, type Document } from "../src/index.js"
import { navigationPlacements } from "../src/Navigation.js"

const page = (
  source: string,
  route: string,
  links: ReadonlyArray<string> = [],
  draft = false,
): Document => {
  return {
    id: `markdown:${source}`,
    source,
    route,
    metadata: { title: source, draft },
    headings: allocateHeadings([{ text: "A heading", level: 2 }]),
    links: Array.map(links, (target) => {
      return { target, image: false }
    }),
    text: "Reading text",
  }
}

it("allocates Unicode and repeated anchors without collisions with the shell", () => {
  const headings = allocateHeadings(
    Array.map(["Content", "Hello!", "Hello", "Hello-2", "Åä ö", "!!!", "Toc"], (text) => {
      return {
        text,
        level: 2,
      }
    }),
  )

  assert.deepEqual(
    Array.map(headings, (h) => {
      return h.id
    }),
    ["content-2", "hello", "hello-2", "hello-2-2", "åä-ö", "section", "toc-2"],
  )
})

it.effect("resolves source and output links with query strings and fragments under a base", () => {
  return Effect.gen(function* () {
    const home = page("index.md", "/", [
      "./guide/index.md#a-heading",
      "/guide/?mode=read#a-heading",
      "mailto:author@example.com",
      "tel:+123",
      "https://example.com",
      "/download.txt",
    ])

    const guide = page("guide/index.md", "/guide/", ["../index.md", "#a-heading"])

    const index = yield* buildDocumentIndex([guide, home], {
      base: "/docs/",
      assets: ["/download.txt"],
    })

    assert.deepEqual(
      Array.map(Option.getOrThrow(HashMap.get(index.byRoute, "/")).links, (link) => {
        return link.href
      }),
      [
        "/docs/guide/#a-heading",
        "/docs/guide/?mode=read#a-heading",
        "mailto:author@example.com",
        "tel:+123",
        "https://example.com",
        "/docs/download.txt",
      ],
    )
    assert.strictEqual(
      Option.getOrUndefined(HashMap.get(index.byRoute, "/guide/"))?.links[0]?.href,
      "/docs/",
    )

    const reordered = yield* buildDocumentIndex([home, guide], {
      base: "/docs/",
      assets: ["/download.txt"],
    })

    assert.deepEqual(index.navigation, reordered.navigation)
  })
})

it.effect("aggregates broken pages, anchors, drafts, encodings and escaping paths", () => {
  return Effect.gen(function* () {
    const home = page("index.md", "/", [
      "/missing/",
      "/guide/#absent",
      "/draft/",
      "../escape.md",
      "/%ZZ",
      "javascript:alert(1)",
    ])

    const error = yield* Effect.flip(
      buildDocumentIndex(
        [home, page("guide.md", "/guide/"), page("draft.md", "/draft/", [], true)],
        { base: "/" },
      ),
    )

    assert.strictEqual(error.diagnostics.length, 6)
    assert.deepEqual(
      Array.map(error.diagnostics, (d) => {
        return d.kind
      }),
      ["link", "anchor", "draft", "link", "link", "link"],
    )
    assert.isTrue(
      Array.every(error.diagnostics, (d) => {
        return d.source === "index.md"
      }),
    )
  })
})

it.effect("filters drafts and derives groups and explicit page order from one projection", () => {
  return Effect.gen(function* () {
    const home = page("index.md", "/")

    const a = { ...page("guide/a.md", "/guide/a/"), metadata: { title: "A", order: 2 } }

    const b = { ...page("guide/b.md", "/guide/b/"), metadata: { title: "B", order: 1 } }

    const draft = page("draft.md", "/draft/", [], true)

    const production = yield* buildDocumentIndex([draft, a, b, home], { base: "/" })

    assert.isFalse(HashMap.has(production.byRoute, "/draft/"))
    assert.deepEqual(
      Array.map(navigationPlacements(production.navigation), (n) => {
        return n.title
      }),
      ["index.md", "guide", "B", "A"],
    )

    const dev = yield* buildDocumentIndex([home, draft], { base: "/", development: true })

    assert.isTrue(HashMap.has(dev.byRoute, "/draft/"))
  })
})

it.effect("detects route and identity collisions before rendering", () => {
  return Effect.gen(function* () {
    const caseConflict = yield* Effect.flip(
      buildDocumentIndex([page("A.md", "/A/"), page("b.md", "/a/")], { base: "/" }),
    )
    assert.strictEqual(caseConflict.diagnostics[0]?.kind, "route")

    const error = yield* Effect.flip(
      buildDocumentIndex([page("guide.md", "/guide/"), page("guide/index.md", "/guide/")], {
        base: "/",
      }),
    )

    assert.strictEqual(error.diagnostics[0]?.kind, "route")
    assert.include(error.message, "guide/index.md")
  })
})

it.effect("validates Markdown source targets independently of equivalent directory URLs", () => {
  return Effect.gen(function* () {
    const error = yield* Effect.flip(
      buildDocumentIndex(
        [page("index.md", "/", ["./guide.md"]), page("guide/index.md", "/guide/")],
        { base: "/" },
      ),
    )

    assert.strictEqual(error.diagnostics[0]?.target, "./guide.md")
  })
})

it.effect("validates layout-dependent shell fragments on the target page", () => {
  return Effect.gen(function* () {
    const landing = {
      ...page("index.md", "/"),
      metadata: { title: "Home", layout: "landing" as const },
    }
    const reader = page("guide.md", "/guide/", [
      "/#top",
      "/#content",
      "/#a-heading",
      "/#sidebar",
      "/#toc",
    ])
    const failure = yield* Effect.flip(buildDocumentIndex([landing, reader], { base: "/" }))
    assert.deepEqual(
      failure.diagnostics.map((issue) => {
        return issue.target
      }),
      ["/#sidebar", "/#toc"],
    )
  })
})
