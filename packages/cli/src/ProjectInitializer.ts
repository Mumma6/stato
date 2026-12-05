import { fileURLToPath } from "node:url"
import { Array, Context, Effect, FileSystem, Layer, Path, Schema, SemVer } from "effect"
import { CommandFailure, commandFailure } from "./CommandFailure.js"
import {
  archiveName,
  bundleManifestName,
  bundleWorkspaces,
  readBundle,
} from "./LocalPackageBundle.js"
import { ProjectPackages } from "./ProjectPackages.js"
import { projectFiles } from "./ProjectTemplate.js"

export class ProjectInitializer extends Context.Service<
  ProjectInitializer,
  {
    readonly create: (
      directory: string,
      packageDirectory?: string,
    ) => Effect.Effect<string, CommandFailure>
  }
>()("@stato/cli/ProjectInitializer") {
  static readonly layer = Layer.effect(
    ProjectInitializer,
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem
      const path = yield* Path.Path

      const create = Effect.fn("ProjectInitializer.create")(function* (
        directory: string,
        packageDirectory?: string,
      ) {
        const target = path.resolve(directory)
        const failure = commandFailure("create project", target)

        if (yield* fileSystem.exists(target).pipe(Effect.mapError(failure))) {
          return yield* new CommandFailure({
            operation: "create project",
            source: target,
            detail:
              "Destination already exists. Choose a new directory; existing files are never overwritten.",
          })
        }

        const parent = path.dirname(target)

        if (!(yield* fileSystem.exists(parent).pipe(Effect.mapError(failure)))) {
          return yield* new CommandFailure({
            operation: "create project",
            source: target,
            detail: `Parent directory does not exist: ${parent}. Create it first or choose an existing parent directory.`,
          })
        }

        const bundle =
          packageDirectory === undefined
            ? undefined
            : yield* readBundle(packageDirectory).pipe(
                Effect.provideService(FileSystem.FileSystem, fileSystem),
                Effect.provideService(Path.Path, path),
              )

        if (bundle !== undefined) {
          const installed = yield* fileSystem
            .readFileString(fileURLToPath(new URL("../package.json", import.meta.url)))
            .pipe(
              Effect.flatMap(
                Schema.decodeUnknownEffect(
                  Schema.fromJsonString(
                    Schema.Struct({
                      version: Schema.SemVerFromString,
                    }),
                  ),
                ),
              ),
              Effect.mapError(failure),
            )

          if (SemVer.format(installed.version) !== SemVer.format(bundle.version)) {
            return yield* new CommandFailure({
              operation: "create project",
              source: packageDirectory ?? target,
              detail:
                "The bundle version must match this CLI. Use the CLI from the same package bundle.",
            })
          }
        }

        const packages =
          bundle === undefined
            ? yield* Effect.try({
                try: () => {
                  return ProjectPackages.Linked({
                    cli: fileURLToPath(new URL("../", import.meta.url)),
                    core: path.dirname(
                      path.dirname(fileURLToPath(import.meta.resolve("@stato/core"))),
                    ),
                    typescript: path.dirname(
                      path.dirname(fileURLToPath(import.meta.resolve("typescript"))),
                    ),
                  })
                },
                catch: failure,
              })
            : ProjectPackages.Archives({ bundle })

        // A non-recursive mkdir claims a new directory atomically. No force/overwrite path exists.
        yield* fileSystem.makeDirectory(target).pipe(Effect.mapError(failure))

        yield* Effect.gen(function* () {
          if (bundle !== undefined && packageDirectory !== undefined) {
            const destination = path.join(target, ".stato/packages")

            yield* fileSystem.makeDirectory(destination, { recursive: true })
            yield* Effect.forEach(
              [
                bundleManifestName,
                ...Array.map(bundleWorkspaces(bundle), (workspace) => {
                  return archiveName(workspace, bundle)
                }),
              ],
              (file) => {
                return fileSystem.copyFile(
                  path.join(path.resolve(packageDirectory), file),
                  path.join(destination, file),
                )
              },
            )
          }

          yield* Effect.forEach(projectFiles(packages), (file) => {
            return Effect.gen(function* () {
              const destination = path.join(target, file.name)

              yield* fileSystem.makeDirectory(path.dirname(destination), { recursive: true })
              yield* fileSystem.writeFileString(destination, file.content, { flag: "wx" })
            })
          })
        }).pipe(
          Effect.onError(() => {
            // Only our newly claimed directory is rolled back, including an interrupted write.
            return fileSystem.remove(target, { recursive: true }).pipe(Effect.orDie)
          }),
          Effect.mapError(failure),
        )

        return target
      })

      return ProjectInitializer.of({ create })
    }),
  )
}
