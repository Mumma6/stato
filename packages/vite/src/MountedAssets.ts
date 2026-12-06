import { createHash } from "node:crypto"
import * as path from "node:path"
import { resolveMountedAsset } from "@stato/core"
import { Array, Effect, FileSystem, HashMap, Option, Result } from "effect"
import { ContentError, type Page } from "./content.js"

const directory = "_stato-mount-assets"

const mediaTypes: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".zip": "application/zip",
}

export const loadMountedAssets = Effect.fn("stato.loadMountedAssets")(function* (
  pages: ReadonlyArray<Pick<Page, "document">>,
  publicAssets: ReadonlyArray<string>,
  occupiedPaths: ReadonlyArray<string>,
  development: boolean,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const groups = yield* Effect.forEach(pages, ({ document }) => {
    const mount = document.mount

    if (mount === undefined || (document.metadata.draft && !development)) {
      return Effect.succeed([])
    }

    return Effect.forEach(document.links, (link) => {
      const { target, image } = link
      return Effect.gen(function* () {
        const requested = resolveMountedAsset(document, link, publicAssets)
        const failure = (detail: string) => {
          return new ContentError({
            source: document.source,
            detail: `Mounted asset "${link.partial?.target ?? target}": ${detail}${link.partial === undefined ? "" : ` Include chain: ${link.partial.chain.join(" → ")}.`}`,
          })
        }

        if (Result.isFailure(requested)) {
          return yield* failure(requested.failure.message)
        }

        const relative = requested.success

        if (relative === undefined) {
          return []
        }

        const source = path.join(mount.root, relative)
        const extension = path.extname(relative).toLowerCase()
        const contentType = mediaTypes[extension]
        const digest = createHash("sha256")
          .update(JSON.stringify([mount.package, mount.route, relative]))
          .digest("hex")
        const fileName = `${directory}/${digest}${contentType === undefined ? ".download" : extension}`

        return [
          {
            documentId: document.id,
            linkKey: `${image}:${target}`,
            source,
            fileName,
            contentType: contentType ?? "application/octet-stream",
            failure,
          },
        ]
      })
    }).pipe(Effect.map(Array.flatten))
  })
  const requests = Array.flatten(groups)

  if (requests.length > 0) {
    const occupied = Array.findFirst(
      [
        ...occupiedPaths,
        ...pages.map(({ document }) => {
          return document.route
        }),
      ],
      (output) => {
        return output.replace(/^\//, "").split("/")[0]?.toLowerCase() === directory
      },
    )

    if (Option.isSome(occupied)) {
      return yield* new ContentError({
        source: occupied.value,
        detail: `Output collides with reserved mounted asset directory ${directory}/.`,
      })
    }
  }

  const byOutput = Array.groupBy(requests, (request) => {
    return request.fileName
  })
  const unique = yield* Effect.forEach(Object.values(byOutput), ([first, ...others]) => {
    const conflict = Array.findFirst(others, (other) => {
      return other.source !== first.source
    })

    return Option.isSome(conflict)
      ? Effect.fail(
          first.failure(`Output collides with "${conflict.value.source}" at ${first.fileName}.`),
        )
      : Effect.succeed(first)
  })

  const resources = yield* Effect.forEach(unique, ({ source, fileName, contentType, failure }) => {
    return Effect.gen(function* () {
      const real = yield* fileSystem.realPath(source)

      if (real !== source) {
        return yield* failure("Symbolic links are not supported. Use a file inside the mount.")
      }

      const stat = yield* fileSystem.stat(source)

      if (stat.type !== "File") {
        return yield* failure("Expected a regular file inside the mount.")
      }

      const content = yield* fileSystem.readFile(source)

      return { fileName, contentType, content }
    }).pipe(
      Effect.mapError((cause) => {
        return cause instanceof ContentError ? cause : failure(cause.message)
      }),
    )
  })

  const links = HashMap.fromIterable(
    Array.map(
      Object.entries(
        Array.groupBy(requests, (entry) => {
          return entry.documentId
        }),
      ),
      ([id, entries]) => {
        return [
          id,
          HashMap.fromIterable(
            Array.map(entries, ({ linkKey, fileName }) => {
              return [linkKey, fileName] as const
            }),
          ),
        ] as const
      },
    ),
  )

  return { links, resources }
})
