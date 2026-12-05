import { join } from "node:path"
import { assert, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { compileSite } from "../src/compile.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

it.effect(
  "uses the same project identity on every surface and keeps old bookmarks at a nested base",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-identity-")
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.makeDirectory(join(root, "public"))
      yield* fileSystem.writeFileString(
        join(root, "public/mark.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg"/>',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Library\n---\n[Legacy bookmark](/former/?from=mail#cards)",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/register.md"),
        "---\ntitle: Register\n---\n## Cards\n\nChoose a name.",
      )
      const config = {
        site: {
          title: "Library",
          logo: "/mark.svg",
          footer: "Library handbook",
          projectLink: { label: "Library website", url: "https://library.example/" },
        },
        aliases: { "/former/": "/register/" },
        base: "/manual/",
      }
      const configure = (value: unknown) => {
        return fileSystem.writeFileString(
          join(root, "stato.config.ts"),
          `export default ${JSON.stringify(value)}`,
        )
      }
      yield* configure(config)
      const snapshot = yield* compileSite(root)
      const get = (name: string) => {
        return Option.getOrThrow(
          Array.findFirst(snapshot.assets, (asset) => {
            return asset.fileName === name
          }),
        ).html
      }
      yield* Effect.forEach([...snapshot.assets, { html: snapshot.notFoundHtml }], (asset) => {
        return Effect.gen(function* () {
          const { document } = yield* windowFor(asset.html)
          assert.strictEqual(
            document.querySelector(".stato-brand img")?.getAttribute("src"),
            "/manual/mark.svg",
          )
          assert.strictEqual(
            document.querySelector(".stato-brand")?.getAttribute("aria-label"),
            "Library home",
          )
          assert.strictEqual(
            document.querySelector(".stato-project-link")?.getAttribute("href"),
            config.site.projectLink.url,
          )
          assert.strictEqual(document.querySelector("footer")?.textContent, "Library handbook")
        })
      })
      assert.include(get("index.html"), 'href="/manual/register/?from=mail#cards"')
      const old = (yield* windowFor(get("former/index.html"))).document
      assert.isNotNull(old.getElementById("cards"))
      assert.strictEqual(
        old.querySelector('link[rel="canonical"]')?.getAttribute("href"),
        "/manual/register/",
      )
      assert.strictEqual(
        old.querySelector("script[data-page]")?.getAttribute("data-page"),
        "/manual/register/",
      )
      assert.notInclude(get("search/index.html"), "/former/")
      assert.notInclude(get("register/index.html"), "stato-page-alias.js")

      yield* configure({
        ...config,
        site: { ...config.site, footer: false },
        enhanceContent: false,
      })
      const plain = yield* compileSite(root)
      assert.isFalse(
        plain.resources.some((asset) => {
          return asset.fileName === "stato-page-alias.js"
        }),
      )
      const copy = plain.assets.find((asset) => {
        return asset.fileName === "former/index.html"
      })
      assert.isDefined(copy)
      const fallback = (yield* windowFor(copy?.html ?? "")).document
      assert.isNotNull(fallback.getElementById("cards"))
      assert.isNull(fallback.querySelector("script, footer"))
      yield* fileSystem.remove(join(root, "public/mark.svg"))
      assert.include((yield* Effect.flip(compileSite(root))).message, "site.logo")
    }).pipe(Effect.provide(testLayer))
  },
)
