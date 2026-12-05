import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, HashSet, Option } from "effect"
import { createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))
const guide = (title: string, linked: boolean) => {
  return `---\ntitle: ${title}\ndescription: Follow the <contract>.\n---\n## Linked from\n\n${linked ? "[Person](@ref/schema:Person)\n\n[Again](@ref/schema:Person#overview)" : "No reference link."}\n\n[Home](/)`
}
const setup = Effect.fn("test.relationsFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-relations-")
  yield* fileSystem.makeDirectory(join(root, "content/guides"), { recursive: true })
  yield* fileSystem.makeDirectory(join(root, "node_modules"))
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.writeFileString(
    join(root, "stato.config.ts"),
    'export default {site:{title:"Manual"},base:"/manual/",search:false,enhanceContent:false,references:"references.ts"}',
  )
  yield* fileSystem.writeFileString(
    join(root, "references.ts"),
    `import {Schema} from ${JSON.stringify(effectPath)};export default {schemas:[{name:"Person",title:"Person",route:"/reference/person/",schema:Schema.Struct({name:Schema.String})}]}`,
  )
  yield* fileSystem.writeFileString(
    join(root, "content/index.md"),
    "---\ntitle: Home\n---\n[Guide](/guides/person/)",
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guides/person.md"),
    guide("Working with <Person>", true),
  )
  yield* fileSystem.writeFileString(
    join(root, "content/hidden.md"),
    "---\ntitle: Unpublished guide\ndraft: true\n---\n[Person](@ref/schema:Person)",
  )

  yield* fileSystem.writeFileString(
    join(root, "content/standalone.md"),
    "---\ntitle: Standalone\n---\nNo incoming links.",
  )

  return { root, fileSystem }
})

it.effect(
  "renders deduplicated static backlinks across sources with canonical base links and no draft leakage",
  () => {
    return Effect.gen(function* () {
      const { root } = yield* setup()
      const snapshot = yield* compileSite(root)
      const html = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "reference/person/index.html"
        }),
      ).html
      const window = yield* windowFor(html)
      const related = window.document.querySelector('aside[aria-label="Linked from"]')
      assert.isNotNull(related)
      assert.strictEqual(related?.querySelectorAll("a").length, 1)
      assert.strictEqual(
        related?.querySelector("a")?.getAttribute("href"),
        "/manual/guides/person/",
      )
      assert.include(related?.textContent ?? "", "Working with <Person>")
      assert.include(related?.textContent ?? "", "Follow the <contract>.")
      assert.include(html, "&lt;Person&gt;")
      assert.notInclude(html, "Unpublished guide")
      assert.notInclude(html, "<script")
      const guidePage = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "guides/person/index.html"
        }),
      ).html
      const guideWindow = yield* windowFor(guidePage)
      assert.strictEqual(
        guideWindow.document
          .querySelector('aside[aria-label="Linked from"] a')
          ?.getAttribute("href"),
        "/manual/",
      )
      const identifiers = Array.map(
        Array.fromIterable(guideWindow.document.querySelectorAll("[id]")),
        (element) => {
          return element.id
        },
      )
      assert.strictEqual(HashSet.size(HashSet.fromIterable(identifiers)), identifiers.length)
      assert.strictEqual(
        guideWindow.document.querySelectorAll('#toc a[href="#linked-from"]').length,
        1,
      )
      const home = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "index.html"
        }),
      ).html
      assert.include(home, 'aria-label="Linked from"')
      const standalone = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "standalone/index.html"
        }),
      ).html
      assert.notInclude(standalone, 'aria-label="Linked from"')
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.live(
  "reloads incoming links and their titles when an authored guide changes",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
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

      const read = Effect.fn(function* () {
        const response = yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/manual/reference/person/`)
        })

        return yield* Effect.tryPromise(() => {
          return response.text()
        })
      })
      const readRelated = Effect.fn("test.readRelated")(function* () {
        const window = yield* windowFor(yield* read())

        return window.document.querySelector('aside[aria-label="Linked from"]')?.textContent ?? ""
      }, Effect.scoped)
      assert.include(yield* readRelated(), "Working with <Person>")
      yield* fileSystem.writeFileString(
        join(root, "content/guides/person.md"),
        guide("Updated guide", true),
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(readRelated())
            },
            { timeout: 10000 },
          )
          .toContain("Updated guide")
      })
      yield* fileSystem.writeFileString(
        join(root, "content/guides/person.md"),
        guide("Updated guide", false),
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(readRelated())
            },
            { timeout: 10000 },
          )
          .not.toContain("Updated guide")
      })
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
