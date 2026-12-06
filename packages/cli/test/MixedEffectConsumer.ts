import { fileURLToPath } from "node:url"
import { assert } from "@effect/vitest"
import { Effect, FileSystem, Path, Schema } from "effect"
import { freePort, readPage, readResponse, runProcess, withServer } from "./ConsumerProcess.js"
import { checkMigrationBrowser } from "./MigrationBrowser.js"

const fixture = fileURLToPath(new URL("fixtures/migration", import.meta.url))

const typecheck = {
  module: "NodeNext",
  target: "ES2024",
  strict: true,
  skipLibCheck: true,
  exactOptionalPropertyTypes: true,
  types: [],
}

const contractSource = `import { Schema } from "effect"
export const WorkflowFailureSchema = Schema.Struct({
  code: Schema.String.pipe(Schema.check(Schema.isMinLength(1)), Schema.check(Schema.isMaxLength(128))),
  message: Schema.optional(Schema.String.pipe(Schema.check(Schema.isMaxLength(2048)))),
  retryable: Schema.optional(Schema.Boolean),
})`

const selected = `import { WorkflowFailureSchema } from "example-contracts"
import type { References } from "stato-docs/references"

type SchemaInput = NonNullable<References["schemas"]>[number]["schema"]
// @ts-expect-error A plain object is not an Effect Schema.
const invalid: SchemaInput = { ast: { _tag: "Objects" } }
export default {
  schemas: [{name:"WorkflowFailure", route:"/docs/sdk/workflow-failure/", schema:WorkflowFailureSchema}],
} satisfies References`

const site = `import { defineConfig } from "stato-docs"
export default defineConfig({
  site:{title:"Example", url:"https://docs.example.com"},
  navigation:{discover:true,directoryMetadata:"nav.json",unlisted:"append"},
  shortcuts:[{title:"API",target:"@ref/schema:WorkflowFailure"}],
  aliases:{"/":"/docs/introduction/","/docs/":"/docs/introduction/"},
  references:"references.ts",
  diagramRenderer:"diagrams.ts",
  enhanceContent:false,
})`

export const checkMixedEffectConsumer = Effect.fn("test.checkMixedEffectConsumer")(function* (
  archive: string,
  browser: boolean,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-mixed-effect-" })
  const contracts = path.join(root, "contracts")
  const docs = path.join(root, "docs")
  yield* fileSystem.makeDirectory(contracts)
  yield* fileSystem.copy(fixture, docs, { overwrite: true })

  const files = {
    "package.json": JSON.stringify({ private: true, workspaces: ["contracts", "docs"] }),
    "contracts/package.json": JSON.stringify({
      name: "example-contracts",
      version: "1.0.0",
      type: "module",
      exports: { types: "./dist/index.d.ts", default: "./dist/index.js" },
      dependencies: { effect: "4.1.0" },
      scripts: { build: "tsc" },
    }),
    "contracts/tsconfig.json": JSON.stringify({
      compilerOptions: { ...typecheck, outDir: "dist", rootDir: ".", declaration: true },
      include: ["index.ts"],
    }),
    "contracts/index.ts": contractSource,
    "docs/package.json": JSON.stringify({
      name: "example-docs",
      type: "module",
      dependencies: { "example-contracts": "1.0.0" },
      devDependencies: { "stato-docs": `file:${archive}`, typescript: "7.0.2" },
      scripts: { typecheck: "tsc", build: "stato build" },
    }),
    "docs/tsconfig.json": JSON.stringify({
      compilerOptions: { ...typecheck, noEmit: true },
      include: ["*.ts"],
    }),
    "docs/references.ts": selected,
    "docs/stato.config.ts": site,
    "docs/diagrams.ts": `import type { DiagramRenderer } from "stato-docs/vite"
export default {
  language: "mermaid",
  render({source}) {
    if (!source.startsWith("flowchart LR")) { throw new Error("Expected flowchart LR") }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="650" height="100"><text x="20" y="30">Workflow stages</text></svg>'
  }
} satisfies DiagramRenderer`,
  }

  yield* Effect.forEach(Object.entries(files), ([name, contents]) => {
    return fileSystem.writeFileString(path.join(root, name), contents)
  })

  yield* runProcess(root, "npm", ["install", "--no-audit", "--ignore-scripts", "--prefer-offline"])
  const workspaceBinary = path.join(docs, "node_modules", ".bin", "stato")
  const executable = yield* fileSystem.realPath(
    (yield* fileSystem.exists(workspaceBinary))
      ? workspaceBinary
      : path.join(root, "node_modules", ".bin", "stato"),
  )
  const missing = yield* runProcess(docs, "npm", ["run", "build"], 1)
  assert.include(missing, "build the workspace package")
  yield* runProcess(root, "npm", ["run", "build", "--workspace", "example-contracts"])
  yield* runProcess(docs, "npm", ["run", "typecheck"])

  const migration = yield* runProcess(docs, process.execPath, [
    executable,
    "inspect-migration",
    "legacy",
    "--public",
    "public",
    "--json",
  ])
  assert.include(migration, '"code": "mdx-module"')
  assert.include(migration, '"code": "mdx-component"')
  assert.strictEqual(migration.match(/"code": "mdx-component"/g)?.length, 2)
  assert.notInclude(migration, '"code": "mdx-expression"')
  assert.strictEqual(migration.match(/"code": "mdx-module"/g)?.length, 2)
  assert.include(migration, '"line": 9')
  assert.include(migration, '"code": "mermaid-fence"')
  assert.include(migration, '"directory": "sdk"')
  assert.include(migration, '"section": "Run markers"')
  assert.include(migration, '"sample.txt"')
  assert.isFalse(yield* fileSystem.exists(path.join(docs, "legacy/docs/introduction.md")))

  const introduction = path.join(docs, "content/docs/introduction.md")
  const markdown = yield* fileSystem.readFileString(introduction)
  yield* fileSystem.writeFileString(
    introduction,
    markdown.replace("./guides/local-development.md", "./guides/local-development"),
  )
  const broken = yield* runProcess(docs, process.execPath, [executable, "check", "--json"], 1)
  assert.include(broken, '"code": "stato.link"')
  assert.include(broken, "public route")
  assert.include(broken, "/docs/introduction/guides/local-development/")
  assert.include(broken, '"suggestion": "./guides/local-development.md"')
  yield* fileSystem.writeFileString(introduction, markdown)
  yield* runProcess(docs, process.execPath, [executable, "check", "--json"])
  assert.isFalse(yield* fileSystem.exists(path.join(docs, "dist/index.html")))

  const recipe = yield* fileSystem.readFileString(path.join(docs, "vercel.json")).pipe(
    Effect.flatMap(
      Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            buildCommand: Schema.String,
            outputDirectory: Schema.Literal("dist"),
            trailingSlash: Schema.Literal(true),
          }),
        ),
      ),
    ),
  )
  yield* runProcess(docs, "sh", ["-c", recipe.buildCommand])
  const reference = yield* fileSystem.readFileString(
    path.join(docs, "dist/docs/sdk/workflow-failure/index.md"),
  )
  assert.match(
    reference,
    /`code` · Required[\s\S]*?at least 1[\s\S]*?at most 128[\s\S]*?`message` · Optional[\s\S]*?at most 2048[\s\S]*?`retryable` · Optional[\s\S]*?boolean/,
  )
  assert.isFalse(yield* fileSystem.exists(path.join(docs, "dist/docs/private-draft/index.html")))
  yield* runProcess(docs, process.execPath, [executable, "check-urls", "bookmarks.json", "--json"])
  yield* fileSystem.writeFileString(
    path.join(docs, "slashless-bookmark.json"),
    JSON.stringify({ "/docs/introduction": ["saknas"] }),
  )
  const missingBookmark = yield* runProcess(
    docs,
    process.execPath,
    [executable, "check-urls", "slashless-bookmark.json", "--json"],
    1,
  )
  assert.include(missingBookmark, '"code": "missing-anchor"')
  assert.include(missingBookmark, "/docs/introduction#saknas")

  const port = yield* freePort
  const url = `http://localhost:${port}/`
  yield* Effect.scoped(
    withServer(
      docs,
      "preview",
      port,
      Effect.gen(function* () {
        yield* readPage(`${url}docs/introduction/`, 'id="toc-title"')
        yield* readPage(`${url}docs/sdk/workflow-failure/`, 'id="field-retryable"')
        yield* readPage(`${url}sample.txt`, "Public file")
        assert.strictEqual((yield* readResponse(`${url}docs/missing/`)).status, 404)
        assert.strictEqual((yield* readResponse(`${url}missing.svg`)).status, 404)

        if (browser) {
          yield* checkMigrationBrowser(url)
        }
      }),
      executable,
    ),
  )

  yield* fileSystem.copy(path.join(docs, "dist/stato-urls.json"), path.join(docs, "previous.json"))
  yield* fileSystem.writeFileString(
    path.join(docs, "references.ts"),
    selected.replace("/docs/sdk/workflow-failure/", "/contracts/workflow-failure/"),
  )
  yield* fileSystem.writeFileString(
    path.join(docs, "stato.config.ts"),
    site.replace(
      "aliases:{",
      'aliases:{"/docs/sdk/workflow-failure/":"@ref/schema:WorkflowFailure",',
    ),
  )
  yield* runProcess(docs, "npm", ["run", "build"])
  yield* runProcess(docs, process.execPath, [executable, "check-urls", "previous.json"])

  yield* fileSystem.writeFileString(
    path.join(docs, "references.ts"),
    selected.replace("schema:WorkflowFailureSchema", 'schema: { ast: { _tag: "Objects" } }'),
  )
  const invalid = yield* runProcess(docs, "npm", ["run", "build"], 1)
  assert.include(invalid, "references.ts")
  assert.include(invalid, "schema")
})
