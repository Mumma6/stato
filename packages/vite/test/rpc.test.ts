import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { DeclarationCatalog, RpcDeclarationEdge } from "@stato/core/declaration-catalog"
import { Array, Effect, Option, Schema } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))
const rpcPath = fileURLToPath(import.meta.resolve("effect/rpc"))

const definitions = (field = "originalField", draft = false) => {
  return `import {Schema,Effect,Layer} from ${JSON.stringify(effectPath)};
import {Rpc,RpcGroup} from ${JSON.stringify(rpcPath)};
const User=Schema.Struct({${field}:Schema.String}).annotate({identifier:"User"});
const Group=RpcGroup.make(Rpc.make("Find",{payload:{id:Schema.String},success:User}));
const handlers=Group.toLayer(Effect.die("Do not acquire handlers"));
const production=Layer.effectDiscard(Effect.die("Never build production"));
export default {schemas:[{name:"User",title:"User",route:"/user/",schema:User}],rpcs:[{name:"Users",title:"Users RPC",route:"/rpc/",group:Group,version:"1.0",draft:${draft}}]};`
}

const setup = Effect.fn("test.rpcFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-rpc-")
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.makeDirectory(join(root, "content"))
  yield* fileSystem.writeFileString(
    join(root, "content/guide.md"),
    "---\ntitle: Guide\n---\n[Find](@ref/rpc:Users#find)",
  )
  yield* fileSystem.writeFileString(join(root, "contracts.ts"), definitions())
  yield* fileSystem.writeFileString(
    join(root, "references.ts"),
    'export {default} from "./contracts"',
  )
  yield* fileSystem.writeFileString(
    join(root, "stato.config.ts"),
    'export default {site:{title:"RPC docs"},base:"/docs/",enhanceContent:false,references:"references.ts"}',
  )

  return { root, fileSystem }
})

it.effect(
  "publishes static RPC reading, stable links and OpenRPC through the shared document pipeline",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const snapshot = yield* compileSite(root)
      const asset = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "rpc/index.html"
        }),
      )
      const window = yield* windowFor(asset.html)
      assert.strictEqual(window.document.querySelectorAll("script").length, 0)
      assert.isNotNull(window.document.getElementById("find"))
      assert.isNotNull(window.document.getElementById("find-payload"))
      assert.isNotNull(window.document.querySelector('#find > .stato-section-link[href="#find"]'))
      assert.isNotNull(
        window.document.querySelector('#find-payload > .stato-section-link[href="#find-payload"]'),
      )
      assert.include(asset.html, 'href="/docs/user/"')
      assert.include(asset.html, 'href="/docs/rpc/openrpc.json"')
      const guide = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "guide/index.html"
        }),
      )
      assert.include(guide.html, 'href="/docs/rpc/#find"')
      assert.include(
        Option.getOrThrow(
          Array.findFirst(snapshot.assets, (asset) => {
            return asset.fileName === "search/index.html"
          }),
        ).html,
        "Users RPC",
      )
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      assert.include(
        yield* fileSystem.readFileString(join(root, "dist/rpc/openrpc.json")),
        '"openrpc": "1.3.2"',
      )

      const markdown = yield* fileSystem.readFileString(join(root, "dist/rpc/index.md"))
      assert.include(markdown, "## Find")
      assert.include(markdown, "`originalField` · Required")
      assert.include(markdown, "(/docs/rpc/openrpc.json)")
      assert.include(markdown, "(/docs/user/index.md)")

      yield* fileSystem.writeFileString(
        join(root, "contracts.ts"),
        definitions("originalField", true),
      )
      assert.include((yield* compileSite(root).pipe(Effect.flip)).message, "draft")
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\nGuide",
      )
      const published = yield* compileSite(root)
      assert.isFalse(
        Array.some(published.resources, (resource) => {
          return resource.fileName === "rpc/openrpc.json"
        }),
      )
      const preview = yield* compileSite(root, {}, true)
      assert.isTrue(
        Array.some(preview.resources, (resource) => {
          return resource.fileName === "rpc/openrpc.json"
        }),
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "reloads imported RPC contracts and retains valid reading after reference validation fails",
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

      const url = `http://127.0.0.1:${address.port}/docs/rpc/`
      const read = (url: string) => {
        return Effect.gen(function* () {
          const response = yield* Effect.tryPromise(() => {
            return fetch(url)
          })

          return yield* Effect.tryPromise(() => {
            return response.text()
          })
        })
      }
      const contains = (expected: string) => {
        return Effect.tryPromise(() => {
          return expect
            .poll(
              () => {
                return Effect.runPromise(read(url))
              },
              { timeout: 10000 },
            )
            .toContain(expected)
        })
      }

      assert.include(yield* read(url), "originalField")
      assert.include(yield* read(`${url}openrpc.json`), "originalField")
      yield* fileSystem.writeFileString(join(root, "contracts.ts"), definitions("updatedField"))
      yield* contains("updatedField")
      yield* fileSystem.writeFileString(join(root, "references.ts"), "export default {rpcs:[{}]}")
      yield* contains("new ErrorOverlay")
      assert.include(yield* read(url), "updatedField")
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        'export {default} from "./contracts"',
      )
      yield* contains("updatedField")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "publishes declared application errors even when OpenRPC omits literal errors",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\nRead the [RPC](@ref/rpc:Users).",
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"RPC docs"},base:"/manual/",enhanceContent:false,references:"references.ts",declarationCatalog:{package:"@example/users"}}',
      )
      yield* fileSystem.writeFileString(
        join(root, "contracts.ts"),
        `import {Schema} from ${JSON.stringify(effectPath)};
import {Rpc,RpcGroup,RpcMiddleware} from ${JSON.stringify(rpcPath)};
const User=Schema.Struct({name:Schema.String}).annotate({identifier:"User"});
class Missing extends Schema.TaggedError()("UserNotFound",{message:Schema.String}) {}
const Denied=Schema.Struct({reason:Schema.String}).annotate({identifier:"Denied"});
class Authentication extends RpcMiddleware.Service()("fixture/Authentication",{error:Denied}) {}
const Group=RpcGroup.make(
  Rpc.make("UserEvents",{success:User,error:Missing,stream:true}),
  Rpc.make("FindUser",{payload:{id:Schema.String},success:User,error:Missing}),
).middleware(Authentication);
export default {schemas:[{name:"User",schema:User},{name:"Missing",schema:Missing}],
rpcs:[{name:"Users",title:"Users RPC",route:"/rpc/",group:Group,version:"1.0"}]};`,
      )
      const snapshot = yield* compileSite(root)
      const resource = (fileName: string) => {
        return Option.getOrThrow(
          Array.findFirst(snapshot.resources, (entry) => {
            return entry.fileName === fileName
          }),
        ).content
      }
      const catalog = Schema.decodeUnknownSync(Schema.fromJsonString(DeclarationCatalog))(
        resource("stato-declarations.json"),
      )
      const rpcEdges = Array.filter(catalog.edges, Schema.is(RpcDeclarationEdge))
      const rpc = Schema.decodeUnknownSync(
        Schema.fromJsonString(
          Schema.Struct({
            methods: Schema.Array(
              Schema.Struct({
                name: Schema.String,
                errors: Schema.optionalKey(Schema.Unknown),
                "x-effect-stream": Schema.optionalKey(Schema.Unknown),
              }),
            ),
          }),
        ),
      )(resource("rpc/openrpc.json"))
      const find = Option.getOrThrow(
        Array.findFirst(catalog.records, ({ key }) => {
          return key.kind === "rpc" && key.path[0]?.key === "FindUser"
        }),
      )
      const events = Option.getOrThrow(
        Array.findFirst(catalog.records, ({ key }) => {
          return key.kind === "rpc" && key.path[0]?.key === "UserEvents"
        }),
      )
      const streamMethod = Option.getOrThrow(
        Array.findFirst(rpc.methods, ({ name }) => {
          return name === "UserEvents"
        }),
      )
      assert.isTrue(
        rpc.methods.every((method) => {
          return method.errors === undefined
        }),
      )
      assert.match(JSON.stringify(find.facts), /"mode":"unary"[\s\S]+"state":"unknown"/u)
      const streamFact = events.facts[0]
      assert.equal(streamFact?.kind, "rpc-method")
      if (streamFact?.kind !== "rpc-method") {
        return assert.fail("Missing RPC fact")
      }
      assert.equal(streamFact.mode, "stream")
      assert.deepEqual(
        JSON.parse(streamFact.streamExtension ?? ""),
        streamMethod["x-effect-stream"],
      )

      const errors = Array.filter(rpcEdges, (edge) => {
        return edge.role === "rpc-error"
      })
      for (const tag of ["FindUser", "UserEvents"]) {
        const match = Option.getOrThrow(
          Array.findFirst(errors, ({ from, to }) => {
            return from.path[0]?.key === tag && to.kind === "selected"
          }),
        )
        assert.equal(match.to.kind === "selected" ? match.to.key.name : "", "Missing")
        assert.equal(match.errorProvenance, "operation-and-middleware")
        assert.include(match.structuralType, "UserNotFound")
        assert.isTrue(
          Array.some(errors, ({ from, to }) => {
            return (
              from.path[0]?.key === tag && to.kind === "unknown" && to.reason.includes("Denied")
            )
          }),
        )
      }
      const unary = Option.getOrThrow(
        Array.findFirst(rpcEdges, (edge) => {
          return edge.role === "rpc-result"
        }),
      )
      const stream = Option.getOrThrow(
        Array.findFirst(rpcEdges, (edge) => {
          return edge.role === "rpc-stream-item"
        }),
      )
      assert.equal(unary.from.path[0]?.key, "FindUser")
      assert.equal(stream.from.path[0]?.key, "UserEvents")
      assert.equal(unary.citation.fragment, "finduser-success")
      assert.equal(stream.citation.fragment, "userevents-success")
      assert.equal(stream.evidence[1]?.location?.kind, "artifact")
      const window = yield* windowFor(
        Option.getOrThrow(
          Array.findFirst(snapshot.assets, (entry) => {
            return entry.fileName === "rpc/index.html"
          }),
        ).html,
      )
      assert.isNotNull(window.document.getElementById(unary.citation.fragment ?? ""))
      assert.isNotNull(window.document.getElementById(stream.citation.fragment ?? ""))
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)
