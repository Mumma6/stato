import { fileURLToPath } from "node:url"
import { Array, Effect, FileSystem, Path, Record, Schema, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { CommandFailure, commandFailure } from "./CommandFailure.js"
import { registryPackageName } from "./InstalledPackage.js"
import { archiveName, bundleWorkspaces, readBundle } from "./LocalPackageBundle.js"
import { packageLocal } from "./PackageLocal.js"
import { releaseManifest, WorkspaceManifest } from "./ReleaseManifest.js"

const Packed = Schema.fromJsonString(
  Schema.Tuple([
    Schema.Struct({
      name: Schema.Literal(registryPackageName),
      version: Schema.String,
      filename: Schema.String,
      files: Schema.Array(Schema.Struct({ path: Schema.String })),
    }),
  ]),
)

const run = Effect.fnUntraced(function* (
  command: string,
  parameters: ReadonlyArray<string>,
  directory: string,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const child = yield* spawner.spawn(ChildProcess.make(command, parameters, { cwd: directory }))
  const [output, diagnostics, code] = yield* Effect.all(
    [
      child.stdout.pipe(Stream.decodeText(), Stream.mkString),
      child.stderr.pipe(Stream.decodeText(), Stream.mkString),
      child.exitCode,
    ],
    { concurrency: "unbounded" },
  )

  if (Number(code) !== 0) {
    return yield* new CommandFailure({
      operation: command,
      source: directory,
      detail: `${diagnostics}\n${output}`,
    })
  }

  return output
})

const readme = `# Stato

Documentation for Effect projects. Write Markdown guides and generate references from the Effect definitions your app already uses.

## Create a site

With Node.js 24.15 and pnpm 10.18.0:

\`\`\`sh
pnpm dlx stato-docs init my-docs
cd my-docs
pnpm install
pnpm dev
\`\`\`

Edit \`content/index.md\` and set your site title in \`stato.config.ts\`. Run \`pnpm typecheck\` and \`pnpm build\` to validate and create your static site.

For an existing project, install the CLI with \`npm install -D stato-docs\`.

The package exposes the \`StatoConfig\` type at \`stato-docs\` and the \`References\` type at \`stato-docs/references\`. Set \`references\` in your configuration to add Effect Schema, HttpApi and RPC references. The \`stato-docs/explorer\` and \`stato-docs/http-api-explorer\` entry points enable the corresponding interactive components.

See [Stato on GitHub](https://github.com/Mumma6/stato) for the documentation, examples and issues. [MIT License](./LICENSE).
`

/** Assemble a single registry artifact from the exact files in the private workspace packs. */
export const packageRelease = Effect.fn("stato.packageRelease")(function* (
  directory: string,
  version: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const target = path.resolve(directory)
  const temporary = yield* fileSystem.makeTempDirectoryScoped({ prefix: "stato-release-" })
  const repository = fileURLToPath(new URL("../../../", import.meta.url))
  const archives = yield* packageLocal(path.join(temporary, "archives"), true, repository)
  const bundle = yield* readBundle(archives)
  const stage = path.join(temporary, registryPackageName)

  yield* fileSystem.makeDirectory(stage)

  const workspaces = yield* Effect.forEach(bundleWorkspaces(bundle), (workspace) => {
    return Effect.gen(function* () {
      const directory = path.join(temporary, workspace)

      yield* fileSystem.makeDirectory(directory)
      yield* run("tar", ["-xf", path.join(archives, archiveName(workspace, bundle))], directory)

      const extracted = path.join(directory, "package")
      const manifestFile = path.join(extracted, "package.json")
      const manifest = yield* fileSystem
        .readFileString(manifestFile)
        .pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(WorkspaceManifest)),
          Effect.mapError(commandFailure("read packed workspace", manifestFile)),
        )

      if (manifest.name !== `@stato/${workspace}`) {
        return yield* new CommandFailure({
          operation: "assemble npm package",
          source: manifestFile,
          detail: "The packed workspace has an unexpected name.",
        })
      }

      const destination = workspace === "cli" ? stage : path.join(stage, "framework", workspace)
      const files =
        workspace === "cli"
          ? ["dist", "bin", "LICENSE"]
          : [workspace === "theme" ? "style.css" : "dist"]

      yield* fileSystem.makeDirectory(destination, { recursive: true })
      yield* Effect.forEach(files, (file) => {
        return fileSystem.copy(path.join(extracted, file), path.join(destination, file))
      })

      return manifest
    })
  })
  const manifest = yield* releaseManifest(workspaces, version)

  yield* Effect.forEach(yield* fileSystem.readDirectory(stage, { recursive: true }), (entry) => {
    if (!entry.endsWith(".js") && !entry.endsWith(".d.ts")) {
      return Effect.void
    }

    return Effect.gen(function* () {
      const file = path.join(stage, entry)
      const original = yield* fileSystem.readFileString(file)
      const text = original.replace(/(["'])@stato\/([^\s"']+)\1/gu, (quoted, quote, entry) => {
        const specifier = `#stato/${entry}`

        return Record.has(manifest.imports, specifier) ? `${quote}${specifier}${quote}` : quoted
      })

      if (text !== original) {
        yield* fileSystem.writeFileString(file, text)
      }
    })
  })
  yield* fileSystem.writeFileString(
    path.join(stage, "package.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  )
  yield* fileSystem.writeFileString(path.join(stage, "README.md"), readme)

  const failure = commandFailure("pack npm artifact", target)

  yield* fileSystem.makeDirectory(target).pipe(Effect.mapError(failure))

  return yield* Effect.gen(function* () {
    const [packed] = yield* run(
      "npm",
      [
        "pack",
        "--json",
        "--ignore-scripts",
        "--cache",
        path.join(temporary, "npm-cache"),
        "--pack-destination",
        target,
      ],
      stage,
    ).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Packed)))
    const required = [
      "README.md",
      "LICENSE",
      "package.json",
      "bin/stato.js",
      "dist/main.js",
      ...Array.flatMap(Record.values(manifest.imports), (target) => {
        return typeof target === "string"
          ? [target.slice(2)]
          : [target.types.slice(2), target.default.slice(2)]
      }),
    ]

    if (
      packed.version !== version ||
      !Array.every(required, (file) => {
        return Array.some(packed.files, (entry) => {
          return entry.path === file
        })
      })
    ) {
      return yield* new CommandFailure({
        operation: "check npm artifact",
        source: packed.filename,
        detail: "The archive does not contain every declared entry at the requested version.",
      })
    }

    return path.join(target, packed.filename)
  }).pipe(
    Effect.onError(() => {
      return fileSystem.remove(target, { recursive: true }).pipe(Effect.orDie)
    }),
    Effect.mapError(failure),
  )
})
