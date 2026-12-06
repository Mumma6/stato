import * as path from "node:path"
import type { StatoConfig } from "@stato/core"
import { Array, Effect, FileSystem, Option } from "effect"
import { ContentError, discoverPages } from "./content.js"
import type { ComponentRegistry } from "./MarkdownComponents.js"

const contains = (root: string, candidate: string) => {
  const relative = path.relative(root, candidate)

  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
}

export const discoverMountedPages = Effect.fn("stato.discoverMountedPages")(function* (
  siteRoot: string,
  contentRoot: string,
  mounts: NonNullable<StatoConfig["contentMounts"]>,
  components: ComponentRegistry | undefined,
  development: boolean,
  watch: (roots: ReadonlyArray<string>) => void,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const resolved = yield* Effect.forEach(mounts, (mount) => {
    const directory = path.resolve(siteRoot, mount.directory)

    return fileSystem.realPath(directory).pipe(
      Effect.map((root) => {
        return {
          package: mount.package,
          root,
          route: mount.route,
          ...(mount.guideSource === undefined ? {} : { guideSource: mount.guideSource }),
          ...(mount.metadataSchema === undefined ? {} : { metadataSchema: mount.metadataSchema }),
        }
      }),
      Effect.mapError((cause) => {
        return new ContentError({ source: directory, detail: cause.message })
      }),
    )
  })
  const roots = resolved.map(({ root }) => {
    return root
  })

  yield* Effect.sync(() => {
    return watch(roots)
  })

  if (resolved.length === 0) {
    return { pages: [], roots, mounts: resolved }
  }

  const defaultRoot = (yield* fileSystem.exists(contentRoot))
    ? yield* fileSystem.realPath(contentRoot)
    : contentRoot

  const groups = yield* Effect.forEach(resolved, (mount, index) => {
    const overlap = Array.findFirst([defaultRoot, ...roots.slice(0, index)], (root) => {
      return contains(root, mount.root) || contains(mount.root, root)
    })

    if (Option.isSome(overlap)) {
      return Effect.fail(
        new ContentError({
          source: mount.root,
          detail: `Content mount overlaps the source root ${overlap.value}.`,
        }),
      )
    }

    const { metadataSchema, guideSource, ...origin } = mount

    return discoverPages(mount.root, {
      allowEmpty: true,
      development,
      mount: origin,
      ...(guideSource === undefined ? {} : { guideSource }),
      components,
      ...(metadataSchema === undefined ? {} : { metadataSchema }),
    })
  })

  return {
    pages: Array.flatten(groups),
    roots,
    mounts: Array.map(resolved, ({ root, route }) => {
      return { root, route }
    }),
  }
})
