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

it.effect(
  "publishes exact reverse citations and role groups in both outputs",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const http = fileURLToPath(import.meta.resolve("effect/http-api"))
      const rpc = fileURLToPath(import.meta.resolve("effect/rpc"))
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        `import {Schema} from ${JSON.stringify(effectPath)};
import {HttpApi,HttpApiEndpoint,HttpApiGroup,HttpApiSchema} from ${JSON.stringify(http)};
import {Rpc,RpcGroup} from ${JSON.stringify(rpc)};
const Missing=Schema.Struct({message:Schema.String}).annotate({identifier:"UserNotFound"}).pipe(HttpApiSchema.status(404));
const Unselected=Schema.Struct({code:Schema.String}).annotate({identifier:"Unselected"});
const Person=Schema.Struct({name:Schema.String});
const Api=HttpApi.make("users").add(HttpApiGroup.make("users").add(
HttpApiEndpoint.get("find","/users/:id",{params:{id:Schema.String},success:Person,error:Missing}),
HttpApiEndpoint.get("other","/other",{success:Unselected})));
const Users=RpcGroup.make(Rpc.make("FindUser",{success:Person,error:Missing}),Rpc.make("UserEvents",{success:Person,error:Missing,stream:true}));
export default {schemas:[{name:"Person",schema:Person},{name:"UserNotFound",schema:Missing,route:"/missing/"}],
apis:[{name:"Api",api:Api,title:"Users HTTP",route:"/http/"}],
rpcs:[{name:"Users",group:Users,title:"Users RPC",route:"/rpc/",version:"1.0"}]};`,
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Manual"},base:"/manual/",search:false,enhanceContent:false,references:"references.ts",declarationCatalog:{package:"@example/users"}}',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/hidden.md"),
        "---\ntitle: Unpublished guide\nguideKey: hidden\ndraft: true\n---\n[Missing](@ref/schema:UserNotFound)",
      )
      const site = yield* compileSite(root)
      const page = (fileName: string) => {
        return Option.getOrThrow(
          Array.findFirst(site.assets, (asset) => {
            return asset.fileName === fileName
          }),
        ).html
      }
      const errorPage = yield* windowFor(page("missing/index.html"))
      const panel = errorPage.document.querySelector('aside[aria-label="Used by"]')
      assert.isNotNull(panel)
      assert.include(panel?.textContent ?? "", "HTTP errors")
      assert.include(panel?.textContent ?? "", "RPC errors")
      assert.include(panel?.textContent ?? "", "could not resolve targets for 1 relationship")
      assert.notInclude(errorPage.document.body.textContent, "Unpublished guide")
      assert.notInclude(page("standalone/index.html"), 'aria-label="Used by"')
      assert.notInclude(page("missing/index.html"), "<script")
      const links = Array.fromIterable(panel?.querySelectorAll("a") ?? [])
      assert.deepEqual(
        Array.map(links, (link) => {
          return link.getAttribute("href")
        }),
        [
          "/manual/http/#get-usersid",
          "/manual/rpc/#finduser-error",
          "/manual/rpc/#userevents-error",
        ],
      )
      const markdown = Option.getOrThrow(
        Array.findFirst(site.resources, (resource) => {
          return resource.fileName === "missing/index.md"
        }),
      ).content
      assert.include(markdown, "## Used by")
      assert.include(markdown, "### HTTP errors")
      assert.include(markdown, "### RPC errors")
      for (const link of links) {
        const href = link.getAttribute("href") ?? ""
        const [route, anchor] = href.split("#")
        assert.isString(anchor)
        const target = yield* windowFor(page(`${route?.slice("/manual/".length)}index.html`))
        assert.isNotNull(target.document.getElementById(decodeURIComponent(anchor ?? "")))
        assert.include(markdown, `(${href})`)
      }
      assert.include(links[0]?.textContent ?? "", "users.find")
      assert.include(links[1]?.textContent ?? "", "FindUser")
      assert.include(links[2]?.textContent ?? "", "UserEvents")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)
