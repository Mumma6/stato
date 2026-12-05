import { fileURLToPath } from "node:url"
import { Effect, FileSystem, Schema, SemVer } from "effect"
import { commandFailure } from "./CommandFailure.js"

export const registryPackageName = "stato-docs"

const manifestPath = fileURLToPath(new URL("../package.json", import.meta.url))
const InstalledManifest = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.Literals(["@stato/cli", registryPackageName]),
    version: Schema.SemVerFromString,
    devDependencies: Schema.Struct({ typescript: Schema.String }),
  }),
)

export const readInstalledPackage = Effect.fn("stato.readInstalledPackage")(function* () {
  const fileSystem = yield* FileSystem.FileSystem

  const installed = yield* fileSystem
    .readFileString(manifestPath)
    .pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(InstalledManifest)),
      Effect.mapError(commandFailure("read installed package", manifestPath)),
    )

  return {
    name: installed.name,
    version: SemVer.format(installed.version),
    typescript: installed.devDependencies.typescript,
  }
})
