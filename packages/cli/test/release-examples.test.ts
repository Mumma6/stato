import { fileURLToPath } from "node:url"
import { NodeServices } from "@effect/platform-node"
import { assert, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, Schema } from "effect"
import { describe } from "vitest"
import { runProcess } from "./ConsumerProcess.js"

const archive = process.env.STATO_RELEASE_ARCHIVE
const Manifest = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))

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
      ["content", "definitions", "public", "package.json", "tsconfig.json"].includes(name) ||
      name.endsWith(".ts")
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
    const original = yield* fileSystem.readFileString(contract)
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
    "@effect/doctest@4.2.0",
    "vitest@5.1.1",
    "@effect/docgen@4.2.0",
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
  if (example === "effect-http-api") {
    const rendered = yield* fileSystem.readFileString(
      path.join(root, "dist/reference/catalog-api/index.html"),
    )
    const json = yield* fileSystem.readFileString(
      path.join(root, "dist/reference/catalog-api/openapi.json"),
    )
    assert.match(rendered, /<code>edition-header<\/code><span>header · Required<\/span>/)
    assert.include(json, "edition-header")
  }
  yield* fileSystem.writeFileString(snippet, valid.replace('length("word")', "length(42)"))
  const invalid = yield* runProcess(root, manager, ["run", "build"], 1)
  assert.include(invalid, "verified.md")
  assert.include(invalid, "TS2345")
  yield* fileSystem.writeFileString(snippet, valid.replace("// => 4", "// => 3"))
  const wrong = yield* runProcess(root, manager, ["run", "build"], 1)
  assert.include(wrong, "Selected runtime examples failed")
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
