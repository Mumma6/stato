import { Array, Effect, FileSystem, Path, Record, Schema, SemVer } from "effect"
import { CommandFailure, commandFailure } from "./CommandFailure.js"

export const packageWorkspaces = ["cli", "core", "vite", "ui", "theme", "search"] as const
export const bundleManifestName = "stato-packages.json"

/** A local, synchronized Markdown distribution; no registry names are assumed available. */
export class LocalPackageBundle extends Schema.Class<LocalPackageBundle>("LocalPackageBundle")({
  format: Schema.Literal(1),
  version: Schema.SemVerFromString,
  typescript: Schema.SemVerFromString,
  nodeTypes: Schema.SemVerFromString,
  references: Schema.optionalKey(Schema.Struct({ effect: Schema.SemVerFromString })),
}) {}

export const bundleWorkspaces = (bundle: LocalPackageBundle) => {
  return bundle.references === undefined ? packageWorkspaces : [...packageWorkspaces, "docgen"]
}

export const bundleJson = Schema.fromJsonString(LocalPackageBundle)

export const archiveName = (workspace: string, bundle: LocalPackageBundle) => {
  return `stato-${workspace}-${SemVer.format(bundle.version)}.tgz`
}

export const bundleOverrides = (bundle: LocalPackageBundle, directory = "./.stato/packages") => {
  return {
    ...Record.fromEntries(
      Array.map(packageWorkspaces, (workspace) => {
        return [
          `@stato/${workspace}`,
          `file:${directory}/${archiveName(workspace, bundle)}`,
        ] as const
      }),
    ),
    "@types/node": SemVer.format(bundle.nodeTypes),
  }
}

export const readBundle = Effect.fn("LocalPackageBundle.read")(function* (directory: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const source = path.join(path.resolve(directory), bundleManifestName)
  const failure = commandFailure("read package bundle", source)
  const text = yield* fileSystem.readFileString(source).pipe(Effect.mapError(failure))
  const bundle = yield* Schema.decodeUnknownEffect(bundleJson)(text, {
    onExcessProperty: "error",
  }).pipe(Effect.mapError(failure))

  yield* Effect.forEach(bundleWorkspaces(bundle), (workspace) => {
    return Effect.gen(function* () {
      const archive = path.join(path.resolve(directory), archiveName(workspace, bundle))
      const info = yield* fileSystem
        .stat(archive)
        .pipe(Effect.mapError(commandFailure("read package archive", archive)))

      if (info.type !== "File") {
        return yield* new CommandFailure({
          operation: "read package archive",
          source: archive,
          detail:
            "Expected a regular package archive. Create a fresh bundle with pnpm package:local.",
        })
      }
    })
  })

  return bundle
})

/** The bundle is also an installable bootstrap, so recipients need no repository checkout. */
export const bootstrapFiles = (bundle: LocalPackageBundle) => {
  return [
    {
      name: "package.json",
      content: `${JSON.stringify(
        {
          name: "stato-local-bundle",
          private: true,
          type: "module",
          packageManager: "pnpm@10.18.0",
          engines: { node: "^24.15.0 || >=26.0.0" },
          scripts: { stato: "stato" },
          devDependencies: { "@stato/cli": `file:./${archiveName("cli", bundle)}` },
          pnpm: { overrides: bundleOverrides(bundle, ".") },
        },
        null,
        2,
      )}\n`,
    },
    { name: ".npmrc", content: "auto-install-peers=false\n" },
    {
      name: "README.md",
      content: `# Local Stato package bundle

This trusted local snapshot contains private, compatible Stato packages. It is not a public npm release. Use Node.js 24.15 or a later supported release and pnpm 10.18.0.

From this bundle directory:

\`\`\`sh
pnpm install
pnpm stato init ../my-documentation --packages .
cd ../my-documentation
pnpm install
pnpm dev
\`\`\`

Choose a new project directory inside an existing parent. Init copies the archives into the project's .stato/packages directory. Keep that directory with the project when moving or sharing it. The original bundle and bootstrap installation are not required afterwards. Third-party dependencies still need a registry or populated cache.

${
  bundle.references === undefined
    ? "This bundle is Markdown-only. Ask for a compatible bundle prepared with --references when you need static Effect references."
    : `The optional reference adapter is included but not installed in ordinary sites. In the generated project, enable static Schema/HttpApi/RPC references with:

\`\`\`sh
pnpm add -D file:./.stato/packages/${archiveName("docgen", bundle)} effect@${SemVer.format(bundle.references.effect)}
\`\`\`

Select existing definitions in references.ts and set references in stato.config.ts. Static references need no browser registry, running API or official docgen/doctest tooling.`
}

Nothing is installed by init, and it does not initialize Git, overwrite files, publish or deploy. Read the generated project's README for typecheck, build and preview commands. Peer auto-installation is disabled in this bundle and generated archive projects; explicitly install optional integrations when needed. Use archives from a trusted source: installing and building third-party code is not sandboxed.
`,
    },
  ]
}
