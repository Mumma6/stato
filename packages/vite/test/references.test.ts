import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { DeclarationCatalog } from "@stato/core/declaration-catalog"
import { compareDeclarationSnapshots } from "@stato/core/declaration-comparison"
import { createSearchIndex, searchDocuments } from "@stato/search"
import { Array, Data, Effect, Option, Schema } from "effect"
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
        'export default {site:{title:"Schema site"},base:"/docs/",enhanceContent:false,schemaReferences:"references.ts"}',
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

it.effect(
  "publishes deterministic Schema declarations with live field citations and omits drafts",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-declarations-")
      const config =
        'export default {site:{title:"Manual"},base:"/manual/",references:"references.ts",declarationCatalog:{package:"@example/sdk",release:"1.2.0"}}'
      const references = (draft: boolean, selected = true) => {
        return `import {Schema} from ${JSON.stringify(effectPath)};
const custom = Schema.makeFilter(() => { throw new Error("never execute") }, {expected:"Known only at runtime"});
const model = Schema.Struct({
  profile: Schema.Struct({ city: Schema.String.check(Schema.isMinLength(2)) }),
  "profile.city": Schema.String.check(custom),
  count: Schema.NumberFromString,
});
export default {schemas:[
  ${selected ? `{name:"Model",route:"/model/",schema:model,draft:${draft}},` : ""}
  {name:"Decoded",route:"/decoded/",schema:model,side:"type"},
  {name:"Union",route:"/union/",schema:Schema.Union([Schema.Struct({alpha:Schema.String}), Schema.Struct({beta:Schema.Number})])},
]};`
      }
      const resource = (
        output: Effect.Success<ReturnType<typeof compileSite>>,
        fileName: string,
      ) => {
        return Option.getOrThrow(
          Array.findFirst(output.resources, (entry) => {
            return entry.fileName === fileName
          }),
        ).content
      }
      const decode = Schema.decodeUnknownSync(Schema.fromJsonString(DeclarationCatalog))

      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Manual\n---\nRead the available references.",
      )
      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(join(root, "stato.config.ts"), config)
      yield* fileSystem.writeFileString(join(root, "references.ts"), references(false))
      const snapshot = yield* compileSite(root)
      assert.include(
        resource(snapshot, "stato-site.json"),
        '"declarationCatalog": "/manual/stato-declarations.json"',
      )
      const bytes = resource(snapshot, "stato-declarations.json")
      const catalog = decode(bytes)
      const second = yield* compileSite(root)

      assert.equal(resource(second, "stato-declarations.json"), bytes)

      const model = Array.filter(catalog.records, ({ key }) => {
        return key.name === "Model"
      })
      const nested = Option.getOrThrow(
        Array.findFirst(model, ({ key }) => {
          return key.path.length === 2
        }),
      )
      const literal = Option.getOrThrow(
        Array.findFirst(model, ({ key }) => {
          return key.path[0]?.key === "profile.city"
        }),
      )
      assert.deepEqual(nested.citation, { route: "/manual/model/", fragment: "field-profile.city" })
      assert.deepEqual(nested.evidence, [
        {
          kind: "declared",
          basis: "effect-schema",
          location: { kind: "source", path: "references.ts" },
        },
      ])
      assert.equal(nested.facts[0]?.kind, "schema-field")
      assert.match(JSON.stringify(nested.facts), /"kind":"structural"/u)
      assert.match(
        JSON.stringify(literal.facts),
        /"kind":"opaque","label":"Known only at runtime"/u,
      )

      const union = Array.filter(catalog.records, ({ key }) => {
        return key.name === "Union"
      })
      assert.equal(union.length, 1)
      assert.match(JSON.stringify(union[0]?.facts), /unique stable property paths/u)

      const decoded = Option.getOrThrow(
        Array.findFirst(catalog.records, ({ key }) => {
          return key.name === "Decoded" && key.path[0]?.key === "count"
        }),
      )
      assert.equal(decoded.key.side, "type")
      assert.match(JSON.stringify(decoded.facts), /"displayType":"number"/u)
      assert.equal(nested.key.side, "encoded")
      const article = Option.getOrThrow(
        Array.findFirst(snapshot.assets, (asset) => {
          return asset.fileName === "model/index.html"
        }),
      )
      const window = yield* windowFor(article.html)
      assert.isNotNull(window.document.getElementById(nested.citation.fragment ?? ""))
      assert.isNotNull(window.document.getElementById(literal.citation.fragment ?? ""))

      yield* fileSystem.writeFileString(join(root, "references.ts"), references(true))
      const production = yield* compileSite(root)
      const preview = yield* compileSite(root, {}, true)
      assert.notInclude(resource(production, "stato-declarations.json"), '"name": "Model"')
      assert.notInclude(resource(preview, "stato-declarations.json"), '"name": "Model"')

      yield* fileSystem.writeFileString(join(root, "references.ts"), references(false, false))
      const withdrawn = yield* compileSite(root)
      assert.notInclude(resource(withdrawn, "stato-declarations.json"), '"name": "Model"')

      yield* fileSystem.makeDirectory(join(root, "public/Stato-Declarations.json"), {
        recursive: true,
      })
      yield* fileSystem.writeFileString(
        join(root, "public/Stato-Declarations.json/other.txt"),
        "asset",
      )
      assert.include(
        (yield* Effect.flip(compileSite(root))).message,
        "reserved for the declaration catalog",
      )
    }).pipe(Effect.provide(testLayer))
  },
  20000,
)

it.effect(
  "publishes only the approved Effect CLI command facts",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-cli-reference-")
      const cli = fileURLToPath(import.meta.resolve("effect/cli"))
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Manual\n---\n\n[CLI reference](@ref/cli:Tools#cli-tools--dev--flag-port)",
      )
      const setup = (kind: "Int" | "String", release: string) => {
        return Effect.all([
          fileSystem.writeFileString(
            join(root, "stato.config.ts"),
            `export default {site:{title:"Manual"},base:"/manual/",enhanceContent:false,references:"references.ts",declarationCatalog:{package:"@example/tools",release:"${release}"}};`,
          ),
          fileSystem.writeFileString(
            join(root, "references.ts"),
            `import {Effect,Redacted} from ${JSON.stringify(effectPath)};
import {Command,Flag,GlobalFlag} from ${JSON.stringify(cli)};
const defaults=Effect.die("DYNAMIC_MUST_NOT_RUN");
const handler=()=>Effect.die("HANDLER_MUST_NOT_RUN");
const dev=Command.make("dev",{
port:Flag.${kind}("port").pipe(Flag.withAlias("p"),Flag.withDescription("Bind to the local port")),
hidden:Flag.String("internal-marker").pipe(Flag.withHidden,Flag.withDescription("private-hidden-description")),
dynamic:Flag.String("dynamic").pipe(Flag.withDefault(defaults),Flag.withOptionalValue("SECRET-BARE-VALUE")),
token:Flag.Redacted("token").pipe(Flag.withDefault(Redacted.make("SECRET-DEFAULT-VALUE")))
},handler).pipe(Command.withAlias("d"));
const check=Command.make("check",{});
const admin=Command.make("unknown-private-command",{}).pipe(Command.unlisted,Command.withSubcommands([Command.make("private-descendant",{})]));
const command=Command.make("tools").pipe(
Command.withSharedFlags({workspace:Flag.String("workspace").pipe(Flag.optional)}),
Command.withGlobalFlags([GlobalFlag.Setting("trace")({flag:Flag.Boolean("trace").pipe(Flag.withDefault(false))})]),
Command.withSubcommands([dev,check,admin]));
export default {clis:[{name:"Tools",title:"Tools CLI",route:"/reference/tools/",command,referenceSources:{definition:{label:"Definition",url:"https://example.test/definition"},selection:{label:"Selection",url:"https://example.test/selection"}}}]};`,
          ),
        ])
      }
      const resource = (site: Effect.Success<ReturnType<typeof compileSite>>, fileName: string) => {
        return Option.getOrThrow(
          Array.findFirst(site.resources, (asset) => {
            return asset.fileName === fileName
          }),
        ).content
      }
      const catalog = (site: Effect.Success<ReturnType<typeof compileSite>>) => {
        return Schema.decodeUnknownSync(Schema.fromJsonString(DeclarationCatalog))(
          resource(site, "stato-declarations.json"),
        )
      }

      yield* setup("Int", "1.0.0")
      const baseline = yield* compileSite(root)
      const published = catalog(baseline)
      const article = Option.getOrThrow(
        Array.findFirst(baseline.assets, (asset) => {
          return asset.fileName === "reference/tools/index.html"
        }),
      ).html
      const markdown = resource(baseline, "reference/tools/index.md")
      const search = createSearchIndex(baseline.index, "/manual/")
      const window = yield* windowFor(article)
      assert.isNotNull(window.document.getElementById("cli-tools--dev--flag-port"))
      assert.include(markdown, "Bind to the local port")
      assert.include(markdown, "Dynamic default")
      assert.include(markdown, "https://example.test/definition")
      assert.include(article, "https://example.test/selection")
      const searchResults = searchDocuments(search, "port")
      assert.isTrue(
        Array.some(searchResults, ({ url }) => {
          return url === "/manual/reference/tools/#cli-tools--dev--flag-port"
        }),
        JSON.stringify(searchResults),
      )
      const serialized = JSON.stringify([article, markdown, published, search])
      for (const suppressed of [
        "internal-marker",
        "private-hidden-description",
        "unknown-private-command",
        "private-descendant",
        "SECRET-BARE-VALUE",
        "SECRET-DEFAULT-VALUE",
      ]) {
        assert.notInclude(serialized, suppressed)
      }
      const workspace = published.records.filter(({ key }) => {
        return key.path.at(-1)?.key === "inherited:workspace"
      })
      assert.lengthOf(workspace, 1)
      assert.lengthOf(workspace[0]?.facts ?? [], 2)
      assert.include(markdown, "Aliases -p")

      yield* setup("String", "1.1.0")
      const next = yield* compileSite(root)
      const changes = yield* compareDeclarationSnapshots(published, catalog(next), "@example/tools")
      expect(changes.changes).toContainEqual(
        expect.objectContaining({
          kind: "changed",
          contract: "changed",
          after: expect.objectContaining({
            citation: { route: "/manual/reference/tools/", fragment: "cli-tools--dev--flag-port" },
          }),
        }),
      )
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)
