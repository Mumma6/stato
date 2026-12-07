import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Array, Effect, Order } from "effect"
import { build } from "vite"
import { compileSite, discoverPages, parsePage, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const source =
  "---\ntitle: A guide\ndescription: Read this first.\n---\n## Welcome\n\nHello **reader**.\n\n```ts\nconst value = 1\n```\n"

it.effect("reports source and field errors, missing frontmatter, and unsupported Markdown", () => {
  return Effect.gen(function* () {
    yield* Effect.forEach(
      [
        [source.replace("title: A guide", "title: "), "title"],
        ["Hello", "title"],
        [`${source}\n<script>alert(1)</script>`, "line"],
      ] as const,
      Effect.fnUntraced(function* ([input, diagnostic]) {
        const error = yield* Effect.flip(parsePage("guide.md", input))

        expect(error.message).toContain("guide.md")
        expect(error.message).toContain(diagnostic)
      }),
    )
  })
})

it.effect("discovers nested Markdown, builds static pages and rejects route collisions", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-pipeline-")

    yield* fileSystem.makeDirectory(join(root, "content/guide"), { recursive: true })
    yield* fileSystem.writeFileString(join(root, "content/index.md"), source)
    yield* fileSystem.writeFileString(
      join(root, "content/guide/index.md"),
      source.replace("A guide", "Nested guide"),
    )
    yield* fileSystem.writeFileString(join(root, "content/ignored.txt"), "not a page")

    const pages = yield* discoverPages(join(root, "content"))

    expect(
      Array.sort(
        Array.map(pages, ({ document }) => {
          return document.route
        }),
        Order.String,
      ),
    ).toEqual(["/", "/guide/"])
    yield* Effect.tryPromise(() => {
      return build({
        root,
        configFile: false,
        logLevel: "silent",
        plugins: [stato({ content: "content" })],
      })
    })

    const html = yield* fileSystem.readFileString(join(root, "dist/guide/index.html"))

    expect(html).toContain('href="/stato.css"')
    expect(html).toMatch(/<title[^>]*>Nested guide · Stato<\/title>/)
    expect(html).toMatch(/<script type="module" src="\/assets\/[^"]+"/)
    expect(Array.sort(yield* fileSystem.readDirectory(join(root, "dist")), Order.String)).toEqual([
      "404.html",
      "_stato-search",
      "assets",
      "guide",
      "index.html",
      "index.md",
      "llms.txt",
      "search",
      "stato-site.json",
      "stato-urls.json",
      "stato.css",
    ])

    const window = yield* windowFor(html)

    expect(window.document.querySelector("h1")?.textContent).toBe("Nested guide")
    expect(window.document.querySelector("strong")?.textContent).toBe("reader")
    expect(window.document.querySelector("pre code")?.textContent).toContain("const value = 1")
    expect(window.document.querySelector("a")?.getAttribute("href")).toBe("#content")
    yield* fileSystem.writeFileString(join(root, "content/guide.md"), source)

    const collision = yield* Effect.flip(compileSite(root, { content: "content" }))

    expect(collision.message).toContain("also belongs to")
    expect(collision.message).toContain("guide")
  }).pipe(Effect.provide(testLayer))
})
