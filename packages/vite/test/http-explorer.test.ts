import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))
const httpApiPath = fileURLToPath(import.meta.resolve("effect/http-api"))
const explorerPath = fileURLToPath(import.meta.resolve("@stato/ui/http-api-explorer"))
const config = (entry = "explorers.ts", enhanceContent = true) => {
  return `export default {site:{title:"Explorer"},base:"/docs/",search:false,references:"references.ts",httpApiExplorer:${JSON.stringify(entry)},enhanceContent:${enhanceContent}}`
}
const registry = (operation = "users.list", target = "http://localhost:4174") => {
  return `import {Effect,Schema} from ${JSON.stringify(effectPath)};
import {httpApiExplorer} from ${JSON.stringify(explorerPath)};
export default {"http-api:Users":{${JSON.stringify(operation)}:httpApiExplorer({target:${JSON.stringify(target)},input:Schema.Struct({}),execute:()=>Effect.die("NEVER_EXECUTE_AT_BUILD")})}}`
}
const setup = Effect.fn("test.httpExplorerFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-http-explorer-")
  yield* fileSystem.makeDirectory(join(root, "content"))
  // Installed consumers keep Vite's temporary config bundles outside content watching.
  yield* fileSystem.makeDirectory(join(root, "node_modules"))
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.writeFileString(
    join(root, "content/index.md"),
    "---\ntitle: Guide\n---\nRead [API](/api/).",
  )
  yield* fileSystem.writeFileString(
    join(root, "references.ts"),
    `import {Schema} from ${JSON.stringify(effectPath)};import {HttpApi,HttpApiGroup,HttpApiEndpoint} from ${JSON.stringify(httpApiPath)};
if(typeof window!=="undefined")throw new Error("SERVER_ENTRY_NOT_FOR_BROWSER");
export default {apis:[{name:"Users",title:"Users",route:"/api/",api:HttpApi.make("users").add(HttpApiGroup.make("users").add(HttpApiEndpoint.get("list","/users",{success:Schema.Array(Schema.String)})))}]}`,
  )
  yield* fileSystem.writeFileString(join(root, "explorers.ts"), registry())
  yield* fileSystem.writeFileString(join(root, "stato.config.ts"), config())

  return { root, fileSystem }
})

it.effect(
  "builds selected operation controls without executing requests and validates source selections",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      const html = yield* fileSystem.readFileString(join(root, "dist/api/index.html"))
      assert.include(html, 'data-stato-http-api="http-api:Users"')
      assert.include(html, 'data-stato-operation="users.list"')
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
      assert.notInclude(Array.join(scripts, "\n"), "SERVER_ENTRY_NOT_FOR_BROWSER")
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        config("explorers.ts", false),
      )
      const snapshot = yield* compileSite(root)
      const page = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "api/index.html"
        }),
      )
      assert.notInclude(page.html, "<script")
      assert.include(page.html, "Interactive requests require JavaScript")
      yield* fileSystem.writeFileString(join(root, "explorers.ts"), registry("users.missing"))
      const missing = yield* compileSite(root).pipe(Effect.flip)
      assert.include(missing.message, "unknown operationId users.missing")
      assert.include(missing.message, "explorers.ts")
      yield* fileSystem.writeFileString(
        join(root, "explorers.ts"),
        registry("users.list", "file:///private"),
      )
      assert.include((yield* compileSite(root).pipe(Effect.flip)).message, "HTTP(S) target")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.live(
  "reloads the explicit HttpApi browser entry when its configuration changes",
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

      yield* Effect.tryPromise(() => {
        return fetch(`http://127.0.0.1:${address.port}/docs/`)
      }).pipe(Effect.timeout("15 seconds"))
      const read = Effect.fn(function* () {
        const response = yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/docs/@id/virtual:stato-content`)
        })

        return yield* Effect.tryPromise(() => {
          return response.text()
        })
      })
      assert.include(yield* read().pipe(Effect.timeout("15 seconds")), "explorers.ts")
      yield* fileSystem.writeFileString(join(root, "stato.config.ts"), config("alternative.ts"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read())
            },
            { timeout: 10000 },
          )
          .toContain("alternative.ts")
      })
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
