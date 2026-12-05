import { fileURLToPath } from "node:url"
import { Effect, FileSystem, Path, Schema, SemVer, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { CommandFailure, commandFailure } from "./CommandFailure.js"
import {
  bootstrapFiles,
  bundleJson,
  bundleManifestName,
  bundleWorkspaces,
  LocalPackageBundle,
  readBundle,
} from "./LocalPackageBundle.js"

const VersionManifest = Schema.fromJsonString(Schema.Struct({ version: Schema.SemVerFromString }))

/** Maintainer-only preparation. It packs private artifacts and never publishes or installs. */
export const packageLocal = Effect.fn("stato.packageLocal")(function* (
  directory: string,
  references = false,
  repository = ".",
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const root = path.resolve(repository)
  const target = path.resolve(directory)
  const failure = commandFailure("package local", target)
  const readVersion = (file: string) => {
    return fileSystem
      .readFileString(file)
      .pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(VersionManifest)),
        Effect.mapError(commandFailure("read package version", file)),
      )
  }

  yield* fileSystem.readFileString(path.join(root, "package.json")).pipe(
    Effect.flatMap(
      Schema.decodeUnknownEffect(
        Schema.fromJsonString(
          Schema.Struct({
            name: Schema.Literal("stato-workspace"),
          }),
        ),
      ),
    ),
    Effect.mapError(
      commandFailure("package local", "Run this command from the Stato repository root"),
    ),
  )

  if (yield* fileSystem.exists(target).pipe(Effect.mapError(failure))) {
    return yield* new CommandFailure({
      operation: "package local",
      source: target,
      detail: "Destination already exists. Choose a new bundle directory; nothing is overwritten.",
    })
  }

  const cli = yield* readVersion(path.join(root, "packages/cli/package.json"))
  const typescript = yield* readVersion(
    fileURLToPath(import.meta.resolve("typescript/package.json")),
  )
  const nodeTypes = yield* readVersion(
    fileURLToPath(import.meta.resolve("@types/node/package.json")),
  )
  const bundle = new LocalPackageBundle({
    format: 1,
    version: cli.version,
    typescript: typescript.version,
    nodeTypes: nodeTypes.version,
    ...(references
      ? {
          references: {
            effect: (yield* readVersion(fileURLToPath(import.meta.resolve("effect/package.json"))))
              .version,
          },
        }
      : {}),
  })

  yield* Effect.forEach(bundleWorkspaces(bundle), (workspace) => {
    return Effect.gen(function* () {
      const manifest = yield* readVersion(path.join(root, "packages", workspace, "package.json"))

      if (SemVer.format(manifest.version) !== SemVer.format(bundle.version)) {
        return yield* new CommandFailure({
          operation: "package local",
          source: workspace,
          detail: "All local bundle packages must share the CLI version. No bundle was created.",
        })
      }
    })
  })

  // Claim only a new directory. Rollback never removes pre-existing user files.
  yield* fileSystem.makeDirectory(target).pipe(Effect.mapError(failure))
  yield* Effect.gen(function* () {
    yield* Effect.forEach(bundleWorkspaces(bundle), (workspace) => {
      return Effect.gen(function* () {
        const child = yield* spawner.spawn(
          ChildProcess.make(
            "pnpm",
            ["--filter", `@stato/${workspace}`, "pack", "--pack-destination", target],
            { cwd: root },
          ),
        )
        const [output, code] = yield* Effect.all(
          [child.all.pipe(Stream.decodeText(), Stream.mkString), child.exitCode],
          { concurrency: "unbounded" },
        )

        if (Number(code) !== 0) {
          return yield* new CommandFailure({
            operation: "pack workspace",
            source: workspace,
            detail: output,
          })
        }
      })
    })
    const json = yield* Schema.encodeEffect(bundleJson)(bundle)

    yield* fileSystem.writeFileString(path.join(target, bundleManifestName), `${json}\n`, {
      flag: "wx",
    })
    yield* Effect.forEach(bootstrapFiles(bundle), (file) => {
      return fileSystem.writeFileString(path.join(target, file.name), file.content, { flag: "wx" })
    })
    yield* readBundle(target)
  }).pipe(
    Effect.onError(() => {
      return fileSystem.remove(target, { recursive: true }).pipe(Effect.orDie)
    }),
    Effect.mapError(failure),
  )

  return target
})
