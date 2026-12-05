import * as NodeRuntime from "@effect/platform-node/NodeRuntime"
import * as NodeServices from "@effect/platform-node/NodeServices"
import { Console, Effect, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { bundleWorkspaces, readBundle } from "./LocalPackageBundle.js"
import { packageLocal } from "./PackageLocal.js"

Command.make(
  "package-local",
  {
    directory: Argument.String("directory").pipe(Argument.withSchema(Schema.NonEmptyString)),
    references: Flag.Boolean("references").pipe(
      Flag.withDescription("Include the optional static Effect reference adapter"),
      Flag.withDefault(false),
    ),
  },
  Effect.fn(function* ({ directory, references }) {
    const target = yield* packageLocal(directory, references)
    const bundle = yield* readBundle(target)

    yield* Console.log(
      `Created ${target} (${bundleWorkspaces(bundle).length} package archives).\nRead README.md in that directory for installation and init --packages instructions.\nNothing was installed, published or deployed.`,
    )
  }),
).pipe(
  Command.withDescription("Prepare a trusted local Markdown package bundle from this checkout"),
  Command.run({ version: "0.0.0" }),
  Effect.scoped,
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
)
