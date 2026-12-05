import { Console, Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { ProjectInitializer } from "./ProjectInitializer.js"
import { SiteRunner } from "./SiteRunner.js"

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

const initialize = Command.make(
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
    const target = yield* initializer.create(directory, Option.getOrUndefined(packages))

    yield* Console.log(
      `Created ${target}\n\n${Option.isSome(packages) ? "Local package archives copied into .stato/packages/." : "Local checkout links only."} Nothing was installed or published.\nOpen that directory, then run:\n  pnpm install\n  pnpm dev\n\nEdit content/index.md and save to reload.\nRead README.md for the workflow and common errors.\nBefore sharing a build: pnpm typecheck, then pnpm build and pnpm preview.`,
    )
  }),
).pipe(
  Command.withDescription("Create a Markdown project using checkout links or --packages archives"),
)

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

export const command = Command.make("stato").pipe(
  Command.withDescription("The Effect-native documentation framework (local preview)"),
  Command.withSubcommands([initialize, develop, build, preview]),
)
