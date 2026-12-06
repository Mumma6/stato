import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { DeclarationCatalog, GuideDeclarationEdge } from "@stato/core/declaration-catalog"
import { createSearchIndex, searchDocuments } from "@stato/search"
import { Array, Effect, Option, Schema } from "effect"
import { build, createServer } from "vite"
import { compileSite, parsePage, stato } from "../src/index.js"
import { fixture, testLayer, windowFor } from "./fixtures.js"

const effectPath = fileURLToPath(import.meta.resolve("effect"))

const definitions = (field = "originalField", draft = false, route = "/reference/user/") => {
  return `import {Schema,Effect,Layer} from ${JSON.stringify(effectPath)};
const production=Layer.effectDiscard(Effect.die("Never build production"));
const Guard=Schema.String.check(Schema.makeFilter(()=>{throw new Error("Never execute validators")}));
const User=Schema.Struct({${field}:Guard.annotate({description:"Findable description"}),age:Schema.NumberFromString,nickname:Schema.optionalKey(Schema.String)}).annotate({identifier:"User",description:"<script>unsafe annotation</script>"});
export default {schemas:[{name:"User",title:"User",route:${JSON.stringify(route)},schema:User,draft:${draft},guide:"/guide/"}]};`
}

const setup = Effect.fn("test.embeddingsFixture")(function* () {
  const { root, fileSystem } = yield* fixture("stato-embeddings-")
  yield* fileSystem.makeDirectory(join(root, "content"))
  yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
  yield* fileSystem.writeFileString(join(root, "contracts.ts"), definitions())
  yield* fileSystem.writeFileString(
    join(root, "references.ts"),
    'export {default} from "./contracts"',
  )
  yield* fileSystem.writeFileString(
    join(root, "stato.config.ts"),
    'export default {site:{title:"Embeds"},base:"/docs/",enhanceContent:false,references:"references.ts"}',
  )
  yield* fileSystem.writeFileString(
    join(root, "content/guide.md"),
    '---\ntitle: Guide\n---\n## User input\n\n::Schema{ref="schema:User"}\n\n::Schema{ref="schema:User"}\n',
  )

  return { root, fileSystem }
})

it.effect(
  "reuses selected Schema reading in static Markdown, canonical links and search without duplicate anchors",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const snapshot = yield* compileSite(root)
      const guide = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "guide/index.html"
        }),
      )
      const window = yield* windowFor(guide.html)
      const document = window.document
      assert.strictEqual(document.querySelectorAll(".stato-schema-embed").length, 2)
      assert.strictEqual(document.querySelectorAll("script").length, 0)
      assert.include(document.body.textContent, "originalField")
      assert.include(document.body.textContent, "Optional")
      assert.include(document.body.textContent, "Findable description")
      assert.include(guide.html, "&lt;script&gt;unsafe annotation&lt;/script&gt;")
      assert.include(guide.html, 'href="/docs/reference/user/#user"')
      assert.strictEqual(document.querySelectorAll(".stato-schema-embed [id]").length, 0)
      assert.strictEqual(document.querySelectorAll(".stato-schema-embed h2").length, 0)
      assert.strictEqual(
        document.querySelectorAll(".stato-schema-embed .stato-section-link").length,
        0,
      )

      const reference = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "reference/user/index.html"
        }),
      )
      const referenceWindow = yield* windowFor(reference.html)

      assert.isNotNull(
        referenceWindow.document.querySelector('#user > .stato-section-link[href="#user"]'),
      )
      assert.include(guide.html, 'href="/docs/reference/user/"')
      assert.include(guide.html, 'href="#user-input"')
      const results = searchDocuments(createSearchIndex(snapshot.index, "/docs/"), "Findable")
      assert.isTrue(
        Array.some(results, (result) => {
          return result.url === "/docs/guide/"
        }),
      )

      yield* Effect.tryPromise(() => {
        return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
      })
      assert.include(
        yield* fileSystem.readFileString(join(root, "dist/guide/index.html")),
        "originalField",
      )
      yield* fileSystem.writeFileString(
        join(root, "contracts.ts"),
        definitions("originalField", false, "/moved/"),
      )
      const moved = yield* compileSite(root)
      assert.include(
        Option.getOrThrow(
          Array.findFirst(moved.assets, (asset) => {
            return asset.fileName === "guide/index.html"
          }),
        ).html,
        'href="/docs/moved/#user"',
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "validates embed attributes, selection and draft publication with the source and field",
  () => {
    return Effect.gen(function* () {
      yield* Effect.forEach(
        [
          "::Schema",
          '::Schema{ref="rpc:Users"}',
          '::Schema{ref="schema:User#overview"}',
          '::Schema{ref="schema:User" unsupported="true"}',
          ':::Schema{ref="schema:User"}\nIgnored content\n:::',
        ],
        (markdown) => {
          return Effect.gen(function* () {
            const failure = yield* parsePage("bad.md", `---\ntitle: Bad\n---\n${markdown}`).pipe(
              Effect.flip,
            )
            assert.include(failure.message, "bad.md")
            assert.include(failure.message, "Schema")
          })
        },
      )
      const { root, fileSystem } = yield* setup()
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        '---\ntitle: Guide\n---\n::Schema{ref="schema:Missing"}',
      )
      const missing = yield* compileSite(root).pipe(Effect.flip)
      assert.include(missing.message, "guide.md")
      assert.include(missing.message, 'ref="schema:Missing"')
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        '---\ntitle: Guide\n---\n::Schema{ref="schema:User"}',
      )
      yield* fileSystem.writeFileString(
        join(root, "contracts.ts"),
        definitions("originalField", true),
      )
      assert.include((yield* compileSite(root).pipe(Effect.flip)).message, "draft")
      const preview = yield* compileSite(root, {}, true)
      assert.include(
        Option.getOrThrow(
          Array.findFirst(preview.assets, (asset) => {
            return asset.fileName === "guide/index.html"
          }),
        ).html,
        "originalField",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        '---\ntitle: Guide\ndraft: true\n---\n::Schema{ref="schema:Missing"}',
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Published home\n---\nReady to read",
      )
      const published = yield* compileSite(root)
      assert.strictEqual(published.index.documents.length, 1)
      assert.isFalse(
        Array.some(published.assets, (asset) => {
          return asset.fileName === "guide/index.html"
        }),
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "reloads imported Schema changes in embedded reading and recovers after invalid references",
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

      const read = Effect.gen(function* () {
        const response = yield* Effect.tryPromise(() => {
          return fetch(`http://127.0.0.1:${address.port}/docs/guide/`)
        })

        return yield* Effect.tryPromise(() => {
          return response.text()
        })
      })
      const contains = (expected: string) => {
        return Effect.tryPromise(() => {
          return expect
            .poll(
              () => {
                return Effect.runPromise(read)
              },
              { timeout: 10000 },
            )
            .toContain(expected)
        })
      }

      assert.include(yield* read, "originalField")
      yield* fileSystem.writeFileString(join(root, "contracts.ts"), definitions("updatedField"))
      yield* contains("updatedField")
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        '---\ntitle: Guide\n---\n::Schema{ref="schema:Missing"}',
      )
      yield* contains("new ErrorOverlay")
      assert.include(yield* read, "updatedField")
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        '---\ntitle: Guide\n---\n::Schema{ref="schema:User"}',
      )
      yield* contains("updatedField")
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30000 },
)

it.effect(
  "separates authored guide usage from successful Schema checks",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* setup()
      const writeSchema = (minimum: number) => {
        return fileSystem.writeFileString(
          join(root, "contracts.ts"),
          `import {Schema} from ${JSON.stringify(effectPath)};
const schema=Schema.Struct({name:Schema.String.check(Schema.isMinCodePoints(${minimum}))});
export default {schemas:[{name:"RegisterReader",schema}]};`,
        )
      }
      yield* writeSchema(3)
      yield* fileSystem.writeFileString(
        join(root, "stato.config.ts"),
        'export default {site:{title:"Examples"},base:"/manual/",references:"references.ts",declarationCatalog:{package:"@example/catalog"}}',
      )
      yield* fileSystem.writeFileString(join(root, "input.json"), '{"name":"Ada"}')
      yield* fileSystem.writeFileString(
        join(root, "sample.js"),
        "// #region sample\nconst name = 'Ada'\n// #endregion sample\n",
      )
      yield* fileSystem.writeFileString(
        join(root, "content/guide.md"),
        [
          "---",
          "title: Register",
          "guideKey: register",
          "---",
          "",
          "[Reader input](@ref/schema:RegisterReader)",
          "",
          '::Schema{ref="schema:RegisterReader"}',
          "",
          '```json source="input.json" verify="@ref/schema:RegisterReader"',
          "```",
          "",
          "```json",
          '{"name":"A"}',
          "```",
          "",
          '```js source="sample.js" region="sample"',
          "```",
          "",
        ].join("\n"),
      )

      const readCatalog = (snapshot: Effect.Success<ReturnType<typeof compileSite>>) => {
        const resource = Option.getOrThrow(
          Array.findFirst(snapshot.resources, ({ fileName }) => {
            return fileName === "stato-declarations.json"
          }),
        )

        return Schema.decodeUnknownSync(Schema.fromJsonString(DeclarationCatalog))(resource.content)
      }
      const observed = {
        role: "verifies-json",
        fence: 1,
        citation: { route: "/manual/guide/" },
        to: {
          kind: "selected",
          key: {
            package: "@example/catalog",
            kind: "schema",
            name: "RegisterReader",
            path: [],
            side: "encoded",
          },
        },
        evidence: [
          {
            kind: "observed",
            basis: "schema-json-check",
            location: { kind: "source", path: "input.json" },
          },
        ],
      }
      const catalog = readCatalog(yield* compileSite(root))
      const edges = Array.filter(catalog.edges, Schema.is(GuideDeclarationEdge))
      expect(edges).toHaveLength(3)
      expect(edges).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ role: "mentions" }),
          expect.objectContaining({ role: "embeds" }),
          expect.objectContaining(observed),
        ]),
      )
      const guide = Option.getOrThrow(
        Array.findFirst(catalog.records, ({ key }) => {
          return key.kind === "guide"
        }),
      )
      expect(guide.facts).toEqual([
        { kind: "guide-example", fence: 1, source: "input.json" },
        { kind: "guide-example", fence: 2 },
        {
          kind: "guide-example",
          fence: 3,
          source: "sample.js",
          region: { name: "sample", startLine: 2, endLine: 2 },
        },
      ])

      const development = readCatalog(yield* compileSite(root, {}, true))
      expect(Array.filter(development.edges, Schema.is(GuideDeclarationEdge))).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            role: "example-input",
            evidence: [
              {
                kind: "authored",
                basis: "markdown",
                location: { kind: "source", path: "input.json" },
              },
            ],
          }),
        ]),
      )
      expect(development.edges).not.toEqual(
        expect.arrayContaining([expect.objectContaining({ role: "verifies-json" })]),
      )

      yield* writeSchema(4)
      expect(yield* Effect.flip(compileSite(root))).toMatchObject({
        diagnostics: [{ exampleFile: "input.json", issues: [{ path: ["name"] }] }],
      })
      yield* fileSystem.writeFileString(join(root, "input.json"), '{"name":"Adal"}')
      expect(readCatalog(yield* compileSite(root)).edges).toEqual(
        expect.arrayContaining([expect.objectContaining(observed)]),
      )
    }).pipe(Effect.provide(testLayer))
  },
  30_000,
)
