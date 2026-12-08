import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, Schema } from "effect"
import { describe } from "vitest"
import { runProcess } from "./ConsumerProcess.js"

const archive = process.env.STATO_RELEASE_ARCHIVE
const Manifest = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))

const registrationExport = Schema.fromJsonString(
  Schema.Struct({
    paths: Schema.Struct({
      "/readers": Schema.Struct({
        post: Schema.Struct({
          requestBody: Schema.Struct({
            content: Schema.Struct({
              "application/json": Schema.Struct({
                schema: Schema.Struct({
                  $ref: Schema.Literal("#/components/schemas/RegisterReader"),
                }),
              }),
            }),
          }),
        }),
      }),
    }),
    components: Schema.Struct({
      schemas: Schema.Struct({
        RegisterReader: Schema.Struct({
          properties: Schema.Struct({ name: Schema.Struct({ minLength: Schema.Number }) }),
        }),
      }),
    }),
  }),
)

const checkRegistration = Effect.fnUntraced(function* (root: string, minimum: number) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path

  yield* Effect.forEach(["register", "reference/reader-registration"], (route) => {
    return Effect.gen(function* () {
      const html = yield* fileSystem.readFileString(path.join(root, "dist", route, "index.html"))
      assert.include(html, `at least ${minimum} code points`)
      const markdown = yield* fileSystem.readFileString(path.join(root, "dist", route, "index.md"))
      assert.include(markdown, `at least ${minimum} code points`)
      assert.include(markdown, "`name` · Required")
      if (route === "register") {
        assert.include(markdown, minimum === 2 ? '"Al"' : '"Ada"')
        assert.include(markdown, "(/reference/catalog-api/openapi.json)")
        assert.notInclude(markdown, "::Schema")
      }
    })
  })

  const api = yield* fileSystem.readFileString(
    path.join(root, "dist/reference/catalog-api/index.html"),
  )
  assert.include(api, `at least ${minimum} Unicode code points`)
  assert.include(api, ">Array of Book</a>")
  assert.include(api, ">RegisterReader</a>")
  const apiMarkdown = yield* fileSystem.readFileString(
    path.join(root, "dist/reference/catalog-api/index.md"),
  )
  assert.include(apiMarkdown, "## POST /readers")
  assert.include(apiMarkdown, `at least ${minimum} Unicode code points`)
  const spec = yield* fileSystem
    .readFileString(path.join(root, "dist/reference/catalog-api/openapi.json"))
    .pipe(Effect.flatMap(Schema.decodeUnknownEffect(registrationExport)))
  assert.strictEqual(spec.components.schemas.RegisterReader.properties.name.minLength, minimum)
})

const verifyExample = Effect.fn("test.verifyReleaseExample")(function* (
  manager: "npm" | "pnpm",
  example: "effect-http-api" | "effect-schema",
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const tarball = yield* Schema.decodeUnknownEffect(Schema.NonEmptyString)(archive)
  const root = yield* fileSystem.makeTempDirectoryScoped({
    prefix: "stato-release-example-",
  })
  const fixture = fileURLToPath(new URL(`../../../examples/${example}/`, import.meta.url))
  // Copy only author-owned inputs. Local installs and generated output must never reach this project.
  const files = (yield* fileSystem.readDirectory(fixture)).filter((name) => {
    return (
      [
        "content",
        "definitions",
        "presentation",
        "public",
        "requests",
        "package.json",
        "tsconfig.json",
      ].includes(name) || name.endsWith(".ts")
    )
  })
  yield* Effect.forEach(files, (name) => {
    return fileSystem.copy(path.join(fixture, name), path.join(root, name))
  })
  const manifestFile = path.join(root, "package.json")
  const manifest = yield* fileSystem
    .readFileString(manifestFile)
    .pipe(Effect.flatMap(Schema.decodeUnknownEffect(Manifest)))
  const devDependencies = yield* Schema.decodeUnknownEffect(
    Schema.Record(Schema.String, Schema.String),
  )(manifest.devDependencies)
  yield* fileSystem.writeFileString(
    manifestFile,
    JSON.stringify({
      ...manifest,
      devDependencies: {
        ...devDependencies,
        "stato-docs": `file:${path.resolve(tarball)}`,
      },
    }),
  )
  yield* runProcess(root, manager, ["install", "--ignore-scripts", "--prefer-offline"])
  yield* runProcess(root, manager, ["run", "typecheck"])
  yield* runProcess(root, manager, ["run", "build"])
  const reference = example === "effect-http-api" ? "catalog-api" : "project-settings"
  const article = yield* fileSystem.readFileString(
    path.join(root, "dist/reference", reference, "index.html"),
  )
  assert.include(article, example === "effect-http-api" ? "List catalog books" : "notifications")
  if (example === "effect-http-api") {
    const contract = path.join(root, "definitions/catalog-api.ts")
    const request = path.join(root, "requests/register-reader.json")
    const secondRequest = path.join(root, "requests/register-student.json")
    yield* checkRegistration(root, 2)
    yield* fileSystem.copy(
      path.join(root, "presentation/stato.config.ts"),
      path.join(root, "stato.config.ts"),
      { overwrite: true },
    )
    yield* fileSystem.copy(
      path.join(root, "presentation/borrowing.md"),
      path.join(root, "content/borrowing.md"),
    )
    const compiler = path.join(root, "tsconfig.json")
    const options = yield* fileSystem.readFileString(compiler)
    yield* fileSystem.writeFileString(
      compiler,
      options.replace('"*.ts"', '"*.ts", "presentation/**/*.ts"'),
    )
    yield* runProcess(root, manager, ["run", "typecheck"])
    yield* fileSystem.writeFileString(secondRequest, '{"name":"Jo"}\n')
    yield* fileSystem.writeFileString(
      path.join(root, "content/register-student.md"),
      [
        "---",
        "title: Register a student",
        "---",
        "",
        '```json source="requests/register-student.json" verify="@ref/schema:RegisterReader"',
        "```",
      ].join("\n"),
    )
    const previous = yield* fileSystem.readFileString(contract)
    const original = previous.replace("isMinCodePoints(2)", "isMinCodePoints(3)")
    yield* fileSystem.writeFileString(contract, original)
    const check = yield* runProcess(root, manager, ["run", "check", "--", "--json"], 1)
    assert.strictEqual(check.match(/"code": "stato.example-schema"/g)?.length, 2)
    assert.include(check, '"source": "content/register.md"')
    assert.include(check, '"source": "content/register-student.md"')
    assert.include(check, '"exampleFile": "requests/register-reader.json"')
    assert.include(check, '"exampleFile": "requests/register-student.json"')
    assert.strictEqual(check.match(/"reference": "@ref\/schema:RegisterReader"/g)?.length, 2)
    assert.strictEqual(check.match(/"path": \[\s*"name"\s*\]/g)?.length, 2)
    const stale = yield* runProcess(root, manager, ["run", "build"], 1)
    assert.include(stale, "requests/register-reader.json")
    assert.include(stale, "requests/register-student.json")
    assert.include(stale, "at least 3 code points")

    yield* fileSystem.writeFileString(request, '{"name":\n')
    const malformed = yield* runProcess(root, manager, ["run", "check", "--", "--json"], 1)
    assert.include(malformed, '"code": "stato.example-json"')
    assert.include(malformed, "requests/register-reader.json")
    assert.include(malformed, '"code": "stato.example-schema"')

    yield* fileSystem.writeFileString(request, '{"name":"Ada"}\n')
    yield* fileSystem.writeFileString(secondRequest, '{"name":"Jon"}\n')
    yield* runProcess(root, manager, ["run", "check", "--", "--json"])
    yield* runProcess(root, manager, ["run", "build"])
    yield* checkRegistration(root, 3)
    const borrowing = yield* fileSystem.readFileString(path.join(root, "dist/borrowing/index.html"))
    assert.include(borrowing, 'data-stato-component="LoanTerms"')
    assert.include(borrowing, 'id="magazines"')
    assert.include(borrowing, "<strong>21 days</strong>")
    const policy = path.join(root, "presentation/loan-policy.ts")
    const before = yield* fileSystem.readFileString(policy)
    yield* fileSystem.writeFileString(policy, before.replace("days: 21", "days: 28"))
    yield* fileSystem.writeFileString(
      contract,
      original.replace(
        'version: "1.0.0"',
        `version: "1.0.0",
            transform: (spec) => ({...spec, paths: {...spec.paths, "/books": {...spec.paths["/books"],
              parameters: [{in:"header", name:"edition-header", required:true, schema:{type:"string"}}]}}})`,
      ),
    )
  }
  yield* runProcess(root, manager, [
    "install",
    "-D",
    "--ignore-scripts",
    "--prefer-offline",
    "typescript@5.9.3",
    "@effect/doctest@4.2.1",
    "vitest@5.1.1",
    "@effect/docgen@4.2.1",
    "tsx@4.23.15",
    "vite@8.3.8",
  ])
  const config = path.join(root, "stato.config.ts")
  const originalConfig = yield* fileSystem.readFileString(config)
  yield* fileSystem.writeFileString(
    config,
    originalConfig.replace(
      "export default {",
      `export default {
          typescriptReferences: [{ source: "definitions/length.ts", title: "String length", route: "/reference/length/" }],
          verification: { sources: ["content/verified.md"], tsconfig: "tsconfig.json", vitestConfig: "vitest.config.ts" },`,
    ),
  )
  yield* fileSystem.writeFileString(
    path.join(root, "vitest.config.ts"),
    `import { plugin } from "@effect/doctest/Plugin"
import { defineConfig } from "vitest/config"
export default defineConfig({plugins: [plugin()], test: {includeSource: ["content/**/*.md"]}})`,
  )
  yield* fileSystem.writeFileString(
    path.join(root, "definitions/length.ts"),
    "/** Count the characters in a word. */\nexport const length = (word: string): number => word.length\n",
  )
  const snippet = path.join(root, "content/verified.md")
  const valid =
    '---\ntitle: Verification\n---\n\n```ts import.meta.vitest name="string length"\nimport { length } from "../definitions/length.js"\nlength("word") // => 4\n```\n'
  yield* fileSystem.writeFileString(snippet, valid)
  yield* runProcess(root, manager, ["run", "build"])
  assert.include(
    yield* fileSystem.readFileString(path.join(root, "dist/reference/length/index.html")),
    "Count the characters",
  )
  const coverage = yield* fileSystem.readFileString(path.join(root, "dist/stato-examples.json"))
  assert.include(coverage, '"source": "content/verified.md"')
  assert.include(coverage, '"fenceLine": 5')
  assert.include(coverage, '"mode": "both"')
  assert.include(coverage, '"outcome": "passed"')
  const typed = yield* fileSystem.readFileString(path.join(root, "dist/reference/length/index.md"))
  assert.include(typed, "Count the characters")
  if (example === "effect-http-api") {
    const markdown = yield* fileSystem.readFileString(path.join(root, "dist/borrowing/index.md"))
    assert.include(markdown, "**28 days**")
    assert.notInclude(markdown, "21 days")
    const rendered = yield* fileSystem.readFileString(
      path.join(root, "dist/reference/catalog-api/index.html"),
    )
    const json = yield* fileSystem.readFileString(
      path.join(root, "dist/reference/catalog-api/openapi.json"),
    )
    assert.match(rendered, /<code>edition-header<\/code><span>header · Required<\/span>/)
    assert.include(json, "edition-header")
    const borrowing = yield* fileSystem.readFileString(path.join(root, "dist/borrowing/index.html"))
    assert.include(borrowing, "<strong>28 days</strong>")
    assert.notInclude(borrowing, "<strong>21 days</strong>")
  }
  yield* fileSystem.writeFileString(snippet, valid.replace('length("word")', "length(42)"))
  const invalid = yield* runProcess(root, manager, ["run", "build"], 1)
  assert.include(invalid, "verified.md")
  assert.include(invalid, "TS2345")
  yield* fileSystem.writeFileString(snippet, valid.replace("// => 4", "// => 3"))
  const wrong = yield* runProcess(root, manager, ["run", "build"], 1)
  assert.include(wrong, "Selected runtime examples failed")

  const currentConfig = yield* fileSystem.readFileString(config)
  yield* fileSystem.writeFileString(
    config,
    currentConfig.replace(', vitestConfig: "vitest.config.ts"', ', mode: "type"'),
  )
  // The incorrect expected value above is a runtime failure, so this check succeeds.
  yield* runProcess(root, manager, ["run", "build"])
  assert.include(
    yield* fileSystem.readFileString(path.join(root, "dist/stato-examples.json")),
    '"mode": "type"',
  )

  yield* fileSystem.writeFileString(
    config,
    currentConfig.replace('tsconfig: "tsconfig.json",', 'mode: "runtime",'),
  )
  yield* fileSystem.writeFileString(snippet, valid)
  yield* runProcess(root, manager, ["run", "build"])
  assert.include(
    yield* fileSystem.readFileString(path.join(root, "dist/stato-examples.json")),
    '"mode": "runtime"',
  )
})

describe.skipIf(!archive)("examples installed from the release artifact", () => {
  Array.forEach(
    [
      ["npm", "effect-http-api"],
      ["pnpm", "effect-schema"],
    ] as const,
    ([manager, example]) => {
      it.live(
        `${manager} builds ${example} and verifies marked examples with the consumer compiler`,
        () => {
          return verifyExample(manager, example).pipe(Effect.provide(NodeServices.layer))
        },
        { timeout: 180000 },
      )
    },
  )
})
