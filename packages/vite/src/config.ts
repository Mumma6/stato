import * as path from "node:path"
import { decodeConfig } from "@stato/core"
import { Effect, FileSystem } from "effect"
import type { PlatformError } from "effect/PlatformError"
import type { ConfigEnv } from "vite"
import { loadConfigFromFile } from "vite"
import { ContentError } from "./content.js"

export interface StatoOptions {
  readonly content?: string
  readonly configFile?: string
}

type LoadedSiteConfig = Effect.Success<ReturnType<typeof decodeConfig>> & {
  readonly dependencies: ReadonlyArray<string>
}

export const loadSiteConfig = Effect.fn("stato.loadSiteConfig")(function* (
  root: string,
  options: StatoOptions,
  env: ConfigEnv,
): Effect.fn.Return<LoadedSiteConfig, ContentError | PlatformError, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem

  const file = path.resolve(root, options.configFile ?? "stato.config.ts")

  const exists = yield* fileSystem.exists(file)

  if (!exists) {
    if (options.configFile || !options.content) {
      return yield* new ContentError({
        source: file,
        detail:
          "Configuration file is missing. Create stato.config.ts or supply the legacy content option.",
      })
    }

    return {
      site: { title: "Stato" },
      contentDir: options.content,
      declarationCatalog: undefined,
      edition: undefined,
      editionAlternates: undefined,
      readerMessages: undefined,
      guideSource: undefined,
      contentMounts: [],
      base: "/",
      styles: [],
      aliases: {},
      navigationTitles: {},
      navigation: undefined,
      navigationSections: undefined,
      shortcuts: [],
      entryPoints: [],
      verification: undefined,
      components: undefined,
      diagramRenderer: undefined,
      references: undefined,
      schemaReferences: undefined,
      schemaExplorer: undefined,
      httpApiExplorer: undefined,
      search: true,
      markdownOutput: true,
      enhanceContent: true,
      themePicker: false,
      typescriptReferences: [],
      dependencies: [file],
    }
  }

  const loaded = yield* Effect.tryPromise({
    try: () => {
      return loadConfigFromFile(env, file, root, "silent")
    },
    catch: (cause) => {
      return new ContentError({
        source: file,
        detail: `Cannot evaluate configuration: ${cause instanceof Error ? cause.message : String(cause)}`,
      })
    },
  })

  if (!loaded) {
    return yield* new ContentError({ source: file, detail: "Configuration could not be loaded." })
  }

  const config = yield* decodeConfig(loaded.config).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: file, code: "stato.configuration", detail: cause.message })
    }),
  )

  if (
    config.references &&
    config.schemaReferences &&
    path.resolve(root, config.references) !== path.resolve(root, config.schemaReferences)
  ) {
    return yield* new ContentError({
      source: file,
      detail: "references and legacy schemaReferences must select the same definition module.",
    })
  }

  if (
    options.content !== undefined &&
    path.resolve(root, options.content) !== path.resolve(root, config.contentDir)
  ) {
    return yield* new ContentError({
      source: file,
      detail: "The legacy content option conflicts with contentDir.",
    })
  }

  return { ...config, dependencies: [file, ...loaded.dependencies] }
})
