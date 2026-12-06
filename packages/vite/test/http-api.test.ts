import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { DeclarationCatalog, HttpDeclarationEdge } from "@stato/core/declaration-catalog"
import { Array, Effect, Option, Predicate, Schema } from "effect"
import { build, createServer } from "vite"
import { compileSite, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))

const apiPath = fileURLToPath(import.meta.resolve("effect/http-api"))

const definitions = (name = "name", draft = false) => {
  return `import {Schema,Effect,Layer} from ${JSON.stringify(effectPath)};
import {HttpApi,HttpApiEndpoint,HttpApiGroup,HttpApiSchema} from ${JSON.stringify(apiPath)};
const production=Layer.effectDiscard(Effect.die("Never build production"));
const User=Schema.Struct({${name}:Schema.String}).annotate({identifier:"User"});
const Api=HttpApi.make("users").add(HttpApiGroup.make("users").add(HttpApiEndpoint.post("create","/users",{payload:User,success:User.pipe(HttpApiSchema.status(201))})));
export default {production,schemas:[{name:"User",title:"User",route:"/user/",schema:User}],apis:[{name:"Api",title:"Users API",route:"/api/",api:Api,draft:${draft},guide:"/guide/"}]};`
}

const apiLink = "[API](/api/#post-users)"

const httpApiFixture = Effect.fnUntraced(function* (
  options: { readonly alias?: boolean; readonly draft?: boolean } = {},
) {
  const { root, fileSystem } = yield* fixture("stato-http-api-")
  const guide = join(root, "content/guide.md")

  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.makeDirectory(join(root, "content"))
  yield* fileSystem.writeFileString(
    guide,
    `---\ntitle: Guide\n---\n${options.alias ? "[API](/legacy-api/#post-users) · [OpenAPI](/legacy-api/openapi.json)" : apiLink}`,
  )
  yield* fileSystem.writeFileString(join(root, "references.ts"), definitions("name", options.draft))
  const config = {
    site: { title: "HTTP docs" },
    base: "/docs/",
    enhanceContent: false,
    references: "references.ts",
    ...(options.alias ? { aliases: { "/legacy-api/": "@ref/http-api:Api" } } : {}),
  }
  yield* fileSystem.writeFileString(
    join(root, "stato.config.ts"),
    `export default ${JSON.stringify(config)}`,
  )

  return { root, fileSystem, guide }
})

it.effect(
  "renders APIs and schemas through one index and emits OpenAPI JSON in a Vite build",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* httpApiFixture()
      const snapshot = yield* compileSite(root)

      assert.strictEqual(snapshot.index.documents.length, 3)

      const html = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "api/index.html"
        }),
      ).html

      const window = yield* windowFor(html)

      assert.strictEqual(window.document.title, "Users API · HTTP docs")
      assert.strictEqual(window.document.querySelectorAll("script").length, 0)
      assert.isNotNull(window.document.getElementById("post-users"))
      assert.isNotNull(
        window.document.querySelector('#post-users > .stato-section-link[href="#post-users"]'),
      )
      const operation = window.document.getElementById("post-users")?.closest("section")
      const model = operation?.querySelector('.stato-api-media a[href="/docs/api/#user-schema"]')
      assert.strictEqual(model?.textContent, "User")
      const definition = window.document.getElementById("user-schema")?.closest("section")
      assert.strictEqual(definition?.querySelector("dt")?.textContent, "name")
      assert.include(definition?.querySelector("dd")?.textContent ?? "", "Required · string")
      const disclosure = operation?.querySelector(".stato-api-media details")
      assert.isFalse(disclosure?.hasAttribute("open"))
      assert.include(
        disclosure?.querySelector("code")?.textContent ?? "",
        "#/components/schemas/User",
      )
      assert.include(html, 'href="/docs/user/"')
      assert.include(html, 'href="/docs/api/openapi.json"')
      assert.include(html, 'href="/docs/guide/"')
      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })

      const spec = JSON.parse(yield* fileSystem.readFileString(join(root, "dist/api/openapi.json")))

      assert.strictEqual(spec.openapi, "3.1.0")
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "resolves legacy API guide links and preserves the old OpenAPI download",
  () => {
    return Effect.gen(function* () {
      const { root } = yield* httpApiFixture({ alias: true })
      const moved = yield* compileSite(root)
      const download = (name: string) => {
        return moved.resources.find((resource) => {
          return resource.fileName === name
        })?.content
      }
      assert.isDefined(download("api/openapi.json"))
      assert.strictEqual(download("legacy-api/openapi.json"), download("api/openapi.json"))
      const guide = moved.assets.find((asset) => {
        return asset.fileName === "guide/index.html"
      })
      assert.include(guide?.html ?? "", 'href="/docs/api/openapi.json"')
      assert.include(guide?.html ?? "", 'href="/docs/api/#post-users"')
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "rejects collisions with API routes and OpenAPI downloads",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* httpApiFixture()
      yield* fileSystem.makeDirectory(join(root, "public/api"), { recursive: true })
      yield* fileSystem.writeFileString(join(root, "public/api/openapi.json"), "{}")
      assert.include((yield* Effect.flip(compileSite(root))).message, "collides")
      yield* fileSystem.remove(join(root, "public"), { recursive: true })
      yield* fileSystem.writeFileString(
        join(root, "content/api.md"),
        "---\ntitle: Collision\n---\nBody",
      )
      assert.include((yield* Effect.flip(compileSite(root))).message, "Duplicate route")
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "only serves draft API routes and downloads in development",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem, guide } = yield* httpApiFixture({ draft: true })

      assert.include((yield* Effect.flip(compileSite(root))).message, "draft")
      yield* fileSystem.writeFileString(guide, "---\ntitle: Guide\n---\nA guide")

      const published = yield* compileSite(root)

      assert.isFalse(
        published.resources.some((resource) => {
          return resource.fileName.startsWith("api/")
        }),
      )
      assert.isFalse(
        Array.some(published.assets, (asset) => {
          return asset.fileName === "api/index.html"
        }),
      )

      const development = yield* compileSite(root, {}, true)

      assert.isTrue(
        development.resources.some((resource) => {
          return resource.fileName === "api/openapi.json"
        }),
      )
      assert.include(
        Option.getOrThrow(
          Array.findFirst(development.assets, (asset) => {
            return asset.fileName === "api/index.html"
          }),
        ).html,
        "Draft · Development preview",
      )
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "reloads imported contracts and serves generated OpenAPI JSON with the configured base",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-http-api-reload-")

      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        "---\ntitle: Guide\n---\nGuide",
      )
      yield* fileSystem.writeFileString(join(root, "contracts.ts"), definitions("originalField"))
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        'export {default} from "./contracts"',
      )
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"HTTP docs"},base:"/docs/",references:"references.ts"}',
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

      if (!address || typeof address === "string") {
        return yield* Effect.die("Expected a listening server")
      }

      const url = `http://127.0.0.1:${address.port}/docs/api/`

      const read = Effect.tryPromise(() => {
        return fetch(url)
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
          .toContain("originalField")
      })

      const response = yield* Effect.tryPromise(() => {
        return fetch(`${url}openapi.json`)
      })

      assert.include(response.headers.get("content-type") ?? "", "application/json")
      assert.include(
        yield* Effect.tryPromise(() => {
          return response.text()
        }),
        "originalField",
      )
      yield* fileSystem.writeFileString(join(root, "contracts.ts"), definitions("updatedField"))
      yield* Effect.tryPromise(() => {
        return expect
          .poll(
            () => {
              return Effect.runPromise(read)
            },
            { timeout: 10000 },
          )
          .toContain("updatedField")
      })
      yield* fileSystem.writeFileString(join(root, "references.ts"), "export default {apis:[{}]}")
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
      assert.include(yield* read, "updatedField")
    }).pipe(Effect.provide(testLayer))
  },
  30000,
)

it.effect(
  "publishes HttpApi role-specific catalog edges with exact wire pointers",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* httpApiFixture()

      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"HTTP docs"},base:"/manual/",references:"references.ts",declarationCatalog:{package:"@example/users"}}',
      )
      const references = `import {Schema} from ${JSON.stringify(effectPath)};
import {HttpApi,HttpApiEndpoint,HttpApiGroup,HttpApiSchema,OpenApi} from ${JSON.stringify(apiPath)};
const User=Schema.Struct({name:Schema.String}).annotate({identifier:"User"});
const Missing=Schema.Struct({reason:Schema.String}).annotate({identifier:"Missing"}).pipe(HttpApiSchema.status(404));
const Anonymous=Schema.Struct({name:Schema.String}).annotate({title:"User"});
const Unselected=Schema.Struct({code:Schema.String}).annotate({identifier:"Unselected"});
const Api=HttpApi.make("users").add(HttpApiGroup.make("users").add(
  HttpApiEndpoint.get("get","/users/:id",{params:{id:Schema.String},success:User,error:Missing}),
  HttpApiEndpoint.post("create","/users",{payload:User,success:User}),
  HttpApiEndpoint.get("other","/other",{success:Anonymous}),
  HttpApiEndpoint.get("unselected","/unselected",{success:Unselected}),
)).annotateMerge(OpenApi.annotations({override:{"x-catalog-probe":true}}));
export default {schemas:[{name:"User",schema:User,route:"/user/"},{name:"Missing",schema:Missing}],
apis:[{name:"Api",title:"Users API",route:"/api/",api:Api}]};`
      yield* fileSystem.writeFileString(join(root, "references.ts"), references)

      const built = yield* compileSite(root)
      const resource = (fileName: string) => {
        return Option.getOrThrow(
          Array.findFirst(built.resources, (entry) => {
            return entry.fileName === fileName
          }),
        ).content
      }
      const catalog = Schema.decodeUnknownSync(Schema.fromJsonString(DeclarationCatalog))(
        resource("stato-declarations.json"),
      )
      const httpEdges = Array.filter(catalog.edges, Schema.is(HttpDeclarationEdge))
      const openApi = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.JsonObject))(
        resource("api/openapi.json"),
      )
      const at = (pointer: string) => {
        return Array.reduce<string, unknown>(
          pointer.split("/").slice(1),
          openApi,
          (value, segment) => {
            const key = segment.replaceAll("~1", "/").replaceAll("~0", "~")

            return Predicate.isReadonlyObject(value) ? value[key] : undefined
          },
        )
      }
      const records = catalog.records.filter(({ key }) => {
        return key.kind === "http-api"
      })
      const get = Option.getOrThrow(
        Array.findFirst(records, ({ key }) => {
          return key.path[0]?.key === "users.get"
        }),
      )
      assert.deepEqual(get.citation, { route: "/manual/api/", fragment: "get-usersid" })
      assert.deepEqual(get.facts, [
        {
          kind: "http-operation",
          method: "GET",
          path: "/users/{id}",
          operationId: "users.get",
          parameters: [{ name: "id", location: "path", required: true }],
        },
      ])
      const getEdges = httpEdges.filter(({ from }) => {
        return from.path[0]?.key === "users.get"
      })
      const response = Option.getOrThrow(
        Array.findFirst(getEdges, ({ role }) => {
          return role === "http-response"
        }),
      )
      const error = Option.getOrThrow(
        Array.findFirst(getEdges, ({ role }) => {
          return role === "http-error"
        }),
      )
      assert.deepEqual(response.slot, ["200", "application/json"])
      assert.deepEqual(error.slot, ["404", "application/json"])
      assert.equal(error.to.kind === "selected" ? error.to.key.name : "", "Missing")
      assert.equal(error.evidence[0]?.origin, "override")
      assert.equal(error.evidence[0]?.location.path, "/manual/api/openapi.json")
      assert.deepEqual(at(error.evidence[0]?.location.pointer ?? ""), JSON.parse(error.wire))

      const createEdges = httpEdges.filter(({ from }) => {
        return from.path[0]?.key === "users.create"
      })
      assert.deepEqual(
        createEdges.map(({ direction, to }) => {
          return [direction, to.kind === "selected" ? to.key.name : undefined]
        }),
        [
          ["input", "User"],
          ["output", "User"],
        ],
        JSON.stringify(createEdges),
      )

      const inline = Option.getOrThrow(
        Array.findFirst(httpEdges, ({ from }) => {
          return from.path[0]?.key === "users.other"
        }),
      )
      assert.deepEqual(inline.to, { kind: "inline" })
      assert.include(inline.wire, '"title": "User"')
      const unresolved = Option.getOrThrow(
        Array.findFirst(httpEdges, ({ from }) => {
          return from.path[0]?.key === "users.unselected"
        }),
      )
      assert.equal(unresolved.to.kind, "unknown")
      assert.include(unresolved.wire, "#/components/schemas/Unselected")
      const article = yield* windowFor(
        Option.getOrThrow(
          Array.findFirst(built.assets, (asset) => {
            return asset.fileName === "api/index.html"
          }),
        ).html,
      )
      assert.isNotNull(article.document.getElementById(get.citation.fragment ?? ""))
      yield* fileSystem.writeFileString(
        join(root, "references.ts"),
        references.replace(
          "success:Anonymous}),",
          'success:Anonymous}).annotateMerge(OpenApi.annotations({override:{operationId:"users.get"}})),',
        ),
      )
      assert.include(
        (yield* Effect.flip(compileSite(root))).message,
        "Duplicate OpenAPI operationId: users.get",
      )
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)
