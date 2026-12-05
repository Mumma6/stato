import { fileURLToPath } from "node:url"
import { assert } from "@effect/vitest"
import { Array, Effect, FileSystem, Path, Schema } from "effect"
import { runProcess } from "./ConsumerProcess.js"

const workspaces = ["core", "search", "ui", "theme", "vite", "cli"] as const
const repository = fileURLToPath(new URL("../../../", import.meta.url))

const PackageManifest = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.String,
    private: Schema.Boolean,
    dependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    devDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  }),
)

const StarterManifest = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))

/** Use the actual bundle/bootstrap/init workflow without editing generated dependencies. */
export const installArchiveConsumer = Effect.fn("test.installArchiveConsumer")(function* (
  temporary: string,
  references = false,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  // Reuse the install cache, not workspace modules. pnpm unpacks standalone runtime files.
  const modules = yield* fileSystem.readFileString(
    path.join(repository, "node_modules/.modules.yaml"),
  )
  const store = yield* Schema.decodeUnknownEffect(Schema.NonEmptyString)(
    modules.match(/^storeDir: (.+)$/m)?.[1],
  )
  const archives = path.join(temporary, "archives")
  const initialized = path.join(temporary, "documentation with spaces")
  const root = path.join(temporary, "moved documentation")

  yield* runProcess(repository, process.execPath, [
    path.join(repository, "packages/cli/dist/PackageLocalMain.js"),
    archives,
    ...(references ? ["--references"] : []),
  ])

  yield* Effect.forEach(references ? [...workspaces, "docgen"] : workspaces, (workspace) => {
    return Effect.gen(function* () {
      const archive = path.join(archives, `stato-${workspace}-0.0.0.tgz`)
      const listing = yield* runProcess(temporary, "tar", ["-tf", archive])

      assert.notInclude(listing, "package/src/")
      assert.notInclude(listing, "package/test/")
      assert.notInclude(listing, "node_modules/")
      assert.include(listing, workspace === "theme" ? "package/style.css" : "package/dist/")
      assert.include(listing, "package/README.md")
      assert.include(listing, "package/LICENSE")

      const text = yield* runProcess(temporary, "tar", ["-xOf", archive, "package/package.json"])
      const manifest = yield* Schema.decodeUnknownEffect(PackageManifest)(text)

      assert.strictEqual(manifest.name, `@stato/${workspace}`)
      assert.isTrue(manifest.private)
      assert.notInclude(text, '"development"')
      assert.notInclude(text, "workspace:")
      assert.notInclude(text, "catalog:")
      assert.notInclude(text, repository)

      if (workspace === "vite") {
        assert.isUndefined(manifest.dependencies?.["@stato/docgen"])
      }
    })
  })
  const install = (directory: string) => {
    return runProcess(directory, "pnpm", [
      "install",
      "--prefer-offline",
      "--store-dir",
      store,
      "--ignore-workspace",
      "--ignore-scripts",
    ])
  }

  yield* install(archives)
  const existing = yield* runProcess(
    repository,
    process.execPath,
    [path.join(repository, "packages/cli/dist/PackageLocalMain.js"), archives],
    1,
  )

  assert.include(existing, "already exists")
  yield* runProcess(archives, "pnpm", ["stato", "init", initialized, "--packages", "."])

  const manifest = yield* fileSystem
    .readFileString(path.join(initialized, "package.json"))
    .pipe(Effect.flatMap(Schema.decodeUnknownEffect(StarterManifest)))
  const text = JSON.stringify(manifest)

  assert.notInclude(text, "link:")
  assert.notInclude(text, archives)
  assert.include(text, "file:./.stato/packages/")
  assert.isFalse(yield* fileSystem.exists(path.join(initialized, "node_modules")))
  assert.isFalse(yield* fileSystem.exists(path.join(initialized, ".git")))

  // Move before installing; neither bootstrap nor the original bundle may remain a dependency.
  yield* fileSystem.rename(initialized, root)
  yield* fileSystem.remove(path.join(archives, "node_modules"), { recursive: true })
  yield* fileSystem.rename(archives, path.join(temporary, "unavailable-archives"))
  yield* install(root)

  const installed = yield* fileSystem.readDirectory(path.join(root, "node_modules/.pnpm"))

  assert.isFalse(
    Array.some(installed, (name) => {
      return (
        name.startsWith("@stato+docgen@") ||
        name.startsWith("@effect+docgen@") ||
        name.startsWith("@effect+doctest@") ||
        name.startsWith("vitest@")
      )
    }),
    Array.join(installed, "\n"),
  )

  return root
})
