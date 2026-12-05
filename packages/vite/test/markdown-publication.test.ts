import { join } from "node:path"
import { assert, it } from "@effect/vitest"
import { Effect } from "effect"
import { compileSite } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect("publishes processed pages, discoverable through canonical nested URLs", () => {
  return Effect.gen(function* () {
    const { root, fileSystem } = yield* fixture("stato-markdown-")
    const write = (file: string, value: string) => {
      return fileSystem.writeFileString(join(root, file), value)
    }
    yield* fileSystem.makeDirectory(join(root, "content"))
    yield* fileSystem.makeDirectory(join(root, "public"))
    yield* write("public/cover.svg", "<svg/>")
    const config =
      'site:{title:"Manual",url:"https://example.test"},base:"/manual/",aliases:{"/old/":"/guide/"}'
    yield* write("stato.config.ts", `export default {${config}}`)
    yield* write(
      "content/index.md",
      "---\ntitle: Start\n---\n[Guide](./guide.md?lang=en) and [Setup](./guide.md#setup).",
    )
    yield* write(
      "content/guide.md",
      "---\ntitle: Guide\n---\n## Setup\n\n![Book](/cover.svg)\n\n- [x] Installed\n\n| Key | Value |\n| --- | --- |\n| enabled | true |",
    )
    yield* write("content/private.md", "---\ntitle: Private\ndraft: true\n---\nHidden")
    const site = yield* compileSite(root)
    const resource = (file: string) => {
      return (
        site.resources.find((entry) => {
          return entry.fileName === file
        })?.content ?? ""
      )
    }
    assert.include(resource("index.md"), "[Guide](/manual/guide/index.md?lang=en)")
    assert.include(resource("index.md"), "[Setup](/manual/guide/#setup)")
    assert.include(resource("guide/index.md"), "![Book](/manual/cover.svg)")
    assert.include(resource("guide/index.md"), "[x] Installed")
    assert.match(resource("guide/index.md"), /\| enabled\s*\| true/)
    assert.include(resource("llms.txt"), "[Guide](https://example.test/manual/guide/index.md)")
    assert.notInclude(resource("llms.txt"), "Private")
    assert.notInclude(resource("llms.txt"), "/old/")
    for (const name of ["guide/index.html", "old/index.html"]) {
      const window = yield* windowFor(
        site.assets.find((entry) => {
          return entry.fileName === name
        })?.html ?? "",
      )
      for (const selector of [
        'link[rel="alternate"][type="text/markdown"]',
        'a[type="text/markdown"]',
      ]) {
        assert.strictEqual(
          window.document.querySelector(selector)?.getAttribute("href"),
          "/manual/guide/index.md",
        )
      }
    }

    yield* write(
      "content/guide.md",
      "---\ntitle: Guide\n---\n## Setup\n\n[Unpublished](./private.md)",
    )
    const preview = yield* compileSite(root, {}, true)
    assert.isFalse(
      preview.resources.some((entry) => {
        return entry.fileName.endsWith(".md")
      }),
    )
    assert.notInclude(
      preview.resources.find((entry) => {
        return entry.fileName === "llms.txt"
      })?.content ?? "",
      "Guide",
    )
    assert.include((yield* Effect.flip(compileSite(root))).message, "draft")

    yield* write("content/guide.md", "---\ntitle: Guide\n---\n## Setup")
    yield* write("public/llms.txt", "Curated reading")
    assert.include((yield* Effect.flip(compileSite(root))).message, "markdownOutput: false")
    yield* write("stato.config.ts", `export default {${config},markdownOutput:false}`)
    const custom = yield* compileSite(root)
    assert.isFalse(
      custom.resources.some((entry) => {
        return entry.fileName === "llms.txt" || entry.fileName.endsWith(".md")
      }),
    )
    assert.notInclude(custom.assets[0]?.html ?? "", "text/markdown")
  }).pipe(Effect.provide(testLayer))
})
