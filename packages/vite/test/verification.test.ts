import { createHash } from "node:crypto"
import { createRequire } from "node:module"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { assert, expect, it } from "@effect/vitest"
import { DeclarationCatalog } from "@stato/core/declaration-catalog"
import { compareContractImpact } from "@stato/docgen/http-api"
import { Array, Effect, Option, Schema } from "effect"
import { build } from "vite"
import { compileSite, InvalidSchemaExamples, stato } from "../src/index.js"
import { fixture, testLayer } from "./fixtures.js"

const guide = (expression: string) => {
  return `---\ntitle: Examples\nguideKey: examples\n---\n\n\`\`\`ts import.meta.vitest\n${expression}\n\`\`\`\n`
}

it.effect(
  "requires selected examples to pass type and runtime checks before output, while development stays non-executing",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-build-verification-")
      yield* fileSystem.symlink(
        fileURLToPath(new URL("../node_modules", import.meta.resolve("@stato/docgen"))),
        join(root, "node_modules"),
      )
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      yield* fileSystem.writeFileString(
        join(root, "tsconfig.json"),
        '{"compilerOptions":{"strict":true,"module":"NodeNext","moduleResolution":"NodeNext","target":"ES2024","skipLibCheck":true,"types":[]}}',
      )
      const plugin = createRequire(import.meta.resolve("@stato/docgen")).resolve(
        "@effect/doctest/Plugin",
      )
      yield* fileSystem.writeFileString(
        join(root, "vitest.config.ts"),
        `import {plugin} from ${JSON.stringify(plugin)}; export default {plugins:[plugin()],test:{includeSource:["content/**/*.md","unselected.ts"]}}`,
      )
      yield* fileSystem.writeFileString(
        join(root, "unselected.ts"),
        '/**\n * ```ts import.meta.vitest\n * 1 // => 999\n * ```\n */\nthrow new Error("Unselected source must never execute")',
      )
      const configure = (mode: "type" | "runtime" | "both") => {
        return fileSystem.writeFileString(
          join(root, "stato.config.ts"),
          `export default {site:{title:"Verified"},search:false,enhanceContent:false,declarationCatalog:{package:"@example/verified"},verification:{sources:["content/index.md","selected.ts"],mode:${JSON.stringify(mode)},tsconfig:"tsconfig.json",vitestConfig:"vitest.config.ts"}}`,
        )
      }
      const jsdoc =
        "/**\n * ```ts import.meta.vitest\n * 1 + 1 // => 2\n * ```\n */\nexport const message = 'Checked'\n"
      const marked = `${guide("1 + 1 // => 2")}\n\`\`\`ts\nconst ordinary = 1\n\`\`\`\n\n\`\`\`ts source="selected.ts"\n\`\`\`\n`
      yield* fileSystem.writeFileString(join(root, "selected.ts"), jsdoc)
      yield* fileSystem.writeFileString(join(root, "content/index.md"), marked)
      yield* fileSystem.writeFileString(
        join(root, "content/ordinary.md"),
        "---\ntitle: Ordinary\nguideKey: ordinary\n---\n\n```ts\nconst example = 2\n```\n",
      )
      const digest = (source: string) => {
        return createHash("sha256").update(source).digest("hex")
      }
      const readResults = (snapshot: Effect.Success<ReturnType<typeof compileSite>>) => {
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
        const facts = (name: string) => {
          return Option.getOrThrow(
            Array.findFirst(catalog.records, ({ key }) => {
              return key.kind === "guide" && key.name === name
            }),
          ).facts
        }

        return { facts, resource }
      }
      for (const mode of ["type", "runtime", "both"] as const) {
        yield* configure(mode)
        const { facts, resource } = readResults(yield* compileSite(root))
        const observed = (
          source: string,
          fenceLine: number,
          sha256: string,
          via: "authored-guide" | "included-source",
        ) => {
          return {
            kind: "program-example-check",
            source,
            fenceLine,
            snippetLine: 1,
            mode,
            outcome: "passed",
            sha256,
            via,
          }
        }
        expect(
          Array.filter(facts("examples"), ({ kind }) => {
            return kind === "program-example-check"
          }),
        ).toEqual([
          observed("content/index.md", 6, digest(marked), "authored-guide"),
          observed("selected.ts", 2, digest(jsdoc), "included-source"),
        ])
        expect(facts("ordinary")).toContainEqual(
          expect.objectContaining({
            kind: "program-example-coverage",
            state: "unavailable",
          }),
        )
        expect(resource("stato-examples.json")).not.toContain("sha256")
        expect(resource("stato-examples.json")).toContain(`"mode": "${mode}"`)
      }
      const changed = marked.replace("1 + 1 // => 2", "2 + 2 // => 4")
      yield* fileSystem.writeFileString(join(root, "content/index.md"), changed)
      const rewritten = readResults(yield* compileSite(root))
      expect(rewritten.facts("examples")).toContainEqual(
        expect.objectContaining({
          kind: "program-example-check",
          sha256: digest(changed),
        }),
      )
      expect(rewritten.facts("examples")).not.toContainEqual(
        expect.objectContaining({
          sha256: digest(marked),
        }),
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        guide("const value: string = 42"),
      )
      const invalidType = yield* Effect.flip(compileSite(root))
      assert.include(invalidType.message, "TS2322")
      assert.include(invalidType.message, "index.md")
      yield* fileSystem.writeFileString(join(root, "content/index.md"), guide("1 + 1 // => 99"))
      const invalidRuntime = yield* Effect.flip(compileSite(root))
      assert.include(invalidRuntime.message, "index.md")
      assert.include(invalidRuntime.message, "failed")
      yield* Effect.result(
        Effect.tryPromise(() => {
          return build({ root, configFile: false, logLevel: "silent", plugins: [stato()] })
        }),
      )
      assert.isFalse(yield* fileSystem.exists(join(root, "dist/index.html")))
      const preview = yield* compileSite(root, {}, true)
      assert.lengthOf(preview.assets, 2)
      expect(readResults(preview).facts("examples")).not.toContainEqual(
        expect.objectContaining({
          kind: "program-example-check",
        }),
      )
      yield* fileSystem.writeFileString(
        join(root, "content/index.md"),
        "---\ntitle: Unmarked\n---\nOrdinary prose",
      )
      assert.include((yield* Effect.flip(compileSite(root))).message, "No marked examples")
      yield* fileSystem.writeFileString(join(root, "content/index.md"), guide("1 + 1 // => 2"))
      yield* fileSystem.writeFileString(
        join(root, "vitest.config.ts"),
        'export default {test:{includeSource:["content/**/*.md"]}}',
      )
      assert.include((yield* Effect.flip(compileSite(root))).message, "doctest")
    }).pipe(Effect.provide(testLayer))
  },
  90000,
)

it.effect(
  "traces a RegisterReader change from the request contract to affected checks",
  () => {
    return Effect.gen(function* () {
      const { root, fileSystem } = yield* fixture("stato-contract-impact-")
      const effect = fileURLToPath(import.meta.resolve("effect"))
      const http = fileURLToPath(import.meta.resolve("effect/http-api"))
      const owner = "@example/catalog"
      yield* fileSystem.makeDirectory(join(root, "content"))
      yield* fileSystem.writeFileString(join(root, "package.json"), '{"type":"module"}')
      const configure = (release: string, minimum: number) => {
        return Effect.all([
          fileSystem.writeFileString(
            join(root, "stato.config.ts"),
            `export default {site:{title:"Book Catalog"},base:"/manual/",search:false,enhanceContent:false,references:"references.ts",declarationCatalog:{package:${JSON.stringify(owner)},release:${JSON.stringify(release)}}}`,
          ),
          fileSystem.writeFileString(
            join(root, "references.ts"),
            `import {Schema} from ${JSON.stringify(effect)};
import {HttpApi,HttpApiEndpoint,HttpApiGroup,HttpApiSchema} from ${JSON.stringify(http)};
const RegisterReader=Schema.Struct({name:Schema.String.check(Schema.isMinCodePoints(${minimum}))}).annotate({identifier:"RegisterReader"});
const Api=HttpApi.make("catalog").add(HttpApiGroup.make("catalog").add(HttpApiEndpoint.post("registerReader","/readers",{payload:RegisterReader,success:HttpApiSchema.NoContent})));
export default {schemas:[{name:"RegisterReader",schema:RegisterReader}],apis:[{name:"Catalog",api:Api,title:"Catalog API",route:"/api/"}]};`,
          ),
        ])
      }
      const empty = "---\ntitle: Unrelated\nguideKey: unrelated\n---\n\nOrdinary content."
      yield* fileSystem.writeFileString(join(root, "content/unrelated.md"), empty)
      yield* fileSystem.writeFileString(
        join(root, "content/usage.md"),
        '---\ntitle: Usage\nguideKey: usage\n---\n\n[Register a reader](@ref/http-api:Catalog#post-readers)\n\n```ts\nconst ordinary = "Reader"\n```\n',
      )
      const request = (name: string) => {
        return `\n\n\`\`\`json source="${name}" verify="@ref/schema:RegisterReader"\n\`\`\`\n`
      }
      const example =
        '---\ntitle: Register\nguideKey: register\n---\n\n::Schema{ref="schema:RegisterReader"}' +
        request("request.json") +
        request("still-valid.json")
      yield* fileSystem.writeFileString(join(root, "content/register.md"), example)
      yield* fileSystem.writeFileString(join(root, "request.json"), '{"name":"Ada"}')
      yield* fileSystem.writeFileString(join(root, "still-valid.json"), '{"name":"Adal"}')

      const snapshot = (built: Effect.Success<ReturnType<typeof compileSite>>) => {
        const file = (fileName: string) => {
          return Option.getOrThrow(
            Array.findFirst(built.resources, (asset) => {
              return asset.fileName === fileName
            }),
          ).content
        }

        return {
          catalog: Schema.decodeUnknownSync(Schema.fromJsonString(DeclarationCatalog))(
            file("stato-declarations.json"),
          ),
          artifacts: new Map([["/manual/api/openapi.json", file("api/openapi.json")]]),
        }
      }

      yield* configure("1.0.0", 3)
      const baseline = snapshot(yield* compileSite(root))
      yield* configure("1.1.0", 4)
      const failure = yield* Effect.flip(compileSite(root))
      assert.instanceOf(failure, InvalidSchemaExamples)
      if (!(failure instanceof InvalidSchemaExamples)) {
        return yield* Effect.die(failure)
      }

      const incomplete = yield* compareContractImpact(owner, baseline, {
        kind: "failed",
        report: { ok: false, diagnostics: failure.diagnostics },
      })
      expect(incomplete.candidate).toEqual({ state: "incomplete" })
      expect(
        incomplete.uses.map(({ key }) => {
          return key.path[0]?.key ?? key.name
        }),
      ).toEqual(["register", "usage", "catalog.registerReader"])
      const inspect = (report: typeof incomplete, name: string) => {
        return Option.getOrThrow(
          Array.findFirst(report.uses, ({ key }) => {
            return key.name === name
          }),
        )
      }
      expect(inspect(incomplete, "register")).toMatchObject({
        candidate: "incomplete",
        examples: [
          {
            source: "request.json",
            status: "failed",
            diagnostic: { issues: [{ path: ["name"] }] },
          },
          { source: "still-valid.json", status: "stale" },
        ],
      })
      expect(inspect(incomplete, "usage")).toMatchObject({
        coverage: "uncovered",
        examples: [],
        path: [
          { role: "mentions", citation: { route: "/manual/usage/" } },
          { role: "http-request", to: { name: "RegisterReader" } },
        ],
      })
      expect(incomplete.unmatchedDiagnostics).toEqual([])

      yield* fileSystem.writeFileString(join(root, "request.json"), '{"name":"Ada Lovelace"}')
      const repaired = yield* compareContractImpact(owner, baseline, {
        kind: "published",
        snapshot: snapshot(yield* compileSite(root)),
      })
      expect(repaired.candidate).toEqual({ state: "published", release: "1.1.0" })
      expect(
        repaired.uses.map(({ key }) => {
          return key.path[0]?.key ?? key.name
        }),
      ).toEqual(["register", "usage", "catalog.registerReader"])
      expect(repaired.wire).toEqual([
        expect.objectContaining({ rule: "minLength", verdict: "potentially-breaking" }),
      ])
      expect(inspect(repaired, "register")).toMatchObject({
        examples: [
          { source: "request.json", status: "verified" },
          { source: "still-valid.json", status: "verified" },
        ],
      })
      expect(inspect(repaired, "usage")).toMatchObject({ coverage: "uncovered" })
    }).pipe(Effect.provide(testLayer))
  },
  { timeout: 30_000 },
)
