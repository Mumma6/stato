import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Data, Effect, Option } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))

const declaration = (field: string) => {
  return `import {Schema,Layer,Effect} from ${JSON.stringify(effectPath)};
export const production = Layer.effectDiscard(Effect.die("Production must not start"));
export const Model = Schema.Struct({${field}:Schema.String, children:Schema.Array(Schema.suspend(()=>Model))}).annotate({identifier:"Overview"});`
}

const selection = (route = "/reference/model/") => {
  return `import {Model,production} from "./model";
export default {production,schemas:[{name:"Model",title:"Model",route:${JSON.stringify(route)},schema:Model,guide:"/guide/"}]};`
}

class MissingAddress extends Data.TaggedError("MissingAddress") {}

it.effect(
  "publishes authored and generated documents together, with resolved references and no reader scripts",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-reference-build-")

      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\n## Start\n[Model](/reference/model/#overview-2)",
      )
      yield* fileSystem.writeFileString(join(root, "model.ts"), declaration("name"))
      const referenceSources = {
        definition: { label: "model.ts", url: "https://example.test/model.ts#L3" },
        selection: { label: "references.ts", url: "https://example.test/references.ts#L2" },
      }

      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        selection().replace(
          "schema:Model",
          `schema:Model,referenceSources:${JSON.stringify(referenceSources)}`,
        ),
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Schema site"},base:"/docs/",schemaReferences:"references.ts"}',
      )

      const snapshot = yield* compileSite(root)

      assert.strictEqual(snapshot.index.documents.length, 2)
      assert.include(snapshot.dependencies, join(root, "model.ts"))
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })

      const html = yield* fileSystem.readFileString(join(root, "dist/reference/model/index.html"))

      const window = yield* windowFor(html)

      assert.strictEqual(window.document.title, "Model · Schema site")
      assert.strictEqual(window.document.querySelectorAll("script").length, 0)
      assert.include(window.document.body.textContent, "Encoded representation")
      assert.include(window.document.body.textContent, "children")
      assert.include(html, 'href="/docs/guide/"')
      assert.include(html, 'href="/docs/reference/model/#overview-2"')

      const sources = window.document.querySelector(".stato-reference-sources")
      assert.include(sources?.textContent ?? "", "Definition")
      assert.include(sources?.textContent ?? "", "Selected in")
      const markdown = yield* fileSystem.readFileString(join(root, "dist/reference/model/index.md"))
      Array.forEach([referenceSources.definition, referenceSources.selection], ({ label, url }) => {
        assert.strictEqual(sources?.querySelector(`a[href="${url}"]`)?.textContent, label)
        assert.include(markdown, `[${label}](${url})`)
      })

      const ids = Array.map(
        Array.fromIterable(window.document.querySelectorAll("[id]")),
        (node) => {
          return node.id
        },
      )

      assert.strictEqual(Array.dedupe(ids).length, ids.length)
      Array.forEach(Array.fromIterable(window.document.querySelectorAll("#toc a")), (anchor) => {
        return assert.isNotNull(
          window.document.getElementById(
            decodeURIComponent(anchor.getAttribute("href")?.slice(1) ?? ""),
          ),
        )
      })

      const guide = yield* fileSystem.readFileString(join(root, "dist/guide/index.html"))

      assert.include(guide, 'href="/docs/reference/model/#overview-2"')
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        selection().replace("schema:Model", "schema:Model,draft:true"),
      )

      const draftLink = yield* Effect.flip(compileSite(root))

      assert.include(draftLink.message, "draft")

      const development = yield* compileSite(root, {}, true)

      assert.include(
        Array.findFirst(development.assets, (asset) => {
          return asset.fileName === "reference/model/index.html"
        }).pipe(Option.getOrThrow).html,
        "Draft · Development preview",
      )
      yield* fileSystem.writeFileString(join(root, "references.ts"), selection("/guide/"))

      const collision = yield* Effect.flip(compileSite(root))

      assert.include(collision.message, "Duplicate route")
      assert.include(collision.message, "references.ts#Model")
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "supports reference-only sites and reports selected-module, schema and guide failures",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-reference-errors-")

      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"References"},schemaReferences:"references.ts"}',
      )

      const missing = yield* Effect.flip(compileSite(root))

      assert.include(missing.message, "references.ts")
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        'export default {schemas:[{name:"Bad",title:"Bad",route:"/bad/",schema:{}}]}',
      )

      const bad = yield* Effect.flip(compileSite(root))

      assert.include(bad.message, "schema")
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        `import {Schema} from ${JSON.stringify(effectPath)}; export default {schemas:[{name:"Count",title:"Count",route:"/count/",schema:Schema.NumberFromString,side:"type"}]}`,
      )

      const snapshot = yield* compileSite(root)

      assert.strictEqual(snapshot.index.documents.length, 1)
      const page = yield* windowFor(snapshot.assets[0]?.html ?? "")
      const search = yield* windowFor(snapshot.assets[1]?.html ?? "")

      assert.strictEqual(
        page.document.querySelector(".stato-brand")?.getAttribute("href"),
        "/count/",
      )
      assert.strictEqual(
        search.document.querySelector(".stato-brand")?.getAttribute("href"),
        "/count/",
      )
      assert.include(snapshot.assets[0]?.html ?? "", "Decoded type representation")
      assert.include(snapshot.index.documents[0]?.text ?? "", "number")

      const withGuide = (yield* fileSystem.readFileString(join(root, "references.ts"))).replace(
        'side:"type"',
        'side:"type",guide:"/missing/"',
      )

      yield* fileSystem.writeFileString(join(root, "references.ts"), withGuide)

      const link = yield* Effect.flip(compileSite(root))

      assert.include(link.message, "references.ts#Count")
      assert.include(link.message, "/missing/")
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect(
  "reloads imported schema definitions and recovers after invalid selections",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-reference-reload-")

      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\n## Start",
      )
      yield* fileSystem.writeFileString(join(root, "model.ts"), declaration("initialField"))
      yield* fileSystem.writeFileString(join(root, "references.ts"), selection())
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Reference reload"},schemaReferences:"references.ts"}',
      )

      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            optimizeDeps: { noDiscovery: true, include: [] },
            server: { host: "127.0.0.1", port: 0 },
          })
        }),
        (server) => {
          return Effect.promise(() => {
            return server.close()
          }).pipe(
            Effect.tap(() => {
              return Effect.sync(() => {
                return assert.strictEqual(server.watcher.listenerCount("all"), 0)
              })
            }),
          )
        },
      )

      yield* Effect.tryPromise(() => {
        return server.listen()
      })

      const address = server.httpServer?.address()

      if (!address || typeof address === "string") {
        return yield* new MissingAddress()
      }

      const read = Effect.tryPromise(() => {
        return fetch(`http://127.0.0.1:${address.port}/reference/model/`)
      }).pipe(
        Effect.flatMap((response) => {
          return Effect.tryPromise(() => {
            return response.text()
          })
        }),
      )

      assert.include(yield* read, "initialField")
      yield* fileSystem.writeFileString(join(root, "model.ts"), declaration("changedField"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .toContain("changedField")
      })
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        "export default {schemas:[{}]}",
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .toContain("new ErrorOverlay")
      })
      assert.include(yield* read, "changedField")
      yield* fileSystem.writeFileString(join(root, "references.ts"), selection())
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .not.toContain("new ErrorOverlay")
      })
    }).pipe(Effect.provide(testLayer))
  },
  45000,
)
