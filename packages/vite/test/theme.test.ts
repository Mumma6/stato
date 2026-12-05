import { join } from "node:path"
import { assert, it } from "@effect/vitest"
import { Array, Effect } from "effect"
import { compileSite } from "../src/compile.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect(
  "offers the theme preference throughout an opted-in site under its configured base",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-theme-")

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Guide\n---\nHello",
      )
      const config = join(root, "stato.config.ts")

      yield* fileSystem.writeFileString(
        config,
        'export default {site:{title:"Example"},base:"/manual/",themePicker:true}',
      )

      const site = yield* compileSite(root)

      assert.isTrue(
        Array.some(site.resources, (resource) => {
          return resource.fileName === "stato-theme.js"
        }),
      )

      yield* Effect.forEach(
        [
          ...Array.map(site.assets, (asset) => {
            return asset.html
          }),
          site.notFoundHtml,
        ],
        Effect.fnUntraced(function* (html) {
          const window = yield* windowFor(html)
          const document = window.document

          assert.isNotNull(document.querySelector('head script[src="/manual/stato-theme.js"]'))
          assert.strictEqual(
            document.querySelector(".stato-theme-picker summary")?.textContent,
            "Theme",
          )
          assert.strictEqual(document.querySelectorAll("button[data-stato-set-theme]").length, 3)
        }),
      )

      yield* fileSystem.writeFileString(
        config,
        'export default {site:{title:"Example"},base:"/manual/",themePicker:true,search:false,enhanceContent:false}',
      )

      const staticSite = yield* compileSite(root)

      assert.isFalse(
        staticSite.resources.some((resource) => {
          return resource.fileName.endsWith(".js")
        }),
      )
      assert.notInclude(staticSite.assets[0]?.html ?? "", "stato-theme.js")
      assert.notInclude(staticSite.assets[0]?.html ?? "", "stato-theme-picker")
      assert.notInclude(staticSite.notFoundHtml, "stato-theme.js")
    }).pipe(Effect.provide(testLayer))
  },
)
