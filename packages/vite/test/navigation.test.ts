import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))
const configuration = (first = "@ref/schema:Person", custom = true) => {
  return `export default {site:{title:"Manual"},base:"/manual/",enhanceContent:false,references:"references.ts",
navigationTitles:{"/guides/start/":"Start","/guides/":"Guides"},
${custom ? `navigation:[{title:"Contracts <API>",pages:[${JSON.stringify(first)}]},{title:"Learn",pages:["/","/guides/start/"]}],` : ""}}`
}
const references = (route = "/reference/person/") => {
  return `import {Schema} from ${JSON.stringify(effectPath)};export default {schemas:[{name:"Person",title:"Person",route:${JSON.stringify(route)},schema:Schema.Struct({name:Schema.String})}]}`
}
const setup = Effect.fn("test.navigationFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-navigation-")
  yield* fileSystem.makeDirectory(join(root, "content/guides"), { recursive: true })
  yield* fileSystem.makeDirectory(join(root, "node_modules"))
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.writeFileString(join(root, "manual.config.ts"), configuration())
  yield* fileSystem.writeFileString(join(root, "references.ts"), references())
  yield* fileSystem.writeFileString(
    join(root, "content/index.md"),
    "---\ntitle: Home\n---\n[Guide](/guides/start/)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guides/start.md"),
    "---\ntitle: Getting started\n---\n[Person](@ref/schema:Person)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guides/extra.md"),
    "---\ntitle: Extra reading\n---\n[Person](@ref/schema:Person)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/draft.md"),
    "---\ntitle: Draft\ndraft: true\n---\nPreview",
  )

  return { root, fileSystem }
})

it.effect(
  "builds ordered static navigation and grouped breadcrumbs while keeping unlisted content published and searchable",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      yield* Effect.tryPromise(() => {
        return build({
          root,
          configFile: false,
          logLevel: "silent",
          plugins: [stato({ configFile: "manual.config.ts" })],
        })
      })
      const reference = yield* windowFor(
        yield* fileSystem.readFileString(join(root, "dist/reference/person/index.html")),
      )
      const sidebar = reference.document.querySelector('nav[aria-label="Documentation pages"]')
      assert.deepEqual(
        Array.map(Array.fromIterable(sidebar?.querySelectorAll("a") ?? []), (link) => {
          return link.getAttribute("href")
        }),
        ["/manual/reference/person/", "/manual/", "/manual/guides/start/"],
      )
      assert.include(sidebar?.textContent ?? "", "Contracts <API>")
      assert.notInclude(sidebar?.textContent ?? "", "Extra reading")
      assert.strictEqual(
        sidebar?.querySelector("details[open] > summary")?.textContent,
        "Contracts <API>",
      )
      assert.strictEqual(
        sidebar?.querySelector("details:not([open]) > summary")?.textContent,
        "Learn",
      )
      assert.strictEqual(
        sidebar?.querySelector('a[aria-current="page"]')?.getAttribute("href"),
        "/manual/reference/person/",
      )
      assert.include(
        reference.document.querySelector('nav[aria-label="Breadcrumbs"]')?.textContent ?? "",
        "Contracts <API>",
      )
      assert.include(
        reference.document.querySelector('aside[aria-label="Linked from"]')?.textContent ?? "",
        "Extra reading",
      )
      assert.strictEqual(reference.document.querySelectorAll("script").length, 0)
      const guide = yield* windowFor(
        yield* fileSystem.readFileString(join(root, "dist/guides/start/index.html")),
      )
      assert.strictEqual(guide.document.querySelector("h1")?.textContent, "Getting started")
      assert.include(
        guide.document.querySelector('nav[aria-label="Breadcrumbs"]')?.textContent ?? "",
        "Learn",
      )
      assert.strictEqual(
        guide.document.querySelector('a[rel="prev"]')?.getAttribute("href"),
        "/manual/",
      )
      assert.isNull(guide.document.querySelector('a[rel="next"]'))
      const omitted = yield* windowFor(
        yield* fileSystem.readFileString(join(root, "dist/guides/extra/index.html")),
      )
      assert.strictEqual(omitted.document.querySelector("h1")?.textContent, "Extra reading")
      assert.isNotNull(omitted.document.querySelector('nav[aria-label="Breadcrumbs"]'))
      assert.isNull(omitted.document.querySelector('nav[aria-label="Reading navigation"]'))
      const search = yield* fileSystem.readFileString(join(root, "dist/search/index.html"))
      assert.include(search, "Extra reading")
      assert.notInclude(search, ">Draft<")
      const snapshot = yield* compileSite(root, { configFile: "manual.config.ts" })
      assert.lengthOf(snapshot.index.documents, 4)
      assert.isTrue(
        Option.isSome(
          Array.findFirst(snapshot.assets, (asset) => {
            return asset.fileName === "guides/extra/index.html"
          }),
        ),
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.live(
  "reloads navigation, reports invalid selections with their config field and preserves stable reference moves",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato({ configFile: "manual.config.ts" })],
            server: { host: "127.0.0.1", port: 0 },
          })
        }),
        (server) => {
          return Effect.promise(() => {
            return server.close()
          })
        },
      )
      yield* Effect.tryPromise(() => {
        return server.listen()
      })
      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening server")
      }

      const read = Effect.fn("test.readNavigation")(function* (path = "reference/person/") {
        const response = yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/manual/${path}`)
        })

        return yield* Effect.tryPromise(() => {
          return response.text()
        })
      })
      assert.include(yield* read(), "Contracts &lt;API&gt;")
      yield* fileSystem.writeFileString(join(root, "manual.config.ts"), configuration("/missing/"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read())
            },
            { timeout: 10000 },
          )
          .toContain("navigation[0].pages[0]")
      })
      const invalid = yield* compileSite(root, { configFile: "manual.config.ts" }).pipe(Effect.flip)
      assert.include(invalid.message, `${join(root, "manual.config.ts")}:navigation[0].pages[0]`)
      yield* fileSystem.writeFileString(join(root, "manual.config.ts"), configuration())
      yield* fileSystem.writeFileString(join(root, "references.ts"), references("/person/"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read("person/"))
            },
            { timeout: 10000 },
          )
          .toContain('href="/manual/person/"')
      })
      yield* fileSystem.writeFileString(
        join(root, "manual.config.ts"),
        configuration("@ref/schema:Person", false),
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read("person/"))
            },
            { timeout: 10000 },
          )
          .not.toContain("Contracts &lt;API&gt;")
      })
      const restored = yield* read("person/")
      assert.include(restored, "Extra reading")
      assert.include(restored, ">Guides<")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 40000 },
)
