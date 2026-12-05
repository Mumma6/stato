import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { Array, Effect, Option } from "effect"
import { createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))

const source = (name: string) => {
  return `import {Effect} from ${JSON.stringify(effectPath)};
throw new Error("References must never import this source module");
/** A plain function. Read the [guide](/guide/). 
 * @since 1.0.0
 */
export const ${name}=(input:string):string=>input;
/** A lazy Effect operation. 
 * @since 1.0.0
 */
export const effectful=(input:string)=>Effect.succeed(input);
/** A domain model. 
 * @since 1.0.0
 */
export interface Person {readonly name:string}
/** An identifier. 
 * @since 1.0.0
 */
export type Id=string;
/** Hidden.
 * @internal
 */
export const secret=42;`
}

const config =
  'export default {site:{title:"Mixed docs"},base:"/docs/",enhanceContent:false,typescriptReferences:[{source:"api.ts",title:"API",route:"/api/"}]}'

it.effect(
  "extracts ordinary and Effect TypeScript without execution and validates the shared rendered links",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-typescript-")

      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\n[API](/api/#greet)",
      )
      yield* fileSystem.writeFileString(join(root, "stato.config.ts"), config)
      yield* fileSystem.writeFileString(join(root, "api.ts"), source("greet"))

      const snapshot = yield* compileSite(root)

      const html =
        Option.getOrUndefined(
          Array.findFirst(snapshot.assets, (asset) => {
            return asset.fileName === "api/index.html"
          }),
        )?.html ?? ""

      const window = yield* windowFor(html)

      assert.strictEqual(window.document.title, "API · Mixed docs")
      assert.include(window.document.body.textContent, "Effect.Effect")
      assert.include(html, 'href="/docs/guide/"')
      assert.isNotNull(window.document.getElementById("greet"))
      assert.isNotNull(window.document.getElementById("person"))
      assert.notInclude(window.document.body.textContent, "secret")
      assert.strictEqual(window.document.querySelectorAll("script").length, 0)
      yield* fileSystem.writeFileString(
        join(root, "api.ts"),
        "/** <script>bad</script> */\nexport const bad = 1",
      )

      const unsupported = yield* Effect.flip(compileSite(root))

      assert.include(unsupported.message, "api.ts")
      assert.include(unsupported.message, "Unsupported generated Markdown")
      yield* fileSystem.writeFileString(
        join(root, "api.ts"),
        "/** {@link other} */\nexport const bad = 1",
      )

      const link = yield* Effect.flip(compileSite(root))

      assert.include(link.message, "inline link tags")
    }).pipe(Effect.provide(testLayer))
  },
)

it.effect(
  "reloads selected TypeScript source without importing it and retains the valid page after invalid content",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-typescript-reload-")

      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\nRead this guide.",
      )
      yield* fileSystem.writeFileString(join(root, "stato.config.ts"), config)
      yield* fileSystem.writeFileString(join(root, "api.ts"), source("before"))
      yield* fileSystem.writeFileString(
        join(root, "helper.ts"),
        'export const label={transitiveBefore:"value"}',
      )
      yield* fileSystem.writeFileString(
        join(root, "api.ts"),
        `${source("before")}\nimport {label} from "./helper.js"; export const dependent=()=>label`,
      )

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

      assert.isTrue(address !== null && typeof address === "object")

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening server")
      }

      const read = Effect.tryPromise(() => {
        return fetch(`http://127.0.0.1:${address.port}/docs/api/`)
      }).pipe(
        Effect.flatMap((response) => {
          return Effect.tryPromise(() => {
            return response.text()
          })
        }),
      )

      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .toContain('id="before"')
      })
      yield* fileSystem.writeFileString(
        join(root, "helper.ts"),
        'export const label={transitiveAfter:"value"}',
      )
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .toContain("transitiveAfter")
      })
      yield* fileSystem.writeFileString(join(root, "api.ts"), source("after"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .toContain('id="after"')
      })
      yield* fileSystem.writeFileString(
        join(root, "api.ts"),
        "/** <script>bad</script> */\nexport const broken=1",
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
      assert.include(yield* read, 'id="after"')
    }).pipe(Effect.provide(testLayer))
  },
  30000,
)
