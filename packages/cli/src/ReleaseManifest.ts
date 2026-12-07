import { Array, Effect, Option, Record, Schema } from "effect"
import { CommandFailure } from "./CommandFailure.js"
import { registryPackageName } from "./InstalledPackage.js"

const PackageTarget = Schema.Union([
  Schema.String,
  Schema.Struct({ types: Schema.String, default: Schema.String }),
])

export const WorkspaceManifest = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.String,
    license: Schema.Literal("MIT"),
    homepage: Schema.String,
    bugs: Schema.Struct({ url: Schema.String }),
    repository: Schema.Struct({
      type: Schema.Literal("git"),
      url: Schema.String,
      directory: Schema.String,
    }),
    exports: Schema.Record(Schema.String, PackageTarget),
    dependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    devDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
    peerDependencies: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
  }),
)

type Workspace = typeof WorkspaceManifest.Type
type Target = typeof PackageTarget.Type

const bundledTarget = (prefix: string, value: Target): Target => {
  const stagePath = (file: string) => {
    return `${prefix}/${file.slice(2)}`
  }

  if (typeof value === "string") {
    return stagePath(value)
  }

  return { types: stagePath(value.types), default: stagePath(value.default) }
}

export const releaseManifest = Effect.fnUntraced(function* (
  workspaces: ReadonlyArray<Workspace>,
  version: string,
) {
  const cli = Array.findFirst(workspaces, (workspace) => {
    return workspace.name === "@stato/cli"
  })
  const docgen = Array.findFirst(workspaces, (workspace) => {
    return workspace.name === "@stato/docgen"
  })

  if (Option.isNone(cli) || Option.isNone(docgen)) {
    return yield* new CommandFailure({
      operation: "assemble npm package",
      source: registryPackageName,
      detail: "The CLI and reference workspaces are required in the release.",
    })
  }

  const starterCompiler = cli.value.devDependencies?.typescript

  if (!starterCompiler) {
    return yield* new CommandFailure({
      operation: "assemble npm package",
      source: cli.value.name,
      detail: "The starter TypeScript version is missing.",
    })
  }

  const imports: { readonly [specifier: string]: Target } = Record.fromEntries(
    Array.flatMap(workspaces, (workspace) => {
      const directory = workspace.name.slice("@stato/".length)
      const prefix = directory === "cli" ? "." : `./framework/${directory}`

      return Array.map(Record.toEntries(workspace.exports), ([entry, target]) => {
        return [
          `#${workspace.name.slice(1)}${entry === "." ? "" : entry.slice(1)}`,
          bundledTarget(prefix, target),
        ] as const
      })
    }),
  )

  const exported = {
    ".": "#stato/core",
    "./components": "#stato/ui/components",
    "./references": "#stato/docgen/references",
    "./explorer": "#stato/ui/explorer",
    "./http-api-explorer": "#stato/ui/http-api-explorer",
    "./theme.css": "#stato/theme/style.css",
    "./vite": "#stato/vite",
  }

  const exports = Record.fromEntries(
    yield* Effect.forEach(Record.toEntries(exported), ([entry, specifier]) => {
      const target = Record.get(imports, specifier)

      if (Option.isNone(target)) {
        return Effect.fail(
          new CommandFailure({
            operation: "assemble npm exports",
            source: specifier,
            detail: "The workspace does not export this release entry.",
          }),
        )
      }

      return Effect.succeed([entry, target.value] as const)
    }),
  )

  const candidates = Array.flatMap(workspaces, (workspace) => {
    return Record.toEntries(workspace.dependencies ?? {})
  })
  const external = Array.filter(candidates, ([dependency]) => {
    return !dependency.startsWith("@stato/")
  })
  const dependencies = Record.fromEntries(external)

  if (
    !Array.every(external, ([dependency, pinned]) => {
      return dependencies[dependency] === pinned
    })
  ) {
    return yield* new CommandFailure({
      operation: "assemble npm dependencies",
      source: registryPackageName,
      detail: "Bundled workspaces disagree on a runtime dependency version.",
    })
  }

  const peerDependencies = Record.filter(docgen.value.peerDependencies ?? {}, (_, dependency) => {
    return !Record.has(dependencies, dependency)
  })
  const peerDependenciesMeta = Record.map(peerDependencies, () => {
    return { optional: true }
  })

  return {
    name: registryPackageName,
    version,
    description:
      "Static documentation sites from Markdown, with reference pages generated from Effect Schema, HttpApi and RPC definitions.",
    keywords: ["effect", "effect-ts", "documentation", "markdown", "static-site-generator"],
    license: cli.value.license,
    homepage: cli.value.homepage,
    bugs: cli.value.bugs,
    repository: { type: cli.value.repository.type, url: cli.value.repository.url },
    type: "module",
    engines: { node: "^24.15.0 || >=26.0.0" },
    bin: { stato: "./bin/stato.js" },
    exports,
    imports,
    dependencies,
    devDependencies: { typescript: starterCompiler },
    peerDependencies,
    peerDependenciesMeta,
    publishConfig: { access: "public", registry: "https://registry.npmjs.org/" },
    files: ["bin", "dist", "framework"],
  }
})
