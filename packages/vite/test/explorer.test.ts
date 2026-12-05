import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))
const explorerPath = fileURLToPath(import.meta.resolve("@stato/ui/explorer"))
const configuration = (entry = "explorers.ts", enhanceContent = true) => {
  return `export default {site:{title:"Explorer"},base:"/docs/",references:"references.ts",schemaExplorer:${JSON.stringify(entry)},enhanceContent:${enhanceContent}}`
}

const setup = Effect.fn("test.explorerFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-explorer-")
  yield* fileSystem.makeDirectory(join(root, "content"))
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.writeFileString(
    join(root, "schema.ts"),
    `import {Schema} from ${JSON.stringify(effectPath)};
export const User=Schema.Struct({name:Schema.String.check(Schema.makeFilter(value=>{if(typeof window==="undefined")throw new Error("NEVER_VALIDATE_DURING_BUILD");return value.length>=2;}))});`,
  )
  yield* fileSystem.writeFileString(
    join(root, "references.ts"),
    `import {User} from "./schema";
if(typeof window!=="undefined")throw new Error("SERVER_REFERENCE_MODULE_MUST_NOT_SHIP");
export default {schemas:[{name:"User",title:"User",route:"/user/",schema:User}]};`,
  )
  yield* fileSystem.writeFileString(
    join(root, "explorers.ts"),
    `import {schemaExplorer} from ${JSON.stringify(explorerPath)};import {User} from "./schema";export default {"schema:User":schemaExplorer(User)};`,
  )
  yield* fileSystem.writeFileString(join(root, "stato.config.ts"), configuration())
  yield* fileSystem.writeFileString(
    join(root, "content/index.md"),
    '---\ntitle: Guide\n---\n::Schema{ref="schema:User" explore="true"}',
  )

  return { root, fileSystem }
})

it.effect(
  "builds explicit browser Schemas without validating during generation and preserves static fallback",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      const html = yield* fileSystem.readFileString(join(root, "dist/index.html"))
      const window = yield* windowFor(html)
      assert.strictEqual(window.document.querySelectorAll("[data-stato-explorer]").length, 1)
      assert.include(window.document.body.textContent, "name")
      assert.include(html, 'src="/docs/assets/')
      const files = yield* fileSystem.readDirectory(join(root, "dist/assets"))
      const scripts = yield* Effect.forEach(
        Array.filter(files, (file) => {
          return file.endsWith(".js")
        }),
        (file) => {
          return fileSystem.readFileString(join(root, "dist/assets", file))
        },
      )
      assert.notInclude(Array.join(scripts, "\n"), "SERVER_REFERENCE_MODULE_MUST_NOT_SHIP")
      assert.include(Array.join(scripts, "\n"), "NEVER_VALIDATE_DURING_BUILD")
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        configuration("explorers.ts", false),
      )
      const staticSite = yield* compileSite(root)
      const asset = Option.getOrThrow(
        Array.findFirst(staticSite.assets, (asset) => {
          return asset.fileName === "index.html"
        }),
      )
      assert.notInclude(asset.html, "<script")
      assert.include(asset.html, "Interactive validation requires JavaScript")
      yield* fileSystem.writeFileString(join(root, "explorers.ts"), "export default {}")
      assert.include((yield* compileSite(root).pipe(Effect.flip)).message, 'ref="schema:User"')
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Explorer"},references:"references.ts"}',
      )
      assert.include(
        (yield* compileSite(root).pipe(Effect.flip)).message,
        "schemaExplorer browser module",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        '---\ntitle: Guide\n---\n:::Tabs\n:::Tab{title="User"}\n::Schema{ref="schema:User" explore="true"}\n:::\n:::',
      )
      assert.include((yield* compileSite(root).pipe(Effect.flip)).message, "outside Tabs")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "updates the virtual browser entry when the configured public Schema module changes",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      yield* fileSystem.copyFile(join(root, "explorers.ts"), join(root, "alternative.ts"))
      const server = yield* Effect.acquireRelease(
        Effect.tryPromise(() => {
          return createServer({
            root,
            configFile: false,
            logLevel: "silent",
            plugins: [stato()],
            server: { host: "127.0.0.1", port: 0 },
            optimizeDeps: { noDiscovery: true, include: [] },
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

      const read = (path: string) => {
        return Effect.gen(function* () {
          const response = yield* Effect.tryPromise(() => {
            return fetch(`http://127.0.0.1:${address.port}/docs/${path}`)
          })

          return yield* Effect.tryPromise(() => {
            return response.text()
          })
        })
      }
      yield* read("")
      assert.include(yield* read("@id/virtual:stato-content"), "explorers.ts")
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        configuration("alternative.ts"),
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read("@id/virtual:stato-content"))
            },
            { timeout: 10000 },
          )
          .toContain("alternative.ts")
      })
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
