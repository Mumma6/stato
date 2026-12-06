import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { compileSite, type Snapshot } from "../src/compile.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect("keeps document, search and recovery home links within the published index", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-home-")

    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.writeFileString(join(root, "content/a.md"), "---\ntitle: First\n---\nFirst")
    yield* fileSystem.writeFileString(
      join(root, "content/z.md"),
      "---\ntitle: Selected\n---\nSelected",
    )
    yield* fileSystem.writeFileString(join(root, "content/index.md"), "---\ntitle: Home\n---\nHome")
    yield* fileSystem.writeFileString(
      join(root, "stato.config.ts"),
      'export default {site:{title:"Example"},base:"/manual/",navigation:[{title:"Start",pages:["/z/","/a/"]}]}',
    )

    const verify = Effect.fn("test.publishedHomeLinks")(function* (
      snapshot: Snapshot,
      route: string,
    ) {
      yield* Effect.forEach(
        [...snapshot.assets, { html: snapshot.notFoundHtml }],
        Effect.fnUntraced(function* (asset) {
          const window = yield* windowFor(asset.html)

          expect(window.document.querySelector(".stato-brand")?.getAttribute("href")).toBe(
            `/manual/${route}`,
          )
          const recovery = window.document.querySelector("main")?.querySelectorAll("a")

          if (window.document.title.startsWith("Page not found")) {
            expect(recovery?.[0]?.getAttribute("href")).toBe(`/manual/${route}`)
          }
        }),
      )
    })
    yield* verify(yield* compileSite(root), "")
    yield* fileSystem.writeFileString(
      join(root, "content/index.md"),
      "---\ntitle: Home\ndraft: true\n---\nHome",
    )
    yield* verify(yield* compileSite(root), "z/")
    yield* verify(yield* compileSite(root, {}, true), "")
  }).pipe(Effect.provide(testLayer))
})

it.effect(
  "renders a static landing without the reading columns and keeps its guides connected",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-landing-")

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Build something\nlayout: landing\n---\n[Read the guide](./guide.md)",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: First steps\n---\n## Start\n\nRead this page.",
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Example"},base:"/manual/",enhanceContent:false,navigationTitles:{"/":"Overview"},navigation:[{title:"Docs",pages:["/","/guide/"]}]}',
      )

      const snapshot = yield* compileSite(root)
      const home = Array.findFirst(snapshot.assets, (asset) => {
        return asset.fileName === "index.html"
      })
      const guide = Array.findFirst(snapshot.assets, (asset) => {
        return asset.fileName === "guide/index.html"
      })

      expect(Option.isSome(home)).toBe(true)
      expect(Option.isSome(guide)).toBe(true)

      const landingWindow = yield* windowFor(Option.getOrThrow(home).html)
      const landingDocument = landingWindow.document

      expect(landingDocument.querySelector("main h1")?.textContent).toContain("Build something")
      expect(landingDocument.querySelector(".stato-sidebar")).toBeNull()
      expect(landingDocument.querySelector("main a[href='/manual/guide/']")?.textContent).toBe(
        "Read the guide",
      )
      expect(
        landingDocument
          .querySelector("header a[href='/manual/guide/']")
          ?.getAttribute("aria-label"),
      ).toBe("Documentation: First steps")
      expect(landingDocument.querySelector("script")).toBeNull()

      const guideWindow = yield* windowFor(Option.getOrThrow(guide).html)

      expect(guideWindow.document.querySelector(".stato-sidebar")).not.toBeNull()
      expect(
        guideWindow.document.querySelector('nav[aria-label="Breadcrumbs"] a')?.textContent,
      ).toBe("Overview")
    }).pipe(Effect.provide(testLayer))
  },
)
