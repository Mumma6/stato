import * as path from "node:path"
import { HttpApiBody } from "@stato/ui"
import { HttpApiExplorerDefinitions } from "@stato/ui/http-api-explorer"
import { Array, Effect, Option, Record, Schema } from "effect"
import { type ConfigEnv, loadConfigFromFile } from "vite"
import { ContentError } from "./content.js"
import type { RenderablePage } from "./render.js"

export const loadHttpApiExplorers = Effect.fn("stato.loadHttpApiExplorers")(function* (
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
        detail: `Cannot load httpApiExplorer browser definitions: ${String(cause)}`,
      })
    },
  })

  if (!loaded) {
    return yield* new ContentError({
      source: file,
      detail: "Cannot load httpApiExplorer browser definitions.",
    })
  }

  const definitions = yield* Schema.decodeUnknownEffect(HttpApiExplorerDefinitions)(
    loaded.config,
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: file, detail: `httpApiExplorer: ${cause.message}` })
    }),
  )

  return { definitions, dependencies: [file, ...loaded.dependencies] }
})

export const attachHttpApiExplorers = Effect.fn("stato.attachHttpApiExplorers")(function* (
  pages: ReadonlyArray<RenderablePage>,
  definitions: HttpApiExplorerDefinitions,
  source: string,
) {
  yield* Effect.forEach(Record.toEntries(definitions), ([identity, operations]) => {
    return Effect.gen(function* () {
      const page = Array.findFirst(pages, (page) => {
        return page.document.reference === identity
      })

      if (Option.isNone(page) || page.value.body._tag !== "HttpApiBody") {
        return yield* new ContentError({
          source,
          detail: `httpApiExplorer reference ${identity} does not select an HttpApi page.`,
        })
      }

      const content = page.value.body.content
      yield* Effect.forEach(Record.keys(operations), (operation) => {
        return Array.some(content.operations, (candidate) => {
          return candidate.operationId === operation
        })
          ? Effect.void
          : Effect.fail(
              new ContentError({
                source,
                detail: `httpApiExplorer ${identity}: unknown operationId ${operation}.`,
              }),
            )
      })
    })
  })

  return Array.map(pages, (page) => {
    if (page.body._tag !== "HttpApiBody") {
      return page
    }

    return {
      ...page,
      body: new HttpApiBody({
        ...page.body,
        explorers: Record.keys(definitions[page.document.reference ?? ""] ?? {}),
      }),
    }
  })
})
