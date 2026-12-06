import * as path from "node:path"
import { DirectoryNavigation, type DirectoryNavigationSource } from "@stato/core"
import { Array, Effect, FileSystem, Schema } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { ContentError, discoverFiles } from "./content.js"

const decode = Schema.decodeUnknownEffect(Schema.fromJsonString(DirectoryNavigation), {
  onExcessProperty: "error",
})

export const loadDirectoryNavigation = Effect.fn("stato.loadDirectoryNavigation")(function* (
  content: string,
  filename: string | undefined,
  mountRoute?: string,
): Effect.fn.Return<
  ReadonlyArray<DirectoryNavigationSource>,
  ContentError | PlatformError,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem

  if (filename === undefined || !(yield* fileSystem.exists(content))) {
    return []
  }

  const sources = Array.filter(yield* discoverFiles(content), (source) => {
    return path.posix.basename(source) === filename
  })

  return yield* Effect.forEach(sources, (relative) => {
    return Effect.gen(function* () {
      const source = path.join(content, relative)
      const parent = path.posix.dirname(relative)
      const directory = `${mountRoute ?? "/"}${parent === "." ? "" : `${parent}/`}`
      if (mountRoute !== undefined && (yield* fileSystem.realPath(source)) !== source) {
        return yield* new ContentError({
          source,
          code: "stato.navigation-metadata",
          detail:
            "Mounted navigation metadata must resolve directly inside its configured source root.",
        })
      }
      const contents = yield* fileSystem.readFileString(source).pipe(
        Effect.mapError((cause) => {
          return new ContentError({
            source,
            code: "stato.navigation-metadata",
            detail: cause.message,
          })
        }),
      )
      const metadata = yield* decode(contents).pipe(
        Effect.mapError((cause) => {
          return new ContentError({
            source,
            code: "stato.navigation-metadata",
            detail: cause.message,
          })
        }),
      )

      return {
        directory,
        source,
        metadata,
        ...(mountRoute === undefined ? {} : { mountRoot: content }),
      }
    })
  })
})
