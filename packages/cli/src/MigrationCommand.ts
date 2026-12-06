import { inspectMigration } from "@stato/vite"
import { Console, Effect, Option } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { commandFailure } from "./CommandFailure.js"

export const migrationCommand = Command.make(
  "inspect-migration",
  {
    content: Argument.String("content"),
    publicDirectory: Flag.String("public").pipe(Flag.optional),
    json: Flag.Boolean("json").pipe(Flag.withDefault(false)),
  },
  Effect.fn(function* ({ content, publicDirectory, json }) {
    const inventory = yield* inspectMigration(content, Option.getOrUndefined(publicDirectory)).pipe(
      Effect.mapError(commandFailure("inspect migration", content)),
    )

    if (json) {
      yield* Console.log(JSON.stringify(inventory, null, 2))

      return
    }

    yield* Console.log(
      `${inventory.pages.length} pages, ${inventory.metadata.length} metadata files, ${inventory.publicAssets.length} public assets`,
    )
    yield* Effect.forEach(
      [...inventory.pages, ...inventory.metadata],
      (entry) => {
        return Effect.forEach(
          entry.issues,
          (issue) => {
            const location =
              "line" in issue && issue.line !== undefined
                ? `${issue.source}:${issue.line}`
                : issue.source

            return Console.log(`${location} [${issue.code}] ${issue.detail}`)
          },
          { discard: true },
        )
      },
      { discard: true },
    )
    yield* Console.log("Use --json to see page paths and proposed nav.json data.")
  }),
).pipe(
  Command.withDescription("Inventory Fumadocs Markdown and metadata without editing the source"),
)
