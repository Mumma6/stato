import { assert } from "@effect/vitest"
import { Effect, FileSystem, Path } from "effect"
import { runProcess } from "./ConsumerProcess.js"

export const checkMixedEffectConsumer = Effect.fn("test.checkMixedEffectConsumer")(function* (
  archive: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-mixed-effect-" })
  const contracts = path.join(root, "contracts")
  const docs = path.join(root, "docs")

  yield* fileSystem.makeDirectory(contracts)
  yield* fileSystem.makeDirectory(docs)

  const files = {
    "package.json": JSON.stringify({ private: true, workspaces: ["contracts", "docs"] }),
    "contracts/package.json": JSON.stringify({
      name: "example-contracts",
      version: "1.0.0",
      type: "module",
      exports: "./index.ts",
      dependencies: { effect: "4.1.0" },
    }),
    "contracts/index.ts": `import { Schema } from "effect"
export const Example = Schema.Struct({
  code: Schema.String.check(Schema.isMinLength(2)),
  message: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(128))),
})`,
    "docs/package.json": JSON.stringify({
      name: "example-docs",
      type: "module",
      dependencies: { "example-contracts": "1.0.0", "stato-docs": `file:${archive}` },
      devDependencies: { typescript: "7.0.2" },
      scripts: { typecheck: "tsc", build: "stato build" },
    }),
    "docs/tsconfig.json": JSON.stringify({
      compilerOptions: {
        module: "NodeNext",
        target: "ES2024",
        strict: true,
        skipLibCheck: true,
        noEmit: true,
        types: [],
      },
      include: ["*.ts"],
    }),
    "docs/references.ts": `import { Example } from "example-contracts"
import type { References } from "stato-docs/references"

type SchemaInput = NonNullable<References["schemas"]>[number]["schema"]
// @ts-expect-error A plain object is not an Effect Schema.
const invalid: SchemaInput = { ast: { _tag: "Objects" } }
export default {
  schemas: [{ name: "Example", title: "Example", route: "/example/", schema: Example }],
} satisfies References`,
    "docs/stato.config.ts":
      'export default { site: { title: "Example" }, references: "references.ts" }',
  }

  yield* Effect.forEach(Object.entries(files), ([name, contents]) => {
    return fileSystem.writeFileString(path.join(root, name), contents)
  })

  yield* runProcess(root, "npm", ["install", "--no-audit", "--ignore-scripts", "--prefer-offline"])
  yield* runProcess(docs, "npm", ["run", "typecheck"])
  yield* runProcess(docs, "npm", ["run", "build"])

  const reference = yield* fileSystem.readFileString(path.join(docs, "dist/example/index.md"))
  assert.include(reference, "`code` · Required")
  assert.include(reference, "`message` · Optional")
  assert.include(reference, "at least 2")
  assert.include(reference, "at most 128")

  yield* fileSystem.writeFileString(
    path.join(docs, "references.ts"),
    files["docs/references.ts"].replace("schema: Example", 'schema: { ast: { _tag: "Objects" } }'),
  )
  const invalid = yield* runProcess(docs, "npm", ["run", "build"], 1)
  assert.include(invalid, "references.ts")
  assert.include(invalid, "schema")
})
