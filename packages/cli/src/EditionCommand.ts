import { composeEditions, updateEditions } from "@stato/vite"
import { Console, Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { commandFailure } from "./CommandFailure.js"

export const editionCommand = Command.make(
  "compose-editions",
  {
    output: Argument.String("output").pipe(Argument.withSchema(Schema.NonEmptyString)),
    edition: Flag.String("edition").pipe(
      Flag.atLeast(2),
      Flag.withDescription("Path to a built edition directory; repeat for each edition"),
    ),
    defaultBase: Flag.String("default-base").pipe(
      Flag.withDescription(
        "Exact public base of the default edition, including the trailing slash",
      ),
    ),
  },
  Effect.fn(function* ({ output, edition, defaultBase }) {
    const result = yield* composeEditions(output, edition, defaultBase).pipe(
      Effect.scoped,
      Effect.mapError(commandFailure("compose-editions", output)),
    )

    yield* Console.log(`Composed ${result.count} editions into ${result.output}`)
  }),
).pipe(Command.withDescription("Compose existing documentation editions without rebuilding them"))

export const editionUpdateCommand = Command.make(
  "update-editions",
  {
    output: Argument.String("output").pipe(Argument.withSchema(Schema.NonEmptyString)),
    edition: Flag.String("edition").pipe(
      Flag.atLeast(1),
      Flag.withDescription("Path to a built edition directory; repeat for each edition"),
    ),
    defaultBase: Flag.String("default-base").pipe(
      Flag.optional,
      Flag.withDescription("Change the exact public base of the default edition"),
    ),
  },
  Effect.fn(function* ({ output, edition, defaultBase }) {
    const result = yield* updateEditions(output, edition, Option.getOrUndefined(defaultBase)).pipe(
      Effect.scoped,
      Effect.mapError(commandFailure("update-editions", output)),
    )

    yield* Console.log(`Updated ${result.count} editions in ${result.output}`)
  }),
).pipe(Command.withDescription("Add already-built documentation editions to a local catalog"))
