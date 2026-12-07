import * as path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { Array, Effect, FileSystem, HashMap, Option, Schema } from "effect"
import { ContentError } from "./ContentError.js"
import {
  catalogJson,
  copyEdition,
  directoryPage,
  EditionCatalog,
  editionCatalog,
  editionCatalogFilename,
  editionIdentity,
  openEdition,
  renderDirectory,
} from "./EditionDirectory.js"

const failure = (source: string, detail: string) => {
  return new ContentError({ source, detail })
}

const containedPath = Effect.fn("stato.checkComposedEditionPath")(function* (file: string) {
  const fileSystem = yield* FileSystem.FileSystem
  if ((yield* fileSystem.realPath(file)) !== file) {
    return yield* failure(file, "A composed edition cannot be accessed through a symbolic link.")
  }
})

const prepareParent = Effect.fn("stato.prepareEditionMount")(function* (
  root: string,
  base: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const parts = base.split("/").slice(1, -2)
  yield* Effect.reduce(
    parts,
    () => {
      return root
    },
    (parent, name) => {
      return Effect.gen(function* () {
        const current = path.join(parent, name)
        if (yield* fileSystem.exists(current)) {
          yield* containedPath(current)
        } else {
          yield* fileSystem.makeDirectory(current)
        }

        return current
      })
    },
  )
})

export const updateEditions = Effect.fn("stato.updateEditions")(function* (
  directory: string,
  inputs: ReadonlyArray<string>,
  selectedDefault?: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const output = yield* fileSystem.realPath(path.resolve(directory))
  const lock = path.join(path.dirname(output), `.${path.basename(output)}.stato-editions-lock`)
  yield* Effect.acquireRelease(
    fileSystem.makeDirectory(lock).pipe(
      Effect.mapError((cause) => {
        return failure(output, `Could not acquire the edition update lock: ${cause.message}`)
      }),
    ),
    () => {
      return fileSystem.remove(lock).pipe(Effect.ignore)
    },
  )

  const jsonPath = path.join(output, editionCatalogFilename)
  const htmlPath = path.join(output, directoryPage)
  yield* containedPath(jsonPath)
  yield* containedPath(htmlPath)
  const current = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(EditionCatalog))(
    yield* fileSystem.readFileString(jsonPath),
  ).pipe(
    Effect.mapError((cause) => {
      return failure(jsonPath, cause.message)
    }),
  )

  const frozen = yield* Effect.forEach(current.editions, (entry) => {
    return Effect.gen(function* () {
      const target = path.resolve(output, `.${entry.base}`)
      yield* containedPath(target)
      const edition = yield* openEdition(target)
      const { artifactSha256, ...address } = edition.entry
      const recorded = entry.artifactSha256 === undefined ? address : { ...address, artifactSha256 }
      if (!isDeepStrictEqual(recorded, entry)) {
        return yield* failure(target, "The frozen edition does not match the current catalog.")
      }

      return edition
    })
  })
  const frozenByKey = HashMap.fromIterable(
    Array.map(frozen, (edition) => {
      return [editionIdentity(edition.entry), edition] as const
    }),
  )
  const requested = yield* Effect.forEach(inputs, openEdition)
  const keys = Array.map(requested, ({ entry }) => {
    return editionIdentity(entry)
  })
  if (Array.dedupe(keys).length !== keys.length) {
    return yield* failure(output, "Duplicate requested edition identity.")
  }
  const additions = yield* Effect.forEach(requested, (edition) => {
    return Effect.gen(function* () {
      const existing = HashMap.get(frozenByKey, editionIdentity(edition.entry))
      if (Option.isNone(existing)) {
        return [edition]
      }
      if (
        existing.value.entry.artifactSha256 !== edition.entry.artifactSha256 ||
        !isDeepStrictEqual(existing.value.descriptor, edition.descriptor)
      ) {
        return yield* failure(
          edition.root,
          "Requested edition conflicts with previously frozen bytes.",
        )
      }

      return []
    })
  }).pipe(Effect.map(Array.flatten))
  const updated = yield* editionCatalog(
    Array.map([...frozen, ...additions], ({ entry }) => {
      return entry
    }),
    selectedDefault ?? current.defaultBase,
    output,
  )
  const directoryHtml = renderDirectory(updated.editions, updated.defaultBase, [
    ...frozen,
    ...additions,
  ])
  const directoryJson = catalogJson(updated)
  if (
    additions.length === 0 &&
    (yield* fileSystem.readFileString(jsonPath)) === directoryJson &&
    (yield* fileSystem.readFileString(htmlPath)) === directoryHtml
  ) {
    return { output, count: updated.editions.length }
  }

  const staging = yield* fileSystem.makeTempDirectoryScoped({
    directory: path.dirname(output),
    prefix: ".stato-edition-update-",
  })
  const nextHtml = path.join(staging, "directory.html")
  const oldHtml = path.join(staging, "previous.html")
  const nextJson = path.join(staging, "catalog.json")
  yield* fileSystem.copyFile(htmlPath, oldHtml)
  yield* fileSystem.writeFileString(
    nextHtml,
    renderDirectory(updated.editions, updated.defaultBase, [...frozen, ...additions]),
  )
  yield* fileSystem.writeFileString(nextJson, directoryJson)

  // Preflight every proposed mount before putting any new edition in the public tree.
  const pending = yield* Effect.forEach(additions, (edition, index) => {
    return Effect.gen(function* () {
      const target = path.resolve(output, `.${edition.entry.base}`)
      if (yield* fileSystem.exists(target)) {
        yield* containedPath(target)
        const prepared = yield* openEdition(target)
        if (
          prepared.entry.artifactSha256 !== edition.entry.artifactSha256 ||
          !isDeepStrictEqual(prepared.descriptor, edition.descriptor)
        ) {
          return yield* failure(target, "Cannot replace conflicting bytes at an edition base.")
        }

        return undefined
      }

      const staged = path.join(staging, `artifact-${index}`)
      yield* copyEdition(edition, staged)

      return { target, staged, base: edition.entry.base }
    })
  })
  yield* Effect.forEach(
    pending,
    (mount) => {
      if (mount === undefined) {
        return Effect.void
      }

      return prepareParent(output, mount.base).pipe(
        Effect.andThen(
          Effect.uninterruptible(
            Effect.gen(function* () {
              yield* fileSystem.makeDirectory(mount.target)
              yield* fileSystem.rename(mount.staged, mount.target).pipe(
                Effect.onError(() => {
                  return fileSystem.remove(mount.target).pipe(Effect.ignore)
                }),
              )
            }),
          ),
        ),
      )
    },
    { discard: true },
  )

  // The JSON manifest is the commit pointer. The HTML projection is replaceable
  // only after every linked edition is complete, and rolls back if commit fails.
  yield* Effect.uninterruptible(
    Effect.gen(function* () {
      yield* fileSystem.rename(nextHtml, htmlPath)
      yield* fileSystem.rename(nextJson, jsonPath).pipe(
        Effect.catch((cause) => {
          return fileSystem.rename(oldHtml, htmlPath).pipe(
            Effect.mapError((rollback) => {
              return failure(
                output,
                `Could not commit the edition catalog: ${cause.message}. Could not restore the HTML directory: ${rollback.message}.`,
              )
            }),
            Effect.andThen(Effect.fail(cause)),
          )
        }),
      )
    }),
  )

  return { output, count: updated.editions.length }
})
