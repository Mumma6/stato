import { fileURLToPath } from "node:url"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { assert, it } from "@effect/vitest"
import { Array, Effect, FileSystem, Layer, Order, Path, PlatformError } from "effect"
import { bundleManifestName, packageWorkspaces } from "../src/LocalPackageBundle.js"
import { ProjectInitializer } from "../src/ProjectInitializer.js"

import { runProcess } from "./ConsumerProcess.js"

const application = ProjectInitializer.layer.pipe(Layer.provideMerge(NodeServices.layer))

it.effect("rejects invalid and incomplete bundles without creating a project", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-bundle-" })
    const initializer = yield* ProjectInitializer
    const directory = path.join(temporary, "bundle")
    const target = path.join(temporary, "new project")
    const manifest = path.join(directory, bundleManifestName)

    yield* fileSystem.makeDirectory(directory)
    yield* fileSystem.writeFileString(
      manifest,
      JSON.stringify({
        format: 1,
        version: "../escape",
        typescript: "7.0.2",
        nodeTypes: "24.19.4",
      }),
    )
    const invalid = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(invalid.source, bundleManifestName)
    assert.include(invalid.detail, "version")
    assert.isFalse(yield* fileSystem.exists(target))

    yield* fileSystem.writeFileString(
      manifest,
      JSON.stringify({
        format: 1,
        version: "0.0.0",
        typescript: "7.0.2",
        nodeTypes: "24.19.4",
      }),
    )
    const incomplete = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(incomplete.source, "stato-cli-0.0.0.tgz")
    assert.isFalse(yield* fileSystem.exists(target))

    // Even a directory named like an archive must be rejected before project creation.
    yield* fileSystem.makeDirectory(path.join(directory, "stato-cli-0.0.0.tgz"))
    const notFile = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(notFile.detail, "regular package archive")
    assert.isFalse(yield* fileSystem.exists(target))
  }).pipe(Effect.provide(application))
})

it.effect("rejects a bundle from another CLI version and preserves existing destinations", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-version-" })
    const initializer = yield* ProjectInitializer
    const directory = path.join(temporary, "bundle")
    const target = path.join(temporary, "new project")

    yield* fileSystem.makeDirectory(directory)
    yield* fileSystem.writeFileString(
      path.join(directory, bundleManifestName),
      JSON.stringify({
        format: 1,
        version: "99.0.0",
        typescript: "7.0.2",
        nodeTypes: "24.19.4",
      }),
    )
    yield* Effect.forEach(packageWorkspaces, (workspace) => {
      return fileSystem.writeFileString(
        path.join(directory, `stato-${workspace}-99.0.0.tgz`),
        "fixture",
      )
    })
    const mismatch = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(mismatch.detail, "bundle version must match")
    assert.isFalse(yield* fileSystem.exists(target))

    yield* fileSystem.makeDirectory(target)
    yield* fileSystem.writeFileString(path.join(target, "keep.txt"), "existing")
    const existing = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(existing.detail, "already exists")
    assert.strictEqual(yield* fileSystem.readFileString(path.join(target, "keep.txt")), "existing")
  }).pipe(Effect.provide(application))
})

it.effect("rolls back only its new project when copying archives fails", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-copy-failure-" })
    const directory = path.join(temporary, "bundle")
    const target = path.join(temporary, "new project")
    const existing = path.join(temporary, "keep.txt")

    yield* fileSystem.makeDirectory(directory)
    yield* fileSystem.writeFileString(existing, "existing data")
    yield* fileSystem.writeFileString(
      path.join(directory, bundleManifestName),
      JSON.stringify({
        format: 1,
        version: "0.0.0",
        typescript: "7.0.2",
        nodeTypes: "24.19.4",
      }),
    )
    yield* Effect.forEach(packageWorkspaces, (workspace) => {
      return fileSystem.writeFileString(
        path.join(directory, `stato-${workspace}-0.0.0.tgz`),
        "fixture",
      )
    })
    const failingFileSystem = FileSystem.FileSystem.of({
      ...fileSystem,
      copyFile: () => {
        return Effect.fail(
          PlatformError.systemError({
            _tag: "PermissionDenied",
            module: "FileSystem",
            method: "copyFile",
          }),
        )
      },
    })
    const initializer = yield* ProjectInitializer.pipe(
      Effect.provide(ProjectInitializer.layer),
      Effect.provideService(FileSystem.FileSystem, failingFileSystem),
    )
    const failure = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(failure.detail, "copyFile")
    assert.isFalse(yield* fileSystem.exists(target))
    assert.strictEqual(yield* fileSystem.readFileString(existing), "existing data")
    assert.isTrue(yield* fileSystem.exists(path.join(directory, bundleManifestName)))
  }).pipe(Effect.provide(NodeServices.layer))
})

it.effect("requires the optional adapter only when reference capability is declared", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const temporary = yield* fileSystem.makeTempDirectoryScoped({
      prefix: "stato-reference-bundle-",
    })
    const directory = path.join(temporary, "bundle")
    const target = path.join(temporary, "new project")
    const initializer = yield* ProjectInitializer

    yield* fileSystem.makeDirectory(directory)
    yield* fileSystem.writeFileString(
      path.join(directory, bundleManifestName),
      JSON.stringify({
        format: 1,
        version: "0.0.0",
        typescript: "7.0.2",
        nodeTypes: "24.19.4",
        references: { effect: "4.2.0" },
      }),
    )
    yield* Effect.forEach(packageWorkspaces, (workspace) => {
      return fileSystem.writeFileString(
        path.join(directory, `stato-${workspace}-0.0.0.tgz`),
        "fixture",
      )
    })
    const failure = yield* initializer.create(target, directory).pipe(Effect.flip)

    assert.include(failure.source, "stato-docgen-0.0.0.tgz")
    assert.isFalse(yield* fileSystem.exists(target))
  }).pipe(Effect.provide(application))
})

it.live("packs current modules after a source file moves between workspaces", () => {
  return Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const project = yield* fileSystem.makeTempDirectoryScoped()
    const hook = fileURLToPath(new URL("../../../scripts/prepare-package.mjs", import.meta.url))
    yield* fileSystem.makeDirectory(path.join(project, "src/nested"), { recursive: true })
    yield* fileSystem.makeDirectory(path.join(project, "dist/nested"), { recursive: true })
    yield* fileSystem.writeFileString(
      path.join(project, "package.json"),
      JSON.stringify({
        name: "pack-fixture",
        version: "1.0.0",
        files: ["dist"],
      }),
    )
    yield* Effect.forEach(
      [
        "src/nested/current.ts",
        "dist/nested/current.js",
        "dist/nested/current.d.ts",
        "dist/moved.js",
        "dist/moved.d.ts",
      ],
      (file) => {
        return fileSystem.writeFileString(path.join(project, file), "")
      },
    )
    yield* runProcess(project, process.execPath, [hook])
    yield* runProcess(project, "pnpm", ["pack"])
    const listing = yield* runProcess(project, "tar", ["-tzf", "pack-fixture-1.0.0.tgz"])

    assert.deepEqual(Array.sort(listing.trim().split("\n"), Order.String), [
      "package/dist/nested/current.d.ts",
      "package/dist/nested/current.js",
      "package/package.json",
    ])
  }).pipe(Effect.provide(NodeServices.layer))
})
