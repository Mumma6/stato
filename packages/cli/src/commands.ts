import { Console, Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { makeCheckCommand } from "./CheckCommand.js"
import { contractCommand } from "./ContractCommand.js"
import { discoveryCommand } from "./DiscoveryCommand.js"
import { editionCommand, editionUpdateCommand } from "./EditionCommand.js"
import { registryPackageName } from "./InstalledPackage.js"
import { migrationCommand } from "./MigrationCommand.js"
import { ProjectInitializer } from "./ProjectInitializer.js"
import { SiteRunner } from "./SiteRunner.js"
import { urlCheck } from "./UrlCheck.js"

const root = Flag.String("root").pipe(
  Flag.withDefault("."),
  Flag.withDescription("Project directory containing stato.config.ts"),
)

const port = (defaultPort: number) => {
  return Flag.Int("port").pipe(
    Flag.withSchema(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65535 }))),
    Flag.withDefault(defaultPort),
    Flag.withDescription("Local port; fails if already in use"),
  )
}

const initialize = (packageName: "@stato/cli" | typeof registryPackageName) => {
  return Command.make(
    "init",
    {
      directory: Argument.String("directory").pipe(Argument.withSchema(Schema.NonEmptyString)),
      packages: Flag.String("packages").pipe(
        Flag.withDescription(
          "Copy a compatible local bundle into the new project; no automatic install",
        ),
        Flag.optional,
      ),
    },
    Effect.fn(function* ({ directory, packages }) {
      const initializer = yield* ProjectInitializer
      const registry = Option.isNone(packages) && packageName === registryPackageName
      const start = registry
        ? "  npm install\n  npm run dev\n\nUsing pnpm? Run pnpm install and pnpm dev instead."
        : "  pnpm install\n  pnpm dev"
      const target = yield* initializer.create(directory, Option.getOrUndefined(packages))

      yield* Console.log(
        `Created ${target}\n\nOpen a terminal in that directory and run:\n${start}\n\nOpen the local address printed in the terminal. Edit content/index.md and save to see your changes.`,
      )
    }),
  ).pipe(Command.withDescription("Create a Markdown documentation project"))
}

const develop = Command.make(
  "dev",
  { root, port: port(5173) },
  Effect.fn(function* (options) {
    const runner = yield* SiteRunner

    yield* runner.develop(options).pipe(Effect.scoped)
  }),
).pipe(Command.withDescription("Preview content with automatic reload"))

const build = Command.make(
  "build",
  { root },
  Effect.fn(function* ({ root }) {
    const runner = yield* SiteRunner

    yield* runner.build(root)
  }),
).pipe(Command.withDescription("Validate and build portable static documentation into dist/"))

const preview = Command.make(
  "preview",
  { root, port: port(4173) },
  Effect.fn(function* (options) {
    const runner = yield* SiteRunner

    yield* runner.preview(options).pipe(Effect.scoped)
  }),
).pipe(Command.withDescription("Serve an existing static build locally"))

export const commandForPackage = (packageName: "@stato/cli" | typeof registryPackageName) => {
  return Command.make("stato").pipe(
    Command.withDescription(
      "Build a static Markdown site and generate references from Effect contracts",
    ),
    Command.withSubcommands([
      initialize(packageName),
      develop,
      build,
      preview,
      makeCheckCommand(root),
      contractCommand,
      discoveryCommand,
      editionCommand,
      editionUpdateCommand,
      urlCheck,
      migrationCommand,
    ]),
  )
}

export const command = commandForPackage("@stato/cli")
