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

**Documentation that understands Effect.** Build a static site from Markdown for any project. For an Effect application, select the Schemas, HttpApi contracts and RPC groups your code already uses. Each build updates their reference pages alongside your guides.

## Start a new site

Use Node.js 24.15 or later in the 24.x series, or Node.js 26 or later.

\`\`\`sh
npx stato-docs@latest init my-docs
cd my-docs
npm install
npm run dev
\`\`\`

Open the URL printed in your terminal. Edit \`content/index.md\` to update the page and \`stato.config.ts\` to set the site title. Run \`npm run build\` to write the static site to \`dist/\`. Follow the [getting started guide](https://stato-docs.moarte6.workers.dev/guides/getting-started/).

## Add Stato to an existing project

\`\`\`sh
npm install -D stato-docs
\`\`\`

The installed command is \`stato\`. Use \`npm exec -- stato --help\` to see its commands, or follow the [existing project walkthrough](https://stato-docs.moarte6.workers.dev/guides/document-an-effect-api/#give-the-docs-their-own-directory).

## Generate references from Effect

Select the definitions you want to document in a module such as \`references.ts\`. Import its \`References\` type from \`stato-docs/references\` and point \`stato.config.ts\` at the module. You can import the \`StatoConfig\` type from \`stato-docs\`. The [Effect integration guide](https://stato-docs.moarte6.workers.dev/guides/effect-references/) covers setup, supported definitions and optional browser interactions.

[Try a contract change](https://stato-docs.moarte6.workers.dev/guides/change-an-api-contract/) · [Toolchain compatibility](https://stato-docs.moarte6.workers.dev/guides/compatibility/) · [Markdown index](https://stato-docs.moarte6.workers.dev/llms.txt)

[Documentation](https://stato-docs.moarte6.workers.dev/) · [GitHub](https://github.com/Mumma6/stato) · [Examples](https://github.com/Mumma6/stato/tree/main/examples) · [MIT License](https://github.com/Mumma6/stato/blob/main/LICENSE)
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
