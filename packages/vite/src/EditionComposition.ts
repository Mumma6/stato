import * as path from "node:path"
import { Array, Effect, FileSystem } from "effect"
import { ContentError } from "./ContentError.js"
import {
  catalogJson,
  copyEdition,
  directoryPage,
  editionCatalog,
  editionCatalogFilename,
  openEdition,
  renderDirectory,
} from "./EditionDirectory.js"

export const composeEditions = Effect.fn("stato.composeEditions")(function* (
  destination: string,
  directories: ReadonlyArray<string>,
  defaultBase: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const output = path.resolve(destination)
  const refuse = (detail: string) => {
    return new ContentError({ source: output, detail })
  }
  if (directories.length < 2) {
    return yield* refuse("Supply at least two edition artifact directories.")
  }
  if (yield* fileSystem.exists(output)) {
    return yield* refuse("Composition requires a new output directory.")
  }

  const opened = yield* Effect.forEach(directories, openEdition)
  const catalog = yield* editionCatalog(
    Array.map(opened, ({ entry }) => {
      return entry
    }),
    defaultBase,
    output,
  )

  const parent = yield* fileSystem.realPath(path.dirname(output))
  const target = path.join(parent, path.basename(output))
  if (
    Array.some(opened, ({ root }) => {
      const relative = path.relative(root, target)

      return (
        !path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`)
      )
    })
  ) {
    return yield* refuse("The output must be outside every input artifact.")
  }
  const staging = yield* fileSystem.makeTempDirectoryScoped({
    directory: parent,
    prefix: ".stato-compose-",
  })
  const publication = path.join(staging, "publication")
  yield* fileSystem.makeDirectory(publication)
  yield* Effect.forEach(
    opened,
    (edition) => {
      return copyEdition(edition, path.join(publication, edition.entry.base.slice(1)))
    },
    { discard: true },
  )

  yield* fileSystem.makeDirectory(path.join(publication, "editions"))
  yield* fileSystem.writeFileString(
    path.join(publication, directoryPage),
    renderDirectory(catalog.editions, defaultBase, opened),
  )
  yield* fileSystem.writeFileString(
    path.join(publication, editionCatalogFilename),
    catalogJson(catalog),
  )

  yield* Effect.uninterruptible(
    Effect.gen(function* () {
      yield* fileSystem.makeDirectory(target).pipe(
        Effect.mapError((cause) => {
          return refuse(`Could not claim a new output directory: ${cause.message}`)
        }),
      )
      yield* fileSystem.rename(publication, target).pipe(
        Effect.onError(() => {
          return fileSystem.remove(target).pipe(Effect.ignore)
        }),
      )
    }),
  )

  return { output: target, count: catalog.editions.length }
})
