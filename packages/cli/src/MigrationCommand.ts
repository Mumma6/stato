import { inspectMigration, inspectStarlight } from "@stato/vite"
import { Console, Effect, Option } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { commandFailure } from "./CommandFailure.js"

export const migrationCommand = Command.make(
  "inspect-migration",
  {
    content: Argument.String("content"),
    from: Flag.Literals("from", ["fumadocs", "starlight"]).pipe(Flag.withDefault("fumadocs")),
    publicDirectory: Flag.String("public").pipe(Flag.optional),
    json: Flag.Boolean("json").pipe(Flag.withDefault(false)),
  },
  Effect.fn(function* ({ content, from, publicDirectory, json }) {
    const assets = Option.getOrUndefined(publicDirectory)
    const inventory = yield* Effect.gen(function* () {
      return from === "starlight"
        ? yield* inspectStarlight(content, assets)
        : yield* inspectMigration(content, assets)
    }).pipe(Effect.mapError(commandFailure("inspect migration", content)))

    if (json) {
      yield* Console.log(JSON.stringify(inventory, null, 2))

      return
    }

    yield* Console.log(
      `${inventory.pages.length} pages, ${inventory.metadata.length} metadata files, ${inventory.publicAssets.length} public assets`,
    )
    if ("starlight" in inventory) {
      yield* Console.log(`${inventory.sourceAssets.length} source assets`)
    }

    const configuration = "starlight" in inventory ? [inventory.starlight] : []

    yield* Effect.forEach(
      [...inventory.pages, ...inventory.metadata, ...configuration],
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
    yield* Console.log(
      from === "starlight"
        ? "Use --json to see proposed routes, sidebar and locale inventory, and source assets."
        : "Use --json to see page paths and proposed nav.json data.",
    )
  }),
).pipe(Command.withDescription("Inventory Fumadocs or Starlight source without editing it"))
