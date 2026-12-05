import * as path from "node:path"
import { SchemaExplorerDefinitions } from "@stato/ui/explorer"
import { Effect, Schema } from "effect"
import { type ConfigEnv, loadConfigFromFile } from "vite"
import { ContentError } from "./content.js"

/** Explicit trusted browser entry: never infer a client import from server reference modules. */
export const loadSchemaExplorers = Effect.fn("stato.loadSchemaExplorers")(function* (
  root: string,
  entry: string,
  env: ConfigEnv,
) {
  const file = path.resolve(root, entry)
  const loaded = yield* Effect.tryPromise({
    try: () => {
      return loadConfigFromFile(env, file, root, "silent")
    },
    catch: (cause) => {
      return new ContentError({
        source: file,
        detail: `Cannot load browser Schema definitions: ${String(cause)}`,
      })
    },
  })

  if (!loaded) {
    return yield* new ContentError({
      source: file,
      detail: "Browser Schema definitions could not be loaded.",
    })
  }

  const definitions = yield* Schema.decodeUnknownEffect(SchemaExplorerDefinitions)(
    loaded.config,
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: file, detail: cause.message })
    }),
  )

  return { definitions, dependencies: [file, ...loaded.dependencies] }
})
